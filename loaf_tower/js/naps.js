/* Cat Naps: every coloured cushion gets exactly one napping cat. One cat per row, one per column,
   and cats never touch, not even diagonally. Pick a tool under the board (cat or X), then tap an empty
   square to put it there; tapping a cat or an X erases it. With the X tool, dragging marks many squares
   (a drag that starts on an X erases X's instead).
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
      this.hints = 0;
      this.banners = [];
      this.particles = [];
      this.popAt = new Float32Array(this.N).fill(-9); // when each square last changed (little bounce)
      this.flashAt = new Float32Array(this.N).fill(-9); // hint flashes
      this.drag = null;
      this.undoStack = [];
      this.cell = Math.floor(Math.min(640 / this.size, 112));
      this.boardW = this.cell * this.size;
      this.bx = 360 - this.boardW / 2;
      this.by = 610 - this.boardW / 2;
      const by2 = this.by + this.boardW;
      // tools (what a tap on an empty square puts there), then the actions row
      this.tool = 'cat';
      try { if (JSON.parse(localStorage.getItem('lt.napsTool')) === 'cross') this.tool = 'cross'; } catch (e) { /* ignore */ }
      this.buttons = [
        { id: 'tool-cat', x: 360 - 116, y: by2 + 78, w: 220, h: 84, tool: 'cat' },
        { id: 'tool-cross', x: 360 + 116, y: by2 + 78, w: 220, h: 84, tool: 'cross' },
        { id: 'undo', x: 146, y: by2 + 172, w: 196, h: 70 },
        { id: 'restart', x: 360, y: by2 + 172, w: 196, h: 70 },
        { id: 'hint', x: 574, y: by2 + 172, w: 196, h: 70 },
      ];
      // one cat look per cushion
      const pals = LT.Cats.COMMON_PALS;
      const R = LT.rng(this.level * 131 + 7);
      this.catPal = [...Array(this.size).keys()].map(() => pals[Math.floor(R() * pals.length)]);
      this.conflicts = new Set();
    }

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
            // empty square with the X tool paints X's; anything else does nothing (cats only change by tapping).
            d.mode = d.startMark === CROSS ? 'erase' : d.startMark === EMPTY && this.tool === 'cross' ? 'paint' : 'none';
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
    }
    tap(c, before) {
      const m = this.marks[c];
      this.marks[c] = m !== EMPTY ? EMPTY : this.tool === 'cat' ? CAT : CROSS; // a mark is erased, an empty square gets the tool
      this.popAt[c] = this.t;
      this.pushUndo(before);
      this.moves++;
      if (this.marks[c] === CAT) this.sfx('mrrp', { pitch: 1.15 + Math.random() * 0.2, vol: 0.28 });
      else this.sfx('tap', { pitch: this.marks[c] === CROSS ? 1.5 : 1.1, vol: 0.4 });
      this.afterChange(c);
    }
    afterChange(placed) {
      const prev = this.conflicts;
      this.conflicts = this.findConflicts();
      if (placed != null && this.conflicts.has(placed) && !prev.has(placed)) this.sfx('thud', { pitch: 1.6, vol: 0.25 });
      this.checkWin();
    }

    pushUndo(marks) {
      this.undoStack.push(marks.slice());
      if (this.undoStack.length > 300) this.undoStack.shift();
    }
    canUndo() { return this.undoStack.length > 0; }
    undo() {
      if (this.state !== 'play') return false;
      if (this.drag) { // undo during a swipe: put back what the swipe changed, keep the older history
        const d = this.drag;
        this.drag = null;
        if (d.changed) { this.marks = d.before; this.popAt.fill(this.t); this.conflicts = this.findConflicts(); this.sfx('tap', { pitch: 0.9 }); return true; }
      }
      if (!this.undoStack.length) return false;
      const prev = this.undoStack.pop();
      for (let i = 0; i < this.N; i++) if (prev[i] !== this.marks[i]) this.popAt[i] = this.t;
      this.marks = prev;
      this.conflicts = this.findConflicts();
      this.sfx('tap', { pitch: 0.9 });
      return true;
    }

    button(id) {
      this.drag = null;
      this.pressT = { id, t: this.t };
      if (id === 'tool-cat' || id === 'tool-cross') {
        this.tool = id === 'tool-cat' ? 'cat' : 'cross';
        try { localStorage.setItem('lt.napsTool', JSON.stringify(this.tool)); } catch (e) { /* ignore */ }
        this.sfx(this.tool === 'cat' ? 'mrrp' : 'tap', { pitch: this.tool === 'cat' ? 1.2 : 1.5, vol: 0.4 });
        return;
      }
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
      } else if (id === 'hint') {
        this.hint();
      }
    }
    // A hint fixes the first mistake it finds (a wrong cat, then a cross on a cat's square);
    // with no mistakes it shows one cat that belongs on the board.
    hint() {
      const n = this.size, sol = this.lv.sol, isSol = (i) => sol[Math.floor(i / n)] === i % n;
      const before = this.marks.slice();
      let target = -1;
      const wrongCat = this.cats().find((i) => !isSol(i));
      if (wrongCat != null) { this.marks[wrongCat] = EMPTY; target = wrongCat; }
      else {
        let crossed = -1;
        for (let r = 0; r < n && crossed < 0; r++) if (this.marks[r * n + sol[r]] === CROSS) crossed = r * n + sol[r];
        // place the cat of the smallest cushion still without one (usually the easiest to see)
        const sizes = new Array(n).fill(0);
        for (let i = 0; i < this.N; i++) sizes[this.region[i]]++;
        let best = -1;
        for (let r = 0; r < n; r++) {
          const i = r * n + sol[r];
          if (this.marks[i] === CAT) continue;
          if (best < 0 || sizes[this.region[i]] < sizes[this.region[best]]) best = i;
        }
        target = crossed >= 0 ? crossed : best;
        if (target < 0) return;
        this.marks[target] = CAT;
      }
      this.pushUndo(before);
      this.hints++;
      this.moves++;
      this.flashAt[target] = this.t;
      this.popAt[target] = this.t;
      this.sfx('sparkle', { vol: 0.5 });
      this.afterChange();
    }

    checkWin() {
      const cats = this.cats();
      if (cats.length !== this.size || this.conflicts.size) return;
      // every row, column and cushion has exactly one cat (N cats, no conflicts) -> solved
      this.state = 'won';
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

      // crosses and cats
      const catW = LT.Cats.TYPES.loaf.w;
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
          const sc = ((cell * 0.82) / catW) * pop;
          D.fixed(() => LT.Cats.drawCat(ctx, { type: 'loaf', pal: this.catPal[this.region[i] % this.catPal.length], seed: 40 + i, face, x: cx, y: cy + cell * 0.08 + bob, a: bad ? Math.sin(T * 14) * 0.05 : 0, scale: sc }, T, boil));
          if (!won && !bad) { // a little "z" drifting up from napping cats
            const zt = (T * 0.5 + (i % 7) * 0.37) % 1;
            ctx.save();
            ctx.globalAlpha = Math.sin(zt * Math.PI) * 0.7;
            D.text(ctx, 'z', cx + cell * 0.28 + zt * cell * 0.08, cy - cell * 0.22 - zt * cell * 0.22, { size: Math.max(14, cell * 0.2), seed: 900 + i, boil, color: '#6b4fd8' });
            ctx.restore();
          }
        }
      }

      // buttons
      for (const b of this.buttons) {
        if (b.tool) { this.drawTool(ctx, b, T, boil); continue; }
        const off = b.id === 'undo' && !this.canUndo();
        const pressed = this.pressT && this.pressT.id === b.id && this.t - this.pressT.t < 0.12;
        ctx.save();
        if (off) ctx.globalAlpha = 0.45;
        ctx.translate(pressed ? 2 : 0, pressed ? 3 : 0);
        const pts = D.roundRect(b.w, b.h, 16, 3).map((q) => [q[0] + b.x, q[1] + b.y]);
        D.shape(ctx, pts, { fill: b.id === 'hint' ? LT.PAL.btn : LT.PAL.card, seed: 950 + b.x, boil, lw: 3 });
        const label = L[b.id];
        const iw = 36, gap = 6;
        ctx.font = `32px ${LT.FONT_TITLE}`;
        const size = Math.min(32, (32 * (b.w - 26 - iw - gap)) / ctx.measureText(label).width);
        ctx.font = `${size}px ${LT.FONT_TITLE}`;
        const tw = ctx.measureText(label).width;
        const x0 = b.x - (iw + gap + tw) / 2;
        LT.Icons.draw(ctx, b.id === 'hint' ? 'bulb' : b.id, x0 + iw / 2, b.y + 1, iw, { boil });
        D.text(ctx, label, x0 + iw + gap, b.y + 2, { size, seed: 960 + b.x, boil, align: 'left' });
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

  // a tool button: the selected one is yellow and pressed in, the other one is plain
  NapsGame.prototype.drawTool = function (ctx, b, T, boil) {
    const on = this.tool === b.tool, L = this.L;
    ctx.save();
    ctx.translate(on ? 2 : 0, on ? 3 : 0);
    const pts = D.roundRect(b.w, b.h, 18, 3).map((q) => [q[0] + b.x, q[1] + b.y]);
    if (!on) D.fill(ctx, pts.map((q) => [q[0] + 3, q[1] + 4]), { fill: `rgba(${LT.PAL.inkRGB},0.85)`, seed: 970 + b.x, boil, amp: 1 });
    D.shape(ctx, pts, { fill: on ? LT.PAL.btn : LT.PAL.card, seed: 975 + b.x, boil, lw: on ? 4 : 3 });
    const label = b.tool === 'cat' ? L.napsToolCat : L.napsToolX;
    const iw = 58, gap = 10;
    ctx.font = `38px ${LT.FONT_TITLE}`;
    const tw = ctx.measureText(label).width;
    const x0 = b.x - (iw + gap + tw) / 2;
    const ink = on ? D.INK_DARK : undefined; // text on yellow stays dark in dark mode
    if (b.tool === 'cat') {
      D.fixed(() => LT.Cats.drawCat(ctx, { type: 'loaf', pal: 'orange', seed: 77, face: 'sleep', x: x0 + iw / 2, y: b.y + 4, a: 0, scale: iw / LT.Cats.TYPES.loaf.w }, T, boil));
    } else {
      const s = 15, cx = x0 + iw / 2, cy = b.y + 1;
      const col = on ? '#5c5248' : (LT.Theme.dark ? '#9aa3b5' : '#8a7f74');
      D.line(ctx, [[cx - s, cy - s], [cx + s, cy + s]], { seed: 981, boil, lw: 5, ink: col, passes: 1 });
      D.line(ctx, [[cx + s, cy - s], [cx - s, cy + s]], { seed: 982, boil, lw: 5, ink: col, passes: 1 });
    }
    D.text(ctx, label, x0 + iw + gap, b.y + 2, Object.assign({ size: 38, seed: 985 + b.x, boil, align: 'left' }, ink ? { color: ink } : {}));
    ctx.restore();
  };

  NapsGame.levelSpec = levelSpec;
  NapsGame.levelData = levelData;
  NapsGame.baseCount = baseCount;
  NapsGame.REWARDS = REWARDS;
  NapsGame.CUSHIONS = CUSHIONS;
  LT.NapsGame = NapsGame;
})();
