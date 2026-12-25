// Shared by the style samples: which line is being said, and which of its words.
const bark = () => { const a = T - end('a2') - .2; if (a < 0) return 0; const b = [0, .42, .95, 1.35].map(x => a - x).filter(x => x >= 0).pop(); return Math.max(0, 1 - b / .22); };
const said = (id, k = 0) => T >= at(id) + k;
function now() { // {c, words:[{w, hit, t}], ar}
  const i = F.cues.findIndex((c, k) => T >= c.t0 - .05 && T < Math.min(F.cues[k + 1] ? F.cues[k + 1].t0 - .05 : 99, c.t1 + .55)); if (i < 0 || F.cues[i].id == 'b1') return null; const c = F.cues[i];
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
