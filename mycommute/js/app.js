// MyCommute: screens and events. Pure logic is in trip.js and peak.js, requests in api.js.
import { t, langCode, switchLang, translatePage } from './i18n.js';
import { icon, hydrateIcons } from './icons.js';
import { getPlan, findPlaces, stopsNear, stopTimes, live } from './api.js';
import { peakTrips } from './peak.js';
import { rank, rides, walkMin, clock, ms, board, cleanName, sptransCode, minutesBetween, decodeLine, toHash, fromHash } from './trip.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const isWalk = (l) => l.mode === 'WALK';
const mins = (a, b) => Math.max(1, Math.round((ms(b) - ms(a)) / 60e3));
const duration = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);

// ---------- saved on this device ----------
const KEY = 'mycommute.v1';
const store = { trips: [], stops: [] };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { store.trips = s.trips || []; store.stops = s.stops || []; } } catch { /* start empty */ }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode */ } }
const samePoint = (a, b) => Math.abs(a.lat - b.lat) < 2e-5 && Math.abs(a.lon - b.lon) < 2e-5;
const tripIndex = (f, to) => store.trips.findIndex((x) => samePoint(x.from, f) && samePoint(x.to, to));

function toast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 5000);
}

// ---------- place fields: type, my location, or map ----------
const places = {};
function locate() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) { no(new Error('no geolocation')); return; }
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, name: t('my_location') }), no,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
function placeField(root, onPick) {
  const id = root.dataset.place;
  let value = null, options = [], active = -1, timer, turn = 0;
  root.innerHTML = `<label for="p-${id}"></label><div class="row">
    <input class="field" id="p-${id}" type="text" role="combobox" aria-expanded="false" aria-controls="o-${id}" aria-autocomplete="list" autocomplete="off" spellcheck="false" maxlength="120">
    <span class="inside"><button type="button" class="tool loc">${icon('locate')}</button><button type="button" class="tool map">${icon('pin')}</button></span></div>
    <ul class="options" id="o-${id}" role="listbox" hidden></ul>`;
  const input = $('input', root), list = $('ul', root);
  const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const set = (p, tell = true) => { turn++; clearTimeout(timer); value = p; input.value = p ? p.name : ''; close(); if (p && tell) onPick?.(p); };
  const paint = () => {
    list.innerHTML = options.length ? options.map((o, i) => `<li role="option" id="o-${id}-${i}" aria-selected="${i === active}">${esc(o.name)}<small>${esc(o.area)}</small></li>`).join('')
      : `<li role="option" aria-disabled="true" aria-selected="false">${esc(t('no_places'))}</li>`;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) { input.setAttribute('aria-activedescendant', `o-${id}-${active}`); $(`#o-${id}-${active}`).scrollIntoView({ block: 'nearest' }); }
  };
  input.addEventListener('input', () => {
    value = null;
    clearTimeout(timer);
    const mine = ++turn, text = input.value.trim();
    if (text.length < 3) { close(); return; }
    timer = setTimeout(async () => {
      try {
        const found = await findPlaces(text);
        if (mine !== turn) return;
        options = found; active = -1; paint();
      } catch { if (mine === turn) toast(t('err_net'), 'error'); }
    }, 350);
  });
  input.addEventListener('keydown', (e) => {
    if (list.hidden || !options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = active < 0 ? (e.key === 'ArrowDown' ? 0 : options.length - 1) : (active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      paint();
    } else if (e.key === 'Enter') { e.preventDefault(); set(options[Math.max(0, active)]); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('blur', () => setTimeout(close, 180));
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const li = e.target.closest('li[id]'); if (li) set(options[+li.id.split('-').pop()]); });
  $('.loc', root).addEventListener('click', async () => { try { set(await locate()); } catch { toast(t('err_location'), 'error'); } });
  $('.map', root).addEventListener('click', () => pickOnMap(value).then((p) => p && set(p)));
  const label = () => {
    $('label', root).textContent = t(id);
    input.placeholder = t('place_hint');
    for (const [c, k] of [['.loc', 'use_location'], ['.map', 'use_map']]) { const b = $(c, root); b.title = t(k); b.setAttribute('aria-label', `${t(id)}: ${t(k)}`); }
  };
  places[id] = { get: () => value, set, label, focus: () => input.focus() };
}

// ---------- maps (Leaflet, loaded the first time a map is needed) ----------
let leaflet;
function loadLeaflet() {
  leaflet ||= new Promise((ok, no) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/mycommute/vendor/leaflet/leaflet.css' });
    const js = Object.assign(document.createElement('script'), {
      src: '/mycommute/vendor/leaflet/leaflet.js', onload: () => ok(window.L),
      onerror: () => { leaflet = null; no(new Error('leaflet')); },
    });
    document.head.append(css, js);
  });
  return leaflet;
}
function newMap(L, el) {
  const map = L.map(el, { zoomSnap: 0.5 });
  map.attributionControl.setPrefix('');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);
  return map;
}
let pickMap;
async function pickOnMap(start) {
  const dialog = $('#pick');
  try {
    const L = await loadLeaflet();
    dialog.showModal();
    pickMap ||= newMap(L, $('#pick-map'));
    pickMap.invalidateSize();
    pickMap.setView(start ? [start.lat, start.lon] : [-23.5505, -46.6333], start ? 16 : 12);
  } catch { toast(t('err_map'), 'error'); return null; }
  return new Promise((done) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'ok') { done(null); return; }
      const c = pickMap.getCenter();
      done({ lat: c.lat, lon: c.lng, name: `${t('map_point')} (${c.lat.toFixed(4)}, ${c.lng.toFixed(4)})` });
    }, { once: true });
  });
}
$('#pick-ok').addEventListener('click', () => $('#pick').close('ok'));
$('#pick-close').addEventListener('click', () => $('#pick').close(''));

