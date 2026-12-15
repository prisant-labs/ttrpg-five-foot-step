// Paper output through the same style buttons and PNG download that the DM uses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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
    await page.goto(pathToFileURL(path.resolve('dist-legacy/gridwalk.html')).href);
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
    assert.equal(await page.locator('#styleMenu .style-row').count(), 4);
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
    assert.deepEqual(await page.locator('#exp-style option').allInnerTexts(), ['Tactical', 'Parchment', 'Painted', 'Print (beta)']);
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
    const thick = await page.evaluate(() => {
      const { Model, Render2D } = Gridwalk, Z = 32, OX = 20, OY = 20;
      const map = Model.makeMap({ width: 8, height: 8, settingId: 'dungeon' }), L = map.levels[0];
      for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = Model.makeCell('stone');
      for (let x = 1; x < 7; x++) Model.setEdge(L, x, 4, 'n', { type: 'wall' });   // an inner wall that runs into both outside walls
      Model.setEdge(L, 3, 1, 'n', { type: 'door', variant: 'wood' });              // a door in the outside wall
      Model.setEdge(L, 5, 4, 'n', { type: 'door', variant: 'wood' });              // a door in the inner wall
      const cv = document.createElement('canvas'); cv.width = cv.height = 300;
      const ctx = cv.getContext('2d');
      Render2D.draw(ctx, 300, 300, { map, level: L, styleId: 'print', originX: OX, originY: OY, pxPerCell: Z, showGrid: false, dpr: 1, overlay: {} });
      const d = ctx.getImageData(0, 0, 300, 300).data, black = (x, y) => d[(y * 300 + x) * 4] < 40 && d[(y * 300 + x) * 4 + 3] === 255;
      // How many black pixels in a row run through (x, y), going along dx, dy both ways.
      const thickAt = (x, y, dx, dy) => { let n = 0; for (let a = x, b = y; black(a, b); a += dx, b += dy) n++; for (let a = x - dx, b = y - dy; black(a, b); a -= dx, b -= dy) n++; return n; };
      const west = thickAt(OX + Z, OY + 3 * Z + 16, 1, 0);          // across the west outside wall, in the middle of a cell
      const top = thickAt(OX + 5 * Z + 16, OY + Z, 0, 1);           // down through the top outside wall, away from its door
      const inner = thickAt(OX + 2 * Z + 16, OY + 4 * Z, 0, 1);     // down through the inner wall, away from its door
      // The west outside wall's outer face (x = OX + Z - 2) stays black from its top corner to its bottom corner, even where the inner wall
      // runs into it, and nothing sticks out beyond it. That is a corner of a thin wall and a thick wall closing with no notch.
      let notch = 0, bump = 0;
      for (let y = OY + Z - 2; y <= OY + 7 * Z + 1; y++) { if (!black(OX + Z - 2, y)) notch++; if (black(OX + Z - 3, y)) bump++; }
      // A door in the outside wall: how many rows from its first to its last dark pixel, compared with the wall beside it.
      const dark = (x, y) => d[(y * 300 + x) * 4] < 110;
      const rowsOf = (x, y0, y1) => { let a = -1, b = -1; for (let y = y0; y <= y1; y++) if (dark(x, y)) { if (a < 0) a = y; b = y; } return b - a + 1; };
      const outDoor = rowsOf(OX + 3 * Z + 16, OY + Z - 12, OY + Z + 12), inDoor = rowsOf(OX + 5 * Z + 16, OY + 4 * Z - 12, OY + 4 * Z + 12);
      return { west, top, inner, notch, bump, outDoor, inDoor };
    });
    console.log('Print wall pixels', thick);
    assert.ok(thick.west >= 3 && thick.west <= 5, 'an outside wall is about 4 px at 32 px a cell: ' + thick.west);
    assert.ok(thick.inner >= 6 && thick.inner <= 7, 'an inner wall is about 6 px: ' + thick.inner);
    assert.equal(thick.top, thick.west, 'the top and west outside walls are the same width');
    assert.equal(thick.notch + thick.bump, 0, 'the outside wall has no notch or bump where the inner wall joins it: ' + thick.notch + ' notch, ' + thick.bump + ' bump pixels');
    assert.ok(thick.outDoor <= thick.west + 1, 'a door in an outside wall is no thicker than the wall beside it, give or take a pixel of outline: ' + thick.outDoor + ' against ' + thick.west);
    assert.ok(thick.outDoor < thick.inDoor, 'the outside door is slimmer than the inner door');
    console.log('PASS outside walls are thinner than inner walls');
    await saveIconSheets(page);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
