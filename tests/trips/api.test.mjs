// Trips API: who may read, who may write, what is stored. Needs a local server with a fresh database:
//   npx wrangler@4 dev --port 8798 --persist-to <new empty folder>     (.dev.vars: MYDRIVE_PASSWORD="local-test-only")
//   node tests/trips/api.test.mjs http://localhost:8798
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://localhost:8798';
const api = base + '/trips/api/';
let cookie = '';
const call = async (route, method = 'GET', body, headers = {}) => {
  const res = await fetch(api + route, {
    method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    headers: { ...(method === 'GET' ? {} : { 'X-Trips': '1', Origin: base }), ...(cookie ? { Cookie: cookie } : {}), ...headers },
  });
  return { status: res.status, data: await res.json().catch(() => null), set: res.headers.get('set-cookie') || '' };
};
const stops = [{ city: 'São Paulo', cc: 'BR', lat: -23.55, lon: -46.64 }, { city: 'Lima', cc: 'PE', lat: -12.04, lon: -77.03 }];
const good = { title: 'Peru', year: 2027, month: 2, stops, modes: ['flight'] };

let r = await call('trips');
assert.equal(r.status, 200);
assert.deepEqual(r.data.trips.map((t) => t.title), ['Belgium', 'Canada', 'Brasília', 'Rio de Janeiro']);
assert.deepEqual(r.data.trips[3].modes, ['bus', 'car']);
assert.deepEqual(r.data.trips[0].stops.map((s) => s.city), ['São Paulo', 'Lisbon', 'Brussels', 'Leuven', 'Brussels', 'London', 'São Paulo']);
assert.ok(r.data.trips.every((t) => t.start && t.end > t.start && t.days.length === t.modes.length && t.days[0] === t.start));
assert.deepEqual(r.data.trips[1].stops.filter((s) => s.diverted).map((s) => s.city), ['Miami']);
const id = r.data.trips[0].id;

for (const [route, method] of [['trips', 'POST'], ['trips/' + id, 'PUT'], ['trips/' + id, 'DELETE'], ['me', 'GET']]) {
  assert.equal((await call(route, method, method === 'GET' ? undefined : good)).status, 401, method + ' without login');
}
cookie = 'tr_session=made-up';
assert.equal((await call('trips', 'POST', good)).status, 401, 'made-up session');
cookie = '';

assert.equal((await call('login', 'POST', { user: 'Paloma', password: 'nope' })).data.error, 'wrong_login');
assert.equal((await call('login', 'POST', { user: 'someone', password: 'local-test-only' })).data.error, 'wrong_login');
assert.equal((await call('login', 'POST', { user: 'Paloma', password: 'local-test-only' }, { 'X-Trips': '' })).status, 403, 'no custom header');
assert.equal((await call('login', 'POST', { user: 'Paloma', password: 'local-test-only' }, { Origin: 'https://evil.example' })).status, 403, 'other site');
r = await call('login', 'POST', { user: ' paloma ', password: 'local-test-only' });
assert.equal(r.status, 200);
assert.match(r.set, /HttpOnly/); assert.match(r.set, /Path=\/trips/); assert.match(r.set, /SameSite=Lax/);
cookie = r.set.split(';')[0];
assert.equal((await call('me')).status, 200);
assert.equal((await call('trips', 'POST', good, { Origin: 'https://evil.example' })).status, 403, 'other site with the cookie');

// Flight numbers and hotels are never stored, even if sent.
r = await call('trips', 'POST', { ...good, title: '<b>Peru</b>', date: '2027-02-03', flight: 'XX123', stops: [{ ...stops[0], hotel: 'Secret' }, stops[1]] });
assert.equal(r.status, 201);
assert.deepEqual(Object.keys(r.data.trip).sort(), ['id', 'modes', 'month', 'stops', 'title', 'year']);
assert.ok(!JSON.stringify((await call('trips')).data).match(/2027-02-03|XX123|Secret|</));
const mine = r.data.trip.id;

for (const [why, bad] of Object.entries({
  bad_title: { title: ' ' }, bad_month: { month: 13 }, bad_year: { year: 'x' }, bad_modes: { modes: [] }, bad_dates: { start: '2027-02-30' },
  bad_stops: { stops: [stops[0], { ...stops[1], lat: '1' }] },
})) assert.equal((await call('trips', 'POST', { ...good, ...bad })).data.error, why);
assert.equal((await call('trips', 'POST', 'not json')).status, 400);
assert.equal((await call('trips', 'POST', 'x'.repeat(20000))).status, 413);

assert.equal((await call('trips/' + mine, 'PUT', { ...good, month: 5 })).data.trip.month, 5);
assert.equal((await call('trips/' + mine, 'DELETE')).status, 200);
assert.equal((await call('trips/' + mine, 'DELETE')).status, 404);
assert.equal((await call('trips')).data.trips.length, 4);

// Exact days are optional; the month and year follow the first day.
r = await call('trips', 'POST', { ...good, start: '2028-05-30', end: '2028-06-02' });
assert.deepEqual([r.data.trip.year, r.data.trip.month, r.data.trip.start, r.data.trip.end], [2028, 5, '2028-05-30', '2028-06-02']);
assert.equal((await call('trips/' + r.data.trip.id, 'DELETE')).status, 200);
for (const d of [{ end: '2027-02-05' }, { start: '2027-02-05', end: '2027-02-01' }]) assert.equal((await call('trips', 'POST', { ...good, ...d })).data.error, 'bad_dates');

// The day of each leg: one per leg, in order, inside the trip.
const dated = { ...good, start: '2028-05-30', end: '2028-06-02' };
r = await call('trips', 'POST', { ...dated, days: ['2028-05-30'] });
assert.deepEqual(r.data.trip.days, ['2028-05-30']);
assert.equal((await call('trips/' + r.data.trip.id, 'DELETE')).status, 200);
for (const days of [['2028-05-29'], ['2028-06-03'], ['nope'], [], ['2028-05-30', '2028-05-31'], 'x']) assert.equal((await call('trips', 'POST', { ...dated, days })).data.error, 'bad_dates');
assert.equal((await call('trips', 'POST', { ...good, days: ['2027-02-03'] })).data.error, 'bad_dates', 'days need a first day');

const old = cookie;
assert.equal((await call('logout', 'POST')).status, 200);
cookie = old;
assert.equal((await call('me')).status, 401, 'signed-out session is dead');
cookie = '';
for (let i = 0; i < 5; i++) await call('login', 'POST', { user: 'Paloma', password: 'nope' + i });
assert.equal((await call('login', 'POST', { user: 'Paloma', password: 'local-test-only' })).status, 429, 'locked after 5 wrong tries');
console.log('trips api: all good');
