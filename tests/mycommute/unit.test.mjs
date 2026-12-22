// node --test tests/mycommute/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { peakTrips, needsFix, midday, isBroken } from '../../mycommute/js/peak.js';
import { rank, board, cleanName, minutesBetween, decodeLine, toHash, fromHash, sptransCode } from '../../mycommute/js/trip.js';
import { words } from '../../mycommute/js/words.js';
import { houseAt, mergePlaces, parse, searchLocal, useLoader } from '../../mycommute/js/search.js';
import { existsSync, readFileSync } from 'node:fs';
import { handleMyCommute, simplify } from '../../worker/mycommute/index.js';

const T = (hhmm) => Date.parse(`2026-12-22T${hhmm}:00-03:00`);
const leg = (route, mode, a, b, start, end) => ({ mode, routeShortName: route, from: { name: a, lat: 1, lon: 2 }, to: { name: b, lat: 3, lon: 4 },
  startTime: new Date(T(start)).toISOString(), endTime: new Date(T(end)).toISOString() });
const trip = (...legs) => ({ legs, startTime: legs[0].startTime, endTime: legs.at(-1).endTime });

test('rush hours in São Paulo time', () => {
  assert.equal(needsFix(T('08:00')), true);
  assert.equal(needsFix(T('11:00')), false);
  assert.equal(isBroken('METRÔ L1', T('16:30')), true);
  assert.equal(isBroken('METRÔ L2', T('16:30')), false);
  assert.equal(midday(T('22:30')), T('11:00'));
});

test('rail-only trip moves to the asked time, or ends at it', async () => {
  const ref = { itineraries: [trip(leg('', 'WALK', 'A', 'S1', '11:03', '11:05'), leg('METRÔ L1', 'SUBWAY', 'S1', 'S2', '11:06', '11:20'), leg('', 'WALK', 'S2', 'B', '11:20', '11:23'))] };
  const [go] = await peakTrips({ time: T('08:00') }, async () => ref);
  assert.equal(Date.parse(go.startTime), T('08:00'));
  assert.equal(Date.parse(go.endTime), T('08:20'));
  assert.equal(go.estimated, true);
  const [by] = await peakTrips({ time: T('08:00'), arriveBy: true }, async () => ref);
  assert.equal(Date.parse(by.endTime), T('08:00'));
});

test('metro then bus: only the metro part moves, the bus is asked again', async () => {
  const calls = [];
  const getPlan = async (q) => {
    calls.push(q);
    if (calls.length === 1) return { itineraries: [trip(leg('METRÔ L1', 'SUBWAY', 'S1', 'S2', '11:00', '11:15'), leg('042', 'BUS', 'S2', 'B', '11:30', '12:30'))] };
    return { itineraries: [trip(leg('042', 'BUS', 'START', 'B', '08:25', '09:25'))] };
  };
  const [it] = await peakTrips({ time: T('08:00'), to: {} }, getPlan);
  assert.equal(calls[1].time, T('08:15'));
  assert.equal(Date.parse(it.endTime), T('09:25'));
  assert.equal(it.legs[1].from.name, 'S2');
});

test('a bus before the metro is never moved', async () => {
  const ref = { itineraries: [trip(leg('1', 'BUS', 'A', 'S1', '11:00', '11:10'), leg('METRÔ L1', 'SUBWAY', 'S1', 'S2', '11:12', '11:20'))] };
  assert.deepEqual(await peakTrips({ time: T('08:00') }, async () => ref), []);
});

test('ranking groups the same lines and tags the first to arrive', () => {
  const a = trip(leg('X', 'BUS', 'A', 'B', '08:05', '08:40')), a2 = trip(leg('X', 'BUS', 'A', 'B', '08:20', '08:55'));
  const c = trip(leg('Y', 'BUS', 'A', 'M', '08:00', '08:10'), leg('Z', 'BUS', 'M', 'B', '08:12', '08:38'));
  const r = rank([a2, c, a], { time: T('08:00') });
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].later, ['08:20']);
  assert.equal(r[1].tag, 'tag_first');
  assert.equal(r[0].tag, 'tag_few');
});

test('arrivals: live replaces the timetable for that line only', () => {
  const now = T('10:00');
  const st = (route, head, at, stopId) => ({ routeShortName: route, headsign: head, mode: 'BUS', place: { stopId, name: 'Stop', departure: new Date(T(at)).toISOString() } });
  const rows = board([st('271C-10', 'North', '10:09', 'br-sao-paulo_55'), st('042', 'Far', '10:04', 'br-ARTESP_9'), st('999', 'Gone', '09:50', 'br-ARTESP_9')],
    { 55: { now: '10:00', lines: [{ code: '271C-10', to: 'N', dir: 1, buses: [{ at: '10:02' }] }] } }, now);
  assert.deepEqual(rows.map((r) => [r.route, r.live, r.times[0].min]), [['271C-10', true, 2], ['042', false, 4]]);
  assert.equal(rows[0].headsign, 'North');
});

