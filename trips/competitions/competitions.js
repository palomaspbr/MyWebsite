// Competitions map: draws the world and one numbered pin per <li data-at="lat,lon"> of the list below it.
// The list in the HTML is the only place with the data.
(function () {
    'use strict';
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.getElementById('map');
    const RAD = Math.PI / 180;

    // Equal Earth projection (Savric, Patterson, Jenny 2018), scaled to a 1000 x 470 box without Antarctica.
    function project(lat, lon) {
        const q = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * RAD)), q2 = q * q, q6 = q2 * q2 * q2;
        const x = 2 * Math.sqrt(3) * lon * RAD * Math.cos(q) / (3 * (9 * 0.003796 * q6 * q2 + 7 * 0.000893 * q6 + 3 * -0.081106 * q2 + 1.340264));
        const y = q * (0.003796 * q6 * q2 + 0.000893 * q6 - 0.081106 * q2 + 1.340264);
        return [500 + x * 184, 243 - y * 184];
    }
    function add(name, attrs, parent, text) {
        const el = document.createElementNS(NS, name);
        for (const k in attrs) el.setAttribute(k, attrs[k]);
        if (text) el.textContent = text;
        (parent || svg).appendChild(el);
        return el;
    }

    const items = [...document.querySelectorAll('.comp-stop')];
    const stops = items.map((li, i) => ({ n: i + 1, at: li.dataset.at && li.dataset.at.split(',').map(Number), medal: li.dataset.medal })).filter((s) => s.at);
    // Competitions in a row in the same city share one pin ("4+5").
    const pins = [];
    stops.forEach((s) => {
        const tilt = Number(items[s.n - 1].dataset.tilt) || 0; // leans a pin away from its neighbours
        const same = pins.find((p) => String(p.at) === String(s.at));
        if (same) { same.label += '+' + s.n; same.medal = same.medal || s.medal; } else pins.push({ at: s.at, label: String(s.n), medal: s.medal, tilt });
    });

    fetch('/trips/data/countries.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((countries) => {
        const land = add('g', { class: 'land' });
        for (const cc in countries) {
            const d = countries[cc].p.map((ring) => {
                let s = '';
                for (let i = 0; i < ring.length; i += 2) { const [x, y] = project(ring[i + 1], ring[i]); s += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
                return s + 'Z';
            }).join('');
            add('path', { d }, land);
        }
    }).catch(() => { /* the pins and the list still work */ }).finally(() => {
        const pts = stops.map((s) => project(s.at[0], s.at[1]));
        for (let i = 1; i < pts.length; i++) {
            const [a, b] = [pts[i - 1], pts[i]];
            if (a[0] === b[0] && a[1] === b[1]) continue;
            const up = Math.min(90, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.25);
            add('path', { class: 'season', d: `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2 - up} ${b[0]} ${b[1]}` });
        }
        pins.forEach((s) => {
            const at = project(s.at[0], s.at[1]);
            const g = add('g', { class: 'pin' + (s.medal ? ' has-medal ' + s.medal : ''), transform: `translate(${at[0]} ${at[1]}) rotate(${s.tilt})` });
            if (s.medal) add('path', { class: 'ribbon', d: 'M-13 -52L-20 -76L-6 -72L0 -54L6 -72L20 -76L13 -52Z' }, g);
            add('path', { class: 'drop', d: 'M0 0C-5 -14 -21 -20 -21 -38C-21 -51 -12 -60 0 -60C12 -60 21 -51 21 -38C21 -20 5 -14 0 0Z' }, g);
            add('text', { y: 9, 'text-anchor': 'middle', transform: `translate(0 -38) rotate(${-s.tilt})`, class: s.label.length > 1 ? 'two' : '' }, g, s.label);
        });
    });
})();
