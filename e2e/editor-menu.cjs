// Browser check of the phase 1 editor's menus (docs/plans/2026-12-10-menu-reorganisation.md), with real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/menu-*.png, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
//
// The page is served over HTTP by the shared server (e2e/serve.cjs), because the Bird's-eye view hands the map over through localStorage and
// refuses to open from a file:// page. The 3D viewer itself is replaced by a stub page (a route on that server's /birdseye/): the real
// one loads the built page, three.js included, and this script checks the editor's top bar, not the viewer.
//
// One section per slice of the menu plan. Later slices add their own sections; keep each one starting from a known state.
// Since the rail layout (docs/plans/2026-12-11-rail-layout.md) the bar of slices 3, 6 and 7 is the left part of the line along the
// bottom, the levels list of slice 4 is in the Levels panel, and the tools of slice 5 are in the rail and on the map's top left.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const { PNG } = require('pngjs');
const fs = require('fs'), path = require('path');
const SRC = require('../scripts/lib/source-files.cjs'); // src/editor/editor is read as .ts or .js, whichever it is now (types stripped)
const TOOLS = SRC.evalConstArray(SRC.readSource('src/editor/editor'), 'TOOLS');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

const STUB_3D = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>3D viewer stub</title></head><body style="margin:0;background:#1c2428;color:#94a2a5;font:14px system-ui;display:grid;place-items:center;height:100vh">Stub for the 3D viewer (e2e/editor-menu.cjs)'
  // like the real viewer (birdseye/), Esc inside the embedded page asks the editor to close it
  + '<script>addEventListener("keydown", (ev) => { if (ev.key === "Escape") parent.postMessage({ type: "ffs-close-3d" }, location.origin); });</' + 'script></body></html>';
// Slice 7 swaps in the real viewer page, to check that it takes the bar's messages. Since R1.9 X8 the editor opens /birdseye/index.html (the Vite build in dist/, which the shared server serves)
// itself, so slice 7 lets that request through and shows the real Bird's-eye page, three.js included.
const REAL_3D = null;
let viewer3d = STUB_3D;

