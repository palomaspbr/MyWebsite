// Media kit (/mediakit): scroll reveal, counters, 2026 timeline and contact links.
(function () {
    const WHATSAPP = '5511992268353';
    const EMAIL = 'paloma.liz@usp.br';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Nav border once the page scrolls, and highlight the section in view.
    const nav = document.getElementById('nav');
    const navLinks = [...document.querySelectorAll('.nav-links a')];
    window.addEventListener('scroll', () => nav.classList.toggle('scrolled', window.scrollY > 8), { passive: true });

    // Count a number up from zero (pt-BR decimal comma).
    function countUp(el) {
        const target = parseFloat(el.dataset.count);
        const decimals = parseInt(el.dataset.decimals || '0', 10);
        const suffix = el.dataset.suffix || '';
        const format = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
        if (reduceMotion) { el.textContent = format(target); return; }
        const start = performance.now();
        const duration = 1400;
        (function frame(now) {
            const t = Math.min((now - start) / duration, 1);
            el.textContent = format(target * (1 - Math.pow(1 - t, 3)));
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
            photo: '/static/media/parkour/euro2026-atomium.jpg',
            alt: 'Paloma em frente ao Atomium, em Bruxelas',
            place: 'Leuven, Bélgica · Abril',
            name: 'SPL European Parkour Championship',
            result: 'Competição internacional',
            text: 'Competição internacional na Europa, ao lado de atletas de vários países.'
        },
        world: {
            photo: '/static/media/parkour/spl5-origins-1.jpg',
            alt: 'Paloma em frente à Origins Parkour, em Vancouver',
            place: 'Vancouver, Canadá · Agosto',
            name: 'SPL5 Parkour World Championships',
            result: '11ª no Mundo',
            text: 'Classificada pela Voltz Parkour para o mundial, competindo entre as melhores atletas do planeta.'
        },
        cbg: {
            photo: '/static/media/parkour/cbg2026.jpg',
            alt: 'Paloma com as medalhas de bronze do Brasileiro 2026',
            place: 'Brasil · Outubro',
            name: 'Campeonato Brasileiro CBG',
            result: 'Bronze ×2',
            text: '3º lugar nas categorias Freestyle e Speed no campeonato nacional da Confederação Brasileira de Ginástica.'
        },
        consugi: {
            photo: '/static/media/parkour/consugi2026-team.jpg',
            alt: 'Seleção Brasileira no Sul-Americano CONSUGI',
            place: 'América do Sul · Outubro',
            name: 'CONSUGI Sul-Americano de Parkour',
            result: 'Pela Seleção',
            text: 'Representando o Brasil com a Seleção Brasileira no campeonato sul-americano.'
        },
        voltz: {
            photo: '/static/media/parkour/voltz2026-vault.jpg',
            alt: 'Paloma passando por cima de uma barra na Voltz 2026',
            place: 'Brasil · Novembro',
            name: 'Voltz Parkour South American',
            result: 'Prata · Freestyle',
            text: 'Vice-campeã sul-americana na categoria Freestyle, com transmissão ao vivo.'
        }
    };
    const photo = document.getElementById('event-photo');
    const tabs = [...document.querySelectorAll('.timeline button')];
    function showEvent(key) {
        const ev = EVENTS[key];
        if (!ev) return;
        tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.event === key)));
        photo.classList.add('fading');
        setTimeout(() => {
            photo.src = ev.photo;
            photo.alt = ev.alt;
            document.getElementById('event-place').textContent = ev.place;
            document.getElementById('event-name').textContent = ev.name;
            document.getElementById('event-result').textContent = ev.result;
            document.getElementById('event-text').textContent = ev.text;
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
        const lines = [
            'Olá, Paloma! Vi seu media kit.',
            'Marca: ' + f.brand.value.trim(),
            f.name.value.trim() ? 'Nome: ' + f.name.value.trim() : '',
            f.message.value.trim()
        ].filter(Boolean);
        const text = lines.join('\n');
        const via = e.submitter && e.submitter.dataset.via;
        if (via === 'email') {
            const subject = 'Parceria · ' + f.brand.value.trim();
            window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
        } else {
            window.open('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
        }
    });
})();
