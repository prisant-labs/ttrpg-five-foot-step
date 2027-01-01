// Paper output through the same style buttons and PNG download that the DM uses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E2E = require('./browser.cjs');

// Use a separate sheet for each 30 entries. Six cells leave a label and
// a clear margin even for a dragon with a four-by-four footprint.
async function saveIconSheets(page) {
  const catalog = await page.evaluate(() => Gridwalk.Model.CATALOG
    .filter(entry => entry.placement !== 'edge')
    .map(entry => ({ id: entry.typeId, creature: !!entry.creature })));
  for (const creature of [false, true]) {
    const ids = catalog.filter(entry => entry.creature === creature).map(entry => entry.id);
    for (let start = 0; start < ids.length; start += 30) {
      const batch = ids.slice(start, start + 30);
      for (const zoom of [34, 13.5]) {
        const url = await page.evaluate(({ batch, zoom, creature }) => {
          const { Model, Render2D } = Gridwalk;
          const cols = 6, slot = 6, rows = Math.ceil(batch.length / cols);
          const map = Model.makeMap({ width: cols * slot, height: rows * slot, settingId: 'dungeon' });
          const level = map.levels[0];
          for (const row of level.cells) row.fill(Model.makeCell('stone'));
          batch.forEach((id, i) => {
            const x = (i % cols) * slot + 1, y = Math.floor(i / cols) * slot + 1;
            const object = Model.makeObject(id, x, y);
            if (creature) {
              object.props.side = ['foe', 'ally', 'neutral'][i % 3];
              object.props.label = Model.CATALOG_BY_ID[id].name + ' 3';
            }
            level.objects.push(object);
          });
          const art = Render2D.renderToCanvas(map, level, zoom, { styleId: 'print', labels: false, showGrid: false });
          const cv = document.createElement('canvas'), scale = zoom === 34 ? 1 : 3;
          cv.width = art.width * scale;
          cv.height = art.height * scale;
          const ctx = cv.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(art, 0, 0, cv.width, cv.height);
          ctx.fillStyle = '#333';
          ctx.font = '15px system-ui';
          batch.forEach((id, i) => {
            const x = (i % cols * slot + 0.5) * zoom * scale;
            const y = (Math.floor(i / cols) * slot + 5.5) * zoom * scale;
            ctx.fillText(Model.CATALOG_BY_ID[id].name, x, y);
          });
          return cv.toDataURL();
        }, { batch, zoom, creature });
        const group = creature ? 'creatures' : 'objects';
        const file = 'print-' + group + '-' + (start + 1) + '-' + zoom + '.png';
        fs.writeFileSync(path.join('e2e/out', file), Buffer.from(url.split(',')[1], 'base64'));
      }
    }
    console.log('Saved both Print scales for', ids.length, creature ? 'creatures' : 'objects');
  }
}

