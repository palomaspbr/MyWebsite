/* MyCommute API (/mycommute/api/*): live city-bus arrivals from SPTrans Olho Vivo.
   Exists only to keep the SPTrans token secret and to share answers between people (cached 15 s per stop).
   Routes and timetables don't pass here: the browser asks Transitous directly (see mycommute/js/api.js).
     GET live?stop=<SPTrans stop code> -> { now: "HH:MM", lines: [{ code, to, dir, buses: [{ at: "HH:MM", accessible }] }] }
   Secret: SPTRANS_TOKEN (Cloudflare dashboard). Without it the answer is 503 not_configured and the app shows timetables. */

export const MYCOMMUTE_PREFIX = '/mycommute/api/';
const API = 'https://api.olhovivo.sptrans.com.br/v2.1';
const CACHE_SECONDS = 15;

let session = ''; // Olho Vivo login cookie, reused while this Worker instance lives

function json(obj, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(obj), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
  });
}
const ask = (path, init = {}) => fetch(API + path, { ...init, signal: AbortSignal.timeout(8000) });

async function login(token) {
  const res = await ask('/Login/Autenticar?token=' + encodeURIComponent(token), { method: 'POST', headers: { 'Content-Length': '0' } });
  const ok = res.ok && (await res.text()).trim() === 'true';
  const cookie = (res.headers.get('Set-Cookie') || '').split(';')[0];
  session = ok ? cookie : '';
  return !!session;
}

async function arrivals(stop, token) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!session && !(await login(token))) return { error: 'bad_token' };
    const res = await ask('/Previsao/Parada?codigoParada=' + stop, { headers: { Cookie: session } });
    if (res.ok) return { data: await res.json() };
    await res.body?.cancel();
    if (res.status !== 401 && res.status !== 403) return { error: 'upstream' };
    session = ''; // expired: log in again once
  }
  return { error: 'upstream' };
}

export function simplify(data) {
  const lines = (data && data.p && data.p.l) || [];
  return {
    now: (data && data.hr) || '',
    lines: lines.map((l) => ({
      code: l.c, to: l.lt0, dir: l.sl,
      buses: (l.vs || []).filter((v) => /^\d{1,2}:\d{2}$/.test(v.t)).slice(0, 4).map((v) => ({ at: v.t, accessible: !!v.a })),
    })),
  };
}

export async function handleMyCommute(request, env) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return json({ error: 'method' }, 405);
  if (url.pathname !== MYCOMMUTE_PREFIX + 'live') return json({ error: 'not_found' }, 404);
  // Only for the app itself: other sites and scripts shouldn't spend the token.
  if (request.headers.get('Sec-Fetch-Site') !== 'same-origin') return json({ error: 'forbidden' }, 403);
  const stop = url.searchParams.get('stop') || '';
  if (!/^\d{1,12}$/.test(stop)) return json({ error: 'bad_stop' }, 400);
  if (!env.SPTRANS_TOKEN) return json({ error: 'not_configured' }, 503);

  const cache = globalThis.caches && caches.default;
  const key = new Request(`${url.origin}${MYCOMMUTE_PREFIX}live?stop=${stop}`);
  const hit = cache && (await cache.match(key));
  if (hit) return hit;
  try {
    const { data, error } = await arrivals(stop, env.SPTRANS_TOKEN);
    if (error) { console.error('mycommute live:', error); return json({ error }, 502); }
    const res = json(simplify(data), 200, CACHE_SECONDS);
    if (cache) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    console.error('mycommute live:', String(err && err.message));
    return json({ error: 'upstream' }, 502);
  }
}
