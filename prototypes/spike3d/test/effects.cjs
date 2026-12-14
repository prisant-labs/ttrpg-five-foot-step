// Browser check of the soft shadows and particles switches, the way the editor shows them (?embed=1, no bar).
// From this folder: npm install, then node test/effects.cjs [--frames]. Playwright's own Chromium with SwiftShader. Exits 1 on a failed check.
// Section 4 is the batching guard: the every-object map must draw in few calls (parts of repeated models are instanced), flames must still flicker, and the level switch must still show the right level.
// It also guards the shadow cost of batching: the batched tiles are frustum culled, torch lights that are off skip their shadow pass, and torch shadows are drawn part by part.
// With --frames it also prints frame times (average of requestAnimationFrame gaps after a warm-up) for the showcase map and the largest sample map.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone } = require('./no-external.cjs');
const root = __dirname.replace(/[\\/]test$/, '');
const types = { json: 'application/json', js: 'text/javascript', html: 'text/html' };
const srv = http.createServer((req, res) => { const f = req.url.split('?')[0] === '/' ? path.join(root, 'index.html') : path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); res.end(d); } }); }).listen(8126);
let failed = 0; const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const errors = [];
  const open = async (url, opts) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 760 } }, opts || {})), page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await guard(page);
    await page.goto('http://localhost:8126' + url); await page.waitForTimeout(1200);
    return page;
  };
  const fx = (page) => page.evaluate(() => ({ s: Spike.fx.shadows, p: Spike.fx.particles, r: Spike.fx.reduced }));
  const load = async (page, map) => { await page.setInputFiles('#file', path.join(root, 'maps', map + '.json')); await page.waitForTimeout(1500); };
  // 1. Inside the editor the bar is hidden, so the keys have to work, and the choice has to survive a reload.
  let page = await open('/?embed=1'); await load(page, 'taste-showcase');
  check('the bar is hidden in the embedded page', await page.evaluate(() => getComputedStyle(document.getElementById('bar')).display === 'none'));
  let s = await fx(page); check('shadows and particles start on', s.s && s.p);
  await page.keyboard.press('o'); s = await fx(page); check('key O turns soft shadows off', !s.s && s.p);
  await page.keyboard.press('p'); s = await fx(page); check('key P turns particles off', !s.s && !s.p);
  check('the choice is saved under gridwalk.b3d.*', await page.evaluate(() => localStorage.getItem('gridwalk.b3d.shadows') === '0' && localStorage.getItem('gridwalk.b3d.particles') === '0'));
  const hidden = await page.evaluate(() => { const lv = Spike.world.levels[0]; return { ao: lv.ao.visible, parts: lv.parts.group.visible }; });
  check('the scene follows the switches', !hidden.ao && !hidden.parts);
  await page.reload(); await page.waitForTimeout(1200); s = await fx(page); check('a reload remembers both choices', !s.s && !s.p);
  await page.keyboard.press('o'); s = await fx(page); check('key O turns soft shadows back on', s.s && !s.p);
  await page.evaluate(() => Spike.setMode('walk')); await page.waitForTimeout(500); await page.keyboard.press('p'); s = await fx(page); check('the keys also work while walking', s.s && s.p);
  check('the help line names the keys', /O soft shadows/.test(await page.textContent('#help')));
  await page.context().close();
  // 2. Storage blocked: the switches still work for the visit.
  page = await open('/'); await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; }); await load(page, 'taste-showcase');
  await page.keyboard.press('o'); check('a blocked localStorage does not stop the switch', !(await fx(page)).s);
  await page.context().close();
  // 3. Reduce motion: the editor's own setting wins over the system setting, in both directions.
  page = await open('/?embed=1', { reducedMotion: 'no-preference' }); await page.evaluate(() => localStorage.setItem('gridwalk.reduceMotion', JSON.stringify('on'))); await page.reload(); await page.waitForTimeout(1000);
  check('the editor setting "on" holds the particles still', (await fx(page)).r === true);
  await page.evaluate(() => { localStorage.setItem('gridwalk.reduceMotion', JSON.stringify('off')); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.reduceMotion' })); });
  check('the editor setting "off" lets them move', (await fx(page)).r === false);
  await page.context().close();
  page = await open('/', { reducedMotion: 'reduce' }); check('with no editor setting the system setting is followed', (await fx(page)).r === true);
  await page.context().close();
  // 4. Batching guard. Without batching the every-object map drew 452 calls in the overview; with it, 214 (measured again after the shadow fix, 2026-12-12).
  // The twenty furniture models of batch M1 (2026-12-13) raised it to 283: the map holds one of each object, so the odd colours and shapes in a model (jars, flasks, hoops) cannot share a draw with a neighbour, and each model adds a few single parts. On the sample maps, where pieces repeat, the same models added fewer calls per piece (greywatch-keep 448 to 565 with 49 pieces, leaning-spire 134 to 140 with 13).
  // The twenty structure models of batch M2 (2026-12-13) raised it again to 351: fence, hedge, palisade, bridge, tent and the rest add single parts too. On the sample maps: st-orrins-rest 179 to 223 with 58 pieces, thornwood-hollow 237 to 251, greywatch-keep 565 to 573.
  // The twenty nature and yard models of batch M3 (2026-12-13) raised it to 410: each tree, bush, crystal and mushroom needs a few differently coloured parts, so a map that repeats them adds a few draws per 12-cell tile (thornwood-hollow 251 to 360 with 114 pieces, st-orrins-rest 223 to 247, greywatch-keep 573 to 590, leaning-spire 140 to 144).
  // Slimming the urn, cauldron, alchemy table and sarcophagus for crowded crypts (2026-12-13) lowered it to 408: the cauldron lost its rim hoop and the sarcophagus its hands strip, and the urn kept three parts with far fewer triangles (gen-crypt 236 to 232 calls, sample-crypt 543 to 533).
  // The twenty light, shore and hazard models of batch M4 (2026-12-13) raised it from 408 to 466: candles, a lamp post, a bonfire, a chandelier, a rowboat, an anchor, a net and twelve hazards each add a few single parts (st-orrins-rest 247 to 262 with 11 pieces, thornwood-hollow 360 to 378, greywatch-keep 587 to 610 with 15, leaning-spire 144 to 150).
  // The chandelier's shadow ring (a translucent part, drawn in the overview only) made it 467.
  // The sixteen rug, decal and marker models of batch M5 (2026-12-13) raised it from 467 to 506: the spiral stairs, rope, rugs, banner, ritual circle, bloodstain, bones, cobweb, flowers, lily pads, rail track, tracks and three markers add 2 to 3 single parts each (sample-arena 358 to 398 with 34 pieces, thornwood-hollow 378 to 427, st-orrins-rest 262 to 295).
  // The four Dragon's lair models of #96 (2026-12-14) raised it from 507 to 517: the dragon eggs and great skull add a few single parts each, and the coin scatter and scorch mark add a few discs and one patch (the first version, with plates for those two, measured 515). BATCHED_CALLS stays 507 on purpose, so the limit is not raised.
  // The limit is that count plus 25 percent. A later batch of models that forgets to batch its parts fails here.
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'make-every-object.cjs')], { stdio: 'ignore' });
  // Moving water and lava, and torch smoke (#98 part 2, 2026-12-13): the smoke is one more draw per level with a fire in it, so the every-object map went from 506 to 507. The water and lava shaders add no calls.
  const BATCHED_CALLS = 507, LIMIT = Math.floor(BATCHED_CALLS * 1.25);
  page = await open('/?embed=1', { reducedMotion: 'no-preference' });
  await page.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await page.waitForTimeout(2500);
  const calls = await page.evaluate(() => Spike.info().calls);
  check('the every-object map draws in at most ' + LIMIT + ' calls (now ' + calls + ')', calls > 0 && calls <= LIMIT);
  const flick = await page.evaluate(() => new Promise((res) => { const f = Spike.world.levels[0].flames; if (!f.length) return res(null); const a = f[0].m.scale.y; setTimeout(() => res({ n: f.length, moved: f[0].m.scale.y !== a, attached: !!f[0].m.parent }), 400); }));
  { // embers drift with motion on and hold one pose under Reduce motion, now that the parts around them are batched
    await load(page, 'taste-showcase');
    const e1 = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const e2 = await page.evaluate(() => Spike.fx.sample());
    check('embers still drift', JSON.stringify(e1) !== JSON.stringify(e2));
    await page.evaluate(() => Spike.fx.setReduced(true)); await page.waitForTimeout(300); const h1 = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const h2 = await page.evaluate(() => Spike.fx.sample());
    check('embers hold still under Reduce motion', JSON.stringify(h1) === JSON.stringify(h2));
    await page.evaluate(() => Spike.fx.setReduced(false));
  }
  { // smoke rises from the same fires; water and lava are drawn at a clock that moves with motion on and stays at one value under Reduce motion
    const sm = await page.evaluate(() => Spike.fx.smoke()); check('torches, braziers and fires smoke (the showcase map has a brazier)', !!sm && sm[0] > 0);
    const s1 = await page.evaluate(() => Spike.fx.smoke()); await page.waitForTimeout(700); const s2 = await page.evaluate(() => Spike.fx.smoke());
    check('smoke drifts with motion on', JSON.stringify(s1) !== JSON.stringify(s2));
    const c1 = await page.evaluate(() => Spike.fx.clock); await page.waitForTimeout(500); const c2 = await page.evaluate(() => Spike.fx.clock); check('the water and lava clock runs with motion on', c1 !== c2);
    await page.evaluate(() => Spike.fx.setReduced(true)); await page.waitForTimeout(300);
    const k1 = await page.evaluate(() => [Spike.fx.clock, Spike.fx.smoke()]); await page.waitForTimeout(700); const k2 = await page.evaluate(() => [Spike.fx.clock, Spike.fx.smoke()]);
    check('smoke, water and lava hold still under Reduce motion', JSON.stringify(k1) === JSON.stringify(k2) && k1[0] === 6.5);
    await page.evaluate(() => Spike.fx.setReduced(false));
    // key P switches the smoke with the embers: the smoke Points are in the group that P hides; walking under a ceiling fades smoke out below it
    const vis = () => page.evaluate(() => { const lv = Spike.world.levels[0], s = lv.parts.group.children.find((x) => x.geometry.attributes.puff); return { group: lv.parts.group.visible, smoke: !!s && s.visible, ceil: lv.parts.ceil.value, ro: s && s.renderOrder }; });
    let v = await vis(); check('smoke is drawn after the soft-shadow decals (renderOrder 3)', v.group && v.smoke && v.ro === 3);
    check('in the overview the smoke has no ceiling', v.ceil > 100);
    await page.keyboard.press('p'); v = await vis(); check('key P hides the smoke with the embers', !v.group);
    await page.keyboard.press('p'); v = await vis(); check('key P shows the smoke again', v.group && v.smoke);
  }
  check('flames are still separate meshes and still flicker', flick && flick.n > 0 && flick.attached && flick.moved);
  { // shadow cost: r128 switches culling off on every InstancedMesh, so the tiles must turn it back on; lights at intensity 0 must skip their six-face shadow;
    // near a fire the torch shadows come from the parts one by one, which stay hidden from the camera. Without these, batching made frames 13 to 50 percent slower
    // than before it in headless SwiftShader (forest and tower sample maps, 2026-12-12).
    const sh = await page.evaluate(() => { const lv = Spike.world.levels[0]; return { tiles: lv.tiles.length, culled: lv.tiles.every((m) => m.frustumCulled), near: lv.near.length, hidden: lv.near.every((m) => !m.visible), on: Spike.info().pointShadows }; });
    check('the batched tiles are culled by the camera and the sun', sh.tiles > 0 && sh.culled);
    check('the overview renders no torch shadows, because their lights are off', sh.on === 0);
    await page.evaluate(() => Spike.setMode('walk')); await page.waitForTimeout(600);
    const w = await page.evaluate(() => ({ on: Spike.info().pointShadows, hidden: Spike.world.levels[0].near.every((m) => !m.visible) }));
    check('walking near a fire renders torch shadows from the parts near it, kept hidden from the camera', sh.near > 0 && sh.hidden && w.on > 0 && w.hidden);
    // torch light flickers with motion on, and under Reduce motion holds at the flicker's mean, as first person does (2026-12-13; before, it kept flickering)
    // After Tab into Walk the first frames can stall for 0.5 s or more while SwiftShader compiles shaders (2026-12-14: the clock froze through both samples of this check on 5 of 5 runs), so wait until frames are drawing before the first sample.
    await page.waitForFunction(() => { window.__nclk = window.__nclk || 0; const c = Spike.fx.clock; if (c !== window.__lastclk) { window.__lastclk = c; window.__nclk++; } return window.__nclk >= 8; }, null, { polling: 50, timeout: 20000 });
    const l1 = await page.evaluate(() => Spike.fx.lights()); await page.waitForTimeout(400); const l2 = await page.evaluate(() => Spike.fx.lights());
    check('walking, the torch lights flicker with motion on', l1.some((v) => v > 0) && JSON.stringify(l1) !== JSON.stringify(l2));
    await page.evaluate(() => Spike.fx.setReduced(true)); await page.waitForTimeout(300);
    const r1 = await page.evaluate(() => Spike.fx.lights()); await page.waitForTimeout(700); const r2 = await page.evaluate(() => Spike.fx.lights());
    check('walking, the torch lights hold steady under Reduce motion', r1.some((v) => v > 0) && JSON.stringify(r1) === JSON.stringify(r2));
    await page.evaluate(() => Spike.fx.setReduced(false));
  }
  await page.context().close();
  // walking in a room with a ceiling, smoke fades out just under it: a point sprite has one depth, so the ceiling would cut it along a straight line
  page = await open('/'); await load(page, 'sunken-keep'); await page.evaluate(() => Spike.setMode('walk')); await page.waitForTimeout(500);
  { const w = await page.evaluate(() => { const lv = Spike.world.levels[0]; return { ceiling: !!lv.ceiling, ceil: lv.parts && lv.parts.ceil.value }; }); check('walking under a ceiling, the smoke fades out just below it', w.ceiling && w.ceil > 1 && w.ceil < 1.8); }
  await page.evaluate(() => Spike.setMode('over')); await page.waitForTimeout(400);
  check('back in the overview the smoke has no ceiling again', await page.evaluate(() => Spike.world.levels[0].parts.ceil.value > 100));
  await page.context().close();
  { // the three liquid floors that first person ripples (water, shallows, swamp) all use the moving material; other floors stay as they were
    const cell = (x) => ({ terrainId: x < 2 ? 'water' : x < 4 ? 'shallows' : x < 6 ? 'swamp' : 'stone', passable: true, difficult: false, note: '' });
    const liq = { schemaVersion: 2, id: 'liquids', name: 'liquids', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'x', levels: [{ id: 'l', name: 'l', elevation: 0, width: 8, height: 4, cells: Array.from({ length: 4 }, () => Array.from({ length: 8 }, (_, x) => cell(x))), edges: [], objects: [], lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] };
    fs.mkdirSync(path.join(root, 'test', 'out'), { recursive: true }); fs.writeFileSync(path.join(root, 'test', 'out', 'liquids.json'), JSON.stringify(liq));
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'liquids.json')); await page.waitForTimeout(1500);
    const fl = await page.evaluate(() => Spike.fx.floors());
    check('water, shallows and swamp floors move, and stone does not (' + JSON.stringify(fl) + ')', fl.water === 'moving-water' && fl.shallows === 'moving-shallows' && fl.swamp === 'moving-swamp' && fl.stone === 'still');
    await page.context().close();
  }
  page = await open('/'); await load(page, 'greywatch-keep');
  const levelsNow = () => page.evaluate(() => ({ vis: Spike.world.levels.map((l) => l.group.visible), at: Spike.state.level, inst: Spike.world.levels.map((l) => l.group.children.filter((c) => c.isInstancedMesh).length) }));
  let lv = await levelsNow(); check('a multi-level map starts on its first level, every level instanced', lv.at === 0 && lv.vis.every(Boolean) && lv.inst.every((n) => n > 0));
  await page.click('#levels button:nth-child(2)'); await page.waitForTimeout(400); lv = await levelsNow();
  check('picking the upper level hides the one below it', lv.at === 1 && !lv.vis[0] && lv.vis[1]);
  await page.click('#levels button:nth-child(1)'); await page.waitForTimeout(400); lv = await levelsNow();
  check('picking the first level again shows both', lv.at === 0 && lv.vis[0] && lv.vis[1]);
  await page.context().close();
  { // Baked light (#98 part 3, 2026-12-13): each level with a light source paints the editor's Tactical light into its floors' light map, in the overview only
    const vm = require('vm'), sb = { console }; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(root, '..', '..', 'legacy', '01-model.js'), 'utf8') + '\nthis.Model = Model;', sb); const M = sb.Model;
    const lit = (p) => p.evaluate(() => Spike.fx.bake().map((b) => b && b.on));
    page = await open('/?embed=1'); await load(page, 'taste-showcase');
    check('the overview lights the floors of a level with a light source', (await lit(page))[0] === true);
    await page.keyboard.press('l'); check('key L turns the light off, and the choice is saved', (await lit(page))[0] === false && !(await page.evaluate(() => Spike.fx.light)) && (await page.evaluate(() => localStorage.getItem('gridwalk.b3d.light'))) === '0');
    await page.keyboard.press('l'); await page.evaluate(() => Spike.setMode('walk')); await page.waitForTimeout(400);
    check('walking, the floors carry no light map, so the six pooled lights are the only torchlight', (await lit(page))[0] === false);
    await page.evaluate(() => Spike.setMode('over')); await page.waitForTimeout(400); check('back in the overview the light returns', (await lit(page))[0] === true);
    check('the help line names L', /L light/.test(await page.textContent('#help')));
    const hash = () => page.evaluate(() => Spike.world.levels[0].bake.cv.toDataURL().length + ':' + Spike.world.levels[0].bake.cv.toDataURL().slice(-80));
    const h1 = await hash(); await page.waitForTimeout(1000); check('the baked canvas is the same after a second of frames, so it is static', h1 === await hash());
    await page.evaluate(() => Spike.fx.setReduced(true)); await page.waitForTimeout(300); check('and under Reduce motion', h1 === await hash());
    check('the viewer\'s LIGHTS table equals the catalog\'s light fields', await page.evaluate((cat) => { const T = Spike.fx.table(); return cat.every((c) => T[c.typeId] && T[c.typeId][0] === c.radius && T[c.typeId][1] === parseInt(c.color.slice(1), 16)) && Object.keys(T).length === cat.length; }, M.CATALOG.filter((c) => c.light).map((c) => ({ typeId: c.typeId, radius: c.light.radius, color: c.light.color }))));
    await page.context().close();
    page = await open('/?embed=1'); await page.evaluate(() => localStorage.setItem('gridwalk.b3d.light', '1')); await page.goto('http://localhost:8126/?embed=1&light=0'); await page.waitForTimeout(1200); await load(page, 'taste-showcase');
    check('?light=0 wins over the saved choice', (await lit(page))[0] === false && !(await page.evaluate(() => Spike.fx.light)));
    await page.context().close();
    // a hall with a torch, a closed door at x = 4 and lava far to the east: the pool stops at the door, opens with it, and the lava's own cell stays black
    const mk = (objects, edges, w) => ({ schemaVersion: 2, id: 'baked', name: 'baked', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'x', levels: [{ id: 'l', name: 'l', elevation: 0, width: w, height: 3, cells: Array.from({ length: 3 }, () => Array.from({ length: w }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' }))), edges, objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] });
    const ob = (id, typeId, x, y) => ({ id, typeId, x, y, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
    fs.writeFileSync(path.join(root, 'test', 'out', 'baked.json'), JSON.stringify(mk([ob('t1', 'torch', 1, 1), ob('lv', 'lava', 10, 1)], [{ x: 4, y: 1, side: 'w', type: 'door', state: 'closed', variant: 'wood' }], 12)));
    fs.writeFileSync(path.join(root, 'test', 'out', 'unlit.json'), JSON.stringify(mk([], [], 12)));
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'baked.json')); await page.waitForTimeout(1500);
    const px = (cx, cy) => page.evaluate(([x, y]) => { const b = Spike.world.levels[0].bake, d = b.cv.getContext('2d').getImageData(x * 8 + 4, y * 8 + 4, 1, 1).data; return d[0] + d[1] + d[2]; }, [cx, cy]);
    const behind = await px(4, 1), near = await px(2, 1); check('a closed door stops the pool (beyond the door ' + behind + ', beside the torch ' + near + ')', near > 40 && behind === 0);
    check('the texels under a lava object are black', (await px(10, 1)) === 0 && (await px(9, 1)) > 0);
    await page.evaluate(() => { const P = Spike.state.P; Spike.setMode('walk'); P.x = 4.55; P.z = 1.5; P.a = Math.PI; Spike.interact(); }); await page.waitForTimeout(300);
    await page.evaluate(() => Spike.setMode('over')); await page.waitForTimeout(500);
    const opened = await px(4, 1); check('a door opened in Walk redraws the pool when the overview returns (beyond the door now ' + opened + ')', opened > 0);
    await page.context().close();
    // a closed barred door is drawn as a solid panel here, so it stops the pool as a wood door does (the editor's own light passes it)
    fs.writeFileSync(path.join(root, 'test', 'out', 'barred.json'), JSON.stringify(mk([ob('t1', 'torch', 1, 1)], [{ x: 4, y: 1, side: 'w', type: 'door', state: 'closed', variant: 'barred' }], 12)));
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'barred.json')); await page.waitForTimeout(1500);
    const bBehind = await px(4, 1), bNear = await px(2, 1); check('a closed barred door stops the pool (beyond the door ' + bBehind + ', beside the torch ' + bNear + ')', bNear > 40 && bBehind === 0);
    await page.context().close();
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'unlit.json')); await page.waitForTimeout(1500);
    check('a level with no light source has no bake, no uv2 and no light map', await page.evaluate(() => { const lv = Spike.world.levels[0]; return lv.bake == null && lv.floorMats.every((m) => !m.lightMap) && lv.group.children.filter((c) => c.userData.terrain).every((c) => !c.geometry.attributes.uv2); }));
    await page.context().close();
    // the port of castRay gives the editor's own ray lengths, on every light of two maps
    for (const [name, file] of [['sunken-keep', path.join(root, 'maps', 'sunken-keep.json')], ['every-object', path.join(root, 'test', 'out', 'every-object.json')]]) {
      page = await open('/?embed=1'); await page.setInputFiles('#file', file); await page.waitForTimeout(2000);
      const map = M.migrate(JSON.parse(fs.readFileSync(file, 'utf8'))); for (const lv of map.levels) for (const e of lv.edges) if (e.variant === 'barred') e.variant = 'wood'; /* the viewer draws a barred door as a solid panel, so a closed one stops light here; as a wood door the editor's cast agrees with it, open or closed */ let n = 0, bad = 0; const dirs = await page.evaluate(() => Array.from({ length: 180 }, (_, j) => { const a = j / 180 * (Math.PI * 2) + 0.0123; return [Math.cos(a), Math.sin(a)]; })); // the page's own cos and sin, so only the ray cast is compared
      for (let i = 0; i < map.levels.length; i++) for (const src of (await page.evaluate((k) => Spike.fx.rays(k), i)) || []) for (let j = 0; j < 180; j++) { n++; if (M.castRay(map.levels[i], src.x, src.y, dirs[j][0], dirs[j][1], src.r) !== src.d[j]) bad++; }
      check('the light ray cast matches Model.castRay on ' + name + ' (' + n + ' rays, ' + bad + ' differ)', n > 0 && bad === 0);
      await page.context().close();
    }
  }
  { // 8. The lift (#100): opened from the editor's Map view (&lift=ox,oy,zoom), the overview rises from the plan the DM was looking at.
    // These pages run the way the editor runs them (a handoff in localStorage, ?from=editor&embed=1) with the frames stepped by the script, 1/60 s apart.
    const liftMap = JSON.parse(fs.readFileSync(path.join(root, 'maps', 'greywatch-keep.json'), 'utf8')), hand = JSON.stringify({ at: 1, level: 0, json: JSON.stringify(liftMap) });
    const VIEW = [322, 78, 23.9], Q = '/?from=editor&embed=1&lift=' + VIEW.join(',');
    const openLift = async (q, opts) => {
      const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 760 } }, opts || {})), pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await guard(pg);
      await pg.addInitScript((h) => { localStorage.setItem('gridwalk.handoff3d', h); window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__k = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { const t = 1000 + (window.__k++) * 1000 / 60, q = window.__q; window.__q = []; for (const cb of q) cb(t); } }; }, hand);
      await pg.goto('http://localhost:8126' + q); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
      // record the camera and every level's height at the moment of each draw
      await pg.evaluate(() => { const lk = THREE.PerspectiveCamera.prototype.lookAt; THREE.PerspectiveCamera.prototype.lookAt = function (...a) { window.__cam = this; return lk.apply(this, a); }; const um = THREE.Scene.prototype.updateMatrixWorld; THREE.Scene.prototype.updateMatrixWorld = function (f) { window.__ys = Spike.world.levels.map((l) => l.group.position.y); return um.call(this, f); }; /* the renderer calls this on the scene at the start of every draw */ });
      return { ctx, pg, step: (n) => pg.evaluate((k) => window.__step(k), n) };
    };
    const rise = (pg) => pg.evaluate(() => { const w = [], p = []; for (const lv of Spike.world.levels) { for (const o of lv.rise.walls) w.push(o.scale.y); for (const o of lv.rise.props) p.push(o.scale.y); } return { w: [Math.min(...w), Math.max(...w), w.length], p: [Math.min(...p), Math.max(...p), p.length] }; });
    const lstate = (pg) => pg.evaluate(() => ({ on: Spike.lift.on, t: Spike.lift.t, cls: document.documentElement.className, op: document.getElementById('gl').style.opacity }));
    const still = (pg) => pg.evaluate(() => { const gl = document.getElementById('gl'); for (const e of document.body.querySelectorAll('*')) if (e !== gl && !e.contains(gl)) e.style.visibility = 'hidden'; }).then(() => pg.screenshot());
    // a. the first frame is hidden and the camera is the plan: straight above the editor's centre, at the distance that gives the editor's scale
    let L = await openLift(Q); await L.step(1);
    let st = await lstate(L.pg), g = await L.pg.evaluate(() => { const c = window.__cam, cv = document.getElementById('gl'), lv = Spike.world.levels[Spike.state.level]; return { x: c.position.x, y: c.position.y, z: c.position.z, fov: c.fov, W: cv.clientWidth, H: cv.clientHeight, gx: lv.group.position.x, gy: lv.group.position.y }; });
    const wantD = g.H / (2 * Math.tan(g.fov * Math.PI / 360) * VIEW[2]), wantX = g.gx + (g.W / 2 - VIEW[0]) / VIEW[2], wantZ = (g.H / 2 - VIEW[1]) / VIEW[2];
    check('the first frame is hidden and the clock has not moved', st.on && st.t === 0 && st.cls === 'lift' && st.op === '0');
    check('the plan camera is straight above the editor\'s centre at the editor\'s scale', Math.abs(g.x - wantX) < 1e-6 && Math.abs(g.y - g.gy - wantD * Math.cos(1e-4)) < 1e-3 * wantD && Math.abs(g.z - wantZ - wantD * Math.sin(1e-4)) < 1e-3 * wantD);
    // the plan lines up with the editor's map away from the centre too: a cell near each stage corner lands within half a pixel of ox + x * zoom (a 0.02 tilt was 6 to 20 px off there)
    const reg = await L.pg.evaluate((V) => { const c = window.__cam, cv = document.getElementById('gl'), lv = Spike.world.levels[Spike.state.level], W = cv.clientWidth, H = cv.clientHeight; c.updateMatrixWorld(); let worst = 0; for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H]]) { const cx = (sx - V[0]) / V[2], cy = (sy - V[1]) / V[2], p = new THREE.Vector3(lv.group.position.x + cx, lv.group.position.y, cy).project(c); worst = Math.max(worst, Math.abs((p.x + 1) / 2 * W - sx), Math.abs((1 - p.y) / 2 * H - sy)); } return worst; }, VIEW);
    check('the plan lands within half a pixel of the editor\'s map at the stage corners (worst ' + reg.toFixed(3) + ' px)', reg < 0.5);
    let r = await rise(L.pg); check('in the plan, walls and objects are pressed to 5% of their height', r.w[2] > 0 && r.p[2] > 0 && r.w[0] === 0.05 && r.w[1] === 0.05 && r.p[0] === 0.05 && r.p[1] === 0.05);
    // b. 0.6 s in: walls part grown, and the level under this one rides above its own height
    await L.pg.evaluate(() => Spike.lift.at(0.6)); await L.step(1);
    r = await rise(L.pg); const ys = await L.pg.evaluate(() => ({ drawn: window.__ys, own: Spike.world.levels.map((l) => l.group.position.y), at: Spike.state.level }));
    check('at 0.6 s the walls are partly grown (' + r.w[0].toFixed(2) + ' to ' + r.w[1].toFixed(2) + ')', r.w[0] > 0.05 && r.w[0] < 1 && r.w[1] < 1.0000001 && r.w[1] > 0.5);
    check('at 0.6 s the level under this one is drawn above its own height, and put back after the draw', ys.at === 0 && ys.drawn[1] > ys.own[1] && ys.drawn[0] === ys.own[0]);
    // c. a key, a press or a wheel at 0.3 s skips the lift at once, and every height is exactly 1
    for (const how of ['key', 'press', 'wheel']) {
      await L.pg.evaluate(() => Spike.lift.skip()); await L.ctx.close();
      L = await openLift(Q); await L.step(1 + 18); st = await lstate(L.pg); const was = st.on;
      if (how === 'key') await L.pg.keyboard.press('Shift'); else if (how === 'press') await L.pg.mouse.click(640, 400); else { await L.pg.mouse.move(640, 400); await L.pg.mouse.wheel(0, 40); }
      st = await lstate(L.pg); r = await rise(L.pg);
      check('a ' + how + ' at 0.3 s ends the lift at once, with every height exactly 1', was && !st.on && st.cls === '' && r.w[0] === 1 && r.w[1] === 1 && r.p[0] === 1 && r.p[1] === 1);
    }
    await L.ctx.close();
    // d. run to the end: the lift is off, every height is exactly 1, and the frame equals the same page opened without &lift= (that page is main's page)
    L = await openLift(Q); await L.step(1 + 76); st = await lstate(L.pg); r = await rise(L.pg);
    check('after 1.25 s the lift is off and every height is exactly 1', !st.on && st.cls === '' && st.op === '' && r.w[0] === 1 && r.w[1] === 1 && r.p[0] === 1 && r.p[1] === 1);
    await L.step(4); const shotLift = await still(L.pg); await L.ctx.close();
    const N = await openLift('/?from=editor&embed=1'); await N.step(1 + 80); const shotPlain = await still(N.pg); await N.ctx.close();
    check('the last lift frame equals the page opened without &lift= (byte for byte)', shotLift.equals(shotPlain));
    // e. Reduce motion: the lift never starts
    L = await openLift(Q, { reducedMotion: 'reduce' }); await L.step(2); st = await lstate(L.pg);
    check('under Reduce motion the lift never starts, and the first frame is the final pose', !st.on && st.cls === '' && st.op === '');
    r = await rise(L.pg); check('and every height is 1', r.w[0] === 1 && r.p[0] === 1); await L.ctx.close();
    // f. the way back: gridwalk:leave plays the lift backwards to opacity 0; in Walk it hides the page at once
    L = await openLift(Q); await L.step(1 + 80);
    await L.pg.evaluate((v) => Spike.lift.leave({ ox: v[0], oy: v[1], zoom: v[2] }), VIEW); await L.step(1); st = await lstate(L.pg);
    check('Map plays the lift backwards', st.on && (await L.pg.evaluate(() => Spike.lift.back)) && st.cls === 'lift');
    await L.step(40); st = await lstate(L.pg); check('and it ends at the plan, faded out', st.t === 0 && st.op === '0'); await L.ctx.close();
    L = await openLift(Q); await L.step(1 + 80); await L.pg.evaluate(() => Spike.setMode('walk')); await L.step(2);
    await L.pg.evaluate((v) => Spike.lift.leave({ ox: v[0], oy: v[1], zoom: v[2] }), VIEW); st = await lstate(L.pg);
    check('in Walk, Map hides the page at once with no reverse', !st.on && st.op === '0' && st.cls === 'lift'); await L.ctx.close();
    // g. without &lift=, or with bad values, nothing plays
    for (const q of ['/?from=editor&embed=1', '/?from=editor&embed=1&lift=NaN,78,23.9', '/?from=editor&embed=1&lift=322,78,0', '/?from=editor&embed=1&lift=322,78,-3', '/?from=editor&lift=322,78,23.9']) {
      L = await openLift(q); await L.step(2); st = await lstate(L.pg); check('no lift for ' + q.slice(1), !st.on && st.cls === ''); await L.ctx.close();
    }
  }
  check('no console errors', errors.length === 0); { const { external } = require('./no-external.cjs'); console.log('external requests: ' + external.length); check('no request to another host', external.length === 0); if (external.length) console.log(external); } if (errors.length) console.log(errors);
  if (process.argv.includes('--frames')) {
    // Average frame time over 3 seconds after a 2 second warm-up. Headless SwiftShader is software rendering: only the ratios mean anything.
    const info = {};
    for (const m of fs.readdirSync(path.join(root, 'maps')).filter((f) => /\.json$/.test(f) && !/slots/.test(f)).map((f) => f.replace('.json', ''))) { const j = JSON.parse(fs.readFileSync(path.join(root, 'maps', m + '.json'), 'utf8')); info[m] = { cells: j.levels.reduce((a, l) => a + l.width * l.height, 0), objects: j.levels.reduce((a, l) => a + l.objects.length, 0) }; }
    console.log('MAPS ' + JSON.stringify(info));
    const samples = Object.keys(info).filter((m) => !/showcase|every-object/.test(m)).sort((a, b) => info[b].cells - info[a].cells), big = samples[0], busy = samples.slice().sort((a, b) => info[b].objects - info[a].objects)[0]; // the most cells, and the most objects
    page = await open('/?embed=1', { reducedMotion: 'no-preference' });
    for (const m of [...new Set(['taste-showcase', big, busy])]) {
      await load(page, m);
      for (const [sh, pa] of [[1, 1], [0, 1], [1, 0], [0, 0]]) {
        await page.evaluate(([a, b]) => { Spike.fx.setShadows(!!a); Spike.fx.setParticles(!!b); }, [sh, pa]);
        const ms = await page.evaluate(() => new Promise((res) => { const gaps = []; let last = performance.now(), t0 = last; const tick = (n) => { gaps.push(n - last); last = n; if (n - t0 < 5000) requestAnimationFrame(tick); else { const g = gaps.filter((x, i) => n - t0 > 0 && i > gaps.length * 0.4); res(g.reduce((a, b) => a + b, 0) / g.length); } }; requestAnimationFrame(tick); }));
        console.log('FRAME ' + m + ' shadows=' + sh + ' particles=' + pa + ' ' + ms.toFixed(1) + ' ms');
      }
    }
    await page.context().close();
  }
  await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