let tripMap;
async function drawTrip(it) {
  try {
    const L = await loadLeaflet();
    const el = $('#trip-map');
    if (!el || search.trips[openIndex] !== it) return;
    tripMap?.remove();
    const map = tripMap = newMap(L, el);
    const all = [];
    for (const l of it.legs) {
      const pts = l.legGeometry?.points ? decodeLine(l.legGeometry.points, l.legGeometry.precision) : [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]];
      all.push(...pts);
      if (isWalk(l)) L.polyline(pts, { color: '#555', weight: 4, dashArray: '2 8' }).addTo(map);
      else {
        L.polyline(pts, { color: '#2b2520', weight: 8 }).addTo(map);
        L.polyline(pts, { color: color(l.routeColor) || '#e67700', weight: 5 }).addTo(map);
        L.circleMarker([l.from.lat, l.from.lon], { radius: 6, color: '#2b2520', fillColor: '#fff', fillOpacity: 1, weight: 3 })
          .bindTooltip(esc(`${l.routeShortName}: ${cleanName(l.from.name)}`)).addTo(map);
      }
    }
    L.circleMarker(all[all.length - 1], { radius: 8, color: '#2b2520', fillColor: '#ffd43b', fillOpacity: 1, weight: 3 }).addTo(map);
    map.fitBounds(L.latLngBounds(all), { padding: [20, 20] });
  } catch { $('#trip .map-frame')?.remove(); toast(t('err_map'), 'error'); }
}

// ---------- shared pieces ----------
const color = (hex) => (/^[0-9a-f]{6}$/i.test(hex || '') ? '#' + hex : '');
const tint = (x) => (color(x.routeColor || x.color) ? ` style="--line-color:${color(x.routeColor || x.color)}"` : '');
const lineChip = (x, name) => `<span class="line"${tint(x)}>${icon(x.mode === 'BUS' ? 'bus' : 'rail')}${esc(name)}</span>`;
const errorBox = (text, retry) => `<p class="note" role="alert">${icon('warning')} ${esc(text)}</p>${retry ? `<p class="center"><button type="button" class="btn" data-retry>${icon('refresh')}${esc(t('again'))}</button></p>` : ''}`;
const loading = (text) => `<p class="sub"><span class="spin">${icon('refresh')}</span> ${esc(text)}</p>`;

