// Browser check of the 2D kit icon cache in the phase 1 editor: a shaded object draws the same pixels every time, from the cache or not.
// Run `npm run build-legacy` first (npm run e2e does). Prints PASS/FAIL lines, exits non-zero on any failure.
// Chromium only, with a software canvas (--disable-gpu --disable-accelerated-2d-canvas): a GPU canvas may draw the same shape differently
// from one frame to the next, which would hide or fake a cache problem. Firefox and WebKit are skipped.
//
// Render2D.kit.cache.off(true) is the bypass. Before the cache drew every draw through a copy, it meant "draw the object straight onto the map";
// now it means "build a fresh copy for this draw and keep none". Either way it is what one draw of a look gives with no cache in play, so a
// cached draw (the first request of a look, the second and the third) has to match it exactly.
// The last check pans zoomed far in, where the screen holds more looks than the cache keeps: the cache must keep what fits (copies built a
// frame are counted with Render2D.kit.cache.stats().built), and the same pan drawn twice must give the same pixels.
const E2E = require('./browser.cjs');
const path = require('path');
const PAN_MAX = 6; // check 4: the most copies a pan frame after the first may build (the fix builds 2 or 3; main built 9 to 23 a frame after its first)
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  if (!E2E.isChromium) { E2E.skip('the kit icon cache check', 'it needs a software canvas, which only Chromium offers by flag'); return; }
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  await page.click('#new-create');

  // 1. Every kit object, three styles, two zooms, four turns: the bypass draw first, then the first, second and third cached draws of a fresh look.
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
    for (const style of ['tactical', 'parchment', 'painted']) for (const px of [34, 13.5]) for (const rot of [0, 90, 180, 270]) for (const id of ids) {
      cache.clear(); cache.off(true); const ref = draw(style, px, id, rot); cache.off(false);
      const d = [draw(style, px, id, rot), draw(style, px, id, rot), draw(style, px, id, rot)];
      const miss = d.map((x, k) => same(x, ref) ? '' : String(k + 1)).join('');
      if (miss) bad.push(style + '@' + px + ' r' + rot + ' ' + id + ' draws ' + miss);
    }
    return { n: ids.length, draws, bad, edge: cache.edgeHits() };
  });
  check('all ' + r.n + ' kit objects draw the same pixels from the cache as with it bypassed (3 styles, 2 zooms, 4 turns, 3 draws each; ' + r.draws + ' draws)', r.bad.length === 0, r.bad.slice(0, 8).concat([r.bad.length + ' differ']));

  check('no copy has ink on its outer pixel ring, so the margin crops nothing', r.edge === 0, r.edge + ' copies');

  // 2. Whole sample maps: drawn three times in a row on one page, the pixels repeat.
  const m = await page.evaluate(() => {
    const { Generators, Render2D } = Gridwalk, bad = [];
    let n = 0;
    for (const s of Generators.SAMPLES) {
      const map = Generators.sample(s.id);
      map.levels.forEach((L, i) => {
        for (const style of ['tactical', 'parchment', 'painted']) for (const px of [32, 12]) {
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

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all kit cache checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
