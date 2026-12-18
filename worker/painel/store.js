/* VisitsStore Durable Object: the visitor log behind /painel (one instance, named "visits").
   Docs: .notes/APPS.md. The page is /painel/ (painel/index.html + painel/js/app.js).

   SQLite tables (free plan: SQLite-backed class):
     visits    one row per page view. No IP address is ever stored: the place comes from Cloudflare
               (city / region / country of the connection), the device from the User-Agent, and
               "vid" is a random id kept in the visitor's browser (localStorage) to count returns.
     sessions  panel logins (only the SHA-256 of the cookie token is stored)
     fails     failed login attempts, for the brute-force limits
   Rows older than RETENTION_DAYS are deleted by a daily alarm.

   Login: the password in the Worker secret PAINEL_PASSWORD (Cloudflare dashboard). Sessions remember a
   tag of the password, so changing the secret logs every device out.

   Routes (the Worker strips /painel/api; for /hit it adds srv = {city, region, country, device, os, browser}):
     POST /hit        {id, vid, path, ref, src, sw, sh, lang}   new page view (from /static/visit.js)
     POST /end        {id, dur, scroll, clicks}                 time on page, max scroll %, what was clicked
     POST /login      {password}  -> sets the pv_session cookie
     POST /logout
     GET  /me
     GET  /overview?days=7|30|90
     GET  /visits?before=<ts>&limit=<n>                          newest first
     GET  /visitor/:vid                                          every page view of one visitor
     DELETE /visitor/:vid                                        erase one visitor (LGPD request) */

import { DurableObject } from 'cloudflare:workers';

export const RETENTION_DAYS = 90;
const SESSION_DAYS = 30;
const FAILS_PER_IP = 5;      // per 15 minutes
const FAILS_GLOBAL = 30;     // per hour, all IPs together
const END_WINDOW_MS = 12 * 3600e3; // a page view can be updated for 12 hours
const COOKIE = 'pv_session';
const SP_OFFSET_S = 3 * 3600; // São Paulo is UTC-3 all year (no daylight saving since 2019)
const DAY_MS = 86400e3;

