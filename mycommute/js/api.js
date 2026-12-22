// Everything the app asks for. Transitous (free, run by volunteers): https://transitous.org/api/
// Keep it light: over 720 trip searches a day needs an agreement with them.
import { cleanName, meters } from './trip.js';
import { mergePlaces, searchLocal } from './search.js';
import { langCode } from './i18n.js';

const ROUTER = 'https://api.transitous.org/api';
const SAO_PAULO = { lat: -23.55, lon: -46.63 };

async function get(path, params) {
  const res = await fetch(`${ROUTER}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error('router ' + res.status);
  return res.json();
}
const point = (p) => `${p.lat},${p.lon}`;

const plans = new Map(); // the same search again (back, refresh) costs nothing for 2 minutes
export function getPlan(q) {
  const params = {
    fromPlace: point(q.from), toPlace: point(q.to), time: new Date(q.time).toISOString(), arriveBy: !!q.arriveBy,
    numItineraries: 5, maxPreTransitTime: 1500, maxPostTransitTime: 1500, language: langCode(),
  };
  if (q.cursor) params.pageCursor = q.cursor;
  const key = JSON.stringify(params), old = plans.get(key);
  if (old && Date.now() - old.at < 120e3) return old.promise;
  const promise = get('/v5/plan', params);
  promise.catch(() => plans.delete(key));
  if (plans.size > 20) plans.clear();
  plans.set(key, { at: Date.now(), promise });
  return promise;
}

function area(x) {
  const names = (x.areas || []).filter((a) => a.default || a.adminLevel >= 9).map((a) => a.name);
  return [...new Set(names)].reverse().join(', ');
}
async function routerPlaces(typed) {
  // Its stations are just "Santana": "metrô santana" finds shops
  const text = typed.split(/\s+/).filter((w) => !/^(metr[oô]|esta[cç][aã]o|cptm|trem)$/i.test(w)).join(' ') || typed;
  const list = await get('/v1/geocode', { text, language: langCode(), place: point(SAO_PAULO), placeBias: 2 });
  const seen = new Set(), out = [];
  for (const x of list) {
    if (meters(SAO_PAULO, x) > 150000) continue;
    let name = cleanName(x.name);
    if (x.type === 'ADDRESS' && x.street && !name.includes(x.street)) name = [x.street, x.houseNumber].filter(Boolean).join(', ');
    const key = name + '|' + area(x);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, area: area(x), lat: x.lat, lon: x.lon, stopId: x.type === 'STOP' ? x.id : undefined, far: meters(SAO_PAULO, x) > 70000 });
  }
  return out;
}

/** Stops and well-known places from the router, addresses and other places from our own files. One of them failing is fine. */
export async function findPlaces(text) {
  const [router, local] = await Promise.allSettled([routerPlaces(text), searchLocal(text)]);
  if (router.status === 'rejected' && local.status === 'rejected') throw router.reason;
  return mergePlaces(router.value || [], local.value || { streets: [], places: [] }, text);
}

export async function stopsNear(p) {
  const dLat = 0.0055, dLon = 0.006; // about 600 m each way
  const list = await get('/v1/map/stops', { min: `${p.lat - dLat},${p.lon - dLon}`, max: `${p.lat + dLat},${p.lon + dLon}` });
  const byName = new Map();
  for (const s of list) {
    const stop = { id: s.stopId, name: cleanName(s.name), rail: (s.modes || []).some((m) => m !== 'BUS'), dist: meters(p, s) };
    const old = byName.get(stop.name);
    if (!old || stop.dist < old.dist) byName.set(stop.name, stop);
  }
  return [...byName.values()].sort((a, b) => a.dist - b.dist).slice(0, 15);
}

export const stopTimes = (stopId) => get('/v5/stoptimes', { stopId, n: 80, time: new Date().toISOString() });

let liveOff = false;
/** Live arrivals at one SPTrans stop, or null when there are none to show. */
export async function live(code) {
  if (liveOff) return null;
  try {
    const res = await fetch('/mycommute/api/live?stop=' + code, { signal: AbortSignal.timeout(12000) });
    if (res.status === 503) { liveOff = true; document.getElementById('live-note').hidden = false; }
    return res.ok ? await res.json() : null;
  } catch { return null; }
}
