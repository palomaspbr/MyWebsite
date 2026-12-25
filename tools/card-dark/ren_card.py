"""Draws the Ren project card (800x600, notebook style) in light and dark.

    python -I tools/card-dark/ren_card.py   ->  static/media/ren/card.png + card-dark.png

The drawing is plain SVG below; the two themes only swap the colours (same palettes as static/style.css).
Run tools/seo/images.py afterwards to refresh the .webp copies the pages use.
"""
import pathlib, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = (ROOT / 'static' / 'fonts').as_uri()
OUT = ROOT / 'static' / 'media' / 'ren'

THEMES = {
    'card': dict(paper='#fbf6e9', line='#c9dbe9', margin='#e8a0a0', ink='#2b2520', red='#c0392b',
                 frame='#2b2520', frameStroke='#2b2520', screen='#fffdf6', soft='#6d6259', cloud='#ffffff'),
    'card-dark': dict(paper='#0d1117', line='rgba(200,210,240,0.08)', margin='rgba(255,122,168,0.38)', ink='#f0f6fc',
                      red='#ff7aa8', frame='#1d2537', frameStroke='#f0f6fc', screen='#fffdf6', soft='#a3adc2',
                      cloud='#1d2537'),
}

SVG = r'''
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <!-- title -->
  <text x="98" y="140" class="brush" font-size="128" fill="var(--ink)" transform="rotate(-3 98 140)">Ren</text>
  <path d="M96 172 C 140 160, 200 172, 262 162 S 300 160, 312 164" fill="none" stroke="var(--red)" stroke-width="7" stroke-linecap="round"/>
  <text x="104" y="214" class="hand" font-size="27" fill="var(--soft)">my assistant on WhatsApp</text>

  <!-- puffer fish (faces left, tail on the right) -->
  <g transform="translate(570 126) rotate(-6)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M64 -4 C 92 -34, 116 -26, 110 -2 C 116 22, 92 32, 64 4" fill="#ffdeeb"/>
    <g fill="#ffd43b" stroke-width="3">
      <path d="M-10 -62 L -4 -80 L 4 -62 Z"/><path d="M26 -58 L 38 -74 L 40 -54 Z"/><path d="M52 -38 L 70 -46 L 62 -28 Z"/>
      <path d="M-42 -52 L -50 -70 L -30 -60 Z"/><path d="M-64 -26 L -82 -30 L -68 -12 Z"/>
      <path d="M-58 40 L -72 52 L -50 52 Z"/><path d="M-22 60 L -24 78 L -8 64 Z"/><path d="M18 60 L 26 76 L 32 56 Z"/><path d="M50 42 L 66 52 L 60 32 Z"/>
    </g>
    <ellipse cx="0" cy="0" rx="74" ry="64" fill="#ffd43b"/>
    <g fill="#e9b949" stroke="none"><circle cx="12" cy="-38" r="5"/><circle cx="34" cy="-22" r="4"/><circle cx="-6" cy="-48" r="3.5"/><circle cx="40" cy="22" r="4"/><circle cx="20" cy="40" r="3.5"/></g>
    <path d="M2 4 C 22 -8, 34 10, 20 24 C 10 22, 2 14, 2 4 Z" fill="#ffdeeb" stroke-width="3"/>
    <ellipse cx="-72" cy="12" rx="8" ry="10" fill="#ffdeeb" stroke-width="3.5"/>
    <circle cx="-36" cy="-16" r="15" fill="#fff"/>
    <circle cx="-40" cy="-14" r="7" fill="#2b2520" stroke="none"/>
    <circle cx="-42" cy="-18" r="2.4" fill="#fff" stroke="none"/>
    <circle cx="-46" cy="16" r="7" fill="#ffdeeb" stroke="none" opacity=".9"/>
  </g>
  <text x="640" y="244" class="hand" font-size="24" fill="var(--soft)" transform="rotate(-4 640 244)">hi, I'm Ren!</text>

  <!-- phone -->
  <g stroke-linejoin="round" stroke-linecap="round">
    <rect x="96" y="250" width="230" height="330" rx="34" fill="var(--frame)" stroke="var(--frameStroke)" stroke-width="5"/>
    <rect x="114" y="282" width="194" height="276" rx="14" fill="var(--screen)" stroke="#2b2520" stroke-width="3"/>
    <rect x="182" y="264" width="58" height="7" rx="3.5" fill="var(--screen)" stroke="none" opacity=".85"/>
    <!-- chat header -->
    <path d="M114 296 C 114 288, 120 282, 128 282 L 294 282 C 302 282, 308 288, 308 296 L 308 316 L 114 316 Z" fill="#d3f9d8" stroke="#2b2520" stroke-width="3"/>
    <circle cx="136" cy="299" r="9" fill="#ffdeeb" stroke="#2b2520" stroke-width="2.5"/>
    <path d="M152 300 L 220 300" stroke="#2b2520" stroke-width="4"/>
    <!-- her message -->
    <path d="M168 330 L 296 330 C 300 330, 302 332, 302 336 L 302 362 C 302 366, 300 368, 296 368 L 168 368 C 164 368, 162 366, 162 362 L 162 336 C 162 332, 164 330, 168 330 Z" fill="#d3f9d8" stroke="#2b2520" stroke-width="2.5"/>
    <text x="172" y="356" class="hand" font-size="19" fill="#2b2520">/ren sum it up</text>
    <!-- Ren's answer -->
    <path d="M126 380 L 266 380 C 270 380, 272 382, 272 386 L 272 452 C 272 456, 270 458, 266 458 L 126 458 C 122 458, 120 456, 120 452 L 120 386 C 120 382, 122 380, 126 380 Z" fill="#fff" stroke="#2b2520" stroke-width="2.5"/>
    <text x="130" y="404" class="hand" font-size="18" fill="#c0392b">Ren:</text>
    <path d="M172 399 L 256 399 M130 420 L 258 420 M130 438 L 226 438" stroke="#9aa4b1" stroke-width="5"/>
    <!-- confirmation -->
    <path d="M196 470 L 296 470 C 300 470, 302 472, 302 476 L 302 500 C 302 504, 300 506, 296 506 L 196 506 C 192 506, 190 504, 190 500 L 190 476 C 190 472, 192 470, 196 470 Z" fill="#d3f9d8" stroke="#2b2520" stroke-width="2.5"/>
    <text x="200" y="495" class="hand" font-size="18" fill="#2b2520">/ren ok 4821</text>
    <path d="M136 524 L 148 536 L 172 512" fill="none" stroke="#2e9e4f" stroke-width="6"/>
    <path d="M186 530 L 280 530" stroke="#d8cfc0" stroke-width="7"/>
  </g>

  <!-- cloud with the VM -->
  <g stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M492 408 C 462 408, 452 372, 478 362 C 474 328, 516 314, 536 336 C 548 304, 604 304, 612 340 C 640 328, 672 352, 660 380 C 684 388, 680 412, 656 412 Z" fill="var(--cloud)"/>
    <rect x="530" y="352" width="86" height="22" rx="5" fill="#d0ebff"/>
    <rect x="530" y="378" width="86" height="22" rx="5" fill="#d0ebff"/>
    <circle cx="544" cy="363" r="3.5" fill="#2e9e4f" stroke="none"/><circle cx="544" cy="389" r="3.5" fill="#2e9e4f" stroke="none"/>
    <path d="M560 363 L 600 363 M560 389 L 600 389" stroke-width="3"/>
  </g>
  <text x="530" y="440" class="hand" font-size="22" fill="var(--soft)">24/7, for free</text>

  <!-- dashed link phone <-> cloud -->
  <path d="M340 400 C 380 370, 420 368, 456 380" fill="none" stroke="var(--ink)" stroke-width="3.5" stroke-dasharray="9 9" stroke-linecap="round"/>
  <path d="M444 368 L 458 381 L 442 390" fill="none" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- what it reaches: mail, instagram, PC -->
  <g stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M520 470 L 560 492 M608 470 L 610 492 M690 470 L 662 492" fill="none" stroke-dasharray="6 7"/>
    <!-- envelope -->
    <g transform="translate(500 500) rotate(-5)"><rect x="0" y="0" width="64" height="44" rx="5" fill="#ffdeeb"/><path d="M2 4 L 32 26 L 62 4" fill="none"/></g>
    <!-- camera (instagram-like) -->
    <g transform="translate(588 498) rotate(4)"><rect x="0" y="0" width="48" height="48" rx="14" fill="#fff2a8"/><circle cx="24" cy="24" r="10" fill="none"/><circle cx="37" cy="11" r="2.5" fill="#2b2520" stroke="none"/></g>
    <!-- laptop -->
    <g transform="translate(662 502) rotate(-3)"><rect x="6" y="0" width="70" height="40" rx="4" fill="#d0ebff"/><path d="M0 46 L 82 46 L 76 54 L 6 54 Z" fill="#b8bcc4"/></g>
  </g>

  <!-- sparkles -->
  <g stroke="var(--ink)" stroke-width="3" stroke-linecap="round">
    <path d="M420 74 L 420 94 M410 84 L 430 84"/><path d="M740 300 L 740 318 M731 309 L 749 309"/><path d="M372 250 L 372 264 M365 257 L 379 257"/>
  </g>
</svg>'''


