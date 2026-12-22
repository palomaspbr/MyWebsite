// Places and street addresses of Greater São Paulo, from the static files in data/ (see tools/mycommute/build_places.py).
import { words, SOFT } from './words.js';

const files = new Map();
let load = async (path) => {
  const res = await fetch('/mycommute/data/' + path);
  if (res.status === 404) return null; // no word starts like this
  if (!res.ok) throw new Error('data ' + res.status);
  return res.json();
};
export const useLoader = (fn) => { load = fn; files.clear(); }; // tests
function file(path) {
  if (!files.has(path)) {
    if (files.size > 400) files.clear();
    const p = load(path);
    p.catch(() => files.delete(path));
    files.set(path, p);
  }
  return files.get(path);
}

function ids(gaps) { let at = 0; return gaps ? gaps.split(' ').map((g) => (at += parseInt(g, 36))) : []; }

/** Every record with this word -> 4 whole word in the name, 3 start of a word in the name, 2 or 1 the same in the address. */
async function hits(word, isLast, meta) {
  const two = word.slice(0, 2);
  const path = meta.split.includes(two) ? (word.length > 2 ? word.slice(0, 3) + '_' : two + '__') : two + '_';
  const shard = (await file(`i/${path}.json`)) || {};
  const out = new Map();
  const add = (list, value) => { for (const id of list) if ((out.get(id) || 0) < value) out.set(id, value); };
  const take = (w, whole) => { add(ids(shard[w][0]), whole ? 4 : 3); add(ids(shard[w][1]), whole ? 2 : 1); };
  const known = Object.hasOwn(shard, word);
  if (known) take(word, true);
  if (word.length > 2 && !/^\d+$/.test(word) && (isLast || !known)) for (const w of Object.keys(shard)) if (w !== word && w.startsWith(word)) take(w, false);
  return out;
}

/** "rua x 859 santana" -> the words, and the house number (a number after a word: "rua 25 de março" has none). */
export function parse(text) {
  const all = words(text.replace(/\b\d{5}-?\d{3}\b/g, ' '));
  let number = null, seenName = false, at = -1;
  all.forEach((w, i) => {
    if (seenName && /^\d{1,5}$/.test(w)) { number = +w; at = i; }
    if (!SOFT.has(w)) seenName = true;
  });
  const rest = all.filter((_, i) => i !== at);
  let hard = rest.filter((w) => !SOFT.has(w));
  if (!hard.length) hard = rest.filter((w) => ['sao', 'paulo', 'metro', 'estacao', 'cptm', 'trem'].includes(w));
  return { hard: [...new Set(hard)], soft: ['sao', 'paulo'].filter((w) => rest.includes(w) && !hard.includes(w)), number: number || null, last: all.at(-1) };
}

/** Where a house number is on a street, from its known numbers; exact is false when it is past either end. */
export function houseAt(gapsList, number) {
  const pts = [];
  let n = 0, la = 0, lo = 0;
  for (let i = 0; i < gapsList.length; i += 3) pts.push([n += gapsList[i], la += gapsList[i + 1], lo += gapsList[i + 2]]);
  const at = (p, exact) => ({ lat: p[1] / 1e5, lon: p[2] / 1e5, exact });
  if (!number) return at(pts[pts.length >> 1], false);
  const next = pts.findIndex((p) => p[0] >= number);
  if (next < 0) return at(pts.at(-1), number - pts.at(-1)[0] <= 30 && pts.at(-1)[0] > 0);
  if (pts[next][0] === number) return at(pts[next], true);
  if (next === 0) return at(pts[0], pts[0][0] - number <= 60);
  const a = pts[next - 1], b = pts[next], f = (number - a[0]) / (b[0] - a[0]);
  // Two known numbers far apart on the ground (a street that starts over): the closer number, not the middle of nowhere
  if (Math.hypot(a[1] - b[1], a[2] - b[2]) > 400) return at(f < 0.5 ? a : b, true);
  return at([0, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], true);
}