(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  // Every file under /birdseye/ answers with the stub viewer page, except in slice 7, where the real page and its files come from the server.
  await ctx.route('**/birdseye/**', (r) => viewer3d === REAL_3D ? r.continue() : r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: viewer3d }));
  const page = await ctx.newPage();
  // Records every call that opens the editor's file input, so Firefox can fall back to proof of activation (see askForFile).
  await page.addInitScript(() => {
    window.__fileInputOpens = 0;
    for (const m of ['click', 'showPicker']) {
      const orig = HTMLInputElement.prototype[m];
      HTMLInputElement.prototype[m] = function () { if (this.type === 'file' && this.id === 'fileInput') window.__fileInputOpens++; return orig.apply(this, arguments); };
    }
  });
  // One file chooser listener stays on for the whole run. Playwright turns its chooser interception on when the first listener is
  // added and off when the last one goes, without waiting for the browser to apply it. A waitForEvent per check turned it off and on
  // again between Open and Ctrl+O, which can race the key press. Each chooser is answered with no file as it arrives, as a person
  // cancelling would (the editor ignores an empty choice), so none is left open, even one that arrives late.
  const choosers = [];
  page.on('filechooser', (c) => { choosers.push(c.setFiles([]).catch(() => {})); });
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const G = (fn, arg) => page.evaluate(fn, arg);
  const visible = (sel) => page.locator(sel).isVisible();
  const mapName = () => G(() => Gridwalk.Editor.state.map.name);
  const chipName = () => page.locator('#mapChipName').innerText();
  const mode = () => G(() => Gridwalk.Editor.state.mode);
  const onView = () => G(() => ['btnView2d', 'btnView3d', 'btnViewFp'].filter((id) => document.getElementById(id).classList.contains('on')));
  const modalTitle = () => G(() => { const r = document.getElementById('modalRoot'); return r.hidden ? null : (r.querySelector('h1') || {}).textContent; });
  const parkMouse = async () => { const s = await page.locator('#status').boundingBox(); await page.mouse.move(s.x + s.width - 40, s.y + s.height / 2); await page.waitForTimeout(150); };
  const enterWalk = async () => {
    await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 })); // AGENTS.md: pin first-person detail before any screenshot
    await page.click('#btnViewFp');
    await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
    await freeMouse();
  };
  // Entering Walk by a click locks the pointer to the view (mouse look), so the top bar cannot be clicked. A person presses M
  // to get the pointer back while staying in Walk; do the same before clicking the bar.
  const freeMouse = async () => {
    if (await G(() => !!document.pointerLockElement)) { await page.keyboard.press('m'); await page.waitForFunction(() => !document.pointerLockElement, null, { timeout: 15000 }); }
  };
  // Bird's-eye waits: focus moves into the 3D frame once its page is there, and Esc in the frame closes the view by postMessage.
  const frameFocused = () => page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'); return !!f && document.activeElement === f; }, null, { timeout: 5000 }).catch(() => {});
  const birdClosed = () => page.waitForFunction(() => !document.querySelector('.view3d'), null, { timeout: 5000 }).catch(() => {});
  // The bar's ResizeObserver runs in the rendering step after a resize, so two frames pass before its layout can be read.
  // Two animation frames let the ResizeObserver refit the bar. Headless WebKit can withhold frames, so give up after 1 s and let the check report.
  const afterResize = () => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 1000); }));
  const clearToasts = () => G(() => document.getElementById('toasts').replaceChildren());
  const leaveWalk = async () => { await page.click('#btnView2d'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(150); };
  /** The top bar as a PNG and the rectangles of its children, relative to the bar. */
  const grabBar = async (sel, file) => {
    await parkMouse();
    const box = await page.locator(sel).boundingBox();
    const png = await page.screenshot({ clip: box, path: file ? 'e2e/out/' + file : undefined });
    const rects = await G((s) => { const bar = document.querySelector(s).getBoundingClientRect(); return [...document.querySelector(s).children].map((c) => { const r = c.getBoundingClientRect(); return (c.id || c.className) + ':' + Math.round(r.left - bar.left) + ',' + Math.round(r.top - bar.top) + ',' + Math.round(r.width) + 'x' + Math.round(r.height); }); }, sel);
    return { png, rects, box };
  };
  /** Byte-compare two crops of the same bar, with the view switcher's columns blanked in both: its lit button is meant to move. */
  const sameBar = (a, b, mask) => {
    const A = PNG.sync.read(a.png), B = PNG.sync.read(b.png);
    if (A.width !== B.width || A.height !== B.height) return { same: false, why: 'size ' + A.width + 'x' + A.height + ' vs ' + B.width + 'x' + B.height };
    if (mask) for (const img of [A, B]) for (let y = 0; y < img.height; y++) for (let x = Math.max(0, mask.x0); x < Math.min(img.width, mask.x1); x++) img.data.writeUInt32LE(0, (y * img.width + x) * 4);
    // A pixel counts as different only past 2 levels in a channel: on Linux, anti-aliasing at the bar's edge drifts by 1 between views (CI run 48704492082).
    let diff = 0; for (let i = 0; i < A.data.length; i += 4) if (Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2])) > 2) diff++;
    return { same: diff === 0, why: diff + ' pixels differ' };
  };
  // The mask runs from the view switcher to Style: Show and Style are invisible in Walk and Bird's-eye, in place.
  const switcherMask = async () => G(() => { const bar = document.getElementById('topbar').getBoundingClientRect(), r = document.querySelector('#topbar .seg.view').getBoundingClientRect(), st = document.getElementById('btnStyle').getBoundingClientRect(); return { x0: Math.floor(r.left - bar.left) - 1, x1: Math.ceil(st.right - bar.left) + 1 }; });
  /** Opens the panel for a rail item ('levels', 'map' or a drawing tool) unless it is already open. A click on the lit item would close it. */
  const showPanel = async (p) => {
    const sel = p === 'levels' || p === 'map' ? '#rail-' + p : '#rail .ri[data-tool="' + p + '"]';
    const open = await G((q) => { const b = document.querySelector(q); return !document.getElementById('app').classList.contains('hide-left') && (b.classList.contains('open') || (b.classList.contains('on') && !document.getElementById('optSection').hidden)); }, sel);
    if (!open) { await page.click(sel); await page.waitForTimeout(100); }
  };
  /** Switches level through the level button on the map and its list. */
  const pickLevel = async (i) => { await page.click('#btnLevel'); await page.click('#levelPick .mi[data-i="' + i + '"]'); await page.waitForTimeout(120); };
  const isShown = (sel) => G((q) => { const e = document.querySelector(q); return !!e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; }, sel);

  await E2E.openEditor(page);
  // The start-up picker: a generated dungeon with a name.
  await page.fill('#new-name', 'The Sunken Keep'); await page.click('.picker-settings .setting-card[data-setting="' + (await page.inputValue('#new-setting')) + '"]'); await page.fill('#new-seed', 'menu');
  await page.click('#new-create'); await page.waitForTimeout(400);
  await parkMouse();

  // ======================================================================
  // Slice 1: the top bar
  // ======================================================================

  // ---- 1a. The map chip shows the map's name and setting, and a picture drawn at runtime.
  check('chip shows the map name', (await chipName()) === 'The Sunken Keep', await chipName());
  check('chip shows the setting name', (await page.locator('#mapChipSetting').innerText()) === 'Dungeon', await page.locator('#mapChipSetting').innerText());
  const thumbInk = () => G(() => { // read a copy, so the chip's own canvas is never read back
    const src = document.getElementById('mapChipThumb'), c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; });
  check('chip picture is drawn (many colours)', (await thumbInk()) > 20, await thumbInk());
  check('no image is embedded in the top bar', (await page.locator('#topbar img').count()) === 0);

  // ---- 1b. The chip's menu: Rename map is one undoable step.
  await page.click('#btnMapMenu');
  check('chip opens its menu', await visible('#mapMenu'));
  check('chip menu names the map and its levels', /The Sunken Keep · \d+ levels?/.test(await page.locator('#mapMenuCap').innerText()), await page.locator('#mapMenuCap').innerText());
  check('chip menu has Rename map and Change setting', (await page.locator('#btnRename').innerText()).startsWith('Rename map') && (await page.locator('#btnChangeSetting').innerText()).startsWith('Change setting'));
  await page.click('#btnRename');
  check('Rename map opens the rename dialog and closes the menu', (await modalTitle()) === 'Rename map' && !(await visible('#mapMenu')), await modalTitle());
  await page.fill('#rename-map', 'Goblin Warren'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  check('Enter renames the map', (await mapName()) === 'Goblin Warren' && (await chipName()) === 'Goblin Warren' && (await modalTitle()) === null, await chipName());
  await page.click('#btnUndo'); await page.waitForTimeout(100);
  check('one undo restores the old name', (await mapName()) === 'The Sunken Keep' && (await chipName()) === 'The Sunken Keep', await chipName());
  await page.click('#btnRedo'); await page.waitForTimeout(100);
  check('redo renames it again', (await chipName()) === 'Goblin Warren', await chipName());
  await page.click('#btnUndo'); await page.waitForTimeout(100);
  // A click outside or Esc closes the menu; a second click on the chip does too.
  await page.click('#btnMapMenu'); await parkMouse(); await page.mouse.down(); await page.mouse.up();
  check('a click outside closes the chip menu', !(await visible('#mapMenu')));
  await page.click('#btnMapMenu'); await page.keyboard.press('Escape');
  check('Esc closes the chip menu', !(await visible('#mapMenu')));
  await page.click('#btnMapMenu'); await page.click('#btnMapMenu');
  check('a second click on the chip closes its menu', !(await visible('#mapMenu')));

  // ---- 1c. The setting choice is checked in slice 2, below.

  // ---- 1d. The view switcher, and the top bar staying the same in every view.
  check('view switcher labels are Map, Bird\'s-eye and Walk', (await page.locator('#topbar .seg.view').innerText()).replace(/\s+/g, ' ').trim() === "Map Bird's-eye Walk", await page.locator('#topbar .seg.view').innerText());
  check('each view button has an icon', (await page.locator('#topbar .seg.view button svg').count()) === 3);
  check('Map is lit at start', JSON.stringify(await onView()) === '["btnView2d"]', await onView());
  const mask = await switcherMask();
  // npm run fp-ab compares the first-person canvas, whose size follows the stage's, so the bar must keep main's 43 px height.
  check('top bar keeps its 43 px height', Math.round((await page.locator('#topbar').boundingBox()).height) === 43, (await page.locator('#topbar').boundingBox()).height);
  const barMap = await grabBar('#topbar', 'menu-topbar-map.png');
  await enterWalk();
  check('Walk enters first person', (await mode()) === 'fp' && JSON.stringify(await onView()) === '["btnViewFp"]', await onView());
  const barWalk = await grabBar('#topbar', 'menu-topbar-walk.png');
  await page.screenshot({ path: 'e2e/out/menu-walk-page.png' });
  const mw = sameBar(barMap, barWalk, mask);
  check('top bar is pixel-identical in Map and Walk, outside the view switcher, Show and Style', mw.same, mw.why + ', masked columns ' + mask.x0 + '-' + mask.x1 + ' of ' + Math.round(barMap.box.width));
  check('every top bar control is in the same place in Map and Walk', JSON.stringify(barMap.rects) === JSON.stringify(barWalk.rects), barWalk.rects.filter((r, i) => r !== barMap.rects[i]));
  // While walking, the level button, the rail and the Levels panel's list stay usable; the selection's fields are dimmed.
  check('the level button, the rail and the levels list stay usable while walking', await G(() => ['btnLevel', 'rail', 'levels'].every((id) => getComputedStyle(document.getElementById(id)).pointerEvents !== 'none' && getComputedStyle(document.getElementById(id)).opacity === '1')) && (await G(() => getComputedStyle(document.getElementById('props')).pointerEvents)) === 'none');
  check('Show and Style keep their place in Walk, invisible', !(await isShown('#mbShow')) && !(await isShown('#btnStyle')));
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check("\"Dungeon ▾\" opens the setting picker while walking", (await visible("#settingMenu")) && (await mode()) === "fp", await mode());
  await page.keyboard.press("Escape"); await page.waitForTimeout(100); // Esc closes the picker first and stays in Walk
  check("Esc closes the setting picker and stays in Walk", !(await visible("#settingMenu")) && (await mode()) === "fp");
  await parkMouse();
  await page.click('#btnViewFp'); await page.waitForTimeout(150);
  check('clicking Walk while walking keeps walking', (await mode()) === 'fp');
  await leaveWalk();
  check('Map leaves Walk', (await mode()) === '2d' && JSON.stringify(await onView()) === '["btnView2d"]', await onView());
  await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  check('Tab still enters Walk, and lights it', (await mode()) === 'fp' && JSON.stringify(await onView()) === '["btnViewFp"]', await onView());
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  check('Esc still leaves Walk', (await mode()) === '2d');
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await page.waitForTimeout(400);
  check("Bird's-eye opens the 3D view and lights its button", JSON.stringify(await onView()) === '["btnView3d"]' && (await page.locator('.view3d iframe').getAttribute('src')).startsWith('birdseye/index.html?from=editor&embed=1'), await onView());
  const barBird = await grabBar('#topbar', 'menu-topbar-birdseye.png');
  await page.screenshot({ path: 'e2e/out/menu-birdseye-page.png' });
  const mb = sameBar(barMap, barBird, mask);
  check("top bar is pixel-identical in Map and Bird's-eye, outside the view switcher, Show and Style", mb.same, mb.why);
  check("every top bar control is in the same place in Map and Bird's-eye", JSON.stringify(barMap.rects) === JSON.stringify(barBird.rects), barBird.rects.filter((r, i) => r !== barMap.rects[i]).concat(barMap.rects.filter((r, i) => r !== barBird.rects[i])));
  await frameFocused();
  await page.click('#btnFile');
  const st = await page.locator('#stage').boundingBox(); await page.mouse.click(st.x + st.width / 2, st.y + st.height / 3);
  await page.locator('#fileMenu').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  check("a click into the Bird's-eye view closes an open menu", !(await visible('#fileMenu')));
  await page.click('#btnView2d'); await page.waitForTimeout(150);
  check("Map leaves Bird's-eye", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnView2d"]', await onView());
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await freeMouse();
  check("Walk from Bird's-eye closes the 3D view", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnViewFp"]', await onView());
  await leaveWalk();
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await parkMouse();
  await page.keyboard.press('Escape'); await birdClosed();
  check("Esc still leaves Bird's-eye", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnView2d"]');

  // ---- 1d2. The lift (#100): a first open carries &lift=ox,oy,zoom, Refresh does not, and Map leaves a frame that ignores the mouse for 0.55 s.
  // The stub page here ignores the gridwalk:leave message, so the leaving frame stays opaque until its timer ends.
  {
    const outN = () => page.locator('.view3d-out').count(), openBird = async () => { await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); };
    await page.waitForTimeout(650);
    check('no leaving frame is left from Esc once its timer has run', (await outN()) === 0);
    await openBird();
    const src1 = await page.locator('.view3d iframe').getAttribute('src'), cls1 = await page.locator('.view3d').getAttribute('class');
    check('a first open carries &lift=ox,oy,zoom, and the frame box is see-through while the page loads', /[?&]embed=1/.test(src1) && /&lift=-?[\d.e+-]+,-?[\d.e+-]+,[\d.e+-]+$/.test(src1) && /\blift\b/.test(cls1), { src1, cls1 });
    await page.click('#btnRefresh3d'); await page.waitForTimeout(150);
    const src2 = await page.locator('.view3d iframe').getAttribute('src'), cls2 = await page.locator('.view3d').getAttribute('class');
    check('Refresh carries no &lift= and gives the box its ink back', src2 !== src1 && !/lift=/.test(src2) && !/\blift\b/.test(cls2), { src2, cls2 });
    await page.click('#btnView2d');
    const after = await G(() => ({ view3d: document.querySelectorAll('.view3d').length, out: document.querySelectorAll('.view3d-out').length, pe: document.querySelector('.view3d-out') ? getComputedStyle(document.querySelector('.view3d-out')).pointerEvents : null, map: document.activeElement === document.getElementById('cv') }));
    check('Map leaves a frame that ignores the mouse, and the map has the keyboard', after.view3d === 0 && after.out === 1 && after.pe === 'none' && after.map, after);
    await page.waitForTimeout(650); check('the leaving frame is gone after 650 ms', (await outN()) === 0);
    await openBird(); await page.click('#btnView2d'); await page.keyboard.press('Shift');
    check('a key right after Map removes the leaving frame at once', (await outN()) === 0);
    await openBird(); await page.click('#btnView2d'); const stg = await page.locator('#stage').boundingBox(); await page.mouse.click(stg.x + 40, stg.y + stg.height - 40);
    check('a press right after Map removes the leaving frame at once', (await outN()) === 0);
    // Map within 50 ms of opening, before the frame's focus timer runs: the map keeps the keyboard, so a key still clears the leaving frame.
    // (The timer used to focus the leaving frame, which made "a key right after Map" fail at random when the click came that fast.)
    await page.waitForTimeout(650);
    const quick = await G(() => new Promise((res) => { document.getElementById('btnView3d').click(); setTimeout(() => { document.getElementById('btnView2d').click(); setTimeout(() => res(document.activeElement === document.getElementById('cv')), 120); }, 5); }));
    await page.keyboard.press('Shift');
    const quickOut = await outN();
    check("Map within 50 ms of opening Bird's-eye keeps the keyboard on the map, and a key clears the leaving frame", quick && quickOut === 0, { quick, quickOut });
    await openBird(); await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
    check('Walk from Bird\'s-eye leaves no leaving frame', (await outN()) === 0 && (await page.locator('.view3d').count()) === 0); await leaveWalk();
    await G(() => localStorage.setItem('gridwalk.reduceMotion', JSON.stringify('on')));
    await openBird(); await page.click('#btnView2d');
    check('under Reduce motion Map leaves at once, with no leaving frame', (await outN()) === 0 && (await page.locator('.view3d').count()) === 0);
    await G(() => localStorage.removeItem('gridwalk.reduceMotion'));
  }

  // ---- 1e. Undo and Redo are icon buttons, enabled and disabled as before.
  check('Undo and Redo are icon buttons with names', (await page.locator('#btnUndo svg').count()) === 1 && (await page.locator('#btnUndo').getAttribute('aria-label')) === 'Undo' && (await page.locator('#btnRedo').getAttribute('aria-label')) === 'Redo');
  const undoState = () => G(() => [document.getElementById('btnUndo').disabled, document.getElementById('btnRedo').disabled].join(','));
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  check('both disabled on a fresh map', (await undoState()) === 'true,true', await undoState());
  const box = await page.locator('#cv').boundingBox();
  const cellPt = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
  const paint = async () => { await page.keyboard.press('b'); const p = await cellPt(0.5, 0.5); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 4, p.y + 2); await page.mouse.up(); await page.waitForTimeout(100); };
  await paint();
  check('Undo enabled after an edit', (await undoState()) === 'false,true', await undoState());
  await page.click('#btnUndo');
  check('Redo enabled after an undo', (await undoState()) === 'true,false', await undoState());
  await page.click('#btnRedo');

  // ---- 1f. File menu: new map, Open, level and Player PNGs, creature standees, mat sheet.
  await page.click('#btnFile');
  check('File opens its menu', await visible('#fileMenu'));
  const items = (await page.locator('#fileMenu .mi').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  check('File menu items', JSON.stringify(items) === JSON.stringify(['Pick a setting… new map', 'Open… Ctrl+O', 'Home…', 'Picture of this level (PNG)…', 'Player copy (PNG)…', 'Print creature standees…', 'Print mat sheet… BETA', 'Print at one inch a square…', 'TV mode…']), items); // the Beta label is shown in capitals by CSS
  await page.click('#btnNew'); await page.waitForTimeout(200);
  check('Pick a setting opens the picker, which says it replaces the open map (B1)', (await modalTitle()) === 'Pick a setting' && /replaces the map you have open/.test(await page.locator('.picker-warn').innerText()) && (await page.locator('.setting-card').count()) > 30 && !(await visible('#fileMenu')), await modalTitle());
  await page.keyboard.press('Escape');
  check('Esc closes it and keeps the map', (await modalTitle()) === null && (await mapName()) === (await G(() => Gridwalk.Generators.sample('dungeon').name)));
  await page.click('#btnFile');
  // Ask for the file input with a trigger, and wait for a new chooser from the standing listener. If none arrives within 5 s the
  // trigger runs once more, then waits the full 15 s. The editor opens the input in the same event, so a missing chooser is a browser
  // refusal (seen on Firefox on CI for Ctrl+O right after the Open chooser was answered). Only Firefox may then fall back to proof that
  // the editor opened its file input; Chromium and WebKit must produce the native chooser. A NOTE line marks each fallback in the log.
  const chooserAfter = async (seen, ms) => {
    const end = Date.now() + ms;
    while (choosers.length <= seen && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    return choosers.length > seen;
  };
  const askForFile = async (trigger) => {
    const seen = choosers.length, opens0 = await G(() => window.__fileInputOpens);
    let chooser = false, tries = 0;
    for (const ms of [5000, 15000]) {
      tries++;
      await trigger();
      chooser = await chooserAfter(seen, ms);
      if (chooser) break;
    }
    await Promise.all(choosers); // every chooser so far has had its answer
    if (chooser) {
      if (tries > 1) console.log('NOTE: the file chooser arrived only after the trigger was repeated');
      return { chooser: true, activated: false };
    }
    const opened = (await G(() => window.__fileInputOpens)) - opens0;
    if (E2E.name === 'firefox' && opened > 0) { console.log('NOTE: Firefox sent no filechooser event; the editor opened its file input ' + opened + ' time(s)'); return { chooser: false, activated: true }; }
    return { chooser: false, activated: false };
  };
  const open1 = await askForFile(async () => { if (!(await visible('#fileMenu'))) await page.click('#btnFile'); await page.click('#btnLoad'); });
  check('Open asks for a file', (open1.chooser || open1.activated) && !(await visible('#fileMenu')));
  const open2 = await askForFile(() => page.keyboard.press('Control+o'));
  check('Ctrl+O still asks for a file', open2.chooser || open2.activated);
  await page.click('#btnFile'); await page.click('#btnExport'); await page.waitForTimeout(100);
  check('Picture of this level opens the export dialog, not as a player copy', (await modalTitle()) === 'Export PNG' && !(await page.isChecked('#exp-player')) && !(await page.isDisabled('#exp-labels')));
  await page.click('#modalRoot .foot button:has-text("Cancel")');
  await page.click('#btnFile'); await page.screenshot({ path: 'e2e/out/menu-file.png' }); await page.click('#btnExportPlayer'); await page.waitForTimeout(100);
  check('Player copy opens the export dialog as a player copy', (await modalTitle()) === 'Export PNG' && (await page.isChecked('#exp-player')) && (await page.isDisabled('#exp-labels')));
  await page.selectOption('#exp-ppc', '32');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
  check('Player copy exports a player PNG', /-player-32px\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());

  // ---- 1g. Save shows a dot while there are unsaved changes.
  const dot = () => G(() => getComputedStyle(document.querySelector('#btnSave .dot')).visibility);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await G(() => Gridwalk.IO.markClean('Sample map')); await page.waitForTimeout(100);
  check('no dot on a clean map', (await dot()) === 'hidden', await dot());
  await paint();
  check('the dot appears after an edit', (await dot()) === 'visible' && (await G(() => Gridwalk.IO.isDirty())), await dot());
  const barDirty = await grabBar('#topbar', 'menu-topbar-unsaved.png');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btnSave')]);
  await page.waitForTimeout(150);
  check('the dot clears after a save', (await dot()) === 'hidden' && !(await G(() => Gridwalk.IO.isDirty())) && dl2.suggestedFilename().endsWith('.battlemap.json'), await dot());
  const barClean = await grabBar('#topbar');
  check('the dot does not move the other controls', JSON.stringify(barDirty.rects) === JSON.stringify(barClean.rects));
  check('Share is an icon button', (await page.locator('#btnShare svg').count()) === 1 && (await page.locator('#btnShare').getAttribute('aria-label')) === 'Share');
  await page.click('#btnShare'); await page.waitForTimeout(100);
  check('Share still opens the share dialog', (await modalTitle()) === 'Share this map', await modalTitle());
  await page.keyboard.press('Escape');

  // ---- 1h. The gear opens Preferences; first-person detail persists in localStorage.
  await page.click('#btnPrefs'); await page.waitForTimeout(100);
  check('the gear opens Preferences', (await modalTitle()) === 'Preferences', await modalTitle());
  check('Preferences holds detail, smooth scaling, speed readings and reduce motion', (await page.locator('#help-readings').count()) === 1 && (await page.locator('#help-fp-detail').count()) === 1 && (await page.locator('#help-fp-smooth').count()) === 1 && (await page.locator('#help-reduce-motion').count()) === 1 && (await page.locator('#help-reduce-motion-follow').count()) === 1 && (await page.locator('#help-reduce-motion-note').count()) === 1);
  check('detail starts at High', (await page.inputValue('#help-fp-detail')) === 'high');
  await page.selectOption('#help-fp-detail', 'normal');
  check('choosing Normal stores it in this browser', (await G(() => localStorage.getItem('gridwalk.fpDetail'))) === '"normal"' && (await G(() => Gridwalk.Raycaster.debug().detail)) === 'normal');
  check('the saved map does not carry the preference', !(await G(() => /fpDetail|fpSmooth|reduceMotion|readings/i.test(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  await page.screenshot({ path: 'e2e/out/menu-preferences.png' });
  await page.click('#modalRoot button:has-text("Close")');
  await E2E.reloadEditor(page);
  await page.keyboard.press('Escape'); // the start-up picker
  await page.click('#btnPrefs');
  check('after a reload, Preferences still shows Normal', (await page.inputValue('#help-fp-detail')) === 'normal');
  await page.selectOption('#help-fp-detail', 'high');
  await page.keyboard.press('Escape');
  check('Esc closes Preferences', (await modalTitle()) === null);

  // ---- 1i. Help still opens, keeps the shortcuts and the self-check, and no longer holds the preferences.
  await page.click('#btnHelp'); await page.waitForTimeout(100);
  check('Help opens the shortcuts', (await modalTitle()) === 'Keyboard shortcuts' && (await page.locator('.modal dl.keys div').count()) > 20);
  check('Help no longer holds the preferences', (await page.locator('#modalRoot #help-fp-detail, #modalRoot #help-fp-smooth, #modalRoot #help-reduce-motion').count()) === 0);
  await page.click('#modalRoot button:has-text("Run self-check")'); await page.waitForTimeout(300);
  const checks = await G(() => ({ ok: document.querySelectorAll('.checks .ok').length, bad: [...document.querySelectorAll('.checks .bad')].map((e) => e.textContent) }));
  check('Help still runs the self-check, and it passes', checks.ok > 5 && checks.bad.length === 0, checks);
  await page.click('#modalRoot button:has-text("Close")');
  await page.keyboard.press('?');
  check('? still opens Help', (await modalTitle()) === 'Keyboard shortcuts');
  await page.keyboard.press('Escape');

  // ---- 1j. The top bar works while walking: Esc closes a menu or dialog without leaving Walk, and typing reaches the dialog.
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await enterWalk();
  const at = await G(() => { const p = Gridwalk.Raycaster.poke({}); return [p.x, p.y, p.a]; });
  await page.click('#btnMapMenu'); await page.click('#btnRename'); await page.waitForTimeout(100);
  await page.fill('#rename-map', ''); await page.keyboard.type('wasd hall');
  check('typing in a dialog while walking reaches the field', (await page.inputValue('#rename-map')) === 'wasd hall', await page.inputValue('#rename-map'));
  await page.waitForTimeout(200);
  check('and does not move the walker', JSON.stringify(await G(() => { const p = Gridwalk.Raycaster.poke({}); return [p.x, p.y, p.a]; })) === JSON.stringify(at));
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  check('Enter renames the map while walking, and Walk stays open', (await mapName()) === 'wasd hall' && (await modalTitle()) === null && (await mode()) === 'fp', await mapName());
  await page.click('#btnUndo'); await page.waitForTimeout(100);
  check('Undo in the top bar restores the name while walking', (await mapName()) !== 'wasd hall' && (await mode()) === 'fp', await mapName());
  await page.click('#btnMapMenu'); await page.click('#btnRename'); await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  check('Esc closes the dialog and stays in Walk', (await modalTitle()) === null && (await mode()) === 'fp');
  await page.click('#btnFile'); await page.keyboard.press('Escape');
  check('Esc closes the File menu and stays in Walk', !(await visible('#fileMenu')) && (await mode()) === 'fp');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  check('then Esc leaves Walk as before', (await mode()) === '2d');

  // ---- 1k. Nothing overflows or wraps at 1200, 1280 and 1440 pixels wide, even with a long map name. 1200 stands in for
  // Linux at 1280: its fonts run wider, and a long name with "Crypt and catacombs" overflowed there by 12 px (CI run 48704492082).
  // slack: the width left in the two spacers around the view switcher, the room before anything would scroll
  const fits = (sel) => G((s) => { const el = document.querySelector(s), kids = [...el.children].filter((c) => c.offsetParent !== null), tops = new Set(kids.map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))); return { overflow: el.scrollWidth - el.clientWidth, rows: tops.size, height: Math.round(el.getBoundingClientRect().height), slack: Math.round([...el.querySelectorAll(':scope > .grow')].reduce((a, g) => a + g.getBoundingClientRect().width, 0)) }; }, sel);
  for (const [w, hgt] of [[1200, 760], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(200);
    for (const name of ['Goblin Warren', 'The Very Long Name Of A Dungeon Under The Old Abbey Ruins']) {
      await G((n) => Gridwalk.Editor.setProp(null, 'name', n), name); await page.waitForTimeout(100);
      const t = await fits('#topbar');
      check(w + ' px, "' + name.slice(0, 20) + '": top bar fits on one row', t.overflow <= 0 && t.rows === 1 && t.height === 43, t);
      const clipped = await G(() => document.getElementById('mapChipName').scrollWidth > document.getElementById('mapChipName').clientWidth);
      if (name.length > 40) check(w + ' px: a long map name ends in an ellipsis instead of pushing the bar', clipped);
    }
    // the worst case: a long map name and the setting with the longest name
    const longest = await G(() => Gridwalk.Model.SETTINGS.slice().sort((a, b) => b.name.length - a.name.length)[0].settingId);
    await G((id) => Gridwalk.Editor.setSetting(id), longest); await page.waitForTimeout(100);
    const tw = await fits('#topbar');
    check(w + ' px, long name and the longest setting name (' + longest + '): top bar fits on one row', tw.overflow <= 0 && tw.rows === 1 && tw.height === 43, tw);
    await G(() => Gridwalk.Editor.undo()); await page.waitForTimeout(100);
    await grabBar('#topbar', 'menu-topbar-' + w + '.png');
    await page.click('#btnFile'); await page.waitForTimeout(100);
    const fm = await page.locator('#fileMenu').boundingBox();
    check(w + ' px: the File menu stays inside the window', fm.x >= 0 && fm.x + fm.width <= w, fm);
    await page.keyboard.press('Escape');
    await page.click('#btnMapMenu'); await page.screenshot({ path: 'e2e/out/menu-chip-' + w + '.png', clip: { x: 0, y: 0, width: w, height: 260 } }); await page.keyboard.press('Escape');
  }

  // ---- 1l. The top bar's view toggles and Style button show their names (docs/plans/2026-12-11-rail-layout.md left them icon-only).
  // At 1460 px and wider Grid, Light, Below and the style's name show; under 1460 px one @media rule hides them again, so a narrow
  // window looks as it did. 1460 is where, on Windows, a normal map name (The Sunken Keep) still shows whole and the worst case (the longest setting name and a long map name)
  // still leaves the map's name 40 px. Linux fonts are wider: there the worst case shrinks the name to its 2em floor (28 px, `.mapchip b` min-width) and The Sunken Keep
  // ends in an ellipsis at 1460. The owner accepted that on 2026-12-14 (#152, option A), so the cross-platform gate is the 28 px floor and the whole-name check runs on Windows only.
  // 1440 stays icon-only, so the 18 compared screenshots at 1440 px are unchanged.
  const NAME_FLOOR = 28, ON_WINDOWS = process.platform === 'win32';
  const LABEL_BREAKPOINT = 1460;
  const labelState = () => G(() => {
    const bar = document.getElementById('topbar'), br = bar.getBoundingClientRect();
    const kids = [...bar.children].filter((c) => c.offsetParent !== null && getComputedStyle(c).visibility !== 'hidden' && c.getBoundingClientRect().width > 0);
    const rects = kids.map((c) => { const r = c.getBoundingClientRect(); return { id: c.id || c.className, l: r.left, r: r.right, t: r.top, b: r.bottom }; });
    let overlap = null;
    for (let i = 0; i < rects.length; i++) {
      if (rects[i].l < br.left - 0.5 || rects[i].r > br.right + 0.5 || rects[i].t < br.top - 0.5 || rects[i].b > br.bottom + 0.5) overlap = 'outside the bar: ' + rects[i].id;
      for (let j = i + 1; j < rects.length; j++) if (rects[i].l < rects[j].r - 0.5 && rects[j].l < rects[i].r - 0.5 && rects[i].t < rects[j].b - 0.5 && rects[j].t < rects[i].b - 0.5) overlap = rects[i].id + ' overlaps ' + rects[j].id;
    }
    const lab = (el) => { const s = el.querySelector('span, .nm'); if (!s) return null; const cs = getComputedStyle(s), r = s.getBoundingClientRect(), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3; return { text: s.textContent, shown: cs.display !== 'none' && r.width > 0, oneLine: r.height <= lh * 1.5, clipped: s.scrollWidth > s.clientWidth + 1, inside: r.left >= el.getBoundingClientRect().left && r.right <= el.getBoundingClientRect().right }; };
    return { overlap, overflow: bar.scrollWidth - bar.clientWidth, rows: new Set(kids.map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))).size,
      toggles: [...document.querySelectorAll('#mbShow .mb-tog')].map((b) => ({ key: b.dataset.show, ...lab(b), pressed: b.getAttribute('aria-pressed'), disabled: b.getAttribute('aria-disabled'), title: b.title, w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) })),
      style: { ...lab(document.getElementById('btnStyle')), h: Math.round(document.getElementById('btnStyle').getBoundingClientRect().height), title: document.getElementById('btnStyle').title }, nameW: document.getElementById('mapChipName').clientWidth };
  });
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ settingId: 'dungeon' }))); await page.waitForTimeout(100);
  const longestSetting = await G(() => Gridwalk.Model.SETTINGS.slice().sort((a, b) => b.name.length - a.name.length)[0].settingId);
  for (const withBelow of [false, true]) {
    if (withBelow) { await G(() => { Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(0); }); await page.waitForTimeout(100); } // addLevel adds one below and moves to it; go back up, so there is a level below
    check(withBelow ? 'Below is enabled with a level below' : 'with one level there is no Below button at all', withBelow ? (await G(() => document.querySelector('#mbShow [data-show="showGhost"]').getAttribute('aria-disabled'))) === null : (await page.locator('#mbShow [data-show="showGhost"]').count()) === 0);
    for (const [w, labelled] of [[1920, true], [LABEL_BREAKPOINT + 20, true], [LABEL_BREAKPOINT, true], [LABEL_BREAKPOINT - 20, false], [1280, false]]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
      const s = await labelState(), tag = w + ' px, ' + (withBelow ? 'a level below' : 'one level') + ': ';
      check(tag + (withBelow ? 'Grid, Light and Below ' : 'Grid and Light ') + (labelled ? 'show their names' : 'hide their names'), JSON.stringify(s.toggles.map((t) => t.shown)) === JSON.stringify(withBelow ? [labelled, labelled, labelled] : [labelled, labelled]), s.toggles.map((t) => t.shown));
      check(tag + 'the names are ' + (withBelow ? 'Grid, Light and Below' : 'Grid and Light only'), s.toggles.map((t) => t.text).join(',') === (withBelow ? 'Grid,Light,Below' : 'Grid,Light'), s.toggles.map((t) => t.text));
      check(tag + 'the Style button ' + (labelled ? 'shows the style name' : 'hides the style name'), s.style.shown === labelled && s.style.text === 'Tactical', s.style);
      check(tag + 'no top bar child overlaps another or leaves the bar, and the bar does not scroll', s.overlap === null && s.overflow <= 0 && s.rows === 1, s);
      if (labelled) check(tag + 'labels stay on one line, whole and inside their buttons', s.toggles.every((t) => t.oneLine && !t.clipped && t.inside) && s.style.oneLine && !s.style.clipped && s.style.inside, s);
      check(tag + 'the buttons keep their 30 px height', s.toggles.every((t) => t.h === 30) && s.style.h === 30, [s.toggles.map((t) => t.h), s.style.h]);
      if (!labelled) check(tag + 'the toggles are the 30 px squares again', s.toggles.every((t) => t.w === 30), s.toggles.map((t) => t.w));
      if (w === 1920) check(tag + 'tooltips, aria-pressed and aria-disabled stay', s.toggles.every((t) => /\([GLH]\)/.test(t.title) && (t.pressed === 'true' || t.pressed === 'false')) && (!withBelow || s.toggles[2].disabled === null), s.toggles.map((t) => [t.title.slice(0, 12), t.pressed, t.disabled]));
      if (labelled && withBelow) check(tag + 'Below stays one line with its label when the level below exists', s.toggles[2].shown && s.toggles[2].disabled === null);
      if (labelled && withBelow) {
        await G(() => Gridwalk.Editor.setLevel(1)); await page.waitForTimeout(100);
        const d = await labelState();
        check(tag + 'on the lowest level Below stays dimmed with its label', d.toggles.length === 3 && d.toggles[2].shown && d.toggles[2].disabled === 'true', d.toggles[2]);
        await G(() => Gridwalk.Editor.setLevel(0)); await page.waitForTimeout(100);
      }
      if (!withBelow) check(tag + 'the Show group is just Grid and Light, with no gap where Below was', s.toggles.length === 2 && (await G(() => { const b = [...document.querySelectorAll('#mbShow .mb-tog')], g = document.getElementById('mbShow').getBoundingClientRect(); return Math.abs(g.right - b[1].getBoundingClientRect().right) < 1; })), s.toggles.length);
    }
  }
  check('the Show group keeps its label', (await page.locator('#mbShow').getAttribute('aria-label')) === 'Show');

  // ---- 1m. Below is offered only when the map has a second level: gone with one level, back as soon as a level is added, gone again on undo.
  {
    const belowButtons = () => page.locator('#mbShow [data-show="showGhost"]').count();
    const settle = () => page.waitForTimeout(120);
    await page.setViewportSize({ width: 1440, height: 900 }); await settle();
    await G(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ settingId: 'dungeon' }))); await settle();
    check('a one-level map: the bar offers Grid and Light, with no Below', (await belowButtons()) === 0 && (await page.locator('#mbShow .mb-tog').count()) === 2);
    const hint = () => G(() => document.getElementById('levelProps').textContent.includes('Below, in the top bar'));
    check('a one-level map: the Level panel does not point to a Below button', (await hint()) === false);
    await parkMouse(); await page.keyboard.press('h'); await settle();
    check('H on a one-level map does nothing', (await G(() => Gridwalk.Editor.state.showGhost)) === true && (await belowButtons()) === 0);
    await page.screenshot({ path: 'e2e/out/menu-bar-below-one-level-1440.png' });
    await showPanel('levels'); await page.click('#btnAddLevel'); await settle(); // the real Levels panel button, which adds a level and moves to it
    check('adding a level from the Levels panel brings Below back', (await belowButtons()) === 1 && (await G(() => Gridwalk.Editor.state.map.levels.length)) === 2);
    await page.screenshot({ path: 'e2e/out/menu-bar-below-two-levels-1440.png' });
    check('two levels: the Level panel explains the Below button', (await hint()) === true);
    await G(() => Gridwalk.Editor.undo()); await settle();
    check('undoing the add takes Below away again', (await belowButtons()) === 0 && (await G(() => Gridwalk.Editor.state.map.levels.length)) === 1);
    await G(() => Gridwalk.Editor.redo()); await settle();
    check('redoing the add shows Below again', (await belowButtons()) === 1);
    await G(() => { Gridwalk.Editor.addLevel(); }); await settle();
    check('three levels: Below is still there', (await belowButtons()) === 1 && (await G(() => Gridwalk.Editor.state.map.levels.length)) === 3);
    await G(() => Gridwalk.Editor.deleteLevel()); await settle();
    check('deleting a level down to two keeps Below', (await belowButtons()) === 1);
    await G(() => Gridwalk.Editor.deleteLevel()); await settle();
    check('deleting a level down to one removes Below', (await belowButtons()) === 0 && (await G(() => Gridwalk.Editor.state.map.levels.length)) === 1);
    const rows = [];
    for (const id of await G(() => Gridwalk.Generators.SAMPLES.map((s) => s.id))) {
      await G((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await settle();
      rows.push({ id, levels: await G(() => Gridwalk.Editor.state.map.levels.length), below: await belowButtons() });
    }
    check('loading each sample map shows Below only when it has two or more levels', rows.length > 0 && rows.every((r) => r.below === (r.levels > 1 ? 1 : 0)), rows);
    check('the samples cover both one-level and multi-level maps', rows.some((r) => r.levels === 1) && rows.some((r) => r.levels > 1), rows);
    await G(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ settingId: 'dungeon' }))); await G(() => { Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(0); }); await settle(); // the two-level map the checks below expect
  }
  // The Style button names the current style after each switch, in the labelled layout.
  await page.setViewportSize({ width: LABEL_BREAKPOINT, height: 900 }); await page.waitForTimeout(150);
  for (const [id, nm] of [['parchment', 'Parchment'], ['painted', 'Painted'], ['tactical', 'Tactical']]) {
    await page.click('#btnStyle'); await page.click('#styleMenu [data-style="' + id + '"]'); await page.waitForTimeout(150);
    const s = await labelState();
    check(LABEL_BREAKPOINT + ' px: after switching to ' + nm + ' the Style button reads ' + nm + ', on one line', s.style.text === nm && s.style.shown && s.style.oneLine && !s.style.clipped && s.style.inside && s.overlap === null && s.overflow <= 0, s.style);
    await grabBar('#topbar', 'menu-topbar-labels-' + id + '.png');
  }
  // The worst case at the breakpoint: the longest setting name and a long map name. The name shrinks, and keeps at least its 28 px floor (40 px on Windows).
  await G((id) => Gridwalk.Editor.setSetting(id), longestSetting);
  await G((n) => Gridwalk.Editor.setProp(null, 'name', n), 'The Very Long Name Of A Dungeon Under The Old Abbey Ruins'); await page.waitForTimeout(150);
  const minName = ON_WINDOWS ? 40 : NAME_FLOOR;
  for (const w of [LABEL_BREAKPOINT, LABEL_BREAKPOINT + 20]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const s = await labelState();
    check(w + ' px, longest setting name and a long map name: labels show, the bar fits, and the map name keeps at least ' + minName + ' px (it has ' + s.nameW + ')', s.toggles.every((t) => t.shown) && s.overlap === null && s.overflow <= 0 && s.rows === 1 && s.nameW >= minName, { nameW: s.nameW, overlap: s.overlap, overflow: s.overflow });
  }
  await G(() => Gridwalk.Editor.undo()); await G(() => Gridwalk.Editor.undo()); await page.waitForTimeout(100);
  // A normal map name at the breakpoint: whole on Windows (at 1440 px with labels it lost its last half character to an ellipsis); elsewhere it may end in an ellipsis, and keeps its floor.
  await G(() => Gridwalk.Editor.setProp(null, 'name', 'The Sunken Keep')); await page.setViewportSize({ width: LABEL_BREAKPOINT, height: 900 }); await page.waitForTimeout(150);
  const sunken = await G(() => { const e = document.getElementById('mapChipName'); return { whole: e.scrollWidth <= e.clientWidth, w: e.clientWidth }; });
  if (ON_WINDOWS) check(LABEL_BREAKPOINT + ' px: the map name The Sunken Keep shows whole, not cut with an ellipsis', sunken.whole, sunken);
  else check(LABEL_BREAKPOINT + ' px: the map name The Sunken Keep keeps at least ' + NAME_FLOOR + ' px (' + (sunken.whole ? 'whole' : 'ends in an ellipsis on this platform\'s fonts') + ')', sunken.w >= NAME_FLOOR, sunken);
  await G(() => Gridwalk.Editor.undo()); await page.waitForTimeout(100);
  // The key still lights the toggle, with its label.
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);
  const gridBefore = await G(() => document.querySelector('#mbShow [data-show="showGrid"]').getAttribute('aria-pressed'));
  await parkMouse(); await page.locator('#stage').focus().catch(() => {}); await page.keyboard.press('g'); await page.waitForTimeout(100);
  const gridAfter = await G(() => document.querySelector('#mbShow [data-show="showGrid"]').getAttribute('aria-pressed'));
  check('the key G still flips the Grid toggle', gridBefore !== gridAfter, [gridBefore, gridAfter]);
  await page.keyboard.press('g'); await page.waitForTimeout(100);
  // Six levels, for the later checks. The slice 4 section below tests the list itself.
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(150);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ settingId: 'dungeon' }))); await page.waitForTimeout(100);
  await showPanel('levels');
  for (let i = 0; i < 5; i++) await page.click('#btnAddLevel');
  await page.waitForTimeout(150);
  check('six levels do not widen the Levels panel', await G(() => { const r = document.getElementById('left'); return Gridwalk.Editor.state.map.levels.length === 6 && r.scrollWidth - r.clientWidth <= 0; }));

  // ======================================================================
  // Slice 2: the setting picker under the chip
  // ======================================================================
  const nSettings = await G(() => Gridwalk.Model.SETTINGS.length);
  const mapSetting = () => G(() => Gridwalk.Editor.state.map.settingId);
  const marked = () => G(() => [...document.querySelectorAll('#settingMenu .setting-card.on')].map((c) => c.dataset.setting));
  const canUndo = () => G(() => Gridwalk.History.canUndo());
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await parkMouse();
  check('the old Setting list is gone', (await page.locator('#selSetting').count()) === 0);
  check('the setting picker starts closed', !(await visible('#settingMenu')));
  check('the rail has a Setting item that says what it changes', (await page.locator('#rail-setting').count()) === 1 && /Setting for the whole map/.test(await page.locator('#rail-setting').getAttribute('title')), await page.locator('#rail-setting').getAttribute('title'));

  // ---- 2a. The chip's "Dungeon ▾" opens the panel under the chip.
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  check('"Dungeon ▾" opens the setting picker', await visible('#settingMenu'));
  const capText = (await page.locator('#settingMenu .setcap').innerText()).replace(/\s+/g, ' ');
  check('the picker says the setting covers the whole map and every level', /whole map/.test(capText) && /levels?/.test(capText), capText);
  check('the picker says what a setting changes, and that changing it keeps what you drew', /colours/.test(capText) && /objects/i.test(capText) && /first-person/i.test(capText) && /keeps everything you drew/.test(capText), capText);
  check('the picker lists all ' + nSettings + ' settings', (await page.locator('#settingMenu .setting-card').count()) === nSettings, await page.locator('#settingMenu .setting-card').count());
  const groupNames = (await page.locator('#settingMenu .set-group').allInnerTexts()).join('|');
  check('in five groups', (await page.locator('#settingMenu .set-group').count()) === 5, groupNames);
  check('the current setting is the one marked', JSON.stringify(await marked()) === '["dungeon"]', await marked());
  const geo = await G(() => { const m = document.getElementById('settingMenu').getBoundingClientRect(), c = document.getElementById('mapChip').getBoundingClientRect(); return { top: m.top, chipBottom: c.bottom, left: m.left, chipLeft: c.left, right: m.right, bottom: m.bottom }; });
  check('the panel sits under the chip, lined up with its left edge', geo.top >= geo.chipBottom && geo.top - geo.chipBottom < 16 && Math.abs(geo.left - geo.chipLeft) < 2, geo);
  const ink = await G(() => [...document.querySelectorAll('#settingMenu canvas')].map((src) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; }));
  check('every thumbnail is drawn (many colours each)', ink.length === nSettings && ink.every((n) => n > 15), ink.filter((n) => n <= 15).length + ' plain of ' + ink.length);
  check('no image is embedded in the picker', (await page.locator('#settingMenu img').count()) === 0);
  await page.screenshot({ path: 'e2e/out/menu-setting-picker-1440.png' });
  await G(() => { document.querySelector('#settingMenu canvas').dataset.cached = 'yes'; });
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('a second click on "Dungeon ▾" closes the picker', !(await visible('#settingMenu')));
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('opening it again reuses the drawn thumbnails', (await visible('#settingMenu')) && (await G(() => document.querySelector('#settingMenu canvas').dataset.cached)) === 'yes');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check('Esc closes the picker', !(await visible('#settingMenu')));

  // ---- 2b. Clicking a setting is one undoable step, and the chip follows.
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  const chipBefore = await G(() => document.getElementById('mapChipThumb').toDataURL());
  const levelsBefore = await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels));
  await page.click('#settingMenu .setting-card[data-setting="forest"]'); await page.waitForTimeout(200);
  const forestName = await G(() => Gridwalk.Model.getSetting('forest').name);
  check('clicking a setting closes the picker', !(await visible('#settingMenu')));
  check('and changes the map\'s setting', (await mapSetting()) === 'forest', await mapSetting());
  check('and keeps everything that was drawn', (await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels))) === levelsBefore);
  check('the chip shows the new setting name and picture', (await page.locator('#mapChipSetting').innerText()) === forestName && (await G(() => document.getElementById('mapChipThumb').toDataURL())) !== chipBefore, await page.locator('#mapChipSetting').innerText());
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('reopened, the picker marks the new setting', JSON.stringify(await marked()) === '["forest"]', await marked());
  await page.keyboard.press('Escape');
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  check('one undo restores the old setting', (await mapSetting()) === 'dungeon', await mapSetting());
  check('and the chip name', (await page.locator('#mapChipSetting').innerText()) === 'Dungeon');
  await page.click('#btnRedo'); await page.waitForTimeout(150);
  check('redo applies it again', (await mapSetting()) === 'forest');
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  const canUndoBefore = await canUndo();
  await page.click('#btnSettingPart'); await page.click('#settingMenu .setting-card[data-setting="dungeon"]'); await page.waitForTimeout(150);
  check('choosing the setting already in use closes the picker and adds no undo step', !(await visible('#settingMenu')) && (await mapSetting()) === 'dungeon' && (await canUndo()) === canUndoBefore);

  // ---- 2c. The chip menu's Change setting and the rail's Setting item open the same panel.
  await page.click('#btnMapMenu'); await page.click('#btnChangeSetting'); await page.waitForTimeout(100);
  check('Change setting… in the chip menu opens the picker and closes the menu', (await visible('#settingMenu')) && !(await visible('#mapMenu')));
  check('under the chip', (await G(() => document.getElementById('settingMenu').getBoundingClientRect().top >= document.getElementById('mapChip').getBoundingClientRect().bottom)));
  await page.keyboard.press('Escape');
  check('Esc closes it', !(await visible('#settingMenu')));
  await page.click('#rail-setting'); await page.waitForTimeout(100);
  check('the rail\'s Setting item opens the same picker', (await visible('#settingMenu')) && (await page.locator('#settingMenu .setting-card').count()) === nSettings);
  await page.click('#rail-setting'); await page.waitForTimeout(100);
  check('a second click on the Setting item closes it', !(await visible('#settingMenu')));
  await page.click('#btnSettingPart'); await parkMouse(); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  check('a click outside closes the picker', !(await visible('#settingMenu')) && (await mapSetting()) === 'dungeon');
  await page.click('#btnSettingPart'); await page.click('#btnFile'); await page.waitForTimeout(100);
  check('opening the File menu closes the picker', !(await visible('#settingMenu')) && (await visible('#fileMenu')));
  await page.keyboard.press('Escape');
  await page.click('#btnLeft'); await page.waitForTimeout(100);
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('with the panel hidden, "Dungeon ▾" still opens the picker', !(await visible('#left')) && (await visible('#settingMenu')));
  await page.keyboard.press('Escape');
  await page.click('#btnLeft'); await page.waitForTimeout(100);
  check('the panel button shows the panel again', await visible('#left'));

  // ---- 2d. The panel fits a 1280 x 800 window and scrolls inside itself.
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(200);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  const fit = await G(() => { const m = document.getElementById('settingMenu'), r = m.getBoundingClientRect(), sc = m.querySelector('.setscroll'); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, innerH: innerHeight, innerW: innerWidth, scrolls: sc.scrollHeight > sc.clientHeight, pageScrolls: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth }; });
  check('at 1280 x 800 the panel fits inside the window', fit.top >= 0 && fit.bottom <= fit.innerH && fit.left >= 0 && fit.right <= fit.innerW, fit);
  check('it scrolls inside itself, not the page', fit.scrolls && !fit.pageScrolls, fit);
  await page.locator('#settingMenu .setting-card').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(100);
  check('every setting can be reached by scrolling the panel', await G(() => { const m = document.getElementById('settingMenu').getBoundingClientRect(), c = [...document.querySelectorAll('#settingMenu .setting-card')].pop().getBoundingClientRect(); return c.bottom <= m.bottom + 1 && c.top >= m.top; }));
  await page.screenshot({ path: 'e2e/out/menu-setting-picker-1280.png' });
  await page.keyboard.press('Escape');
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('reopened, the list starts at the top again', (await G(() => document.querySelector('#settingMenu .setscroll').scrollTop)) === 0);
  await page.keyboard.press('Escape');
  // A new map style redraws the thumbnails the next time the picker opens.
  await G(() => Gridwalk.Editor.setOption('styleId', 'parchment')); await page.waitForTimeout(100);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  check('after a style change the picker redraws its thumbnails', (await G(() => document.querySelector('#settingMenu canvas').dataset.cached)) === undefined);
  await page.keyboard.press('Escape');
  await G(() => Gridwalk.Editor.setOption('styleId', 'tactical'));

  // ---- 2e. The keyboard reaches the picker (code review on PR 69): opening it focuses the current setting, and keys inside
  // it move between cards instead of firing editor shortcuts. Objects are selected, so a stray arrow would nudge them.
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);
  await G(() => Gridwalk.Editor.selectAll());
  const objPos = () => G(() => Gridwalk.Editor.level().objects.map((o) => o.x + ',' + o.y).join(' '));
  const posBefore = await objPos();
  const startSetting = await G(() => Gridwalk.Editor.state.map.settingId);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  const focused = () => G(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.setting || a.id || a.tagName : null; });
  check('opening the picker focuses the current setting', (await focused()) === startSetting, await focused());
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(50);
  const right = await focused();
  check('ArrowRight moves to the next setting', !!right && right !== startSetting, right);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(50);
  const down = await focused();
  check('ArrowDown moves to a setting in the next row', !!down && down !== right, down);
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  check('Tab inside the picker does not start Walk', (await G(() => Gridwalk.Editor.state.mode)) !== 'fp');
  check('the picker is still open after Tab', await G(() => !document.getElementById('settingMenu').hidden));
  check('arrows inside the picker do not nudge the selection', (await objPos()) === posBefore);
  await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(50);
  const chosen = await focused();
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  check('Enter picks the focused setting', (await G(() => Gridwalk.Editor.state.map.settingId)) === chosen && chosen !== startSetting, chosen);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  check('one undo restores the setting picked by keyboard', (await G(() => Gridwalk.Editor.state.map.settingId)) === startSetting);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.waitForTimeout(50);
  // Safari and WebKit do not focus a button when it is clicked, so the menu remembers no opener button there and focus goes to the map chip.
  if (E2E.name === 'webkit') E2E.skip('Esc gives focus back to the setting button', 'WebKit does not focus a clicked button; focus goes to ' + (await focused()));
  else check('Esc closes the picker and gives focus back to its button', (await focused()) === 'btnSettingPart');
  await page.click('#btnFile'); await page.waitForTimeout(100);
  const fileFirst = await focused();
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(50);
  check('the File menu takes focus, and ArrowDown moves to its next item', !!fileFirst && (await focused()) !== fileFirst, [fileFirst, await focused()]);
  await page.keyboard.press('Escape');
  check('arrows inside the File menu do not nudge the selection', (await objPos()) === posBefore);
  { // On a first visit nothing is kept. Home is there all the same, and the arrows reach every item, both ways.
    const first = await browser.newContext(), p = await first.newPage();
    await E2E.openEditor(p); await p.keyboard.press('Escape'); await p.click('#btnFile'); await p.waitForTimeout(100);
    const at = () => p.evaluate(() => document.activeElement.id), down = [await at()], up = [];
    for (let i = 0; i < 8; i++) { await p.keyboard.press('ArrowDown'); down.push(await at()); }
    for (let i = 0; i < 8; i++) { await p.keyboard.press('ArrowUp'); up.push(await at()); }
    const all = await p.evaluate(() => [...document.querySelectorAll('#fileMenu .mi')].filter((b) => b.offsetParent).map((b) => b.id));
    check('with nothing kept, the arrows reach every item of the File menu, down and up', all.includes('btnHome') && all.length === 9 && JSON.stringify(down) === JSON.stringify(all) && JSON.stringify(up) === JSON.stringify(all.slice(0, 8).reverse()), [all, down, up]);
    await first.close();
  }
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  const gridWas = await G(() => Gridwalk.Editor.state.showGrid);
  await page.keyboard.press('g'); await page.waitForTimeout(80);
  check('letter shortcuts still reach the editor with a menu open (G toggles the grid)', (await G(() => Gridwalk.Editor.state.showGrid)) === !gridWas);
  await page.keyboard.press('g'); await page.keyboard.press('Escape');
  await G(() => Gridwalk.Editor.select(null));

  // ======================================================================
  // Slice 3: the bar, in Map view. Since the rail layout it is the left part of the line along the bottom.
  // ======================================================================
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
  await G(() => { localStorage.removeItem('gridwalk.style'); Gridwalk.Editor.setOption('styleId', 'tactical'); Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); }); await page.waitForTimeout(200);
  await parkMouse();
  const tool = () => G(() => Gridwalk.Editor.state.tool);
  const barKeys = () => G(() => [...document.querySelectorAll('#mbKeys > span')].map((s) => [...s.querySelectorAll('kbd')].map((k) => k.textContent).join('+') + ' ' + s.lastChild.textContent));
  const barTool = () => G(() => document.querySelector('#mbTool span').textContent);
  const barChoice = () => G(() => { const b = document.querySelector('#mbChoice b'); return b ? b.textContent : null; });
  const dispOpen = () => visible('#styleMenu');
  const tog = (key) => G((k) => { const b = document.querySelector('#mbShow [data-show="' + k + '"]'); return { on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed'), disabled: b.getAttribute('aria-disabled') === 'true', title: b.title }; }, key);
  const inkOf = (sel) => G((q) => [...document.querySelectorAll(q)].map((src) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 16) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return seen.size; }), sel);
  const opt = (k) => G((key) => Gridwalk.Editor.state[key], k);
  const rect = (sel) => G((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; }, sel);

  // ---- 3a. The bar is in the line along the bottom; Select, Measure and Erase and the level button float on the map; the canvas keeps the stage.
  check('the old Style list and Grid / Light / Below buttons are gone', (await page.locator('#selStyle, #tgGrid, #tgLight, #tgGhost').count()) === 0);
  check('the bar shows in Map view', await visible('#mapBar'));
  const [cvR, stR, barR, stsR, qtR, lbR] = [await rect('#cv'), await rect('#stage'), await rect('#mapBar'), await rect('#status'), await rect('#quickTools'), await rect('#btnLevel')];
  check('the canvas still fills the whole stage', cvR.x === stR.x && cvR.y === stR.y && cvR.w === stR.w && cvR.h === stR.h, { cvR, stR });
  check('the bar sits in the line along the bottom, under the map', barR.y >= stR.bottom - 1 && barR.bottom <= stsR.bottom + 1 && stsR.h === 34, { barR, stsR });
  check('Select, Measure and Erase sit on the map\'s top left', qtR.x - stR.x < 16 && qtR.y - stR.y < 16 && qtR.right < stR.right, qtR);
  check('the level button sits on the map\'s top right', stR.right - lbR.right < 16 && lbR.y - stR.y < 16, lbR);
  check('the rail and the panel sit left of the map', (await rect('#rail')).right <= (await rect('#left')).x + 1 && (await rect('#left')).right <= stR.x + 1);
  await page.keyboard.press('0'); await page.waitForTimeout(150);
  const fit0 = await G(() => ({ ox: Gridwalk.Editor.state.view.ox, oy: Gridwalk.Editor.state.view.oy }));
  check('a fitted map starts right of the quick tools and below the level button', fit0.ox >= qtR.right - stR.x && fit0.oy >= lbR.bottom - stR.y, { fit0, qt: qtR.right - stR.x, lb: lbR.bottom - stR.y });

  // ---- 3b. The tool's name, icon and keys, for every tool, by real clicks on the rail and on the map's top left.
  for (const [id, name, label] of [['select', 'Select'], ['brush', 'Brush'], ['room', 'Room'], ['wall', 'Wall'], ['door', 'Door'], ['object', 'Object', 'Objects'], ['prefab', 'Prebuilt', 'Prebuilts'], ['measure', 'Measure'], ['erase', 'Erase']]) {
    const quick = ['select', 'measure', 'erase'].includes(id), btn = page.locator((quick ? '#quickTools button' : '#rail .ri') + '[data-tool="' + id + '"]');
    await btn.click(); await page.waitForTimeout(60);
    const k = await barKeys(), hint = TOOLS.find((t) => t.id === id).hint; // from the TOOLS table, not read back from the bar (#76: the rail's tools have no title while the panel is open)
    check('bar: ' + name + ' shows its name, icon and key-caps', (await barTool()) === name && (await page.locator('#mbTool svg').count()) === 1 && k.length >= 1 && (await page.locator('#mbKeys kbd').count()) >= k.length, k);
    check('bar: ' + name + '\'s tooltip still carries the hint', (await page.locator('#mbTool').getAttribute('title')).endsWith(hint), hint);
    check(name + ' is lit where it was clicked, and nowhere else', await G((t) => [...document.querySelectorAll('#rail .ri.on, #quickTools button.on')].map((b) => b.dataset.tool).join() === t, id));
    // 2026-12-11: the owner found the bar's keys easy to miss, so the tool's own section names it and says what to do.
    // A drawing tool's section is the panel's; Select, Measure and Erase get a section at the top of the panel, marked "in use".
    const sec = await G((q) => { const t = document.getElementById(q ? 'nowTitle' : 'optTitle'); return { title: t.querySelector('span').textContent, svg: !!t.querySelector('svg'), how: document.getElementById(q ? 'nowHow' : 'optHow').textContent, first: [...document.querySelectorAll('#left > section')].find((x) => !x.hidden && x.offsetParent !== null).id }; }, quick);
    check('panel: ' + name + '\'s own section is headed with its name and icon' + (quick ? ', first in the panel' : ''), sec.title === (label || name) && sec.svg && (!quick || sec.first === 'nowSection'), sec);
    check('panel: ' + name + '\'s section says what to do on the map', /map/.test(sec.how) && sec.how.length > 20, sec.how);
    check('panel: no hint text under the tool\'s choices for ' + name, (await page.locator('#toolOptions .hint, #nowOptions .hint').count()) === 0);
  }
  await page.keyboard.press('b'); await page.waitForTimeout(60);
  check('B: the bar follows the tool, with the Brush\'s keys', (await barTool()) === 'Brush' && JSON.stringify(await barKeys()) === JSON.stringify(['Drag paint', 'Shift+drag rectangle', 'Alt+drag erase']), await barKeys());

  // ---- 3c. The tool's choice: floor, wall type, door, object and prebuilt, picked with real clicks in the panel.
  check('Brush: the bar shows the floor', (await barChoice()) === (await G(() => Gridwalk.Model.TERRAIN_BY_ID[Gridwalk.Editor.state.terrainId].name)), await barChoice());
  const cobble = page.locator('#toolOptions .swatch', { hasText: 'Cobblestone' });
  await cobble.click(); await page.waitForTimeout(60);
  check('picking Cobblestone shows it, with its swatch', (await barChoice()) === 'Cobblestone' && (await G(() => getComputedStyle(document.querySelector('#mbChoice i')).backgroundColor)) !== 'rgba(0, 0, 0, 0)', await barChoice());
  await page.locator('#toolOptions .swatch[title^="Erase floor"]').click(); await page.waitForTimeout(60);
  check('the Brush\'s Erase swatch shows as "Erase floor"', (await barChoice()) === 'Erase floor' && (await page.locator('#mbChoice i.void').count()) === 1, await barChoice());
  await page.keyboard.press('w'); await page.locator('#toolOptions [data-wall="window"]').click(); await page.waitForTimeout(60);
  check('Wall: the bar shows the wall type', (await barChoice()) === 'Window', await barChoice());
  await page.locator('#toolOptions [data-wall="wall"]').click();
  await page.keyboard.press('d'); await page.locator('#toolOptions .cat-item', { hasText: 'Iron door' }).click(); await page.waitForTimeout(60);
  check('Door: the bar shows the door, with its picture', (await barChoice()) === 'Iron door' && (await page.locator('#mbChoice canvas').count()) === 1, await barChoice());
  // Slice 5: the library follows the panel, so the rail's Objects item shows the object list and its Prebuilts item the prebuilts.
  await page.locator('#rail .ri[data-tool="object"]').click();
  await page.locator('#catalog .cat-item[data-type-id="chest"]').first().click(); await page.waitForTimeout(60);
  check('Object: clicking Chest in the library shows it, with its picture', (await tool()) === 'object' && (await barChoice()) === 'Chest' && (await page.locator('#mbChoice canvas').count()) === 1, await barChoice());
  await page.keyboard.press('r'); await page.waitForTimeout(60);
  check('R turns it, and the bar says so', (await barChoice()) === 'Chest, 90°', await barChoice());
  await page.locator('#rail .ri[data-tool="prefab"]').click(); await page.waitForTimeout(150);
  if ((await page.locator('#catalog .cat-item.pre').count()) < 2) { await page.locator('#catalog .sub-head').first().click(); await page.waitForTimeout(150); }
  const pre = page.locator('#catalog .cat-item.pre').nth(1), preName = (await pre.locator('span').innerText()).trim();
  await pre.click(); await page.waitForTimeout(60);
  check('Prebuilt: clicking one in the library shows its name', (await tool()) === 'prefab' && (await barChoice()) === preName, (await barChoice()) + ' vs ' + preName);
  await page.keyboard.press('v');
  check('Select: the bar holds Objects and Area, on Objects, and nothing else', JSON.stringify(await page.locator('#mbSelect button').allInnerTexts()) === '["Objects","Area"]' && (await page.locator('#mbSelect button.on').innerText()) === 'Objects' && (await page.locator('#mbChoice button').count()) === 2);
  await page.screenshot({ path: 'e2e/out/menu-bar-select-1440.png', clip: { x: 0, y: stsR.y - 80, width: 1440, height: 80 + stsR.h } });

  // ---- 3d. Erase: its four choices sit in the bar, and at the top of the panel two by two with no label wrapped.
  await page.keyboard.press('x'); await page.waitForTimeout(60);
  const eraseBtns = page.locator('#mbErase button');
  check('Erase: the bar holds the four choices', (await eraseBtns.count()) === 4 && JSON.stringify(await eraseBtns.allInnerTexts()) === JSON.stringify(['Everything', 'Floor', 'Walls, doors', 'Objects']), await eraseBtns.allInnerTexts());
  await eraseBtns.nth(2).click(); await page.waitForTimeout(60);
  check('clicking "Walls, doors" in the bar sets the Erase drag to walls', (await opt('eraseMode')) === 'walls' && (await page.locator('#mbErase button.on').innerText()) === 'Walls, doors');
  check('the panel marks the same choice', (await page.locator('#nowOptions .seg button.on').innerText()) === 'Walls and doors');
  await eraseBtns.nth(3).click(); await page.waitForTimeout(60);
  check('clicking "Objects" sets it to objects', (await opt('eraseMode')) === 'objects');
  await page.locator('#nowOptions .seg button', { hasText: 'Floor only' }).click(); await page.waitForTimeout(60);
  check('the panel\'s choice still works, and the bar follows', (await opt('eraseMode')) === 'floor' && (await page.locator('#mbErase button.on').innerText()) === 'Floor');
  const lay = await G(() => [...document.querySelectorAll('#nowOptions .seg.two button')].map((b) => { const r = b.getBoundingClientRect(), lh = parseFloat(getComputedStyle(b).lineHeight) || 18; return { top: Math.round(r.top), h: Math.round(r.height), lines: Math.round((b.clientHeight - parseFloat(getComputedStyle(b).paddingTop) - parseFloat(getComputedStyle(b).paddingBottom)) / lh), wide: b.scrollWidth <= b.clientWidth }; }));
  check('the panel lays the four choices out two by two', lay.length === 4 && new Set(lay.map((b) => b.top)).size === 2, lay);
  check('no choice label wraps or is cut off', lay.every((b) => b.lines === 1 && b.wide), lay);
  await page.locator('#nowSection').screenshot({ path: 'e2e/out/menu-erase-panel.png' });
  await eraseBtns.nth(0).click();
  check('clicking "Everything" sets it back', (await opt('eraseMode')) === 'all');

  // ---- 3e. Show is three toggle buttons in the top bar, each with its icon; Style is a picture dropdown beside them (D1).
  await page.keyboard.press('b'); await parkMouse();
  check('the Display button and panel are gone', (await page.locator('#btnDisplay, #displayMenu').count()) === 0);
  check('Show holds Grid, Light and Below, each with an icon', JSON.stringify(await G(() => [...document.querySelectorAll('#mbShow .mb-tog')].map((b) => b.textContent.trim()))) === JSON.stringify(['Grid', 'Light', 'Below']) && (await page.locator('#mbShow .mb-tog svg').count()) === 3);
  check('Grid, Light and Below start lit and pressed', (await tog('showGrid')).on && (await tog('showGrid')).pressed === 'true' && (await tog('showLight')).on && (await tog('showGhost')).on);
  check('the Style button names Tactical and carries its picture', (await page.locator('#btnStyle .nm').innerText()) === 'Tactical' && (await inkOf('#btnStyle canvas'))[0] > 12);
  await page.click('#mbShow [data-show="showGrid"]'); await page.waitForTimeout(100);
  check('clicking Grid hides the grid and unlights the button', (await opt('showGrid')) === false && !(await tog('showGrid')).on && (await tog('showGrid')).pressed === 'false');
  await page.click('#mbShow [data-show="showGrid"]'); await page.waitForTimeout(100);
  check('clicking Grid again shows it', (await opt('showGrid')) === true && (await tog('showGrid')).on);
  await parkMouse();
  await page.keyboard.press('g'); await page.waitForTimeout(80);
  check('G still toggles the grid, and the button follows', (await opt('showGrid')) === false && !(await tog('showGrid')).on);
  await page.keyboard.press('g'); await page.keyboard.press('l'); await page.waitForTimeout(80);
  check('L still toggles light', (await opt('showLight')) === false && !(await tog('showLight')).on);
  await page.keyboard.press('l'); await page.keyboard.press('h'); await page.waitForTimeout(80);
  check('H still toggles the level below', (await opt('showGhost')) === false && !(await tog('showGhost')).on);
  await page.keyboard.press('h'); await page.waitForTimeout(80);
  await page.click('#btnStyle'); await page.waitForTimeout(150);
  check('Style opens its list', await dispOpen());
  const dg = await G(() => { const m = document.getElementById('styleMenu').getBoundingClientRect(), b = document.getElementById('btnStyle').getBoundingClientRect(); return { right: m.right, btnRight: b.right, top: m.top, btnBottom: b.bottom }; });
  check('the list hangs under the button, lined up with its right edge', Math.abs(dg.right - dg.btnRight) < 2 && dg.top >= dg.btnBottom && dg.top - dg.btnBottom < 16, dg);
  check('the list holds Tactical, Parchment, Painted, Print and Inkwash, each with a reason', JSON.stringify(await G(() => [...document.querySelectorAll('#styleMenu .style-row b')].map((b) => b.textContent))) === JSON.stringify(['Tactical', 'Parchment', 'Painted', 'Print', 'Inkwash']) && (await page.locator('#styleMenu .style-row small').count()) === 5);
  const dInk = await inkOf('#styleMenu canvas');
  const styleCount = await G(() => Object.keys(Gridwalk.Render2D.STYLES).length);
  check('one preview picture is drawn per map look (many colours each)', dInk.length === styleCount && dInk.every((n) => n > 12), dInk);
  check('no image is embedded in the top bar, the bar or the list', (await page.locator('#topbar img, #mapBar img, #styleMenu img').count()) === 0);
  check('Tactical is the style marked', await G(() => document.querySelector('#styleMenu [data-style="tactical"]').classList.contains('on') && !document.querySelector('#styleMenu [data-style="painted"]').classList.contains('on')));
  await page.screenshot({ path: 'e2e/out/menu-bar-display-1440.png' });
  await page.keyboard.press('Escape');
  check('Esc closes the list and stays in Map view', !(await dispOpen()) && (await mode()) === '2d');
  // Style is a preference of this browser, not map data: no undo step, and it survives a reload.
  // Paint one square of Stone (the Brush was left on its Erase swatch above), so there is an edit for Ctrl+Z to take back.
  await page.keyboard.press('b'); await page.locator('#toolOptions .swatch').filter({ hasText: /^Stone$/ }).click();
  const undoSteps = () => G(() => Gridwalk.History.sizes().undo);
  await paint(); const edited = await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels[0].cells[0][0])), stepsAfterEdit = await undoSteps();
  await page.click('#btnStyle'); await page.click('#styleMenu [data-style="painted"]'); await page.waitForTimeout(150);
  check('clicking Painted changes the style and closes the list', (await opt('styleId')) === 'painted' && !(await dispOpen()), await opt('styleId'));
  check('the Style button now names Painted', (await page.locator('#btnStyle .nm').innerText()) === 'Painted');
  check('the style is kept in this browser', (await G(() => localStorage.getItem('gridwalk.style'))) === '"painted"');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  check('one undo takes back the edit, not the style', stepsAfterEdit > 0 && (await undoSteps()) === stepsAfterEdit - 1 && (await opt('styleId')) === 'painted' && (await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels[0].cells[0][0]))) !== edited, { stepsAfterEdit, now: await undoSteps(), style: await opt('styleId') });
  check('the saved map does not carry the style', !(await G(() => /painted/.test(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  await page.screenshot({ path: 'e2e/out/menu-bar-display-painted-1440.png' });
  await page.click('#btnStyle'); await page.waitForTimeout(100);
  await parkMouse(); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  check('a click outside closes the list', !(await dispOpen()));
  // Below is greyed out on the lowest level, and says why.
  const nLevels = await G(() => Gridwalk.Editor.state.map.levels.length);
  await pickLevel(nLevels - 1);
  const belowCard = await tog('showGhost');
  check('on the lowest level, Below is greyed out and says why', belowCard.disabled && !belowCard.on && /no level below/.test(belowCard.title) && (await G(() => getComputedStyle(document.querySelector('#mbShow [data-show="showGhost"]')).opacity)) === '0.45', belowCard);
  // force: Playwright will not click an aria-disabled button by default; a person can, and nothing must happen.
  await page.click('#mbShow [data-show="showGhost"]', { force: true }); await page.waitForTimeout(80);
  check('clicking it changes nothing', (await opt('showGhost')) === true);
  await pickLevel(0);
  check('on the top level, Below is available again', !(await tog('showGhost')).disabled && (await tog('showGhost')).on);
  // A new setting redraws the Style button's picture.
  const thumbNow = () => G(() => document.querySelector('#btnStyle canvas').toDataURL());
  const dungeonThumb = await thumbNow();
  await G(() => Gridwalk.Editor.setSetting('forest')); await page.waitForTimeout(150);
  check('a new setting redraws the Style picture', (await thumbNow()) !== dungeonThumb);
  await G(() => Gridwalk.Editor.undo()); await page.waitForTimeout(100);
  await page.click('#btnStyle'); await page.click('#styleMenu [data-style="tactical"]'); await page.waitForTimeout(80);

  // ---- 3f. In Walk the bar shows Walk's keys instead (slice 6, checked below), and in Bird's-eye its own; an open Style list closes either way.
  await page.click('#btnStyle'); await page.waitForTimeout(80);
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  check('Tab with the list open moves within the list, and does not enter Walk', (await mode()) !== 'fp' && (await dispOpen()) && (await G(() => document.getElementById('styleMenu').contains(document.activeElement))));
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  await freeMouse();
  check('Walk with the list open enters Walk, and closes the list', (await mode()) === 'fp' && !(await dispOpen()));
  check('the bar shows in Walk; Show and Style turn invisible (slice 6)', (await visible('#mapBar')) && !(await isShown('#mbShow')) && !(await isShown('#btnStyle')));
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  check('back in Map view, the bar shows the tool, Show and Style again', (await visible('#mapBar')) && (await isShown('#mbShow')) && (await isShown('#btnStyle')) && !/Walk/.test(await page.locator('#mbTool').innerText()));
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await frameFocused();
  check("in Bird's-eye the bar shows; Show and Style turn invisible (slice 7)", (await visible('#mapBar')) && !(await isShown('#mbShow')) && !(await isShown('#btnStyle')) && /Bird/.test(await page.locator('#mbTool').innerText()));
  await parkMouse(); await page.keyboard.press('Escape'); await birdClosed();
  check("back from Bird's-eye, the bar shows again", await visible('#mapBar') && (await page.locator('.view3d').count()) === 0);

  // ---- 3g. Nothing near the top of the map is lost under the level button: the Measure label drops below it, handles stay clear.
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  const barBottom = (await rect('#btnLevel')).bottom - (await rect('#cv')).y;
  await G((y) => { const v = Gridwalk.Editor.state.view; v.oy = y; Gridwalk.Editor.invalidate(); }, Math.round(barBottom) + 4); await page.waitForTimeout(100);
  const cvBox = await page.locator('#cv').boundingBox();
  const cellAt = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: cvBox.x + v.ox + x * v.zoom, y: cvBox.y + v.oy + y * v.zoom }; };
  await page.keyboard.press('t');
  const m0 = await cellAt(3.5, 0.5), m1 = await cellAt(9.5, 0.5);
  await page.mouse.move(m0.x, m0.y); await page.mouse.down(); await page.mouse.move(m1.x, m1.y, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(100);
  check('Measure works on the top row, right under the level button', (await G(() => !!Gridwalk.Editor.state.measure)));
  await page.screenshot({ path: 'e2e/out/menu-bar-measure-top.png', clip: { x: cvBox.x, y: cvBox.y, width: Math.min(700, cvBox.width), height: 160 } });
  await page.keyboard.press('Escape');
  // An object on the top row, after a fit (0): its rotate handle, 24 px above it, stays clear of the level button and can be grabbed.
  await G(() => { Gridwalk.Editor.addObject(Gridwalk.Model.makeObject('chest', 5, 0, 0)); Gridwalk.Editor.changed(); });
  await page.keyboard.press('0'); await page.waitForTimeout(200);
  await page.keyboard.press('v'); const chestAt = await cellAt(5.5, 0.5); await page.mouse.click(chestAt.x, chestAt.y); await page.waitForTimeout(100);
  check('a click selects the chest on the top row', (await G(() => { const s = Gridwalk.Editor.state.selection, L = Gridwalk.Editor.level(); return !!s && s.kind === 'object' && L.objects.find((o) => o.id === s.ids[0]).typeId; })) === 'chest');
  const handleY = await G(() => { const v = Gridwalk.Editor.state.view; return v.oy - 24; }); // handles(): the rotate handle sits 24 px above the object's top edge
  check('after a fit, the rotate handle of a top-row object clears the level button, with room to click it', handleY - 9 >= barBottom, { handleY, barBottom });
  const rot = { x: chestAt.x, y: cvBox.y + handleY };
  check('the pointer over that handle reaches the map', await G((q) => document.elementFromPoint(q.x, q.y).id === 'cv', rot));
  await page.mouse.move(chestAt.x, chestAt.y); await page.waitForTimeout(80);
  await page.screenshot({ path: 'e2e/out/menu-bar-handles-top.png', clip: { x: cvBox.x, y: cvBox.y, width: Math.min(700, cvBox.width), height: 160 } });
  // An Erase drag that starts on the top row: its red preview shows.
  await page.keyboard.press('Escape'); await page.keyboard.press('x');
  const e0 = await cellAt(2.5, 0.5), e1 = await cellAt(7.5, 3.5);
  await page.mouse.move(e0.x, e0.y); await page.mouse.down(); await page.mouse.move(e1.x, e1.y, { steps: 5 }); await page.waitForTimeout(100);
  await page.screenshot({ path: 'e2e/out/menu-bar-erase-top.png', clip: { x: cvBox.x, y: cvBox.y, width: Math.min(700, cvBox.width), height: 200 } });
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(80);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(100);

  // ---- 3h. The bar fits on one row at 1200, 1280, 1360 and 1440 px, for every tool, with the longest names it can show.
  // slack: the width left at the bar's right end, before the readouts. On Linux (CI, where the references come from) 8 px spare is
  // enough. On Windows the check asks for 70 px, because the same row measured about 60 px wider on Linux (PR 70).
  // hidden: key pairs the bar dropped to fit. None may drop at these widths.
  await G(() => { const s = Gridwalk.Editor.state; s.terrainId = 'cobblestone'; s.doorTypeId = 'door_double'; s.objectTypeId = 'collapsing_floor'; s.placeRotation = 270; s.wallType = 'secret'; s.eraseMode = 'walls'; });
  const barFit = () => G(() => { const row = document.getElementById('mapBar'), k = document.getElementById('mbKeys'), b = row.getBoundingClientRect(), ends = [...row.children].filter((c) => c.offsetParent !== null).map((c) => c.getBoundingClientRect().right); return { slack: Math.round(b.right - Math.max(...ends)), overflow: row.scrollWidth - row.clientWidth, keysCut: k.scrollWidth - k.clientWidth, hidden: k.querySelectorAll(':scope > span[hidden]').length, height: Math.round(document.getElementById('status').getBoundingClientRect().height) }; });
  const SPARE = process.platform === 'linux' ? 8 : 70;
  for (const [w, hgt] of [[1200, 760], [1280, 800], [1360, 768], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(200);
    const worst = { slack: 1e9 };
    for (const id of ['select', 'brush', 'room', 'wall', 'door', 'object', 'prefab', 'measure', 'erase']) {
      await G((t) => Gridwalk.Editor.setTool(t), id); await page.waitForTimeout(40);
      const f = await barFit();
      if (f.slack < worst.slack) Object.assign(worst, f, { tool: id });
      if (!(f.overflow <= 0 && f.keysCut <= 0 && f.hidden === 0)) check(w + ' px, ' + id + ': the bar overflows, cuts or drops its keys', false, f);
    }
    check(w + ' px: the bar fits every tool on one row with ' + SPARE + ' px to spare', worst.slack >= SPARE && worst.height === 34, worst);
    await G(() => Gridwalk.Editor.setTool('brush')); await page.waitForTimeout(60);
    // The tool's and the choice's names can hide on a narrow window; the two ends of the bar take the pointer, so their tooltips show.
    const ends = await G(() => ['mbTool', 'mbChoice'].map((id) => { const el = document.getElementById(id), r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && !!el.title; }));
    check(w + ' px: the tool and its choice take the pointer and carry a tooltip', ends.every(Boolean), ends);
    await parkMouse();
    await page.screenshot({ path: 'e2e/out/menu-bar-brush-' + w + '.png', clip: { x: 0, y: hgt - 60, width: w, height: 60 } });
    await G(() => Gridwalk.Editor.setTool('erase')); await page.waitForTimeout(60);
    await page.screenshot({ path: 'e2e/out/menu-bar-erase-' + w + '.png', clip: { x: 0, y: hgt - 60, width: w, height: 60 } });
    await page.click('#btnStyle'); await page.waitForTimeout(150);
    const dm = await rect('#styleMenu');
    check(w + ' px: the Style list stays inside the window', dm.x >= 0 && dm.right <= w, dm);
    await page.screenshot({ path: 'e2e/out/menu-bar-display-' + w + '.png', clip: { x: 0, y: 0, width: w, height: 260 } });
    await page.keyboard.press('Escape');
  }
  // ---- 3i. Narrower than the bar was designed for, the keys drop whole pairs from the end and never cut one in half.
  await page.setViewportSize({ width: 1000, height: 700 }); await page.waitForTimeout(200);
  const narrow = [];
  for (const id of ['select', 'brush', 'wall', 'object', 'erase']) {
    await G((t) => Gridwalk.Editor.setTool(t), id); await page.waitForTimeout(40);
    const f = await barFit(); narrow.push(id + ' ' + f.hidden);
    if (!(f.keysCut <= 0 && f.overflow <= 0)) check('1000 px, ' + id + ': a key pair is cut in half', false, f);
  }
  check('at 1000 px the bar drops whole key pairs and cuts none', true, narrow.join(', '));
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);
  check('back at 1440 px, every Select key pair shows again', await G(() => { Gridwalk.Editor.setTool('select'); return document.querySelectorAll('#mbKeys > span[hidden]').length === 0; }));
  // ---- 3j. Style by keyboard (PR 70 review): the list takes focus, arrows move inside it without nudging the selection,
  // Tab stays in it instead of starting Walk, Enter picks a style and gives focus back to Style, and Esc does the same.
  await G(() => { Gridwalk.Editor.setTool('select'); Gridwalk.Editor.selectAll(); });
  const dPos = await G(() => Gridwalk.Editor.level().objects.map((o) => o.x + ',' + o.y).join(' '));
  await page.click('#btnStyle'); await page.waitForTimeout(120);
  const inPanel = () => G(() => document.getElementById('styleMenu').contains(document.activeElement));
  check('Style takes focus when it opens', await inPanel());
  check('the Style list opens on Tactical', (await G(() => document.activeElement.dataset.style)) === 'tactical');
  for (const [key, order] of [
    ['Tab', ['parchment', 'painted', 'print', 'inkwash', 'tactical']],
    ['Shift+Tab', ['inkwash', 'print', 'painted', 'parchment', 'tactical']],
  ]) {
    for (const style of order) {
      await page.keyboard.press(key); await page.waitForTimeout(60);
      check(key + ' reaches ' + style + ' and keeps the Style list open in Map view', (await mode()) !== 'fp' && (await inPanel()) && (await dispOpen()) && (await G(() => document.activeElement.dataset.style)) === style);
    }
  }
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60);
  check('arrows inside the Style list do not nudge the selection', (await G(() => Gridwalk.Editor.level().objects.map((o) => o.x + ',' + o.y).join(' '))) === dPos && (await inPanel()));
  check('the arrows reach Painted', (await G(() => document.activeElement.dataset.style)) === 'painted');
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60);
  check('the next arrow reaches Print', (await G(() => document.activeElement.dataset.style)) === 'print');
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60);
  check('the last arrow reaches Inkwash', (await G(() => document.activeElement.dataset.style)) === 'inkwash');
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  check('Tab past the last style wraps to the first, stays in the list and does not start Walk', (await mode()) !== 'fp' && (await inPanel()) && (await dispOpen()) && (await G(() => document.activeElement.dataset.style)) === 'tactical');
  await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(150);
  check('Shift+Tab before the first style wraps to the last', (await inPanel()) && (await G(() => document.activeElement.dataset.style)) === 'inkwash');
  await page.keyboard.press('g'); await page.waitForTimeout(120);
  check('G with the list open toggles the grid and keeps focus on the same style (PR 84 review)', (await opt('showGrid')) === false && (await dispOpen()) && (await G(() => document.activeElement.dataset.style)) === 'inkwash');
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(60);
  check('the arrows still move inside the list after G', (await G(() => document.activeElement.dataset.style)) === 'print' && (await G(() => Gridwalk.Editor.level().objects.map((o) => o.x + ',' + o.y).join(' '))) === dPos);
  await page.keyboard.press('g'); await page.waitForTimeout(80);
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  check('Esc closes the list and gives focus back to Style', !(await dispOpen()) && (await G(() => document.activeElement && document.activeElement.id)) === 'btnStyle');
  await page.click('#btnStyle'); await page.waitForTimeout(120);
  await G(() => document.querySelector('#styleMenu [data-style="parchment"]').focus());
  await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  check('Enter on a style picks it, closes the list and gives focus back to Style', (await opt('styleId')) === 'parchment' && !(await dispOpen()) && (await G(() => document.activeElement && document.activeElement.id)) === 'btnStyle');
  await page.click('#btnStyle'); await page.click('#styleMenu [data-style="tactical"]'); await page.waitForTimeout(80);
  await G(() => Gridwalk.Editor.select(null));

  // ======================================================================
  // Slice 4: the levels list, in the Levels panel since the rail layout, and the level button on the map's top right
  {
  const lvRows = () => G(() => [...document.querySelectorAll('#lvRows .lv')].map((b) => ({ name: b.querySelector('span').textContent, elev: b.querySelector('small').textContent, on: b.classList.contains('on') })));
  const lvState = () => G(() => { const s = Gridwalk.Editor.state; return { names: s.map.levels.map((l) => l.name), ids: s.map.levels.map((l) => l.id), idx: s.levelIndex, cur: s.levelId }; });
  const steps = () => G(() => Gridwalk.History.sizes().undo);
  const menuOpen = () => G(() => !document.getElementById('levelMenu').hidden);
  const rightClickLevel = async (i) => { await page.locator('#lvRows .lv').nth(i).click({ button: 'right' }); await page.waitForTimeout(100); };
  const menuItem = (act) => page.locator('#levelMenu .mi[data-act="' + act + '"]');
  const itemDisabled = async (act) => (await menuItem(act).getAttribute('aria-disabled')) === 'true';
  const bx = (sel) => page.locator(sel).boundingBox();
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('dungeon', 'menu-slice-4', { levels: 1 }))); await page.waitForTimeout(150);
  await showPanel('levels');
  check('the rail\'s Levels item opens the Levels panel and is marked open', (await visible('#levelsSection')) && (await page.locator('#rail-levels.open').count()) === 1);
  const stageBox = await bx('#stage');
  let cvBefore = null; // taken after the first edit: the status line grows by 2 px once it shows an undo count, whatever the list does

  // A map with one level: one line, marked, with its elevation; Delete is disabled.
  let rows = await lvRows();
  check('a one-level map lists one line, marked as current, with its elevation', rows.length === 1 && rows[0].on && /^[+-]?\d+ ft$/.test(rows[0].elev), rows);
  await rightClickLevel(0);
  check('right-click opens the level menu', await menuOpen());
  const lvFocus = () => G(() => { const a = document.activeElement; return a ? (a.dataset.act || (a.classList.contains('lv') ? 'row' : a.tagName)) : null; });
  const firstItem = await lvFocus();
  check('the level menu takes focus on its first item', firstItem === 'rename', firstItem);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(50);
  check('ArrowDown moves within the level menu, past disabled items', (await lvFocus()) === 'dup' && (await menuOpen()), await lvFocus());
  await page.keyboard.press('Escape'); await page.waitForTimeout(50);
  check('Esc closes the level menu and gives focus back to its line', !(await menuOpen()) && (await lvFocus()) === 'row', await lvFocus());
  await rightClickLevel(0);
  check('Delete level is disabled for the only level, and says why', (await itemDisabled('del')) && /at least one level/.test(await menuItem('del').getAttribute('title')));
  check('Move up and Move down are disabled for the only level', (await itemDisabled('up')) && (await itemDisabled('down')));
  const stepsOnlyLevel = await steps();
  await menuItem('del').click({ force: true }); await page.waitForTimeout(100);
  check('clicking the disabled Delete does nothing, and the menu stays open', (await G(() => Gridwalk.Editor.state.map.levels.length)) === 1 && (await steps()) === stepsOnlyLevel && (await menuOpen()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  check('Esc closes the level menu', !(await menuOpen()));

  // + Add level adds a line; one undo removes it.
  const stepsBeforeAdd = await steps();
  await page.click('#btnAddLevel'); await page.waitForTimeout(120);
  check('+ Add level adds a level and a line, and makes it current', (await lvRows()).length === 2 && (await lvState()).idx === 1);
  check('adding a level is one undo step', (await steps()) === stepsBeforeAdd + 1);
  cvBefore = await bx('#cv');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
  check('one undo removes the added level and its line', (await lvRows()).length === 1 && (await steps()) === stepsBeforeAdd);
  await page.click('#btnAddLevel'); await page.click('#btnAddLevel'); await page.waitForTimeout(150);
  rows = await lvRows();
  check('three levels give three lines, each with its elevation', rows.length === 3 && rows.every((r) => /^[+-]?\d+ ft$/.test(r.elev)) && rows[0].elev !== rows[2].elev, rows);
  const sameCanvas = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  check('the list does not move or resize the map canvas', sameCanvas(cvBefore, await bx('#cv')), { before: cvBefore, after: await bx('#cv') });

  // Clicking a line switches level.
  await page.locator('#lvRows .lv').nth(0).click(); await page.waitForTimeout(100);
  check('a click on a line switches to that level', (await lvState()).idx === 0 && (await lvRows())[0].on);
  await page.locator('#lvRows .lv').nth(2).click(); await page.waitForTimeout(100);
  check('a click on the last line switches to it', (await lvState()).idx === 2 && (await lvRows())[2].on && !(await lvRows())[0].on);

  // The level button on the map names the current level; its list switches level, and its last line opens this panel.
  const lbtn = await G(() => ({ name: document.getElementById('btnLevelName').textContent, elev: document.getElementById('btnLevelElev').textContent, cur: Gridwalk.Editor.level().name }));
  check('the level button names the current level and its elevation', lbtn.name === lbtn.cur && /^[+-]?\d+ ft$/.test(lbtn.elev), lbtn);
  check('the rail\'s Levels item counts the levels: 3/3', (await page.locator('#rail-levels .badge').innerText()) === '3/3', await page.locator('#rail-levels .badge').innerText());
  await page.click('#btnLevel'); await page.waitForTimeout(100);
  const pickTexts = await G(() => [...document.querySelectorAll('#levelPick .mi')].map((b) => b.textContent));
  check('its list holds the three levels with their elevations, then Manage levels', pickTexts.length === 4 && pickTexts[3] === 'Manage levels…' && /ft$/.test(pickTexts[0]), pickTexts);
  const lpb = await bx('#levelPick'), lbb = await bx('#btnLevel');
  check('the list hangs under the button, inside the window', lpb.y >= lbb.y + lbb.height && lpb.x + lpb.width <= 1440, { lpb, lbb });
  await page.screenshot({ path: 'e2e/out/menu-levels-button-1440.png', clip: { x: 1440 - 420, y: stageBox.y, width: 420, height: 260 } });
  await page.click('#levelPick .mi[data-i="0"]'); await page.waitForTimeout(120);
  check('a level in that list switches to it and closes the list', (await lvState()).idx === 0 && !(await visible('#levelPick')) && (await G(() => document.getElementById('btnLevelName').textContent)) === (await lvState()).names[0]);
  check('the rail\'s count follows: 1/3', (await page.locator('#rail-levels .badge').innerText()) === '1/3');
  await page.locator('#lvRows .lv').nth(2).click(); await page.waitForTimeout(100);
  await G(() => Gridwalk.Editor.fitView()); await page.waitForTimeout(150);
  const fitted = await G(() => { const s = Gridwalk.Editor.state, q = document.getElementById('quickTools').getBoundingClientRect(), b = document.getElementById('btnLevel').getBoundingClientRect(), c = document.getElementById('cv').getBoundingClientRect(); return { mapLeft: c.left + s.view.ox, mapTop: c.top + s.view.oy, toolsRight: q.right, buttonBottom: b.bottom }; });
  check('a fitted map starts right of the quick tools and below the level button', fitted.mapLeft >= fitted.toolsRight && fitted.mapTop >= fitted.buttonBottom, fitted);
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-levels-list-1440.png', clip: { x: 0, y: stageBox.y, width: Math.min(900, stageBox.x + stageBox.width), height: 420 } });

  // Right-click: the menu, and its items.
  await rightClickLevel(1);
  check('right-click on a line makes it the current level and opens the menu', (await lvState()).idx === 1 && (await menuOpen()));
  const lm = await bx('#levelMenu');
  check('the level menu stays inside the window', lm.x >= 0 && lm.y >= 0 && lm.x + lm.width <= 1440 && lm.y + lm.height <= 900, lm);
  check('the menu offers Rename, Move up, Move down, Duplicate and Delete', JSON.stringify(await G(() => [...document.querySelectorAll('#levelMenu .mi')].map((b) => b.textContent))) === JSON.stringify(['Rename…', 'Move up', 'Move down', 'Duplicate', 'Delete level']));
  await page.screenshot({ path: 'e2e/out/menu-levels-menu-1440.png', clip: { x: 0, y: stageBox.y, width: Math.min(900, stageBox.x + stageBox.width), height: 420 } });
  await parkMouse(); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  check('a click outside closes the level menu', !(await menuOpen()));

  // Rename: through a form; one undo restores the name.
  const before = await lvState(), stepsBeforeRename = await steps();
  await rightClickLevel(1); await menuItem('rename').click(); await page.waitForTimeout(150);
  check('Rename opens the Rename level dialog', (await modalTitle()) === 'Rename level' && !(await menuOpen()));
  await page.fill('#rename-level', 'Cellar'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  check('Enter renames the level, and the list shows the new name', (await lvState()).names[1] === 'Cellar' && (await lvRows())[1].name === 'Cellar' && (await modalTitle()) === null);
  check('renaming is one undo step', (await steps()) === stepsBeforeRename + 1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  check('one undo restores the old name', (await lvState()).names[1] === before.names[1] && (await lvRows())[1].name === before.names[1]);

  // Move up and Move down: the list order and the words agree; each is one undo step.
  await rightClickLevel(1);
  check('Move up and Move down are both available in the middle', !(await itemDisabled('up')) && !(await itemDisabled('down')));
  const s0 = await steps(), ids0 = (await lvState()).ids;
  await menuItem('up').click(); await page.waitForTimeout(120);
  let st = await lvState();
  check('Move up puts the level one line higher in the list', st.ids[0] === ids0[1] && st.ids[1] === ids0[0] && (await lvRows())[0].name === before.names[1], st.ids);
  check('Move up is one undo step', (await steps()) === s0 + 1);
  check('the moved level stays the current one, at its new line', st.cur === ids0[1] && st.idx === 0 && (await lvRows())[0].on);
  await rightClickLevel(0);
  check('on the top line Move up is disabled', await itemDisabled('up'));
  await menuItem('down').click(); await page.waitForTimeout(120);
  st = await lvState();
  check('Move down puts the level one line lower in the list', st.ids.join() === ids0.join() && st.idx === 1, st.ids);
  check('Move down is one undo step', (await steps()) === s0 + 2);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100); await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
  check('two undos put the order back', (await lvState()).ids.join() === ids0.join() && (await steps()) === s0);
  await rightClickLevel(2);
  check('on the last line Move down is disabled', await itemDisabled('down'));
  await page.keyboard.press('Escape');

  // Duplicate and Delete.
  const nBefore = (await lvState()).names.length, s1 = await steps();
  await rightClickLevel(0); const dupName = (await lvState()).names[0]; await menuItem('dup').click(); await page.waitForTimeout(120);
  st = await lvState();
  check('Duplicate adds a copy right below, and makes it current', st.names.length === nBefore + 1 && st.names[1] === dupName + ' copy' && st.idx === 1 && (await steps()) === s1 + 1, st.names);
  await rightClickLevel(1); await menuItem('del').click(); await page.waitForTimeout(120);
  st = await lvState();
  check('Delete removes the level and its line, in one undo step', st.names.length === nBefore && (await lvRows()).length === nBefore && (await steps()) === s1 + 2, st.names);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
  check('one undo brings the deleted level back', (await lvState()).names.length === nBefore + 1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
  check('another undo takes the copy away', (await lvState()).names.length === nBefore && (await steps()) === s1);

  // The Levels panel: the menu's actions as buttons for the current level, then the level's fields.
  const panel = await G(() => ({ tabs: !!document.getElementById('tabs'), buttons: [...document.querySelectorAll('#levelActs button')].map((b) => b.textContent.trim()), name: !!document.getElementById('prop-level-name'), elev: !!document.getElementById('prop-level-elev'), w: !!document.getElementById('prop-level-w'), sky: !!document.getElementById('prop-level-sky') }));
  check('the Levels panel has buttons for Rename, Move up, Move down, Duplicate and Delete, and no tabs', !panel.tabs && JSON.stringify(panel.buttons) === JSON.stringify(['Rename…', 'Move up', 'Move down', 'Duplicate', 'Delete']), panel);
  check('the Levels panel keeps Name, Elevation, Size and Overhead', panel.name && panel.elev && panel.w && panel.sky, panel);
  await page.locator('#lvRows .lv').nth(0).click(); await page.waitForTimeout(100);
  check('on the top line the panel\'s Move up is off', (await page.getAttribute('#levelActs [data-act="up"]', 'aria-disabled')) === 'true' && (await page.getAttribute('#levelActs [data-act="down"]', 'aria-disabled')) === null);
  const sPanel = await steps(), nPanel = (await lvState()).names.length;
  await page.click('#levelActs [data-act="dup"]'); await page.waitForTimeout(120);
  check('the panel\'s Duplicate works like the menu\'s: a copy below, one undo step', (await lvState()).names.length === nPanel + 1 && (await lvState()).idx === 1 && (await steps()) === sPanel + 1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
  check('one undo takes the copy away', (await lvState()).names.length === nPanel && (await steps()) === sPanel);
  await parkMouse();
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-levels-panel.png' });

  // Double-click still jumps to the Name field.
  await page.locator('#lvRows .lv').nth(0).dblclick(); await page.waitForTimeout(150);
  check('double-click on a line focuses the Name field in the Levels panel', (await G(() => document.activeElement && document.activeElement.id)) === 'prop-level-name');
  await page.keyboard.press('Escape'); await page.mouse.click(stageBox.x + 400, stageBox.y + 400); await page.waitForTimeout(80);

  // Walk and Bird's-eye: the list shows, a click switches level, the menu opens.
  await page.locator('#lvRows .lv').nth(0).click(); await page.waitForTimeout(100); // Walk needs a level with floor
  await enterWalk();
  check('the list stays in the Levels panel in Walk, and the level button shows over the view', (await visible('#levels')) && await G(() => { const r = document.getElementById('levels').getBoundingClientRect(), e = document.elementFromPoint(r.left + 20, r.top + 10), b = document.getElementById('btnLevel').getBoundingClientRect(); return document.getElementById('levels').contains(e) && document.getElementById('btnLevel').contains(document.elementFromPoint(b.left + 20, b.top + b.height / 2)); }));
  const walkLvl = (await lvState()).idx, target = walkLvl === 0 ? 1 : 0;
  await clearToasts(); // an older toast with the same words must not satisfy the check
  await page.locator('#lvRows .lv').nth(target).click(); await page.waitForTimeout(150);
  // Since slice 6 the walker follows a click on a line (checked in 6d). These levels have no floor yet, so the walker stays and the editor says why.
  check('in Walk a click on a level with no floor keeps the walker and the list where they were, and says why', (await lvState()).idx === walkLvl && (await G(() => Gridwalk.Raycaster.debug().level)) === walkLvl && (await mode()) === 'fp' && /no floor to stand on/.test(await page.locator('#toasts').innerText()), await lvState());
  await page.screenshot({ path: 'e2e/out/menu-levels-walk-1440.png', clip: { x: 0, y: stageBox.y, width: 1440, height: 420 } });
  await rightClickLevel(0);
  check('in Walk a right-click opens the level menu', await menuOpen());
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check('Esc closes the level menu and stays in Walk', !(await menuOpen()) && (await mode()) === 'fp');
  await leaveWalk();
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await page.waitForTimeout(200);
  check("the list stays in Bird's-eye, and the level button shows over the view", (await visible('#levels')) && await G(() => { const r = document.getElementById('levels').getBoundingClientRect(), e = document.elementFromPoint(r.left + 20, r.top + 10), b = document.getElementById('btnLevel').getBoundingClientRect(); return document.getElementById('levels').contains(e) && document.getElementById('btnLevel').contains(document.elementFromPoint(b.left + 20, b.top + b.height / 2)); }));
  await page.locator('#lvRows .lv').nth(2).click(); await page.waitForTimeout(120);
  check("in Bird's-eye a click on a line switches the current level", (await lvState()).idx === 2);
  await page.screenshot({ path: 'e2e/out/menu-levels-bird-1440.png', clip: { x: 0, y: stageBox.y, width: 1440, height: 420 } });
  await page.click('#btnView2d'); await page.waitForTimeout(200);

  // Six or more levels: the panel grows and scrolls as a whole; the map does not move.
  for (let i = 0; i < 3; i++) await page.click('#btnAddLevel');
  await page.waitForTimeout(150);
  check('six levels give six lines', (await lvRows()).length === 6);
  const six = await G(() => ({ docScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, panelScrollsSideways: document.getElementById('left').scrollWidth - document.getElementById('left').clientWidth }));
  check('with six levels nothing overflows sideways', six.docScroll <= 0 && six.panelScrollsSideways <= 0, six);
  check('with six levels the canvas is still the same size', sameCanvas(cvBefore, await bx('#cv')));
  await page.screenshot({ path: 'e2e/out/menu-levels-six-1440.png', clip: { x: 0, y: stageBox.y, width: Math.min(900, stageBox.x + stageBox.width), height: 420 } });
  await page.locator('#lvRows .lv').nth(5).click(); await page.waitForTimeout(120);
  check('the sixth line can be clicked', (await lvState()).idx === 5);
  await G(() => { for (let i = 0; i < 6; i++) Gridwalk.Editor.addLevel(); }); await page.waitForTimeout(150);
  check('twelve levels give twelve lines, and the canvas is still the same size', (await lvRows()).length === 12 && sameCanvas(cvBefore, await bx('#cv')));
  await page.locator('#lvRows .lv').nth(11).click(); await page.waitForTimeout(120);
  check('the twelfth line can be reached and clicked', (await lvState()).idx === 11);
  await page.click('#btnLevel'); await page.waitForTimeout(100);
  const lp12 = await bx('#levelPick');
  check('with twelve levels the level button\'s list stays inside the window', lp12.y + lp12.height <= 900 + 1, lp12);
  await page.keyboard.press('Escape');

  // Widths: the quick tools and the level button do not overlap, and nothing overflows.
  for (const [w, hgt] of [[1200, 760], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(200);
    const f = await G(() => { const q = document.getElementById('quickTools').getBoundingClientRect(), b = document.getElementById('btnLevel').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(); return { overlap: !(q.right <= b.left || q.bottom <= b.top), inside: q.left >= s.left && b.right <= s.right && q.bottom <= s.bottom, docScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, statusH: document.getElementById('status').getBoundingClientRect().height }; });
    check(w + ' px: the quick tools and the level button stay apart, inside the map area', !f.overlap && f.inside && f.docScroll <= 0 && f.statusH === 34, f);
    await parkMouse();
    await page.screenshot({ path: 'e2e/out/menu-levels-six-' + w + '.png', clip: { x: 0, y: 0, width: w, height: 420 } });
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);

  // ---- 4z. An undo through an open level menu (code review on PR 71): adding a level, opening its menu and pressing Ctrl+Z
  // removes that level; the menu must close, so Delete can never act on another level.
  await page.keyboard.press('Escape');
  const lvBefore = await lvState();
  await page.click('#btnAddLevel'); await page.waitForTimeout(120);
  const added = await lvState();
  await rightClickLevel(added.names.length - 1);
  check('the new level\'s menu is open', (await menuOpen()) && (await lvState()).idx === added.names.length - 1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const afterUndo = await lvState();
  check('Ctrl+Z through the level menu removes the new level and closes the menu', afterUndo.names.length === lvBefore.names.length && !(await menuOpen()), afterUndo);
  check('every other level is still there', JSON.stringify(afterUndo.ids) === JSON.stringify(lvBefore.ids));
  }
  // ======================================================================
  // Slice 5: the tools and the panel. Six drawing tools in the rail, three on the map's top left, and a library that follows the panel.
  {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(200);
  await parkMouse();
  const toolNow = () => G(() => Gridwalk.Editor.state.tool);
  const QUICK = ['select', 'measure', 'erase'];
  const toolSel = (id) => (QUICK.includes(id) ? '#quickTools button' : '#rail .ri') + '[data-tool="' + id + '"]';
  // A click on the rail item of the tool in use, with its panel open, closes the panel (5a checks that). card(id).click() skips that one
  // click in Map view, so it always leaves the tool picked and its panel open; in Walk and Bird's-eye it always clicks.
  const card = (id) => ({ click: async () => {
    const skip = !QUICK.includes(id) && (await G((t) => Gridwalk.Editor.state.mode === '2d' && !document.querySelector('.view3d') && Gridwalk.Editor.state.tool === t && !document.getElementById('app').classList.contains('hide-left') && !document.getElementById('optSection').hidden && document.querySelector('#rail .ri[data-tool="' + t + '"]').classList.contains('on'), id));
    if (!skip) await page.click(toolSel(id));
  } });
  const libShown = () => visible('#catalogSection');
  const libTitle = () => G(() => document.getElementById('catalogTitle').textContent); // innerText would be upper case (CSS)
  const groupIds = (g) => G((gg) => [...document.querySelectorAll('#catalog .lib-group[data-group="' + gg + '"] .cat-item')].map((b) => b.dataset.typeId), g);
  const heads = () => G(() => [...document.querySelectorAll('#catalog .cat-head[data-group]')].map((b) => ({ g: b.dataset.group, title: b.querySelector('span').textContent, n: b.querySelector('small').textContent, open: b.getAttribute('aria-expanded') === 'true' })));
  const openAllGroups = async () => { for (const g of ['picks', 'rest', 'other']) { const hd = page.locator('#catalog .cat-head[data-group="' + g + '"]'); if ((await hd.getAttribute('aria-expanded')) !== 'true') { await hd.click(); await page.waitForTimeout(80); } } await page.click('#libOpenAll'); await page.waitForTimeout(120); };

  // ---- 5a. The rail: Brush, Room, Wall, Door, Objects, Prebuilts, then Levels, Setting, Map. Select, Measure and Erase on the map.
  const railItems = await G(() => [...document.querySelectorAll('#rail .ri')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.tool || b.dataset.panel, name: b.querySelector('span').textContent, key: (b.querySelector('kbd') || {}).textContent || '', top: Math.round(r.top), left: Math.round(r.left) }; }));
  const RAIL = [['Brush', 'B'], ['Room', 'M'], ['Wall', 'W'], ['Door', 'D'], ['Objects', 'O'], ['Prebuilts', 'P'], ['Levels', ''], ['Setting', ''], ['Map', '']];
  check('the rail holds Brush, Room, Wall, Door, Objects, Prebuilts, then Levels, Setting and Map, each tool with its key', JSON.stringify(railItems.map((t) => [t.name, t.key])) === JSON.stringify(RAIL), railItems.map((t) => t.name + ' ' + t.key));
  check('the rail is one column, top to bottom in that order', new Set(railItems.map((t) => t.left)).size === 1 && railItems.every((t, i) => !i || t.top > railItems[i - 1].top), railItems.map((t) => t.top));
  const quickItems = await G(() => [...document.querySelectorAll('#quickTools button')].map((b) => [b.querySelector('span').textContent, b.querySelector('kbd').textContent]));
  check('Select, Measure and Erase sit on the map, each with its key', JSON.stringify(quickItems) === JSON.stringify([['Select', 'V'], ['Measure', 'T'], ['Erase', 'X']]), quickItems);
  const ORDER = [['select', 'V'], ['measure', 'T'], ['erase', 'X'], ['brush', 'B'], ['room', 'M'], ['wall', 'W'], ['door', 'D'], ['object', 'O'], ['prefab', 'P']];
  const keyed = [];
  for (const [, k] of ORDER) { await page.keyboard.press(k.toLowerCase()); await page.waitForTimeout(30); keyed.push(await toolNow()); }
  check('each key still picks its tool', JSON.stringify(keyed) === JSON.stringify(ORDER.map((t) => t[0])), keyed);
  check('the rail is 74 px wide and the panel keeps its 276 px', (await rect('#rail')).w === 74 && (await rect('#left')).w === 276, [await rect('#rail'), await rect('#left')]);
  // The lit rail item: a click closes the panel, the next opens it again. A tool key never reopens a closed panel. A quick tool keeps the panel as it was.
  await page.keyboard.press('w'); await page.waitForTimeout(60);
  await page.click('#rail .ri[data-tool="wall"]'); await page.waitForTimeout(100);
  check('a click on the lit rail item closes the panel, and the canvas grows', !(await visible('#left')) && (await G(() => localStorage.getItem('gridwalk.panel'))) === '"closed"');
  await page.keyboard.press('b'); await page.waitForTimeout(60);
  check('a tool key picks the tool and leaves the panel closed', (await toolNow()) === 'brush' && !(await visible('#left')));
  await page.click('#rail .ri[data-tool="brush"]'); await page.waitForTimeout(100);
  check('a click on the rail item opens the panel again, on that tool', (await visible('#left')) && (await G(() => document.querySelector('#optTitle span').textContent)) === 'Brush' && (await G(() => localStorage.getItem('gridwalk.panel'))) === '"open"');
  await page.click('#quickTools [data-tool="select"]'); await page.waitForTimeout(60);
  check('Select keeps the Brush panel open under its own section', (await toolNow()) === 'select' && (await visible('#nowSection')) && (await G(() => document.querySelector('#optTitle span').textContent)) === 'Brush' && (await page.locator('#rail .ri[data-tool="brush"].open').count()) === 1);
  await page.locator('#toolOptions .swatch', { hasText: /^Dirt$/ }).click(); await page.waitForTimeout(60);
  check('choosing a floor in the Brush panel while Select is in use picks the Brush too', (await toolNow()) === 'brush' && (await G(() => Gridwalk.Editor.state.terrainId)) === 'dirt' && !(await visible('#nowSection')));
  await page.locator('#toolOptions .swatch', { hasText: /^Stone$/ }).click();

  // ---- 5b. Each tool shows its own list or choices, by real clicks on the cards.
  check('there is no Objects / Prebuilts switch and no "All" box', (await page.locator('.lib-tabs, #chkAllSettings, #left input[type="checkbox"]').count()) === 0);
  check('Editor state no longer carries showAllSettings', await G(() => !('showAllSettings' in Gridwalk.Editor.state)));
  const shows = {};
  await showPanel('levels'); // so Select, Measure and Erase show only their own section, with no tool's list under it
  for (const id of ['select', 'measure', 'erase', 'brush', 'room', 'wall', 'door', 'object', 'prefab']) {
    await card(id).click(); await page.waitForTimeout(80);
    shows[id] = await G((q) => { const o = document.getElementById(q ? 'nowOptions' : 'toolOptions'), lib = document.getElementById('catalogSection'); return { lib: !lib.hidden && lib.offsetParent !== null ? document.getElementById('catalogTitle').textContent : null, swatches: [...o.querySelectorAll('.swatch span')].map((s) => s.textContent), seg: [...o.querySelectorAll('.seg button')].map((b) => b.textContent), note: document.getElementById(q ? 'nowHow' : 'optHow').textContent, items: document.querySelectorAll('#catalog .cat-item').length, pre: document.querySelectorAll('#catalog .cat-item.pre').length, walls: [...o.querySelectorAll('[data-wall] > span:last-child')].map((s) => s.textContent), doors: [...o.querySelectorAll('.edge-cards .cat-item[data-type-id]')].map((b) => b.querySelector('span').textContent), subs: [...document.querySelectorAll('#catalog .sub-head')].map((b) => b.dataset.sub) }; }, QUICK.includes(id));
  }
  const floors = await G(() => Gridwalk.Model.TERRAINS.length);
  check('Select shows a note about selecting, and no list', shows.select.lib === null && /select/i.test(shows.select.note) && !shows.select.swatches.length, shows.select);
  check('Measure shows a note about measuring, and no list', shows.measure.lib === null && /distance/.test(shows.measure.note), shows.measure);
  check('Erase shows its four choices, and no list', shows.erase.lib === null && JSON.stringify(shows.erase.seg) === JSON.stringify(['Everything', 'Floor only', 'Walls and doors', 'Objects only']), shows.erase);
  check('Brush shows every floor (and its Erase swatch), and no list', shows.brush.lib === null && shows.brush.swatches.length === floors + 1 && shows.brush.swatches[0] === 'Erase', shows.brush.swatches.length);
  check('Room shows the floors, and no list', shows.room.lib === null && shows.room.swatches.length === floors, shows.room.swatches.length);
  // Brush size sits above the floors, in feet (a square of one, two or three 5 ft cells); Room has no size.
  check('Brush: the size choices read in feet', JSON.stringify(shows.brush.seg) === JSON.stringify(['5 ft', '10 ft', '15 ft']), shows.brush.seg);
  check('Room: no size choice', !shows.room.seg.length, shows.room.seg);
  await card('brush').click(); await page.waitForTimeout(60);
  check('Brush: the size row is above the floors', await G(() => document.getElementById('brushSizeRow').getBoundingClientRect().bottom <= document.querySelector('#toolOptions .swatches').getBoundingClientRect().top));
  const sizeOn = () => G(() => [Gridwalk.Editor.state.brushSize, document.querySelector('#brushSizeRow .seg button.on').textContent]);
  await page.locator('#brushSizeRow .seg button', { hasText: '10 ft' }).click(); await page.waitForTimeout(60);
  check('Brush: clicking 10 ft sets a 2-cell brush', JSON.stringify(await sizeOn()) === JSON.stringify([2, '10 ft']), await sizeOn());
  await page.mouse.move(5, 5); await page.locator('#cv').hover({ position: { x: 300, y: 300 } });
  await page.keyboard.press(']'); await page.waitForTimeout(60);
  check('Brush: ] moves the mark to 15 ft', JSON.stringify(await sizeOn()) === JSON.stringify([3, '15 ft']), await sizeOn());
  await page.keyboard.press('['); await page.keyboard.press('['); await page.waitForTimeout(60);
  check('Brush: [ moves the mark back to 5 ft', JSON.stringify(await sizeOn()) === JSON.stringify([1, '5 ft']), await sizeOn());
  check('Wall shows its five choices as cards, and no list', shows.wall.lib === null && JSON.stringify(shows.wall.walls) === JSON.stringify(['Wall', 'Window', 'Fence', 'Secret', 'Erase']) && !shows.wall.seg.length, shows.wall);
  check('Door shows the doors as cards, and no list', shows.door.lib === null && shows.door.doors.length === 10 && shows.door.doors.includes('Gate') && shows.door.doors.includes('Iron door') && !shows.door.swatches.length, shows.door.doors);
  // C4: the wall cards sit three in a row, as the doors do, each picture drawn, and the note under them says what the chosen type does.
  await card('wall').click(); await page.waitForTimeout(80);
  const wallCards = await G(() => [...document.querySelectorAll('#toolOptions [data-wall]')].map((b) => { const r = b.getBoundingClientRect(); return { v: b.dataset.wall, top: Math.round(r.top), left: Math.round(r.left), on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed'), pic: !!b.querySelector('canvas, svg') }; }));
  check('the wall cards sit three in a row, each with a picture', new Set(wallCards.map((c) => c.top)).size === 2 && new Set(wallCards.map((c) => c.left)).size === 3 && wallCards.every((c) => c.pic), wallCards);
  for (const [v, re] of [['window', /see through/], ['fence', /see over/], ['secret', /plain wall/], ['erase', /Removes every wall/], ['wall', /solid wall/]]) {
    await page.locator('#toolOptions [data-wall="' + v + '"]').click(); await page.waitForTimeout(60);
    const now = await G(() => ({ type: Gridwalk.Editor.state.wallType, on: [...document.querySelectorAll('#toolOptions [data-wall].on')].map((b) => b.dataset.wall), note: document.getElementById('wallHint').textContent }));
    check('clicking the ' + v + ' card chooses it, marks only it, and the note explains it', now.type === v && now.on.join() === v && re.test(now.note), now);
  }
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-wall.png' });
  await card('door').click(); await page.waitForTimeout(80);
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-door.png' });
  // PR 84 review: the Door cards must not take the library's door pictures. Object, then Door, then Object again.
  await card('object').click(); await page.click('#libOpenAll'); await page.waitForTimeout(150);
  await card('door').click(); await page.waitForTimeout(80); await card('object').click(); await page.waitForTimeout(150);
  const doorPics = await G(() => [...document.querySelectorAll('#catalog .cat-item')].filter((b) => Gridwalk.Model.CATALOG.find((e) => e.typeId === b.dataset.typeId && e.placement === 'edge')).map((b) => !!b.querySelector('canvas')));
  check('after the Door tool, the library still shows a picture for every door', doorPics.length >= 1 && doorPics.every(Boolean), doorPics);
  check('Object shows the object list, its kinds folded into rows', shows.object.lib === 'Objects' && shows.object.items >= 1 && shows.object.subs.length >= 5 && shows.object.pre === 0, shows.object);
  check('Prebuilt shows the prebuilt list', shows.prefab.lib === 'Prebuilts' && shows.prefab.subs.length === (await G(() => Gridwalk.Library.GROUPS.length)), shows.prefab);
  // H2: every prebuilt group starts as one folded row with its count and a drawn shape (#82), and no small pictures; Open all opens them all.
  await card('prefab').click(); await page.click('#libCloseAll'); await page.waitForTimeout(150);
  const preRows = await G(() => [...document.querySelectorAll('#catalog .sub-head')].map((b) => ({ name: b.querySelector('b').textContent, n: +b.querySelector('small').textContent, pics: b.querySelectorAll('canvas').length, mark: !!b.querySelector('i.grp-mark svg'), open: b.getAttribute('aria-expanded') === 'true' })));
  check('the prebuilt groups are folded rows, each with its count, a drawn shape and no pictures', preRows.length === 5 && preRows.every((r) => !r.open && r.n >= 1 && r.pics === 0 && r.mark) && preRows.reduce((t, r) => t + r.n, 0) === (await G(() => Gridwalk.Library.PREFABS.length)), preRows);
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-prebuilt-folded.png' });
  await page.locator('#catalog .sub-head', { hasText: 'Rooms' }).click(); await page.waitForTimeout(150);
  check('clicking a row opens that group only', (await page.locator('#catalog .cat-grid.pre').count()) === 1 && (await page.locator('#catalog .sub-head.open').count()) === 1);
  await page.click('#libOpenAll'); await page.waitForTimeout(150);
  check('Open all opens every group', (await page.locator('#catalog .cat-item.pre').count()) === (await G(() => Gridwalk.Library.PREFABS.length)));
  check('the search box says what it finds', (await page.getAttribute('#catalogSearch', 'placeholder')) === 'Find a prebuilt' && (await page.getAttribute('#catalogSearch', 'aria-label')) === 'Find a prebuilt');
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-prebuilt.png' });
  await page.locator('#catalogSearch').click(); await page.keyboard.type('tavern'); await page.waitForTimeout(200);
  const preFound = await G(() => [...document.querySelectorAll('#catalog .cat-item.pre > span')].map((s) => s.textContent));
  const preWant = await G(() => Gridwalk.Library.PREFABS.filter((d) => d.name.toLowerCase().includes('tavern') || d.group.toLowerCase().includes('tavern')).map((d) => d.name));
  const preTotal = await G(() => Gridwalk.Library.PREFABS.length);
  check('typing "tavern" filters the prebuilt list as you type', preFound.length >= 1 && JSON.stringify(preFound.slice().sort()) === JSON.stringify(preWant.slice().sort()) && (await page.locator('#catalogCount').innerText()) === preWant.length + ' of ' + preTotal, { preFound, count: await page.locator('#catalogCount').innerText() });
  await page.keyboard.press('Escape'); // leaves the field; the search stays until the list changes
  for (const [id, file] of [['brush', 'brush'], ['erase', 'erase']]) { await card(id).click(); await parkMouse(); await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-' + file + '.png' }); }

  // ---- 5c. The object list: three groups that together hold every object once, the setting's name in the first.
  await card('object').click(); await page.waitForTimeout(150);
  check('the search box finds objects again, and the prebuilt search was cleared', (await page.getAttribute('#catalogSearch', 'placeholder')) === 'Find an object' && (await page.inputValue('#catalogSearch')) === '');
  await openAllGroups();
  await page.locator('#catalog .lib-group[data-group="picks"] .cat-item[data-type-id="torch"]').click(); await page.waitForTimeout(100); // so Recent holds at least this pick
  const settingName = await G(() => Gridwalk.Model.getSetting(Gridwalk.Editor.state.map.settingId).name);
  let hs = await heads();
  check('the object list has three groups: "Picks for Dungeon", "Everything else", "Usually in other settings"', JSON.stringify(hs.filter((x) => x.g !== 'recent').map((x) => x.title)) === JSON.stringify(['Picks for ' + settingName, 'Everything else', 'Usually in other settings']) && settingName === 'Dungeon', hs);
  const [gPicks, gRest, gOther] = [await groupIds('picks'), await groupIds('rest'), await groupIds('other')];
  const all = gPicks.concat(gRest, gOther), cat = await G(() => Gridwalk.Model.CATALOG.map((e) => e.typeId));
  check('the three groups hold all ' + cat.length + ' catalog objects, each exactly once', all.length === cat.length && new Set(all).size === cat.length && cat.every((id) => all.includes(id)), { picks: gPicks.length, rest: gRest.length, other: gOther.length });
  const want = await G(() => { const M = Gridwalk.Model, s = M.getSetting('dungeon'), off = new Set(M.catalogFor('dungeon').map((e) => e.typeId)); return { picks: s.objectPalette, other: M.CATALOG.filter((e) => !off.has(e.typeId) && !s.objectPalette.includes(e.typeId)).map((e) => e.typeId).sort() }; });
  check('"Picks for Dungeon" is the setting\'s own picks, in their order', JSON.stringify(gPicks) === JSON.stringify(want.picks), gPicks);
  check('"Usually in other settings" holds what catalogFor leaves out for Dungeon', JSON.stringify(gOther.slice().sort()) === JSON.stringify(want.other), gOther);
  check('each group shows its count', hs.find((x) => x.g === 'picks').n === String(gPicks.length) && hs.find((x) => x.g === 'other').n === String(gOther.length));
  check('the header counts every object', (await page.locator('#catalogCount').innerText()) === String(cat.length));
  check('the bigger groups keep the kinds as folding rows', (await page.locator('#catalog .lib-group[data-group="rest"] .sub-head').count()) >= 5 && (await page.locator('#catalog .lib-group[data-group="other"] .sub-head', { hasText: 'Ships and shore' }).count()) === 1);
  check('Recent sits above the groups, outside them', (hs[0] || {}).g === 'recent' && (await page.locator('#catalog .cat-grid[data-group="recent"] .cat-item').count()) >= 1, hs[0]);
  // A heading folds its group away and back.
  await page.locator('#catalog .cat-head[data-group="other"]').click(); await page.waitForTimeout(100);
  check('clicking "Usually in other settings" folds it away', (await groupIds('other')).length === 0 && !(await heads()).find((x) => x.g === 'other').open);
  await page.locator('#catalog .cat-head[data-group="other"]').click(); await page.waitForTimeout(100);
  check('clicking it again opens it', (await groupIds('other')).length === gOther.length);
  await G(() => { document.getElementById('left').scrollTop = 0; }); await parkMouse();
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-object.png' });

  // ---- 5d. Typing in the search box filters across all three groups.
  await page.locator('#catalogSearch').click();
  await page.keyboard.type('trap'); await page.waitForTimeout(150);
  const found = { picks: await groupIds('picks'), rest: await groupIds('rest'), other: await groupIds('other') };
  const expectTrap = await G(() => Gridwalk.Model.CATALOG.filter((e) => e.name.toLowerCase().includes('trap') || e.category.includes('trap')).map((e) => e.typeId).sort());
  check('typing "trap" filters as you type, across the groups', JSON.stringify(found.picks.concat(found.rest, found.other).sort()) === JSON.stringify(expectTrap) && found.picks.length >= 1 && found.rest.length >= 1, found);
  hs = await heads();
  check('while searching, Recent hides and the groups count what matches', !hs.some((x) => x.g === 'recent') && hs.find((x) => x.g === 'picks').n === found.picks.length + ' of ' + gPicks.length, hs);
  check('a group with no match hides while searching', !hs.some((x) => x.g === 'other'));
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-search.png' });
  await page.keyboard.type('zzz'); await page.waitForTimeout(120);
  check('no match says so', /No object matches/.test(await page.locator('#catalog').innerText()));
  await page.locator('#catalogSearch').fill(''); await page.waitForTimeout(120);
  check('clearing the search brings every object back', (await groupIds('picks')).length + (await groupIds('rest')).length + (await groupIds('other')).length === cat.length);
  await page.keyboard.press('Escape'); // leaves the field

  // ---- 5e. A pick sets the object and the bar on the map; a pick from another setting's group survives a setting change.
  const target = await G(() => { const M = Gridwalk.Model, ids = [...document.querySelectorAll('#catalog .lib-group[data-group="other"] .cat-item')].map((b) => b.dataset.typeId); for (const id of ids) { const s2 = M.SETTINGS.find((s) => s.settingId !== 'dungeon' && !M.catalogFor(s.settingId).some((e) => e.typeId === id)); if (s2) return { id, name: M.CATALOG_BY_ID[id].name, setting: s2.settingId, settingName: s2.name }; } return null; });
  check('an object from "Usually in other settings" that a second setting also leaves out', !!target, target);
  await page.locator('#catalog .lib-group[data-group="other"] .cat-item[data-type-id="' + target.id + '"]').click(); await page.waitForTimeout(100);
  check('clicking it in the list chooses it', (await G(() => Gridwalk.Editor.state.objectTypeId)) === target.id && (await toolNow()) === 'object');
  check('the bar shows it', (await barChoice()) === target.name, await barChoice());
  check('the list marks it', (await page.locator('#catalog .lib-group .cat-item.on').getAttribute('data-type-id')) === target.id);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  await page.locator('#settingMenu .setting-card[data-setting="' + target.setting + '"]').click(); await page.waitForTimeout(250);
  check('the setting changed through the picker', (await G(() => Gridwalk.Editor.state.map.settingId)) === target.setting);
  check('changing the setting keeps the chosen object', (await G(() => Gridwalk.Editor.state.objectTypeId)) === target.id && (await barChoice()) === target.name, { obj: await G(() => Gridwalk.Editor.state.objectTypeId), bar: await barChoice() });
  hs = await heads();
  check('the first group now names the new setting, and the object is still listed', hs.find((x) => x.g === 'picks').title === 'Picks for ' + target.settingName && (await groupIds('other')).includes(target.id), hs.map((x) => x.title));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  check('one undo puts the setting back', (await G(() => Gridwalk.Editor.state.map.settingId)) === 'dungeon');
  // A door in the list picks the Door tool, as it always did.
  await page.locator('#catalog .lib-group .cat-item[data-type-id="door_iron"]').click(); await page.waitForTimeout(100);
  check('a door from the object list picks it with the Door tool', (await toolNow()) === 'door' && (await G(() => Gridwalk.Editor.state.doorTypeId)) === 'door_iron' && !(await libShown()));

  // ---- 5f. A long list of choices scrolls inside the panel: the last floor can be clicked on a small window.
  await page.setViewportSize({ width: 1200, height: 760 }); await page.waitForTimeout(200);
  await card('brush').click();
  const lastFloor = await G(() => { const t = Gridwalk.Model.TERRAINS; return t[t.length - 1]; });
  await page.locator('#toolOptions .swatch', { hasText: new RegExp('^' + lastFloor.name + '$') }).click(); await page.waitForTimeout(80);
  check('at 1200 x 760 the last floor (' + lastFloor.name + ') is reachable and picks', (await G(() => Gridwalk.Editor.state.terrainId)) === lastFloor.terrainId);
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);

  // ---- 5g. Walk and Bird's-eye: the tools dim, with a note; clicking one goes back to Map with that tool.
  const away = () => G(() => ({ cls: document.getElementById('app').classList.contains('tools-away'), op: getComputedStyle(document.querySelector('#rail .ri[data-tool]:not(:hover)')).opacity, quick: document.getElementById('quickTools').offsetParent !== null, note: document.getElementById('viewNote').offsetParent !== null, opts: document.getElementById('toolOptions').offsetParent !== null, lib: document.getElementById('catalogSection').offsetParent !== null }));
  check('in Map view the tools are not dimmed, the quick tools show and the note is hidden', !(await away()).cls && (await away()).quick && !(await away()).note);
  await card('object').click();
  await enterWalk();
  let a = await away();
  check('in Walk the rail\'s tools are dimmed, with the note, and no choices, library or quick tools', a.cls && a.op === '0.45' && a.note && !a.opts && !a.lib && !a.quick, a);
  check('the note says to pick a tool in the rail or press Esc', /Pick one in the rail to go back to the map with it, or press Esc/.test(await page.locator('#viewNote').innerText()));
  // A drawing tool's choices cannot be used in Walk, so its panel shows Levels instead; the Map view gets the tool's panel back.
  const panelNow = () => G(() => ({ closed: document.getElementById('app').classList.contains('hide-left'), levels: !document.getElementById('levelsSection').hidden && document.getElementById('levelsSection').offsetParent !== null,
    rows: document.querySelectorAll('#lvRows .lv').length, railLevelsOpen: document.getElementById('rail-levels').classList.contains('open'),
    objOn: document.querySelector('#rail .ri[data-tool="object"]').classList.contains('on'), objOpen: document.querySelector('#rail .ri[data-tool="object"]').classList.contains('open'),
    lib: document.getElementById('catalogSection').offsetParent !== null, stored: localStorage.getItem('gridwalk.panel') }));
  let pn = await panelNow();
  check('in Walk the Objects panel shows the Levels panel instead, the rail marks Levels open and Objects stays the tool in use', !pn.closed && pn.levels && pn.rows >= 1 && pn.railLevelsOpen && pn.objOn && !pn.objOpen && !pn.lib, pn);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(150);
  pn = await panelNow();
  check('Esc goes back to the Map view with the Objects panel and its list, and Levels hidden again', (await toolNow()) === 'object' && !pn.levels && pn.lib && !pn.railLevelsOpen, pn);
  await enterWalk();
  await page.click('#rail-levels'); await page.waitForTimeout(150);
  pn = await panelNow();
  check('in Walk a click on the open Levels item closes the panel', pn.closed && pn.stored === '"closed"' && (await mode()) === 'fp', pn);
  await page.click('#rail-levels'); await page.waitForTimeout(150);
  pn = await panelNow();
  check('a second click opens it again on Levels, still in Walk', !pn.closed && pn.levels && pn.railLevelsOpen && pn.stored === '"open"' && (await mode()) === 'fp', pn);
  await parkMouse();
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-walk.png' });
  await card('wall').click(); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(150);
  a = await away();
  check('clicking Wall in Walk goes back to Map with the Wall tool', (await mode()) === '2d' && (await toolNow()) === 'wall' && !a.cls && a.opts && (await visible('#mapBar')), { mode: await mode(), tool: await toolNow(), a });
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await page.waitForTimeout(200);
  a = await away();
  check("in Bird's-eye the tools are dimmed, with the note", a.cls && a.note && !a.opts && !a.lib, a);
  pn = await panelNow();
  check("in Bird's-eye the Wall panel shows the Levels panel instead", pn.levels && pn.railLevelsOpen && !pn.closed, pn);
  await page.locator('#left').screenshot({ path: 'e2e/out/menu-left-bird.png' });
  await card('prefab').click(); await page.waitForTimeout(200);
  const backFromBird = { view3d: await page.locator('.view3d').count(), tool: await toolNow(), lib: await libShown(), title: await libTitle(), away: (await away()).cls };
  check("clicking Prebuilt in Bird's-eye goes back to Map with the Prebuilt tool and its list", backFromBird.view3d === 0 && backFromBird.tool === 'prefab' && backFromBird.lib && backFromBird.title === 'Prebuilts' && !backFromBird.away, backFromBird);
  // A tool key does the same in Bird's-eye, once the page has the keyboard (the 3D frame takes it when the view opens).
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await frameFocused();
  await page.locator('#viewNote').click(); await page.keyboard.press('w'); await birdClosed();
  check("in Bird's-eye, after a click on the page, a tool key goes back to Map with that tool", (await page.locator('.view3d').count()) === 0 && (await toolNow()) === 'wall', { view3d: await page.locator('.view3d').count(), tool: await toolNow() });
  await card('prefab').click();
  // Clicking the tool you already have also goes back.
  await enterWalk();
  await card('prefab').click(); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(150);
  check('clicking the current tool in Walk also goes back to Map', (await mode()) === '2d' && (await toolNow()) === 'prefab');
  await page.keyboard.press('b');
  }
  // ---- 5z. Opening another map keeps the chosen object (owner, 2026-12-11), as a setting change already did.
  await G(() => Gridwalk.Editor.setTool('object')); await page.waitForTimeout(80);
  // an object the village's setting does not offer, so the old code would have switched it
  await G(() => { const v = Gridwalk.Generators.sample('village').settingId, offered = new Set(Gridwalk.Model.catalogFor(v).map((e) => e.typeId)); Gridwalk.Editor.pickCatalog(Gridwalk.Model.CATALOG.find((c) => c.placement !== 'edge' && !offered.has(c.typeId)).typeId); });
  const picked = await G(() => Gridwalk.Editor.state.objectTypeId);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('village'))); await page.waitForTimeout(250);
  check('opening another map keeps the chosen object', (await G(() => Gridwalk.Editor.state.objectTypeId)) === picked, [picked, await G(() => Gridwalk.Editor.state.objectTypeId)]);



  // ======================================================================
  // Slice 6: the bar in Walk. Walk's keys, then the mouse mode (Hold and drag or Mouse lock).
  // ======================================================================
  {
  // No mouse mode is saved in this fresh browser profile, so the walker has the default from start-up: Hold and drag (owner, 2026-12-11).
  check('with no saved mouse mode, the walker starts in Hold and drag', (await G(() => localStorage.getItem('gridwalk.fpMouse'))) === null && (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'drag');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await parkMouse();
  const walkBar = () => G(() => ({
    tool: document.getElementById('mbTool').textContent,
    keys: [...document.querySelectorAll('#mbKeys > span')].map((s) => [...s.querySelectorAll('kbd')].map((k) => k.textContent).join('+') + ' ' + s.lastChild.textContent),
    mouse: [...document.querySelectorAll('#mbMouse button')].map((b) => b.dataset.mouse + (b.classList.contains('on') ? '*' : '')),
    pressed: [...document.querySelectorAll('#mbMouse button')].map((b) => b.getAttribute('aria-pressed')),
    display: getComputedStyle(document.getElementById('btnStyle')).visibility !== 'hidden',
  }));
  const boxOf = (sel) => G((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) }; }, sel);
  const pos = () => G(() => { const d = Gridwalk.Raycaster.debug(); return { x: d.x, y: d.y }; });
  const stage6 = await boxOf('#stage');
  await showPanel('levels'); // 6d clicks the levels list

  // ---- 6a. The bar shows in Walk, with Walk's keys and the mouse mode, and leaves the view's size alone.
  await enterWalk();
  let wb = await walkBar();
  check('the bar shows in Walk, along the bottom', (await visible('#mapBar')) && await G(() => { const r = document.getElementById('mbTool').getBoundingClientRect(); return document.getElementById('mapBar').contains(document.elementFromPoint(r.left + 4, r.top + r.height / 2)); }));
  check('it says Walk, with its keys: WASD move, E door or stairs, Esc back to the map, ? more keys', wb.tool === 'Walk' && JSON.stringify(wb.keys) === JSON.stringify(['WASD move', 'E door or stairs', 'Esc back to the map', '? more keys']), wb);
  check('the right side is the mouse mode, Hold and drag by default, and Display is not shown', JSON.stringify(wb.mouse) === '["drag*","lock"]' && JSON.stringify(wb.pressed) === '["true","false"]' && !wb.display, wb);
  check('Walk did not capture the pointer on entry', !(await G(() => !!document.pointerLockElement)) && !(await G(() => Gridwalk.Raycaster.debug().locked)));
  const fp6 = await boxOf('#fp'), stageW = await boxOf('#stage');
  check('the first-person canvas still fills the whole map area', fp6.x === stageW.x && fp6.y === stageW.y && fp6.w === stageW.w && fp6.h === stageW.h, { fp6, stageW });
  const barB = (await boxOf('#btnLevel')).bottom, mini = await boxOf('#fpMini'), top = await boxOf('#fpTop');
  check('the minimap and the top line sit below the level button', mini.y >= barB && top.y >= barB, { barB, mini, top });
  check('the line along the bottom keeps its height in Walk', (await boxOf('#status')).h === 34);
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-walk-bar-1440.png' });
  await page.screenshot({ path: 'e2e/out/menu-walk-bar-crop.png', clip: { x: 0, y: 900 - 120, width: 1440, height: 120 } });

  // ---- 6b. A click switches the mouse mode. It is a preference of this browser: stored, no undo step, not in the map.
  const undo0 = await G(() => Gridwalk.History.sizes().undo);
  await page.click('#mbMouse [data-mouse="lock"]'); await page.waitForTimeout(120);
  wb = await walkBar();
  check('clicking Mouse lock lights it', JSON.stringify(wb.mouse) === '["drag","lock*"]' && JSON.stringify(wb.pressed) === '["false","true"]', wb);
  check('the walker uses it, and this browser keeps it', (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'lock' && (await G(() => localStorage.getItem('gridwalk.fpMouse'))) === '"lock"');
  check('the prompt in the view says to click it, and the line at the bottom names M', /Click the view/.test(await page.locator('#fpMouse').innerText()) && /\bM\b/.test(await page.locator('#fpHelp').innerText()));
  await page.click('#mbMouse [data-mouse="drag"]'); await page.waitForTimeout(120);
  wb = await walkBar();
  check('clicking Hold and drag lights it again', JSON.stringify(wb.mouse) === '["drag*","lock"]' && JSON.stringify(wb.pressed) === '["true","false"]', wb);
  check('the walker uses it, and this browser keeps it', (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'drag' && (await G(() => localStorage.getItem('gridwalk.fpMouse'))) === '"drag"');
  check('the mouse mode is no undo step, and the saved map does not carry it', (await G(() => Gridwalk.History.sizes().undo)) === undo0 && !(await G(() => /fpMouse/.test(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  check('the click leaves no button with focus, so the keys reach the walker', await G(() => !document.activeElement || document.activeElement === document.body || document.activeElement === document.getElementById('cv')));
  check('the prompt in the view says to drag', /Drag on the view/.test(await page.locator('#fpMouse').innerText()));
  check('the line at the bottom drops M (nothing to free in Hold and drag)', !/\bM\b/.test(await page.locator('#fpHelp').innerText()), await page.locator('#fpHelp').innerText());

  // WASD still walks after the click: hold S, then W (the dungeon sample starts facing a door, so one of them may be blocked).
  let p0 = await pos();
  // Each key is held until the walker has moved (movement advances per rendered frame), or 5 s pass; a blocked direction just times out.
  for (const k of ['s', 'w']) {
    const q = await pos();
    await page.keyboard.down(k);
    await page.waitForFunction(([x, y]) => { const d = Gridwalk.Raycaster.debug(); return Math.hypot(d.x - x, d.y - y) > 0.2; }, [q.x, q.y], { timeout: 5000 }).catch(() => {});
    await page.keyboard.up(k); await page.waitForTimeout(60);
  }
  let p1 = await pos();
  check('after clicking the mouse mode, WASD still moves the walker', Math.hypot(p1.x - p0.x, p1.y - p0.y) > 0.2 || (await G(() => Gridwalk.Raycaster.debug().x)) !== p0.x, { p0, p1 });
  check('and Walk stays open', (await mode()) === 'fp');

  // Hold and drag: a drag on the view turns it, and the pointer is never captured.
  const a0 = await G(() => Gridwalk.Raycaster.debug().a);
  await page.mouse.move(stage6.x + stage6.w / 2, stage6.y + stage6.h / 2 + 120);
  await page.mouse.down(); await page.mouse.move(stage6.x + stage6.w / 2 + 120, stage6.y + stage6.h / 2 + 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(100);
  check('in Hold and drag, a drag on the view turns it without capturing the pointer', (await G(() => Gridwalk.Raycaster.debug().a)) !== a0 && !(await G(() => !!document.pointerLockElement)) && (await mode()) === 'fp');
  await page.waitForFunction(() => document.getElementById('fpMouse').hidden, null, { timeout: 5000 }).catch(() => {}); // the prompt hides at the end of the next frame
  check('after a drag, the prompt goes away', await G(() => document.getElementById('fpMouse').hidden));
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-walk-bar-drag.png', clip: { x: stage6.x, y: stage6.y, width: stage6.w, height: 300 } });

  // M in Hold and drag says where Mouse lock is, and does not capture the pointer.
  // The prompt is drawn on the next first-person frame, which can take longer than a fixed wait on a loaded machine.
  await page.keyboard.press('m');
  await page.waitForFunction(() => /Mouse lock is in the bar/.test(Gridwalk.Raycaster.hud().prompt), null, { timeout: 1500 }).catch(() => {});
  check('M in Hold and drag says where Mouse lock is, and does not lock', /Mouse lock is in the bar/.test((await G(() => Gridwalk.Raycaster.hud())).prompt) && !(await G(() => !!document.pointerLockElement)));

  // ---- 6c. ? opens the cheat sheet while walking; Esc closes it and stays in Walk.
  await page.keyboard.press('?'); await page.waitForTimeout(150);
  check('? while walking opens the keyboard shortcuts', (await modalTitle()) === 'Keyboard shortcuts' && (await mode()) === 'fp', await modalTitle());
  check('the shortcuts name both mouse modes', /Hold and drag or Mouse lock/.test(await page.locator('#modalRoot').innerText()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(120);
  check('Esc closes them and stays in Walk', (await modalTitle()) === null && (await mode()) === 'fp');

  // ---- 6d. The levels list while walking: a click takes the walker to that level, and the list follows the walker.
  const lvNow = () => G(() => ({ editor: Gridwalk.Editor.state.levelIndex, walker: Gridwalk.Raycaster.debug().level, on: [...document.querySelectorAll('#lvRows .lv')].findIndex((b) => b.classList.contains('on')) }));
  let lv = await lvNow();
  check('on entry the list marks the level being walked', lv.editor === 0 && lv.walker === 0 && lv.on === 0, lv);
  await page.locator('#lvRows .lv').nth(1).click(); await page.waitForTimeout(150);
  lv = await lvNow();
  check('in Walk a click on Level 2 walks on Level 2, and the list marks it', lv.editor === 1 && lv.walker === 1 && lv.on === 1 && (await mode()) === 'fp', lv);
  check('the walker stands on floor there', await G(() => { const d = Gridwalk.Raycaster.debug(); return Gridwalk.Raycaster.canStand(d.x, d.y); }));
  await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-walk-level2.png', clip: { x: stage6.x, y: stage6.y, width: stage6.w, height: 300 } });
  // + Add level while walking: the new level has no floor, so the list stays on the walker's level.
  const nLv = await G(() => Gridwalk.Editor.state.map.levels.length);
  await page.click('#btnAddLevel'); await page.waitForTimeout(150);
  lv = await lvNow();
  check('+ Add level while walking adds it and keeps the list on the walker\'s level', (await G(() => Gridwalk.Editor.state.map.levels.length)) === nLv + 1 && lv.editor === 1 && lv.walker === 1 && lv.on === 1, lv);
  await clearToasts(); // an older toast with the same words must not satisfy the check
  await page.locator('#lvRows .lv').nth(nLv).click(); await page.waitForTimeout(150);
  lv = await lvNow();
  check('a click on a level with no floor says so and keeps walking where you were', lv.editor === 1 && lv.walker === 1 && lv.on === 1 && /no floor to stand on/.test(await page.locator('#toasts').innerText()), lv);
  await page.click('#btnUndo'); await page.waitForTimeout(150); // Ctrl+Z belongs to the walker's keyboard while walking; the top bar's Undo works
  check('Undo in the top bar takes the new level away, while walking', (await G(() => Gridwalk.Editor.state.map.levels.length)) === nLv && (await mode()) === 'fp');
  // Stairs: the list follows the walker to the linked level.
  const stair = await G(() => { const M = Gridwalk.Model, L = Gridwalk.Editor.state.map.levels[Gridwalk.Raycaster.debug().level]; const o = L.objects.find((q) => q.props.linkedObjectId && M.locateObject(Gridwalk.Editor.state.map, q.props.linkedObjectId)); if (!o) return null; const loc = M.locateObject(Gridwalk.Editor.state.map, o.props.linkedObjectId); Gridwalk.Raycaster.poke({ x: o.x + 0.5, y: o.y + 0.5 }); return Gridwalk.Editor.state.map.levels.indexOf(loc.level); });
  if (stair == null) check('level 2 of the dungeon sample has linked stairs', false);
  else {
    await G(() => Gridwalk.Raycaster.use()); await page.waitForTimeout(200); // what E does on the stairs, without depending on which way the walker faces
    lv = await lvNow();
    check('using the stairs takes the walker to the linked level, and the list follows', lv.walker === stair && lv.editor === stair && lv.on === stair, { lv, stair });
  }

  // ---- 6e. Esc returns to Map, on the level walked last, and the bar shows the tool again.
  const walkedOn = (await lvNow()).walker;
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(150);
  wb = await walkBar();
  check('Esc returns to Map, and the bar shows the tool and Display again', (await mode()) === '2d' && wb.tool !== 'Walk' && wb.display && (await page.locator('#mbMouse').count()) === 0, wb);
  check('the map shows the level walked last', (await G(() => Gridwalk.Editor.state.levelIndex)) === walkedOn);

  // ---- 6f. A saved choice wins over the default after a reload: Mouse lock, chosen by a click as in 6b, comes back as Mouse lock.
  // (6b's last click stored Hold and drag; store Mouse lock the way that click would.) Then the default again with nothing saved.
  await G(() => localStorage.setItem('gridwalk.fpMouse', '"lock"'));
  await E2E.reloadEditor(page);
  await page.keyboard.press('Escape'); // the start-up picker
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  check('after a reload, a saved Mouse lock still wins over the default', (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'lock');
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
  check('and the bar lights Mouse lock', JSON.stringify((await walkBar()).mouse) === '["drag","lock*"]');
  await freeMouse(); await leaveWalk();
  await G(() => localStorage.removeItem('gridwalk.fpMouse'));
  await E2E.reloadEditor(page);
  await page.keyboard.press('Escape');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  check('after a reload with nothing saved, the walker starts in Hold and drag', (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'drag');
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
  check('and Walk does not capture the pointer on entry', !(await G(() => !!document.pointerLockElement)) && !(await G(() => Gridwalk.Raycaster.debug().locked)));
  check('the bar lights Hold and drag', JSON.stringify((await walkBar()).mouse) === '["drag*","lock"]');
  // With nothing saved and nothing clicked, a drag on the view turns the walker, and the pointer stays free.
  const a6 = await G(() => Gridwalk.Raycaster.debug().a);
  await page.mouse.move(stage6.x + stage6.w / 2, stage6.y + stage6.h / 2 + 120);
  await page.mouse.down(); await page.mouse.move(stage6.x + stage6.w / 2 - 120, stage6.y + stage6.h / 2 + 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(100);
  check('with the default mode, a drag on the view turns the walker without capturing the pointer', (await G(() => Gridwalk.Raycaster.debug().a)) !== a6 && !(await G(() => !!document.pointerLockElement)) && (await mode()) === 'fp');
  // Mouse lock by a click. The pointer is captured at the next click on the view, not by the bar.
  await page.click('#mbMouse [data-mouse="lock"]'); await page.waitForTimeout(120);
  check('clicking Mouse lock lights it and stores it', JSON.stringify((await walkBar()).mouse) === '["drag","lock*"]' && (await G(() => localStorage.getItem('gridwalk.fpMouse'))) === '"lock"' && (await G(() => Gridwalk.Raycaster.debug().mouse)) === 'lock');
  check('the prompt in the view says to click it', /Click the view/.test(await page.locator('#fpMouse').innerText()));
  check('the click on the bar does not capture the pointer', !(await G(() => !!document.pointerLockElement)));
  await page.mouse.click(stage6.x + stage6.w / 2, stage6.y + stage6.h / 2 + 120);
  await page.waitForFunction(() => Gridwalk.Raycaster.debug().locked, null, { timeout: 3000 }).catch(() => {}); // the lock arrives asynchronously, or is refused
  const locked6 = await G(() => Gridwalk.Raycaster.debug().locked);
  console.log('slice 6: pointer locked after a click on the view in Mouse lock: ' + locked6); // headless Chrome may refuse the lock
  if (locked6) {
    // ? with the pointer captured: the cheat sheet opens with the pointer free, and Esc closes it without leaving Walk.
    await page.keyboard.press('?');
    await page.waitForFunction(() => !document.pointerLockElement, null, { timeout: 5000 }).catch(() => {});
    check('? with the pointer captured opens the shortcuts, frees the pointer, and stays in Walk', (await modalTitle()) === 'Keyboard shortcuts' && (await mode()) === 'fp' && !(await G(() => !!document.pointerLockElement)));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    check('Esc then closes the shortcuts and stays in Walk', (await modalTitle()) === null && (await mode()) === 'fp');
    await page.mouse.click(stage6.x + stage6.w / 2, stage6.y + stage6.h / 2 + 120);
    await page.waitForFunction(() => Gridwalk.Raycaster.debug().locked, null, { timeout: 3000 }).catch(() => {}); // freeMouse() does nothing until the lock has arrived
    await freeMouse(); check('M frees the mouse and Walk stays open', (await mode()) === 'fp' && !(await G(() => !!document.pointerLockElement)));
  } else E2E.skip('the three pointer-capture checks (? opens the shortcuts, Esc then closes them, M frees the mouse)', 'this browser refused the pointer lock');


  // ---- 6g. At 1200 x 760 the Walk bar fits: the keys and both mouse choices, with nothing cut.
  await page.setViewportSize({ width: 1200, height: 760 }); await afterResize();
  const fit6 = await G(() => { const row = document.getElementById('mapBar'), k = document.getElementById('mbKeys'), b = row.getBoundingClientRect(), m = document.getElementById('mbMouse').getBoundingClientRect(); return { overflow: row.scrollWidth - row.clientWidth, hidden: k.querySelectorAll(':scope > span[hidden]').length, mouseInside: m.right <= b.right && m.left >= b.left, slack: Math.round(b.right - m.right), mouse: document.getElementById('mbMouse').innerText.replace(/\s+/g, ' ').trim() }; });
  check('at 1200 px the Walk bar shows every key and both mouse choices, inside the bar', fit6.overflow <= 0 && fit6.hidden === 0 && fit6.mouseInside, fit6);
  const fp1200 = await boxOf('#fp'), st1200 = await boxOf('#stage');
  check('at 1200 px the first-person canvas still fills the map area', fp1200.w === st1200.w && fp1200.h === st1200.h, { fp1200, st1200 });
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-walk-bar-1200.png' });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
  await G(() => { localStorage.removeItem('gridwalk.fpMouse'); Gridwalk.Raycaster.setMouseMode('drag'); }); // back to the default, nothing saved

  // ---- 6h. Level edits, undo and redo while walking. The walker follows its level by id: a moved level keeps being walked, and the
  // list marks it; a level that goes away ends Walk with a message; an edit never leaves the walker recording ops on a stale level.
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await showPanel('levels');
  await enterWalk();
  const lvIds = () => G(() => { const m = Gridwalk.Editor.state.map, d = Gridwalk.Raycaster.debug(); return { ids: m.levels.map((l) => l.id), walker: d.level, walkerId: d.levelId, editor: Gridwalk.Editor.state.levelIndex, on: [...document.querySelectorAll('#lvRows .lv')].findIndex((b) => b.classList.contains('on')), mode: Gridwalk.Editor.state.mode }; });
  const agree = (s) => s.mode === 'fp' && s.walker === s.editor && s.on === s.walker && s.ids[s.walker] === s.walkerId;
  const menuAct = async (row, act) => { await page.locator('#lvRows .lv').nth(row).click({ button: 'right' }); await page.waitForTimeout(120); await page.click('#levelMenu [data-act="' + act + '"]'); await page.waitForTimeout(200); };
  const undoN = () => G(() => Gridwalk.History.sizes().undo);
  await page.locator('#lvRows .lv').nth(1).click(); await page.waitForTimeout(150);
  let s6 = await lvIds();
  const walkedId = s6.walkerId;
  check('6h: walking Level 2 to start with', agree(s6) && s6.walker === 1, s6);
  // Move up: the walked level is now first in the list. The walker keeps walking it, and the list marks its new line.
  await menuAct(1, 'up');
  s6 = await lvIds();
  check('Move up on the walked level: the walker keeps walking it on its new line, and the list marks that line', agree(s6) && s6.walker === 0 && s6.walkerId === walkedId, s6);
  // A click on the line it left (now the other level) walks there: before, the walker matched by index and stayed put.
  await page.locator('#lvRows .lv').nth(1).click(); await page.waitForTimeout(150);
  s6 = await lvIds();
  check('a click on the line the walked level left walks the level now on it, and the list agrees', agree(s6) && s6.walker === 1 && s6.walkerId === s6.ids[1] && s6.walkerId !== walkedId, s6);
  // Undo the move (top bar: Ctrl+Z belongs to the walker while walking) and redo it: the walker and the list stay together.
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  s6 = await lvIds();
  check('Undo of the move while walking: walker and list still agree', agree(s6) && s6.walker === 0, s6);
  await page.click('#btnRedo'); await page.waitForTimeout(150);
  s6 = await lvIds();
  check('Redo of the move while walking: walker and list still agree', agree(s6) && s6.walker === 1, s6);

  // E on a door after those level edits: exactly one undo step, and one Undo closes the door in the map and in the walker.
  const door = await G(() => {
    const M = Gridwalk.Model, R = Gridwalk.Raycaster, L = Gridwalk.Editor.state.map.levels[R.debug().level];
    for (const e of L.edges) {
      if (e.type !== 'door' || e.state !== 'closed' || e.variant === 'portcullis') continue;
      // stand in the square on either side of the door, facing it
      const spots = e.side === 'n' ? [[e.x, e.y, -Math.PI / 2], [e.x, e.y - 1, Math.PI / 2]] : [[e.x, e.y, Math.PI], [e.x - 1, e.y, 0]];
      for (const [x, y, a] of spots) {
        if (!M.getCell(L, x, y)) continue;
        R.poke({ x: x + 0.5, y: y + 0.5, a, vx: 0, vy: 0 });
        if (!R.canStand(x + 0.5, y + 0.5)) continue;
        const d = R.doorAhead();
        if (d && d.x === e.x && d.y === e.y && d.side === e.side) return { x: e.x, y: e.y, side: e.side };
      }
    }
    return null;
  });
  if (!door) check('the walked level has a closed door to try', false);
  else {
    // a point just inside the doorway: the walker can stand there only when the door is open in its own copy of the level
    const through = await G((e) => (e.side === 'n' ? [e.x + 0.5, e.y + 0.05] : [e.x + 0.05, e.y + 0.5]), door);
    const doorNow = () => G(([e, p]) => { const L = Gridwalk.Editor.state.map.levels[Gridwalk.Raycaster.debug().level], m = Gridwalk.Model.getEdge(L, e.x, e.y, e.side); return { map: m && m.state, walker: Gridwalk.Raycaster.canStand(p[0], p[1]) }; }, [door, through]);
    const u0 = await undoN(), d0 = await doorNow();
    await page.keyboard.press('e'); await page.waitForTimeout(150);
    const d1 = await doorNow(), u1 = await undoN();
    check('E opens the door after the level edits: one more undo step, open in the map and passable in the walker', d0.map === 'closed' && !d0.walker && d1.map === 'open' && d1.walker && u1 === u0 + 1, { d0, d1, u0, u1 });
    await page.click('#btnUndo'); await page.waitForTimeout(150);
    const d2 = await doorNow();
    check('one Undo closes it again, in the map and in the walker (it blocks the doorway)', d2.map === 'closed' && !d2.walker && (await undoN()) === u0 && (await mode()) === 'fp', d2);
  }

  // Delete the walked level from the level menu: Walk ends with a message, and one Ctrl+Z brings the level back with everything on it.
  s6 = await lvIds();
  const before6 = await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)), count6 = s6.ids.length, gone = s6.walkerId;
  await menuAct(s6.walker, 'del');
  check('Delete level on the walked level ends Walk at once', (await mode()) === '2d' && !(await G(() => Gridwalk.Raycaster.isActive())) && (await G(() => Gridwalk.Editor.state.map.levels.length)) === count6 - 1);
  const toast6 = await page.locator('#toasts').innerText();
  check('and a message says why', /the level you were walking, is no longer on the map/.test(toast6) && /Undo brings it back/.test(toast6), toast6);
  await page.mouse.move(10, 10); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  check('one Ctrl+Z brings the level back with all its content, exactly as it was', (await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))) === before6 && (await G((id) => Gridwalk.Editor.state.map.levels.some((l) => l.id === id), gone)));
  await page.screenshot({ path: 'e2e/out/menu-walk-level-gone.png' });

  // A level added while walking (Duplicate, so it has floor), walked onto from the list, then undone: the same ending.
  await enterWalk();
  s6 = await lvIds();
  const count7 = s6.ids.length;
  await menuAct(s6.walker, 'dup');
  s6 = await lvIds();
  check('Duplicate while walking adds the copy and the list stays on the walked level', s6.ids.length === count7 + 1 && agree(s6), s6);
  const copyRow = s6.walker + 1;
  await page.locator('#lvRows .lv').nth(copyRow).click(); await page.waitForTimeout(150);
  s6 = await lvIds();
  check('a click on the copy walks it', agree(s6) && s6.walker === copyRow, s6);
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  const toast7 = await page.locator('#toasts').innerText();
  check('Undo of the Duplicate while walking the copy ends Walk with a message', (await mode()) === '2d' && (await G(() => Gridwalk.Editor.state.map.levels.length)) === count7 && /no longer on the map/.test(toast7) && /Redo brings it back/.test(toast7), toast7);

  // + Add level with two rooms drawn on it, then Walk in the second. Undo takes that room away while walking: the walker steps to the
  // nearest floor, in the first room, and keeps walking. A second Undo takes the first room too, so there is nowhere to stand.
  await page.click('#btnAddLevel'); await page.waitForTimeout(150);
  const cv6 = await page.locator('#cv').boundingBox();
  const at6 = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: cv6.x + v.ox + x * v.zoom, y: cv6.y + v.oy + y * v.zoom }; };
  await page.keyboard.press('m');
  for (const [a, b] of [[[3.5, 4.5], [7.5, 8.5]], [[12.5, 4.5], [16.5, 8.5]]]) {
    const r0 = await at6(...a), r1 = await at6(...b);
    await page.mouse.move(r0.x, r0.y); await page.mouse.down(); await page.mouse.move(r1.x, r1.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150);
  }
  const floor7 = await G(() => { const L = Gridwalk.Editor.level(); return [!!L.cells[6][5], !!L.cells[6][14]]; });
  check('two rooms drawn on the new level', floor7[0] && floor7[1], floor7);
  await enterWalk();
  s6 = await lvIds();
  check('walking the new level', agree(s6) && s6.walker === s6.ids.length - 1, s6);
  await G(() => Gridwalk.Raycaster.poke({ x: 14.5, y: 6.5, vx: 0, vy: 0 })); // stand in the second room
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  const p7 = await G(() => { const d = Gridwalk.Raycaster.debug(); return { x: d.x, y: d.y, stand: Gridwalk.Raycaster.canStand(d.x, d.y), active: Gridwalk.Raycaster.isActive() }; });
  check('Undo of the room you stand in: you step to the nearest floor, in the other room, and keep walking', p7.active && p7.stand && p7.x < 8 && (await mode()) === 'fp', p7);
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  const toast8 = await page.locator('#toasts').innerText();
  check('Undo of its only room while walking it ends Walk with a message', (await mode()) === '2d' && /has no floor left to stand on/.test(toast8) && /Redo brings the floor back/.test(toast8), toast8);
  }

  // ======================================================================
  // Slice 7: the bar in Bird's-eye. Its keys, then Levels (Stacked or Side by side), Refresh and New tab.
  // The bar drives the real viewer page (birdseye/index.html) through postMessage, and the page takes the messages: <body data-levels>.
  // ======================================================================
  // The real page draws with WebGL, and a browser without it (Firefox on CI) cannot, so slice 7 is skipped there, as e2e/editor-birdseye-photo.cjs does.
  const webgl7 = await page.evaluate(() => { const probe = document.createElement('canvas'), gl = probe.getContext('webgl2') || probe.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
  if (!webgl7) E2E.skip("slice 7: the bar in Bird's-eye, on the real page", 'the browser has no WebGL context');
  else {
  viewer3d = REAL_3D;
  await G(() => localStorage.removeItem('gridwalk.levels3d'));
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await parkMouse();
  const birdBar = () => G(() => ({
    tool: document.getElementById('mbTool').textContent,
    keys: [...document.querySelectorAll('#mbKeys > span')].map((s) => [...s.querySelectorAll('kbd')].map((k) => k.textContent).join('+') + ' ' + s.lastChild.textContent),
    levels: [...document.querySelectorAll('#mbLevels3d button')].map((b) => b.dataset.levels + (b.classList.contains('on') ? '*' : '')),
    pressed: [...document.querySelectorAll('#mbLevels3d button')].map((b) => b.getAttribute('aria-pressed')),
    refresh: !!document.getElementById('btnRefresh3d'), tab: !!document.getElementById('btnTab3d'),
    display: getComputedStyle(document.getElementById('btnStyle')).visibility !== 'hidden',
    oldBar: document.querySelectorAll('.view3d-bar').length,
  }));
  const frame3d = () => page.frames().find((f) => /birdseye\/index\.html/.test(f.url()));
  const pageLevels = () => G(() => { const f = document.querySelector('.view3d iframe'); return f ? f.contentDocument.body.dataset.levels : null; });
  // The page hears the editor's messages a moment later, and WebKit on a busy CI runner can take longer than a fixed wait. So a check that
  // expects a change first waits up to 5 s for it; a check that expects nothing to change keeps its short fixed wait.
  const until3d = (key, want) => page.waitForFunction(([k, w]) => { const f = document.querySelector('.view3d iframe'), b = f && f.contentDocument && f.contentDocument.body; return !!(b && b.dataset[k] === w); }, [key, want], { timeout: 5000 }).catch(() => {});
  const open7 = async () => {
    await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
    await page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'); return !!(f && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.body && f.contentDocument.body.dataset.levels); }, null, { timeout: 15000 });
    await parkMouse();
  };
  const stage7 = await page.locator('#stage').boundingBox();

  // ---- 7a. The bar shows in Bird's-eye, over the 3D view, with its keys and its controls. The old bar at the bottom is gone.
  await open7();
  let bb = await birdBar();
  check("the bar shows in Bird's-eye, along the bottom", (await visible('#mapBar')) && await G(() => { const r = document.getElementById('mbTool').getBoundingClientRect(); return document.getElementById('mapBar').contains(document.elementFromPoint(r.left + 4, r.top + r.height / 2)); }));
  check("it says Bird's-eye, with its keys: drag turn, right+drag pan, wheel zoom", bb.tool === "Bird's-eye" && JSON.stringify(bb.keys) === JSON.stringify(['Drag turn', 'Right+drag pan', 'Wheel zoom']), bb);
  check('the right side is Levels (Stacked by default, or Side by side), Refresh and New tab, and Display is not shown', JSON.stringify(bb.levels) === '["stacked*","side"]' && JSON.stringify(bb.pressed) === '["true","false"]' && bb.refresh && bb.tab && !bb.display, bb);
  check('the old bar at the bottom of the 3D view is gone', bb.oldBar === 0);
  check('inside the editor the 3D page draws no bar of its own', await G(() => getComputedStyle(document.querySelector('.view3d iframe').contentDocument.getElementById('bar')).display === 'none'));
  check('the 3D page starts Stacked', (await pageLevels()) === 'stacked');
  await page.screenshot({ path: 'e2e/out/menu-birdseye-bar-1440.png' });
  await page.screenshot({ path: 'e2e/out/menu-birdseye-bar-crop.png', clip: { x: 0, y: 900 - 120, width: 1440, height: 120 } });

  // ---- 7b. Side by side: the bar sends the message and the page follows. A preference of this browser: no undo step, not in the map.
  const undo7 = await G(() => Gridwalk.History.sizes().undo);
  await page.click('#mbLevels3d [data-levels="side"]'); await page.waitForTimeout(150);
  bb = await birdBar();
  check('clicking Side by side lights it', JSON.stringify(bb.levels) === '["stacked","side*"]' && JSON.stringify(bb.pressed) === '["false","true"]', bb);
  await until3d('levels', 'side');
  check('the 3D page gets the message and lays the levels side by side', (await pageLevels()) === 'side', await pageLevels());
  check('this browser keeps the choice', (await G(() => localStorage.getItem('gridwalk.levels3d'))) === '"side"');
  check('the choice is no undo step, and the saved map does not carry it', (await G(() => Gridwalk.History.sizes().undo)) === undo7 && !(await G(() => /levels3d/.test(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  check('the click leaves no button with focus, so Esc and the tool keys reach the editor', await G(() => !document.activeElement || document.activeElement === document.body || document.activeElement === document.getElementById('cv')));
  // The page takes only what the editor that framed it sends, in the agreed shape.
  await frame3d().evaluate(() => window.postMessage({ type: 'gridwalk:levels', layout: 'stacked' }, location.origin)); await page.waitForTimeout(100);
  check('the page ignores the same message from anywhere but the editor that framed it', (await pageLevels()) === 'side');
  await G(() => document.querySelector('.view3d iframe').contentWindow.postMessage({ type: 'gridwalk:levels', layout: 'sideways' }, location.origin)); await page.waitForTimeout(100);
  check('the page ignores a layout it does not know', (await pageLevels()) === 'side');
  await page.click('#mbLevels3d [data-levels="stacked"]'); await page.waitForTimeout(150);
  await until3d('levels', 'stacked');
  check('clicking Stacked stacks them again', (await pageLevels()) === 'stacked' && JSON.stringify((await birdBar()).levels) === '["stacked*","side"]');
  await page.click('#mbLevels3d [data-levels="side"]'); await page.waitForTimeout(150);
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-birdseye-side.png', clip: { x: stage7.x, y: stage7.y, width: stage7.width, height: 300 } });

  // ---- 7c. The level button picks the level the 3D page shows.
  await frame3d().evaluate(() => { window.__got = []; addEventListener('message', (e) => window.__got.push(e.data)); });
  await pickLevel(1);
  await frame3d().waitForFunction(() => window.__got.some((d) => d && d.type === 'gridwalk:level'), null, { timeout: 5000 }).catch(() => {});
  const got7 = await frame3d().evaluate(() => window.__got), ids7 = await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.id));
  check("in Bird's-eye, Level 2 from the level button tells the 3D page to show Level 2", got7.some((d) => d && d.type === 'gridwalk:level' && d.id === ids7[1]) && (await G(() => Gridwalk.Editor.state.levelIndex)) === 1 && (await page.locator('.view3d').count()) === 1, got7);

  // Refresh replaces the 3D page's document. A wait that reads the frame can pass on the old document while the new one is still
  // loading (WebKit commits the new address late, most of all on a busy CI runner). So mark the old document first, click Refresh,
  // and wait until the frame holds a finished document without the mark.
  const refresh3d = async () => {
    await G(() => { const f = document.querySelector('.view3d iframe'); if (f && f.contentDocument && f.contentDocument.body) f.contentDocument.body.dataset.e2eOld = '1'; });
    await page.click('#btnRefresh3d');
    await page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'), d = f && f.contentDocument; return !!(d && d.readyState === 'complete' && d.body && !d.body.dataset.e2eOld); }, null, { timeout: 15000 });
  };

  // ---- 7d. Refresh hands the latest map over again and reloads the page, which keeps Side by side.
  const src0 = await page.locator('.view3d iframe').getAttribute('src');
  await G(() => Gridwalk.Editor.setProp(null, 'name', 'Refreshed keep')); await page.waitForTimeout(30);
  await refresh3d();
  const src1 = await page.locator('.view3d iframe').getAttribute('src'), hand = await G(() => JSON.parse(localStorage.getItem('gridwalk.handoff3d')));
  check('Refresh hands the latest map over, on the current level, and reloads the 3D page', src1 !== src0 && /embed=1/.test(src1) && /levels=side/.test(src1) && JSON.parse(hand.json).name === 'Refreshed keep' && hand.level === 1, { src0, src1, level: hand.level });
  // The bar is redrawn from the editor's own state, so wait for it as well, then report both values if the check fails.
  await page.waitForFunction(() => [...document.querySelectorAll('#mbLevels3d button')].map((b) => b.dataset.levels + (b.classList.contains('on') ? '*' : '')).join() === 'stacked,side*', null, { timeout: 5000 }).catch(() => {});
  const afterRefresh = { page: await pageLevels(), bar: (await birdBar()).levels };
  check('after Refresh the page is still side by side, and the bar is unchanged', afterRefresh.page === 'side' && JSON.stringify(afterRefresh.bar) === '["stacked","side*"]', afterRefresh);
  check('Refresh leaves the keyboard on the Refresh button (a click keeps focus there), with no map ring', await G(() => (!document.activeElement || document.activeElement === document.body || document.activeElement === document.getElementById('cv') || document.activeElement.id === 'btnRefresh3d') && !document.getElementById('stage').classList.contains('kbmap')));
  { // L is the light switch of the 3D page; after Refresh the keyboard is on the editor's button, so the editor passes it on (and leaves its own Tactical light overlay alone)
    const lt = () => G(() => ({ v: (document.querySelector('.view3d iframe').contentWindow.Spike || { fx: { light: null } }).fx.light, e: window.Gridwalk.Editor.state.showLight }));
    const before = await lt(); await page.keyboard.press('l'); await page.waitForTimeout(300); const after = await lt();
    check('after Refresh, L toggles the 3D light pools and leaves the Tactical light overlay alone', after.e === before.e && (before.v === null || after.v === !before.v), { before, after }); // v is null where this test's server has no three.js, so the page cannot answer; the overlay check still holds
    await page.keyboard.press('l'); await page.waitForTimeout(300);
    // The keys the editor passes on, read at the frame's own message event, so this holds where the page draws no 3D (#178). Messages arrive in order, so once the last key is
    // there, nothing that an earlier key sent is still on its way.
    await G(() => { window.__sent = []; document.querySelector('.view3d iframe').contentWindow.addEventListener('message', (e) => { if (e.data && e.data.type === 'gridwalk:key') window.__sent.push(e.data.key); }); });
    const tool = await G(() => Gridwalk.Editor.state.tool);
    const press = async (keys, n) => { await G(() => { window.__sent.length = 0; }); for (const k of keys) await page.keyboard.press(k); await page.waitForFunction((m) => window.__sent.length >= m, n, { timeout: 5000 }).catch(() => {}); return G(() => window.__sent.join()); };
    const plain = await press(['Alt+l', 'Shift+L', 'l', 'l', 'l', 'l'], 4); // four times L leaves the light as it was; Alt+L or Shift+L passed on would make it five or six
    await G(() => new Promise((r) => { const w = document.querySelector('.view3d iframe').contentWindow; w.addEventListener('message', (e) => { if (e.data === 'last') r(); }); w.postMessage('last', location.origin); }));
    check('after Refresh, Alt+L and Shift+L send the 3D page nothing', (await G(() => window.__sent.join())) === 'l,l,l,l', plain);
    await press(['o', 'p'], 2);
    const kept = await G(() => ({ sent: window.__sent.join(), open: !!document.querySelector('.view3d'), tool: Gridwalk.Editor.state.tool }));
    check('after Refresh, O and P go to the 3D page and pick no tool', kept.sent === 'o,p' && kept.open && kept.tool === tool, kept);
    if (kept.open) { await page.keyboard.press('o'); await page.keyboard.press('p'); } // both switches back as they were
    else { await page.click('#btnView3d'); await until3d('levels', 'side'); }
  }
  { // The way back to the map follows the wheel, and Esc works before the 3D page has arrived (#178). This part ends with Bird's-eye open again, side by side, on the same level.
    // The editor removes the leaving frame after 550 ms. That timer is held here, so a slow computer has the frame for as long as the check needs it.
    await G(() => {
      window.__left = []; document.querySelector('.view3d iframe').contentWindow.addEventListener('message', (e) => { if (e.data && e.data.type === 'gridwalk:leave') window.__left.push(e.data.view.zoom); });
      const later = window.setTimeout; window.setTimeout = (fn, ms, ...a) => { if (ms !== 550) return later(fn, ms, ...a); window.__gone = fn; return 0; };
      document.getElementById('btnView2d').click(); window.setTimeout = later;
    });
    const box = await page.locator('#cv').boundingBox(); await page.mouse.move(box.x + 300, box.y + 300); await page.mouse.wheel(0, -200);
    // The zoom eases over several frames and each message arrives a little after its step. So this waits until the zoom has held still for ten looks, and reads both in that same look.
    const wayNow = () => ({ told: window.__left, now: Gridwalk.Editor.state.view.zoom, held: !!window.__gone, frame: document.querySelectorAll('.view3d-out').length });
    await G(`window.__wayNow = ${wayNow}`);
    const way = await page.waitForFunction(() => { const v = window.__wayNow(); window.__still = v.now === window.__was ? (window.__still || 0) + 1 : 0; window.__was = v.now; return window.__still >= 10 && v.told.length > 1 && v.told.at(-1) !== v.told[0] && v.told.at(-1) === v.now && v; }, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => G(wayNow));
    check('a wheel turn on the way back tells the leaving 3D page where the map is now', way.held && way.frame === 1 && way.told.length > 1 && way.told.at(-1) === way.now && way.now !== way.told[0], way);
    await G(() => window.__gone()); check('and the leaving frame is gone once its time is up', (await page.locator('.view3d-out').count()) === 0);
    let go; const wait = new Promise((r) => { go = r; }), hold = async (route) => { await wait; await route.continue().catch(() => {}); };
    await page.route('**/birdseye/index.html*', hold); await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
    await G(() => new Promise((r) => setTimeout(r, 300))); // the page's own clock: before #178 the keyboard went to the empty frame after 50 ms, so the check has to come after that
    await page.keyboard.press('Escape'); await birdClosed();
    check('Esc goes back to the map while the 3D page has not arrived yet', (await page.locator('.view3d').count()) === 0);
    go(); if (await page.locator('.view3d').count()) await page.click('#btnView2d');
    await page.waitForFunction(() => !document.querySelector('.view3d-out'), null, { timeout: 5000 }).catch(() => {}); await page.unroute('**/birdseye/index.html*', hold);
    await page.click('#btnView3d'); const got = await page.waitForFunction(() => document.activeElement.tagName === 'IFRAME', null, { timeout: 15000 }).then(() => true, () => false);
    check('the 3D page still gets the keyboard once it has arrived', got); await until3d('levels', 'side'); await refresh3d();
  }

  // ---- 7e. New tab opens the page in its own tab, in the same layout, with its own bar.
  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('#btnTab3d')]);
  await popup.waitForLoadState('load'); await popup.waitForFunction(() => !!document.body.dataset.levels, null, { timeout: 15000 });
  const pop = { url: popup.url(), levels: await popup.evaluate(() => document.body.dataset.levels), bar: await popup.evaluate(() => getComputedStyle(document.getElementById('bar')).display) };
  check('New tab opens the 3D page from the editor, in its own tab, side by side', /\/birdseye\/index\.html\?from=editor/.test(pop.url) && !/embed=1/.test(pop.url) && /levels=side/.test(pop.url) && pop.levels === 'side', pop);
  check('in its own tab the page keeps its own bar', pop.bar !== 'none', pop);
  await popup.close();
  check("Bird's-eye stays open in the editor", (await page.locator('.view3d').count()) === 1);

  // ---- 7f. The Map button returns, and the bar shows the tool again.
  await page.click('#btnView2d'); await page.waitForTimeout(150);
  bb = await birdBar();
  check('the Map button returns to Map, and the bar shows the tool and Display again', (await page.locator('.view3d').count()) === 0 && bb.tool !== "Bird's-eye" && bb.display && (await page.locator('#mbLevels3d').count()) === 0, bb);

  // ---- 7g. The choice survives a reload, and the page starts in it.
  await E2E.reloadEditor(page);
  await page.keyboard.press('Escape'); // the start-up picker
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(150);
  await open7();
  check('after a reload, the bar lights Side by side', JSON.stringify((await birdBar()).levels) === '["stacked","side*"]');
  await until3d('levels', 'side');
  check('and the 3D page starts side by side, from its address', /levels=side/.test(await page.locator('.view3d iframe').getAttribute('src')) && (await pageLevels()) === 'side');

  // ---- 7h. At 1200 x 760 the Bird's-eye bar fits: the keys, both layouts, Refresh and New tab, with nothing cut.
  await page.setViewportSize({ width: 1200, height: 760 }); await afterResize();
  const fit7 = await G(() => { const row = document.getElementById('mapBar'), k = document.getElementById('mbKeys'), b = row.getBoundingClientRect(), t = document.getElementById('btnTab3d').getBoundingClientRect(); return { overflow: row.scrollWidth - row.clientWidth, hidden: k.querySelectorAll(':scope > span[hidden]').length, tabInside: t.right <= b.right && t.left >= b.left, slack: Math.round(b.right - t.right), choice: document.getElementById('mbChoice').innerText.replace(/\s+/g, ' ').trim() }; });
  check("at 1200 px the Bird's-eye bar shows every key, both layouts, Refresh and New tab, inside the bar", fit7.overflow <= 0 && fit7.hidden === 0 && fit7.tabInside, fit7);
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/menu-birdseye-bar-1200.png' });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);

  // ---- 7i. Esc, with the keyboard in the editor after a click on the bar, returns too. Back to Stacked first.
  await page.click('#mbLevels3d [data-levels="stacked"]'); await page.waitForTimeout(150);
  await until3d('levels', 'stacked');
  check('Stacked again after the reload', (await pageLevels()) === 'stacked' && (await G(() => localStorage.getItem('gridwalk.levels3d'))) === '"stacked"');
  await page.keyboard.press('Escape'); await birdClosed();
  bb = await birdBar();
  check('Esc returns to Map, and the bar shows the tool and Display again', (await page.locator('.view3d').count()) === 0 && bb.tool !== "Bird's-eye" && bb.display, bb);

  // ---- 7j. The list picks the level by its id, not its position: the page holds the map as it was at Refresh, so a level moved,
  // added or deleted since then must not make the page show a different level than the list. Refresh is manual; it says when it is needed.
  await G(() => { Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); while (Gridwalk.Editor.state.map.levels.length < 3) Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(1); });
  await page.waitForTimeout(150);
  const ids7j = await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.id)); // A, B, C: the snapshot order
  await showPanel('levels');
  await open7();
  const pageLevel = () => G(() => { const f = document.querySelector('.view3d iframe'); return f && f.contentDocument.body ? (f.contentDocument.body.dataset.level || '') : null; });
  const refresh7 = () => G(() => { const b = document.getElementById('btnRefresh3d'); return { stale: b.dataset.stale, text: b.textContent, title: b.title }; });
  await page.waitForFunction((id) => { const f = document.querySelector('.view3d iframe'); return f && f.contentDocument.body && f.contentDocument.body.dataset.level === id; }, ids7j[1], { timeout: 15000 });
  check("the page is told the current level's id when it loads", (await pageLevel()) === ids7j[1], await pageLevel());
  check('Refresh shows nothing needed while the levels match the page', (await refresh7()).stale === '0' && (await refresh7()).text === 'Refresh', await refresh7());
  await frame3d().evaluate(() => { window.__got = []; addEventListener('message', (e) => window.__got.push(e.data)); });
  await G(() => Gridwalk.Editor.moveLevel(1)); await page.waitForTimeout(150); // B moves below C: the list is now A, C, B; the page still has A, B, C
  const live7 = await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.id));
  check('moving a level in Bird\'s-eye makes Refresh say it is needed', live7.join() === [ids7j[0], ids7j[2], ids7j[1]].join() && (await refresh7()).stale === '1' && /Refresh needed/.test((await refresh7()).title) && (await refresh7()).text === 'Refresh \u2022', { live7, r: await refresh7() });
  await page.locator('#lvRows .lv').nth(1).click(); await page.waitForTimeout(150); // the list's second line is now C; position 1 in the page's snapshot is B
  await until3d('level', ids7j[2]);
  check("a click on the moved list's second line (Level 3) shows Level 3 in the page, not the level at that position in its snapshot", (await pageLevel()) === ids7j[2] && (await G(() => Gridwalk.Editor.state.levelId)) === ids7j[2], { page: await pageLevel(), want: ids7j[2] });
  await page.locator('#lvRows .lv').nth(2).click(); await page.waitForTimeout(150);
  await until3d('level', ids7j[1]);
  check('a click on the moved level (now third in the list) shows that level in the page', (await pageLevel()) === ids7j[1], await pageLevel());
  const got7j = await frame3d().evaluate(() => window.__got.filter((d) => d && d.type === 'gridwalk:level'));
  check('the editor sent level ids (strings), not positions', got7j.length >= 2 && got7j.every((d) => typeof d.id === 'string' && d.level === undefined) && got7j.some((d) => d.id === ids7j[2]) && got7j.some((d) => d.id === ids7j[1]), got7j);
  // The page ignores a level message that is not valid, or that comes from anywhere but its parent frame.
  await G(() => { const w = document.querySelector('.view3d iframe').contentWindow; w.postMessage({ type: 'gridwalk:level', id: 42 }, location.origin); w.postMessage({ type: 'gridwalk:level', id: 'lvl_no_such_level' }, location.origin); }); await page.waitForTimeout(100);
  check('the page ignores a level id that is not a string or not in its map', (await pageLevel()) === ids7j[1], await pageLevel());
  await frame3d().evaluate((id) => window.postMessage({ type: 'gridwalk:level', id }, location.origin), ids7j[0]); await page.waitForTimeout(100);
  check('the page ignores a level message that does not come from the editor that framed it', (await pageLevel()) === ids7j[1], await pageLevel());
  // Refresh hands the page the list as it is now, and the marker clears.
  await refresh3d();
  await page.waitForFunction((id) => { const f = document.querySelector('.view3d iframe'); return f && f.contentDocument.body && f.contentDocument.body.dataset.level === id; }, ids7j[1], { timeout: 15000 });
  check('after Refresh the marker clears, and the page shows the list\'s current level', (await refresh7()).stale === '0' && (await refresh7()).text === 'Refresh', await refresh7());
  // A level added in Bird's-eye is not in the page: Refresh says so, and the page keeps showing the level it has.
  await G(() => Gridwalk.Editor.addLevel()); await page.waitForTimeout(150);
  const newId = await G(() => Gridwalk.Editor.state.levelId);
  check('adding a level in Bird\'s-eye makes Refresh say it is needed, and the page keeps its level', (await refresh7()).stale === '1' && newId !== ids7j[1] && (await pageLevel()) === ids7j[1], { r: await refresh7(), page: await pageLevel() });
  await page.screenshot({ path: 'e2e/out/menu-birdseye-refresh-needed.png', clip: { x: 0, y: 900 - 120, width: 1440, height: 120 } });
  await refresh3d();
  await page.waitForFunction((id) => { const f = document.querySelector('.view3d iframe'); return f && f.contentDocument.body && f.contentDocument.body.dataset.level === id; }, newId, { timeout: 15000 });
  check('after Refresh the new level is in the page and is the one shown, and the marker clears', (await refresh7()).stale === '0', await refresh7());
  await page.click('#btnView2d'); await page.waitForTimeout(150);
  viewer3d = STUB_3D;
  await G(() => localStorage.removeItem('gridwalk.levels3d'));
  }

  // ======================================================================
  // Slice 8: Tab and Shift+Tab move between the controls; Tab starts Walk only from the map (issue 75).
  // Real key presses throughout. The map's ring (class kbmap on #stage) shows only when Tab reached the map.
  // ======================================================================
  {
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(250);
  await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); });
  const activeId = () => G(() => { const e = document.activeElement; return !e ? null : e.id || (e.dataset && (e.dataset.tool || e.dataset.panel)) || e.tagName.toLowerCase() + '.' + e.className; });
  const region = () => G(() => { const e = document.activeElement; const r = e && e.closest('#topbar, #rail, #left, #status, #stage'); return r ? r.id : null; });
  const ringOn = () => G(() => document.getElementById('stage').classList.contains('kbmap'));
  const ringBox = async () => { const b = await page.locator('#stage').boundingBox(); return b; };
  const mapFocused = () => G(() => document.activeElement === document.getElementById('cv'));
  const settleWalk = async () => { await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const settleMap = async () => { await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(120); };

  // ---- 8a. After a map opens the map has the keyboard, with no ring; Tab starts Walk, Esc comes back to the map with no ring.
  check('after a sample opens the map has the keyboard', await mapFocused(), await activeId());
  check('the map shows no ring when the page gave it the keyboard', !(await ringOn()));
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/tab-focus-map-none.png', clip: await ringBox() });
  await page.keyboard.press('Tab'); await settleWalk();
  check('Tab with the map focused starts Walk', (await mode()) === 'fp', await mode());
  await page.keyboard.press('Escape'); await settleMap();
  check('Esc returns to the map with the keyboard on the map', (await mode()) === '2d' && (await mapFocused()), await activeId());
  check('the map shows no ring after Esc from Walk', !(await ringOn()));
  await page.keyboard.press('Tab'); await settleWalk();
  await page.keyboard.press('Tab'); await settleMap();
  check('Tab in Walk returns to the map, with no ring', (await mode()) === '2d' && (await mapFocused()) && !(await ringOn()));

  // ---- 8b. A click on the map gives it the keyboard with no ring; Tab then walks; Esc comes back with no ring.
  await page.click('#btnPrefs'); await page.waitForTimeout(100); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  const box = await ringBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); // deselect whatever the click did
  check('a click on the map gives it the keyboard and shows no ring', (await mapFocused()) && !(await ringOn()));
  await page.keyboard.press('Tab'); await settleWalk();
  check('click the map, press Tab: Walk starts', (await mode()) === 'fp', await mode());
  await page.keyboard.press('Escape'); await settleMap();
  check('Esc: the map has the keyboard and shows no ring after the mouse click', (await mapFocused()) && !(await ringOn()));

  // ---- 8c. From the first control, Tab walks the page in order and never starts Walk; Shift+Tab walks it back.
  await page.focus('#btnLeft');
  const seq = [await activeId()], regions = [await region()];
  for (let i = 0; i < 120 && !(await mapFocused()); i++) { await page.keyboard.press('Tab'); seq.push(await activeId()); regions.push(await region()); }
  fs.writeFileSync('e2e/out/tab-order.txt', seq.map((id, i) => regions[i] + '\t' + id).join('\n'));
  check('Tab through every control never started Walk', (await mode()) === '2d', await mode());
  const top = ['btnLeft', 'btnMapMenu', 'btnSettingPart', 'btnView2d', 'btnView3d', 'btnViewFp'];
  check('the top bar comes first, in reading order', JSON.stringify(seq.slice(0, 6)) === JSON.stringify(top), seq.slice(0, 8));
  check('the top bar ends with File, Save, Share, Preferences, Help (Undo and Redo are skipped while disabled)', JSON.stringify(seq.filter((id, i) => regions[i] === 'topbar').slice(-5)) === JSON.stringify(['btnFile', 'btnSave', 'btnShare', 'btnPrefs', 'btnHelp']), seq.filter((id, i) => regions[i] === 'topbar'));
  const order = ['topbar', 'rail', 'left', 'status', 'stage'], idx = regions.map((r) => order.indexOf(r));
  check('the order is top bar, rail, panel, controls on the map, then the map', idx.every((v, i) => v >= 0 && (i === 0 || v >= idx[i - 1])) && regions[regions.length - 1] === 'stage', regions.join(' '));
  check('the rail, the panel and the map overlay each hold a stop', ['topbar', 'rail', 'left', 'stage'].every((r) => regions.includes(r)), regions.filter((r, i) => regions.indexOf(r) === i));
  check('Tab reached the map as the last stop, with a ring', (await mapFocused()) && (await ringOn()));
  await parkMouse();
  await page.screenshot({ path: 'e2e/out/tab-focus-map-tactical.png', clip: await ringBox() });
  await page.keyboard.press('Shift+Tab');
  check('Shift+Tab leaves the map for the control before it and drops the ring', !(await mapFocused()) && !(await ringOn()) && (await activeId()) === seq[seq.length - 2], await activeId());
  const back = [await activeId()];
  for (let i = 0; i < 120 && back[back.length - 1] !== 'btnLeft'; i++) { await page.keyboard.press('Shift+Tab'); back.push(await activeId()); }
  check('Shift+Tab walks back to the first control through the same stops', JSON.stringify(back.slice().reverse()) === JSON.stringify(seq.slice(0, seq.length - 1)), back.length + ' vs ' + (seq.length - 1));
  check('Shift+Tab never started Walk', (await mode()) === '2d');

  // ---- 8d. Single-letter shortcuts work from the map and from a focused button; Enter on a rail item keeps the keyboard there.
  await page.focus('#btnHelp'); await page.keyboard.press('b');
  check('a tool key works while a button has the keyboard', (await G(() => Gridwalk.Editor.state.tool)) === 'brush', await G(() => Gridwalk.Editor.state.tool));
  await page.focus('#rail .ri[data-tool="wall"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  check('Enter on a rail item picks the tool and keeps the keyboard on that item', (await G(() => Gridwalk.Editor.state.tool)) === 'wall' && (await activeId()) === 'wall', await activeId());
  await page.click('#btnView2d'); await page.waitForTimeout(80);
  if (E2E.name === 'webkit') {
    // Safari and WebKit do not focus a button when it is clicked, so the editor hands the keyboard to the map and the next Tab starts Walk.
    E2E.skip('a mouse click on a button keeps the keyboard on that button', 'WebKit does not focus a clicked button; the keyboard goes to ' + (await activeId()));
    E2E.skip('Tab after a mouse click moves to the next button', 'the keyboard is on the map after a click, so Tab starts Walk');
    E2E.skip('Shift+Tab after that moves back through the buttons', 'it follows the Tab check above');
  } else {
    check('a mouse click on a button leaves the keyboard on that button, with no ring anywhere', (await activeId()) === 'btnView2d' && !(await mapFocused()) && !(await ringOn()), await activeId());
    await page.keyboard.press('Tab'); await page.waitForTimeout(100);
    check('Tab after a mouse click moves to the next button and does not start Walk', (await activeId()) === 'btnView3d' && (await mode()) === '2d', await activeId());
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(100);
    check('Shift+Tab after that moves back through the buttons', (await activeId()) === 'btnSettingPart' && (await mode()) === '2d', await activeId());
  }
  await page.click('#btnView2d'); await page.keyboard.press('v');
  check('a tool key works from the map', (await G(() => Gridwalk.Editor.state.tool)) === 'select');

  // ---- 8e. Menus keep their own Tab: it wraps inside an open menu and never starts Walk.
  await page.focus('#btnFile'); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  check('Tab inside an open menu stays in it and never starts Walk', (await mode()) === '2d' && (await G(() => !!document.activeElement.closest('#fileMenu'))), await activeId());
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);

  // ---- 8f. The ring on a tool button and on the map, in each of the three looks. Looked at by eye: e2e/out/tab-focus-*.png.
  const looks = await G(() => Object.keys(Gridwalk.Render2D.STYLES));
  check('there are five map looks', looks.length === 5, looks);
  for (const look of looks) {
    await G((l) => { Gridwalk.Editor.state.styleId = l; Gridwalk.Editor.invalidate(); }, look); await page.waitForTimeout(250);
    await page.focus('#btnLeft'); await page.keyboard.press('Tab');
    await page.focus('#rail .ri[data-tool="brush"]'); await page.keyboard.press('Shift'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); // keyboard in use: the ring shows
    check('the ring shows on a tool button reached by keyboard (' + look + ')', await G(() => { const e = document.activeElement; return e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none' && parseFloat(getComputedStyle(e).outlineWidth) >= 2; }), await activeId());
    await parkMouse(); await page.keyboard.press('Shift'); // parkMouse moves the pointer only; focus stays
    await page.screenshot({ path: 'e2e/out/tab-focus-tool-' + look + '.png', clip: { x: 0, y: 40, width: 360, height: 420 } });
    await page.focus('#btnZoomIn'); await page.keyboard.press('Tab'); // the last control before the map
    check('the map ring shows when Tab reaches the map (' + look + ')', (await mapFocused()) && (await ringOn()));
    await page.screenshot({ path: 'e2e/out/tab-focus-map-' + look + '.png', clip: await ringBox() });
  }
  await G(() => { Gridwalk.Editor.state.styleId = 'tactical'; Gridwalk.Editor.invalidate(); }); await page.waitForTimeout(150);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.keyboard.press('Escape');
  check('a click on the map clears the ring', !(await ringOn()));
  }
  // The slice 7 probe asks for a WebGL context. Firefox on CI has none, and it logs a warning when the request fails.
  // Only then is that warning expected.
  // Chromium on CI draws WebGL in software. When a screenshot reads the 3D page's canvas back, its GL driver logs a performance note
  // ("GPU stall due to ReadPixels"). The page did not cause it, so a driver note of the Performance kind is not counted either; a driver error still is.
  const glPerf = (e) => /^warning: \[\.WebGL-[^\]]*\]GL Driver Message \([^,]*, Performance,/.test(e);
  const counted = errors.filter((e) => !glPerf(e) && (webgl7 || !/^warning: .*Failed to create WebGL context/.test(e)));
  if (counted.length !== errors.length) console.log('not counted: ' + (errors.length - counted.length) + ' browser message(s) the page did not cause (a GL driver performance note, or the no-WebGL warning from the slice 7 probe)');
  check('no console errors', counted.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all menu checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