// ---------- Go ----------
let search = null; // {q, trips, cursor}
let searchTurn = 0;

function readWhen() {
  const mode = $('#when').value;
  if (mode === 'now') return { time: Math.ceil(Date.now() / 60e3) * 60e3, arriveBy: false };
  const v = $('#at').value;
  return v ? { time: Date.parse(v.slice(0, 16) + ':00-03:00'), arriveBy: mode === 'arrive' } : null; // the clock is always São Paulo's
}
async function plan() {
  const from = places.from.get(), to = places.to.get(), when = readWhen();
  if (!from || !to) { toast(t('need_places'), 'error'); places[from ? 'to' : 'from'].focus(); return; }
  if (!when || Number.isNaN(when.time)) { toast(t('need_time'), 'error'); $('#at').focus(); return; }
  const mine = ++searchTurn, q = { from, to, ...when };
  closeTrip();
  $('#results').innerHTML = loading(t('searching'));
  try {
    const [main, extra] = await Promise.all([getPlan(q), peakTrips(q, getPlan).catch(() => [])]);
    if (mine !== searchTurn) return;
    const walks = (main.direct || []).filter((d) => d.legs?.length && d.duration <= 2400);
    search = { q, trips: rank([...(main.itineraries || []), ...extra, ...walks], q), cursor: q.arriveBy ? '' : main.nextPageCursor };
    showResults();
  } catch {
    if (mine !== searchTurn) return;
    $('#results').innerHTML = errorBox(t('err_net'), true);
    $('#results [data-retry]').onclick = plan;
  }
}
function transfersText(it) {
  const n = rides(it).length;
  return n === 0 ? t('only_walk') : n === 1 ? t('direct') : n === 2 ? t('one_transfer') : t('n_transfers', { n: n - 1 });
}
const saveButton = (saved) => `<button type="button" class="btn small" data-save aria-pressed="${saved}">${icon('star')}${esc(t(saved ? 'saved' : 'save'))}</button>`;
function markSaved(b, on) {
  b.setAttribute('aria-pressed', on);
  b.innerHTML = icon('star') + esc(t(on ? 'saved' : 'save'));
}
const saveShareBar = (from, to) => `${saveButton(tripIndex(from, to) >= 0)}
  <button type="button" class="btn small" data-share>${icon('share')}${esc(t('share'))}</button>`;
const slim = (p) => ({ name: p.name, lat: p.lat, lon: p.lon });
function wireSaveShare(root, from, to) {
  $('[data-save]', root).onclick = (e) => {
    const i = tripIndex(from, to);
    if (i >= 0) store.trips.splice(i, 1); else store.trips.push({ from: slim(from), to: slim(to) });
    persist(); showSaved();
    markSaved(e.currentTarget, i < 0);
  };
  $('[data-share]', root).onclick = async () => {
    const url = location.origin + '/mycommute/' + toHash(from, to);
    try {
      if (navigator.share) await navigator.share({ title: 'MyCommute', text: `${from.name} → ${to.name}`, url });
      else { await navigator.clipboard.writeText(url); toast(t('copied'), 'success'); }
    } catch { /* closed the share sheet */ }
  };
}

