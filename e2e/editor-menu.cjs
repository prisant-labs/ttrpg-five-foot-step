// Browser check of the phase 1 editor's menus (docs/plans/2026-12-10-menu-reorganisation.md), with real mouse and keyboard input.
// Run `npm run build-legacy` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/menu-*.png, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
//
// The page is served over a local http server, because the Bird's-eye view hands the map over through localStorage and
// refuses to open from a file:// page. The 3D viewer itself is replaced by a stub page: the real one loads three.js
// from a CDN, and this script checks the editor's top bar, not the viewer.
//
// One section per slice of the menu plan. Later slices add their own sections; keep each one starting from a known state.
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const fs = require('fs'), path = require('path'), http = require('http');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

const EDITOR = fs.readFileSync(path.resolve('dist-legacy/gridwalk.html'));
const STUB_3D = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>3D viewer stub</title></head><body style="margin:0;background:#1c2428;color:#94a2a5;font:14px system-ui;display:grid;place-items:center;height:100vh">Stub for the 3D viewer (e2e/editor-menu.cjs)'
  // like the real viewer (prototypes/spike3d), Esc inside the embedded page asks the editor to close it
  + '<script>addEventListener("keydown", (ev) => { if (ev.key === "Escape") parent.postMessage({ type: "ffs-close-3d" }, location.origin); });</' + 'script></body></html>';
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === '/gridwalk.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(EDITOR); return; }
  if (url.startsWith('/prototypes/spike3d/')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(STUB_3D); return; }
  res.writeHead(204); res.end(); // favicon and anything else: empty, so no 404 reaches the console
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/gridwalk.html';
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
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
  const switcherMask = async () => G(() => { const bar = document.getElementById('topbar').getBoundingClientRect(), r = document.querySelector('#topbar .seg.view').getBoundingClientRect(); return { x0: Math.floor(r.left - bar.left) - 1, x1: Math.ceil(r.right - bar.left) + 1 }; });

  await page.goto(base);
  await page.waitForTimeout(500);
  // The start-up picker: a generated dungeon with a name.
  await page.fill('#new-name', 'The Sunken Keep'); await page.check('#new-gen'); await page.fill('#new-seed', 'menu');
  await page.click('text=Create map'); await page.waitForTimeout(400);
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
  check('top bar is pixel-identical in Map and Walk, outside the view switcher', mw.same, mw.why + ', switcher columns ' + mask.x0 + '-' + mask.x1 + ' of ' + Math.round(barMap.box.width));
  check('every top bar control is in the same place in Map and Walk', JSON.stringify(barMap.rects) === JSON.stringify(barWalk.rects), barWalk.rects.filter((r, i) => r !== barMap.rects[i]));
  // The levels, setting and display controls wait at the top of the right panel until slices 2 to 4; they worked while walking before, so they still do.
  check('the right panel\'s levels and display section stays usable while walking', await G(() => { const s = getComputedStyle(document.getElementById('viewSection')), r = getComputedStyle(document.getElementById('right')); return s.pointerEvents !== 'none' && r.opacity === '1'; }) && (await G(() => getComputedStyle(document.getElementById('props')).pointerEvents)) === 'none');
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
  check("Bird's-eye opens the 3D view and lights its button", JSON.stringify(await onView()) === '["btnView3d"]' && (await page.locator('.view3d iframe').getAttribute('src')).startsWith('prototypes/spike3d/'), await onView());
  const barBird = await grabBar('#topbar', 'menu-topbar-birdseye.png');
  await page.screenshot({ path: 'e2e/out/menu-birdseye-page.png' });
  const mb = sameBar(barMap, barBird, mask);
  check("top bar is pixel-identical in Map and Bird's-eye, outside the view switcher", mb.same, mb.why);
  check("every top bar control is in the same place in Map and Bird's-eye", JSON.stringify(barMap.rects) === JSON.stringify(barBird.rects), barBird.rects.filter((r, i) => r !== barMap.rects[i]).concat(barMap.rects.filter((r, i) => r !== barBird.rects[i])));
  await page.click('#btnFile');
  const st = await page.locator('#stage').boundingBox(); await page.mouse.click(st.x + st.width / 2, st.y + st.height / 3); await page.waitForTimeout(150);
  check("a click into the Bird's-eye view closes an open menu", !(await visible('#fileMenu')));
  await page.click('#btnView2d'); await page.waitForTimeout(150);
  check("Map leaves Bird's-eye", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnView2d"]', await onView());
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await freeMouse();
  check("Walk from Bird's-eye closes the 3D view", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnViewFp"]', await onView());
  await leaveWalk();
  await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await parkMouse();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check("Esc still leaves Bird's-eye", (await page.locator('.view3d').count()) === 0 && JSON.stringify(await onView()) === '["btnView2d"]');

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

  // ---- 1f. File menu: New map, Open, Picture of this level, Player copy.
  await page.click('#btnFile');
  check('File opens its menu', await visible('#fileMenu'));
  const items = (await page.locator('#fileMenu .mi').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  check('File menu items', JSON.stringify(items) === JSON.stringify(['New map…', 'Open… Ctrl+O', 'Picture of this level (PNG)…', 'Player copy (PNG)…']), items);
  await page.click('#btnNew'); await page.waitForTimeout(200);
  check('New map opens the new-map dialog', (await modalTitle()) === 'New map' && (await page.locator('.setting-card').count()) > 30 && !(await visible('#fileMenu')), await modalTitle());
  await page.keyboard.press('Escape');
  check('Esc closes it and keeps the map', (await modalTitle()) === null && (await mapName()) === (await G(() => Gridwalk.Generators.sample('dungeon').name)));
  await page.click('#btnFile');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 3000 }), page.click('#btnLoad')]);
  check('Open asks for a file', !!chooser && !(await visible('#fileMenu')));
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 3000 }), page.keyboard.press('Control+o')]);
  check('Ctrl+O still asks for a file', !!chooser2);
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
  check('Preferences holds detail, smooth scaling and reduce motion', (await page.locator('#help-fp-detail').count()) === 1 && (await page.locator('#help-fp-smooth').count()) === 1 && (await page.locator('#help-reduce-motion').count()) === 1 && (await page.locator('#help-reduce-motion-follow').count()) === 1 && (await page.locator('#help-reduce-motion-note').count()) === 1);
  check('detail starts at High', (await page.inputValue('#help-fp-detail')) === 'high');
  await page.selectOption('#help-fp-detail', 'normal');
  check('choosing Normal stores it in this browser', (await G(() => localStorage.getItem('gridwalk.fpDetail'))) === '"normal"' && (await G(() => Gridwalk.Raycaster.debug().detail)) === 'normal');
  check('the saved map does not carry the preference', !(await G(() => /fpDetail|fpSmooth|reduceMotion/i.test(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  await page.screenshot({ path: 'e2e/out/menu-preferences.png' });
  await page.click('#modalRoot button:has-text("Close")');
  await page.reload(); await page.waitForTimeout(500);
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

  // The level tabs wrap inside the right panel instead of pushing it wider, even with six levels.
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(150);
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ settingId: 'dungeon' }))); await page.waitForTimeout(100);
  for (let i = 0; i < 5; i++) await page.click('.tab.add');
  await page.waitForTimeout(150);
  const wrap = await G(() => { const r = document.getElementById('right'), t = document.getElementById('tabs'), rr = r.getBoundingClientRect(); const tabs = [...t.children].map((c) => c.getBoundingClientRect()); return { levels: Gridwalk.Editor.state.map.levels.length, overflow: r.scrollWidth - r.clientWidth, rows: new Set(tabs.map((b) => Math.round(b.top))).size, inside: tabs.every((b) => b.left >= rr.left && b.right <= rr.right) }; });
  check('six level tabs wrap inside the right panel', wrap.levels === 6 && wrap.overflow <= 0 && wrap.rows > 1 && wrap.inside, wrap);
  await page.screenshot({ path: 'e2e/out/menu-right-panel-6-levels.png', clip: { x: 1280 - 270, y: 0, width: 270, height: 330 } });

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
  check('the right panel has a setting row with the setting name', (await page.locator('#btnSettingRow').count()) === 1 && (await page.locator('#settingRowName').innerText()) === 'Dungeon', await page.locator('#settingRowName').innerText());

  // ---- 2a. The chip's "Dungeon ▾" opens the panel under the chip.
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  check('"Dungeon ▾" opens the setting picker', await visible('#settingMenu'));
  const capText = (await page.locator('#settingMenu .setcap').innerText()).replace(/\s+/g, ' ');
  check('the picker says the setting covers the whole map and every level', /whole map/.test(capText) && /levels?/.test(capText), capText);
  check('the picker says what a setting changes, and that changing it keeps what you drew', /colours/.test(capText) && /objects/i.test(capText) && /first-person/i.test(capText) && /keeps everything you drew/.test(capText), capText);
  check('the picker lists all ' + nSettings + ' settings', (await page.locator('#settingMenu .setting-card').count()) === nSettings && nSettings === 33, await page.locator('#settingMenu .setting-card').count());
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
  const chipBefore = await G(() => document.getElementById('mapChipThumb').toDataURL()), rowBefore = await G(() => document.getElementById('settingRowThumb').toDataURL());
  const levelsBefore = await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels));
  await page.click('#settingMenu .setting-card[data-setting="forest"]'); await page.waitForTimeout(200);
  const forestName = await G(() => Gridwalk.Model.getSetting('forest').name);
  check('clicking a setting closes the picker', !(await visible('#settingMenu')));
  check('and changes the map\'s setting', (await mapSetting()) === 'forest', await mapSetting());
  check('and keeps everything that was drawn', (await G(() => JSON.stringify(Gridwalk.Editor.state.map.levels))) === levelsBefore);
  check('the chip shows the new setting name and picture', (await page.locator('#mapChipSetting').innerText()) === forestName && (await G(() => document.getElementById('mapChipThumb').toDataURL())) !== chipBefore, await page.locator('#mapChipSetting').innerText());
  check('the right panel\'s setting row follows too', (await page.locator('#settingRowName').innerText()) === forestName && (await G(() => document.getElementById('settingRowThumb').toDataURL())) !== rowBefore);
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('reopened, the picker marks the new setting', JSON.stringify(await marked()) === '["forest"]', await marked());
  await page.keyboard.press('Escape');
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  check('one undo restores the old setting', (await mapSetting()) === 'dungeon', await mapSetting());
  check('and the chip name and the row', (await page.locator('#mapChipSetting').innerText()) === 'Dungeon' && (await page.locator('#settingRowName').innerText()) === 'Dungeon');
  await page.click('#btnRedo'); await page.waitForTimeout(150);
  check('redo applies it again', (await mapSetting()) === 'forest');
  await page.click('#btnUndo'); await page.waitForTimeout(150);
  const canUndoBefore = await canUndo();
  await page.click('#btnSettingPart'); await page.click('#settingMenu .setting-card[data-setting="dungeon"]'); await page.waitForTimeout(150);
  check('choosing the setting already in use closes the picker and adds no undo step', !(await visible('#settingMenu')) && (await mapSetting()) === 'dungeon' && (await canUndo()) === canUndoBefore);

  // ---- 2c. The chip menu's Change setting and the right panel's setting row open the same panel.
  await page.click('#btnMapMenu'); await page.click('#btnChangeSetting'); await page.waitForTimeout(100);
  check('Change setting… in the chip menu opens the picker and closes the menu', (await visible('#settingMenu')) && !(await visible('#mapMenu')));
  check('under the chip', (await G(() => document.getElementById('settingMenu').getBoundingClientRect().top >= document.getElementById('mapChip').getBoundingClientRect().bottom)));
  await page.keyboard.press('Escape');
  check('Esc closes it', !(await visible('#settingMenu')));
  await page.click('#btnSettingRow'); await page.waitForTimeout(100);
  check('the right panel\'s setting row opens the same picker', (await visible('#settingMenu')) && (await page.locator('#settingMenu .setting-card').count()) === nSettings);
  await page.click('#btnSettingRow'); await page.waitForTimeout(100);
  check('a second click on the row closes it', !(await visible('#settingMenu')));
  await page.click('#btnSettingPart'); await parkMouse(); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  check('a click outside closes the picker', !(await visible('#settingMenu')) && (await mapSetting()) === 'dungeon');
  await page.click('#btnSettingPart'); await page.click('#btnFile'); await page.waitForTimeout(100);
  check('opening the File menu closes the picker', !(await visible('#settingMenu')) && (await visible('#fileMenu')));
  await page.keyboard.press('Escape');
  await page.click('#btnRight'); await page.waitForTimeout(100);
  await page.click('#btnSettingPart'); await page.waitForTimeout(100);
  check('with the right panel hidden, "Dungeon ▾" still opens the picker', !(await visible('#right')) && (await visible('#settingMenu')));
  await page.keyboard.press('Escape');
  await page.click('#btnRight'); await page.waitForTimeout(100);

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
  check('Esc closes the picker and gives focus back to its button', (await focused()) === 'btnSettingPart');
  await page.click('#btnFile'); await page.waitForTimeout(100);
  const fileFirst = await focused();
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(50);
  check('the File menu takes focus, and ArrowDown moves to its next item', !!fileFirst && (await focused()) !== fileFirst, [fileFirst, await focused()]);
  await page.keyboard.press('Escape');
  check('arrows inside the File menu do not nudge the selection', (await objPos()) === posBefore);
  await page.click('#btnSettingPart'); await page.waitForTimeout(150);
  const gridWas = await G(() => Gridwalk.Editor.state.showGrid);
  await page.keyboard.press('g'); await page.waitForTimeout(80);
  check('letter shortcuts still reach the editor with a menu open (G toggles the grid)', (await G(() => Gridwalk.Editor.state.showGrid)) === !gridWas);
  await page.keyboard.press('g'); await page.keyboard.press('Escape');
  await G(() => Gridwalk.Editor.select(null));

  check('no console errors', errors.length === 0, errors);
  await browser.close(); server.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all menu checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); server.close(); process.exit(1); });
