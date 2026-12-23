// Browser check of the first-person motion: doors that swing on a hinge and water that ripples (issue #48). Run `npm run build` first (npm run e2e does).
// Writes e2e/out/x-hinge-normal.png, x-hinge-high.png (a wood door, a double door and a barred door opened from the west and from the east, seen from where the opener
// stands, at 0, 25, 50, 75, 90 and 100 percent open) and x-ripple-normal.png, x-ripple-high.png (deep water and shallows at three moments, then the same with Reduce
// motion on). It checks that an open door changes neither movement, sight nor light and draws nothing, that a door opened with E ends exactly as one loaded open, that
// a leaf turns away from whoever opens or closes it on both kinds of edge, that it thins out at the end of opening instead of vanishing, that billboards sort against a
// turning leaf, that Reduce motion snaps a door open or shut and holds the ripple still, and that nothing logs an error. At High it also checks that far walls, floors, gates and a
// curtain's hem hold still in a slow walk, that a far wall keeps its bricks and never changes in one step as the player walks up to it, that neighbouring timber walls differ, and that water moves beneath flat objects (#180); x-strafe-high.png shows a slow strafe.
// Detail is pinned as AGENTS.md asks, the clock is paused (page.clock), and the ripple is held with Raycaster.pinRipple, so every picture is repeatable.
// Environment, for the before pictures taken from an older build: FP_MOTION_HTML (the editor file), FP_MOTION_PREFIX (output path prefix) and FP_MOTION_PICS_ONLY=1 (skip the checks).
// Set E2E_BROWSER to firefox or webkit to run it there (e2e/browser.cjs). For Chromium, set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
const PREFIX = process.env.FP_MOTION_PREFIX || 'e2e/out/x-', PICS_ONLY = process.env.FP_MOTION_PICS_ONLY === '1';
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.clock.install();
  await E2E.openEditor(page, { editor: process.env.FP_MOTION_HTML }); // the server serves the named build at / (the clock is installed first, as before)
  const G = (fn, a) => page.evaluate(fn, a);
  let failed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + 'fp-motion ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const save = (name, url) => fs.writeFileSync(PREFIX + name, Buffer.from(url.split(',')[1], 'base64'));
  await page.click('#new-create');

  // Two rooms side by side with a doorway between them, and a steady lantern in each (a torch's flicker would change frames with the clock).
  // axis 'w' (the default): a room 8 cells wide and 3 high, a wall across x = 4 with the doorway at (4, 2) on a west edge.
  // axis 'n': a room 3 wide and 8 high, a wall across y = 4 with the doorway at (2, 4) on a north edge.
  // spec is the edge in the doorway ({} leaves it empty). floor: [west half, east half] for the ripple pictures. objs: [type, x, y] objects to add. stack: two billboards on one square.
  const scene = (o) => G((o) => {
    const { Model, Editor } = Gridwalk, n = o.axis === 'n', map = Model.makeMap({ settingId: 'dungeon', width: n ? 5 : 9, height: n ? 9 : 5 }), L = map.levels[0];
    if (n) {
      for (let y = 0; y < 8; y++) for (let x = 1; x <= 3; x++) L.cells[y][x] = Model.makeCell('stone');
      for (let y = 0; y < 8; y++) { Model.setEdge(L, 1, y, 'w', { type: 'wall' }); Model.setEdge(L, 4, y, 'w', { type: 'wall' }); }
      for (let x = 1; x <= 3; x++) { Model.setEdge(L, x, 0, 'n', { type: 'wall' }); Model.setEdge(L, x, 8, 'n', { type: 'wall' }); }
      Model.setEdge(L, 1, 4, 'n', { type: 'wall' }); Model.setEdge(L, 3, 4, 'n', { type: 'wall' }); if (o.spec && o.spec.type) Model.setEdge(L, 2, 4, 'n', o.spec);
      L.objects.push(Model.makeObject('lantern', 1, 1, 0), Model.makeObject('lantern', 3, 6, 0));
    } else {
      for (let y = 1; y <= 3; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = Model.makeCell(o.floor ? (x < 4 ? o.floor[0] : o.floor[1]) : 'stone');
      for (let x = 0; x < 8; x++) { Model.setEdge(L, x, 1, 'n', { type: 'wall' }); Model.setEdge(L, x, 4, 'n', { type: 'wall' }); }
      for (let y = 1; y <= 3; y++) { Model.setEdge(L, 0, y, 'w', { type: 'wall' }); Model.setEdge(L, 8, y, 'w', { type: 'wall' }); }
      if (o.spec) { Model.setEdge(L, 4, 1, 'w', { type: 'wall' }); Model.setEdge(L, 4, 3, 'w', { type: 'wall' }); if (o.spec.type) Model.setEdge(L, 4, 2, 'w', o.spec); }
      L.objects.push(Model.makeObject('lantern', 2, 1, 0), Model.makeObject('lantern', 6, 3, 0));
      if (o.stack) L.objects.push(Model.makeObject('barrel', 1, 2, 0), Model.makeObject('crate', 1, 2, 0)); // two billboards on one square
      for (const [t, x, y] of o.objs || []) L.objects.push(Model.makeObject(t, x, y, 0));
    }
    L.lighting.ambient = 0.5;
    Editor.setMap(map); return null;
  }, o);
  const enter = async () => { await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const leave = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
  const detail = async (lvl) => { await G((l) => { Gridwalk.Raycaster.setDetail(l, { adapt: false, rows: l === 'normal' ? 380 : 720 }); if (Gridwalk.Raycaster.pinRipple) Gridwalk.Raycaster.pinRipple(0); }, lvl); await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const pose = (p) => G((p) => Gridwalk.Raycaster.poke(Object.assign({ vx: 0, vy: 0, pitch: 0 }, p)), p);
  // One frame as a data URL and a hash of it; the picture is drawn synchronously, so the frame loop cannot move anything in between.
  const grab = () => G(() => { Gridwalk.Raycaster.renderOnce(); const u = document.querySelector('#fpWrap canvas').toDataURL(); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 16777619); return { url: u, hash: h >>> 0 }; });
  // One frame from a pose, kept in the page by name (for the pixel comparisons below), with what the leaf pass drew: { hash, area, px, near, running }.
  const keep = (name, p) => G(([name, p]) => {
    const R = Gridwalk.Raycaster; R.poke(Object.assign({ vx: 0, vy: 0, pitch: 0 }, p)); const running = R.doorAnims().length > 0; R.renderOnce();
    const c = document.querySelector('#fpWrap canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; (window.__K = window.__K || {})[name] = d.slice();
    let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
    const lv = R.debug().leaves; return { hash: h >>> 0, area: c.width * c.height, px: lv.px, near: lv.near, running };
  }, [name, p]);
  let clockAt = Date.now();
  const freeze = () => page.clock.pauseAt(new Date((clockAt += 120000)));
  const sheet = (items, cols, cw) => G(async ([items, cols, cw]) => {
    const imgs = await Promise.all(items.map(([n, u]) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
    const ch = Math.round(cw * imgs[0].height / imgs[0].width), rows = Math.ceil(imgs.length / cols), cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = rows * (ch + 18);
    const c = cv.getContext('2d'); c.fillStyle = '#16181d'; c.fillRect(0, 0, cv.width, cv.height); c.font = '12px sans-serif'; c.fillStyle = '#fff'; c.imageSmoothingEnabled = false;
    imgs.forEach((im, i) => { const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + 18); c.drawImage(im, x, y + 18, cw, ch); c.fillText(items[i][0], x + 6, y + 13); });
    return cv.toDataURL();
  }, [items, cols, cw]);

  // ---------- 1. hinge pictures, taken from where the opener stands (1.1 cells from the doorway, looking at it at an angle), from the west and from the east.
  // Time 0, 82, 125, 168, 201 and 260 ms is 0, 25, 50, 75, 90 and 100 percent open (the swing is eased, so the percent is of the angle, not the time; at 100 the swing is over).
  const STEPS = [[0, 0], [82, 25], [43, 50], [43, 75], [33, 90], [59, 100]];
  const OPENERS = [['from the west', { x: 3.0, y: 2.0, a: 0.45 }], ['from the east', { x: 5.0, y: 2.0, a: Math.PI - 0.45 }]];
  const DOORS = [['wood door', { type: 'door', variant: 'wood', state: 'closed' }], ['double door', { type: 'door', variant: 'double', state: 'closed' }], ['barred door', { type: 'door', variant: 'barred', state: 'closed' }]];
  const shots = { normal: [], high: [] };
  for (const [name, spec] of DOORS) {
    await scene({ spec }); await enter();
    for (const lvl of ['normal', 'high']) {
      await detail(lvl); await freeze();
      for (const [on, op] of OPENERS) {
        await pose(op); await G(() => Gridwalk.Raycaster.interact());
        for (const [dt, pct] of STEPS) { await page.clock.runFor(dt); await pose(op); shots[lvl].push([name + ', opened ' + on + ', ' + pct + '%', (await grab()).url]); }
        await pose(op); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); // close it again for the next opener
      }
      await page.clock.resume();
    }
    await leave();
  }
  for (const lvl of ['normal', 'high']) save('hinge-' + lvl + '.png', await sheet(shots[lvl], 6, 288));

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
    const NEAR = { x: 3.2, y: 2.5, a: 0 }, VIEWS = [{ x: 1.5, y: 2.5, a: 0 }, { x: 2.2, y: 1.5, a: 0.5 }, { x: 6.5, y: 2.2, a: Math.PI + 0.2 }];
    // ---------- 3. an open door changes neither movement, sight nor light, and draws nothing: each open door against the same doorway left empty.
    const probe = () => G(() => {
      const { Raycaster, Model, Editor } = Gridwalk, L = Editor.state.map.levels[0], stand = [], light = [], rays = [];
      for (let y = 1.0; y <= 3.95; y += 0.1) for (let x = 2.0; x <= 6.95; x += 0.1) { stand.push(Raycaster.canStand(x, y) ? 1 : 0); light.push(+Raycaster.lightAt(x, y).toFixed(4)); }
      for (let a = -0.6; a <= 0.6; a += 0.05) rays.push(+Model.castRay(L, 2.5, 2.5, Math.cos(a), Math.sin(a), 30).toFixed(4));
      return { stand: stand.join(''), light: light.join(','), rays: rays.join(',') };
    });
    const views = async () => { const out = []; for (const v of VIEWS) { await pose(v); out.push((await grab()).hash); } return out.join(); };
    await scene({ spec: {} }); await enter(); await detail('normal'); const empty = await probe(), emptyViews = await views(); await leave();
    const loadedOpen = {};
    for (const [name, spec] of DOORS) {
      await scene({ spec: Object.assign({}, spec, { state: 'open' }) }); await enter(); await detail('normal');
      const open = await probe(); loadedOpen[name] = await views();
      await leave();
      check(name + ', open: movement, sight and light match an empty doorway', open.stand === empty.stand && open.light === empty.light && open.rays === empty.rays, { stand: open.stand === empty.stand, light: open.light === empty.light, rays: open.rays === empty.rays });
      check(name + ', open: nothing is drawn, the frames match an empty doorway', loadedOpen[name] === emptyViews, [loadedOpen[name], emptyViews]);
    }
    // ---------- 4. a door opened with E ends exactly as a door loaded open (and so as main draws an open door): same pixels from three views, once the swing is over.
    for (const [name, spec] of DOORS) {
      await scene({ spec }); await enter(); await detail('normal'); await freeze();
      await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(300);
      const left = await G(() => Gridwalk.Raycaster.doorAnims().length), after = await views();
      check(name + ', opened with E: once the swing is over, the frames equal the door loaded open', left === 0 && after === loadedOpen[name], { left, after, loaded: loadedOpen[name] });
      await page.clock.resume(); await leave();
    }
    await scene({ spec: DOORS[0][1] }); await enter(); await detail('normal');
    const closed = await probe();
    check('wood door, closed: it still blocks walking and sight', closed.stand !== empty.stand && Math.min(...closed.rays.split(',').map(Number).slice(10, 15)) < 3, null);
    // ---------- 5. the swing: the first frame is the closed door, the middle differs, the end is the open frame; closing comes back to the closed frame.
    await pose(VIEWS[0]); const closedFrame = await grab();
    await freeze();
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose(VIEWS[0]);
    const f0 = await grab(); await page.clock.runFor(125); const f50 = await grab(); await page.clock.runFor(200); const f100 = await grab();
    check('swing: closed frame, half-open frame and open frame all differ', new Set([closedFrame.hash, f50.hash, f100.hash]).size === 3, [closedFrame.hash, f50.hash, f100.hash]);
    check('swing: the first frame is the closed door', f0.hash === closedFrame.hash, [f0.hash, closedFrame.hash]);
    check('swing: the last frame is the open doorway', f100.hash === +loadedOpen['wood door'].split(',')[0], [f100.hash, loadedOpen['wood door']]);
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(400); await pose(VIEWS[0]);
    const back = await grab();
    check('swing: closing ends on the closed frame', back.hash === closedFrame.hash, [back.hash, closedFrame.hash]);
    await page.clock.resume(); await leave();
    // ---------- 6. the leaf turns away from whoever opens or closes it. A wood door on a west and on a north edge, opened from one side and closed from the other, at 0.4
    // and 0.7 cells, facing it. Every 10 ms through each swing: no leaf pixel is nearer than the door line (the leaf stays on the far side), the side the animation reports
    // is the far one, and the picture never jumps. While the leaf turns, its share of the view changes by less than JUMP between samples; where a swing ends, fewer than
    // JUMP of the pixels change by more than 24 levels in a channel (the wall pass takes over from an almost shut leaf, or an open leaf has thinned out to nothing).
    // The opening swing also has to thin out: the last frame with any leaf shows less than 3 percent of the view.
    const JUMP = 0.2, LINE = { w: [[4, 2], [4, 3]], n: [[2, 4], [3, 4]] };
    const at = { w: (s, d) => (s < 0 ? { x: 4 - d, y: 2.5, a: 0 } : { x: 4 + d, y: 2.5, a: Math.PI }), n: (s, d) => (s < 0 ? { x: 2.5, y: 4 - d, a: Math.PI / 2 } : { x: 2.5, y: 4 + d, a: -Math.PI / 2 }) };
    const sideName = (axis, s) => (axis === 'w' ? (s < 0 ? 'west' : 'east') : (s < 0 ? 'north' : 'south'));
    const bigChange = (a, b) => G(([a, b]) => { const A = window.__K[a], B = window.__K[b]; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 24) n++; return n / (A.length / 4); }, [a, b]);
    const swing = async (axis, p) => {
      const lineD = Math.min(...LINE[axis].map(([x, y]) => (x - p.x) * Math.cos(p.a) + (y - p.y) * Math.sin(p.a)));
      await pose(p); await G(() => Gridwalk.Raycaster.interact());
      const away = (await G(() => Gridwalk.Raycaster.doorAnims()))[0], s = [];
      for (let t = 0; t <= 270; t += 10) { s.push(await keep('s' + (t / 10), p)); await page.clock.runFor(10); }
      let near = Infinity, jump = 0;
      for (let i = 0; i < s.length; i++) {
        near = Math.min(near, s[i].near);
        if (i && s[i - 1].running && s[i].running) jump = Math.max(jump, Math.abs(s[i].px - s[i - 1].px) / s[i].area);
        if (i && s[i - 1].running && !s[i].running) jump = Math.max(jump, await bigChange('s' + (i - 1), 's' + i));
      }
      const lastLeaf = s.filter((f) => f.px > 0).pop();
      return { away: away ? away.away : null, near: +near.toFixed(4), lineD: +lineD.toFixed(4), jump: +jump.toFixed(4), first: s[0], end: s[s.length - 1], lastLeafShare: lastLeaf ? +(lastLeaf.px / lastLeaf.area).toFixed(4) : null };
    };
    let worstJump = 0;
    for (const axis of ['w', 'n']) {
      await scene({ axis, spec: DOORS[0][1] }); await enter(); await detail('normal');
      for (const d of [0.4, 0.7]) for (const s of [-1, 1]) {
        await freeze();
        const po = at[axis](s, d), pc = at[axis](-s, d), closedHere = await keep('closed', po);
        const o = await swing(axis, po), c = await swing(axis, pc), back = await keep('back', po);
        const tag = axis + ' edge, ' + d + ' cells: ';
        check(tag + 'opened from the ' + sideName(axis, s) + ', the leaf turns to the ' + sideName(axis, -s) + ' and never nearer than the door line', o.away === -s && o.near >= o.lineD - 1e-4, o);
        check(tag + 'closed from the ' + sideName(axis, -s) + ', the leaf turns to the ' + sideName(axis, s) + ' and never nearer than the door line', c.away === s && c.near >= c.lineD - 1e-4, c);
        check(tag + 'opening starts on the closed frame and ends with no leaf drawn', o.first.hash === closedHere.hash && o.end.px === 0 && !o.end.running, { first: o.first.hash, closed: closedHere.hash, end: o.end });
        check(tag + 'opening thins out: the last frame with a leaf shows under 3% of the view', o.lastLeafShare != null && o.lastLeafShare < 0.03, o.lastLeafShare);
        check(tag + 'closing starts with no leaf drawn and ends on the closed frame', c.first.px === 0 && back.hash === closedHere.hash, { first: c.first, back: back.hash, closed: closedHere.hash });
        check(tag + 'no jump between 10 ms samples over ' + JUMP * 100 + '% of the view', o.jump < JUMP && c.jump < JUMP, [o.jump, c.jump]);
        worstJump = Math.max(worstJump, o.jump, c.jump);
        await page.clock.resume();
      }
      await leave();
    }
    console.log('fp-motion largest jump between 10 ms samples: ' + (100 * worstJump).toFixed(1) + '% of the view');
    // ---------- 7. billboards sort against a turning leaf. Stopped 110 ms into opening (about 37 degrees), seen from 1.8 cells west of the doorway: a barrel between
    // the viewer and the door is drawn whole over the leaf; a barrel beyond the doorway is hidden where the wood leaf is, and shows through the barred door's gaps.
    {
      const V = { x: 2.2, y: 2.5, a: 0 };
      const shoot = async (spec, objs, tag) => {
        await scene({ spec, objs }); await enter(); await detail('normal'); await freeze();
        await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await page.clock.runFor(110); const mid = await keep(tag + 'mid', V);
        await page.clock.runFor(300); await keep(tag + 'open', V); await page.clock.resume(); await leave(); return mid;
      };
      // counts in the page: L, the leaf's pixels (mid against open, no barrel), and its outline (in each column, every row from the leaf's top pixel to its bottom one,
      // so a barred leaf's gaps are inside it); B, what the barrel changes mid-swing; Bo, what it changes once the door is open
      const sets = (a, b) => G(([a, b]) => {
        const K = window.__K, W = document.querySelector('#fpWrap canvas').width, diff = (x, y) => { const X = K[x], Y = K[y], m = new Uint8Array(X.length / 4); for (let i = 0; i < m.length; i++) m[i] = X[4 * i] !== Y[4 * i] || X[4 * i + 1] !== Y[4 * i + 1] || X[4 * i + 2] !== Y[4 * i + 2] ? 1 : 0; return m; };
        const L = diff(a + 'mid', a + 'open'), B = diff(b + 'mid', a + 'mid'), Bo = diff(b + 'open', a + 'open'), H = L.length / W, O = new Uint8Array(L.length);
        for (let x = 0; x < W; x++) { let y0 = -1, y1 = -1; for (let y = 0; y < H; y++) if (L[y * W + x]) { if (y0 < 0) y0 = y; y1 = y; } if (y0 >= 0) for (let y = y0; y <= y1; y++) O[y * W + x] = 1; }
        let l = 0, b1 = 0, bo = 0, bl = 0, bol = 0, both = 0, extra = 0;
        for (let i = 0; i < L.length; i++) { l += L[i]; b1 += B[i]; bo += Bo[i]; bl += B[i] & O[i]; bol += Bo[i] & O[i]; both += B[i] & Bo[i]; extra += B[i] & (1 - Bo[i]); }
        return { leaf: l, barrel: b1, barrelOpen: bo, barrelInLeaf: bl, barrelOpenInLeaf: bol, both, extra, area: L.length };
      }, [a, b]);
      for (const [name, spec] of [DOORS[0], DOORS[2]]) {
        const k = name.split(' ')[0];
        await shoot(spec, [], k); await shoot(spec, [['barrel', 5, 2]], k + 'far'); await shoot(spec, [['barrel', 3, 2]], k + 'near');
        const far = await sets(k, k + 'far'), near = await sets(k, k + 'near');
        if (name === 'wood door') check('wood door mid-swing: a barrel beyond the doorway is hidden where the leaf is', far.leaf > 0.02 * far.area && far.barrelOpenInLeaf > 0 && far.barrelInLeaf === 0, far);
        else check('barred door mid-swing: a barrel beyond the doorway shows through the gaps, and the bars hide part of it', far.barrelOpenInLeaf > 0 && far.barrelInLeaf > 0 && far.barrelInLeaf < far.barrelOpenInLeaf, far);
        check(name + ' mid-swing: a barrel in front of the leaf is drawn whole over it', near.barrelOpenInLeaf > 0 && near.extra === 0 && near.both >= 0.99 * near.barrelOpen, near);
      }
    }
    // ---------- 8. Reduce motion: no swing at all; E shows the open doorway at once, and E again the closed door, exactly as main does.
    await scene({ spec: DOORS[0][1] }); await enter(); await detail('normal');
    await G(() => Gridwalk.Raycaster.setReduceMotion(true)); await freeze();
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose(VIEWS[0]);
    const r0 = await grab(), anims = await G(() => Gridwalk.Raycaster.doorAnims());
    check('Reduce motion: no door animation runs', anims.length === 0, anims);
    check('Reduce motion: the open doorway shows at once', r0.hash === +loadedOpen['wood door'].split(',')[0], [r0.hash, loadedOpen['wood door']]);
    await pose(NEAR); await G(() => Gridwalk.Raycaster.interact()); await pose(VIEWS[0]);
    const r1 = await grab();
    check('Reduce motion: closing shows the closed door at once', r1.hash === closedFrame.hash, [r1.hash, closedFrame.hash]);
    await page.clock.resume(); await G(() => Gridwalk.Raycaster.setReduceMotion(false)); await leave();
    // ---------- 9. ripple: moves with motion on, holds frame 0 (the plain texture) with Reduce motion on, and ice never moves.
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
    // ---------- 10. two billboards on one square: an open door behind the viewer changes no pixel.
    const pair = async (spec) => { await scene({ spec, stack: true }); await enter(); await detail('normal'); await G(() => Gridwalk.Raycaster.setReduceMotion(true)); const out = []; for (let k = 0; k < 6; k++) { await pose({ x: 2.9, y: 2.5, a: Math.PI + (k - 3) * 0.013 }); out.push((await grab()).hash); } await G(() => Gridwalk.Raycaster.setReduceMotion(false)); await leave(); return out.join(); };
    const none = await pair({}), withDoor = await pair({ type: 'door', variant: 'wood', state: 'open' });
    check('two billboards on one square draw the same with an open door behind the viewer', none === withDoor, [none, withDoor]);
    // ---------- 11. High detail holds still (issue #180, shimmer and repeated marks). One hall, 16 by 14, with even light and little fog. The wall under test is the north wall,
    // or, with an edge given, a row of that door across the hall two squares south of it. The limits lie between what main drew before #180 and what it draws now.
    const hall = async (o) => {
      await G((o) => {
        const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: o.setting, width: 16, height: 14 }), L = map.levels[0];
        for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) { L.cells[y][x] = Model.makeCell(o.floor || 'stone'); if (o.flat) L.objects.push(Model.makeObject(o.flat, x, y, 0)); }
        for (let x = 0; x < 16; x++) { Model.setEdge(L, x, 0, 'n', { type: 'wall' }); if (o.edge) Model.setEdge(L, x, 2, 'n', o.edge); }
        L.lighting.ambient = 0.6; L.lighting.fogDensity = 0.02; Editor.setMap(map);
      }, o);
      await enter(); await detail(o.level || 'high');
    };
    // The mean change of brightness (of 255) from frame to frame, over 40 frames, of patches fixed on the wall, on the last two squares of floor before dist, or on the hem of a curtain. A patch weighs each
    // pixel by how much of it the patch covers, so a picture that only slides changes little. dist: [first, last] distance to the wall; step: pixels to the side each frame.
    const change = (o) => G((o) => {
      const R = Gridwalk.Raycaster; R.setReduceMotion(true); R.setDetail('high', { adapt: false, rows: o.rows });
      const g = document.querySelector('#fpWrap canvas').getContext('2d'), { W, H } = R.debug(), focal = (W / 2) / Math.tan(36 * Math.PI / 180), hz = Math.round(H / 2), N = 40, [d0, d1] = o.dist, wall = o.edge ? 2 : 0;
      let prev = null, sum = 0, n = 0;
      for (let f = 0; f <= N; f++) {
        const d = d0 + (d1 - d0) * f / N, px = 7.5 + f * (o.step || 0) * d0 / focal; R.poke({ x: px, y: wall + d, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); R.renderOnce();
        const p = g.getImageData(0, 0, W, H).data, cur = [];
        const box = (x0, x1, y0, y1) => { let t = 0, k = 0; for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) { const w = (Math.min(y + 1, y1) - Math.max(y, y0)) * (Math.min(x + 1, x1) - Math.max(x, x0)), i = (y * W + x) * 4; t += w * (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11); k += w; } cur.push(t / k); };
        const X = (wx, z) => W / 2 + (wx - px) * focal / z, top = hz - 0.58 * focal / d, tall = 1.5 * focal / d;
        if (o.part === 'floor') for (let j = 0; j < 16; j++) { const z = d0 - (j + 0.5) / 8; for (let i = 0; i < 24; i++) box(X(6 + i / 8, z), X(6 + (i + 1) / 8, z), hz + 0.92 * focal / (z + 1 / 16), hz + 0.92 * focal / (z - 1 / 16)); }
        else if (o.part === 'hem') box(W * 0.3, W * 0.7, top + 57 / 64 * tall, top + 62 / 64 * tall);
        else for (let j = 0; j < 8; j++) for (let i = 0; i < 24; i++) box(X(6 + i / 8, d), X(6 + (i + 1) / 8, d), top + j / 8 * tall, top + (j + 1) / 8 * tall);
        if (prev) cur.forEach((v, i) => { sum += Math.abs(v - prev[i]); n++; }); prev = cur;
      }
      R.setReduceMotion(false); return +(sum / n).toFixed(3);
    }, o);
    const door = (variant) => ({ type: 'door', state: 'closed', variant });
    for (const [name, o, limit] of [
      ['a forest wall 8 squares away, 220 rows', { setting: 'forest', rows: 220, dist: [8, 8], step: 0.25 }, 1.3],
      ['a dungeon wall 6 squares away, 220 rows', { setting: 'dungeon', rows: 220, dist: [6, 6], step: 0.25 }, 0.7],
      ['a stone floor 7 to 9 squares away, 460 rows', { setting: 'dungeon', rows: 460, dist: [9, 9], step: 0.25, part: 'floor' }, 0.77],
      ['a cave wall 7.5 squares away, 460 rows', { setting: 'cavern', rows: 460, dist: [7.5, 7.5], step: 0.25 }, 1],
      ['an archway 9.5 squares away, 460 rows', { setting: 'temple', edge: door('archway'), rows: 460, dist: [9.5, 9.5], step: 0.25 }, 1.33],
      ['a gate 4 squares away, 460 rows', { setting: 'dungeon', edge: door('portcullis'), rows: 460, dist: [4, 4], step: 0.25 }, 0.67],
      ['the hem of a curtain while walking up to it, 460 rows', { setting: 'dungeon', edge: door('curtain'), rows: 460, dist: [4.4, 4.2], part: 'hem' }, 0.16],
    ]) { await hall(o); const v = await change(o); console.log('fp-motion High, ' + name + ': ' + v + ' (limit ' + limit + ')'); check('High holds still: ' + name, v < limit, { change: v, limit }); await leave(); }
    // Far walls draw from smaller copies of their texture. Walk towards a brick wall, 0.01 of a square a frame, past every distance where the copies change: no single frame may change
    // the wall much, because all of a wall changes at once. And the bricks must stay about as crisp as at Normal: the mean difference between neighbouring pixels, High over Normal.
    const approach = (rows) => G((rows) => {
      const R = Gridwalk.Raycaster; R.setReduceMotion(true); R.setDetail('high', { adapt: false, rows });
      const g = document.querySelector('#fpWrap canvas').getContext('2d'), { W, H } = R.debug(), focal = (W / 2) / Math.tan(36 * Math.PI / 180), w = W / 2 | 0, y0 = Math.round(H / 2 - 0.5 * focal / 10), h = Math.round(1.3 * focal / 10);
      let prev = null, most = 0, at = 0;
      for (let k = 0; k <= 550; k++) {
        const d = 10 - k * 0.01; R.poke({ x: 7.53, y: d, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); R.renderOnce(); const p = g.getImageData(W / 4 | 0, y0, w, h).data;
        if (prev) { let t = 0; for (let i = 0; i < p.length; i += 4) t += Math.abs(p[i] - prev[i]) * 0.3 + Math.abs(p[i + 1] - prev[i + 1]) * 0.59 + Math.abs(p[i + 2] - prev[i + 2]) * 0.11; t /= p.length / 4; if (t > most) { most = t; at = d; } }
        prev = p;
      }
      R.setReduceMotion(false); return { most: +most.toFixed(2), at: +at.toFixed(2) };
    }, rows);
    const crisp = (level, rows, d) => G(([level, rows, d]) => {
      const R = Gridwalk.Raycaster; R.setReduceMotion(true); R.setDetail(level, { adapt: false, rows }); R.poke({ x: 7.53, y: d, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); R.renderOnce();
      const { W, H } = R.debug(), focal = (W / 2) / Math.tan(36 * Math.PI / 180), w = W / 2 | 0, h = Math.round(1.3 * focal / d), p = document.querySelector('#fpWrap canvas').getContext('2d').getImageData(W / 4 | 0, Math.round(H / 2 - 0.5 * focal / d), w, h).data;
      let t = 0, n = 0; for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = (y * w + x) * 4 + 1; t += Math.abs(p[i] - p[i + 4]) + Math.abs(p[i] - p[i + w * 4]); n++; }
      R.setReduceMotion(false); return t / n;
    }, [level, rows, d]);
    for (const [setting, rows, d, limit] of [['sewer', 460, 9, 2.5], ['city', 300, 7, 2.9]]) {
      await hall({ setting }); const a = await approach(rows), r = +(await crisp('high', rows, d) / await crisp('normal', rows, d)).toFixed(2); await leave();
      console.log('fp-motion High, ' + setting + ' wall, ' + rows + ' rows: largest change in one frame ' + a.most + ' at ' + a.at + ' squares (limit ' + limit + '); crispness ' + r + ' of Normal at ' + d + ' squares (limit 0.7)');
      check('High: no single frame changes a whole ' + setting + ' wall while walking up to it', a.most < limit, a); check('High: a far ' + setting + ' wall keeps its bricks', r > 0.7, r);
    }
    // Timber: five neighbouring wall squares, drawn at a whole number of pixels each so that equal squares give equal pixels. Every pair must differ at High and none at Normal.
    const pairs = async (level) => { await hall({ setting: 'town', level }); const out = await G(() => {
      const R = Gridwalk.Raycaster, g = document.querySelector('#fpWrap canvas').getContext('2d'), { W, H } = R.debug(), focal = (W / 2) / Math.tan(36 * Math.PI / 180), n = Math.floor(W / 6); R.setReduceMotion(true);
      R.poke({ x: 7 + 0.5 / n, y: focal / n, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); R.renderOnce(); const p = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), res = [], x0 = W / 2 - 2 * n;
      for (let c = 0; c < 4; c++) { let k = 0; for (let y = 0; y < Math.round(H / 2) + 0.9 * n; y++) for (let x = 2; x < n - 2; x++) if (p[y * W + x0 + c * n + x] !== p[y * W + x0 + (c + 1) * n + x]) k++; res.push(k); }
      R.setReduceMotion(false); return res; }); await leave(); return out; };
    const tH = await pairs('high'), tN = await pairs('normal');
    check('High: no two neighbouring timber walls show the same plaster crack', tH.every((k) => k > 20), tH);
    check('Normal: every timber wall square is the same picture, as before', tN.every((k) => k === 0), tN);
    // Water beneath flat objects: lily pads on every square, looking down. The water between them moves at High. It holds still with Reduce motion, and at Normal, as before.
    const wet = async (level) => { await hall({ setting: 'cavern', floor: 'water', flat: 'lily_pads', level }); const h = []; for (const [n, reduce] of [[0, false], [3, false], [3, true]]) { await G(([n, r]) => { Gridwalk.Raycaster.setReduceMotion(r); Gridwalk.Raycaster.pinRipple(n); }, [n, reduce]); await pose({ x: 8, y: 7, a: 0, pitch: -200 }); h.push((await grab()).hash); }
      // preparing the level again (as a door does) keeps the same pictures
      h.push(await G(() => { const R = Gridwalk.Raycaster; R.setReduceMotion(false); R.pinRipple(3); R.noteOp({ t: 'edge', L: R.debug().levelId }); R.reconcile(); return 0; })); await pose({ x: 8, y: 7, a: 0, pitch: -200 }); h[3] = (await grab()).hash; await G(() => Gridwalk.Raycaster.pinRipple(0)); await leave(); return h; };
    const wH = await wet('high'), wN = await wet('normal');
    check('High: water moves beneath flat objects', wH[0] !== wH[1], wH);
    check('High: it holds still there with Reduce motion on', wH[0] === wH[2], wH);
    check('High: it is the same after the level is prepared again', wH[1] === wH[3], wH);
    check('Normal: water beneath flat objects holds still, as before', wN[0] === wN[1], wN);
    // The strafe to look at: a forest wall at 220 rows, six steps of a quarter pixel.
    await hall({ setting: 'forest' }); await G(() => Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 220 })); const st = [];
    for (let i = 0; i < 6; i++) { await pose({ x: 7.5 + i * 0.0085, y: 8, a: -Math.PI / 2 }); st.push(['step ' + (i + 1), (await grab()).url]); }
    save('strafe-high.png', await sheet(st, 3, 460)); await leave();
  }
  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed || errors.length ? 'FP-MOTION FAILED' : 'fp-motion ok');
  if (failed || errors.length) process.exit(1);
})();
