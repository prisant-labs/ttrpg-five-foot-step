// Browser check of the 3D spike. From the repository root: node e2e/birdseye-smoke.cjs. The page is the Vite build (dist/birdseye/, npm run build first) and imports three.js into its own script, and the test fails on any request to another host.
// Playwright is resolved from the repo root, so run npm install there first.
const PORT = Number(process.env.FFS_E2E_PORT) || 8123; // set FFS_E2E_PORT to run beside another script
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone, birdseyeServer } = require('./birdseye-lib/no-external.cjs');
require('./birdseye-lib/progress.cjs').heartbeat('smoke'); // a line every 30 s of silence, so a stall shows in the CI log
const root = path.resolve(__dirname, '..', 'prototypes', 'spike3d');
fs.mkdirSync(path.join(root, 'test', 'out'), { recursive: true });
const srv = birdseyeServer(PORT); // the Vite build: dist/birdseye/ and dist/assets/ (npm run build first)
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await guard(page);
  await page.goto('http://localhost:' + PORT + '/'); await page.waitForTimeout(2500);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  log('over', await G(() => Spike.info()));
  await page.screenshot({ path: root + '/test/out/1-overview.png' });
  await page.click('#bExplode'); await page.waitForTimeout(900); await page.screenshot({ path: root + '/test/out/2-exploded.png' });
  await page.click('#bExplode');
  await page.click('#bWalk'); await page.waitForTimeout(1500);
  log('walk', await G(() => Spike.info()));
  await page.screenshot({ path: root + '/test/out/3-walk.png' });
  await page.keyboard.down('w'); await page.waitForTimeout(900); await page.keyboard.up('w');
  for (const a of [0, 1.57, 3.14, 4.71]) { await G((x) => { Spike.state.P.a = x; }, a); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); }
  log('standable-after-walls', await G(() => { const i = Spike.info(); return Spike.canStand(i.x, i.z); }));
  // stand in front of a closed, unlocked door and use it
  log('door', await G(() => { const lv = Spike.world.levels[Spike.state.level], L = lv.L; for (const d of lv.doors.values()) { const e = d.e; if (e.state !== 'closed') continue; const P = Spike.state.P; if (e.side === 'n') { if (!L.cells[e.y] || !L.cells[e.y][e.x]) continue; P.x = e.x + 0.5; P.z = e.y + 0.55; P.a = -Math.PI / 2; } else { if (!L.cells[e.y][e.x]) continue; P.x = e.x + 0.55; P.z = e.y + 0.5; P.a = Math.PI; } const before = Spike.doorAhead(); Spike.interact(); const after = Spike.doorAhead(); return { variant: e.variant, before, after, blocked: (e.side === 'n' ? lv.nav.bn : lv.nav.bw)[d.idx] }; } return null; }));
  await page.waitForTimeout(900); await page.screenshot({ path: root + '/test/out/4-door-open.png' });
  log('prompt', await page.textContent('#prompt'));
  // travel through a linked connector
  log('travel', await G(() => { const lv = Spike.world.levels[Spike.state.level], c = lv.L.objects.find((o) => o.props.linkedObjectId); Spike.state.P.x = c.x + 0.5; Spike.state.P.z = c.y + 0.5; const from = Spike.state.level; Spike.interact(); return { type: c.typeId, from }; }));
  await page.waitForTimeout(1400);
  log('arrived', await G(() => Spike.info()));
  await page.screenshot({ path: root + '/test/out/5-level2.png' });
  await page.selectOption('#selMap', 'millbrook-market'); await page.waitForTimeout(2000); await page.screenshot({ path: root + '/test/out/6-village-over.png' });
  await page.click('#bWalk'); await page.waitForTimeout(1500); await page.keyboard.down('w'); await page.waitForTimeout(600); await page.keyboard.up('w'); await page.screenshot({ path: root + '/test/out/7-village-walk.png' });
  log('village', await G(() => Spike.info()));
  for (const id of ['thornwood-hollow', 'leaning-spire', 'st-orrins-rest']) { await page.selectOption('#selMap', id); await page.waitForTimeout(2500); await page.screenshot({ path: root + '/test/out/9-' + id + '.png' }); }
  await page.selectOption('#selMap', 'gilded-gull'); await page.waitForTimeout(2000); await page.click('#bExplode'); await page.waitForTimeout(600); await page.screenshot({ path: root + '/test/out/8-ship.png' });
  log('ship', await G(() => Spike.info()));
  log('errors', errors);
  assertNone();
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
