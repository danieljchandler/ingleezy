// The drawing kit every film shares: people, captions, transitions, end card.
// Everything is a pure function of time, so a frame can be drawn in any order.
const W = 1080, H = 1920;
const INK = '#161616', STUDIO = '#232323', ASH = '#A3A3A3', LIGHT = '#F2F2F2', RED = '#FF2D3D';
const AR = '"Readex Pro"', EN = '"Inter Tight"', MIX = '"Inter Tight","Readex Pro"';
let g, T = 0, F, CUE = {};
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const out = k => 1 - Math.pow(1 - clamp(k), 3);
const back = k => { k = clamp(k); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const ramp = (t0, d = .4) => clamp((T - t0) / d);            // 0 to 1, starting at t0
const at = id => CUE[id].t0, end = id => CUE[id].t1;
const during = id => T >= at(id) && T < end(id);
const wob = (sp = 1, ph = 0) => Math.sin(T * sp * Math.PI * 2 + ph);
const rnd = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
function save(f) { g.save(); f(); g.restore(); }
function put(x, y, s, f, r = 0) { save(() => { g.translate(x, y); if (r) g.rotate(r); g.scale(s, s); f(); }); }
function rr(x, y, w, h, r, c) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill(); }
function circ(x, y, r, c) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); }
function oval(x, y, a, b, c, r = 0) { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fillStyle = c; g.fill(); }
function poly(p, c) { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fillStyle = c; g.fill(); }
function line(p, w, c, cap = 'round') { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.lineWidth = w; g.strokeStyle = c; g.lineCap = cap; g.lineJoin = 'round'; g.stroke(); }
function path(d, c, w) { const p = new Path2D(d); if (w) { g.lineWidth = w; g.strokeStyle = c; g.lineCap = g.lineJoin = 'round'; g.stroke(p); } else { g.fillStyle = c; g.fill(p); } }
function text(s, x, y, size, c, { font = MIX, weight = 700, align = 'center', dir, max } = {}) {
  g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
  g.direction = dir || (/[\u0600-\u06ff]/.test(s) ? 'rtl' : 'ltr'); g.fillStyle = c;
  if (max) { const w = g.measureText(s).width; if (w > max) g.font = `${weight} ${size * max / w}px ${font}`; }
  g.fillText(s, x, y);
}
function bg(c) { g.fillStyle = c; g.fillRect(0, 0, W, H); }
function shadow(x, y, w, a = .28) { oval(x, y, w, w * .13, `rgba(0,0,0,${a})`); }

