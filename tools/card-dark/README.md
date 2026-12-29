# Dark twins of the notebook-style project cards

The home page shows `static/media/<project>/card.png` in light mode and `card-dark.png` in dark mode
(`class="light-img"` / `class="dark-img"`, switched in `static/style.css`). How each dark card is made:

| Card | How |
|---|---|
| Loaf Tower | `python tools/assets.py card-dark` in `C:\mobile-game` (drawn by the game itself, dark theme) |
| Remote Desktop | `C:\remote-desktop\tools\card\card-dark.html` rendered with `render_card.py` there |
| This Website | `site_card.py` here: a screenshot of the real home page hero in dark mode |
| Karaoke | `python tools/card-dark/recolor.py static/media/karaoke/card.png static/media/karaoke/card-dark.png 134,300,651,497` (the box keeps the TV screen as is) |
| Chacrinha Jiu-Jitsu | `python tools/card-dark/recolor.py static/media/jiujitsu/card.png static/media/jiujitsu/card-dark.png` |
| Ren | `python -I tools/card-dark/ren_card.py` draws both `static/media/ren/card.png` and `card-dark.png` (SVG, two palettes) |
| Trips of the Year, AI Research | `python tools/card-dark/trips_ai_cards.py` draws the light and dark cards of both (and their .webp) |
| Floating Foundry | `tools/make_card.py <render.png> static/media/floatingfoundry/card-dark.webp dark` in the game's folder (same script makes the light card without `dark`) |

`recolor.py` flips neutral paper/ink tones to the dark palette (paper `#0d1117`, ink `#f0f6fc`) and keeps
colourful parts. A new notebook card needs a dark twin too, or it shows the light one in dark mode.
