// Screenshots for the art taste round. From this folder: npm install, node test/make-showcase.cjs, node test/shots.cjs [outDir].
// Renders the showcase map with the page as it is on the local main branch ("today") and with the new models, soft shadows and particles, each on and off.
// Every shot uses Reduce motion so the particles and flames hold one pose and the pictures repeat exactly.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http'), { execSync } = require('child_process');
const root = __dirname.replace(/[\\/]test$/, '');
const outDir = process.argv[2] || path.join(root, 'test', 'out', 'shots');
fs.mkdirSync(outDir, { recursive: true }); fs.mkdirSync(path.join(root, 'test', 'out'), { recursive: true });
const todayFile = path.join(root, 'test', 'out', 'today.html');
fs.writeFileSync(todayFile, execSync('git show main:prototypes/spike3d/index.html', { cwd: root, maxBuffer: 1 << 26 }));
const types = { json: 'application/json', js: 'text/javascript', html: 'text/html' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = u === '/__today.html' ? todayFile : path.join(root, u === '/' ? '/index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); res.end(d); } });
}).listen(8124);
// One camera for every picture: from the south, high, looking at the middle of the hall.
const WIDE = { target: [7.6, 0, 3.5], yaw: 1.3, pitch: 1.0, dist: 10.2 };
const CLOSE = [
  ['library', 'shelf and table', { target: [2.4, 0.4, 3.0], yaw: 1.3, pitch: 0.85, dist: 5.6 }],
  ['shrine', 'statue and altar', { target: [4.9, 0.4, 2.7], yaw: 1.3, pitch: 0.85, dist: 5.4 }],
  ['hearth', 'brazier, chest and barrel', { target: [8.4, 0.5, 3.9], yaw: 1.3, pitch: 0.85, dist: 6.2 }],
  ['garden', 'well, tree and boulder', { target: [12.3, 0.5, 3.4], yaw: 1.3, pitch: 0.85, dist: 6.4 }],
];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const errors = [];
  async function open(url, fx) { // fx: { shadows, particles } as 0 or 1; the saved choice in the page is skipped by the URL
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(url + ' ' + m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(url + ' pageerror: ' + e.message));
    await page.route('https://cdnjs.cloudflare.com/**', (r) => r.fulfill({ path: path.join(root, 'node_modules/three/build/three.min.js'), contentType: 'text/javascript' }));
    await page.goto('http://localhost:8124' + url + (fx ? '?shadows=' + fx.shadows + '&particles=' + fx.particles : '')); await page.waitForTimeout(1200);
    await page.setInputFiles('#file', path.join(root, 'maps', 'taste-showcase.json')); await page.waitForTimeout(1500);
    await page.evaluate(() => { document.getElementById('bar').style.display = 'none'; document.getElementById('info').style.display = 'none'; document.getElementById('help').style.display = 'none'; });
    return page;
  }
  const cam = (page, c) => page.evaluate((c) => { const s = Spike.state; s.target.set(c.target[0], c.target[1], c.target[2]); s.yaw = c.yaw; s.pitch = c.pitch; s.dist = c.dist; }, c);
  const shot = async (page, name) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(outDir, name) }); console.log('wrote', name); };
  // before: the page as it is on main
  const old = await open('/__today.html'); await cam(old, WIDE); await shot(old, 'b3d-today.png');
  for (const [id, , c] of CLOSE) { await cam(old, c); await shot(old, 'b3d-today-' + id + '.png'); }
  await old.context().close();
  // after
  const states = [['b3d-models', 0, 0], ['b3d-shadows', 1, 0], ['b3d-particles', 0, 1], ['b3d-shadows-particles', 1, 1]];
  const page = await open('/', { shadows: 0, particles: 0 });
  console.log('fx', await page.evaluate(() => ({ shadows: Spike.fx.shadows, particles: Spike.fx.particles, reduced: Spike.fx.reduced })));
  for (const [name, ao, fx] of states) {
    await page.evaluate(([a, p]) => { Spike.fx.setShadows(!!a); Spike.fx.setParticles(!!p); }, [ao, fx]);
    await cam(page, WIDE); await shot(page, name + '.png');
    for (const [id, , c] of CLOSE) { if (name !== 'b3d-models' && name !== 'b3d-shadows-particles') continue; await cam(page, c); await shot(page, name + '-' + id + '.png'); }
  }
  // Reduce motion off: the particles must actually move between two frames.
  await page.evaluate(() => Spike.fx.setReduced(false)); await cam(page, WIDE);
  const a = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const b = await page.evaluate(() => Spike.fx.sample());
  console.log('particles move when motion is allowed:', JSON.stringify(a) !== JSON.stringify(b), JSON.stringify(a), JSON.stringify(b));
  await page.evaluate(() => Spike.fx.setReduced(true)); await page.waitForTimeout(300); const c1 = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const c2 = await page.evaluate(() => Spike.fx.sample());
  console.log('particles hold still under Reduce motion:', JSON.stringify(c1) === JSON.stringify(c2));
  console.log('errors', JSON.stringify(errors));
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
