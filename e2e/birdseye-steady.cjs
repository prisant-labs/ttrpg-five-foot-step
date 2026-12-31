// Browser check that the Bird's-eye overview holds still while the DM zooms (issue #179).
// From the repository root: node e2e/birdseye-steady.cjs (needs npm run build). Playwright's own Chromium with SwiftShader. Exits 1 on a failed check.
// 1. Wall joints: pieces of wall used to overlap where they meet, in exactly the same plane, and which one a pixel showed changed with every small step of the zoom.
//    The overview is drawn at twelve distances 0.002 percent apart (nothing on the screen moves by more than a fifth of a pixel in all) and the pixels that go one way and then back by more than 10 of 255 are counted.
// 2. Flat things far away (pits, hatches, a creature's base) on a map without a rug or any other piece that lies on other flat parts: the near plane has to move out on every map.
// 3. A tall creature right under a floor stays below it while that floor shows, and has its own size when it does not.
const PORT = Number(process.env.FFS_E2E_PORT) || 8126; // set FFS_E2E_PORT to run beside another script
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { guard, assertNone, birdseyeServer } = require('./birdseye-lib/no-external.cjs');
require('./birdseye-lib/progress.cjs').heartbeat('steady'); // a line every 30 s of silence, so a stall shows in the CI log
const mapsDir = path.resolve(__dirname, '..', 'public', 'birdseye', 'maps');
let failed = 0; const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };

let n = 0;
const put = (typeId, x, y, w, h) => ({ id: 'o' + n++, typeId, x, y, rotation: 0, w: w || 1, h: h || 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
const level = (name, elevation, width, height, objects, floor) => ({ id: 'l' + n++, name, elevation, width, height, edges: [], objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null },
  cells: Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (!floor || floor(x, y) ? { terrainId: 'stone', passable: true, difficult: false, note: '' } : null))) });
const map = (levels) => JSON.stringify({ schemaVersion: 2, id: 'm', name: 'Steady', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'x', levels });

