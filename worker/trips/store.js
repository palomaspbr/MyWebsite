/* TripsStore Durable Object: the trips shown on /trips/ (one instance, named "trips").

   Everyone can read. Only Paloma can add, change or delete: user "Paloma" (any case) + the password in
   the Worker secret MYDRIVE_PASSWORD (Cloudflare dashboard), the same login as /mydrive. The password is
   only ever compared here, on the server. Sessions remember a tag of it, so changing the secret logs
   every device out. Same limits as MyDrive against password guessing.

   A trip holds only what the page shows (city, country, month and, optionally, the days): there are no fields for
   flight numbers or places stayed, so they can't be published by accident. Unknown fields are dropped.
     {title, year, month, stops: [{city, cc, lat, lon, via?, diverted?}], modes: [one per leg], days?: [one per leg]}
     via = only a connection, not a place visited; diverted = the flight had to land there.

   Routes (the Worker strips the /trips/api prefix):
     GET    /trips            -> {trips}
     POST   /login            {user, password}   -> sets the tr_session cookie
     POST   /logout
     GET    /me               -> {ok, user} or 401
     POST   /trips            trip -> {trip}     (signed in)
     PUT    /trips/:id        trip -> {trip}     (signed in)
     DELETE /trips/:id                           (signed in) */

import { DurableObject } from 'cloudflare:workers';
import { SEED } from './seed.js';

const SESSION_DAYS = 30;
const FAILS_PER_IP = 5;                      // per 15 minutes
const FAILS_GLOBAL = 30;                     // per hour, all IPs together
const COOKIE = 'tr_session';
const USER = 'Paloma';
const MODES = ['flight', 'bus', 'car', 'train', 'boat'];
const MAX_TRIPS = 500;
const MAX_STOPS = 20;
const MAX_BODY = 10000;

const enc = new TextEncoder();

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}
const fail = (status, code, extra = {}) => json({ error: code, ...extra }, status);

async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomId(bytes) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Constant-time comparison of two strings (compares their SHA-256 digests). */
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b))),
  ]);
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(x, y);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

