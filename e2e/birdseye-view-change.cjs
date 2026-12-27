// Bird's-eye keeps working while the view changes (#178). The real editor and the built Bird's-eye page run together (npm run build first).
// From the repository root: node e2e/birdseye-view-change.cjs [--only <letter>[,<letter>]]. FFS_E2E_PORT moves it off its default port, and FFS_E2E_ROOT serves another build
// folder. On the build from before #178 every check fails except those marked "held before", all of section I (commit 26c1997 had fixed the message), and the D1 lines about the keyboard.
// Sections: A Reduce motion, B the way back on a slow machine, C leaving before the view has started, D keys and messages while it loads, E the level below at high zoom,
// F the wheel over the departing view, G the L, O and P keys, H doors and stairs under Reduce motion, I the status message, J a browser that cannot draw 3D, K the level that the
// editor names after the walker has taken the stairs (real keys; E2E_BROWSER=firefox or webkit runs it there too, with --only K).
//
// Section B only approximates a slow computer. It hands the page its frames by hand, 200 or 125 ms apart, or no frames at all. A computer that really draws that slowly also
// delays messages, timers and the browser's own fading. This script does not show that: only a recording of the screen does.
// B4 and B5 read the length of the fade that the page asks for; how it looks on a slow machine is not checked here.
// Section F stands in for the editor: it sends the message that the editor would send while the wheel turns.
const E2E = require('./browser.cjs');
const fs = require('fs'), path = require('path');
require('./birdseye-lib/progress.cjs').heartbeat('view-change'); // a line every 30 s of silence, so a stall shows in the CI log
const OUT = path.resolve(__dirname, 'out', 'birdseye-view-change');
const onlyAt = process.argv.indexOf('--only'), only = onlyAt > 0 ? process.argv[onlyAt + 1].toUpperCase().split(',') : null;

