/* Trips of the Year API (everything under /trips/api/*): forwards to the single TripsStore Durable
   Object (store.js), which keeps the trips and does the login.
   Here: only same-site requests may change anything (Origin + a custom header, which a cross-site
   form or image can't send). Needs (wrangler.jsonc): TRIPS (Durable Object, SQLite class TripsStore)
   and the secret MYDRIVE_PASSWORD (the same login as /mydrive: user Paloma). */

export const TRIPS_PREFIX = '/trips/api/';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function handleTrips(request, env) {
  const url = new URL(request.url);
  if (!env.TRIPS) return json({ error: 'not_configured' }, 503);

  if (!['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('X-Trips') !== '1') {
      return json({ error: 'forbidden' }, 403);
    }
  }

  const inner = new URL('https://trips/' + url.pathname.slice(TRIPS_PREFIX.length));
  const headers = new Headers(request.headers);
  headers.set('X-Client-IP', request.headers.get('CF-Connecting-IP') || 'local');
  headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
  try {
    const stub = env.TRIPS.get(env.TRIPS.idFromName('trips'));
    return await stub.fetch(new Request(inner, { method: request.method, headers, body: request.body }));
  } catch (err) {
    console.error('trips api', err);
    return json({ error: 'server_error' }, 500);
  }
}
