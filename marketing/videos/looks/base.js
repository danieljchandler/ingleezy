// Shared by all four looks: which line is being said, and which of its words; photographs, torn paper, printed dots, marker strokes.
const said = (id, k = 0) => T >= at(id) + k;
function now() { // {c, words:[{w, hit, t}], ar}
  const i = F.cues.findIndex((c, k) => T >= c.t0 - .05 && T < Math.min(F.cues[k + 1] ? F.cues[k + 1].t0 - .05 : F.speech_end + .1, c.t1 + .75)); if (i < 0) return null; const c = F.cues[i];
  if (c.who == 'n') { const cs = chunks(c.text), tot = cs.reduce((a, s) => a + s.length + 2, 0); let acc = 0, r = null; for (const s of cs) { const t = c.t0 + (c.t1 - c.t0) * acc / tot; if (T >= t - .04) r = { c, ar: s, t }; acc += s.length + 2; } return r; }
  const ws = words(c.text), n = ws.length; return { c, ws: ws.map((w, k) => ({ ...w, t: c.t0 + (c.t1 - c.t0) * .8 * k / n })), ar: c.ar, t: c.t0 };
}
// Lays words out in centred lines. size in px, font = css family. Returns [{w, hit, t, x, y, n}]
function layout(ws, y, size, font, { max = 940, gap = .28, lh = 1.3, x = W / 2, weight = '' } = {}) { g.font = `${weight} ${size}px ${font}`; const L = [[]]; let wd = 0; for (const w of ws) { w.n = g.measureText(w.w).width; if (w.br || wd + w.n > max && L.at(-1).length) { L.push([]); wd = 0; } L.at(-1).push(w); wd += w.n + size * gap; }
  L.forEach((l, r) => { const tw = l.reduce((a, w) => a + w.n + size * gap, -size * gap); let cx = x - tw / 2; for (const w of l) { w.x = cx + w.n / 2; w.y = y + (r - (L.length - 1) / 2) * size * lh; cx += w.n + size * gap; } }); return ws; }
function put2(s, x, y, size, font, c, o = {}) { g.font = `${o.weight || ''} ${size}px ${font}`; g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.direction = /[\u0600-\u06ff]/.test(s) ? 'rtl' : 'ltr'; if (o.stroke) { g.lineJoin = 'round'; g.lineWidth = o.sw; g.strokeStyle = o.stroke; g.strokeText(s, x, y); } g.fillStyle = c; g.fillText(s, x, y); }
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const within = (cx, f) => { const o = g; g = cx; f(); g = o; };
const io = x => { x = clamp(x); return x * x * (3 - 2 * x); };

// The English words the narrator says inside an Arabic line: [{w, t, end}]
const inserts = id => CUE[id].parts.filter(p => p[2] != 'n').map(p => ({ w: p[3].replace(/[.*]/g, ''), t: p[0], end: p[1] }));
const pop = (t, d = .32) => { const k = ramp(t, d); return k <= 0 ? 0 : back(k); };
const from = (id, k = 0) => T >= at(id) - .14 + k;            // has this line's picture started?
const beat = (id, f) => at(id) + (end(id) - at(id)) * f;       // a moment part of the way through a line
const LF = '"Inter Tight"', AF = '"Readex Pro"', MF = `${AF},${LF}`;
const measure = (s, z, f = LF, wt = 800) => { g.font = `${wt} ${z}px ${f}`; return g.measureText(s).width; };
// Shared by the photo styles: loads the cut-out photographs and prints them in different ways.
const PH = {}, tinted = (im, c) => { const k = canvas(im.width, im.height), x = k.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = c; x.fillRect(0, 0, im.width, im.height); return k; };
const loadPhotos = names => Promise.all(names.map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => { PH[n.replace(/-big|-full|\..*/g, m => m[0] == '.' ? '' : m)] = i; ok(); }; i.onerror = no; i.src = 'build/photos/' + n; })));
// A photograph torn out of a magazine: an uneven white paper edge and a soft shadow, drawn once.
function torn(im, w, edge = 16, seed = 1, paper = '#fbf8f1') { const s = w / im.width, h = im.height * s, m = edge * 3, k = canvas(w + m * 2, h + m * 2), x = k.getContext('2d'), sil = tinted(im, paper);
  const e = canvas(k.width, k.height), y = e.getContext('2d'); for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283, r = edge * (.55 + .75 * rnd(Math.floor(i / 3) * 3.1 + seed)); y.drawImage(sil, m + Math.cos(a) * r, m + Math.sin(a) * r, w, h); }
  x.shadowColor = 'rgba(20,14,8,.45)'; x.shadowBlur = 22; x.shadowOffsetY = 14; x.shadowOffsetX = 5; x.drawImage(e, 0, 0); x.shadowColor = 'transparent'; x.drawImage(im, m, m, w, h); return k; }
