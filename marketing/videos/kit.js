// The drawing kit every film shares: shapes, text, timing, the wordmark and the end card.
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
const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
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

// ---------------------------------------------------------------- captions
// English is the lesson, so it is big, on chips, with the word to stop on in red. Arabic is plain white below.
function words(s) { let on = false, br = false; const r = []; for (const w of s.split(/\s+/)) { if (w == '|') { br = true; continue; } if (w.startsWith('*')) on = true; const hit = on; if (/\*[^\w]*$/.test(w)) on = false; r.push({ w: w.replace(/\*/g, ''), hit, br }); br = false; } return r; }
function chunks(s) { const w = s.split(' '), r = [[]]; let n = 0; let inq = false; w.forEach((q, i) => { if (q[0] == '«') { inq = true; if (n > 20) { r.push([]); n = 0; } } if (q.includes('»')) inq = false; r.at(-1).push(q); n += q.length + 1; const rest = w.slice(i + 1).join(' ').length; if (rest && !inq && ((/[.،؟!:]$/.test(q) && n > 9) || (n > 26 && rest > 7))) { r.push([]); n = 0; } }); return r.map(a => a.join(' ')); }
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
