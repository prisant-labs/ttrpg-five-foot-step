// Browser check of the 2D partial repaint in the phase 1 editor: after an edit, the map the editor keeps has no seam where the repaint ended (issue 127).
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, exits non-zero on any failure. REPAINT_SEAM_HTML points it at another built editor file (default: the Vite build).
// Chromium only, with a software canvas (--disable-gpu --disable-accelerated-2d-canvas), as e2e/editor-kit-cache.cjs: a GPU canvas may draw the
// same shape differently from one frame to the next, which would fake a repaint problem. Firefox and WebKit are skipped.
//
// The editor keeps the level drawn on an offscreen canvas and, after an edit, repaints only a rectangle around it (Render2D.createCache().present
// with a dirty cell rectangle, padded by LIGHT_REACH inside), under a clip of that rectangle. No clipped repaint matches a whole-level draw pixel for
// pixel: the browser draws a stroke that crosses the clip a shade differently from the same stroke unclipped, along its whole length inside the
// clip (one straight 1.6 px stroke: 1,630 pixels up to 43 grey levels apart; the same stroke under a clip that contains it, or a filled rectangle: 0).
// Measured on the sample maps: a repaint with no edit at all differs from a fresh draw, and so does a repaint that issues every draw call of the whole
// level under the clip, by as much as the real repaint (680 of the 840 edits of the sample maps, up to 57 levels, in Parchment on the level frame and the wall
// ink). A larger margin of redrawn cells does not change it (1, 2, 4 and 13 cells: the same 975 pixels at 16 levels or more).
// What a DM sees as a defect is a line: the repaint's edge cuts off something a neighbouring cell draws across it (the grid line two cells share,
// the hair of floor a neighbour overlaps), and a whole column or row of pixels then differs, by a lot (issue 127: 608 pixels in one column).
// So this check compares the kept map to a fresh draw and measures, over every row and column, the longest unbroken run of pixels that differ
// by RUN_LEVEL grey levels or more, and allows at most RUN_MAX for each style and zoom. Measured over the 840 edits of the sample maps on a software canvas
// (Chromium 2026-12, Windows): main 736, 243, 161, 40, 573 and 239 (Tactical, Parchment, Painted at 32 and 13.5 px); this fix 0, 2, 15, 6, 0 and 0.
// RUN_MAX is twice the fix's run, and at least 8 pixels. With the creature level (30 more edits: 870 in all) the longest runs are 4, 3, 15, 5, 4 and 3 in the same order,
// and the creature level sets the longest in four of the six categories.
// Tolerance kept for issue 182, measured on 2026-12-23 (software canvas, Chromium, Windows) over 417 edits of more kinds (walls, doors, erased and filled cells,
// deleted objects) at 13.5, 21.7, 32 and 64 px a cell, and at 47.3 with dpr 2. The longest runs are in Parchment: 27 px at 64 px a cell and 21 at 47.3, up to 97
// levels. The two looked at (64 px) were on the level frame's ink lines, along one half-covered edge of a dark line, and read as the same line. Tactical, Painted and
// Print stayed at 4 px or less in those edits. A repaint edge that cuts a big creature's token gives longer runs: with one Hill giant (1 x 1 to 6 x 6) and one painted floor square,
// at 32, 47.3 and 64 px a cell, up to 8 px in Tactical and Painted, 13 in Print and 11 in Parchment. Outside the repainted rectangle a whole-level draw itself changes a little after an edit: in Tactical, Painted, Print and Inkwash by 2 levels at
// most, and in Parchment by up to 94 levels, in runs of 7 px or less of 16 levels or more. The cause was not traced. Repeated draws of one sheet differ by up to
// 3 levels on a GPU canvas (RTX 3070 Ti) and not at all in software.
// Creatures (#37) are drawn by the same repaint: the ring stroke and the cached figure of a token that straddles the edge of a repaint rectangle. The samples hold no
// creature (the generators never place one), so one more map is built here: a room with tokens of every size standing close together, mixed sides, numbered. It runs
// under the same RUN_MAX limits.
// For every sample map, every level, Tactical, Parchment, Painted, Print and Inkwash, at 32 and 13.5 pixels a cell, it makes edits the way the editor does (moves
// an object, paints a floor, each with the dirty rectangle the editor marks), each from a freshly drawn level, starting with the objects and cells
// nearest the top left, where a repaint rectangle's edge falls on the level's own edge.
// In Painted the floor types are filled in order of first appearance and overlap by a hair, so a paint that changes the order of the types a level
// already has redraws the whole level; that repaint must match a fresh draw exactly.
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
const SEAM_MAX = 16; // pixels: the issue repro's edge column may keep a stray pixel or two of scatter (1 after the fix); the seam was 608
const RUN_LEVEL = 16; // grey levels: a pixel counts as differing at this much or more in any channel
// pixels: the longest run of such pixels allowed along a row or column, per style and zoom (the fix: 0, 2, 15, 6, 0, 0; main: 736, 243, 161, 40, 573, 239)
const RUN_MAX = { 'tactical@32': 8, 'tactical@13.5': 8, 'parchment@32': 30, 'parchment@13.5': 12, 'painted@32': 8, 'painted@13.5': 8, 'print@32': 8, 'print@13.5': 8, 'inkwash@32': 8, 'inkwash@13.5': 8 };
// Issue 182: numbers to record in docs/TESTING.md, not to gate on. SEAM_MEASURE=1 runs only this; a normal run does not.
async function measurements(browser, scan) {
  const lit = await scan({}), dark = await scan({ noLight: true });
  for (const [name, r] of [['light on', lit], ['light off', dark]]) for (const [style, o] of Object.entries(r.outside))
    console.log('outside the repainted rectangle, ' + name + ', ' + style + ': ' + o.with + ' of ' + o.edits + ' edits (' + o.paintsWith + ' of them paints), at most ' + o.pixels + ' px, ' + o.level + ' levels, longest run ' + o.run + (o.worst ? ', worst ' + o.worst : ''));
  const { picture, ...streak } = lit.painted;
  console.log('longest Painted run: ' + JSON.stringify(streak));
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  if (picture) fs.writeFileSync(path.join(out, 'x-seam-painted-streak.png'), Buffer.from(picture.split(',')[1], 'base64'));
  await browser.close();
  // Repeated draws of one sheet with no edit, on a software and on a GPU canvas: does a canvas differ from itself?
  for (const [kind, args] of [['software', ['--disable-gpu', '--disable-accelerated-2d-canvas']], ['gpu', ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']]]) {
    const b = await E2E.launch(args);
    try {
      const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await E2E.openEditor(page);
      const got = await page.evaluate(() => {
        const { Model, Render2D } = Gridwalk, K = Render2D.kit.cache, map = Model.makeMap({ settingId: 'dungeon', width: 24, height: 16 }), L = map.levels[0];
        for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) L.cells[y][x] = Model.makeCell(x > 15 ? 'water' : 'stone');
        const put = (id, x, y, rot, w, h) => { const o = Model.makeObject(id, x, y, rot); if (w) { o.w = w; o.h = h; } L.objects.push(o); };
        put('table', 1, 1, 90); put('bed', 4, 1, 270); put('bookshelf', 7, 1, 90); put('barrel', 9, 1, 270); put('rug', 11, 1, 90, 6, 8);
        put('hill_giant', 1, 5, 0); put('stone_giant', 5, 5, 0); put('ancient_red_dragon', 1, 10, 0, 6, 6); put('goblin', 10, 11, 0);
        const gl = document.createElement('canvas').getContext('webgl'), x = gl && gl.getExtension('WEBGL_debug_renderer_info'), rows = [];
        for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const z of [32, 64]) {
          let first = null, level = 0, pixels = 0, draws = 0;
          for (let n = 0; n < 10; n++) {
            const cv = document.createElement('canvas'); cv.width = 24 * z + 100; cv.height = 16 * z + 100; const c = cv.getContext('2d', { willReadFrequently: false });
            K.clear(); Render2D.createCache().present(c, cv.width, cv.height, { map, level: L, pxPerCell: z, originX: 50, originY: 50, dpr: 1, styleId, showGrid: true, showLight: true, below: null, overlay: {} }, 'all', false);
            const d = c.getImageData(0, 0, cv.width, cv.height).data; draws++;
            if (!first) { first = d; continue; }
            let differ = 0; for (let i = 0; i < d.length; i += 4) { const m = Math.max(Math.abs(d[i] - first[i]), Math.abs(d[i + 1] - first[i + 1]), Math.abs(d[i + 2] - first[i + 2])); if (m) { differ++; level = Math.max(level, m); } }
            pixels = Math.max(pixels, differ);
          }
          rows.push(styleId + ' ' + z + ' px: ' + pixels + ' px, ' + level + ' levels (' + draws + ' draws)');
        }
        return { renderer: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'no WebGL', rows };
      });
      console.log('repeated draws, ' + kind + ' (' + got.renderer + '): ' + got.rows.join('; '));
    } finally { await b.close(); }
  }
}
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  if (!E2E.isChromium) { E2E.skip('the repaint seam check', 'it needs a software canvas, which only Chromium offers by flag'); return; }
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page, { editor: process.env.REPAINT_SEAM_HTML }); // the server serves the named build at /
  await page.click('#new-create');

  const scan = (measure) => page.evaluate(([RUN_MAX, RUN_LEVEL, measure]) => {
    const { Model, Render2D, Generators } = Gridwalk, ORIGIN = 50, bad = []; // the level sits at a whole-pixel offset inside the view
    let edits = 0, exact = 0, differing = 0, orderEdits = 0;
    const longest = {}, orderBad = [];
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
      const scene = { map, level: L, pxPerCell: z, originX: ORIGIN, originY: ORIGIN, dpr: 1, styleId: style, showGrid: true, showLight: !(measure && measure.noLight), below: li > 0 ? map.levels[li - 1] : null, overlay: {} };
      const mk = () => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; };
      const k = mk(), cache = Render2D.createCache(); cache.present(k.getContext('2d'), W, H, scene, 'all', false);
      const done = edit(); cache.present(k.getContext('2d'), W, H, scene, done.dirty, false);
      const f = mk(); Render2D.createCache().present(f.getContext('2d'), W, H, scene, 'all', false);
      done.undo();
      return { a: data(k, W, H), b: data(f, W, H), W, H, dirty: done.dirty };
    };
    // For SEAM_MEASURE (issue 182): what differs outside the repainted rectangle, per style, and a picture of the longest Painted run.
    const outside = {}; let painted = { run: 0 };
    const note = (style, what, z, c, d, label) => {
      const o = outside[style] || (outside[style] = { edits: 0, with: 0, paintsWith: 0, level: 0, run: 0, pixels: 0, worst: '' });
      const x0 = Math.floor(ORIGIN + (c.dirty.x0 - 13) * z), y0 = Math.floor(ORIGIN + (c.dirty.y0 - 13) * z); // present() repaints the dirty cells and 13 cells around them
      const x1 = x0 + Math.ceil((c.dirty.x1 - c.dirty.x0 + 27) * z), y1 = y0 + Math.ceil((c.dirty.y1 - c.dirty.y0 + 27) * z);
      const a = c.a.slice(), b = c.b.slice(); let n = 0, top = 0;
      for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
        const i = (y * c.W + x) * 4;
        if (x >= x0 && x < x1 && y >= y0 && y < y1) { for (let k = 0; k < 4; k++) a[i + k] = b[i + k]; continue; }
        const m = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
        if (m) { n++; top = Math.max(top, m); }
      }
      o.edits++;
      if (n) {
        o.with++; if (what.startsWith('paint')) o.paintsWith++;
        o.run = Math.max(o.run, runs(a, b, c.W, c.H, RUN_LEVEL).run); o.pixels = Math.max(o.pixels, n);
        if (top > o.level) { o.level = top; o.worst = label; }
      }
      if (style === 'painted' && d.run > painted.run) {
        const [kind, at] = d.at.split(' '), i = d.diff.findIndex((v, i) => v && (kind === 'row' ? Math.floor(i / c.W) : i % c.W) === Number(at));
        const cx = i % c.W, cy = Math.floor(i / c.W), crop = (px) => { const cv = document.createElement('canvas'); cv.width = c.W; cv.height = c.H; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), c.W, c.H), 0, 0); return cv; };
        const sheet = document.createElement('canvas'); sheet.width = 2 * 320 + 16; sheet.height = 320; const g = sheet.getContext('2d'); g.imageSmoothingEnabled = false;
        g.fillStyle = '#f0f'; g.fillRect(0, 0, sheet.width, sheet.height);
        [c.a, c.b].forEach((px, k) => g.drawImage(crop(px), cx - 20, cy - 20, 40, 40, k * 336, 0, 320, 320));
        let level = 0; for (let p = 0; p < d.diff.length; p++) if (d.diff[p] && Math.abs(p % c.W - cx) < 20 && Math.abs(Math.floor(p / c.W) - cy) < 20) for (let k = 0; k < 4; k++) level = Math.max(level, Math.abs(c.a[p * 4 + k] - c.b[p * 4 + k]));
        painted = { run: d.run, level, at: d.at, label, picture: sheet.toDataURL() };
      }
    };
    const typeOrder = (L) => { const o = []; for (const row of L.cells) for (const c of row) if (c && !o.includes(c.terrainId)) o.push(c.terrainId); return o; };
    const creatureMap = () => { // tokens of every size, close enough that a repaint rectangle around one cuts the ring of the next
      const map = Model.makeMap({ settingId: 'dungeon', width: 24, height: 14, name: 'Creatures' }), L = map.levels[0];
      for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) L.cells[y][x] = Model.makeCell(x > 11 && y > 8 ? 'water' : 'stone');
      const put = (id, x, y, n, side, num) => { const o = Model.makeObject(id, x, y); o.w = o.h = n; if (side) o.props.side = side; o.props.label = Model.CATALOG_BY_ID[id].name + ' ' + num; L.objects.push(o); };
      put('goblin', 1, 1, 1, null, 1); put('orc', 2, 1, 1, 'ally', 2); put('guard', 3, 1, 1, 'neutral', 3); put('goblin', 4, 2, 1, null, 12); put('ogre', 6, 1, 2, null, 4); put('troll', 8, 2, 2, 'ally', 5);
      put('hill_giant', 11, 1, 3, 'neutral', 6); put('stone_giant', 15, 1, 4, null, 7); put('goblin', 1, 4, 1, null, 103); put('mage', 2, 5, 1, 'ally', 9); put('knight', 3, 6, 1, null, 10); put('ogre', 5, 5, 2, 'neutral', 11);
      put('hill_giant', 8, 6, 3, null, 13); put('kobold', 12, 6, 1, 'ally', 14); put('goblin', 20, 12, 1, null, 15); put('veteran', 13, 9, 1, null, 16); put('hill_giant', 17, 7, 4, 'ally', 17);
      L.lighting.ambient = 0.9; return map;
    };
    const maps = Generators.SAMPLES.map((s) => [s.id, Generators.sample(s.id)]); maps.push(['creatures', creatureMap()]);
    for (const [sid, map] of maps) {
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
        for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const z of [32, 13.5]) for (const [what, edit] of plan) {
          const c = kept(map, L, li, style, z, edit), d = runs(c.a, c.b, c.W, c.H, RUN_LEVEL), key = style + '@' + z;
          differing += d.any; if (!d.any) exact++; edits++;
          if (measure) note(style, what, z, c, d, sid + ' L' + (li + 1) + ' ' + z + ' px, ' + what);
          const label = sid + ' L' + (li + 1) + ' ' + key + ' ' + what;
          if (!longest[key] || d.run > longest[key].run) longest[key] = { run: d.run, what: label + (d.at ? ' (' + d.at + ')' : '') };
          if (d.run > RUN_MAX[key]) bad.push(label + ': a run of ' + d.run + ' pixels at ' + d.at + ' (at most ' + RUN_MAX[key] + ')');
        }
        // Painted: the first floor cell painted the level's second floor type. Where that changes the order of the types the level keeps, the
        // repaint is a whole-level draw and must match a fresh draw exactly.
        const before = typeOrder(L);
        if (floors.length && before.length > 1) {
          const [x, y] = floors[0], prev = L.cells[y][x];
          L.cells[y][x] = Model.makeCell(before[1]); const after = typeOrder(L); L.cells[y][x] = prev;
          const shared = (p, q) => p.filter((t) => q.includes(t)).join();
          if (shared(before, after) !== shared(after, before)) for (const z of [32, 13.5]) {
            const c = kept(map, L, li, 'painted', z, () => { L.cells[y][x] = Model.makeCell(before[1]); return { dirty: { x0: x, y0: y, x1: x, y1: y }, undo: () => { L.cells[y][x] = prev; } }; });
            const d = runs(c.a, c.b, c.W, c.H, 1); orderEdits++;
            if (d.any) orderBad.push(sid + ' L' + (li + 1) + ' painted@' + z + ' paint ' + x + ',' + y + ' ' + before[1] + ': ' + d.any + ' pixels differ');
          }
        }
      });
    }
    // Keep the clip inside the level. A pond and a road cross the clip too,
    // so their dashes must start in the same place even on a partial draw.
    let edgeEdits = 0;
    for (const z of [32, 13.5]) for (const terrain of ['water', 'cobblestone', 'dirt']) {
      const map = Model.makeMap({ settingId: 'village', width: 44, height: 40 }), L = map.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
        L.cells[y][x] = Model.makeCell(y === 15 ? 'water' : y === 28 ? 'cobblestone' : 'grass');
      }
      for (const [step, y0, y1, id] of [['paint', 20, 20, terrain], ['widen', 21, 22, terrain], ['erase', 20, 22, 'grass']]) {
        const c = kept(map, L, 0, 'inkwash', z, () => {
          for (let y = y0; y <= y1; y++) for (let x = 19; x <= 24; x++) L.cells[y][x] = Model.makeCell(id);
          return { dirty: { x0: 19, y0, x1: 24, y1 }, undo() {} }; // keep the edit for the next step
        });
        const d = runs(c.a, c.b, c.W, c.H, RUN_LEVEL);
        if (d.run > RUN_MAX['inkwash@' + z]) bad.push(step + ' ' + terrain + '@' + z + ': ' + d.run + ' at ' + d.at);
        edgeEdits++;
      }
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
    return { edgeEdits, edits, exact, longest, differing, bad, seam, orderEdits, orderBad, outside, painted };
  }, [RUN_MAX, RUN_LEVEL, measure]);
  if (process.env.SEAM_MEASURE) { await measurements(browser, scan); return; }
  const r = await scan(null);
  // Issue 182: walls and doors that meet at a corner are drawn over each other there. A change to one, then Undo, must leave the picture and the save as they were.
  const undone = await page.evaluate(() => {
    const { Model, Render2D, IO, History } = Gridwalk, bad = [], z = 64, W = 8 * z + 100;
    let n = 0;
    const save = (map) => IO.toJSON(map).replace(/"modified":"[^"]*"/, '');
    const mk = () => { const cv = document.createElement('canvas'); cv.width = cv.height = W; return cv; };
    const data = (cv) => cv.getContext('2d').getImageData(0, 0, W, W).data;
    const pairs = [['a west door and a north door at one corner', [3, 3, 'w'], [3, 3, 'n']], ['a north door and a west door at one corner', [2, 3, 'n'], [3, 3, 'w']], ['two north doors side by side', [3, 3, 'n'], [4, 3, 'n']]];
    for (const [name, first, second] of pairs) for (const type of ['door', 'wall']) for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
      const map = Model.makeMap({ settingId: 'dungeon', width: 8, height: 8 }), L = map.levels[0];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = Model.makeCell('stone');
      for (const [x, y, s] of [first, second]) Model.setEdge(L, x, y, s, type === 'door' ? { type, variant: 'barred', state: 'closed' } : { type });
      L.edges.sort((a, b) => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : 1)); // as a saved map opens
      const scene = { map, level: L, pxPerCell: z, originX: 50, originY: 50, dpr: 1, styleId: style, showGrid: true, showLight: true, below: null, overlay: {} };
      const before = data((() => { const f = mk(); Render2D.createCache().present(f.getContext('2d'), W, W, scene, 'all', false); return f; })()), saved = save(map);
      const kept = mk(), cache = Render2D.createCache(); cache.present(kept.getContext('2d'), W, W, scene, 'all', false);
      const [x, y, s] = first, a = Object.assign({}, Model.getEdge(L, x, y, s)), b = type === 'door' ? Object.assign({}, a, { state: 'open' }) : null, dirty = { x0: x - 1, y0: y - 1, x1: x, y1: y };
      History.exec(map, { t: 'edge', L: L.id, x, y, side: s, a, b }); cache.present(kept.getContext('2d'), W, W, scene, dirty, false);
      History.undo(map); cache.present(kept.getContext('2d'), W, W, scene, dirty, false);
      const after = data(kept); let differ = 0; for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) differ++;
      n++; if (differ || save(map) !== saved) bad.push(name + ', ' + type + ', ' + style + ': ' + differ + ' values differ' + (save(map) !== saved ? ', and the save changed' : ''));
    }
    return { n, bad };
  });
  check('a change to one of two walls or barred doors that meet, then Undo, leaves the same picture and the same save at 64 px a cell (' + undone.n + ' cases)', undone.n === 30 && undone.bad.length === 0, undone.bad.slice(0, 8).concat([undone.bad.length + ' differ']));
  check('paint, widen and erase water, cobbles and dirt at both zooms (' + r.edgeEdits + ' edits)', r.edgeEdits === 18 && !r.bad.length, r.bad.slice(0, 8));
  check('no repaint leaves a line: in every sample map, five styles and two zooms (' + r.edits + ' edits), the longest run of pixels differing by ' + RUN_LEVEL + ' levels or more stays within ' + JSON.stringify(RUN_MAX) + '; longest ' + Object.entries(r.longest).map(([k, v]) => k + ' ' + v.run).join(', '), r.bad.length === 0, r.bad.slice(0, 8).concat([r.bad.length + ' over']));
  for (const [k, v] of Object.entries(r.longest)) console.log('  longest run ' + k + ': ' + v.run + ', ' + v.what);
  check('the issue repro (village level 2, Tactical, 32 px a cell, move the counter): the column at the repaint\'s left edge differs from a fresh draw in at most ' + SEAM_MAX + ' pixels', r.seam && r.seam.n <= SEAM_MAX, r.seam);
  check('Painted: a paint that changes the order of the floor types already on the level matches a fresh draw exactly (' + r.orderEdits + ' edits)', r.orderEdits > 0 && r.orderBad.length === 0, r.orderBad.slice(0, 8).concat([r.orderBad.length + ' differ']));
  console.log(r.exact + ' of ' + r.edits + ' edits match a fresh draw exactly; the other edits leave ' + r.differing + ' pixels differing at all, as scatter (not asserted)');
  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all repaint seam checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
