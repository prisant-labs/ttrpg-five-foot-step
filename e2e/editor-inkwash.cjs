// Inkwash belongs to the browser. Compare the actual Player download against a
// separate level built with ordinary walls and fences and no private information.
const E2E = require('./browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await E2E.launch([], { software: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await E2E.openEditor(page);
    await page.click('#new-style');
    assert.equal(await page.innerText('.sdd-list [data-style="inkwash"] b'), 'Inkwash');
    await page.click('.sdd-list [data-style="inkwash"]');
    await page.click('#new-create');
    const pref = () => page.evaluate(() => JSON.parse(localStorage.getItem('gridwalk.style')));
    const bytes = () => page.evaluate(() => JSON.stringify(Gridwalk.Editor.state.map));
    const choose = async (id) => {
      await page.click('#btnStyle');
      await page.click('#styleMenu [data-style="' + id + '"]');
    };
    assert.equal(await pref(), 'inkwash');
    await choose('tactical');
    const before = await bytes();
    await choose('inkwash');
    assert.equal(await pref(), 'inkwash');
    assert.equal(await bytes(), before);
    await E2E.reloadEditor(page);
    await page.keyboard.press('Escape'); // Close Home or New map on a fresh profile.
    assert.equal(await page.evaluate(() => Gridwalk.Editor.state.styleId), 'inkwash');
    console.log('PASS New map, Style, preference, unchanged map bytes and reload');

    await page.evaluate(() => {
      const { Model: M, Editor } = Gridwalk;
      const room = (secret) => {
        const map = M.makeMap({ settingId: 'village', width: 10, height: 12 }), L = map.levels[0];
        for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) L.cells[y][x] = M.makeCell('grass');
        [null, 'fence', 'railing', 'hedge'].forEach((variant, i) => {
          const plain = variant ? { type: 'window', variant } : { type: 'wall' };
          for (let x = 1; x < 9; x++) M.setEdge(L, x, 2 + 2 * i, 'n', secret && x === 4 ? { type: 'secret' } : plain);
        });
        // A missing or extra bank at a hidden opening would give it away.
        for (const [i, terrain] of ['water', 'cobblestone', 'dirt', 'shallows'].entries()) {
          for (let x = 2; x < 8; x++) L.cells[2 + 2 * i][x] = M.makeCell(terrain);
        }
        const chest = M.makeObject('chest', 6, 9);
        L.objects.push(chest);
        if (secret) {
          chest.props.label = 'Hidden treasure';
          L.objects.push(M.makeObject('note_pin', 2, 9), M.makeObject('spike_trap', 3, 9));
          L.cells[9][4].note = 'Trap';
        }
        return map;
      };
      window.plain = room(false);
      Editor.setMap(room(true));
    });
    await page.click('#btnFile'); await page.click('#btnExportPlayer');
    assert.equal(await page.inputValue('#exp-style'), 'inkwash');
    assert.ok(await page.isChecked('#exp-player'));
    await page.selectOption('#exp-ppc', '32');
    assert.match(await page.innerText('#exp-size'), /384 x 448 px/);
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PNG', exact: true }).filter({ visible: true }).click();
    const png = fs.readFileSync(await (await pending).path()).toString('base64');
    const diff = await page.evaluate(async (data) => {
      const { Editor, Render2D: R } = Gridwalk;
      const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
      const cv = document.createElement('canvas'); cv.width = image.width; cv.height = image.height;
      cv.getContext('2d').drawImage(image, 0, 0);
      const draw = (m) => R.renderToCanvas(m, m.levels[0], 32, { styleId: 'inkwash', wholeTokens: true });
      const pixels = (v) => v.getContext('2d').getImageData(0, 0, v.width, v.height).data;
      const ref = pixels(draw(window.plain));
      const count = (v) => pixels(v).reduce((n, value, i) => n + (value !== ref[i]), 0);
      return [cv.width, cv.height, count(cv), count(draw(Editor.state.map))];
    }, png);
    console.log('Player PNG width, height, differing bytes against plain map for Player and DM', diff);
    assert.deepEqual(diff.slice(0, 3), [384, 448, 0]); assert.ok(diff[3] > 0);
    await page.click('#btnFile'); await page.click('#btnPrintMap');
    const card = page.locator('.print-looks [data-style="inkwash"]');
    await card.click(); assert.equal(await card.getAttribute('aria-pressed'), 'true');
    assert.ok(await card.locator('canvas').isVisible());
    console.log('PASS Export, secrets in walls and three kinds of fence, notes, hidden trap and one-inch print');

    const rings = await page.evaluate(() => {
      const { Model: M, Render2D: R } = Gridwalk;
      const m = M.makeMap({ width: 8, height: 6 }), L = m.levels[0];
      return ['foe', 'ally', 'neutral'].map((side) => {
        const o = M.makeObject('guard', 3, 2); o.props.side = side; L.objects = [o];
        const cv = R.renderToCanvas(m, L, 64, { styleId: 'inkwash', labels: false });
        const d = cv.getContext('2d').getImageData(4 * 64, 3 * 64, 64, 64).data;
        // Only the coloured stroke. Omit the ally stripe, the gaps and the dark keyline.
        const sum = [0, 0, 0]; let n = 0;
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
          if (Math.abs(Math.hypot(x - 31.5, y - 31.5) - 64 * 0.43) > 2.5) continue;
          const i = (64 * y + x) * 4, rgb = [d[i], d[i + 1], d[i + 2]];
          if (Math.max(...rgb) - Math.min(...rgb) < 75) continue;
          rgb.forEach((v, j) => { sum[j] += v; }); n++;
        }
        return { side, n, rgb: sum.map((v) => Math.round(v / n)) };
      });
    });
    console.log('Ring samples', rings);
    // Demand broad coloured bands (over a quarter of the sampled annulus), and
    // a gap of at least 100 on a 0..255 channel, far more than paper grain can add.
    for (const a of rings) {
      assert.ok(a.n >= 220);
      for (const b of rings) if (a !== b) assert.ok(a.rgb.some((v, j) => Math.abs(v - b.rgb[j]) >= 100));
    }
    assert.deepEqual(errors, []);
    console.log('PASS all three side rings');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
