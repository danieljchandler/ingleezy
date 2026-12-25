// node render.cjs <film> [--stills t1,t2,...|--sheet n]   Draws a film's frames in Chromium and pipes them to ffmpeg.
const { chromium } = require('playwright'), { spawn, execSync } = require('child_process'), fs = require('fs'), path = require('path');
const [name, mode, arg] = process.argv.slice(2), dir = `build/${name}`, FPS = 30, N = 4;
(async () => {
  const d = JSON.parse(fs.readFileSync(`${dir}/cues.json`)), b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const open = async () => { const p = await b.newPage(); p.on('pageerror', e => { console.error(String(e)); process.exitCode = 1; }); await p.goto('file://' + path.resolve('page.html')); await p.addScriptTag({ path: `films/${name}.js` }); await p.evaluate(d => boot(d), d); return p; };
  const buf = async (p, t, q) => Buffer.from((await p.evaluate(([t, q]) => frame(t, q), [t, q])).split(',')[1], 'base64');
  if (mode) { const p = await open(); let ts = mode == '--stills' ? arg.split(',').map(Number) : d.cues.flatMap(c => [c.t0 + (c.t1 - c.t0) * .75]).concat(d.dur - .5);
    fs.rmSync(`${dir}/s`, { recursive: true, force: true }); fs.mkdirSync(`${dir}/s`, { recursive: true }); let i = 0; for (const t of ts) fs.writeFileSync(`${dir}/s/${String(i++).padStart(3, '0')}.jpg`, await buf(p, t, .85));
    const cols = ts.length > 6 ? 7 : ts.length; execSync(`ffmpeg -y -loglevel error -i ${dir}/s/%03d.jpg -vf "scale=${ts.length > 6 ? 300 : 480}:-1,tile=${cols}x${Math.ceil(ts.length / cols)}:padding=6" -frames:v 1 ${dir}/sheet.jpg`); }
  else { const n = Math.round(d.dur * FPS), seg = Math.ceil(n / N);
    await Promise.all([...Array(N).keys()].map(async k => { const p = await open(), f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=pc:out_range=tv', '-threads', '1', `${dir}/p${k}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let i = k * seg; i < Math.min(n, (k + 1) * seg); i++) if (!f.stdin.write(await buf(p, i / FPS))) await new Promise(r => f.stdin.once('drain', r)); f.stdin.end(); await new Promise(r => f.on('close', r)); }));
    fs.writeFileSync(`${dir}/l.txt`, [...Array(N).keys()].map(k => `file p${k}.mp4`).join('\n')); execSync(`ffmpeg -y -loglevel error -f concat -i ${dir}/l.txt -c copy ${dir}/picture.mp4`); }
  await b.close();
})();