def page(c):
    vars_ = ''.join(f'--{k}: {v}; ' for k, v in c.items())
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: 'Caveat Brush'; src: url('{FONTS}/CaveatBrush-Regular.ttf'); }}
@font-face {{ font-family: 'Patrick Hand'; src: url('{FONTS}/PatrickHand-Regular.ttf'); }}
:root {{ {vars_} }}
html, body {{ margin: 0; width: 800px; height: 600px; overflow: hidden; }}
body {{ background-color: var(--paper);
  background-image: linear-gradient(90deg, transparent 58px, var(--margin) 58px, var(--margin) 60px, transparent 60px),
                    repeating-linear-gradient(180deg, transparent 0 31px, var(--line) 31px 32px); }}
svg {{ display: block; }}
.brush {{ font-family: 'Caveat Brush'; }}
.hand {{ font-family: 'Patrick Hand'; }}
</style></head><body>{SVG}</body></html>'''


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        pg = b.new_page(viewport={'width': 800, 'height': 600})
        for name, colours in THEMES.items():
            tmp = OUT / f'_{name}.html'
            tmp.write_text(page(colours), encoding='utf-8')
            try:
                pg.goto(tmp.as_uri())
                pg.evaluate('document.fonts.ready')
                pg.wait_for_timeout(300)
                pg.screenshot(path=str(OUT / f'{name}.png'))
            finally:
                tmp.unlink()
            print(f'{name}.png')
        b.close()
