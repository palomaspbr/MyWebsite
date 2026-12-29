"""SEO + share cards for palomaliz.com.br (not published: tools/ is in .assetsignore).

    python tools/seo/build.py            # everything: card images, <head> tags, sitemap.xml, robots.txt
    python tools/seo/build.py --no-cards # only rewrite the tags / sitemap / robots (fast)

Edit tools/seo/pages.py (titles, descriptions, card text/photos), then run this and commit the changed files.

What it writes:
  static/og/<slug>.jpg  1200x630 share card (WhatsApp, Telegram, X, LinkedIn...), JPEG under ~300 KB.
  each page's <head>    one block between <!-- seo --> and <!-- /seo -->: title, description, canonical,
                        robots, Open Graph, Twitter card (+ JSON-LD Person on the home page), the visit counter
                        script (pages.py track=False to skip) and the Google verification tag. Older copies of
                        these tags elsewhere in the <head> are removed, so running it twice changes nothing.
  sitemap.xml           indexable pages, <lastmod> = date of the page's last git commit.
  robots.txt            allow everything except the APIs; points to the sitemap.
"""
import html, io, json, pathlib, re, subprocess, sys

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from pages import GOOGLE_SITE_VERIFICATION, PAGES, SITE  # noqa: E402

OG_DIR = ROOT / 'static' / 'og'
W, H = 1200, 630
MAX_BYTES = 300_000

# ---------------------------------------------------------------- card images

FONTS = (ROOT / 'static' / 'fonts').as_uri()


def photo_uri(p):
    return (ROOT / p).as_uri()


# Shrinks the title (and the text) until no line is wider than its column and the block fits the card.
FIT = """<script>
for (const el of document.querySelectorAll('h1, .text p')) {
  let size = parseFloat(getComputedStyle(el).fontSize);
  const box = el.closest('.text');
  while (size > 20 && (el.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight)) {
    size -= 2; el.style.fontSize = size + 'px';
  }
}
</script>"""


