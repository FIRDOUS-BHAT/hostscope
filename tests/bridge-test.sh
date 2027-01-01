#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
# shellcheck disable=SC2046
"${CC:-clang}" -std=c11 -Wall -Wextra -Werror -I. tests/bridge_test.c tray.c \
    $(pkg-config --cflags --libs webkit2gtk-4.1 json-glib-1.0) -ldl -o build/bridge-test
./build/bridge-test
