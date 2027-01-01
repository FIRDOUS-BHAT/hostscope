"""Build an unprivileged .deb from this checkout. No install or maintainer scripts."""
from pathlib import Path
import os
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build"
REPO = "https://github.com/FIRDOUS-BHAT/hostscope"


def output(*args, cwd=ROOT):
    return subprocess.check_output(args, text=True, cwd=cwd).strip()


def manifest(key):
    return re.search(r'^    ' + key + r': "([0-9.]+)"$', (ROOT / "package.blood").read_text(), re.M)[1]


def install(source, dest, mode=0o644):
    dest.parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(source, dest)
    dest.chmod(mode)


def build():
    os.umask(0o022)
    os.environ["LC_ALL"] = "C"
    os.environ.setdefault("BLOOD_CPU", "generic")
    version = manifest("version")
    compiler = manifest("toolchain")
    arch = output("dpkg", "--print-architecture")
    if not output("blood", "--version").startswith(f"blood {compiler} "):
        raise SystemExit(f"Use Blood {compiler} for this package")
    if not os.environ.get("SOURCE_DATE_EPOCH") and (ROOT / ".git").exists():
        timestamp = subprocess.run(["git", "log", "-1", "--format=%ct"], cwd=ROOT,
                                   capture_output=True, text=True).stdout.strip()
        if timestamp.isdigit():
            os.environ["SOURCE_DATE_EPOCH"] = timestamp
    subprocess.run(["./build.sh", "--candidate"], check=True, cwd=ROOT)
    if output(OUT / "hostscope", "--version") != f"HostScope {version}":
        raise SystemExit("The built version differs from package.blood")
    target = OUT / f"hostscope_{version}_{arch}.deb"
    with tempfile.TemporaryDirectory(dir=OUT) as directory:
        base = Path(directory)
        debian = base / "debian"
        debian.mkdir()
        (debian / "control").write_text(
            "Source: hostscope\nSection: admin\nPriority: optional\n\n"
            "Package: hostscope\nArchitecture: any\nDescription: Linux desktop system monitor\n"
        )
        stage = debian / "hostscope"
        stage.mkdir()
        binary = stage / "usr/bin/hostscope"
        install(OUT / "hostscope", binary, 0o755)
        share = stage / "usr/share"
        desktop = share / "applications/hostscope.desktop"
        desktop.parent.mkdir(parents=True)
        text = (ROOT / "hostscope.desktop.in").read_text().replace("@EXEC@", "/usr/bin/hostscope")
        desktop.write_text(text)
        subprocess.run(["desktop-file-validate", desktop], check=True)
        install(ROOT / "hostscope.svg", share / "icons/hicolor/scalable/apps/hostscope.svg")
        doc = share / "doc/hostscope"
        install(ROOT / "LICENSE", doc / "copyright")
        install(ROOT / "docs/guide.md", doc / "guide.md")
        for notice in ("LICENSE", "UNICODE-LICENSE.txt", "THIRD-PARTY-NOTICES.md"):
            install(ROOT / "packaging" / f"blood-{compiler}" / notice, doc / "blood" / notice)
        meta = stage / "DEBIAN"
        meta.mkdir()
        libs = output("dpkg-shlibdeps", "-O", "debian/hostscope/usr/bin/hostscope", cwd=base)
        if not libs.startswith("shlibs:Depends=") or "\n" in libs:
            raise SystemExit(f"Unexpected shared library dependencies: {libs}")
        deps = libs.split("=", 1)[1]
        size = output("du", "-sk", stage).split()[0]
        (meta / "control").write_text(f"""Package: hostscope
Version: {version}
Section: admin
Priority: optional
Architecture: {arch}
Maintainer: Firdous Bhat <57630058+FIRDOUS-BHAT@users.noreply.github.com>
Installed-Size: {size}
Homepage: {REPO}
Depends: {deps}, libglib2.0-bin, coreutils, findutils
Recommends: systemd, gvfs, pkexec
Suggests: libayatana-appindicator3-1, flatpak, snapd
Description: Linux desktop system monitor and manager
 Inspect processes, disk usage, hardware sensors, services, startup
 applications and package inventories from a single GTK desktop window.
 HostScope uses a Blood core and an embedded WebKitGTK interface.
""")
        subprocess.run(["dpkg-deb", "--root-owner-group", "-Zxz", "--build", stage, base / target.name], check=True)
        (base / target.name).replace(target)
    print(target.relative_to(ROOT))


if __name__ == "__main__":
    build()
