#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
deps="webkit2gtk-4.1 json-glib-1.0"
# shellcheck disable=SC2086
pkg-config --exists $deps
awk '/^<!-- embed / {
    while ((status = getline line < $3) > 0) print line
    if (status < 0) {print "Missing UI file: " $3 > "/dev/stderr"; exit 1}
    close($3); next
} {print}' ui.html > build/ui.html
od -An -v -t u1 build/ui.html | awk 'BEGIN {print "static const char ui[] = {"} { for (i=1;i<=NF;i++) printf "%s,", $i; print "" } END {print "0};"}' > build/ui.inc
for name in native bridge platform tray; do
    # pkg-config emits individual compiler arguments.
    # shellcheck disable=SC2046,SC2086
    "${CC:-clang}" -std=c11 -O2 -Wall -Wextra -Werror $(pkg-config --cflags $deps) -Ibuild -c "$name.c" -o "build/$name.o"
done
ar rcs build/libhostscope_native.a build/native.o build/platform.o build/bridge.o build/tray.o
blood build --release -o build/hostscope
if [ "${1:-}" != "--candidate" ]; then
    install -m 755 build/hostscope build/hostscope.new
    mv -f build/hostscope.new hostscope
fi
