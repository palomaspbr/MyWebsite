/* Visitor panel API (everything under /painel/api/*): forwards to the single VisitsStore Durable Object
   (store.js), adding what the Worker knows about the request:
     - place: request.cf city / region / country (Cloudflare's guess from the connection; the IP itself is
       never passed on, except as X-Client-IP for the login brute-force limit, which keeps it at most 1 hour)
     - device / OS / browser parsed from the User-Agent
   These go to the object in the JSON body ("srv"), never as headers.
   Page views come from /static/visit.js (POST /hit, then /end when the page is hidden or closed).
   Only requests from the site itself are accepted; known bots and crawlers are dropped.
   Panel routes (login, data) also need the X-Painel header, which a cross-site form or image can't send.
   Needs (wrangler.jsonc): VISITS (Durable Object, SQLite class VisitsStore) and the secret PAINEL_PASSWORD. */

export const PAINEL_PREFIX = '/painel/api/';

const SITE_HOSTS = new Set(['palomaliz.com.br', 'www.palomaliz.com.br', 'localhost', '127.0.0.1']);
const BOT_RE = /bot|crawl|spider|slurp|preview|fetch|scan|monitor|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|httpclient|okhttp|go-http|java\//i;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
const empty = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

function hostOf(value) {
  try { return new URL(value).hostname; } catch { return ''; }
}

/** {device, os, browser} from a User-Agent string (good enough for a personal panel). */
export function parseUA(ua) {
  ua = ua || '';
  let os = 'Outro';
  if (/iPhone|iPod/.test(ua)) os = 'iOS';
  else if (/iPad/.test(ua)) os = 'iPadOS';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  let browser = 'Outro';
  if (/Instagram/.test(ua)) browser = 'Instagram (app)';
  else if (/FBAN|FBAV|FB_IAB/.test(ua)) browser = 'Facebook (app)';
  else if (/LinkedInApp/.test(ua)) browser = 'LinkedIn (app)';
  else if (/TikTok|musical_ly|BytedanceWebview/.test(ua)) browser = 'TikTok (app)';
  else if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox|FxiOS/.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/.test(ua)) browser = 'Chrome';
  else if (/Safari/.test(ua)) browser = 'Safari';

  let device = 'Computador';
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'Tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) device = 'Celular';
  return { device, os, browser };
}

export async function handlePainel(request, env) {
  const url = new URL(request.url);
  if (!env.VISITS) return json({ error: 'not_configured' }, 503);
  const route = '/' + url.pathname.slice(PAINEL_PREFIX.length);
  const origin = request.headers.get('Origin');
  const stub = () => env.VISITS.get(env.VISITS.idFromName('visits'));

  // Page views from /static/visit.js
  if (route === '/hit' || route === '/end') {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const from = hostOf(origin || request.headers.get('Referer') || '');
    if (!SITE_HOSTS.has(from)) return json({ error: 'forbidden' }, 403);
    const ua = request.headers.get('User-Agent') || '';
    if (!ua || BOT_RE.test(ua)) return empty();
    let data;
    try { data = JSON.parse((await request.text()).slice(0, 8192)); } catch { return json({ error: 'bad_json' }, 400); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'bad_json' }, 400);
    // What the Worker knows goes in "srv" (always overwritten, so a page can't fake it).
    if (route === '/hit') {
      const cf = request.cf || {};
      data.srv = { city: cf.city || '', region: cf.region || '', country: cf.country || '', ...parseUA(ua) };
    } else {
      delete data.srv;
    }
    try {
      return await stub().fetch(new Request('https://visits' + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      }));
    } catch (err) {
      console.error('painel hit', err);
      return empty();
    }
  }

  // The panel itself
  if (!['GET', 'HEAD'].includes(request.method)) {
    if ((origin && origin !== url.origin) || request.headers.get('X-Painel') !== '1') return json({ error: 'forbidden' }, 403);
  }
  const headers = new Headers();
  for (const k of ['Cookie', 'Content-Type']) if (request.headers.get(k)) headers.set(k, request.headers.get(k));
  headers.set('X-Client-IP', request.headers.get('CF-Connecting-IP') || 'local');
  headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
  try {
    return await stub().fetch(new Request('https://visits' + route + url.search, {
      method: request.method, headers, body: ['GET', 'HEAD'].includes(request.method) ? null : request.body,
    }));
  } catch (err) {
    console.error('painel api', err);
    return json({ error: 'server_error' }, 500);
  }
}