function cookie(value, maxAge, secure) {
  return `${COOKIE}=${value}; Path=/trips; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** A clean trip, or the name of what is wrong with it. */
function cleanTrip(b) {
  if (!b || typeof b !== 'object') return 'bad_request';
  const title = text(b.title, 60);
  if (!title) return 'bad_title';
  // The exact days are optional. With a first day, the month and year come from it.
  const start = day(b.start), end = day(b.end);
  if ((b.start && !start) || (b.end && !end) || (end && (!start || end < start))) return 'bad_dates';
  const year = start ? Number(start.slice(0, 4)) : Number(b.year), month = start ? Number(start.slice(5, 7)) : Number(b.month);
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return 'bad_year';
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'bad_month';
  if (!Array.isArray(b.stops) || b.stops.length < 2 || b.stops.length > MAX_STOPS) return 'bad_stops';
  const stops = [];
  for (const s of b.stops) {
    const city = text(s?.city, 80), cc = String(s?.cc ?? '').toUpperCase();
    const { lat, lon } = s ?? {};
    if (!city || !/^[A-Z]{2}$/.test(cc) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return 'bad_stops';
    const stop = { city, cc, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
    if (s.via === true) stop.via = true;
    if (s.via === true && s.diverted === true) stop.diverted = true;
    stops.push(stop);
  }
  if (!Array.isArray(b.modes) || b.modes.length !== stops.length - 1 || !b.modes.every((m) => MODES.includes(m))) return 'bad_modes';
  // The day each leg left, optional: one per leg ('' = not filled in), in order and inside the trip.
  let days = null;
  if (b.days !== undefined) {
    if (!Array.isArray(b.days) || b.days.length !== b.modes.length) return 'bad_dates';
    days = b.days.map(day);
    if (days.some((x, i) => b.days[i] && !x)) return 'bad_dates';
    const known = days.filter(Boolean);
    if (known.length && (!start || known[0] < start || known.some((x, i) => i && x < known[i - 1]) || (end && known[known.length - 1] > end))) return 'bad_dates';
    if (!known.length) days = null;
  }
  return { title, year, month, ...(start ? { start } : {}), ...(end ? { end } : {}), stops, modes: b.modes.slice(), ...(days ? { days } : {}) };
}

/** 'YYYY-MM-DD' of a real day, or ''. */
function day(v) {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : '';
}

export class TripsStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, year INTEGER, month INTEGER, created INTEGER, data TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, pw TEXT, expires INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS fails (ts INTEGER, ip TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)');
    // First trips, once only: deleting them later must not bring them back.
    if (!this.sql.exec("SELECT v FROM meta WHERE k = 'seeded'").toArray().length) {
      ctx.storage.transactionSync(() => {
        SEED.forEach((t, i) => this.save(randomId(9), t, i));
        this.sql.exec("INSERT INTO meta (k, v) VALUES ('seeded', '1')");
      });
    }
    // Once only (2026-12-29): the first four trips get their dates, and Belgium its train to Leuven.
    // A trip already edited on the site keeps what Paloma wrote there.
    if (!this.sql.exec("SELECT v FROM meta WHERE k = 'dates-2026'").toArray().length) {
      ctx.storage.transactionSync(() => {
        const cities = (t) => t.stops.map((s) => s.city).join('>');
        for (const { id, ...old } of this.list()) {
          const now = SEED.find((t) => t.title === old.title && t.year === old.year && t.month === old.month);
          if (!now || old.start) continue;
          const oldRoute = cities(old) === 'S\u00e3o Paulo>Lisbon>Brussels>London>S\u00e3o Paulo';
          const trip = { ...old, start: now.start, end: now.end, ...(oldRoute ? { stops: now.stops, modes: now.modes } : {}) };
          this.sql.exec('UPDATE trips SET data = ? WHERE id = ?', JSON.stringify(trip), id);
        }
        this.sql.exec("INSERT INTO meta (k, v) VALUES ('dates-2026', '1')");
      });
    }
    // Once only (2026-12-29): the day of each leg for the same trips, if their route and dates are still the same.
    if (!this.sql.exec("SELECT v FROM meta WHERE k = 'days-2026'").toArray().length) {
      ctx.storage.transactionSync(() => {
        const route = (t) => JSON.stringify([t.start, t.end, t.stops.map((s) => s.city), t.modes]);
        for (const { id, ...old } of this.list()) {
          const now = SEED.find((t) => route(t) === route(old));
          if (now && !old.days) this.sql.exec('UPDATE trips SET data = ? WHERE id = ?', JSON.stringify({ ...old, days: now.days }), id);
        }
        this.sql.exec("INSERT INTO meta (k, v) VALUES ('days-2026', '1')");
      });
    }
  }

  save(id, trip, created) {
    this.sql.exec('INSERT INTO trips (id, year, month, created, data) VALUES (?, ?, ?, ?, ?)', id, trip.year, trip.month, created, JSON.stringify(trip));
  }

  list() {
    return this.sql.exec("SELECT id, data FROM trips ORDER BY year, month, COALESCE(json_extract(data, '$.start'), ''), created").toArray().map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  }

  async passwordTag() {
    const pw = this.env.MYDRIVE_PASSWORD;
    return pw ? (await sha256Hex('trips-session|' + pw)).slice(0, 32) : null;
  }

  async session(request) {
    const token = readCookie(request, COOKIE);
    if (!token || token.length > 100) return false;
    const tag = await this.passwordTag();
    if (!tag) return false;
    const rows = this.sql.exec('SELECT pw, expires FROM sessions WHERE hash = ?', await sha256Hex(token)).toArray();
    return rows.length > 0 && rows[0].pw === tag && rows[0].expires > Date.now();
  }

  async login(request, secure) {
    const pw = this.env.MYDRIVE_PASSWORD;
    if (!pw) return fail(503, 'not_configured');
    let body = {};
    try { body = await request.json(); } catch { /* empty body */ }
    const userOk = String(body?.user || '').trim().toLowerCase() === USER.toLowerCase();
    const passOk = await sameSecret(String(body?.password || ''), pw);

    // No await between counting the failures and writing the new one, so parallel guesses can't slip past the limit.
    const ip = request.headers.get('X-Client-IP') || 'local';
    const now = Date.now();
    this.sql.exec('DELETE FROM fails WHERE ts < ?', now - 3600e3);
    const mine = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails WHERE ip = ? AND ts > ?', ip, now - 900e3).one();
    const all = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails').one();
    if (mine.n >= FAILS_PER_IP) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((mine.first + 900e3 - now) / 1000) });
    if (all.n >= FAILS_GLOBAL) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((all.first + 3600e3 - now) / 1000) });
    if (!userOk || !passOk) {
      this.sql.exec('INSERT INTO fails (ts, ip) VALUES (?, ?)', now, ip);
      return fail(401, 'wrong_login', { left: Math.max(0, FAILS_PER_IP - mine.n - 1) });
    }
    this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', now);
    const token = randomId(32);
    this.sql.exec('INSERT INTO sessions (hash, pw, expires) VALUES (?, ?, ?)', await sha256Hex(token), await this.passwordTag(), now + SESSION_DAYS * 86400e3);
    return json({ ok: true, user: USER }, 200, { 'Set-Cookie': cookie(token, SESSION_DAYS * 86400, secure) });
  }

  async fetch(request) {
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    const method = request.method;
    const secure = request.headers.get('X-Forwarded-Proto') !== 'http';
    try {
      if (path === '/trips' && method === 'GET') return json({ trips: this.list() });
      if (path === '/login' && method === 'POST') return await this.login(request, secure);
      if (path === '/logout' && method === 'POST') {
        const token = readCookie(request, COOKIE);
        if (token) this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha256Hex(token));
        return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0, secure) });
      }

      if (!(await this.session(request))) return fail(401, 'login_required');
      if (path === '/me' && method === 'GET') return json({ ok: true, user: USER });

      const m = /^\/trips(?:\/([A-Za-z0-9_-]{12}))?$/.exec(path);
      if (!m) return fail(404, 'not_found');
      const id = m[1];
      const exists = id && this.sql.exec('SELECT id FROM trips WHERE id = ?', id).toArray().length > 0;

      if (id && !exists) return fail(404, 'not_found');
      if (id && method === 'DELETE') {
        this.sql.exec('DELETE FROM trips WHERE id = ?', id);
        return json({ ok: true });
      }
      if ((id && method === 'PUT') || (!id && method === 'POST')) {
        const raw = await request.text();
        if (raw.length > MAX_BODY) return fail(413, 'too_big');
        let body = null;
        try { body = JSON.parse(raw); } catch { /* reported below */ }
        const trip = cleanTrip(body);
        if (typeof trip === 'string') return fail(400, trip);
        if (id) {
          this.sql.exec('UPDATE trips SET year = ?, month = ?, data = ? WHERE id = ?', trip.year, trip.month, JSON.stringify(trip), id);
          return json({ trip: { id, ...trip } });
        }
        if (this.sql.exec('SELECT COUNT(*) AS n FROM trips').one().n >= MAX_TRIPS) return fail(409, 'too_many_trips');
        const newId = randomId(9);
        this.save(newId, trip, Date.now());
        return json({ trip: { id: newId, ...trip } }, 201);
      }
      return fail(405, 'method_not_allowed');
    } catch (err) {
      console.error('trips', err);
      return fail(500, 'server_error');
    }
  }
}