function showResults() {
  const { q, trips, cursor } = search, el = $('#results');
  if (!trips.length) { el.innerHTML = errorBox(t('no_routes')); return; }
  el.innerHTML = `<div class="bar">${saveShareBar(q.from, q.to)}</div><ul class="list">${trips.map((it, i) => {
    const tags = [it.tag && `<span class="chip hi">${esc(t(it.tag))}</span>`, it.estimated && `<span class="chip blue">${esc(t('tag_est'))}</span>`].filter(Boolean).join('');
    const lines = rides(it).map((l) => lineChip(l, l.routeShortName || l.mode)).join('<span aria-hidden="true">›</span>') || `<span class="line">${icon('walk')}${esc(t('only_walk'))}</span>`;
    const later = it.later?.length ? ` · ${esc(t('also', { x: it.later.join(', ') }))}` : '';
    return `<li><button type="button" class="item" data-i="${i}"><span class="tags">${tags}</span>
      <span class="head"><span class="big">${duration(mins(it.startTime, it.endTime))}</span><span class="span">${clock(it.startTime)} → ${clock(it.endTime)}</span></span>
      <span class="lines">${lines}</span>
      <span class="sub">${esc(transfersText(it))} · ${esc(t('walk_total', { n: walkMin(it) }))}${later}</span></button></li>`;
  }).join('')}</ul>${cursor ? `<p class="center"><button type="button" class="btn" id="later">${esc(t('later_trips'))}</button></p>` : ''}`;
  wireSaveShare(el, q.from, q.to);
  el.querySelectorAll('.item').forEach((b) => { b.onclick = () => openTrip(+b.dataset.i); });
  if (cursor) $('#later').onclick = laterTrips;
}
async function laterTrips(e) {
  const b = e.currentTarget, s = search;
  b.disabled = true;
  try {
    const page = await getPlan({ ...s.q, cursor: s.cursor });
    if (s !== search) return;
    // Rank from the first new departure, so earlier trips don't always win.
    const list = page.itineraries || [];
    const time = list.length ? Math.min(...list.map((x) => ms(x.startTime))) : s.q.time;
    const extra = await peakTrips({ ...s.q, time }, getPlan).catch(() => []);
    if (s !== search) return;
    const q = { ...s.q, time };
    search = { q, trips: rank([...list, ...extra], q), cursor: page.nextPageCursor };
    showResults();
    $('#results .item')?.focus();
  } catch { toast(t('err_net'), 'error'); b.disabled = false; }
}