// ---------------------------------------------------------------- people
// Origin is between the feet, y up is negative, about 640 tall at scale 1. Faces right when dir = 1.
const SKIN = { a: ['#E2B48C', '#C98F66'], b: ['#C68F65', '#A87049'], c: ['#8F5D3F', '#734730'], d: ['#EDC7A6', '#D79F7C'] };
const PEOPLE = {
  sami:   { skin: 'b', hair: '#1d1a19', style: 'short', top: '#F2F2F2', trim: '#d9d9d9', leg: '#4b4b4b', shoe: '#111', beard: 1 },
  mia:    { skin: 'd', hair: '#6b4a35', style: 'bun', top: '#8d8d8d', apron: '#2b2b2b', leg: '#333', shoe: '#111', lash: 1 },
  khalid: { skin: 'b', hair: '#171514', style: 'curly', top: '#c9c9c9', leg: '#3a3a3a', shoe: '#0f0f0f', brow: 1 },
  guard:  { skin: 'c', hair: '#222', style: 'cap', top: '#4a4f57', leg: '#2b2e33', shoe: '#0c0c0c', badge: 1, mous: 1 },
  layla:  { skin: 'a', hair: '#dcdcdc', style: 'hijab', top: '#5a5a5a', leg: '#2c2c2c', shoe: '#0f0f0f', coat: 1, lash: 1 },
  amy:    { skin: 'd', hair: '#b98b56', style: 'bob', top: '#e6e6e6', leg: '#474747', shoe: '#151515', lash: 1 },
  ben:    { skin: 'c', hair: '#141212', style: 'short', top: '#9b9b9b', leg: '#3c3c3c', shoe: '#0f0f0f', glasses: 1 },
  jack:   { skin: 'd', hair: '#4a3324', style: 'short', top: '#ececec', leg: '#e2e2e2', shoe: '#777', suit: 1 },
  gran:   { skin: 'a', hair: '#f0f0f0', style: 'hijab', top: '#3d3d3d', leg: '#2c2c2c', shoe: '#0f0f0f', coat: 1, old: 1 },
  jad:    { skin: 'b', hair: '#ededed', style: 'short', top: '#6a6a6a', leg: '#333', shoe: '#0f0f0f', old: 1, beard: 1, beardc: '#ededed' },
  q1:     { skin: 'c', hair: '#141212', style: 'bun', top: '#b7b7b7', leg: '#555', shoe: '#111', lash: 1 },
  q2:     { skin: 'd', hair: '#8a8a8a', style: 'bald', top: '#5f5f5f', leg: '#333', shoe: '#111', mous: 1 },
  q3:     { skin: 'a', hair: '#2b211c', style: 'bob', top: '#d5d5d5', leg: '#3b3b3b', shoe: '#111', lash: 1 },
  wilde:  { skin: 'd', hair: '#3a2c24', style: 'bob', top: '#3a3a3a', leg: '#2c2c2c', shoe: '#111' },
  pres:   { skin: 'd', hair: '#8a8a8a', style: 'short', top: '#3b3b3b', leg: '#2c2c2c', shoe: '#111', glasses: 1 },
  guy:    { skin: 'd', hair: '#1c1817', style: 'short', top: '#4a4a4a', leg: '#2f2f2f', shoe: '#111' },
  clerk:  { skin: 'd', hair: '#8a8a8a', style: 'bald', top: '#6a6a6a', leg: '#333', shoe: '#111', mous: 1, glasses: 1 },
  kid:    { skin: 'a', hair: '#2b211c', style: 'curly', top: '#dedede', leg: '#555', shoe: '#111' },
};
function ik(ax, ay, bx, by, l1, l2, flip) {                   // elbow or knee between a and b
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1; const m = (l1 + l2) * .999;
  if (d > m) { bx = ax + dx / d * m; by = ay + dy / d * m; dx = bx - ax; dy = by - ay; d = m; }
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), b = Math.atan2(dy, dx) + (flip ? a : -a);
  return [[ax, ay], [ax + Math.cos(b) * l1, ay + Math.sin(b) * l1], [bx, by]];
}
function limb(p, w, c) { g.beginPath(); g.moveTo(...p[0]); g.quadraticCurveTo(p[1][0], p[1][1], (p[1][0] + p[2][0]) / 2 * .5 + p[1][0] * .5, (p[1][1] + p[2][1]) / 2 * .5 + p[1][1] * .5); g.lineTo(...p[2]); g.lineWidth = w; g.strokeStyle = c; g.lineCap = g.lineJoin = 'round'; g.stroke(); }
const shade = (c, k) => { const n = parseInt(c.length == 4 ? c.slice(1).replace(/./g, '$&$&') : c.slice(1), 16); const f = v => Math.round(clamp(k < 0 ? v * (1 + k) : v + (255 - v) * k, 0, 255)); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; };
/* o: x y s dir, walk (phase or null), lh rh = hand targets [x,y] from the feet, look [-1..1, -1..1],
   mood: smile flat worry shock happy sad, talk 0..1, lean, sit, hold(fn at the right hand), red: 'legR' */
