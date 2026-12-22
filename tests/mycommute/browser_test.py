"""MyCommute in a real Chrome, against the real Transitous router (needs internet; about 10 trip searches).

    npx wrangler@4 dev --port 8790 --ip 127.0.0.1
    python -I tests/mycommute/browser_test.py [http://127.0.0.1:8790] [screenshot_dir]

SPTrans live arrivals are faked here (no token needed). Uses public landmarks only: keep personal trips out of this file.
"""
import json, re, sys
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8790'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
AXE = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js'
fails = []


def check(name, ok, info=''):
    print(('ok   ' if ok else 'FAIL ') + name, info if not ok else '')
    if not ok:
        fails.append(name)


def next_weekday(hour):
    d = datetime.now() + timedelta(days=1)
    while d.weekday() > 4:
        d += timedelta(days=1)
    return d.strftime('%Y-%m-%d') + f'T{hour:02d}:00'


def axe(page, name):
    page.add_script_tag(url=AXE)
    bad = page.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','best-practice']})).violations.map(v => v.id + ': ' + v.nodes.slice(0,3).map(n => n.target.join(' ')).join(' | '))")
    check('axe ' + name, not bad, bad)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, locale='pt-BR', timezone_id='America/New_York',
                              geolocation={'latitude': -23.5613, 'longitude': -46.6565}, permissions=['geolocation'], color_scheme='light')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '503' not in m.text else None)

    def shot(name):
        if SHOTS:
            page.wait_for_timeout(1500)
            page.screenshot(path=f'{SHOTS}/{name}.png', full_page=True)

    def pick(field, text):
        page.fill(f'#p-{field}', text)
        page.wait_for_selector(f'#o-{field} li[id]', timeout=30000)
        page.click(f'#o-{field} li[id] >> nth=0')

    def results():
        page.wait_for_selector('#results .item, #results [role=alert]', timeout=90000)
        return page.locator('#results .item').all_inner_texts()

    page.goto(BASE + '/mycommute/')
    axe(page, 'start')
    shot('start')
    page.click('#plan-btn')
    check('asks for places first', page.locator('.toast.error').count() == 1)

    # Search: a business and a street number (from data/), and a station (from the router)
    for text, first in (('tracer parkour santana', 'Tracer Parkour'), ('rua doutor zuquim 859', 'Rua Doutor Zuquim, 859'), ('metrô santana', 'Santana')):
        page.fill('#p-to', '')
        page.fill('#p-to', text)
        page.wait_for_selector('#o-to li[id]', timeout=30000)
        got = page.locator('#o-to li[id]').first.inner_text()
        check(f'search: {text}', got.startswith(first + '\n') or got.startswith(first), got)
        shot('search-' + text.split()[0])

    # Rush hour: metro line 1 must appear (the router alone hides it), with São Paulo time on a New York device.
    pick('from', 'Praça da Sé')
    pick('to', 'Terminal Santana')
    page.select_option('#when', 'leave')
    page.fill('#at', next_weekday(8))
    page.click('#plan-btn')
    items = results()
    print('\n'.join('     ' + re.sub(r'\s+', ' ', i) for i in items))
    check('rush hour offers metro L1', any('METRÔ L1' in i for i in items))
    check('times are São Paulo times', all(re.search(r'0[789]:\d\d', i) for i in items), items)
    axe(page, 'results')
    shot('results')

    page.click('#results .item >> nth=0')
    page.wait_for_selector('#trip-map .leaflet-interactive', timeout=30000)
    check('trip has steps', page.locator('#trip .step').count() >= 2)
    axe(page, 'trip')
    shot('trip')
    page.click('#trip [data-save]')
    page.go_back()
    check('back returns to the results', page.locator('#results .item').first.is_visible())
    page.click('#later')
    page.wait_for_function("t => !document.querySelector('#later')?.disabled && document.querySelector('#results .item')?.innerText !== t", arg=page.locator('#results .item').first.inner_text(), timeout=90000)
    check('later trips load', page.locator('#results .item').count() > 0)

    page.select_option('#when', 'arrive')
    page.fill('#at', next_weekday(9))
    page.click('#plan-btn')
    page.wait_for_selector('#results .spin', state='detached', timeout=90000)
    ends = [re.search(r'→ (\d\d:\d\d)', i).group(1) for i in results()]
    check('arrive by 09:00', ends and all(e <= '09:00' for e in ends), ends)

    # Saved trip and way back, after a reload
    page.reload()
    page.click('#tab-saved')
    check('saved trip survives a reload', page.locator('#saved [data-trip]').count() == 2)
    axe(page, 'saved')
    page.click('#saved [data-rev]')
    check('way back swaps the places', 'Santana' in page.input_value('#p-from'))
    results()

    # Share link: opens and searches; nothing personal stays in the address bar
    page.goto('about:blank')
    page.goto(BASE + '/mycommute/#f=-23.55050,-46.63330,Pra%C3%A7a+da+S%C3%A9&t=-23.56145,-46.65655,%3Cimg+src%3Dx+onerror%3Dalert(1)%3E')
    check('share link finds routes', len(results()) > 0)
    check('link text is never HTML', page.locator('#results img, #trip img').count() == 0 and '#' not in page.url)

    # Stops near me, then a board with one faked live line
    page.click('#tab-stops')
    page.click('#near-btn')
    page.wait_for_selector('#stop-list .item', timeout=30000)
    shot('near')
    axe(page, 'near')
    seen = {}

    def fake_live(route):
        seen['url'] = route.request.url
        route.fulfill(status=200, content_type='application/json', body=json.dumps(
            {'now': '10:00', 'lines': [{'code': 'TEST-10', 'to': 'Fake', 'dir': 1, 'buses': [{'at': '10:04', 'accessible': True}]}]}))
    page.route('**/mycommute/api/live*', fake_live)
    page.reload()
    page.click('#tab-stops')
    pick('stop', 'Av. Paulista, 1578')
    page.wait_for_selector('#board .arrivals, #stop-list .item', timeout=30000)
    if page.locator('#stop-list .item').count():
        page.click('#stop-list .item >> nth=0')
        page.wait_for_selector('#board .arrivals', timeout=30000)
    check('live bus is shown', page.locator('#board .live').count() >= 1 and '4 min' in page.inner_text('#board'), page.inner_text('#board')[:300])
    page.click('#board [data-save]')
    shot('board')
    axe(page, 'board')

    # Map picker, English, dark
    page.click('#tab-go')
    page.click('[data-place=from] .map')
    page.wait_for_selector('#pick .leaflet-tile-loaded', timeout=30000)
    shot('pick')
    page.click('#pick-ok')
    page.wait_for_function("document.querySelector('#p-from').value !== ''")
    check('map point fills the field', page.input_value('#p-from').startswith('Ponto no mapa'))
    page.click('#lang-btn')
    page.click('#theme-btn')
    check('English', page.inner_text('#plan-btn').strip() == 'Find routes')
    page.wait_for_timeout(500)  # colour transitions
    axe(page, 'dark, English')
    pick('to', 'Praça da Sé')
    page.click('#plan-btn')
    results()
    page.click('#results .item >> nth=0')
    page.wait_for_selector('#trip-map .leaflet-interactive', timeout=30000)
    axe(page, 'dark trip')
    shot('trip-dark')
    wide = page.evaluate('document.documentElement.scrollWidth - innerWidth')
    check('no sideways scroll on a phone', wide <= 0, wide)

    # Installable and opens offline
    page.unroute('**/mycommute/api/live*')
    page.evaluate('navigator.serviceWorker.ready.then(() => 1)')
    cdp = ctx.new_cdp_session(page)
    problems = [e['errorId'] for e in cdp.send('Page.getInstallabilityErrors')['installabilityErrors']]
    check('installable', not [p for p in problems if p != 'in-incognito'], problems)
    check('no page errors', not errors, errors)
    ctx.set_offline(True)
    page.goto(BASE + '/mycommute/?v=saved')
    check('opens offline with saved items', page.locator('#saved .item').count() == 2)
    ctx.set_offline(False)
    browser.close()

print('\nFAILED: ' + ', '.join(fails) if fails else '\nall passed')
sys.exit(bool(fails))
