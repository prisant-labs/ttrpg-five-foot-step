// Browser check of the phase 1 editor. Run `npm run build-legacy` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
// The map style is chosen in the Display panel on the map (menu plan slice 3): open it, click the style, close it with Esc.
const pickStyle = async (p, id) => { await p.click('#btnStyle'); await p.click('#styleMenu .style-row[data-style="' + id + '"]'); };
// Draw every pixel of the page afresh, for a shot that CI compares pixel for pixel between the one-file build and the Vite build.
// Chromium keeps what it drew and redraws only the parts that change. A few anti-aliased corners come out one level apart,
// depending on how their patch was last redrawn. That depends on paint timing, not on the page's state.
// On 2026-12-19 it gave 28 corner pixels of the Save, Share, Preferences and Help buttons, in the same page state.
// A temporary rule changes every element's background for one frame and is then removed, so the shot shows only the current page.
const repaintAll = (p) => p.evaluate(() => new Promise((resolve) => {
  const s = document.createElement('style');
  s.textContent = '*, *::before, *::after { background-color: rgb(1, 2, 3) !important; }';
  document.head.appendChild(s);
  requestAnimationFrame(() => requestAnimationFrame(() => { s.remove(); requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
}));
const path = require('path');
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await E2E.openEditor(page);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  // A verdict the script prints also fails the run when it is false: the failure goes into errors, which sets the exit code at the end. The printed line is unchanged.
  const verdict = (name, value, ok) => { log(name, value); if (!ok) { console.error('VERDICT FAILED: ' + name + ': ' + JSON.stringify(value)); errors.push('verdict failed: ' + name); } };
  await page.click('#new-create');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await pickStyle(page, 'painted'); await page.waitForTimeout(700);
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
  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.pinClock(0); }); // pinClock(0): torch flicker and the water ripple hold their first moment (the plain water texture), so a screenshot never depends on when it is taken
  // first person: open a door with E, check the map changed and undo reverses it; hazard alert
  await pickStyle(page, 'tactical');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  // A status message makes the status bar 2 px taller, and first person sizes its view on entry.
  // Wait for any message to clear so p5-fp-door.png always renders at the same width.
  await page.waitForFunction(() => !document.getElementById('stTool').classList.contains('flash'), null, { timeout: 6000 });
  await page.keyboard.press('Tab'); await page.waitForTimeout(700);
  log('door', await G(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level]; const e = L.edges.find((q) => q.type === 'door' && q.state === 'closed' && q.variant !== 'portcullis' && q.side === 'n' && L.cells[q.y] && L.cells[q.y][q.x]); Raycaster.poke({ x: e.x + 0.5, y: e.y + 0.55, a: -Math.PI / 2 }); const before = Raycaster.doorAhead(); Raycaster.interact(); const after = Model.getEdge(L, e.x, e.y, e.side).state; const through = Raycaster.canStand(e.x + 0.5, e.y - 0.4) || Raycaster.canStand(e.x + 0.5, e.y + 0.05); return { before: before && before.state, after, through, undo: Gridwalk.History.sizes().undo, key: [e.x, e.y] }; }));
  await page.waitForTimeout(300); log('hud', await G(() => Gridwalk.Raycaster.hud()));
  // The view fades in on entry and on a level change; a slow machine may still be fading after a fixed wait.
  await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
  await repaintAll(page); // p5 is one of the 18 screenshot pairs: see repaintAll at the top
  await page.screenshot({ path: 'e2e/out/p5-fp-door.png' });
  log('locked', await G(() => { const { Editor, Raycaster } = Gridwalk; for (const [i, L] of Editor.state.map.levels.entries()) { if (i !== Raycaster.debug().level) continue; const e = L.edges.find((q) => q.type === 'door' && q.state === 'locked' && q.side === 'n' && L.cells[q.y] && L.cells[q.y][q.x]); if (!e) return 'no locked n door'; Raycaster.poke({ x: e.x + 0.5, y: e.y + 0.55, a: -Math.PI / 2 }); Raycaster.interact(); return e.state; } }));
  await page.waitForTimeout(200); log('hud2', await G(() => Gridwalk.Raycaster.hud()));
  log('hazard', await G(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level], o = L.objects.find((q) => (Model.CATALOG_BY_ID[q.typeId] || {}).category === 'hazard'); Raycaster.poke({ x: o.x + 0.5, y: o.y + 0.5 }); return [o.typeId, o.props.trapDC]; }));
  await page.waitForTimeout(300); log('hud3', await G(() => Gridwalk.Raycaster.hud()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const undoOn = await G(() => !document.getElementById('btnUndo').disabled);
  verdict('undo-enabled', undoOn, undoOn === true);
  await page.keyboard.press('Control+z');
  log('after-undo', await G(() => Gridwalk.History.sizes()));
  const scFailed = (await G(() => Gridwalk.IO.selfCheck())).filter((r) => !r.ok);
  verdict('selfcheck', scFailed, scFailed.length === 0); // the list of failing entries; empty is a pass
  // ---- Q5: torch flicker and door animation. A SECOND page in the same context with a controlled clock (the first page above keeps real time). ----
  // Time runs normally after page.clock.install(); pauseAt() freezes it, and then only runFor() moves it, so the checks below are repeatable.
  // This is the first script to use page.clock. The clock is per context, so nothing above this line may run after install().
  const page2 = await ctx.newPage();
  page2.on('console', (m) => { if (m.type() === 'error') errors.push('page2: ' + m.text().slice(0, 300)); });
  page2.on('pageerror', (e) => errors.push('page2 pageerror: ' + e.message));
  await page2.clock.install();
  await E2E.openEditor(page2);
  const G2 = (fn, a) => page2.evaluate(fn, a);
  let clockAt = Date.now();
  const freeze = () => page2.clock.pauseAt(new Date((clockAt += 120000)));
  const check = (name, ok, detail) => { log('q5 ' + name, { ok, detail }); if (!ok) { errors.push('q5 check failed: ' + name + ' ' + JSON.stringify(detail)); } };
  // Samples the light next to a torch every 100 ms for one second of fake time.
  const sampleLight = async () => { const spot = await G2(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level], o = L.objects.find((q) => q.typeId === 'torch'); return o ? { x: o.x + 0.8, y: o.y + 0.5 } : null; }); if (!spot) return null; const v = []; for (let i = 0; i <= 10; i++) { v.push(await G2((q) => Gridwalk.Raycaster.lightAt(q.x, q.y), spot)); await page2.clock.runFor(100); } return v; };
  const closedDoor = () => G2(() => { const { Editor, Raycaster, Model } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level]; const e = L.edges.find((q) => q.type === 'door' && q.state === 'closed' && q.variant !== 'portcullis' && q.side === 'n' && L.cells[q.y] && L.cells[q.y][q.x]); if (!e) return null; Raycaster.poke({ x: e.x + 0.5, y: e.y + 0.55, a: -Math.PI / 2, vx: 0, vy: 0 }); return { x: e.x, y: e.y, side: e.side, variant: e.variant, ahead: !!Raycaster.doorAhead() }; });
  const doorState = (e) => G2((q) => { const { Editor, Raycaster, Model } = Gridwalk; return Model.getEdge(Editor.state.map.levels[Raycaster.debug().level], q.x, q.y, q.side).state; }, e);
  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G2(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page2.click('#new-create');
  await G2(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await pickStyle(page2, 'tactical');
  await G2(() => Gridwalk.UI.focusMap()); await page2.keyboard.press('Tab'); await page2.waitForTimeout(700);
  check('first person on', await G2(() => Gridwalk.Raycaster.isActive()), null);
  await freeze();
  // flicker on (default: the headless browser's system setting is "no preference")
  const lit = await sampleLight();
  check('torch found', !!lit, null);
  const litRange = Math.max(...lit) - Math.min(...lit);
  check('light beside a torch changes over 1 s', litRange > 0.02, { range: +litRange.toFixed(3), samples: lit.map((x) => +x.toFixed(3)) });
  // door animation: progress strictly between 0 and 1 at about 100 ms, and gone by 300 ms
  const door = await closedDoor();
  check('door ahead', !!door && door.ahead, door);
  await G2(() => Gridwalk.Raycaster.interact());
  await G2((q) => Gridwalk.Raycaster.poke({ y: q.y + 1.25 }), door); // step back so the whole door is in view for the screenshot
  check('door state changes at once', (await doorState(door)) === 'open', null);
  const a0 = await G2(() => Gridwalk.Raycaster.doorAnims());
  await page2.clock.runFor(100);
  const a100 = await G2(() => Gridwalk.Raycaster.doorAnims());
  check('door animating at about 100 ms', a100.length === 1 && a100[0].progress > 0 && a100[0].progress < 1 && a100[0].opening === true, { at0: a0, at100: a100 });
  await page2.clock.runFor(25);
  await page2.screenshot({ path: 'e2e/out/q5-door-mid.png' });
  log('q5 door-mid', await G2(() => Gridwalk.Raycaster.doorAnims()));
  await page2.clock.runFor(175);
  check('no animation after 300 ms', (await G2(() => Gridwalk.Raycaster.doorAnims())).length === 0, null);
  // closing animates too (the same door, still ahead of the player)
  await G2(() => Gridwalk.Raycaster.interact());
  const aClose = await G2(() => Gridwalk.Raycaster.doorAnims());
  await page2.clock.runFor(100);
  const aClose100 = await G2(() => Gridwalk.Raycaster.doorAnims());
  check('closing animates', (await doorState(door)) === 'closed' && aClose100.some((a) => a.opening === false && a.progress > 0 && a.progress < 1), { aClose, aClose100 });
  await page2.clock.runFor(300);
  // turn Reduce motion on from Preferences (the gear), the way a person would
  await page2.keyboard.press('Escape'); await page2.waitForTimeout(100);
  await page2.clock.resume();
  await page2.click('#btnPrefs');
  check('reduce motion box starts unticked', !(await page2.isChecked('#help-reduce-motion')), null);
  log('q5 help note', await page2.textContent('#help-reduce-motion-note'));
  await page2.check('#help-reduce-motion');
  check('reduce motion stored as on', (await G2(() => localStorage.getItem('gridwalk.reduceMotion'))) === '"on"', await G2(() => localStorage.getItem('gridwalk.reduceMotion')));
  await page2.screenshot({ path: 'e2e/out/q5-help-reduce-motion.png' });
  await page2.click('#modalRoot button:has-text("Close")');
  await G2(() => Gridwalk.UI.focusMap()); await page2.keyboard.press('Tab'); await page2.waitForTimeout(700);
  await freeze();
  const still = await sampleLight();
  check('light holds steady with reduce motion on', Math.max(...still) - Math.min(...still) === 0, { samples: still.map((x) => +x.toFixed(3)) });
  const door3 = await closedDoor();
  check('door ahead (reduce motion)', !!door3 && door3.ahead, door3);
  await G2(() => Gridwalk.Raycaster.interact());
  await page2.clock.runFor(100);
  check('no door animation starts with reduce motion on', (await doorState(door3)) === 'open' && (await G2(() => Gridwalk.Raycaster.doorAnims())).length === 0, null);
  // back to following the system setting: the system says reduce, so the light holds steady without any stored choice
  await page2.keyboard.press('Escape'); await page2.waitForTimeout(100);
  await page2.clock.resume();
  await page2.click('#btnPrefs');
  await page2.click('#help-reduce-motion-follow');
  check('follow system clears the stored choice', (await G2(() => localStorage.getItem('gridwalk.reduceMotion'))) === null && !(await page2.isChecked('#help-reduce-motion')), null);
  await page2.click('#modalRoot button:has-text("Close")');
  await page2.emulateMedia({ reducedMotion: 'reduce' });
  await page2.waitForFunction(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, null, { timeout: 5000 }).catch(() => {}); // the app hears it through a 'change' event
  await G2(() => Gridwalk.UI.focusMap()); await page2.keyboard.press('Tab'); await page2.waitForTimeout(700);
  await freeze();
  const sys = await sampleLight();
  check('light holds steady when the system asks for reduced motion', Math.max(...sys) - Math.min(...sys) === 0, { samples: sys.map((x) => +x.toFixed(3)) });
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
