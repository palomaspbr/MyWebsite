// trips/trips.js: the /trips/ page. Reads the trips from /trips/api/trips, plays them on the globe (globe.js),
// saves the 9:16 video, and lets Paloma add, change and delete trips after signing in.
// The password is checked on the server (worker/trips/store.js); hiding the buttons here is only for looks.
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const T = window.TripGlobe;
    const API = '/trips/api/';
    const MODES = { flight: 'Plane', bus: 'Bus', car: 'Car', train: 'Train', boat: 'Boat' };
    const KINDS = { visit: 'A place I visited', via: 'Only a connection', diverted: 'The flight was diverted here' };
    const canvas = $('globe');
    const ctx = canvas.getContext('2d');
    let trips = [], year = 0, signedIn = false;
    let globe = null, whole = null, tl = null, time = 0, playing = false, last = 0, center = null, busy = false;

    const regionNames = window.Intl && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
    const country = (cc) => { try { return (regionNames && regionNames.of(cc)) || cc; } catch (e) { return cc; } };
    const remember = (on) => { try { if (on) localStorage.setItem('trips-owner', '1'); else localStorage.removeItem('trips-owner'); } catch (e) { /* private mode */ } };
    function el(tag, props, ...kids) {
        const n = Object.assign(document.createElement(tag), props);
        n.append(...kids.filter((k) => k !== null));
        return n;
    }

    async function api(route, method, body) {
        const res = await fetch(API + route, {
            method: method || 'GET',
            headers: method ? { 'X-Trips': '1', 'Content-Type': 'application/json' } : {},
            body: body ? JSON.stringify(body) : undefined,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || 'server_error'), data, { status: res.status });
        return data;
    }

    /*#region Globe*/
    const ofYear = () => trips.filter((t) => t.year === year);

    function paint() {
        if (!globe) return;
        const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (!w || !h) return;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
        const st = globe.draw(ctx, tl, time, { cssWidth: w, center: playing ? null : center });
        counters(st || { countries: 0, cities: 0, km: 0 });
    }
    function counters(st) {
        $('n-countries').textContent = st.countries;
        $('n-cities').textContent = st.cities;
        $('n-km').textContent = Math.round(st.km).toLocaleString('en-US');
    }

    function tick(now) {
        if (!playing) return;
        time += Math.max(0, Math.min(0.1, (now - last) / 1000));
        last = now;
        if (time >= tl.length) { time = tl.length; stop(); return; }
        paint();
        requestAnimationFrame(tick);
    }
    function stop() {
        playing = false;
        $('play').textContent = time >= tl.length ? 'Play again' : 'Continue';
        if (time >= tl.length && tl !== whole) { tl = whole; time = whole.length; }
        $('left').disabled = $('right').disabled = false;
        canvas.classList.remove('busy');
        paint();
    }
    function play(only) {
        if (busy) return;
        if (only) { tl = T.buildTimeline([only], true); time = 0; }
        else if (time >= tl.length) { tl = whole; time = 0; }
        center = null;
        playing = true;
        last = performance.now();
        $('play').textContent = 'Pause';
        $('left').disabled = $('right').disabled = true;
        canvas.classList.add('busy');
        requestAnimationFrame(tick);
    }
    $('play').addEventListener('click', () => { if (playing) stop(); else play(); });

    function turn(dLon, dLat) {
        if (playing || busy) return;
        const c = center || globe.middle(tl.trips);
        center = [((c[0] + dLon + 540) % 360) - 180, Math.max(-80, Math.min(80, c[1] + dLat))];
        paint();
    }
    $('left').addEventListener('click', () => turn(-25, 0));
    $('right').addEventListener('click', () => turn(25, 0));
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { if (!playing && !busy && globe) { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const k = 130 / canvas.clientWidth;
        turn((drag[0] - e.clientX) * k, (e.clientY - drag[1]) * k);
        drag = [e.clientX, e.clientY];
    });
    ['pointerup', 'pointercancel'].forEach((n) => canvas.addEventListener(n, () => { drag = null; }));
    window.addEventListener('resize', () => { if (!playing) paint(); });

    async function show() {
        const list = ofYear();
        playing = false;
        center = null;
        whole = tl = T.buildTimeline(list, list.length > 0);
        time = tl.length;
        renderYears();
        renderList(list);
        const all = T.totals(list);
        canvas.setAttribute('aria-label', list.length
            ? `Globe with my ${year} trips: ${list.map((t) => t.title).join(', ')}. ${all.countries} countries, ${all.cities} cities, about ${Math.round(all.km).toLocaleString('en-US')} km flown. The full list is below.`
            : 'Globe without trips yet');
        counters(all);
        if (!globe) return;
        await globe.loadFlags(list);
        $('play').textContent = 'Play';
        $('play').disabled = $('left').disabled = $('right').disabled = !list.length;
        $('save').disabled = !list.length || !(recorderType() || window.VideoEncoder);
        paint();
    }
    /*#endregion*/

    /*#region Save as a 9:16 video*/
    function recorderType() {
        if (!window.MediaRecorder || !canvas.captureStream) return '';
        return ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    }
    /** The good way: every frame is drawn and saved in turn, exactly 1/30 s apart, however slow the device is. */
    async function makeFrames({ rec, length, shot, say, bits, stopped }) {
        if (!window.VideoEncoder) return null;
        const FPS = 30;
        const base = { width: rec.width, height: rec.height, bitrate: bits, framerate: FPS };
        let config = null;
        for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
            const c = { ...base, codec };
            if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) { config = c; break; }
        }
        if (!config) return null;
        const { Muxer, ArrayBufferTarget } = await import('/trips/vendor/mp4-muxer.mjs');
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: rec.width, height: rec.height, frameRate: FPS } });
        let broken = null;
        const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { broken = e; } });
        encoder.configure(config);
        const pause = () => new Promise((r) => { setTimeout(r); });
        const total = Math.floor(length * FPS);
        for (let i = 0; i < total; i++) {
            if (stopped()) { encoder.close(); return null; }
            shot(i / FPS);
            const frame = new VideoFrame(rec, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
            encoder.encode(frame, { keyFrame: i % 60 === 0 });
            frame.close();
            say(`Making the video: ${Math.floor(i / total * 10) * 10}%`);
            do { await pause(); } while (encoder.encodeQueueSize > 3 && !broken);
            if (broken) throw broken;
        }
        await encoder.flush();
        encoder.close();
        muxer.finalize();
        return new Blob([target.buffer], { type: 'video/mp4' });
    }

    /** For browsers without VideoEncoder: record while it plays. */
    async function recordLive({ rec, length, shot, say, bits, stopped }) {
        const type = recorderType();
        if (!type) return null;
        const recorder = new MediaRecorder(rec.captureStream(30), { mimeType: type, videoBitsPerSecond: bits });
        const parts = [];
        recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
        const finished = new Promise((r) => { recorder.onstop = r; });
        shot(0);
        recorder.start(1000);
        let t = 0, prev = performance.now();
        await new Promise((done) => {
            (function frame(now) {
                t += Math.max(0, Math.min(0.1, (now - prev) / 1000)); // a hidden tab pauses instead of jumping
                prev = now;
                if (stopped() || t >= length) { done(); return; }
                shot(t);
                say(`Recording, keep this page open: ${Math.ceil((length - t) / 5) * 5} s left`);
                requestAnimationFrame(frame);
            })(prev);
        });
        recorder.stop();
        await finished;
        return new Blob(parts, { type: type.split(';')[0] });
    }

    let cancelSave = null;
    $('save').addEventListener('click', async () => {
        if (cancelSave) { cancelSave(); return; }
        if (playing) stop();
        const big = window.matchMedia('(min-width: 900px) and (pointer: fine)').matches;
        const rec = document.createElement('canvas');
        rec.width = big ? 1080 : 720;
        rec.height = big ? 1920 : 1280;
        const rctx = rec.getContext('2d');
        const story = T.buildTimeline(ofYear(), true);
        const opts = { story: true, title: `Trips of ${year}` };
        let cancelled = false, wake = null, blob = null;
        busy = true;
        cancelSave = () => { cancelled = true; };
        $('save').textContent = 'Cancel';
        $('play').disabled = $('left').disabled = $('right').disabled = true;
        try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ }
        const speed = story.length > 59 && story.length < 80 ? story.length / 59 : 1; // a story holds 60 s: a little faster rather than cut
        const shot = (t) => {
            globe.draw(rctx, story, t * speed, opts);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#0b1230';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const s = canvas.height / rec.height;
            ctx.drawImage(rec, (canvas.width - rec.width * s) / 2, 0, rec.width * s, canvas.height);
        };
        const say = (text) => { if ($('save-msg').textContent !== text) $('save-msg').textContent = text; };
        const job = { rec, length: story.length / speed, shot, say, bits: big ? 10e6 : 6e6, stopped: () => cancelled };
        try { blob = await makeFrames(job); } catch (e) { console.warn('video frame by frame failed, recording instead', e); }
        if (!blob && !cancelled) blob = await recordLive(job);
        if (wake) wake.release().catch(() => {});
        busy = false;
        cancelSave = null;
        $('save').textContent = 'Save as a video';
        $('play').disabled = $('left').disabled = $('right').disabled = false;
        paint();
        if (cancelled) { $('save-msg').textContent = 'Cancelled.'; return; }
        if (!blob) { $('save-msg').textContent = 'The video did not work in this browser. Try Chrome or Safari.'; return; }
        const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
        const a = el('a', { href: URL.createObjectURL(blob), download: `trips-${year}.${ext}`, textContent: 'Download it again' });
        a.click();
        $('save-msg').replaceChildren(`Video saved (${ext.toUpperCase()}, ready for a story). `, a);
    });
    /*#endregion*/

    /*#region List*/
    function renderYears() {
        const years = [...new Set(trips.map((t) => t.year))].sort((a, b) => b - a);
        $('years').hidden = years.length < 2;
        $('years').replaceChildren(...years.map((y) => {
            const b = el('button', { type: 'button', className: 'btn' + (y === year ? ' primary' : ''), textContent: y });
            b.setAttribute('aria-pressed', String(y === year));
            b.addEventListener('click', () => { if (!busy) { year = y; show(); } });
            return b;
        }));
        $('globe-title').textContent = year ? `My ${year}` : 'My year';
    }
    function howText(trip) {
        const km = T.flightKm(trip), ground = [...new Set(trip.modes.filter((m) => m !== 'flight'))].map((m) => MODES[m].toLowerCase());
        const bits = [];
        if (km) bits.push(`about ${Math.round(km).toLocaleString('en-US')} km flown`);
        if (ground.length) bits.push((km ? 'the rest by ' : 'by ') + ground.join(' and '));
        return bits.join(', ');
    }
    function renderList(list) {
        $('list-msg').textContent = list.length ? '' : 'No trips here yet.';
        $('trips').replaceChildren(...list.map((trip) => {
            const flags = [...new Set(T.visited(trip).map((s) => s.cc))].map((cc) => el('img', { className: 'flag', src: `/trips/flags/${cc.toLowerCase()}.svg`, alt: country(cc), title: country(cc), width: 640, height: 480 }));
            const route = trip.stops.map((s) => s.city + (s.diverted ? ' (diverted)' : s.via ? ' (connection)' : '')).join(' → ');
            const watch = el('button', { type: 'button', className: 'btn', textContent: 'Watch' });
            watch.setAttribute('aria-label', `Watch ${trip.title} on the globe`);
            watch.disabled = !globe;
            watch.dataset.watch = '1';
            watch.addEventListener('click', () => { if (busy) return; play(trip); canvas.scrollIntoView({ block: 'center' }); });
            const row = el('div', { className: 'row' }, watch);
            if (signedIn) {
                const edit = el('button', { type: 'button', className: 'btn', textContent: 'Edit' });
                edit.setAttribute('aria-label', `Edit ${trip.title}`);
                edit.addEventListener('click', () => openEditor(trip));
                const del = el('button', { type: 'button', className: 'btn', textContent: 'Delete' });
                del.setAttribute('aria-label', `Delete ${trip.title}`);
                del.addEventListener('click', () => askDelete(trip));
                row.append(edit, del);
            }
            return el('li', { className: 'sketch trip' },
                el('h3', {}, ...flags, trip.title, el('small', { textContent: `${T.when(trip)}${trip.start ? ',' : ''} ${trip.year}` })),
                el('p', { textContent: route }),
                el('p', { className: 'muted small', textContent: howText(trip) }),
                row);
        }));
    }
    /*#endregion*/

    /*#region Sign in*/
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    function setSignedIn(on) {
        signedIn = on;
        remember(on);
        $('owner-bar').hidden = !on;
        $('signin-row').hidden = on;
        renderList(ofYear());
    }
    const LOGIN_ERRORS = {
        wrong_login: (e) => `Wrong user or password. ${e.left} ${e.left === 1 ? 'try' : 'tries'} left.`,
        too_many_attempts: (e) => `Too many tries. Wait ${Math.ceil(e.retryAfter / 60)} min and try again.`,
        not_configured: () => 'The password is not set on the server yet.',
    };
    $('signin').addEventListener('click', () => { $('login-error').textContent = ''; $('login').showModal(); });
    $('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        $('login-error').textContent = '';
        try {
            await api('login', 'POST', { user: $('user').value, password: $('password').value });
            $('login').close();
            setSignedIn(true);
            $('add').focus();
        } catch (err) {
            $('login-error').textContent = (LOGIN_ERRORS[err.message] || (() => 'Something went wrong. Try again.'))(err);
        }
        $('password').value = '';
    });
    $('logout').addEventListener('click', async () => {
        try { await api('logout', 'POST'); setSignedIn(false); $('signin').focus(); }
        catch (e) { $('list-msg').textContent = 'Could not sign out. Try again.'; }
    });
    function saveError(err, box) {
        if (err.status === 401) { setSignedIn(false); box.textContent = 'You were signed out. Close this, sign in and try again.'; }
        else box.textContent = 'It was not saved. Check the internet and try again.';
    }
    /*#endregion*/

    /*#region Editor*/
    let cityIndex = null, editing = null, rows = [], uid = 0;
    const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const cityLabel = (c) => `${c.city}, ${c.region ? c.region + ', ' : ''}${country(c.cc)}`;
    async function loadCities() {
        if (cityIndex) return;
        const res = await fetch('/trips/data/cities.json');
        if (!res.ok) throw new Error('cities');
        cityIndex = (await res.json()).map(([city, ascii, cc, lat, lon, region]) => {
            const c = { city, cc, lat, lon, region: region || '' };
            c.key = plain(ascii || city);
            c.full = plain(cityLabel(c));
            return c;
        });
    }
    function suggest(q) {
        const k = plain(q), out = [];
        if (k.length < 2) return out;
        for (const c of cityIndex) if (c.key.startsWith(k) || c.full.startsWith(k)) { out.push(c); if (out.length >= 12) return out; }
        for (const c of cityIndex) if (!out.includes(c) && c.full.includes(k)) { out.push(c); if (out.length >= 12) break; }
        return out;
    }
    const pick = (textValue) => { const k = plain(textValue); return cityIndex.find((c) => c.full === k) || null; };

    T.MONTHS.forEach((m, i) => $('t-month').append(el('option', { value: i + 1, textContent: m })));
    // The first day also sets the month and year.
    $('t-start').addEventListener('change', () => {
        const [y, m] = $('t-start').value.split('-').map(Number);
        if (m) { $('t-year').value = y; $('t-month').value = m; }
    });

    function openEditor(trip) {
        editing = trip || null;
        $('editor-title').textContent = trip ? `Edit ${trip.title}` : 'Add a trip';
        $('editor-error').textContent = '';
        const now = new Date();
        $('t-title').value = trip ? trip.title : '';
        $('t-title').removeAttribute('aria-invalid');
        $('t-month').value = trip ? trip.month : now.getMonth() + 1;
        $('t-year').value = trip ? trip.year : now.getFullYear();
        $('t-start').value = trip?.start || '';
        $('t-end').value = trip?.end || '';
        const home = trips.length ? { ...trips[trips.length - 1].stops[0] } : null;
        rows = trip ? trip.stops.map((s, i) => ({ stop: s, text: cityLabel(s), kind: s.diverted ? 'diverted' : s.via ? 'via' : 'visit', mode: i ? trip.modes[i - 1] : 'flight', day: (i && trip.days?.[i - 1]) || '' }))
            : [home, null, home].map((s) => ({ stop: s, text: s ? cityLabel(s) : '', kind: 'visit', mode: 'flight', day: '' }));
        renderStops();
        $('editor').showModal();
        loadCities().then(() => rows.forEach((r) => { if (!r.stop && r.input.value) r.input.dispatchEvent(new Event('input')); })).catch(() => { $('editor-error').textContent = 'The city list did not load. Check the internet, close this and try again.'; });
    }
    $('add').addEventListener('click', () => openEditor(null));

    function renderStops(focusRow) {
        $('stops').replaceChildren(...rows.map((r, i) => {
            const n = ++uid, li = el('li', {});
            const first = i === 0, lastOne = i === rows.length - 1;
            if (!first) {
                const sel = el('select', { id: `m${n}` }, ...Object.entries(MODES).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === r.mode })));
                sel.addEventListener('change', () => { r.mode = sel.value; });
                const plus = el('button', { type: 'button', className: 'btn', textContent: '+ stop' });
                plus.setAttribute('aria-label', `Add a stop before stop ${i + 1}`);
                plus.addEventListener('click', () => {
                    if (rows.length >= 20) { $('editor-error').textContent = 'A trip can have up to 20 stops.'; return; }
                    rows.splice(i, 0, { stop: null, text: '', kind: 'visit', mode: r.mode, day: '' });
                    renderStops(i);
                });
                const legDay = el('input', { id: `y${n}`, type: 'date', value: r.day, min: '1990-01-01', max: '2100-12-31' });
                legDay.addEventListener('change', () => { r.day = legDay.value; legDay.removeAttribute('aria-invalid'); });
                r.dayInput = legDay;
                li.append(el('div', { className: 'stop-leg' }, el('label', { htmlFor: `m${n}`, textContent: 'By' }), sel, plus,
                    el('div', { className: 'leg-day' }, el('label', { htmlFor: `y${n}`, textContent: 'Day (optional)' }), legDay)));
            }
            const input = el('input', { id: `c${n}`, value: r.text, autocomplete: 'off', placeholder: 'Type a city' });
            const list = el('datalist', { id: `d${n}` });
            input.setAttribute('list', list.id);
            input.addEventListener('input', () => {
                r.text = input.value;
                r.stop = cityIndex ? pick(input.value) : null;
                input.removeAttribute('aria-invalid');
                if (cityIndex && !r.stop) list.replaceChildren(...suggest(input.value).map((c) => el('option', { value: cityLabel(c) })));
            });
            const row = el('div', { className: 'stop-row' },
                el('div', {}, el('label', { htmlFor: input.id, textContent: first ? 'Start' : lastOne ? 'Last stop (home again)' : `Stop ${i + 1}` }), input, list));
            r.input = input;
            if (!first && !lastOne) {
                const rm = el('button', { type: 'button', className: 'btn', textContent: '✕' });
                rm.setAttribute('aria-label', `Remove stop ${i + 1}`);
                rm.disabled = rows.length <= 2;
                rm.addEventListener('click', () => { rows.splice(i, 1); renderStops(Math.max(0, i - 1)); });
                const kind = el('select', {}, ...Object.entries(KINDS).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === r.kind })));
                kind.setAttribute('aria-label', `What stop ${i + 1} was`);
                kind.addEventListener('change', () => { r.kind = kind.value; });
                row.append(rm, el('div', { className: 'kind' }, kind));
            } else r.kind = 'visit';
            li.append(row);
            return li;
        }));
        if (focusRow !== undefined) rows[focusRow].input.focus();
    }

    $('editor-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = $('editor-error');
        err.textContent = '';
        const bad = (input, msg) => { input.setAttribute('aria-invalid', 'true'); err.textContent = msg; input.focus(); };
        [$('t-title'), $('t-year'), $('t-start'), $('t-end')].forEach((n) => n.removeAttribute('aria-invalid'));
        if (!$('t-title').value.trim()) return bad($('t-title'), 'Give the trip a name.');
        const y = Number($('t-year').value);
        if (!Number.isInteger(y) || y < 1990 || y > 2100) return bad($('t-year'), 'Check the year.');
        const start = $('t-start').value, end = $('t-end').value;
        if (end && !start) return bad($('t-start'), 'Add the first day too, or clear the last day.');
        if (end && end < start) return bad($('t-end'), 'The last day is before the first day.');
        if (start && (Number(start.slice(0, 4)) !== y || Number(start.slice(5, 7)) !== Number($('t-month').value))) return bad($('t-start'), 'The first day is in another month. Change it or the month above.');
        let before = start;
        for (const r of rows.slice(1).filter((x) => x.day)) {
            if (!start) return bad($('t-start'), 'Add the first day of the trip too.');
            if (r.day < before || (end && r.day > end)) return bad(r.dayInput, r.day < before ? 'This day is before the one that comes earlier in the trip.' : 'This day is after the last day of the trip.');
            before = r.day;
        }
        for (const r of rows) {
            if (!r.stop && cityIndex) r.stop = pick(r.text);
            if (!r.stop && cityIndex) { // "Paris" typed without picking: take it only if there is a single city with that name
                const same = cityIndex.filter((c) => c.key === plain(r.text));
                if (same.length === 1) r.stop = same[0];
                if (same.length > 1) return bad(r.input, `More than one city is called "${r.text.trim()}". Pick the right one from the list, for example "${cityLabel(same[0])}".`);
            }
            if (!r.stop) return bad(r.input, r.text ? `Pick "${r.text}" from the list. If it isn't there, use the nearest bigger city.` : 'This stop has no city.');
        }
        const body = {
            title: $('t-title').value, year: y, month: Number($('t-month').value), ...(start ? { start } : {}), ...(end ? { end } : {}),
            stops: rows.map((r) => ({ city: r.stop.city, cc: r.stop.cc, lat: r.stop.lat, lon: r.stop.lon, ...(r.kind !== 'visit' ? { via: true } : {}), ...(r.kind === 'diverted' ? { diverted: true } : {}) })),
            modes: rows.slice(1).map((r) => r.mode),
            ...(rows.some((r, i) => i && r.day) ? { days: rows.slice(1).map((r) => r.day) } : {}),
        };
        $('editor-save').disabled = true;
        try {
            const { trip } = await api('trips' + (editing ? '/' + editing.id : ''), editing ? 'PUT' : 'POST', body);
            await refresh(trip.year);
            $('editor').close();
            $('list-msg').textContent = 'Saved. It is on the site now.';
        } catch (x) { saveError(x, err); }
        $('editor-save').disabled = false;
    });

    let doomed = null;
    function askDelete(trip) {
        doomed = trip;
        $('confirm-error').textContent = '';
        $('confirm-text').textContent = `${trip.title}, ${T.when(trip)}${trip.start ? ',' : ''} ${trip.year}. This can't be undone.`;
        $('confirm').showModal();
    }
    $('confirm-yes').addEventListener('click', async () => {
        try {
            await api('trips/' + doomed.id, 'DELETE');
            await refresh(year);
            $('confirm').close();
            $('list-msg').textContent = 'Deleted.';
            $('add').focus();
        } catch (x) { saveError(x, $('confirm-error')); }
    });
    /*#endregion*/

    async function refresh(wanted) {
        trips = (await api('trips')).trips;
        const years = [...new Set(trips.map((t) => t.year))].sort((a, b) => b - a);
        year = years.includes(wanted) ? wanted : years[0] || new Date().getFullYear();
        await show();
    }

    (async function start() {
        try {
            await refresh();
        } catch (e) {
            $('globe-msg').textContent = '';
            $('list-msg').textContent = 'The trips did not load. Reload the page to try again.';
            return;
        }
        let owner = false;
        try { owner = localStorage.getItem('trips-owner') === '1'; } catch (e) { /* private mode */ }
        if (owner) api('me').then(() => setSignedIn(true), () => remember(false));
        try {
            const res = await fetch('/trips/data/countries.json');
            const countries = res.ok ? await res.json() : {};
            await Promise.all(['20px "Caveat Brush"', '20px "Patrick Hand"'].map((f) => document.fonts.load(f))).catch(() => {});
            globe = await T.create({ countries, nameOf: country });
            $('globe-msg').textContent = '';
            await show();
        } catch (e) {
            console.error(e);
            $('globe-msg').textContent = 'The globe could not be drawn on this device. The trips are listed below.';
        }
    })();
})();
