"""Exercise the embedded HTML with Chromium and a synthetic, non-writing bridge."""
from pathlib import Path
import json
from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT / 'build' / 'review'
OUT.mkdir(exist_ok=True)
errors=[]

def check_width(p):
    bad=p.evaluate("""() => Array.from(document.querySelectorAll('main, #view, .panel, header, .table-wrap, #rail, dialog[open]'))
        .filter(el=> el.scrollWidth-el.clientWidth>3).map(el=>[el.id||el.className,el.scrollWidth,el.clientWidth])""")
    assert not bad, (p.locator('h1').inner_text(),p.viewport_size,bad)

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    p=browser.new_page(viewport={'width':1240,'height':820},offline=True)
    p.set_default_timeout(4500)
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    p.add_init_script(path=ROOT / 'tests' / 'fixture.js')
    p.goto((ROOT / 'build' / 'ui.html').as_uri())
    p.wait_for_function("() => !!window.stationReceive && !!document.querySelector('.nav')")
    p.wait_for_function("() => window.calls.some(c=>c.op==='interval')")
    p.evaluate("populate()")
    def ss(name):
        p.evaluate('() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        p.screenshot(path=OUT/(name+'.png'))
    def click(sel):
        p.locator(sel).first.click()
    def go(name):
        click(f'[data-page="{name}"]')
        p.wait_for_function("n=>document.querySelector('.nav[aria-current]')?.dataset.page===n || n==='alerts'",arg=name)
        p.wait_for_function("()=> !document.querySelector('.spinner')")
    def cmd(name):
        click(f'[data-cmd="{name}"]')
    def verify_op(op):
        p.wait_for_function("op=>window.calls.at(-1).op===op",arg=op)
        p.wait_for_function("()=> !document.body.classList.contains('changing')")
        return p.evaluate("window.calls.at(-1)")
    ss('overview')
    expect(p.locator('#gauges .gauge')).to_have_count(4)
    expect(p.locator('#gauges .gauge').nth(2)).to_contain_text('83%')
    assert p.evaluate('diskPercent(190260780,11158172)')==95
    assert p.evaluate('diskPercent(0,0)')==0
    assert p.evaluate('diskPercent(100,0)')==100
    p.locator('.history canvas').hover()
    expect(p.locator('.history .hoverbox')).to_be_visible()
    for key in ['network','io','load','usage']:
        click('[data-cmd="chart"][data-value="'+key+'"]')
        expect(p.locator('.history .plot')).to_have_attribute('data-plot',key)
    click('.history [data-cmd="expand"]')
    expect(p.locator('.zoom-stats')).to_contain_text('Average')
    click('dialog [data-segment="range"][data-value="300"]')
    expect(p.locator('dialog [aria-pressed="true"]')).to_have_text('5 min')
    p.keyboard.press('Escape')
    go('resources')
    click('[data-value="core-0"]')
    expect(p.locator('#dialog-title')).to_have_text('CPU 0')
    p.keyboard.press('Escape')
    go('overview')
    cmd('pause')
    assert verify_op('interval')['target']=='0'
    p.evaluate("stationReceive(mockSample(4,{cpu:99}))")
    assert '99%' not in p.locator('#gauges').inner_text()
    cmd('pause')
    go('processes')
    p.keyboard.press('Control+f')
    p.keyboard.type('not-a-process')
    expect(p.locator('#result')).to_contain_text('No processes match')
    p.locator('#search').fill('editor')
    expect(p.locator('#result tbody tr')).to_have_count(1)
    cmd('process-detail')
    expect(p.locator('#dialog')).to_contain_text('Resident memory')
    ss('details')
    cmd('signal')
    assert verify_op('process')['target']=='4500'
    p.keyboard.press('Escape')
    p.locator('#search').fill('systemd')
    cmd('process-detail')
    expect(p.locator('#dialog [data-cmd="signal"]')).to_have_count(0)
    p.keyboard.press('Escape')
    p.locator('#search').fill('')
    click('[data-cmd="sort"][data-value="rss"]')
    cmd('next')
    expect(p.locator('.pager')).to_contain_text('51–100')
    cmd('prev')
    assert not p.locator('tbody img').count()
    ss('processes')
    click('[data-segment="process-mode"][data-value="group"]')
    p.locator('#search').fill('browser')
    expect(p.locator('#result tbody td').nth(1)).to_have_text('2')
    cmd('group')
    expect(p.locator('#result tbody tr')).to_have_count(2)
    cmd('clear-name')
    click('[data-segment="process-mode"][data-value="tree"]')
    expect(p.locator('.tree-name')).to_have_count(50)
    cmd('fold-all')
    expect(p.locator('.pager')).to_contain_text('of 99')
    cmd('unfold')
    expect(p.locator('.pager')).to_contain_text('of 105')
    go('services')
    p.locator('#search').fill('example')
    cmd('unit')
    cmd('unit-change')
    assert verify_op('service')['action']=='stop'
    cmd('unit-logs')
    p.wait_for_function("()=>window.calls.at(-1).target==='example.service'")
    expect(p.locator('#result')).to_contain_text('onerror=alert(9)')
    assert not p.locator('#result img').count()
    go('startup')
    p.locator('#search').fill('Example app')
    cmd('toggle-startup')
    assert verify_op('startup-change')['action']=='Disable'
    cmd('add-app')
    p.locator('#app-query').fill('editor')
    expect(p.locator('#app-list .pick')).to_have_count(1)
    p.keyboard.press('Enter')
    assert verify_op('startup-change')['target']=='editor.desktop'
    p.keyboard.press('Escape')
    click('[data-segment="startup"][data-value="boot"]')
    expect(p.locator('#result')).to_contain_text('1.200s')
    cmd('boot-unit')
    expect(p.locator('#search')).to_have_value('example.service')
    go('finder')
    p.locator('#filename').fill('record')
    p.keyboard.press('Enter')
    expect(p.locator('#result')).to_contain_text('record.mp4')
    cmd('inspect-folder')
    expect(p.locator('h1')).to_have_text('Storage')
    go('cleaner')
    cmd('refresh')
    p.locator('[data-pick]').first.check()
    expect(p.locator('#chosen')).to_contain_text('1 selected')
    cmd('cleanup')
    assert len(verify_op('cleanup')['items'])==1
    ss('cleaner')
    click('[data-segment="cleaner"][data-value="Trash"]')
    p.locator('[data-pick]').first.check()
    click('[data-cmd="cleanup"][data-value="Restore"]')
    assert verify_op('cleanup')['scope']=='Trash'
    click('[data-segment="cleaner"][data-value="System"]')
    cmd('system-cleanup')
    assert verify_op('system-cleanup')['target']=='apt'
    go('packages')
    cmd('uninstall')
    assert verify_op('uninstall')['target']=='package1'
    click('[data-segment="packages"][data-value="updates"]')
    expect(p.locator('#result')).to_contain_text('amd64')
    click('[data-segment="packages"][data-value="packages"]')
    go('sources')
    cmd('source-toggle')
    assert verify_op('source-change')['target']=='example'
    go('storage')
    cmd('home-folder')
    cmd('rescan')
    expect(p.locator('#analyzer')).to_contain_text('Share')
    click('#analyzer [data-cmd="folder"]')
    p.wait_for_function("()=>window.calls.at(-1).target==='/fake/home/Downloads'")
    p.keyboard.press('Control+k')
    p.locator('#quick-input').fill('hardware')
    p.keyboard.press('Enter')
    expect(p.locator('h1')).to_have_text('Hardware')
    p.evaluate("window.failOnce='services'")
    go('services')
    expect(p.locator('#result')).to_contain_text('Test failure')
    cmd('refresh')
    expect(p.locator('#result')).to_contain_text('example.service')
    for fmt in ['csv','json']:
        cmd('report')
        click(f'[data-cmd="export"][data-value="{fmt}"]')
        blob=verify_op('export')['contents']
        assert all(x not in blob for x in ['editor','example.service','wlan0','nvme','/fake','script'])
        if fmt=='json':
            assert len(json.loads(blob)['readings'])==61
        else:
            assert len(blob.splitlines())==62
    go('settings')
    p.locator('#tray-toggle').check()
    assert json.loads(verify_op('settings')['target'])['tray']
    p.locator('[data-select="interval"]').select_option('2')
    assert json.loads(verify_op('settings')['target'])['interval']==2
    p.locator('[data-select="theme"]').select_option('light')
    go('overview')
    ss('light')
    go('settings')
    cmd('reset-prefs')
    p.evaluate("() => {for(let i=0;i<4;i++)stationReceive(mockSample(i,{cpu:98}))}")
    go('alerts')
    expect(p.locator('.event-list')).to_contain_text('CPU usage')
    p.evaluate("stationReceive(mockSample(4,{cpu:12}))")
    expect(p.locator('.event-list')).to_contain_text('Resolved')
    p.evaluate("populate()")
    for width,height in [(1240,820),(1150,646),(960,630),(790,570),(650,470),(1590,970)]:
        p.set_viewport_size({'width':width,'height':height})
        for name in ['overview','resources','hardware','processes','storage','services','finder','cleaner','startup','journal','packages','sources','settings','alerts']:
            go(name)
            if width in (1150,650) and name in ('overview','resources','hardware','processes','services','journal','storage','packages','settings'):
                ss(name+'-'+str(width))
            check_width(p)
        assert not errors,errors
    browser.close()
    print('Passed keyboard navigation, action routing, export contents, alerts, escaping, failure recovery and 84 page sizes.')
