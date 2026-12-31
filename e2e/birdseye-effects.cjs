// Browser check of the soft shadows and particles switches, the way the editor shows them (?embed=1, no bar).
// From the repository root: node e2e/birdseye-effects.cjs [--frames]. Playwright's own Chromium with SwiftShader. Exits 1 on a failed check.
// Section 4 is the batching guard: the every-object map must draw in few calls (parts of repeated models are instanced), flames must still flicker, and the level switch must still show the right level.
// It also guards the shadow cost of batching: the batched tiles are frustum culled, torch lights that are off skip their shadow pass, and torch shadows are drawn part by part.
// Section 9 (#37 part 4) tests the creature standees on a fixture the editor builds (make-creatures.cjs, which needs npm run build at the repo root).
// Section 10 (#99) tests the Parchment ink: the page reads the editor's style from localStorage, draws the overview through an offscreen picture and one full-screen pass, and draws exactly what it always did with any other style.
// Section 11 (R1.8 BE3) tests the post-processing seam (src/birdseye/postfx.ts): off by default, wired through an effect composer when turned on, and it prints the picture difference between on and off.
// With --frames it also prints frame times (average of requestAnimationFrame gaps after a warm-up) for the showcase map and the largest sample map.
const PORT = Number(process.env.FFS_E2E_PORT) || 8126; // set FFS_E2E_PORT to run beside another script
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone, hookRenderer, birdseyeServer } = require('./birdseye-lib/no-external.cjs');
require('./birdseye-lib/progress.cjs').heartbeat('effects'); // a line every 30 s of silence, so a stall shows in the CI log
const root = path.resolve(__dirname, '..', 'prototypes', 'spike3d'), mapsDir = path.resolve(__dirname, '..', 'public', 'birdseye', 'maps');
const types = { json: 'application/json', js: 'text/javascript', html: 'text/html' };
// A whole-page screenshot waits for the browser to draw a new frame. On the CI runner Chromium draws WebGL in software, about eight times slower
// than with a GPU, and on 2026-12-20 one capture after the lift test outran Playwright's default 30 s once (the same check passed on the run before).
// The pictures are compared exactly as before; only the wait for the frame is longer.
const SHOT_TIMEOUT = 120000;
const srv = birdseyeServer(PORT); // the Vite build (dist/birdseye/ with dist/assets/); the page's maps are public/birdseye/maps
let failed = 0; const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const errors = [];
  const open = async (url, opts) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 760 } }, opts || {})), page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await guard(page);
    await page.goto('http://localhost:' + PORT + '' + url); await page.waitForTimeout(1200);
    return page;
  };
  const fx = (page) => page.evaluate(() => ({ s: Spike.fx.shadows, p: Spike.fx.particles, r: Spike.fx.reduced }));
  const load = async (page, map) => { await page.setInputFiles('#file', path.join(mapsDir, map + '.json')); await page.waitForTimeout(1500); };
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
  await page.evaluate(() => { localStorage.setItem('gridwalk.reduceMotion', JSON.stringify('off')); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.reduceMotion', storageArea: localStorage })); });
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
  // A later batch of models that forgets to batch its parts fails here.
  require('child_process').execFileSync(process.execPath, [path.join(root, 'test', 'make-every-object.cjs')], { stdio: 'ignore' });
  // Moving water and lava, and torch smoke (#98 part 2, 2026-12-13): the smoke is one more draw per level with a fire in it, so the every-object map went from 506 to 507. The water and lava shaders add no calls.
  // R1.8 BE4 (2026-12-20) set the limit again from a measurement on the current three.js (0.187, after the BE2 upgrade and the BE3 seam, commit f997be7): the every-object map draws 627 calls with Tactical and 628 with Parchment
  // (the first run of this script printed "now 627" and "now 628, 627 with Tactical"; Spike.info().calls, software rendering). The numbers above were measured on r128 (517 last), so 627 is 21 percent more:
  // inside the 25 percent that stage R1.8 BE2 allowed for the upgrade, but the limit now stands 783 against 633 before. Nothing in that pull request changed the page.
  // The cause of the rise from 517 to 627 is content (#304, measured 2026-12-24): the same maps were drawn by the old and the new pages, one change at a time. The map had grown from 146 objects to 186 in that time, because nine content packs came in on 2026-12-14 and 2026-12-15.
  // Those 40 objects add 109 calls (515 to 624, both on r128). An archway that lost its door leaf takes 2 away. The three.js upgrade adds 3: current three draws a see-through two-sided material twice, r128 drew it once, and each level's soft shadows are up to three such meshes. With forceSinglePass on, the same map draws 624.
  // The post-processing seam (off by default) and the new way of counting (sceneCalls) add none: a separate count of the WebGL draws that reach the canvas gives the same number on every page.
  // On 2026-12-24 (commit 0f34ca8) the map holds 193 objects and draws 667 calls: the sign where the party begins (#179) adds 3 and the seven crypt pieces of #46 add 37.
  // With forceSinglePass set on the soft shadows (#341, 2026-12-24) the map of 193 objects draws 664 calls with Tactical and 665 with Parchment.
  // The eight Castle keep models of #46 (2026-12-24) bring it to 716 calls with Tactical and 717 with Parchment.
  // The eight Wizard's tower models and the four real Sewers models of #46 (2026-12-25) bring the map of 209 objects to 755 calls with Tactical and 756 with Parchment.
  // Loose rubble and Fallen leaves (#40, 2026-12-25), two parts each, bring the map of 211 objects to 759 calls with Tactical and 760 with Parchment. The gate of a fence (#55) is one door stamp more, and brings it to 760 and 761.
  // Until 2026-12-26 the limit was 783, floor(627 x 1.25) as BE4 asked. On that day the owner decided that each content pack raises it to the new measured count plus a small margin
  // (15 so far), because only a map that holds nearly every object comes near it. Raise it only with a pack, and keep the count of each one here.
  // 2026-12-26, the eight Sewers pieces of #46: the map of 219 objects draws 795 calls with Tactical and 796 with Parchment, 35 more than before.
  // 2026-12-26, the eight Desert ruins pieces of #46: the map of 227 objects draws 828 calls with Tactical and 829 with Parchment, 33 more than before.
  // 2026-12-27, the eight Deep cave pieces of #46: the map of 235 objects draws 850 calls with Tactical and 851 with Parchment, 22 more than before.
  // 2026-12-27, the eight Winter pieces of #46: the map of 243 objects draws 883 calls with Tactical and 884 with Parchment, 33 more than before.
  const LIMIT = 899;
  // The signal fire (#46) is a fire: alone on a floor it throws embers and smoke from the top of its basket.
  { page = await open('/?embed=1'); const m = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'every-object.json'), 'utf8')), at = (m.map || m).levels.flatMap((l) => l.objects).find((o) => o.typeId === 'signal_fire');
    for (const l of (m.map || m).levels) l.objects = l.objects.filter((o) => o === at);
    await page.setInputFiles('#file', { name: 'signal-fire.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(m)) }); await page.waitForTimeout(1500);
    const n = await page.evaluate(() => Spike.world.levels.flatMap((l) => (l.parts ? l.parts.group.children : [])).map((c) => c.geometry.attributes.position.count)); // embers, dust, smoke
    check('a signal fire throws embers and smoke (particles: ' + JSON.stringify(n) + ')', !!at && n.length === 3 && n[0] > 0 && n[2] > 0); await page.context().close(); }
  page = await open('/?embed=1', { reducedMotion: 'no-preference' });
  await page.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await page.waitForTimeout(2500);
  const calls = await page.evaluate(() => Spike.info().calls);
  check('the every-object map draws in at most ' + LIMIT + ' calls (now ' + calls + ')', calls > 0 && calls <= LIMIT);
  // Loose rubble and Fallen leaves (#40) have models of their own, not the plain box or plate: the stones reach into the floor and the leaves lie at their layer (LAYER.leaves, 0.055).
  const ground = await page.evaluate(() => [Spike.lowest('rubble_scatter', 1, 1), Spike.lowest('leaf_scatter', 1, 1)]);
  check('the rubble and the leaves have models of their own (lowest points ' + JSON.stringify(ground) + ')', ground[0] !== null && ground[0] <= 0.02 && ground[1] !== null && Math.abs(ground[1] - 0.055) < 0.001);
  { // a soft shadow is see-through and two-sided, which three.js 0.187 draws twice (back faces, then front) unless the material sets forceSinglePass (#341): each shadow mesh must cost one call
    const n = await page.evaluate(async () => {
      const drawn = async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); return Spike.info().calls; };
      const on = await drawn(); Spike.fx.setShadows(false); const off = await drawn(); Spike.fx.setShadows(true); await drawn();
      return { cost: on - off, meshes: Spike.world.levels.filter((lv) => lv.group.visible).reduce((sum, lv) => sum + lv.ao.children.length, 0) };
    });
    check('each soft-shadow mesh costs one draw call (' + n.meshes + ' meshes, ' + n.cost + ' calls)', n.meshes > 0 && n.cost === n.meshes);
  }
  { // #184: the clock left running for a few frames. Every frame moves the smoke, the flames flicker and the draw calls stay under the limit meanwhile; Reduce motion stops the smoke and puts each flame at rest
    const watch = () => page.evaluate(async () => {
      const lv = Spike.world.levels.find((l) => l.group.visible && l.flames.length), smoke = lv.parts.group.children.find((c) => c.geometry.attributes.puff).geometry.attributes.position;
      const frame = () => new Promise(requestAnimationFrame), seen = [];
      await frame(); await frame(); // the switch of Reduce motion is drawn
      for (let i = 0; i < 5; i++) { await frame(); seen.push({ smoke: smoke.array.join(), flames: lv.flames.map((f) => f.m.scale.toArray().join()).join(';'), rest: lv.flames.every((f) => f.m.scale.equals(f.s0)), calls: Spike.info().calls }); }
      return { smoke: new Set(seen.map((s) => s.smoke)).size, flames: new Set(seen.map((s) => s.flames)).size, rest: seen.every((s) => s.rest), calls: Math.max(...seen.map((s) => s.calls)) };
    });
    const moving = await watch(); await page.evaluate(() => Spike.fx.setReduced(true)); const held = await watch(); await page.evaluate(() => Spike.fx.setReduced(false));
    check('with the clock running, the smoke moves in every frame and the flames flicker (' + JSON.stringify(moving) + ')', moving.smoke === 5 && moving.flames > 1 && !moving.rest);
    check('and the draw calls stay within ' + LIMIT + ' while they move', moving.calls > 0 && moving.calls <= LIMIT);
    check('Reduce motion stops the smoke and puts every flame at rest (' + JSON.stringify(held) + ')', held.smoke === 1 && held.flames === 1 && held.rest);
  }
  const flick = await page.evaluate(async () => {
    const flames = Spike.world.levels[0].flames;
    if (!flames.length) return null;
    const mesh = flames[0].m, initial = mesh.scale.y;
    // A busy software renderer can spend the entire wall-clock sample on one frame.
    for (let i = 0; i < 4 && mesh.scale.y === initial; i++) await new Promise(requestAnimationFrame);
    return { n: flames.length, moved: mesh.scale.y !== initial, attached: !!mesh.parent };
  });
  // Reduce motion shows with the next frame, and a slow computer can need longer than any fixed wait for one. So this waits for two frames, not for a time.
  const stopMotion = () => page.evaluate(async () => { Spike.fx.setReduced(true); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); });
  { // embers drift with motion on and hold one pose under Reduce motion, now that the parts around them are batched
    await load(page, 'taste-showcase');
    const e1 = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const e2 = await page.evaluate(() => Spike.fx.sample());
    check('embers still drift', JSON.stringify(e1) !== JSON.stringify(e2));
    await stopMotion(); const h1 = await page.evaluate(() => Spike.fx.sample()); await page.waitForTimeout(700); const h2 = await page.evaluate(() => Spike.fx.sample());
    check('embers hold still under Reduce motion', JSON.stringify(h1) === JSON.stringify(h2));
    await page.evaluate(() => Spike.fx.setReduced(false));
  }
  { // smoke rises from the same fires; water and lava are drawn at a clock that moves with motion on and stays at one value under Reduce motion
    const sm = await page.evaluate(() => Spike.fx.smoke()); check('torches, braziers and fires smoke (the showcase map has a brazier)', !!sm && sm[0] > 0);
    const s1 = await page.evaluate(() => Spike.fx.smoke()); await page.waitForTimeout(700); const s2 = await page.evaluate(() => Spike.fx.smoke());
    check('smoke drifts with motion on', JSON.stringify(s1) !== JSON.stringify(s2));
    const c1 = await page.evaluate(() => Spike.fx.clock); await page.waitForTimeout(500); const c2 = await page.evaluate(() => Spike.fx.clock); check('the water and lava clock runs with motion on', c1 !== c2);
    await stopMotion();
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
    // Fixed delays do not guarantee a drawn frame (SwiftShader can stall for 0.5 s or more on a busy runner; CI runs 50919627669 and 50930744374), so count frames drawn by the renderer.
    // Spike.fx.clock stops under Reduce motion, so the renderer's own frame counter is used. Returns false if the frames did not arrive in time.
    const framesAfter = async (pg, n, minMs) => { const t0 = Date.now(), f0 = await pg.evaluate(() => Spike.renderer.info.render.frame); try { await pg.waitForFunction((t) => Spike.renderer.info.render.frame >= t, f0 + n, { polling: 50, timeout: 30000 }); } catch (e) { return false; } const left = minMs - (Date.now() - t0); if (left > 0) await pg.waitForTimeout(left); return true; };
    let lit = true; try { await page.waitForFunction(() => Spike.fx.lights().some((v) => v > 0), null, { polling: 50, timeout: 20000 }); } catch (e) { lit = false; console.log('torch lights never lit within 20 s in Walk mode'); }
    const l1 = await page.evaluate(() => Spike.fx.lights()); const ok1 = await framesAfter(page, 3, 400); const l2 = await page.evaluate(() => Spike.fx.lights());
    check('walking, the torch lights flicker with motion on', lit && ok1 && l1.some((v) => v > 0) && JSON.stringify(l1) !== JSON.stringify(l2));
    await page.evaluate(() => Spike.fx.setReduced(true)); const ok2 = await framesAfter(page, 3, 0);
    const r1 = await page.evaluate(() => Spike.fx.lights()); const ok3 = await framesAfter(page, 5, 700); const r2 = await page.evaluate(() => Spike.fx.lights());
    check('walking, the torch lights hold steady under Reduce motion', lit && ok2 && ok3 && r1.some((v) => v > 0) && JSON.stringify(r1) === JSON.stringify(r2));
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
    check('water, shallows and swamp floors move, and stone does not (' + JSON.stringify(fl) + ')', fl.water === 'moving-water' && fl.shallows === 'moving-shallows' && fl.swamp === 'moving-swamp' && fl.stone === 'surface-slabs');
    await page.context().close();
  }
  { // V-4, shader patches: water, shallows, swamp, lava and torch smoke are each a string replacement into a three.js shader chunk. patchChunk (src/birdseye/shaderpatch.ts) throws when a needle is missing,
    // so a three.js upgrade that renames a chunk fails here (as a page error, or as an effect with no applied patches), not as water that quietly stops moving.
    const W = 12, H = 6, cells = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => ({ terrainId: x < 2 ? 'water' : x < 4 ? 'shallows' : x < 6 ? 'swamp' : 'stone', passable: true, difficult: false, note: '' })));
    const put = (id, typeId, x, y) => ({ id, typeId, x, y, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
    const fx = { schemaVersion: 2, id: 'patches', name: 'patches', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'x', levels: [{ id: 'l', name: 'l', elevation: 0, width: W, height: H, cells, edges: [], objects: [put('o1', 'lava', 8, 2), put('o2', 'lava', 9, 2), put('o3', 'torch', 7, 1), put('o4', 'brazier', 10, 4)], lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] };
    fs.writeFileSync(path.join(root, 'test', 'out', 'patches.json'), JSON.stringify(fx));
    page = await open('/?embed=1', { reducedMotion: 'no-preference' }); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'patches.json')); await page.waitForTimeout(2000);
    const pt = await page.evaluate(() => Spike.shaderPatches());
    for (const effect of ['moving-water', 'moving-shallows', 'moving-swamp', 'moving-lava', 'smoke']) {
      const p = pt[effect];
      check('shader patch "' + effect + '" compiled and applied every needle (' + JSON.stringify(p) + ')', !!p && p.compiles > 0 && p.expected > 0 && p.applied === p.expected * p.compiles);
    }
    await page.context().close();
  }
  page = await open('/'); await load(page, 'greywatch-keep');
  const levelsNow = () => page.evaluate(() => ({ vis: Spike.world.levels.map((l) => l.group.visible), at: Spike.state.level, inst: Spike.world.levels.map((l) => l.group.children.filter((c) => c.isInstancedMesh).length) }));
  { // the pins over markers that a wall hides (#179): all five NPCs of Greywatch Keep can be found from its default view, and pins stay out of every other view
    const settled = () => page.evaluate(() => new Promise((r) => { let i = 0; const f = () => (++i >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
    await settled();
    // Each pin's head is measured on the picture itself: the view is drawn with and without the pins, and the 9 by 9 pixels at the head's middle have to differ.
    const five = await page.evaluate(() => {
      const r = Spike.renderer, lv = Spike.world.levels[0], W = 1280, H = 760, rt = new THREE.WebGLRenderTarget(W, H); let sc, cam;
      const draw = r.render; r.render = function (s, c) { sc = s; cam = c; return draw.call(this, s, c); }; Spike.ink.draw(); r.render = draw;
      const shot = () => { r.setRenderTarget(rt); draw.call(r, sc, cam); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); return px; };
      const withPins = shot(); lv.pins.heads.visible = lv.pins.stems.visible = false; const without = shot(); lv.pins.heads.visible = lv.pins.stems.visible = true; rt.dispose();
      const m = new THREE.Matrix4(), v = new THREE.Vector3(), shown = lv.pins.shown;
      return lv.L.objects.filter((o) => o.typeId === 'npc').map((o) => {
        const i = shown.indexOf(o.id); if (i < 0) return { at: o.x + ',' + o.y, pin: false, changed: 0 };
        lv.pins.heads.getMatrixAt(i, m); v.set(0, 0.8, 0).applyMatrix4(m).project(cam); const px = Math.round((v.x + 1) * W / 2), py = Math.round((v.y + 1) * H / 2); let changed = 0;
        for (let y = py - 4; y <= py + 4; y++) for (let x = px - 4; x <= px + 4; x++) { const k = (y * W + x) * 4; if (Math.abs(withPins[k] - without[k]) + Math.abs(withPins[k + 1] - without[k + 1]) + Math.abs(withPins[k + 2] - without[k + 2]) > 24) changed++; }
        return { at: o.x + ',' + o.y, pin: true, changed };
      });
    });
    check('all five NPCs of Greywatch Keep have a pin that shows at the default view (' + JSON.stringify(five) + ')', five.length === 5 && five.every((p) => p.pin && p.changed >= 60));
    // The party's start: a sign on its square, its arrow turned the way the walk begins. Shown here and never while walking.
    const sign = await page.evaluate(() => { const o = Spike.world.levels[0].L.objects.find((q) => q.typeId === 'player_start'), s = Spike.starts(); Spike.setMode('walk'); const a = Spike.state.P.a; Spike.setMode('over'); return { s, x: o.x + 0.5, z: o.y + 0.5, arrow: [-Math.sin(s[0].at[0][2]), -Math.cos(s[0].at[0][2])], face: [Math.cos(a), Math.sin(a)] }; });
    check('the overview shows where the party begins, facing the way it faces (' + JSON.stringify(sign) + ')', sign.s[0].visible && sign.s[0].at.length === 1 && sign.s[1] === null && sign.s[0].at[0][0] === sign.x && sign.s[0].at[0][1] === sign.z && Math.hypot(sign.arrow[0] - sign.face[0], sign.arrow[1] - sign.face[1]) < 1e-6);
    await settled();
    let pins = await page.evaluate(() => Spike.pins()); check('stacked, the level below shows no pins, which would stick up through the floor (' + JSON.stringify(pins.map((p) => p.drawn)) + ')', pins[0].drawn >= 5 && pins[1].markers > 0 && pins[1].drawn === 0);
    await page.evaluate(() => { Spike.state.pitch = 1.5; }); await settled(); pins = await page.evaluate(() => Spike.pins()); check('from straight above every marker is in sight and no pin shows (' + pins[0].drawn + ')', pins[0].drawn === 0);
    await page.evaluate(() => { Spike.state.pitch = 0.9; Spike.setMode('walk'); }); await settled(); check('walking shows no pin and no start sign', await page.evaluate(() => Spike.pins().every((p) => p.drawn === 0) && Spike.starts()[0].visible === false));
    await page.evaluate(() => { Spike.setMode('over'); Spike.fx.setReduced(false); }); await settled(); const back = await page.evaluate(() => Spike.pins()[0].drawn);
    await page.evaluate(() => Spike.fly.start()); await settled(); const flying = await page.evaluate(() => ({ on: Spike.fly.on, drawn: Spike.pins()[0].drawn })); await page.evaluate(() => Spike.fly.stop());
    check('the overview shows them again (' + back + ') and the fly-through shows none', back >= 5 && flying.on && flying.drawn === 0);
    await page.evaluate(() => { Spike.world.levels[0].group.visible = true; Object.assign(Spike.state, { yaw: -0.7, pitch: 0.9 }); Spike.setMode('over'); }); await settled();
  }
  let lv = await levelsNow(); check('a multi-level map starts on its first level, every level instanced', lv.at === 0 && lv.vis.every(Boolean) && lv.inst.every((n) => n > 0));
  await page.click('#levels button:nth-child(2)'); await page.waitForTimeout(400); lv = await levelsNow();
  check('picking the upper level hides the one below it', lv.at === 1 && !lv.vis[0] && lv.vis[1]);
  await page.click('#levels button:nth-child(1)'); await page.waitForTimeout(400); lv = await levelsNow();
  check('picking the first level again shows both', lv.at === 0 && lv.vis[0] && lv.vis[1]);
  await page.context().close();
  { // Baked light (#98 part 3, 2026-12-13): each level with a light source paints the editor's Tactical light into its floors' light map, in the overview only
    const vm = require('vm'), sb = { console }; vm.createContext(sb); vm.runInContext(require('../scripts/lib/source-files.cjs').readCoreModelText() + '\nthis.Model = Model;', sb); const M = sb.Model;
    const lit = (p) => p.evaluate(() => Spike.fx.bake().map((b) => b && b.on));
    page = await open('/?embed=1'); await load(page, 'taste-showcase');
    check('the overview lights the floors of a level with a light source', (await lit(page))[0] === true);
    // #184: a floor that changes shaders on L holds the page still while the new one is compiled, so neither way of the first press may make a program
    const programs = (p) => p.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); return Spike.renderer.info.programs.length; });
    const onStart = await programs(page);
    await page.keyboard.press('l'); const firstOff = await programs(page);
    check('the first press of L, light off, compiles no shader (' + onStart + ' programs, then ' + firstOff + ')', firstOff === onStart);
    check('key L turns the light off, and the choice is saved', (await lit(page))[0] === false && !(await page.evaluate(() => Spike.fx.light)) && (await page.evaluate(() => localStorage.getItem('gridwalk.b3d.light'))) === '0');
    await page.keyboard.press('l'); await page.evaluate(() => Spike.setMode('walk')); await page.waitForTimeout(400);
    check('walking, the floors carry no light map, so the six pooled lights are the only torchlight', (await lit(page))[0] === false && await page.evaluate(() => Spike.world.levels.every((lv) => lv.floorMats.every((m) => !m.lightMap))));
    await page.evaluate(() => Spike.setMode('over')); await page.waitForTimeout(400); check('back in the overview the light returns', (await lit(page))[0] === true);
    check('the help line names L', /L light/.test(await page.textContent('#help')));
    const hash = () => page.evaluate(() => Spike.photo.bake(0));
    const h1 = await hash(); await page.waitForTimeout(1000); check('the baked light is the same after a second of frames, so it is static', h1 === await hash());
    await stopMotion(); check('and under Reduce motion', h1 === await hash());
    check('the viewer\'s LIGHTS table equals the catalog\'s light fields', await page.evaluate((cat) => { const T = Spike.fx.table(); return cat.every((c) => T[c.typeId] && T[c.typeId][0] === c.radius && T[c.typeId][1] === parseInt(c.color.slice(1), 16)) && Object.keys(T).length === cat.length; }, M.CATALOG.filter((c) => c.light).map((c) => ({ typeId: c.typeId, radius: c.light.radius, color: c.light.color }))));
    await page.context().close();
    page = await open('/?embed=1'); await page.evaluate(() => localStorage.setItem('gridwalk.b3d.light', '1')); await page.goto('http://localhost:' + PORT + '/?embed=1&light=0'); await page.waitForTimeout(1200); await load(page, 'taste-showcase');
    check('?light=0 wins over the saved choice', (await lit(page))[0] === false && !(await page.evaluate(() => Spike.fx.light)));
    const offStart = await programs(page);
    await page.keyboard.press('l'); const firstOn = await programs(page);
    check('the first press of L, light on, compiles no shader either (' + offStart + ' programs, then ' + firstOn + ')', (await lit(page))[0] === true && firstOn === offStart);
    await page.context().close();
    // a hall with a torch, a closed door at x = 4 and lava far to the east: the pool stops at the door, opens with it, and the lava's own cell stays black
    const mk = (objects, edges, w) => ({ schemaVersion: 2, id: 'baked', name: 'baked', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'x', levels: [{ id: 'l', name: 'l', elevation: 0, width: w, height: 3, cells: Array.from({ length: 3 }, () => Array.from({ length: w }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' }))), edges, objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] });
    const ob = (id, typeId, x, y) => ({ id, typeId, x, y, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
    fs.writeFileSync(path.join(root, 'test', 'out', 'baked.json'), JSON.stringify(mk([ob('t1', 'torch', 1, 1), ob('lv', 'lava', 10, 1)], [{ x: 4, y: 1, side: 'w', type: 'door', state: 'closed', variant: 'wood' }], 12)));
    fs.writeFileSync(path.join(root, 'test', 'out', 'unlit.json'), JSON.stringify(mk([], [], 12)));
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'baked.json')); await page.waitForTimeout(1500);
    const px = (cx, cy) => page.evaluate(([x, y]) => { const b = Spike.world.levels[0].bake, d = b.tex.image.data, i = ((y * 8 + 4) * b.w + x * 8 + 4) * 4; return d[i] + d[i + 1] + d[i + 2]; }, [cx, cy]);
    const behind = await px(4, 1), near = await px(2, 1); check('a closed door stops the pool (beyond the door ' + behind + ', beside the torch ' + near + ')', near > 40 && behind === 0);
    check('the texels under a lava object are black', (await px(10, 1)) === 0 && (await px(9, 1)) > 0);
    await page.evaluate(() => { const P = Spike.state.P; Spike.setMode('walk'); P.x = 4.55; P.z = 1.5; P.a = Math.PI; Spike.interact(); }); await page.waitForTimeout(300);
    await page.evaluate(() => Spike.setMode('over')); await page.waitForTimeout(500);
    const opened = await px(4, 1); check('a door opened in Walk redraws the pool when the overview returns (beyond the door now ' + opened + ')', opened > 0);
    await page.context().close();
    // A barred door lets the pool through while closed and a curtain stops it, as in the editor (#179), and each looks its part: rays through the leaf's own shape pass between the bars and never through the cloth.
    // A secret door stays a plain stretch of wall, whatever else its record says: no leaf, no light and no prompt.
    page = await open('/?embed=1');
    const doorMap = async (type, variant, state) => {
      const file = ['leaf', type, variant, state].join('-') + '.json'; // a new name each time: choosing the same file again is no change to the page
      fs.writeFileSync(path.join(root, 'test', 'out', file), JSON.stringify(mk([ob('t1', 'torch', 1, 1)], [{ x: 4, y: 1, side: 'w', type, state, variant }], 12)));
      await page.setInputFiles('#file', path.join(root, 'test', 'out', file)); await page.waitForFunction((v) => { const e = Spike.world.map.levels[0].edges[0]; return !!e && Spike.world.map.id === 'baked' && [e.type, e.variant, e.state].join() === v; }, [type, variant, state].join()); await page.waitForTimeout(300);
      return Object.assign({ behind: await px(4, 1), near: await px(2, 1) }, await page.evaluate(() => {
        const lv = Spike.world.levels[0], d = [...lv.doors.values()][0], blocked = lv.nav.bw[1 * 13 + 4]; if (!d) return { blocked, leaf: null };
        lv.group.updateMatrixWorld(true); const rc = new THREE.Raycaster(); let hit = 0;
        for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) { rc.set(new THREE.Vector3(3, 0.2 + j * 0.055, 1.17 + i * 0.034), new THREE.Vector3(1, 0, 0)); if (rc.intersectObject(d.pivot, true).length) hit++; }
        return { blocked, leaf: hit / 400 };
      }));
    };
    const grille = await doorMap('door', 'barred', 'closed'), cloth = await doorMap('door', 'curtain', 'closed'), wood = await doorMap('door', 'wood', 'closed'), hush = await doorMap('secret', 'barred', 'closed'), arch = await doorMap('door', 'archway', 'closed');
    check('an archway that a hand-edited file marks closed lets the light and the walker through (' + JSON.stringify(arch) + ')', arch.leaf === null && arch.behind > 0 && arch.near > 40 && arch.blocked === 0);
    check('a closed barred door is mostly gaps, lets the light through and stops walking (' + JSON.stringify(grille) + ')', grille.leaf > 0.1 && grille.leaf < 0.5 && grille.behind > 0 && grille.near > 40 && grille.blocked === 1);
    check('a closed curtain covers its opening and stops light and walking (' + JSON.stringify(cloth) + '; a wooden door ' + JSON.stringify(wood) + ')', cloth.leaf === 1 && wood.leaf === 1 && cloth.behind === 0 && wood.behind === 0 && cloth.near > 40 && cloth.blocked === 1);
    check('a secret door is a wall and nothing more: no leaf, and no light past it (' + JSON.stringify(hush) + ')', hush.leaf === null && hush.behind === 0 && hush.near > 40 && hush.blocked === 1);
    { // a chandelier over a table hides its shadow ring on the floor, so the chains it hangs by have to show from above (#179): straight down, some rays meet it well over its hoop (1.45), up to the ceiling's height and no higher
      const two = (o) => Object.assign(o, { w: 2, h: 2 });
      fs.writeFileSync(path.join(root, 'test', 'out', 'hanging.json'), JSON.stringify(mk([two(ob('rt', 'round_table', 6, 0)), two(ob('ch', 'chandelier', 6, 0))], [], 12)));
      await page.setInputFiles('#file', path.join(root, 'test', 'out', 'hanging.json')); await page.waitForFunction(() => Spike.world.map.levels[0].objects.some((o) => o.id === 'ch')); await page.waitForTimeout(300);
      const hang = await page.evaluate(() => { const lv = Spike.world.levels[0], rc = new THREE.Raycaster(); lv.group.updateMatrixWorld(true); let over = 0, top = 0;
        for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) { rc.set(new THREE.Vector3(6.5 + (i + 0.5) / 30, 5, 0.5 + (j + 0.5) / 30), new THREE.Vector3(0, -1, 0)); const h = rc.intersectObject(lv.group, true).filter((x) => !x.object.isPoints && !x.object.material.transparent)[0]; if (h && h.point.y > 1.52) over++; if (h) top = Math.max(top, h.point.y); }
        return { over: over / 900, top }; });
      check('a chandelier over a table shows from above what it hangs by (' + JSON.stringify(hang) + ')', hang.over > 0.08 && Math.abs(hang.top - 1.8) < 0.01);
    }
    { // the pin test (#179): a pillar in front of a marker raises a pin, a lamp post and a ladder do not. Each prop stands one square toward the camera from its marker
      fs.writeFileSync(path.join(root, 'test', 'out', 'pin-props.json'), JSON.stringify(mk([ob('byLamp', 'npc', 7, 1), ob('q1', 'street_lamp', 8, 1), ob('byLadder', 'treasure', 11, 1), ob('q2', 'ladder', 12, 1), ob('byPillar', 'npc', 15, 1), ob('q3', 'pillar', 16, 1)], [], 24)));
      await page.setInputFiles('#file', path.join(root, 'test', 'out', 'pin-props.json')); await page.waitForFunction(() => Spike.world.map.levels[0].objects.some((o) => o.id === 'byLamp'));
      const shown = await page.evaluate(async () => { const out = []; Object.assign(Spike.state, { yaw: 0, pitch: 0.75, dist: 20 });
        for (const o of Spike.world.levels[0].L.objects.filter((q) => q.id.startsWith('by'))) { Spike.state.target.set(o.x + 0.5, 0, o.y + 0.5); await new Promise((r) => { let i = 0; const f = () => (++i >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }); if (Spike.pins()[0].shown.includes(o.id)) out.push(o.id); }
        return out; });
      check('a marker behind a pillar has a pin, and one behind a lamp post or a ladder has none (' + shown.join() + ')', shown.join() === 'byPillar');
    }
    await doorMap('door', 'curtain', 'open'); await stopMotion();
    const drawn = await page.evaluate(() => { const d = [...Spike.world.levels[0].doors.values()][0]; return { width: d.pivot.scale.x, turn: d.pivot.rotation.y }; }), past = await px(4, 1);
    check('an open curtain is drawn to one side, does not swing and lets the light through (' + JSON.stringify(drawn) + ', ' + past + ')', Math.abs(drawn.width - 0.22) < 1e-6 && drawn.turn === 0 && past > 0);
    { // the player photo builds its own doors; a curtain the DM opened while walking has to stand open there too
      const json = JSON.stringify(mk([], [{ x: 4, y: 1, side: 'w', type: 'door', state: 'closed', variant: 'curtain' }], 12));
      await page.evaluate((json) => localStorage.setItem('gridwalk.handoff3d', JSON.stringify({ at: 1, level: 0, json, player: json, playerRule: 2 })), json); await page.goto('http://localhost:' + PORT + '/?from=editor&embed=1'); await page.waitForFunction(() => window.Spike && Spike.world);
      await page.evaluate(() => { Spike.fx.setReduced(true); Spike.setMode('walk'); const P = Spike.state.P; P.x = 4.55; P.z = 1.5; P.a = Math.PI; }); await page.waitForTimeout(300);
      const prompt = await page.textContent('#prompt'); await page.evaluate(() => { Spike.interact(); Spike.setMode('over'); }); await page.waitForTimeout(300);
      const inPhoto = await page.evaluate(() => new Promise((res) => { const r = Spike.renderer, draw = r.render, dm = Spike.world; setTimeout(() => res(null), 15000);
        r.render = function (s, c) { if (Spike.world !== dm) { const d = [...Spike.world.levels[0].doors.values()][0]; res({ width: d.pivot.scale.x }); } return draw.call(this, s, c); }; Spike.photo.take(); }));
      check('a curtain is called a curtain (' + prompt + '), and one opened while walking is open in the player photo (' + JSON.stringify(inPhoto) + ')', prompt === 'E  Open curtain' && !!inPhoto && Math.abs(inPhoto.width - 0.22) < 1e-6);
    }
    await page.context().close();
    page = await open('/?embed=1'); await page.setInputFiles('#file', path.join(root, 'test', 'out', 'unlit.json')); await page.waitForTimeout(1500);
    check('a level with no light source has no bake, no uv2 and no light map', await page.evaluate(() => { const lv = Spike.world.levels[0]; return lv.bake == null && lv.floorMats.every((m) => !m.lightMap) && lv.group.children.filter((c) => c.userData.terrain).every((c) => !c.geometry.attributes.uv2); }));
    await page.context().close();
    { // #184: the light of a level with more than 4,000 sources (BAKE_STEP) is painted over several frames, and ends as the same light that is painted in one go.
      // The page counts its own frames from a fresh painting, all in one evaluate, so the machine's speed does not matter. The page's frame runs before this callback, so 8,401 sources need exactly three.
      page = await open('/?embed=1'); const many = Array.from({ length: 8400 }, (_, i) => ob('lv' + i, 'lava', i % 200 * 2, Math.floor(i / 200) % 3)); // several on one square, because only their number counts, and every second column free, because the floor under lava stays black
      fs.writeFileSync(path.join(root, 'test', 'out', 'crowded.json'), JSON.stringify(mk([...many, ob('t1', 'torch', 5, 1)], [], 400)));
      await page.setInputFiles('#file', path.join(root, 'test', 'out', 'crowded.json'));
      await page.waitForFunction(() => Spike.world.map.id === 'baked' && !Spike.world.levels[0].bake.pending, null, { timeout: 60000 });
      const r = await page.evaluate(async () => {
        const b = Spike.world.levels[0].bake, loaded = Spike.photo.bake(0), px = b.tex.image.data, lit = px.some((v, i) => i % 4 < 3 && v > 0); let frames = 0;
        px.fill(0); b.draw(); const pending = b.pending; while (b.pending && frames < 20) { await new Promise((q) => requestAnimationFrame(q)); frames++; }
        const again = Spike.photo.bake(0) === loaded; px.fill(0); b.draw(); b.finish(); return { lit, pending, frames, again, same: Spike.photo.bake(0) === loaded };
      });
      check('a crowded level is lit over several frames, with the light that one go gives (' + JSON.stringify(r) + ')', r.lit && r.pending && r.frames === 3 && r.again && r.same);
      await page.context().close();
    }
    { // #184: replacing the map lets go of the old one's own shapes, materials and buffers, and keeps the shared ones: twenty loads of two sample maps hold what two loads of each hold, and the picture stays the same to the byte
      const ctx = await browser.newContext({ viewport: { width: 800, height: 500 }, reducedMotion: 'reduce' }), pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); await guard(pg);
      await pg.addInitScript(() => { window.__live = 0; const P = WebGL2RenderingContext.prototype, mk = P.createBuffer, rm = P.deleteBuffer; P.createBuffer = function () { window.__live++; return mk.call(this); }; P.deleteBuffer = function (b) { if (b) window.__live--; return rm.call(this, b); }; });
      await pg.goto('http://localhost:' + PORT + '/?embed=1'); await pg.waitForFunction(() => !!(window.Spike && Spike.world), null, { timeout: 30000 });
      const held = await pg.evaluate(async () => {
        const out = [], sel = document.getElementById('selMap'), next = () => new Promise((r) => requestAnimationFrame(r)); let picture = '';
        for (let i = 0; i < 20; i++) {
          const was = Spike.world; sel.value = ['taste-showcase', 'leaning-spire'][i % 2]; sel.onchange({ target: sel }); while (Spike.world === was) await new Promise((r) => setTimeout(r, 5));
          for (let k = 0; k < 3; k++) await next(); // this callback runs after the page's own frame, so the canvas still holds the picture
          picture = document.getElementById('gl').toDataURL(); const m = Spike.renderer.info.memory; out.push([m.geometries, m.textures, window.__live, picture]);
        }
        return { n: out.map((o) => o.slice(0, 3).join('/')), same: out[2][3] === out[18][3] && out[3][3] === out[19][3], drawn: picture.length };
      });
      check('twenty loads of two maps hold no more shapes, textures and buffers than four (' + [held.n[2], held.n[3], held.n[18], held.n[19]].join(', ') + ') and draw the same pictures', held.n[2] === held.n[18] && held.n[3] === held.n[19] && held.same && held.drawn > 20000);
      await ctx.close();
    }
    // the port of castRay gives the editor's own ray lengths, on every light of two maps
    for (const [name, file] of [['sunken-keep', path.join(mapsDir, 'sunken-keep.json')], ['every-object', path.join(root, 'test', 'out', 'every-object.json')]]) {
      page = await open('/?embed=1'); await page.setInputFiles('#file', file); await page.waitForTimeout(2000);
      const map = M.migrate(JSON.parse(fs.readFileSync(file, 'utf8'))); let n = 0, bad = 0; const dirs = await page.evaluate(() => Array.from({ length: 180 }, (_, j) => { const a = j / 180 * (Math.PI * 2) + 0.0123; return [Math.cos(a), Math.sin(a)]; })); // the page's own cos and sin, so only the ray cast is compared
      for (let i = 0; i < map.levels.length; i++) for (const src of (await page.evaluate((k) => Spike.fx.rays(k), i)) || []) for (let j = 0; j < 180; j++) { n++; if (M.castRay(map.levels[i], src.x, src.y, dirs[j][0], dirs[j][1], src.r) !== src.d[j]) bad++; }
      check('the light ray cast matches Model.castRay on ' + name + ' (' + n + ' rays, ' + bad + ' differ)', n > 0 && bad === 0);
      await page.context().close();
    }
  }
  { // 8. The lift (#100): opened from the editor's Map view (&lift=ox,oy,zoom), the overview rises from the plan the DM was looking at.
    // These pages run the way the editor runs them (a handoff in localStorage, ?from=editor&embed=1) with the frames stepped by the script, 1/60 s apart.
    const liftMap = JSON.parse(fs.readFileSync(path.join(mapsDir, 'greywatch-keep.json'), 'utf8')), hand = JSON.stringify({ at: 1, level: 0, json: JSON.stringify(liftMap) });
    const VIEW = [322, 78, 23.9], Q = '/?from=editor&embed=1&lift=' + VIEW.join(',');
    const openLift = async (q, opts) => {
      const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 760 } }, opts || {})), pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await guard(pg);
      await pg.addInitScript((h) => { localStorage.setItem('gridwalk.handoff3d', h); window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__k = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { const t = 1000 + (window.__k++) * 1000 / 60, q = window.__q; window.__q = []; for (const cb of q) cb(t); } }; }, hand);
      await pg.goto('http://localhost:' + PORT + '' + q); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
      // record the camera and every level's height at the moment of each draw
      await pg.evaluate(() => { const lk = THREE.PerspectiveCamera.prototype.lookAt; THREE.PerspectiveCamera.prototype.lookAt = function (...a) { window.__cam = this; return lk.apply(this, a); }; const um = THREE.Scene.prototype.updateMatrixWorld; THREE.Scene.prototype.updateMatrixWorld = function (f) { window.__ys = Spike.world.levels.map((l) => l.group.position.y); return um.call(this, f); }; /* the renderer calls this on the scene at the start of every draw */ });
      return { ctx, pg, step: (n) => pg.evaluate((k) => window.__step(k), n) };
    };
    const rise = (pg) => pg.evaluate(() => { const w = [], p = []; for (const lv of Spike.world.levels) { for (const o of lv.rise.walls) w.push(o.scale.y); for (const o of lv.rise.props) p.push(o.scale.y); } return { w: [Math.min(...w), Math.max(...w), w.length], p: [Math.min(...p), Math.max(...p), p.length] }; });
    const lstate = (pg) => pg.evaluate(() => ({ on: Spike.lift.on, t: Spike.lift.t, cls: document.documentElement.className, op: document.getElementById('gl').style.opacity }));
    const still = (pg) => pg.evaluate(() => { const gl = document.getElementById('gl'); for (const e of document.body.querySelectorAll('*')) if (e !== gl && !e.contains(gl)) e.style.visibility = 'hidden'; }).then(() => pg.screenshot({ timeout: SHOT_TIMEOUT }));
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
    for (const q of ['/?from=editor&embed=1', '/?from=editor&embed=1&lift=NaN,78,23.9', '/?from=editor&embed=1&lift=322,78,0', '/?from=editor&embed=1&lift=322,78,-3', '/?from=editor&embed=1&lift=322,78,1e-307', '/?from=editor&lift=322,78,23.9']) {
      L = await openLift(q); await L.step(2); st = await lstate(L.pg); check('no lift for ' + q.slice(1), !st.on && st.cls === ''); await L.ctx.close();
    }
  }
  { // 9. Creature standees (#37 part 4). The editor hands over a picture, w, height and lift for each creature type on the map; the viewer stands each creature up as a plane that faces the camera.
    // The fixture is built by the editor itself (make-creatures.cjs drives the Vite build in dist/), so the handoff is the one the editor builds: 30 creatures, 14 types, every size from Tiny to Gargantuan.
    require('child_process').execFileSync(process.execPath, [path.join(root, 'test', 'make-creatures.cjs')], { stdio: 'inherit' });
    const payload = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'creatures.handoff.json'), 'utf8')), types = Object.keys(payload.creatures);
    const nopic = JSON.stringify({ ...payload, creatures: Object.fromEntries(types.map((k) => [k, { w: payload.creatures[k].w, height: payload.creatures[k].height, lift: payload.creatures[k].lift }])) });
    const openHand = async (hand, q, opts) => {
      const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }, opts || {})), pg = await ctx.newPage();
      pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await guard(pg); await pg.addInitScript((h) => { if (h) localStorage.setItem('gridwalk.handoff3d', h); }, hand);
      await pg.goto('http://localhost:' + PORT + '' + (q || '/?from=editor&embed=1')); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
      return { ctx, pg };
    };
    const frames = (pg, n) => pg.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n || 3);
    const pose = async (pg, p) => { await pg.evaluate((p) => { const S = Spike.state; Spike.setMode('over'); S.target.set(p.t[0], 0, p.t[1]); S.yaw = p.yaw; S.pitch = p.pitch; S.dist = p.dist; }, p); await frames(pg, 3); };
    // every standee of the first level, with its plane's up and facing vectors and its top-centre point, read from its instance matrix
    const planes = (pg) => pg.evaluate(() => { const m = new THREE.Matrix4(), v = new THREE.Vector3(), out = []; for (const t of Spike.stand.levels()[0].types) for (let i = 0; i < t.n; i++) { t.im.getMatrixAt(i, m); const e = m.elements, sy = Math.hypot(e[4], e[5], e[6]), sx = Math.hypot(e[0], e[1], e[2]); out.push({ x: t.xz[3 * i], z: t.xz[3 * i + 1], right: [e[0] / sx, e[1] / sx, e[2] / sx], up: [e[4] / sy, e[5] / sy, e[6] / sy], nrm: [e[8], e[9], e[10]], base: [e[12], e[13], e[14]], w: sx, h: sy, ink: t.info.ink }); } return out; });
    const rise = (pg) => pg.evaluate(() => { const o = []; for (const lv of Spike.world.levels) for (const c of lv.rise.props) o.push(c.scale.y); return { min: Math.min(...o), max: Math.max(...o), n: o.length, stand: Spike.world.levels.flatMap((lv) => (lv.stand ? [lv.stand.shadow, ...lv.stand.bases.map((b) => b.im), ...lv.stand.types.map((t) => t.im)] : [])).map((c) => c.scale.y) }; });
    // a. with the handoff: 14 types, a picture for each, one InstancedMesh and one shared material for each type
    let H = await openHand(JSON.stringify(payload)); await frames(H.pg, 6);
    const st = await H.pg.evaluate(() => { const info = Spike.stand.info(), lv = Spike.stand.levels()[0]; return { n: info && info.length, pics: info && info.every((e) => e.picture), types: lv.types.length, total: lv.types.reduce((a, t) => a + t.n, 0), oneMat: lv.types.every((t) => t.im.material === t.info.mat) && new Set(lv.types.map((t) => t.im.material.uuid)).size === lv.types.length, noCast: [lv.shadow, ...lv.types.map((t) => t.im)].every((c) => c.castShadow === false), alpha: lv.types.every((t) => t.info.mat.alphaTest === 0.5 && t.info.mat.side === THREE.DoubleSide && !!t.info.mat.map), calls: Spike.info().calls }; });
    check('the handoff stands up 14 creature types, each with a picture (' + st.n + ')', st.n === types.length && st.pics);
    check('30 creatures become 30 standees, one InstancedMesh for each of the 14 types, one shared material each (' + st.total + ' in ' + st.types + ')', st.total === 30 && st.types === types.length && st.oneMat);
    check('a standee casts no sun shadow, and its material is double sided with alphaTest 0.5', st.noCast && st.alpha);
    { // the base discs: one InstancedMesh for each side colour (foe red, ally blue, neutral amber, as on the map), 30 discs in all, at the creature base height; the contact shadows are one more
      const bs = await H.pg.evaluate(() => { const lv = Spike.stand.levels()[0], c = (h) => h; /* getHex() gives back the sRGB number the colour was set from: three keeps it linear inside (colour management, on since r152) */ return { sides: lv.bases.map((b) => [b.side, b.im.count, b.im.material.color.getHex() === c({ foe: 0xc8372d, ally: 0x2f7fd0, neutral: 0xd9a521 }[b.side]), b.im.castShadow, b.im.geometry === lv.bases[0].im.geometry]), shadows: lv.shadow.count }; });
      check('the base discs are three draw calls, one for each side colour, and cast no shadow (' + JSON.stringify(bs.sides) + ')', bs.sides.length === 3 && bs.sides.every((s) => s[1] > 0 && s[2] && !s[3] && s[4]) && bs.sides.reduce((a, s) => a + s[1], 0) === 30 && bs.shadows === 30);
    }
    { // the contact shadow of a big creature stays inside its footprint (a little over: the wall's face), so it never darkens the floor of the next room
      const sh = await H.pg.evaluate(() => { const lv = Spike.stand.levels()[0], os = Spike.world.map.levels[0].objects, m = new THREE.Matrix4(); return os.map((o, i) => { lv.shadow.getMatrixAt(i, m); return { half: Math.min(o.w, o.h) / 2, r: m.elements[0] }; }); });
      check('every contact shadow stays inside its footprint plus 0.04 cells (the biggest reaches ' + Math.max(...sh.map((s) => s.r - s.half)).toFixed(3) + ' past it)', sh.length === 30 && sh.every((s) => s.r <= s.half + 0.04 + 1e-6) && sh.some((s) => s.half >= 1.5)); }
    // b. sizes come from the handoff (height and lift in walls, 1.5 cells a wall; w in cells): the kobold hovers, the rat is the smallest, the purple worm the biggest
    const info = await H.pg.evaluate(() => Spike.stand.info()), by = Object.fromEntries(info.map((e) => [e.id, e]));
    check('width, height and lift come from the handoff (kobold lift ' + by.kobold.lift.toFixed(3) + ' cells, rat ' + by.rat.h.toFixed(2) + ' high, purple worm ' + by.purple_worm.h.toFixed(2) + ')', Math.abs(by.kobold.lift - payload.creatures.kobold.lift * 1.5) < 1e-9 && by.kobold.lift > 0 && by.goblin.lift === 0 && Math.abs(by.rat.h - payload.creatures.rat.height * 1.5) < 1e-9 && Math.abs(by.purple_worm.w - payload.creatures.purple_worm.w) < 1e-9 && by.rat.tiny && !by.goblin.tiny && by.rat.h < by.goblin.h && by.goblin.h < by.orc.h && by.orc.h < by.ogre.h && by.ogre.h < by.hill_giant.h && by.hill_giant.w > by.ogre.w && by.ogre.w > by.orc.w);
    // c. the overview at pitch 0.9, 1.0 and 1.5 (the camera at yaw pi/2 looks north, so the standees lean back toward -z): the lean is min(pitch, 1) for a standee in the open, the face points at the camera
    const open = (ps) => ps.filter((p) => p.z > 14 && p.z < 20); // the block at y = 18, 5.5 cells from the partition
    for (const pitch of [0.9, 1.0, 1.5]) {
      await pose(H.pg, { t: [10, 10], yaw: Math.PI / 2, pitch, dist: 30 }); const ps = open(await planes(H.pg)), now = await H.pg.evaluate(() => ({ tilt: Spike.stand.now.tilt, pitch: Spike.state.pitch })), want = Math.min(pitch, 1);
      const okUp = ps.length > 10 && ps.every((p) => Math.abs(p.up[1] - Math.cos(want)) < 1e-6 && Math.abs(p.up[2] + Math.sin(want)) < 1e-6 && Math.abs(p.up[0]) < 1e-6), okFace = ps.every((p) => Math.abs(p.nrm[2] - Math.cos(want)) < 1e-6 && Math.abs(p.nrm[1] - Math.sin(want)) < 1e-6);
      check('overview at pitch ' + pitch + ': a standee in the open leans back by min(pitch, 1) = ' + want + ' about its bottom edge, and faces the camera (' + ps.length + ' checked)', okUp && okFace && Math.abs(now.tilt - want) < 1e-12);
    }
    // d. the lean is shortened beside a wall, so the plane never reaches into it: the north wall's face is at z = 0.06 and the partition's south face at z = 12.06
    for (const pitch of [1.0, 1.5]) {
      await pose(H.pg, { t: [14, 6], yaw: Math.PI / 2, pitch, dist: 30 }); const ps = await planes(H.pg);
      const worst = (rows, face) => Math.min(...rows.map((p) => p.base[2] + p.up[2] * p.h - face)); // how far the top is on the open side of the wall face (negative: inside the wall)
      const north = ps.filter((p) => p.z < 3), part = ps.filter((p) => p.z > 12 && p.z <= 14), hug = Math.min(...north.map((p) => Math.acos(Math.min(1, p.up[1])))), free = Math.min(...open(ps).map((p) => Math.acos(Math.min(1, p.up[1]))));
      check('pitch ' + pitch + ': no standee reaches into the north wall (' + north.length + ', worst top ' + worst(north, 0.06).toFixed(3) + ' cells clear) or the partition (' + part.length + ', ' + worst(part, 12.06).toFixed(3) + ')', north.length >= 12 && part.length >= 5 && worst(north, 0.06) >= -1e-6 && worst(part, 12.06) >= -1e-6);
      check('pitch ' + pitch + ': a standee in the open still leans the full ' + Math.min(pitch, 1) + ' while the ones at the wall lean less (' + free.toFixed(3) + ' against ' + hug.toFixed(3) + ' at the wall)', Math.abs(free - Math.min(pitch, 1)) < 1e-6 && hug < free);
    }
    // d2. the same from the diagonals, where a corner of the plane's top edge meets a wall before the centre does: the top edge's centre and both ends of the picture's ink stay inside the room, and on the near side of the partition
    //     (the room is 30 by 22, walls 0.12 thick, so their faces are at 0.06 and 29.94 across and at 0.06 and 21.94 down; the partition runs along z = 12 from x = 0 to 24)
    for (const yaw of [0.9, 2.2, -0.7, -2.2]) for (const pitch of [1.0, 1.5]) {
      await pose(H.pg, { t: [14, 10], yaw, pitch, dist: 34 }); const ps = await planes(H.pg); let worst = Infinity, at = null;
      for (const p of ps) for (const c of [-p.ink, 0, p.ink]) { // the ends of the picture's ink (its transparent margins may reach a wall: they draw nothing)
        const tx = p.base[0] + p.up[0] * p.h + p.right[0] * c, tz = p.base[2] + p.up[2] * p.h + p.right[2] * c, south = p.z > 12, over = tx < 24 ? (south ? tz - 12.06 : 11.94 - tz) : Infinity;
        const room = Math.min(tx - 0.06, 29.94 - tx, tz - 0.06, 21.94 - tz, over);
        if (room < worst) { worst = room; at = [p.x, p.z, c]; }
      }
      // the bound is the claim, as in check d: not one point of a top edge behind a wall's face (the lean keeps 0.04 short of it, issue #185)
      check('yaw ' + yaw + ', pitch ' + pitch + ': the top edge of all 30 planes stays inside the walls (worst ' + worst.toFixed(3) + ' cells clear, at ' + JSON.stringify(at) + ')', ps.length === 30 && worst >= -1e-6);
    }
    // e. the turn follows the camera: from another side every plane's face points that way; walking, the plane stands upright and faces the camera's position
    await pose(H.pg, { t: [14, 6], yaw: 0.4, pitch: 0.9, dist: 30 });
    { const ps = await planes(H.pg); check('from another side the faces turn with the camera (yaw 0.4, ' + ps.length + ' planes)', ps.length === 30 && ps.every((p) => Math.abs(Math.atan2(p.nrm[0], p.nrm[2]) - Math.atan2(Math.cos(0.4), Math.sin(0.4))) < 1e-6)); }
    await H.pg.evaluate(() => { const S = Spike.state; Spike.setMode('walk'); S.P.x = 9.5; S.P.z = 6.5; S.P.a = Math.PI; S.P.pitch = 0; }); await frames(H.pg, 4);
    { const ps = await planes(H.pg), cam = await H.pg.evaluate(() => [Spike.state.P.x, Spike.state.P.z]);
      check('walking, every standee stands upright (tilt 0) and faces the camera\'s position (' + ps.length + ')', ps.every((p) => Math.abs(p.up[1] - 1) < 1e-9 && Math.abs(p.up[2]) < 1e-9 && Math.abs(Math.atan2(p.nrm[0], p.nrm[2]) - Math.atan2(cam[0] - p.x, cam[1] - p.z)) < 1e-6));
      // a giant under a ceiling is scaled down evenly to fit (the dungeon has one), at full height outdoors; the flyer's plane starts at its lift above the base
      const fit = Math.max(...ps.map((p) => p.base[1] + p.up[1] * p.h)); // the hill giant would stand 0.088 + 1.95 cells tall, over the 1.8 ceiling
      check('under the dungeon ceiling the tallest standee is scaled down to fit below it (top at ' + fit.toFixed(3) + ' of 1.8)', fit < 1.8 && fit > 1.6); }
    await H.pg.evaluate(() => Spike.setMode('over'));
    // f. the flyer: its plane starts above the base by its lift; the others start on the base's top
    { await pose(H.pg, { t: [14, 6], yaw: Math.PI / 2, pitch: 0.9, dist: 30 }); const lvs = await H.pg.evaluate(() => { const m = new THREE.Matrix4(), out = {}, lv = Spike.stand.levels()[0]; for (const t of lv.types) { t.im.getMatrixAt(0, m); out[t.id] = m.elements[13]; } return { out, top: Spike.stand.BASE_TOP }; });
      const y = (id) => lvs.out[id]; check('a flyer hovers: the kobold\'s plane starts ' + (y('kobold') - y('goblin')).toFixed(3) + ' cells above the goblin\'s (its lift is ' + by.kobold.lift.toFixed(3) + ')', Math.abs(y('goblin') - lvs.top) < 1e-6 && Math.abs(y('kobold') - lvs.top - by.kobold.lift) < 1e-6); }
    await H.ctx.close();
    // g. the same map without the handoff's creatures field (an older editor), and loaded from a file: every creature is today's flat plate, and nothing stands up
    H = await openHand(JSON.stringify({ at: payload.at, level: payload.level, json: payload.json })); await frames(H.pg, 3);
    check('a handoff without a creatures field draws the plates (no standee, no entry)', await H.pg.evaluate(() => Spike.stand.info() === null && Spike.stand.levels()[0] === null));
    await H.ctx.close();
    H = await openHand(JSON.stringify(payload)); await H.pg.setInputFiles('#file', { name: 'creatures.json', mimeType: 'application/json', buffer: Buffer.from(payload.json) }); await H.pg.waitForTimeout(1500);
    check('Load map JSON after the handoff clears it: the creatures draw as plates', await H.pg.evaluate(() => Spike.stand.info() === null && Spike.stand.levels()[0] === null && Spike.world.map.levels[0].objects.length === 30));
    await H.ctx.close();
    // h. a handoff with no picture for the types: the fallback, a disc in the side colour and a grey pawn, no standee
    H = await openHand(nopic); await frames(H.pg, 3);
    const nb = await H.pg.evaluate(() => { const lv = Spike.stand.levels()[0]; return { info: Spike.stand.info().every((e) => !e.picture), types: lv.types.length, shadow: lv.shadow.count }; });
    check('with the handoff but no pictures, creatures draw the fallback: no standee, a contact shadow for each of the 30 (' + nb.shadow + ')', nb.info && nb.types === 0 && nb.shadow === 30);
    await H.ctx.close();
    // i. The lift (#100): standees rise with the other props and end at exactly 1 (the lift's own clock is stepped by this script, as in section 8)
    { const VIEW = [322, 78, 23.9];
      const liftPage = async () => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } }), pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); await guard(pg);
        await pg.addInitScript((h) => { localStorage.setItem('gridwalk.handoff3d', h); window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__k = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { const t = 1000 + (window.__k++) * 1000 / 60, q = window.__q; window.__q = []; for (const cb of q) cb(t); } }; }, JSON.stringify(payload));
        await pg.goto('http://localhost:' + PORT + '/?from=editor&embed=1&lift=' + VIEW.join(',')); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
        return { ctx, pg };
      };
      let P = await liftPage(); await P.pg.evaluate(() => window.__step(1)); let r = await rise(P.pg);
      check('in the plan the standees and their shadows are pressed to 5% like the other props (' + r.stand.length + ' meshes)', r.stand.length === types.length + 4 && r.stand.every((s) => s === 0.05));
      await P.pg.evaluate(() => Spike.lift.at(0.9)); await P.pg.evaluate(() => window.__step(1)); r = await rise(P.pg);
      check('part way up they are between flat and full (' + r.stand.map((s) => s.toFixed(2)).slice(0, 3).join(', ') + ' ...)', r.stand.every((s) => s > 0.05));
      await P.ctx.close();
      P = await liftPage(); await P.pg.evaluate(() => window.__step(1 + 76)); r = await rise(P.pg);
      check('after the lift every scale is exactly 1, the standees\' included', !(await P.pg.evaluate(() => Spike.lift.on)) && r.min === 1 && r.max === 1 && r.stand.length === types.length + 4 && r.stand.every((s) => s === 1));
      await P.ctx.close(); }
    // j. what a standee can run into (the wall room, creatures-wall.handoff.json from make-creatures.cjs): a tall prop behind it, a wall beside it, a picture wider than its footprint, the shadow of a big creature.
    //    The room is 20 by 12 with its walls' faces at 0.06 and 19.94 across; the camera at yaw pi/2 looks north, so a standee leans back toward -z and sideways is along x.
    const wallRaw = fs.readFileSync(path.join(root, 'test', 'out', 'creatures-wall.handoff.json'), 'utf8'), wallPayload = JSON.parse(wallRaw);
    const TALLH = { wardrobe: 0.95, bookshelf: 0.95, statue: 1, pillar: 1, tree: 1, barrel: 0.5 }; // TALL in index.html, in walls
    { const W = await openHand(wallRaw); await frames(W.pg, 6);
      const props = await W.pg.evaluate((names) => Spike.world.map.levels[0].objects.filter((o) => names.includes(o.typeId)).map((o) => ({ t: o.typeId, x: o.x, y: o.y, w: o.w, h: o.h })), Object.keys(TALLH)), tilt = (p) => Math.acos(Math.min(1, p.up[1]));
      check('the wall room holds all six tall props, each with an orc in the cell south of it (' + props.map((p) => p.t).join(', ') + ')', props.length === 6);
      for (const pitch of [0.9, 1.0, 1.5]) {
        await pose(W.pg, { t: [10, 6], yaw: Math.PI / 2, pitch, dist: 22 }); const ps = await planes(W.pg); let worst = Infinity, at = '', least = Infinity, found = 0;
        for (const o of props) {
          const p = ps.find((q) => q.x >= o.x && q.x <= o.x + o.w && Math.abs(q.z - (o.y + o.h + 0.5)) < 1e-6); if (!p) continue; found++;
          const H = TALLH[o.t] * 1.5, s = Math.min(p.h, (H - p.base[1]) / p.up[1]), clear = p.base[2] + p.up[2] * s - (o.y + o.h); // how far in front of the prop's face the plane is at the prop's height (or at its own top)
          if (clear < worst) { worst = clear; at = o.t; } least = Math.min(least, tilt(p));
        }
        const free = ps.find((q) => Math.abs(q.x - 9.5) < 1e-6 && Math.abs(q.z - 6.5) < 1e-6);
        check('pitch ' + pitch + ': an orc in front of a wardrobe, bookshelf, statue, pillar, tree or barrel is not cut by it (' + found + ' checked, worst ' + worst.toFixed(3) + ' cells clear at the ' + at + '), and still leans (least ' + least.toFixed(2) + ' rad)', found === 6 && worst >= -1e-6 && least > 0.2);
        check('pitch ' + pitch + ': an orc in the open of the same room leans the full ' + Math.min(pitch, 1), Math.abs(tilt(free) - Math.min(pitch, 1)) < 1e-6);
      }
      // a creature beside a side wall still leans: the lean is only shortened by what is behind it, so with the camera nearly along the wall it is the full lean, and it never jumps as the view turns
      for (const pitch of [1.0, 1.5]) {
        let full = true, jump = Infinity, inside = Infinity; const want = Math.min(pitch, 1);
        for (const side of ['west', 'east']) { let prev = null;
          for (let k = -10; k <= 10; k++) {
            const yaw = Math.PI / 2 + k * 0.05; await pose(W.pg, { t: [10, 6], yaw, pitch, dist: 22 }); const ps = await planes(W.pg), p = ps.find((q) => side === 'west' ? q.x === 0.5 && q.z === 6.5 : q.x === 19.5 && q.z === 6.5), t = tilt(p);
            if (Math.abs(k) <= 3 && t < want - 0.02) full = false; jump = Math.min(jump, t); prev = t;
            for (const c of [-p.ink, 0, p.ink]) { const tx = p.base[0] + p.up[0] * p.h + p.right[0] * c; inside = Math.min(inside, side === 'west' ? tx - 0.06 : 19.94 - tx); }
          } }
        check('pitch ' + pitch + ': an orc beside a side wall leans the full ' + want + ' while the view is within 0.15 of the wall\'s direction, never less than ' + jump.toFixed(3) + ' rad, and stays inside the wall (' + inside.toFixed(3) + ' clear)', full && jump >= 0.3 && inside >= 0.02);
      }
      // a wolf beside a side wall: its picture (1.08 cells) is wider than its footprint, so the plane is moved off the wall, and in the overview a little further so the lean has room. Looking along the
      // wall either way, the lean never jumps between views 0.05 apart (before, it fell to nothing a little off the wall's direction and then snapped back to full), and all four corners of the
      // picture's ink, at its bottom and its top, stay at least 0.03 cells inside the wall's face.
      { const wi = await W.pg.evaluate(() => Spike.stand.info().find((e) => e.id === 'wolf'));
        for (const pitch of [1.0, 1.5]) {
          let jump = 0, at = '', least = Infinity, inside = Infinity;
          for (const [x, side] of [[0.5, 'west'], [19.5, 'east']]) for (const c0 of [Math.PI / 2, -Math.PI / 2]) { let prev = null;
            for (let k = -10; k <= 10; k++) {
              const yaw = c0 + k * 0.05; await pose(W.pg, { t: [10, 6], yaw, pitch, dist: 22 }); const p = (await planes(W.pg)).find((q) => q.x === x && q.z === 8.5), t = tilt(p), half = p.ink * p.w / wi.w; // the ink's half width, after any narrowing
              if (prev != null && Math.abs(t - prev) > jump) { jump = Math.abs(t - prev); at = side + ' wall, yaw ' + yaw.toFixed(2); } prev = t; least = Math.min(least, t);
              for (const c of [-half, half]) for (const up of [0, 1]) { const tx = p.base[0] + p.right[0] * c + p.up[0] * p.h * up; inside = Math.min(inside, side === 'west' ? tx - 0.06 : 19.94 - tx); }
            } }
          check('pitch ' + pitch + ': a wolf beside a side wall never changes its lean by more than 0.25 rad between views 0.05 apart (largest ' + jump.toFixed(3) + ', ' + at + '; least lean ' + least.toFixed(3) + ' rad), and its picture stays at least 0.03 inside the wall (' + inside.toFixed(3) + ' clear)', jump <= 0.25 && inside >= 0.03 && least > 0.3);
        } }
      await W.ctx.close(); }
    { // an orc in front of the stairs up, the spiral stairs or the portal is not cut by it. The lean's TALL rule leaves connectors out (they are walked through), so index.html gives these three
      // their measured height in LEAN_TALL. For each orc on the camera's side of its connector, its ink is drawn three ways, as the review's clip check did: in the scene (A), with the orc hidden (C),
      // and alone with nothing else drawn (B, against the empty frame D). The share of its ink that the scene hides, |B != D and A == C| / |B != D|, must be at most 2 percent.
      const ctx = await browser.newContext({ viewport: { width: 900, height: 560 }, reducedMotion: 'reduce' }), pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); await guard(pg);
      // the page's frame loop is replaced by a queue this script steps (as in section 8), so the pose, the standees and the camera are all from the frame just drawn when the orc is measured
      await pg.addInitScript((h) => { localStorage.setItem('gridwalk.handoff3d', h); window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__k = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { const t = 1000 + (window.__k++) * 1000 / 60, q = window.__q; window.__q = []; for (const cb of q) cb(t); } }; }, wallRaw);
      await pg.goto('http://localhost:' + PORT + '/?from=editor&embed=1'); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
      await hookRenderer(pg, 'scene');
      await pg.evaluate(() => window.__step(3));
      await pg.evaluate(() => { window.__cut = (wx, wz) => { // the orc standing at (wx, wz): how much of its ink the scene hides
        const r = window.__r, gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, lv = Spike.stand.levels()[0], t = lv.types.find((q) => q.id === 'orc'), im = t.im, arr = im.instanceMatrix.array, keep = arr.slice();
        const grp = Spike.world.levels[0].group, root = Spike.world.root, grab = () => { r.render(window.__scene, window.__cam); const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
        let idx = -1; for (let i = 0; i < t.n; i++) if (Math.abs(t.xz[3 * i] - wx) < 1e-6 && Math.abs(t.xz[3 * i + 1] - wz) < 1e-6) idx = i;
        if (idx < 0) return null;
        for (let i = 0; i < t.n; i++) if (i !== idx) for (let k = 0; k < 11; k++) if (k !== 3 && k !== 7) arr[16 * i + k] = 0; // every other orc shrinks to nothing
        im.instanceMatrix.needsUpdate = true; lv.shadow.visible = false; // the see-through contact shadows draw after the opaque pass: leave them out of all four
        const vis = grp.children.map((c) => c.visible), rv = root.children.map((c) => c.visible); // saved before anything is hidden, so the orcs are shown again afterwards
        const A = grab(); im.visible = false; const C = grab();
        for (const c of grp.children) c.visible = false; for (const c of root.children) if (c !== grp) c.visible = false;
        const D = grab(); im.visible = true; const B = grab();
        grp.children.forEach((c, k) => { c.visible = vis[k]; }); root.children.forEach((c, k) => { c.visible = rv[k]; }); arr.set(keep); im.instanceMatrix.needsUpdate = true; lv.shadow.visible = true;
        let ink = 0, cut = 0; for (let i = 0; i < A.length; i += 4) { if (B[i] === D[i] && B[i + 1] === D[i + 1] && B[i + 2] === D[i + 2]) continue; ink++; if (A[i] === C[i] && A[i + 1] === C[i + 1] && A[i + 2] === C[i + 2]) cut++; }
        return { ink, cut };
      }; });
      const conn = await pg.evaluate(() => Spike.world.map.levels[0].objects.filter((o) => ['stairs_up', 'spiral_stairs', 'portal'].includes(o.typeId)).map((o) => ({ t: o.typeId, x: o.x, y: o.y, w: o.w, h: o.h })));
      for (const pitch of [0.9, 1.5]) {
        let worst = 0, at = '', least = Infinity, n = 0;
        for (const o of conn) for (const [side, yaw, ox, oy] of [['south', Math.PI / 2, o.x, o.y + o.h], ['north', -Math.PI / 2, o.x, o.y - 1], ['east', 0, o.x + o.w, o.y], ['west', Math.PI, o.x - 1, o.y]]) {
          const r = await pg.evaluate(([p, x, z]) => { const S = Spike.state; Spike.setMode('over'); S.target.set(p.t[0], 0, p.t[1]); S.yaw = p.yaw; S.pitch = p.pitch; S.dist = p.dist; window.__step(3); return window.__cut(x, z); }, [{ t: [o.x + o.w / 2, o.y + o.h / 2], yaw, pitch, dist: 7 }, ox + 0.5, oy + 0.5]); if (!r) continue; n++;
          const f = r.cut / Math.max(1, r.ink); least = Math.min(least, r.ink); if (f > worst) { worst = f; at = 'the ' + side + ' side of the ' + o.t; }
        }
        check('pitch ' + pitch + ': an orc in front of the stairs up, the spiral stairs or the portal, from each of the four sides, is not cut by it (' + n + ' checked, worst ' + (worst * 100).toFixed(1) + ' percent of its ink hidden' + (at ? ', on ' + at : '') + '; the least ink measured ' + least + ' px)', conn.length === 3 && n === 12 && least > 200 && worst <= 0.02);
      }
      await ctx.close(); }
    { // a picture wider than its footprint (a flyer's wings): every orc here gets a solid picture 1.44 cells wide, so the ink fills the plane; beside a side wall the plane must move or narrow so the picture ends before the wall's face
      const gp = await browser.newPage(), solid = await gp.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#a33'; x.fillRect(0, 0, 128, 128); return c.toDataURL('image/png'); }); await gp.close();
      const wide = JSON.parse(wallRaw); wide.creatures.orc = { ...wide.creatures.orc, w: 1.44, picture: solid };
      const W = await openHand(JSON.stringify(wide)); await frames(W.pg, 6); let inside = Infinity, narrow = 0;
      for (const yaw of [Math.PI / 2, Math.PI / 2 - 0.3, Math.PI / 2 + 0.3, 0.2, Math.PI]) for (const pitch of [0.9, 1.5]) {
        await pose(W.pg, { t: [10, 6], yaw, pitch, dist: 22 }); const ps = await planes(W.pg);
        for (const [x, side] of [[0.5, 'west'], [19.5, 'east']]) { const p = ps.find((q) => q.x === x && q.z === 6.5); if (!p) continue; // the planes' x is the footprint centre; the picture's ends are base + or - right * (w / 2)
          for (const c of [-0.5, 0.5]) { const tx = p.base[0] + p.right[0] * p.w * c, tz = p.base[2] + p.right[2] * p.w * c; inside = Math.min(inside, side === 'west' ? tx - 0.06 : 19.94 - tx); }
          narrow = Math.max(narrow, 1 - p.w / 1.44); }
      }
      check('a 1.44 wide picture on a one cell footprint beside a side wall stays inside it from five directions (' + inside.toFixed(3) + ' cells clear, narrowed by at most ' + (narrow * 100).toFixed(0) + ' percent)', inside >= -1e-6);
      await W.ctx.close(); }
  }
  { // 10. Ink (#99): with the editor's Parchment style (gridwalk.style, JSON-encoded), the overview is drawn like the inked 2D map. Every other style draws exactly what it always did.
    const vm = require('vm'), SET = (() => { const c = { console, window: {}, globalThis: {} }; vm.createContext(c); vm.runInContext(require('../scripts/lib/source-files.cjs').readCoreModelText() + '\n;globalThis.__S = SETTINGS;', c); return c.globalThis.__S; })();
    // a small fixture: a stone room with one barrel, a wall along its north side and one along its west side (the others are floor next to empty space), no stacking pieces, so the near plane stays at 0.05
    const fixture = (settingId) => { const W = 24, H = 18, cells = Array.from({ length: H }, () => Array.from({ length: W }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' })));
      const edges = []; for (let x = 0; x < W; x++) edges.push({ x, y: 0, side: 'n', type: 'wall', state: null, variant: null }); for (let y = 0; y < H; y++) edges.push({ x: 0, y, side: 'w', type: 'wall', state: null, variant: null });
      return JSON.stringify({ schemaVersion: 2, id: 'map_ink_fixture', name: 'Ink fixture', settingId, gridFeetPerCell: 5, seed: 'ink', levels: [{ id: 'lvl_ink_0', name: 'Ink', elevation: 0, width: W, height: H, cells, edges, objects: [{ id: 'obj_ink_0', typeId: 'barrel', x: 4, y: 4, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } }], lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] }); };
    const FIX = fixture('dungeon');
    // a page whose style is put in localStorage before its own script runs (raw: the stored text, or null for no key); manual: the frame loop is a queue this script steps, always at one clock time
    const inkOpen = async (o) => {
      o = o || {}; const ctx = await browser.newContext({ viewport: { width: o.w || 1280, height: o.h || 760 }, reducedMotion: o.motion || 'reduce', deviceScaleFactor: o.dpr || 1 }), pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); await guard(pg);
      await pg.addInitScript(([raw, manual, hand, tick]) => { if (raw === null) localStorage.removeItem('gridwalk.style'); else localStorage.setItem('gridwalk.style', raw); if (hand) localStorage.setItem('gridwalk.handoff3d', hand);
        if (manual) { window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__step = (n, t) => { for (let i = 0; i < n; i++) { const q = window.__q; window.__q = []; for (const cb of q) cb(t !== undefined ? t : tick ? 1000 + (window.__k++) * 1000 / 60 : 20000); } }; window.__k = 0; } }, [o.raw === undefined ? null : o.raw, !!o.manual, o.hand || null, !!o.tick]);
      await pg.goto('http://localhost:' + PORT + '/?embed=1' + (o.hand ? '&from=editor' : '') + (o.query || '')); await hookRenderer(pg, 'overview'); await pg.waitForTimeout(1000); // exposes the renderer and the overview's camera for the pixel probes (the pass's own scene is left out)
      if (o.hand) await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
      else if (o.json !== false) { await pg.setInputFiles('#file', { name: 'ink.json', mimeType: 'application/json', buffer: Buffer.from(o.json || FIX) }); await pg.waitForTimeout(1500); }
      if (o.manual) await pg.evaluate(() => window.__step(3));
      return { ctx, pg };
    };
    const step = (pg, n, t) => pg.evaluate(([n, t]) => window.__step(n, t), [n || 1, t]);
    const aim = async (pg, yaw, pitch, dist, t) => { await pg.evaluate(([yaw, pitch, dist, t]) => { const S = Spike.state; Spike.setMode('over'); S.target.set(t[0], 0, t[1]); S.yaw = yaw; S.pitch = pitch; S.dist = dist; }, [yaw, pitch, dist, t || [12, 9]]); await step(pg, 4); };
    const hideUi = (pg) => pg.evaluate(() => { const gl = document.getElementById('gl'); for (const e of document.body.querySelectorAll('*')) if (e !== gl && !e.contains(gl)) e.style.visibility = 'hidden'; });
    const shot = async (pg) => { await hideUi(pg); return pg.screenshot({ timeout: SHOT_TIMEOUT }); };
    // pixels of the frame just drawn: world points (x, y, z) through the page's camera, and fractions of the canvas (u from the left, v from the top)
    const probe = (pg, pts, fr, rad) => pg.evaluate(([pts, fr, rad]) => { const renderer = window.__r, camera = window.__cam, gl = renderer.getContext(); Spike.ink.draw(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(4), px = (x, y) => { gl.readPixels(Math.max(0, Math.min(w - 1, x)), Math.max(0, Math.min(h - 1, y)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return [b[0], b[1], b[2]]; }, at = (x, y, r) => { const s = [0, 0, 0]; let n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const c = px(x + i, y + j); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++; } return s.map((v) => Math.round(v / n)); }; // r: the mean of a window, for floors, whose stone texture varies from pixel to pixel
      return { w: pts.map(([x, y, z]) => { const v = new THREE.Vector3(x, y, z).project(camera); return at(Math.round((v.x * 0.5 + 0.5) * w), Math.round((v.y * 0.5 + 0.5) * h), rad || 0); }), f: fr.map(([u, v]) => at(Math.round(u * (w - 1)), Math.round((1 - v) * (h - 1)), 0)) }; }, [pts, fr || [], rad || 0]);
    const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], near = (c, d, tol) => c.every((v, i) => Math.abs(v - d[i]) <= tol), hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    // 1. The style decides: exactly "parchment" turns ink on in the overview; a missing key, another style, an id the editor does not have, or unreadable text keep today's look.
    for (const [raw, want, name] of [['"parchment"', true, 'parchment'], ['"tactical"', false, 'tactical'], ['"painted"', false, 'painted'], [null, false, 'no stored style'], ['"print"', false, 'an unknown style id (print)'], ['not json{', false, 'unreadable text']]) {
      const I = await inkOpen({ raw, manual: true }); const on = await I.pg.evaluate(() => ({ on: Spike.ink.on, style: Spike.ink.style }));
      check('stored style ' + name + ': ink is ' + (want ? 'on' : 'off') + ' in the overview', on.on === want); await I.ctx.close();
    }
    { const I = await inkOpen({ raw: '"tactical"', manual: true, query: '&ink=1' }), J = await inkOpen({ raw: '"parchment"', manual: true, query: '&ink=0' }); // ?ink=1 and ?ink=0 override the style (for tests), and are never stored
      check('?ink=1 turns ink on with Tactical, and ?ink=0 turns it off with Parchment', (await I.pg.evaluate(() => Spike.ink.on)) && !(await J.pg.evaluate(() => Spike.ink.on)) && (await I.pg.evaluate(() => localStorage.getItem('gridwalk.style'))) === '"tactical"'); await I.ctx.close(); await J.ctx.close(); }
    // 2. The editor's Style changes in another tab: a storage event turns ink on and off on a page that runs its own frame loop, with Reduce motion on and off.
    for (const motion of ['reduce', 'no-preference']) {
      const I = await inkOpen({ raw: '"parchment"', motion }), flip = async (id) => { await I.pg.evaluate((v) => { localStorage.setItem('gridwalk.style', v); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', newValue: v, storageArea: localStorage })); }, JSON.stringify(id)); await I.pg.waitForTimeout(500); }, on = () => I.pg.evaluate(() => Spike.ink.on);
      const a = await on(); await flip('tactical'); const b = await on(); await flip('parchment'); const c = await on(); await flip('painted'); const d = await on();
      check('a storage event for gridwalk.style turns ink off and on again, Reduce motion ' + (motion === 'reduce' ? 'on' : 'off') + ' (' + [a, b, c, d].join(', ') + ')', a && !b && c && !d); await I.ctx.close();
    }
    { // after Parchment then Tactical, a frame equals a frame of a page that started in Tactical, byte for byte (so the wall textures are put back too)
      const A = await inkOpen({ raw: '"parchment"', manual: true }), B = await inkOpen({ raw: '"tactical"', manual: true });
      const was = await A.pg.evaluate(() => Spike.ink.on); await A.pg.evaluate(() => { localStorage.setItem('gridwalk.style', '"tactical"'); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', storageArea: localStorage })); }); await step(A.pg, 4); await step(B.pg, 4);
      for (const [yaw, pitch, dist] of [[-0.7, 0.9, 26], [1.6, 0.55, 14]]) { await aim(A.pg, yaw, pitch, dist); await aim(B.pg, yaw, pitch, dist); const x = await shot(A.pg), y = await shot(B.pg);
        check('after Parchment then Tactical the frame is main\'s own, byte for byte (yaw ' + yaw + ', ink was on before: ' + was + ')', was && x.equals(y)); }
      await A.ctx.close(); await B.ctx.close(); }
    { // the Style changes on a page that the editor opened, with a door that the walker opened: the levels are built again from the other surfaces, and the door, the walker, the creatures and the Player copy stay
      const pay = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'creatures.handoff.json'), 'utf8')), m = JSON.parse(pay.json); pay.lift = undefined; pay.level = 0;
      const L = m.levels[0], y = L.cells.findIndex((line) => line[1] && line[2]); m.levels[0].edges = L.edges.filter((e) => !(e.x === 2 && e.y === y && e.side === 'w')).concat({ x: 2, y, side: 'w', type: 'door', state: 'closed', variant: 'wood' });
      const json = JSON.stringify(m); for (const lv of m.levels) lv.objects = lv.objects.filter((o) => !pay.creatures[o.typeId]); // the Player copy holds no creature
      const hand = JSON.stringify({ ...pay, json, player: JSON.stringify(m), playerRule: 2 }), A = await inkOpen({ raw: '"parchment"', manual: true, hand }), B = await inkOpen({ raw: '"tactical"', manual: true, hand });
      const door = (pg) => pg.evaluate((k) => { const d = Spike.world.levels[0].doors.get(k); return [d.e.state, d.open, Spike.stand.info().length, Spike.stand.levels()[0] ? Spike.stand.levels()[0].types.length : 0].join(); }, '2,' + y + ',w');
      const openDoor = (pg) => pg.evaluate((y) => { Spike.state.level = 0; Spike.setMode('walk'); Object.assign(Spike.state.P, { x: 1.4, z: y + 0.5, a: 0, pitch: 0 }); Spike.interact(); }, y);
      const photo = async (pg) => { await pg.evaluate(() => { Spike.photo.observeRaw(true); Spike.photo.take(); window.__step(2); }); await pg.waitForFunction(() => Spike.photo.raw || Spike.photo.reason, null, { timeout: 30000, polling: 100 }); return pg.evaluate(() => ({ raw: Spike.photo.raw, reason: Spike.photo.reason })); };
      for (const P of [A, B]) { await openDoor(P.pg); await step(P.pg, 4); }
      const before = await door(A.pg), plain = await A.pg.evaluate(() => !Spike.world.levels[0].glow && Spike.fx.floors().stone !== 'surface-slabs');
      await A.pg.evaluate(() => { localStorage.setItem('gridwalk.style', '"tactical"'); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', storageArea: localStorage })); }); await step(A.pg, 4);
      const after = await door(A.pg), at = await A.pg.evaluate(() => [Spike.state.mode, Spike.state.P.x, Spike.state.P.z].join()), want = 'walk,1.4,' + (y + 0.5);
      check('a Style change while walking keeps the open door, the creatures and the walker (' + [before, after, at].join(' | ') + ')', plain && before === after && /^open,1,/.test(after) && at === want);
      { const x = await shot(A.pg), z = await shot(B.pg); check('and the frame equals that of a page that opened in Tactical, byte for byte', x.equals(z)); }
      for (const P of [A, B]) await aim(P.pg, -0.7, 0.9, 20);
      const p = await photo(A.pg), q = await photo(B.pg); check('and the player photo still works and is the same picture (' + (p.reason || 'no refusal') + ')', !!p.raw && p.raw === q.raw);
      await A.ctx.close(); await B.ctx.close(); }
    // 3. Parchment keeps the plain surfaces, in Walk too: ink goes off in Walk, and Tab back to the overview brings the ink back.
    { const A = await inkOpen({ raw: '"parchment"', manual: true });
      await A.pg.evaluate(() => Spike.setMode('walk')); await step(A.pg, 4);
      const off = !(await A.pg.evaluate(() => Spike.ink.on)), own = await A.pg.evaluate(() => Object.keys(Spike.shaderPatches()).filter((k) => k.startsWith('surface-')).length);
      check('in Walk with Parchment, ink is off and no detailed surface was compiled (' + own + ')', off && own === 0);
      check('the offscreen picture is released while ink is off', (await A.pg.evaluate(() => Spike.ink.target)) === null);
      await A.pg.evaluate(() => Spike.setMode('over')); await step(A.pg, 4); check('back in the overview, ink is on again', await A.pg.evaluate(() => Spike.ink.on)); await A.ctx.close(); }
    // 4. The draw-call guard with ink on: the every-object map draws at most LIMIT calls with Parchment, and exactly one more than with Tactical (the full-screen pass). LIMIT is the one of section 4.
    { const out = {}; for (const [name, raw] of [['parchment', '"parchment"'], ['tactical', '"tactical"']]) { const I = await inkOpen({ raw, motion: 'no-preference', json: false }); await I.pg.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await I.pg.waitForTimeout(2500); out[name] = await I.pg.evaluate(() => ({ calls: Spike.info().calls, on: Spike.ink.on, glows: Spike.world.levels.filter((lv) => lv.glow && lv.group.visible).length })); await I.ctx.close(); }
      check('the every-object map with Parchment draws in at most ' + LIMIT + ' calls (now ' + out.parchment.calls + ', ' + out.tactical.calls + ' with Tactical)', out.parchment.on && !out.tactical.on && out.parchment.calls <= LIMIT);
      check('ink adds exactly one draw call, and the glows that Parchment leaves out take one for each level with flames (' + out.parchment.calls + ' against ' + out.tactical.calls + ' with ' + out.tactical.glows + ' of glow)', out.parchment.glows === 0 && out.tactical.glows > 0 && out.parchment.calls === out.tactical.calls - out.tactical.glows + 1); }
    // 5. The offscreen picture: one sample, a 24-bit depth texture, the drawing buffer's size, and the right size again after a resize and at device pixel ratio 2.
    { const size = (pg) => pg.evaluate(() => { const c = document.getElementById('gl'), t = Spike.ink.target; return { t, w: c.width, h: c.height, uint: THREE.UnsignedIntType }; });
      const I = await inkOpen({ raw: '"parchment"', manual: true }); let s = await size(I.pg);
      check('the picture has one sample and a 24-bit depth texture (' + JSON.stringify(s.t) + ')', s.t && s.t.samples === 0 && s.t.depthType === s.uint && s.uint === 1014);
      check('it is the drawing buffer\'s size (' + s.w + ' by ' + s.h + ')', s.t.w === s.w && s.t.h === s.h);
      await I.pg.setViewportSize({ width: 900, height: 600 }); await I.pg.evaluate(() => window.dispatchEvent(new Event('resize'))); await step(I.pg, 4); s = await size(I.pg);
      check('after a resize it is the new drawing buffer\'s size (' + s.w + ' by ' + s.h + ')', s.t.w === s.w && s.t.h === s.h && s.w === 900); await I.ctx.close();
      const D = await inkOpen({ raw: '"parchment"', manual: true, dpr: 2 }); s = await size(D.pg);
      check('at device pixel ratio 2 it is the drawing buffer\'s size (' + s.w + ' by ' + s.h + ')', s.t && s.w === 2560 && s.t.w === s.w && s.t.h === s.h); await D.ctx.close(); }
    // 6. Pixel probes on the fixture. Nothing drawn: the setting's paper, within the paper tile's grain; a wall top: the ink; a floor: lighter than on the Tactical page. (Dungeon paper #e6dbc1, ink #33291f.)
    { const A = await inkOpen({ raw: '"parchment"', manual: true }), B = await inkOpen({ raw: '"tactical"', manual: true }), paper = hex('#e6dbc1'), ink = hex('#33291f');
      for (const P of [A, B]) await aim(P.pg, 0, 1.2, 22);
      const pa = await probe(A.pg, [[12, 1.8, 0]], [[0.02, 0.03], [0.97, 0.05], [0.03, 0.96]]), pb = await probe(B.pg, [[12, 1.8, 0]], []), fl = await probe(A.pg, [[10, 0, 9], [15, 0, 11]], [], 4), fm = await probe(B.pg, [[10, 0, 9], [15, 0, 11]], [], 4);
      check('where nothing is drawn the pixel is the paper, within its grain (' + JSON.stringify(pa.f) + ' against ' + JSON.stringify(paper) + ')', pa.f.every((c) => near(c, paper, 40)));
      check('a wall-top pixel is the ink, within a few levels (' + JSON.stringify(pa.w[0]) + ' against ' + JSON.stringify(ink) + ')', near(pa.w[0], ink, 25));
      check('floor is lighter than on the Tactical page (mean of 9 by 9 pixels at two cells: ' + fl.w.map((c) => lum(c).toFixed(0)).join(', ') + ' against ' + fm.w.map((c) => lum(c).toFixed(0)).join(', ') + ')', fl.w.every((c, i) => lum(c) > lum(fm.w[i]) + 8));
      // 8. The farthest zoom (120) on a map with no stacking pieces, where the depth's rounding error is largest: the floor is still washed, not grey and striped
      for (const P of [A, B]) await aim(P.pg, 0.4, 0.8, 120);
      const fa = await probe(A.pg, [[12, 0, 9], [14, 0, 10], [10, 0, 8]], [], 3), fb = await probe(B.pg, [[12, 0, 9], [14, 0, 10], [10, 0, 8]], [], 3), wash = [242, 235, 216];
      check('at the farthest zoom the floor is still washed: three 7 by 7 means are lighter than Tactical\'s and close to the wash colour (' + JSON.stringify(fa.w) + ' against ' + JSON.stringify(fb.w.map((c) => Math.round(lum(c)))) + ')', fa.w.every((c, i) => lum(c) > lum(fb.w[i]) + 20 && near(c, wash, 60)));
      await A.ctx.close(); await B.ctx.close(); }
    // 6b. Two repairs of #189 that nothing looked at (issue #185): the wall faces keep their block pattern, and a rug, a glyph's disc and a pit keep
    // their own colour instead of taking the floor wash. (The third, the Parchment table, is pinned by tests/viewer-parchment.test.ts.)
    { const flat = JSON.parse(FIX), put = (id, typeId, x, y, w, h) => ({ id, typeId, x, y, rotation: 0, w, h, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
      flat.levels[0].objects.push(put('obj_rug', 'rug', 8, 7, 2, 3), put('obj_glyph', 'glyph', 13, 8, 1, 1), put('obj_pit', 'pit', 15, 8, 1, 1));
      const A = await inkOpen({ raw: '"parchment"', manual: true, json: JSON.stringify(flat) });
      // the north wall's face, looked at from the south: the mean of 41 points along each height, so the paper's grain evens out. A mortar course is a
      // height darker than the ones 0.075 above and below it. A flat wall has none: its light only changes smoothly.
      await aim(A.pg, Math.PI / 2, 0.6, 14, [12, 2]);
      const rows = [], heights = Array.from({ length: 57 }, (_, i) => 0.2 + i * 0.025);
      const wall = await probe(A.pg, heights.flatMap((y) => Array.from({ length: 41 }, (_, i) => [9 + i * 0.15, y, 0.06])), []);
      for (let r = 0; r < heights.length; r++) rows.push(wall.w.slice(r * 41, (r + 1) * 41).reduce((a, c) => a + lum(c), 0) / 41);
      const groove = Math.max(...rows.slice(3, -3).map((v, i) => Math.min(rows[i], rows[i + 6]) - v));
      check('with ink the wall faces keep their block pattern (a mortar course is ' + groove.toFixed(1) + ' levels darker than the blocks above and below it)', groove > 5, rows.map((v) => Math.round(v)));
      await aim(A.pg, 0, 1.2, 16, [12, 9]);
      const at = await probe(A.pg, [[8.45, 0.002, 7.7], [13.5, 0.01, 8.74], [15.5, 0.012, 8.5], [11.5, 0, 8.5], [11.5, 0, 10.5]], [], 2), lums = at.w.map(lum), floor = Math.min(lums[3], lums[4]);
      check('with ink a rug, a glyph\'s disc and a pit keep their own colour: each is far darker than the washed floor (rug ' + lums[0].toFixed(0) + ', disc ' + lums[1].toFixed(0) + ', pit ' + lums[2].toFixed(0) + ', floor ' + floor.toFixed(0) + ')', lums.slice(0, 3).every((v) => v < floor - 30), at.w);
      if (process.env.FFS_E2E_SHOTS) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); await A.pg.screenshot({ path: path.join(__dirname, 'out', 'birdseye-ink-flat-pieces.png') }); }
      await A.ctx.close(); }
    // 6c. A star map lies closer to the floor than the ink pass can tell apart from the distance where a map of 30 by 30 squares opens, so its material says that it is no floor (noWash in materials.ts). Wherever
    // Tactical shows its blue field, Parchment has to show blue too, not the floor wash, also under the see-through shadow and embers of the brazier that stands on it. (Drawn in software, some floor shows through
    // the field in every style. Asking Tactical first leaves those places out.)
    // The field's blue lies 45 above its red since three.js 0.188, whose sky light shines a little on every surface, and lay 52 above it before; the grey floor's lies about 5 above. The marks must not reach the page's own canvas, which stays opaque in both styles.
    { const m = JSON.parse(FIX), L = m.levels[0], put = (id, typeId, x, y, w, h) => ({ id, typeId, x, y, rotation: 0, w, h, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
      Object.assign(L, { width: 30, height: 30, edges: [], cells: Array.from({ length: 30 }, () => Array.from({ length: 30 }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' }))) });
      L.objects = [put('obj_star_1', 'star_map', 9, 13, 4, 4), put('obj_star_2', 'star_map', 15, 13, 4, 4), put('obj_star_rug', 'rug', 15, 13, 2, 3), put('obj_star_fire', 'brazier', 11, 15, 1, 1)];
      const A = await inkOpen({ raw: '"parchment"', manual: true, json: JSON.stringify(m) }), pts = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) for (const x of [9, 15]) pts.push([x + 0.05 + i * 0.1, 0.001, 13.05 + j * 0.1]);
      const alpha = () => A.pg.evaluate(() => { const gl = window.__r.getContext(); Spike.ink.draw(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); let least = 255; for (let i = 3; i < b.length; i += 4) least = Math.min(least, b[i]); return least; });
      const dist = await A.pg.evaluate(() => Spike.state.dist), P = await probe(A.pg, pts), aP = await alpha();
      if (process.env.FFS_E2E_SHOTS) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); await A.pg.screenshot({ path: path.join(__dirname, 'out', 'birdseye-ink-star-map.png') }); }
      await A.pg.evaluate(() => { localStorage.setItem('gridwalk.style', '"tactical"'); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', newValue: '"tactical"', storageArea: localStorage })); window.__step(3); });
      const T = await probe(A.pg, pts), aT = await alpha(), blue = T.w.map((c, i) => (c[2] > c[0] + 35 ? i : -1)).filter((i) => i >= 0), washed = blue.filter((i) => lum(P.w[i]) > 135);
      check('with ink a star map keeps its blue field at the distance where a map of 30 by 30 squares opens (' + dist.toFixed(1) + '): ' + washed.length + ' of its ' + blue.length + ' blue points are washed pale', Math.abs(dist - 34.5) < 0.01 && blue.length > 500 && washed.length < blue.length * 0.05, washed.slice(0, 5).map((i) => P.w[i]));
      check('the page\'s own canvas stays opaque with a star map on show (least alpha ' + aP + ' with Parchment, ' + aT + ' with Tactical)', aP === 255 && aT === 255);
      await A.ctx.close(); }
    // 6d. The same for a rug, washed pale at the distance where a map of 60 by 60 squares opens, and for a round rug, which lies higher and was washed only when zoomed out as far as the view goes (120).
    // They lie in the middle and in the four corners. Tactical says which points show the red of a rug or the blue of a round rug, and not its gold or the grey floor.
    { const m = JSON.parse(FIX), L = m.levels[0], put = (id, typeId, x, y, w, h) => ({ id, typeId, x, y, rotation: 0, w, h, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
      Object.assign(L, { width: 60, height: 60, edges: [], cells: Array.from({ length: 60 }, () => Array.from({ length: 60 }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' }))) });
      const spots = [[4, 4], [29, 29], [54, 54], [4, 54], [54, 4]], ds = [0.2, 0.35, 0.65, 0.8]; L.objects = spots.flatMap(([x, y], i) => [put('obj_rug_' + i, 'rug', x, y, 2, 3), put('obj_round_' + i, 'round_rug', x + 3, y, 2, 2)]);
      const A = await inkOpen({ raw: '"parchment"', manual: true, json: JSON.stringify(m) }), style = async (id) => { await A.pg.evaluate((id) => { const v = JSON.stringify(id); localStorage.setItem('gridwalk.style', v); window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.style', newValue: v, storageArea: localStorage })); window.__step(3); }, id); };
      const pts = spots.flatMap(([x, y]) => [...ds.flatMap((a) => ds.map((b) => [x + 2 * a, 0.002, y + 3 * b])), ...ds.flatMap((a) => ds.map((b) => [x + 3 + 2 * a, 0.006, y + 2 * b]))]), opens = await A.pg.evaluate(() => Spike.state.dist);
      for (const dist of [opens, 120]) {
        await style('parchment'); await aim(A.pg, -0.7, 0.9, dist, [30, 30]); const P = await probe(A.pg, pts), floor = Math.min(...(await probe(A.pg, spots.map(([x, y]) => [x + 2.5, 0, y + 4]), [], 1)).w.map(lum));
        if (process.env.FFS_E2E_SHOTS) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); await A.pg.screenshot({ path: path.join(__dirname, 'out', 'birdseye-ink-rugs-' + Math.round(dist) + '.png') }); }
        await style('tactical'); const T = await probe(A.pg, pts), own = [0, 1].map((round) => T.w.map((c, i) => ((i % 32 > 15) === !!round && (round ? c[2] - c[0] > 60 : c[0] - c[1] > 100) ? i : -1)).filter((i) => i >= 0)), washed = own.map((l) => l.filter((i) => lum(P.w[i]) > floor - 25).length);
        check('with ink a rug and a round rug keep their colours on a map of 60 by 60 squares from ' + dist.toFixed(1) + ' away (washed pale: ' + washed[0] + ' of ' + own[0].length + ' points on the rugs, ' + washed[1] + ' of ' + own[1].length + ' on the round rugs)', Math.abs(opens - 69) < 0.01 && own.every((l, i) => l.length >= 15 && washed[i] < l.length * 0.2));
      }
      await A.ctx.close(); }
    // 7. Reduce motion: the pass uses no clock, so two ink frames at different clock times are identical
    { const A = await inkOpen({ raw: '"parchment"', manual: true }); await aim(A.pg, -0.7, 0.9, 26); await step(A.pg, 3, 20000); const x = await shot(A.pg); await step(A.pg, 3, 31000); const y = await shot(A.pg);
      check('under Reduce motion two ink frames at different clock times are identical', x.equals(y)); await A.ctx.close(); }
    // 9. The lift in ink: it starts from the flat plan with the wall tops inked at their lowered height, and when it ends every scale is exactly 1
    { const hand = JSON.stringify({ at: 1, level: 0, json: FIX }), query = '&lift=322,78,23.9', lifted = async () => inkOpen({ raw: '"parchment"', manual: true, tick: true, motion: 'no-preference', hand, query });
      let P = await lifted(); await step(P.pg, 1); await P.pg.evaluate(() => Spike.lift.at(0.15)); await step(P.pg, 1);
      const r = await P.pg.evaluate(() => { const camera = window.__cam, gl = window.__r.getContext(), y = 1.8 * Spike.ink.sw, v = new THREE.Vector3(12, y, 0).project(camera); Spike.ink.draw(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(4); gl.readPixels(Math.round((v.x * 0.5 + 0.5) * w), Math.round((v.y * 0.5 + 0.5) * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return { on: Spike.ink.on, lift: Spike.lift.on, sw: Spike.ink.sw, px: [b[0], b[1], b[2]] }; });
      check('during the lift ink is on, and the lowered wall top is inked (wall scale ' + r.sw.toFixed(2) + ', pixel ' + JSON.stringify(r.px) + ')', r.on && r.lift && r.sw < 1 && near(r.px, hex('#33291f'), 40)); await P.ctx.close();
      P = await lifted(); await step(P.pg, 1 + 76); const e = await P.pg.evaluate(() => { const o = []; for (const lv of Spike.world.levels) for (const c of [...lv.rise.walls, ...lv.rise.props]) o.push(c.scale.y); return { lift: Spike.lift.on, min: Math.min(...o), max: Math.max(...o), sw: Spike.ink.sw, on: Spike.ink.on }; });
      check('after the lift every scale is exactly 1 and ink stays on', !e.lift && e.min === 1 && e.max === 1 && e.sw === 1 && e.on); await P.ctx.close(); }
    // 10. The setting's pair: a map of each of a few settings (and one the page's own SETTINGS lacks, one nobody has, and one that is a name every object inherits) gives the editor's paper and ink, or the 2D style's fallback
    for (const id of ['dungeon', 'ship', 'tundra', 'lair', 'no-such-setting', 'constructor']) {
      const I = await inkOpen({ raw: '"parchment"', manual: true, json: fixture(id) }), got = await I.pg.evaluate(() => Spike.ink.pair()), set = SET.find((s) => s.settingId === id), want = set ? [set.parchment.paper, set.parchment.ink] : ['#e9dfc6', '#33291f'];
      if (id === 'dungeon') { const c = await I.pg.evaluate(() => { const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }, rgb = (s) => '#' + (s.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')), [paper] = Spike.ink.pair(), fg = rgb(getComputedStyle(document.getElementById('help')).color), a = lum(fg), b = lum(paper); return { fg, paper, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), on: document.documentElement.classList.contains('ink-on') }; }); check('ink on: the help line is ' + c.fg + ' on paper ' + c.paper + ', contrast ' + c.ratio.toFixed(2) + ':1 (at least 4.5)', c.on && c.ratio >= 4.5); }
      check('setting ' + id + ': the page\'s paper and ink are ' + want.join(' and ') + (set ? ' (the editor\'s)' : ' (the 2D style\'s fallback)') + ', got ' + got.join(' and '), got[0] === want[0] && got[1] === want[1]); await I.ctx.close();
    }
  }
  // 11. The post-processing seam (R1.8 BE3, src/birdseye/postfx.ts). Off by default: no composer, no add-on download, the plain renderer.render call. On (Spike.postfx.set(true) or ?postfx=1): the scene draws through
  // an EffectComposer (RenderPass, then OutputPass) whose code loads as its own chunk the first time. Turning it off goes back to the plain call. The pictures with the seam on and off are compared and the difference is printed (SEAM drift).
  {
    const { PNG } = require('pngjs');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), pg = await ctx.newPage(), asked = [], before = errors.length;
    pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); pg.on('request', (r) => asked.push(r.url())); await guard(pg);
    await pg.goto('http://localhost:' + PORT + '/?embed=1'); await pg.waitForTimeout(1000);
    await pg.setInputFiles('#file', path.join(mapsDir, 'taste-showcase.json')); await pg.waitForTimeout(1500);
    const pf = () => pg.evaluate(() => ({ on: Spike.postfx.on, ready: Spike.postfx.ready, c: Spike.postfx.composerFrames, p: Spike.postfx.plainFrames }));
    // Wait for a frame, not for a time: a software-drawn frame on a busy CI runner can take longer than any short fixed wait (it failed twice on 2026-12-21). No frame in 30 s gives up, and the check after it fails.
    const drawn = (key, from) => pg.waitForFunction(([key, from]) => Spike.postfx[key] > from, [key, from], { timeout: 30000 }).catch(() => {});
    const chunk = () => asked.filter((u) => /\/assets\/(EffectComposer|RenderPass|OutputPass|Pass)-/.test(u)).length;
    let s0 = await pf(); check('the seam is off by default: plain frames drawn, no composer, no add-on chunk requested', !s0.on && !s0.ready && s0.c === 0 && s0.p > 0 && chunk() === 0);
    const view = async (v) => pg.evaluate((v) => { Spike.setMode('over'); const S = Spike.state; S.target.set(v.target[0], v.target[1], v.target[2]); S.yaw = v.yaw; S.pitch = v.pitch; S.dist = v.dist; }, v);
    const shot = async () => { await pg.waitForTimeout(500); return PNG.sync.read(await pg.locator('#gl').screenshot({ timeout: SHOT_TIMEOUT })); };
    const diff = (a, b) => { let sum = 0, big = 0; const n = a.width * a.height; for (let i = 0; i < n; i++) { let m = 0; for (let k = 0; k < 3; k++) { const d = Math.abs(a.data[i * 4 + k] - b.data[i * 4 + k]); sum += d; m = Math.max(m, d); } if (m > 8) big++; } return { mean: sum / (n * 3), pct: 100 * big / n }; };
    const views = [{ name: 'overview', go: () => view({ target: [7.6, 0, 3.5], yaw: 1.3, pitch: 1.0, dist: 10.2 }) }, { name: 'walk', go: () => pg.evaluate(() => { Spike.setMode('walk'); Object.assign(Spike.state.P, { x: 7.5, z: 5.5, a: -1.0, pitch: 0.05, vx: 0, vz: 0 }); }) }];
    const drifts = [];
    for (const v of views) {
      await v.go(); const off1 = await shot();
      await pg.evaluate(() => Spike.postfx.set(true)); await pg.waitForTimeout(300);
      const on = await shot(), s1 = await pf();
      if (v.name === 'overview') check('turning the seam on loads the add-on chunk and the composer draws the frames', s1.on && s1.ready && s1.c > 0 && chunk() > 0);
      { const inf = await pg.evaluate(() => Spike.info()); check('with the seam on the scene-call count is not negative (' + v.name + ': ' + inf.calls + ' calls, ' + inf.shadowCalls + ' shadow)', inf.calls >= 0 && inf.calls < 100000); }
      await pg.evaluate(() => Spike.postfx.set(false)); await pg.waitForTimeout(300);
      const s2 = await pf(); if (v.name === 'overview') check('turning the seam off disposes the composer (ready is false)', !s2.ready);
      await drawn('plainFrames', s2.p); const s3 = await pf(), off2 = await shot();
      if (v.name === 'overview') check('turning the seam off returns to the plain path (plain frames count up, composer frames stop)', !s2.on && s3.c === s2.c && s3.p > s2.p);
      const d = diff(on, off1), same = diff(off1, off2); drifts.push(v.name + ' ' + d.mean.toFixed(3) + ' (' + d.pct.toFixed(2) + ' percent of pixels over 8)');
      check('the plain picture is the same before and after the seam was on, to within the page\'s own hand-off clock (' + v.name + ', mean ' + same.mean.toFixed(3) + ')', same.mean < 0.1);
      check('the picture through the seam stays close to the plain one (' + v.name + ', mean ' + d.mean.toFixed(3) + ', ' + d.pct.toFixed(2) + ' percent over 8)', d.mean < 6);
      if (process.env.FFS_E2E_SHOTS) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'out', 'birdseye-seam-' + v.name + '-on.png'), PNG.sync.write(on)); fs.writeFileSync(path.join(__dirname, 'out', 'birdseye-seam-' + v.name + '-off.png'), PNG.sync.write(off1)); }
    }
    { // on, off, on again: the composer is rebuilt and draws again
      const s9 = await pf(); await pg.evaluate(() => Spike.postfx.set(true)); await drawn('composerFrames', s9.c); const a = await pf(); await drawn('composerFrames', a.c); const b = await pf(), inf = await pg.evaluate(() => Spike.info());
      check('on, off, on again: the composer is rebuilt (ready) and draws frames again', a.on && a.ready && b.c > a.c && inf.calls >= 0);
      await pg.evaluate(() => Spike.postfx.set(false)); await pg.waitForTimeout(200); check('and off again leaves no composer', !(await pf()).ready);
    }
    console.log('SEAM drift (mean absolute colour difference per channel, 0 to 255, seam on against seam off): ' + drifts.join('; '));
    check('no console errors with the seam on and off', errors.length === before);
    await ctx.close();
    // The address switch turns it on at load.
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), pg2 = await ctx2.newPage(); pg2.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); await guard(pg2);
    await pg2.goto('http://localhost:' + PORT + '/?embed=1&postfx=1'); await pg2.setInputFiles('#file', path.join(mapsDir, 'taste-showcase.json')); await pg2.waitForTimeout(2000);
    check('?postfx=1 turns the seam on at load', await pg2.evaluate(() => Spike.postfx.on && Spike.postfx.ready && Spike.postfx.composerFrames > 0));
    await ctx2.close();
  }
  check('no console errors', errors.length === 0); { const { external } = require('./birdseye-lib/no-external.cjs'); console.log('external requests: ' + external.length); check('no request to another host', external.length === 0); if (external.length) console.log(external); } if (errors.length) console.log(errors);
  if (process.argv.includes('--frames')) {
    // Average frame time over 3 seconds after a 2 second warm-up. Headless SwiftShader is software rendering: only the ratios mean anything.
    const info = {};
    for (const m of fs.readdirSync(mapsDir).filter((f) => /\.json$/.test(f) && !/slots/.test(f)).map((f) => f.replace('.json', ''))) { const j = JSON.parse(fs.readFileSync(path.join(mapsDir, m + '.json'), 'utf8')); info[m] = { cells: j.levels.reduce((a, l) => a + l.width * l.height, 0), objects: j.levels.reduce((a, l) => a + l.objects.length, 0) }; }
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
    { // the creature fixture (#37 part 4) with the editor's handoff against the same map with its creatures removed: the overview frame must be no more than 10 percent slower.
      // Each page's own frame loop is replaced by a queue that this script steps (as in section 8), so only the page being timed draws; every render is followed by a 1-pixel readPixels, so the GPU process's work is inside the time.
      // frame() itself is what is timed: the standees' turn and lean (standFrame) and the draw. A, B, A, B, six rounds of six frames each; the medians decide.
      const pay = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'creatures.handoff.json'), 'utf8')), cmap = JSON.parse(pay.json);
      const bare = { at: pay.at, level: pay.level, json: JSON.stringify({ ...cmap, levels: cmap.levels.map((L) => ({ ...L, objects: L.objects.filter((o) => !(o.typeId in pay.creatures)) })) }) };
      const stepped = async (hand) => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), pg = await ctx.newPage(); await guard(pg);
        await pg.addInitScript((h) => { localStorage.setItem('gridwalk.handoff3d', h); window.__q = []; window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; }; window.__k = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { const t = 1000 + (window.__k++) * 1000 / 60, q = window.__q; window.__q = []; for (const cb of q) cb(t); } }; }, JSON.stringify(hand));
        await pg.goto('http://localhost:' + PORT + '/?from=editor&embed=1'); await pg.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000, polling: 50 });
        await hookRenderer(pg, 'pixel');
        await pg.evaluate(() => { const S = Spike.state; S.target.set(15, 0, 11); S.yaw = -0.7; S.pitch = 0.9; S.dist = 36; window.__step(12); });
        return { ctx, pg };
      };
      const plates = { at: pay.at, level: pay.level, json: pay.json }, A = await stepped(pay), B = await stepped(bare), C = await stepped(plates), ra = [], rb = [], rc = [], K = 6;
      const tick = (pg) => pg.evaluate((k) => { const t0 = performance.now(); window.__step(k); return (performance.now() - t0) / k; }, K);
      for (let r = 0; r < 6; r++) { ra.push(await tick(A.pg)); rb.push(await tick(B.pg)); rc.push(await tick(C.pg)); }
      const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)], ca = await A.pg.evaluate(() => Spike.info().calls), cb = await B.pg.evaluate(() => Spike.info().calls);
      console.log('FRAME creatures with handoff ' + med(ra).toFixed(1) + ' ms (' + ra.map((x) => x.toFixed(1)).join(', ') + '), calls ' + ca + '; creatures removed ' + med(rb).toFixed(1) + ' ms (' + rb.map((x) => x.toFixed(1)).join(', ') + '), calls ' + cb + '; ratio ' + (med(ra) / med(rb)).toFixed(3) + '; as plates ' + med(rc).toFixed(1) + ' ms, ratio ' + (med(ra) / med(rc)).toFixed(3) + '; handoff creatures field ' + JSON.stringify(pay.creatures).length + ' bytes');
      // The gate of row 4: the standees cost no more than 10 percent of the overview frame over what this map drew before the change, its creatures as flat plates (the handoff without its creatures field). Against the creatures removed altogether
      // (the ratio printed first) the standees cost about 9 to 12 percent, which is a different and harsher baseline: it counts what drawing any creature at all costs.
      check('the overview frame with standees is at most 10 percent slower than the same map with its creatures as plates (' + (med(ra) / med(rc)).toFixed(3) + ')', med(ra) / med(rc) <= 1.10);
      await A.ctx.close(); await B.ctx.close(); await C.ctx.close();
    }
  }
  await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
