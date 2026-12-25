FILM = (() => {
  const FL = 1330;
  function store(dark = 0) {
    bg('#cfcfcf'); g.fillStyle = '#b4b4b4'; g.fillRect(0, FL - 40, W, H);
    for (let r = 0; r < 3; r++) { const y = 700 + r * 190; g.fillStyle = '#a2a2a2'; g.fillRect(0, y, W, 16);
      for (let i = 0; i < 12; i++) { const h = 70 + rnd(i + r * 20) * 70, w = 56 + rnd(i * 3 + r) * 22, c = ['#e9e9e9', '#8b8b8b', '#bdbdbd', '#6f6f6f', '#f5f5f5'][Math.floor(rnd(i * 7 + r * 3) * 5)]; rr(18 + i * 90, y - h, w, h, rnd(i + r) > .5 ? 22 : 6, c); rr(18 + i * 90 + 8, y - h * .62, w - 16, h * .26, 3, 'rgba(0,0,0,.13)'); } }
    if (dark) { g.fillStyle = `rgba(22,22,22,${dark})`; g.fillRect(0, 0, W, H); }
  }
  const milk = (red) => { rr(-34, -104, 68, 108, 6, '#fff'); poly([[-34, -104], [34, -104], [20, -134], [-20, -134]], '#e2e2e2'); rr(-20, -146, 40, 14, 3, '#d0d0d0'); rr(-34, -66, 68, 34, 0, red ? RED : '#8b8b8b'); };
  function counter(x = 0) { rr(x + 560, FL - 270, 560, 300, 14, '#3a3a3a'); rr(x + 540, FL - 290, 600, 34, 10, '#565656'); rr(x + 860, FL - 400, 150, 112, 10, '#1d1d1d'); rr(x + 874, FL - 388, 122, 62, 6, '#8d8d8d'); }
  const beam = (k, x, y) => put(x, y, k, () => { for (let i = 0; i < 5; i++) { const a = -2.5 + i * .47; line([[Math.cos(a) * 90, Math.sin(a) * 90], [Math.cos(a) * 124, Math.sin(a) * 124]], 12, RED); } });
  function scene(o) { // cashier behind the counter on the right, Sami on the left
    person('mia', { x: 900 + (o.mx || 0), y: FL - 40, s: 1.12, dir: -1, talk: mouth('mia'), look: [.6, .1], ...o.mia });
    counter(); if (o.milk != null) put(640, FL - 288, 1.05, () => milk());
    shadow(o.sami && o.sami.x != null ? o.sami.x : 300, FL + 24, 110); person('sami', { x: o.sx || 300, y: FL + 24, s: 1.18, talk: mouth('sami'), ...o.sami });
  }
  const icon = { back: () => { for (let i = 0; i < 5; i++) rr(-24 + Math.sin(i) * 9, -72 + i * 30, 48, 22, 9, INK); path('M52 -50 l24 -12 M56 -6 h28 M52 38 l24 12', INK, 9); },
    moon: () => { g.beginPath(); g.arc(0, 0, 58, .6, 5.2); g.quadraticCurveTo(-30, 0, 48, 33); g.fillStyle = INK; g.fill(); text('z', 52, -34, 54, INK, { font: EN, weight: 800 }); text('z', 86, -72, 38, INK, { font: EN, weight: 800 }); },
    phone: () => { save(() => { g.rotate(Math.sin(T * 46) * .09); rr(-38, -70, 76, 140, 16, INK); rr(-30, -54, 60, 96, 4, LIGHT); text('أمي', 0, -6, 34, INK); }); path('M58 -44 q22 44 0 88 M-58 -44 q-22 44 0 88', INK, 8); } };
  return { enY: c => 400, draw() { play([
    ['h1', t => { // cold open: the cashier, close
      store(.0); save(() => { const z = 1 + t * .012; g.translate(W / 2, 1000); g.scale(z, z); g.translate(-W / 2, -1000);
        const said = T > at('h2'); person('mia', { x: 540, y: FL + 400, s: 1.8, dir: 1, mood: said ? 'happy' : 'smile', talk: mouth('mia'), look: [.1, .05], rh: said ? [150, -470 + wob(2.2) * 22] : null, front: 1 });
        rr(-40, FL + 40, W + 80, 700, 0, '#3a3a3a'); rr(-60, FL + 10, W + 120, 44, 10, '#565656'); });
      const k = ramp(at('h3') + .1, .25); if (k > 0 && T < end('h3') + .6) put(540, 400, back(k), () => { rr(-330, -92, 660, 184, 30, LIGHT); text('How are you', -34, 4, 96, INK, { font: EN, weight: 800 }); const s = out(ramp(at('h3') + .55, .3)); text('?', 272, 4, 110, INK, { font: EN, weight: 800 }); line([[215, 70], [215 + 110 * s, 70 - 140 * s]], s > .02 ? 20 : 0, RED); });
    }],
    ['a1', t => { store(); const k = clamp(t / 2.6), wk = k < 1; const x = lerp(-140, 300, ease(k));
      scene({ mia: { mood: 'smile' }, sami: { x, walk: wk ? t * 9 : null, mood: 'smile', rh: [112, -300], hold: () => put(20, 60, .85, () => milk()) } });
      const p = ramp(at('a1') + 1.5, .3) * (1 - ramp(at('a1') + 4.1, .3)); put(540, 430, back(p), () => { rr(-250, -80, 500, 160, 26, LIGHT); path('M-226 26 l40 -11 34 -50 15 -3 -10 46 42 -10 15 -18 12 -2 -7 28 q-3 10 -15 13 l-122 33 z', INK); text('منذ 3 أيام', 100, 4, 56, INK); });
    }, 1],
    ['a2', t => { store(); save(() => { const z = 1.1; g.translate(700, 900); g.scale(z, z); g.translate(-690, -900);
      const said = T > at('a3'); scene({ mia: { mood: 'happy', rh: said ? [150, -430 + wob(2.4) * 20] : null }, sami: { mood: T > end('a3') ? 'happy' : 'smile', rh: [112, -300], hold: () => put(20, 60, .85, () => milk()), look: [.7, .1] } }); }); }],
    ['b1', t => { store(); const j = Math.max(0, Math.sin(clamp(t / .9) * Math.PI * 2)) * 34, set = T > at('b1') + 3.1;
      scene({ milk: set ? 1 : null, mia: { mood: 'smile' }, sami: { y: FL + 24 - j, mood: 'happy', look: [.7, 0], lh: t < 1.6 ? [-120, -560] : null, rh: set ? [150, -420 + wob(1.6) * 16] : [112, -300], hold: set ? null : () => put(20, 60, .85, () => milk()) } });
      beam(back(ramp(at('b1') + .1, .3)) * (1 - ramp(at('b1') + 2, .3)), 300, 560); }],
    ['b2', t => { store(); const n = 1 + (T > at('b2') + 2.6) + (T > at('b2') + 4.4), gro = back(ramp(at('b2'), .35)), wide = 330 + 230 * (out(ramp(at('b2') + 2.6, .3)) + out(ramp(at('b2') + 4.4, .3)));
      scene({ milk: 1, mia: { mood: n > 2 ? 'worry' : 'flat', look: [.5, -.4] }, sami: { mood: 'worry', talk: .25 + .5 * Math.abs(wob(3.1)), lean: n == 1 ? .25 : 0, lh: n == 1 ? [-76, -330] : [-130, -400 + wob(1.3) * 30], rh: [150, -430 + wob(1.7, 1) * 30], look: [.6, -.1] } });
      const cx = 60 + wide / 2; put(cx + 20, 400, gro, () => { bubble(0, 0, wide, 260, RED, 330 - cx, 215); });
      ['back', 'moon', 'phone'].forEach((q, i) => { const k = back(ramp(at('b2') + [.25, 2.7, 4.5][i], .3)); if (k > 0) put(80 + 165 + i * 230, 400, k, icon[q]); }); }],
    ['b3', t => { store(); save(() => { const z = lerp(1.0, .74, ease(ramp(at('b3'), .9))); g.translate(1000, FL + 60); g.scale(z, z); g.translate(-1000, -FL - 60);
        g.fillStyle = '#b4b4b4'; g.fillRect(-700, FL - 40, 720, 900); g.fillStyle = '#cfcfcf'; g.fillRect(-700, 0, 710, FL - 40);
        [['q3', 40, 'flat'], ['q2', -150, 'worry'], ['q1', -330, 'flat']].forEach(([n, x, m], i) => { const k = out(ramp(at('b3') + i * .3 - .2, .5)); shadow(lerp(-900, x, k), FL + 24, 100); person(n, { x: lerp(-900, x, k), y: FL + 24, s: 1.1, mood: m, look: [.6, i % 2 ? -.6 : .1], walk: k < 1 ? T * 9 : null, rh: i == 1 ? [70, -400] : null, tilt: i == 0 ? .12 : 0 }); });
        scene({ milk: 1, mia: { mood: 'smile', look: [-.3 + wob(.7) * .7, -.2], tilt: -.08 }, sami: { mood: 'happy', talk: .2 + .6 * Math.abs(wob(3.1)), lh: [-130, -400 + wob(1.3) * 40], rh: [150, -430 + wob(1.7, 1) * 30] } });
        put(330, 330, 1 + .02 * wob(1), () => { bubble(0, 0, 640, 250, RED, 0, 230); [0, 1, 2].forEach(i => put(-200 + i * 200, 0, .92, icon[['back', 'moon', 'phone'][i]])); }); }); }],
    ['c1', t => { bg(LIGHT); person('sami', { x: 540, y: 1960, s: 2.1, mood: 'smile', look: [0, 0] }); g.fillStyle = LIGHT; const k = back(ramp(at('c1') + .2, .3)); 
      put(860, 520, k, () => { g.rotate(.14); g.lineWidth = 16; g.strokeStyle = INK; g.beginPath(); g.arc(0, 0, 110, 0, 7); g.stroke(); text('A+', 0, 6, 120, INK, { font: EN, weight: 800 }); }); }, 1],
    ['c2', t => { bg('#e4e4e4'); g.fillStyle = '#cdcdcd'; g.fillRect(0, 1240, W, 800); rr(120, 980, 840, 220, 40, '#bcbcbc'); rr(90, 1130, 900, 160, 30, '#a9a9a9');
      person('jad', { x: 300, y: 1330, s: 1.2, sit: 1, mood: 'happy', talk: T % 2.2 < 1.1 ? .2 + .5 * Math.abs(wob(3)) : 0, rh: [120, -330 + wob(1.2) * 24], look: [.8, 0] }); person('sami', { x: 790, y: 1330, s: 1.2, dir: -1, sit: 1, mood: 'happy', talk: T % 2.2 > 1.1 ? .2 + .5 * Math.abs(wob(3.3)) : 0, look: [.8, 0], rh: [110, -300 + wob(1, 2) * 20] });
      [['كيف حالك؟', .2, 290, 270], ['كيف الصحة؟', 1.9, 780, 360], ['كيف الأهل؟', 3.0, 300, 460], ['وكيف حالك؟', 4.3, 780, 560]].forEach(([s, d, x, y]) => put(x, y, back(ramp(at('c2') + d, .28)), () => { rr(-190, -52, 380, 104, 50, INK); text(s, 0, 2, 52, '#fff'); })); }, 1],
    ['c3', t => { store(); scene({ milk: 1, mia: { mood: 'happy', rh: [150, -430 + wob(2.2) * 26] }, sami: { mood: 'smile', rh: [150, -430 + wob(2, 1) * 26] } });
      put(540, 400, back(ramp(at('c3') + .5, .3)), () => { rr(-440, -84, 880, 168, 28, LIGHT); text('How are you?', -160, 4, 76, INK, { font: EN, weight: 800 }); text('=', 118, 0, 80, INK, { weight: 800 }); text('مرحباً', 290, 0, 76, INK); }); }, 1],
    ['d1', t => { store(); const done = T > at('d4'), k = ramp(at('d4') + .7, 1.6);
      scene({ milk: done && T > at('d4') + .55 ? null : 1, mia: { mood: T > at('d2') ? 'happy' : 'smile', rh: done ? [150, -430 + wob(2.2) * 26] : null }, sami: { x: lerp(300, -260, ease(k)), dir: k > 0 ? -1 : 1, walk: k > 0 && k < 1 ? T * 10 : null, mood: 'happy', rh: done && T > at('d4') + .55 ? [112, -300] : during('d2') ? [140, -420] : null, hold: done && T > at('d4') + .55 ? () => put(20, 60, .85, () => milk()) : null } });
      if (T < at('d2')) { [0, 1].forEach(i => put(540 + (i - .5) * 300, 400, back(ramp(at('d1') + .5 + i * .3, .25)), () => { rr(-130, -70, 260, 140, 22, 'rgba(22,22,22,.18)'); text(String(i + 1), 0, 4, 90, INK, { font: EN, weight: 800 }); })); } }],
    ['e1', t => { bg('#1f1f1f'); circ(540, 780, 420, '#2a2a2a'); rr(300, 420, 24, 0, 0, INK); line([[540, 0], [540, 470]], 8, '#444'); poly([[440, 560], [640, 560], [590, 450], [490, 450]], '#5c5c5c'); save(() => { g.globalAlpha = .1; poly([[440, 560], [640, 560], [980, 1330], [100, 1330]], '#fff'); });
      g.fillStyle = '#2f2f2f'; g.fillRect(0, 1300, W, 700); const q = T > at('e3');
      person('ben', { x: 270, y: 1350, s: 1.2, sit: 1, mood: q ? 'smile' : 'flat', talk: mouth('ben'), look: [.9, .1], lean: during('e2') || T > at('e2') ? .35 : .1, rh: [150, -262] }); person('sami', { x: 810, y: 1350, s: 1.2, dir: -1, sit: 1, look: [.9, .1], mood: q ? 'worry' : T > end('e2') ? 'shock' : 'smile', talk: q && T > at('e3') + 1.8 ? .2 + .5 * Math.abs(wob(3)) : 0, lh: q && T > at('e3') + 1.8 ? [-70, -290] : null, rh: [150, -262] });
      rr(400, 1080, 280, 26, 10, '#7a7a7a'); rr(524, 1100, 32, 240, 4, '#5e5e5e'); for (const x of [450, 600]) { rr(x, 1030, 48, 50, 8, '#e8e8e8'); path(`M${x + 14} ${1016} q8 -16 0 -30 M${x + 32} ${1016} q8 -16 0 -30`, 'rgba(255,255,255,.35)', 5); }
      const k = back(ramp(at('e3') + 1.8, .3)); if (k > 0) put(760, 420, k, () => { bubble(0, 0, 260, 230, RED, 60, 220); put(-14, 0, .95, icon.back); }); }, 1],
  ]); } };
})();
