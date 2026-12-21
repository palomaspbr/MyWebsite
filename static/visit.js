// static/visit.js: anonymous visit counter for Paloma's private panel (/painel/, worker/painel/).
// Sends one page view (page, where the visitor came from, screen size, language), then, when the page is
// hidden or closed, how long it was visible, how far it was scrolled and which links/buttons were clicked.
// No cookies, no IP address, no form contents. A random id in localStorage ("pl-vid") counts return visits.
// Nothing is sent when the browser asks not to be tracked (Do Not Track / Global Privacy Control),
// for automated browsers, or on a device where Paloma opened the panel ("pl-notrack").
// Privacy notice: /privacidade/
(function () {
    'use strict';
    var API = '/painel/api/';
    try {
        if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true || navigator.webdriver) return;
        if (localStorage.getItem('pl-notrack') === '1') return;
        if (!/(^|\.)palomaliz\.com\.br$/.test(location.hostname) && localStorage.getItem('pl-track-local') !== '1') return;
        if (!window.crypto || !crypto.getRandomValues || !navigator.sendBeacon) return;
    } catch (e) { return; }

    function rid() {
        var a = crypto.getRandomValues(new Uint8Array(12)), s = '';
        for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    var vid;
    try { vid = localStorage.getItem('pl-vid'); if (!vid) { vid = rid(); localStorage.setItem('pl-vid', vid); } }
    catch (e) { vid = rid(); }
    var id = rid();

    var ref = '';
    try {
        if (document.referrer) {
            var r = new URL(document.referrer);
            ref = r.host === location.host ? r.pathname : r.origin + r.pathname; // never the query string
        }
    } catch (e) { /* keep '' */ }
    var q = new URLSearchParams(location.search);

    function post(route, data) {
        var body = new Blob([JSON.stringify(data)], { type: 'text/plain' });
        try { if (navigator.sendBeacon(API + route, body)) return; } catch (e) { /* fall back */ }
        fetch(API + route, { method: 'POST', body: body, keepalive: true, credentials: 'omit' }).catch(function () {});
    }

    post('hit', {
        id: id, vid: vid, path: location.pathname, ref: ref,
        src: (q.get('utm_source') || q.get('ref') || '').slice(0, 60),
        sw: screen.width, sh: screen.height, lang: navigator.language || ''
    });

    // Time the page was actually visible, in seconds.
    var shown = 0, since = document.visibilityState === 'visible' ? Date.now() : 0;
    function visible() { return Math.round((shown + (since ? Date.now() - since : 0)) / 1000); }

    // Deepest point reached, in % of the page.
    var scroll = 0, ticking = false;
    function measure() {
        ticking = false;
        var h = document.documentElement.scrollHeight;
        var pct = h > 0 ? Math.round(((window.scrollY || 0) + window.innerHeight) / h * 100) : 100;
        if (pct > scroll) scroll = Math.min(100, pct);
    }
    addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(measure); } }, { passive: true });
    addEventListener('load', measure);

    // What was clicked: link targets (path, or site + path for other sites) and button labels.
    var clicks = [];
    document.addEventListener('click', function (e) {
        var el = e.target && e.target.closest && e.target.closest('a[href], button, [role="button"], summary');
        if (!el || clicks.length >= 20 || el.closest('[data-no-visit]')) return; // data-no-visit: labels may be personal (MyCommute)
        var label;
        if (el.tagName === 'A') {
            try {
                var u = new URL(el.href, location.href);
                label = u.protocol === 'mailto:' ? 'e-mail' : u.host === location.host ? u.pathname + u.hash : u.host.replace(/^www\./, '') + u.pathname;
            } catch (err) { label = 'link'; }
            label = '→ ' + label;
        } else {
            label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) || 'botão';
        }
        if (clicks[clicks.length - 1] !== label) clicks.push(label);
    }, true);

    var lastSent = '';
    function end() {
        measure();
        var data = { id: id, dur: visible(), scroll: scroll, clicks: clicks };
        var key = JSON.stringify(data);
        if (key === lastSent) return;
        lastSent = key;
        post('end', data);
    }
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            if (since) { shown += Date.now() - since; since = 0; }
            end();
        } else if (!since) {
            since = Date.now();
        }
    });
    addEventListener('pagehide', end);
})();
