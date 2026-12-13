// Photographs every catalog object on test/out/every-object.json, one close-up each, so a colour or model change can be compared object by object.
// From this folder: npm install, node test/make-every-object.cjs, then
//   node test/every-object.cjs <outDir> [page.html]        page.html defaults to index.html; pass a saved copy of an older page to photograph "before".
// Every shot uses Reduce motion, so flames and particles hold one pose and the pictures repeat. Playwright's own Chromium with SwiftShader, never Edge.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const root = __dirname.replace(/[\\/]test$/, '');
const outDir = path.resolve(process.argv[2] || path.join(root, 'test', 'out', 'every'));
const pageFile = process.argv[3] ? path.resolve(process.argv[3]) : path.join(root, 'index.html');
fs.mkdirSync(outDir, { recursive: true });
const slots = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'every-object.slots.json'), 'utf8'));
const types = { json: 'application/json', js: 'text/javascript', html: 'text/html' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = u === '/__page.html' ? pageFile : path.join(root, u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); res.end(d); } });
}).listen(8125);
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('https://cdnjs.cloudflare.com/**', (r) => r.fulfill({ path: path.join(root, 'node_modules/three/build/three.min.js'), contentType: 'text/javascript' }));
  await page.goto('http://localhost:8125/__page.html'); await page.waitForTimeout(1000);
  await page.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await page.waitForTimeout(2500);
  await page.evaluate(() => { for (const id of ['bar', 'info', 'help']) document.getElementById(id).style.display = 'none'; });
  for (const [id, s] of Object.entries(slots)) {
    await page.evaluate((a) => { const st = Spike.state; st.target.set(a.x, 0.35, a.z); st.yaw = 1.3; st.pitch = 0.9; st.dist = 2.4 + 1.1 * Math.max(a.w, a.h); }, s);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.screenshot({ path: path.join(outDir, id + '.png'), clip: { x: 460, y: 245, width: 360, height: 270 } });
  }
  console.log('photographed', Object.keys(slots).length, 'to', outDir, 'errors', JSON.stringify(errors));
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
