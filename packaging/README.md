# Packaging HostScope

Use a native Linux build machine matching the target distribution. The initial package is for amd64 on Pop!_OS 24.04. Start with the [build dependencies](../README.md#build-from-source) and add `dpkg-dev` and `desktop-file-utils`.

```sh
python3 packaging/deb.py
dpkg-deb -I build/hostscope_*.deb
dpkg-deb -c build/hostscope_*.deb
apt-get -s install ./build/hostscope_*.deb
```

The packager builds from source, requests a generic CPU target, checks the application version, derives dynamic dependencies from the linked executable and validates the desktop entry. It stages files under a temporary directory, runs without sudo and adds no installer scripts. In a Git checkout the last commit timestamp sets `SOURCE_DATE_EPOCH` unless supplied by the builder.

The files under `blood-0.0.21/` are the original toolchain notices from [Blood 0.0.21](https://github.com/anomalyco/blood/releases/tag/v0.0.21). They accompany the compiled binary. GTK, WebKitGTK and other dynamically linked libraries come from the user's distribution.
