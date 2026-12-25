// Media kit (/mediakit): scroll reveal, counters, 2026 timeline, contact links and the PT / EN switch.
// Portuguese is the default and lives in the HTML; English is in EN below (keys = the data-i18n attributes).
// The choice is kept in localStorage ("mediakit_lang") and in the URL (?lang=en), so an English link can be shared.
(function () {
    const WHATSAPP = '5511992268353';
    const EMAIL = 'paloma.liz@usp.br';
    const LANG_KEY = 'mediakit_lang';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /*#region English texts*/
    const IG = '<a href="https://www.instagram.com/palomita_liz/" target="_blank" rel="noopener">@palomita_liz</a>';
    const EN = {
        'nav.numbers': 'Numbers',
        'nav.content': 'Content',
        'nav.journey': 'Journey',
        'nav.partners': 'Partners',
        'nav.contact': 'Contact',
        'hero.kicker': 'Media Kit 2027 · Parkour Athlete',
        'hero.lead': 'Athlete on the <strong>Brazilian National Team</strong>, <strong>11th in the world</strong> at the SPL5 Parkour World Championships and a Mechatronics Engineering student at Poli USP (University of São Paulo).',
        'hero.badge1': '<i class="fa-solid fa-earth-americas" aria-hidden="true"></i> 11th in the World · Vancouver 2026',
        'hero.badge2': '<i class="fa-solid fa-flag" aria-hidden="true"></i> Brazilian National Team',
        'hero.badge3': '<i class="fa-solid fa-medal" aria-hidden="true"></i> South American Runner-up',
        'hero.partner': 'Partner with me',
        'hero.pdf': '<i class="fa-solid fa-file-arrow-down" aria-hidden="true"></i> Download PDF (Portuguese)',
        'hero.photo': 'Paloma doing a flip next to the bars at SPL5, in Vancouver',
        'hero.caption': 'SPL5 World Championships · Vancouver, Canada',
        'about.eyebrow': 'About me',
        'about.title': 'Sport, technology and education',
        'about.p1': 'I’ve been doing parkour since 2017 and today I represent Brazil in international competitions. In 2026 I finished <strong>11th at the SPL5 World Championships</strong> in Vancouver, and won silver at the South American Championship and bronze at the Brazilian Championship.',
        'about.p2': 'Away from competition, I combine high-performance sport with Mechatronics Engineering at Poli USP and with XR and game development. This mix builds a rare, authentic connection with a young audience, on and off the course.',
        'about.photo1': 'Paloma with Brazilian athletes and the Brazilian flag at SPL5',
        'about.photo2': 'Paloma in front of the Atomium, in Brussels, at the 2026 European Championship',
        'num.eyebrow': 'Audience and reach',
        'num.title': 'Reach far beyond followers',
        'num.note': 'Instagram ' + IG + ' · last 30 days, up to Dec 15, 2026',
        'num.views': 'views in 30 days',
        'num.reached': 'accounts reached',
        'num.ratio': 'more views than followers',
        'num.perReel': 'views per competition Reel',
        'num.age': 'Audience age',
        'num.age1': '25–34 years old',
        'num.age1v': '43.1%',
        'num.age2': '18–24 years old',
        'num.age2v': '27.2%',
        'num.ageFoot': '<strong>70%</strong> of the audience is between 18 and 34',
        'num.where': 'Where the audience is',
        'num.brazil': 'Brazil',
        'num.brazilv': '81.5%',
        'num.spv': '46.4%',
        'num.pt': 'Speaks Portuguese',
        'num.ptv': '84.1%',
        'num.peak': 'Peak activity',
        'num.peakText': 'São Paulo time (UTC−3): the best window for posts and activations.',
        'num.peakFoot': '1,785 followers · 2,697 interactions · 545 profile visits',
        'content.eyebrow': 'Featured content',
        'content.title': 'See the content in action',
        'content.note': 'Tap a card to watch it on Instagram.',
        'content.reel1': '<b>My run at the Worlds</b>SPL5 · Vancouver 2026',
        'content.reel2': '<b>Final big trick</b>Voltz South American 2026 · Silver',
        'content.reel3': '<b>For Team Brazil</b>CONSUGI South American 2026',
        'content.reel4': '<b>Qualifier</b>SPL European · Leuven 2026',
        'journey.eyebrow': 'Journey',
        'journey.title': '2026 Season',
        'journey.note': 'Your brand at national and international competitions.',
        'journey.tabs': '2026 competitions',
        'journey.euro': '<span>Apr</span>European',
        'journey.world': '<span>Aug</span>Worlds',
        'journey.cbg': '<span>Oct</span>Brazilian',
        'journey.consugi': '<span>Oct</span>CONSUGI',
        'journey.voltz': '<span>Nov</span>South American',
        'journey.history': 'Track record',
        'journey.h1': '<span class="dot silver"></span><b>Nov 2026</b><span>South American runner-up (Voltz) · Freestyle</span>',
        'journey.h2': '<span class="dot world"></span><b>Oct 2026</b><span>CONSUGI South American Championship · with Team Brazil</span>',
        'journey.h3': '<span class="dot bronze"></span><b>Oct 2026</b><span>Bronze at the Brazilian Championship (CBG) · Freestyle and Speed</span>',
        'journey.h4': '<span class="dot world"></span><b>Aug 2026</b><span>11th in the World (SPL5) · Vancouver, Canada</span>',
        'journey.h5': '<span class="dot world"></span><b>Apr 2026</b><span>SPL European Championship · Leuven, Belgium</span>',
        'journey.h6': '<span class="dot silver"></span><b>Nov 2025</b><span>South American runner-up (Voltz) · Freestyle</span>',
        'journey.h7': '<span class="dot silver"></span><b>Oct 2025</b><span>Brazilian runner-up (CBG) · Speed and Freestyle</span>',
        'journey.h8': '<span class="dot gold"></span><b>Oct 2025</b><span>São Paulo State champion (Move4Life) · Freestyle and Speed</span>',
        'journey.h9': '<span class="dot gold"></span><b>Oct 2024</b><span>São Paulo State champion (Move4Life) · Freestyle</span>',
        'journey.h10': '<span class="dot gold"></span><b>Oct 2022</b><span>CWB Parkour Challenge champion · Skill</span>',
        'journey.all': 'See every competition <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>',
        'partners.eyebrow': 'Partnerships',
        'partners.title': 'Partner brands',
        'partners.p1kind': 'Chiropractic',
        'partners.p1text': 'The clinic supports my routine as an athlete with chiropractic sessions. In return, I bring the brand into my everyday parkour life and share the experience with the people who follow me.',
        'partners.p1a': '<i class="fa-solid fa-shirt" aria-hidden="true"></i> Brand on my uniform',
        'partners.p1b': '<i class="fa-solid fa-mobile-screen" aria-hidden="true"></i> Stories at every visit',
        'partners.p1c': '<i class="fa-solid fa-clapperboard" aria-hidden="true"></i> Reels every month',
        'partners.p1video': '<b>Coluna Ajustada</b>Partnership video',
        'why.eyebrow': 'Why me',
        'why.title': 'What your brand gets',
        'why.b1': 'Authentic content',
        'why.b1t': 'Reels, stories and behind-the-scenes from training and competition, with your brand built in naturally.',
        'why.b2': 'Competitive presence',
        'why.b2t': 'Your brand at national and international competitions with the Brazilian National Team.',
        'why.b3': 'Product in real use',
        'why.b3t': 'Testing and technical feedback from a high-performance athlete, in training and in competition.',
        'why.b4': 'Events and education',
        'why.b4t': 'Activations and educational projects that bring sport and technology together.',
        'contact.eyebrow': 'Contact',
        'contact.title': 'Shall we work together?',
        'contact.text': 'Tell me a little about your brand and I’ll get back to you with a proposal.',
        'form.brand': 'Brand',
        'form.brandPh': 'Your brand’s name',
        'form.name': 'Your name',
        'form.namePh': 'What should I call you?',
        'form.message': 'Message',
        'form.messagePh': 'Goal, timing, product...',
        'form.whatsapp': '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Send via WhatsApp',
        'form.email': '<i class="fa-regular fa-envelope" aria-hidden="true"></i> Send by email',
        'footer.data': '<a href="/">palomaliz.com.br</a> · <a href="/customprojects/parkour/">Parkour</a> · Instagram data from the last 30 days, up to Dec 15, 2026',
        'footer.privacy': '<a href="/privacidade/#english">Privacy policy</a>',
    };
    // Message sent through WhatsApp / e-mail, in the visitor's language.
    const MSG = {
        pt: { hello: 'Olá, Paloma! Vi seu media kit.', brand: 'Marca: ', name: 'Nome: ', subject: 'Parceria · ' },
        en: { hello: 'Hi Paloma! I saw your media kit.', brand: 'Brand: ', name: 'Name: ', subject: 'Partnership · ' },
    };
    /*#endregion*/

    /*#region Language*/
    // The Portuguese texts are read from the page itself, so switching back restores them exactly.
    const ATTRS = ['alt', 'placeholder', 'aria-label'];
    const PT = {};
    document.querySelectorAll('[data-i18n]').forEach((el) => { PT[el.dataset.i18n] = el.innerHTML; });
    ATTRS.forEach((attr) => {
        document.querySelectorAll(`[data-i18n-${attr}]`).forEach((el) => { PT[el.getAttribute(`data-i18n-${attr}`)] = el.getAttribute(attr); });
    });
    const PT_TITLE = document.title;

    function readLang() {
        const fromUrl = new URLSearchParams(location.search).get('lang');
        if (fromUrl === 'en' || fromUrl === 'pt') return fromUrl;
        try { const saved = localStorage.getItem(LANG_KEY); if (saved === 'en' || saved === 'pt') return saved; } catch (_) { /* storage blocked */ }
        return 'pt';
    }
    let lang = readLang();

    function applyLang(next, save) {
        lang = next;
        const dict = lang === 'en' ? EN : PT;
        document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
        document.querySelectorAll('[data-i18n]').forEach((el) => {
            const html = dict[el.dataset.i18n];
            if (html !== undefined) el.innerHTML = html;
        });
        ATTRS.forEach((attr) => {
            document.querySelectorAll(`[data-i18n-${attr}]`).forEach((el) => {
                const v = dict[el.getAttribute(`data-i18n-${attr}`)];
                if (v !== undefined) el.setAttribute(attr, v);
            });
        });
        document.title = PT_TITLE;
        document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
        // Numbers already counted up are re-written in the new format.
        document.querySelectorAll('[data-count].counted').forEach((el) => { el.textContent = formatCount(el, parseFloat(el.dataset.count)); });
        renderEvent(currentEvent);
        if (save) {
            try { localStorage.setItem(LANG_KEY, lang); } catch (_) { /* storage blocked */ }
            const url = new URL(location.href);
            if (lang === 'en') url.searchParams.set('lang', 'en'); else url.searchParams.delete('lang');
            history.replaceState(null, '', url);
        }
    }
    /*#endregion*/

    // Nav border once the page scrolls, and highlight the section in view.
    const nav = document.getElementById('nav');
    const navLinks = [...document.querySelectorAll('.nav-links a')];
    window.addEventListener('scroll', () => nav.classList.toggle('scrolled', window.scrollY > 8), { passive: true });

    // Count a number up from zero (80,6 mil in Portuguese, 80.6K in English).
    function formatCount(el, v) {
        const decimals = parseInt(el.dataset.decimals || '0', 10);
        const en = lang === 'en';
        const suffix = (en && el.dataset.suffixEn !== undefined ? el.dataset.suffixEn : el.dataset.suffix) || '';
        return v.toLocaleString(en ? 'en-US' : 'pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
    }
    function countUp(el) {
        const target = parseFloat(el.dataset.count);
        el.classList.add('counted');
        if (reduceMotion) { el.textContent = formatCount(el, target); return; }
        const start = performance.now();
        const duration = 1400;
        (function frame(now) {
            const t = Math.min((now - start) / duration, 1);
            el.textContent = formatCount(el, target * (1 - Math.pow(1 - t, 3)));
            if (t < 1) requestAnimationFrame(frame);
        })(start);
    }

    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add('visible');
            entry.target.querySelectorAll('[data-count]').forEach(countUp);
            observer.unobserve(entry.target);
        }
    }, { threshold: 0.15 });
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

    const sectionObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
        }
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('section[id]').forEach((s) => sectionObserver.observe(s));

    // 2026 season timeline.
    const EVENTS = {
        euro: {
            photo: '/static/media/parkour/euro2026-atomium.webp',
            pt: {
                alt: 'Paloma em frente ao Atomium, em Bruxelas',
                place: 'Leuven, Bélgica · Abril',
                name: 'SPL European Parkour Championship',
                result: 'Competição internacional',
                text: 'Competição internacional na Europa, ao lado de atletas de vários países.'
            },
            en: {
                alt: 'Paloma in front of the Atomium, in Brussels',
                place: 'Leuven, Belgium · April',
                name: 'SPL European Parkour Championship',
                result: 'International competition',
                text: 'An international competition in Europe, alongside athletes from many countries.'
            }
        },
        world: {
            photo: '/static/media/parkour/spl5-origins-1.webp',
            pt: {
                alt: 'Paloma em frente à Origins Parkour, em Vancouver',
                place: 'Vancouver, Canadá · Agosto',
                name: 'SPL5 Parkour World Championships',
                result: '11ª no Mundo',
                text: 'Classificada pela Voltz Parkour para o mundial, competindo entre as melhores atletas do planeta.'
            },
            en: {
                alt: 'Paloma in front of Origins Parkour, in Vancouver',
                place: 'Vancouver, Canada · August',
                name: 'SPL5 Parkour World Championships',
                result: '11th in the World',
                text: 'Qualified for the World Championships through Voltz Parkour, competing among the best athletes on the planet.'
            }
        },
        cbg: {
            photo: '/static/media/parkour/cbg2026.webp',
            pt: {
                alt: 'Paloma com as medalhas de bronze do Brasileiro 2026',
                place: 'Brasil · Outubro',
                name: 'Campeonato Brasileiro CBG',
                result: 'Bronze ×2',
                text: '3º lugar nas categorias Freestyle e Speed no campeonato nacional da Confederação Brasileira de Ginástica.'
            },
            en: {
                alt: 'Paloma with her bronze medals from the 2026 Brazilian Championship',
                place: 'Brazil · October',
                name: 'CBG Brazilian Championship',
                result: 'Bronze ×2',
                text: '3rd place in Freestyle and Speed at the national championship of the Brazilian Gymnastics Confederation.'
            }
        },
        consugi: {
            photo: '/static/media/parkour/consugi2026-team.webp',
            pt: {
                alt: 'Seleção Brasileira no Sul-Americano CONSUGI',
                place: 'América do Sul · Outubro',
                name: 'CONSUGI Sul-Americano de Parkour',
                result: 'Pela Seleção',
                text: 'Representando o Brasil com a Seleção Brasileira no campeonato sul-americano.'
            },
            en: {
                alt: 'The Brazilian National Team at the CONSUGI South American Championship',
                place: 'South America · October',
                name: 'CONSUGI South American Parkour Championship',
                result: 'For Team Brazil',
                text: 'Representing Brazil with the National Team at the South American Championship.'
            }
        },
        voltz: {
            photo: '/static/media/parkour/voltz2026-vault.webp',
            pt: {
                alt: 'Paloma passando por cima de uma barra na Voltz 2026',
                place: 'Brasil · Novembro',
                name: 'Voltz Parkour South American',
                result: 'Prata · Freestyle',
                text: 'Vice-campeã sul-americana na categoria Freestyle, com transmissão ao vivo.'
            },
            en: {
                alt: 'Paloma vaulting over a bar at Voltz 2026',
                place: 'Brazil · November',
                name: 'Voltz Parkour South American',
                result: 'Silver · Freestyle',
                text: 'South American runner-up in Freestyle, broadcast live.'
            }
        }
    };
    const photo = document.getElementById('event-photo');
    const tabs = [...document.querySelectorAll('.timeline button')];
    let currentEvent = (tabs.find((b) => b.getAttribute('aria-pressed') === 'true') || tabs[0]).dataset.event;

    function renderEvent(key) {
        const ev = EVENTS[key];
        if (!ev) return;
        const t = ev[lang] || ev.pt;
        photo.src = ev.photo;
        photo.alt = t.alt;
        document.getElementById('event-place').textContent = t.place;
        document.getElementById('event-name').textContent = t.name;
        document.getElementById('event-result').textContent = t.result;
        document.getElementById('event-text').textContent = t.text;
    }
    function showEvent(key) {
        if (!EVENTS[key]) return;
        currentEvent = key;
        tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.event === key)));
        photo.classList.add('fading');
        setTimeout(() => {
            renderEvent(key);
            photo.classList.remove('fading');
        }, reduceMotion ? 0 : 200);
    }
    // The page's HTML already shows the World Championship, so only clicks change the card.
    tabs.forEach((b) => b.addEventListener('click', () => showEvent(b.dataset.event)));

    const form = document.getElementById('contact-form');

    // Contact: build a WhatsApp or e-mail message from the form (no server involved).
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = form.elements;
        const m = MSG[lang] || MSG.pt;
        const lines = [
            m.hello,
            m.brand + f.brand.value.trim(),
            f.name.value.trim() ? m.name + f.name.value.trim() : '',
            f.message.value.trim()
        ].filter(Boolean);
        const text = lines.join('\n');
        const via = e.submitter && e.submitter.dataset.via;
        if (via === 'email') {
            const subject = m.subject + f.brand.value.trim();
            window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
        } else {
            window.open('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
        }
    });

    // Language switch (PT default).
    document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang, true)));
    if (lang !== 'pt') applyLang(lang, false);
})();
