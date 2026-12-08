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
  await page.click('text=Create map');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.selectOption('#selStyle', 'painted'); await page.waitForTimeout(700);
  await page.screenshot({ path: 'e2e/out/p1-dungeon.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  const box = await page.locator('#cv').boundingBox();
  await page.mouse.move(box.x + 300, box.y + 250); await page.mouse.wheel(0, -900); await page.waitForTimeout(900);
  await page.screenshot({ path: 'e2e/out/p2-zoom.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.keyboard.press('0'); await page.keyboard.press('l'); await page.waitForTimeout(500);
  await page.screenshot({ path: 'e2e/out/p3-nolight.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.keyboard.press('l');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('village'))); await page.waitForTimeout(700);
  await page.screenshot({ path: 'e2e/out/p4-village.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  log('perf', await G(() => { const { Editor, Render2D, Generators } = Gridwalk; const m = Generators.sample('dungeon'); Editor.setMap(m); const cv = document.getElementById('cv'), c = cv.getContext('2d'), cache = Render2D.createCache(); const s = { map: m, level: m.levels[0], pxPerCell: 28, originX: 40, originY: 20, dpr: 1, styleId: 'painted', showGrid: true, showLight: true, overlay: {} }; const time = (fn, n) => { const t = performance.now(); for (let i = 0; i < n; i++) fn(); c.getImageData(0, 0, 1, 1); return +((performance.now() - t) / n).toFixed(1); }; return { full: time(() => cache.present(c, cv.width, cv.height, s, 'all', false), 5), edit: time(() => cache.present(c, cv.width, cv.height, s, { x0: 5, y0: 5, x1: 5, y1: 5 }, false), 5), hover: time(() => { cache.present(c, cv.width, cv.height, s, null, false); Render2D.drawOverlay(c, cv.width, cv.height, s); }, 30) }; }));
  // first person: open a door with E, check the map changed and undo reverses it; hazard alert
  await page.selectOption('#selStyle', 'tactical');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.keyboard.press('Tab'); await page.waitForTimeout(700);
  log('door', await G(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level]; const e = L.edges.find((q) => q.type === 'door' && q.state === 'closed' && q.variant !== 'portcullis' && q.side === 'n' && L.cells[q.y] && L.cells[q.y][q.x]); Raycaster.poke({ x: e.x + 0.5, y: e.y + 0.55, a: -Math.PI / 2 }); const before = Raycaster.doorAhead(); Raycaster.interact(); const after = Model.getEdge(L, e.x, e.y, e.side).state; const through = Raycaster.canStand(e.x + 0.5, e.y - 0.4) || Raycaster.canStand(e.x + 0.5, e.y + 0.05); return { before: before && before.state, after, through, undo: Gridwalk.History.sizes().undo, key: [e.x, e.y] }; }));
  await page.waitForTimeout(300); log('hud', await G(() => Gridwalk.Raycaster.hud()));
  await page.screenshot({ path: 'e2e/out/p5-fp-door.png' });
  log('locked', await G(() => { const { Editor, Raycaster } = Gridwalk; for (const [i, L] of Editor.state.map.levels.entries()) { if (i !== Raycaster.debug().level) continue; const e = L.edges.find((q) => q.type === 'door' && q.state === 'locked' && q.side === 'n' && L.cells[q.y] && L.cells[q.y][q.x]); if (!e) return 'no locked n door'; Raycaster.poke({ x: e.x + 0.5, y: e.y + 0.55, a: -Math.PI / 2 }); Raycaster.interact(); return e.state; } }));
  await page.waitForTimeout(200); log('hud2', await G(() => Gridwalk.Raycaster.hud()));
  log('hazard', await G(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level], o = L.objects.find((q) => (Model.CATALOG_BY_ID[q.typeId] || {}).category === 'hazard'); Raycaster.poke({ x: o.x + 0.5, y: o.y + 0.5 }); return [o.typeId, o.props.trapDC]; }));
  await page.waitForTimeout(300); log('hud3', await G(() => Gridwalk.Raycaster.hud()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  log('undo-enabled', await G(() => !document.getElementById('btnUndo').disabled));
  await page.keyboard.press('Control+z');
  log('after-undo', await G(() => Gridwalk.History.sizes()));
  log('selfcheck', (await G(() => Gridwalk.IO.selfCheck())).filter((r) => !r.ok));
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
