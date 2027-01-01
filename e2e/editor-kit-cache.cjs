// Browser check of the 2D kit icon cache in the phase 1 editor: a shaded object draws the same pixels every time, from the cache or not.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, exits non-zero on any failure.
// Chromium only, with a software canvas (--disable-gpu --disable-accelerated-2d-canvas): a GPU canvas may draw the same shape differently
// from one frame to the next, which would hide or fake a cache problem. Firefox and WebKit are skipped.
//
// Render2D.kit.cache.off(true) is the bypass. Before the cache drew every draw through a copy, it meant "draw the object straight onto the map";
// now it means "build a fresh copy for this draw and keep none". Either way it is what one draw of a look gives with no cache in play, so a
// cached draw (the first request of a look, the second and the third) has to match it exactly.
// Creatures (#37) are cached under "cr:" + typeId, which cache.icons() does not list, so a creature pass checks them the same way: each creature, three
// styles, at 13.5 px a cell (where the kit draws without its bands), at 34, and a little under and over the size where its copy passes KIT_BIG.
// renderToCanvas keeps figures sharp (an export), so that pass never meets a figure copied at a smaller scale. Checks 1c and 1d do: they draw Hill giants and the Purple worm on a
// live frame (createCache().present), where a figure over KIT_BIG is copied at a scale k under 1 and blitted up, and compares them with renderToCanvas.
// The last check pans zoomed far in, where the screen holds more looks than the cache keeps: the cache must keep what fits (copies built a
// frame are counted with Render2D.kit.cache.stats().built), and the same pan drawn twice must give the same pixels.
const E2E = require('./browser.cjs');
const path = require('path');
const PAN_MAX = 6; // check 4: the most copies a pan frame after the first may build (the fix builds 2 or 3; main built 9 to 23 a frame after its first)
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
// Issue 183: timings to record in docs/TESTING.md, not to gate on. KIT_TIMINGS=software or KIT_TIMINGS=gpu runs only this; a normal run does not.
// Each figure is the median of the runs, and a 1 px read after each draw makes the browser finish drawing before the clock stops.
async function timings(kind) {
  const browser = await E2E.launch(kind === 'gpu' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : ['--disable-gpu', '--disable-accelerated-2d-canvas']);
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
    const fresh = async () => { await E2E.openEditor(page); await page.click('#new-create'); };
    await fresh();
    console.log('renderer: ' + await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), x = g && g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'no WebGL'; }));
    const rows = await page.evaluate(() => {
      const { Model, Render2D, Generators } = Gridwalk, K = Render2D.kit.cache, W = 2880, H = 1800, out = [];
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: false });
      const scene = (map, L, px, styleId) => ({ map, level: L, pxPerCell: px, originX: 0, originY: 0, dpr: 2, styleId, showGrid: true, showLight: true, below: null, overlay: {} });
      const run = (name, n, setup, fn) => {
        const ms = [];
        for (let i = 0; i < n; i++) { const s = setup(i); c.getImageData(0, 0, 1, 1); const t = performance.now(); fn(s); c.getImageData(0, 0, 1, 1); ms.push(performance.now() - t); }
        ms.sort((a, b) => a - b); out.push(name + ': ' + ms[n >> 1].toFixed(1) + ' ms (' + ms[0].toFixed(1) + ' to ' + ms[n - 1].toFixed(1) + ', ' + n + ' runs)');
      };
      const whole = (name, map, px, style, cold) => run(name + ', ' + style + ', ' + px + ' px', 7, () => { if (cold) K.clear(); return Render2D.createCache(); },
        (cache) => cache.present(c, W, H, scene(map, map.levels[0], px, style), 'all', false));
      const forest = Generators.sample('forest');
      for (const px of [32, 64, 128, 256]) { whole('first forest draw at a zoom', forest, px, 'parchment', true); whole('the same with the object copies kept', forest, px, 'parchment', false); }
      const zoo = Model.makeMap({ settingId: 'forest', width: 44, height: 40 }), L = zoo.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('grass');
      let x = 0, y = 0, tall = 0;
      for (const e of Model.CATALOG.filter((e) => e.creature)) {
        const [w, h] = e.footprint;
        if (x + w > 44) { x = 0; y += tall; tall = 0; }
        L.objects.push(Model.makeObject(e.typeId, x, y)); x += w; tall = Math.max(tall, h);
      }
      L.height = y + tall + 3; L.cells.length = L.height;
      for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) { whole('first draw of every creature type', zoo, 64, style, true); whole('the same with the copies kept', zoo, 64, style, false); }
      for (const [id, px] of [['goblin', 64], ['goblin', 128], ['ancient_red_dragon', 64], ['ancient_red_dragon', 128]]) {
        const [w, h] = Model.CATALOG_BY_ID[id].footprint, o = Model.makeObject(id, 0, L.height - h - (h > 1 ? 0 : 1));
        if (h > 1) { L.height += h; for (let i = 0; i < h; i++) L.cells.push(Array.from({ length: L.width }, () => Model.makeCell('grass'))); o.y = L.height - h; }
        L.objects.push(o);
        const sc = () => Object.assign(scene(zoo, L, px, 'parchment'), { originY: H - L.height * px }), cache = Render2D.createCache();
        K.clear(); cache.present(c, W, H, sc(), 'all', false);
        run('single-creature repaint, ' + id + ', parchment, ' + px + ' px', 9, () => { o.x = o.x ? 0 : 1; }, () => cache.present(c, W, H, sc(), { x0: 0, y0: o.y - 1, x1: w + 1, y1: o.y + h }, false));
        L.objects.pop();
      }
      return out;
    });
    for (const r of rows) console.log('  ' + r);
    // The first frame of a drag, through the editor itself: from the pointer move that takes the creature one square to the end of that frame.
    for (const id of ['purple_worm', 'roc']) {
      const ms = [];
      for (let i = 0; i < 5; i++) {
        await fresh();
        const at = await page.evaluate((id) => {
          const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 16, height: 12 }), L = map.levels[0];
          for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
          L.objects.push(Model.makeObject(id, 3, 3));
          Editor.setMap(map); Editor.setTool('select');
          const s = Editor.state, r = document.getElementById('cv').getBoundingClientRect();
          s.styleId = 'parchment'; s.view.zoom = 64; s.view.ox = 20; s.view.oy = 20; Editor.invalidate();
          return { x: r.left + 20 + 5 * 64, y: r.top + 20 + 5 * 64 };
        }, id);
        await page.waitForTimeout(600);
        await page.mouse.move(at.x, at.y); await page.mouse.down();
        await page.evaluate(() => {
          window.__ms = null; let t = null;
          window.addEventListener('pointermove', () => { if (t !== null) return; t = performance.now(); requestAnimationFrame(() => { document.getElementById('cv').getContext('2d').getImageData(0, 0, 1, 1); window.__ms = performance.now() - t; }); });
        });
        await page.mouse.move(at.x + 64, at.y);
        await page.waitForFunction(() => window.__ms !== null);
        ms.push(await page.evaluate(() => window.__ms));
        await page.mouse.up();
        const moved = await page.evaluate(() => Gridwalk.Editor.level().objects[0].x);
        if (moved !== 4) throw new Error('the drag did not move the ' + id + ': x ' + moved);
      }
      ms.sort((a, b) => a - b);
      console.log('  first drag frame, ' + id + ', parchment, 128 px: ' + ms[2].toFixed(1) + ' ms (' + ms[0].toFixed(1) + ' to ' + ms[4].toFixed(1) + ', 5 runs)');
    }
  } finally { await browser.close(); }
}
(async () => {
  if (!E2E.isChromium) { E2E.skip('the kit icon cache check', 'it needs a software canvas, which only Chromium offers by flag'); return; }
  if (process.env.KIT_TIMINGS) return timings(process.env.KIT_TIMINGS);
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page);
  await page.click('#new-create');

  // 1. Every kit object, five styles, two zooms, four turns: the bypass draw first, then the first, second and third cached draws of a fresh look.
  const r = await page.evaluate(() => {
    const { Model, Render2D } = Gridwalk, cache = Render2D.kit.cache, ids = cache.icons(), bad = [];
    const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    let draws = 0;
    cache.probe(true); // also count copies with ink on their outer pixel ring: the reference shares the copy's margin, so a crop would not show as a difference
    const draw = (style, px, id, rot) => {
      const map = Model.makeMap({ settingId: 'town', width: 9, height: 9 }), L = map.levels[0];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) L.cells[y][x] = Model.makeCell('stone');
      L.objects.push(Model.makeObject(id, 3, 3, rot)); L.lighting.ambient = 0.9;
      const cv = Render2D.renderToCanvas(map, L, px, { styleId: style, showLight: false, labels: false });
      draws++; return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    };
    for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const px of [34, 13.5]) for (const rot of [0, 90, 180, 270]) for (const id of ids) {
      cache.clear(); cache.off(true); const ref = draw(style, px, id, rot); cache.off(false);
      const d = [draw(style, px, id, rot), draw(style, px, id, rot), draw(style, px, id, rot)];
      const miss = d.map((x, k) => same(x, ref) ? '' : String(k + 1)).join('');
      if (miss) bad.push(style + '@' + px + ' r' + rot + ' ' + id + ' draws ' + miss);
    }
    return { n: ids.length, draws, bad, edge: cache.edgeHits() };
  });
  check('all ' + r.n + ' kit objects draw the same pixels from the cache as with it bypassed (5 styles, 2 zooms, 4 turns, 3 draws each; ' + r.draws + ' draws)', r.bad.length === 0, r.bad.slice(0, 8).concat([r.bad.length + ' differ']));

  check('no copy has ink on its outer pixel ring, so the margin crops nothing', r.edge === 0, r.edge + ' copies');

  // 1b. Every creature, drawn from the cache and with it bypassed. A token's disc, ring and badge go straight onto the map; only its figure is cached.
  const c = await page.evaluate(() => {
    const { Model, Render2D } = Gridwalk, cache = Render2D.kit.cache, bad = [], edgeBad = [], KIT_BIG = 160000, list = Model.CATALOG.filter((e) => e.creature);
    const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    let draws = 0, edge = 0, zooms = new Set();
    const draw = (style, px, e, n) => {
      const size = n + 3, map = Model.makeMap({ settingId: 'dungeon', width: size, height: size }), L = map.levels[0];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject(e.typeId, 1, 1); o.w = o.h = n; o.props.label = e.name + ' 7'; o.props.side = 'ally'; L.objects.push(o); L.lighting.ambient = 0.9;
      const cv = Render2D.renderToCanvas(map, L, px, { styleId: style, showLight: false, labels: false });
      draws++; return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    };
    cache.probe(true);
    for (const e of list) {
      for (const n of [e.footprint[0], 4]) { // the footprint it has, and a resize to Gargantuan (the figure then follows the 4 x 4 footprint and cache path)
        const big = (Math.sqrt(KIT_BIG) - 6) / (n - 0.14); // device px a cell at which one copy (the figure's disc, 2 * (n / 2 - 0.07) cells, and 3 px each side) is about KIT_BIG pixels
        const zs = n === e.footprint[0] ? [13.5, 34, Math.round(big * 0.9), Math.round(big * 1.1)] : [Math.round(big * 0.9), Math.round(big * 1.1)];
        for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const px of zs) {
          zooms.add(px);
          cache.clear(); cache.off(true); const ref = draw(style, px, e, n); cache.off(false);
          cache.clear(); const h0 = cache.edgeHits(); const d = [draw(style, px, e, n), draw(style, px, e, n)]; if (cache.edgeHits() > h0) edgeBad.push(e.typeId + ' ' + style + '@' + px + ' ' + n + 'x' + n);
          const miss = d.map((x, k) => same(x, ref) ? '' : String(k + 1)).join('');
          if (miss) bad.push(style + '@' + px + ' ' + n + 'x' + n + ' ' + e.typeId + ' draws ' + miss);
        }
      }
    }
    cache.probe(false);
    return { n: list.length, draws, bad, edgeBad, zooms: [...zooms].sort((a, b) => a - b) };
  });
  check('all ' + c.n + ' creatures draw the same pixels from the cache as with it bypassed: five styles, at 13.5 and 34 px a cell and a little under and over the size where a copy passes KIT_BIG, at their own size and resized to 4 x 4 (' + c.draws + ' draws; zooms ' + c.zooms.join(', ') + ')', c.bad.length === 0, c.bad.slice(0, 8).concat([c.bad.length + ' differ']));
  check('no creature copy has ink on its outer pixel ring', c.edgeBad.length === 0, c.edgeBad.slice(0, 8));

  // 1c. A live frame against the figure drawn sharp. A Hill giant at 3 x 3 and resized to 4 x 4, and the Gargantuan Purple worm at 4 x 4, five styles, at device px a cell where its copy fits
  // (k = 1), where it is copied smaller and blitted up (k from 0.95 down to 0.39, the last a 4 x 4 at 128 css px and dpr 2), and where k would fall
  // under the floor KIT_KMIN, so the figure is drawn straight (400, a little over 128 css px at dpr 3). Measured inside 0.8 of the token's radius: sharpness is the mean
  // absolute luminance step between neighbouring pixels, the measure of the #143 review. With k = 1 or drawn straight, the live figure must be the
  // reference's pixels within 1 level on average. Blitted up, it must keep at least 0.6 of the reference's sharpness (the build measured 0.72 to 0.99 for these zooms; over every zoom and style, live figures keep 0.69 to 0.99)
  // and differ by at most 3 levels on average (it measures up to 2.1), so a figure in the wrong place, or blurred further, fails. Drawn twice with the
  // cache and once with it bypassed, the live frames must match exactly. And where a full-size copy would pass KIT_BIG, the export must keep no copy
  // (its figure is drawn straight), which is what catches an export served a smaller copy.
  const lv = await page.evaluate(() => {
    const { Model, Render2D } = Gridwalk, K = Render2D.kit.cache, out = [];
    const lumOf = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, l = new Float32Array(cv.width * cv.height); for (let i = 0; i < l.length; i++) l[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]; return { l, d, W: cv.width }; };
    const inDisc = (cx, R, fn) => { for (let y = Math.floor(cx - R); y < cx + R; y++) for (let x = Math.floor(cx - R); x < cx + R; x++) if (Math.hypot(x - cx, y - cx) <= R) fn(x, y); };
    const sharp = (L, cx, R) => { let g = 0, k = 0; inDisc(cx, R, (x, y) => { const i = y * L.W + x; g += Math.abs(L.l[i + 1] - L.l[i]) + Math.abs(L.l[i + L.W] - L.l[i]); k++; }); return g / k; };
    const mad = (A, B, cx, R) => { let s = 0, k = 0; inDisc(cx, R, (x, y) => { const i = (y * A.W + x) * 4; s += Math.max(Math.abs(A.d[i] - B.d[i]), Math.abs(A.d[i + 1] - B.d[i + 1]), Math.abs(A.d[i + 2] - B.d[i + 2])); k++; }); return s / k; };
    for (const [id, ns] of [['hill_giant', [3, 4]], ['purple_worm', [4]], ['ancient_red_dragon', [4]]]) for (const n of ns) for (const px of [100, 140, 192, 256, 400]) for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
      const S = n + 2, map = Model.makeMap({ settingId: 'dungeon', width: S, height: S }), L = map.levels[0];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject(id, 1, 1); o.w = o.h = n; o.props.side = 'ally'; L.objects.push(o); L.lighting.ambient = 0.9;
      const m0 = Render2D.STYLES[style].sketch ? px : 0, cx = m0 + (1 + n / 2) * px, R = 0.8 * (n / 2 - 0.07) * px, dpr = px > 256 ? 3 : 2;
      K.clear(); const ref = Render2D.renderToCanvas(map, L, px, { styleId: style, dpr, labels: false, showLight: false }), refPixels = K.stats().pixels;
      const live = () => { const cv = document.createElement('canvas'); cv.width = ref.width; cv.height = ref.height; Render2D.createCache().present(cv.getContext('2d'), cv.width, cv.height, { map, level: L, pxPerCell: px, originX: m0, originY: m0, dpr, styleId: style, showGrid: true, showLight: false, below: null, overlay: {} }, null, false); return lumOf(cv); };
      K.clear(); const a = live(), b = live(); K.off(true); const z = live(); K.off(false);
      let same = 0; for (let i = 0; i < a.d.length; i++) if (a.d[i] !== b.d[i] || a.d[i] !== z.d[i]) same++;
      const A = lumOf(ref), side = Math.ceil((n - 0.14) * px) + 6, k = side * side <= 160000 ? 1 : Math.sqrt(160000 / (side * side)) * 0.97;
      out.push({ id, n, px, style, k: +k.toFixed(2), ratio: +(sharp(a, cx, R) / sharp(A, cx, R)).toFixed(3), mad: +mad(A, a, cx, R).toFixed(2), repeatDiffers: same, refPixels });
    }
    return out;
  });
  const lvBad = (rows) => rows.filter((r) => r.repeatDiffers || (r.k < 1 && r.refPixels !== 0) || ((r.k === 1 || r.k < 0.35) ? (r.mad > 1 || Math.abs(r.ratio - 1) > 0.02) : (r.ratio < 0.6 || r.mad > 3)));
  const hill = lv.filter((r) => r.id === 'hill_giant'), worm = lv.filter((r) => r.id === 'purple_worm'), drag = lv.filter((r) => r.id === 'ancient_red_dragon');
  check('a Hill giant on a live frame matches its sharp export drawing (an export keeps no smaller copy): exact where its copy fits or it is drawn straight, and blitted up keeps at least 0.6 of the sharpness and is within 3 levels on average (3 x 3 and 4 x 4, five styles, 100 to 400 device px a cell; worst ratio ' + Math.min(...hill.map((r) => r.ratio)) + ', worst difference ' + Math.max(...hill.map((r) => r.mad)) + ')', lvBad(hill).length === 0 && hill.length === 50, lvBad(hill).slice(0, 8));
  // 1d. The same gates for the first real Gargantuan creature, the Purple worm (4 x 4), at the same zooms.
  check('a Purple worm on a live frame matches its sharp export drawing under the same gates (4 x 4, five styles, 100 to 400 device px a cell; worst ratio ' + Math.min(...worm.map((r) => r.ratio)) + ', worst difference ' + Math.max(...worm.map((r) => r.mad)) + ')', lvBad(worm).length === 0 && worm.length === 25, lvBad(worm).slice(0, 8));
  // 1e. The same gates for the Ancient red dragon, the largest dragon (Gargantuan, 4 x 4), at the same zooms.
  check('an Ancient red dragon on a live frame matches its sharp export drawing under the same gates (4 x 4, five styles, 100 to 400 device px a cell; worst ratio ' + Math.min(...drag.map((r) => r.ratio)) + ', worst difference ' + Math.max(...drag.map((r) => r.mad)) + ')', lvBad(drag).length === 0 && drag.length === 25, lvBad(drag).slice(0, 8));
  console.log('ancient red dragon, copied smaller and blitted up (sharpness ratio against the export, difference in levels): ' + drag.filter((r) => r.k < 1).map((r) => r.style + '@' + r.px + ' k ' + r.k + ' ratio ' + r.ratio + ' mad ' + r.mad).join('; '));
  console.log('purple worm, copied smaller and blitted up (sharpness ratio against the export, difference in levels): ' + worm.filter((r) => r.k < 1).map((r) => r.style + '@' + r.px + ' k ' + r.k + ' ratio ' + r.ratio + ' mad ' + r.mad).join('; '));

  // 1f. A creature that fits a full-size copy is the same drawing on the map and in an export, so an export keeps no second copy (issue 183).
  const one = await page.evaluate(() => {
    const { Model, Render2D } = Gridwalk, K = Render2D.kit.cache, map = Model.makeMap({ settingId: 'dungeon', width: 8, height: 8 }), L = map.levels[0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = Model.makeCell('stone');
    L.objects.push(Model.makeObject('goblin', 1, 1), Model.makeObject('ogre', 3, 3));
    const out = [];
    for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
      const m = Render2D.STYLES[styleId].sketch ? 40 : 0, cv = document.createElement('canvas'); cv.width = cv.height = 8 * 40 + 2 * m;
      K.clear(); Render2D.createCache().present(cv.getContext('2d'), cv.width, cv.height, { map, level: L, pxPerCell: 40, originX: m, originY: m, dpr: 1, styleId, showGrid: true, showLight: false, below: null, overlay: {} }, 'all', false);
      const live = K.stats(); Render2D.renderToCanvas(map, L, 40, { styleId, showLight: false, labels: false });
      out.push({ styleId, live, exported: K.stats() });
    }
    return out;
  });
  check('an export of a creature that fits at full size leaves one copy of it in the cache (five styles)', one.every((r) => r.live.entries === 2 && r.exported.entries === 2 && r.exported.built === r.live.built), one);

  // 1g. Two looks in one warm cache (issue #185). Check 1 clears the cache for every object, so two objects that shared one entry would pass it.
  // A chair and a chest on the same square, so nothing but the object tells their entries apart: each must come out as it does alone, with no cache.
  const two = await page.evaluate(() => {
    const { Model, Render2D } = Gridwalk, cache = Render2D.kit.cache, bad = [], alike = [];
    const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    const draw = (style, px, id) => {
      const map = Model.makeMap({ settingId: 'town', width: 9, height: 9 }), L = map.levels[0];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) L.cells[y][x] = Model.makeCell('stone');
      L.objects.push(Model.makeObject(id, 3, 3, 0)); L.lighting.ambient = 0.9;
      const cv = Render2D.renderToCanvas(map, L, px, { styleId: style, showLight: false, labels: false });
      return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    };
    for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const px of [34, 13.5]) {
      cache.clear(); cache.off(true); const alone = { chair: draw(style, px, 'chair'), chest: draw(style, px, 'chest') }; cache.off(false);
      if (same(alone.chair, alone.chest)) alike.push(style + '@' + px);
      cache.clear(); // one cache for the four draws that follow
      ['chair', 'chest', 'chair', 'chest'].forEach((id, k) => { if (!same(draw(style, px, id), alone[id])) bad.push(style + '@' + px + ' ' + id + ' draw ' + (k + 1)); });
    }
    return { bad, alike };
  });
  check('a chair and a chest drawn into one warm cache each look as they do with no cache (5 styles, 2 zooms)', two.bad.length === 0 && two.alike.length === 0, two);

  // 2. Whole sample maps: drawn three times in a row on one page, the pixels repeat.
  const m = await page.evaluate(() => {
    const { Generators, Render2D } = Gridwalk, bad = [];
    let n = 0;
    for (const s of Generators.SAMPLES) {
      const map = Generators.sample(s.id);
      map.levels.forEach((L, i) => {
        for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const px of [32, 12]) {
          const d = [0, 1, 2].map(() => { const cv = Render2D.renderToCanvas(map, L, px, { styleId: style }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; });
          let diff = 0; for (let k = 0; k < d[0].length; k++) if (d[0][k] !== d[1][k] || d[1][k] !== d[2][k]) diff++;
          n++; if (diff) bad.push(s.id + ' L' + (i + 1) + ' ' + style + '@' + px + ': ' + diff + ' values');
        }
      });
    }
    return { n, bad };
  });
  check('every sample level draws the same pixels three times in a row (' + m.n + ' maps)', m.bad.length === 0, m.bad.slice(0, 8).concat([m.bad.length + ' differ']));

  // 3. The caps hold after all that.
  const st = await page.evaluate(() => Gridwalk.Render2D.kit.cache.stats());
  check('the cache stays within 600 entries and 12,000,000 pixels', st.entries <= 600 && st.pixels <= 12e6, st);
  console.log('cache after the sample maps: ' + JSON.stringify(st));

  // 4. Zoomed far in, a pan whose screen holds more looks than the cache keeps: forest sample level 1 in Parchment, 256 device px a cell,
  // a 2880x1800 canvas at device pixel ratio 2 (the view is redrawn every frame). The cache must keep what fits instead of emptying itself
  // and building every look again each frame, and the same pan drawn a second time must give the same pixels.
  const p = await page.evaluate(() => {
    const { Generators, Render2D } = Gridwalk, K = Render2D.kit.cache, map = Generators.sample('forest'), L = map.levels[0];
    const cv = document.createElement('canvas'); cv.width = 2880; cv.height = 1800; const c = cv.getContext('2d');
    const hash = () => { const d = new Uint32Array(c.getImageData(0, 0, 2880, 1800).data.buffer); let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0; return h; };
    K.clear(); const built = [], hs = [[], []];
    for (const pass of [0, 1]) {
      const cache = Render2D.createCache();
      for (let f = 0; f < 12; f++) {
        const b0 = K.stats().built;
        cache.present(c, 2880, 1800, { map, level: L, pxPerCell: 256, originX: -256 * 6 - f * 41, originY: -256 * 8 - f * 23, dpr: 2, styleId: 'parchment', showGrid: true, showLight: true, below: null, overlay: {} }, null, false);
        if (pass === 0) built.push(K.stats().built - b0);
        hs[pass].push(hash());
      }
    }
    return { built, differ: hs[0].filter((h, i) => h !== hs[1][i]).length, stats: K.stats() };
  });
  const later = p.built.slice(1);
  check('a pan zoomed far in builds at most ' + PAN_MAX + ' copies a frame after the first (forest, Parchment, 256 px a cell)', Math.max(...later) <= PAN_MAX, p.built);
  check('the same pan drawn twice gives the same pixels in all 12 frames', p.differ === 0, p.differ + ' frames differ');
  console.log('copies built per pan frame: ' + p.built.join(' ') + '; cache after: ' + JSON.stringify(p.stats));

  // 5. Eviction (issue 183), on two maps drawn in Parchment screen by screen on a 2880 x 1800 canvas. At every screen the cache is within its two caps and
  // the screen has the pixels of a draw with no cache. 5a: every creature type in a forest at maximum zoom (256 device px a cell at dpr 2): drawing a screen
  // again must build no copy. 5b: a different object or turn on every square at 256 and 280 device px a cell, more looks than the cache holds, so old ones
  // must be dropped. One such screen can need more than the 12-million-pixel cap, and then drawing it again does build copies: the count is printed, not asserted.
  const sweep = (kind, px, dpr) => page.evaluate(([kind, px, dpr]) => {
    const { Model, Render2D } = Gridwalk, K = Render2D.kit.cache, W = 2880, H = 1800, cols = Math.floor(W / px), rows = Math.floor(H / px);
    const creatures = Model.CATALOG.filter((e) => e.creature), icons = K.icons().filter((id) => { const e = Model.CATALOG_BY_ID[id]; return e && e.footprint[0] === 1 && e.footprint[1] === 1; });
    const map = Model.makeMap({ settingId: 'forest', width: 30, height: kind === 'creatures' ? 200 : 18 }), L = map.levels[0];
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('grass');
    if (kind === 'creatures') { // in shelves, each at its own footprint, no wider than one screen
      let x = 0, y = 0, tall = 0;
      for (const e of creatures) {
        const [w, h] = e.footprint;
        if (x + w > cols) { x = 0; y += tall; tall = 0; }
        L.objects.push(Model.makeObject(e.typeId, x, y)); x += w; tall = Math.max(tall, h);
      }
      L.height = y + tall; L.cells.length = L.height;
    } else {
      L.width = Math.ceil(icons.length * 4 / L.height);
      for (const row of L.cells) row.length = L.width;
      for (let i = 0; i < icons.length * 4; i++) L.objects.push(Model.makeObject(icons[i % icons.length], i % L.width, Math.floor(i / L.width), 90 * Math.floor(i / icons.length)));
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    const draw = (x, y) => { // a new level cache each time, so the level is drawn again and asks the kit cache for every look on screen
      Render2D.createCache().present(c, W, H, { map, level: L, pxPerCell: px, originX: -x * px, originY: -y * px, dpr, styleId: 'parchment', showGrid: true, showLight: false, below: null, overlay: {} }, null, false);
      const d = new Uint32Array(c.getImageData(0, 0, W, H).data.buffer); let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0; return h;
    };
    const out = { screens: 0, objects: L.objects.length, shown: new Set(), most: { entries: 0, pixels: 0 }, rebuilt: [], third: [], stuck: [], wrong: [], built: 0, kept: 0 };
    let bare = 0; // copies built by the no-cache reference draws, which stats().built counts too
    K.clear();
    for (let y = 0; y < L.height; y += rows) for (let x = 0; x < (kind === 'creatures' ? 1 : L.width); x += cols) {
      const had = K.stats().built, first = draw(x, y), st = K.stats(); if (!out.start) out.start = st; const again = draw(x, y), rebuilt = K.stats().built - st.built;
      out.screens++;
      out.most = { entries: Math.max(out.most.entries, K.stats().entries), pixels: Math.max(out.most.pixels, K.stats().pixels) };
      if (rebuilt) out.rebuilt.push('screen ' + x + ',' + y + ': ' + rebuilt);
      if (rebuilt && rebuilt >= st.built - had) out.stuck.push('screen ' + x + ',' + y); // nothing of this screen was kept: no old look made way
      const before = K.stats().built; if (draw(x, y) !== again) out.wrong.push('third draw ' + x + ',' + y);
      const third = K.stats().built - before; if (third) out.third.push('screen ' + x + ',' + y + ': ' + third);
      out.built = K.stats().built - bare; out.kept = K.stats().entries;
      const was = K.stats().built; K.off(true); const plain = draw(x, y); K.off(false); bare += K.stats().built - was;
      if (first !== plain || again !== plain) out.wrong.push('screen ' + x + ',' + y);
      for (const o of L.objects) if (o.x < x + cols && o.x + o.w > x && o.y < y + rows && o.y + o.h > y) out.shown.add(kind === 'creatures' ? o.typeId : o.id);
    }
    out.shown = out.shown.size; out.creatures = creatures.length;
    return out;
  }, [kind, px, dpr]);
  const sweptOk = (r) => r.most.entries <= 600 && r.most.pixels <= 12e6 && r.wrong.length === 0;
  const seen = (r) => r.screens + ' screens, ' + r.built + ' copies built in three draws of each, at most ' + r.most.entries + ' kept and ' + r.most.pixels + ' pixels';
  const forest = await sweep('creatures', 256, 2);
  check('every creature type at maximum forest zoom: within the caps, nothing on screen built twice, pixels as with no cache (' + forest.shown + ' of ' + forest.creatures + ' types; ' + seen(forest) + ')', sweptOk(forest) && forest.rebuilt.length === 0 && forest.third.length === 0 && forest.shown === forest.creatures, forest);
  for (const [px, dpr] of [[256, 2], [280, 2.5]]) {
    const many = await sweep('looks', px, dpr);
    check('a different look on every square at ' + px + ' device px: the cache drops old looks to stay within its caps and the pixels stay as with no cache (' + many.shown + ' of ' + many.objects + ' looks; ' + seen(many) + ')', sweptOk(many) && many.shown === many.objects && many.built > many.kept && many.stuck.length === 0, many);
    console.log('  at ' + px + ' px the first screen built ' + many.start.built + ' copies and kept ' + many.start.entries + '; copies built again: by a second draw of a screen, ' + (many.rebuilt.join('; ') || 'none') + '; by a third, ' + (many.third.join('; ') || 'none'));
  }

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all kit cache checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