test('small helpers', () => {
  assert.equal(cleanName('Rua X, 167 - Centro, Cidade - SP, 07600-000, Brasil'), 'Rua X, 167 - Centro, Cidade');
  assert.equal(cleanName('Sé ,  -'), 'Sé');
  assert.equal(minutesBetween('23:58', '00:03'), 5);
  assert.equal(minutesBetween('10:01', '10:00'), 0);
  assert.equal(sptransCode('br-ARTESP_123'), null);
  assert.deepEqual(decodeLine('_p~iF~ps|U_ulLnnqC', 5), [[38.5, -120.2], [40.7, -120.95]]);
  const from = { lat: -23.5505, lon: -46.6333, name: 'Praça, & Sé' }, to = { lat: -23.56, lon: -46.65, name: 'B' };
  assert.deepEqual(fromHash(toHash(from, to)), { from, to });
  assert.equal(fromHash('#f=abc&t=1,2,x'), null);
});

test('live proxy: logs in, retries once when the login expired, hides the token', async () => {
  const req = (q, site = 'same-origin') => new Request('https://x.test/mycommute/api/live?stop=' + q, { headers: { 'Sec-Fetch-Site': site } });
  const env = { SPTRANS_TOKEN: 'secret-token' };
  assert.equal((await handleMyCommute(req('1'), {})).status, 503);
  assert.equal((await handleMyCommute(req('1', 'cross-site'), env)).status, 403);
  assert.equal((await handleMyCommute(req('1;2'), env)).status, 400);
  const real = globalThis.fetch;
  let logins = 0, asks = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('Autenticar')) { logins++; return new Response('true', { headers: { 'Set-Cookie': `apiCredentials=c${logins}; path=/` } }); }
    if (++asks === 2) return new Response('{}', { status: 401 });
    return Response.json({ hr: '10:00', p: { cp: 1, l: [{ c: '1-10', sl: 1, lt0: 'N', lt1: 'S', vs: [{ t: '10:05', a: true }, { t: 'x' }] }] } });
  };
  try {
    const first = await (await handleMyCommute(req('1'), env)).text();
    assert.deepEqual(JSON.parse(first), { now: '10:00', lines: [{ code: '1-10', to: 'N', dir: 1, buses: [{ at: '10:05', accessible: true }] }] });
    assert.ok(!first.includes('secret-token'));
    assert.equal((await handleMyCommute(req('2'), env)).status, 200);
    assert.equal(logins, 2);
    globalThis.fetch = async () => { throw new Error('down'); };
    assert.equal((await handleMyCommute(req('3'), env)).status, 502);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(simplify(null), { now: '', lines: [] });
});

test('words: abbreviations, accents, spelling and numbers written out', () => {
  assert.deepEqual(words('R. Dr. Zuquim'), words('rua doutor zuquim'));
  assert.deepEqual(words('Av. Luís de Souza'), words('avenida Luiz Sousa'));
  assert.deepEqual(words('Rua Vinte e Cinco de Março'), words('rua 25 de marco'));
  assert.notDeepEqual(words('Sé'), words('Zé'));
});

test('house number: only after a name, never the postcode', () => {
  assert.equal(parse('rua doutor zuquim 859').number, 859);
  assert.equal(parse('R. Dr. Zuquim, 859 - Santana, São Paulo - SP, 02035-011').number, 859);
  assert.equal(parse('rua 25 de março').number, null);
  assert.equal(parse('rua 25 de março 500').number, 500);
});

test('a house between two known numbers is placed between them', () => {
  const street = [100, -2350000, -4660000, 100, 100, 0];
  assert.deepEqual(houseAt(street, 150), { lat: -23.4995, lon: -46.6, exact: true });
  assert.equal(houseAt(street, 900).exact, false);
});

test('the real data finds places and addresses', async () => {
  useLoader(async (path) => {
    const url = new URL('../../mycommute/data/' + path, import.meta.url);
    return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null;
  });
  const first = async (text) => mergePlaces([], await searchLocal(text), text)[0];
  const near = (p, lat, lon) => assert.ok(Math.abs(p.lat - lat) < 0.002 && Math.abs(p.lon - lon) < 0.002, JSON.stringify(p));
  const gym = await first('tracer parkour santana');
  assert.equal(gym.name, 'Tracer Parkour');
  near(gym, -23.4977, -46.6223);
  const house = await first('rua doutor zuquim 859');
  assert.equal(house.name, 'Rua Doutor Zuquim, 859');
  near(house, -23.4977, -46.6221);
  assert.match((await first('rua 25 de março 500')).area, /Sé, São Paulo/);
  assert.equal(await first('xyzqwv'), undefined);
});
