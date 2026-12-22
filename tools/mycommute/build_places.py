"""Builds mycommute/data/: the place and address search of MyCommute, as static files (no key, no server, no quota).

  Addresses: IBGE, CNEFE, Censo 2022 (one zip per city). Places: Overture Maps (Meta, Foursquare, Microsoft...).
  python -m venv venv && venv/Scripts/pip install duckdb
  venv/Scripts/python tools/mycommute/build_places.py WORK_DIR 2026-12-16.0      (the Overture release; WORK_DIR is outside the repo)

Output:  meta.json   {streets, block, split: [2-letter prefixes split by 3 letters]}
         i/<prefix>.json   {word: [ids with it in the name, ids with it in the address/area]}, ids as base-36 gaps
         r/<n>.json        records ids n*block...: street [name, area, [number, lat, lon, ...gaps]], place [name, address, area, lat, lon]
Ids: streets first, then places from the most to the least reliable. Coordinates are x 1e5. Word rules: mycommute/js/words.js.
"""
import collections, json, math, re, shutil, subprocess, sys, unicodedata, zipfile
from pathlib import Path
import duckdb

WORK, RELEASE = Path(sys.argv[1]), sys.argv[2]
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'mycommute' / 'data'
BLOCK, MAX_SHARD, MIN_CONFIDENCE = 120, 60_000, 0.7
CNEFE = 'https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Municipio/35_SP/'
CITIES = '''São Paulo,Arujá,Barueri,Biritiba Mirim,Caieiras,Cajamar,Carapicuíba,Cotia,Diadema,Embu das Artes,Embu-Guaçu,Ferraz de Vasconcelos,
Francisco Morato,Franco da Rocha,Guararema,Guarulhos,Itapecerica da Serra,Itapevi,Itaquaquecetuba,Jandira,Juquitiba,Mairiporã,Mauá,Mogi das Cruzes,Osasco,
Pirapora do Bom Jesus,Poá,Ribeirão Pires,Rio Grande da Serra,Salesópolis,Santa Isabel,Santana de Parnaíba,Santo André,São Bernardo do Campo,
São Caetano do Sul,São Lourenço da Serra,Suzano,Taboão da Serra,Vargem Grande Paulista'''.replace('\n', '').split(',')

# ---------- words (same as words.js) ----------
JS = (ROOT / 'mycommute/js/words.js').read_text(encoding='utf-8')
LONG = dict(re.findall(r"(\w+): '(\w+)'", JS[JS.index('LONG'):JS.index('};')]))
SKIP = set(re.findall(r"'(\w+)'", re.search(r'SKIP = new Set\((.*?)\)', JS)[1]))
def plain(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if not '\u0300' <= c <= '\u036f').lower()
def fold(w):
    if len(w) > 3: w = w.replace('z', 's')
    for a, b in (('ph', 'f'), ('th', 't'), ('y', 'i'), ('w', 'v')): w = w.replace(a, b)
    return re.sub(r'([a-z])\1+', r'\1', w)
NUMBERS = {k: int(v) for k, v in re.findall(r'(\w+): (\d+)', JS[JS.index('NUMBERS = {'):JS.index('};', JS.index('NUMBERS = {'))])}
def words(s):
    out = []
    for w in re.split(r'[^a-z0-9]+', re.sub("['’`´]", '', plain(s or ''))):
        if not w or w in SKIP: continue
        w = LONG.get(w, w); n = NUMBERS.get(w)
        if n and n < 10 and out and out[-1] in ('20', '30'): out[-1] = str(int(out[-1]) + n)
        else: out.append(str(n) if n else fold(w))
    return out
TYPES = {fold(w) for w in ('rua', 'avenida', 'alameda', 'praca', 'travessa', 'estrada', 'rodovia')}

def fetch(url, path):
    if not path.exists(): subprocess.run(['curl', '-sf', '--retry', '4', '-o', str(path), url], check=True)
    return path
def meters(a, b): return math.hypot((a[0] - b[0]) * 1.11, (a[1] - b[1]) * 1.02)  # coordinates x 1e5
def base36(n):
    s = ''
    while True:
        n, d = divmod(n, 36); s = '0123456789abcdefghijklmnopqrstuvwxyz'[d] + s
        if not n: return s