/** Best streets (with the house number placed) and places for what was typed: { streets, places }, each { name, area, lat, lon, missing }. */
export async function searchLocal(text) {
  const q = parse(text);
  if (!q.hard.length) return { streets: [], places: [] };
  const meta = await file('meta.json');
  const [hard, soft, num] = await Promise.all([
    Promise.all(q.hard.map((w) => hits(w, w === q.last, meta))), Promise.all(q.soft.map((w) => hits(w, false, meta))),
    q.number ? hits(String(q.number), false, meta) : new Map()]);
  const found = new Map(); // id -> [words matched, points]
  for (const map of hard) for (const [id, v] of map) { const f = found.get(id) || [0, 0, 0]; f[0]++; f[1] += v; if (v > 2) f[2]++; found.set(id, f); }
  for (const map of [...soft, num]) for (const [id, v] of map) { const f = found.get(id); if (f && v > 2) f[1] += 2; }
  const allowed = q.hard.length > 1 ? 1 : 0;
  const streets = [], places = [];
  for (const [id, [n, points, inName]] of found) {
    const missing = q.hard.length - n;
    if (missing > allowed || !inName) continue;
    (id < meta.streets ? streets : places).push({ id, missing, points });
  }
  const top = (list, n) => list.sort((a, b) => a.missing - b.missing || b.points - a.points || a.id - b.id).slice(0, n);
  const read = async (x) => ({ ...x, r: (await file(`r/${Math.floor(x.id / meta.block)}.json`))[x.id % meta.block] });
  const [s, p] = await Promise.all([Promise.all(top(streets, q.number ? 20 : 8).map(read)), Promise.all(top(places, 12).map(read))]);
  const extra = (x) => words(x.r[0]).length; // "Tracer Parkour" before "Tracer Parkour Kids Club"
  const order = (a, b) => a.missing - b.missing || b.points - a.points || extra(a) - extra(b) || a.id - b.id;
  // Same name in many cities: the kind typed (rua, avenida) and the capital go first
  const typed = words(text), likely = (x) => (typed.includes(words(x.r[0])[0]) ? 1 : 0) + (x.r[1].endsWith('São Paulo') ? 1 : 0);
  return {
    streets: s.map((x) => ({ ...x, points: x.points + likely(x), at: houseAt(x.r[2], q.number) }))
      .sort((a, b) => a.missing - b.missing || b.at.exact - a.at.exact || extra(a) - extra(b) || order(a, b))
      .map((x) => ({ name: x.r[0] + (q.number && x.at.exact ? `, ${q.number}` : ''), area: x.r[1], lat: x.at.lat, lon: x.at.lon, missing: x.missing, house: !!q.number && x.at.exact })),
    places: p.sort(order).map((x) => ({ name: x.r[0], area: [x.r[1], x.r[2]].filter(Boolean).join(' · '), lat: x.r[3] / 1e5, lon: x.r[4] / 1e5, missing: x.missing })),
  };
}

/** One list from the router's stops and places and ours: whole matches first, house numbers on top. */
export function mergePlaces(router, local, text, limit = 8) {
  const { hard } = parse(text);
  const missing = (x) => { const have = words(`${x.name} ${x.area}`); return hard.filter((w) => !have.some((h) => h.startsWith(w))).length; };
  const mine = router.map((x) => ({ ...x, missing: missing(x) }));
  const houses = local.streets.filter((x) => x.house), roads = local.streets.filter((x) => !x.house);
  const stops = mine.filter((x) => x.stopId), others = mine.filter((x) => !x.stopId);
  const mixed = [];
  for (let i = 0; i < 14; i++) for (const list of [stops, others, local.places, roads]) if (list[i]) mixed.push(list[i]);
  // Names with nothing but the typed words first: "Luz" the station before "Casa da Luz"
  const asked = words(text), extra = (x) => (x.far ? 3 : Math.min(3, words(x.name).filter((w) => !SOFT.has(w) && !asked.some((q) => w.startsWith(q))).length));
  mixed.sort((x, y) => x.missing - y.missing || extra(x) - extra(y));
  const ranked = [...houses.slice(0, 4), ...mixed, ...houses.slice(4)];
  const best = Math.min(...ranked.map((x) => x.missing));
  const out = [];
  for (const x of ranked.sort((a, b) => a.missing - b.missing)) {
    if (x.missing > best + (best ? 0 : 1) || (x.missing > 0 && best === 0 && out.length >= 5)) continue;
    const key = words(x.name).join(' ');
    if (out.some((o) => words(o.name).join(' ') === key && Math.abs(o.lat - x.lat) + Math.abs(o.lon - x.lon) < 0.003)) continue;
    out.push(x);
  }
  return out.slice(0, limit).map(({ name, area, lat, lon, stopId }) => ({ name, area, lat, lon, stopId }));
}