const enc = new TextEncoder();
const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;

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
  return `${COOKIE}=${value}; Path=/painel; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0; };

export class VisitsStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY, vid TEXT NOT NULL, ts INTEGER NOT NULL,
      path TEXT, ref TEXT, src TEXT, source TEXT,
      city TEXT, region TEXT, country TEXT,
      device TEXT, os TEXT, browser TEXT,
      screen TEXT, lang TEXT,
      dur INTEGER NOT NULL DEFAULT 0, scroll INTEGER NOT NULL DEFAULT 0, clicks TEXT NOT NULL DEFAULT '[]'
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS visits_ts ON visits (ts)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS visits_vid ON visits (vid, ts)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, pw TEXT, expires INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS fails (ts INTEGER, ip TEXT)');
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) == null) await ctx.storage.setAlarm(Date.now() + 60e3);
    });
  }

  /** Daily: forget page views older than RETENTION_DAYS, expired sessions and old failed logins. */
  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM visits WHERE ts < ?', now - RETENTION_DAYS * DAY_MS);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', now);
    this.sql.exec('DELETE FROM fails WHERE ts < ?', now - 3600e3);
    await this.ctx.storage.setAlarm(now + DAY_MS);
  }

  /*#region login */
  async passwordTag() {
    const pw = this.env.PAINEL_PASSWORD;
    return pw ? (await sha256Hex('painel-session|' + pw)).slice(0, 32) : null;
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
    const pw = this.env.PAINEL_PASSWORD;
    if (!pw) return fail(503, 'not_configured');
    const ip = request.headers.get('X-Client-IP') || 'local';
    const now = Date.now();
    this.sql.exec('DELETE FROM fails WHERE ts < ?', now - 3600e3);
    const mine = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails WHERE ip = ? AND ts > ?', ip, now - 900e3).one();
    const all = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails').one();
    if (mine.n >= FAILS_PER_IP) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((mine.first + 900e3 - now) / 1000) });
    if (all.n >= FAILS_GLOBAL) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((all.first + 3600e3 - now) / 1000) });

    let body = {};
    try { body = await request.json(); } catch { /* empty body */ }
    if (!(await sameSecret(String(body.password || ''), pw))) {
      // The IP is kept only here, for at most an hour, to slow down password guessing.
      this.sql.exec('INSERT INTO fails (ts, ip) VALUES (?, ?)', now, ip);
      return fail(401, 'wrong_password', { left: Math.max(0, FAILS_PER_IP - mine.n - 1) });
    }
    this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', now);
    const token = randomId(32);
    this.sql.exec('INSERT INTO sessions (hash, pw, expires) VALUES (?, ?, ?)', await sha256Hex(token), await this.passwordTag(), now + SESSION_DAYS * DAY_MS);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(token, SESSION_DAYS * 86400, secure) });
  }

  async logout(request, secure) {
    const token = readCookie(request, COOKIE);
    if (token && token.length <= 100) this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha256Hex(token));
    return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0, secure) });
  }
  /*#endregion*/

  /*#region collecting */
  hit(body) {
    const s = body.srv && typeof body.srv === 'object' ? body.srv : {};
    const id = String(body.id || ''), vid = String(body.vid || '');
    if (!ID_RE.test(id) || !ID_RE.test(vid)) return fail(400, 'bad_id');
    const path = str(body.path, 200);
    if (!path.startsWith('/')) return fail(400, 'bad_path');
    const sw = int(body.sw, 0, 20000), sh = int(body.sh, 0, 20000);
    const ref = str(body.ref, 300), src = str(body.src, 60);
    this.sql.exec(
      `INSERT OR IGNORE INTO visits (id, vid, ts, path, ref, src, source, city, region, country, device, os, browser, screen, lang)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, vid, Date.now(), path, ref, src, sourceOf(src, ref),
      str(s.city, 80), str(s.region, 80), str(s.country, 2),
      str(s.device, 12), str(s.os, 30), str(s.browser, 30),
      sw && sh ? `${sw}×${sh}` : '', str(body.lang, 20),
    );
    return new Response(null, { status: 204 });
  }

  end(body) {
    const id = String(body.id || '');
    if (!ID_RE.test(id)) return fail(400, 'bad_id');
    const clicks = Array.isArray(body.clicks) ? body.clicks.slice(0, 20).map((c) => str(c, 120)).filter(Boolean) : [];
    this.sql.exec(
      `UPDATE visits SET dur = MAX(dur, ?), scroll = MAX(scroll, ?),
         clicks = CASE WHEN ? > json_array_length(clicks) THEN ? ELSE clicks END
       WHERE id = ? AND ts > ?`,
      int(body.dur, 0, 12 * 3600), int(body.scroll, 0, 100),
      clicks.length, JSON.stringify(clicks), id, Date.now() - END_WINDOW_MS,
    );
    return new Response(null, { status: 204 });
  }
  /*#endregion*/

  /*#region reading (logged in) */
  overview(days) {
    const since = Date.now() - days * DAY_MS;
    const q = (sql, ...args) => this.sql.exec(sql, since, ...args).toArray();
    const day = `date(ts / 1000 - ${SP_OFFSET_S}, 'unixepoch')`;
    const top = (col, n = 10) => q(`SELECT ${col} AS k, COUNT(*) AS n FROM visits WHERE ts >= ? GROUP BY k ORDER BY n DESC, k LIMIT ${n}`);
    const totals = q(`SELECT COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors,
        CAST(COALESCE(AVG(NULLIF(dur, 0)), 0) AS INTEGER) AS avgDur,
        CAST(COALESCE(AVG(NULLIF(scroll, 0)), 0) AS INTEGER) AS avgScroll
      FROM visits WHERE ts >= ?`)[0];
    // A visitor is "returning" when they also have a page view from before this period.
    totals.returning = q(`SELECT COUNT(DISTINCT v.vid) AS n FROM visits v WHERE v.ts >= ?
        AND EXISTS (SELECT 1 FROM visits o WHERE o.vid = v.vid AND o.ts < ?)`, since)[0].n;
    const todayStart = (Math.floor((Date.now() / 1000 - SP_OFFSET_S) / 86400) * 86400 + SP_OFFSET_S) * 1000;
    totals.today = this.sql.exec('SELECT COUNT(*) AS n FROM visits WHERE ts >= ?', todayStart).one().n;
    return json({
      days,
      totals,
      perDay: q(`SELECT ${day} AS d, COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors FROM visits WHERE ts >= ? GROUP BY d ORDER BY d`),
      pages: top('path', 15),
      sources: top('source', 12),
      countries: top('country'),
      cities: q(`SELECT city || CASE WHEN region != '' THEN ', ' || region ELSE '' END AS k, COUNT(*) AS n
          FROM visits WHERE ts >= ? AND city != '' GROUP BY k ORDER BY n DESC LIMIT 10`),
      devices: top('device', 5),
      os: top('os', 8),
      browsers: top('browser', 8),
    });
  }

  visits(before, limit) {
    const rows = this.sql.exec(
      `SELECT v.*, (SELECT COUNT(*) FROM visits o WHERE o.vid = v.vid) AS total,
              (SELECT COUNT(*) FROM visits o WHERE o.vid = v.vid AND o.ts <= v.ts) AS nth
       FROM visits v WHERE v.ts < ? ORDER BY v.ts DESC LIMIT ?`, before, limit + 1).toArray();
    const more = rows.length > limit;
    return json({ visits: rows.slice(0, limit).map(fix), more });
  }

  visitor(vid) {
    const rows = this.sql.exec('SELECT * FROM visits WHERE vid = ? ORDER BY ts DESC LIMIT 500', vid).toArray();
    return json({ visits: rows.map(fix) });
  }
  /*#endregion*/

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const secure = request.headers.get('X-Forwarded-Proto') === 'https';
    const body = async () => { try { return JSON.parse((await request.text()).slice(0, 8192)); } catch { return {}; } };

    if (method === 'POST' && path === '/hit') return this.hit(await body());
    if (method === 'POST' && path === '/end') return this.end(await body());
    if (method === 'POST' && path === '/login') return this.login(request, secure);
    if (method === 'POST' && path === '/logout') return this.logout(request, secure);

    if (!(await this.session(request))) return fail(401, this.env.PAINEL_PASSWORD ? 'login_required' : 'not_configured');
    if (method === 'GET' && path === '/me') return json({ ok: true, retentionDays: RETENTION_DAYS });
    if (method === 'GET' && path === '/overview') {
      const d = Number(url.searchParams.get('days'));
      return this.overview([1, 7, 30, 90].includes(d) ? d : 30);
    }
    if (method === 'GET' && path === '/visits') {
      const before = Number(url.searchParams.get('before')) || Date.now() + 60e3;
      return this.visits(before, int(url.searchParams.get('limit') || 100, 1, 500));
    }
    const m = /^\/visitor\/([A-Za-z0-9_-]{8,40})$/.exec(path);
    if (m && method === 'GET') return this.visitor(m[1]);
    if (m && method === 'DELETE') {
      const n = this.sql.exec('SELECT COUNT(*) AS n FROM visits WHERE vid = ?', m[1]).one().n;
      this.sql.exec('DELETE FROM visits WHERE vid = ?', m[1]);
      return json({ ok: true, deleted: n });
    }
    return fail(404, 'not_found');
  }
}

/** Where the visit came from, for grouping: ?utm_source / ?ref, else the referring site, else direct. */
export function sourceOf(src, ref) {
  if (src) return src.toLowerCase();
  if (!ref) return '(direto)';
  if (ref.startsWith('/')) return '(dentro do site)';
  try {
    const host = new URL(ref).hostname.replace(/^(www|m|l|lm)\./, '');
    if (/(^|\.)google\./.test(host)) return 'google';
    if (/(^|\.)bing\.com$/.test(host)) return 'bing';
    if (host === 'instagram.com') return 'instagram';
    if (host === 'facebook.com') return 'facebook';
    if (host === 't.co' || host === 'x.com' || host === 'twitter.com') return 'x / twitter';
    if (host === 'linkedin.com' || host === 'lnkd.in') return 'linkedin';
    if (host === 'youtube.com') return 'youtube';
    return host;
  } catch { return '(outro)'; }
}

function fix(r) {
  let clicks = [];
  try { clicks = JSON.parse(r.clicks || '[]'); } catch { /* keep [] */ }
  return { ...r, clicks };
}