let openIndex = -1;
function openTrip(i, push = true) {
  const it = search.trips[i], { q } = search, el = $('#trip');
  openIndex = i;
  if (push) history.pushState({ trip: true }, '');
  const steps = it.legs.map((l, n) => {
    const from = n === 0 ? q.from.name : cleanName(l.from.name), to = n === it.legs.length - 1 ? q.to.name : cleanName(l.to.name);
    if (isWalk(l)) return `<li class="step walk"><span class="at">${clock(l.startTime)}</span><div><strong>${icon('walk')} ${esc(t('walk_to', { n: mins(l.startTime, l.endTime), x: to }))}</strong></div></li>`;
    const mid = l.intermediateStops || [], m = mins(l.startTime, l.endTime), code = sptransCode(l.from.stopId);
    const count = mid.length ? t('n_stops', { n: mid.length + 1, m }) : t('one_stop', { m });
    return `<li class="step"${tint(l)}><span class="at">${clock(l.startTime)}</span><div><p><strong>${esc(from)}</strong></p>
      <p>${lineChip(l, l.routeShortName || l.mode)} ${esc(t('take', { x: l.headsign || '' }))}</p>
      ${l.mode === 'BUS' && code ? `<p data-live="${code}" data-line="${esc(l.routeShortName)}" data-at="${ms(l.startTime)}"></p>` : ''}
      ${mid.length ? `<details><summary>${esc(count)}</summary><ul>${mid.map((s) => `<li>${esc(cleanName(s.name))}</li>`).join('')}</ul></details>` : `<p class="sub">${esc(count)}</p>`}
      <p>${esc(t('get_off', { x: to }))} <span class="sub">(${clock(l.endTime)})</span></p></div></li>`;
  }).join('');
  el.innerHTML = `<div class="bar"><button type="button" class="btn small" data-back>${icon('back')}${esc(t('back'))}</button>${saveShareBar(q.from, q.to)}</div>
    <h2 class="section" tabindex="-1">${duration(mins(it.startTime, it.endTime))} · ${clock(it.startTime)} → ${clock(it.endTime)}</h2>
    ${it.estimated ? `<p class="note">${esc(t('est_note'))}</p>` : ''}
    <div class="map-frame"><div id="trip-map"></div></div>
    <ol class="steps">${steps}<li class="step end"><span class="at">${clock(it.endTime)}</span><div><strong>${esc(t('arrive', { x: q.to.name }))}</strong></div></li></ol>`;
  $('#results').hidden = $('#plan-form').hidden = true;
  el.hidden = false;
  $('[data-back]', el).onclick = () => history.back();
  wireSaveShare(el, q.from, q.to);
  $('h2', el).focus({ preventScroll: true });
  scrollTo(0, 0);
  drawTrip(it);
  tripLive();
}
function closeTrip() {
  openIndex = -1;
  tripMap?.remove();
  tripMap = null;
  $('#trip').hidden = true;
  $('#trip').innerHTML = '';
  $('#results').hidden = $('#plan-form').hidden = false;
}
/** Live times beside each city bus of the open trip that leaves within 90 minutes. */
function tripLive() {
  document.querySelectorAll('#trip [data-live]').forEach(async (el) => {
    if (Math.abs(el.dataset.at - Date.now()) > 90 * 60e3) return;
    const ans = await live(el.dataset.live);
    const buses = (ans?.lines || []).filter((l) => l.code === el.dataset.line).flatMap((l) => l.buses);
    const x = buses.map((b) => minutesBetween(ans.now, b.at)).sort((a, b) => a - b).slice(0, 3).map((n) => (n ? `${n} min` : t('now_word'))).join(', ');
    el.innerHTML = x ? `<span class="live">${esc(t('next_live', { x }))}</span>` : '';
  });
}
addEventListener('popstate', () => {
  if (openIndex >= 0) { const i = openIndex; closeTrip(); $(`#results .item[data-i="${i}"]`)?.focus(); }
  openHash();
});

