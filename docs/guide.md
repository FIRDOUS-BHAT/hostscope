# HostScope user guide

HostScope is a Linux desktop monitor and system manager. Blood reads Linux counters, builds inventories, validates changes and runs the system tools. GTK 3 provides the window, review prompts and save dialogs. WebKitGTK renders an embedded, offline interface with no web server or CDN.

## Start

Open **HostScope** from the application menu or run `hostscope`. Use **Ctrl K** to jump to a tool or process, **Ctrl F** to filter a list, and **Esc** to close a dialog. Click **Live** to pause or resume sampling.

```sh
hostscope --processes
hostscope --storage
hostscope --cleaner
hostscope --snapshot
hostscope --version
```

The first three commands open the corresponding view. `--snapshot` prints a live JSON snapshot including process names and PIDs. Review it before sharing. The graphical **Export** action writes aggregate CSV or JSON readings without process names, paths, addresses or log messages.

## Monitor

| View | What you can do |
| --- | --- |
| Overview | Check processor, memory, swap and root disk use. Switch the chart between CPU and RAM, network, disk I/O and load. Inspect a busy process. |
| Resources | Expand a chart to see low, average and peak readings. Click a logical core for its history. Inspect a network interface or physical drive. Check CPU, memory and I/O stalls. |
| Processes | Sort and filter tasks, group by command name, or explore the parent-child tree. Inspect ownership, threads, uptime and memory. Pause, resume, end or force quit an eligible process. |
| Hardware | See available temperature and fan sensors, graphics usage, CPU policy and battery capacity. Sensors refresh every 10 seconds. Drivers determine which counters appear. |
| Storage | Compare local volumes, browse folders, and choose **Calculate sizes** for a background scan. Missing permissions can produce a visibly marked partial result. |
| File finder | Search visible home files by literal name, size and modification time. Open a containing folder or inspect its space usage. Hidden entries, links and other filesystems are skipped. |
| Journal | Search up to 250 recent entries for the current boot. Select user, system or kernel messages and a severity filter. |
| Activity log | Use the bell for threshold events and successfully completed actions in this session. |

CPU percentages for one process can exceed 100% on a multicore computer. Adding resident memory across processes can count shared pages more than once. Network totals use hardware links where available, with a fallback to non-loopback interfaces. Drive rates exclude partitions, loop, RAM, mapper and software RAID layers. Disk percentages follow `df`, rounding up the ratio of used space to used plus available space. Storage shows reserved blocks separately.

## Manage

- **Services** separates runtime controls from automatic startup. Open a service to inspect its logs. Selected core desktop and system services are protected.
- **Startup apps** adds installed desktop applications, manages personal entries and creates per-user overrides for system entries. **Boot timings** compares system and user units. Timings can overlap.
- **Cleaner** scans the standard user cache and selected application logs older than seven days under `~/.local/state`. Close affected applications first. Caches can contain downloaded tools and offline files. Moving items to Trash does not reclaim space. In **Trash**, review up to 60 items at a time for restore or permanent deletion. Restore requires an existing, owned destination folder inside the home directory and an unused filename. Use the desktop Trash for other locations.
- **System cleanup** can remove downloaded APT archives or vacuum archived journal files older than 30 days. These are separate system-wide operations requiring administrator authorization.
- **Packages** reads installed Debian packages, user and system Flatpaks, and Snaps where available. The updates view uses the local APT index. APT removal must pass a simulation with exactly one removal. Only that package is sent to dpkg. No automatic dependency removal or purge is requested. Flatpak app data is retained. Snap uses its default retention policy.
- **Software sources** reads APT sources and can toggle eligible third-party entries using Pop!_OS Repolib. **Manage sources** launches Repoman or Software & Updates for adding, editing and deleting sources. Without Repolib, the built-in inventory is read-only.

Each system action presents a native review before execution. A second worker reconstructs the plan and rejects a changed target. Process signals use Linux pidfds, start time and account checks. Run as a regular desktop user. HostScope does not request a root desktop session or install a privileged daemon.

## Preferences and data

Choose a 1, 2 or 5 second sampling interval, switch between dark and light themes, adjust alerts, and optionally enable the tray indicator. The indicator needs Ayatana AppIndicator and a compatible desktop panel. Minimize to continue monitoring. Closing the window exits.

Up to 15 minutes of sampled metrics and the most recent 100 session events live in memory. Changing preferences writes `$XDG_CONFIG_HOME/hostscope/settings.json`, normally `~/.config/hostscope/settings.json`. Report files are saved only at the path you choose.
