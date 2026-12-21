// Pure helpers: ranking trips, grouping arrivals, cleaning names, decoding shapes. Tested in tests/mycommute/.
import { isBroken } from './peak.js';

const MIN = 60e3;
export const ms = (iso) => Date.parse(iso);
export const rides = (it) => it.legs.filter((l) => l.mode !== 'WALK');
export const walkMin = (it) => Math.round(it.legs.filter((l) => l.mode === 'WALK').reduce((s, l) => s + (ms(l.endTime) - ms(l.startTime)), 0) / MIN);

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
export const clock = (iso) => timeFmt.format(new Date(iso));

/** Best trips first; the same lines leaving later become `later` start times of one trip. */
export function rank(itineraries, q, max = 6) {
  const cost = (it) => {
    const span = q.arriveBy ? q.time - ms(it.startTime) : ms(it.endTime) - q.time;
    return span / MIN + 5 * Math.max(0, rides(it).length - 1) + 0.5 * walkMin(it);
  };
  const byLines = new Map();
  for (const it of itineraries) {
    if (!it.legs.length || (q.arriveBy && ms(it.endTime) > q.time + MIN)) continue;
    const key = rides(it).map((l) => l.routeShortName || l.mode).join('>') || 'walk';
    if (!byLines.has(key)) byLines.set(key, []);
    byLines.get(key).push(it);
  }
  const out = [];
  for (const list of byLines.values()) {
    list.sort((a, b) => cost(a) - cost(b));
    const later = [...new Set(list.slice(1).filter((x) => ms(x.startTime) > ms(list[0].startTime)).map((x) => clock(x.startTime)))];
    out.push({ ...list[0], later: later.slice(0, 3), cost: cost(list[0]) });
  }
  out.sort((a, b) => a.cost - b.cost);
  const top = out.slice(0, max);
  if (top.length > 1) {
    const first = top.reduce((a, b) => (q.arriveBy ? ms(b.startTime) > ms(a.startTime) : ms(b.endTime) < ms(a.endTime)) ? b : a);
    first.tag = q.arriveBy ? 'tag_latest' : 'tag_first';
    const few = top.reduce((a, b) => (rides(b).length < rides(a).length ? b : a));
    if (few !== first && rides(few).length < rides(first).length) few.tag = 'tag_few';
  }
  return top;
}

/** "Rua X, 167 - Centro, Cidade - SP, 07600-000, Brasil" -> "Rua X, 167 - Centro, Cidade" */
export function cleanName(name) {
  return String(name || '').replace(/,?\s*\d{5}-?\d{3}/g, '').replace(/,\s*(Brasil|Brazil)\s*$/i, '')
    .replace(/\s+-\s+SP\b/g, '').replace(/[\s,-]+$/, '').replace(/\s{2,}/g, ' ').trim();
}

/** The geocoder guesses loosely: names with every typed word go first, its own order otherwise. */
export function bestMatches(list, text) {
  const words = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const wanted = words(text);
  const missing = (x) => { const have = words(`${x.name} ${x.area}`); return wanted.filter((w) => !have.some((h) => h.startsWith(w))).length; };
  return list.map((x) => [missing(x), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

/** SPTrans stop code of a router stop id, or null (intermunicipal stops have no live data). */
export const sptransCode = (stopId) => (/^br-sao-paulo_(\d{1,12})$/.exec(stopId || '') || [])[1] || null;

/** Minutes from "HH:MM" now to "HH:MM" at, across midnight. */
export function minutesBetween(now, at) {
  const [a, b] = [now, at].map((s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; });
  const d = (b - a + 1440) % 1440;
  return d > 1200 ? 0 : d; // a bus "due 1 minute ago" is arriving, not tomorrow
}

/** Timetable rows + live answers ({code: {now, lines}}) -> one row per line and direction. */
export function board(stopTimes, live, now) {
  const rows = new Map();
  for (const st of stopTimes) {
    const at = ms(st.place.departure || st.place.arrival);
    if (st.cancelled || st.place.cancelled || !(at >= now - MIN)) continue;
    const route = st.routeShortName || st.mode, code = sptransCode(st.place.stopId);
    const key = `${route}|${st.headsign}`;
    if (!rows.has(key)) rows.set(key, { key, route, headsign: st.headsign, mode: st.mode, color: st.routeColor, stop: cleanName(st.place.name), codes: new Set(), times: [], live: false, frequent: isBroken(route, now) });
    const row = rows.get(key);
    if (code) row.codes.add(code);
    const min = Math.max(0, Math.round((at - now) / MIN));
    if (!row.times.some((t) => t.min === min)) row.times.push({ min, at });
  }
  for (const [code, answer] of Object.entries(live || {})) {
    for (const line of answer.lines || []) {
      const times = line.buses.map((b) => { const min = minutesBetween(answer.now, b.at); return { min, at: now + min * MIN, live: true, accessible: b.accessible }; });
      if (!times.length) continue;
      const same = [...rows.values()].filter((r) => r.route === line.code && r.codes.has(code));
      // Both directions at one stop (terminals): we can't tell which is which, so keep the live row separate.
      const row = same.length === 1 ? same[0] : { key: `${line.code}|${code}|${line.dir}`, route: line.code, headsign: line.to, mode: 'BUS', stop: '', codes: new Set([code]), times: [], live: false };
      row.times = (row.live ? row.times : []).concat(times);
      row.live = true;
      rows.set(row.key, row);
    }
  }
  const list = [...rows.values()];
  for (const r of list) { r.times.sort((a, b) => a.min - b.min); r.times = r.times.slice(0, 3); }
  return list.sort((a, b) => (a.frequent ? 0 : a.times[0].min) - (b.frequent ? 0 : b.times[0].min) || a.route.localeCompare(b.route));
}

export function decodeLine(str, precision = 6) {
  const out = [], f = 10 ** precision;
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let b, shift = 0, r = 0;
    do { b = str.charCodeAt(i++) - 63; r += (b & 31) * 2 ** shift; shift += 5; } while (b >= 32);
    return r % 2 ? -(r + 1) / 2 : r / 2;
  };
  while (i < str.length) { lat += next(); lon += next(); out.push([lat / f, lon / f]); }
  return out;
}

export function meters(a, b) {
  const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k;
  return Math.round(Math.hypot(x, y) * 6371000);
}

/** Share links keep both places after the "#", so they never reach the server. */
export function toHash(from, to) {
  const p = (x) => `${x.lat.toFixed(5)},${x.lon.toFixed(5)},${x.name}`;
  return '#' + new URLSearchParams({ f: p(from), t: p(to) });
}
export function fromHash(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  const read = (s) => {
    const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?),(.{1,120})$/s.exec(s || '');
    return m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180 ? { lat: +m[1], lon: +m[2], name: m[3] } : null;
  };
  const from = read(q.get('f')), to = read(q.get('t'));
  return from && to ? { from, to } : null;
}
