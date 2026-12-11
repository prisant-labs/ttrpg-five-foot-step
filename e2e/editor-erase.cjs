// Browser check of the Erase tool in the phase 1 editor, using real mouse and keyboard input.
// Run `npm run build-legacy` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
// The map style is chosen in the Display panel on the map (menu plan slice 3): open it, click the style, close it with Esc.
const pickStyle = async (p, id) => { await p.click('#btnDisplay'); await p.click('#displayMenu .tcard[data-style="' + id + '"]'); await p.keyboard.press('Escape'); };
const path = require('path');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html'));
  await page.waitForTimeout(500);
  const G = (fn, arg) => page.evaluate(fn, arg);
  await page.uncheck('#new-gen'); await page.click('text=Create map'); await page.waitForTimeout(200);
  const box = await page.locator('#cv').boundingBox();
  // zoom 38 and ox 184 keep cells 0 to 18 on screen and to the right of the levels list on the map, which would take the drags (slice 4)
  await G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 38; v.ox = 184; v.oy = 30; Gridwalk.Editor.invalidate(); });
  const cellPt = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
  const click = async (x, y, mod) => { const p = await cellPt(x, y); await page.mouse.move(p.x, p.y); if (mod) await page.keyboard.down(mod); await page.mouse.down(); await page.mouse.up(); if (mod) await page.keyboard.up(mod); await page.waitForTimeout(50); };
  const drag = async (a, b, opts = {}) => {
    const p = await cellPt(...a), q = await cellPt(...b);
    await page.mouse.move(p.x, p.y);
    if (opts.key) await page.keyboard.down(opts.key);
    await page.mouse.down(); await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 5 }); await page.mouse.move(q.x, q.y, { steps: 5 });
    if (!opts.hold) { await page.mouse.up(); if (opts.key) await page.keyboard.up(opts.key); }
    await page.waitForTimeout(50);
  };
  const undoCount = () => G(() => Gridwalk.History.sizes().undo);
  const saved = () => G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const tool = () => G(() => Gridwalk.Editor.state.tool);
  /** The things the checks look at, read from the current level. */
  const snap = () => G(() => {
    const E = Gridwalk.Editor, M = Gridwalk.Model, L = E.level();
    const cell = (x, y) => !!M.getCell(L, x, y), edge = (x, y, s) => { const e = M.getEdge(L, x, y, s); return e ? e.type : null; };
    const floating = L.edges.filter((e) => { const a = e.side === 'n' ? [e.x, e.y - 1] : [e.x - 1, e.y]; return !M.getCell(L, a[0], a[1]) && !M.getCell(L, e.x, e.y); }).length;
    return {
      corner: [cell(3, 3), cell(4, 3), cell(3, 4), cell(4, 4)], beside: [cell(5, 3), cell(3, 5), cell(5, 5)],
      cornerWalls: [edge(3, 3, 'n'), edge(4, 3, 'n'), edge(3, 3, 'w'), edge(3, 4, 'w')], nextWalls: [edge(5, 3, 'n'), edge(3, 5, 'w')], door: edge(5, 3, 'w'),
      types: L.objects.map((o) => o.typeId).sort(), floating,
    };
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // A room from (3, 3) to (12, 10), a chest in its top-left corner, a barrel inside, and a door on the edge between (4, 3) and (5, 3).
  await page.keyboard.press('m'); await drag([3.5, 3.5], [12.5, 10.5]);
  await G(() => Gridwalk.Editor.setOption('objectTypeId', 'chest')); await page.keyboard.press('o'); await click(3.5, 3.5);
  await G(() => Gridwalk.Editor.setOption('objectTypeId', 'barrel')); await click(9.5, 8.5);
  await page.keyboard.press('d'); await click(5.0, 3.5);
  const start = await snap();
  check('setup: room, chest, barrel and door are in place', same(start.corner, [true, true, true, true]) && same(start.types, ['barrel', 'chest']) && start.door === 'door' && same(start.cornerWalls, ['wall', 'wall', 'wall', 'wall']), start);
  const baseline = await saved();

  // X picks the Erase tool, from any tool, and the panel and Help show it.
  await page.keyboard.press('b'); const terrainBefore = await G(() => Gridwalk.Editor.state.terrainId);
  await page.keyboard.press('x');
  check('X selects the Erase tool', (await tool()) === 'erase', await tool());
  check('X no longer switches the Brush to its Erase swatch', (await G(() => Gridwalk.Editor.state.terrainId)) === terrainBefore);
  check('Erase is in the tool panel with key X', (await page.locator('#tools .tool', { hasText: 'Erase' }).count()) === 1 && (await page.locator('#tools .tool', { hasText: 'Erase' }).locator('kbd').innerText()) === 'X');
  check('the Erase drag starts on Everything', (await G(() => Gridwalk.Editor.state.eraseMode)) === 'all');
  const choices = await page.locator('#toolOptions .seg button').allInnerTexts();
  check('the tool options show the four choices', same(choices, ['Everything', 'Floor only', 'Walls and doors', 'Objects only']), choices);
  await page.locator('#toolOptions').screenshot({ path: 'e2e/out/erase-options.png' });
  await page.keyboard.press('?'); const help = await page.locator('.modal dl.keys').innerText(); await page.keyboard.press('Escape');
  check('Help lists X for the Erase tool', /Erase: click one thing, drag an area\s+X/.test(help), help);
  check('Help no longer lists X as the Erase brush', !/Erase brush\s+X/.test(help));

  // Hovering shows what a click would remove.
  const p0 = await cellPt(3.5, 3.5); await page.mouse.move(p0.x, p0.y); await page.waitForTimeout(100);
  await page.screenshot({ path: 'e2e/out/erase-hover-object.png', clip: box });

  // A click removes the object under the pointer, as one undo step; one undo brings it back.
  let u0 = await undoCount();
  await click(9.5, 8.5);
  check('a click removes the barrel', same((await snap()).types, ['chest']), (await snap()).types);
  check('the click is one undo step', (await undoCount()) === u0 + 1, [u0, await undoCount()]);
  check('the click removed nothing else', same((await snap()).cornerWalls, start.cornerWalls) && (await snap()).door === 'door');
  await page.keyboard.press('Control+z');
  check('one undo brings the barrel back, and the map is exactly as before', (await saved()) === baseline && (await undoCount()) === u0);

  // A click near a wall takes the wall; a click in the middle of a floor square takes the floor.
  await click(7.5, 3.08);
  check('a click on a wall removes that wall only', (await G(() => Gridwalk.Model.getEdge(Gridwalk.Editor.level(), 7, 3, 'n'))) === null && (await G(() => !!Gridwalk.Model.getCell(Gridwalk.Editor.level(), 7, 3))));
  await page.keyboard.press('Control+z');
  // A click on a wall that wobbles a pixel or two across the line is still a click, not a two-square drag.
  u0 = await undoCount();
  { const a = await cellPt(7.5, 3.03); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 1, a.y - 2, { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(50); }
  check('a click that slips across the wall line removes only the wall', (await G(() => { const M = Gridwalk.Model, L = Gridwalk.Editor.level(); return M.getEdge(L, 7, 3, 'n') === null && !!M.getCell(L, 7, 3) && !!M.getEdge(L, 6, 3, 'n') && !!M.getEdge(L, 8, 3, 'n'); })) && (await undoCount()) === u0 + 1);
  await page.keyboard.press('Control+z');
  await click(7.5, 6.5);
  check('a click in the middle of a square removes the floor', (await G(() => Gridwalk.Model.getCell(Gridwalk.Editor.level(), 7, 6))) === null);
  await page.keyboard.press('Control+z');
  check('both undone exactly', (await saved()) === baseline);

  // A drag across the room's corner, (1, 1) to (4, 4), in each mode, against the table in the plan.
  const expected = {
    all: { corner: [false, false, false, false], beside: [true, true, true], cornerWalls: [null, null, null, null], nextWalls: ['wall', 'wall'], door: 'door', types: ['barrel'], floating: 0 },
    floor: { corner: [false, false, false, false], beside: [true, true, true], cornerWalls: [null, null, null, null], nextWalls: ['wall', 'wall'], door: 'door', types: ['barrel', 'chest'], floating: 0 },
    walls: { corner: [true, true, true, true], beside: [true, true, true], cornerWalls: [null, null, null, null], nextWalls: ['wall', 'wall'], door: null, types: ['barrel', 'chest'], floating: 0 },
    objects: { corner: [true, true, true, true], beside: [true, true, true], cornerWalls: ['wall', 'wall', 'wall', 'wall'], nextWalls: ['wall', 'wall'], door: 'door', types: ['barrel'], floating: 0 },
  };
  const labels = { all: 'Everything', floor: 'Floor only', walls: 'Walls and doors', objects: 'Objects only' };
  for (const mode of Object.keys(expected)) {
    await page.locator('#toolOptions .seg button', { hasText: labels[mode] }).click();
    check(mode + ': clicking "' + labels[mode] + '" picks it', (await G(() => Gridwalk.Editor.state.eraseMode)) === mode);
    u0 = await undoCount();
    await drag([1.5, 1.5], [4.5, 4.5], { hold: true });
    check(mode + ': nothing changes before the button goes up', (await saved()) === baseline);
    await page.screenshot({ path: 'e2e/out/erase-preview-' + mode + '.png', clip: box });
    await page.mouse.up(); await page.waitForTimeout(50);
    const got = await snap();
    check(mode + ': the result matches the table', same(got, expected[mode]), { got, want: expected[mode] });
    check(mode + ': the drag is one undo step', (await undoCount()) === u0 + 1, [u0, await undoCount()]);
    await page.mouse.move(box.x + 4, box.y + 4); await page.waitForTimeout(80);
    await page.screenshot({ path: 'e2e/out/erase-result-' + mode + '.png', clip: box });
    await page.keyboard.press('Control+z');
    check(mode + ': one undo restores the map exactly', (await saved()) === baseline);
  }
  await page.locator('#toolOptions .seg button', { hasText: 'Everything' }).click();

  // A drag over empty space records nothing; Esc mid-drag cancels.
  u0 = await undoCount();
  await drag([14.5, 12.5], [17.5, 15.5]);
  check('a drag over empty space adds no undo step', (await undoCount()) === u0 && (await saved()) === baseline);
  await drag([1.5, 1.5], [6.5, 6.5], { hold: true }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(50);
  check('Esc during a drag erases nothing', (await saved()) === baseline && (await undoCount()) === u0);

  // A stair linked to another level: erasing it unlinks the partner, and one undo restores both.
  const ids = await G(() => {
    const E = Gridwalk.Editor, M = Gridwalk.Model, o = M.makeObject('stairs_down', 7, 5, 0);
    E.addObject(o); E.addLevel(); const other = E.level().id; E.setLevel(0); const partner = E.createCounterpart(o.id, other);
    return { id: o.id, partner };
  });
  const withStair = await saved(); u0 = await undoCount();
  await click(7.5, 5.5);
  const partnerAfter = await G((id) => Gridwalk.Model.locateObject(Gridwalk.Editor.state.map, id).object.props, ids.partner);
  check('a click removes the stair', (await G((id) => Gridwalk.Model.findObject(Gridwalk.Editor.level(), id), ids.id)) === null);
  check('its partner on the other level is unlinked', partnerAfter.linkedObjectId === null && partnerAfter.linkedLevelId === null, partnerAfter);
  check('stair and unlink are one undo step', (await undoCount()) === u0 + 1);
  await page.keyboard.press('Control+z');
  check('one undo restores the stair and its link exactly', (await saved()) === withStair);

  // The old shortcuts keep working: Alt+drag with the Brush, Alt+click with the Object tool, the Brush's Erase swatch, Ctrl+X.
  await page.keyboard.press('b'); u0 = await undoCount();
  await drag([6.5, 7.5], [8.5, 7.5], { key: 'Alt' });
  check('Alt+drag with the Brush still erases floor', (await G(() => [6, 7, 8].every((x) => !Gridwalk.Model.getCell(Gridwalk.Editor.level(), x, 7)))) && (await undoCount()) === u0 + 1);
  check('Alt+drag with the Brush leaves the Brush selected', (await tool()) === 'brush');
  await page.keyboard.press('Control+z');
  check('and undoes in one step', (await saved()) === withStair);
  await page.locator('#toolOptions .swatch[title^="Erase floor"]').click();
  check('the Brush\'s Erase swatch can still be clicked', (await G(() => Gridwalk.Editor.state.terrainId)) === '__void__');
  await page.locator('#toolOptions .swatch').nth(1).click();
  await page.keyboard.press('o'); await click(9.5, 8.5, 'Alt');
  check('Alt+click with the Object tool still removes an object', !(await snap()).types.includes('barrel'));
  await page.keyboard.press('Control+z');
  await page.keyboard.press('v'); await click(9.5, 8.5); await page.keyboard.press('Control+x'); await page.waitForTimeout(50);
  check('Ctrl+X still cuts the selection', !(await snap()).types.includes('barrel') && (await tool()) === 'select');
  await page.keyboard.press('Control+z');
  check('all undone exactly', (await saved()) === withStair);

  // The preview in the other map styles.
  for (const style of ['parchment', 'painted']) {
    await pickStyle(page, style); await page.waitForTimeout(300);
    await page.keyboard.press('x');
    check(style + ': X selects Erase', (await tool()) === 'erase');
    await drag([1.5, 1.5], [4.5, 4.5], { hold: true });
    await page.screenshot({ path: 'e2e/out/erase-preview-all-' + style + '.png', clip: box });
    await page.keyboard.press('Escape'); await page.mouse.up();
  }
  check('styles: nothing was erased', (await saved()) === withStair);

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all erase checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
