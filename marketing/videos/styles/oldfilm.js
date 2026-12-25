// Silent cinema: black-and-white photographs that flicker, and title cards that carry the English.
window.SAMPLE = (() => {
  const EF = '"Playfair"', AF = '"Amiri"', WH = '#EFE9DA'; let car, dog, grain = [], street, vig;
  const cardText = (s, x, y, z, c = WH) => put2(s, x, y, z, `${EF},${AF}`, c, { weight: 700 });
  function card(ws, arab) { bg('#0d0c0b'); g.strokeStyle = WH; g.lineWidth = 7; g.strokeRect(80, 330, 920, 1260); g.lineWidth = 2; g.strokeRect(100, 350, 880, 1220); for (const [x, y, sx, sy] of [[100, 350, 1, 1], [980, 350, -1, 1], [100, 1570, 1, -1], [980, 1570, -1, -1]]) save(() => { g.translate(x, y); g.scale(sx, sy); g.lineWidth = 4; g.fillStyle = '#0d0c0b'; g.fillRect(-26, -26, 100, 100); for (const r of [70, 48, 26]) { g.beginPath(); g.arc(0, 0, r, 0, 1.571); g.stroke(); } g.beginPath(); g.moveTo(0, 104); g.lineTo(0, 0); g.lineTo(104, 0); g.stroke(); });
    if (ws) { layout(ws, 830, 190, EF, { weight: 700, gap: .26, lh: 1.16, max: 800 }); for (const w of ws) { g.globalAlpha = ramp(w.t - .05, .14); cardText(w.w, w.x, w.y, 190); if (w.hit) { const k = out(ramp(w.t + .15, .35)); g.fillStyle = '#FF2D3D'; g.fillRect(w.x - w.n / 2, w.y + 100, w.n * k, 12); } g.globalAlpha = 1; } g.fillStyle = WH; g.fillRect(440, 1290, 200, 3); circ(540, 1291, 9, WH); }
    if (arab) cardText(arab, 540, ws ? 1410 : 960, ws ? 76 : 110); }
  const iris = (x, y, r) => { g.fillStyle = '#0d0c0b'; g.beginPath(); g.rect(0, 0, W, H); g.moveTo(x + Math.max(0, r), y); g.arc(x, y, Math.max(0, r), 0, 7, true); g.fill('evenodd'); };
  const sub = s => { cardText(s, 540, 1700, 74); };
  const photo = (im, cx, cy, z) => { const w = 1920 * z; g.drawImage(im, 540 - cx * w, 880 - cy * w, w, w); };
  return { async init() { await loadPhotos(['car-big.png', 'dog1-full.jpg', 'dog2-full.jpg']); const lo = [20, 18, 16], hi = [236, 230, 214]; dog = duotone(PH['dog2-full'], 1920, lo, hi, 1.35); car = duotone(PH['car-big'], 1200, lo, hi, 1.35); const s = canvas(1160, 2000), x = s.getContext('2d'); x.filter = 'blur(5px)'; x.drawImage(PH['dog1-full'], 0, 330, 800, 1380, -20, -20, 1200, 2040); street = duotone(s, 1160, lo, hi, 1.25); // the empty side of the photograph, as a road
      for (let n = 0; n < 4; n++) { const k = canvas(540, 960), x = k.getContext('2d'), I = x.createImageData(540, 960); for (let i = 0; i < I.data.length; i += 4) { const v = Math.random() * 255; I.data[i] = I.data[i + 1] = I.data[i + 2] = v; I.data[i + 3] = 44; } x.putImageData(I, 0, 0); grain.push(k); }
      vig = canvas(1080, 1920); const y = vig.getContext('2d'), q = y.createRadialGradient(540, 900, 420, 540, 900, 1150); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.88)'); y.fillStyle = q; y.fillRect(0, 0, W, H); },
    draw() { const S = Math.floor(T * 16), b = bark(), c = now(), h2 = at('h2'), a1 = at('a1'), a2 = at('a2'), e2 = end('a2'), t2 = a1 + 1.35; bg('#0d0c0b');
      save(() => { g.translate((rnd(S) - .5) * 4, (rnd(S + 40) - .5) * 7);
        const road = (x, y, w) => { g.drawImage(street, -40, -40); g.save(); g.filter = 'blur(14px)'; g.fillStyle = 'rgba(8,7,6,.6)'; g.beginPath(); g.ellipse(x, y + w * .24, w * .45, 40, 0, 0, 7); g.fill(); g.restore(); pic(car, x, y, w); };
        if (T < h2 - .12) { road(lerp(-500, 520, out(clamp(T / 1.7))), 1060 + (T < 1.7 ? Math.sin(S * 2) * 4 : 0), 900); g.drawImage(vig, 0, 0); if (T < .9) iris(540, 960, T * 1300); if (c) sub(c.ar); }
        else if (T < a1 - .1) card(c && c.ws ? c.ws : null, F.cues.find(q => q.id == 'h2').ar);
        else if (T < t2) { road(500, 1060, 1000 + (T - a1) * 40); g.drawImage(vig, 0, 0); if (c) sub(c.ar); }
        else if (T < a2 - .12) { photo(dog, .66, .5, 1 + (T - t2) * .07); g.drawImage(vig, 0, 0); iris(540, 800, lerp(1300, 470, io(ramp(t2 + .9, .8)))); if (c) sub(c.ar); }
        else if (T < e2 + .1) card(c && c.ws ? c.ws : null, F.cues.find(q => q.id == 'a2').ar);
        else { const z = 1.15 + b * .07; photo(dog, .67, .44 + b * .015, z); g.drawImage(vig, 0, 0); [0, .42, .95, 1.35].forEach((q, i) => { if (T >= e2 + .2 + q) cardText('Woof!', [290, 770, 330, 750][i], [290, 420, 1500, 1640][i], 150); }); } });
      g.fillStyle = `rgba(255,250,235,${rnd(S + 3) * .07})`; g.fillRect(0, 0, W, H); g.fillStyle = `rgba(0,0,0,${rnd(S + 8) * .16})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'overlay'; g.drawImage(grain[S % 4], 0, 0, W, H); g.globalCompositeOperation = 'source-over'; for (let i = 0; i < 3; i++) if (rnd(S * 3 + i) > .45) { const x = rnd(Math.floor(S / 6) + i * 7) * W; g.fillStyle = `rgba(255,250,235,${.12 + rnd(S + i) * .25})`; g.fillRect(x + (rnd(S + i) - .5) * 4, 0, 2, H); } for (let i = 0; i < 5; i++) circ(rnd(S * 7 + i) * W, rnd(S * 11 + i) * H, rnd(S + i * 3) * 6, i % 2 ? 'rgba(0,0,0,.7)' : 'rgba(255,250,235,.6)'); } };
})();
