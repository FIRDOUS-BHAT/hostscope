# HostScope

**A Linux desktop system monitor and manager built with [Blood](https://github.com/anomalyco/blood).** Follow a CPU spike down to a process, find which folders fill your disk, or see what slowed down startup. Everything runs locally, without an account or a monitoring server.

**[Try the interactive demo](https://firdous-bhat.github.io/hostscope/)** · **[Download for Linux](https://github.com/FIRDOUS-BHAT/hostscope/releases/latest)** · [User guide](docs/guide.md) · [Contribute](CONTRIBUTING.md)

[![HostScope overview with CPU and memory history, disk usage, network activity and top processes](docs/overview.png)](https://firdous-bhat.github.io/hostscope/)

*The browser demo and screenshots use sample data. The desktop app reads your Linux system.*

## Try it in a minute

- **Investigate a busy machine.** Open [Resources](https://firdous-bhat.github.io/hostscope/#resources), select a logical CPU and compare up to 15 minutes of history. Inspect a process, its parent and its children in [Processes](https://firdous-bhat.github.io/hostscope/#processes).
- **Track down large files.** Open [Storage](https://firdous-bhat.github.io/hostscope/#storage), choose **Calculate sizes** and drill into a folder. File finder can also filter by size or modification time.
- **Check a slow login.** Open [Startup apps](https://firdous-bhat.github.io/hostscope/#startup), compare boot timings and follow a service into its journal.

| Process tree | Storage analyzer |
| --- | --- |
| [![Parent and child processes](docs/processes.png)](docs/processes.png) | [![Disk use and size by folder](docs/storage.png)](docs/storage.png) |

Other views cover temperature, fans, battery health, startup entries, systemd services, cache cleanup, Trash recovery, APT sources and packages from APT, Flatpak and Snap. Set local alerts or export aggregate readings to CSV or JSON. See the [guide](docs/guide.md) for limits and keyboard shortcuts.

## Install the Linux package

The first release targets **Pop!_OS 24.04 on x86-64 (amd64)**. Other distributions and architectures need testing. This is an early release. No Blood compiler is needed for the package.

Download [the .deb](https://github.com/FIRDOUS-BHAT/hostscope/releases/download/v0.3.0/hostscope_0.3.0_amd64.deb) and [SHA256SUMS](https://github.com/FIRDOUS-BHAT/hostscope/releases/download/v0.3.0/SHA256SUMS) into the same directory. From that directory, verify the download and review APT's proposed changes.

```sh
grep '  hostscope_0.3.0_amd64.deb$' SHA256SUMS | sha256sum --check - &&
  sudo apt install ./hostscope_0.3.0_amd64.deb
```

Open **HostScope** in the applications menu or run `hostscope` as your normal user. To remove the package, run `sudo apt remove hostscope`. Preferences remain in your account. This package is distributed through GitHub Releases and does not add a package repository. Checksums detect download errors. The package has no independent signature.

> [!IMPORTANT]
> Start with monitoring. System changes can interrupt work or delete data. Review targets carefully. Some operations require administrator authorization. Moving files to Trash leaves them on disk until permanently deleted. Never run the desktop app with sudo.

## Build from source

Install [Blood 0.0.21](https://github.com/anomalyco/blood/releases/tag/v0.0.21) on your PATH. The manifest pins this early toolchain. Use Clang 16 or newer. On a Pop!_OS or Ubuntu 24.04 development machine, install the build dependencies and compile with these commands.

```sh
sudo apt install git clang build-essential pkg-config binutils libgtk-3-dev libwebkit2gtk-4.1-dev libjson-glib-dev
git clone https://github.com/FIRDOUS-BHAT/hostscope.git
cd hostscope
./build.sh
./hostscope
```

For a per-user menu entry, run `./install-local.sh` with Python 3 available. This creates a link to the checkout, so keep the directory in place. Use one installation method at a time. See [packaging](packaging/README.md) to build a .deb.

## How it works

Blood reads Linux counters and inventories and validates change requests. A C bridge hosts the GTK 3 window, native prompts and file dialogs. WebKitGTK renders the embedded HTML, CSS and JavaScript locally. The preview replaces the native bridge with [synthetic data](preview/sample.js).

Hardware readings depend on drivers. Service management and boot timing require systemd. Software sources, some cleanup options and package actions depend on distribution tools. Full repository editing opens your distribution's source manager.

## Help shape the next release

Try the demo or desktop app and [tell us what worked and what broke](https://github.com/FIRDOUS-BHAT/hostscope/issues/new/choose). Reports from other Linux desktops are especially useful. Include the distribution, desktop, version and steps to reproduce. Redact private data. For a security problem, use [private reporting](SECURITY.md).

See the [contributor guide](CONTRIBUTING.md) for local checks and ideas for a first change. Prefer a terminal? [Bloodtop](https://github.com/FIRDOUS-BHAT/bloodtop) is a companion process monitor.

## License

[MIT](LICENSE) © Firdous Bhat. The binary package includes the [Blood toolchain notices](packaging/blood-0.0.21/THIRD-PARTY-NOTICES.md).
