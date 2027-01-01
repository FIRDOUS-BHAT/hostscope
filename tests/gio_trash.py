"""Check end-to-end GIO operations using two temporary homes and private D-Bus sessions."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid

APP = Path(__file__).resolve().parents[1] / "build/hostscope"

def call(req, expected, approval=None):
    data=json.dumps(req) + ("\n"+approval if approval else "")
    proc=subprocess.run([APP, "--worker"], input=data, text=True, capture_output=True, check=True, timeout=12)
    reply=json.loads(proc.stdout)
    assert reply["kind"]==expected,reply.get("notice")
    return proc.stdout.rstrip("\n") if expected=="review" else reply

def trial(action):
    base=Path.home()
    assert base.name.startswith("hostscope-trash-") and base.parent==Path(tempfile.gettempdir())
    assert Path(os.environ["XDG_DATA_HOME"])==base/".local/share"
    assert action in ("Delete","Restore")
    name="test #"+uuid.uuid4().hex+" % ä"
    folder=base/".cache"/name
    folder.mkdir(parents=True, exist_ok=False)
    (folder/"example").write_text("temporary content")
    other=base/".cache"/"keep"
    other.write_text("unchanged")
    move=dict(op="cleanup", scope="Cache", action="Move to Trash", items=[str(folder)])
    call(move,"done",call(move,"review"))
    assert not folder.exists()
    rows=call(dict(op="cache", scope="Trash"),"cache")["rows"]
    assert len(rows)==1
    trashed=base/".local/share/Trash/files"/name
    assert Path(rows[0]["id"])==trashed and (trashed/"example").read_text()=="temporary content"
    req=dict(op="cleanup", scope="Trash", action=action, items=[str(trashed)])
    plan=call(req,"review")
    assert name in json.loads(plan)["detail"]
    call(req,"done",plan)
    assert not trashed.exists()
    if action=="Restore":
        assert (folder/"example").read_text()=="temporary content"
    else:
        assert not folder.exists()
    assert other.read_text()=="unchanged"
    print(action,"verified with a temporary item",flush=True)

if __name__=="__main__":
    if len(sys.argv)==2:
        trial(sys.argv[1])
    else:
        for action in ("Restore","Delete"):
            with tempfile.TemporaryDirectory(prefix="hostscope-trash-") as home:
                # GIO uses the private session bus. The optional FUSE mirror can
                # still be unmounting when TemporaryDirectory removes the home.
                env=dict(os.environ,HOME=home,GVFS_DISABLE_FUSE="1",
                         XDG_DATA_HOME=home+"/.local/share",XDG_CONFIG_HOME=home+"/.config",
                         XDG_CACHE_HOME=home+"/.cache",XDG_RUNTIME_DIR=home,XDG_STATE_HOME=home+"/.local/state")
                for key in ("DISPLAY","WAYLAND_DISPLAY","DBUS_SESSION_BUS_ADDRESS","GIO_USE_VFS"):
                    env.pop(key,None)
                Path(env["XDG_DATA_HOME"]).mkdir(parents=True)
                subprocess.run(["dbus-run-session","--",sys.executable,str(Path(__file__).resolve()),action],
                               env=env,check=True,timeout=40)