let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' ' + JSON.stringify(detail))); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = { timeout: 30000, polling: 50 }; // a frame whose frames are stepped by hand never runs a check that waits for an animation frame

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    /** An editor with the two-level test map. gate(name) holds every request for that file until the returned function is called. */
    async function editor(opts) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference', ...opts }), page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        if (parent === window) return;
        if (parent.__manual) { const q = []; let k = 1000; window.requestAnimationFrame = (cb) => q.push(cb); window.__frames = (n, ms) => { for (let i = 0; i < n; i++) { k += ms; for (const cb of q.splice(0)) cb(k); } }; }
        if (parent.__noGL) { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : get.call(this, type, ...a); }; }
        if (parent.__holdPictures) { const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(v) { const t = setInterval(() => { if (!parent.__holdPictures) { clearInterval(t); d.set.call(this, v); } }, 20); } }); }
      });
      await E2E.openEditor(page); await page.click('#new-create');
      await page.evaluate(() => {
        const { Model: M, Editor } = Gridwalk, map = M.makeMap({ settingId: 'dungeon', width: 24, height: 16 });
        map.levels.push(M.makeLevel({ name: 'Cellar', elevation: -15, width: 24, height: 16 }));
        const [top, low] = map.levels;
        for (let y = 5; y < 11; y++) for (let x = 8; x < 16; x++) top.cells[y][x] = M.makeCell('stone');
        for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) low.cells[y][x] = M.makeCell('wood_planks');
        M.setEdge(top, 11, 8, 'w', { type: 'door', state: 'closed', variant: 'wood' });
        const start = M.makeObject('player_start', 10, 8, 90), down = M.makeObject('stairs_down', 13, 6), up = M.makeObject('stairs_up', 13, 6);
        Object.assign(down.props, { linkedLevelId: low.id, linkedObjectId: up.id }); Object.assign(up.props, { linkedLevelId: top.id, linkedObjectId: down.id });
        top.objects.push(start, down); low.objects.push(up);
        Editor.setMap(map);
      });
      const gates = {};
      const gate = async (glob) => { let open; const wait = new Promise((r) => { open = r; }); await page.route(glob, async (route) => { await wait; await route.continue().catch(() => {}); }); gates[glob] = open; return open; };
      const frameOf = async () => (await (await page.waitForSelector('.view3d iframe, .view3d-out iframe', { state: 'attached' })).contentFrame());
      const ready = async (f) => { await f.waitForFunction(() => window.Spike && Spike.world, null, POLL); return f; };
      /** The page in a frame that the editor does not manage, so nothing removes it after a leave message. It sits where the editor's own frame does. */
      const ownFrame = async (query) => {
        await page.evaluate((q) => { if (!Gridwalk.UI.handoff3d()) throw Error('no hand-over'); const v = Gridwalk.Editor.state.view, box = document.createElement('div'), f = document.createElement('iframe'); box.className = 'view3d lift'; f.className = 'view3d-frame'; f.src = 'birdseye/index.html?from=editor&embed=1' + (q === 'lift' ? '&lift=' + [v.ox, v.oy, v.zoom] : q || ''); box.append(f); document.getElementById('stage').append(box); }, query);
        return frameOf();
      };
      const post = (msg) => page.evaluate((m) => document.querySelector('.view3d iframe, .view3d-out iframe').contentWindow.postMessage(m, location.origin), msg);
      const leave = () => page.evaluate(() => document.querySelector('.view3d iframe, .view3d-out iframe').contentWindow.postMessage({ type: 'gridwalk:leave', view: { ...Gridwalk.Editor.state.view } }, location.origin));
      return { ctx, page, errors, gate, ownFrame, frameOf, ready, post, leave };
    }
    const look = (f) => f.evaluate(() => {
      const ys = Spike.world ? Spike.world.levels.flatMap((l) => [...l.rise.walls, ...l.rise.props]).map((o) => o.scale.y) : [];
      return { on: Spike.lift.on, back: Spike.lift.back, t: Spike.lift.t, cls: document.documentElement.className, seen: +getComputedStyle(document.getElementById('gl')).opacity, low: Math.min(...ys), high: Math.max(...ys) };
    });
    const section = async (letter, title, fn) => {
      if (only && !only.includes(letter)) return;
      console.log('\n' + letter + '. ' + title);
      let ed = null;
      try { await fn(async (opts) => (ed = await editor(opts))); } catch (e) { check(letter + ' ran to its end', false, String(e.message || e).slice(0, 300)); }
      if (ed) await ed.ctx.close().catch(() => {});
    };
    const fresh = async (use, opts, before) => { const e = await use(opts); if (before) await e.page.evaluate(before); return e; };

    await section('A', 'Reduce motion switched on while the view is moving', async (use) => {
      for (const how of ['the editor setting', 'the system setting']) {
        const turnOn = async (e) => { if (how === 'the editor setting') await e.page.evaluate(() => localStorage.setItem('gridwalk.reduceMotion', '"on"')); else await e.page.emulateMedia({ reducedMotion: 'reduce' }); };
        let e = await fresh(use, null, () => { window.__manual = true; }), f = await e.ready(await e.ownFrame('lift'));
        await f.evaluate(() => { __frames(1, 16); Spike.lift.at(0.5); __frames(1, 16); }); const mid = await look(f);
        await turnOn(e); await f.waitForFunction(() => Spike.fx.reduced, null, POLL); const st = await look(f);
        check('A1 ' + how + ' on mid-rise ends the rise at once, at full height', mid.on && mid.low < 1 && !st.on && st.cls === '' && st.seen === 1 && st.low === 1 && st.high === 1, { mid, st });
        const pose = await f.evaluate(() => { const lk = Spike.THREE.PerspectiveCamera.prototype.lookAt; let cam; Spike.THREE.PerspectiveCamera.prototype.lookAt = function (...a) { cam = this; return lk.apply(this, a); }; __frames(1, 16); const s = Spike.state; return Math.abs(cam.position.y - (Spike.world.levels[s.level].group.position.y + s.dist * Math.sin(s.pitch))); });
        check('A2 ' + how + ': the next frame shows the settled camera', pose < 1e-9, pose);
        await e.ctx.close();
        e = await fresh(use, null, () => { window.__manual = true; }); f = await e.ready(await e.ownFrame('lift'));
        await f.evaluate(() => __frames(90, 16)); await e.leave(); await f.waitForFunction(() => Spike.lift.back, null, POLL); await f.evaluate(() => __frames(3, 16));
        await turnOn(e); await f.waitForFunction(() => Spike.fx.reduced, null, POLL); await f.evaluate(() => __frames(1, 16)); const out = await look(f);
        check('A3 ' + how + ' on during the way back shows the map at once', !out.on && out.seen === 0 && out.cls === 'lift', out);
        await e.ctx.close();
      }
    });

    await section('B', 'The way back on a slow machine (an approximation: frames 200 ms apart, or none)', async (use) => {
      const e = await fresh(use, null, () => { window.__manual = true; }), f = await e.ready(await e.ownFrame('lift'));
      await f.evaluate(() => __frames(90, 16)); await e.leave(); await f.waitForFunction(() => Spike.lift.back, null, POLL);
      const first = await look(f), t = await f.evaluate(() => { __frames(2, 200); return Spike.lift.t; }); // the editor takes the frame away 550 ms after the message
      check('B1 at five frames a second, the second frame of the way back lies flat as the plan', first.on && t <= 0.15, { t });
      await e.ctx.close();
      const g = await fresh(use, null, () => { window.__manual = true; }), h = await g.ready(await g.ownFrame('lift'));
      await h.evaluate(() => __frames(90, 16)); await g.leave(); await h.waitForFunction(() => Spike.lift.back, null, POLL); const start = await look(h);
      // The editor's page keeps asking for frames, so the browser goes on painting while the 3D view draws nothing.
      const seen = await g.page.evaluate(() => new Promise((done) => { const f = document.querySelector('.view3d iframe'), cv = f.contentDocument.getElementById('gl'), t0 = performance.now(), out = []; const tick = () => { out.push(+(+f.contentWindow.getComputedStyle(cv).opacity).toFixed(2)); if (performance.now() - t0 < 600) requestAnimationFrame(tick); else done(out); }; tick(); }));
      check('B2 with no 3D frame drawn at all, the 3D view still fades out over the map', start.on && seen.at(-1) === 0, { start, seen });
      await g.ctx.close();
      const k = await fresh(use, null, null), m = await k.ready(await k.ownFrame('')); await sleep(500);
      const trace = await m.evaluate(() => new Promise((done) => { const cv = document.getElementById('gl'), t0 = performance.now(), v = Gridwalk_view(), out = []; function Gridwalk_view() { return { ...parent.Gridwalk.Editor.state.view }; } Spike.lift.leave(v); const tick = () => { const at = performance.now() - t0; out.push([Math.round(at), +(+getComputedStyle(cv).opacity).toFixed(2)]); if (at < 800) requestAnimationFrame(tick); else done(out); }; tick(); }));
      check('B3 held before: at the speed of this machine the view starts solid, only ever fades, and is gone in the end', trace[0][1] === 1 && trace.at(-1)[1] === 0 && trace.every((q, i) => !i || q[1] <= trace[i - 1][1]), trace);
      await k.ctx.close();
      // The fade that the page asks the browser for, after 90 frames this many ms apart. A fade shorter than a frame looks like a cut.
      for (const [name, ms, least, most, end] of [['B4 at eight frames a second the fade lasts at least two frames', 125, 250, 300, 500], ['B5 (guards the new fade; the old build has none) at sixty frames a second it stays short', 16, 90, 95, 451]]) {
        const u = await fresh(use, null, () => { window.__manual = true; }), n = await u.ready(await u.ownFrame('lift')); await n.evaluate((step) => __frames(90, step), ms); await u.leave(); await n.waitForFunction(() => Spike.lift.back, null, POLL);
        const fade = await n.evaluate(() => { const a = document.getElementById('gl').getAnimations()[0], q = a && a.effect.getTiming(); return q ? { lasts: Math.round(q.duration), ends: Math.round(q.delay + q.duration) } : null; });
        check(name + ', and it ends before the editor takes the view away after 550 ms', !!fade && fade.lasts >= least && fade.lasts <= most && fade.ends <= end, fade);
        if (ms === 125) { const t = await n.evaluate(() => { __frames(1, 125); return Spike.lift.t; }); check('B6 at eight frames a second the first frame of the way back is more than half way, so the view is flat while it fades', t < 0.6, t); }
        await u.ctx.close();
      }
    });

    await section('C', 'Back to the map before the 3D view has started', async (use) => {
      const watch = (f) => f.evaluate(() => new Promise((done) => { const cv = document.getElementById('gl'), t0 = performance.now(); let seen = 0, on = false, since = 0; const tick = () => { seen = Math.max(seen, +getComputedStyle(cv).opacity); on = on || !!(window.Spike && Spike.lift.on); if (!since && window.Spike) since = performance.now(); if (since ? performance.now() - since < 2000 : performance.now() - t0 < 30000) setTimeout(tick, 10); else done({ seen, on, started: !!window.Spike }); }; tick(); }));
      { const e = await fresh(use), go = await e.gate('**/assets/birdseye-*.js'), f = await e.ownFrame('lift');
        await f.waitForFunction(() => document.getElementById('gl'), null, POLL); await e.leave(); await sleep(100); go();
        const r = await watch(f); check('C1 leaving while the 3D code is still arriving: the view never appears over the map', r.started && r.seen === 0 && !r.on, r); await e.ctx.close(); }
      { const e = await fresh(use), go = await e.gate('**/birdseye/index.html*'); await e.ownFrame('lift');
        await e.page.evaluate(() => { document.querySelector('.view3d').className = 'view3d-out'; }); await e.leave(); await sleep(100); go();
        const f = await e.frameOf(); await f.waitForFunction(() => document.getElementById('gl'), null, POLL);
        const r = await watch(f); check('C2 leaving before the page itself has arrived: the view never appears over the map', r.started && r.seen === 0 && !r.on, r); await e.ctx.close(); }
      { const e = await fresh(use, null, () => { const M = Gridwalk.Model, L = Gridwalk.Editor.state.map.levels[0]; L.objects.push(M.makeObject('goblin', 9, 6)); window.__holdPictures = true; }), f = await e.ownFrame('lift');
        await f.waitForFunction(() => window.Spike, null, POLL); await e.leave(); await sleep(200); const early = await f.evaluate(() => !Spike.world);
        await e.page.evaluate(() => { window.__holdPictures = false; });
        const r = await watch(f); check('C3 leaving while the creature pictures load: the view never appears over the map', early && r.seen === 0 && !r.on, { early, ...r }); await e.ctx.close(); }
      { const e = await fresh(use), go = await e.gate('**/assets/birdseye-*.js'), f = await e.ownFrame(''); // no &lift=, as after Refresh: that page starts with a dark background
        await f.waitForFunction(() => document.getElementById('gl'), null, POLL); await e.leave(); await sleep(100);
        const back = await f.evaluate(() => getComputedStyle(document.body).backgroundColor); go();
        check('C5 leaving while Refresh is loading: the page turns see-through at once, so the map shows', back === 'rgba(0, 0, 0, 0)', back); await e.ctx.close(); }
      { const e = await fresh(use), go = await e.gate('**/assets/birdseye-*.js'); await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => document.getElementById('gl'), null, POLL);
        await e.page.click('#btnView2d'); go(); await sleep(900);
        check('C4 held before: in the editor, Map then removes the frame and the map has the keyboard', await e.page.evaluate(() => !document.querySelector('.view3d, .view3d-out') && document.activeElement === document.getElementById('cv') && Gridwalk.Editor.state.mode === '2d')); await e.ctx.close(); }
    });

    await section('D', 'Keys pressed while Bird\'s-eye is loading', async (use) => {
      const fx = (f) => f.evaluate(() => ({ light: Spike.fx.light, o: Spike.fx.shadows, p: Spike.fx.particles, mode: Spike.state.mode }));
      const held = async (e, press) => { const go = await e.gate('**/assets/birdseye-*.js'); await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => document.getElementById('gl'), null, POLL); await e.page.waitForFunction(() => document.activeElement.tagName === 'IFRAME'); await press(f); go(); return f; };
      for (const [key, want] of [['l', { light: false }], ['o', { o: false }], ['p', { p: false }], ['Tab', { mode: 'walk' }]]) {
        const e = await fresh(use), f = await held(e, () => e.page.keyboard.press(key)); await e.ready(f); await sleep(300); const st = await fx(f);
        check('D1 ' + key + ' pressed while the 3D code is still arriving works once the view is there', Object.keys(want).every((k) => st[k] === want[k]), st);
        check('D1 ' + key + ': no page error, and the keyboard stays with the view', !e.errors.length && (await e.page.evaluate(() => document.activeElement.tagName)) === 'IFRAME', e.errors);
        await e.ctx.close();
      }
      { const e = await fresh(use), f = await held(e, async () => { await e.page.keyboard.press('l'); await e.page.keyboard.press('l'); }); await e.ready(f); await sleep(200); check('D2 held before: L pressed twice while loading leaves the light as it was', (await fx(f)).light === true); await e.ctx.close(); }
      { const e = await fresh(use), f = await held(e, async () => { await e.page.keyboard.press('w'); await e.page.keyboard.press('Alt+l'); await e.page.keyboard.press('Shift+L'); await e.page.keyboard.press('Control+l'); }); await e.ready(f); await sleep(200); check('D3 held before: W, Alt+L, Shift+L and Ctrl+L pressed while loading change nothing', await f.evaluate(() => Spike.fx.light && Spike.state.mode === 'over' && !Object.values(Spike.state.keys).some(Boolean))); await e.ctx.close(); }
      { const e = await fresh(use), go = await e.gate('**/assets/birdseye-*.js'); await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => document.getElementById('gl'), null, POLL); await sleep(150);
        await e.page.keyboard.press('Escape'); await sleep(200); check('D4 Esc pressed while loading goes back to the map at once', (await e.page.locator('.view3d').count()) === 0); go(); await e.ctx.close(); }
      { const e = await fresh(use, null, () => { const M = Gridwalk.Model, L = Gridwalk.Editor.state.map.levels[0]; L.objects.push(M.makeObject('goblin', 9, 6)); window.__holdPictures = true; });
        await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => window.Spike, null, POLL); await sleep(150); await e.page.keyboard.press('Tab'); await e.page.keyboard.press('l'); await sleep(100);
        await e.page.evaluate(() => { window.__holdPictures = false; }); await e.ready(f); await sleep(300); const st = await fx(f);
        check('D5 Tab and L pressed while the creature pictures load both work, with no page error', st.mode === 'walk' && !st.light && !e.errors.length, { st, errors: e.errors }); await e.ctx.close(); }
      // Refresh: the editor's button has the keyboard, and the editor passes L on.
      { const e = await fresh(use); await e.page.click('#btnView3d'); await e.ready(await e.frameOf()); await sleep(1500);
        const go = await e.gate('**/assets/birdseye-*.js'); await e.page.click('#btnRefresh3d'); await sleep(400);
        const on = await e.page.evaluate(() => document.activeElement.tagName); await e.page.keyboard.press('l'); go(); const f = await e.ready(await e.frameOf()); await sleep(300);
        check('D6 L pressed during Refresh, with the keyboard on the editor (' + on + '), is applied after the reload', on !== 'IFRAME' && (await fx(f)).light === false, { on, st: await fx(f) }); await e.ctx.close(); }
      { const e = await fresh(use, null, () => { const M = Gridwalk.Model, L = Gridwalk.Editor.state.map.levels[0]; L.objects.push(M.makeObject('goblin', 9, 6)); window.__holdPictures = true; });
        await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => window.Spike && document.body.dataset.level, null, POLL); const early = await f.evaluate(() => !Spike.world);
        await e.page.evaluate(() => { Gridwalk.Editor.setLevel(1); }); await sleep(100); await e.page.evaluate(() => { window.__holdPictures = false; }); await e.ready(f); await sleep(200);
        const at = await f.evaluate(() => Spike.state.level); check('D7 a level chosen while the creature pictures load is the level the view opens on', early && at === 1, { early, at }); await e.ctx.close(); }
      { const e = await fresh(use), f = await held(e, async () => { await e.page.click('#btnFly3d'); await e.page.click('#btnPhoto3d'); await e.page.locator('.view3d iframe').focus(); }); await e.ready(f); await f.waitForFunction(() => !Spike.lift.on, null, POLL); await sleep(100);
        const st = await f.evaluate(() => ({ lift: Spike.lift.on, said: document.getElementById('dioramaStatus').textContent, mode: Spike.state.mode }));
        check('D8 held before: Fly through and Photo pressed while the 3D code is still arriving are left out, and the view opens whole', !st.lift && st.said === '' && st.mode === 'over' && !e.errors.length, { st, errors: e.errors }); await e.ctx.close(); }
    });

    await section('E', 'The level below lines up with the editor\'s map', async (use) => {
      for (const zoom of [128, 48, 5]) {
        const e = await fresh(use, null, () => { window.__manual = true; });
        await e.page.evaluate((z) => { const st = Gridwalk.Editor.state, r = document.getElementById('cv').getBoundingClientRect(); st.view.zoom = z; st.view.ox = Math.round(r.width / 2 - 8 * z); st.view.oy = Math.round(r.height / 2 - 5 * z); Gridwalk.Editor.invalidate(); }, zoom);
        const f = await e.ready(await e.ownFrame('lift'));
        const worst = await f.evaluate((z) => {
          const T = Spike.THREE, r = Spike.renderer, draw = r.render.bind(r), v = { ...parent.Gridwalk.Editor.state.view }, cv = document.getElementById('gl'), W = cv.clientWidth, H = cv.clientHeight, out = {};
          r.render = (s, c) => { const o = draw(s, c); for (const [name, i] of [['this level', 0], ['the level below', 1]]) { let far = 0; const g = Spike.world.levels[i].group; for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H]]) { const p = new T.Vector3((sx - v.ox) / v.zoom, 0, (sy - v.oy) / v.zoom).applyMatrix4(g.matrixWorld).project(c); far = Math.max(far, Math.hypot((p.x + 1) / 2 * W - sx, (1 - p.y) / 2 * H - sy)); } out[name] = +far.toFixed(2); } return o; };
          __frames(1, 16); out.first = { ...out }; Spike.lift.at(0.15); __frames(1, 16); return { first: out.first, fading: { a: out['this level'], b: out['the level below'] } };
        }, zoom);
        check('E1 at ' + zoom + ' px a cell, the level below is within half a pixel of the editor\'s at the stage corners', worst.first['the level below'] < 0.5 && worst.fading.b < 0.5, worst);
        check('E2 at ' + zoom + ' px a cell, held before: so is the chosen level', worst.first['this level'] < 0.5, worst);
        if (zoom === 128) { await f.evaluate(() => { Spike.lift.at(0.15); __frames(1, 16); document.getElementById('gl').style.opacity = '1'; }); await e.page.screenshot({ path: path.join(OUT, 'below-3d.png') }); await e.page.evaluate(() => { document.querySelector('.view3d').style.visibility = 'hidden'; }); await e.page.screenshot({ path: path.join(OUT, 'below-map.png') }); await e.page.evaluate(() => { document.querySelector('.view3d').style.visibility = ''; }); }
        const end = await f.evaluate(() => { Spike.lift.skip(); __frames(2, 16); return Spike.world.levels.map((l) => [l.group.position.x, l.group.position.z, l.group.scale.x, l.group.scale.y, l.group.scale.z]); });
        check('E3 at ' + zoom + ' px a cell, held before: after the rise every level stands where it belongs, at its own size', end.every((q) => q.join() === '0,0,1,1,1'), end);
        await e.ctx.close();
      }
    });

    await section('F', 'The wheel over the departing view', async (use) => {
      const e = await fresh(use, null, () => { window.__manual = true; }), f = await e.ready(await e.ownFrame('lift'));
      await f.evaluate(() => __frames(90, 16)); await e.page.evaluate(() => { document.querySelector('.view3d').className = 'view3d-out'; }); await e.leave(); await f.waitForFunction(() => Spike.lift.back, null, POLL); await f.evaluate(() => __frames(8, 16));
      const before = await e.page.evaluate(() => ({ ...Gridwalk.Editor.state.view })), t0 = await f.evaluate(() => Spike.lift.t);
      const box = await e.page.locator('#cv').boundingBox(); await e.page.mouse.move(box.x + 300, box.y + 200); await e.page.mouse.wheel(0, -300);
      for (let last = 0, z = -1; z !== last || z === before.zoom;) { last = z; await sleep(150); z = await e.page.evaluate(() => Gridwalk.Editor.state.view.zoom); } // the map eases to the new zoom
      const view = await e.page.evaluate(() => ({ ...Gridwalk.Editor.state.view })); check('F1 held before: the wheel reaches the map under the departing view', view.zoom > before.zoom, { before, view });
      const t1 = await f.evaluate(() => Spike.lift.t); await e.leave(); await sleep(100);
      const miss = await f.evaluate((v) => { const T = Spike.THREE, r = Spike.renderer, draw = r.render.bind(r), cv = document.getElementById('gl'), W = cv.clientWidth, H = cv.clientHeight; let far = 0; r.render = (s, c) => { const o = draw(s, c); far = 0; for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H]]) { const p = new T.Vector3((sx - v.ox) / v.zoom, Spike.world.levels[0].group.position.y, (sy - v.oy) / v.zoom).project(c); far = Math.max(far, Math.hypot((p.x + 1) / 2 * W - sx, (1 - p.y) / 2 * H - sy)); } return o; }; __frames(40, 16); return { far, t: Spike.lift.t }; }, view);
      check('F2 held before: told the new view, the way back carries on and ends on the map as it is now', t1 === t0 && miss.t === 0 && miss.far < 0.5, { t0, t1, miss });
      await e.ctx.close();
      const g = await fresh(use), h = await g.ready(await g.ownFrame('')); await sleep(400);
      // Counts the fades the page starts, instead of reading the running ones at a fixed time: on a slow machine a fade can be over, or still show, at any such time.
      await h.evaluate(() => {
        const gl = document.getElementById('gl'), start = gl.animate; window.__fades = 0; window.__leaves = 0;
        gl.animate = function (...a) { window.__fades++; return start.apply(this, a); };
        window.addEventListener('message', (ev) => { if (ev.data && ev.data.type === 'gridwalk:leave') window.__leaves++; }); // runs after the page's own listener, so the page has acted on the message
      });
      const told = async (n) => { await g.leave(); await h.waitForFunction((k) => window.__leaves === k, n, POLL); return h.evaluate(() => window.__fades); };
      const one = await told(1); await sleep(200); const two = await told(2);
      const gone = await h.waitForFunction(() => getComputedStyle(document.getElementById('gl')).opacity === '0', null, POLL).then(() => true, () => false), late = await look(h);
      check('F3 (guards the new fade; the old build has none) a second message late in the way back does not start the fade again, and the view still goes', one === 1 && two === 1 && gone, { one, two, gone, late }); await g.ctx.close();
    });

    await section('G', 'The L, O and P keys', async (use) => {
      const e = await fresh(use); await e.page.click('#btnView3d'); const f = await e.ready(await e.frameOf()); await sleep(1500);
      const fx = () => f.evaluate(() => [Spike.fx.light, Spike.fx.shadows, Spike.fx.particles].join());
      await e.page.keyboard.press('Shift+L'); check('G1 Shift+L leaves the light pools alone', (await fx()) === 'true,true,true', await fx()); await f.evaluate(() => Spike.fx.setLight(true));
      await e.page.keyboard.press('Alt+l'); check('G2 held before: Alt+L leaves the light pools alone', (await fx()) === 'true,true,true', await fx()); await f.evaluate(() => Spike.fx.setLight(true));
      await e.page.keyboard.press('l'); check('G3 held before: plain L switches them', (await fx()) === 'false,true,true', await fx());
      for (const [k, want] of [['l', 'true,true,true'], ['o', 'true,false,true'], ['p', 'true,false,false'], ['x', 'true,false,false']]) { await e.post({ type: 'gridwalk:key', key: k }); await sleep(100); check('G4 ' + (k === 'l' ? 'held before: ' : '') + 'the message for ' + k + ' from the editor gives light, shadows, particles = ' + want, (await fx()) === want, await fx()); }
      await e.ctx.close();
    });

    await section('H', 'Doors and stairs under Reduce motion, in Walk', async (use) => {
      for (const reduced of [true, false]) {
        const e = await fresh(use, { reducedMotion: reduced ? 'reduce' : 'no-preference' }, () => { window.__manual = true; }), f = await e.ready(await e.ownFrame(''));
        const d = await f.evaluate(() => { __frames(2, 16); Spike.setMode('walk'); __frames(1, 16); const door = [...Spike.world.levels[0].doors.values()][0]; Spike.interact(); __frames(1, 16); const one = door.open; __frames(60, 16); return { target: door.target, one, end: door.open, turn: door.pivot.rotation.y }; });
        check(reduced ? 'H1 the door is fully open one frame after E' : 'H1 held before: with motion on the door swings, and ends open', d.target === 1 && d.end === 1 && (reduced ? d.one === 1 : d.one > 0 && d.one < 0.2), d);
        const s = await f.evaluate(() => { const P = Spike.state.P; P.x = 13.5; P.z = 6.5; Spike.interact(); const going = !!Spike.state.travel; __frames(1, 16); const one = { level: Spike.state.level, y: P.y, going: !!Spike.state.travel }; __frames(80, 16); return { going, one, end: Spike.state.level, y: P.y, lowY: Spike.world.levels[1].baseY }; });
        check(reduced ? 'H2 the stairs put you on the other level in one frame' : 'H2 held before: with motion on the stairs glide, and arrive', s.going && s.end === 1 && s.y === s.lowY && (reduced ? s.one.level === 1 && !s.one.going : s.one.level === 0 && s.one.going), s);
        await e.ctx.close();
      }
    });

    await section('I', 'The status message and the Fly through and Photo buttons', async (use) => {
      for (const width of [1280, 900, 700, 390]) {
        const e = await fresh(use, { viewport: { width, height: 700 } }); await e.page.click('#btnView3d'); await e.ready(await e.frameOf()); await sleep(300);
        await e.page.evaluate(() => Gridwalk.UI.toast('3D view refreshed from the map.')); await sleep(100);
        const hit = await e.page.evaluate(() => ['btnFly3d', 'btnPhoto3d'].map((id) => { const b = document.getElementById(id); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = b.getBoundingClientRect(), pts = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5]].map(([a, c]) => document.elementFromPoint(r.left + r.width * a, r.top + r.height * c)); return pts.every((q) => q && b.contains(q)) ? 'free' : id + ' under ' + pts.map((q) => q && (q.id || q.className || q.tagName)).join('/'); }));
        check('I1 at ' + width + ' px wide a passing message covers neither button', hit.every((q) => q === 'free'), hit);
        await e.page.click('#btnPhoto3d'); const f = await e.frameOf(); await sleep(60);
        const over = await e.page.evaluate(() => { const bar = document.getElementById('mapBar').getBoundingClientRect(), fr = document.querySelector('.view3d iframe'), s = fr.contentDocument.getElementById('dioramaStatus'), r = s.getBoundingClientRect(), at = fr.getBoundingClientRect(); return { text: s.textContent, gap: bar.top - (at.top + r.bottom), clicks: getComputedStyle(s).pointerEvents }; });
        check('I2 at ' + width + ' px wide the view\'s own message sits above the bar', !!over.text && over.gap >= 0, over);
        if (width === 700) await e.page.screenshot({ path: path.join(OUT, 'message-700.png') });
        await e.ctx.close();
        // The page in its own tab: its bar wraps in a narrow window.
        const g = await fresh(use, { viewport: { width, height: 700 } }); await g.page.evaluate(() => Gridwalk.UI.handoff3d()); const tab = await g.ctx.newPage(); await tab.goto(await E2E.url('/birdseye/index.html?from=editor')); await tab.waitForFunction(() => window.Spike && Spike.world, null, POLL);
        await tab.evaluate(() => Spike.photo.take()); const own = await tab.evaluate(() => { const s = document.getElementById('dioramaStatus').getBoundingClientRect(), b = ['bFly', 'bPhoto'].map((id) => document.getElementById(id).getBoundingClientRect()); return { text: document.getElementById('dioramaStatus').textContent, free: b.every((r) => r.bottom <= s.top || r.top >= s.bottom || r.right <= s.left || r.left >= s.right) }; });
        check('I3 at ' + width + ' px wide, in its own tab, the message covers neither button', own.text && own.free, own);
        await g.ctx.close();
      }
    });

    await section('J', 'A browser that cannot draw 3D', async (use) => {
      for (const width of [1280, 390]) {
        const e = await fresh(use, { viewport: { width, height: 760 } }, () => { window.__noGL = true; }); await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => document.readyState === 'complete' && document.getElementById('card'), null, POLL); await sleep(500);
        const c = await f.evaluate(() => { const s = (id) => document.getElementById(id), r = s('card').getBoundingClientRect(); return { shown: !s('card').hidden && r.width > 0, title: s('cardTitle').textContent, text: s('cardText').textContent, button: s('cardBtn').textContent, cls: document.documentElement.className, back: getComputedStyle(document.body).backgroundColor }; });
        check('J1 at ' + width + ' px wide a card says how to go back to the map', c.shown && /map/i.test(c.text) && /Esc/.test(c.text), c);
        check('J2 at ' + width + ' px wide the page is not see-through, so nobody takes the picture behind it for the working map', c.cls === '' && c.back !== 'rgba(0, 0, 0, 0)', c);
        await e.page.screenshot({ path: path.join(OUT, 'no-3d-' + width + '.png') });
        await f.locator('#cardBtn').click({ timeout: 3000 }).catch(() => {}); await sleep(900); check('J3 at ' + width + ' px wide its button goes back to the map', (await e.page.locator('.view3d, .view3d-out').count()) === 0);
        if (!(await e.page.locator('.view3d').count())) await e.page.click('#btnView3d'); await (await e.frameOf()).waitForFunction(() => document.readyState === 'complete', null, POLL); await sleep(500);
        await e.page.locator('.view3d iframe').focus(); await e.page.keyboard.press('Escape'); await sleep(900); check('J4 at ' + width + ' px wide Esc in the view goes back to the map', (await e.page.locator('.view3d, .view3d-out').count()) === 0);
        await e.ctx.close();
      }
      const g = await fresh(use); await g.page.evaluate(() => Gridwalk.UI.handoff3d()); const tab = await g.ctx.newPage(); await tab.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : get.call(this, type, ...a); }; });
      await tab.goto(await E2E.url('/birdseye/index.html?from=editor')); await sleep(500);
      const own = await tab.evaluate(() => ({ shown: !document.getElementById('card').hidden, text: document.getElementById('cardText').textContent, button: !document.getElementById('cardBtn').hidden, bar: getComputedStyle(document.getElementById('bar')).display }));
      check('J5 in its own tab the card says to close the tab, with no button or bar that does nothing', own.shown && /tab/.test(own.text) && !own.button && own.bar === 'none', own); await tab.screenshot({ path: path.join(OUT, 'no-3d-tab.png') });
      await g.ctx.close();
      { const e = await fresh(use, null, () => { window.__noGL = true; }); await e.page.click('#btnView3d'); const f = await e.frameOf(); await f.waitForFunction(() => document.getElementById('card')?.hidden === false, null, POLL); await e.page.waitForFunction(() => document.activeElement.tagName === 'IFRAME');
        await e.page.keyboard.press('Tab'); const on = await f.evaluate(() => document.activeElement.id); await e.page.keyboard.press('Enter'); await sleep(900);
        check('J6 Tab reaches the button of the card, and Enter goes back to the map', on === 'cardBtn' && (await e.page.locator('.view3d, .view3d-out').count()) === 0, on); await e.ctx.close(); }
      { const e = await fresh(use), tab = await e.ctx.newPage(); await tab.route('**/birdseye/maps/*.json', (r) => r.abort()); await tab.goto(await E2E.url('/birdseye/index.html')); await tab.waitForFunction(() => window.Spike && document.getElementById('card')?.hidden === false, null, POLL);
        const seq = []; while (seq.length < 14 && seq.at(-1) !== 'cardBtn') { await tab.keyboard.press('Tab'); seq.push(await tab.evaluate(() => document.activeElement.id)); }
        check('J7 on the card that asks for a map, Tab reaches its button', seq.at(-1) === 'cardBtn', seq); await e.ctx.close(); }
    });
    await section('K', 'The walker takes the stairs, and the editor goes to that level', async (use) => {
      /** Bird's-eye on the test map, with a door in the cellar ahead of the stairs and a third level. Its frames are stepped by hand, 50 ms each, so that the climb of 0.9 seconds takes 18 of them. */
      const inside = async () => {
        const e = await fresh(use);
        await e.page.evaluate(() => {
          const { Model: M, Editor } = Gridwalk, map = Editor.state.map, attic = M.makeLevel({ name: 'Attic', elevation: 15, width: 24, height: 16 });
          for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) attic.cells[y][x] = M.makeCell('stone');
          M.setEdge(map.levels[1], 17, 7, 'w', { type: 'door', state: 'closed', variant: 'wood' });
          map.levels.push(attic); Editor.setMap(map); window.__manual = true;
        });
        await e.page.click('#btnView3d'); const f = await e.ready(await e.frameOf());
        const step = async (n) => { await f.evaluate((k) => __frames(k, 50), n); };
        await step(120); // the rise from the map ends
        await e.page.waitForFunction(() => document.activeElement.tagName === 'IFRAME', null, POLL);
        await e.page.keyboard.press('Tab'); await step(2);
        const now = async () => ({ ...(await e.page.evaluate(() => ({ map: Gridwalk.Editor.level().name, button: document.getElementById('btnLevelName').textContent, focus: document.activeElement.tagName + (document.activeElement.id ? '#' + document.activeElement.id : '') }))), ...(await f.evaluate(() => ({ walker: Spike.world.levels[Spike.state.level].L.name, mode: Spike.state.mode, going: !!Spike.state.travel, x: Spike.state.P.x, z: Spike.state.P.z, a: Spike.state.P.a }))) });
        const on = (v, name) => v.walker === name && v.map === name && v.button === name;
        const toStairs = () => f.evaluate(() => Object.assign(Spike.state.P, { x: 13.5, z: 6.5, a: 0, vx: 0, vz: 0 }));
        /** E on the stairs, the climb, and the editor's answer to the message about it. */
        const climb = async (name) => { await toStairs(); await e.page.keyboard.press('e'); await step(30); await e.page.waitForFunction((n) => Gridwalk.Editor.level().name === n, name, { timeout: 5000 }).catch(() => {}); await sleep(200); await step(2); return now(); };
        return { ...e, f, step, now, on, toStairs, climb };
      };
      {
        const e = await inside(), top = (await e.now()).walker;
        await e.page.evaluate(() => { window.__op = Gridwalk.History.newest(); });
        let s = await e.climb('Cellar');
        check('K1 after the stairs the map and its level button name the level of the walker', e.on(s, 'Cellar'), s);
        check('K2 the walker stays where the stairs put him, and the keyboard stays in the picture', s.x === 13.5 && s.z === 7 && s.focus === 'IFRAME' && s.mode === 'walk', s);
        check('K3 it is no undo step', await e.page.evaluate(() => Gridwalk.History.newest() === window.__op));
        await e.page.keyboard.down('w'); for (let i = 0; i < 60 && (await e.now()).x < 15.8; i++) await e.step(1); await e.page.keyboard.up('w'); await e.step(10);
        s = await e.now(); check('K4 held W then walks on', s.x >= 15.8 && s.x < 17 && e.on(s, 'Cellar'), s);
        const before = await e.f.evaluate(() => Spike.doorAhead()); await e.page.keyboard.press('e'); await e.step(30);
        const after = await e.f.evaluate(() => Spike.doorAhead()); check('K5 E opens the door ahead', !!before && before.state === 'closed' && !!after && after.state === 'open', { before, after });
        const a = (await e.now()).a; await e.page.keyboard.down('ArrowRight'); await e.step(10); await e.page.keyboard.up('ArrowRight'); await e.step(2);
        s = await e.now(); check('K6 an arrow key turns the walker', s.a > a + 0.5 && s.focus === 'IFRAME', { a, s });
        s = await e.climb(top); check('K7 after the stairs back up both name the first level again, with the keyboard in the picture', e.on(s, top) && s.focus === 'IFRAME', s);
        await e.climb('Cellar'); await e.page.keyboard.press('Tab'); await e.step(2);
        s = await e.now(); check('K8 Tab goes to the overview of that level', s.mode === 'over' && e.on(s, 'Cellar'), s);
        await e.page.keyboard.press('Escape'); await e.page.waitForSelector('.view3d', { state: 'detached', timeout: 5000 }).catch(() => {});
        const closed = await e.page.evaluate(() => ({ map: Gridwalk.Editor.level().name, open: !!document.querySelector('.view3d'), focus: document.activeElement.id }));
        check('K9 Esc goes back to the map, on the level where the walker was, with no page error', !closed.open && closed.map === 'Cellar' && closed.focus === 'cv' && !e.errors.length, { closed, errors: e.errors });
        await e.ctx.close();
      }
      { // the level button in the middle of the climb
        const e = await inside();
        await e.toStairs(); await e.page.keyboard.press('e'); await e.step(3);
        const mid = await e.now();
        await e.page.click('#btnLevel'); await e.page.click('#levelPick button[data-i="2"]'); await sleep(300);
        await e.step(40); await sleep(200); const s = await e.now();
        check('K10 a level picked in the middle of the climb is the one that stays, on the map and in the picture', mid.going && e.on(s, 'Attic') && !s.going, { mid, s });
        check('K11 and the keyboard goes where a pick has always put it', s.focus === 'CANVAS#cv', s.focus);
        await e.ctx.close();
      }
      /** E on the stairs and the first frames of the climb, so that the walker is still on the way. */
      const setOff = async (e) => { await e.toStairs(); await e.page.keyboard.press('e'); await e.step(3); };
      /** The rest of the climb, and time for the message about it to reach the editor. */
      const arrive = async (e) => { await e.step(40); await sleep(400); await e.step(2); return e.now(); };
      const follows = (e, name) => e.page.waitForFunction((n) => Gridwalk.Editor.level().name === n, name, { timeout: 5000 }).then(() => true, () => false);
      const widths = (e) => e.page.evaluate(() => Gridwalk.Editor.state.map.levels.map((l) => l.width));
      { // a window that is open when the climb ends (the names it shows and the file it saves are of one level)
        const e = await inside(), top = (await e.now()).walker;
        await setOff(e); const mid = await e.now();
        await e.page.click('#btnFile'); await e.page.click('#btnExport'); await e.page.waitForSelector('#exp-size');
        let s = await arrive(e);
        const open = await e.page.evaluate(() => document.getElementById('exp-size').textContent.replace(/\u00a0/g, ' '));
        check('K16 a window that is open when the climb ends keeps the editor on the level that it names', mid.going && s.walker === 'Cellar' && s.map === top && open.includes(top), { mid, s, open });
        const file = e.page.waitForEvent('download', { timeout: 30000 });
        await e.page.click('.modal .btn.primary');
        const name = (await file).suggestedFilename();
        check('K17 and the picture that it saves is of that level', name.includes(top.toLowerCase().replace(/[^a-z0-9]+/g, '-')) && !/cellar/.test(name), name);
        const then = await follows(e, 'Cellar'); s = await e.now();
        check('K18 when the window closes, the editor goes to the walker\'s level', then && e.on(s, 'Cellar'), s);
        await e.ctx.close();
      }
      for (const [field, typed] of [['prop-level-w', '4'], ['prop-level-name', 'New name typed']]) { // a field that is being typed in when the climb ends
        const e = await inside(), top = (await e.now()).walker;
        await e.page.waitForSelector('#' + field); // in Bird's-eye the panel of a drawing tool shows Levels
        await e.page.evaluate(() => document.querySelector('.view3d iframe').focus()); await sleep(100);
        await setOff(e); const mid = await e.now();
        await e.page.click('#' + field); await e.page.keyboard.press('Control+a'); await e.page.keyboard.type(typed);
        let s = await arrive(e);
        const held = await e.page.evaluate((id) => ({ value: document.getElementById(id).value, focus: document.activeElement.id }), field);
        check('K19 ' + field + ': text typed across the arrival stays, with the keyboard in the field', mid.going && s.walker === 'Cellar' && s.map === top && held.value === typed && held.focus === field, { mid, s, held });
        if (field === 'prop-level-w') {
          await e.page.keyboard.press('Tab'); await sleep(400);
          const w = await widths(e);
          check('K20 Tab out of the field then cuts the level that the width was typed for, and no other', w[0] === 4 && w[1] === 24, w);
        } else {
          await e.page.keyboard.press('Enter'); await sleep(200);
          const names = await e.page.evaluate(() => Gridwalk.Editor.state.map.levels.map((l) => l.name));
          check('K21 Enter then gives the name to the level that it was typed for', names[0] === typed && names[1] === 'Cellar', names);
        }
        await e.page.evaluate(() => document.querySelector('.view3d iframe').focus());
        const then = await follows(e, 'Cellar'); s = await e.now();
        check('K22 ' + field + ': once the keyboard has left the panel, the editor goes to the walker\'s level', then && e.on(s, 'Cellar'), s);
        await e.ctx.close();
      }
      { // the level list, open with the keyboard when the climb ends
        const e = await inside(), top = (await e.now()).walker;
        await setOff(e);
        await e.page.focus('#btnLevel'); await e.page.keyboard.press('Enter'); await e.page.keyboard.press('ArrowDown');
        let s = await arrive(e);
        const inList = () => e.page.evaluate(() => !!document.activeElement.closest('#levelPick'));
        check('K23 an open level list keeps the keyboard when the climb ends', (await inList()) && s.map === top && s.walker === 'Cellar', s);
        await e.page.keyboard.press('Escape'); const then = await follows(e, 'Cellar'); s = await e.now();
        check('K24 Esc closes it, and the editor goes to the walker\'s level', then && e.on(s, 'Cellar'), s);
        await e.ctx.close();
      }
      { // the level that the editor still shows, picked after the walker has arrived elsewhere
        const e = await inside(), top = (await e.now()).walker;
        await setOff(e); await e.page.click('#btnLevel'); await arrive(e);
        await e.page.click('#levelPick button[data-i="0"]'); await sleep(400); await e.step(5);
        const s = await e.now();
        check('K25 a pick of the level that the editor still shows takes the walker there', e.on(s, top), s);
        await e.ctx.close();
      }
      { // a button of the mouse that is still down when the climb ends
        const e = await inside(), top = (await e.now()).walker;
        await setOff(e);
        await e.page.hover('#levelsSection h2'); await e.page.mouse.down();
        let s = await arrive(e);
        check('K27 a press that is not over keeps the map where it is', s.walker === 'Cellar' && s.map === top, s);
        await e.page.mouse.up(); const then = await follows(e, 'Cellar'); s = await e.now();
        check('K28 and the release lets the map go to the walker\'s level', then && e.on(s, 'Cellar'), s);
        await e.ctx.close();
      }
      { // leaving Bird's-eye with a list open: the map shows the level of the walker
        const e = await inside();
        await setOff(e); await e.page.click('#btnLevel'); await arrive(e);
        await e.page.click('#btnView2d'); const then = await follows(e, 'Cellar');
        check('K29 the Map button, pressed while a list is open, shows the walker\'s level', then && (await e.page.locator('.view3d').count()) === 0, await e.page.evaluate(() => Gridwalk.Editor.level().name));
        await e.ctx.close();
      }
      { // a level that the DM changes while the map waits is not taken away again
        const e = await inside();
        await e.page.waitForSelector('#prop-level-name');
        await setOff(e); await e.page.click('#prop-level-name'); await arrive(e);
        await e.page.click('#btnAddLevel'); const added = await e.page.evaluate(() => Gridwalk.Editor.level().name);
        await e.page.evaluate(() => document.querySelector('.view3d iframe').focus()); await sleep(600);
        const s = await e.now();
        check('K30 a level added while the map waits stays on the map', added !== 'Cellar' && s.map === added, { added, s });
        await e.ctx.close();
      }
      { // a pick in the same moment as the arrival: the message about the arrival is already on its way
        const e = await inside();
        await setOff(e);
        for (let i = 0; i < 30 && await e.f.evaluate(() => !!Spike.state.travel && Spike.state.travel.t < 0.9); i++) await e.step(1);
        await e.page.click('#btnLevel');
        const still = await e.page.evaluate(() => { const w = document.querySelector('.view3d iframe').contentWindow, going = !!w.Spike.state.travel; w.__frames(2, 50); const there = !w.Spike.state.travel; document.querySelector('#levelPick button[data-i="2"]').click(); return going && there; });
        await sleep(500); await e.step(5); const s = await e.now();
        check('K26 a level picked in the very moment of arrival is the one that stays, on the map and in the picture', still && e.on(s, 'Attic'), { still, s });
        await e.ctx.close();
      }
      { // who may say which level the walker is on
        const e = await inside(), top = (await e.now()).walker;
        const ids = await e.page.evaluate(() => Gridwalk.Editor.state.map.levels.map((l) => l.id));
        const say = async (from, id) => { await from.evaluate((i) => (window.parent === window ? window : window.parent).postMessage({ type: 'ffs-level', id: i }, location.origin), id); await sleep(300); return e.page.evaluate(() => Gridwalk.Editor.level().name); };
        check('K12 a message from another window than the view\'s own frame changes nothing', (await say(e.page, ids[1])) === top);
        check('K13 nor does a level that no map has, or a number in place of an id', (await say(e.f, 'nope')) === top && (await say(e.f, 1)) === top);
        await e.page.evaluate(() => { Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(0); });
        const added = await e.page.evaluate(() => Gridwalk.Editor.state.map.levels[3].id);
        check('K14 nor a level added after the view opened, which the page was never handed', (await say(e.f, added)) === top);
        check('K15 while a level that the page was handed and the map still has is taken', (await say(e.f, ids[2])) === 'Attic');
        await e.ctx.close();
      }
    });
  } finally {
    await browser.close();
  }
  console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