// ---------- Stops ----------
let current = null; // {id, name}
let boardTurn = 0;
async function showNear(p) {
  const mine = ++boardTurn, el = $('#stop-list');
  current = null;
  $('#board').hidden = true;
  el.hidden = false;
  el.innerHTML = loading(t('loading'));
  try {
    const stops = await stopsNear(p);
    if (mine !== boardTurn) return;
    el.innerHTML = stops.length ? `<ul class="list">${stops.map((s, i) => `<li><button type="button" class="item" data-i="${i}">${icon(s.rail ? 'rail' : 'bus')} ${esc(s.name)}
      <span class="sub">${s.dist} m · ${esc(t(s.id.startsWith('br-ARTESP') ? 'intercity' : 'city'))}</span></button></li>`).join('')}</ul>` : errorBox(t('no_stops'));
    el.querySelectorAll('.item').forEach((b) => { b.onclick = () => openBoard(stops[+b.dataset.i]); });
  } catch {
    if (mine !== boardTurn) return;
    el.innerHTML = errorBox(t('err_net'), true);
    $('[data-retry]', el).onclick = () => showNear(p);
  }
}
const sayTime = (x) => (x.min === 0 ? t('now_word') : x.min < 60 ? `${x.min} min` : clock(x.at));
function arrivalRow(r, stopName) {
  const [first, ...rest] = r.times;
  return `<li class="arrivals">${lineChip(r, r.route)}<span class="to">${esc(r.headsign)}<small>${esc(r.stop !== stopName ? r.stop : '')}</small></span>
    <span class="times"><b>${esc(r.frequent ? t('every_min') : sayTime(first))}</b><small>${esc(r.frequent ? '' : rest.map(sayTime).join(', '))}</small>
    <small>${r.live ? `<span class="live">${esc(t('live'))}</span>` : esc(t('scheduled'))}</small></span></li>`;
}
async function openBoard(stop, quiet = false) {
  const mine = ++boardTurn, el = $('#board');
  current = stop;
  $('#stop-list').hidden = true;
  el.hidden = false;
  if (!quiet) el.innerHTML = `<h2 class="section">${esc(stop.name)}</h2>${loading(t('loading'))}`;
  try {
    const { stopTimes: list = [] } = await stopTimes(stop.id);
    const codes = [...new Set(list.filter((s) => s.mode === 'BUS').map((s) => sptransCode(s.place.stopId)).filter(Boolean))].slice(0, 6);
    const answers = await Promise.all(codes.map(live));
    if (mine !== boardTurn) return;
    const rows = board(list, Object.fromEntries(codes.map((c, i) => [c, answers[i]]).filter((x) => x[1])), Date.now());
    const back = $('#stop-list').childElementCount ? `<button type="button" class="btn small" data-back>${icon('back')}${esc(t('back'))}</button>` : '';
    el.innerHTML = `<div class="bar">${back}${saveButton(store.stops.some((s) => s.id === stop.id))}
      <button type="button" class="btn small" data-refresh>${icon('refresh')}${esc(t('refresh'))}</button></div>
      <h2 class="section">${esc(stop.name)}</h2>
      ${rows.length ? `<ul class="list">${rows.map((r) => arrivalRow(r, stop.name)).join('')}</ul>` : errorBox(t('no_arrivals'))}`;
    if (back) $('[data-back]', el).onclick = () => { boardTurn++; current = null; el.hidden = true; $('#stop-list').hidden = false; };
    $('[data-refresh]', el).onclick = () => openBoard(stop);
    $('[data-save]', el).onclick = (e) => {
      const i = store.stops.findIndex((s) => s.id === stop.id);
      if (i >= 0) store.stops.splice(i, 1); else store.stops.push({ id: stop.id, name: stop.name });
      persist(); showSaved();
      markSaved(e.currentTarget, i < 0);
    };
  } catch {
    if (mine !== boardTurn || quiet) return;
    el.innerHTML = errorBox(t('err_net'), true);
    $('[data-retry]', el).onclick = () => openBoard(stop);
  }
}
$('#near-btn').addEventListener('click', async () => {
  try { const p = await locate(); places.stop.set(null); showNear(p); } catch { toast(t('err_location'), 'error'); }
});

// Fresh times every 45 s, only while someone is looking (and not while they use the board with the keyboard).
setInterval(() => {
  if (document.hidden) return;
  if (openIndex >= 0 && !$('#go').hidden) tripLive();
  if (current && !$('#stops').hidden && !$('#board').contains(document.activeElement)) openBoard(current, true);
}, 45000);

// ---------- Saved ----------
function showSaved() {
  const el = $('#saved');
  if (!store.trips.length && !store.stops.length) { el.innerHTML = `<p class="note">${esc(t('none_saved'))}</p>`; return; }
  const del = (kind, i, name) => `<button type="button" class="icon-btn" data-del="${kind}" data-i="${i}" aria-label="${esc(t('remove', { x: name }))}">${icon('delete')}</button>`;
  const trips = store.trips.map((x, i) => {
    const name = `${x.from.name} → ${x.to.name}`;
    return `<li class="saved-row"><button type="button" class="item" data-trip="${i}">${esc(name)}</button>${del('trips', i, name)}
      <button type="button" class="btn small ghost" data-trip="${i}" data-rev="1">${icon('swap')}${esc(t('reverse'))}</button></li>`;
  });
  const stops = store.stops.map((x, i) => `<li class="saved-row"><button type="button" class="item" data-stop="${i}">${esc(x.name)}</button>${del('stops', i, x.name)}</li>`);
  const block = (title, rows) => (rows.length ? `<h2 class="section">${esc(t(title))}</h2><ul class="list">${rows.join('')}</ul>` : '');
  el.innerHTML = block('trips', trips) + block('stops_h', stops);
}
$('#saved').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.del) {
    store[b.dataset.del].splice(+b.dataset.i, 1);
    persist(); showSaved(); toast(t('removed')); $('#tab-saved').focus();
  } else if (b.dataset.trip) {
    const x = store.trips[+b.dataset.trip];
    if (b.dataset.rev) go(x.to, x.from); else go(x.from, x.to);
  } else if (b.dataset.stop) { showTab('stops'); $('#stop-list').innerHTML = ''; openBoard(store.stops[+b.dataset.stop]); }
});
function go(from, to) {
  places.from.set(from, false);
  places.to.set(to, false);
  $('#when').value = 'now';
  $('#at').hidden = true;
  showTab('go');
  plan();
}

