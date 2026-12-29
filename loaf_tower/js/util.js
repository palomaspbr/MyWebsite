/* Loaf Tower - shared helpers. Everything hangs off window.LT. */
(function () {
  'use strict';
  const LT = (window.LT = window.LT || {});

  // Logical design size (portrait). The canvas is scaled to fit the screen.
  LT.W = 720;
  LT.H = 1280;

  // Seeded RNG (mulberry32) so games and reels are reproducible.
  LT.rng = function (seed) {
    let a = (seed >>> 0) || 1;
    const f = function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (n) => Math.floor(f() * n);
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.range = (lo, hi) => lo + (hi - lo) * f();
    return f;
  };

  // Stateless hash noise in [-1, 1]; used for the hand-drawn line wobble.
  LT.hash = function (a, b, c) {
    let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (b | 0) ^ (h >>> 15), 0xc2b2ae35);
    h = Math.imul(h ^ (c | 0) ^ (h >>> 13), 0x27d4eb2f);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  };

  LT.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  LT.lerp = (a, b, t) => a + (b - a) * t;
  LT.ease = {
    outBack(t) {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  };

  LT.FONT_TITLE = "'Caveat Brush', 'Comic Sans MS', cursive";
  LT.FONT_TEXT = "'Patrick Hand', 'Comic Sans MS', cursive";

  // UI strings. Cat names are shared between languages on purpose.
  LT.I18N = {
    en: {
      tagline: 'stack the cats. don’t let them fall.',
      play: 'Play', again: 'Again', menu: 'Main menu', catdex: 'Catdex', share: 'Share',
      clip: 'Save the collapse', clipMaking: 'Making your clip…',
      settings: 'Settings', language: 'Language', music: 'Music', sfx: 'Sound effects', haptics: 'Vibration', darkMode: 'Dark mode', on: 'on', off: 'off',
      clipReady: 'Your clip is ready!', download: 'Download', shareClip: 'Share clip', close: 'Close',
      clipUnsupported: 'This browser can’t record clips. Try Chrome.',
      best: 'best', cats: 'cats', cat: 'cat', next: 'next', cm: 'cm',
      over: 'Tower down!', newRecord: 'NEW RECORD!',
      towerOf: (n) => `Tower of ${n} ${n === 1 ? 'cat' : 'cats'}`,
      destroyedBy: (name) => `Destroyed by: ${name}`,
      fell: (name) => `${name} fell!`, fellFree: (name) => `${name} fell (same tumble, free)`,
      collapse: 'COLLAPSE!', newCat: 'NEW CAT!', locked: '???',
      newCats: (n) => `${n} NEW CATS! See the Catdex`, newCatsWord: 'NEW CATS!',
      tapToDrop: 'tap to drop',
      shareText: (n, cm) => `I stacked ${n} cats (${cm} cm) in Loaf Tower 🐱 Can you beat it?`,
      copied: 'Link copied!',
      modeTower: 'Loaf Tower', modeYarn: 'Yarn Lines', modeMerge: 'Purr Merge',
      hintYarn: 'drag from each cat to its yarn ball', hintMerge: 'aim, release • same cats merge',
      level: 'Level', pairs: 'pairs', hint: 'hint', restart: 'restart', nextLevel: 'Next level', retry: 'Retry',
      solved: 'Purrfect!', fillAll: 'fill every square!', solvedLine: (n) => `Level ${n} solved`,
      movesLine: (m, h) => `${m} moves` + (h ? ` · ${h} ${h === 1 ? 'hint' : 'hints'}` : ' · no hints!'),
      boxFull: 'Box full!', scoreLine: (s) => `Score ${s}`, biggest: (n) => `Biggest cat: ${n}`,
      tooFull: 'too full!', combo: 'combo', cosmic: 'COSMIC!',
      yarnShare: (n) => `I solved level ${n} of Yarn Lines 🧶🐱 Can you?`,
      androidBtn: 'Get the Android app', androidUpdate: 'App update available!', androidTitle: 'Android app',
      androidLine1: 'All 6 games, offline, anywhere. Log in with the same account to keep your records and Catdex in sync with the website.',
      androidLine2: 'After the download, open the file. Android may ask you to allow installing apps from your browser.',
      androidUpdLine: (v) => `Version ${v} is out. Download it and install it over this one: your records stay.`,
      androidGet: (mb) => `Download (${mb} MB)`,
      modeBlocks: 'Cat Blocks', subBlocks: 'fill lines, clear lines', hintBlocks: 'drag a piece to the board', score: 'score',
      noRoom: 'No room left!', linesLine: (n) => `${n} ${n === 1 ? 'line' : 'lines'} cleared`, linesWord: (n) => `${n} lines!`, boardClean: 'All clear! +200',
      tutBlocks1: 'Drag the cat pieces from the tray to the board.', tutBlocks2: 'Fill a whole row or column to clear it. Several at once, or in a row, give more points.', tutBlocks3: 'You get new pieces after placing all three. The game ends when none fits.',
      blocksShare: (s) => `I scored ${s} in Cat Blocks 🐱 Can you beat it?`,
      modeNaps: 'Cat Naps', hintNaps: 'tap for X • double tap for a cat • drag for many X',
      napsWhy: (() => { // why a hint does what it does; kind: g = cushion, r = row, c = column
        const unit = (k, i) => (k === 'g' ? 'the outlined cushion' : `${k === 'r' ? 'row' : 'column'} ${i}`);
        const cap = (t) => t[0].toUpperCase() + t.slice(1);
        const lines = (k, a) => `${k === 'r' ? 'row' : 'column'}${a.length > 1 ? 's' : ''} ${a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' : ''}${a[a.length - 1]}`;
        return {
          only: (k, i) => cap(`${unit(k, i)} has only one free square left, so its cat naps there.`),
          starve: (k, i, m) => `A cat on ${m > 1 ? 'any of the new X squares' : 'the new X square'} would leave ${unit(k, i)} with no room.`,
          later: 'A cat on the new X square would leave another cat with no room a few steps later.',
          cushionsIn: (m, k, a) => (m === 1 ? `The outlined cushion's cat has to be in ${lines(k, a)}, so the rest of that ${k === 'r' ? 'row' : 'column'} is out.`
            : `The ${m} outlined cushions fill ${lines(k, a)}, so other cushions can't use those ${k === 'r' ? 'rows' : 'columns'}.`),
          linesIn: (k, a) => (a.length === 1 ? `All free squares in ${lines(k, a)} are on one cushion, so the rest of that cushion is out.`
            : `${cap(lines(k, a))} only have room on the same ${a.length} cushions, so the rest of those cushions is out.`),
          clash: 'This cat was touching another cat, or sharing its row, column or cushion.',
          wrongCat: (k, i) => `A cat there would leave ${unit(k, i)} with no room, so it moved out.`,
          wrongCatLater: "That cat was in the wrong spot: the others would run out of room later.",
          wrongX: "That X was a mistake: this square isn't ruled out.",
        };
      })(),
      napsShare: (n) => `I solved level ${n} of Cat Naps 😴🐱 Can you?`,
      napsCount: (k, n) => `${k} of ${n} cats napping`, napsNoHints: 'No hints left on this level. You can do it!',
      hintsLine: (h) => (h ? `${h} ${h === 1 ? 'hint' : 'hints'}` : 'no hints!'),
      tutNaps1: 'Put one napping cat on every colored cushion.',
      tutNaps2: 'Only one cat per row and per column, and cats never touch, not even at the corners.',
      tutNaps3: 'Tap a square for an X, double tap for a cat. Tap a cat or an X to erase it. Drag to mark many X.',
      mergeShare: (s, n) => `I scored ${s} in Purr Merge and made a ${n} 🐱 Beat that!`,
      undo: 'undo', levels: 'Levels', levelsSub: (n, t) => `${n} of ${t} solved`, levelLocked: (n) => `Solve level ${n} first`,
      boardSize: (s, a, b) => `${s}×${s} · levels ${a}–${b}`, rewardCat: 'unlocks a cat',
      lvlShort: (n) => `level ${n}`, subTower: 'how high can you stack?', subMerge: 'make the biggest cat',
      tapAgain: 'tap again to restart',
      modeMahjong: 'Meow Mahjong', modeMahjongShort: 'Mahjong', modeEasy: 'Free',
      hintMahjong: 'tap two matching free tiles', noMoves: 'No more moves!',
      easyDesc: 'tap tiles into the tray • 3 of a kind clear', mjDesc: 'classic rules: match pairs of free tiles',
      howTo: 'How to play', letsPlay: "Let's play!",
      tutTower1: 'Tap to drop the swinging cat.', tutTower2: 'Stack them as high as you can.', tutTower3: '3 fish = 3 lives. Each collapse costs one.',
      tutYarn1: 'Drag from each cat to the yarn ball of its color.', tutYarn2: "Lines can't cross each other.", tutYarn3: 'Fill every square to solve the level.',
      tutMerge1: 'Aim and let go to drop a cat into the box.', tutMerge2: 'Two of the same cat merge into a bigger one.', tutMerge3: 'You only lose if a whole cat ends up above the red line.',
      tutTiles1: 'Tap a tile with nothing on top of it.', tutTiles2: 'It goes to the tray: 3 of a kind vanish.', tutTiles3: 'Clear the board. 7 tiles in the tray and you lose!',
      tutMj1: 'Tap two identical tiles to remove them.', tutMj2: 'A tile is free when nothing is on top and its left or right side is open.', tutMj3: 'Stuck? Use hint or shuffle. Clear the board to win!',
      logIn: 'Log in', signUp: 'Sign up', logOut: 'Log out', setPassword: 'Set password', changePassword: 'Change password', changeName: 'Change name', cancel: 'Cancel',
      passwordPh: 'password', currentPassPh: 'current password', newPassPh: 'new password (6+ characters)',
      loggedInAs: (n) => `Logged in as ${n}.`, loggedIn: (n) => `Welcome back, ${n}!`, loggedOut: 'Logged out.',
      setPassHint: 'Set a password to log in on other devices.', loginHint: 'Log in or sign up (name + password) to join the leaderboard.', legacyHint: (n) => `Create a password to keep the name ${n} on the leaderboard.`, signedUp: (n) => `Welcome, ${n}!`, hasAccount: 'Log out first.', needAccount: 'Sign up first.',
      wrongLogin: 'Wrong name or password.', wrongPassword: 'Wrong current password.', noPassword: 'That profile has no password yet.',
      loginLocked: 'Too many tries. Wait a few minutes.', passShort: 'Use 6 to 64 characters.', needName: 'Choose a name first.', passSaved: 'Password saved!',
      leaderboard: 'Leaderboard', saveName: 'Save', hideMe: 'Hide me', namePlaceholder: 'your name', loading: 'loading…',
      boardTab: { tower: 'Tower', yarn: 'Yarn', merge: 'Merge', tiles: 'Match', mahjong: 'Mahjong', naps: 'Naps', blocks: 'Blocks' },
      boardPublic: (n) => `You're on the leaderboard as ${n}.`,
      boardPrivate: 'Without an account your scores stay private.',
      boardOffline: "Can't reach the leaderboard right now.", boardEmpty: 'No names here yet. Be the first!',
      boardMe: (s, rank) => (rank ? `Your best: ${s} · #${rank}` : `Your best: ${s} (private)`), boardNoScore: 'No score here yet.',
      levelsSolved: (n) => `${n} ${n === 1 ? 'level' : 'levels'}`,
      nameTaken: 'That name is taken. Try another one.', nameSaved: 'Name saved!', nameHidden: "You're private now.",
      nameShort: 'Use 2 to 16 letters or numbers.', nameLong: 'That name is too long (16 max).',
      supernova: 'SUPERNOVA!',
      modeTiles: 'Meow Match', hintTiles: 'tap tiles • 3 of a kind clear', shuffle: 'shuffle', auto: 'auto-finish',
      layersGroup: (n, a, b) => `${n} layers · levels ${a}–${b}`,
      trayFull: 'Tray full!', tryAgain: 'Try again', tilesLeft: (n) => `${n} ${n === 1 ? 'tile' : 'tiles'} left`,
      clearedLine: (n) => `Level ${n} cleared`, tilesLine: (u, s) => (u + s ? `${u} undo · ${s} shuffle` : 'no undo, no shuffle!'),
      tileStuck: (n) => `Level ${n} of Meow Match is beating me. Can you clear it?`,
      tileShare: (n) => `I cleared level ${n} of Meow Match 🐱 Can you?`,
      bubbles: { squish: ['oof', 'mrrp', 'hmph', 'heavy…', 'get off', 'mlem'], worry: ['!!', 'uh oh', '?!'] },
    },
    pt: {
      tagline: 'empilhe os gatos. não deixe cair.',
      play: 'Jogar', again: 'De novo', menu: 'Menu principal', catdex: 'Gatodéx', share: 'Compartilhar',
      clip: 'Salvar o desabamento', clipMaking: 'Fazendo seu vídeo…',
      settings: 'Configurações', language: 'Idioma', music: 'Música', sfx: 'Efeitos', haptics: 'Vibração', darkMode: 'Modo escuro', on: 'sim', off: 'não',
      clipReady: 'Seu vídeo está pronto!', download: 'Baixar', shareClip: 'Compartilhar vídeo', close: 'Fechar',
      clipUnsupported: 'Este navegador não grava vídeos. Tente o Chrome.',
      best: 'recorde', cats: 'gatos', cat: 'gato', next: 'próximo', cm: 'cm',
      over: 'Desabou!', newRecord: 'NOVO RECORDE!',
      towerOf: (n) => `Torre de ${n} ${n === 1 ? 'gato' : 'gatos'}`,
      destroyedBy: (name) => `Culpa do(a): ${name}`,
      fell: (name) => `${name} caiu!`, fellFree: (name) => `${name} caiu (mesmo tombo, grátis)`,
      collapse: 'DESABOU!', newCat: 'GATO NOVO!', locked: '???',
      newCats: (n) => `${n} GATOS NOVOS! Veja a Gatodéx`, newCatsWord: 'GATOS NOVOS!',
      tapToDrop: 'toque para soltar',
      shareText: (n, cm) => `Empilhei ${n} gatos (${cm} cm) no Loaf Tower 🐱 Duvido você bater!`,
      copied: 'Link copiado!',
      modeTower: 'Torre de Gatos', modeYarn: 'Linhas de Lã', modeMerge: 'Junta Gato',
      hintYarn: 'arraste de cada gato até seu novelo', hintMerge: 'mire e solte • gatos iguais se juntam',
      level: 'Nível', pairs: 'pares', hint: 'dica', restart: 'recomeçar', nextLevel: 'Próximo nível', retry: 'Repetir',
      solved: 'Perfeito!', fillAll: 'preencha todos os quadrados!', solvedLine: (n) => `Nível ${n} resolvido`,
      movesLine: (m, h) => `${m} jogadas` + (h ? ` · ${h} ${h === 1 ? 'dica' : 'dicas'}` : ' · sem dicas!'),
      boxFull: 'Caixa cheia!', scoreLine: (s) => `Pontos ${s}`, biggest: (n) => `Maior gato: ${n}`,
      tooFull: 'cheio demais!', combo: 'combo', cosmic: 'CÓSMICO!',
      yarnShare: (n) => `Resolvi o nível ${n} do Linhas de Lã 🧶🐱 Duvido você!`,
      androidBtn: 'Baixe o app para Android', androidUpdate: 'Nova versão do app!', androidTitle: 'App para Android',
      androidLine1: 'Os 6 jogos, offline, onde você estiver. Entre com a mesma conta para manter seus recordes e o Catdex sincronizados com o site.',
      androidLine2: 'Depois de baixar, abra o arquivo. O Android pode pedir para permitir instalar apps pelo navegador.',
      androidUpdLine: (v) => `Saiu a versão ${v}. Baixe e instale por cima desta: seus recordes continuam.`,
      androidGet: (mb) => `Baixar (${mb} MB)`,
      modeBlocks: 'Blocos de Gato', subBlocks: 'encha linhas e limpe', hintBlocks: 'arraste para o tabuleiro', score: 'pontos',
      noRoom: 'Acabou o espaço!', linesLine: (n) => `${n} ${n === 1 ? 'linha limpa' : 'linhas limpas'}`, linesWord: (n) => `${n} linhas!`, boardClean: 'Tudo limpo! +200',
      tutBlocks1: 'Arraste as peças de gato até o tabuleiro.', tutBlocks2: 'Encha uma linha ou coluna inteira para limpar. Várias de uma vez, ou em sequência, valem mais pontos.', tutBlocks3: 'Você ganha peças novas depois de usar as três. O jogo acaba quando nenhuma couber.',
      blocksShare: (s) => `Fiz ${s} pontos no Blocos de Gato 🐱 Duvido você!`,
      modeNaps: 'Soneca dos Gatos', hintNaps: 'toque: X • dois toques: gato • arraste: vários X',
      napsWhy: (() => {
        const unit = (k, i) => (k === 'g' ? 'almofada contornada' : `${k === 'r' ? 'linha' : 'coluna'} ${i}`);
        const lines = (k, a) => `${k === 'r' ? 'linha' : 'coluna'}${a.length > 1 ? 's' : ''} ${a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' : ''}${a[a.length - 1]}`;
        return {
          only: (k, i) => `A ${unit(k, i)} só tem um quadrado livre, então o gato dela cochila ali.`,
          starve: (k, i, m) => `Um gato ${m > 1 ? 'em qualquer um dos novos X' : 'no novo X'} deixaria a ${unit(k, i)} sem espaço.`,
          later: 'Um gato no novo X deixaria outro gato sem espaço alguns passos depois.',
          cushionsIn: (m, k, a) => (m === 1 ? `O gato da almofada contornada tem que ficar na ${lines(k, a)}, então o resto dessa ${k === 'r' ? 'linha' : 'coluna'} está fora.`
            : `As ${m} almofadas contornadas ocupam as ${lines(k, a)}, então as outras almofadas não podem usar essas ${k === 'r' ? 'linhas' : 'colunas'}.`),
          linesIn: (k, a) => (a.length === 1 ? `Os quadrados livres da ${lines(k, a)} estão todos na mesma almofada, então o resto dela está fora.`
            : `As ${lines(k, a)} só têm espaço nas mesmas ${a.length} almofadas, então o resto dessas almofadas está fora.`),
          clash: 'Este gato encostava em outro, ou dividia a linha, a coluna ou a almofada com ele.',
          wrongCat: (k, i) => `Um gato ali deixaria a ${unit(k, i)} sem espaço, então ele saiu.`,
          wrongCatLater: 'Esse gato estava no lugar errado: faltaria espaço para os outros depois.',
          wrongX: 'Esse X era um engano: este quadrado ainda é possível.',
        };
      })(),
      napsShare: (n) => `Resolvi o nível ${n} do Soneca dos Gatos 😴🐱 Duvido você!`,
      napsCount: (k, n) => `${k} de ${n} gatos cochilando`, napsNoHints: 'Acabaram as dicas deste nível. Você consegue!',
      hintsLine: (h) => (h ? `${h} ${h === 1 ? 'dica' : 'dicas'}` : 'sem dicas!'),
      tutNaps1: 'Coloque um gato cochilando em cada almofada colorida.',
      tutNaps2: 'Só um gato por linha e por coluna, e os gatos nunca se encostam, nem nos cantinhos.',
      tutNaps3: 'Toque num quadrado para pôr um X, dois toques para pôr um gato. Toque num gato ou num X para apagar. Arraste para marcar vários X.',
      mergeShare: (s, n) => `Fiz ${s} pontos no Junta Gato e criei um ${n} 🐱`,
      undo: 'desfazer', levels: 'Níveis', levelsSub: (n, t) => `${n} de ${t} resolvidos`, levelLocked: (n) => `Resolva o nível ${n} primeiro`,
      boardSize: (s, a, b) => `${s}×${s} · níveis ${a}–${b}`, rewardCat: 'libera um gato',
      lvlShort: (n) => `nível ${n}`, subTower: 'até onde você empilha?', subMerge: 'crie o maior gato',
      tapAgain: 'toque de novo para recomeçar',
      modeMahjong: 'Miau Mahjong', modeMahjongShort: 'Mahjong', modeEasy: 'Livre',
      hintMahjong: 'toque em duas peças livres iguais', noMoves: 'Sem jogadas!',
      easyDesc: 'toque nas peças • 3 iguais somem', mjDesc: 'regras clássicas: junte pares de peças livres',
      howTo: 'Como jogar', letsPlay: 'Bora jogar!',
      tutTower1: 'Toque para soltar o gato.', tutTower2: 'Empilhe o mais alto que puder.', tutTower3: '3 peixes = 3 vidas. Cada desabamento custa uma.',
      tutYarn1: 'Arraste de cada gato até o novelo da mesma cor.', tutYarn2: 'As linhas não podem se cruzar.', tutYarn3: 'Preencha todos os quadrados.',
      tutMerge1: 'Mire e solte para jogar um gato na caixa.', tutMerge2: 'Dois gatos iguais viram um maior.', tutMerge3: 'Você só perde se um gato inteiro ficar acima da linha vermelha.',
      tutTiles1: 'Toque numa peça sem nada em cima.', tutTiles2: 'Ela vai para a bandeja: 3 iguais somem.', tutTiles3: 'Limpe o tabuleiro. 7 peças na bandeja e você perde!',
      tutMj1: 'Toque em duas peças iguais para tirá-las.', tutMj2: 'Uma peça está livre se não tem nada em cima e o lado esquerdo ou direito está aberto.', tutMj3: 'Travou? Use dica ou embaralhar. Limpe o tabuleiro!',
      logIn: 'Entrar', signUp: 'Criar conta', logOut: 'Sair', setPassword: 'Criar senha', changePassword: 'Trocar senha', changeName: 'Trocar nome', cancel: 'Cancelar',
      passwordPh: 'senha', currentPassPh: 'senha atual', newPassPh: 'nova senha (6+ caracteres)',
      loggedInAs: (n) => `Você entrou como ${n}.`, loggedIn: (n) => `Bem-vindo de volta, ${n}!`, loggedOut: 'Você saiu.',
      setPassHint: 'Crie uma senha para entrar em outros aparelhos.', loginHint: 'Entre ou crie uma conta (nome + senha) para entrar no placar.', legacyHint: (n) => `Crie uma senha para manter o nome ${n} no placar.`, signedUp: (n) => `Bem-vindo, ${n}!`, hasAccount: 'Saia da conta primeiro.', needAccount: 'Crie uma conta primeiro.',
      wrongLogin: 'Nome ou senha errados.', wrongPassword: 'Senha atual errada.', noPassword: 'Esse perfil ainda não tem senha.',
      loginLocked: 'Muitas tentativas. Espere alguns minutos.', passShort: 'Use de 6 a 64 caracteres.', needName: 'Escolha um nome primeiro.', passSaved: 'Senha salva!',
      leaderboard: 'Placar', saveName: 'Salvar', hideMe: 'Me esconder', namePlaceholder: 'seu nome', loading: 'carregando…',
      boardTab: { tower: 'Torre', yarn: 'Lã', merge: 'Junta', tiles: 'Combina', mahjong: 'Mahjong', naps: 'Soneca', blocks: 'Blocos' },
      boardPublic: (n) => `Você está no placar como ${n}.`,
      boardPrivate: 'Sem conta, seus pontos ficam privados.',
      boardOffline: 'Não deu para abrir o placar agora.', boardEmpty: 'Ninguém aqui ainda. Seja o primeiro!',
      boardMe: (s, rank) => (rank ? `Seu recorde: ${s} · #${rank}` : `Seu recorde: ${s} (privado)`), boardNoScore: 'Sem pontos aqui ainda.',
      levelsSolved: (n) => `${n} ${n === 1 ? 'nível' : 'níveis'}`,
      nameTaken: 'Esse nome já existe. Tente outro.', nameSaved: 'Nome salvo!', nameHidden: 'Agora você está privado.',
      nameShort: 'Use de 2 a 16 letras ou números.', nameLong: 'Nome longo demais (máx. 16).',
      supernova: 'SUPERNOVA!',
      modeTiles: 'Combina Miau', hintTiles: 'toque nas peças • 3 iguais somem', shuffle: 'embaralhar', auto: 'completar',
      layersGroup: (n, a, b) => `${n} camadas · níveis ${a}–${b}`,
      trayFull: 'Bandeja cheia!', tryAgain: 'Tentar de novo', tilesLeft: (n) => `${n} ${n === 1 ? 'peça restante' : 'peças restantes'}`,
      clearedLine: (n) => `Nível ${n} concluído`, tilesLine: (u, s) => (u + s ? `${u} desfazer · ${s} embaralhar` : 'sem desfazer nem embaralhar!'),
      tileStuck: (n) => `O nível ${n} do Combina Miau está me vencendo. Você consegue?`,
      tileShare: (n) => `Completei o nível ${n} do Combina Miau 🐱 Duvido você!`,
      bubbles: { squish: ['ai', 'mrrp', 'hmpf', 'pesado…', 'sai', 'mlem'], worry: ['!!', 'eita', '?!'] },
    },
  };
})();
