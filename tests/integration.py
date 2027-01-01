"""Run against a local candidate. Changes are confined to private fixtures."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

APP = Path(os.getenv("HOSTSCOPE_BIN", "build/hostscope")).resolve()


class Worker(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="hostscope-qa-")
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.env = dict(os.environ, HOME=tmp.name, LC_ALL="C.UTF-8", GIO_USE_VFS="local",
                        XDG_CONFIG_DIRS=str(self.home / "etc"), XDG_DATA_DIRS=str(self.home / "share"),
                        XDG_CACHE_HOME=str(self.home / ".cache"), XDG_CONFIG_HOME=str(self.home / ".config"),
                        XDG_DATA_HOME=str(self.home / ".local/share"), XDG_STATE_HOME=str(self.home / ".local/state"))
        for key in ("XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"):
            Path(self.env[key]).mkdir(parents=True)

    def request(self, expected, req, approved="", raw=False):
        payload = json.dumps(req) + ("\n" + approved if approved else "")
        result = subprocess.run([APP, "--worker"], input=payload, text=True,
                                capture_output=True, check=True, env=self.env, timeout=35)
        output = result.stdout.rstrip("\n")
        data = json.loads(output)
        self.assertEqual(data["kind"], expected, str(data)[:400])
        return output if raw else data

    def plan(self, req):
        return self.request("review", req, raw=True)

    def test_process_review_and_pid_reuse(self):
        with subprocess.Popen(["/usr/bin/sleep", "30"]) as child:
            try:
                stat = Path(f"/proc/{child.pid}/stat")
                start = stat.read_text().rsplit(")", 1)[1].split()[19]
                req = dict(op="process", target=str(child.pid), stamp=start, action="Pause")
                self.request("error", dict(req, stamp="1"))
                self.request("error", dict(req, target="1"))
                self.request("error", dict(req, action="unknown"))
                review = self.plan(req)
                self.request("error", dict(req, action="Force quit"), review)
                self.assertNotIn(") T ", stat.read_text())
                self.request("done", req, review)
                for _ in range(40):
                    if ") T " in stat.read_text():
                        break
                    time.sleep(.01)
                self.assertIn(") T ", stat.read_text())
                for op in ("Resume", "End"):
                    req["action"] = op
                    self.request("done", req, self.plan(req))
                self.assertEqual(child.wait(timeout=1), -15)
                self.request("error", req, review)
            finally:
                if child.poll() is None:
                    child.kill()

    def test_login_app_lifecycle(self):
        apps = self.home / "share/applications"
        apps.mkdir(parents=True)
        app = apps / "example.desktop"
        app.write_text("[Desktop Entry]\nName=Example\nType=Application\nExec=/usr/bin/true\n")
        dest = self.home / ".config/autostart/example.desktop"
        request = dict(op="startup-change", action="Add", target=app.name)
        self.request("error", dict(request, target="../example.desktop"))
        self.assertEqual(self.request("apps", {"op": "apps"})["rows"][0]["name"], "Example")
        plan = self.plan(request)
        self.assertFalse(dest.exists())
        app.write_text(app.read_text().replace("true", "false"))
        self.request("error", request, plan)
        self.assertFalse(dest.exists())
        self.request("done", request, self.plan(request))
        self.assertIn("Exec=/usr/bin/false", dest.read_text())
        self.request("error", request, plan)
        for action, state in (("Disable", "Disabled"), ("Enable", "Configured")):
            request["action"] = action
            self.request("done", request, self.plan(request))
            rows = self.request("startup", {"op": "startup"})["rows"]
            self.assertEqual(rows[0]["primary"], state)
        request["action"] = "Remove"
        self.request("done", request, self.plan(request))
        self.assertFalse(dest.exists())
        self.assertTrue(app.exists())

    def test_autostart_override_preserves_vendor_file(self):
        vendor = self.home / "etc/autostart/example.desktop"
        vendor.parent.mkdir(parents=True)
        contents = "[Desktop Entry]\nType=Application\nName=Vendor\nExec=/usr/bin/true\n"
        vendor.write_text(contents)
        req = dict(op="startup-change", target=vendor.name, action="Disable")
        for action, scope in (("Disable", "User"), ("Enable", "System")):
            req["action"] = action
            self.request("done", req, self.plan(req))
            self.assertEqual(vendor.read_text(), contents)
            rows = self.request("startup", {"op": "startup"})["rows"]
            self.assertEqual(rows[0]["secondary"], scope)
        override = self.home / ".config/autostart/example.desktop"
        override.symlink_to(vendor)
        self.request("error", dict(req, action="Disable"))
        self.assertEqual(vendor.read_text(), contents)

    def test_cache_is_scoped_reviewed_and_recoverable(self):
        cache = self.home / ".cache"
        good = cache / "Sample cache"
        good.mkdir()
        (good / "data").write_text("disposable")
        other = self.home / "untouched"
        other.mkdir()
        (other / "work").write_text("keep me")
        (cache / "link").symlink_to(other)
        (cache / "bad\nname").write_text("ignored")
        logs = self.home / ".local/state/example"
        logs.mkdir()
        old = logs / "app.log"
        old.write_text("old")
        os.utime(old, (100000, 100000))
        (logs / "new.log").write_text("current")
        rows = self.request("cache", {"op": "cache"})["rows"]
        self.assertEqual({r["id"] for r in rows}, {str(good), str(old)})
        req = dict(op="cleanup", scope="Cache", action="Move to Trash", items=[str(good)])
        for bad in (str(other), str(cache / "link"), str(cache) + "/../untouched", str(cache)):
            self.request("error", dict(req, items=[bad]))
        plan = self.plan(req)
        self.assertIn(str(good), json.loads(plan)["detail"])
        self.assertTrue(good.exists())
        (good / "later").write_text("change after review")
        self.request("error", req, plan)
        self.assertTrue(good.exists())
        self.request("done", req, self.plan(req))
        self.assertFalse(good.exists())
        self.assertEqual((other / "work").read_text(), "keep me")
        trash = self.request("cache", dict(op="cache", scope="Trash"))["rows"]
        self.assertEqual(len(trash), 1)
        self.assertEqual((Path(trash[0]["id"]) / "data").read_text(), "disposable")
        delete = dict(op="cleanup", scope="Trash", action="Delete", items=[trash[0]["id"]])
        self.assertIn("cannot be undone", json.loads(self.plan(delete))["detail"])
        self.request("error", dict(delete, items=[str(other)]))
        self.request("error", dict(delete, items=[]))
        restore = dict(delete, action="Restore")
        approval = self.plan(restore)
        good.write_text("new file in original location")
        self.request("error", restore, approval)
        self.assertEqual(good.read_text(), "new file in original location")
        self.assertTrue(Path(trash[0]["id"]).is_dir())

    def test_home_analyzer_cannot_cross_symlinks(self):
        (self.home / "link").symlink_to("/etc")
        self.request("error", {"op": "analyze", "target": "/etc"})
        self.request("error", {"op": "analyze", "target": str(self.home / "link")})
        result = self.request("analyze", {"op": "analyze"})
        self.assertEqual(result["title"], str(self.home))
        self.assertNotIn("link", [row["name"] for row in result["rows"]])

    def test_file_search_skips_links_hidden_paths_and_patterns(self):
        special = self.home / "literal[1]?*.test"
        special.write_text("literal")
        (self.home / "literal11.test").write_text("unrelated")
        (self.home / ".invisible.test").write_text("hidden")
        (self.home / "link.test").symlink_to(special)
        query = dict(op="finder", scope="0", target="[1]?*", action="0")
        results = self.request("finder", query)
        self.assertEqual([r["name"] for r in results["rows"]], [special.name])
        self.assertEqual(len(self.request("finder", dict(query, target=".TEST"))["rows"]), 2)
        self.assertEqual(self.request("finder", dict(query, target="absent"))["rows"], [])
        self.request("error", dict(query, scope="-delete"))
        self.request("error", dict(query, target=""))
        self.request("error", dict(query, action="foo"))
        large = self.home / "large.bin"
        with large.open("wb") as file:
            file.truncate(12*1024*1024)
        rows = self.request("finder", dict(query, scope="10", target="", action="7"))["rows"]
        self.assertEqual([row["name"] for row in rows], [large.name])

    def test_read_only_metrics(self):
        snapshot = json.loads(subprocess.check_output([APP, "--snapshot"], env=self.env, timeout=10))
        self.assertEqual(snapshot["kind"], "snapshot")
        self.assertTrue(all(0 <= core <= 100 for core in snapshot["cores"]))
        self.assertLessEqual(snapshot["memory"], snapshot["memory_total"])
        self.assertLessEqual(snapshot["disk_free"], snapshot["disk_total"])
        self.assertIn(os.getpid(), {r["pid"] for r in snapshot["processes"]})
        self.request("error", {"op": "shell", "target": "anything"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
