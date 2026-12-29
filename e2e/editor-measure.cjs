// Browser check of the Measure tool in the phase 1 editor, using real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
// The map style is chosen in the Display panel on the map (menu plan slice 3): open it, click the style, close it with Esc.
const pickStyle = async (p, id) => { await p.click('#btnStyle'); await p.click('#styleMenu .style-row[data-style="' + id + '"]'); };
const fs = require('fs'), path = require('path');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page);
  const G = (fn, arg) => page.evaluate(fn, arg);
  await page.click('#new-blank'); await page.click('#new-create'); await page.waitForTimeout(200);
  const box = await page.locator('#cv').boundingBox();
  const cellPt = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
  const drag = async (a, b, opts = {}) => {
    const p = await cellPt(...a), q = await cellPt(...b);
    await page.mouse.move(p.x, p.y);
    if (opts.key) await page.keyboard.down(opts.key);
    await page.mouse.down(); await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 5 }); await page.mouse.move(q.x, q.y, { steps: 5 });
    if (!opts.hold) { await page.mouse.up(); if (opts.key) await page.keyboard.up(opts.key); }
  };
  const label = () => G(() => { const E = Gridwalk.Editor, m = E.state.measure; return m ? Gridwalk.Render2D.measureLabel(E.state.map, m) : null; });
  const histSize = () => G(() => { const s = Gridwalk.History.sizes(); return s.undo + ':' + s.redo; });
  const exportPng = async (player) => {
    await page.click('#btnFile'); await page.click('#btnExport'); await page.selectOption('#exp-ppc', '32'); await page.selectOption('#exp-style', 'tactical');
    if (player) await page.check('#exp-player');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
    const f = path.resolve('e2e/out/measure-export-' + Date.now() + '-' + (player ? 'player' : 'dm') + '.png'); await dl.saveAs(f);
    const bytes = fs.readFileSync(f); fs.unlinkSync(f); return bytes;
  };

  // A room to measure across.
  await page.keyboard.press('m'); await drag([1.5, 1.5], [14.5, 10.5]);
  await page.keyboard.press('v'); await page.keyboard.press('Escape');
  const undoBefore = await histSize();

  // Key T picks the tool, and the tool panel shows it.
  await page.keyboard.press('t');
  check('T picks the Measure tool', (await G(() => Gridwalk.Editor.state.tool)) === 'measure');
  check('Measure is on the map\'s top left', (await page.locator('#quickTools button', { hasText: 'Measure' }).count()) === 1);
  check('Help lists the T shortcut', await (async () => { await page.keyboard.press('?'); const t = await page.locator('.modal dl.keys').innerText(); await page.keyboard.press('Escape'); return /Measure/.test(t); })());

  // A 3-square diagonal drag reads 15 ft, 3 squares.
  await drag([2.5, 2.5], [5.5, 5.5]);
  check('3-square diagonal reads "15 ft · 3 squares"', (await label()) === '15 ft · 3 squares', await label());
  const m1 = await G(() => Gridwalk.Editor.state.measure);
  check('line runs cell centre to cell centre', m1.x0 === 2 && m1.y0 === 2 && m1.x1 === 5 && m1.y1 === 5 && !m1.radius, m1);
  await page.mouse.move(box.x + 5, box.y + 5); await page.waitForTimeout(100);
  check('measurement stays after the drag ends', (await label()) === '15 ft · 3 squares');

  // A straight drag reads feet and squares.
  await drag([2.5, 8.5], [9.5, 8.5]);
  check('7-square straight drag reads "35 ft · 7 squares"', (await label()) === '35 ft · 7 squares', await label());

  // Not map data: no history, not in the saved map, not in autosave JSON.
  check('measurement adds nothing to undo history', (await histSize()) === undoBefore, await histSize());
  check('measurement is not in the saved map', !(await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)).toLowerCase().includes('measure'))));

  // Space+drag still pans, and leaves the measurement alone.
  const v0 = await G(() => Object.assign({}, Gridwalk.Editor.state.view));
  await page.keyboard.down(' ');
  const pa = await cellPt(12, 4); await page.mouse.move(pa.x, pa.y); await page.mouse.down(); await page.mouse.move(pa.x + 60, pa.y + 40, { steps: 5 }); await page.mouse.up();
  await page.keyboard.up(' ');
  const v1 = await G(() => Object.assign({}, Gridwalk.Editor.state.view));
  check('Space+drag still pans the view', Math.abs(v1.ox - v0.ox - 60) < 2 && Math.abs(v1.oy - v0.oy - 40) < 2, [v0, v1]);
  check('panning keeps the measurement', (await label()) === '35 ft · 7 squares');
  await page.keyboard.press('0'); await page.waitForTimeout(250);

  // Export with a measurement on screen, then without: the files must be identical.
  // The canvas repaints in requestAnimationFrame, and headless WebKit can withhold frames: take each shot once it differs from the one before the action.
  const shotUntilDiffers = async (base) => { let s = await page.screenshot({ clip: box }); const t0 = Date.now(); while (s.equals(base) && Date.now() - t0 < 5000) { await page.waitForTimeout(100); s = await page.screenshot({ clip: box }); } return s; };
  const preDrag = await page.screenshot({ clip: box });
  await drag([2.5, 2.5], [8.5, 6.5]);
  const onScreen = await shotUntilDiffers(preDrag);
  const dmWith = await exportPng(false), playerWith = await exportPng(true);
  await page.keyboard.press('Escape'); // the canvas repaints on a later frame (WebKit shows the old frame at first), so the shot waits for a change
  check('Esc clears the measurement', (await G(() => Gridwalk.Editor.state.measure)) === null);
  const offScreen = await shotUntilDiffers(onScreen);
  check('the screen differs with a measurement drawn (so the export check can catch a leak)', !onScreen.equals(offScreen));
  const dmWithout = await exportPng(false), playerWithout = await exportPng(true);
  check('exported PNG has no measurement', dmWith.equals(dmWithout), [dmWith.length, dmWithout.length]);
  check('player copy has no measurement', playerWith.equals(playerWithout), [playerWith.length, playerWithout.length]);

  // Shift+drag draws a radius outline.
  const preRadius = await page.screenshot({ clip: box });
  await drag([7.5, 5.5], [10.5, 5.5], { key: 'Shift' });
  const m2 = await G(() => Gridwalk.Editor.state.measure);
  check('Shift+drag measures a radius', m2 && m2.radius === true && (await label()) === 'Radius 15 ft · 3 squares', await label());
  await page.mouse.move(box.x + 5, box.y + 5);
  await shotUntilDiffers(preRadius);
  await page.screenshot({ path: 'e2e/out/measure-radius-tactical.png', clip: box });
  const radiusShot = await page.screenshot({ clip: box });
  await page.keyboard.press('Escape');
  const afterEsc = await shotUntilDiffers(radiusShot);
  check('Esc clears the radius outline', (await G(() => Gridwalk.Editor.state.measure)) === null && !radiusShot.equals(afterEsc));

  // The next drag replaces the old measurement; a plain click clears it.
  await drag([2.5, 2.5], [4.5, 2.5]); await drag([5.5, 5.5], [5.5, 9.5]);
  check('the next drag replaces the measurement', (await label()) === '20 ft · 4 squares', await label());
  const c = await cellPt(9.5, 9.5); await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.up();
  check('a plain click clears the measurement', (await label()) === null);

  // Cleared when the tool or the level changes.
  await drag([2.5, 2.5], [6.5, 2.5]);
  await page.keyboard.press('b');
  check('changing tool clears the measurement', (await label()) === null);
  await page.keyboard.press('t'); await drag([2.5, 2.5], [6.5, 2.5]);
  await page.click('#rail-levels'); await page.click('#btnAddLevel'); await page.waitForTimeout(150);
  check('changing level clears the measurement', (await label()) === null);
  await page.click('#btnLevel'); await page.click('#levelPick .mi[data-i="0"]'); await page.waitForTimeout(150);
  check('it did not come back on the first level', (await label()) === null);
  await page.keyboard.press('t'); await page.waitForTimeout(100);

  // Works at other zoom levels.
  for (const zoom of [8, 24, 64]) {
    await G((z) => { const s = Gridwalk.Editor.state; s.view.zoom = z; Gridwalk.Editor.invalidate(); }, zoom); await page.waitForTimeout(150);
    await drag([2.5, 2.5], [5.5, 4.5]);
    check('zoom ' + zoom + ' reads "15 ft · 3 squares"', (await label()) === '15 ft · 3 squares', await label());
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('0'); await page.waitForTimeout(250);

  // Screenshots in each style.
  for (const style of ['tactical', 'parchment', 'painted']) {
    await pickStyle(page, style); await page.waitForTimeout(300);
    await page.keyboard.press('t');
    await drag([3.5, 3.5], [9.5, 3.5], { hold: true });
    const dup = await page.mouse.move((await cellPt(9.5, 3.5)).x, (await cellPt(9.5, 3.5)).y);
    await page.mouse.up(); await page.waitForTimeout(150);
    check(style + ': distance label reads "30 ft · 6 squares"', (await label()) === '30 ft · 6 squares', await label());
    await page.screenshot({ path: 'e2e/out/measure-' + style + '.png', clip: box });
    await page.keyboard.press('Escape');
    await drag([6.5, 6.5], [9.5, 8.5], { key: 'Shift' });
    await page.screenshot({ path: 'e2e/out/measure-radius-' + style + '.png', clip: box });
    await page.keyboard.press('Escape');
  }

  // The lettering of the two labels (#181): Parchment writes them upright in Georgia, the other styles keep their own face.
  const fonts = await G(() => {
    const M = Gridwalk.Model, R = Gridwalk.Render2D, map = M.makeMap({ settingId: 'dungeon', width: 8, height: 8 }), L = map.levels[0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = M.makeCell('stone');
    const o = M.makeObject('chest', 3, 3); o.props.label = 'Old chest'; L.objects = [o];
    const P = CanvasRenderingContext2D.prototype, fill = P.fillText, out = {};
    for (const styleId of ['tactical', 'parchment', 'painted']) {
      const seen = out[styleId] = {}, cv = document.createElement('canvas'); cv.width = cv.height = 320;
      P.fillText = function (t, ...r) { if (t === 'Old chest') seen.name = this.font; else if (/ squares$/.test(t)) seen.measure = this.font; return fill.call(this, t, ...r); };
      try { R.drawOverlay(cv.getContext('2d'), 320, 320, { map, level: L, pxPerCell: 40, originX: 0, originY: 0, dpr: 1, styleId, overlay: { measure: { x0: 1, y0: 1, x1: 5, y1: 1 } } }); } finally { P.fillText = fill; }
    }
    return out;
  });
  for (const [style, face] of [['parchment', 'Georgia'], ['tactical', 'system-ui'], ['painted', 'system-ui']]) {
    for (const [which, weight] of [['name', '600'], ['measure', '(700|bold)']]) { // a canvas leaves "normal" out of its font text, so an italic one says so
      const font = fonts[style][which] || '';
      check(style + ': the ' + (which === 'name' ? 'object name' : 'measuring label') + ' is upright ' + face, new RegExp('^' + weight + ' [\\d.]+px "?' + face + '\\b').test(font), font);
    }
  }

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all measure checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