function person(name, o = {}) {
  const P = PEOPLE[name], [sk, sk2] = SKIN[P.skin], { x = 0, y = 0, s = 1, dir = 1, mood = 'smile', talk = 0, lean = 0, sit = 0 } = o;
  const look = o.look || [.3, 0], seed = name.length * 1.7 + name.charCodeAt(0);
  const br = Math.sin(T * 1.9 + seed) * 3, hop = o.walk != null ? Math.abs(Math.sin(o.walk)) * 10 : 0;
  save(() => {
    g.translate(x, y); g.scale(s * dir, s);
    const hipY = sit ? -200 : -278 - hop, shY = hipY - 196 + br;
    const L = 134; // legs
    const foot = (k, off) => { if (sit) return [92 + off, 0]; if (o.walk == null) return [off, -14]; const p = o.walk + k; return [off * .3 + Math.sin(p) * 74, -14 - Math.max(0, Math.cos(p)) * 44]; };
    const leg = (k, off, c, red) => { const f = foot(k, off), h = [off * .62, hipY], q = ik(h[0], h[1], f[0], f[1], sit ? 112 : L, sit ? 190 : L, false); limb(q, 54, red ? RED : c);
      const e = q[2]; g.fillStyle = P.shoe; g.beginPath(); g.roundRect(e[0] - 28, e[1] - 12, 82, 28, [16, 20, 6, 6]); g.fill(); };
    const sh = [lean * 60, shY];
    const arm = (side, tgt, c) => { const a = [sh[0] + side * 60, sh[1] + 34], t = tgt || [sh[0] + side * 92, hipY + 26 + br]; const up = t[1] < a[1] + 95, q1 = ik(a[0], a[1], t[0], t[1], 112, 112, false), q2 = ik(a[0], a[1], t[0], t[1], 112, 112, true); const q = up ? (q1[1][1] > q2[1][1] ? q1 : q2) : ((q1[1][0] - q2[1][0]) * side > 0 ? q1 : q2); limb(q, 44, c);
      circ(q[2][0], q[2][1], 25, side < 0 ? sk2 : sk); return q[2]; };
    if (o.behind) o.behind();
    let hl, hr;
    if (!o.front) hl = arm(-1, o.lh, shade(P.top, -.22));
    leg(Math.PI, -34, shade(P.leg, -.25), o.red == 'legL'); leg(0, 34, P.leg, o.red == 'legR');
    // body
    g.fillStyle = P.top; g.beginPath(); g.moveTo(sh[0] - 82, sh[1] + 40); g.quadraticCurveTo(sh[0] - 80, sh[1] - 2, sh[0] - 30, sh[1] - 6); g.lineTo(sh[0] + 30, sh[1] - 6);
    g.quadraticCurveTo(sh[0] + 80, sh[1] - 2, sh[0] + 82, sh[1] + 40); const low = P.coat ? 96 : 22;
    g.lineTo(P.coat ? 86 : 68, hipY + low); g.quadraticCurveTo(0, hipY + low + 14, P.coat ? -86 : -68, hipY + low); g.closePath(); g.fill();
    save(() => { g.clip(); g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(-120, shY - 20, 74 + sh[0] * .5, 420);
      if (P.apron) { g.fillStyle = P.apron; g.fillRect(-44, shY + 60, 110, 330); rr(-10, shY + 92, 62, 26, 5, LIGHT); }
      if (P.suit) { g.fillStyle = '#c4c4c4'; g.fillRect(-90, shY + 104, 200, 9); rr(14, shY + 50, 48, 32, 5, '#b3b3b3'); circ(-18, shY + 142, 14, '#9b9b9b'); }
      if (P.badge) { poly([[24, shY + 52], [58, shY + 52], [58, shY + 78], [41, shY + 94], [24, shY + 78]], '#d8d8d8'); g.fillStyle = '#17191d'; g.fillRect(-100, hipY - 8, 220, 24); }
      if (P.coat) { line([[sh[0] + 8, sh[1]], [10, hipY + 120]], 5, 'rgba(0,0,0,.25)'); } });
    // head
    const hx = sh[0] * 1.35 + lean * 20, hy = shY - 92, tilt = (o.tilt || 0) + lean * .15;
    save(() => {
      g.translate(hx, hy); g.rotate(tilt); const lx = look[0] * 16, ly = look[1] * 12;
      rr(-22, 40, 44, 62, 16, sk2);
      if (P.style == 'bob') { g.fillStyle = shade(P.hair, -.2); g.beginPath(); g.roundRect(-84, -76, 162, 168, [84, 84, 34, 34]); g.fill(); }
      if (P.style == 'bun') circ(-52, -78, 38, P.hair);
      if (P.style == 'hijab') { g.fillStyle = shade(P.hair, -.14); g.beginPath(); g.moveTo(-86, 0); g.quadraticCurveTo(-100, 110, -70, 134); g.quadraticCurveTo(10, 164, 78, 128); g.quadraticCurveTo(92, 60, 78, 10); g.fill(); }
      g.fillStyle = sk; g.beginPath(); g.roundRect(-70, -76, 140, 156, [70, 70, 62, 62]); g.fill();
      if (P.style != 'hijab') { circ(-64 + lx * .2, 8, 17, sk2); }
      // hair
      g.fillStyle = P.hair;
      if (P.style == 'short') { path('M-76 0 Q-84 -92 4 -96 Q84 -92 74 -22 Q62 -50 34 -54 Q-26 -48 -52 -46 Q-56 -16 -62 2 Z', P.hair); }
      if (P.style == 'curly') for (let i = 0; i < 9; i++) { const a = Math.PI * (1.02 + i * .122); circ(Math.cos(a) * 62, -22 + Math.sin(a) * 58, 27, P.hair); }
      if (P.style == 'bun') path('M-76 14 Q-86 -92 2 -94 Q86 -90 75 -6 Q58 -56 14 -58 Q-44 -48 -76 14 Z', P.hair);
      if (P.style == 'bob') path('M-80 40 Q-94 -96 2 -98 Q96 -92 80 30 Q72 -30 44 -56 Q-10 -30 -56 -36 Q-60 10 -80 40 Z', P.hair);
      if (P.style == 'cap') { path('M-78 -22 Q-80 -102 0 -104 Q80 -102 78 -22 Z', '#2b2e33'); path('M-10 -34 L104 -22 Q100 -4 62 -8 L-10 -14 Z', '#17191d'); circ(26, -62, 10, '#d8d8d8'); }
      if (P.style == 'hijab') { g.beginPath(); g.moveTo(-86, 10); g.bezierCurveTo(-100, -118, 98, -122, 84, 10); g.bezierCurveTo(90, 70, 60, 112, 8, 112); g.bezierCurveTo(-60, 112, -84, 60, -86, 10); g.closePath(); g.moveTo(-50, 12); g.bezierCurveTo(-50, 60, -22, 84, 8, 84); g.bezierCurveTo(44, 84, 66, 56, 66, 8); g.bezierCurveTo(66, -40, 44, -58, 8, -58); g.bezierCurveTo(-30, -58, -50, -36, -50, 12); g.closePath(); g.fill('evenodd'); }
      if (P.style == 'bald') { path('M-76 10 Q-82 -30 -62 -44 Q-54 -10 -58 20 Z', P.hair); }
      // beard then face
      if (P.beard) { const bc = P.beardc || P.hair; save(() => { g.globalAlpha = P.beardc ? 1 : .9; path('M-68 12 Q-66 84 2 84 Q70 84 68 8 Q60 34 40 32 Q12 24 -14 32 Q-50 36 -68 12 Z', bc); }); }
      const ex = 8 + lx, ey = -2 + ly, bl = (T * .37 + rnd(seed)) % 1 < .035 && mood != 'shock' ? .12 : 1;
      const big = mood == 'shock' ? 1.45 : 1;
      for (const k of [-1, 1]) {
        const cx = ex + k * 28; 
        if (mood == 'shock' ) oval(cx, ey, 15, 18, '#fff');
        if (mood == 'happy' || o.wink && k == 1) line([[cx - 11, ey + 3], [cx, ey - 8], [cx + 11, ey + 3]], 7, '#1a1412');
        else oval(cx + look[0] * (mood == 'shock' ? 4 : 2), ey + look[1] * 3, 8, 11 * bl * (mood == 'shock' ? .8 : 1), '#1a1412');
        if (P.lash && mood != 'happy') line([[cx + k * 7, ey - 9], [cx + k * 15, ey - 14]], 4, '#1a1412');
        const by = ey - 28 * (big > 1 ? 1.35 : 1) - talk * 4, w = { worry: 9, sad: 9, shock: 2, flat: 0, smile: 2, happy: 3 }[mood] || 0;
        line([[cx - 15, by + (k > 0 ? -w : w) * (mood == 'smile' || mood == 'happy' ? -.4 : 1)], [cx + 15, by + (k > 0 ? w : -w) * (mood == 'smile' || mood == 'happy' ? -.4 : 1)]], P.brow || P.beard ? 9 : 6, P.old ? '#cfcfcf' : P.style == 'hijab' ? '#2b211c' : shade(P.style == 'cap' ? '#222222' : P.hair, -.15));
        if (P.glasses) { g.beginPath(); g.arc(cx, ey, 23, 0, 7); g.lineWidth = 5; g.strokeStyle = '#efefef'; g.stroke(); }
        if (P.old) line([[cx + k * 20, ey + 4], [cx + k * 28, ey + 10]], 3, sk2);
      }
      if (P.glasses) line([[ex - 6, ey], [ex + 6, ey]], 5, '#efefef');
      path(`M${ex + 4} ${ey + 8} q12 14 -2 18`, sk2, 6);
      if (P.mous) path(`M${ex - 30} ${ey + 42} Q${ex} ${ey + 20} ${ex + 30} ${ey + 42} Q${ex} ${ey + 36} ${ex - 30} ${ey + 42}Z`, P.style == 'cap' ? '#222' : P.hair);
      const mx = ex + 1, my = ey + 48;
      if (talk > .08) { const o2 = 6 + talk * 20; g.fillStyle = '#4a1713'; g.beginPath(); g.ellipse(mx, my, 17 - talk * 3, o2, 0, 0, 7); g.fill(); save(() => { g.clip(); g.fillStyle = '#fff'; g.fillRect(mx - 14, my - o2, 28, 7); }); }
      else if (mood == 'happy') { path(`M${mx - 24} ${my - 8} Q${mx} ${my + 30} ${mx + 24} ${my - 8} Z`, '#4a1713'); path(`M${mx - 20} ${my - 7} h40 q-2 8 -20 8 q-18 0 -20 -8Z`, '#fff'); }
      else if (mood == 'shock') oval(mx, my + 2, 10, 13, '#4a1713');
      else { const c = { smile: 12, flat: 0, worry: -7, sad: -12 }[mood]; path(`M${mx - 18} ${my} Q${mx} ${my + c} ${mx + 18} ${my - (mood == 'worry' ? 4 : 0)}`, P.beard && !P.beardc ? '#e9b9a0' : '#5a2a22', 6); }
    });
    if (o.front) hl = arm(-1, o.lh, shade(P.top, -.22));
    hr = arm(1, o.rh, shade(P.top, -.08));
    if (o.hold) save(() => { g.translate(hr[0], hr[1]); o.hold(); });
    if (o.holdL) save(() => { g.translate(hl[0], hl[1]); o.holdL(); });
  });
}
const mouth = who => { const c = F.cues.find(c => c.parts.some(p => p[2] == who && T >= p[0] - .02 && T < p[1])); if (!c) return 0; const e = F.env[Math.floor(T * 30)] || 0; return clamp(e * 1.1 * (.75 + .25 * Math.sin(T * 41))); };