// The photograph as printed dots in one ink.
function halftone(im, w, { cell = 13, ink = '#161616', angle = .5, gain = 1.12, floor = 0 } = {}) { const h = Math.round(im.height * w / im.width), s = canvas(w, h), x = s.getContext('2d', { willReadFrequently: true }); x.filter = `blur(${cell * .22}px)`; x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, k = canvas(w, h), y = k.getContext('2d'); y.fillStyle = ink; y.beginPath(); const D = Math.hypot(w, h), ca = Math.cos(angle), sa = Math.sin(angle);
  for (let u = -D; u < D; u += cell) for (let v = -D; v < D; v += cell) { const px = u * ca - v * sa, py = u * sa + v * ca; if (px < 0 || py < 0 || px >= w || py >= h) continue; const i = ((py | 0) * w + (px | 0)) * 4; if (d[i + 3] < 120) continue; const l = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255, r = Math.sqrt(clamp((1 - l) * 1.35 - .16)) * cell * .62 * gain; if (r > .6 + floor) { y.moveTo(px + r, py); y.arc(px, py, r, 0, 7); } }
  y.fill(); y.globalCompositeOperation = 'destination-in'; y.drawImage(im, 0, 0, w, h); return k; }
// Two-colour print: shadows in one colour, highlights in the other.
function duotone(im, w, lo, hi, con = 1.5, h = Math.round(im.height * w / im.width)) { const k = canvas(w, h), x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h); const I = x.getImageData(0, 0, w, h), d = I.data; for (let i = 0; i < d.length; i += 4) { let l = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255; l = clamp((l - .42) * con + .5); for (let c = 0; c < 3; c++) d[i + c] = lerp(lo[c], hi[c], l); } x.putImageData(I, 0, 0); return k; }
const pic = (im, x, y, w, r = 0, k = 1) => put(x, y, k, () => { const h = im.height * w / im.width; g.drawImage(im, -w / 2, -h / 2, w, h); }, r);
// Marker strokes that draw themselves, k = 0..1.
function stroke(pts, k, w, c) { if (k <= 0) return; g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = c; const n = Math.max(2, Math.ceil(pts.length * clamp(k))); for (let i = 1; i < n; i++) { g.lineWidth = w * (.8 + .35 * rnd(Math.floor(i / 4) + 3)); g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); } g.restore(); }
const loop = (x, y, a, b, s = 1) => [...Array(61).keys()].map(i => { const q = -2.2 + i / 60 * 7.1; return [x + Math.cos(q) * (a + i * .35) + rnd(s + (i >> 3)) * 5, y + Math.sin(q) * (b + i * .25) + rnd(s + 9 + (i >> 3)) * 5]; });
const curve = (p, q, r, n = 40) => [...Array(n + 1).keys()].map(i => { const t = i / n; return [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * q[0] + t * t * r[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * q[1] + t * t * r[1]]; });
function arrow(p, q, r, k, w, c) { stroke(curve(p, q, r), k / .75, w, c); if (k > .75) { const a = Math.atan2(r[1] - q[1], r[0] - q[0]), z = w * 4.2, e = clamp((k - .75) / .25); for (const s of [-.6, .6]) stroke([r, [r[0] - Math.cos(a + s) * z * e, r[1] - Math.sin(a + s) * z * e]], 1, w, c); } }
