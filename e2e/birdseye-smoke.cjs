// Browser check of the 3D spike. From the repository root: node e2e/birdseye-smoke.cjs. The page is the Vite build (dist/birdseye/, npm run build first) and imports three.js into its own script, and the test fails on any request to another host.
// Playwright is resolved from the repo root, so run npm install there first.
const PORT = Number(process.env.FFS_E2E_PORT) || 8123; // set FFS_E2E_PORT to run beside another script
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone, birdseyeServer, hookRenderer } = require('./birdseye-lib/no-external.cjs');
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
  await tallWindow(browser, errors);
  log('errors', errors);
  assertNone();
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });

/** A phone held upright (#301): the overview of a map opens with all the floor of its level in the picture, also after the rise out of the editor's map and with the levels
    side by side, however large the map. The wheel can always go back out to that view, and until the DM moves it, it follows a change of level and a turn of the phone. A wide
    window (the editor's, when the view sits inside it), and a tall one that shows it all already, open as before: the camera looks at the middle of the grid from 1.15 times its longer side.
    A failed check ends the run. */
async function tallWindow(browser, errors) {
  const must = (name, ok, detail) => { if (!ok) throw new Error('tall window: ' + name + ' ' + JSON.stringify(detail)); console.log('tall window: ' + name); };
  // A grid of 30 by 30 squares with a room of 8 by 7 on each level, near one corner or in the middle.
  const map = (x0, z0, levels) => ({ name: 'One room', settingId: 'dungeon', levels: Array.from({ length: levels }, (_, i) => ({ id: 'l' + i, name: 'Level ' + (i + 1), elevation: i * 10, width: 30, height: 30, edges: [], objects: [],
    cells: Array.from({ length: 30 }, (_, y) => Array.from({ length: 30 }, (_, x) => (x >= x0 && x < x0 + 8 && y >= z0 && y < z0 + 7 ? { terrainId: 'stone', passable: true, difficult: false, note: '' } : null))) })) });
  // Levels of one size with floor all over; and two levels whose rooms lie near opposite corners.
  const full = (side, levels) => ({ name: 'Large', settingId: 'dungeon', levels: Array.from({ length: levels }, (_, i) => ({ id: 'l' + i, name: 'Level ' + (i + 1), elevation: i * 10, width: side, height: side, edges: [], objects: [],
    cells: Array.from({ length: side }, () => Array(side).fill({ terrainId: 'stone' })) })) });
  const apart = { ...map(1, 1, 2), levels: [map(1, 1, 1).levels[0], { ...map(21, 22, 1).levels[0], id: 'l1', name: 'Level 2', elevation: 10 }] };
  /** Opens the page on `m` as the editor hands it over, and measures where the corners of the floor on each level show: 1 is the edge of the picture, and `deep` above 1
      is beyond the camera's far plane, where nothing is drawn. */
  const open = async (size, m, query, shot) => {
    const context = await browser.newContext({ viewport: size, hasTouch: true }), page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await guard(page);
    await page.addInitScript((hand) => localStorage.setItem('gridwalk.handoff3d', hand), JSON.stringify({ at: Date.now(), level: 0, json: JSON.stringify(m) }));
    await page.goto('http://localhost:' + PORT + '/?from=editor' + query);
    await hookRenderer(page, 'overview');
    await page.waitForFunction(() => window.Spike.world && !window.Spike.lift.on && window.__cam, null, { timeout: 60000 });
    await page.waitForTimeout(600);
    const read = () => page.evaluate(() => {
      const s = Spike.state, cam = window.__cam; cam.updateMatrixWorld();
      let deep = -1;
      const reach = Spike.world.levels.map((lv) => {
        let most = 0;
        lv.L.cells.forEach((line, z) => line.forEach((c, x) => { if (c) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const v = lv.group.position.clone(); v.x += x + dx; v.z += z + dz; v.project(cam); most = Math.max(most, Math.abs(v.x), Math.abs(v.y)); if (lv.group.visible) deep = Math.max(deep, v.z); } }));
        return +most.toFixed(3);
      });
      return { x: s.target.x, z: s.target.z, dist: s.dist, level: s.level, reach, deep, far: cam.far };
    });
    const got = await read();
    if (shot) await page.screenshot({ path: root + '/test/out/' + shot + '.png' });
    return { page, context, read, got };
  };
  const phone = { width: 390, height: 844 }, plain = (s) => s.x === 15 && s.z === 15 && Math.abs(s.dist - 34.5) < 1e-9;
  let v = await open(phone, map(1, 1, 1), '', 't1-tall-corner');
  must('a room near a corner of the map is all in the picture, with a small margin', v.got.reach[0] <= 0.93 && v.got.reach[0] >= 0.85, v.got);
  must('the far plane stays at 300 where that is enough', v.got.far === 300, v.got);
  await v.page.evaluate(() => { Spike.state.target.x += 3; Spike.state.dist = 20; });
  await v.page.waitForTimeout(600);
  let now = await v.read();
  must('after that the view is the DM\'s: it stays where the DM puts it', now.dist === 20 && Math.abs(now.x - v.got.x - 3) < 1e-9, now);
  await v.context.close();
  v = await open(phone, map(1, 1, 1), '&embed=1&lift=20,30,12', 't2-tall-lift');
  must('it is all in the picture after the rise out of the editor\'s map', v.got.reach[0] <= 0.93, v.got);
  await v.context.close();
  v = await open(phone, map(1, 1, 2), '&levels=side', 't3-tall-side');
  must('with the levels side by side, the whole row is in the picture', v.got.reach.every((r) => r <= 0.93), v.got);
  await v.context.close();
  const narrow = { width: 320, height: 844 }; // a narrower screen needs a longer way back
  for (const [what, m, query] of [['a level of 100 by 100 squares', full(100, 1), ''], ['a level of 200 by 200 squares', full(200, 1), ''], ['three levels of 100 by 100 squares side by side', full(100, 3), '&levels=side']]) {
    v = await open(narrow, m, query, null);
    must(what + ' opens whole: in the picture, and none of it beyond the far plane', v.got.reach.every((r, i) => (query || i === 0 ? r <= 0.93 : true)) && v.got.deep < 1 && v.got.far > 300, v.got);
    await v.page.mouse.move(195, 400); await v.page.mouse.wheel(0, -120);
    for (let i = 0; i < 4; i++) await v.page.mouse.wheel(0, 500);
    await v.page.waitForTimeout(600);
    now = await v.read();
    must(what + ': after zooming in, the wheel goes out to the opening view again, and no further', Math.abs(now.dist - v.got.dist) < 1e-6, { opened: v.got.dist, now: now.dist });
    await v.context.close();
  }
  // Until the DM touches the view, it follows the level and the window.
  v = await open(phone, apart, '', null);
  const level = async (n) => { await v.page.locator('#levels button').nth(n).click(); await v.page.waitForTimeout(600); return v.read(); };
  const turn = async (size) => { await v.page.setViewportSize(size); await v.page.waitForTimeout(800); return v.read(); };
  now = await level(1);
  must('a view that the DM has not touched is fitted again to the next level', now.level === 1 && now.reach[1] <= 0.93 && now.reach[1] >= 0.85, now);
  now = await turn({ width: 844, height: 390 });
  must('turned wide, it is the view that the map opens with on a wide window', plain(now), now);
  now = await turn(phone);
  must('turned back, it is fitted again', now.reach[1] <= 0.93 && now.reach[1] >= 0.85, now);
  await v.page.mouse.move(195, 400); await v.page.mouse.wheel(0, -120); await v.page.mouse.wheel(0, 120); await v.page.mouse.wheel(0, -60); await v.page.waitForTimeout(600);
  const mine = await v.read(), same = (s) => Math.abs(s.x - mine.x) < 1e-9 && Math.abs(s.z - mine.z) < 1e-9 && Math.abs(s.dist - mine.dist) < 1e-9;
  now = await level(0);
  must('once the DM has zoomed, a change of level leaves the view alone', now.level === 0 && same(now), { mine, now });
  now = await turn({ width: 844, height: 390 });
  must('and so does a turn of the phone', same(now), { mine, now });
  await v.context.close();
  v = await open(phone, map(11, 11, 1), '', null);
  must('a view that shows all of the floor already is as before', v.got.reach[0] <= 1 && plain(v.got), v.got);
  await v.context.close();
  v = await open({ width: 844, height: 390 }, map(1, 1, 1), '', null);
  must('a wide window opens as before', plain(v.got), v.got);
  await v.context.close();
  // Inside the editor the window is the editor's, not the view's own frame: a page stands in for the editor, with the view in a frame of another shape.
  const inside = async (size, frame, m) => {
    const context = await browser.newContext({ viewport: size }), page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await guard(page);
    await page.addInitScript((hand) => localStorage.setItem('gridwalk.handoff3d', hand), JSON.stringify({ at: Date.now(), level: 0, json: JSON.stringify(m) }));
    await page.goto('http://localhost:' + PORT + '/maps/sunken-keep.json');
    await page.evaluate((f) => { const el = document.createElement('iframe'); el.style.cssText = 'border:0;width:' + f.width + 'px;height:' + f.height + 'px'; el.src = '/?from=editor&embed=1'; document.body.replaceChildren(el); }, frame);
    await page.waitForFunction(() => { const w = document.querySelector('iframe').contentWindow; return !!(w.Spike && w.Spike.world); }, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    const got = await page.evaluate(() => { const s = document.querySelector('iframe').contentWindow.Spike.state; return { x: s.target.x, z: s.target.z, dist: s.dist }; });
    await context.close();
    return got;
  };
  let got = await inside({ width: 1024, height: 768 }, { width: 500, height: 700 }, map(1, 1, 1));
  must("in a wide editor window, a tall frame opens as before", plain(got), got);
  got = await inside({ width: 600, height: 900 }, { width: 500, height: 420 }, map(22, 0, 1)); // a room that even a wide frame cuts in the plain view
  must('in a tall editor window, a frame that is wider than high is fitted too', !plain(got), got);
}

