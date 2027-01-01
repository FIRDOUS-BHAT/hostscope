"""Render an offline, read-only sample of the real UI, without the desktop bridge."""
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/site"
OUT.mkdir(parents=True, exist_ok=True)
repo = "https://github.com/FIRDOUS-BHAT/hostscope"
url = "https://firdous-bhat.github.io/hostscope/"
title = "HostScope — Linux desktop monitor built with Blood"
desc = ("Explore CPU history, process trees, disk usage and system services in a free, "
        "open-source Linux desktop app. Try the interactive sample with no installation.")


def read(name):
    return (ROOT / name).read_text()


def embed(match):
    name = match[1]
    if name == "web/desktop.js":
        return read("preview/sample.js")
    if name == "web/app.js":
        return read(name).split("// The native smoke mode")[0] + read("preview/start.js")
    return read(name)


page = re.sub(r"<!-- embed (\S+) -->", embed, read("ui.html"))
if "window.webkit" in page or "stationReceive" in page or "runSmoke" in page:
    raise ValueError("Native transport found in the online preview")
page = page.replace("<title>HostScope</title>", f"""
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#0b1018">
<link rel="canonical" href="{url}">
<link rel="icon" type="image/svg+xml" href="./icon.svg">
<meta property="og:type" content="website">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{url}cover.png">
<meta property="og:image:alt" content="HostScope showing CPU, RAM and disk use on a sample Linux desktop">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
""")
page = page.replace("default-src 'none';", "default-src 'none'; img-src 'self';")
page = page.replace("</style>", read("preview/style.css") + "\n</style>")
page = page.replace("<body>", f"""<body>
<div class="demo-bar">
  <button id="menu" type="button" aria-expanded="false" aria-controls="rail" aria-label="Open navigation">
    <svg viewBox="0 0 22 22" width="22" height="22" stroke="currentColor" stroke-width="2"><path d="M2 5h18M2 11h18M2 17h18"/></svg>
  </button>
  <div class="demo-title">
    <strong>HostScope</strong><span>Interactive demo</span>
    <span class="demo-note">Sample data only<span class="wide-note"> · No access to your system</span></span>
  </div>
  <button type="button" id="help" aria-label="About this demo" title="About this demo">?</button>
  <a href="{repo}" class="source" aria-label="HostScope on GitHub">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18"/></svg> GitHub
  </a>
  <a href="{repo}/releases/latest" class="download">Download<span> for Linux</span><span aria-hidden="true"> ↗</span></a>
</div>
<div id="curtain" hidden></div>
<noscript>Enable JavaScript for the interactive demo or <a href="{repo}">explore the source on GitHub</a>.</noscript>""")
(OUT / "index.html").write_text(page)
(OUT / ".nojekyll").write_text("")
shutil.copyfile(ROOT / "hostscope.svg", OUT / "icon.svg")
if (ROOT / "docs/cover.png").exists():
    shutil.copyfile(ROOT / "docs/cover.png", OUT / "cover.png")
print("Wrote build/site/index.html")
