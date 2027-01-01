# Contributing to HostScope

Reports, accessibility improvements, documentation and code are all welcome. For a new management feature, describe the user problem and the effect on the system in an issue before writing a large patch.

## Useful first contributions

- **Check another desktop.** Give the app a read-only trial. Tell us the distribution, CPU architecture, desktop, session type, HostScope version and which views work. Include missing sensors or incorrect labels.
- **Improve keyboard use.** Follow one task without a mouse. Report or fix any inaccessible control and add a regression check.
- **Add a test case.** Use synthetic process names, filesystem paths and service entries. Keep private logs and real machine snapshots out of commits and issues.

## Find the code

| Area | Start here |
| --- | --- |
| Live snapshots, processes and device readings | `main.blood`, `proc.blood`, `resources.blood`, `hardware.blood` |
| Background requests and changes | `worker.blood`, `services.blood`, `cleaner.blood`, `packages.blood`, `sources.blood`, `storage.blood`, `startup.blood` |
| Desktop integration | `native.c`, `bridge.c`, `platform.c`, `tray.c`, `web/desktop.js` |
| Interface and charts | `ui.html`, `web/` |
| Read-only browser preview | [preview](preview/README.md) |
| Debian packaging | [packaging](packaging/README.md) |

## Build and test

Follow the [build instructions](README.md#build-from-source). The candidate build creates the native library and `build/hostscope` without replacing the checkout's launcher. Use a normal user account.

```sh
./build.sh --candidate
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test --release
python3 tests/integration.py
sh tests/bridge-test.sh
```

The worker tests create temporary homes and a disposable process. For real GIO Trash behavior, `python3 tests/gio_trash.py` requires GVfs and private D-Bus sessions. On a graphical Linux session, `./build/hostscope --ui-smoke` samples real inventories, scans the local cache and automatically cancels the service review. This test blocks changes, preference writes and report saves. Run privileged or destructive scenarios only with disposable test machines and data.

For UI changes, install [Playwright for Python](https://playwright.dev/python/) and Chromium in a development environment. The desktop suite uses the embedded HTML, a fake bridge and synthetic inputs. Rebuild after editing the web files.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install playwright
python -m playwright install chromium
python tests/ui.py
python preview/build.py
python tests/preview.py
```

To work on the browser-only demo, the last two commands also work without the Blood compiler.

## Submit a change

1. Fork the repository and create a branch for one change.
2. Add focused tests and update the guide when behavior changes. Use sample data in screenshots.
3. Keep actions explicit. Use argument arrays, a native review and fresh target validation. Avoid adding a background service or sending system data over the network.
4. Run the relevant checks and `git diff --check`. Describe results, known gaps and tested platforms in your pull request.

Please treat other contributors respectfully. Contributions are shared under the project's [MIT license](LICENSE). Follow [SECURITY.md](SECURITY.md) for private reports.
