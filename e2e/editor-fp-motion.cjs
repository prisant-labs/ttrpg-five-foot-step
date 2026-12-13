// Browser check of the first-person motion: doors that swing on a hinge and water that ripples (issue #48). Run `npm run build-legacy` first (npm run e2e does).
// Writes e2e/out/x-hinge-normal.png, x-hinge-high.png (a wood door, a double door and a barred door at 0, 25, 50, 75 and 100 percent open, seen from in front and from an angle)
// and x-ripple-normal.png, x-ripple-high.png (deep water and shallows at three moments, then the same with Reduce motion on). It also checks that an open door changes neither
// movement, sight nor light, that Reduce motion gives the resting pose at once and a still ripple, and that nothing logs an error.
// Detail is pinned as AGENTS.md asks, the clock is paused (page.clock), and the ripple is held with Raycaster.pinRipple, so every picture is repeatable.
// Environment, for the before pictures taken from an older build: FP_MOTION_HTML (the editor file), FP_MOTION_PREFIX (output path prefix) and FP_MOTION_PICS_ONLY=1 (skip the checks).
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const HTML = path.resolve(process.env.FP_MOTION_HTML || 'dist-legacy/gridwalk.html'), PREFIX = process.env.FP_MOTION_PREFIX || 'e2e/out/x-', PICS_ONLY = process.env.FP_MOTION_PICS_ONLY === '1';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.clock.install();
  await page.goto('file://' + HTML); await page.waitForTimeout(400);
  const G = (fn, a) => page.evaluate(fn, a);
  let failed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + 'fp-motion ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const save = (name, url) => fs.writeFileSync(PREFIX + name, Buffer.from(url.split(',')[1], 'base64'));
  await page.click('#new-create');

  // A room 8 cells wide and 3 high, a wall across the middle at x = 4 with one doorway at y = 2 (spec), a steady lantern each side (a torch's flicker would change frames with the clock). mode: 'door' or 'water' (left half water, right half shallows).
  const scene = (o) => G((o) => {
    const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 9, height: 5 }), L = map.levels[0];
    for (let y = 1; y <= 3; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = Model.makeCell(o.floor ? (x < 4 ? o.floor[0] : o.floor[1]) : 'stone');
    for (let x = 0; x < 8; x++) { Model.setEdge(L, x, 1, 'n', { type: 'wall' }); Model.setEdge(L, x, 4, 'n', { type: 'wall' }); }
    for (let y = 1; y <= 3; y++) { Model.setEdge(L, 0, y, 'w', { type: 'wall' }); Model.setEdge(L, 8, y, 'w', { type: 'wall' }); }
    if (o.spec) { Model.setEdge(L, 4, 1, 'w', { type: 'wall' }); Model.setEdge(L, 4, 3, 'w', { type: 'wall' }); if (o.spec.type) Model.setEdge(L, 4, 2, 'w', o.spec); } // a spec of {} leaves the doorway empty
    L.objects.push(Model.makeObject('lantern', 2, 1, 0), Model.makeObject('lantern', 6, 3, 0));
    if (o.stack) L.objects.push(Model.makeObject('barrel', 1, 2, 0), Model.makeObject('crate', 1, 2, 0)); // two billboards on one square
    L.lighting.ambient = 0.5;
    Editor.setMap(map); return null;
  }, o);
  const enter = async () => { await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const leave = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
  const detail = async (lvl) => { await G((l) => { Gridwalk.Raycaster.setDetail(l, { adapt: false, rows: l === 'normal' ? 380 : 720 }); if (Gridwalk.Raycaster.pinRipple) Gridwalk.Raycaster.pinRipple(0); }, lvl); await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const pose = (p) => G((p) => Gridwalk.Raycaster.poke(Object.assign({ vx: 0, vy: 0, pitch: 0 }, p)), p);
  // One frame as a data URL and a hash of it; the picture is drawn synchronously, so the frame loop cannot move anything in between.
  const grab = () => G(() => { Gridwalk.Raycaster.renderOnce(); const u = document.querySelector('#fpWrap canvas').toDataURL(); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 16777619); return { url: u, hash: h >>> 0 }; });
  let clockAt = Date.now();
  const freeze = () => page.clock.pauseAt(new Date((clockAt += 120000)));
  const sheet = (items, cols, cw) => G(async ([items, cols, cw]) => {
    const imgs = await Promise.all(items.map(([n, u]) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
    const ch = Math.round(cw * imgs[0].height / imgs[0].width), rows = Math.ceil(imgs.length / cols), cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = rows * (ch + 18);
    const c = cv.getContext('2d'); c.fillStyle = '#16181d'; c.fillRect(0, 0, cv.width, cv.height); c.font = '12px sans-serif'; c.fillStyle = '#fff'; c.imageSmoothingEnabled = false;
    imgs.forEach((im, i) => { const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + 18); c.drawImage(im, x, y + 18, cw, ch); c.fillText(items[i][0], x + 6, y + 13); });
    return cv.toDataURL();
  }, [items, cols, cw]);

  // ---------- 1. hinge pictures. Time 0, 82, 125, 169 and 255 ms is 0, 25, 50, 75 and 100 percent open (the swing is eased, so the percent is of the angle, not the time).
  const STEPS = [[0, 0], [82, 25], [43, 50], [44, 75], [86, 100]];
  const VIEWS = [['front', { x: 1.5, y: 2.5, a: 0 }], ['angle', { x: 2.2, y: 1.5, a: 0.5 }]], NEAR = { x: 3.2, y: 2.5, a: 0 };
  const DOORS = [['wood door', { type: 'door', variant: 'wood', state: 'closed' }], ['double door', { type: 'door', variant: 'double', state: 'closed' }], ['barred door', { type: 'door', variant: 'barred', state: 'closed' }]];
  const shots = { normal: [], high: [] };
  for (const [name, spec] of DOORS) {
    await scene({ spec }); await enter();
    for (const lvl of ['normal', 'high']) {
      await detail(lvl); await freeze();
      for (const [vn, vp] of VIEWS) {
        await pose(NEAR); await G(() => Gridwalk.Raycaster.interact());
        for (const [dt, pct] of STEPS) { await page.clock.runFor(dt); await pose(vp); shots[lvl].push([name + ', ' + vn + ', ' + pct + '%', (await grab()).url]); }
        await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); // close it again for the next view
      }
      await page.clock.resume();
    }
    await leave();
  }
  for (const lvl of ['normal', 'high']) save('hinge-' + lvl + '.png', await sheet(shots[lvl], 5, 288));

  // ---------- 2. ripple pictures: deep water on the left, shallows on the right, looking east and down. Frames 0, 2 and 4 stand for three moments; the second row has Reduce motion on.
  const ripple = { normal: [], high: [] };
  await scene({ floor: ['water', 'shallows'], spec: {} }); await enter();
  for (const lvl of ['normal', 'high']) {
    await detail(lvl);
    const rows = await G(() => Gridwalk.Raycaster.debug().H);
    for (const reduce of [false, true]) {
      await G((r) => Gridwalk.Raycaster.setReduceMotion(r), reduce);
      for (const f of [0, 2, 4]) {
        await G((f) => { if (Gridwalk.Raycaster.pinRipple) Gridwalk.Raycaster.pinRipple(f); }, f);
        await pose({ x: 3.5, y: 2.5, a: 0, pitch: -Math.round(rows * 0.3) });
        ripple[lvl].push([(reduce ? 'Reduce motion on, ' : '') + 'moment ' + (f / 2 + 1), (await grab()).url]);
      }
    }
    await G(() => Gridwalk.Raycaster.setReduceMotion(false));
  }
  await leave();
  for (const lvl of ['normal', 'high']) save('ripple-' + lvl + '.png', await sheet(ripple[lvl], 3, 460));

  if (!PICS_ONLY) {
    // ---------- 3. an open door changes neither movement, sight nor light. Compare each open door with the same doorway left empty.
    const probe = () => G(() => {
      const { Raycaster, Model, Editor } = Gridwalk, L = Editor.state.map.levels[0], stand = [], light = [], rays = [];
      for (let y = 1.0; y <= 3.95; y += 0.1) for (let x = 2.0; x <= 6.95; x += 0.1) { stand.push(Raycaster.canStand(x, y) ? 1 : 0); light.push(+Raycaster.lightAt(x, y).toFixed(4)); }
      for (let a = -0.6; a <= 0.6; a += 0.05) rays.push(+Model.castRay(L, 2.5, 2.5, Math.cos(a), Math.sin(a), 30).toFixed(4));
      return { stand: stand.join(''), light: light.join(','), rays: rays.join(',') };
    });
    await scene({ spec: {} }); await enter(); await detail('normal'); const empty = await probe(); await leave();
    for (const [name, spec] of DOORS) {
      await scene({ spec: Object.assign({}, spec, { state: 'open' }) }); await enter(); await detail('normal');
      const open = await probe(), openFrame = (await pose({ x: 1.5, y: 2.5, a: 0 }), await grab());
      await leave();
      check(name + ', open: movement, sight and light match an empty doorway', open.stand === empty.stand && open.light === empty.light && open.rays === empty.rays, { stand: open.stand === empty.stand, light: open.light === empty.light, rays: open.rays === empty.rays });
      await scene({ spec: {} }); await enter(); await detail('normal'); await pose({ x: 1.5, y: 2.5, a: 0 }); const emptyFrame = await grab(); await leave();
      check(name + ', open: the resting panel shows', openFrame.hash !== emptyFrame.hash, null);
    }
    await scene({ spec: DOORS[0][1] }); await enter(); await detail('normal');
    const closed = await probe();
    check('wood door, closed: it still blocks walking and sight', closed.stand !== empty.stand && Math.min(...closed.rays.split(',').map(Number).slice(10, 15)) < 3, null);
    // ---------- 4. the swing: frames differ along the way, and the end of the swing is the resting pose; closing comes back to the closed frame.
    await pose({ x: 1.5, y: 2.5, a: 0 }); const closedFrame = await grab();
    await freeze();
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose({ x: 1.5, y: 2.5, a: 0 });
    const f0 = await grab(); await page.clock.runFor(125); const f50 = await grab(); await page.clock.runFor(200); const f100 = await grab();
    check('swing: closed frame, half-open frame and resting frame all differ', new Set([closedFrame.hash, f50.hash, f100.hash]).size === 3, [closedFrame.hash, f50.hash, f100.hash]);
    check('swing: the first frame is the closed door', f0.hash === closedFrame.hash, [f0.hash, closedFrame.hash]);
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); await pose({ x: 1.5, y: 2.5, a: 0 });
    const back = await grab();
    check('swing: closing ends on the closed frame', back.hash === closedFrame.hash, [back.hash, closedFrame.hash]);
    // ---------- 5. Reduce motion: the resting pose at once, no animation.
    await page.clock.resume();
    await G(() => Gridwalk.Raycaster.setReduceMotion(true)); await freeze();
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose({ x: 1.5, y: 2.5, a: 0 });
    const r0 = await grab(), anims = await G(() => Gridwalk.Raycaster.doorAnims());
    check('Reduce motion: no door animation runs', anims.length === 0, anims);
    check('Reduce motion: the open door shows its resting pose at once', r0.hash === f100.hash, [r0.hash, f100.hash]);
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose({ x: 1.5, y: 2.5, a: 0 });
    const r1 = await grab();
    check('Reduce motion: closing shows the closed door at once', r1.hash === closedFrame.hash, [r1.hash, closedFrame.hash]);
    await page.clock.resume(); await G(() => Gridwalk.Raycaster.setReduceMotion(false)); await leave();
    // ---------- 6. ripple: moves with motion on, holds frame 0 (the plain texture) with Reduce motion on, and ice never moves.
    const ripHash = async (floor, pin, reduce) => { await scene({ floor: [floor, floor], spec: {} }); await enter(); await detail('normal'); const out = await G(([pin, reduce]) => { const R = Gridwalk.Raycaster; R.setReduceMotion(reduce); R.pinRipple(pin); R.poke({ x: 3.5, y: 2.5, a: 0, pitch: -110, vx: 0, vy: 0 }); R.renderOnce(); const u = document.querySelector('#fpWrap canvas').toDataURL(); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 16777619); R.setReduceMotion(false); return h >>> 0; }, [pin, reduce]); await leave(); return out; };
    for (const f of ['water', 'shallows', 'swamp']) {
      const a = await ripHash(f, 0, false), b = await ripHash(f, 3, false), c = await ripHash(f, 3, true);
      check(f + ' ripples: frame 3 differs from frame 0', a !== b, [a, b]);
      check(f + ', Reduce motion: holds frame 0 whatever the clock says', a === c, [a, c]);
    }
    const i0 = await ripHash('ice', 0, false), i3 = await ripHash('ice', 3, false);
    check('ice does not ripple', i0 === i3, [i0, i3]);
    const frames = await G(() => { const R = Gridwalk.Raycaster; R.pinRipple(null); return typeof R.pinRipple; });
    check('pinRipple is a function', frames === 'function', frames);
  }
  // ---------- 7. standing on the swing side: opening a door toward the viewer fades the panel out instead of filling the view and then vanishing in one frame.
  {
    await scene({ spec: DOORS[0][1] }); await enter(); await detail('normal'); await freeze();
    const SIDE = { x: 3.45, y: 2.5, a: 0 };
    const count = () => G(() => { Gridwalk.Raycaster.renderOnce(); const c = document.querySelector('#fpWrap canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; const r = window.__rest; for (let i = 0; i < d.length; i += 4) if (d[i] !== r[i] || d[i + 1] !== r[i + 1] || d[i + 2] !== r[i + 2]) n++; return n; });
    await pose(SIDE); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); await pose(SIDE);
    await G(() => { Gridwalk.Raycaster.renderOnce(); const c = document.querySelector('#fpWrap canvas'); window.__rest = c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice(); });
    await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); // closed again
    await G(() => Gridwalk.Raycaster.interact()); // open once more, from the swing side
    const counts = []; for (let i = 0; i < 16; i++) { await pose(SIDE); counts.push(await count()); await page.clock.runFor(17); }
    let worst = 0; for (let i = 1; i < counts.length; i++) worst = Math.max(worst, (counts[i - 1] - counts[i]) / Math.max(1, counts[0]));
    check('opening toward the viewer: the panel fades, it does not vanish in one frame', counts[0] > 0 && counts[counts.length - 1] === 0 && worst < 0.5, { counts, worst });
    await page.clock.resume(); await leave();
  }
  // ---------- 8. two billboards on one square: a door open somewhere else (out of view) changes no pixel of a frame that has none of it in view.
  {
    const frames = async (spec) => { await scene({ spec, stack: true }); await enter(); await detail('normal'); await G(() => Gridwalk.Raycaster.setReduceMotion(true)); const out = []; for (let k = 0; k < 6; k++) { await pose({ x: 2.9, y: 2.5, a: Math.PI + (k - 3) * 0.013 }); out.push((await grab()).hash); } await G(() => Gridwalk.Raycaster.setReduceMotion(false)); await leave(); return out.join(); };
    const none = await frames({}), withDoor = await frames({ type: 'door', variant: 'wood', state: 'open' });
    check('two billboards on one square draw the same with an open door behind the viewer', none === withDoor, [none, withDoor]);
  }
  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed || errors.length ? 'FP-MOTION FAILED' : 'fp-motion ok');
  if (failed || errors.length) process.exit(1);
})();
