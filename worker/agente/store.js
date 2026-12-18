/* AgenteStore Durable Object: the "mailbox" between Paloma's panel (/agente/) and the Ren VM
   (one instance, named "ren"). The VM never receives connections: every 15 s it POSTs /vm/sync with its
   status, new activity events and pending actions, and gets back the current config plus the commands
   Paloma gave in the panel. Docs: .notes/APPS.md, G:\PROJECTS\ren\docs\ARQUITETURA.md.

   SQLite tables:
     kv        config, status (+ when it arrived), pending actions, contacts (JSON blobs)
     events    everything Ren did (Paloma asked to see the content), deleted after EVENT_DAYS
     commands  queue of panel -> VM commands (approve/deny an action, test message)
     sessions  panel logins (only the SHA-256 of the cookie token)
     logins    access log of the panel: when, place, device, success or not (ACCESS_DAYS)
     fails     failed logins per IP, for the brute-force limit (kept 1 hour)

   Routes (the Worker strips /agente/api):
     POST /vm/sync    (VM only)   {status, events[], pending[], contacts?, configPatch?} -> {config, actions[]}
     POST /login      {password}
     POST /logout
     GET  /me
     GET  /state                  status, config, pending, queued commands, online flag
     PUT  /config     {config}    replaces the config (validated against DEFAULT_CONFIG)
     GET  /events?before=&kind=&q=&limit=
     POST /command    {type: approve|deny|test, code?}
     GET  /contacts
     GET  /access                 panel logins + active sessions
     POST /sessions/revoke        log out every other device */

import { DurableObject } from 'cloudflare:workers';

const EVENT_DAYS = 30;
const ACCESS_DAYS = 90;
const SESSION_DAYS = 30;
const FAILS_PER_IP = 5;
const FAILS_GLOBAL = 30;
const DAY_MS = 86400e3;
const COOKIE = 'ag_session';
const enc = new TextEncoder();

/* Same shape as DEFAULT_RUNTIME in the Ren project (src/config.js). Keep the two in sync. */
export const DEFAULT_CONFIG = {
  enabled: true,
  rehearsal: true,
  model: 'sonnet',
  maxPerDay: 150,
  contextMessages: 30,
  prefix: '🤖 Ren:',
  perms: {
    whatsapp_read: true, whatsapp_send: true,
    email_read: true, email_send: true,
    instagram_read: true, instagram_send: true,
    pc: true, web: true,
  },
  autoReply: {
    enabled: false,
    minutes: 30,
    cooldownHours: 6,
    useAI: false,
    message: 'Oi! A Paloma está sem ver o celular agora e responde assim que puder. 🙂',
    excluded: [],
    onlyKnown: false,
  },
};
const LIMITS = { maxPerDay: [1, 1000], contextMessages: [5, 80], minutes: [1, 1440], cooldownHours: [0, 168] };
const MODELS = ['haiku', 'sonnet', 'opus'];