/** Open floor edges (#63): four pieces of land and one drawn wall on the far one, with walls and then open. Under them lies a level with the near piece, less its first corner, and one square in the gap. That square lies directly beside
    the islet, which touches the far piece at a corner only, and one square away from the far piece. A third level, the lowest, has floor under the single square only.
    With walls there is no rock and every outline edge has a wall. Open, only the drawn wall stands, a rim of rock hangs under each level, and all of it under one piece of land has one depth: thin when a lower level has floor under the
    piece or directly beside it, deep otherwise. So the near piece is thin over the missing corner too. A setting with painted walls gets grey rock, and the walker still stops at the edge. A failed check ends the run. */
async function openEdges(page) {
  const must = (name, ok, detail) => { if (!ok) throw new Error('open edges: ' + name + ' ' + JSON.stringify(detail)); console.log('open edges: ' + name); };
  const before = [], note = (e) => before.push(e.message); page.on('pageerror', note);
  const near = (x, y) => y > 0 && y < 4 && x > 0 && x < 5, far = (x, y) => y > 0 && y < 4 && x > 7 && x < 11, islet = (x, y) => (x === 6 && y === 3) || (y === 4 && (x === 6 || x === 7)), single = (x, y) => x === 0 && y === 5, pieces = { near, islet, far, single };
  const level = (id, elevation, openEdges, land, edges) => ({ id, name: id, elevation, width: 12, height: 6, objects: [], edges,
    cells: Array.from({ length: 6 }, (_, y) => Array.from({ length: 12 }, (_, x) => (land(x, y) ? { terrainId: 'stone', passable: true, difficult: false, note: '' } : null))),
    lighting: Object.assign({ ambient: null, fogColor: null, fogDensity: null, openSky: null }, openEdges ? { openEdges: true } : {}) });
  const load = async (name, open, settingId) => {
    const map = { schemaVersion: 2, id: 'gap', name, settingId: settingId || 'sky_island', gridFeetPerCell: 5, seed: 'gap',
      levels: [level('ground', 0, open, (x, y) => (near(x, y) && !(x === 1 && y === 1)) || (x === 6 && y === 2), []), level('above', 20, open, (x, y) => near(x, y) || islet(x, y) || far(x, y) || single(x, y), [{ x: 11, y: 2, side: 'w', type: 'wall' }]), level('deep', -20, open, single, [])] };
    await page.setInputFiles('#file', { name: 'gap.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(map)) });
    await page.waitForFunction((n) => Spike.world.map.name === n, name, { timeout: 15000 }); await page.waitForTimeout(800);
    return page.evaluate(() => Spike.world.levels.map((lv) => ({ walls: lv.group.children.filter((c) => c.isInstancedMesh && c.material === lv.wallMat).reduce((n, c) => n + c.count, 0), rim: lv.group.children.filter((c) => c.userData.rim).map((c) => {
      const p = c.geometry.getAttribute('position'), n = c.geometry.getAttribute('normal'), faces = []; // each built face as the square it hangs from and its depth, and not what build.ts says of it
      for (let i = 0; i < p.count; i += 6) { let low = 9, x = 0, z = 0; for (let k = i; k < i + 6; k++) { low = Math.min(low, p.getY(k)); x += p.getX(k) / 6; z += p.getZ(k) / 6; } faces.push([Math.floor(x - n.getX(i) / 2), Math.floor(z - n.getZ(i) / 2), Math.round(-low * 100) / 100]); }
      return { faces, rock: c.userData.rim.rock.join(' ') };
    }) })));
  };
  const walls = await load('With walls', false);
  must('with walls, the walls stand round all the land and there is no rock', walls.every((l) => !l.rim.length) && walls[0].walls === 18 && walls[1].walls === 38 && walls[2].walls === 4, walls); // the sides of each outline (14 and 4; 14, 8, 12 and 4; 4); the drawn wall is one of the 38
  const rock = async (name, settingId) => (await load(name, true, settingId))[1].rim[0]?.rock, grey = '#8a8782 #55524d';
  for (const id of ['town', 'manor', 'fey_glade']) { const got = await rock('Rock of ' + id, id); must('the rock of ' + id + ' is grey, not the paint or the leaves of its walls', got === grey, got); }
  const open = await load('Open drop', true), count = (faces) => faces.reduce((n, [, , d]) => Object.assign(n, { [d]: (n[d] || 0) + 1 }), {}), hung = open.map((l) => l.rim.flatMap((r) => r.faces));
  must('open, only the drawn wall stands', open[0].walls === 0 && open[1].walls === 1 && open[2].walls === 0, open);
  must('where no lower level is under it or beside it, the rock is deep on all sides', JSON.stringify([count(hung[0]), count(hung[2])]) === '[{"1.5":18},{"1.5":4}]', [hung[0], hung[2]]);
  const above = Object.fromEntries(Object.entries(pieces).map(([name, on]) => [name, count(hung[1].filter(([x, y]) => on(x, y)))])), want = { near: { 0.2: 14 }, islet: { 0.2: 8 }, far: { 1.5: 12 }, single: { 0.2: 4 } }; // sides of each depth
  must('above it, each piece of land has rock of one depth: thin over any lower level or directly beside it, deep elsewhere', JSON.stringify(above) === JSON.stringify(want) && hung[1].length === 38, above);
  must('the rock of a sky island has the colours of its walls', open[1].rim[0].rock === '#9d9c99 #686e7a', open[1].rim[0].rock);
  await page.click('#bWalk'); await page.waitForFunction(() => Spike.state.mode === 'walk'); await page.waitForTimeout(800);
  await page.evaluate(() => Object.assign(Spike.state.P, { x: 3.5, z: 2.5, a: 0, pitch: -0.1, vx: 0, vz: 0 }));
  await page.keyboard.down('w'); await page.waitForFunction(() => Spike.state.P.x > 4.6, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1200); await page.keyboard.up('w');
  const x = await page.evaluate(() => Spike.state.P.x);
  must('the walker stops at the open edge, as at a wall', x > 4.6 && x < 5, x);
  await page.evaluate(() => Object.assign(Spike.state.P, { x: 2.5, z: 2.5, a: 0, pitch: -0.25, vx: 0, vz: 0 })); await page.waitForTimeout(600);
  await page.screenshot({ path: root + '/test/out/10-open-edges.png' });
  page.off('pageerror', note); must('no errors on the way', !before.length, before);
}
