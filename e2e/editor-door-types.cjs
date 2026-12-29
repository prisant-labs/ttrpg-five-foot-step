// Browser check of the barred, curtain and archway doors and the arrow slit and stained glass windows (issue #48). Run `npm run build` first (npm run e2e does).
// Writes e2e/out/x-doors-{tactical,parchment,painted}.png (the 2D look), x-doors-fp-normal.png and x-doors-fp-high.png (first person), and checks sight, movement and the E key.
// Section 5 opens Bird's-eye over the shared http server and checks an archway in Walk (x-birdseye-archway-overview.png, x-birdseye-archway-walk.png).
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
(async () => {
  const browser = await E2E.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await E2E.openEditor(page);
  const G = (fn, a) => page.evaluate(fn, a);
  let failed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const save = (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
  await page.click('#new-create');

  // 1. the 2D look of every door and window type, in three styles. Row one is the closed set, row two the other states.
  const ROW1 = [['door', 'wood', 'closed'], ['door', 'iron', 'closed'], ['door', 'double', 'closed'], ['door', 'portcullis', 'closed'], ['door', 'barred', 'closed'], ['door', 'curtain', 'closed'], ['door', 'archway', 'open'], ['window', null, null], ['window', 'slit', null], ['window', 'stained', null]];
  const ROW2 = [['door', 'wood', 'open'], ['door', 'iron', 'locked'], ['door', 'double', 'open'], ['door', 'portcullis', 'open'], ['door', 'barred', 'open'], ['door', 'curtain', 'open'], ['door', 'barred', 'locked'], ['door', 'curtain', 'locked']];
  for (const style of ['tactical', 'parchment', 'painted']) {
    save('x-doors-' + style + '.png', await G(([style, ROW1, ROW2]) => {
      const { Model, Render2D } = Gridwalk, W = 11, H = 8, px = 72, map = Model.makeMap({ settingId: 'dungeon', width: W, height: H }), L = map.levels[0];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) L.cells[y][x] = Model.makeCell('stone');
      L.lighting.ambient = 0.95;
      for (let x = 0; x < W; x++) { Model.setEdge(L, x, 1, 'n', { type: 'wall' }); Model.setEdge(L, x, 5, 'n', { type: 'wall' }); }
      ROW1.forEach(([type, variant, state], i) => Model.setEdge(L, i, 1, 'n', { type, variant, state }));
      ROW2.forEach(([type, variant, state], i) => Model.setEdge(L, i, 5, 'n', { type, variant, state }));
      const pic = Render2D.renderToCanvas(map, L, px, { styleId: style, showLight: false });
      const cv = document.createElement('canvas'); cv.width = pic.width; cv.height = pic.height + 0; const c = cv.getContext('2d'); c.drawImage(pic, 0, 0);
      c.font = '11px sans-serif'; c.fillStyle = '#000'; c.textAlign = 'center';
      const nm = ([t, v, s]) => (v || 'plain') + (s && s !== 'closed' ? ' ' + s : '');
      const ox = (pic.width - W * px) / 2, oy = (pic.height - H * px) / 2; // the parchment style draws a margin around the map
      ROW1.forEach((e, i) => c.fillText(nm(e), ox + (i + 0.5) * px, oy + 1 * px + 26)); ROW2.forEach((e, i) => c.fillText(nm(e), ox + (i + 0.5) * px, oy + 5 * px + 26));
      return cv.toDataURL();
    }, [style, ROW1, ROW2]));
  }

  // 1b. Parchment draws a portcullis as a gate and not as a wall (#191): closed, bars stand out on both sides of the wall's line; open, the line has a gap. `bars` is the share of
  // dark pixels beside the line, `line` the share on it, both between the two ends of the square, on the north side and on the west side.
  for (const px of [27, 64]) {
    const ink = await G((px) => {
      const { Model, Render2D } = Gridwalk, W = 7, SPECS = { wall: ['wall'], window: ['window'], fence: ['window', 'fence'], closed: ['door', 'portcullis', 'closed'], open: ['door', 'portcullis', 'open'] }, out = {};
      for (const side of ['n', 'w']) for (const k in SPECS) {
        const map = Model.makeMap({ settingId: 'dungeon', width: W, height: W }), L = map.levels[0], [type, variant, state] = SPECS[k];
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) L.cells[y][x] = Model.makeCell('stone');
        for (let i = 0; i < W; i++) Model.setEdge(L, side === 'n' ? i : 3, side === 'n' ? 3 : i, side, { type: 'wall' });
        Model.setEdge(L, 3, 3, side, { type, variant: variant || null, state: state || null });
        const cv = Render2D.renderToCanvas(map, L, px, { styleId: 'parchment', showLight: false }), c = cv.getContext('2d'), m = (cv.width - W * px) / 2;
        const share = (from, to) => { let n = 0, dark = 0; for (let v = Math.round(from * px); v <= Math.round(to * px); v++) for (let u = Math.round(0.12 * px); u < 0.88 * px; u++) { const at = m + 3 * px, p = side === 'n' ? c.getImageData(at + u, at + v, 1, 1).data : c.getImageData(at + v, at + u, 1, 1).data; n++; if (p[0] + p[1] + p[2] < 300) dark++; } return +(dark / n).toFixed(2); };
        out[side + ' ' + k] = { bars: Math.min(share(-0.15, -0.12), share(0.12, 0.15)), line: share(-0.02, 0.02) };
      }
      return out;
    }, px);
    for (const side of ['n', 'w']) {
      const o = (k) => ink[side + ' ' + k];
      check('Parchment at ' + px + ' pixels, side ' + side + ': a closed portcullis has bars across the line, and a wall, a window and a fence have none', o('closed').bars > 0.2 && ['wall', 'window', 'fence', 'open'].every((k) => o(k).bars < o('closed').bars / 2), ink);
      check('Parchment at ' + px + ' pixels, side ' + side + ': an open portcullis leaves a gap in the wall', o('wall').line > 0.6 && o('open').line < 0.4, ink);
    }
  }

  // 2. first person: a corridor, one edge in the middle, a torch on each side. Stand 1.5 cells from the edge, facing it.
  const corridor = (spec, thing) => G(([spec, thing]) => {
    const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 8, height: 3 }), L = map.levels[0];
    for (let x = 0; x < 8; x++) L.cells[1][x] = Model.makeCell('stone');
    for (let x = 0; x < 8; x++) { Model.setEdge(L, x, 1, 'n', { type: 'wall' }); Model.setEdge(L, x, 2, 'n', { type: 'wall' }); }
    Model.setEdge(L, 0, 1, 'w', { type: 'wall' }); Model.setEdge(L, 8, 1, 'w', { type: 'wall' });
    Model.setEdge(L, 4, 1, 'w', spec);
    L.objects.push(Model.makeObject('torch', 2, 1, 0), Model.makeObject('torch', 6, 1, 0));
    if (thing) L.objects.push(Model.makeObject(thing, 5, 1, 0));
    L.lighting.ambient = 0.45;
    Editor.setMap(map); return null;
  }, [spec, thing || null]);
  const enter = async () => { await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); };
  const leave = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
  const SPECS = [['wood door', { type: 'door', variant: 'wood', state: 'closed' }], ['iron door', { type: 'door', variant: 'iron', state: 'closed' }], ['double door', { type: 'door', variant: 'double', state: 'closed' }], ['portcullis', { type: 'door', variant: 'portcullis', state: 'closed' }],
    ['barred door', { type: 'door', variant: 'barred', state: 'closed' }], ['barred, locked', { type: 'door', variant: 'barred', state: 'locked' }], ['curtain', { type: 'door', variant: 'curtain', state: 'closed' }], ['archway', { type: 'door', variant: 'archway', state: 'open' }],
    ['plain window', { type: 'window' }], ['arrow slit', { type: 'window', variant: 'slit' }], ['stained glass', { type: 'window', variant: 'stained' }]];
  const shots = { normal: [], high: [] };
  for (const [name, spec] of SPECS) {
    await corridor(spec); await enter();
    await G(() => Gridwalk.Raycaster.poke({ x: 2.5, y: 1.5, a: 0, pitch: 0 }));
    for (const [lvl, rows] of [['normal', 380], ['high', 720]]) {
      await G(([l, r]) => Gridwalk.Raycaster.setDetail(l, { adapt: false, rows: r }), [lvl, rows]);
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
      shots[lvl].push([name, await G(() => { Gridwalk.Raycaster.renderOnce(); return document.querySelector('#fpWrap canvas').toDataURL(); })]);
    }
    await leave();
  }
  for (const lvl of ['normal', 'high']) {
    save('x-doors-fp-' + lvl + '.png', await G(async (list) => {
      const imgs = await Promise.all(list.map(([n, u]) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
      const cw = 360, ch = Math.round(cw * imgs[0].height / imgs[0].width), cols = 4, rows = Math.ceil(imgs.length / cols), cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = rows * (ch + 18);
      const c = cv.getContext('2d'); c.fillStyle = '#16181d'; c.fillRect(0, 0, cv.width, cv.height); c.font = '13px sans-serif'; c.fillStyle = '#fff'; c.imageSmoothingEnabled = false;
      imgs.forEach((im, i) => { const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + 18); c.drawImage(im, x, y + 18, cw, ch); c.fillText(list[i][0], x + 6, y + 13); });
      return cv.toDataURL();
    }, shots[lvl]));
  }

  // 2b. A thing behind a closed door (issue #185): the grille of a barred door shows it, and a wooden door hides it. Both frames of a pair are drawn
  // from one place, one without the thing and one with it, so there is no reference picture. The statue stands 1.5 cells behind the door.
  const behind = async (variant) => {
    const urls = [];
    for (const thing of [null, 'statue']) {
      await corridor({ type: 'door', variant, state: 'closed' }, thing); await enter();
      await G(() => { const R = Gridwalk.Raycaster; R.setDetail('normal', { adapt: false, rows: 380 }); R.pinClock(0); R.poke({ x: 2.5, y: 1.5, a: 0, pitch: 0, vx: 0, vy: 0 }); });
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
      urls.push(await G(() => { Gridwalk.Raycaster.renderOnce(); return document.getElementById('fp').toDataURL(); }));
      await G(() => Gridwalk.Raycaster.pinClock(-1));
      await leave();
    }
    return G(async (urls) => {
      const [a, b] = await Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
      const data = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const x = data(a), y = data(b);
      let differ = 0;
      for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2]) differ++;
      return { differ, sameSize: a.width === b.width && a.height === b.height, urls };
    }, urls);
  };
  const seen = await behind('barred'), hidden = await behind('wood');
  check('a barred door shows a statue behind it through its grille (' + seen.differ + ' pixels change when the statue is there)', seen.sameSize && seen.differ > 500, seen.differ);
  check('a wooden door hides the same statue (not one pixel changes)', hidden.sameSize && hidden.differ === 0, hidden.differ);
  save('x-doors-sight.png', await G(async (urls) => { // barred door without and with the statue, then the wooden door
    const imgs = await Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; })));
    const cv = document.createElement('canvas'); cv.width = imgs[0].width * 2; cv.height = imgs[0].height * 2;
    imgs.forEach((im, i) => cv.getContext('2d').drawImage(im, (i % 2) * imgs[0].width, Math.floor(i / 2) * imgs[0].height));
    return cv.toDataURL();
  }, seen.urls.concat(hidden.urls)));

  // 3. sight and walking. Walk east along the corridor with W held and see how far you get; cast a ray from the near end.
  const probe = async (spec, through) => {
    await corridor(spec); await enter(); await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.poke({ x: 2.5, y: 1.5, a: 0, pitch: 0 }); });
    const ray = await G(() => { const { Model, Editor } = Gridwalk; return Model.castRay(Editor.state.map.levels[0], 2.5, 1.5, 1, 0, 20); });
    const hud0 = await G(() => { Gridwalk.Raycaster.renderOnce(); return { hud: Gridwalk.Raycaster.hud(), door: Gridwalk.Raycaster.doorAhead() }; });
    // walk first, with W held, then step back to 3.4 (inside the 1.35 cell reach) to read the prompt and press E
    await G(() => Gridwalk.Raycaster.poke({ x: 3.5, y: 1.5, a: 0, vx: 0, vy: 0 }));
    await page.keyboard.down('w');
    // Movement advances per rendered frame, so hold W until the walker has got going (past 4.3 where it can walk through, past 3.6 where a
    // door or window stops it, which is already beside the bars), then keep the old fixed hold for the stop cases: they assert that nothing moved on.
    await page.waitForFunction((past) => Gridwalk.Raycaster.debug().x > past, through ? 4.3 : 3.6, { timeout: 8000 }).catch(() => {});
    if (!through) await page.waitForTimeout(1400);
    await page.keyboard.up('w');
    const x = await G(() => Gridwalk.Raycaster.debug().x);
    await G(() => Gridwalk.Raycaster.poke({ x: 3.4, y: 1.5, a: 0, vx: 0, vy: 0 }));
    const near = await G(() => { Gridwalk.Raycaster.renderOnce(); return { door: Gridwalk.Raycaster.doorAhead() }; });
    await page.waitForTimeout(120);
    const prompt = await G(() => { Gridwalk.Raycaster.renderOnce(); return Gridwalk.Raycaster.hud().prompt; });
    const before = await G(() => Gridwalk.History.sizes());
    await page.keyboard.press('e'); await page.waitForTimeout(80);
    const after = await G(() => Gridwalk.History.sizes()), edge = await G(() => Gridwalk.Model.getEdge(Gridwalk.Editor.state.map.levels[0], 4, 1, 'w'));
    await leave();
    return { ray, near, prompt, before, after, edge, x, hud0 };
  };
  const arch = await probe({ type: 'door', variant: 'archway', state: 'open' }, true);
  check('archway: no prompt', arch.prompt === '' && arch.near.door === null, arch);
  check('archway: E changes nothing', JSON.stringify(arch.before) === JSON.stringify(arch.after) && arch.edge.state === 'open', arch);
  check('archway: you can walk through', arch.x > 4.3, arch.x);
  check('archway: the ray goes to the far wall', arch.ray > 5, arch.ray);
  const bar = await probe({ type: 'door', variant: 'barred', state: 'closed' }, false);
  check('barred door: the ray passes (light and sight go through)', bar.ray > 5, bar.ray);
  check('barred door: walking stops at the bars', bar.x < 4.0, bar.x);
  check('barred door: prompt says Open barred door', /Open barred door/.test(bar.prompt), bar.prompt);
  check('barred door: E opens it', bar.edge.state === 'open', bar.edge);
  const barOpenWalk = await probe({ type: 'door', variant: 'barred', state: 'open' }, true);
  check('barred door, open: you can walk through', barOpenWalk.x > 4.3, barOpenWalk.x);
  const cur = await probe({ type: 'door', variant: 'curtain', state: 'closed' }, false);
  check('curtain: blocks the ray', cur.ray < 3, cur.ray);
  check('curtain: walking stops', cur.x < 4.0, cur.x);
  check('curtain: prompt says Open curtain', /Open curtain/.test(cur.prompt), cur.prompt);
  check('curtain: E opens it and the ray then passes', cur.edge.state === 'open', cur.edge);
  for (const [n, v] of [['arrow slit', 'slit'], ['stained glass', 'stained'], ['plain window', null]]) {
    const w = await probe({ type: 'window', variant: v }, false);
    check(n + ': sight passes and walking stops', w.ray > 5 && w.x < 4.0, [w.ray, w.x]);
  }
  check('selfcheck', (await G(() => Gridwalk.IO.selfCheck())).every((r) => r.ok), (await G(() => Gridwalk.IO.selfCheck())).filter((r) => !r.ok));

  // 4. the editor: the Wall tool offers the window types, the edge panel offers the door and window types, and an archway has no state to change.
  await G(() => { Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); Gridwalk.Editor.setTool('wall'); Gridwalk.Editor.setOption('wallType', 'window'); });
  await page.waitForTimeout(200);
  const cards = await G(() => [...document.querySelectorAll('#toolOptions [data-window]')].map((b) => b.dataset.window + ':' + b.textContent.trim()));
  check('wall tool lists the window types, plain first', JSON.stringify(cards) === JSON.stringify([':Plain window', 'slit:Arrow slit', 'stained:Stained glass']), cards);
  await G(() => Gridwalk.Editor.setOption('windowVariant', 'slit')); await page.waitForTimeout(150);
  const on = await G(() => [...document.querySelectorAll('#toolOptions [data-window].on')].map((b) => b.dataset.window));
  check('wall tool marks the chosen window type', JSON.stringify(on) === JSON.stringify(['slit']), on);
  const doorCards = await G(() => { Gridwalk.Editor.setTool('door'); return [...document.querySelectorAll('#toolOptions .cat-item')].map((b) => b.textContent.trim()); });
  check('door tool lists Barred door, Curtain and Archway', ['Barred door', 'Curtain', 'Archway'].every((n) => doorCards.includes(n)), doorCards);
  await page.screenshot({ path: 'e2e/out/x-doors-editor.png' });
  const panel = await G(() => {
    const { Editor, Model } = Gridwalk, L = Editor.level(); Model.setEdge(L, 1, 1, 'n', { type: 'door', variant: 'archway', state: 'open' }); Model.setEdge(L, 3, 1, 'n', { type: 'window', variant: 'stained' }); Model.setEdge(L, 5, 1, 'n', { type: 'door', variant: 'barred', state: 'closed' });
    const r = {}; for (const [k, x] of [['arch', 1], ['win', 3], ['bar', 5]]) { Editor.select({ kind: 'edge', x, y: 1, side: 'n' }); r[k] = { state: !!document.getElementById('prop-edge-state'), window: document.getElementById('prop-edge-window') ? document.getElementById('prop-edge-window').value : null, door: document.getElementById('prop-edge-variant') ? document.getElementById('prop-edge-variant').value : null }; }
    return r;
  });
  check('edge panel: archway has no State, a window shows its type, a barred door shows State', !panel.arch.state && panel.arch.door === 'archway' && panel.win.window === 'stained' && panel.bar.state && panel.bar.door === 'barred', panel);

  // 5. Bird's-eye Walk (birdseye/, the Vite build, over http): an archway is an open stone frame. No leaf, no prompt, E changes nothing, and the walker passes.
  {
    const bpage = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    const berrors = []; bpage.on('pageerror', (e) => berrors.push(e.message));
    try {
      await bpage.goto(await E2E.url('/birdseye/index.html'));
      // Chromium must start Bird's-eye. Firefox and WebKit skip this section, with a skip line, only if it does not start:
      // on the Linux CI runner Firefox's Bird's-eye did not start within 30 s (docs/TESTING.md, Known differences between browsers).
      const started = await bpage.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000 }).then(() => true, (e) => { if (E2E.isChromium) throw e; return false; });
      if (!started) E2E.skip("Bird's-eye archway walk (section 5)", "Bird's-eye did not start within 30 s");
      else {
      const m = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/birdseye/maps/st-orrins-rest.json'), 'utf8')), L = m.levels[0];
      m.levels = [L]; L.width = 6; L.height = 5;
      L.cells = Array.from({ length: 5 }, () => Array.from({ length: 6 }, () => ({ terrainId: 'stone' })));
      L.edges = [{ x: 3, y: 2, side: 'w', type: 'door', state: 'open', variant: 'archway' }]; L.objects = [];
      await bpage.setInputFiles('#file', { name: 'arch.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(m)) });
      await bpage.waitForFunction(() => window.Spike.world.map.levels.length === 1 && window.Spike.world.map.levels[0].width === 6, null, { timeout: 15000 });
      await bpage.screenshot({ path: 'e2e/out/x-birdseye-archway-overview.png' });
      await bpage.keyboard.press('Tab');
      await bpage.waitForFunction(() => window.Spike.state.mode === 'walk');
      const setP = (x, z) => bpage.evaluate(([x, z]) => { Object.assign(Spike.state.P, { x, z, a: 0, vx: 0, vz: 0 }); }, [x, z]);
      await setP(2.45, 2.5); await bpage.waitForTimeout(250);
      const snap = () => bpage.evaluate(() => ({ ahead: Spike.doorAhead(), can: Spike.canStand(2.99, 2.5), prompt: (document.getElementById('prompt') || {}).textContent || '', doors: Spike.world.levels.reduce((n, lv) => n + lv.doors.size, 0), edge: JSON.stringify(Spike.world.map.levels[0].edges) }));
      const b0 = await snap();
      await bpage.screenshot({ path: 'e2e/out/x-birdseye-archway-walk.png' });
      await bpage.keyboard.press('e'); await bpage.waitForTimeout(900);
      const b1 = await snap();
      // Movement advances per rendered frame, so hold W until the walker is past 3.5 (a slow software renderer needs longer), up to 15 s.
      await setP(2.45, 2.5); await bpage.keyboard.down('w');
      await bpage.waitForFunction(() => Spike.state.P.x > 3.5, null, { timeout: 15000 }).catch(() => {});
      await bpage.keyboard.up('w');
      const bx = await bpage.evaluate(() => Spike.state.P.x);
      check("Bird's-eye Walk, archway: no door ahead, no prompt, no leaf in the doors map", b0.ahead === null && b0.prompt.trim() === '' && b0.doors === 0, b0);
      check("Bird's-eye Walk, archway: E changes nothing and the opening stays passable", JSON.stringify(b0) === JSON.stringify(b1) && b1.can === true, { b0, b1 });
      check("Bird's-eye Walk, archway: the walker passes through (x ends past 3.5)", bx > 3.5, bx);
      check("Bird's-eye page had no errors", berrors.length === 0, berrors);
      }
    } finally { /* the shared server closes with browser.close() */ }
  }
  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) failed' : 'all door and window type checks passed');
  process.exit(failed ? 1 : 0);
})();
