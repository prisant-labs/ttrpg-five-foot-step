// Browser check of the rotate badge (the small turn arrow by the object the Object tool just placed), using real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
const fs = require('fs');
fs.mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path');
const pickStyle = async (p, id) => { await p.click('#btnStyle'); await p.click('#styleMenu .style-row[data-style="' + id + '"]'); };
// A second place to keep the pictures, when the run asks for one (the lane's logs folder).
const COPY_TO = process.env.BADGE_PICS || '';
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page);
  const G = (fn, arg) => page.evaluate(fn, arg);
  await page.click('#new-blank'); await page.click('#new-create'); await page.waitForTimeout(200);
  const box = await page.locator('#cv').boundingBox();
  const setView = async (zoom, ox, oy) => { await G(({ zoom, ox, oy }) => { const v = Gridwalk.Editor.state.view; v.zoom = zoom; v.ox = ox; v.oy = oy; Gridwalk.Editor.invalidate(); }, { zoom, ox, oy }); await page.waitForTimeout(80); };
  const cellPt = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
  const click = async (x, y, mod) => { const p = await cellPt(x, y); await page.mouse.move(p.x, p.y); if (mod) await page.keyboard.down(mod); await page.mouse.down(); await page.mouse.up(); if (mod) await page.keyboard.up(mod); await page.waitForTimeout(50); };
  const undoCount = () => G(() => Gridwalk.History.sizes().undo);
  const saved = () => G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const objects = () => G(() => Gridwalk.Editor.level().objects.map((o) => ({ id: o.id, typeId: o.typeId, x: o.x, y: o.y, w: o.w, h: o.h, rotation: o.rotation, label: o.props.label })));
  const badge = () => G(() => Gridwalk.Editor.badge());
  const eff = (o) => (o.rotation % 180 ? [o.h, o.w] : [o.w, o.h]);
  /** Click the badge with real mouse input; mod is 'Shift' for the other direction. */
  const clickBadge = async (mod) => { const b = await badge(); await page.mouse.move(box.x + b.x, box.y + b.y); if (mod) await page.keyboard.down(mod); await page.mouse.down(); await page.mouse.up(); if (mod) await page.keyboard.up(mod); await page.waitForTimeout(50); };
  const tool = () => G(() => Gridwalk.Editor.state.tool);

  // A room and two kinds of object: one that is not square, and a creature.
  const kinds = await G(() => {
    const all = Object.values(Gridwalk.Model.CATALOG_BY_ID);
    const flat = all.find((e) => e.placement !== 'edge' && !e.creature && e.footprint[0] === 2 && e.footprint[1] === 1);
    const square = all.find((e) => e.placement !== 'edge' && !e.creature && e.footprint[0] === 1 && e.footprint[1] === 1);
    const creature = all.find((e) => e.creature && e.footprint[0] === 1);
    return { flat: flat && flat.typeId, square: square && square.typeId, creature: creature && creature.typeId };
  });
  check('setup: an object that is 2 by 1, a 1 by 1 object and a creature exist', !!(kinds.flat && kinds.square && kinds.creature), kinds);
  await setView(38, 184, 30);
  await page.keyboard.press('m');
  { const a = await cellPt(1.5, 1.5), b = await cellPt(17.5, 14.5); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); }
  await G((k) => Gridwalk.Editor.setOption('objectTypeId', k), kinds.flat); await page.keyboard.press('o');
  check('setup: the Object tool is active', (await tool()) === 'object');
  const baseline = await saved();
  check('no badge before anything is placed', (await badge()) === null);

  // Place a 2 by 1 object: the badge appears, outside the object's top-right corner, and no undo step is added by showing it.
  let u0 = await undoCount();
  await click(5.5, 5.5);
  let objs = await objects(); const placed = objs[objs.length - 1];
  check('a click places the object', objs.length === 1 && placed.typeId === kinds.flat && placed.rotation === 0, objs);
  check('placing is one undo step', (await undoCount()) === u0 + 1);
  let b = await badge();
  check('the badge appears for it', b !== null && b.id === placed.id, b);
  const v = await G(() => Gridwalk.Editor.state.view);
  const [ew0, eh0] = eff(placed);
  const right = v.ox + (placed.x + ew0) * v.zoom, top = v.oy + placed.y * v.zoom;
  check('the badge sits outside the top-right corner, covering none of the object', b && b.x - 10 >= right && b.y + 10 <= top + 1, { b, right, top });
  check('the badge is not in the saved map', (await saved()).indexOf('badge') === -1 && (await saved()).indexOf('justPlaced') === -1);

  // Hovering the badge shows a pointer and hides the ghost.
  await page.mouse.move(box.x + b.x, box.y + b.y); await page.waitForTimeout(80);
  check('hovering the badge shows a pointer cursor', (await G(() => document.getElementById('cv').style.cursor)) === 'pointer');
  check('the placement ghost is hidden while the pointer is on the badge', await G(() => { const sc = Gridwalk.Editor.state; return sc.badgeHover === true; }));
  await page.screenshot({ path: 'e2e/out/rotate-badge-hover.png', clip: { x: box.x + b.x - 90, y: box.y + b.y - 50, width: 200, height: 140 } });
  await page.mouse.move(box.x + 700, box.y + 700); await page.waitForTimeout(80);
  check('moving off it restores the crosshair', (await G(() => document.getElementById('cv').style.cursor)) === 'crosshair');

  // Click the badge: +90, footprint swapped, one undo step, nothing placed.
  u0 = await undoCount();
  await clickBadge();
  objs = await objects(); let o = objs.find((x) => x.id === placed.id);
  check('a click on the badge turns the object +90', o.rotation === 90, o);
  check('the footprint is swapped (1 by 2 on the map)', JSON.stringify(eff(o)) === JSON.stringify([eh0, ew0]), eff(o));
  check('the click placed no object', objs.length === 1, objs.length);
  check('the turn is one undo step', (await undoCount()) === u0 + 1, [u0, await undoCount()]);
  check('the badge stays and follows the object', (await badge()) !== null && (await badge()).id === placed.id);
  await clickBadge();
  o = (await objects()).find((x) => x.id === placed.id);
  check('a second click turns it to 180', o.rotation === 180, o);

  // Undo restores the old turn in one step.
  u0 = (await undoCount()) - 2; // the count just after placing: two turns are on top of it
  await page.keyboard.press('Control+z');
  o = (await objects()).find((x) => x.id === placed.id);
  check('one undo takes back one turn (back to 90)', o && o.rotation === 90, o);
  await page.keyboard.press('Control+z');
  o = (await objects()).find((x) => x.id === placed.id);
  check('the next undo returns to 0, with the object still there', o && o.rotation === 0 && (await undoCount()) === u0, o);
  check('the badge goes away after an undo', (await badge()) === null);
  await page.keyboard.press('Control+z');
  check('and the last undo removes the placed object, leaving the map as it began', (await saved()) === baseline);

  // Shift+click turns the other way: 270 from 0.
  await click(5.5, 5.5);
  objs = await objects(); const second = objs[0];
  await clickBadge('Shift');
  o = (await objects()).find((x) => x.id === second.id);
  check('Shift+click turns it the other way: 270 from 0', o.rotation === 270, o);
  await clickBadge('Shift');
  o = (await objects()).find((x) => x.id === second.id);
  check('Shift+click again gives 180', o.rotation === 180, o);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  check('three undos return to the empty map', (await saved()) === baseline);

  // A click on the badge never places; the next click away from it does, exactly one object.
  await click(5.5, 5.5);
  await clickBadge();
  const n0 = (await objects()).length;
  await click(10.5, 9.5);
  objs = await objects();
  check('after a badge click, placing another object adds exactly one', objs.length === n0 + 1, [n0, objs.length]);
  check('the badge now belongs to the new object', (await badge()) !== null && (await badge()).id === objs[objs.length - 1].id);
  check('the first object kept its turn', objs[0].rotation === 90, objs[0]);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  check('undone to the empty map', (await saved()) === baseline);

  const undoToBaseline = async () => { for (let i = 0; i < 8 && (await saved()) !== baseline; i++) await page.keyboard.press('Control+z'); };
  // The badge stays where it is after a turn, so a second click at the same spot turns it again and places nothing.
  await click(5.5, 5.5);
  { const b1 = await badge(); const pt = { x: box.x + b1.x, y: box.y + b1.y };
    await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(50);
    const b2 = await badge();
    check('a turn does not move the badge', Math.abs(b2.x - b1.x) < 0.5 && Math.abs(b2.y - b1.y) < 0.5, [b1, b2]);
    await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(50);
    objs = await objects();
    check('a second click at the same spot turns it again and places nothing', objs.length === 1 && objs[0].rotation === 180, objs);
    check('the pointer is still over the badge, so it is lit', await G(() => Gridwalk.Editor.state.badgeHover === true)); }
  await undoToBaseline();
  // Alt+click on the badge spot is a removal, not a turn.
  await click(5.5, 5.5);
  { const b1 = await badge(); await page.mouse.move(box.x + b1.x, box.y + b1.y); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(50);
    objs = await objects();
    check('Alt+click on the badge spot does not turn the object', objs.length === 1 && objs[0].rotation === 0, objs); }
  await undoToBaseline();
  // Panned out of sight, the badge is gone: it must not turn an object the DM cannot see.
  await click(5.5, 5.5);
  await setView(38, 184 - 4000, 30);
  check('no badge while the object is off screen', (await badge()) === null);
  await setView(38, 184, 30);
  check('the badge is back when the object is back in view', (await badge()) !== null);
  // Esc dismisses the badge.
  await page.keyboard.press('Escape');
  check('Esc dismisses the badge', (await badge()) === null);
  await undoToBaseline();

  // When the badge goes away.
  await click(5.5, 5.5);
  check('badge present after placing', (await badge()) !== null);
  await click(14.5, 11.5, 'Alt'); // the next click on the map, here an Alt+click on empty floor that removes nothing
  check('the next click on the map clears the badge', (await badge()) === null);
  await page.keyboard.press('Control+z');
  await click(5.5, 5.5);
  await page.keyboard.press('v');
  check('a tool change clears the badge', (await badge()) === null && (await tool()) === 'select');
  await page.keyboard.press('o');
  check('and it does not come back with the Object tool', (await badge()) === null);
  await G(() => Gridwalk.Editor.undo()); // the badge is clear before the redo
  await click(5.5, 5.5);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+z');
  check('redo does not bring the badge back', (await badge()) === null);
  await page.keyboard.press('Control+z');
  await click(5.5, 5.5);
  await G(() => { Gridwalk.Editor.addLevel(); });
  check('a level change hides the badge', (await badge()) === null);
  await G(() => Gridwalk.Editor.setLevel(0));
  check('and it stays gone on coming back', (await badge()) === null);
  await G(() => { Gridwalk.Editor.undo(); }); await page.keyboard.press('Control+z');
  check('map is back to the start', (await saved()) === baseline);
  u0 = await undoCount();
  await click(5.5, 5.5);
  check('badge present before the time-out', (await badge()) !== null);
  await page.waitForTimeout(8400);
  check('the badge goes away after about eight seconds', (await badge()) === null);
  check('and the timed-out badge left the object and the undo history alone', (await objects()).length === 1 && (await undoCount()) === u0 + 1);
  await page.keyboard.press('Control+z');

  // R keeps turning the next placement, not the placed object.
  await click(5.5, 5.5);
  const beforeR = (await objects())[0].rotation;
  await page.keyboard.press('r');
  check('R turns the next placement and leaves the placed object alone', (await objects())[0].rotation === beforeR && (await G(() => Gridwalk.Editor.state.placeRotation)) === 90);
  await G(() => { Gridwalk.Editor.state.placeRotation = 0; });
  await page.keyboard.press('Control+z');

  // A creature: no badge, the label is numbered in the placing op, one undo removes both.
  await G((k) => Gridwalk.Editor.setOption('objectTypeId', k), kinds.creature);
  u0 = await undoCount();
  await click(8.5, 4.5);
  objs = await objects();
  check('placing a creature adds it with a numbered label', objs.length === 1 && /\d+$/.test(objs[0].label || ''), objs);
  check('a creature gets no badge', (await badge()) === null);
  check('placing a creature is one undo step', (await undoCount()) === u0 + 1);
  await page.keyboard.press('Control+z');
  check('one undo removes the creature and its label together', (await saved()) === baseline);
  await G((k) => Gridwalk.Editor.setOption('objectTypeId', k), kinds.flat);

  // A prebuilt stamp gets no badge.
  await page.keyboard.press('p');
  await click(5.5, 5.5);
  check('a prebuilt stamp gets no badge', (await badge()) === null && (await G(() => Gridwalk.Editor.state.justPlaced)) === null);
  await page.keyboard.press('o');
  check('and none after going back to the Object tool', (await badge()) === null);
  await page.keyboard.press('Control+z');
  check('map is back to the start after the stamp', (await saved()) === baseline);

  // The badge is only an overlay: not in a PNG export, not in Walk, and not in a render of the level.
  await click(5.5, 5.5);
  const withBadge = await G(() => { const E = Gridwalk.Editor, st = E.state; return Gridwalk.Render2D.renderToCanvas(st.map, E.level(), 40, { styleId: st.styleId, labels: true }).toDataURL('image/png'); });
  const onScreenWith = await G(() => { const cv = document.getElementById('cv'); return cv.toDataURL('image/png'); });
  await G(() => Gridwalk.Editor.setTool('object')); // same tool, which clears the badge
  await page.waitForTimeout(100);
  check('the badge is cleared for the comparison', (await badge()) === null);
  const withoutBadge = await G(() => { const E = Gridwalk.Editor, st = E.state; return Gridwalk.Render2D.renderToCanvas(st.map, E.level(), 40, { styleId: st.styleId, labels: true }).toDataURL('image/png'); });
  const onScreenWithout = await G(() => document.getElementById('cv').toDataURL('image/png'));
  check('a PNG render of the map is identical with and without the badge showing', withBadge === withoutBadge);
  check('the map on screen does change with the badge (so the comparison means something)', onScreenWith !== onScreenWithout);
  await page.keyboard.press('Control+z');
  await click(5.5, 5.5);
  await page.click('#btnViewFp'); await page.waitForTimeout(600);
  check('in Walk there is no badge', (await badge()) === null && (await G(() => Gridwalk.Editor.state.mode)) === 'fp');
  await page.click('#btnView2d'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(200);
  check('and none on the way back to the map', (await badge()) === null);
  // The editor has no print page: Render2D.renderToCanvas is the one path to an image and a printed sheet, covered above.
  await page.keyboard.press('Control+z');
  check('map is back to the start after Walk', (await saved()) === baseline);

  // The smallest and the largest zoom.
  for (const zoom of [5, 128]) {
    await G((k) => Gridwalk.Editor.setOption('objectTypeId', k), kinds.flat);
    await page.keyboard.press('o');
    // put cell (8, 8) at 300, 300 on the map, so the object and its badge are well inside the canvas
    await setView(zoom, 300 - 8 * zoom, 300 - 8 * zoom);
    const before = (await objects()).length;
    const pt = { x: box.x + 300 + zoom * 0.5, y: box.y + 300 + zoom * 0.5 };
    await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(80);
    objs = await objects(); const po = objs[objs.length - 1];
    b = await badge();
    check('zoom ' + zoom + ': placing shows the badge', objs.length === before + 1 && b !== null && b.id === po.id, b);
    const vv = await G(() => Gridwalk.Editor.state.view);
    const [w1] = eff(po);
    check('zoom ' + zoom + ': the badge stays outside the object', b.x - 10 >= vv.ox + (po.x + w1) * vv.zoom - 0.5 && b.y + 10 <= vv.oy + po.y * vv.zoom + 0.5, b);
    await page.screenshot({ path: 'e2e/out/rotate-badge-zoom-' + zoom + '.png', clip: { x: box.x + Math.max(0, b.x - 120), y: box.y + Math.max(0, b.y - 80), width: 260, height: 200 } });
    await clickBadge();
    const after = (await objects()).find((x) => x.id === po.id);
    check('zoom ' + zoom + ': clicking the badge turns the object +90 and places nothing', after.rotation === 90 && (await objects()).length === before + 1, after);
    check('zoom ' + zoom + ': the badge stays still showing after the turn', (await badge()) !== null);
    const nowB = await badge();
    const rot0 = after.rotation, cnt = (await objects()).length;
    await page.mouse.move(box.x + nowB.x + 9, box.y + nowB.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(50);
    check('zoom ' + zoom + ': a click 9 px from its centre still hits', (await objects()).find((x) => x.id === po.id).rotation === (rot0 + 90) % 360 && (await objects()).length === cnt);
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  }

  // Pictures in the three styles, on a fresh blank map at a comfortable zoom.
  await setView(60, 184, 60);
  for (const style of ['tactical', 'parchment', 'painted']) {
    await pickStyle(page, style); await page.waitForTimeout(500);
    await page.keyboard.press('o');
    await G((k) => Gridwalk.Editor.setOption('objectTypeId', k), kinds.flat);
    await click(6.5, 6.5);
    b = await badge();
    check(style + ': the badge shows', b !== null);
    await page.mouse.move(box.x + 900, box.y + 600); await page.waitForTimeout(150);
    const clip = { x: box.x + b.x - 190, y: box.y + b.y - 20, width: 290, height: 200 };
    await page.screenshot({ path: 'e2e/out/rotate-badge-' + style + '.png', clip });
    await page.mouse.move(box.x + b.x, box.y + b.y); await page.waitForTimeout(150);
    await page.screenshot({ path: 'e2e/out/rotate-badge-' + style + '-hover.png', clip });
    await page.mouse.move(box.x + 900, box.y + 600);
    await page.keyboard.press('Control+z');
  }
  await pickStyle(page, 'tactical');
  if (COPY_TO) { fs.mkdirSync(COPY_TO, { recursive: true }); for (const f of fs.readdirSync('e2e/out')) if (/^rotate-badge-.*\.png$/.test(f)) fs.copyFileSync('e2e/out/' + f, path.join(COPY_TO, f)); }

  // ---- placing next to a one-square object (issue 176): no point of the eight squares round it is the badge ----
  const fresh = async (w, h, typeId) => { await G(({ w, h, typeId }) => { const E = Gridwalk.Editor; E.setMap(Gridwalk.Model.makeMap({ width: w, height: h })); E.setOption('objectTypeId', typeId); E.state.placeRotation = 0; E.setTool('object'); }, { w, h, typeId }); await page.waitForTimeout(150); };
  const press = async (p) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(50); };
  const round = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  for (const zoom of [5, 24]) {
    await fresh(30, 30, kinds.square);
    await setView(zoom, 300 - 8 * zoom, 300 - 8 * zoom);
    await press(await cellPt(8.5, 8.5));
    check('zoom ' + zoom + ': setup, a one-square object with its badge', (await objects()).length === 1 && (await badge()) !== null);
    const taken = [];
    for (const [dx, dy] of round) for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const fy of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const p = await cellPt(8 + dx + fx, 8 + dy + fy);
      await page.mouse.move(p.x, p.y);
      if (await G(() => Gridwalk.Editor.state.badgeHover)) taken.push([dx, dy, fx, fy]);
    }
    check('zoom ' + zoom + ': none of 200 points in the eight squares round it is on the badge', taken.length === 0, taken.slice(0, 6).concat(taken.length));
    await page.screenshot({ path: 'e2e/out/rotate-badge-next-' + zoom + '.png', clip: { x: box.x + 230, y: box.y + 220, width: 150, height: 130 } });
    await press(await cellPt(9.5, 7.5)); // up and to the right, where the badge used to sit at zoom 24
    const two = await objects();
    check('zoom ' + zoom + ': a click in the middle of the square up and to the right places a second one and turns nothing', two.length === 2 && two[0].rotation === 0 && two[1].x === 9 && two[1].y === 7, two);
  }
  // Zoomed in further the badge may cover a part of the diagonal square, but never the middle of a square round the object.
  for (const zoom of [32, 38, 43, 44, 128]) {
    await fresh(30, 30, kinds.square);
    await setView(zoom, 400 - 8 * zoom, 300 - 8 * zoom);
    await press(await cellPt(8.5, 8.5));
    const taken = [];
    for (const [dx, dy] of round) for (const [ox, oy] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]]) {
      const p = await cellPt(8.5 + dx, 8.5 + dy);
      await page.mouse.move(p.x + ox, p.y + oy);
      if (await G(() => Gridwalk.Editor.state.badgeHover)) taken.push([dx, dy, ox, oy]);
    }
    check('zoom ' + zoom + ': the middle of each square round it is off the badge', (await badge()) !== null && taken.length === 0, taken.slice(0, 6));
  }

  // ---- the badge's filled look goes when the pointer leaves the map ----
  await fresh(30, 30, kinds.square);
  await setView(38, 40, 40);
  await press(await cellPt(5.5, 5.5));
  { const b1 = await badge(); await page.mouse.move(box.x + b1.x, box.y + b1.y); await page.waitForTimeout(60);
    check('setup: the pointer is on the badge', await G(() => Gridwalk.Editor.state.badgeHover === true));
    await page.mouse.move(5, 5); await page.waitForTimeout(100);
    check('leaving the map clears the badge\'s filled look and the pointer cursor', await G(() => !Gridwalk.Editor.state.badgeHover && document.getElementById('cv').style.cursor !== 'pointer'), await G(() => [Gridwalk.Editor.state.badgeHover, document.getElementById('cv').style.cursor])); }

  // ---- a table turned at the map's bottom and turned back stands where it did (issue 176) ----
  const at = (o) => [o.x, o.y, o.w, o.h, o.rotation].join();
  const one = async () => (await objects())[0];
  const placeAtBottom = async (x = 6) => { await fresh(20, 12, 'table'); await setView(30, 40, 40); await press(await cellPt(x, 11.5)); return one(); };
  let start = await placeAtBottom();
  check('setup: a 2 by 1 table on the bottom row', start.w === 2 && start.h === 1 && start.y === 11, start);
  await clickBadge();
  check('setup: turned, it is pushed up to fit', (await one()).y === 10 && (await one()).rotation === 90, await one());
  await clickBadge('Shift');
  check('badge: turned back with Shift+click, it is where it started', at(await one()) === at(start), await one());
  await clickBadge(); await clickBadge();
  o = await one();
  check('badge: turned twice the same way (180), it is on its starting row', o.x === start.x && o.y === 11 && o.rotation === 180, o);
  await page.keyboard.press('Control+z');
  o = await one();
  check('one undo takes back one turn, to where the turn before left it', o.y === 10 && o.rotation === 90, o);
  await page.keyboard.press('Control+Shift+z');
  check('and redo returns it', (await one()).y === 11 && (await one()).rotation === 180, await one());
  // Undo of the turn back returns to the pushed place, and turning back from there works again.
  start = await placeAtBottom();
  await clickBadge(); await clickBadge('Shift');
  await page.keyboard.press('Control+z');
  o = await one();
  await page.keyboard.press('v'); await press(await cellPt(o.x + 0.5, 10.5));
  await page.keyboard.press('r'); await page.keyboard.press('r'); await page.keyboard.press('r');
  check('after an undo of the turn back, turning on to 0 puts it where it started', o.y === 10 && o.rotation === 90 && at(await one()) === at(start), [o, await one()]);
  // R on a selection
  start = await placeAtBottom();
  await page.keyboard.press('v'); await press(await cellPt(start.x + 0.5, 11.5));
  await page.keyboard.press('r'); const r90 = await one(); await page.keyboard.press('r');
  o = await one();
  check('R: two turns of the selected table bring it back to its row', r90.y === 10 && o.y === 11 && o.x === start.x && o.rotation === 180, [r90, o]);
  // the round handle above the selection, in two separate drags
  start = await placeAtBottom();
  await page.keyboard.press('v'); await press(await cellPt(start.x + 0.5, 11.5));
  const dragHandle = async (dx, dy) => { const h = await G(() => { const E = Gridwalk.Editor, ob = E.level().objects[0], v = E.state.view, [ew, eh] = ob.rotation % 180 ? [ob.h, ob.w] : [ob.w, ob.h];
      return { x: v.ox + (ob.x + ew / 2) * v.zoom, y: v.oy + ob.y * v.zoom - 24, cx: v.ox + (ob.x + ew / 2) * v.zoom, cy: v.oy + (ob.y + eh / 2) * v.zoom }; });
    await page.mouse.move(box.x + h.x, box.y + h.y); await page.mouse.down(); await page.mouse.move(box.x + h.cx + dx, box.y + h.cy + dy, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80); };
  await dragHandle(60, 0);
  const h90 = await one();
  await dragHandle(0, -60);
  check('handle: dragged to 90 and later back to 0, it is where it started', h90.rotation === 90 && h90.y === 10 && at(await one()) === at(start), [h90, await one()]);
  // Moved by hand after the push, it turns about its new place.
  start = await placeAtBottom();
  await clickBadge();
  await page.keyboard.press('v'); await press(await cellPt(start.x + 0.5, 10.5));
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await page.keyboard.press('r'); await page.keyboard.press('r'); await page.keyboard.press('r');
  o = await one();
  check('nudged away and back after the push, a turn leaves it where the DM put it', o.rotation === 0 && o.y === 10, o);
  // An undone push must not move a later turn. The table is placed on row 10 and selected.
  const keys = async (...ks) => { for (const k of ks) { await page.keyboard.press(k); await page.waitForTimeout(30); } };
  const placeOn10 = async () => { await fresh(20, 12, 'table'); await setView(30, 40, 40); await press(await cellPt(6, 10.5)); await page.keyboard.press('v'); await press(await cellPt(5.5, 10.5)); return one(); };
  const trail = async (n) => { const t = []; for (let i = 0; i < n; i++) { await keys('r'); const q = await one(); t.push([q.x, q.y, q.rotation].join()); } return t.join(' '); };
  start = await placeOn10();
  { const a = await cellPt(5.5, 10.5), z = await cellPt(5.5, 11.5); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(z.x, z.y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(60); }
  const down = await one();
  await keys('r'); o = await one();
  check('setup: dragged down a row, then pushed back up by a turn', start.y === 10 && down.y === 11 && o.y === 10 && o.rotation === 90, [start, down, o]);
  await keys('Control+z', 'Control+z'); await press(await cellPt(5.5, 10.5));
  let went = await trail(4);
  check('after Undo of the push and the drag, four turns stay on the row the DM chose', went === '5,10,90 5,10,180 5,10,270 5,10,0', went);
  // The same, with Undo ending on a turn that pushed nothing and that a later push shares its square and angle with.
  await placeOn10();
  await keys('r', 'r', 'r', 'r', 'ArrowDown', 'r'); o = await one();
  await keys('Control+z', 'Control+z', 'Control+z', 'Control+z', 'Control+z'); const undone = await one();
  await press(await cellPt(5.5, 10.5)); went = await trail(1);
  check('Undo back to a turn that pushed nothing: the next turn stays on its row', o.y === 10 && undone.y === 10 && undone.rotation === 90 && went === '5,10,180', [o, undone, went]);
  // the Rotation list
  const list = async (v) => { await page.selectOption('#prop-rotation', v); await page.waitForTimeout(60); return one(); };
  const type = async (id, v) => { await page.fill(id, v); await page.keyboard.press('Enter'); await page.waitForTimeout(60); };
  const selectAtBottom = async () => { const s = await placeAtBottom(); await page.keyboard.press('v'); await press(await cellPt(s.x + 0.5, 11.5)); return s; };
  start = await selectAtBottom();
  const steps = await undoCount(), l90 = await list('90'), one90 = await undoCount(), l0 = await list('0');
  check('Rotation list: set to 90 and back to 0, it is where it started, one undo step each', l90.y === 10 && l90.rotation === 90 && at(l0) === at(start) && one90 === steps + 1 && (await undoCount()) === steps + 2, [l90, l0, steps, one90]);
  const turnR = async (n) => { await page.evaluate(() => document.activeElement.blur()); for (let i = 0; i < n; i++) await keys('r'); return one(); };
  await turnR(1);
  check('R and then 0 in the list bring it back too', (await one()).y === 10 && at(await list('0')) === at(start), await one());
  // Moved or resized in the panel after the push, it turns about its new place.
  await selectAtBottom(); await turnR(1); await type('#prop-y', '3'); await type('#prop-y', '10');
  o = await turnR(3);
  check('moved with the Position boxes after the push, a turn leaves it where the DM typed it', o.y === 10 && o.rotation === 0, o);
  await selectAtBottom(); await turnR(1); await type('#prop-w', '1');
  const small = await one(); o = await turnR(1);
  check('made one square after the push, a turn does not move it', small.w === 1 && o.x === small.x && o.y === small.y, [small, o]);
  // the same with the corner handle: 1 by 2 on screen, dragged to 1 by 1
  await selectAtBottom(); await turnR(1);
  { const q = await one(), a = await cellPt(q.x + 1, q.y + 2), z = await cellPt(q.x + 0.5, q.y + 0.5); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(z.x, z.y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80); }
  const shrunk = await one(); o = await turnR(1);
  check('made one square with the corner handle after the push, a turn does not move it', shrunk.w === 1 && shrunk.h === 1 && o.y === shrunk.y && shrunk.y === 10, [shrunk, o]);

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all rotate badge checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