(async () => {
  const srv = birdseyeServer(PORT), browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] }), errors = [];
  try {
    // the page's frame loop is stepped by hand at one timestamp, so no frame depends on the machine's speed
    const open = async (hand) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), page = await ctx.newPage(); page.setDefaultTimeout(120000);
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await guard(page);
      await page.addInitScript((h) => {
        if (h) localStorage.setItem('gridwalk.handoff3d', h);
        window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; };
        window.__step = (k) => { for (let i = 0; i < k; i++) { const q = window.__q; window.__q = []; for (const cb of q) cb(20000); } };
        window.__pose = (v) => { const S = Spike.state; S.level = v.level || 0; Spike.setMode('over'); const L = Spike.world.levels[S.level].L; S.target.set(L.width / 2, 0, L.height / 2); S.yaw = -0.7; S.pitch = v.pitch; S.dist = v.dist; window.__step(2); };
        window.__flicker = (v) => { // the pixels that change back and forth over twelve near-equal zoom steps
          window.__pose(v); const gl = document.getElementById('gl').getContext('webgl2'), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, size = w * h, back = new Uint8Array(size); let was = null, went = null;
          for (let i = 0; i < 12; i++) {
            Spike.state.dist = v.dist * (1 + i * 2e-5); window.__step(1); const now = new Uint8Array(size * 4), move = new Int16Array(size); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now);
            if (was) for (let p = 0; p < size; p++) { let m = 0; for (let k = 0; k < 3; k++) { const d = now[4 * p + k] - was[4 * p + k]; if (Math.abs(d) > Math.abs(m)) m = d; } move[p] = m; if (went && Math.abs(m) > 10 && Math.abs(went[p]) > 10 && m > 0 !== went[p] > 0) back[p] = 1; }
            if (was) went = move; was = now;
          }
          return back.reduce((a, b) => a + b, 0);
        };
      }, hand || null);
      await page.goto('http://localhost:' + PORT + '/?embed=1' + (hand ? '&from=editor' : '')); await page.waitForFunction(() => window.Spike && window.Spike.world, null, { polling: 50 });
      return page;
    };
    const load = async (page, name, buffer) => { const old = await page.evaluateHandle(() => Spike.world); await page.setInputFiles('#file', { name: name + '.json', mimeType: 'application/json', buffer }); await page.waitForFunction((o) => Spike.world !== o, old, { polling: 50 }); await page.evaluate(() => window.__step(4)); };

    let page = await open();
    // 1. Counted on 2026-12-24 in software: Millbrook Market 13,444 before the walls were cut at their joints and 466 after, Greywatch Keep 5,101 and 851. Most of what is left is on objects and along edges. With the detailed surfaces and 125 more objects on the market (2026-12-31) it is 819 and 1,106.
    for (const [name, dist, most] of [['millbrook-market', 0.6, 1200], ['greywatch-keep', 0.6, 1600]]) {
      await load(page, name, fs.readFileSync(path.join(mapsDir, name + '.json')));
      const got = await page.evaluate((k) => { const L = Spike.world.levels[Spike.state.level].L; return window.__flicker({ level: Spike.state.level, pitch: 0.5, dist: Math.max(L.width, L.height) * k }); }, dist);
      check(name + ': walls hold still while zooming (' + got + ' pixels go back and forth, at most ' + most + ')', got <= most);
    }
    // Greywatch Keep has walls of stone blocks. Parchment draws the plain wall picture instead, which a patch of its own keeps in place.
    const patched = (name) => page.evaluate((k) => Spike.shaderPatches()[k], name), whole = (c) => !!c && c.compiles > 0 && c.applied === c.expected * c.compiles, stone = await patched('surface-blocks');
    check('the shader patch that draws the stone blocks of the walls compiled and applied every needle (' + JSON.stringify(stone) + ')', whole(stone));
    // no two pieces of wall share any space, measured on what the page draws: this holds for doors and windows too
    const shared = await page.evaluate(() => {
      const lv = Spike.world.levels[0], im = lv.group.children.find((c) => c.isInstancedMesh && c.material === lv.wallMat), a = im.instanceMatrix.array, box = []; let bad = 0;
      for (let i = 0; i < im.count; i++) { const e = a.subarray(16 * i, 16 * i + 16); box.push([e[12] - e[0] / 2, e[12] + e[0] / 2, e[13] - e[5] / 2, e[13] + e[5] / 2, e[14] - e[10] / 2, e[14] + e[10] / 2]); }
      for (let i = 0; i < box.length; i++) for (let j = 0; j < i; j++) if ([0, 2, 4].every((k) => Math.min(box[i][k + 1], box[j][k + 1]) - Math.max(box[i][k], box[j][k]) > 1e-4)) bad++;
      return { pieces: box.length, bad };
    });
    check('no two of the ' + shared.pieces + ' pieces of wall on Greywatch Keep share any space (' + shared.bad + ' do)', shared.pieces > 100 && shared.bad === 0);

    const style = (id) => page.evaluate((v) => { localStorage.setItem('gridwalk.style', v); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', storageArea: localStorage })); window.__step(3); }, JSON.stringify(id));
    await style('parchment'); const cuts = await patched('wall-cuts'); await style('tactical');
    check('with Parchment the shader patch that keeps the wall picture in place compiled and applied every needle (' + JSON.stringify(cuts) + ')', whole(cuts));

    // 2. A big map with nothing on it that lies on other flat parts.
    const flat = []; for (let i = 0; i < 6; i++) flat.push(put('hatch', 6 + i * 14, 8), put('pit', 6 + i * 14, 24), put('trapdoor', 6 + i * 14, 40), put('pit', 9 + i * 14, 56), put('deep_water', 6 + i * 14, 70));
    await load(page, 'flat', Buffer.from(map([level('Flat', 0, 90, 80, flat)])));
    const far = await page.evaluate(() => [0.9, 1.4].map((pitch) => window.__flicker({ pitch, dist: 110 })));
    check('pits, hatches and deep water hold still at far zoom on a map without rugs (' + far.join(' and ') + ' pixels, at most 20)', far.every((v) => v <= 20));
    await page.context().close();

    // 3. Two giants and a flyer that together would reach through the floor two cells up, one of them out in the open beside that floor.
    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/7yMK/gAAAABJRU5ErkJggg==';
    const json = map([level('Upper', 10, 24, 12, [], (x) => x < 12), level('Lower', 0, 24, 12, [put('hill_giant', 5, 5, 3, 3), put('roc', 2, 2, 4, 4), put('hill_giant', 18, 5, 3, 3)])]);
    page = await open(JSON.stringify({ at: Date.now(), level: 0, json, creatures: { hill_giant: { picture: px, w: 1.95, height: 1.3, lift: 0 }, roc: { picture: px, w: 3.07, height: 1.28, lift: 0.25 } } }));
    const tops = (v) => page.evaluate((v) => {
      window.__pose(v); const m = new THREE.Matrix4(), out = {}, lv = Spike.world.levels[1];
      for (const t of Spike.stand.levels()[1].types) for (let i = 0; i < t.n; i++) { t.im.getMatrixAt(i, m); const e = m.elements; out[t.id + '@' + t.xz[3 * i]] = { top: e[13] + e[5], size: Math.hypot(e[4], e[5], e[6]) }; }
      return { out, floor: Spike.world.levels[0].baseY - lv.baseY };
    }, v);
    for (const pitch of [0.12, 0.5, 1.5]) {
      const t = await tops({ level: 0, pitch, dist: 20 }), under = [t.out['hill_giant@6.5'], t.out['roc@4']];
      check('pitch ' + pitch + ': a giant and a roc under a floor stay below it (tops at ' + under.map((q) => q.top.toFixed(2)).join(' and ') + ', the floor at ' + t.floor.toFixed(2) + ')', under.every((q) => q.top < t.floor));
      check('pitch ' + pitch + ': a giant beside that floor keeps its size (' + t.out['hill_giant@19.5'].size.toFixed(2) + ')', Math.abs(t.out['hill_giant@19.5'].size - 1.95) < 1e-6);
    }
    const own = await tops({ level: 1, pitch: 0.5, dist: 20 });
    check('with the lower level chosen every creature has its own size', Object.values(own.out).every((q) => Math.abs(q.size - 1.95) < 0.04) && Math.abs(own.out['hill_giant@6.5'].size - 1.95) < 1e-6);
    await page.context().close();
    check('no errors on the page: ' + (errors.join(' | ') || 'none'), errors.length === 0);
    assertNone();
  } finally { await browser.close(); srv.close(); }
  console.log(failed ? failed + ' failed' : 'All steady-overview checks passed.');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
