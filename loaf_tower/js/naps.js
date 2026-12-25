/* Cat Naps: every coloured cushion gets exactly one napping cat. One cat per row, one per column,
   and cats never touch, not even diagonally. Tap an empty square for an X, double tap for a
   cat; tapping a cat or an X erases it. Dragging marks many X's (a drag that starts on an X erases X's).
   Levels come from js/naps_levels.js (made by tools/naps/gen.mjs: one solution each, solvable by
   logic alone). Past the last one they repeat rotated / mirrored with shuffled colours. */
(function () {
  'use strict';
  const LT = window.LT;
  const D = LT.Doodle;
  const H = LT.hash;

  // cushion colours (light, dark theme): soft enough for the cats to stand out
  const CUSHIONS = [
    ['#ffc9c9', '#6b3438'], ['#ffd8a8', '#6b4523'], ['#ffec99', '#5f5420'], ['#c0eb75', '#3d5a1c'],
    ['#96f2d7', '#1f5747'], ['#a5d8ff', '#22476b'], ['#d0bfff', '#45366e'], ['#fcc2d7', '#6a2d48'],
    ['#dcd3c4', '#4f4a42'],
  ];
  // Cat Naps exclusives, unlocked when a level is solved
  const REWARDS = { 1: 'n1', 5: 'n2', 10: 'n3', 20: 'n4', 35: 'n5', 50: 'n6' };
  const EMPTY = 0, CROSS = 1, CAT = 2;
  const DOUBLE_TAP = 400; // ms between two taps on the same square
  const HINTS = 3; // per level. Used hints are remembered (restart, undo or leaving don't give them back) until it's solved
  const usedHints = {
    all() { try { const v = JSON.parse(localStorage.getItem('lt.napsHints')); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
    get(level) { const v = this.all()[level]; return Number.isInteger(v) && v > 0 ? Math.min(v, HINTS) : 0; },
    set(level, n) { const v = this.all(); if (n) v[level] = n; else delete v[level]; try { localStorage.setItem('lt.napsHints', JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
  };

  // Unfinished boards, one per level ("0120...": one digit per square), kept on this device only. Saved on every
  // change, so leaving the level or closing the app loses nothing; an empty or solved board is forgotten.
  const savedBoards = {
    all() { try { const v = JSON.parse(localStorage.getItem('lt.napsBoards')); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
    get(level, N) { const v = this.all()[level]; return typeof v === 'string' && v.length === N && /^[012]+$/.test(v) ? Uint8Array.from(v, Number) : null; },
    set(level, marks) {
      const v = this.all();
      if (marks && marks.some((m) => m !== EMPTY)) v[level] = marks.join(''); else delete v[level];
      try { localStorage.setItem('lt.napsBoards', JSON.stringify(v)); } catch (e) { /* storage blocked */ }
    },
  };

  function baseCount() { return (LT.NAPS_LEVELS || []).length; }
  function levelSpec(n) {
    const L = LT.NAPS_LEVELS || [];
    const s = L[(Math.max(1, n) - 1) % L.length] || '';
    return { size: Math.round(Math.sqrt(s.split('|')[0].length)) };
  }
  // level n -> { N, region: Int8Array, sol: [col per row] }
  function levelData(n) {
    const L = LT.NAPS_LEVELS;
    const idx = (n - 1) % L.length, round = Math.floor((n - 1) / L.length);
    const [regs, sols] = L[idx].split('|');
    const N = sols.length;
    let region = Array.from(regs, (ch) => ch.charCodeAt(0) - 97);
    let sol = Array.from(sols, Number);
    if (round > 0) {
      // repeat rounds: one of 7 rotations / mirrors, and the colours shuffled
      const sym = 1 + ((round - 1) % 7);
      const map = (r, c) => {
        let [a, b] = [r, c];
        if (sym & 4) b = N - 1 - b;                      // mirror
        for (let k = 0; k < (sym & 3); k++) [a, b] = [b, N - 1 - a]; // rotate 90 degrees
        return [a, b];
      };
      const R = LT.rng(n * 7919 + 3);
      const perm = [...Array(N).keys()].sort(() => R() - 0.5);
      const nr = new Array(N * N), ns = new Array(N);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const [a, b] = map(r, c); nr[a * N + b] = perm[region[r * N + c]]; }
      sol.forEach((c, r) => { const [a, b] = map(r, c); ns[a] = b; });
      region = nr; sol = ns;
    }
    return { N, region: Int8Array.from(region), sol };
  }

  /* ---------- logic for hints ----------
     nextStep() finds the easiest deduction a person could make from the current marks (which must be right:
     hint() fixes mistakes first). Same techniques as tools/naps/engine.mjs, which proved every level solvable.
     Squares: 0 free, 1 out (crossed, or blocked by a cat), 2 cat. Returns
     { why, place | cross: [squares], outline: [squares], and what the sentence needs } or null. */
  function board(n, region) {
    const rows = [], cols = [], regs = [];
    for (let k = 0; k < n; k++) { rows.push([]); cols.push([]); regs.push([]); }
    for (let i = 0; i < n * n; i++) { rows[Math.floor(i / n)].push(i); cols[i % n].push(i); regs[region[i]].push(i); }
    const by = { g: regs, r: rows, c: cols };
    const units = [];
    for (const kind of ['g', 'r', 'c']) by[kind].forEach((cells, k) => units.push({ kind, k, cells })); // cushions first: easiest to see
    const idx = { g: (i) => region[i], r: (i) => Math.floor(i / n), c: (i) => i % n };
    return { n, region, by, units, idx };
  }
  function putCat(B, s, i) {
    const n = B.n, r = Math.floor(i / n), c = i % n;
    s[i] = 2;
    for (const j of [...B.by.r[r], ...B.by.c[c], ...B.by.g[B.region[i]]]) if (s[j] === 0) s[j] = 1;
    for (let a = Math.max(0, r - 1); a <= Math.min(n - 1, r + 1); a++) for (let b = Math.max(0, c - 1); b <= Math.min(n - 1, c + 1); b++) if (s[a * n + b] === 0) s[a * n + b] = 1;
  }
  const hasCat = (s, u) => u.cells.some((j) => s[j] === 2);
  const starved = (B, s) => B.units.find((u) => u.cells.every((j) => s[j] === 1)); // no cat and no room for one
  function lastSquare(B, s) {
    for (const u of B.units) {
      if (hasCat(s, u)) continue;
      const free = u.cells.filter((j) => s[j] === 0);
      if (free.length === 1) return { why: 'only', unit: u, place: free[0], outline: u.cells };
    }
    return null;
  }
  // k units whose free squares all lie inside k units of another kind: those are taken, clear their other squares
  function confined(B, s, k) {
    for (const [A, Z] of [['g', 'r'], ['g', 'c'], ['r', 'g'], ['c', 'g']]) {
      const open = B.units.filter((u) => u.kind === A && !hasCat(s, u));
      if (open.length <= k) continue;
      const into = open.map((u) => new Set(u.cells.filter((j) => s[j] === 0).map(B.idx[Z])));
      const pick = (start, acc, union) => {
        if (union.size > k) return null;
        if (acc.length === k) {
          if (union.size !== k) return null;
          const own = new Set(acc.map((x) => open[x].k));
          const cross = [];
          for (const z of union) for (const j of B.by[Z][z]) if (s[j] === 0 && !own.has(B.idx[A](j))) cross.push(j);
          if (!cross.length) return null;
          return { why: 'confined', from: A, to: Z, units: acc.map((x) => open[x].k), into: [...union].sort((a, b) => a - b), cross, outline: acc.flatMap((x) => open[x].cells) };
        }
        for (let x = start; x < open.length; x++) {
          const hit = pick(x + 1, acc.concat(x), new Set([...union, ...into[x]]));
          if (hit) return hit;
        }
        return null;
      };
      const hit = pick(0, [], new Set());
      if (hit) return hit;
    }
    return null;
  }
  function nextStep(n, region, marks) {
    const B = board(n, region);
    const s = Uint8Array.from(marks, (m) => (m === CROSS ? 1 : 0));
    marks.forEach((m, i) => { if (m === CAT) putCat(B, s, i); });
    const easy = lastSquare(B, s) || confined(B, s, 1);
    if (easy) return easy;
    // a cat on these squares would leave some row / column / cushion with no room (take the one that rules out most)
    const victims = new Map();
    for (let i = 0; i < n * n; i++) {
      if (s[i] !== 0) continue;
      const t = s.slice();
      putCat(B, t, i);
      const u = starved(B, t);
      if (u) victims.set(u, (victims.get(u) || []).concat(i));
    }
    let best = null;
    for (const [u, cross] of victims) if (!best || cross.length > best.cross.length) best = { why: 'starve', unit: u, cross, outline: u.cells };
    if (best) return best;
    for (let k = 2; k <= 4; k++) { const hit = confined(B, s, k); if (hit) return hit; }
    // last resort: follow a cat on this square a few steps until something runs out of room
    for (let i = 0; i < n * n; i++) {
      if (s[i] !== 0) continue;
      const t = s.slice();
      putCat(B, t, i);
      for (;;) {
        if (starved(B, t)) return { why: 'later', cross: [i], outline: [] };
        const st = lastSquare(B, t) || confined(B, t, 1) || confined(B, t, 2) || confined(B, t, 3) || confined(B, t, 4);
        if (!st) break;
        if (st.place != null) putCat(B, t, st.place); else for (const j of st.cross) t[j] = 1;
      }
    }
    return null;
  }
  // the row / column / cushion that a (wrong) cat on square i would leave with no room, or null
  function starvedBy(n, region, marks, i) {
    const B = board(n, region);
    const s = Uint8Array.from(marks, (m) => (m === CROSS ? 1 : 0));
    marks.forEach((m, j) => { if (m === CAT) putCat(B, s, j); });
    putCat(B, s, i);
    return starved(B, s) || null;
  }

  class NapsGame {
    constructor(o) {
      o = o || {};
      this.opts = o;
      this.lang = o.lang || 'en';
      this.dex = o.dex || new Set();
      this.onSfx = o.onSfx || null;
      this.onEvent = o.onEvent || null;
      this.level = o.level || 1;
      this.lv = levelData(this.level);
      this.size = this.lv.N;
      this.N = this.size * this.size;
      this.region = this.lv.region;
      this.marks = new Uint8Array(this.N);
      this.state = 'play';
      this.t = 0;
      this.frame = 0;
      this.moves = 0;
      this.hints = usedHints.get(this.level); // used so far on this level
      this.hintsMax = HINTS;
      this.banners = [];
      this.particles = [];
      this.popAt = new Float32Array(this.N).fill(-9); // when each square last changed (little bounce)
      this.flashAt = new Float32Array(this.N).fill(-9); // hint flashes
      this.drag = null;
      this.undoStack = [];
      this.cell = Math.floor(Math.min(672 / this.size, 112));
      this.boardW = this.cell * this.size;
      this.bx = 360 - this.boardW / 2;
      this.by = 640 - this.boardW / 2;
      const by2 = this.by + this.boardW;
      this.lastTap = null; // { c, at, was }: to recognise a double tap
      this.buttons = [
        { id: 'undo', x: 146, y: by2 + 86, w: 196, h: 80 },
        { id: 'restart', x: 360, y: by2 + 86, w: 196, h: 80 },
        { id: 'hint', x: 574, y: by2 + 86, w: 196, h: 80 },
      ];
      // one cat look per cushion, all different on the same board
      const looks = LT.Cats.NAP_LOOKS.slice();
      const R = LT.rng(this.level * 131 + 7);
      this.looks = [...Array(this.size).keys()].map(() => looks.splice(Math.floor(R() * looks.length), 1)[0]);
      this.conflicts = new Set();
      this.note = null; // the last hint's explanation: { text, outline: Set, cells: Set }, until the next change
      const saved = savedBoards.get(this.level, this.N); // continue where the player left off
      if (saved) {
        this.marks = saved;
        this.conflicts = this.findConflicts();
        if (this.cats().length === this.size && !this.conflicts.size) { this.marks = new Uint8Array(this.N); this.saveBoard(); } // already solved: start over
      }
    }
    saveBoard() { savedBoards.set(this.level, this.state === 'won' ? null : this.marks); }

    get L() { return LT.I18N[this.lang] || LT.I18N.en; }
    sfx(n, o) { if (this.onSfx) this.onSfx(n, o || {}); }
    emit(n, d) { if (this.onEvent) this.onEvent(n, d); }

    cellAt(x, y) {
      const cx = Math.floor((x - this.bx) / this.cell), cy = Math.floor((y - this.by) / this.cell);
      if (cx < 0 || cy < 0 || cx >= this.size || cy >= this.size) return -1;
      return cy * this.size + cx;
    }
    center(i) { return [this.bx + (i % this.size + 0.5) * this.cell, this.by + (Math.floor(i / this.size) + 0.5) * this.cell]; }
    cats() { const out = []; for (let i = 0; i < this.N; i++) if (this.marks[i] === CAT) out.push(i); return out; }

    // cats that break a rule: two in a row / column / cushion, or touching
    findConflicts() {
      const n = this.size, cats = this.cats(), bad = new Set();
      for (let a = 0; a < cats.length; a++) for (let b = a + 1; b < cats.length; b++) {
        const i = cats[a], j = cats[b];
        const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
        if (ri === rj || ci === cj || this.region[i] === this.region[j] || (Math.abs(ri - rj) <= 1 && Math.abs(ci - cj) <= 1)) { bad.add(i); bad.add(j); }
      }
      return bad;
    }

    /* ---------- input ---------- */
    pointer(type, x, y) {
      if (this.state !== 'play') return;
      y -= this.offY || 0;
      if (type === 'down') {
        for (const b of this.buttons) {
          if (Math.abs(x - b.x) < b.w / 2 + 6 && Math.abs(y - b.y) < b.h / 2 + 10) { this.button(b.id); return; }
        }
        const c = this.cellAt(x, y);
        if (c < 0) return;
        this.drag = { start: c, startMark: this.marks[c], mode: null, last: [x, y], before: this.marks.slice(), touched: new Set([c]) };
      } else if (type === 'move') {
        const d = this.drag;
        if (!d) return;
        const [x0, y0] = d.last;
        const steps = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (this.cell / 4)));
        for (let s = 1; s <= steps; s++) {
          const c = this.cellAt(x0 + ((x - x0) * s) / steps, y0 + ((y - y0) * s) / steps);
          if (c < 0 || (c === d.start && !d.mode)) continue;
          if (!d.mode) {
            // the finger left the first square: this is a swipe. Starting on an X erases X's; starting on an
            // empty square paints X's; starting on a cat does nothing (cats only change by tapping).
            d.mode = d.startMark === CROSS ? 'erase' : d.startMark === EMPTY ? 'paint' : 'none';
            this.lastTap = null;
            this.swipe(d, d.start);
          }
          this.swipe(d, c);
        }
        d.last = [x, y];
      } else if (type === 'up') {
        const d = this.drag;
        this.drag = null;
        if (!d) return;
        if (!d.mode) { if (this.cellAt(x, y) === d.start) this.tap(d.start, d.before); } // released elsewhere / cancelled: no tap
        else if (d.changed) { this.pushUndo(d.before); this.moves++; this.afterChange(); }
      }
    }
    swipe(d, c) {
      if (d.touched.has(c) && c !== d.start) return;
      d.touched.add(c);
      const m = this.marks[c];
      if (d.mode === 'paint' && m === EMPTY) { this.marks[c] = CROSS; this.popAt[c] = this.t; d.changed = true; this.sfx('tap', { pitch: 1.5 + Math.random() * 0.2, vol: 0.35 }); }
      else if (d.mode === 'erase' && m === CROSS) { this.marks[c] = EMPTY; this.popAt[c] = this.t; d.changed = true; this.sfx('tap', { pitch: 1.2, vol: 0.3 }); }
      if (this.marks[c] !== m) this.saveBoard(); // the player may leave before lifting the finger
    }
    // Tap: empty -> X, X or cat -> empty, at once (no waiting to see if a second tap comes). A quick second tap
    // on the same square turns it into a cat; both taps are one undo step.
    tap(c, before) {
      const m = this.marks[c], now = performance.now(), last = this.lastTap;
      if (last && last.c === c && now - last.at < DOUBLE_TAP) {
        this.lastTap = null;
        if (last.was === CAT) return; // double tap on a cat: the first tap already took it away
        this.marks[c] = CAT;
        this.note = null;
      } else {
        this.lastTap = { c, at: now, was: m };
        this.marks[c] = m === EMPTY ? CROSS : EMPTY;
        this.pushUndo(before);
        this.moves++;
      }
      this.popAt[c] = this.t;
      if (this.marks[c] === CAT) this.sfx('mrrp', { pitch: 1.15 + Math.random() * 0.2, vol: 0.28 });
      else this.sfx('tap', { pitch: this.marks[c] === CROSS ? 1.5 : 1.1, vol: 0.4 });
      this.afterChange(c);
    }
    afterChange(placed) {
      const prev = this.conflicts;
      this.conflicts = this.findConflicts();
      if (placed != null && this.conflicts.has(placed) && !prev.has(placed)) this.sfx('thud', { pitch: 1.6, vol: 0.25 });
      this.checkWin();
      this.saveBoard();
    }

    pushUndo(marks) {
      this.note = null; // the board is changing: an old explanation no longer fits
      this.undoStack.push(marks.slice());
      if (this.undoStack.length > 300) this.undoStack.shift();
    }
    canUndo() { return this.undoStack.length > 0; }
    undo() {
      if (this.state !== 'play') return false;
      this.note = null;
      this.lastTap = null;
      if (this.drag) { // undo during a swipe: put back what the swipe changed, keep the older history
        const d = this.drag;
        this.drag = null;
        if (d.changed) { this.marks = d.before; this.popAt.fill(this.t); this.conflicts = this.findConflicts(); this.saveBoard(); this.sfx('tap', { pitch: 0.9 }); return true; }
      }
      if (!this.undoStack.length) return false;
      const prev = this.undoStack.pop();
      for (let i = 0; i < this.N; i++) if (prev[i] !== this.marks[i]) this.popAt[i] = this.t;
      this.marks = prev;
      this.conflicts = this.findConflicts();
      this.saveBoard();
      this.sfx('tap', { pitch: 0.9 });
      return true;
    }

    button(id) {
      this.drag = null;
      this.pressT = { id, t: this.t };
      this.lastTap = null;
      if (id === 'undo') {
        if (!this.undo()) this.sfx('tap', { pitch: 0.7 });
        return;
      }
      this.sfx('tap');
      if (id === 'restart') {
        if (this.marks.every((m) => m === EMPTY)) return;
        this.pushUndo(this.marks);
        this.marks = new Uint8Array(this.N);
        this.popAt.fill(this.t);
        this.conflicts = new Set();
        this.saveBoard();
      } else if (id === 'hint') {
        this.hint();
      }
    }
    // A hint makes the next logical step and says why. Mistakes come first (a wrong cat, then an X on a cat's
    // square); after that it's the easiest deduction: a cat that has only one place left, or squares to cross out.
    hintsLeft() { return Math.max(0, this.hintsMax - this.hints); }
    hint() {
      if (!this.hintsLeft()) {
        this.note = { text: this.L.napsNoHints, outline: new Set(), cells: new Set() };
        this.sfx('thud', { pitch: 1.6, vol: 0.25 });
        return;
      }
      const n = this.size, sol = this.lv.sol, W = this.L.napsWhy, isSol = (i) => sol[Math.floor(i / n)] === i % n;
      const before = this.marks.slice();
      const wrong = this.cats().filter((i) => !isSol(i));
      const crossed = sol.map((c, r) => r * n + c).find((i) => this.marks[i] === CROSS);
      let text, cells, outline = [];
      if (wrong.length) {
        const i = wrong.find((j) => this.conflicts.has(j)) ?? wrong[0];
        cells = [i];
        this.marks[i] = EMPTY;
        if (this.conflicts.has(i)) text = W.clash;
        else {
          // judge it against the marks that are right
          const good = this.marks.map((m, j) => ((m === CAT && !isSol(j)) || (m === CROSS && isSol(j)) ? EMPTY : m));
          const u = starvedBy(n, this.region, good, i);
          text = u ? W.wrongCat(u.kind, u.k + 1) : W.wrongCatLater;
          if (u) outline = u.cells;
        }
      } else if (crossed != null) {
        cells = [crossed];
        this.marks[crossed] = EMPTY;
        text = W.wrongX;
      } else {
        const st = nextStep(n, this.region, this.marks);
        if (!st) return;
        outline = st.outline;
        if (st.place != null) { cells = [st.place]; this.marks[st.place] = CAT; } else { cells = st.cross; for (const i of cells) this.marks[i] = CROSS; }
        const one = (v) => v + 1;
        text = st.why === 'only' ? W.only(st.unit.kind, st.unit.k + 1)
          : st.why === 'starve' ? W.starve(st.unit.kind, st.unit.k + 1, cells.length)
          : st.why === 'later' ? W.later
          : st.from === 'g' ? W.cushionsIn(st.units.length, st.to, st.into.map(one)) : W.linesIn(st.from, st.units.map(one));
      }
      this.pushUndo(before);
      this.hints++;
      usedHints.set(this.level, this.hints);
      this.moves++;
      for (const i of cells) { this.flashAt[i] = this.t; this.popAt[i] = this.t; }
      this.sfx('sparkle', { vol: 0.5 });
      this.note = { text, outline: new Set(outline), cells: new Set(cells) };
      this.afterChange();
      if (this.state === 'won') this.note = null; // the "Purrfect!" banner takes over
    }

    checkWin() {
      const cats = this.cats();
      if (cats.length !== this.size || this.conflicts.size) return;
      // every row, column and cushion has exactly one cat (N cats, no conflicts) -> solved
      this.state = 'won';
      usedHints.set(this.level, 0); // playing it again starts with all the hints
      this.wonAt = this.t;
      this.drag = null;
      this.sfx('record');
      for (const i of cats) { const [x, y] = this.center(i); this.burst(x, y + (this.offY || 0) * 0, 8); }
      this.banners.push({ kind: 'word', text: this.L.solved, color: '#6b4fd8', t0: this.t, dur: 2.2 });
      const unlocked = [];
      for (const [lvl, type] of Object.entries(REWARDS)) {
        if (this.level >= +lvl && !this.dex.has(type)) { this.dex.add(type); unlocked.push(type); this.emit('dex', type); }
      }
      unlocked.slice(-2).reverse().forEach((type, i) => this.banners.push({ kind: 'unlock', type, pal: 'orange', isNew: true, t0: this.t + 0.5 + i * 1.9, dur: 2.0 }));
      this.unlocked = unlocked;
      this.overDelay = 1.6 + Math.min(2, unlocked.length) * 1.9;
    }

    burst(x, y, n) {
      const cols = ['#ffd43b', '#b197fc', '#ff8fab', '#74c0fc', '#8ce99a'];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5;
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 0, max: 0.6 + Math.random() * 0.6, color: cols[i % cols.length], rot: Math.random() * 6, size: 3 + Math.random() * 4 });
      }
    }

    step() {
      const dt = 1 / 60;
      this.t += dt;
      this.frame++;
      for (const p of this.particles) { p.life += dt; p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.rot += 0.2; }
      this.particles = this.particles.filter((p) => p.life < p.max);
      this.banners = this.banners.filter((b) => this.t - b.t0 < b.dur);
      if (this.state === 'won' && !this.sentWin && this.t - this.wonAt > this.overDelay) {
        this.sentWin = true;
        this.emit('won', { level: this.level, moves: this.moves, hints: this.hints, unlocked: this.unlocked || [] });
      }
    }

    /* ---------- drawing ---------- */
    draw(ctx, view) {
      const T = this.t, boil = Math.floor(T * 6) % 4;
      const viewH = view.viewH || LT.H;
      const L = this.L, n = this.size, cell = this.cell;
      const dark = LT.Theme.dark;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(view.scale, view.scale);
      LT.Render.drawPaper(ctx, 0, viewH);

      // HUD
      D.text(ctx, `${L.level} ${this.level}`, 92, 74, { size: 70, align: 'left', seed: 11, boil, stroke: LT.PAL.paper, strokeWidth: 10 });
      const placed = this.cats().length;
      D.text(ctx, L.napsCount(placed, n), 96, 128, { size: 32, font: LT.FONT_TEXT, align: 'left', seed: 12, boil, color: '#5c5248' });
      D.text(ctx, L.modeNaps, 690, 80, { size: 40, align: 'right', seed: 13, boil, color: '#6b4fd8' });
      this.offY = Math.max(0, (viewH - LT.H) * 0.45);
      ctx.save();
      ctx.translate(0, this.offY);

      // board card
      const pad = 14;
      const card = D.roundRect(this.boardW + pad * 2, this.boardW + pad * 2, 18, 4).map((p) => [p[0] + 360, p[1] + this.by + this.boardW / 2]);
      D.shape(ctx, card, { fill: LT.PAL.card, seed: 600, boil, lw: 3.4 });
      // cushions
      for (let i = 0; i < this.N; i++) {
        const [cx, cy] = this.center(i);
        ctx.fillStyle = CUSHIONS[this.region[i] % CUSHIONS.length][dark ? 1 : 0];
        ctx.fillRect(cx - cell / 2, cy - cell / 2, cell, cell);
        if (this.note && this.note.cells.has(i)) { ctx.fillStyle = dark ? 'rgba(177,151,252,0.45)' : 'rgba(255,255,255,0.6)'; ctx.fillRect(cx - cell / 2, cy - cell / 2, cell, cell); }
        const fl = T - this.flashAt[i];
        if (fl < 1.2) { ctx.fillStyle = `rgba(255,212,59,${0.55 * (1 - fl / 1.2)})`; ctx.fillRect(cx - cell / 2, cy - cell / 2, cell, cell); }
      }
      // thin grid inside cushions, thick wobbly ink between them
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${LT.PAL.inkRGB},${dark ? 0.16 : 0.18})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 1; k < n; k++) {
        const x = this.bx + k * cell, y = this.by + k * cell;
        ctx.moveTo(x, this.by); ctx.lineTo(x, this.by + this.boardW);
        ctx.moveTo(this.bx, y); ctx.lineTo(this.bx + this.boardW, y);
      }
      ctx.stroke();
      ctx.strokeStyle = D.INK;
      ctx.lineWidth = Math.max(3.5, cell * 0.06);
      ctx.beginPath();
      const j = (a, b) => H(a, b, boil) * 1.1;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const i = r * n + c, x = this.bx + c * cell, y = this.by + r * cell;
        if (c < n - 1 && this.region[i] !== this.region[i + 1]) { ctx.moveTo(x + cell + j(i, 1), y + j(i, 2)); ctx.lineTo(x + cell + j(i, 3), y + cell + j(i, 4)); }
        if (r < n - 1 && this.region[i] !== this.region[i + n]) { ctx.moveTo(x + j(i, 5), y + cell + j(i, 6)); ctx.lineTo(x + cell + j(i, 7), y + cell + j(i, 8)); }
      }
      ctx.stroke();
      // board outline
      const outline = D.roundRect(this.boardW, this.boardW, 6, 4).map((p) => [p[0] + 360, p[1] + this.by + this.boardW / 2]);
      D.outline(ctx, outline, { seed: 610, boil, lw: Math.max(3.5, cell * 0.06) });
      ctx.restore();

      if (this.note) this.drawNote(ctx, boil);

      // crosses and cats
      for (let i = 0; i < this.N; i++) {
        const m = this.marks[i];
        if (m === EMPTY) continue;
        const [cx, cy] = this.center(i);
        const age = T - this.popAt[i];
        const pop = age < 0.25 ? 1 + Math.sin((age / 0.25) * Math.PI) * 0.18 : 1;
        if (m === CROSS) {
          const s = cell * 0.17 * pop;
          D.line(ctx, [[cx - s, cy - s], [cx + s, cy + s]], { seed: 700 + i, boil, lw: Math.max(2.4, cell * 0.045), ink: dark ? '#9aa3b5' : '#8a7f74', passes: 1 });
          D.line(ctx, [[cx + s, cy - s], [cx - s, cy + s]], { seed: 800 + i, boil, lw: Math.max(2.4, cell * 0.045), ink: dark ? '#9aa3b5' : '#8a7f74', passes: 1 });
        } else {
          const bad = this.conflicts.has(i);
          if (bad) {
            ctx.fillStyle = dark ? 'rgba(255,107,107,0.35)' : 'rgba(224,49,49,0.22)';
            ctx.fillRect(cx - cell / 2 + 3, cy - cell / 2 + 3, cell - 6, cell - 6);
          }
          const won = this.state === 'won';
          const face = won ? 'happy' : bad ? 'worry' : 'sleep';
          const bob = won ? Math.sin(T * 9 + i) * cell * 0.04 : Math.sin(T * 1.6 + i) * cell * 0.012; // slow breathing
          const sc = (cell / 118) * pop; // the widest napper (102 + tail) fills its square, ears included
          D.fixed(() => LT.Cats.drawCat(ctx, { ...this.looks[this.region[i] % this.looks.length], seed: 40 + i, face, x: cx, y: cy + cell * 0.07 + bob, a: bad ? Math.sin(T * 14) * 0.05 : 0, scale: sc }, T, boil));
          if (!won && !bad) { // a little "z" drifting up from napping cats
            const zt = (T * 0.5 + (i % 7) * 0.37) % 1;
            ctx.save();
            ctx.globalAlpha = Math.sin(zt * Math.PI) * 0.7;
            D.text(ctx, 'z', cx + cell * 0.38 + zt * cell * 0.06, cy - cell * 0.3 - zt * cell * 0.2, { size: Math.max(14, cell * 0.2), seed: 900 + i, boil, color: '#6b4fd8' });
            ctx.restore();
          }
        }
      }

      // buttons
      for (const b of this.buttons) {
        const off = (b.id === 'undo' && !this.canUndo()) || (b.id === 'hint' && !this.hintsLeft());
        const pressed = this.pressT && this.pressT.id === b.id && this.t - this.pressT.t < 0.12;
        ctx.save();
        if (off) ctx.globalAlpha = 0.45;
        ctx.translate(pressed ? 2 : 0, pressed ? 3 : 0);
        const pts = D.roundRect(b.w, b.h, 16, 3).map((q) => [q[0] + b.x, q[1] + b.y]);
        D.shape(ctx, pts, { fill: b.id === 'hint' ? LT.PAL.btn : LT.PAL.card, seed: 950 + b.x, boil, lw: 3 });
        const label = L[b.id];
        const iw = 40, gap = 6;
        ctx.font = `34px ${LT.FONT_TITLE}`;
        const size = Math.min(34, (34 * (b.w - 26 - iw - gap)) / ctx.measureText(label).width);
        ctx.font = `${size}px ${LT.FONT_TITLE}`;
        const tw = ctx.measureText(label).width;
        const x0 = b.x - (iw + gap + tw) / 2;
        LT.Icons.draw(ctx, b.id === 'hint' ? 'bulb' : b.id, x0 + iw / 2, b.y + 1, iw, { boil });
        D.text(ctx, label, x0 + iw + gap, b.y + 2, { size, seed: 960 + b.x, boil, align: 'left' });
        if (b.id === 'hint' && Number.isFinite(this.hintsMax)) { // how many are left
          const bx = b.x + b.w / 2 - 12, by = b.y - b.h / 2 + 6;
          D.shape(ctx, D.ellipse(21, 21, 16, bx, by), { fill: LT.PAL.card, seed: 996, boil, lw: 3 });
          D.text(ctx, String(this.hintsLeft()), bx, by + 1, { size: 30, seed: 997, boil });
        }
        ctx.restore();
      }

      for (const pt of this.particles) {
        ctx.save();
        ctx.globalAlpha = 1 - pt.life / pt.max;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size, -1.6, pt.size * 2, 3.2);
        ctx.restore();
      }
      LT.Render.drawBanners(ctx, { banners: this.banners.map((b) => Object.assign({}, b, { k: (this.t - b.t0) / b.dur })).filter((b) => b.k >= 0), lang: this.lang }, T, boil, {});
      ctx.restore();
      ctx.restore();
    }
  }

  // the hint's explanation above the board, and a purple outline around the squares it talks about
  NapsGame.prototype.drawNote = function (ctx, boil) {
    const { text, outline } = this.note, n = this.size, cell = this.cell;
    if (outline.size) {
      const line = (w, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (const i of outline) {
          const r = Math.floor(i / n), c = i % n, x = this.bx + c * cell, y = this.by + r * cell;
          if (r === 0 || !outline.has(i - n)) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
          if (r === n - 1 || !outline.has(i + n)) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
          if (c === 0 || !outline.has(i - 1)) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
          if (c === n - 1 || !outline.has(i + 1)) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
        }
        ctx.stroke();
      };
      ctx.save();
      ctx.lineCap = 'round';
      line(Math.max(13, cell * 0.16), LT.PAL.card);
      line(Math.max(8, cell * 0.1), LT.Theme.dark ? '#b197fc' : '#6b4fd8');
      ctx.restore();
    }
    // wrap to at most 3 lines (smaller letters if it doesn't fit)
    let size = 34, lines;
    for (; ; size -= 2) {
      ctx.font = `${size}px ${LT.FONT_TEXT}`;
      lines = [''];
      for (const w of text.split(' ')) {
        const cur = lines[lines.length - 1], next = cur ? cur + ' ' + w : w;
        if (cur && ctx.measureText(next).width > 620) lines.push(w); else lines[lines.length - 1] = next;
      }
      if (lines.length <= 3 && lines.length * size <= 92 || size <= 22) break;
    }
    const h = lines.length * size + 22, cy = this.by - 14 - 8 - h / 2;
    D.shape(ctx, D.roundRect(664, h, 16, 3).map((q) => [q[0] + 360, q[1] + cy]), { fill: LT.PAL.card, seed: 990, boil, lw: 3 });
    lines.forEach((l, k) => D.text(ctx, l, 360, cy + (k - (lines.length - 1) / 2) * size + 1, { size, font: LT.FONT_TEXT, seed: 991 + k, boil }));
  };

  NapsGame.nextStep = nextStep;
  NapsGame.levelSpec = levelSpec;
  NapsGame.levelData = levelData;
  NapsGame.baseCount = baseCount;
  NapsGame.REWARDS = REWARDS;
  NapsGame.CUSHIONS = CUSHIONS;
  LT.NapsGame = NapsGame;
})();
