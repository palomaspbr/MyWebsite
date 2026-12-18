// Ren panel (/agente/): status of Paloma's WhatsApp agent, its controls, everything it did (Atividade),
// the contacts it knows and who logged into this panel (Acessos).
// API: /agente/api/* (worker/agente/). The Ren VM syncs with it every 15 s.
import { hydrateIcons } from '/painel/js/icons.js';

const API = '/agente/api';
const TZ = 'America/Sao_Paulo';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const PERMS = [
  ['whatsapp_read', 'Ler conversas do WhatsApp'],
  ['whatsapp_send', 'Mandar WhatsApp para outras pessoas'],
  ['email_read', 'Ler e-mails'],
  ['email_send', 'Enviar e-mails'],
  ['instagram_read', 'Ver Instagram (perfil, posts, DMs)'],
  ['instagram_send', 'Responder DMs e comentários'],
  ['pc', 'Mexer no PC (Claude Code com acesso total)'],
  ['web', 'Pesquisar na internet'],
];
const KIND = {
  command: 'comando', reply: 'resposta', tool: 'ferramenta', confirm: 'confirmação', autoreply: 'resposta automática',
  email: 'e-mail', instagram: 'instagram', pc: 'pc', whatsapp: 'whatsapp', painel: 'painel', system: 'sistema', error: 'erro',
};
const DATA_LABEL = { text: 'Texto', pedido: 'Pedido', resposta: 'Resposta', input: 'Entrada', result: 'Resultado', error: 'Erro', chat: 'Conversa', antes: 'Antes', depois: 'Depois', params: 'Detalhes', code: 'Código', jid: 'Contato', kind: 'Tipo' };

let state = null;        // last /state
let config = null;       // config being edited
let evOldest = null;
let contacts = [];
let pollTimer = null;
let currentTab = 'overview';

