// trips/globe.js: draws the "year of trips" globe on a canvas (satellite picture, route, little plane, flags).
// No map service and no library: the globe is one small WebGL shader over NASA's Blue Marble (data/earth.webp),
// everything else is drawn in 2D on top. draw() is a pure function of the time, so the page and the
// saved 9:16 video use the same code.
(function () {
    'use strict';
    const RAD = Math.PI / 180;
    const EARTH_KM = 6371;
    const SHORT = 0.02; // legs under about 130 km get a much closer look
    const BRUSH = '"Caveat Brush", "Patrick Hand", cursive';
    const HAND = '"Patrick Hand", "Comic Sans MS", cursive';
    const BLUE = '#2b8cff';
    const ORANGE = '#ff922b';
    const INK = '#2b2520';
    const PAPER = '#fffdf6';

    /*#region Maths*/
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const mix = (a, b, p) => a + (b - a) * p;
    const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
    const glide = (p) => p * p * p * (p * (p * 6 - 15) + 10); // starts and stops very softly, for the camera
    const vec = (s) => [Math.cos(s.lat * RAD) * Math.cos(s.lon * RAD), Math.cos(s.lat * RAD) * Math.sin(s.lon * RAD), Math.sin(s.lat * RAD)];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
    /** Point at fraction p of the great circle from a to b. */
    function slerp(a, b, p) {
        const d = angle(a, b);
        if (d < 1e-6) return a;
        const s = Math.sin(d), x = Math.sin((1 - p) * d) / s, y = Math.sin(p * d) / s;
        return norm([a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y]);
    }
    const legKm = (a, b) => angle(vec(a), vec(b)) * EARTH_KM;
    /*#endregion*/

    /** How close the camera gets for a leg of d radians. room = part of the picture the globe fills at zoom 1. */
    const zoomOf = (d, room) => clamp(0.72 / (room * Math.sin(Math.min(Math.PI / 2, d * 0.62))), 1, d < SHORT ? 120 : 6);

    /*#region Trip facts*/
    const sameCity = (a, b) => a.city === b.city && a.cc === b.cc;
    /** Places really visited: not the start, not a connection, not coming back home. */
    function visited(trip) {
        const home = trip.stops[0];
        return trip.stops.filter((s, i) => i > 0 && !s.via && !sameCity(s, home));
    }
    const flightKm = (trip) => trip.modes.reduce((n, m, i) => n + (m === 'flight' ? legKm(trip.stops[i], trip.stops[i + 1]) : 0), 0);
    function totals(trips) {
        const cities = new Set(), countries = new Set();
        let km = 0;
        for (const t of trips) {
            visited(t).forEach((s) => { cities.add(s.city + '|' + s.cc); countries.add(s.cc); });
            km += flightKm(t);
        }
        return { cities: cities.size, countries: countries.size, km };
    }
    /*#endregion*/

    /** Splits the year into timed pieces: trip title, each leg, a pause at each stop, then the whole year. */
    function buildTimeline(trips, withFinal) {
        const segs = [];
        let t = 0;
        const add = (s, dur) => { segs.push({ ...s, start: t, dur }); t += dur; };
        trips.forEach((trip, ti) => {
            add({ type: 'intro', trip, ti }, 1.1);
            trip.modes.forEach((mode, i) => {
                const a = vec(trip.stops[i]), b = vec(trip.stops[i + 1]);
                add({ type: 'leg', trip, ti, i, mode, a, b, d: angle(a, b) }, clamp(1.5 + angle(a, b) * 1.3, 1.6, 3.4));
                const s = trip.stops[i + 1];
                const place = !s.via && !sameCity(s, trip.stops[0]);
                // The camera moves on to the next leg at the end of the stop: the bigger the zoom, the longer it takes.
                const next = trip.stops[i + 2];
                const zoomBy = next ? Math.abs(Math.log(zoomOf(angle(a, b), 0.9) / zoomOf(angle(b, vec(next)), 0.9))) : 0;
                const move = Math.max(0.75, 0.6 + 0.55 * zoomBy);
                add({ type: 'hold', trip, ti, i, place, at: b, move }, (place ? 1.15 : 0) + move);
            });
        });
        if (withFinal) add({ type: 'final' }, 4.5);
        return { segs, trips, length: t, travelEnd: withFinal ? t - 4.5 : t };
    }

    function loadImage(src) {
        return new Promise((resolve) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => resolve(null);
            im.src = src;
        });
    }

    /*#region WebGL sphere*/
    function makeSphere(picture) {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
        if (!gl || !picture) return null;
        const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }'));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
            precision highp float;
            uniform sampler2D map; uniform vec2 mid; uniform float r; uniform vec2 lonlat;
            void main() {
                vec2 q = (gl_FragCoord.xy - mid) / r;
                float d2 = dot(q, q);
                float edge = 1.5 / r;
                float d = sqrt(d2);
                if (d > 1.0 + edge) { // thin blue air around the planet
                    float a = 0.55 * exp(-(d - 1.0) * 26.0);
                    gl_FragColor = vec4(vec3(0.45, 0.72, 1.0) * a, a);
                    return;
                }
                float z = sqrt(max(0.0, 1.0 - d2));
                // Longitude and latitude counted from the middle of the picture: stays exact when zoomed in.
                float s0 = sin(lonlat.y), c0 = cos(lonlat.y);
                float out_ = z * c0 - q.y * s0, up = q.y * c0 + z * s0, flat_ = length(vec2(q.x, out_));
                float dLon = atan(q.x, out_), dLat = atan(up * c0 - flat_ * s0, flat_ * c0 + up * s0);
                vec2 uv = vec2((lonlat.x + dLon) / 6.28318531 + 0.5, 0.5 - (lonlat.y + dLat) / 3.14159265);
                vec3 c = texture2D(map, uv).rgb;
                c = pow(c, vec3(0.80)) * 1.12;                 // the original is dark
                c = mix(vec3(0.50, 0.74, 1.0), c, 0.55 + 0.45 * smoothstep(0.0, 0.45, z));
                gl_FragColor = vec4(c, 1.0);
            }`));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
        gl.generateMipmap(gl.TEXTURE_2D); // no shimmering when far away
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
        if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const u = (n) => gl.getUniformLocation(prog, n);
        const U = { mid: u('mid'), r: u('r'), lonlat: u('lonlat') };
        return function paint(w, h, cam) {
            if (gl.isContextLost()) return null;
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            gl.viewport(0, 0, w, h);
            gl.uniform2f(U.mid, cam.x, h - cam.y);
            gl.uniform1f(U.r, cam.r);
            gl.uniform2f(U.lonlat, cam.lon, cam.lat);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            return canvas;
        };
    }
    /*#endregion*/

    async function create({ countries, nameOf }) {
        const picture = await loadImage('/trips/data/earth.webp');
        let paint = null;
        try { paint = makeSphere(picture); } catch (e) { /* no WebGL: drawn as a plain map below */ }
        const shapes = {};
        const shape = (cc) => shapes[cc] || (shapes[cc] = (countries[cc]?.p || []).map((flat) => {
            const pts = [];
            for (let i = 0; i < flat.length; i += 2) pts.push(vec({ lon: flat[i], lat: flat[i + 1] }));
            return pts;
        }));
        const flags = {};
        async function loadFlags(trips) {
            const need = new Set(trips.flatMap((t) => t.stops.map((s) => s.cc)));
            await Promise.all([...need].filter((cc) => !(cc in flags)).map(async (cc) => { flags[cc] = await loadImage(`/trips/flags/${cc.toLowerCase()}.svg`); }));
        }

        function camera(center, r, x, y) {
            const c = norm(center);
            const lon = Math.atan2(c[1], c[0]), lat = Math.asin(clamp(c[2], -1, 1));
            return {
                c, r, x, y, lon, lat,
                e: [-Math.sin(lon), Math.cos(lon), 0],
                n: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)],
            };
        }
        const project = (cam, v) => ({ x: cam.x + cam.r * dot(v, cam.e), y: cam.y - cam.r * dot(v, cam.n), z: dot(v, cam.c) });

        function fillCountry(ctx, cam, cc) {
            for (const ring of shape(cc)) {
                if (!ring.some((v) => dot(v, cam.c) > 0)) continue;
                ctx.beginPath();
                ring.forEach((v, i) => {
                    const p = project(cam, v);
                    if (p.z < 0) { // behind the globe: slide it to the edge
                        const l = Math.hypot(p.x - cam.x, p.y - cam.y) || 1;
                        p.x = cam.x + (p.x - cam.x) / l * cam.r;
                        p.y = cam.y + (p.y - cam.y) / l * cam.r;
                    }
                    if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
                });
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }
        }

        function route(ctx, cam, leg, upTo, u, current) {
            const steps = Math.max(12, Math.ceil(leg.d * 50));
            const flight = leg.mode === 'flight';
            const line = (width, color, dash) => {
                ctx.beginPath();
                let pen = false;
                for (let i = 0; i <= steps; i++) {
                    const p = project(cam, slerp(leg.a, leg.b, (i / steps) * upTo));
                    if (p.z < 0.01) { pen = false; continue; }
                    if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
                    pen = true;
                }
                ctx.setLineDash(dash || []);
                ctx.lineWidth = width * u;
                ctx.strokeStyle = color;
                ctx.stroke();
                ctx.setLineDash([]);
            };
            ctx.lineCap = 'round';
            line(current ? 7 : 5, 'rgba(255,255,255,0.92)');
            line(current ? 4 : 2.6, flight ? BLUE : ORANGE, flight ? null : [1 * u, 7 * u]);
        }

        /*#region Little vehicles (drawn pointing right, about 34 units long)*/
        function vehicle(ctx, mode, x, y, turn, u) {
            ctx.save();
            ctx.translate(x, y);
            if (mode === 'flight') ctx.rotate(turn); else if (Math.cos(turn) < 0) ctx.scale(-1, 1);
            ctx.scale(u, u);
            ctx.lineWidth = 2.4;
            ctx.lineJoin = ctx.lineCap = 'round';
            ctx.strokeStyle = INK;
            ctx.fillStyle = PAPER;
            if (mode === 'flight') {
                ctx.fill(PLANE); ctx.stroke(PLANE);
            } else if (mode === 'boat') {
                ctx.fill(BOAT); ctx.stroke(BOAT);
            } else {
                const car = mode === 'car';
                const body = car ? CAR : BUS;
                ctx.fillStyle = car ? '#ff8787' : mode === 'train' ? '#96f2d7' : '#ffd43b';
                ctx.fill(body); ctx.stroke(body);
                ctx.fillStyle = '#d0ebff';
                const glass = car ? CAR_GLASS : BUS_GLASS;
                ctx.fill(glass); ctx.stroke(glass);
                ctx.fillStyle = INK;
                for (const wx of [-9, 9]) { ctx.beginPath(); ctx.arc(wx, 9, 4, 0, 7); ctx.fill(); }
            }
            ctx.restore();
        }
        const PLANE = new Path2D('M19 0 C17 -3 12 -3.4 6 -3.4 L-4 -16 L-8 -16 L-3.5 -3.4 L-11 -3 L-15 -8 L-18 -8 L-15.6 0 L-18 8 L-15 8 L-11 3 L-3.5 3.4 L-8 16 L-4 16 L6 3.4 C12 3.4 17 3 19 0 Z');
        const BUS = new Path2D('M-18 -11 L15 -11 C18 -11 19 -8 19 -4 L19 8 L-19 8 L-19 -9 C-19 -10 -19 -11 -18 -11 Z');
        const BUS_GLASS = new Path2D('M-15 -7 H-8 V-1 H-15 Z M-5 -7 H2 V-1 H-5 Z M6 -7 H14 L15 -1 H6 Z');
        const CAR = new Path2D('M-19 8 L-19 0 L-12 -1 L-7 -10 L6 -10 L12 -1 L19 1 L19 8 Z');
        const CAR_GLASS = new Path2D('M-8 -1 L-5 -7 H-1 V-1 Z M2 -7 H5 L8 -1 H2 Z');
        const BOAT = new Path2D('M-18 3 L18 3 L12 11 L-13 11 Z M-1 1 L-1 -14 L12 1 Z M-4 1 L-4 -9 L-13 1 Z');
        /*#endregion*/

        function flag(ctx, cc, x, y, w, u) {
            const h = w * 0.75;
            if (flags[cc]) ctx.drawImage(flags[cc], x, y, w, h);
            else { ctx.fillStyle = '#d0ebff'; ctx.fillRect(x, y, w, h); }
            ctx.lineWidth = 1.6 * u;
            ctx.strokeStyle = INK;
            ctx.strokeRect(x, y, w, h);
        }

        function box(ctx, x, y, w, h, u) { // slightly wobbly paper card
            ctx.beginPath();
            ctx.moveTo(x + 5 * u, y + 1 * u);
            ctx.quadraticCurveTo(x + w / 2, y - 2 * u, x + w - 6 * u, y);
            ctx.quadraticCurveTo(x + w + 1 * u, y + 1 * u, x + w, y + 7 * u);
            ctx.quadraticCurveTo(x + w - 2 * u, y + h / 2, x + w + 1 * u, y + h - 6 * u);
            ctx.quadraticCurveTo(x + w, y + h, x + w - 8 * u, y + h);
            ctx.quadraticCurveTo(x + w / 2, y + h + 2 * u, x + 6 * u, y + h);
            ctx.quadraticCurveTo(x - 1 * u, y + h, x, y + h - 7 * u);
            ctx.quadraticCurveTo(x + 2 * u, y + h / 2, x - 1 * u, y + 6 * u);
            ctx.quadraticCurveTo(x, y + 1 * u, x + 5 * u, y + 1 * u);
            ctx.closePath();
        }

        /** Flag + city card above an arrival. */
        function card(ctx, stop, small, x, y, u, pop) {
            const big = (small ? 20 : 30) * u, sub = (small ? 15 : 18) * u;
            const line2 = small ? (stop.diverted ? 'diverted here' : 'connection') : nameOf(stop.cc);
            ctx.font = `${big}px ${BRUSH}`;
            const w1 = ctx.measureText(stop.city).width;
            ctx.font = `${sub}px ${HAND}`;
            const w2 = ctx.measureText(line2).width;
            const fw = (small ? 26 : 44) * u, pad = 11 * u;
            const w = fw + Math.max(w1, w2) + pad * 3, h = (small ? 50 : 66) * u;
            ctx.save();
            ctx.translate(x, y - 24 * u);
            ctx.scale(pop, pop);
            ctx.rotate(-0.02);
            ctx.globalAlpha = clamp(pop * 1.4, 0, 1);
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            box(ctx, -w / 2 + 3 * u, -h + 4 * u, w, h, u); ctx.fill();
            ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = 2.4 * u;
            box(ctx, -w / 2, -h, w, h, u); ctx.fill(); ctx.stroke();
            flag(ctx, stop.cc, -w / 2 + pad, -h / 2 - fw * 0.375, fw, u);
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = INK;
            ctx.font = `${big}px ${BRUSH}`;
            ctx.fillText(stop.city, -w / 2 + pad * 2 + fw, -h / 2 + 1 * u);
            ctx.fillStyle = '#6d6259';
            ctx.font = `${sub}px ${HAND}`;
            ctx.fillText(line2, -w / 2 + pad * 2 + fw, -h / 2 + (small ? 16 : 21) * u);
            ctx.restore();
        }

        function outlined(ctx, str, x, y, size, font, color, u, align) {
            ctx.font = `${size}px ${font}`;
            ctx.textAlign = align || 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 5 * u;
            ctx.strokeStyle = 'rgba(8,14,28,0.85)';
            ctx.strokeText(str, x, y);
            ctx.fillStyle = color;
            ctx.fillText(str, x, y);
        }

        /** A city name as a little picture: pictures glide by fractions of a pixel, text jumps from pixel to pixel. */
        const names = new Map();
        function namePicture(str, size, u) {
            const key = str + '|' + size;
            if (names.has(key)) return names.get(key);
            if (names.size > 200) names.clear();
            const pic = document.createElement('canvas'), c = pic.getContext('2d'), pad = Math.ceil(4 * u);
            c.font = `${size}px ${HAND}`;
            const w = c.measureText(str).width;
            pic.width = Math.ceil(w) + pad * 2;
            pic.height = Math.ceil(size * 1.5) + pad * 2;
            outlined(c, str, pad, pad + size, size, HAND, '#fff', u, 'left');
            const out = { pic, w, x: pad, y: pad + size };
            names.set(key, out);
            return out;
        }

        /** City names that don't cover each other. A name keeps its side as long as it fits there. */
        const sides = new WeakMap();
        function labels(ctx, cam, stops, taken, u) {
            if (!sides.has(ctx)) sides.set(ctx, new Map());
            const side = sides.get(ctx);
            const size = 19 * u;
            for (const s of stops) {
                const p = project(cam, vec(s));
                if (p.z < 0.12) continue;
                const name = namePicture(s.city, size, u), w = name.w, g = 11 * u;
                const spots = [[g, size * 0.35], [-g - w, size * 0.35], [-w / 2, -g], [-w / 2, g + size * 0.8]];
                const had = side.get(s.city) || 0;
                for (const k of [had, ...[0, 1, 2, 3].filter((n) => n !== had)]) {
                    const [dx, dy] = spots[k];
                    const r = [p.x + dx, p.y + dy - size * 0.85, w, size * 1.1];
                    if (r[0] < 4 || r[0] + w > ctx.canvas.width - 4) continue;
                    if (taken.some((q) => r[0] < q[0] + q[2] && r[0] + r[2] > q[0] && r[1] < q[1] + q[3] && r[1] + r[3] > q[1])) continue;
                    taken.push(r);
                    side.set(s.city, k);
                    ctx.drawImage(name.pic, r[0] - name.x, p.y + dy - name.y);
                    break;
                }
            }
        }

        function dotAt(ctx, cam, s, u, big) {
            const p = project(cam, vec(s));
            if (p.z < 0.02) return;
            ctx.beginPath();
            ctx.arc(p.x, p.y, (big ? 6 : 4) * u, 0, 7);
            ctx.fillStyle = big ? '#ffd43b' : '#fff';
            ctx.fill();
            ctx.lineWidth = 2 * u;
            ctx.strokeStyle = INK;
            ctx.stroke();
        }

        /** Middle of every place, for the "whole year" view. */
        function middle(trips) {
            const sum = [0, 0, 0];
            trips.forEach((t) => t.stops.forEach((s) => vec(s).forEach((v, i) => { sum[i] += v; })));
            return Math.hypot(...sum) < 0.1 ? [1, 0, 0] : norm(sum);
        }

        /** What is happening at time t. */
        function stateAt(tl, t) {
            const seg = tl.segs.find((s) => t < s.start + s.dur) || tl.segs[tl.segs.length - 1];
            if (!seg) return null;
            const p = clamp((t - seg.start) / seg.dur, 0, 1);
            const done = tl.segs.filter((s) => s.type === 'leg' && s.start + s.dur <= t + 1e-6);
            const cities = new Set(), countries = new Set();
            let km = 0;
            for (const l of done) {
                if (l.mode === 'flight') km += l.d * EARTH_KM;
                const s = l.trip.stops[l.i + 1];
                if (!s.via && !sameCity(s, l.trip.stops[0])) { cities.add(s.city + '|' + s.cc); countries.add(s.cc); }
            }
            if (seg.type === 'leg' && seg.mode === 'flight' && p < 1) km += seg.d * EARTH_KM * ease(p);
            return { seg, p, done, cities: cities.size, countries: countries.size, visitedCc: [...countries], km };
        }

        /** Draws time t. opts: {story: 9:16 texts, title, dark, center: [lon, lat] chosen by dragging} */
        function draw(ctx, tl, t, opts) {
            const W = ctx.canvas.width, H = ctx.canvas.height;
            const story = !!opts.story;
            const u = story ? W / 480 : (W / Math.max(330, Math.min(620, opts.cssWidth || 620))) * (opts.cssWidth < 480 ? 0.86 : 1);
            const st = stateAt(tl, t);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const sky = ctx.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, '#0b1230'); sky.addColorStop(1, '#141b3f');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            for (let i = 0; i < 90; i++) { // fixed little stars
                const x = (Math.sin(i * 127.1) * 43758.5453 % 1 + 1) % 1, y = (Math.sin(i * 311.7) * 24634.6345 % 1 + 1) % 1;
                ctx.globalAlpha = 0.25 + (i % 5) * 0.13;
                ctx.fillStyle = '#fff';
                ctx.fillRect(x * W, y * H, (1 + (i % 3) * 0.5) * u, (1 + (i % 3) * 0.5) * u);
            }
            ctx.globalAlpha = 1;
            if (!st) return null;

            // Camera
            const midY = story ? H * 0.5 : H * 0.53;
            const half = Math.min(W, H) / 2;
            const R0 = half * (story ? 0.94 : 0.86);
            const zoomFor = (d) => zoomOf(d, R0 / half);
            const { seg, p } = st;
            const legs = tl.segs.filter((s) => s.type === 'leg');
            const nextLeg = legs.find((l) => l.start >= seg.start + seg.dur - 1e-6);
            const prevLeg = [...legs].reverse().find((l) => l.start < seg.start);
            const mid = middle(tl.trips);
            let center, zoom;
            if (seg.type === 'leg') {
                center = slerp(seg.a, seg.b, ease(p));
                zoom = zoomFor(seg.d);
            } else if (seg.type === 'final') {
                const from = prevLeg ? prevLeg.b : mid;
                const q = glide(clamp(p * seg.dur / 2.8, 0, 1));
                center = slerp(from, mid, q);
                zoom = Math.exp(mix(Math.log(prevLeg ? zoomFor(prevLeg.d) : 1), 0, q));
            } else {
                // One single move from the last leg to the next, also across the title of the next trip.
                const a = prevLeg || nextLeg, b = nextLeg || prevLeg;
                const stay = seg.type === 'hold' ? seg : tl.segs[tl.segs.indexOf(seg) - 1];
                const from0 = stay ? stay.start + stay.dur - stay.move : 0;
                const q = nextLeg && prevLeg ? glide(clamp((t - from0) / (nextLeg.start - from0), 0, 1)) : 0;
                const from = seg.at || (prevLeg ? prevLeg.b : b.a);
                center = slerp(from, nextLeg ? nextLeg.a : from, q);
                zoom = Math.exp(mix(Math.log(zoomFor(a.d)), Math.log(nextLeg ? zoomFor(b.d) : zoomFor(a.d)), q));
            }
            if (opts.center) { center = vec({ lon: opts.center[0], lat: opts.center[1] }); zoom = 1; }
            const cam = camera(center, R0 * zoom, W / 2, midY);

            // Planet
            const sphere = paint && paint(W, H, cam);
            if (sphere) {
                ctx.drawImage(sphere, 0, 0);
            } else {
                ctx.beginPath(); ctx.arc(cam.x, cam.y, cam.r, 0, 7);
                ctx.fillStyle = '#1c5d99'; ctx.fill();
                ctx.save(); ctx.clip();
                ctx.fillStyle = '#8fbf7f'; ctx.strokeStyle = 'rgba(43,37,32,0.5)'; ctx.lineWidth = u;
                Object.keys(countries).forEach((cc) => fillCountry(ctx, cam, cc));
                ctx.restore();
            }

            // Countries visited so far
            ctx.fillStyle = `rgba(255,212,59,${mix(0.32, 0.16, clamp((zoom - 1) / 3, 0, 1))})`;
            ctx.strokeStyle = 'rgba(255,253,246,0.9)';
            ctx.lineWidth = 1.5 * u;
            ctx.lineJoin = 'round';
            st.visitedCc.forEach((cc) => { // the colour comes in softly
                const first = st.done.find((l) => { const s = l.trip.stops[l.i + 1]; return s.cc === cc && !s.via && !sameCity(s, l.trip.stops[0]); });
                ctx.globalAlpha = first ? ease(clamp((t - first.start - first.dur) / 0.8, 0, 1)) : 1;
                fillCountry(ctx, cam, cc);
            });
            ctx.globalAlpha = 1;

            // Routes, cities, vehicle
            st.done.forEach((l) => route(ctx, cam, l, 1, u, false));
            const seen = [];
            const note = (s) => { if (!seen.some((q) => sameCity(q, s))) seen.push(s); };
            if (seg.type === 'leg') {
                route(ctx, cam, seg, ease(p), u, true);
                note(seg.trip.stops[seg.i]); note(seg.trip.stops[seg.i + 1]);
            }
            const recent = seen.length;
            [...st.done].reverse().forEach((l) => { const s = l.trip.stops[l.i + 1]; if (!s.via) note(s); });
            if (seg.type === 'intro') note(seg.trip.stops[0]);
            st.done.forEach((l) => { if (l.trip.stops[l.i + 1].via) dotAt(ctx, cam, l.trip.stops[l.i + 1], u * 0.8, false); });
            seen.forEach((s) => dotAt(ctx, cam, s, u, !s.via));

            const taken = [];
            let cardAt = null;
            if (seg.type === 'hold') {
                const s = seg.trip.stops[seg.i + 1];
                if (seg.place || s.via) cardAt = s;
            }
            labels(ctx, cam, seen.filter((s, i) => !(cardAt && sameCity(s, cardAt)) && (seg.type === 'final' || i < Math.max(recent, 5))), taken, u);

            if (seg.type === 'leg') {
                const e = ease(p);
                const here = project(cam, slerp(seg.a, seg.b, e));
                const ahead = project(cam, slerp(seg.a, seg.b, Math.min(1, e + 0.01)));
                const back = project(cam, slerp(seg.a, seg.b, Math.max(0, e - 0.01)));
                if (here.z > 0) vehicle(ctx, seg.mode, here.x, here.y - (seg.d < SHORT ? 20 * u : 0), Math.atan2(ahead.y - back.y, ahead.x - back.x), u * (story ? 1.25 : 1.1));
            }
            if (cardAt) {
                const q = project(cam, vec(cardAt));
                const x = clamp((seg.place ? p * seg.dur / 0.3 : p * seg.dur / 0.2), 0, 1);
                const out = clamp((1 - p) * seg.dur / 0.35, 0, 1);
                if (q.z > 0) card(ctx, cardAt, !seg.place, q.x, q.y, u, ease(Math.min(x, out)) || 0.001);
            }

            texts(ctx, W, H, u, st, tl, opts);
            st.cam = cam;
            return st;
        }

        function texts(ctx, W, H, u, st, tl, opts) {
            const { seg } = st;
            const trip = seg.trip;
            const month = trip ? dateAt(seg, st.p) : '';
            let sub = '';
            if (trip) {
                const i = seg.type === 'leg' ? seg.i : -1;
                sub = i >= 0 ? `${trip.stops[i].city} → ${trip.stops[i + 1].city}` : month;
            }
            const fit = (str, size, font, max) => { ctx.font = `${size}px ${font}`; const w = ctx.measureText(str).width; return w > max ? size * max / w : size; };
            if (opts.story) {
                outlined(ctx, opts.title, W / 2, 92 * u, fit(opts.title, 46 * u, BRUSH, W * 0.9), BRUSH, '#ffd43b', u);
                const line = trip ? `${month} · ${trip.title}` : 'What a year!';
                outlined(ctx, line, W / 2, 132 * u, fit(line, 27 * u, HAND, W * 0.86), HAND, '#fff', u);
                if (trip && seg.type === 'leg') outlined(ctx, sub, W / 2, 162 * u, fit(sub, 22 * u, HAND, W * 0.86), HAND, '#bfe0ff', u);
                if (!trip) {
                    const list = [...new Set(tl.trips.flatMap((t) => visited(t).map((s) => s.cc)))].slice(0, 9);
                    const fw = 40 * u, gap = 10 * u;
                    list.forEach((cc, i) => flag(ctx, cc, W / 2 - (list.length * (fw + gap) - gap) / 2 + i * (fw + gap), 152 * u, fw, u));
                }
                const nums = [[String(st.countries), st.countries === 1 ? 'country' : 'countries'], [String(st.cities), st.cities === 1 ? 'city' : 'cities'], [Math.round(st.km).toLocaleString('en-US'), 'km flown']];
                nums.forEach(([n, label], i) => {
                    const x = W * [0.18, 0.46, 0.79][i];
                    outlined(ctx, n, x, H - 104 * u, 44 * u, BRUSH, '#fff', u);
                    outlined(ctx, label, x, H - 78 * u, 20 * u, HAND, '#bfe0ff', u);
                });
                outlined(ctx, 'palomaliz.com.br/trips', W / 2, H - 34 * u, 18 * u, HAND, 'rgba(255,255,255,0.85)', u);
            } else if (trip) {
                const line = `${month} · ${trip.title}`;
                outlined(ctx, line, W / 2, 38 * u, fit(line, 30 * u, BRUSH, W * 0.9), BRUSH, '#ffd43b', u);
                if (seg.type === 'leg') outlined(ctx, sub, W / 2, 64 * u, fit(sub, 20 * u, HAND, W * 0.9), HAND, '#fff', u);
            }
        }

        return { draw, loadFlags, stateAt, middle: (trips) => { const m = middle(trips); return [Math.atan2(m[1], m[0]) / RAD, Math.asin(m[2]) / RAD]; } };
    }

    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    /** "April 14–24", or only "April" when the trip has no exact days. */
    function when(trip) {
        const part = (d) => [MONTHS[Number(d.slice(5, 7)) - 1], Number(d.slice(8, 10))];
        if (!trip.start) return MONTHS[trip.month - 1];
        const [m1, d1] = part(trip.start);
        if (!trip.end || trip.end === trip.start) return `${m1} ${d1}`;
        const [m2, d2] = part(trip.end);
        return m1 === m2 && trip.start.slice(0, 4) === trip.end.slice(0, 4) ? `${m1} ${d1}–${d2}` : `${m1} ${d1} – ${m2} ${d2}`;
    }
    /** The date while the trip plays: the day of the leg, and the days going by during a stop. */
    function dateAt(seg, p) {
        const { trip, i } = seg;
        if (seg.type === 'intro' || !trip.days?.[i]) return when(trip);
        const from = Date.parse(trip.days[i]);
        const next = Date.parse(trip.days[i + 1] || (i === trip.modes.length - 1 && trip.end) || trip.days[i]);
        const day = seg.type === 'hold' ? from + Math.round((next - from) / 864e5 * clamp(p * 1.25, 0, 1)) * 864e5 : from;
        const d = new Date(day);
        return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
    }
    window.TripGlobe = { when, create, buildTimeline, totals, visited, flightKm, sameCity, MONTHS };
})();
