// Visitor panel (/painel/): login, "Visão geral" (totals, visits per day, top lists) and "Acessos"
// (one row per page view, newest first, São Paulo time, with a detail sheet per row).
// API: /painel/api/* (worker/painel/). Page views are sent by /static/visit.js.
import { hydrateIcons } from './icons.js';

const API = '/painel/api';
const TZ = 'America/Sao_Paulo';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let days = 30;
let rows = [];          // loaded page views (Acessos)
let oldest = null;      // ts of the last loaded row, for "Carregar mais"
let visitsLoaded = false;

/*#region Helpers*/
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function h(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  hydrateIcons(tpl.content);
  return tpl.content.firstElementChild;
}
const nf = new Intl.NumberFormat('pt-BR');
const regionNames = (() => { try { return new Intl.DisplayNames(['pt-BR'], { type: 'region' }); } catch { return null; } })();

function flag(cc) {
  return /^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '';
}
function country(cc) {
  if (!cc) return '—';
  if (cc === 'T1') return 'Tor';
  let name = cc;
  try { name = regionNames?.of(cc) || cc; } catch { /* unknown code */ }
  return `${flag(cc)} ${name}`.trim();
}
function place(r) {
  if (!r.city) return country(r.country);
  return `${r.city} ${flag(r.country) || r.country || ''}`.trim();
}
function when(ts, withYear = false) {
  return new Date(ts).toLocaleString('pt-BR', {
    timeZone: TZ, day: '2-digit', month: '2-digit', ...(withYear ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit',
  });
}
function duration(s) {
  if (!s) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}min ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`;
}
function source(r) {
  if (r.src) return r.src;
  if (!r.ref) return 'direto';
  if (r.ref.startsWith('/')) return `site: ${r.ref}`;
  return r.ref.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}
const dayLabel = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };

async function api(path, { method = 'GET', body } = {}) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (method !== 'GET') opt.headers['X-Painel'] = '1';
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
  const render = (dark) => {
    btn.innerHTML = ST.icon(dark).replace('<svg ', '<svg class="theme" ');
    btn.title = ST.label(dark);
    btn.setAttribute('aria-label', ST.label(dark));
  };
  render(ST.isDark());
  btn.addEventListener('click', () => ST.toggle());
  ST.onChange(render);
}
/*#endregion*/

/*#region Views*/
function showLogin(reason) {
  $('#loading').hidden = true;
  $('#panel-view').hidden = true;
  $('#logout-btn').hidden = true;
  $('#login-view').hidden = false;
  if (reason === 'not_configured') {
    $('#login-err').textContent = 'A senha ainda não foi criada: defina o secret PAINEL_PASSWORD no Cloudflare.';
  }
  $('#login-pass').focus();
}

function showPanel() {
  $('#loading').hidden = true;
  $('#login-view').hidden = true;
  $('#panel-view').hidden = false;
  $('#logout-btn').hidden = false;
  // Paloma's own visits on this device are not counted (static/visit.js checks this key).
  try { localStorage.setItem('pl-notrack', '1'); } catch { /* storage blocked */ }
  $('#me-note').innerHTML = 'Suas visitas neste aparelho não são contadas. Para não contar em outro aparelho, abra o painel nele uma vez (ou use o botão em <a href="/privacidade/">/privacidade/</a>).';
  loadOverview();
}

function selectTab(id) {
  for (const tab of $$('[role="tab"]')) {
    const on = tab.getAttribute('aria-controls') === id;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $('#' + tab.getAttribute('aria-controls')).hidden = !on;
  }
  if (id === 'visits' && !visitsLoaded) loadVisits(true);
}
/*#endregion*/

/*#region Overview*/
async function loadOverview() {
  $$('.range button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days)));
  $('#stats').setAttribute('aria-busy', 'true');
  const { ok, data } = await api(`/overview?days=${days}`);
  $('#stats').removeAttribute('aria-busy');
  if (!ok) return;
  renderStats(data.totals);
  renderChart(data.perDay);
  renderLists(data);
}

function renderStats(t) {
  const tiles = [
    ['Páginas vistas', nf.format(t.views)],
    ['Visitantes', nf.format(t.visitors)],
    ['Voltaram', nf.format(t.returning), 'visitantes que já tinham vindo antes deste período'],
    ['Hoje', nf.format(t.today), 'páginas vistas desde a meia-noite (São Paulo)'],
    ['Tempo médio', duration(t.avgDur), 'tempo com a página na tela'],
    ['Rolagem média', t.avgScroll ? `${t.avgScroll}%` : '—', 'até onde da página as pessoas chegam'],
  ];
  $('#stats').innerHTML = tiles.map(([label, value, hint]) =>
    `<div class="stat sketch"${hint ? ` title="${esc(hint)}"` : ''}><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');
}

/** Every day of the period (São Paulo dates), with zeros where nobody came. */
function fillDays(perDay) {
  const byDay = new Map(perDay.map((d) => [d.d, d]));
  const out = [];
  const n = Math.max(days, 1);
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let i = n - 1; i >= 0; i--) {
    const iso = fmt.format(new Date(Date.now() - i * 86400e3));
    if (!out.length || out[out.length - 1].d !== iso) out.push(byDay.get(iso) || { d: iso, views: 0, visitors: 0 });
  }
  return out;
}

