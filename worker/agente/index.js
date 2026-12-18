/* Ren agent panel API (everything under /agente/api/*): forwards to the single AgenteStore Durable Object
   (store.js). Docs: .notes/APPS.md and the Ren project (G:\PROJECTS\ren\docs).
   Two kinds of callers:
     - the Ren VM: POST /vm/sync with "Authorization: Bearer <AGENTE_TOKEN>" (secret). The Worker checks
       the token and tells the object with X-Agente-VM: 1 (a browser can't fake it: the Worker always
       overwrites it).
     - Paloma's panel page (/agente/): cookie session, password in the secret AGENTE_PASSWORD. Writes also
       need the X-Agente header, which a cross-site form can't send. The Worker adds the place
       (Cloudflare's city/country guess) and device for the access log.
   Needs (wrangler.jsonc): AGENTE (Durable Object, SQLite class AgenteStore), secrets AGENTE_PASSWORD and AGENTE_TOKEN. */

import { parseUA } from '../painel/index.js';

export const AGENTE_PREFIX = '/agente/api/';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

export async function handleAgente(request, env) {
  const url = new URL(request.url);
  if (!env.AGENTE) return json({ error: 'not_configured' }, 503);
  const route = '/' + url.pathname.slice(AGENTE_PREFIX.length);
  const stub = env.AGENTE.get(env.AGENTE.idFromName('ren'));
  const headers = new Headers();
  headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

  // The Ren VM
  if (route.startsWith('/vm/')) {
    const auth = request.headers.get('Authorization') || '';
    if (!env.AGENTE_TOKEN || !auth.startsWith('Bearer ') || !(await sameSecret(auth.slice(7), env.AGENTE_TOKEN))) {
      return json({ error: 'unauthorized' }, 401);
    }
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    headers.set('X-Agente-VM', '1');
    headers.set('Content-Type', 'application/json');
    return stub.fetch(new Request('https://agente' + route, { method: 'POST', headers, body: request.body }));
  }

  // The panel page
  if (!['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('X-Agente') !== '1') return json({ error: 'forbidden' }, 403);
  }
  for (const k of ['Cookie', 'Content-Type']) if (request.headers.get(k)) headers.set(k, request.headers.get(k));
  const cf = request.cf || {};
  const ua = parseUA(request.headers.get('User-Agent') || '');
  headers.set('X-Client-IP', request.headers.get('CF-Connecting-IP') || 'local');
  headers.set('X-Client-Place', JSON.stringify({ city: cf.city || '', country: cf.country || '', ...ua }));
  try {
    return await stub.fetch(new Request('https://agente' + route + url.search, {
      method: request.method, headers, body: ['GET', 'HEAD'].includes(request.method) ? null : request.body,
    }));
  } catch (err) {
    console.error('agente api', err);
    return json({ error: 'server_error' }, 500);
  }
}