async function main() {
  const browser = await E2E.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    fs.mkdirSync('e2e/out', { recursive: true });
    await E2E.openEditor(page);
    // The picker's style button names a style that is not a beta with no Beta label and nothing after its name.
    assert.equal((await page.locator('#new-style').innerText()).trim(), 'Tactical');
    assert.equal(await page.locator('#new-style .beta').count(), 0);
    await page.click('#new-style');
    // Print is a beta: its row in the picker carries a Beta label, and no other style does.
    assert.equal(await page.locator('.sdd-list .style-row .beta').count(), 1);
    assert.equal(await page.locator('.sdd-list [data-style="print"] .beta').innerText().then(t => t.toLowerCase()), 'beta');
    assert.equal(await page.locator('.sdd-list [data-style="print"] b').innerText(), 'Print');
    await page.locator('.sdd-list [data-style="print"]').click();
    assert.match(await page.locator('#new-style').innerText(), /Print/);
    assert.equal(await page.locator('#new-style .beta').count(), 1);
    await page.click('#new-create');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gridwalk.style'))), 'print');
    await page.evaluate(() => {
      const { Model, Editor } = Gridwalk;
      const m = Model.makeMap({ width: 8, height: 8, settingId: 'dungeon' }), L = m.levels[0];
      for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = Model.makeCell('stone');
      Model.setEdge(L, 3, 3, 'n', { type: 'secret' });
      L.objects.push(Model.makeObject('note_pin', 2, 2), Model.makeObject('chest', 4, 4));
      L.objects[1].props.label = 'Private cache';
      L.cells[3][2].note = 'Private note';
      Editor.setMap(m);
    });
    const snapshot = () => page.evaluate(() => JSON.stringify(Gridwalk.Editor.state.map));
    const original = await snapshot();
    for (const style of ['tactical', 'print']) {
      await page.click('#btnStyle');
      await page.locator('#styleMenu [data-style="' + style + '"]').click();
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gridwalk.style'))), style);
      assert.equal(await snapshot(), original);
    }
    await page.click('#btnStyle');
    assert.equal(await page.locator('#styleMenu .style-row .beta').count(), 1);
    assert.equal(await page.locator('#styleMenu .style-row').count(), 5);
    await page.keyboard.press('Escape');
    const widths = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d');
      c.font = getComputedStyle(document.querySelector('#btnStyle .nm')).font;
      return ['Print', 'Parchment'].map(s => c.measureText(s).width);
    });
    assert.ok(widths[0] > 0 && widths[0] <= widths[1]);
    console.log('PASS picker and top bar share the preference. Top bar widths', widths);
    await page.click('#btnFile');
    await page.click('#btnExportPlayer');
    assert.equal(await page.inputValue('#exp-style'), 'print');
    assert.deepEqual(await page.locator('#exp-style option').allInnerTexts(), ['Tactical', 'Parchment', 'Painted', 'Print (beta)', 'Inkwash']);
    assert.ok(await page.isChecked('#exp-player'));
    await page.selectOption('#exp-ppc', '32');
    const dims = (await page.locator('#exp-size').innerText()).match(/(\d+) x (\d+) px/).slice(1).map(Number);
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PNG', exact: true }).filter({ visible: true }).click();
    const download = await pending;
    const data = fs.readFileSync(await download.path()).toString('base64');
    const result = await page.evaluate(async base64 => {
      const { Editor, Render2D } = Gridwalk, m = Editor.state.map;
      const clean = JSON.parse(JSON.stringify(Editor.level()));
      clean.edges[0].type = 'wall';
      clean.objects = clean.objects.filter(o => o.typeId !== 'note_pin');
      clean.objects[0].props.label = ''; clean.cells[3][2].note = '';
      const expected = Render2D.renderToCanvas(m, clean, 32, { styleId: 'print' });
      const img = new Image(); img.src = 'data:image/png;base64,' + base64; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
      const pixels = c.getImageData(0, 0, cv.width, cv.height).data;
      const ref = expected.getContext('2d').getImageData(0, 0, expected.width, expected.height).data;
      return { dims: [cv.width, cv.height], differences: pixels.reduce((n, v, i) => n + (v !== ref[i]), 0),
        white: [[0,0],[cv.width-1,0],[0,cv.height-1],[cv.width-1,cv.height-1]].every(([x,y]) => c.getImageData(x,y,1,1).data.every(v => v === 255)) };
    }, data);
    assert.deepEqual(result.dims, dims); assert.equal(result.differences, 0); assert.ok(result.white);
    assert.equal(await snapshot(), original);
    console.log('PASS downloaded Player PNG', result);

    const paper = await page.evaluate(() => {
      const { Model, Render2D } = Gridwalk;
      const map = Model.makeMap({ width: 8, height: 8, settingId: 'dungeon' });
      const level = map.levels[0];
      for (const row of level.cells) row.fill(Model.makeCell('stone'));
      Model.setEdge(level, 3, 4, 'n', { type: 'wall' });

      // An eight-square room begins at (19,19) and ends at (127,127).
      // At 13.5 pixels per square the perimeter ink reaches 1 pixel into
      // the room. The explicit interior wall runs from (58,72) to (74,74).
      const cv = document.createElement('canvas');
      cv.width = cv.height = 148;
      const ctx = cv.getContext('2d');
      Render2D.draw(ctx, 148, 148, { map, level, styleId: 'print', originX: 19, originY: 19,
        pxPerCell: 13.5, showGrid: false, dpr: 1, overlay: {} });
      const d = ctx.getImageData(0, 0, 148, 148).data;
      let outside = 0, walls = 0, wrong = 0;
      for (let y = 0; y < 148; y++) for (let x = 0; x < 148; x++) {
        const i = (y * 148 + x) * 4;
        if (x < 19 || y < 19 || x >= 127 || y >= 127) {
          outside++;
          if (!d.subarray(i, i + 4).every(v => v === 255)) wrong++;
        } else if (x === 19 || x === 126 || y === 19 || y === 126 ||
                   (x >= 58 && x < 74 && y >= 72 && y < 74)) {
          walls++;
          if (d[i] || d[i + 1] || d[i + 2] || d[i + 3] !== 255) wrong++;
        }
      }

      // Use identical coordinates for every swatch so position-dependent
      // terrain marks cannot distinguish two otherwise identical floors.
      const swatches = Model.TERRAINS.map(terrain => {
        const cell = Model.makeCell(terrain.terrainId);
        cell.passable = true;
        cell.difficult = false;
        level.cells[2][2] = cell;
        const tile = Render2D.renderToCanvas(map, level, 34, { styleId: 'print', showGrid: false, labels: false });
        const pixels = tile.getContext('2d').getImageData(68, 68, 34, 34).data;
        const grey = [];
        for (let i = 0; i < pixels.length; i += 4) {
          grey.push(Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]));
        }
        const fill = Math.max(...grey);
        return { id: terrain.terrainId, fill, mask: grey.map(g => g < fill - 12) };
      });
      const near = [], failures = [];
      for (const [i, a] of swatches.entries()) for (const b of swatches.slice(i + 1)) {
        const gap = Math.abs(a.fill - b.fill);
        if (gap >= 8) continue;
        const different = a.mask.reduce((n, v, k) => n + (v !== b.mask[k]), 0);
        const label = a.id + '/' + b.id + ' (' + gap + ' grey levels, ' + different + ' mark pixels)';
        near.push(label);
        if (!different) failures.push(label);
      }
      return { outside, walls, wrong, near, failures, count: swatches.length };
    });
    console.log('Close grey pairs', paper.near.join(', '));
    assert.equal(paper.wrong, 0);
    assert.ok(paper.walls && paper.outside);
    assert.deepEqual(paper.failures, []);
    console.log('PASS', paper.count, 'floors,', paper.near.length, 'close pairs with distinct marks,',
      paper.outside, 'white outside pixels,', paper.walls, 'black wall pixels');

    // Outside walls (floor against empty space) are thinner than walls between two floor cells, and corners where they meet close.
    // Run at three scales, two of them with a fractional origin, so the device-pixel snapping is checked where it rounds both ways.
    for (const [Z, OX, OY] of [[32, 20, 20], [26, 20.4, 19.6], [70, 20.7, 20.3]]) {
      const thick = await page.evaluate(({ Z, OX, OY }) => {
        const { Model, Render2D } = Gridwalk, S = Math.ceil(Z * 8 + 60);
        const map = Model.makeMap({ width: 8, height: 8, settingId: 'dungeon' }), L = map.levels[0];
        for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = Model.makeCell('stone');
        for (let x = 1; x < 7; x++) Model.setEdge(L, x, 4, 'n', { type: 'wall' });   // an inner wall that runs into both side outside walls
        for (let y = 1; y < 7; y++) Model.setEdge(L, 6, y, 'w', { type: 'wall' });   // an inner wall that runs into the top and bottom outside walls
        Model.setEdge(L, 3, 1, 'n', { type: 'door', variant: 'wood' });              // a door in the top outside wall
        Model.setEdge(L, 2, 7, 'n', { type: 'window' });                             // a window in the bottom outside wall
        Model.setEdge(L, 1, 2, 'w', { type: 'door', variant: 'wood' });              // a door in the west outside wall
        Model.setEdge(L, 5, 4, 'n', { type: 'door', variant: 'wood' });              // a door in the inner wall
        const cv = document.createElement('canvas'); cv.width = cv.height = S;
        const ctx = cv.getContext('2d');
        Render2D.draw(ctx, S, S, { map, level: L, styleId: 'print', originX: OX, originY: OY, pxPerCell: Z, showGrid: false, dpr: 1, overlay: {} });
        const d = ctx.getImageData(0, 0, S, S).data, grey = (x, y) => d[(y * S + x) * 4], black = (x, y) => x >= 0 && y >= 0 && x < S && y < S && grey(x, y) < 40;
        const cx = (u) => Math.round(OX + u * Z), cy = (v) => Math.round(OY + v * Z);   // the device pixel a map position rounds to
        // How many black pixels in a row run through (x, y), going along dx, dy both ways.
        const thickAt = (x, y, dx, dy) => { let n = 0; for (let a = x, b = y; black(a, b); a += dx, b += dy) n++; for (let a = x - dx, b = y - dy; black(a, b); a -= dx, b -= dy) n++; return n; };
        const west = thickAt(cx(1) + 1, cy(5) + Math.round(Z / 2), 1, 0);   // across the west outside wall, in the middle of a cell
        const top = thickAt(cx(5) + Math.round(Z / 2), cy(1) + 1, 0, 1);     // down through the top outside wall, away from its door
        const inner = thickAt(cx(2) + Math.round(Z / 2), cy(4), 0, 1);       // down through the inner wall, away from its door
        // Each outside wall's outer face stays black from one corner to the next, even where an inner wall runs into it, and nothing sticks
        // out beyond it. That is a thin wall and a thick wall closing with no notch. Cells holding a door or window are skipped.
        const faces = {
          west: { at: () => { let x = cx(0); while (!black(x, cy(5) + 2)) x++; return x; }, along: (f, i) => [f, i], dir: [-1, 0], from: cy(1), to: cy(7), skip: (i) => i >= cy(2) && i < cy(3) },
          east: { at: () => { let x = cx(8); while (!black(x, cy(5) + 2)) x--; return x; }, along: (f, i) => [f, i], dir: [1, 0], from: cy(1), to: cy(7), skip: () => false },
          top: { at: () => { let y = cy(0); while (!black(cx(5) + 2, y)) y++; return y; }, along: (f, i) => [i, f], dir: [0, -1], from: cx(1), to: cx(7), skip: (i) => i >= cx(3) && i < cx(4) },
          bottom: { at: () => { let y = cy(8); while (!black(cx(5) + 2, y)) y--; return y; }, along: (f, i) => [i, f], dir: [0, 1], from: cx(1), to: cx(7), skip: (i) => i >= cx(2) && i < cx(3) },
        };
        let notch = 0, bump = 0;
        for (const f of Object.values(faces)) {
          const at = f.at();
          for (let i = f.from; i <= f.to; i++) {
            if (f.skip(i)) continue;
            const [px, py] = f.along(at, i), [ox, oy] = f.along(at + f.dir[0] + f.dir[1], i);
            if (!black(px, py)) notch++;
            if (black(ox, oy)) bump++;
          }
        }
        // A door in the outside wall: how many rows from its first to its last dark pixel, compared with the wall beside it.
        const dark = (x, y) => grey(x, y) < 110;
        const rowsOf = (x, y0, y1) => { let a = -1, b = -1; for (let y = y0; y <= y1; y++) if (dark(x, y)) { if (a < 0) a = y; b = y; } return b - a + 1; };
        const outDoor = rowsOf(cx(3) + Math.round(Z / 2), cy(1) - 12, cy(1) + 12), inDoor = rowsOf(cx(5) + Math.round(Z / 2), cy(4) - 12, cy(4) + 12);
        // The pieces of wall beside a door or window are cut on whole device pixels: down the column just inside each piece's end, every
        // pixel is black, or the paper white, or the floor grey, with no half-covered pixel on either face of the wall.
        const floorGrey = grey(cx(4), cy(2) + 5), fringe = [];
        const half = (g) => g > 8 && g < 200 && Math.abs(g - floorGrey) > 12;
        for (const [u, v] of [[3.06, 1], [2.06, 7], [2.94, 7]]) {   // beside the top door, and either side of the bottom window
          const x = Math.round(OX + u * Z);
          for (let y = cy(v) - Math.ceil(Z * 0.2); y <= cy(v) + Math.ceil(Z * 0.2); y++) if (half(grey(x, y))) fringe.push(grey(x, y));
        }
        let wdoor = 0;   // the west door: the row just beside it is cut cleanly too
        for (let x = cx(1) - 6; x <= cx(1) + 6; x++) if (half(grey(x, cy(2) + 1))) wdoor++;
        return { west, top, inner, notch, bump, outDoor, inDoor, fringe, wdoor };
      }, { Z, OX, OY });
      console.log('Print wall pixels at', Z, 'px a cell', thick);
      if (Z === 32) {
        assert.ok(thick.west >= 3 && thick.west <= 5, 'an outside wall is about 4 px at 32 px a cell: ' + thick.west);
        assert.ok(thick.inner >= 6 && thick.inner <= 7, 'an inner wall is about 6 px: ' + thick.inner);
        // Door outlines are anti-aliased at a fractional origin, so the leaf is measured only where the grid sits on whole pixels.
        assert.ok(thick.outDoor <= thick.west + 1, 'a door in an outside wall is no thicker than the wall beside it, give or take a pixel of outline: ' + thick.outDoor + ' against ' + thick.west);
        assert.ok(thick.outDoor < thick.inDoor, 'the outside door is slimmer than the inner door');
      }
      assert.ok(thick.west < thick.inner, 'an outside wall is thinner than an inner wall at ' + Z + ' px a cell: ' + thick.west + ' against ' + thick.inner);
      assert.equal(thick.top, thick.west, 'the top and west outside walls are the same width at ' + Z);
      assert.equal(thick.notch + thick.bump, 0, 'no outside wall has a notch or bump where an inner wall joins it at ' + Z + ': ' + thick.notch + ' notch, ' + thick.bump + ' bump pixels');
      assert.deepEqual(thick.fringe, [], 'no half-covered pixels beside an outside door or window at ' + Z);
      assert.equal(thick.wdoor, 0, 'no half-covered pixels across the wall beside the west door at ' + Z);
    }
    console.log('PASS outside walls are thinner than inner walls');

    // Open floor edges (#63): where nobody drew anything, Print draws a drop as a thin line with ticks into the empty side, and a drawn wall beside it stays thick. 27 px is a map on a
    // screen, 300 px a page at one inch a square. The north side of a room is half wall and half drop, and a second room has its north side on the edge of the map.
    for (const Z of [27, 300]) {
      const ink = await page.evaluate((Z) => {
        const { Model, Render2D } = Gridwalk;
        const room = (top) => {
          const map = Model.makeMap({ width: 8, height: 6, settingId: 'dungeon' }), L = map.levels[0];
          for (let y = top; y < 5; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = Model.makeCell('stone');
          for (let x = 1; x < 4; x++) Model.setEdge(L, x, top, 'n', { type: 'wall' });
          return { map, L };
        };
        const read = ({ map, L }) => {
          const cv = Render2D.renderToCanvas(map, L, Z, { styleId: 'print', showGrid: false, labels: false }), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
          const black = (x, y) => x >= 0 && y >= 0 && x < cv.width && y < cv.height && d[(y * cv.width + x) * 4] < 60;
          return { url: cv.toDataURL(), black };
        };
        /** How many black pixels stand in a column above and below the grid line at v, in squares. A tick can be one pixel wide, so of the three columns at u the one with the most ink counts. */
        const column = (seen, u, v, reach) => [-1, 0, 1].map((side) => {
          const x = Math.round(u * Z) + side, y = Math.round(v * Z); let above = 0, below = 0;
          for (let k = 1; k <= Math.round(reach * Z); k++) { if (seen.black(x, y - k)) above++; if (seen.black(x, y + k - 1)) below++; }
          return { above, below, all: above + below };
        }).reduce((most, c) => (c.all > most.all ? c : most));
        /** And in a window a square long along that line. */
        const along = (seen, from, v) => { let n = 0; for (let x = from * Z; x < (from + 1) * Z; x++) for (let y = Math.round((v - 0.3) * Z); y < Math.round((v + 0.3) * Z); y++) if (seen.black(x, y)) n++; return n; };
        const inner = room(1), walls = read(inner).url;
        inner.L.lighting.openEdges = false; const off = read(inner).url;
        inner.L.lighting.openEdges = true; const open = read(inner);
        let gap = 0; for (let x = Math.round(3.5 * Z); x <= Math.round(4.5 * Z); x++) if (!open.black(x, Z) && !open.black(x, Z - 1)) gap++;
        const border = room(0); border.L.lighting.openEdges = true; const top = read(border);
        // A wall that ends where a drop goes on is a dead end: it reaches half its own width past the corner. On the edge of the map the drop stands in, and a step joins it to the wall.
        const cap = Z >= 100 ? open.black(Math.round(4.045 * Z), Math.round(0.955 * Z)) : null, step = top.black(4 * Z, Math.round(0.11 * Z));
        // As the editor and TV mode draw it, with no band named and room round the level: a drop on the edge of the map stays on the grid line, in line with a wall there.
        const { map, L } = border, pad = Z, cv = document.createElement('canvas'); cv.width = 8 * Z + 2 * pad; cv.height = 6 * Z + 2 * pad;
        const c = cv.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
        Render2D.drawTile(c, { map, level: L, pxPerCell: Z, originX: pad, originY: pad, dpr: Math.max(1, Z / 40), styleId: 'print', showGrid: false, showLight: false, overlay: {} }, { x: 0, y: 0, w: cv.width, h: cv.height }, false);
        const d = c.getImageData(0, 0, cv.width, cv.height).data, black = (u, v) => d[(Math.round(v * Z + pad) * cv.width + Math.round(u * Z + pad)) * 4] < 60;
        const screen = { line: black(4 + 1 / 3, 0), tick: [-1, 0, 1].some((i) => black(4.5 + i / Z, -0.11)), in: black(4 + 1 / 3, 0.15) };
        return {
          cap, step, screen,
          same: walls === off, wall: column(open, 2.5, 1, 0.3), line: column(open, 4 + 1 / 3, 1, 0.3), tick: column(open, 4.5, 1, 0.3),
          wallInk: along(open, 2, 1), dropInk: along(open, 5, 1), gap, borderLine: column(top, 4 + 1 / 3, 0.15, 0.08), borderTick: column(top, 4.5, 0.15, 0.15),
        };
      }, Z);
      console.log('Print drop pixels at', Z, 'px a square', ink);
      assert.ok(ink.same, 'with the switch off the picture is as before');
      assert.ok(ink.wall.all >= 0.1 * Z, 'the drawn wall is thick at ' + Z + ': ' + ink.wall.all);
      assert.ok(ink.line.all >= 1 && ink.line.all <= Math.max(1, Math.round(0.06 * Z)) && ink.wall.all >= 2 * ink.line.all, 'a drop is a line under half the wall at ' + Z + ': ' + ink.line.all + ' against ' + ink.wall.all);
      assert.ok(ink.tick.above >= 0.11 * Z && ink.tick.below <= ink.line.all, 'its ticks point to the empty side, and only there, at ' + Z + ': ' + ink.tick.above + ' above, ' + ink.tick.below + ' below');
      assert.ok(ink.wallInk >= 1.8 * ink.dropInk, 'a square of wall holds far more ink than a square of drop at ' + Z + ': ' + ink.wallInk + ' against ' + ink.dropInk);
      assert.equal(ink.gap, 0, 'the drop meets the wall with no gap at ' + Z);
      assert.ok(ink.cap !== false, 'a wall that ends at a drop reaches half its own width past the corner, at ' + Z);
      assert.ok(ink.step, 'a step joins the wall on the edge of the map to the drop that stands in, at ' + Z);
      assert.deepEqual(ink.screen, { line: true, tick: true, in: false }, 'on screen a drop on the edge of the map stays in line with the wall, with its ticks outside, at ' + Z);
      assert.ok(ink.borderLine.all >= 1 && ink.borderTick.above >= 0.11 * Z, 'on the edge of the map the drop stands in, and its ticks are whole, at ' + Z + ': ' + ink.borderTick.above);
      // An L of floor has a corner where two drops tick into the same square. Only one of the two nearest ticks is drawn there, or they would close a little box.
      const corner = await page.evaluate((Z) => {
        const { Model, Render2D } = Gridwalk, map = Model.makeMap({ width: 8, height: 6, settingId: 'dungeon' }), L = map.levels[0];
        for (let y = 1; y < 5; y++) for (let x = 1; x < 7; x++) if (!(x > 3 && y > 2)) L.cells[y][x] = Model.makeCell('stone');
        L.lighting.openEdges = true;
        const cv = Render2D.renderToCanvas(map, L, Z, { styleId: 'print', showGrid: false, labels: false }), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        /** Whether any pixel within one pixel of (u, v), in squares, is black. */
        const black = (u, v) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => d[((Math.round(v * Z) + j) * cv.width + Math.round(u * Z) + i) * 4] < 60));
        return { upright: black(4.11, 3 + 1 / 6), level: black(4 + 1 / 6, 3.11), middle: black(4.11, 3.5), farEnd: black(4.11, 3 + 5 / 6) };
      }, Z);
      assert.deepEqual(corner, { upright: false, level: true, middle: true, farEnd: true }, 'the ticks do not close a box at an inside corner, at ' + Z);
    }
    console.log('PASS a drop prints as a thin line with ticks beside a thick wall');

    // A fence that goes on from a drop: its post lies over the end of the line, in Print and in Parchment.
    const posts = await page.evaluate(() => {
      const { Model, Render2D } = Gridwalk, Z = 300, out = {};
      for (const style of ['print', 'parchment']) {
        const map = Model.makeMap({ width: 7, height: 4, settingId: 'dungeon' }), L = map.levels[0], m = style === 'parchment' ? 1 : 0;
        for (let y = 1; y < 3; y++) for (let x = 1; x < 6; x++) L.cells[y][x] = Model.makeCell('stone');
        Model.setEdge(L, 4, 1, 'n', { type: 'window', variant: 'fence' });
        L.lighting.openEdges = true;
        const d = Render2D.renderToCanvas(map, L, Z, { styleId: style, showGrid: false, labels: false }).getContext('2d');
        // Just inside the post at the corner where the drop ends, on the drop's own line, and the same way along the drop, where only the line is. The darkest of a few pixels across the
        // line, because a line drawn by hand wavers.
        const darkest = (u) => { const px = d.getImageData(Math.round((u + m) * Z), (1 + m) * Z - 6, 1, 13).data; let least = 255; for (let i = 0; i < px.length; i += 4) least = Math.min(least, px[i]); return least; };
        out[style] = { post: darkest(3.94), line: darkest(3.75) };
      }
      return out;
    });
    console.log('Drop beside a fence post', posts);
    for (const [style, seen] of Object.entries(posts)) assert.ok(seen.post > 100 && seen.line < 100, style + ': the post of a fence covers the end of the drop: ' + JSON.stringify(seen));
    console.log('PASS the post of a fence lies over the end of a drop');

    // A page at one inch a square, through the Print dialog. The level is 10 squares high and all but fills the sheet, so the planner leaves a band narrower than a tick at its top and bottom.
    // The drop there still stands in line with the wall on the same edge: its ticks take the rest from the paper's margin.
    await page.evaluate(() => {
      const { Model, Editor } = Gridwalk, map = Model.makeMap({ name: 'Ledge', width: 6, height: 10, settingId: 'dungeon' }), L = map.levels[0];
      for (const row of L.cells) row.fill(Model.makeCell('stone'));
      for (let x = 0; x < 3; x++) Model.setEdge(L, x, 0, 'n', { type: 'wall' });
      L.lighting.openEdges = true;
      Editor.setMap(map);
    });
    await page.keyboard.press('Escape');
    await page.click('#btnFile'); await page.click('#btnPrintMap'); await page.waitForSelector('#print-preview');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#print-png')]);
    const png = require('fs').readFileSync(await file.path()).toString('base64');
    const sheet = await page.evaluate(async (png) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
      const cv = document.createElement('canvas'); cv.width = image.width; cv.height = image.height;
      const c = cv.getContext('2d'); c.drawImage(image, 0, 0);
      const d = c.getImageData(0, 0, cv.width, cv.height).data, black = (x, y) => d[(y * cv.width + x) * 4] < 60;
      /** The first run of black pixels down a column, within the top inch: its first and last row. */
      const run = (x) => { let a = 0; while (a < 300 && !black(x, a)) a++; let b = a; while (black(x, b + 1)) b++; return [a, b]; };
      // Six squares of 300 dots stand in the middle of the sheet. The wall is half way along the third square, the drop's line between two ticks and a tick in the fifth.
      const left = Math.round((cv.width - 6 * 300) / 2);
      return { wall: run(left + 750), line: run(left + 1300), tick: run(left + 1350) };
    }, png);
    console.log('Top of a page at one inch a square', sheet);
    const middle = ([a, b]) => (a + b) / 2;
    assert.ok(sheet.wall[1] - sheet.wall[0] >= 30 && sheet.line[1] - sheet.line[0] >= 8 && sheet.line[1] - sheet.line[0] <= 20, 'the page has a thick wall and a thin drop on its top edge: ' + JSON.stringify(sheet));
    assert.ok(Math.abs(middle(sheet.wall) - middle(sheet.line)) <= 3, 'on a page the drop on the edge of the map is in line with the wall: ' + JSON.stringify(sheet));
    assert.ok(sheet.line[0] - sheet.tick[0] >= 33, 'and its tick is whole: ' + JSON.stringify(sheet));
    console.log('PASS a page keeps a drop on the edge of the map in line with the wall');
    // With a margin of half an inch the ten squares fill the page from margin to margin, and there is no band at all. The ticks at the bottom are then cut short above the footer's letters,
    // which are grey: no black pixel stands in their rows. They end 53 dots under the map, and are 26 dots high.
    await page.click('#btnFile'); await page.click('#btnPrintMap'); await page.waitForSelector('#print-preview'); // saving closed the window
    await page.fill('#print-margin', '0.5'); await page.dispatchEvent('#print-margin', 'change'); await page.waitForTimeout(400);
    const [tight] = await Promise.all([page.waitForEvent('download'), page.click('#print-png')]);
    const foot = await page.evaluate(async (png) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
      const cv = document.createElement('canvas'); cv.width = image.width; cv.height = image.height;
      const c = cv.getContext('2d'); c.drawImage(image, 0, 0);
      const map = cv.height - 150, black = (y0, h) => { const d = c.getImageData(0, y0, cv.width, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 60) n++; return n; };
      return { height: cv.height, ticks: black(map + 10, 12), letters: black(map + 53 - 25, 25) };
    }, require('fs').readFileSync(await tight.path()).toString('base64'));
    console.log('Bottom of a page with no band', foot);
    assert.ok(foot.ticks > 100, 'the drop at the bottom of the page has ticks: ' + JSON.stringify(foot));
    assert.equal(foot.letters, 0, 'and none of them reaches the rows of the footer: ' + JSON.stringify(foot));
    console.log('PASS the ticks at the bottom of a page stay clear of the footer');
    await page.keyboard.press('Escape');
    await saveIconSheets(page);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
