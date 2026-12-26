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
  await openEdges(page);
  log('errors', errors);
  assertNone();
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });

/** Open floor edges (#63): two pieces of land with a gap between them and one drawn wall on the far one, with walls and then open. Under it lies a level with the near piece and one square in the gap.
    With walls there is no rock and every outline edge has a wall. Open, only the drawn wall stands, a rim of rock hangs under each level (thin where the lower level lies under it or beside it, deep elsewhere),
    a setting with painted walls gets grey rock, and the walker still stops at the edge. A failed check ends the run. */
async function openEdges(page) {
  const must = (name, ok, detail) => { if (!ok) throw new Error('open edges: ' + name + ' ' + JSON.stringify(detail)); console.log('open edges: ' + name); };
  const before = [], note = (e) => before.push(e.message); page.on('pageerror', note);
  const near = (x, y) => y > 0 && y < 4 && x > 0 && x < 5, far = (x, y) => y > 0 && y < 4 && x > 6 && x < 10;
  const level = (id, elevation, openEdges, land, edges) => ({ id, name: id, elevation, width: 11, height: 5, objects: [], edges,
    cells: Array.from({ length: 5 }, (_, y) => Array.from({ length: 11 }, (_, x) => (land(x, y) ? { terrainId: 'stone', passable: true, difficult: false, note: '' } : null))),
    lighting: Object.assign({ ambient: null, fogColor: null, fogDensity: null, openSky: null }, openEdges ? { openEdges: true } : {}) });
  const load = async (name, open, settingId) => {
    const map = { schemaVersion: 2, id: 'gap', name, settingId: settingId || 'sky_island', gridFeetPerCell: 5, seed: 'gap',
      levels: [level('ground', 0, open, (x, y) => near(x, y) || (x === 6 && y === 2), []), level('above', 20, open, (x, y) => near(x, y) || far(x, y), [{ x: 10, y: 2, side: 'w', type: 'wall' }])] };
    await page.setInputFiles('#file', { name: 'gap.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(map)) });
    await page.waitForFunction((n) => Spike.world.map.name === n, name, { timeout: 15000 }); await page.waitForTimeout(800);
    return page.evaluate(() => Spike.world.levels.map((lv) => ({ walls: lv.group.children.filter((c) => c.isInstancedMesh && c.material === lv.wallMat).reduce((n, c) => n + c.count, 0), rim: lv.group.children.filter((c) => c.userData.rim).map((c) => {
      const p = c.geometry.getAttribute('position'), deep = {}; // by the depth of the built faces, and not only by what build.ts says of them
      for (let i = 0; i < p.count; i += 6) { let low = 9; for (let k = i; k < i + 6; k++) low = Math.min(low, p.getY(k)); const d = Math.round(-low * 100) / 100; deep[d] = (deep[d] || 0) + 1; }
      return { thin: deep[0.2] || 0, deep: deep[1.5] || 0, faces: p.count / 6, rock: c.userData.rim.rock.join(' ') };
    }) })));
  };
  const walls = await load('With walls', false);
  must('with walls, the walls stand round all the land and there is no rock', walls.every((l) => !l.rim.length) && walls[0].walls === 18 && walls[1].walls === 26, walls); // the sides of each outline; the drawn wall is one of the 26
  const rock = async (name, settingId) => (await load(name, true, settingId))[1].rim[0]?.rock, grey = '#8a8782 #55524d';
  for (const id of ['town', 'manor', 'fey_glade']) { const got = await rock('Rock of ' + id, id); must('the rock of ' + id + ' is grey, not the paint or the leaves of its walls', got === grey, got); }
  const open = await load('Open drop', true), shape = open.map((l) => l.rim.map((r) => [r.thin, r.deep, r.faces]));
  must('open, only the drawn wall stands', open[0].walls === 0 && open[1].walls === 1, open);
  must('under the lowest level every face is deep; above it, a face is thin where the lower level lies under it or beside it', JSON.stringify(shape) === JSON.stringify([[[0, 18, 18]], [[15, 11, 26]]]), open);
  must('the rock of a sky island has the colours of its walls', open[1].rim[0].rock === '#9d9c99 #686e7a', open[1].rim[0]);
  await page.click('#bWalk'); await page.waitForFunction(() => Spike.state.mode === 'walk'); await page.waitForTimeout(800);
  await page.evaluate(() => Object.assign(Spike.state.P, { x: 3.5, z: 2.5, a: 0, pitch: -0.1, vx: 0, vz: 0 }));
  await page.keyboard.down('w'); await page.waitForFunction(() => Spike.state.P.x > 4.6, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1200); await page.keyboard.up('w');
  const x = await page.evaluate(() => Spike.state.P.x);
  must('the walker stops at the open edge, as at a wall', x > 4.6 && x < 5, x);
  await page.evaluate(() => Object.assign(Spike.state.P, { x: 2.5, z: 2.5, a: 0, pitch: -0.25, vx: 0, vz: 0 })); await page.waitForTimeout(600);
  await page.screenshot({ path: root + '/test/out/10-open-edges.png' });
  page.off('pageerror', note); must('no errors on the way', !before.length, before);
}
