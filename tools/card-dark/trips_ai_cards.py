"""Draws the home cards (800x600, light + dark) of Trips of the Year and AI Research.

    python tools/card-dark/trips_ai_cards.py   ->  static/media/{trips,airesearch}/card(.png/-dark.png)

Same palettes and page as ren_card.py. The webp copies the pages use are written too.
"""
import pathlib, sys
from PIL import Image
from playwright.sync_api import sync_playwright
import ren_card

ROOT = pathlib.Path(__file__).resolve().parents[2]

def sheet(title, sub, body, width):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <text x="98" y="122" class="brush" font-size="92" fill="var(--ink)" transform="rotate(-2 98 122)">{title}</text>
  <path d="M98 146 C 200 134, 320 150, {width} 136" fill="none" stroke="var(--red)" stroke-width="7" stroke-linecap="round"/>
  <text x="102" y="190" class="hand" font-size="30" fill="var(--soft)">{sub}</text>{body}</svg>'''

TRIPS = sheet('Trips of the Year', 'one globe, one year, one little plane', '''
  <g stroke="#2b2520" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="400" cy="574" rx="150" ry="9" fill="rgba(0,0,0,.18)" stroke="none"/>
    <circle cx="400" cy="396" r="172" fill="#74b9ee" stroke="var(--ink)" stroke-width="5"/>
    <g fill="#b2dd9c" stroke-width="3">
      <path d="M268 286 C 300 250, 356 232, 386 238 C 396 262, 372 270, 376 290 C 360 306, 350 300, 342 322 C 330 330, 318 322, 306 330 C 288 322, 256 330, 246 326 C 250 312, 258 298, 268 286 Z"/>
      <path d="M326 352 C 350 340, 384 356, 402 376 C 424 384, 416 408, 398 424 C 388 446, 374 462, 362 498 C 350 506, 346 478, 344 452 C 330 428, 310 412, 312 388 C 314 372, 316 360, 326 352 Z"/>
      <path d="M474 330 C 500 314, 536 322, 560 344 C 572 372, 572 402, 556 424 C 544 454, 528 474, 512 478 C 500 456, 506 430, 494 412 C 474 408, 456 392, 458 366 C 460 350, 464 338, 474 330 Z"/>
      <path d="M470 246 C 498 250, 520 266, 538 286 C 540 300, 516 296, 504 304 C 488 300, 474 306, 466 294 C 470 280, 456 262, 470 246 Z"/>
    </g>
    <path d="M382 416 C 396 330, 440 282, 496 280" fill="none" stroke="#fff" stroke-width="11"/>
    <path d="M382 416 C 396 330, 440 282, 496 280" fill="none" stroke="#1971c2" stroke-width="6"/>
    <path d="M382 416 C 330 380, 292 330, 288 296" fill="none" stroke="#fff" stroke-width="11"/>
    <path d="M382 416 C 330 380, 292 330, 288 296" fill="none" stroke="#1971c2" stroke-width="6"/>
    <circle cx="382" cy="416" r="9" fill="#ffd43b"/><circle cx="496" cy="280" r="9" fill="#ffd43b"/><circle cx="288" cy="296" r="9" fill="#ffd43b"/>
    <g transform="translate(424 316) rotate(-48) scale(2.1)"><path stroke-width="2.2" d="M19 0 C17 -3 12 -3.4 6 -3.4 L-4 -16 L-8 -16 L-3.5 -3.4 L-11 -3 L-15 -8 L-18 -8 L-15.6 0 L-18 8 L-15 8 L-11 3 L-3.5 3.4 L-8 16 L-4 16 L6 3.4 C12 3.4 17 3 19 0 Z" fill="#fffdf6"/></g>
  </g>
  <g stroke="var(--ink)" stroke-width="4" stroke-linejoin="round">
    <g transform="translate(596 236) rotate(5)"><rect width="126" height="58" rx="8" fill="#ffd43b"/><text x="63" y="40" text-anchor="middle" class="brush" font-size="34" fill="#2b2520" stroke="none">km flown</text></g>
    <g transform="translate(92 456) rotate(-5)"><rect width="146" height="58" rx="8" fill="#ffdeeb"/><text x="73" y="40" text-anchor="middle" class="brush" font-size="34" fill="#2b2520" stroke="none">countries</text></g>
  </g>''', 640)

AI = sheet('AI Research', 'what happens on real projects', '''
  <g stroke="var(--ink)" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">
    <g transform="translate(120 250) rotate(-3)">
      <rect width="330" height="290" rx="10" fill="#fffdf6"/>
      <g stroke="#2b2520">
        <rect x="26" y="30" width="34" height="34" rx="6" fill="#d3f9d8"/><path d="M32 47 L 41 56 L 58 32" fill="none" stroke="#2e9e4f" stroke-width="6"/>
        <rect x="26" y="96" width="34" height="34" rx="6" fill="#d3f9d8"/><path d="M32 113 L 41 122 L 58 98" fill="none" stroke="#2e9e4f" stroke-width="6"/>
        <rect x="26" y="162" width="34" height="34" rx="6" fill="#fff2a8"/><rect x="26" y="228" width="34" height="34" rx="6" fill="#ffdeeb"/>
      </g>
      <path d="M82 40 H 270 M82 58 H 210 M82 106 H 290 M82 124 H 190 M82 172 H 250 M82 190 H 220 M82 238 H 280 M82 256 H 200" stroke="#9aa4b1" stroke-width="6"/>
    </g>
    <path d="M600 470 L 690 556" stroke="var(--ink)" stroke-width="30"/><path d="M604 474 L 688 554" stroke="#e9b949" stroke-width="19"/>
    <circle cx="530" cy="394" r="108" fill="#d0ebff" stroke-width="13"/>
    <g fill="#ffd43b" stroke="#2b2520">
      <path d="M526 316 C 534 364, 552 382, 600 392 C 552 402, 534 420, 526 468 C 518 420, 500 402, 452 392 C 500 382, 518 364, 526 316 Z"/>
      <path d="M588 326 C 591 342, 597 348, 612 351 C 597 354, 591 360, 588 376 C 585 360, 579 354, 564 351 C 579 348, 585 342, 588 326 Z" fill="#fff"/>
    </g>
    <path d="M676 236 V 266 M661 251 H 691 M724 330 V 350 M714 340 H 734 M470 226 V 246 M460 236 H 480" stroke-width="3.5"/>
  </g>''', 520)

if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        pg = b.new_page(viewport={'width': 800, 'height': 600})
        for slug, svg in (('trips', TRIPS), ('airesearch', AI)):
            out = ROOT / 'static' / 'media' / slug
            out.mkdir(parents=True, exist_ok=True)
            ren_card.SVG = svg
            for name, colours in ren_card.THEMES.items():
                tmp = out / f'_{name}.html'
                tmp.write_text(ren_card.page(colours), encoding='utf-8')
                try:
                    pg.goto(tmp.as_uri())
                    pg.evaluate('document.fonts.ready')
                    pg.wait_for_timeout(200)
                    pg.screenshot(path=str(out / f'{name}.png'))
                finally:
                    tmp.unlink()
                Image.open(out / f'{name}.png').convert('RGB').save(out / f'{name}.webp', quality=88, method=6)
        b.close()
