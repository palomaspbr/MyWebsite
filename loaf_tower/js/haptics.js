/* Vibration: small taps that go with what happens in the games. The games only announce sounds (onSfx), so the
   feel is picked from the sound's name here. The Android app has its own crisp effects (LoafAndroid.haptic);
   Android browsers use navigator.vibrate. iPhones and computers have neither: `supported` is false there. */
(function () {
  'use strict';
  const LT = window.LT;
  // rank: a stronger effect may cut a weaker one short, never the other way round. ms: how long it holds the motor
  const KINDS = {
    tick: { rank: 1, ms: 30, web: 8 },
    click: { rank: 2, ms: 50, web: 16 },
    nope: { rank: 3, ms: 140, web: [14, 60, 14] },
    heavy: { rank: 4, ms: 90, web: 34 },
    fail: { rank: 5, ms: 420, web: [60, 70, 110] },
    win: { rank: 5, ms: 420, web: [18, 70, 18, 70, 50] },
  };

  function kindFor(mode, name, o) {
    const vol = o.vol == null ? 1 : o.vol;
    switch (name) {
      case 'record': case 'win': return mode === 'tower' ? 'heavy' : 'win'; // the tower's record comes mid-run
      case 'gameover': return 'fail';
      case 'crash': case 'fall': return 'heavy';
      case 'merge': return o.tier >= 7 ? 'heavy' : 'click'; // big cats, or two lines at once in Cat Blocks
      case 'chime': case 'whiff': case 'nyoom': case 'box': return 'click';
      case 'thud': return mode === 'tower' ? (vol > 0.55 ? 'click' : 'tick') : mode === 'blocks' ? 'click' : 'nope';
      case 'mrrp': return mode === 'naps' ? 'click' : null; // a cat goes to sleep
      case 'pluck': case 'pop': case 'ding': case 'whoosh': return 'tick';
      case 'softpop': return mode === 'blocks' ? 'tick' : null; // picking a piece up
      case 'tap': return mode === 'tiles' && o.pitch === 1.3 ? null : 'tick'; // tile reaching the tray: its tap already ticked
      default: return null;
    }
  }

  class Haptics {
    constructor() {
      const app = window.LoafAndroid;
      this.app = app && app.haptic && app.canVibrate && app.canVibrate() ? app : null;
      const touch = navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches;
      this.supported = !!this.app || (!app && touch && typeof navigator.vibrate === 'function');
      this.on = true;
      this.rank = 0;
      this.until = 0;
    }
    play(kind) {
      const k = KINDS[kind];
      if (!k || !this.on || !this.supported) return;
      const now = performance.now();
      if (now < this.until && k.rank <= this.rank) return;
      this.rank = k.rank;
      this.until = now + k.ms;
      try { if (this.app) this.app.haptic(kind); else navigator.vibrate(k.web); } catch (e) { /* ignore */ }
    }
    sfx(mode, name, o) { this.play(kindFor(mode, name, o || {})); }
  }
  Haptics.kindFor = kindFor;
  LT.Haptics = Haptics;
})();
