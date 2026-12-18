"""WebP images + width/height/lazy loading for the portfolio pages (not published: tools/ is in .assetsignore).

    python tools/seo/images.py

For every <img> with a local .png/.jpg/.jpeg src in PAGES below (and the photos listed in mediakit.js):
  - writes a .webp next to the original (originals stay: the share cards and card tools use them),
  - points the page at the .webp,
  - adds width/height (real size, so the page doesn't jump while loading), decoding="async",
    and loading="lazy" except for the first images of the page (EAGER), which the visitor sees right away.
Re-running is safe: a .webp is rebuilt only if its original is newer, and tags that are already done stay as they are.
After changing an original image (e.g. regenerating a card.png), run this again.
"""
import pathlib, re, sys

sys.stdout.reconfigure(encoding='utf-8')
from PIL import Image  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
ROOT = pathlib.Path(__file__).resolve().parents[2]

PAGES = ['index.html', 'cookie.html', 'mediakit/index.html'] + \
        [str(p.relative_to(ROOT)).replace('\\', '/') for p in sorted((ROOT / 'customprojects').glob('*/index.html'))]
JS_FILES = ['mediakit/mediakit.js']  # photo paths in JS (the media kit's 2026 timeline)

# How many <img> at the top of each page load right away (the rest wait until they are near the screen).
EAGER = {'index.html': 3, 'mediakit/index.html': 1}
EAGER_DEFAULT = 1

MAX_SIDE = 2000        # photos bigger than this are scaled down (they are shown at most ~800 px wide)
PHOTO_QUALITY = 80
DRAWING_QUALITY = 88
# Pixel art drawn at 16x: shrink back to 1 art pixel = 1 image pixel (exact, nothing lost).
PIXEL_ART = {'static/media/treasureisland/idleleft.png': 16, 'static/media/treasureisland/idledown.png': 16}


def to_webp(src_rel):
    src = ROOT / src_rel
    dst = src.with_suffix('.webp')
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        with Image.open(dst) as im:
            return dst, im.size
    im = Image.open(src)
    im.load()
    if src_rel in PIXEL_ART:
        f = PIXEL_ART[src_rel]
        im = im.resize((im.width // f, im.height // f), Image.NEAREST)
    elif max(im.size) > MAX_SIDE:
        k = MAX_SIDE / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    if src.suffix.lower() in ('.jpg', '.jpeg'):
        im = im.convert('RGB')
        im.save(dst, 'WEBP', quality=PHOTO_QUALITY, method=6)
    else:
        im = im.convert('RGBA') if 'A' in im.getbands() or im.mode == 'P' else im.convert('RGB')
        lossless = ROOT / '_tmp_lossless.webp'
        im.save(lossless, 'WEBP', lossless=True, method=6)
        im.save(dst, 'WEBP', quality=DRAWING_QUALITY, method=6)
        # Keep it lossless (crisp lines, pixel art) unless that costs a lot more.
        if lossless.stat().st_size <= dst.stat().st_size * 1.25:
            lossless.replace(dst)
        else:
            lossless.unlink()
    print(f'webp  {src_rel}  {src.stat().st_size // 1024} KB -> {dst.stat().st_size // 1024} KB  {im.size[0]}x{im.size[1]}')
    return dst, im.size


def local_raster(src):
    return src.startswith('/static/') and src.lower().endswith(('.png', '.jpg', '.jpeg'))


def fix_tag(tag, eager):
    m = re.search(r'\bsrc="([^"]+)"', tag)
    if not m:
        return tag
    src = m.group(1)
    if local_raster(src):
        dst, (w, h) = to_webp(src.lstrip('/'))
        tag = tag.replace(f'src="{src}"', f'src="{src.rsplit(".", 1)[0]}.webp"')
    elif src.endswith('.webp') and src.startswith('/static/'):
        with Image.open(ROOT / src.lstrip('/')) as im:
            w, h = im.size
    else:
        return tag
    end = '/>' if tag.endswith('/>') else '>'
    body = tag[: -len(end)].rstrip()
    if 'width=' not in body:
        body += f' width="{w}" height="{h}"'
    if 'decoding=' not in body:
        body += ' decoding="async"'
    if 'loading=' not in body and not eager:
        body += ' loading="lazy"'
    if eager:
        body = re.sub(r'\s+loading="lazy"', '', body)
    return body + end


def fix_page(rel):
    f = ROOT / rel
    s = f.read_text(encoding='utf-8')
    body_at = s.index('<body')
    count = 0
    eager_n = EAGER.get(rel, EAGER_DEFAULT)

    def repl(m):
        nonlocal count
        tag = m.group(0)
        # Dark twins of the cards (class dark-img) are hidden in light mode; they never count as "first".
        is_twin = 'dark-img' in tag
        eager = (not is_twin) and count < eager_n
        if not is_twin:
            count += 1
        return fix_tag(tag, eager)

    new = s[:body_at] + re.sub(r'<img\b[^>]*>', repl, s[body_at:])
    if new != s:
        f.write_text(new, encoding='utf-8', newline='')
        print(f'tags  {rel}')


def fix_js(rel):
    f = ROOT / rel
    s = f.read_text(encoding='utf-8')

    def repl(m):
        src = m.group(1)
        to_webp(src.lstrip('/'))
        return f"'{src.rsplit('.', 1)[0]}.webp'"

    new = re.sub(r"'(/static/media/[^']+\.(?:png|jpe?g))'", repl, s)
    if new != s:
        f.write_text(new, encoding='utf-8', newline='')
        print(f'js    {rel}')


if __name__ == '__main__':
    for p in PAGES:
        fix_page(p)
    for j in JS_FILES:
        fix_js(j)
