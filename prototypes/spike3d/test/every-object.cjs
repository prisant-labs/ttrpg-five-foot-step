// Photographs every catalog object on test/out/every-object.json, one close-up each, so a colour or model change can be compared object by object.
// From this folder: npm install, node test/make-every-object.cjs, then
//   node test/every-object.cjs <outDir> [page.html] [--style parchment]        page.html defaults to index.html; pass a saved copy of an older page to photograph "before".
// --style puts the editor's Style (gridwalk.style) in localStorage, as the editor does: with parchment the page draws the overview in ink (#99), so every object is photographed in ink.
// Every shot uses Reduce motion, so flames and particles hold one pose and the pictures repeat. Playwright's own Chromium with SwiftShader, never Edge.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone } = require('./no-external.cjs');
const root = __dirname.replace(/[\\/]test$/, '');
const si = process.argv.indexOf('--style'), style = si > 0 ? process.argv[si + 1] : null, pos = process.argv.filter((a, i) => i > 1 && !(si > 0 && (i === si || i === si + 1)));
const outDir = path.resolve(pos[0] || path.join(root, 'test', 'out', 'every'));
const pageFile = pos[1] ? path.resolve(pos[1]) : path.join(root, 'index.html');
fs.mkdirSync(outDir, { recursive: true });

// Regression check (#157 review): every object that blocks walking in the editor must be in the viewer's BLOCKS, or Bird's-eye Walk lets the walker pass through it.
// It reads CATALOG from legacy/01-model.js and the BLOCKS / CONNECTORS / TALL lines from the page being photographed. Runs before the browser starts; a failure exits 1.
function checkBlocks() {
  const vm = require('vm'), html = fs.readFileSync(pageFile, 'utf8');
  const cx = { console, window: {}, globalThis: {} }; vm.createContext(cx);
  vm.runInContext(fs.readFileSync(path.join(root, '..', '..', 'legacy', '01-model.js'), 'utf8') + '\n;globalThis.__C = CATALOG;', cx);
  const lines = html.split('\n').filter((l) => /^const (BLOCKS|CONNECTORS) = |^\[[^\]]*\]\.forEach\(\(id\) => BLOCKS\.add\(id\)\)|^Object\.assign\(TALL, /.test(l) || /^const TALL = /.test(l));
  const sx = { BLOCKS: null, CONNECTORS: null, TALL: null }; vm.createContext(sx);
  vm.runInContext(lines.join('\n').replace(/^const /gm, 'var ') + '\n;', sx);
  const BLOCKS = sx.BLOCKS, TALL = sx.TALL, cat = cx.globalThis.__C, byId = Object.fromEntries(cat.map((e) => [e.typeId, e]));
  // Objects the editor blocks that the viewer does not, found on main when this check was added. Listed so the check passes today without changing how they behave; remove an id once it is in BLOCKS.
  const EXCEPTIONS = [];
  const missing = cat.filter((e) => e.blocksMovement && e.category !== 'door' && e.category !== 'creature' && !e.connector && !BLOCKS.has(e.typeId) && !EXCEPTIONS.includes(e.typeId)).map((e) => e.typeId);
  const stale = EXCEPTIONS.filter((id) => BLOCKS.has(id));
  // The Sewers pump house (#157): standing pieces need the editor's sprite height in TALL; the flat silt fan keeps its plate and is in neither list.
  const heights = ['sluice_wheel', 'pump_cylinder', 'outfall_pipe'].filter((id) => !(byId[id] && TALL[id] === byId[id].sprite3d.height));
  if (missing.length || stale.length || heights.length) {
    console.error('FAILED viewer/editor mismatch. Blocking in the editor but not in BLOCKS:', JSON.stringify(missing), '| EXCEPTIONS now in BLOCKS:', JSON.stringify(stale), '| TALL differs from sprite3d.height:', JSON.stringify(heights));
    process.exit(1);
  }
  console.log('blocks check ok:', cat.filter((e) => e.blocksMovement).length, 'blocking objects in the editor, all in BLOCKS or a connector; exceptions', EXCEPTIONS.length);
}
checkBlocks();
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
  await guard(page);
  if (style) await page.addInitScript((s) => { localStorage.setItem('gridwalk.style', JSON.stringify(s)); }, style);
  await page.goto('http://localhost:8125/__page.html'); await page.waitForTimeout(1000);
  await page.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await page.waitForTimeout(2500);
  await page.evaluate(() => { for (const id of ['bar', 'info', 'help']) document.getElementById(id).style.display = 'none'; });
  for (const [id, s] of Object.entries(slots)) {
    await page.evaluate((a) => { const st = Spike.state; st.target.set(a.x, 0.35, a.z); st.yaw = 1.3; st.pitch = 0.9; st.dist = 2.4 + 1.1 * Math.max(a.w, a.h); }, s);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.screenshot({ path: path.join(outDir, id + '.png'), clip: { x: 460, y: 245, width: 360, height: 270 } });
  }
  console.log('photographed', Object.keys(slots).length, 'to', outDir, 'style', style, 'ink', await page.evaluate(() => (Spike.ink ? Spike.ink.on : null)), 'calls', await page.evaluate(() => Spike.info().calls), 'errors', JSON.stringify(errors));
  assertNone();
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
