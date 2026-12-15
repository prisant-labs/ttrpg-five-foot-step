// Review images for settings added after the original library.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const E2E = require('./browser.cjs');
const base = require('../tests/content/base.json');

async function main() {
  const out = path.resolve('e2e/out');
  fs.mkdirSync(out, { recursive: true });
  const browser = await E2E.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve('dist-legacy/gridwalk.html')).href);
    await page.click('#new-create');
    const ids = await page.evaluate(baseIds => Gridwalk.Model.SETTINGS.map(s => s.settingId).filter(id => !baseIds.includes(id)), base.settings);
    for (const id of ids) {
      await page.evaluate(id => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap(id, 'gridwalk')), id);
      for (const style of ['tactical', 'parchment', 'painted']) {
        const data = await page.evaluate(style => {
          const map = Gridwalk.Editor.state.map;
          return Gridwalk.Render2D.renderToCanvas(map, map.levels[0], 24, { styleId: style }).toDataURL();
        }, style);
        fs.writeFileSync(path.join(out, id + '-' + style + '.png'), Buffer.from(data.split(',')[1], 'base64'));
      }
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => Gridwalk.Raycaster.isActive());
      for (const [detail, rows] of [['normal', 380], ['high', 720]]) {
        await page.evaluate(([d, r]) => Gridwalk.Raycaster.setDetail(d, { adapt: false, rows: r }), [detail, rows]);
        await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0);
        await page.locator('#fpWrap').screenshot({ path: path.join(out, id + '-walk-' + detail + '.png') });
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !Gridwalk.Raycaster.isActive());
      console.log('Reviewed views written for ' + id);
    }
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
