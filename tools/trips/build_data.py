"""Builds the data files of /trips/ (map picture, countries, city list, flags) from public sources.

    python -I tools/trips/build_data.py <folder with the downloads>

Downloads needed in that folder (only when rebuilding; the results are committed in trips/):
  july.jpg                          NASA Blue Marble Next Generation, July 2004, 5400x2700 (public domain)
  ne_50m_admin_0_countries.geojson  Natural Earth 1:50m countries (public domain)
  cities15000.txt                   GeoNames cities over 15,000 people (CC BY 4.0: credited on the page)
  admin1CodesASCII.txt              GeoNames region names (same licence)
  flags/package/                    the npm package flag-icons (MIT)

Writes: trips/data/earth.webp, countries.json, cities.json, trips/flags/<cc>.svg + LICENSE.
"""
import collections, json, pathlib, re, shutil, sys
from PIL import Image

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(__file__).resolve().parents[2] / 'trips'

# --- satellite picture (4096 is the largest texture every phone accepts)
im = Image.open(SRC / 'july.jpg').convert('RGB').resize((4096, 2048), Image.LANCZOS)
im.save(OUT / 'data/earth.webp', quality=72, method=6)

# --- countries: {CC: {n: name, p: [[lon, lat, lon, lat, ...], ...]}}
def area(r):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))) / 2

countries = {}
for f in json.loads((SRC / 'ne_50m_admin_0_countries.geojson').read_text(encoding='utf8'))['features']:
    p, g = f['properties'], f['geometry']
    cc = p['ISO_A2_EH'] if p['ISO_A2_EH'] != '-99' else p['ISO_A2']
    if not re.fullmatch('[A-Z]{2}', cc) or cc == 'AQ':
        continue
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    rings = sorted((poly[0] for poly in polys), key=area, reverse=True)
    rings = [r for i, r in enumerate(rings) if i == 0 or area(r) > 0.08]
    out = []
    for r in rings:
        flat, last = [], None
        for lon, lat, *_ in r:
            pt = (round(lon, 1), round(lat, 1))
            if pt != last:
                flat += pt
                last = pt
        if len(flat) >= 8:
            out.append(flat)
        elif r is rings[0]:
            out.append([round(v, 2) for q in r for v in q[:2]])
    c = countries.setdefault(cc, {'n': p['NAME_LONG'], 'p': []})
    c['p'] += out
(OUT / 'data/countries.json').write_text(json.dumps(countries, ensure_ascii=False, separators=(',', ':')), encoding='utf8')

# --- flags: one svg per country, with a size so <canvas> can draw them in every browser
have = set()
for svg in (SRC / 'flags/package/flags/4x3').glob('??.svg'):
    s = svg.read_text(encoding='utf8')
    s = re.sub(r'<svg ', '<svg width="640" height="480" ', s, count=1)
    (OUT / 'flags' / svg.name).write_text(s, encoding='utf8', newline='\n')
    have.add(svg.stem.upper())
shutil.copy(SRC / 'flags/package/LICENSE', OUT / 'flags/LICENSE')

# --- cities, biggest first: [name, plain name ('' if same), CC, lat, lon, region (only when the name repeats in the country)]
region = {}
for line in (SRC / 'admin1CodesASCII.txt').read_text(encoding='utf8').splitlines():
    code, name = line.split('\t')[:2]
    region[code] = name
rows = []
for line in (SRC / 'cities15000.txt').read_text(encoding='utf8').splitlines():
    t = line.split('\t')
    if t[7] != 'PPLX' and t[8] in have:         # PPLX = a neighbourhood
        rows.append(t)
rows.sort(key=lambda t: -int(t[14] or 0))
count = collections.Counter((t[1], t[8]) for t in rows)
cities, seen = [], set()
for t in rows:
    reg = region.get(f'{t[8]}.{t[10]}', '') if count[t[1], t[8]] > 1 else ''
    if (t[1], t[8], reg) in seen:
        continue
    seen.add((t[1], t[8], reg))
    cities.append([t[1], '' if t[2] == t[1] else t[2], t[8], round(float(t[4]), 2), round(float(t[5]), 2)] + ([reg] if reg else []))
(OUT / 'data/cities.json').write_text(json.dumps(cities, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
print(len(countries), 'countries', len(cities), 'cities', len(have), 'flags')
