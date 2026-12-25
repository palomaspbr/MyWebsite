/* Cat Blocks: drag pieces made of little cats from the tray onto a 10 x 8 board. A full row or a full column
   curls up and disappears. Three new pieces come once all three are placed; the game ends when none fits. */
(function () {
  'use strict';
  const LT = window.LT;
  const D = LT.Doodle;

  const COLS = 10, ROWS = 8, N = COLS * ROWS;
  const CELL = 66, BX = 360 - (COLS * CELL) / 2, BY = 206;
  const TRAY_Y = 946, SLOTS = [134, 360, 586], SLOT_W = 214, SLOT_H = 236;
  const trayCell = (I) => Math.min(52, 196 / Math.max(I.w, I.h)); // small pieces are shown bigger
  const LIFT = 64; // gap in px between the finger and the bottom edge of the held piece, the same for every shape (a mouse holds its centre)
  const STICK = 0.18; // the landing spot only changes when another one is closer by this much (squares): no flicker
  const GRAB = 0.07, LAND = 0.11, GLIDE = 0.24; // seconds: growing into the hand, snapping into place, back to the tray
  const SNAP = 0.95; // how far (in squares) a piece may be from a free spot and still land there
  const COMBO_CAP = 8;
  const COMBO_GAP = 2; // placements without a clear that a combo survives

  // [weight, rows...]: every turn is its own entry, so pieces never need rotating
  const SHAPES = {
    dot: [5, '1'],
    h2: [6, '11'], v2: [6, '1', '1'], h3: [8, '111'], v3: [8, '1', '1', '1'],
    h4: [6, '1111'], v4: [6, '1', '1', '1', '1'], h5: [4, '11111'], v5: [4, '1', '1', '1', '1', '1'],
    sq2: [11, '11', '11'], sq3: [5, '111', '111', '111'], r32: [4, '111', '111'], r23: [4, '11', '11', '11'],
    c1: [4, '11', '10'], c2: [4, '11', '01'], c3: [4, '10', '11'], c4: [4, '01', '11'],
    l1: [2.5, '10', '10', '11'], l2: [2.5, '111', '100'], l3: [2.5, '11', '01', '01'], l4: [2.5, '001', '111'],
    j1: [2.5, '01', '01', '11'], j2: [2.5, '100', '111'], j3: [2.5, '11', '10', '10'], j4: [2.5, '111', '001'],
    t1: [2.5, '111', '010'], t2: [2.5, '01', '11', '01'], t3: [2.5, '010', '111'], t4: [2.5, '10', '11', '10'],
    s1: [2, '011', '110'], s2: [2, '10', '11', '01'], z1: [2, '110', '011'], z2: [2, '01', '11', '10'],
    b1: [1.5, '100', '100', '111'], b2: [1.5, '111', '100', '100'], b3: [1.5, '111', '001', '001'], b4: [1.5, '001', '001', '111'],
  };
  const IDS = Object.keys(SHAPES);
  const INFO = {};
  for (const id of IDS) {
    const rows = SHAPES[id].slice(1), cells = [];
    rows.forEach((s, r) => [...s].forEach((ch, c) => { if (ch === '1') cells.push([c, r]); }));
    INFO[id] = { w: rows[0].length, h: rows.length, cells };
  }
  const TOTAL = IDS.reduce((a, id) => a + SHAPES[id][0], 0);

  // fur [main, marking, pattern]: soft enough for the dark face, different enough side by side
  const FURS = [
    ['#ffa94d', '#e8730c', 'tabby'], ['#adb5bd', '#76808a', 'tabby'], ['#fff3d6', '#8d6a4f', 'mask'], ['#faa2c1', '#e64980', 'spot'],
    ['#b197fc', '#7950f2', 'tabby'], ['#74c0fc', '#1c7ed6', 'spot'], ['#8ce99a', '#37b24d', 'tabby'], ['#ffe066', '#f08c00', 'spot'],
  ];

  /* ---------- one cat square (drawn once per colour / face / boil / size, then reused) ---------- */
  function paintCat(ctx, fur, face, boil) {
    // 66 x 66 box around 0,0: head with ears, all inside the square
    const [main, mark, pat] = FURS[fur];
    const seed = 500 + fur * 17;
    D.fixed(() => {
      const head = [[-27, -10], [-27, -29], [-12, -20], [12, -20], [27, -29], [27, -10], [29, 8], [24, 24], [10, 29], [-10, 29], [-24, 24], [-29, 8]];
      const pts = D.subdiv(head, 3, true);
      D.shape(ctx, pts, { fill: main, seed, boil, lw: 3, amp: 0.6 }, () => {
        ctx.fillStyle = mark;
        ctx.strokeStyle = mark;
        ctx.lineCap = 'round';
        if (pat === 'tabby') {
          ctx.lineWidth = 4;
          ctx.beginPath();
          for (const x of [-8, 0, 8]) { ctx.moveTo(x, -22); ctx.lineTo(x * 0.9, x ? -12 : -9); }
          for (const s of [-1, 1]) { ctx.moveTo(s * 31, 8); ctx.lineTo(s * 24, 9); }
          ctx.stroke();
        } else if (pat === 'mask') {
          ctx.globalAlpha *= 0.85;
          ctx.beginPath(); ctx.ellipse(0, 9, 15, 13, 0, 0, Math.PI * 2); ctx.fill();
          for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 25, -25, 9, 9, 0, 0, Math.PI * 2); ctx.fill(); }
        } else {
          ctx.globalAlpha *= 0.55;
          ctx.beginPath(); ctx.ellipse(17, -13, 15, 13, 0.4, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(-20, 24, 12, 9, 0, 0, Math.PI * 2); ctx.fill();
        }
      });
      const ink = pat === 'mask' ? '#fffdf5' : D.INK; // nose and mouth sit on the dark mask
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = D.INK;
      ctx.fillStyle = D.INK;
      for (const s of [-1, 1]) {
        const x = s * 15, y = 1;
        ctx.beginPath();
        if (face === 'open') { ctx.ellipse(x, y, 3.6, 4.6, 0, 0, Math.PI * 2); ctx.fill(); }
        else if (face === 'happy') { ctx.moveTo(x - 5, y + 2); ctx.quadraticCurveTo(x, y - 6, x + 5, y + 2); ctx.stroke(); }
        else { ctx.moveTo(x - 5, y - 1); ctx.quadraticCurveTo(x, y + 5, x + 5, y - 1); ctx.stroke(); }
      }
      ctx.fillStyle = pat === 'mask' ? '#ffb3c6' : '#e8590c';
      ctx.beginPath(); ctx.moveTo(-3, 6); ctx.lineTo(3, 6); ctx.lineTo(0, 9.5); ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-6, 11); ctx.quadraticCurveTo(-3, 15, 0, 10.5); ctx.quadraticCurveTo(3, 15, 6, 11); ctx.stroke();
      ctx.fillStyle = 'rgba(255,120,150,0.4)';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 21, 11, 4.5, 3, 0, 0, Math.PI * 2); ctx.fill(); }
    });
  }
  const sprites = new Map();
  function drawCell(ctx, fur, face, boil, x, y, size, alpha, view) {
    const px = Math.max(8, Math.ceil(size * view * 1.1));
    const key = `${fur}|${face}|${boil}|${px}`;
    let cv = sprites.get(key);
    if (!cv) {
      if (sprites.size > 400) sprites.clear(); // window resized many times
      cv = document.createElement('canvas');
      cv.width = cv.height = px;
      const c = cv.getContext('2d');
      c.translate(px / 2, px / 2);
      c.scale(px / 72.6, px / 72.6);
      paintCat(c, fur, face, boil);
      sprites.set(key, cv);
    }
    const s = size * 1.1;
    if (alpha != null && alpha < 1) { ctx.save(); ctx.globalAlpha *= alpha; ctx.drawImage(cv, x - s / 2, y - s / 2, s, s); ctx.restore(); }
    else ctx.drawImage(cv, x - s / 2, y - s / 2, s, s);
  }

  /* ---------- rules on a plain grid (0 = empty, 1..8 = fur + 1) ---------- */
  function fits(grid, id, c, r) {
    const I = INFO[id];
    if (c < 0 || r < 0 || c + I.w > COLS || r + I.h > ROWS) return false;
    for (const [x, y] of I.cells) if (grid[(r + y) * COLS + c + x]) return false;
    return true;
  }
  function fitsSomewhere(grid, id) {
    const I = INFO[id];
    for (let r = 0; r + I.h <= ROWS; r++) for (let c = 0; c + I.w <= COLS; c++) if (fits(grid, id, c, r)) return true;
    return false;
  }
  function fullLines(grid) {
    const rows = [], cols = [];
    for (let r = 0; r < ROWS; r++) { let k = 0; while (k < COLS && grid[r * COLS + k]) k++; if (k === COLS) rows.push(r); }
    for (let c = 0; c < COLS; c++) { let k = 0; while (k < ROWS && grid[k * COLS + c]) k++; if (k === ROWS) cols.push(c); }
    return { rows, cols, n: rows.length + cols.length };
  }
  function put(grid, id, c, r, v) {
    const g = grid.slice();
    for (const [x, y] of INFO[id].cells) g[(r + y) * COLS + c + x] = v;
    return g;
  }
  function wipe(grid, lines) {
    for (const r of lines.rows) for (let c = 0; c < COLS; c++) grid[r * COLS + c] = 0;
    for (const c of lines.cols) for (let r = 0; r < ROWS; r++) grid[r * COLS + c] = 0;
    return grid;
  }
  // can all these pieces be placed, in some order? (gives up after a while: "no")
  function solvable(grid, ids, budget) {
    if (!ids.length) return true;
    const tried = new Set();
    for (let k = 0; k < ids.length; k++) {
      const id = ids[k], I = INFO[id];
      if (tried.has(id)) continue;
      tried.add(id);
      const rest = ids.filter((_, j) => j !== k);
      for (let r = 0; r + I.h <= ROWS; r++) for (let c = 0; c + I.w <= COLS; c++) {
        if (!fits(grid, id, c, r)) continue;
        if (--budget.n < 0) return false;
        const g = put(grid, id, c, r, 1);
        if (solvable(wipe(g, fullLines(g)), rest, budget)) return true;
      }
    }
    return false;
  }

  class BlocksGame {
    constructor(o) {
      o = o || {};
      this.lang = o.lang || 'en';
      this.onSfx = o.onSfx || null;
      this.onEvent = o.onEvent || null;
      this.best = o.best || 0;
      this.rng = LT.rng(o.seed == null ? (Math.random() * 1e9) | 0 : o.seed);
      this.grid = new Uint8Array(N);
      this.tray = [null, null, null]; // { id, fur }
      this.score = 0;
      this.shown = 0; // the score counts up to its new value
      this.lines = 0;
      this.placed = 0;
      this.trays = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.gap = 0;
      this.state = 'play';
      this.t = 0;
      this.frame = 0;
      this.drag = null; // { slot, x, y, lift, c, r, ok }
      this.back = []; // pieces gliding back to the tray
      this.popAt = new Float32Array(N).fill(-9);
      this.gone = []; // squares that are disappearing
      this.particles = [];
      this.floats = [];
      this.banners = [];
      this.trayT = 0;
      this.restartBtn = { x: 432, y: 84, r: 32 };
      if (o.save && BlocksGame.validSave(o.save)) this.restore(o.save); else { if (o.save) this.badSave = true; this.deal(); }
      this.checkOver();
    }

    get L() { return LT.I18N[this.lang] || LT.I18N.en; }
    sfx(n, o) { if (this.onSfx) this.onSfx(n, o || {}); }
    emit(n, d) { if (this.onEvent) this.onEvent(n, d); }

    /* ---------- pieces ---------- */
    pick() {
      let r = this.rng() * TOTAL;
      for (const id of IDS) if ((r -= SHAPES[id][0]) <= 0) return id;
      return 'dot';
    }
    // Three new pieces. Early on all three can always be placed (in the right order); later that is only promised
    // some of the time, but at least one always fits, so a deal by itself never ends the game.
    deal() {
      const promise = this.rng() < Math.max(0.35, 1 - this.trays * 0.012);
      let ids = null;
      for (let k = 0; k < 14 && !ids; k++) {
        const t = [this.pick(), this.pick(), this.pick()];
        if (new Set(t).size === 1) continue;
        if (promise ? solvable(this.grid, t, { n: 1500 }) : t.some((id) => fitsSomewhere(this.grid, id))) ids = t;
      }
      if (!ids) {
        ids = [this.pick(), this.pick(), this.pick()];
        if (!ids.some((id) => fitsSomewhere(this.grid, id))) {
          const can = IDS.filter((id) => fitsSomewhere(this.grid, id)); // never empty: no full board survives a clear
          ids[(this.rng() * 3) | 0] = can[(this.rng() * can.length) | 0] || 'dot';
        }
      }
      const furs = FURS.map((_, i) => i);
      this.tray = ids.map((id) => ({ id, fur: furs.splice((this.rng() * furs.length) | 0, 1)[0] }));
      this.trays++;
      this.trayT = this.t;
    }

    /* ---------- save / resume ---------- */
    serialize() {
      if (this.state !== 'play') return null;
      return {
        v: 1, grid: Array.from(this.grid).join(''), tray: this.tray.map((p) => (p ? [p.id, p.fur] : null)),
        score: this.score, lines: this.lines, placed: this.placed, trays: this.trays, combo: this.combo, maxCombo: this.maxCombo, gap: this.gap,
      };
    }
    restore(s) {
      this.grid = Uint8Array.from(s.grid, Number);
      this.tray = s.tray.map((p) => (p ? { id: p[0], fur: p[1] } : null));
      for (const k of ['score', 'lines', 'placed', 'trays', 'combo', 'maxCombo', 'gap']) this[k] = s[k];
      this.shown = this.score;
      this.trayT = -9;
    }

    /* ---------- input ---------- */
    slotAt(x, y) {
      if (Math.abs(y - TRAY_Y) > SLOT_H / 2 + 14) return -1;
      const i = SLOTS.findIndex((sx) => Math.abs(x - sx) <= 113);
      return i >= 0 && this.tray[i] ? i : -1;
    }
    // top left corner (px) of the piece being dragged
    dragPos() {
      const d = this.drag, I = INFO[this.tray[d.slot].id];
      return [d.x - (I.w * CELL) / 2, d.lift ? d.y - d.lift - I.h * CELL : d.y - (I.h * CELL) / 2];
    }
    // the free spot closest to the dragged piece, if one is close enough
    aim() {
      const d = this.drag, id = this.tray[d.slot].id;
      const [px, py] = this.dragPos();
      const fx = (px - BX) / CELL, fy = (py - BY) / CELL;
      let bestD = SNAP, spot = null;
      if (d.spot) { // the current spot has a small advantage
        const far = Math.hypot(d.spot[0] - fx, d.spot[1] - fy);
        if (far < SNAP + STICK) { spot = d.spot; bestD = Math.min(SNAP, far - STICK); }
      }
      for (let r = Math.floor(fy); r <= Math.floor(fy) + 1; r++) for (let c = Math.floor(fx); c <= Math.floor(fx) + 1; c++) {
        const dist = Math.hypot(c - fx, r - fy);
        if (dist < bestD && fits(this.grid, id, c, r)) { bestD = dist; spot = [c, r]; }
      }
      if (spot === d.spot && d.lines !== undefined) return;
      d.spot = spot;
      d.lines = spot ? fullLines(put(this.grid, id, spot[0], spot[1], 1)) : null;
    }
    pointer(type, x, y, kind) {
      if (this.state !== 'play') return;
      const ty = y - (this.offY || 0);
      if (type === 'down') {
        this.drag = null;
        if (LT.Render.HudRestart.hit(this.restartBtn, x, y)) {
          if (LT.Render.HudRestart.tap(this, this.restartBtn)) this.emit('restart');
          return;
        }
        const slot = this.slotAt(x, ty);
        if (slot < 0) return;
        this.drag = { slot, x, y: ty, lift: kind === 'mouse' ? 0 : LIFT, at: this.t };
        this.aim();
        this.sfx('softpop', { pitch: 1.2, vol: 0.5 });
      } else if (!this.drag) return;
      else if (type === 'move') { this.drag.x = x; this.drag.y = ty; this.aim(); }
      else {
        if (type === 'up') { this.drag.x = x; this.drag.y = ty; this.aim(); }
        const d = this.drag;
        if (type === 'up' && d.spot) {
          const [hx, hy] = this.dragPos();
          this.drag = null;
          this.place(d.slot, d.spot[0], d.spot[1], [hx - BX - d.spot[0] * CELL, hy - BY - d.spot[1] * CELL]);
          return;
        }
        const [px, py] = this.dragPos(), I = INFO[this.tray[d.slot].id]; // no room there: back to the tray
        this.back = this.back.filter((b) => b.slot !== d.slot);
        this.back.push({ slot: d.slot, x: px + (I.w * CELL) / 2, y: py + (I.h * CELL) / 2, t0: this.t });
        this.drag = null;
        this.sfx('tap', { pitch: 0.7, vol: 0.4 });
      }
    }

    /* ---------- a move ---------- */
    // from: how far (px) the piece was from its spot when it was let go, so it can slide the rest of the way
    place(slot, c, r, from) {
      const p = this.tray[slot];
      if (this.state !== 'play' || !p || !fits(this.grid, p.id, c, r)) return false;
      const I = INFO[p.id];
      this.grid = put(this.grid, p.id, c, r, p.fur + 1);
      const landed = new Set(I.cells.map(([x, y]) => (r + y) * COLS + c + x));
      for (const i of landed) this.popAt[i] = this.t;
      this.land = { cells: landed, dx: from ? from[0] : 0, dy: from ? from[1] : 0, t0: this.t };
      this.tray[slot] = null;
      this.back = this.back.filter((b) => b.slot !== slot);
      this.placed++;
      let gain = I.cells.length;
      const lines = fullLines(this.grid);
      const cx = BX + (c + I.w / 2) * CELL, cy = BY + (r + I.h / 2) * CELL;
      if (lines.n) {
        this.combo = this.combo && this.gap <= COMBO_GAP ? this.combo + 1 : 1;
        this.gap = 0;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.lines += lines.n;
        gain += 10 * lines.n * lines.n * Math.min(COMBO_CAP, this.combo); // 10, 40, 90...: several at once pay much more
        const seen = new Set();
        const mark = (i) => {
          if (seen.has(i)) return;
          seen.add(i);
          const x = i % COLS, y = Math.floor(i / COLS);
          this.gone.push({ x: BX + (x + 0.5) * CELL, y: BY + (y + 0.5) * CELL, fur: this.grid[i] - 1, mine: landed.has(i), t0: this.t + LAND + Math.hypot(x + 0.5 - c - I.w / 2, y + 0.5 - r - I.h / 2) * 0.032 });
        };
        for (const y of lines.rows) for (let x = 0; x < COLS; x++) mark(y * COLS + x);
        for (const x of lines.cols) for (let y = 0; y < ROWS; y++) mark(y * COLS + x);
        wipe(this.grid, lines);
        this.sweep = { rows: lines.rows, cols: lines.cols, x: cx, y: cy, t0: this.t + LAND * 0.7 };
        this.shakeT = this.t + LAND; // a soft bump, stronger for several lines
        this.shakeA = Math.min(9, 1.5 + lines.n * 2);
        this.sfx('merge', { tier: Math.min(12, 3 + lines.n * 2), combo: this.combo });
        this.sfx('mrrp', { pitch: 1 + Math.random() * 0.3, vol: 0.25 });
        const word = this.combo > 1 ? `${this.L.combo} x${Math.min(COMBO_CAP, this.combo)}!` : lines.n > 1 ? this.L.linesWord(lines.n) : '';
        if (this.grid.every((v) => !v)) {
          gain += 200;
          this.banners = [{ kind: 'word', text: this.L.boardClean, color: '#6b4fd8', t0: this.t, dur: 1.5 }];
          this.sfx('sparkle');
        } else if (word) this.banners = [{ kind: 'word', text: word, color: '#e8590c', t0: this.t, dur: 1.1 }];
      } else {
        this.gap++;
        if (this.gap > COMBO_GAP) this.combo = 0;
        this.sfx('thud', { pitch: 1.7, vol: 0.28 });
        this.sfx('softpop', { pitch: 0.95 + Math.random() * 0.1, vol: 0.4 });
      }
      this.score += gain;
      this.floats.push({ text: `+${gain}`, x: LT.clamp(cx, 70, 650), y: cy, big: lines.n > 0, t0: this.t });
      if (this.tray.every((q) => !q)) this.deal();
      this.checkOver();
      this.emit('placed');
      return true;
    }
    checkOver() {
      if (this.state !== 'play' || this.tray.some((p) => p && fitsSomewhere(this.grid, p.id))) return;
      this.state = 'over';
      this.overAt = this.t;
      this.drag = null;
      this.sfx('gameover');
      if (this.score > this.best) this.best = this.score;
    }

    step() {
      const dt = 1 / 60;
      this.t += dt;
      this.frame++;
      if (this.shown < this.score) this.shown = Math.min(this.score, this.shown + Math.max(1, Math.ceil((this.score - this.shown) / 12)));
      for (const g of this.gone) if (!g.burst && this.t >= g.t0 + 0.16) {
        g.burst = true;
        for (let k = 0; k < 4; k++) {
          const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 5;
          this.particles.push({ x: g.x, y: g.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 0, max: 0.45 + Math.random() * 0.4, color: FURS[g.fur][0], star: k === 0, rot: Math.random() * 6, size: 4 + Math.random() * 4 });
        }
      }
      this.gone = this.gone.filter((g) => this.t < g.t0 + 0.4);
      for (const p of this.particles) { p.life += dt; p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.rot += 0.2; }
      this.particles = this.particles.filter((p) => p.life < p.max);
      this.floats = this.floats.filter((f) => this.t - f.t0 < 1);
      this.back = this.back.filter((b) => this.t - b.t0 < GLIDE);
      this.banners = this.banners.filter((b) => this.t - b.t0 < b.dur);
      if (this.state === 'over' && !this.sentOver && this.t - this.overAt > 1.8) {
        this.sentOver = true;
        this.emit('over', { score: this.score, best: this.best, lines: this.lines, combo: this.maxCombo });
      }
    }

    /* ---------- drawing ---------- */
    drawPiece(ctx, p, cx, cy, cell, face, boil, alpha, view) {
      const I = INFO[p.id];
      for (const [x, y] of I.cells) drawCell(ctx, p.fur, face, boil, cx + (x - (I.w - 1) / 2) * cell, cy + (y - (I.h - 1) / 2) * cell, cell, alpha, view);
    }
    draw(ctx, view) {
      const T = this.t, boil = Math.floor(T * 5) % 4, dark = LT.Theme.dark, L = this.L, V = view.scale;
      const viewH = view.viewH || LT.H;
      this.offY = Math.max(0, (viewH - LT.H) * 0.45);
      const over = this.state === 'over';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(V, V);
      LT.Render.drawPaper(ctx, 0, viewH);
      // score on the left, best on the right
      const size = this.score > 99999 ? 58 : 74;
      D.text(ctx, `${Math.floor(this.shown)}`, 92, 74, { size, align: 'left', seed: 11, boil, stroke: LT.PAL.paper, strokeWidth: 10 });
      D.text(ctx, L.score, 96, 128, { size: 30, font: LT.FONT_TEXT, align: 'left', seed: 12, boil, color: '#5c5248' });
      D.text(ctx, `${Math.max(this.best, Math.floor(this.shown))}`, 668, 80, { size: 50, align: 'right', seed: 13, boil, color: '#6b4fd8' });
      D.text(ctx, L.best, 668, 128, { size: 30, font: LT.FONT_TEXT, align: 'right', seed: 14, boil, color: '#5c5248' });
      if (!over) LT.Render.HudRestart.draw(ctx, this, this.restartBtn, T, boil, L.tapAgain);
      ctx.translate(0, this.offY);

      const shake = T - (this.shakeT == null ? 9e9 : this.shakeT);
      if (shake > 0 && shake < 0.3) ctx.translate(0, Math.sin(shake * 42) * this.shakeA * (1 - shake / 0.3));

      // board
      const W = COLS * CELL, H = ROWS * CELL;
      D.shape(ctx, D.roundRect(W + 22, H + 22, 14, 3).map((p) => [p[0] + 360, p[1] + BY + H / 2]), { fill: LT.PAL.card, seed: 900, boil, lw: 4 });
      ctx.fillStyle = dark ? 'rgba(200,210,240,0.06)' : 'rgba(110,160,210,0.10)';
      for (let r = 0; r < ROWS; r++) for (let c = r % 2; c < COLS; c += 2) ctx.fillRect(BX + c * CELL, BY + r * CELL, CELL, CELL);
      ctx.strokeStyle = `rgba(${LT.PAL.inkRGB},${dark ? 0.2 : 0.16})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let c = 1; c < COLS; c++) { ctx.moveTo(BX + c * CELL, BY); ctx.lineTo(BX + c * CELL, BY + H); }
      for (let r = 1; r < ROWS; r++) { ctx.moveTo(BX, BY + r * CELL); ctx.lineTo(BX + W, BY + r * CELL); }
      ctx.stroke();

      const d = this.drag, spot = d && d.spot;
      const lit = new Set(); // squares of the lines this drop would clear
      if (spot && d.lines.n) {
        for (const r of d.lines.rows) for (let c = 0; c < COLS; c++) lit.add(r * COLS + c);
        for (const c of d.lines.cols) for (let r = 0; r < ROWS; r++) lit.add(r * COLS + c);
        ctx.fillStyle = dark ? `rgba(255,212,59,${0.26 + 0.08 * Math.sin(T * 9)})` : `rgba(255,212,59,${0.5 + 0.12 * Math.sin(T * 9)})`;
        for (const i of lit) ctx.fillRect(BX + (i % COLS) * CELL, BY + Math.floor(i / COLS) * CELL, CELL, CELL);
      }
      // the piece just dropped: slides from the finger into its squares, then a tiny squash
      const land = this.land && T - this.land.t0 < 0.4 ? this.land : null;
      const slide = land ? 1 - LT.ease.outCubic(LT.clamp((T - land.t0) / LAND, 0, 1)) : 0;
      const lx = land ? land.dx * slide : 0, ly = land ? land.dy * slide : 0;
      const squash = land ? LT.clamp((T - land.t0 - LAND * 0.6) / 0.22, 0, 1) : 1;
      const landS = land ? 1 + 0.04 * slide - 0.09 * Math.sin(squash * Math.PI) : 1;
      const drawBoardCat = (i) => {
        const mine = land && land.cells.has(i);
        const x = BX + ((i % COLS) + 0.5) * CELL + (mine ? lx : 0), y = BY + (Math.floor(i / COLS) + 0.5) * CELL + (mine ? ly : 0);
        const s = mine ? landS : 1;
        // game over: the cats fall asleep row by row
        const tired = over && T - this.overAt > 0.1 + Math.floor(i / COLS) * 0.1;
        const face = lit.has(i) ? 'happy' : T - this.popAt[i] < 0.7 ? 'happy' : over && !tired ? 'open' : 'sleep';
        drawCell(ctx, this.grid[i] - 1, face, (boil + i) % 4, x, y, CELL * s, tired ? 0.55 : 1, V);
      };
      for (let i = 0; i < N; i++) if (this.grid[i] && !(land && land.cells.has(i))) drawBoardCat(i);
      if (spot) { // where it will land
        const p = this.tray[d.slot], I = INFO[p.id];
        ctx.save();
        ctx.lineWidth = 4;
        ctx.strokeStyle = FURS[p.fur][1];
        ctx.fillStyle = FURS[p.fur][0];
        for (const [x, y] of I.cells) { // framed squares: still easy to see with the piece right on top
          ctx.beginPath();
          ctx.rect(BX + (spot[0] + x) * CELL + 3, BY + (spot[1] + y) * CELL + 3, CELL - 6, CELL - 6);
          ctx.globalAlpha = dark ? 0.4 : 0.5; ctx.fill();
          ctx.globalAlpha = 0.95; ctx.stroke();
        }
        ctx.restore();
      }
      const sw = this.sweep, sk = sw ? (T - sw.t0) / 0.34 : 9;
      if (sk > 0 && sk < 1) { // a flash that runs along the cleared lines, out from the piece
        ctx.fillStyle = `rgba(255,224,102,${(dark ? 0.55 : 0.75) * (1 - sk)})`;
        const e = LT.ease.outCubic(sk);
        const span = (a, z, at) => [LT.lerp(at, a, e), LT.lerp(at, z, e)];
        for (const r of sw.rows) { const [a, z] = span(BX, BX + W, sw.x); ctx.fillRect(a, BY + r * CELL, z - a, CELL); }
        for (const c of sw.cols) { const [a, z] = span(BY, BY + H, sw.y); ctx.fillRect(BX + c * CELL, a, CELL, z - a); }
      }
      for (const g of this.gone) {
        const k = LT.clamp((T - g.t0) / 0.4, 0, 1);
        drawCell(ctx, g.fur, 'happy', boil, g.x + (g.mine ? lx : 0), g.y + (g.mine ? ly : 0), CELL * (k < 0.35 ? 1 + k * 0.5 : Math.max(0.02, 1.18 * (1 - (k - 0.35) / 0.65))), 1, V);
      }

      if (land) for (const i of land.cells) if (this.grid[i]) drawBoardCat(i); // on top of its neighbours while it moves

      // tray
      SLOTS.forEach((sx, i) => {
        D.shape(ctx, D.roundRect(SLOT_W, SLOT_H, 22, 3).map((p) => [p[0] + sx, p[1] + TRAY_Y]), { fill: LT.PAL.card, seed: 910 + i, boil, lw: 3 });
        const p = this.tray[i];
        if (!p || (d && d.slot === i)) return;
        const can = fitsSomewhere(this.grid, p.id), inn = LT.clamp((T - this.trayT - i * 0.07) / 0.28, 0, 1);
        const b = this.back.find((q) => q.slot === i);
        if (b) {
          const k = LT.ease.outCubic(LT.clamp((T - b.t0) / GLIDE, 0, 1));
          this.drawPiece(ctx, p, LT.lerp(b.x, sx, k), LT.lerp(b.y, TRAY_Y, k), LT.lerp(CELL, trayCell(INFO[p.id]), k), 'open', boil, 1, V);
        } else if (inn > 0) this.drawPiece(ctx, p, sx, TRAY_Y, trayCell(INFO[p.id]) * LT.ease.outBack(inn), can ? 'open' : 'sleep', boil, can ? 1 : 0.38, V); // dimmed: no room for it now
      });
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = 1 - p.life / p.max;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.star) D.sparkle(ctx, 0, 0, p.size + 4, '#ffd43b');
        else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      for (const f of this.floats) {
        const k = T - f.t0;
        ctx.save();
        ctx.globalAlpha = LT.clamp((1 - k) / 0.3, 0, 1);
        D.text(ctx, f.text, f.x, f.y - 20 - k * 46, { size: f.big ? 56 : 38, seed: 31, boil, stroke: '#fffdf5', strokeWidth: 10, color: f.big ? '#e8590c' : undefined });
        ctx.restore();
      }
      if (d) {
        const p = this.tray[d.slot], I = INFO[p.id], [px, py] = this.dragPos();
        const k = LT.ease.outCubic(LT.clamp((T - d.at) / GRAB, 0, 1)); // under the finger at once; only its size catches up
        const x0 = px + (I.w * CELL) / 2, y0 = py + (I.h * CELL) / 2, cell = LT.lerp(trayCell(I), CELL * 1.04, k);
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(43,37,32,0.16)'; // lifted off the paper
        ctx.beginPath();
        for (const [x, y] of I.cells) ctx.rect(x0 + (x - I.w / 2) * cell + 9, y0 + (y - I.h / 2) * cell + 13, cell - 6, cell - 6);
        ctx.fill();
        this.drawPiece(ctx, p, x0, y0, cell, 'open', boil, 0.93, V);
      }
      ctx.translate(0, 246); // words go in the gap between the board and the tray, clear of the +points
      LT.Render.drawBanners(ctx, { banners: this.banners.map((b) => Object.assign({}, b, { k: (T - b.t0) / b.dur })), lang: this.lang }, T, boil, {});
      ctx.restore();
    }
  }

  // A saved game is only used if every field is sane.
  BlocksGame.validSave = function (s) {
    const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    try {
      return !!s && s.v === 1 && typeof s.grid === 'string' && s.grid.length === N && /^[0-8]+$/.test(s.grid)
        && Array.isArray(s.tray) && s.tray.length === 3 && s.tray.some((p) => p)
        && s.tray.every((p) => p === null || (Array.isArray(p) && Object.prototype.hasOwnProperty.call(INFO, p[0]) && int(p[1], FURS.length - 1)))
        && ['score', 'lines', 'placed', 'trays', 'combo', 'maxCombo', 'gap'].every((k) => int(s[k], 1e9))
        && !fullLines(Uint8Array.from(s.grid, Number)).n;
    } catch (e) { return false; }
  };
  Object.assign(BlocksGame, { COLS, ROWS, CELL, BX, BY, TRAY_Y, SLOTS, LIFT, SHAPES, INFO, IDS, fits, fitsSomewhere, fullLines, put, wipe, solvable, paintCat });
  LT.BlocksGame = BlocksGame;
})();