# ---------- sources ----------
WORK.mkdir(parents=True, exist_ok=True); (WORK / 'cnefe').mkdir(exist_ok=True)
districts = json.loads(fetch('https://servicodados.ibge.gov.br/api/v1/localidades/distritos', WORK / 'dist.json').read_text(encoding='utf-8'))
district, city = {}, {}
for d in districts:
    m = d['municipio']
    if str(m['id']).startswith('35') and m['nome'].replace('-', ' ') in {c.replace('-', ' ') for c in CITIES}:
        district[str(d['id'])], city[str(m['id'])] = d['nome'], m['nome']
assert len(city) == 39, len(city)
index = fetch(CNEFE, WORK / 'idx.html').read_text(encoding='utf-8', errors='replace')
db = duckdb.connect(str(WORK / 'places.db'))
tables = {r[0] for r in db.execute('select table_name from information_schema.tables').fetchall()}
if 'addr' not in tables:
    db.execute('create table addr_(mun varchar,dist varchar,loc varchar,street varchar,num integer,lat double,lon double)')
    for m in city:
        z = fetch(CNEFE + re.search(rf'href="({m}[^"]*\.zip)"', index)[1], WORK / 'cnefe' / f'{m}.zip')
        with zipfile.ZipFile(z) as f:
            n = next(x for x in f.namelist() if x.endswith('.csv')); csv = WORK / f'{m}.csv'
            with f.open(n) as a, open(csv, 'wb') as b: shutil.copyfileobj(a, b)
        db.execute('''insert into addr_ select COD_MUNICIPIO,COD_DISTRITO,DSC_LOCALIDADE,trim(regexp_replace(concat_ws(' ',NOM_TIPO_SEGLOGR,NOM_TITULO_SEGLOGR,NOM_SEGLOGR),' +',' ','g')),
          try_cast(NUM_ENDERECO as integer),try_cast(LATITUDE as double),try_cast(LONGITUDE as double) from read_csv(?,delim=';',header=true,all_varchar=true,quote='')''', [str(csv)])
        csv.unlink()
    db.execute('create table addr as select mun,dist,loc,street,num,median(lat) lat,median(lon) lon,count(*) n from addr_ where lat is not null group by all')
    db.execute('drop table addr_')
if 'poi' not in tables:
    db.execute("install httpfs;load httpfs;set s3_region='us-west-2'")
    db.execute(f'''create table poi as select names.primary as name,addresses[1].freeform as addr,confidence as conf,bbox.ymin as lat,bbox.xmin as lon
      from read_parquet('s3://overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/*')
      where bbox.xmin between -47.1 and -45.7 and bbox.ymin between -24.1 and -23.15 and coalesce(operating_status,'open')<>'permanently_closed' ''')

pois = db.execute('select name,addr,lat,lon from poi where conf>=? and length(name)>1 order by conf desc,name,lat', [MIN_CONFIDENCE]).fetchall()

# IBGE writes without accents: take each word's usual spelling from the places
seen = collections.defaultdict(collections.Counter)
for name, addr, *_ in pois:
    for w in re.findall(r"[^\W\d_]{2,}", f'{name} {addr or ""}'):
        if not w.isupper(): seen[plain(w)][w.lower()] += 1
for n in [*district.values(), *city.values()]:
    for w in re.findall(r"[^\W\d_]{2,}", n): seen[plain(w)][w.lower()] += 50
def spell(w):
    c = seen.get(w.lower())
    if not c: return w.lower()
    accented = max(((n, x) for x, n in c.items() if x != w.lower()), default=(0, ''))
    return accented[1] if accented[0] > c[w.lower()] * 0.6 and accented[0] > 2 else w.lower()
