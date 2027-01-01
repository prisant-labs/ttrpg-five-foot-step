// Browser check of open floor edges (#63), with the real mouse and keyboard, on a Sky island. Run `npm run build` first (npm run e2e does).
// Sets "Floor edges" in the Levels panel, walks to the edge, looks across a gap at a drawn wall, takes it all back with Undo, and saves and opens the map again.
// Then it holds the rules of the drawing on small maps made for them: what a drop is lost in, where the rock is cut off, how deep it goes, how far off it shows and what lights it.
// Last, the flat map: light falls on no empty square in any look, and Parchment hatches no rock beside a drop. Print's sign is in editor-print-look.cjs.
// The rules without a browser are in tests/open-edges.test.ts, and Bird's-eye's side of it is in birdseye-smoke.cjs. Pictures: x-edges-*.png.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs'), fs = require('fs');
const { WIDE } = require('./text-fit.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok ? '' : ' ' + JSON.stringify(detail))); if (!ok) failed++; };

(async () => {
  const browser = await E2E.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true })).newPage(), errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m) && !/WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => { if (!/WebGL/.test(e.message)) errors.push('pageerror: ' + e.message); });
    await E2E.openEditor(page); await page.click('#new-create');
    const G = (fn, a) => page.evaluate(fn, a), wait = (ms) => page.waitForTimeout(ms || 80);

    // A made Sky island, and a spot on it: a free square a with a free square behind it, then two to four empty squares to the east, then land b. No edge is drawn there.
    const spot = await G(() => {
      const { Model: M, Editor: E, Generators: Gen } = Gridwalk, map = Gen.newMap('sky_island', 'gridwalk'), L = map.levels[0];
      const free = (x, y) => L.cells[y]?.[x] && !L.objects.some((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h);
      const bare = (x, y) => !M.getEdge(L, x, y, 'w');
      E.setMap(map); const v = E.state.view; v.zoom = 40; v.ox = 60; v.oy = 40; E.invalidate();
      for (let y = 2; y < L.height - 2; y++) for (let x = 1; x < L.width - 3; x++) {
        if (!free(x, y) || !free(x - 1, y) || !bare(x, y) || !bare(x + 1, y) || L.cells[y][x + 1]) continue;
        let b = x + 2; while (b < L.width && !L.cells[y][b]) b++;
        if (b - x - 1 >= 2 && b - x - 1 <= 4 && free(b, y) && bare(b, y) && L.cells[y - 1][b] && L.cells[y + 1][b]) return { x, y, b };
      }
      return null;
    });
    check('the made island has a spot to stand at, across from other land', !!spot, spot);
    const plain = await G(() => Gridwalk.Model.serialize(Gridwalk.Editor.state.map)), text = () => G(() => Gridwalk.Model.serialize(Gridwalk.Editor.state.map));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const on = () => G(() => Gridwalk.Editor.level().lighting.openEdges === true);
    const at = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom]; }, [x, y]);

    const walk = async () => {
      await page.mouse.click(...(await at(spot.x + 0.5, spot.y + 0.5))); await wait(); // from a list of the panel, Tab would go to the next field
      await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
      await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.pinClock(1000); });
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
    };
    const leave = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await wait(120); };
    const pose = (o) => G((o) => Gridwalk.Raycaster.poke(Object.assign({ pitch: 0, vx: 0, vy: 0 }, o)), o);
    /** Draws one frame from the middle of square a (or from x), looking east. pitch: rows that the horizon moves, down the screen from the middle.
        gap: pixels below the horizon of exactly the drop's colour, which under this open sky is the sky's own at the horizon. In the middle column: wall is the pixel a little above eye height on land b,
        rock the one a quarter down the face of the rock under b's edge, and under the one below that face. */
    const look = async (name, pitch, x) => {
      await pose({ x: x || spot.x + 0.5, y: spot.y + 0.5, a: 0, pitch: pitch || 0 });
      const seen = await G(([far, pitch]) => {
        Gridwalk.Raycaster.renderOnce();
        const c = document.getElementById('fp'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, t3 = Gridwalk.Model.getSetting('sky_island').textures3d, drop = Gridwalk.Render2D.rgbOf((t3.ceiling.gen === 'sky' ? t3.ceiling.colors : t3.sky)[1]);
        const focal = (c.width / 2) / Math.tan(72 * Math.PI / 360), horizon = Math.round(c.height / 2 + pitch), top = horizon + 0.92 * focal / far, len = 1.5 * focal / far;
        const px = (y) => { const i = (Math.round(y) * c.width + (c.width >> 1)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
        let gap = 0; for (let i = (horizon + 1) * c.width * 4; i < d.length; i += 4) if (d[i] === drop[0] && d[i + 1] === drop[1] && d[i + 2] === drop[2]) gap++;
        return { gap, drop, wall: px(horizon - 0.2 * focal / far), rock: px(top + len * 0.25), under: px(top + len + 4), frame: c.toDataURL() };
      }, [spot.b - spot.x - 0.5, pitch || 0]);
      if (name) fs.writeFileSync('e2e/out/x-edges-' + name + '.png', Buffer.from(seen.frame.split(',')[1], 'base64'));
      return seen;
    };
    const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    /** Holds W towards the gap until the walker stands still, and says where. */
    const toEdge = async () => {
      await pose({ x: spot.x + 0.5, y: spot.y + 0.5, a: 0 }); await page.keyboard.down('w');
      await page.waitForFunction((x) => Gridwalk.Raycaster.debug().x > x, spot.x + 0.7, { timeout: 15000 }).catch(() => {}); await wait(1200);
      await page.keyboard.up('w'); return G(() => Gridwalk.Raycaster.debug().x);
    };

    // 1. with walls, as a made island starts
    await walk();
    const walls = await look('walls');
    check('with walls, no drop shows: a wall stands at the edge', walls.gap === 0, { gap: walls.gap });
    const stopWalls = await toEdge();
    await leave();

    // 2. the setting in the Levels panel
    await page.click('#rail-levels');
    const field = () => G(() => { const s = document.getElementById('prop-level-edges'); return s && { value: s.value, label: s.labels[0]?.textContent, options: [...s.options].map((o) => o.textContent) }; });
    check('the level has a Floor edges setting beside Overhead, on Walls', same(await field(), { value: '', label: 'Floor edges', options: ['Walls', 'Open drop'] }), await field());
    // the line under the switch that says why nothing on screen may change
    const hint = () => G(() => { const p = document.getElementById('prop-level-edges-hint'), s = document.getElementById('prop-level-edges'); return p && p.getClientRects().length ? { words: p.textContent.replace(/\s+/g, ' '), under: p.getBoundingClientRect().top >= s.getBoundingClientRect().bottom - 1 } : null; });
    check('on Walls no line stands under it', (await hint()) === null, await hint());
    await page.selectOption('#prop-level-edges', 'open'); await wait();
    check('choosing Open drop turns it on for this level', (await on()) && (await text()).levels[0].lighting.openEdges === true, await field());
    await page.click('#btnUndo'); await wait();
    check('one Undo takes it back, and a save is again as before', !(await on()) && same(await text(), plain) && (await field()).value === '', await field());
    await page.click('#btnRedo'); await wait();
    check('and Redo sets it again', (await on()) && (await field()).value === 'open', await field());
    check('on Open drop one line under the switch says that drawn walls stay', same(await hint(), { words: 'Walls that are already drawn stay.', under: true }), await hint());
    await page.click('#btnUndo'); await wait();
    check('the line goes with Walls, also when Undo brings them back', (await hint()) === null, await hint());
    await page.click('#btnRedo'); await wait();
    await page.selectOption('#prop-level-edges', ''); await wait();
    check('and when Walls is chosen in the list', (await hint()) === null, await hint());
    await page.click('#btnUndo'); await wait(); // Open drop again, with no step of its own left in the history
    check('one Undo brings the line back with Open drop', (await on()) && (await hint()) !== null, await hint());

    // 3. Walk: the drop, the rock below the far land, and the edge that still stops you
    await walk();
    const open = await look('open');
    check('across the gap the far wall is gone: sky shows above the far land', apart(walls.wall, open.wall) > 40, { walls: walls.wall, open: open.wall });
    check('the empty squares show the sky below the horizon too', open.gap > 2000, { gap: open.gap, drop: open.drop });
    check('under the far edge there is rock', apart(open.rock, open.drop) > 25, { rock: open.rock, drop: open.drop });
    const down = await look('down', -120); // only from here does the foot of the rock come into the picture
    check('looking down shows the drop, rock across it, and under the rock only sky', down.gap > 2000 && apart(down.rock, down.drop) > 25 && !!down.under && apart(down.under, down.drop) === 0, { gap: down.gap, rock: down.rock, under: down.under });
    const stop = await toEdge();
    check('W walks to the edge and no further, where it stopped at the wall', stop > spot.x + 0.7 && stop < spot.x + 1 && Math.abs(stop - stopWalls) < 0.05, { stop, stopWalls });
    const rim = await look('rim', 0, stop); // with the nose at the rim the near floor has left the picture
    check('at the rim the drop and the rock across it fill the view', rim.gap > 2000 && apart(rim.rock, rim.drop) > 0, { gap: rim.gap, rock: rim.rock });
    await G(() => Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 720 }));
    await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
    const high = await look('high', -120);
    check('High detail shows the same drop and rock', high.gap > 6000 && apart(high.rock, high.drop) > 25 && !!high.under && apart(high.under, high.drop) === 0, { gap: high.gap, rock: high.rock, under: high.under });
    await leave();

    // 4. a wall drawn with the mouse on the far edge stands there, over the rock
    await page.keyboard.press('w'); await page.locator('#toolOptions [data-wall="wall"]').click();
    await page.mouse.click(...(await at(spot.b + 0.02, spot.y + 0.5))); await wait();
    const drawn = await G((s) => Gridwalk.Model.getEdge(Gridwalk.Editor.level(), s.b, s.y, 'w')?.type, spot);
    check('a click draws a wall on the far edge', drawn === 'wall', drawn);
    await page.keyboard.press('v'); await walk();
    const far = await look('wall');
    check('the drawn wall stands across the gap, with rock under it', apart(far.wall, open.wall) > 40 && apart(far.rock, far.drop) > 25, { wall: far.wall, open: open.wall, rock: far.rock });
    await leave();

    // 5. Undo takes the wall and then the switch, and Walk draws what it drew at the start
    await page.click('#btnUndo'); await wait(); await page.click('#btnUndo'); await wait();
    check('two Undos leave the map as it was made', !(await on()) && same(await text(), plain), {});
    await walk();
    const again = await look();
    check('and Walk draws the same picture as at the start', again.frame === walls.frame, { gap: again.gap });
    await leave();

    // 6. saved as a file and opened again
    await page.click('#btnRedo'); await wait();
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#btnSave')]), saved = fs.readFileSync(await file.path(), 'utf8');
    check('the saved file holds the switch', JSON.parse(saved).levels[0].lighting.openEdges === true, saved.slice(0, 200));
    await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('dungeon', 'other'))); await wait();
    check('another map in between starts with walls', !(await on()), {});
    await page.setInputFiles('#fileInput', { name: 'island.battlemap.json', mimeType: 'application/json', buffer: Buffer.from(saved) });
    await page.waitForFunction(() => Gridwalk.Editor.state.map.settingId === 'sky_island', null, { timeout: 15000 }); await wait(200);
    await page.click('#rail-levels'); await wait();
    check('opened again, the level still has open edges, and the panel says so', (await on()) && (await field())?.value === 'open', await field());
    await page.click('#lvRows .lv.on', { button: 'right' }); await page.click('#levelMenu .mi[data-act="dup"]'); await wait();
    const copies = await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.lighting.openEdges === true));
    check('a copy of the level keeps the switch', copies.length > 1 && copies.every(Boolean), copies);

    // 7. words in the panel, also in the wider letters of GitHub's machines
    for (const wide of [false, true]) {
      if (wide) await page.addStyleTag({ content: WIDE + ' * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
      await wait(150);
      const bad = await G(() => {
        const s = document.getElementById('prop-level-edges'), label = s.labels[0], panel = document.getElementById('left').getBoundingClientRect(), out = [];
        for (const el of [label, s]) { const r = el.getBoundingClientRect(); if (r.right > panel.right + 0.5) out.push('sticks out: ' + el.tagName); }
        const q = document.createRange(); q.selectNodeContents(label); if (new Set([...q.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push('the label wraps');
        const m = document.createElement('canvas').getContext('2d'); m.font = getComputedStyle(s).font; if (m.measureText('Open drop').width > s.clientWidth - 20) out.push('the choice is cut');
        return out;
      });
      check('the Floor edges setting fits in the panel' + (wide ? ', in wide letters' : ''), !bad.length, bad);
      await page.locator('#prop-level-edges').scrollIntoViewIfNeeded(); await page.locator('#left').screenshot({ path: 'e2e/out/x-edges-panel' + (wide ? '-wide' : '') + '.png' });
    }
    // 8. the rules of the drawing, on maps of three rows: land in the columns given, seen from the near piece looking east
    /** Draws such a map. o: width, land (pairs of first and last column), x (where one stands), pitch, setting, sky (Overhead), walls (the switch off), fire (the column of a campfire).
        keep holds the frame in the page, and against counts the pixels that differ from the frame kept, from that row down in the middle of the view (the walls along the sides of a walled map stand outside it). */
    const scene = async (o) => {
      await G((o) => {
        const { Model: M, Editor: E } = Gridwalk, map = M.makeMap({ settingId: o.setting || 'sky_island', width: o.width, height: 3 }), L = map.levels[0];
        for (let y = 0; y < 3; y++) for (let x = 0; x < o.width; x++) if (o.land.some(([a, b]) => x >= a && x <= b)) L.cells[y][x] = M.makeCell('stone');
        if (!o.walls) L.lighting.openEdges = true;
        if (o.sky != null) L.lighting.openSky = o.sky;
        if (o.fire) L.objects.push(M.makeObject('campfire', o.fire, 1));
        E.setMap(map); Gridwalk.UI.goFirstPerson();
      }, o);
      await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
      await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.pinClock(1000); });
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
      await pose({ x: o.x || 1.5, y: 1.5, a: 0, pitch: o.pitch || 0 });
      const seen = await G((o) => {
        Gridwalk.Raycaster.renderOnce();
        const c = document.getElementById('fp'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, horizon = Math.round(c.height / 2 + (o.pitch || 0));
        const focal = (c.width / 2) / Math.tan(72 * Math.PI / 360), column = Array.from({ length: c.height }, (_, y) => { const i = (y * c.width + (c.width >> 1)) * 4; return [d[i], d[i + 1], d[i + 2]]; });
        let changed = 0; if (o.against) for (let y = o.against; y < c.height; y++) for (let x = Math.ceil(c.width / 2 - 0.5 * focal); x < c.width / 2 + 0.5 * focal; x++) { const i = (y * c.width + x) * 4; if (d[i] !== window.__kept[i] || d[i + 1] !== window.__kept[i + 1] || d[i + 2] !== window.__kept[i + 2]) changed++; }
        if (o.keep) window.__kept = d;
        return { horizon, focal, column, changed, rows: c.height };
      }, o);
      await leave();
      return seen;
    };
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const fogOf = async (id) => rgb(await G((id) => Gridwalk.Model.getSetting(id).lighting.fogColor, id));
    /** The row that lies v of the way down the rock under an edge t squares off (0 the floor, 1 the foot of the rock). */
    const onRock = (s, t, v) => Math.round(s.horizon + (0.92 + 1.5 * v) * s.focal / t);

    const day = await scene({ setting: 'castle', width: 9, land: [[0, 2]], sky: true }), dayFog = await fogOf('castle');
    check('under an open sky a drop has the colour of the sky at the horizon, also where the fog of the setting is dark', apart(day.column[day.horizon + 3], day.column[day.horizon]) === 0 && apart(day.column[day.horizon], dayFog) > 200, { sky: day.column[day.horizon], under: day.column[day.horizon + 3], fog: dayFog });
    const roofed = await scene({ setting: 'castle', width: 9, land: [[0, 2]], sky: false });
    check('under a ceiling a drop is lost in the fog, above the horizon and below it', apart(roofed.column[roofed.horizon + 3], dayFog) === 0 && apart(roofed.column[roofed.horizon - 3], dayFog) === 0, { under: roofed.column[roofed.horizon + 3], over: roofed.column[roofed.horizon - 3], fog: dayFog });

    // The near floor ends 2.5 squares off, and the rock beyond a gap of one square reaches lower on the screen than that.
    const near = { width: 9, land: [[0, 2], [4, 8]], x: 0.5, pitch: -120 }, held = await scene(Object.assign({ walls: true, keep: true }, near));
    const brink = Math.ceil(held.horizon + 0.92 * held.focal / 2.5) + 1, cut = await scene(Object.assign({ against: brink }, near));
    check('rock across a gap does not cover the floor in front of it', onRock(cut, 3.5, 1) > brink + 20 && cut.changed === 0, { brink, foot: onRock(cut, 3.5, 1), rows: cut.rows, changed: cut.changed });

    const sky = rgb(await G(() => { const t3 = Gridwalk.Model.getSetting('sky_island').textures3d; return (t3.ceiling.gen === 'sky' ? t3.ceiling.colors : t3.sky)[1]; }));
    const deep = await scene({ width: 9, land: [[0, 2], [6, 8]], pitch: -120 }), low = deep.column[onRock(deep, 4.5, 0.75)], past = deep.column[onRock(deep, 4.5, 1) + 4];
    check('the rock reaches 1.5 squares down: three quarters of that way it still shows, and below it is only sky', !!low && !!past && apart(low, sky) > 8 && apart(past, sky) === 0, { low, past, sky });

    const off = await scene({ width: 110, land: [[0, 2], [105, 109]] }), speck = off.column[onRock(off, 103.5, 0.3)];
    check('land 103 squares off still has its rock', apart(speck, sky) > 8, { speck, sky });

    const unlit = await scene({ setting: 'dungeon', width: 9, land: [[0, 2], [6, 8]], pitch: -120 }), lit = await scene({ setting: 'dungeon', width: 9, land: [[0, 2], [6, 8]], pitch: -120, fire: 6 });
    const a = unlit.column[onRock(unlit, 4.5, 0.2)], b = lit.column[onRock(lit, 4.5, 0.2)];
    check('a fire at the edge of the far land lights the rock below it', b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]) > 30, { unlit: a, lit: b });
    // 9. the flat map: two pieces of floor, a gap of three squares between them, and a campfire at the gap's edge whose light reaches across
    const flat = await G(() => {
      const { Model: M, Render2D } = Gridwalk, out = {};
      for (const style of ['tactical', 'parchment', 'painted', 'inkwash']) {
        const map = M.makeMap({ settingId: 'dungeon', width: 9, height: 3 }), L = map.levels[0], z = 40, m = Render2D.STYLES[style].sketch ? 1 : 0;
        for (let y = 0; y < 3; y++) for (let x = 0; x < 9; x++) if (x < 3 || x > 5) L.cells[y][x] = M.makeCell('stone');
        L.lighting.openEdges = true;
        /** The pixels of the squares from column x, in the middle row, without the 8 pixels at their sides that a shadow of the floor's own things could reach. */
        const read = (cv, x, squares) => cv.getContext('2d').getImageData((x + m) * z + 8, (1 + m) * z + 8, squares * z - 16, z - 16).data.join();
        const draw = (fire) => { L.objects = fire ? [M.makeObject('campfire', 2, 1)] : []; return Render2D.renderToCanvas(map, L, z, { styleId: style, showGrid: false, labels: false }); };
        const dark = draw(false), lit = draw(true);
        out[style] = { gap: read(dark, 3, 3) === read(lit, 3, 3), far: read(dark, 6, 1) !== read(lit, 6, 1) };
      }
      return out;
    });
    for (const [style, seen] of Object.entries(flat)) {
      check(style + ': an empty square beside a light has the same colour with the light and without it', seen.gap, seen);
      check(style + ': and the light still crosses the gap to the floor on the far side', seen.far, seen);
    }
    const rock = await G(() => {
      const { Model: M, Render2D } = Gridwalk, map = M.makeMap({ settingId: 'dungeon', width: 9, height: 3 }), L = map.levels[0], z = 40;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 9; x++) if (x < 3 || x > 5) L.cells[y][x] = M.makeCell('stone');
      /** The dark pixels in the middle of the empty square in column x, past where the strokes of a drop end. Parchment has a square of margin. */
      const ink = (x) => {
        const d = Render2D.renderToCanvas(map, L, z, { styleId: 'parchment', showGrid: false, labels: false }).getContext('2d').getImageData((x + 1) * z + 14, 2 * z + 4, z - 28, z - 8).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 170) n++; return n;
      };
      const walls = ink(3);
      L.lighting.openEdges = true;
      const drop = ink(3);
      M.setEdge(L, 3, 1, 'w', { type: 'wall' });
      return { walls, drop, drawn: ink(3), other: ink(5) };
    });
    check('parchment: rock is hatched beyond a wall, not beyond a drop, and again beyond a wall that was drawn on a level with open edges', rock.walls > 20 && rock.drop === 0 && rock.drawn > 20 && rock.other === 0, rock);
    const marks = await G(() => {
      const { Model: M, Render2D } = Gridwalk, z = 40;
      /** The dark pixels of a rectangle of a Parchment picture of a level, in squares from the level's corner. Parchment has a square of margin. */
      const dark = (map, x, y, w, h) => {
        const d = Render2D.renderToCanvas(map, map.levels[0], z, { styleId: 'parchment', showGrid: false, labels: false }).getContext('2d').getImageData(Math.round((x + 1) * z), Math.round((y + 1) * z), Math.round(w * z), Math.round(h * z)).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 170) n++; return n;
      };
      const level = (squares) => {
        const map = M.makeMap({ settingId: 'dungeon', width: 6, height: 5 }), L = map.levels[0];
        for (const [x, y] of squares) L.cells[y][x] = M.makeCell('stone');
        L.lighting.openEdges = true;
        return map;
      };
      // The strokes of a drop stand a little way out from its line, in the empty square: between a tenth and a quarter of a square east of one square of floor.
      const one = level([[1, 1]]), strokes = dark(one, 2.1, 1.1, 0.15, 0.8);
      // Beyond each kind of fence, and a gate, on the edge of the floor: the middle of the empty square. Beyond a wall it is rock.
      const beyond = {};
      for (const [name, edge] of [['wall', { type: 'wall' }], ['railing', { type: 'window', variant: 'railing' }], ['fence', { type: 'window', variant: 'fence' }], ['hedge', { type: 'window', variant: 'hedge' }], ['gate', { type: 'door', variant: 'gate', state: 'closed' }]]) {
        const map = level([[1, 1]]); M.setEdge(map.levels[0], 2, 1, 'w', edge);
        beyond[name] = dark(map, 2.35, 1.3, 0.4, 0.4);
      }
      // The square at (2, 2) touches the floor at one corner only: sky when nothing is drawn there or only a fence, rock when a wall comes to that corner.
      const corner = {};
      for (const [name, edge] of [['nothing', null], ['railing', { type: 'window', variant: 'railing' }], ['wall', { type: 'wall' }]]) {
        const map = level([[1, 1]]); if (edge) M.setEdge(map.levels[0], 2, 1, 'w', edge);
        corner[name] = dark(map, 2.35, 2.35, 0.4, 0.4);
      }
      return { strokes, beyond, corner };
    });
    check('parchment: short strokes hang from a drop into the empty side', marks.strokes > 10, marks);
    check('parchment: no rock is hatched beyond a fence, a railing, a hedge or a gate, and it is beyond a wall', marks.beyond.wall > 10 && ['railing', 'fence', 'hedge', 'gate'].every((k) => marks.beyond[k] === 0), marks.beyond);
    check('parchment: a square that touches floor at a corner only is rock only where a wall comes to that corner', marks.corner.wall > 10 && marks.corner.nothing === 0 && marks.corner.railing === 0, marks.corner);
    // A light's cut to the floor takes only the floor squares that light can reach: with the whole floor in each, a large map with many lights drew many times slower.
    const reachCut = await G(() => {
      const { Model: M, Render2D } = Gridwalk, map = M.makeMap({ settingId: 'dungeon', width: 60, height: 60 }), L = map.levels[0];
      for (const row of L.cells) row.fill(M.makeCell('stone'));
      for (const [x, y] of [[10, 10], [45, 10], [10, 45], [45, 45]]) L.objects.push(M.makeObject('torch', x, y));
      const proto = CanvasRenderingContext2D.prototype, rect = proto.rect, out = { reach: M.CATALOG_BY_ID.torch.light.radius };
      for (const style of ['tactical', 'painted']) {
        const count = (open) => {
          let n = 0; L.lighting.openEdges = open;
          try { proto.rect = function (...a) { n++; return rect.apply(this, a); }; Render2D.renderToCanvas(map, L, 12, { styleId: style, showGrid: false, labels: false }); } finally { proto.rect = rect; }
          return n;
        };
        out[style] = count(true) - count(false);
      }
      return out;
    });
    // And no floor square within that reach is left out: the second square from each end of a torch's light changes colour with the torch than without it.
    const ends = await G(() => {
      const { Model: M, Render2D } = Gridwalk, r = M.CATALOG_BY_ID.torch.light.radius, size = 2 * Math.ceil(r) + 5, at = Math.ceil(r) + 2, z = 24, out = {};
      for (const style of ['tactical', 'parchment', 'painted', 'inkwash']) {
        const map = M.makeMap({ settingId: 'dungeon', width: size, height: size }), L = map.levels[0], m = Render2D.STYLES[style].sketch ? 1 : 0;
        for (const row of L.cells) row.fill(M.makeCell('stone'));
        L.lighting.openEdges = true;
        const draw = (lit) => { L.objects = lit ? [M.makeObject('torch', at, at)] : []; return Render2D.renderToCanvas(map, L, z, { styleId: style, showGrid: false, labels: false }).getContext('2d'); };
        const sum = (c, x, y) => { const d = c.getImageData((x + m) * z, (y + m) * z, z, z).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n; };
        const dark = draw(false), lit = draw(true), near = Math.floor(at + 0.5 - r) + 1, far = Math.ceil(at + 0.5 + r) - 2;
        out[style] = { west: [near, at], north: [at, near], east: [far, at], south: [at, far] };
        for (const [side, [x, y]] of Object.entries(out[style])) out[style][side] = sum(lit, x, y) !== sum(dark, x, y);
      }
      return out;
    });
    check('and it leaves out no square that the light reaches, on any side', Object.values(ends).every((s) => s.west && s.north && s.east && s.south), ends);
    // Four lights, one pass in Tactical and two in Painted.
    const most = 4 * (2 * reachCut.reach + 2) ** 2;
    check('the cut of a light to the floor holds only the squares within its reach', reachCut.tactical > 0 && reachCut.tactical <= most && reachCut.painted > 0 && reachCut.painted <= 2 * most, { reachCut, most });
    check('no errors in the editor', !errors.length, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' check(s) failed' : 'all open edge checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
