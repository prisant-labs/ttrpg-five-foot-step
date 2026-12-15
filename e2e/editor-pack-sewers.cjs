const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await E2E.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve('dist-legacy/gridwalk.html')).href);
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
    await page.locator('#cv').click({ position: centre });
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
    assert.deepEqual(errors, []);
    console.log('Sewers and Dungeon picker groups, pump search, stamp, catwalk approach and five review images passed.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
