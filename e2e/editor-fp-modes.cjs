// Browser check of two first-person modes in the phase 1 editor: G (walk through walls) and M (mouse look off and on).
// Run `npm run build-legacy` first (npm run e2e does). Prints results, writes screenshots to e2e/out/, and exits 1 if a check fails.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  const G = (fn, a) => page.evaluate(fn, a);
  const check = (name, ok, detail) => { console.log('fp-modes ' + name + ': ' + JSON.stringify({ ok, detail })); if (!ok) errors.push('check failed: ' + name + ' ' + JSON.stringify(detail)); };
  const dbg = () => G(() => Gridwalk.Raycaster.debug());
  // Waits until fn returns true in the page, or the timeout passes; returns whether it did. The HUD and movement update once per frame, and frames are slow on a CI runner.
  const until = (fn, a, ms = 5000) => page.waitForFunction(fn, a, { timeout: ms }).then(() => true, () => false);
  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  // M and the click-to-look prompt belong to Mouse lock. Hold and drag is the default since 2026-12-11, so choose Mouse lock, as the Walk bar would.
  await G(() => { localStorage.setItem('gridwalk.fpMouse', '"lock"'); Gridwalk.Raycaster.setMouseMode('lock'); });
  await page.click('text=Create map');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.keyboard.press('Tab'); await page.waitForTimeout(700);
  check('first person on', await G(() => Gridwalk.Raycaster.isActive()), null);

  // ---- G: walk through walls. Find open floor with empty space (rock) straight to the east.
  const spot = await G(() => {
    const { Editor, Raycaster } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level];
    for (let y = 1; y < L.height - 1; y++) for (let x = 1; x < L.width - 3; x++) {
      if (L.cells[y][x] && !L.cells[y][x + 1] && !L.cells[y][x + 2] && Raycaster.canStand(x + 0.5, y + 0.5)) return { x, y };
    }
    return null;
  });
  check('found floor beside empty space', !!spot, spot);
  await G((s) => Gridwalk.Raycaster.poke({ x: s.x + 0.5, y: s.y + 0.5, a: 0, vx: 0, vy: 0 }), spot);
  check('empty space blocks before G', !(await G((s) => Gridwalk.Raycaster.canStand(s.x + 1.5, s.y + 0.5), spot)), null);
  await page.keyboard.press('g'); await page.waitForTimeout(100);
  check('G turns walking through walls on', (await dbg()).ghost === true, null);
  check('the top line says so', await until(() => /walking through walls/.test(document.getElementById('fpTop').textContent)), null);
  await page.keyboard.down('w'); await until((s) => Gridwalk.Raycaster.debug().x > s.x + 1.6, spot); await page.keyboard.up('w'); await page.waitForTimeout(150);
  const inside = await dbg();
  check('walked east into the empty space', inside.x > spot.x + 1, { from: spot.x + 0.5, to: +inside.x.toFixed(2) });
  check('a frame draws from inside empty space', await G(() => Number.isFinite(Gridwalk.Raycaster.renderOnce())), null);
  await page.screenshot({ path: 'e2e/out/fp-ghost-inside.png' });
  check('the level edge still stops you', !(await G(() => Gridwalk.Raycaster.canStand(-0.5, 2))), null);
  await page.keyboard.press('g'); await page.waitForTimeout(100);
  const back = await dbg();
  check('G again turns it off and steps back onto open floor', back.ghost === false && (await G((d) => Gridwalk.Raycaster.canStand(d.x, d.y), back)), { x: back.x, y: back.y });

  // ---- M: mouse look off and on, with the prompt following the pointer lock.
  const before = await dbg();
  console.log('fp-modes pointer locked on entry: ' + before.locked);
  if (before.locked) {
    check('no mouse prompt while mouse look is on', await until(() => document.getElementById('fpMouse').hidden), null);
    await page.keyboard.press('m'); await until(() => !Gridwalk.Raycaster.debug().locked);
    const off = await dbg();
    check('M frees the mouse and first person stays open', !off.locked && (await G(() => Gridwalk.Raycaster.isActive())), off.locked);
  }
  check('the mouse prompt shows while mouse look is off', await until(() => !document.getElementById('fpMouse').hidden), null);
  await page.screenshot({ path: 'e2e/out/fp-mouse-prompt.png' });
  await page.mouse.click(720, 400); await until(() => Gridwalk.Raycaster.debug().locked, null, 2000);
  const on = await dbg();
  console.log('fp-modes pointer locked after a click: ' + on.locked);
  if (on.locked) check('clicking the view hides the mouse prompt', await until(() => document.getElementById('fpMouse').hidden), null);
  await page.keyboard.press('Escape');
  check('Esc goes back to the editor', await until(() => !Gridwalk.Raycaster.isActive()), null);

  console.log('errors: ' + JSON.stringify(errors));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
