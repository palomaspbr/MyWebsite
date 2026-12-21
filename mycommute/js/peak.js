// Rush-hour fix for Metrô L1 and L2.
// The official timetable says "a train every 60 s" at peak hours, and the Transitous router turns those hours
// into ONE train per hour, so it avoids L1/L2 exactly when people commute. For those hours we ask for the same
// trip at 11:00 (correct data), take its rail part, move it to the requested time and ask again for the rest.
// Trains are more frequent at rush hour than at 11:00, so the moved times are on the safe side.
// If the router fixes this, delete this file and its two uses (app.js, trip.js).

const HOUR = 3600e3;
const SP_OFFSET = -3 * HOUR; // São Paulo, no daylight saving since 2019
const BROKEN = { 'METRÔ L1': [7, 8, 16, 17, 18, 19], 'METRÔ L2': [7, 8, 17, 18, 19] };
const RAIL = new Set(['WALK', 'SUBWAY', 'REGIONAL_RAIL', 'SUBURBAN', 'RAIL', 'METRO', 'TRAM', 'MONORAIL']);

export const spHour = (ms) => new Date(ms + SP_OFFSET).getUTCHours();
export const isBroken = (route, ms) => !!BROKEN[route] && BROKEN[route].includes(spHour(ms));

/** 11:00 in São Paulo on the same day. */
export function midday(ms) {
  const d = new Date(ms + SP_OFFSET);
  d.setUTCHours(11, 0, 0, 0);
  return d.getTime() - SP_OFFSET;
}

export function needsFix(ms, arriveBy) {
  const h = spHour(ms);
  return arriveBy ? (h >= 7 && h <= 9) || (h >= 16 && h <= 20) : (h >= 6 && h <= 8) || (h >= 15 && h <= 19);
}

const TIME_KEYS = ['startTime', 'endTime', 'scheduledStartTime', 'scheduledEndTime',
  'arrival', 'departure', 'scheduledArrival', 'scheduledDeparture'];
function moved(obj, by) {
  const out = { ...obj };
  for (const k of TIME_KEYS) if (out[k]) out[k] = new Date(Date.parse(out[k]) + by).toISOString();
  return out;
}
export function moveLeg(leg, by) {
  const out = moved(leg, by);
  out.from = moved(leg.from, by);
  out.to = moved(leg.to, by);
  if (leg.intermediateStops) out.intermediateStops = leg.intermediateStops.map((s) => moved(s, by));
  out.estimated = true;
  return out;
}

function build(legs) {
  const start = legs[0].startTime, end = legs[legs.length - 1].endTime;
  return {
    startTime: start, endTime: end, duration: (Date.parse(end) - Date.parse(start)) / 1000,
    transfers: Math.max(0, legs.filter((l) => l.mode !== 'WALK').length - 1), legs, estimated: true,
  };
}

/** Extra trips for rush hour. q = {from, to, time (ms), arriveBy}; getPlan(q) -> {itineraries}. */
export async function peakTrips(q, getPlan) {
  if (!needsFix(q.time, q.arriveBy)) return [];
  const ref = await getPlan({ ...q, time: midday(q.time), arriveBy: false });
  const seen = new Set();
  const jobs = [];
  for (const it of ref.itineraries || []) {
    const cut = it.legs.findLastIndex((l) => BROKEN[l.routeShortName]);
    if (cut < 0) continue;
    const head = it.legs.slice(0, cut + 1);
    if (!head.every((l) => RAIL.has(l.mode))) continue; // a bus before the metro has its own timetable: can't move it
    const railOnly = it.legs.slice(cut + 1).every((l) => l.mode === 'WALK');
    const key = head.map((l) => `${l.routeShortName || ''}@${l.to.name}`).join('>') + (railOnly ? '|end' : '|more');
    if (seen.has(key)) continue;
    seen.add(key);
    if (railOnly) {
      const by = q.time - Date.parse(q.arriveBy ? it.endTime : it.startTime);
      jobs.push([build(it.legs.map((l) => moveLeg(l, by)))]);
    } else if (!q.arriveBy && jobs.length < 3) {
      const legs = head.map((l) => moveLeg(l, q.time - Date.parse(it.startTime)));
      const last = legs[legs.length - 1];
      jobs.push(getPlan({ from: last.to, to: q.to, time: Date.parse(last.endTime), arriveBy: false })
        .then((rest) => (rest.itineraries || [])
          .filter((r) => r.legs.length && !r.legs.some((l) => l.routeShortName === last.routeShortName))
          .sort((a, b) => Date.parse(a.endTime) - Date.parse(b.endTime)).slice(0, 2)
          .map((r) => build([...legs, { ...r.legs[0], from: { ...r.legs[0].from, name: last.to.name } }, ...r.legs.slice(1)])))
        .catch(() => []));
    }
  }
  return (await Promise.all(jobs)).flat();
}
