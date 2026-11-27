// Render an episode page to stills or an MP4 segment (frames piped straight into ffmpeg).
//   node engine/render_video.mjs --root <dir served as /> --page <page path under root> --tl <timeline path under root>
//        (--frames 10,200,4000 --out dir/)  |  (--from 0 --to 899 --out seg.mp4)
// GPU (Metal on a Mac) unless CPU=1. Chrome from $CHROME or the default Mac install.
import { chromium } from 'playwright'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
const A = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') ? acc.concat([[v.slice(2), arr[i + 1]]]) : acc), []));
const root = path.resolve(A.root || '.');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(root) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(s); }).listen(0);
await new Promise((r) => srv.on('listening', r));
const args = process.env.CPU ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
const exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const br = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args }); const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message)); pg.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await pg.goto(`http://localhost:${srv.address().port}/${A.page}?tl=/${A.tl}`);
await pg.waitForFunction(() => window.ready || window.err, null, { timeout: 300000 });
const err = await pg.evaluate(() => window.err); if (err) { console.log('page error', err); process.exit(1); }
const grab = (f) => pg.evaluate((f) => { window.renderFrame(f); return document.getElementById('c').toDataURL('image/jpeg', 0.92); }, f);
const t0 = Date.now();
if (A.frames) {
  fs.mkdirSync(A.out, { recursive: true });
  for (const f of A.frames.split(',').map(Number)) fs.writeFileSync(path.join(A.out, `f${String(f).padStart(6, '0')}.jpg`), Buffer.from((await grab(f)).split(',')[1], 'base64'));
  console.log(`stills done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else {
  const from = +A.from, to = +A.to;
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30', A.out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = from; f <= to; f++) {
    const ok = ff.stdin.write(Buffer.from((await grab(f)).split(',')[1], 'base64'));
    if (!ok) await new Promise((r) => ff.stdin.once('drain', r));
    if ((f - from) % 900 === 0) console.log(`frame ${f} / ${to}  ${(((Date.now() - t0) / 1000) / (f - from + 1)).toFixed(3)} s/frame`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log(`done ${to - from + 1} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${A.out}`);
}
await br.close(); srv.close();