function renderChart(perDay) {
  const data = fillDays(perDay);
  const max = Math.max(1, ...data.map((d) => d.views));
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const every = data.length > 45 ? 14 : data.length > 14 ? 7 : 1;
  const chart = $('#chart');
  chart.style.setProperty('--n', data.length);
  chart.innerHTML =
    `<div class="axis" aria-hidden="true"><span>${nf.format(nice)}</span><span>${nf.format(nice / 2)}</span><span>0</span></div>` +
    `<div class="plot" role="list" aria-label="Páginas vistas por dia">` +
    data.map((d, i) => {
      const label = `${dayLabel(d.d)}: ${nf.format(d.views)} ${d.views === 1 ? 'página vista' : 'páginas vistas'}, ${nf.format(d.visitors)} ${d.visitors === 1 ? 'visitante' : 'visitantes'}`;
      const show = (data.length - 1 - i) % every === 0;
      return `<div class="col" role="listitem" tabindex="0" aria-label="${esc(label)}">` +
        `<span class="bar" style="height:${(d.views / nice) * 100}%"></span>` +
        `<span class="tip" aria-hidden="true"><b>${dayLabel(d.d)}</b>${nf.format(d.views)} páginas · ${nf.format(d.visitors)} visitantes</span>` +
        (show ? `<span class="x" aria-hidden="true">${dayLabel(d.d)}</span>` : '') +
        `</div>`;
    }).join('') + '</div>';
  $('#chart-table').innerHTML = '<thead><tr><th scope="col">Dia</th><th scope="col">Páginas vistas</th><th scope="col">Visitantes</th></tr></thead><tbody>' +
    data.slice().reverse().map((d) => `<tr><td>${dayLabel(d.d)}</td><td>${nf.format(d.views)}</td><td>${nf.format(d.visitors)}</td></tr>`).join('') + '</tbody>';
}

function renderLists(d) {
  const lists = [
    ['Páginas', d.pages, (k) => k],
    ['De onde vieram', d.sources, (k) => k],
    ['Países', d.countries, (k) => country(k)],
    ['Cidades', d.cities, (k) => k],
    ['Aparelhos', d.devices, (k) => k || '—'],
    ['Sistemas', d.os, (k) => k || '—'],
    ['Navegadores', d.browsers, (k) => k || '—'],
  ];
  $('#lists').innerHTML = lists.map(([title, items, label]) => {
    const total = items.reduce((s, x) => s + x.n, 0) || 1;
    const top = Math.max(1, ...items.map((x) => x.n));
    return `<section class="sketch card list"><h2>${esc(title)}</h2>` +
      (items.length ? `<ol>${items.map((x) => `<li><span class="lbar" style="width:${(x.n / top) * 100}%"></span>` +
        `<span class="k">${esc(label(x.k))}</span><span class="n">${nf.format(x.n)} <small>${Math.round((x.n / total) * 100)}%</small></span></li>`).join('')}</ol>`
        : '<p class="muted-note">Nada ainda.</p>') + '</section>';
  }).join('');
}
/*#endregion*/

/*#region Acessos*/
async function loadVisits(reset) {
  const btn = $('#more-btn');
  if (reset) { rows = []; oldest = null; }
  btn.disabled = true;
  const { ok, data } = await api(`/visits?limit=100${oldest ? `&before=${oldest}` : ''}`);
  btn.disabled = false;
  if (!ok) return;
  visitsLoaded = true;
  rows = rows.concat(data.visits);
  if (data.visits.length) oldest = data.visits[data.visits.length - 1].ts;
  const body = $('#visits-body');
  if (reset) body.innerHTML = '';
  body.insertAdjacentHTML('beforeend', data.visits.map(rowHtml).join(''));
  $('#visits-empty').hidden = rows.length > 0;
  btn.hidden = !data.more;
}

function rowHtml(r) {
  const clicks = r.clicks.length ? r.clicks.join(', ') : '—';
  return `<tr>
    <td class="nowrap">${esc(when(r.ts))}</td>
    <td class="path">${esc(r.path)}</td>
    <td class="clip" title="${esc(r.ref)}">${esc(source(r))}</td>
    <td title="${esc([r.city, r.region, country(r.country)].filter(Boolean).join(', '))}">${esc(place(r))}</td>
    <td>${esc([r.device, r.os, r.browser].filter(Boolean).join(' · ') || '—')}</td>
    <td class="nowrap">${esc(r.screen || '—')}</td>
    <td class="nowrap num">${esc(duration(r.dur))}</td>
    <td class="num">${r.scroll ? `${r.scroll}%` : '—'}</td>
    <td class="clip" title="${esc(clicks)}">${esc(clicks)}</td>
    <td class="num" title="${r.nth}ª de ${r.total} páginas vistas por este visitante">${r.total > 1 ? `${r.nth}ª de ${r.total}` : '1ª'}</td>
    <td><button type="button" class="btn small" data-id="${esc(r.id)}" aria-label="Ver detalhes da visita de ${esc(when(r.ts))}">ver</button></td>
  </tr>`;
}