// ---------------------------------------------------------------- captions
// English is the lesson, so it is big, on chips, with the word to stop on in red. Arabic is plain white below.
function words(s) { let on = false, br = false; const r = []; for (const w of s.split(/\s+/)) { if (w == '|') { br = true; continue; } if (w.startsWith('*')) on = true; const hit = on; if (/\*[^\w]*$/.test(w)) on = false; r.push({ w: w.replace(/\*/g, ''), hit, br }); br = false; } return r; }
function english(s, y, t0, t1, { size = 104, hold = 1, x = W / 2 } = {}) {
  g.font = `800 ${size}px ${EN}`; const ws = words(s).filter(w => w.w != '...' ), pad = size * .2, gapx = size * .13, lh = size * 1.42;
  const lines = [[]]; let wd = 0; ws.forEach((w, i) => { w.i = i; w.n = g.measureText(w.w).width + pad * 2; if (w.br || wd + w.n > 930 && lines.at(-1).length) { lines.push([]); wd = 0; } lines.at(-1).push(w); wd += w.n + gapx; });
  const big = lines.flat().some(w => w.n > 930); if (big) return english(s, y, t0, t1, { size: size * .85, hold, x });
  const step = (t1 - t0) * .8 / ws.length;
  lines.forEach((l, r) => { const tw = l.reduce((a, w) => a + w.n + gapx, -gapx); let cx = x - tw / 2;
    l.forEach(w => { const k = ramp(t0 + w.i * step - .05, .2); if (k > 0) put(cx + w.n / 2, y + (r - (lines.length - 1) / 2) * lh, .55 + .45 * back(k), () => { g.globalAlpha = clamp(k * 2);
      if (w.hit) g.rotate(-.035); rr(-w.n / 2, -size * .6, w.n, size * 1.2, size * .16, w.hit ? RED : LIGHT); text(w.w, 0, size * .03, size, INK, { font: EN, weight: 800 }); }); cx += w.n + gapx; }); });
  return lines.length * lh;
}
function chunks(s) { const w = s.split(' '), r = [[]]; let n = 0; w.forEach((q, i) => { r.at(-1).push(q); n += q.length + 1; const rest = w.slice(i + 1).join(' ').length; if (rest && ((/[.،؟!:]$/.test(q) && n > 9) || (n > 26 && rest > 7))) { r.push([]); n = 0; } }); return r.map(a => a.join(' ')); }
function captions() {
  const i = F.cues.findIndex((c, k) => T >= c.t0 - .05 && T < (F.cues[k + 1] ? Math.min(F.cues[k + 1].t0 - .05, c.t1 + .75) : c.t1 + .6)); if (i < 0) return; const c = F.cues[i];
  if (c.who != 'n') {
    const y = F.enY ? F.enY(c) : 400; const h = english(c.text, y, c.t0, c.t1);
    const k = ramp(c.t0 + .2, .25); if (c.ar && k > 0) save(() => { g.globalAlpha = k; arabic(c.ar, 1500, 54); }); return;
  }
  const cs = chunks(c.text), tot = cs.reduce((a, s) => a + s.length + 2, 0); let acc = 0, pick = cs[0], pt = c.t0;
  for (const s of cs) { const t = c.t0 + (c.t1 - c.t0) * acc / tot; if (T >= t - .04) { pick = s; pt = t; } acc += s.length + 2; }
  const k = ramp(pt - .04, .16); save(() => { g.globalAlpha = .3 + .7 * k; g.translate(0, (1 - out(k)) * 14); arabic(pick, 1500, 62); });
}
function arabic(s, y, size) { g.font = `700 ${size}px ${MIX}`; g.direction = 'rtl'; let w = g.measureText(s).width; if (w > 940) { size *= 940 / w; w = 940; }
  rr(W / 2 - w / 2 - 34, y - size * .86, w + 68, size * 1.72, 26, 'rgba(22,22,22,.9)'); text(s, W / 2, y + 2, size, '#fff', { dir: 'rtl' }); }

