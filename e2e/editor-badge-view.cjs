// Browser check of two things about the rotate badge that editor-rotate-badge.cjs does not see (issue #185): the placement ghost under the badge,
// read from the map canvas and not from a state flag, and the badge while Bird's-eye is open from the top bar and straight after it. Run `npm run build` first (npm run e2e does).
// Prints PASS/FAIL lines, writes screenshots to e2e/out/, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + JSON.stringify(detail) + ')' : '')); if (!ok) failed++; };
(async () => {
  const browser = await E2E.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(page);
    const G = (fn, arg) => page.evaluate(fn, arg);
    const frames = () => G(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await page.click('#new-blank'); await page.click('#new-create');
    await G(() => {
      const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 18, height: 16 }), L = map.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
      Editor.setMap(map);
      const two = Object.values(Model.CATALOG_BY_ID).find((e) => e.placement !== 'edge' && !e.creature && e.footprint[0] === 2 && e.footprint[1] === 1);
      Editor.setOption('objectTypeId', two.typeId);
    });
    await page.keyboard.press('o');
    await frames();
    await G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 38; v.ox = 184; v.oy = 30; Gridwalk.Editor.invalidate(); });
    await frames();
    const box = await page.locator('#cv').boundingBox();
    const at = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
    const place = await at(5.5, 5.5);
    const placeObject = async () => { await page.mouse.click(place.x, place.y); await frames(); return G(() => Gridwalk.Editor.badge()); };

    // ---- 1. The ghost is hidden while the pointer is on the badge
    let badge = await placeObject();
    check('setup: placing a 2 by 1 object shows the badge', badge !== null, badge);
    const onBadge = { x: box.x + badge.x, y: box.y + badge.y }, clear = await at(10.5, 9.5);
    // Keep a copy of the map canvas under a name. The pointer is moved first.
    const keep = async (name, to) => {
      await page.mouse.move(to.x, to.y); await frames();
      await G((name) => { const cv = document.getElementById('cv'); (window.__kept || (window.__kept = {}))[name] = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); }, name);
    };
    await keep('none', { x: 3, y: 3 }); // off the canvas: no ghost at all
    await keep('badge', onBadge);
    const lit = await G(() => Gridwalk.Editor.state.badgeHover);
    await keep('clear', clear);
    // The squares a ghost would cover with the pointer at `to`, compared between two copies. The badge's own disc is left out, because it lights up.
    const changed = (a, b, to) => G(({ a, b, px, py, bx, by }) => {
      const { Editor } = Gridwalk, v = Editor.state.view, L = Editor.level(), cv = document.getElementById('cv'), k = cv.width / cv.getBoundingClientRect().width;
      const x = Math.max(0, Math.min(L.width - 2, Math.round((px - v.ox) / v.zoom - 1))), y = Math.max(0, Math.min(L.height - 1, Math.round((py - v.oy) / v.zoom - 0.5)));
      const A = window.__kept[a].data, B = window.__kept[b].data;
      let differ = 0, looked = 0;
      for (let j = Math.round((v.oy + y * v.zoom) * k); j < Math.round((v.oy + (y + 1) * v.zoom) * k); j++)
        for (let i = Math.round((v.ox + x * v.zoom) * k); i < Math.round((v.ox + (x + 2) * v.zoom) * k); i++) {
          if (Math.hypot(i - bx * k, j - by * k) <= 16 * k) continue;
          const n = (j * cv.width + i) * 4;
          looked++;
          if (A[n] !== B[n] || A[n + 1] !== B[n + 1] || A[n + 2] !== B[n + 2]) differ++;
        }
      return { differ, looked };
    }, { a, b, px: to.x - box.x, py: to.y - box.y, bx: badge.x, by: badge.y });
    const under = await changed('none', 'badge', onBadge), ghost = await changed('none', 'clear', clear);
    check('the ghost shows in the canvas pixels on open floor (' + ghost.differ + ' of ' + ghost.looked + ' change)', ghost.differ > 200, ghost);
    check('with the pointer on the badge, no ghost pixel is drawn around it (' + under.differ + ' of ' + under.looked + ' change)', lit === true && under.looked > 1000 && under.differ === 0, { lit, under });

    // ---- 2. Bird's-eye opened from the top bar: the badge cannot be seen or clicked, and nothing is turned
    await G(() => Gridwalk.Editor.undo()); // take the first object back, so the badge below is a fresh one
    // The badge goes after eight seconds, and a slow machine may take longer over the visit. So from here on its timer is held back, and its time is set an hour ahead.
    await G(() => { const real = window.setTimeout; window.__held = 0; window.setTimeout = (f, ms, ...a) => (ms === 8000 ? (window.__held++, 0) : real(f, ms, ...a)); });
    badge = await placeObject();
    const held = await G(() => { Gridwalk.Editor.state.justPlaced.t += 3600000; return window.__held; });
    check('setup: the badge is there, and its timer is held back', badge !== null && held === 1, { badge, held });
    const shown = () => G(() => ({ badge: Gridwalk.Editor.badge(), placed: Gridwalk.Editor.state.justPlaced, lit: Gridwalk.Editor.state.badgeHover }));
    await keep('before', { x: 3, y: 3 });
    const shownBefore = await shown();
    const spot = { x: box.x + badge.x, y: box.y + badge.y };
    const turned = () => G(() => ({ rotation: Gridwalk.Editor.level().objects.map((o) => o.rotation), undo: Gridwalk.History.sizes().undo }));
    const before = await turned();
    // The editor's own frame, with an empty page in it. The 3D picture needs WebGL, which Firefox on GitHub does not have, and what counts here is what lies over the badge.
    await page.route(/\/birdseye\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>empty</title>' }));
    await page.click('#btnView3d');
    await page.waitForFunction(() => { const f = document.querySelector('.view3d-frame'); return !!(f && f.contentDocument && f.contentDocument.URL !== 'about:blank' && f.contentDocument.readyState === 'complete'); }, null, { timeout: 30000 });
    const live = await G(() => Gridwalk.Editor.badge() !== null);
    const top = await G(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className : null; }, spot);
    check('in Bird\'s-eye the 3D view lies over the badge\'s place on the map', live && top === 'IFRAME.view3d-frame', { live, top });
    await page.screenshot({ path: 'e2e/out/x-badge-birdseye.png' });
    await page.mouse.click(spot.x, spot.y);
    await frames();
    check('a click there turns nothing and adds no undo step', JSON.stringify(await turned()) === JSON.stringify(before), { before, after: await turned() });
    await page.click('#btnView2d');
    await page.waitForFunction(() => !document.querySelector('.view3d, .view3d-out'));
    check('back on the map the object is as it was placed', JSON.stringify(await turned()) === JSON.stringify(before), { before, after: await turned() });
    // And the badge that was showing is right after the visit. It is read first, before anything touches the map: the same badge, for the same object, with the
    // time it had, in the same place, and not lit. Then the map's own pixels say the same, and a click on it turns that object a quarter turn, as one step.
    const back = await shown();
    check('straight after the visit the badge that was showing is as it was: not lost, not moved, not given more time, and not lit', JSON.stringify(back) === JSON.stringify(shownBefore), { before: shownBefore, after: back });
    await G(() => Gridwalk.Editor.invalidate()); // drawn anew: closing the view does not redraw the map, and an old picture would hide a wrong state
    await keep('after', { x: 3, y: 3 });
    const px = await G(() => { const A = window.__kept.before, B = window.__kept.after; let differ = 0; for (let i = 0; i < A.data.length; i++) if (A.data[i] !== B.data[i]) differ++; return { differ, looked: A.data.length, same: A.width === B.width && A.height === B.height }; });
    check('and the map is drawn as before the visit, pixel for pixel', px.same && px.looked > 0 && px.differ === 0, px);
    await page.mouse.click(spot.x, spot.y);
    await frames();
    const after = await turned();
    check('a click on that badge turns the object a quarter turn as one step', after.undo === before.undo + 1 && after.rotation.join() === before.rotation.map((r) => (r + 90) % 360).join(), { before, after });

    check('no page errors', errors.length === 0, errors);
  } finally {
    await browser.close();
  }
  console.log(failed ? failed + ' check(s) FAILED' : 'all badge view checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
