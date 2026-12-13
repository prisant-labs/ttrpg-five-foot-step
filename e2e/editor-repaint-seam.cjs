// Browser check of the 2D partial repaint in the phase 1 editor: after an edit, the map the editor keeps has no seam where the repaint ended (issue 127).
// Run `npm run build-legacy` first (npm run e2e does). Prints PASS/FAIL lines, exits non-zero on any failure.
// Chromium only, with a software canvas (--disable-gpu --disable-accelerated-2d-canvas), as e2e/editor-kit-cache.cjs: a GPU canvas may draw the
// same shape differently from one frame to the next, which would fake a repaint problem. Firefox and WebKit are skipped.
//
// The editor keeps the level drawn on an offscreen canvas and, after an edit, repaints only a rectangle around it (Render2D.createCache().present
// with a dirty cell rectangle, padded by LIGHT_REACH inside). The repaint cannot match a whole-level draw pixel for pixel, and no repaint can: the
// browser rasterises the same stroke with a different anti-aliasing method depending on the rest of the path it is drawn with (measured on a plain
// test of 400 inked segments: the 67 segments around a window, drawn with no clip at all, differ from the whole drawing by 122 values up to 51 deep
// inside the window; with a rectangle clip, 336 values). So a repaint leaves scattered pixels that differ faintly from a fresh draw. What a DM
// sees as a defect is a line: the repaint's edge cuts off something a neighbouring cell draws across it (the grid line two cells share, the hair of
// floor a neighbour overlaps), and a whole column or row of pixels then differs, by a lot (issue 127: 608 pixels in one column, up to 54 grey levels).
// So this check compares the kept map to a fresh draw and measures, over every row and column, the longest unbroken run of pixels that differ
// by RUN_LEVEL grey levels or more. Measured over the 840 edits below: main 736 (Tactical, 32 px), 243 (Tactical, 13.5), 161 and 40 (Parchment),
// 573 and 239 (Painted); this fix 2, 2, 15, 6, 0 and 0. A seam that differs by less than RUN_LEVEL levels is not seen, and none was found.
// For every sample map, every level, Tactical, Parchment and Painted, at 32 and 13.5 pixels a cell, it makes edits the way the editor does (moves
// an object, paints a floor, each with the dirty rectangle the editor marks), each from a freshly drawn level, starting with the objects and cells
// nearest the top left, where a repaint rectangle's edge falls on the level's own edge.
const E2E = require('./browser.cjs');
const path = require('path');
const SEAM_MAX = 16; // pixels: the issue repro's edge column may keep a stray pixel or two of scatter (1 after the fix); the seam was 608
const RUN_LEVEL = 16; // grey levels: a pixel counts as differing at this much or more in any channel
const RUN_MAX = 28; // pixels: the longest run of such pixels allowed along a row or column (the scatter after the fix: 15; the seam on main: 40 to 736)
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  if (!E2E.isChromium) { E2E.skip('the repaint seam check', 'it needs a software canvas, which only Chromium offers by flag'); return; }
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  await page.click('#new-create');

  const r = await page.evaluate(([RUN_MAX, RUN_LEVEL]) => {
    const { Model, Render2D, Generators } = Gridwalk, ORIGIN = 50, bad = []; // the level sits at a whole-pixel offset inside the view
    let edits = 0, exact = 0, longest = { run: 0, what: '' }, differing = 0;
    const data = (cv, W, H) => cv.getContext('2d').getImageData(0, 0, W, H).data;
    // Longest unbroken run of differing pixels along a row or a column, and the number of differing pixels.
    const runs = (a, b, W, H, level) => {
      const diff = new Uint8Array(W * H); let n = 0, any = 0;
      for (let i = 0; i < W * H; i++) {
        const m = Math.max(Math.abs(a[i * 4] - b[i * 4]), Math.abs(a[i * 4 + 1] - b[i * 4 + 1]), Math.abs(a[i * 4 + 2] - b[i * 4 + 2]), Math.abs(a[i * 4 + 3] - b[i * 4 + 3]));
        if (m) any++;
        if (m >= level) { diff[i] = 1; n++; }
      }
      let run = 0, at = '';
      if (n) {
        for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) { if (diff[y * W + x]) { if (++c > run) { run = c; at = 'row ' + y; } } else c = 0; } }
        for (let x = 0; x < W; x++) { let c = 0; for (let y = 0; y < H; y++) { if (diff[y * W + x]) { if (++c > run) { run = c; at = 'col ' + x; } } else c = 0; } }
      }
      return { n, any, run, at, diff };
    };
    const kept = (map, L, li, style, z, edit) => { // draws the level, makes the edit, repaints; returns the kept pixels and a fresh draw of the edited level
      const W = Math.ceil(L.width * z) + 2 * ORIGIN, H = Math.ceil(L.height * z) + 2 * ORIGIN;
      const scene = { map, level: L, pxPerCell: z, originX: ORIGIN, originY: ORIGIN, dpr: 1, styleId: style, showGrid: true, showLight: true, below: li > 0 ? map.levels[li - 1] : null, overlay: {} };
      const mk = () => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; };
      const k = mk(), cache = Render2D.createCache(); cache.present(k.getContext('2d'), W, H, scene, 'all', false);
      const done = edit(); cache.present(k.getContext('2d'), W, H, scene, done.dirty, false);
      const f = mk(); Render2D.createCache().present(f.getContext('2d'), W, H, scene, 'all', false);
      done.undo();
      return { a: data(k, W, H), b: data(f, W, H), W, H, dirty: done.dirty };
    };
    for (const s of Generators.SAMPLES) {
      const map = Generators.sample(s.id);
      map.levels.forEach((L, li) => {
        const objs = L.objects.slice().sort((p, q) => (p.x + p.y) - (q.x + q.y));
        const floors = []; for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) floors.push([x, y]);
        const plan = [];
        // objects: the one nearest the top left, one in the middle, one nearest the bottom right; each moves a cell, as the editor marks it (before and after, one cell around)
        for (const o of objs.length ? [objs[0], objs[objs.length >> 1], objs[objs.length - 1]] : []) plan.push(['move ' + o.typeId, () => {
          const [w, h] = Model.effSize(o), ox = o.x, nx = ox + w + 1 <= L.width ? ox + 1 : ox - 1; o.x = nx;
          return { dirty: { x0: Math.min(ox, nx) - 1, y0: o.y - 1, x1: Math.max(ox, nx) + w, y1: o.y + h }, undo: () => { o.x = ox; } };
        }]);
        // a floor cell: the first one in reading order and the one nearest the middle, painted another floor
        for (const [x, y] of floors.length ? [floors[0], floors[floors.length >> 1]] : []) plan.push(['paint ' + x + ',' + y, () => {
          const prev = L.cells[y][x]; L.cells[y][x] = Model.makeCell(prev.terrainId === 'water' ? 'stone' : 'water');
          return { dirty: { x0: x, y0: y, x1: x, y1: y }, undo: () => { L.cells[y][x] = prev; } };
        }]);
        for (const style of ['tactical', 'parchment', 'painted']) for (const z of [32, 13.5]) for (const [what, edit] of plan) {
          const c = kept(map, L, li, style, z, edit), d = runs(c.a, c.b, c.W, c.H, RUN_LEVEL);
          differing += d.any; if (!d.any) exact++; edits++;
          const label = s.id + ' L' + (li + 1) + ' ' + style + '@' + z + ' ' + what;
          if (d.run > longest.run) longest = { run: d.run, what: label + ' (' + d.at + ')' };
          if (d.run > RUN_MAX) bad.push(label + ': a run of ' + d.run + ' pixels at ' + d.at);
        }
      });
    }
    // The repro from the issue: village level 2, Tactical, 32 pixels a cell, move the counter one cell. The column at the repaint's left edge must match.
    const village = Generators.sample('village'), V = village.levels[1], counter = V.objects.find((o) => o.typeId === 'counter');
    let seam = null;
    if (counter) {
      const ox = counter.x, nx = ox + 1, z = 32, [cw, ch] = Model.effSize(counter), c = kept(village, V, 1, 'tactical', z, () => { counter.x = nx; return { dirty: { x0: Math.min(ox, nx) - 1, y0: counter.y - 1, x1: Math.max(ox, nx) + cw, y1: counter.y + ch }, undo: () => { counter.x = ox; } }; });
      const col = ORIGIN - z + Math.floor(z + (c.dirty.x0 - 13) * z), d = runs(c.a, c.b, c.W, c.H, 1);
      let n = 0; for (let y = 0; y < c.H; y++) if (d.diff[y * c.W + col]) n++;
      seam = { col, n };
    }
    return { edits, exact, longest, differing, bad, seam };
  }, [RUN_MAX, RUN_LEVEL]);
  check('no repaint leaves a line: the longest run of pixels differing by ' + RUN_LEVEL + ' levels or more is at most ' + RUN_MAX + ' in every sample map, three styles, two zooms (' + r.edits + ' edits; longest ' + r.longest.run + ', ' + r.longest.what + ')', r.bad.length === 0, r.bad.slice(0, 8).concat([r.bad.length + ' over']));
  check('the issue repro (village level 2, Tactical, 32 px a cell, move the counter): the column at the repaint\'s left edge differs from a fresh draw in at most ' + SEAM_MAX + ' pixels', r.seam && r.seam.n <= SEAM_MAX, r.seam);
  console.log(r.exact + ' of ' + r.edits + ' edits match a fresh draw exactly; the other edits leave ' + r.differing + ' pixels differing at all, as scatter (not asserted)');
  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all repaint seam checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