// ---------------------------------------------------------------- brand
const ALEF = 'M440 -1490V0H84.4V-1490Z', HAMZA = 'M34.1 583.7V399.9H87.2Q80.6 388.8 75 368.9Q69.5 348.9 69.5 324.6Q69.5 231.6 134.8 176.2Q200.2 120.8 310.9 120.8Q357.4 120.8 399.5 131.9Q441.6 143 474.8 160.7L406.2 324.6Q386.2 315.7 367.4 311.3Q348.6 306.9 328.6 306.9Q295.4 306.9 278.8 320.1Q262.2 333.4 262.2 353.4Q262.2 364.4 270 375.5Q277.7 386.6 297.6 393.2Q317.6 399.9 357.4 399.9H490.3V583.7Z';
function wordmark(x, y, size, c = LIGHT, k = 1) { // centred
  g.font = `800 ${size}px ${EN}`; const a = size * 524 / 2048, n = g.measureText('ngl').width, e = g.measureText('eezy').width, tot = a + n + size * .25 + e; let cx = x - tot / 2;
  put(cx, y, size / 2048, () => { path(ALEF, c); path(HAMZA, c); path(HAMZA, c, 30); });
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.direction = 'ltr'; g.fillStyle = c; g.fillText('ngl', cx + a, y);
  if (k > 0) put(cx + a + n + size * .05, y, 1, () => { g.rotate(-.035); g.fillStyle = RED; g.beginPath(); g.roundRect(0, -size * .81, (e + size * .2) * k, size * 1.07, size * .16); g.fill(); g.clip(); g.font = `800 ${size}px ${EN}`; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = INK; g.fillText('eezy', size * .1, 0); });
}
function endcard() {
  const t = F.speech_end - .15, k = ramp(t, .35); if (k <= 0) return; 
  save(() => { g.fillStyle = INK; g.beginPath(); g.rect(0, H * (1 - out(k)), W, H); g.fill(); g.clip(); 
    wordmark(W / 2, 880, 210, LIGHT, out(ramp(t + .35, .35))); const q = ramp(t + .7, .3); g.globalAlpha = q; text('الإنجليزية لمن يفكّر بالعربية', W / 2, 1140, 58, LIGHT, { weight: 500 }); text('ingleezy.pages.dev', W / 2, 1240, 44, ASH, { weight: 600 }); });
}
// A word on a card. k pops it in.
function card(s, x, y, size, c = LIGHT, k = 1, { ink = INK, tilt = c == RED ? -.035 : 0, dir } = {}) { if (k > 0) put(x, y, back(k), () => { g.font = `800 ${size}px ${MIX}`; const n = g.measureText(s).width; rr(-n / 2 - size * .3, -size * .72, n + size * .6, size * 1.44, size * .2, c); text(s, 0, size * .03, size, ink, { weight: 800, dir }); }, tilt); }
// A red highlighter stroke across the screen, used where the story changes place.
function swipe(t0) { const k = (T - t0 + .22) / .44; if (k <= 0 || k >= 1) return; save(() => { g.translate(W / 2, H / 2); g.rotate(-.12); const w = 1700; g.fillStyle = RED; g.fillRect(-w / 2 + (k < .5 ? 0 : (k - .5) * 2 * w), -1300, k < .5 ? k * 2 * w : w * (1 - (k - .5) * 2), 2600); }); }
function bubble(x, y, w, h, c, tx, ty, r = 44) { poly([[x + (tx > x ? 1 : -1) * w * .12 - 30, y + h / 2 - 12], [x + (tx > x ? 1 : -1) * w * .12 + 34, y + h / 2 - 12], [tx, ty]], c); rr(x - w / 2, y - h / 2, w, h, r, c); }
// Runs the shot whose first line has started. shots: [[cue id, draw, swipe?], ...]
function play(shots) { let i = 0; shots.forEach((s, k) => { if (T >= (k ? (typeof s[0] == 'number' ? s[0] : at(s[0]) - .14) : 0)) i = k; }); const t0 = i ? (typeof shots[i][0] == 'number' ? shots[i][0] : at(shots[i][0]) - .14) : 0; save(() => shots[i][1](T - t0)); shots.forEach((s, k) => k && s[2] && swipe(typeof s[0] == 'number' ? s[0] : at(s[0]) - .14)); }
