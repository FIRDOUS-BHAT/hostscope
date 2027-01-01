"""Check the browser-only demo in a fresh Chromium context."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build" / "preview-check"
OUT.mkdir(exist_ok=True)
URL = (ROOT / "build" / "site" / "index.html").as_uri()
if "--public" in sys.argv:
    URL = "https://firdous-bhat.github.io/hostscope/"
errors = []
requests = []
widths = [(1280,892),(1440,900),(1024,768),(739,670),(660,820),(390,844),(360,740),(320,640)]
views = ["overview","processes","resources","hardware","storage","services","startup","cleaner","packages","sources","finder","journal","settings","alerts"]


def open_page(browser):
    p = browser.new_page(offline=URL.startswith("file:"),viewport={"width":1280,"height":892})
    p.on("pageerror",lambda error: errors.append(str(error)))
    p.on("console",lambda msg: errors.append(msg.text[:250]) if msg.type=="error" else None)
    p.on("request",lambda req: requests.append(req.url))
    p.set_default_timeout(3500)
    p.goto(URL,wait_until="networkidle",timeout=30000)
    print(p.title(), errors)
    expect(p.locator("#gauges .gauge")).to_have_count(4)
    return p


def inspect(p):
    for w,h in widths:
        p.set_viewport_size({"width":w,"height":h})
        for name in views:
            p.evaluate("(name)=>navigate(name)", name)
            p.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
            bad=p.evaluate("""() => Array.from(document.querySelectorAll('body,.demo-bar,main,#view,.panel,header,#workspace'))
                .filter(el=>el.scrollWidth-el.clientWidth>4).map(el=>[el.id||el.className,el.scrollWidth-el.clientWidth])""")
            if bad:
                errors.append((w,name,bad))
            if name=="overview" or (bad and w in [390,320]):
                p.screenshot(path=OUT/f"{name}-{w}.png")
    print("Inspected",len(views)*len(widths),"layouts:", errors[:20])


def exercise(p):
    repo="https://github.com/FIRDOUS-BHAT/hostscope"
    expect(p.locator(".demo-bar .source")).to_have_attribute("href",repo)
    expect(p.locator(".demo-bar .download")).to_have_attribute("href",repo+"/releases/latest")
    assert not p.evaluate("() => !!window.webkit?.messageHandlers?.station || !!window.stationReceive")
    p.set_viewport_size({"width":390,"height":844})
    p.locator("#menu").click()
    p.locator('.nav[data-page=storage]').click()
    expect(p.locator("#rail")).to_be_hidden()
    p.locator('[data-cmd=rescan]').click()
    expect(p.locator("#analyzer")).to_contain_text("Share")
    p.locator('button[data-cmd=folder]').filter(has_text="Downloads").first.click()
    expect(p.locator("#analyzer")).to_contain_text("linux-desktop.iso")
    p.locator("#help").click()
    p.locator('#dialog [data-page=processes]').click()
    expect(p.locator("#title")).to_have_text("Processes")
    p.locator('[data-value=tree][data-segment=process-mode]').click()
    expect(p.locator(".tree-name")).to_have_count(18)
    p.locator("#search").fill("blender")
    p.locator('button[data-cmd=process-detail]').filter(has_text="blender").first.click()
    p.locator('button[data-cmd=signal]').first.click()
    expect(p.locator("#toast")).to_contain_text("sample data")
    p.set_viewport_size({"width":1280,"height":892})
    p.locator('.nav[data-page=cleaner]').click()
    p.locator('[data-cmd=refresh]').first.click()
    p.locator("[data-pick]").first.check()
    p.locator("[data-cmd=cleanup]").first.click()
    expect(p.locator("#toast")).to_contain_text("sample data")
    expect(p.locator("[data-pick]")).to_have_count(5)
    p.locator('.nav[data-page=finder]').click()
    p.locator('[data-cmd=preset][data-value="1024"]').click()
    expect(p.locator("#result tbody tr")).to_have_count(3)
    p.locator('.nav[data-page=overview]').click()
    p.locator('[data-cmd=pause]').click()
    expect(p.locator('[data-cmd=pause]')).to_contain_text("Paused")
    p.locator('[data-cmd=pause]').click()
    assert p.evaluate("samples.length")>850
    assert all(url.split("#")[0] in [URL,URL+"icon.svg", (ROOT/"build/site/icon.svg").as_uri()] for url in requests),requests
    print("Verified links, sample data, filters, read-only actions and mobile navigation.")


def media(browser):
    if not URL.startswith("file:"):
        raise ValueError("Generate images only from a local, offline build")
    p=browser.new_page(offline=True,viewport={"width":1240,"height":820})
    p.add_init_script("window.setInterval=()=>0")
    p.goto(URL,wait_until="networkidle")
    # Use the normal desktop styling and a fixed set of in-memory samples.
    p.evaluate("""() => {
      const style=document.querySelector('style');
      style.textContent=style.textContent.split('/* Project links')[0];
      document.querySelector('.demo-bar').remove();
      redraw()
    }""")
    for name in ("overview","processes","storage"):
        p.evaluate("(name)=>navigate(name)", name)
        if name=="processes":
            p.locator('[data-value=tree][data-segment=process-mode]').click()
        if name=="storage":
            p.locator('[data-cmd=rescan]').click()
        p.mouse.move(1,1)
        p.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
        p.screenshot(path=ROOT/"docs"/(name+".png"),animations="disabled")
    p.set_viewport_size({"width":1280,"height":640})
    p.goto((ROOT/"preview/cover.html").as_uri(),wait_until="networkidle")
    assert p.evaluate("Array.from(document.images).every(i=>i.naturalWidth>0)")
    p.screenshot(path=ROOT/"docs"/"cover.png")
    p.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        app = pw.chromium.launch()
        page = open_page(app)
        inspect(page)
        exercise(page)
        if "--media" in sys.argv:
            media(app)
        app.close()
        assert not errors, errors[:10]
