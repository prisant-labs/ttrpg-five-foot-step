// Browser check of the phase 1 editor. Run `npm run build-legacy` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  await page.screenshot({ path: 'e2e/out/y1-newmap.png' });
  log('setting-cards', await page.locator('.setting-card').count());
  await page.click('.setting-card:has-text("Deep forest")'); await page.check('#new-gen'); await page.fill('#new-seed', 'demo'); await page.selectOption('#new-density', 'busy');
  await page.click('text=Create map'); await page.waitForTimeout(700);
  log('map', await G(() => { const m = Gridwalk.Editor.state.map; return [m.settingId, m.levels.length, m.levels[0].objects.length]; }));
  // prebuilts tab, pick a tavern, stamp it, undo it
  await page.click('.lib-tabs button:has-text("Prebuilts")'); await page.waitForTimeout(500);
  log('prefab-items', await page.locator('.cat-item.pre').count());
  await page.screenshot({ path: 'e2e/out/y2-prebuilts.png' });
  await page.click('.cat-item.pre:has-text("Tavern common room")');
  const box = await page.locator('#cv').boundingBox(), before = await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(200);
  await page.keyboard.press('r'); await page.waitForTimeout(200);
  await page.screenshot({ path: 'e2e/out/y3-ghost.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(400);
  const after = await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  log('stamped', [after !== before, await G(() => Gridwalk.Editor.state.map.levels[0].objects.filter((o) => o.typeId === 'keg_rack').length), await G(() => Gridwalk.History.sizes())]);
  await page.screenshot({ path: 'e2e/out/y4-stamped.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  log('undo-restores', (await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)))) === before);
  await page.keyboard.press('Control+y');
  log('redo-restores', (await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)))) === after);
  log('roundtrip', await G(() => Gridwalk.Model.roundTripOk(Gridwalk.Editor.state.map)));
  // generate panel options
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(box.x + 6, box.y + 6);
  log('gen-controls', [await page.locator('#gen-density').count(), await page.locator('#gen-hazards').count()]);
  // first person in a handful of new settings
  for (const id of ['forest', 'tundra', 'tower', 'graveyard', 'volcanic', 'coast', 'castle', 'icecave']) {
    await G((id) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(id) && Gridwalk.Generators.SAMPLES.some((s) => s.id === id) ? Gridwalk.Generators.sample(id) : Gridwalk.Generators.newMap(id, 'fp', { levels: 1 })), id);
    await page.keyboard.press('Tab'); await page.waitForTimeout(900);
    await G(() => { const d = Gridwalk.Raycaster.debug(); let best = null; for (let a = 0; a < 6.28; a += 0.4) { let n = 0; while (n < 12 && Gridwalk.Raycaster.canStand(d.x + Math.cos(a) * n * 0.5, d.y + Math.sin(a) * n * 0.5)) n++; if (!best || n > best.n) best = { a, n }; } Gridwalk.Raycaster.poke({ a: best.a }); });
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'e2e/out/y-fp-' + id + '.png' });
    log('fp-' + id, await G(() => { const d = Gridwalk.Raycaster.debug(); return [Math.round(d.fps), d.sprites]; }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  }
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