/*#region helpers */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function h(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  hydrateIcons(tpl.content);
  return tpl.content.firstElementChild;
}
const when = (ts) => new Date(ts).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function ago(ts) {
  if (!ts) return 'nunca';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dias`;
}
function uptime(ms) {
  const m = Math.floor(ms / 60e3);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
}
const mb = (b) => `${Math.round((b || 0) / 1048576)} MB`;
function toast(text, kind = 'info') {
  const t = $('#toast');
  t.className = `toast sketch ${kind}`;
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}
async function api(path, { method = 'GET', body } = {}) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (method !== 'GET') opt.headers['X-Agente'] = '1';
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(API + path, opt); } catch { return { ok: false, status: 0, data: { error: 'offline' } }; }
  let data = {};
  try { data = await res.json(); } catch { /* not json */ }
  if (res.status === 401 && path !== '/login') showLogin(data.error);
  return { ok: res.ok, status: res.status, data };
}
function themeButton(btn) {
  const ST = window.SiteTheme;
  if (!ST) { btn.hidden = true; return; }
  const render = (dark) => { btn.innerHTML = ST.icon(dark).replace('<svg ', '<svg class="theme" '); btn.title = ST.label(dark); btn.setAttribute('aria-label', ST.label(dark)); };
  render(ST.isDark());
  btn.addEventListener('click', () => ST.toggle());
  ST.onChange(render);
}
/*#endregion*/

/*#region login */
function showLogin(reason) {
  clearInterval(pollTimer);
  $('#loading').hidden = true;
  $('#panel-view').hidden = true;
  $('#logout-btn').hidden = true;
  $('#login-view').hidden = false;
  if (reason === 'not_configured') $('#login-err').textContent = 'A senha ainda não foi criada: defina o secret AGENTE_PASSWORD no Cloudflare.';
  $('#login-pass').focus();
}
function showPanel() {
  $('#loading').hidden = true;
  $('#login-view').hidden = true;
  $('#panel-view').hidden = false;
  $('#logout-btn').hidden = false;
  loadState(true);
  clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (document.hidden) return;
    loadState(false);
    if (currentTab === 'activity' && !$('#ev-q').value) loadEvents(true, true);
  }, 15000);
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-btn').disabled = true;
  const r = await api('/login', { method: 'POST', body: { password: $('#login-pass').value } });
  $('#login-btn').disabled = false;
  if (r.ok) { $('#login-pass').value = ''; $('#login-err').textContent = ''; showPanel(); return; }
  $('#login-err').textContent = r.data.error === 'too_many_attempts'
    ? `Muitas tentativas. Tente de novo em ${Math.ceil((r.data.retryAfter || 60) / 60)} min.`
    : r.data.error === 'wrong_password' ? `Senha errada (${r.data.left} tentativa(s) antes de bloquear).` : 'Não deu para entrar.';
});
$('#logout-btn').addEventListener('click', async () => { await api('/logout', { method: 'POST' }); showLogin(); });
/*#endregion*/

/*#region Visão */
async function loadState(fillForm) {
  const r = await api('/state');
  if (!r.ok) return;
  state = r.data;
  if (fillForm || !config) { config = structuredClone(state.config); fillControls(); }
  renderOverview();
}

function renderOverview() {
  const s = state.status || {};
  const c = state.config;
  $('#q-enabled').checked = c.enabled;
  $('#q-rehearsal').checked = c.rehearsal;
  $('#q-autoreply').checked = c.autoReply.enabled;
  const wa = s.wa || {};
  const pc = s.pc || {};
  const cards = [
    [state.online ? 'online' : 'offline', `Ren · visto ${ago(state.statusTs)}`, state.online],
    [wa.connected ? 'conectado' : (wa.pairingCode ? wa.pairingCode : 'desconectado'), wa.pairingCode ? 'código para parear o WhatsApp' : 'WhatsApp', !!wa.connected],
    [pc.online ? 'online' : 'offline', `PC${pc.host ? ` · ${pc.host}` : ''}`, !!pc.online],
    [`${s.today?.count ?? 0}/${c.maxPerDay}`, 'pedidos hoje', null],
    [c.model, 'modelo do Claude', null],
    [s.started ? uptime(Date.now() - s.started) : '—', 'ligado há', null],
    [s.rss ? mb(s.rss) : '—', `memória do Ren${s.freeMem ? ` · ${mb(s.freeMem)} livres` : ''}`, null],
    [[s.email?.length ? 'e-mail' : '', s.instagram ? 'insta' : '', s.gemini ? 'gemini' : ''].filter(Boolean).join(' · ') || '—', 'conectado a', null],
  ];
  $('#stats').innerHTML = cards.map(([v, label, good]) =>
    `<div class="stat sketch${good === true ? ' ok' : good === false ? ' bad' : ''}"><b>${esc(v)}</b><span>${esc(label)}</span></div>`).join('');

  const pend = state.pending || [];
  const queued = new Set((state.queued || []).map((q) => q.code));
  const box = $('#pending');
  box.replaceChildren();
  if (!pend.length) box.append(h('<p class="muted-note">Nenhuma ação esperando confirmação.</p>'));
  for (const a of pend) {
    const el = h(`<div class="action-card sketch">
      <span class="code">${esc(a.code)}</span>
      <span class="what">${esc(a.summary)}</span>
      <span class="when">expira ${esc(new Date(a.expires).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }))}</span>
      <span class="btns">${queued.has(a.code) ? '<span class="chip">enviado ao Ren…</span>' : `
        <button type="button" class="btn small primary" data-cmd="approve"><i data-icon="check"></i><span>Aprovar</span></button>
        <button type="button" class="btn small" data-cmd="deny"><i data-icon="close"></i><span>Negar</span></button>`}</span>
    </div>`);
    for (const b of $$('[data-cmd]', el)) b.addEventListener('click', () => command(b.dataset.cmd, a.code));
    box.append(el);
  }

  const q = s.autoReplyPending || [];
  $('#ar-queue').innerHTML = q.length
    ? `<ul class="list">${q.map((x) => `<li>${esc(x.name)}: responde às ${esc(new Date(x.due).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }))} se você não responder antes</li>`).join('')}</ul>`
    : '<p class="muted-note">Ninguém esperando resposta automática.</p>';
  $('#seen-note').textContent = s.version ? `Ren ${s.version} em ${s.host} · atualiza sozinho a cada 15 s` : 'O Ren ainda não falou com o painel. Ele aparece aqui quando a VM ligar.';
}

async function command(type, code) {
  const r = await api('/command', { method: 'POST', body: { type, code } });
  if (r.ok) { toast(type === 'test' ? 'Teste enviado: chega no seu WhatsApp em até 15 s.' : 'Enviado ao Ren (até 15 s).', 'success'); loadState(false); }
  else toast('Não deu: ' + (r.data.error || r.status), 'error');
}
$('#test-btn').addEventListener('click', () => command('test'));

async function quickSave(patch, label) {
  const next = structuredClone(state.config);
  for (const [k, v] of Object.entries(patch)) next[k] = v && typeof v === 'object' ? { ...next[k], ...v } : v;
  const r = await api('/config', { method: 'PUT', body: { config: next } });
  if (r.ok) { state.config = r.data.config; config = structuredClone(r.data.config); fillControls(); renderOverview(); toast(`${label}: vale em até 15 s.`, 'success'); }
  else { toast('Não salvou.', 'error'); renderOverview(); }
}
$('#q-enabled').addEventListener('change', (e) => quickSave({ enabled: e.target.checked }, e.target.checked ? 'Ren ligado' : 'Ren pausado'));
$('#q-rehearsal').addEventListener('change', (e) => quickSave({ rehearsal: e.target.checked }, e.target.checked ? 'Ensaio ligado' : 'Ensaio desligado'));
$('#q-autoreply').addEventListener('change', (e) => quickSave({ autoReply: { enabled: e.target.checked } }, e.target.checked ? 'Resposta automática ligada' : 'Resposta automática desligada'));
/*#endregion*/

/*#region Controles */
$('#perms').innerHTML = PERMS.map(([k, label]) =>
  `<label class="row"><span class="switch"><input type="checkbox" name="perms.${k}"><span></span></span> ${esc(label)}</label>`).join('');

function getPath(obj, path) { return path.split('.').reduce((o, k) => o?.[k], obj); }
function setPath(obj, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; }

function fillControls() {
  for (const el of $$('#controls [name]')) {
    const v = getPath(config, el.name);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (Array.isArray(v)) el.value = v.join('\n');
    else el.value = v ?? '';
  }
}
$('#controls').addEventListener('submit', async (e) => {
  e.preventDefault();
  const next = structuredClone(config);
  for (const el of $$('#controls [name]')) {
    const cur = getPath(next, el.name);
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (Array.isArray(cur)) v = el.value.split(/[\s,;]+/).map((x) => x.replace(/\D/g, '')).filter(Boolean);
    else if (typeof cur === 'number') v = Number(el.value);
    else v = el.value;
    setPath(next, el.name, v);
  }
  $('#save-btn').disabled = true;
  const r = await api('/config', { method: 'PUT', body: { config: next } });
  $('#save-btn').disabled = false;
  if (r.ok) {
    config = structuredClone(r.data.config);
    state.config = r.data.config;
    fillControls();
    $('#save-msg').textContent = `Salvo às ${new Date().toLocaleTimeString('pt-BR', { timeZone: TZ })}. O Ren aplica em até 15 s.`;
  } else $('#save-msg').textContent = 'Não salvou: ' + (r.data.error || r.status);
});
/*#endregion*/

/*#region Atividade */
function eventItem(ev) {
  const entries = Object.entries(ev.data || {}).filter(([, v]) => v !== '' && v != null);
  const body = entries.map(([k, v]) => {
    let text = typeof v === 'string' ? v : JSON.stringify(v, null, 1);
    if (typeof v === 'string' && /^[[{]/.test(v)) { try { text = JSON.stringify(JSON.parse(v), null, 1); } catch { /* keep */ } }
    return `<div><b>${esc(DATA_LABEL[k] || k)}</b><pre>${esc(text)}</pre></div>`;
  }).join('');
  const head = `<span class="ts">${esc(when(ev.ts))}</span><span class="chip k-${esc(ev.kind)}">${esc(KIND[ev.kind] || ev.kind)}</span><span class="sum">${esc(ev.summary)}</span>`;
  return entries.length
    ? h(`<li data-id="${ev.id}"><details><summary class="head">${head}</summary><div class="data">${body}</div></details></li>`)
    : h(`<li data-id="${ev.id}"><div class="head">${head}</div></li>`);
}

/** reset: from the newest. onlyNew: add the events newer than what is shown (auto-refresh). */
async function loadEvents(reset, onlyNew = false) {
  const kind = $('#ev-kind').value, q = $('#ev-q').value.trim();
  const list = $('#events');
  if (onlyNew) {
    const newest = Number(list.firstElementChild?.dataset.id || 0);
    const r = await api(`/events?limit=100&kind=${encodeURIComponent(kind)}`);
    if (!r.ok) return;
    const fresh = r.data.events.filter((e) => e.id > newest);
    for (const ev of fresh.reverse()) list.prepend(eventItem(ev));
    $('#events-empty').hidden = list.children.length > 0;
    return;
  }
  if (reset) { list.replaceChildren(); evOldest = null; }
  const params = new URLSearchParams({ limit: '100', kind, q });
  if (evOldest) params.set('before', evOldest);
  const r = await api('/events?' + params);
  if (!r.ok) return;
  for (const ev of r.data.events) list.append(eventItem(ev));
  evOldest = r.data.events.at(-1)?.id || evOldest;
  $('#ev-more').hidden = !r.data.more;
  $('#events-empty').hidden = list.children.length > 0;
}
$('#ev-kind').addEventListener('change', () => loadEvents(true));
let qTimer;
$('#ev-q').addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(() => loadEvents(true), 350); });
$('#ev-refresh').addEventListener('click', () => loadEvents(true));
$('#ev-more').addEventListener('click', () => loadEvents(false));
/*#endregion*/

/*#region Contatos */
async function loadContacts() {
  const r = await api('/contacts');
  if (!r.ok) return;
  contacts = r.data.contacts.sort((a, b) => (a.name || '~').localeCompare(b.name || '~', 'pt-BR'));
  renderContacts();
}
function renderContacts() {
  const q = $('#ct-q').value.toLowerCase().trim();
  const excluded = new Set(state?.config?.autoReply?.excluded || []);
  const rows = contacts.filter((c) => !q || (c.name || '').toLowerCase().includes(q) || c.number.includes(q.replace(/\D/g, '') || '§')).slice(0, 300);
  $('#ct-body').innerHTML = rows.length ? rows.map((c) => `<tr>
      <td>${esc(c.name || '—')}</td><td class="nowrap">${esc(c.number)}</td><td>${c.known ? 'sim' : ''}</td>
      <td><label class="switch" title="Sem resposta automática"><input type="checkbox" data-num="${esc(c.number)}" ${excluded.has(c.number) ? 'checked' : ''}><span></span></label></td>
    </tr>`).join('') : '<tr><td colspan="4">Nenhum contato ainda (o Ren envia a lista depois de conectar no WhatsApp).</td></tr>';
}
$('#ct-q').addEventListener('input', renderContacts);
$('#ct-body').addEventListener('change', async (e) => {
  const num = e.target.dataset.num;
  if (!num) return;
  const set = new Set(state.config.autoReply.excluded);
  e.target.checked ? set.add(num) : set.delete(num);
  await quickSave({ autoReply: { excluded: [...set] } }, e.target.checked ? 'Contato sem resposta automática' : 'Contato volta a receber');
});
/*#endregion*/

/*#region Acessos */
const device = (x) => [x.device, x.os, x.browser].filter(Boolean).join(' · ') || '—';
const placeOf = (x) => [x.city, x.country].filter(Boolean).join(', ') || '—';
async function loadAccess() {
  const r = await api('/access');
  if (!r.ok) return;
  $('#sessions').innerHTML = r.data.sessions.map((s) => `<div class="session">
      ${s.current ? '<span class="cur">este aparelho</span>' : ''}<span>${esc(device(s))}</span><span>${esc(placeOf(s))}</span>
      <span class="muted">entrou ${esc(when(s.created))}</span></div>`).join('') || '<p class="muted-note">Nenhum.</p>';
  $('#logins-body').innerHTML = r.data.logins.map((l) => `<tr>
      <td class="nowrap">${esc(when(l.ts))}</td><td>${l.ok ? 'entrou' : '<span class="chip red">senha errada</span>'}</td><td>${esc(placeOf(l))}</td><td>${esc(device(l))}</td></tr>`).join('')
    || '<tr><td colspan="4">Nenhuma entrada registrada.</td></tr>';
}
$('#revoke-btn').addEventListener('click', async () => {
  const r = await api('/sessions/revoke', { method: 'POST' });
  if (r.ok) { toast(`Saiu de ${r.data.revoked} aparelho(s).`, 'success'); loadAccess(); }
});
/*#endregion*/

/*#region tabs + start */
function selectTab(id) {
  currentTab = id;
  for (const tab of $$('[role="tab"]')) {
    const on = tab.getAttribute('aria-controls') === id;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $('#' + tab.getAttribute('aria-controls')).hidden = !on;
  }
  if (id === 'activity') loadEvents(true);
  if (id === 'contacts') loadContacts();
  if (id === 'access') loadAccess();
  if (id === 'controls' && state) { config = structuredClone(state.config); fillControls(); }
}
const tabs = $$('[role="tab"]');
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab.getAttribute('aria-controls')));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    next.focus();
    selectTab(next.getAttribute('aria-controls'));
  });
});

hydrateIcons(document);
themeButton($('#theme-btn'));
api('/me').then((r) => (r.ok ? showPanel() : null));
/*#endregion*/
