// Browser check of the phase 1 editor. Run `npm run build-legacy` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  const save = async (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
  await page.click('text=Create map');
  // 1. every new object, in three styles
  for (const style of ['tactical', 'parchment', 'painted']) {
    await save('x-icons-' + style + '.png', await G((style) => {
      const { Model } = Gridwalk, items = Model.CATALOG.filter((e) => e.placement !== 'edge').slice(43 - 6), cols = 13, map = Model.makeMap({ settingId: 'town', width: cols * 3 + 1, height: Math.ceil(items.length / cols) * 4 + 1 }), L = map.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
      items.forEach((e, i) => { const o = Model.makeObject(e.typeId, 1 + (i % cols) * 3, 1 + Math.floor(i / cols) * 4, 0); o.props.label = e.typeId.slice(0, 9); L.objects.push(o); });
      L.lighting.ambient = 0.9;
      return Gridwalk.Render2D.renderToCanvas(map, L, 34, { styleId: style, showLight: false }).toDataURL();
    }, style));
  }
  // 2. sprites
  await save('x-sprites.png', await G(() => {
    const ids = Gridwalk.Model.CATALOG.filter((e) => e.sprite3d.kind === 'billboard').map((e) => e.typeId).slice(34), cols = 12, cv = document.createElement('canvas'); cv.width = cols * 100; cv.height = Math.ceil(ids.length / cols) * 116;
    const c = cv.getContext('2d'); c.fillStyle = '#3a3d46'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false; c.font = '11px sans-serif'; c.fillStyle = '#fff';
    ids.forEach((id, i) => { const x = (i % cols) * 100 + 4, y = Math.floor(i / cols) * 116 + 4; c.drawImage(Gridwalk.Raycaster.spriteCanvas(id), x, y, 92, 92); c.fillText(id.slice(0, 15), x, y + 106); });
    return cv.toDataURL();
  }));
  // 3. prebuilts
  await save('x-prefabs.png', await G(() => {
    const L = window.Library || null; return null;
  }) || await G(() => {
    const lib = Gridwalk.Library, cols = 8, cw = 240, ch = 250, cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = Math.ceil(lib.PREFABS.length / cols) * ch;
    const c = cv.getContext('2d'); c.fillStyle = '#16181d'; c.fillRect(0, 0, cv.width, cv.height); c.font = '13px sans-serif';
    lib.PREFABS.forEach((d, i) => { const pf = lib.get(d.id, 0, 'grass'), lv = lib.toLevel(pf), img = Gridwalk.Render2D.renderToCanvas({ settingId: 'town', gridFeetPerCell: 5, levels: [lv] }, lv, 24, { styleId: 'tactical', labels: false, showLight: false }); const x = (i % cols) * cw + 8, y = Math.floor(i / cols) * ch + 6; c.drawImage(img, x, y); c.fillStyle = '#fff'; c.fillText(d.name, x, y + ch - 20); });
    return cv.toDataURL();
  }));
  // 4. every new setting, generated, in tactical and painted
  for (const style of ['tactical', 'painted']) {
    await save('x-settings-' + style + '.png', await G((style) => {
      const ids = Gridwalk.Model.SETTINGS.slice(7).map((s) => s.settingId), cols = 7, cell = 300, cv = document.createElement('canvas'); cv.width = cols * cell; cv.height = Math.ceil(ids.length / cols) * (cell + 18);
      const c = cv.getContext('2d'); c.fillStyle = '#101114'; c.fillRect(0, 0, cv.width, cv.height); c.font = '13px sans-serif';
      ids.forEach((id, i) => { const m = Gridwalk.Generators.newMap(id, 'show', { levels: Gridwalk.Generators.defaultLevels(id) }), L = m.levels.find((l) => l.objects.some((o) => o.typeId === 'player_start')), img = Gridwalk.Render2D.renderToCanvas(m, L, 10, { styleId: style, labels: false }); const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18); c.drawImage(img, x, y, cell, cell * img.height / img.width); c.fillStyle = '#fff'; c.fillText(id, x + 4, y + cell + 13); });
      return cv.toDataURL();
    }, style));
  }
  const checks = await G(() => Gridwalk.IO.selfCheck());
  log('selfcheck', checks.map((r) => (r.ok ? 'ok ' : 'FAIL ') + r.name.slice(0, 70)));
  for (const r of checks) if (!r.ok) { console.error('SELF-CHECK FAILED: ' + r.name + ' -> ' + (r.detail || '(no detail)')); process.exitCode = 1; }
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