/** Cleans any object into a valid config (unknown keys dropped, wrong types replaced by the default). */
export function cleanConfig(input, base = DEFAULT_CONFIG) {
  const out = structuredClone(base);
  if (!input || typeof input !== 'object') return out;
  const fix = (key, value, def) => {
    if (typeof def === 'boolean') return typeof value === 'boolean' ? value : def;
    if (typeof def === 'number') {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n)) return def;
      const [lo, hi] = LIMITS[key] || [0, 1e6];
      return Math.min(hi, Math.max(lo, n));
    }
    if (typeof def === 'string') {
      if (typeof value !== 'string') return def;
      if (key === 'model') return MODELS.includes(value) ? value : def;
      return value.slice(0, key === 'message' ? 1000 : 40);
    }
    if (Array.isArray(def)) {
      return Array.isArray(value) ? [...new Set(value.map((v) => String(v).replace(/\D/g, '')).filter((v) => v.length >= 8 && v.length <= 15))].slice(0, 500) : def;
    }
    return def;
  };
  for (const [k, def] of Object.entries(base)) {
    if (!(k in input)) continue;
    if (def && typeof def === 'object' && !Array.isArray(def)) {
      if (input[k] && typeof input[k] === 'object') for (const [k2, d2] of Object.entries(def)) if (k2 in input[k]) out[k][k2] = fix(k2, input[k][k2], d2);
    } else {
      out[k] = fix(k, input[k], def);
    }
  }
  return out;
}

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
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
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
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
const cookie = (value, maxAge, secure) => `${COOKIE}=${value}; Path=/agente; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
const str = (v, max) => String(v ?? '').slice(0, max);
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };

export class AgenteStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, kind TEXT, summary TEXT, data TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS events_ts ON events (ts)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS commands (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, type TEXT, code TEXT, sent INTEGER DEFAULT 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, pw TEXT, expires INTEGER, created INTEGER, place TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS logins (ts INTEGER, ok INTEGER, place TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS fails (ts INTEGER, ip TEXT)');
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) == null) await ctx.storage.setAlarm(Date.now() + 60e3);
    });
  }

  get(k, fallback = null) {
    const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0];
    if (!r) return fallback;
    try { return JSON.parse(r.v); } catch { return fallback; }
  }
  set(k, v) { this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v)); }
  config() { return cleanConfig(this.get('config', {})); }

  /** Something the panel did, shown in the activity log next to what Ren did. */
  note(kind, summary, data = {}) {
    this.sql.exec('INSERT INTO events (ts, kind, summary, data) VALUES (?, ?, ?, ?)', Date.now(), kind, str(summary, 300), JSON.stringify(data));
  }

  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM events WHERE ts < ?', now - EVENT_DAYS * DAY_MS);
    this.sql.exec('DELETE FROM logins WHERE ts < ?', now - ACCESS_DAYS * DAY_MS);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', now);
    this.sql.exec('DELETE FROM fails WHERE ts < ?', now - 3600e3);
    this.sql.exec('DELETE FROM commands WHERE sent = 1 AND ts < ?', now - 7 * DAY_MS);
    await this.ctx.storage.setAlarm(now + DAY_MS);
  }

  /*#region VM */
  vmSync(body) {
    const now = Date.now();
    if (body.status && typeof body.status === 'object') { this.set('status', body.status); this.set('statusTs', now); }
    if (Array.isArray(body.pending)) this.set('pending', body.pending.slice(0, 100));
    if (Array.isArray(body.contacts)) this.set('contacts', body.contacts.slice(0, 5000));
    for (const ev of (Array.isArray(body.events) ? body.events : []).slice(0, 500)) {
      this.sql.exec('INSERT INTO events (ts, kind, summary, data) VALUES (?, ?, ?, ?)',
        int(ev.ts, 0, now + 60e3) || now, str(ev.kind, 20), str(ev.summary, 300), JSON.stringify(ev.data || {}).slice(0, 20000));
    }
    // A change made from WhatsApp ("/ren pausa"): merge it into the panel's config.
    if (body.configPatch && typeof body.configPatch === 'object') {
      const cur = this.config();
      const merged = { ...cur };
      for (const [k, v] of Object.entries(body.configPatch)) merged[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...cur[k], ...v } : v;
      this.set('config', cleanConfig(merged));
    }
    const actions = this.sql.exec('SELECT id, type, code FROM commands WHERE sent = 0 ORDER BY id').toArray();
    if (actions.length) this.sql.exec(`UPDATE commands SET sent = 1 WHERE id IN (${actions.map(() => '?').join(',')})`, ...actions.map((a) => a.id));
    return json({ config: this.config(), actions: actions.map(({ type, code }) => ({ type, code })) });
  }
  /*#endregion*/

  /*#region login */
  async passwordTag() {
    const pw = this.env.AGENTE_PASSWORD;
    return pw ? (await sha256Hex('agente-session|' + pw)).slice(0, 32) : null;
  }
  async session(request) {
    const token = readCookie(request, COOKIE);
    if (!token || token.length > 100) return null;
    const tag = await this.passwordTag();
    if (!tag) return null;
    const hash = await sha256Hex(token);
    const r = this.sql.exec('SELECT pw, expires FROM sessions WHERE hash = ?', hash).toArray()[0];
    return r && r.pw === tag && r.expires > Date.now() ? hash : null;
  }
  async login(request, secure) {
    const pw = this.env.AGENTE_PASSWORD;
    if (!pw) return fail(503, 'not_configured');
    const ip = request.headers.get('X-Client-IP') || 'local';
    const place = str(request.headers.get('X-Client-Place'), 400);
    const now = Date.now();
    this.sql.exec('DELETE FROM fails WHERE ts < ?', now - 3600e3);
    const mine = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails WHERE ip = ? AND ts > ?', ip, now - 900e3).one();
    const all = this.sql.exec('SELECT COUNT(*) AS n, MIN(ts) AS first FROM fails').one();
    if (mine.n >= FAILS_PER_IP) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((mine.first + 900e3 - now) / 1000) });
    if (all.n >= FAILS_GLOBAL) return fail(429, 'too_many_attempts', { retryAfter: Math.ceil((all.first + 3600e3 - now) / 1000) });
    let body = {};
    try { body = await request.json(); } catch { /* empty */ }
    if (!(await sameSecret(String(body.password || ''), pw))) {
      this.sql.exec('INSERT INTO fails (ts, ip) VALUES (?, ?)', now, ip);
      this.sql.exec('INSERT INTO logins (ts, ok, place) VALUES (?, 0, ?)', now, place);
      return fail(401, 'wrong_password', { left: Math.max(0, FAILS_PER_IP - mine.n - 1) });
    }
    this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
    const token = randomId(32);
    this.sql.exec('INSERT INTO sessions (hash, pw, expires, created, place) VALUES (?, ?, ?, ?, ?)',
      await sha256Hex(token), await this.passwordTag(), now + SESSION_DAYS * DAY_MS, now, place);
    this.sql.exec('INSERT INTO logins (ts, ok, place) VALUES (?, 1, ?)', now, place);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(token, SESSION_DAYS * 86400, secure) });
  }
  /*#endregion*/

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const secure = request.headers.get('X-Forwarded-Proto') === 'https';
    const body = async (max = 200000) => { try { return JSON.parse((await request.text()).slice(0, max)); } catch { return {}; } };

    if (path === '/vm/sync') {
      if (request.headers.get('X-Agente-VM') !== '1') return fail(401, 'unauthorized');
      return this.vmSync(await body(2_000_000));
    }
    if (method === 'POST' && path === '/login') return this.login(request, secure);
    if (method === 'POST' && path === '/logout') {
      const token = readCookie(request, COOKIE);
      if (token && token.length <= 100) this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha256Hex(token));
      return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0, secure) });
    }

    const me = await this.session(request);
    if (!me) return fail(401, this.env.AGENTE_PASSWORD ? 'login_required' : 'not_configured');

    if (method === 'GET' && path === '/me') return json({ ok: true, eventDays: EVENT_DAYS, accessDays: ACCESS_DAYS });
    if (method === 'GET' && path === '/state') {
      const statusTs = this.get('statusTs', 0);
      return json({
        status: this.get('status', null), statusTs, online: Date.now() - statusTs < 60e3,
        config: this.config(), defaults: DEFAULT_CONFIG,
        pending: this.get('pending', []),
        queued: this.sql.exec('SELECT type, code, ts FROM commands WHERE sent = 0 ORDER BY id').toArray(),
      });
    }
    if (method === 'PUT' && path === '/config') {
      const b = await body();
      const before = this.config();
      const next = cleanConfig(b.config);
      this.set('config', next);
      const changed = [];
      for (const k of Object.keys(next)) if (JSON.stringify(next[k]) !== JSON.stringify(before[k])) changed.push(k);
      if (changed.length) this.note('painel', `configuração alterada no painel: ${changed.join(', ')}`, { antes: JSON.stringify(before), depois: JSON.stringify(next) });
      return json({ ok: true, config: next });
    }
    if (method === 'GET' && path === '/events') {
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const limit = int(url.searchParams.get('limit') || 100, 1, 300);
      const kind = str(url.searchParams.get('kind'), 20);
      const q = str(url.searchParams.get('q'), 100);
      let sql = 'SELECT id, ts, kind, summary, data FROM events WHERE id < ?';
      const args = [before];
      if (kind) { sql += ' AND kind = ?'; args.push(kind); }
      if (q) { sql += ' AND (summary LIKE ? OR data LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
      sql += ' ORDER BY id DESC LIMIT ?';
      args.push(limit + 1);
      const rows = this.sql.exec(sql, ...args).toArray();
      return json({
        events: rows.slice(0, limit).map((r) => { let data = {}; try { data = JSON.parse(r.data); } catch { /* keep {} */ } return { ...r, data }; }),
        more: rows.length > limit,
      });
    }
    if (method === 'POST' && path === '/command') {
      const b = await body();
      const type = String(b.type || '');
      const code = /^\d{4}$/.test(String(b.code || '')) ? String(b.code) : '';
      if (!['approve', 'deny', 'test'].includes(type) || (type !== 'test' && !code)) return fail(400, 'bad_command');
      this.sql.exec('INSERT INTO commands (ts, type, code) VALUES (?, ?, ?)', Date.now(), type, code);
      this.note('painel', type === 'test' ? 'teste pedido no painel' : `${type === 'approve' ? 'aprovação' : 'recusa'} da ação ${code} pelo painel`);
      return json({ ok: true });
    }
    if (method === 'GET' && path === '/contacts') return json({ contacts: this.get('contacts', []) });
    if (method === 'GET' && path === '/access') {
      const parse = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
      return json({
        logins: this.sql.exec('SELECT ts, ok, place FROM logins ORDER BY ts DESC LIMIT 200').toArray().map((r) => ({ ts: r.ts, ok: !!r.ok, ...parse(r.place) })),
        sessions: this.sql.exec('SELECT hash, created, expires, place FROM sessions WHERE expires > ? ORDER BY created DESC', Date.now()).toArray()
          .map((r) => ({ current: r.hash === me, created: r.created, expires: r.expires, ...parse(r.place) })),
      });
    }
    if (method === 'POST' && path === '/sessions/revoke') {
      const n = this.sql.exec('SELECT COUNT(*) AS n FROM sessions WHERE hash != ?', me).one().n;
      this.sql.exec('DELETE FROM sessions WHERE hash != ?', me);
      this.note('painel', `saiu de ${n} outro(s) aparelho(s) do painel`);
      return json({ ok: true, revoked: n });
    }
    return fail(404, 'not_found');
  }
}