// ---------- tabs, language, theme, install ----------
const TABS = ['go', 'stops', 'saved'];
function showTab(name, focus) {
  for (const id of TABS) {
    const tab = $('#tab-' + id), on = id === name;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    $('#' + id).hidden = !on;
    if (on && focus) tab.focus();
  }
}
for (const id of TABS) $('#tab-' + id).addEventListener('click', () => showTab(id));
$('.tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (step) showTab(TABS[(TABS.findIndex((id) => $('#tab-' + id).tabIndex === 0) + step + 3) % 3], true);
});
$('#plan-form').addEventListener('submit', (e) => { e.preventDefault(); plan(); });
$('#swap-btn').addEventListener('click', () => {
  const a = places.from.get(), b = places.to.get();
  places.from.set(b, false);
  places.to.set(a, false);
});
$('#when').addEventListener('change', () => {
  const now = $('#when').value === 'now';
  $('#at').hidden = now;
  if (!now && !$('#at').value) $('#at').value = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16);
});

function themeButton(dark) {
  const b = $('#theme-btn');
  b.innerHTML = window.SiteTheme.icon(dark);
  b.firstElementChild.classList.add('theme');
  b.title = t(dark ? 'light' : 'dark');
  b.setAttribute('aria-label', b.title);
}
$('#theme-btn').addEventListener('click', () => window.SiteTheme.toggle());
window.SiteTheme.onChange(themeButton);

function paintTexts() {
  translatePage();
  Object.values(places).forEach((p) => p.label());
  $('.tabs').setAttribute('aria-label', t('sections'));
  $('#swap-btn').title = t('swap');
  $('#swap-btn').setAttribute('aria-label', t('swap'));
  $('#pick-close').setAttribute('aria-label', t('close'));
  $('#lang-btn').textContent = t('other_lang');
  $('#lang-btn').lang = langCode() === 'pt' ? 'en' : 'pt-BR';
  themeButton(window.SiteTheme.isDark());
  showSaved();
}
$('#lang-btn').addEventListener('click', () => {
  switchLang();
  paintTexts();
  if (search) showResults();
  if (openIndex >= 0) openTrip(openIndex, false);
  if (current) openBoard(current);
});

let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('#install-btn').hidden = false; });
addEventListener('appinstalled', () => { $('#install-btn').hidden = true; });
if (!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent)) $('#install-btn').hidden = false;
$('#install-btn').addEventListener('click', async () => {
  if (!installEvent) { toast(t('ios_install')); return; }
  installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  $('#install-btn').hidden = true;
});

function openHash() {
  const link = fromHash(location.hash);
  if (!link) return;
  history.replaceState(null, '', location.pathname);
  go(link.from, link.to);
}

placeField($('[data-place="from"]'));
placeField($('[data-place="to"]'));
placeField($('[data-place="stop"]'), (p) => {
  if (!p.stopId) { showNear(p); return; }
  $('#stop-list').innerHTML = '';
  openBoard({ id: p.stopId, name: p.name });
});
hydrateIcons();
paintTexts();
showTab(TABS.find((x) => x === new URLSearchParams(location.search).get('v')) || 'go');
openHash();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/mycommute/sw.js').catch(() => {});
