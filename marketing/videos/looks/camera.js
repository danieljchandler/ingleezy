// Look: security camera. A real 3D room, filmed from high up in grey-green at 12 frames a second, with live captions in black boxes.
// The film gives views: step(t) places people and the camera, over() draws labels on top.
window.LOOK = (() => {
  const noise = []; let vig, frm, held, heldT = -1; const two = n => String(n).padStart(2, '0');
  const CAM = {
    // corner brackets round something, with its name
    box(x, y, w, h, t, label, c = '#fff', until = 1e9) { const k = Math.min(ramp(t, .3), 1 - ramp(until, .15)); if (k <= 0) return; const e = lerp(1.5, 1, out(k)), a2 = w * e / 2, b2 = h * e / 2, L = Math.min(60, w / 3); g.save(); g.globalAlpha = k; g.strokeStyle = c; g.lineWidth = 7; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(x + a * a2, y + b * (b2 - L)); g.lineTo(x + a * a2, y + b * b2); g.lineTo(x + a * (a2 - L), y + b * b2); g.stroke(); }
      if (label && k > .6) { const z = 46, n = measure(label, z, MF, 700) + 44, x0 = clamp(x + a2 - n + 3, 20, 1060 - n); g.fillStyle = c; g.fillRect(x0, y - b2 - 82, n, 74); put2(label, x0 + n / 2, y - b2 - 44, z, MF, c == RED ? '#fff' : INK, { weight: 700 }); } g.restore(); },
    // black caption boxes, words one by one; the lesson word on red
    live(ws, y, z = 128) { layout(ws, y, z, LF, { weight: 800, gap: .24, lh: 1.24, max: 900 }); for (const w of ws) if (T >= w.t - .04) { g.fillStyle = w.hit ? RED : 'rgba(12,12,12,.92)'; g.fillRect(w.x - w.n / 2 - 20, w.y - z * .62, w.n + 40, z * 1.2); } for (const w of ws) if (T >= w.t - .04) put2(w.w, w.x, w.y, z, LF, '#fff', { weight: 800 }); },
    sub(s, y = 1610, z = 62) { const n0 = measure(s, z, MF, 600); if (n0 > 960) z *= 960 / n0; const n = measure(s, z, MF, 600); g.fillStyle = 'rgba(12,12,12,.92)'; g.fillRect(540 - n / 2 - 28, y - 58, n + 56, 116); put2(s, 540, y, z, MF, '#fff', { weight: 600 }); },
    // one word in a box
    tag(s, x, y, z, t, { red, size = 1 } = {}) { const k = ramp(t, .12); if (k <= 0) return; const ar = /[\u0600-\u06ff]/.test(s), n = measure(s, z, ar ? MF : LF, 800); put(x, y, lerp(1.25, 1, out(k)) * size, () => { g.fillStyle = red ? RED : 'rgba(12,12,12,.92)'; g.fillRect(-n / 2 - z * .17, -z * .62, n + z * .34, z * 1.22); put2(s, 0, ar ? z * .03 : 0, z, ar ? MF : LF, '#fff', { weight: ar ? 700 : 800 }); }); },
    glitch: [], clock: () => [23, 47, 10], name: () => 'CAM 04', exposure: 1.15,
  }; window.CAM = CAM;
  // draws a rendered room into a rectangle, in the camera's colours
  CAM.room = (cv, x, y, w, h) => { const c = frm.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.filter = 'grayscale(1) contrast(1.12)'; c.drawImage(cv, 0, 0, 720, 1280); c.filter = 'none'; c.globalCompositeOperation = 'multiply'; c.fillStyle = '#dfece2'; c.fillRect(0, 0, 720, 1280); c.globalCompositeOperation = 'lighten'; c.fillStyle = '#0d1213'; c.fillRect(0, 0, 720, 1280); const s = Math.max(w / 720, h / 1280), sw = w / s, sh = h / s; g.imageSmoothingQuality = 'high'; g.drawImage(frm, (720 - sw) / 2, (1280 - sh) / 2, sw, sh, x, y, w, h); };
  return { async init() { frm = canvas(720, 1280); held = canvas(W, H);
      for (let n = 0; n < 5; n++) { const k = canvas(540, 960), x = k.getContext('2d'), I = x.createImageData(540, 960); for (let i = 0; i < I.data.length; i += 4) { const v = rnd(i * .37 + n * 91) * 255; I.data[i] = I.data[i + 1] = I.data[i + 2] = v; I.data[i + 3] = 34; } x.putImageData(I, 0, 0); noise.push(k); }
      vig = canvas(W, H); const y = vig.getContext('2d'), q = y.createRadialGradient(540, 960, 560, 540, 960, 1240); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.66)'); y.fillStyle = q; y.fillRect(0, 0, W, H); y.fillStyle = 'rgba(0,0,0,.15)'; for (let i = 0; i < H; i += 6) y.fillRect(0, i, W, 3); },
    frame(film) { const real = T, S = Math.floor(T * 15); T = Math.floor(T * 12) / 12; if (heldT != T) { within(held.getContext('2d'), () => { bg('#0d1012'); film.step(T); }); heldT = T; } g.drawImage(held, 0, 0); T = real; if (film.over) film.over();
      g.globalCompositeOperation = 'overlay'; g.drawImage(noise[S % 5], 0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.drawImage(vig, 0, 0); g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(0, (T * 330) % 2300 - 200, W, 130);
      if (S % 29 == 0 || CAM.glitch.some(t => T > t - .02 && T < t + .16)) for (let i = 0; i < 3; i++) { const y = rnd(S + i * 7) * 1700; g.drawImage(g.canvas, 0, y, W, 60 + 50 * i, 40 * (i % 2 ? -1 : 1), y, W, 60 + 50 * i); }
      if (Math.floor(T * 1.6) % 2 == 0) circ(96, 196, 22, RED); put2('REC', 138, 198, 58, LF, '#fff', { weight: 800, align: 'left' }); put2(CAM.name(), 1010, 198, 50, LF, '#fff', { weight: 700, align: 'right' }); const [h, m, s] = CAM.clock(), q = s + Math.floor(T); put2(`${two(h)}:${two(m + Math.floor(q / 60))}:${two(q % 60)}:${two(Math.floor(T * 25) % 25)}`, 74, 272, 44, LF, 'rgba(255,255,255,.85)', { weight: 600, align: 'left' });
      if (film.top) film.top(); const c = now(); if (c && c.ws) { if (!film.quiet || !film.quiet.includes(c.c.id)) CAM.live(c.ws, film.enY ? film.enY(c.c) : 470); if (T > c.t + .15) CAM.sub(c.ar); } else if (c) CAM.sub(c.ar); } };
})();
