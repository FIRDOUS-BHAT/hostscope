#!/bin/sh
# Install a menu entry and a stable command pointing at this checkout.
set -eu
cd "$(dirname "$0")"
project=$(pwd -P)
bin="$HOME/.local/bin"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
launcher="$bin/hostscope"
if [ ! -x hostscope ]; then
    ./build.sh
fi
if [ -e "$launcher" ] || [ -L "$launcher" ]; then
    if [ "$(readlink -f "$launcher")" != "$project/hostscope" ]; then
        printf '%s\n' "Refusing to replace an unrelated command at $launcher" >&2
        exit 1
    fi
fi
mkdir -p build
# Quote the executable using the desktop-entry Exec grammar.
python3 - "$launcher" <<'PY'
import sys
from pathlib import Path
command = sys.argv[1]
if any(ch in command for ch in "\n\r\0"):
    raise SystemExit("Invalid desktop launcher path")
command = command.replace("%", "%%")
command = "".join("\\"+c if c in '"`$\\' else c for c in command)
text = Path("hostscope.desktop.in").read_text()
Path("build/hostscope.desktop").write_text(text.replace("@EXEC@", '"'+command.replace("\\","\\\\")+'"'))
PY
if command -v desktop-file-validate >/dev/null; then
    desktop-file-validate build/hostscope.desktop
fi
mkdir -p "$bin" "$data/applications" "$data/icons/hicolor/scalable/apps"
if [ ! -e "$launcher" ]; then
    ln -s "$project/hostscope" "$launcher"
fi
install -m 644 hostscope.svg "$data/icons/hicolor/scalable/apps/hostscope.svg"
install -m 644 build/hostscope.desktop "$data/applications/hostscope.desktop"
if command -v update-desktop-database >/dev/null; then
    update-desktop-database "$data/applications"
fi
printf '%s\n' "HostScope installed at $launcher"