def notebook_html(c):
    """Notebook paper card, same look as loaf_tower/cover.png and the home cards."""
    photos = c.get('photos', [])
    title = html.escape(c['title'])
    text = html.escape(c.get('text', ''))
    size = 132 if len(c['title']) <= 10 else 112 if len(c['title']) <= 14 else 96
    text_w = 520 if len(photos) == 1 else 470 if photos else 900
    if len(photos) == 1:
        pol = f'''<figure class="pol one"><span class="tape"></span><img src="{photo_uri(photos[0])}"></figure>'''
    elif photos:
        pol = ''.join(f'<figure class="pol fan f{i}"><span class="tape"></span><img src="{photo_uri(p)}"></figure>'
                      for i, p in enumerate(photos))
    else:
        pol = ''
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: 'Caveat Brush'; src: url('{FONTS}/CaveatBrush-Regular.ttf'); }}
@font-face {{ font-family: 'Patrick Hand'; src: url('{FONTS}/PatrickHand-Regular.ttf'); }}
html, body {{ margin: 0; width: {W}px; height: {H}px; overflow: hidden; }}
body {{ position: relative; background: #fbf6e9;
  background-image: repeating-linear-gradient(180deg, transparent 0 40px, #c9dbe9 40px 42px); background-position: 0 22px; }}
.margin {{ position: absolute; left: 90px; top: 0; bottom: 0; width: 2px; background: #e8a0a0; }}
.text {{ position: absolute; left: 140px; top: 0; bottom: 0; width: {text_w}px; display: flex; flex-direction: column; justify-content: center; }}
.brand {{ font: 34px 'Patrick Hand'; color: #6d6259; margin: 0 0 6px; }}
h1 {{ margin: 0; font: {size}px/1.02 'Caveat Brush'; color: #2b2520; text-shadow: 6px 6px 0 #ffd43b; transform: rotate(-2deg); transform-origin: left; }}
.pen {{ display: block; width: 300px; height: 18px; margin: 14px 0 26px 4px; }}
p {{ margin: 0; font: 42px/1.25 'Patrick Hand'; color: #2b2520; }}
.url {{ position: absolute; left: 140px; bottom: 34px; font: 32px 'Patrick Hand'; color: #c0392b; }}
.pol {{ position: absolute; margin: 0; background: #fffdf6; padding: 16px 16px 54px; border: 3px solid #2b2520;
  box-shadow: 9px 10px 0 #2b2520; border-radius: 3px 6px 4px 5px; }}
.pol img {{ display: block; object-fit: cover; border: 2px solid #2b2520; }}
.pol.one {{ right: 64px; top: 84px; transform: rotate(3deg); }}
.pol.one img {{ width: 380px; height: 380px; }}
.pol.fan img {{ width: 220px; height: 220px; }}
.pol.f0 {{ right: 310px; top: 170px; transform: rotate(-7deg); }}
.pol.f1 {{ right: 170px; top: 50px; transform: rotate(4deg); }}
.pol.f2 {{ right: 44px; top: 250px; transform: rotate(-3deg); }}
.tape {{ position: absolute; left: 50%; top: -18px; width: 120px; height: 34px; margin-left: -60px;
  background: rgba(255, 212, 59, .7); border: 1px solid rgba(43,37,32,.25); transform: rotate(-4deg); }}
</style></head><body>
<div class="margin"></div>
<div class="text">
  <div class="brand">{'' if c['title'] == 'Paloma Liz' else 'Paloma Liz'}</div>
  <h1>{title}</h1>
  <svg class="pen" viewBox="0 0 300 18"><path d="M2 12 C 60 4, 140 14, 210 7 S 280 6, 298 10" fill="none" stroke="#c0392b" stroke-width="6" stroke-linecap="round"/></svg>
  <p>{text}</p>
</div>
<div class="url">palomaliz.com.br</div>
{pol}
{FIT}
</body></html>'''


def mediakit_html(c):
    """The media kit has its own dark purple look (mediakit/mediakit.css)."""
    photo = photo_uri(c['photos'][0])
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,500;0,700;1,900&display=block">
<style>
html, body {{ margin: 0; width: {W}px; height: {H}px; overflow: hidden; }}
body {{ background: radial-gradient(700px 500px at 90% -10%, rgba(140,82,255,.35), transparent 60%), #0b0716; color: #f5f1ff;
  font-family: Archivo, sans-serif; position: relative; }}
.text {{ position: absolute; left: 80px; top: 0; bottom: 0; width: 580px; display: flex; flex-direction: column; justify-content: center; }}
.kicker {{ color: #a78bfa; font-weight: 700; font-size: 26px; letter-spacing: .14em; text-transform: uppercase; margin: 0 0 18px; }}
h1 {{ margin: 0; padding-right: .12em; font: italic 900 124px/.9 Archivo; text-transform: uppercase; letter-spacing: -.02em;
  background: linear-gradient(100deg, #fff 30%, #a78bfa); -webkit-background-clip: text; background-clip: text; color: transparent; }}
.bar {{ width: 160px; height: 8px; border-radius: 4px; background: #8c52ff; margin: 30px 0 24px; }}
p {{ margin: 0; font-size: 30px; line-height: 1.35; color: #d6c2ff; font-weight: 500; }}
p b {{ color: #fff; }}
.url {{ position: absolute; left: 80px; bottom: 36px; color: #b8acdf; font-size: 24px; font-weight: 500; }}
.photo {{ position: absolute; right: 70px; top: 55px; width: 400px; height: 500px; border-radius: 28px; overflow: hidden;
  transform: rotate(2deg); box-shadow: 0 30px 80px rgba(94,23,235,.5); }}
.photo img {{ width: 100%; height: 100%; object-fit: cover; }}
.frame {{ position: absolute; right: 84px; top: 41px; width: 400px; height: 500px; border: 3px solid #8c52ff; border-radius: 32px; transform: rotate(-2deg); }}
</style></head><body>
<div class="frame"></div><div class="photo"><img src="{photo}"></div>
<div class="text">
  <div class="kicker">Media Kit · Atleta de Parkour</div>
  <h1>Paloma<br>Liz</h1>
  <div class="bar"></div>
  <p><b>Seleção Brasileira</b> · <b>11ª no mundo</b><br>SPL5 Parkour World Championships 2026</p>
</div>
<div class="url">palomaliz.com.br/mediakit</div>
{FIT}
</body></html>'''


def save_jpeg(png_bytes, dest):
    from PIL import Image
    im = Image.open(io.BytesIO(png_bytes)).convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.LANCZOS)
    for q in (88, 84, 80, 75, 70):
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
        if buf.tell() <= MAX_BYTES:
            break
    dest.write_bytes(buf.getvalue())
    return buf.tell(), q


def render_cards():
    from playwright.sync_api import sync_playwright
    OG_DIR.mkdir(parents=True, exist_ok=True)
    jobs = []
    for p in PAGES:
        if p.get('card'):
            jobs.append((p['slug'], p['card']))
        if p.get('card_only'):
            c = dict(p['card_only'])
            jobs.append((c.pop('slug'), c))
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        page = b.new_page(viewport={'width': W, 'height': H})
        for slug, c in jobs:
            dest = OG_DIR / f'{slug}.jpg'
            if c['kind'] == 'copy':
                size, q = save_jpeg((ROOT / c['src']).read_bytes(), dest)
            else:
                doc = notebook_html(c) if c['kind'] == 'notebook' else mediakit_html(c)
                tmp = OG_DIR / f'_{slug}.html'
                tmp.write_text(doc, encoding='utf-8')
                try:
                    page.goto(tmp.as_uri())
                    page.evaluate('document.fonts.ready')
                    page.wait_for_load_state('networkidle')
                    page.wait_for_timeout(200)
                    size, q = save_jpeg(page.screenshot(clip={'x': 0, 'y': 0, 'width': W, 'height': H}), dest)
                finally:
                    tmp.unlink()
            print(f'card  {dest.relative_to(ROOT)}  {size // 1024} KB (q{q})')
        b.close()

# ---------------------------------------------------------------- <head> tags

OLD_TAGS = [
    r'<title>[\s\S]*?</title>',
    r'<meta\s+name="description"[^>]*>',
    r'<meta\s+name="robots"[^>]*>',
    r'<meta\s+property="og:[^"]*"[^>]*>',
    r'<meta\s+name="twitter:[^"]*"[^>]*>',
    r'<link\s+rel="canonical"[^>]*>',
    r'<script type="application/ld\+json">[\s\S]*?</script>',
]
BLOCK_RE = re.compile(r'[ \t]*<!-- seo -->[\s\S]*?<!-- /seo -->\n?')


def attr(v):
    return html.escape(v, quote=True)


def head_block(p, indent, old_title):
    url = SITE + p['path']
    title = p.get('title') or old_title
    og_title = p.get('og_title') or title
    desc = p['desc']
    og_desc = p.get('og_desc') or desc
    image = p.get('image') or f"{p['slug']}.jpg"
    img_url = f'{SITE}/static/og/{image}'
    alt = f'{og_title} · palomaliz.com.br'
    robots = 'noindex, nofollow' if p.get('nofollow') else 'noindex' if p.get('index') is False else 'index, follow, max-image-preview:large'
    other = 'pt_BR' if p['lang'] == 'en_US' else 'en_US'
    lines = [
        '<!-- seo -->',
        f'<title>{html.escape(title, quote=False)}</title>',
        f'<meta name="description" content="{attr(desc)}">',
        f'<meta name="robots" content="{robots}">',
        f'<link rel="canonical" href="{url}">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Paloma Liz">',
        f'<meta property="og:locale" content="{p["lang"]}">',
    ]
    if p['path'] == '/mediakit/':
        lines.append(f'<meta property="og:locale:alternate" content="{other}">')
    lines += [
        f'<meta property="og:title" content="{attr(og_title)}">',
        f'<meta property="og:description" content="{attr(og_desc)}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img_url}">',
        '<meta property="og:image:type" content="image/jpeg">',
        f'<meta property="og:image:width" content="{W}">',
        f'<meta property="og:image:height" content="{H}">',
        f'<meta property="og:image:alt" content="{attr(alt)}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{attr(og_title)}">',
        f'<meta name="twitter:description" content="{attr(og_desc)}">',
        f'<meta name="twitter:image" content="{img_url}">',
        f'<meta name="twitter:image:alt" content="{attr(alt)}">',
    ]
    if p['path'] == '/':
        ld = {
            '@context': 'https://schema.org',
            '@graph': [
                {'@type': 'WebSite', '@id': SITE + '/#website', 'url': SITE + '/', 'name': 'Paloma Liz',
                 'inLanguage': 'en'},
                {'@type': 'Person', '@id': SITE + '/#paloma', 'name': 'Paloma Liz', 'url': SITE + '/',
                 'image': img_url,
                 'jobTitle': 'XR developer, game developer and parkour athlete',
                 'alumniOf': {'@type': 'CollegeOrUniversity', 'name': 'Universidade de São Paulo'},
                 'sameAs': ['https://github.com/palomaspbr',
                            'https://www.linkedin.com/in/paloma-liz-huebner-botana-2a0456252/',
                            'https://www.instagram.com/palomita_liz/']},
            ],
        }
        lines.append('<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + '</script>')
        if GOOGLE_SITE_VERIFICATION:
            lines.append(f'<meta name="google-site-verification" content="{attr(GOOGLE_SITE_VERIFICATION)}">')
    if p.get('track', True):
        # Anonymous visit counter for /painel/ (static/visit.js; notice at /privacidade/).
        lines.append('<script src="/static/visit.js" defer></script>')
    lines.append('<!-- /seo -->')
    return ''.join(indent + l + '\n' for l in lines)


def update_page(p):
    f = ROOT / p['file']
    s = f.read_text(encoding='utf-8')
    head_end = s.index('</head>')
    head, rest = s[:head_end], s[head_end:]
    m = re.search(r'<title>([\s\S]*?)</title>', head)
    old_title = html.unescape(m.group(1).strip()) if m else ''
    head = BLOCK_RE.sub('', head)
    # Where the block goes: right after the viewport meta (or charset).
    anchor = re.search(r'^([ \t]*)<meta\s+name="viewport"[^>]*>\n', head, re.M) or re.search(r'^([ \t]*)<meta\s+charset[^>]*>\n', head, re.M)
    indent = anchor.group(1)
    # Drop old copies of the tags (whole lines, so no blank lines are left behind).
    for pat in OLD_TAGS:
        head = re.sub(r'^[ \t]*' + pat + r'[ \t]*\n', '', head, flags=re.M)
        head = re.sub(pat, '', head)
    anchor = re.search(r'^([ \t]*)<meta\s+name="viewport"[^>]*>\n', head, re.M) or re.search(r'^([ \t]*)<meta\s+charset[^>]*>\n', head, re.M)
    head = head[:anchor.end()] + head_block(p, indent, old_title) + head[anchor.end():]
    new = head + rest
    if new != s:
        f.write_text(new, encoding='utf-8', newline='')
        print(f'tags  {p["file"]}')

# ---------------------------------------------------------------- sitemap / robots


def last_commit_date(path):
    out = subprocess.run(['git', 'log', '-1', '--format=%cs', '--', path], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return out or None


def write_sitemap():
    rows = []
    for p in PAGES:
        if p.get('index') is False:
            continue
        lastmod = last_commit_date(p['file'])
        rows.append(f'  <url>\n    <loc>{SITE}{p["path"]}</loc>\n' + (f'    <lastmod>{lastmod}</lastmod>\n' if lastmod else '') + '  </url>\n')
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(rows) + '</urlset>\n'
    (ROOT / 'sitemap.xml').write_text(xml, encoding='utf-8', newline='\n')
    print(f'sitemap.xml  {len(rows)} pages')


def write_robots():
    txt = ('# palomaliz.com.br (made by tools/seo/build.py)\n'
           '# Pages that should stay out of Google use <meta name="robots" content="noindex"> instead of being\n'
           '# blocked here, so crawlers can read that tag (and apps can still show link previews).\n'
           'User-agent: *\n'
           'Allow: /\n'
           'Disallow: /jiujitsu/api/\n'
           'Disallow: /loaf_tower/api/\n'
           'Disallow: /karaoke/api/\n'
           'Disallow: /latex/api/\n'
           'Disallow: /mydrive/api/\n'
           'Disallow: /painel/api/\n'
           'Disallow: /trips/api/\n'
           '\n'
           f'Sitemap: {SITE}/sitemap.xml\n')
    (ROOT / 'robots.txt').write_text(txt, encoding='utf-8', newline='\n')
    print('robots.txt')


if __name__ == '__main__':
    if '--no-cards' not in sys.argv:
        render_cards()
    for p in PAGES:
        update_page(p)
    write_sitemap()
    write_robots()
