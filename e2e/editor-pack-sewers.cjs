const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E2E = require('./browser.cjs');

const pieces = [
  ['sluice_wheel', 'Sluice wheel'], ['pump_cylinder', 'Pump cylinder'],
  ['outfall_pipe', 'Outfall pipe'], ['silt_fan', 'Silt fan'],
];
const out = path.resolve('e2e/out');

async function blank(page, settingId) {
  await page.evaluate(id => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({
    settingId: id, name: 'Pump house review', width: 9, height: 8,
  })), settingId);
}

async function checkGroup(page, group, title) {
  for (const [id, name] of pieces) {
    await page.fill('#catalogSearch', name);
    const item = page.locator('#catalog [data-type-id="' + id + '"]');
    await item.waitFor({ state: 'visible' });
    assert.equal(await item.count(), 1, name);
    assert.equal(await item.evaluate(el => el.closest('.lib-group').dataset.group), group, name);
    assert.equal(await page.locator('.cat-head[data-group="' + group + '"] span').innerText(), title);
    assert.equal(await page.locator('.lib-group[data-group="picks"] [data-type-id="' + id + '"]').count(), 0);
  }
}

const machines = ['sluice_wheel', 'pump_cylinder', 'outfall_pipe'];

// The room stamped at each quarter turn, then walked: no machine's square can be stood on, and W from the square beside each one
// moves the walker up to it and no further (issue #185). First person has its own collision, so this asks the walker, not the core.
async function checkMachinesBlock(page) {
  const layouts = new Set();
  for (const turn of [0, 1, 2, 3]) {
    await blank(page, 'sewer');
    await page.evaluate(t => { Gridwalk.Editor.pickPrefab('pump_house'); Gridwalk.Editor.state.prefabRot = t; }, turn);
    const centre = await page.evaluate(() => {
      const { ox, oy, zoom } = Gridwalk.Editor.state.view;
      return { x: ox + 4.5 * zoom, y: oy + 4 * zoom };
    });
    await page.click('#cv', { position: centre });
    await page.focus('#cv');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0);
    const found = await page.evaluate(ids => {
      const { Editor, Model, Raycaster } = Gridwalk, L = Editor.level();
      return ids.map(id => {
        const o = L.objects.find(q => q.typeId === id);
        if (!o) return { id };
        const [w, h] = Model.effSize(o), cells = [];
        for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) cells.push([x, y]);
        const inside = (x, y) => cells.some(c => c[0] === x && c[1] === y);
        let beside = null;
        for (const [x, y] of cells) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nx = x + dx, ny = y + dy, edge = Model.getEdge(L, Math.max(x, nx), Math.max(y, ny), dx ? 'w' : 'n');
          if (!beside && !inside(nx, ny) && !edge && Raycaster.canStand(nx + 0.5, ny + 0.5)) beside = { x: nx + 0.5, y: ny + 0.5, dx: -dx, dy: -dy };
        }
        return { id, beside, stands: cells.filter(([x, y]) => Raycaster.canStand(x + 0.5, y + 0.5)).length };
      });
    }, machines);
    layouts.add(await page.evaluate(ids => Gridwalk.Editor.level().objects.filter(o => ids.includes(o.typeId)).map(o => o.typeId + o.x + ',' + o.y + ',' + o.rotation).sort().join(), machines));
    for (const m of found) {
      assert.ok(m.beside, m.id + ' at turn ' + turn + ': no open square beside it');
      assert.equal(m.stands, 0, m.id + ' at turn ' + turn + ': squares of the machine that can be stood on');
      const { x, y, dx, dy } = m.beside;
      await page.evaluate(p => Gridwalk.Raycaster.poke(p), { x, y, a: Math.atan2(dy, dx), pitch: 0, vx: 0, vy: 0 });
      // How far the walker is from the machine's edge of the square: 0.5 at the start, and below 0 once inside the machine.
      const gap = () => page.evaluate(([x, y, dx, dy]) => { const p = Gridwalk.Raycaster.debug(); return 0.5 - ((p.x - x) * dx + (p.y - y) * dy); }, [x, y, dx, dy]);
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(([x, y, dx, dy]) => { const p = Gridwalk.Raycaster.debug(); return (p.x - x) * dx + (p.y - y) * dy > 0.15; }, [x, y, dx, dy], { timeout: 8000 });
        // twelve more frames with W held: a walker that nothing stops would be well inside by then
        await page.evaluate(() => new Promise(done => { let n = 12; const next = () => (n-- ? requestAnimationFrame(next) : done()); next(); }));
      } finally {
        await page.keyboard.up('w');
      }
      const d = await gap(); // the walker's radius is 0.22 of a square
      assert.ok(d >= 0.21 && d <= 0.35, m.id + ' at turn ' + turn + ': the walker ended ' + d.toFixed(3) + ' of a square from the machine');
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !Gridwalk.Raycaster.isActive());
  }
  assert.equal(layouts.size, 4, 'the four quarter turns place the machines in four different ways');
  console.log('the three pump room machines stop the walker at all four quarter turns (12 walks).');
}

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await E2E.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await E2E.openEditor(page);
    await page.click('#new-create');
    await blank(page, 'sewer');
    await page.click('#rail .ri[data-tool="object"]');
    await checkGroup(page, 'rest', 'Everything else');
    await blank(page, 'dungeon');
    await checkGroup(page, 'other', 'Usually in other settings');

    await blank(page, 'sewer');
    await page.click('#rail .ri[data-tool="prefab"]');
    await page.fill('#catalogSearch', 'pump');
    await page.click('.cat-grid[data-sub="pre:Dungeon"] [data-prefab-id="pump_house"]');
    const centre = await page.evaluate(() => {
      const { ox, oy, zoom } = Gridwalk.Editor.state.view;
      return { x: ox + 4.5 * zoom, y: oy + 4 * zoom };
    });
    // page.click, not a locator's click: the shared setup (browser.cjs) forces only the page's own pointer calls in WebKit (issue #185).
    await page.click('#cv', { position: centre });
    const ids = await page.evaluate(() => Gridwalk.Editor.level().objects.map(o => o.typeId));
    for (const [id] of pieces) assert.ok(ids.includes(id), 'stamped ' + id);

    for (const style of ['tactical', 'parchment', 'painted']) {
      const png = await page.evaluate(styleId => {
        const { Editor, Render2D } = Gridwalk;
        return Render2D.renderToCanvas(Editor.state.map, Editor.level(), 72, { styleId, labels: false }).toDataURL();
      }, style);
      fs.writeFileSync(path.join(out, 'pump-house-' + style + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    }

    await page.evaluate(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
    await page.focus('#cv');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0);
    const nearBank = await page.evaluate(() => {
      const wheel = Gridwalk.Editor.level().objects.find(o => o.typeId === 'sluice_wheel');
      const startX = wheel.x - 4.5;
      Gridwalk.Raycaster.pinClock(0);
      Gridwalk.Raycaster.poke({ x: startX, y: wheel.y + 0.5, a: 0, pitch: 0, vx: 0, vy: 0 });
      return startX;
    });
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(start => Gridwalk.Raycaster.debug().x >= start + 1.52, nearBank);
    } finally {
      await page.keyboard.up('w');
    }
    // Both detail levels see the same frame from the first brick over the channel.
    await page.evaluate(x => Gridwalk.Raycaster.poke({ x: x + 1.65, vx: 0, vy: 0 }), nearBank);
    // Look down the crossing with the normal drag gesture so the first-use hint clears the wheel.
    const view = await page.locator('#fp').boundingBox();
    const lookX = view.x + view.width * 0.25, lookY = view.y + view.height * 0.4;
    await page.mouse.move(lookX, lookY);
    await page.mouse.down();
    await page.mouse.move(lookX, lookY + 100, { steps: 4 });
    await page.mouse.up();
    await page.locator('#fpMouse').waitFor({ state: 'hidden' });
    for (const [detail, rows] of [['normal', 380], ['high', 720]]) {
      await page.evaluate(([d, r]) => Gridwalk.Raycaster.setDetail(d, { adapt: false, rows: r }), [detail, rows]);
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0);
      await page.evaluate(() => Gridwalk.Raycaster.renderOnce());
      await page.locator('#fp').screenshot({ path: path.join(out, 'pump-house-walk-' + detail + '.png') });
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !Gridwalk.Raycaster.isActive());
    await checkMachinesBlock(page);
    assert.deepEqual(errors, []);
    console.log('Sewers and Dungeon picker groups, pump search, stamp, catwalk approach and five review images passed.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