async function openDetail(id) {
  const r = rows.find((x) => x.id === id);
  if (!r) return;
  const dlg = $('#detail');
  $('#detail-title').textContent = `Visita · ${when(r.ts, true)}`;
  const fields = [
    ['Página', r.path],
    ['Quando', `${when(r.ts, true)} (São Paulo)`],
    ['De onde veio', !r.ref ? 'direto (link digitado, favorito ou app)' : r.ref.startsWith('/') ? `outra página do site: ${r.ref}` : r.ref],
    ['Campanha (?utm_source)', r.src || '—'],
    ['Local', [r.city, r.region, country(r.country)].filter((x) => x && x !== '—').join(', ') || '—'],
    ['Aparelho', r.device || '—'],
    ['Sistema', r.os || '—'],
    ['Navegador', r.browser || '—'],
    ['Tela', r.screen || '—'],
    ['Idioma', r.lang || '—'],
    ['Tempo na tela', duration(r.dur)],
    ['Rolou até', r.scroll ? `${r.scroll}% da página` : '—'],
    ['Clicou', r.clicks.length ? r.clicks.join('\n') : '—'],
    ['Visitante', r.vid],
  ];
  $('#detail-body').innerHTML = `<dl class="facts">${fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <h3>Tudo deste visitante</h3><div id="visitor-list"><p class="muted-note">Carregando…</p></div>
    <p class="danger-row"><button type="button" class="btn small danger" id="forget-btn"><i data-icon="delete"></i><span>Apagar este visitante</span></button>
    <small>Para pedidos de exclusão (LGPD): apaga todas as visitas com este código.</small></p>`;
  hydrateIcons($('#detail-body'));
  $('#forget-btn').onclick = () => forget(r.vid);
  if (!dlg.open) dlg.showModal();
  const { ok, data } = await api(`/visitor/${encodeURIComponent(r.vid)}`);
  if (!ok || !$('#visitor-list')) return;
  $('#visitor-list').innerHTML = `<ol class="history">${data.visits.map((v) =>
    `<li${v.id === r.id ? ' class="this"' : ''}><span class="nowrap">${esc(when(v.ts, true))}</span> <b>${esc(v.path)}</b>` +
    ` <small>${esc(duration(v.dur))}${v.scroll ? ` · ${v.scroll}%` : ''} · ${esc(source(v))}</small></li>`).join('')}</ol>`;
}

async function forget(vid) {
  if (!confirm('Apagar todas as visitas deste visitante? Não dá para desfazer.')) return;
  const { ok, data } = await api(`/visitor/${encodeURIComponent(vid)}`, { method: 'DELETE' });
  if (!ok) { alert('Não deu para apagar. Tente de novo.'); return; }
  $('#detail').close();
  alert(`${data.deleted} ${data.deleted === 1 ? 'visita apagada' : 'visitas apagadas'}.`);
  loadVisits(true);
  loadOverview();
}
/*#endregion*/

/*#region Start*/
async function start() {
  hydrateIcons();
  themeButton($('#theme-btn'));

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#login-btn');
    btn.disabled = true;
    $('#login-err').textContent = '';
    const { ok, status, data } = await api('/login', { method: 'POST', body: { password: $('#login-pass').value } });
    btn.disabled = false;
    if (ok) { $('#login-pass').value = ''; showPanel(); return; }
    $('#login-err').textContent =
      status === 429 ? `Muitas tentativas. Tente de novo em ${Math.ceil((data.retryAfter || 60) / 60)} min.`
      : data.error === 'not_configured' ? 'A senha ainda não foi criada: defina o secret PAINEL_PASSWORD no Cloudflare.'
      : data.error === 'wrong_password' ? `Senha errada${data.left !== undefined ? ` (${data.left} tentativas restantes)` : ''}.`
      : 'Não deu para entrar agora. Tente de novo.';
  });

  $('#logout-btn').addEventListener('click', async () => {
    await api('/logout', { method: 'POST' });
    showLogin();
  });

  // Tabs (arrow keys move between them, as in the WAI-ARIA tabs pattern)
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

  $$('.range button').forEach((b) => b.addEventListener('click', () => { days = Number(b.dataset.days); loadOverview(); }));
  $('#refresh-btn').addEventListener('click', () => { loadVisits(true); loadOverview(); });
  $('#more-btn').addEventListener('click', () => loadVisits(false));
  $('#visits-body').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (b) openDetail(b.dataset.id);
  });
  $('#detail-close').addEventListener('click', () => $('#detail').close());
  $('#detail').addEventListener('click', (e) => { if (e.target === $('#detail')) $('#detail').close(); });

  const { ok, data } = await api('/me');
  if (ok) showPanel();
  else if (data.error !== 'login_required' && data.error !== 'not_configured') {
    $('#loading').textContent = 'Não deu para carregar o painel. Recarregue a página.';
  }
}
start();
/*#endregion*/