SMALL = {'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'a', 'o'}
def nice(s):
    out = [w.lower() if i and w.lower() in SMALL else w if re.fullmatch(r'[IVX]+', w) else spell(w).capitalize() for i, w in enumerate(s.split())]
    return ' '.join(out)

# ---------- streets ----------
cells = collections.defaultdict(list)  # 0.005 degree grid of streets, to name the neighbourhood of each place
groups = collections.defaultdict(list)
for mun, dist, loc, street, num, lat, lon, n in db.execute('select * from addr order by mun,dist,street,num,lat,lon,loc').fetchall():
    if not street: continue
    p = (round(lat * 1e5), round(lon * 1e5))
    groups[mun, dist, street].append((num or 0, p, loc or '', n))
streets = []
for (mun, dist, street), rows in groups.items():
    # The same name can be two streets far apart in one district: split where nothing is within 600 m
    parts = []
    for r in rows:
        near = [q for q in parts if any(meters(r[1], x) < 600 for x in q['seen'])]
        if near:
            first = near[0]
            for q in near[1:]: first['rows'] += q['rows']; first['seen'] += q['seen']; parts.remove(q)
        else: first = {'rows': [], 'seen': []}; parts.append(first)
        first['rows'].append(r)
        if all(meters(r[1], x) > 150 for x in first['seen']): first['seen'].append(r[1])
    total = sum(r[3] for r in rows)
    for q in parts:
        size = sum(r[3] for r in q['rows'])
        if len(parts) > 1 and size < 5 and size < total * 0.1: continue  # stray coordinates
        locs = collections.Counter()
        for r in q['rows']: locs[r[2]] += r[3]
        hood, d = nice(locs.most_common(1)[0][0]), district[dist]
        if hood == city[mun]: hood = ''
        area = ', '.join(dict.fromkeys(x for x in (hood, d, city[mun]) if x))
        nums, kept = collections.defaultdict(list), []
        for r in q['rows']:
            if r[0] > 0: nums[r[0]].append(r[1])
        order = sorted(nums)
        for i, k in enumerate(order):
            p = sorted(nums[k])[len(nums[k]) // 2]
            if not kept or i == len(order) - 1 or meters(p, kept[-1][1]) > 45: kept.append((k, p))
        if not kept: kept = [(0, sorted(q['rows'], key=lambda r: r[1])[len(q['rows']) // 2][1])]
        flat, last = [], (0, 0, 0)
        for k, (la, lo) in kept: flat += [k - last[0], la - last[1], lo - last[2]]; last = (k, la, lo)
        streets.append((-size, nice(street), area, flat))
        for x in q['seen']: cells[x[0] // 500, x[1] // 500].append((x, (hood, d, city[mun])))
streets.sort(key=lambda s: (s[0], s[1], s[2]))

# ---------- places ----------
places, used = [], collections.defaultdict(list)
for name, addr, lat, lon in pois:
    p = (round(lat * 1e5), round(lon * 1e5)); cy, cx = p[0] // 500, p[1] // 500
    near = min(((meters(p, x), a) for i in (-1, 0, 1) for j in (-1, 0, 1) for x, a in cells.get((cy + i, cx + j), ())), default=None)
    if not near or near[0] > 700: continue  # outside the 39 cities
    name = re.sub(r'\s+', ' ', name).strip()[:70]; key = ' '.join(words(name))
    if not key or any(meters(p, x) < 150 for x in used[key]): continue
    used[key].append(p)
    addr = re.sub(r'\s+', ' ', addr or '').strip(' ,-')[:60]
    places.append([name, addr, ', '.join(dict.fromkeys(x for x in near[1] if x)), *p])

# ---------- files ----------
shutil.rmtree(OUT / 'i', ignore_errors=True); shutil.rmtree(OUT / 'r', ignore_errors=True)
(OUT / 'i').mkdir(parents=True); (OUT / 'r').mkdir()
def save(path, data): path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8', newline='')
records = [[n, a, f] for _, n, a, f in streets] + places
for i in range(0, len(records), BLOCK): save(OUT / 'r' / f'{i // BLOCK}.json', records[i:i + BLOCK])
post = collections.defaultdict(lambda: ([], []))
for i, r in enumerate(records):
    name = set(words(r[0])) - TYPES
    rest = (set(words(r[1])) | set(words(r[2])) if i >= len(streets) else set(words(r[1]))) - name - TYPES
    rest = {w for w in rest if not w.isdigit()} - {'sao', 'paulo'}
    for w in name: post[w][0].append(i)
    for w in rest: post[w][1].append(i)
def gaps(ids):
    out, last = [], 0
    for i in ids: out.append(base36(i - last)); last = i
    return ' '.join(out)
shards = collections.defaultdict(dict)
for w in sorted(post): shards[w[:2]][w] = [gaps(x) for x in post[w]]
split = []
for k, v in shards.items():
    if len(json.dumps(v)) <= MAX_SHARD: save(OUT / 'i' / f'{k}_.json', v); continue
    split.append(k); parts = collections.defaultdict(dict)
    for w, x in v.items(): parts[w[:3]][w] = x
    for k3, x in parts.items(): save(OUT / 'i' / f'{k3}_.json' if len(k3) == 3 else OUT / 'i' / f'{k3}__.json', x)
save(OUT / 'meta.json', {'release': RELEASE, 'streets': len(streets), 'total': len(records), 'block': BLOCK, 'split': sorted(split)})
print(len(streets), 'streets', len(places), 'places', sum(1 for _ in OUT.rglob('*.json')), 'files', sum(f.stat().st_size for f in OUT.rglob('*.json')) // 2**20, 'MB')
