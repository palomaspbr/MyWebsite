"""Every page's title, description and share card (Open Graph / Twitter), used by tools/seo/build.py.

Fields:
  path      URL path (canonical + og:url), always with the trailing slash the site serves.
  file      HTML file in the repo.
  lang      og:locale ("en_US" or "pt_BR").
  title     <title> (None = keep the page's own <title>, e.g. app screens that change it from JS).
  og_title  title on the share card (defaults to title).
  desc      meta description + og:description (aim for ~150 characters).
  card      how the 1200x630 image is made: dict(kind=..., ...) or None to reuse another page's image (image=).
  image     use this already-rendered image instead (path under static/og/).
  index     False = <meta name="robots" content="noindex"> and left out of sitemap.xml.
  track     False = don't load /static/visit.js (the anonymous visit counter behind /painel/).
"""

SITE = 'https://palomaliz.com.br'

# Google Search Console "HTML tag" verification: paste only the content="..." value here, then run build.py.
# It goes on the home page. Leave it there afterwards: Google re-checks it from time to time.
GOOGLE_SITE_VERIFICATION = 'ssgjNOJ1FwO0EmdgzxNzfjnJ1wAmamsLbL8DUHdiqLk'

PAGES = [
    # ---------- portfolio ----------
    dict(path='/', file='index.html', lang='en_US', slug='home',
         title='Paloma Liz · XR Developer, Game Developer & Parkour Athlete',
         og_title='Paloma Liz',
         desc='Paloma Liz: XR and game developer, Mechatronics Engineering student at Poli USP and parkour athlete '
              'on the Brazilian National Team. Projects, games and free web apps.',
         card=dict(kind='notebook', title='Paloma Liz', text='XR developer, game developer and parkour athlete',
                   photos=['static/media/latex/card.png', 'static/media/loaftower/card.png', 'static/media/parkour/spl5-flip.jpg'])),
    dict(path='/customprojects/parkour/', file='customprojects/parkour/index.html', lang='en_US', slug='parkour',
         title='Parkour · Competitions and Results · Paloma Liz',
         og_title='Parkour · Paloma Liz',
         desc='Paloma Liz has practiced parkour since 2017 and competes for the Brazilian National Team: '
              '11th at the SPL5 World Championships 2026, plus South American and Brazilian medals.',
         card=dict(kind='notebook', title='Parkour', text='Brazilian National Team · 11th in the world at SPL5 2026',
                   photos=['static/media/parkour/spl5-flip.jpg'])),
    dict(path='/customprojects/remotedesktop/', file='customprojects/remotedesktop/index.html', lang='en_US', slug='remotedesktop',
         title='Remote Desktop · Control your Windows PC from any browser',
         desc='A small, self-hosted remote desktop for Windows: a tiny Python program runs on the PC and you control it '
              'from any browser on your home network. Free download, MIT license.',
         card=dict(kind='notebook', title='Remote Desktop', text='Control your PC from any browser. Free download.',
                   photos=['static/media/remotedesktop/card.png'])),
    dict(path='/trips/', file='trips/index.html', lang='en_US', slug='trips',
         title='Trips of the Year · Paloma Liz',
         desc="Paloma Liz's trips of the year on a satellite globe: press play and a little plane flies the route, "
              'with the cities, countries and kilometres flown.',
         card=dict(kind='notebook', title='Trips of the Year', text='One globe, one year, one little plane',
                   photos=['static/media/trips/card.png'])),
    dict(path='/trips/competitions/', file='trips/competitions/index.html', lang='en_US', slug='competitions',
         title='Competitions of the Year · Paloma Liz',
         desc="A map of Paloma Liz's 2026 parkour season: every competition in order, with the cities and the results.",
         image='trips.jpg'),
    dict(path='/customprojects/airesearch/', file='customprojects/airesearch/index.html', lang='en_US', slug='airesearch',
         title='AI Research · Paloma Liz',
         desc='What happens when Paloma Liz uses AI on real projects: partnership search, faceless YouTube, work, '
              'side income, this website, an assistant and big projects.',
         card=dict(kind='notebook', title='AI Research', text='What happens when AI meets real projects',
                   photos=['static/media/airesearch/card.png'])),
    dict(path='/customprojects/ren/', file='customprojects/ren/index.html', lang='en_US', slug='ren',
         title='Ren · My AI assistant on WhatsApp · Paloma Liz',
         desc='Ren is my AI assistant on WhatsApp: type /ren in any chat. Built with Claude, Gemini and Baileys, '
              'running 24/7 on a free Oracle Cloud server.',
         card=dict(kind='notebook', title='Ren', text='My AI assistant on WhatsApp: type /ren in any chat',
                   photos=['static/media/ren/card.png'])),
    dict(path='/customprojects/steamgame/', file='customprojects/steamgame/index.html', lang='en_US', slug='steamgame',
         title='My Upcoming Game · Paloma Liz',
         desc='A sneak peek at the Steam game Paloma Liz is building: meet the main character and see the first steps '
              'of development.',
         card=dict(kind='notebook', title='My Upcoming Game', text='A sneak peek at my work-in-progress Steam game',
                   photos=['static/media/steamgame/main-char.png'])),
    dict(path='/customprojects/theisland/', file='customprojects/theisland/index.html', lang='en_US', slug='theisland',
         title='The Island · A VR game made in Unity · Paloma Liz',
         desc='A 3D VR game Paloma Liz built in Unity for a college class, shown at the "USP 90 Anos" exhibition. '
              'It led to the IEEE VR 2024 3DUI contest and a VR internship.',
         card=dict(kind='notebook', title='The Island', text='A VR game made in Unity, shown at "USP 90 Anos"',
                   photos=['static/media/theisland/island2.png'])),
    dict(path='/customprojects/thiswebsite/', file='customprojects/thiswebsite/index.html', lang='en_US', slug='thiswebsite',
         title='This Website · How palomaliz.com.br is made',
         desc='How this portfolio is made: plain HTML, CSS and JavaScript with a hand-drawn notebook look, '
              'light and dark themes, and free hosting on Cloudflare.',
         card=dict(kind='notebook', title='This Website', text='How this hand-drawn notebook site is made',
                   photos=['static/media/website/card.png'])),
    dict(path='/customprojects/treasureisland/', file='customprojects/treasureisland/index.html', lang='en_US', slug='treasureisland',
         title='Treasure Island · A cozy 2D riddle game · Paloma Liz',
         desc="Paloma Liz's first 2D game: a short, cozy adventure full of riddles, with hand-made animations. "
              'Play it free on itch.io.',
         card=dict(kind='notebook', title='Treasure Island', text='A short, cozy 2D game full of riddles',
                   photos=['static/media/treasureisland/1.png'])),
    dict(path='/mediakit/', file='mediakit/index.html', lang='pt_BR', slug='mediakit',
         title='Media Kit 2027 · Paloma Liz',
         desc='Media kit de Paloma Liz, atleta de parkour da Seleção Brasileira e 11ª no mundo (SPL5 2026). '
              'Audiência, conteúdo, conquistas e contato para parcerias.',
         og_desc='Atleta de parkour da Seleção Brasileira · 11ª no mundo · 80,6 mil views em 30 dias.',
         card=dict(kind='mediakit', photos=['static/media/parkour/spl5-flip.jpg'])),

    # ---------- apps (public landing pages) ----------
    dict(path='/latex/', file='latex/index.html', lang='en_US', slug='latex',
         title='LaTeX Notebook · Free online LaTeX editor with live PDF',
         desc='LaTeX Notebook: write LaTeX in your browser, see the PDF next to it, and edit together in real time. '
              'Free, no account.',
         card=dict(kind='notebook', title='LaTeX Notebook', text='Write LaTeX, see the PDF live, edit together. Free, no account.',
                   photos=['static/media/latex/card.png'])),
    dict(path='/mycommute/', file='mycommute/index.html', lang='pt_BR', slug='mycommute',
         title='MyCommute · Rotas de ônibus, metrô e trem em São Paulo',
         desc='Planeje sua viagem na Grande São Paulo: ônibus, metrô, trem e linhas intermunicipais, com horários por '
              'parada. Grátis, no navegador ou instalado no celular.',
         card=dict(kind='notebook', title='MyCommute', text='Ônibus, metrô e trem em São Paulo, de porta a porta',
                   photos=['static/media/mycommute/card.png'])),
    dict(path='/karaoke/', file='karaoke/index.html', lang='en_US', slug='karaoke',
         title='Karaoke Night · A free karaoke party with phones and a TV',
         desc='Start a free karaoke party in your browser: guests scan a QR code and queue songs from their phones, '
              'and the TV plays them. No app to install.',
         card=dict(kind='notebook', title='Karaoke Night', text='Phones pick the songs, the TV plays them, everybody sings',
                   photos=['static/media/karaoke/card.png'])),
    dict(path='/loaf_tower/', file='loaf_tower/index.html', lang='en_US', slug='loaf_tower',
         title='Loaf Tower · 4 cozy cat games in your browser',
         desc='Four cozy cat games in one notebook: stack the cats, connect them with yarn, merge them into bigger cats, '
              'match cat tiles. Free, in your browser. By Paloma Liz.',
         og_desc='Stack, connect, merge and match hand-drawn cats. 4 free games, 47 cats to collect.',
         card=dict(kind='copy', src='loaf_tower/cover.png')),
    dict(path='/jiujitsu/', file='jiujitsu/index.html', lang='en_US', slug='jiujitsu',
         title='Chacrinha Jiu-Jitsu · Leaderboard for casual rolls',
         desc='Chacrinha Jiu-Jitsu: log your casual rolls and climb the leaderboard. Points depend on belts, '
              'so upsets pay big.',
         card=dict(kind='notebook', title='Chacrinha Jiu-Jitsu', text='Casual rolls. Serious bragging rights.',
                   photos=['static/media/jiujitsu/card.png'])),

    # ---------- not indexed (prototype, app screens, private) ----------
    dict(path='/incremental/', file='incremental/index.html', lang='pt_BR', slug='incremental', index=False,
         title='Floating Foundry',
         desc='Floating Foundry: um incremental de automação numa ilha flutuante. Colete, construa esteiras e máquinas '
              'e expanda sua ilha no céu.',
         og_desc='Incremental de automação numa ilha flutuante: protótipo jogável no navegador.',
         card=dict(kind='notebook', title='Floating Foundry', text='Um incremental de automação numa ilha no céu', photos=[])),
    dict(path='/latex/edit/', file='latex/edit/index.html', lang='en_US', index=False, title='LaTeX Notebook',
         og_title='LaTeX Notebook', desc='Open this LaTeX project in your browser: live PDF, edit together in real time.',
         image='latex.jpg'),
    dict(path='/karaoke/sing/', file='karaoke/sing/index.html', lang='en_US', index=False, title='Karaoke',
         og_title='Karaoke Night · Join the party', desc='Join the karaoke party: pick songs on your phone, the TV plays them.',
         image='karaoke.jpg'),
    dict(path='/karaoke/jukebox/', file='karaoke/jukebox/index.html', lang='en_US', index=False, title='Karaoke Jukebox',
         og_title='Karaoke Night · Jukebox', desc='The karaoke jukebox screen: the song queue and the QR code to join.',
         image='karaoke.jpg'),
    dict(path='/karaoke/control/', file='karaoke/control/index.html', lang='en_US', index=False, title='Karaoke DJ',
         og_title='Karaoke Night · DJ control', desc='The DJ control panel of a karaoke party.', image='karaoke.jpg'),
    dict(path='/karaoke/player/', file='karaoke/player/index.html', lang='en_US', index=False, title='Karaoke Player',
         og_title='Karaoke Night · Player', desc='The karaoke player for the TV or projector.', image='karaoke.jpg'),
    dict(path='/karaoke/print/', file='karaoke/print/index.html', lang='en_US', index=False, title='Song Catalog',
         og_title='Karaoke Night · Song catalog', desc='Printable song catalog for the karaoke party.', image='karaoke.jpg'),
    dict(path='/mydrive/', file='mydrive/index.html', lang='pt_BR', index=False, title='MyDrive',
         og_title='MyDrive', desc='Nuvem privada da Paloma.', image='mydrive.jpg', nofollow=True, track=False,
         card_only=dict(slug='mydrive', kind='notebook', title='MyDrive', text='Private cloud',
                        photos=['static/media/mydrive/card.png'])),
    dict(path='/cookie', file='cookie.html', lang='en_US', index=False, title='Cookie',
         og_title='A cookie for you', desc='A little easter egg on palomaliz.com.br.', image='home.jpg'),
    dict(path='/privacidade/', file='privacidade/index.html', lang='pt_BR', index=False,
         title='Privacidade · Paloma Liz', og_title='Privacidade',
         desc='Como palomaliz.com.br conta as visitas: anônimo, sem IP, sem cookies de rastreamento, apagado em 90 dias.',
         image='home.jpg'),
]
