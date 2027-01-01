// Browser check of creature tokens in the phase 1 editor (#37): the map token (rotation, rings, badge), numbering, the Side select, the Player copy,
// the painters, the first-person sprite (edges, width, lift, the ceiling fit), Raycaster.drawSprite and the creatures field of the 3D handoff.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/, exits non-zero on any failure.
// Chromium runs it on a software canvas (--disable-gpu --disable-accelerated-2d-canvas), as e2e/editor-kit-cache.cjs: a GPU canvas may draw the same
// shape differently from one draw to the next, which would fake a cache or rotation problem.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
const save = (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
(async () => {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(page); await page.click('#new-create');
    return page;
  };
  const page = await open();
  const G = (fn, a) => page.evaluate(fn, a);

  // ---- 1. Every creature row: a real shape and feature, draws without throwing (the in-app self-check, and the same assertions here)
  const rows = await G(() => {
    const { Model, Render2D, Raycaster } = Gridwalk, K = Render2D.kit, bad = [], list = Model.CATALOG.filter((e) => e.creature), before = K.figFails();
    for (const e of list) {
      const { shape, feat } = e.creature;
      if (!K.FIGS[shape]) { bad.push(e.typeId + ': no shape ' + shape); continue; }
      if (feat && !(K.FEATS[shape] && K.FEATS[shape][feat])) { bad.push(e.typeId + ': no feature ' + feat); continue; }
      try {
        for (const px of [48, 96]) { const cv = document.createElement('canvas'); cv.width = cv.height = px; const c = cv.getContext('2d'); c.scale(px / e.footprint[0], px / e.footprint[0]); K.figure(c, e.creature, e.footprint[0], e.footprint[0]); Render2D.ICONS[e.icon2d](c, e.footprint[0], e.footprint[0]); }
        Raycaster.spriteCanvas(e.typeId, 64); Raycaster.spriteCanvas(e.typeId, 128);
      } catch (x) { bad.push(e.typeId + ': ' + x.message); }
    }
    // every shape's every feature is some row's, so the loop above draws it; every shape a row names has a crop [k, cx, cy]
    const used = new Set(list.map((e) => e.creature.shape + '.' + e.creature.feat)), shapes = [...new Set(list.map((e) => e.creature.shape))], unused = [], noCrop = [];
    for (const s of Object.keys(K.FEATS)) for (const f of Object.keys(K.FEATS[s])) if (!used.has(s + '.' + f)) unused.push(s + '.' + f);
    for (const s of shapes) { const c = K.FIGS[s] && K.FIGS[s].crop; if (!(Array.isArray(c) && c.length === 3 && c.every(Number.isFinite) && c[0] > 0)) noCrop.push(s); }
    return { n: list.length, bad, caught: K.figFails() - before, self: Gridwalk.IO.selfCheck().filter((r) => !r.ok).map((r) => r.name + ': ' + r.detail), shapes, feats: used.size, unused, noCrop };
  });
  check('all ' + rows.n + ' creature rows name a real shape and feature, and draw as token and as sprite without throwing', rows.n > 0 && rows.bad.length === 0 && rows.caught === 0, rows);
  check('every feature of every shape is drawn by at least one row, and every shape has a crop (' + rows.shapes.join(', ') + ')', rows.unused.length === 0 && rows.noCrop.length === 0, { unused: rows.unused, noCrop: rows.noCrop });
  check('the in-app self-check has no failures', rows.self.length === 0, rows.self);
  const guard = await G(() => { // a figure that throws draws nothing, is counted, and the map still draws; the self-check then fails
    const { Model, Render2D } = Gridwalk, K = Render2D.kit, saved = K.FEATS.humanoid.ears, before = K.figFails(), err = console.error; let logged = 0; console.error = () => { logged++; };
    K.FEATS.humanoid.ears = () => { throw new Error('boom'); }; K.cache.clear();
    let mapOk = false, selfBad = [];
    try {
      const map = Model.makeMap({ settingId: 'dungeon', width: 6, height: 6 }), L = map.levels[0]; for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = Model.makeCell('stone'); L.objects.push(Model.makeObject('goblin', 1, 1), Model.makeObject('ogre', 3, 3));
      Render2D.renderToCanvas(map, L, 40, { styleId: 'tactical', showLight: false }); mapOk = true;
      selfBad = Gridwalk.IO.selfCheck().filter((r) => !r.ok).map((r) => r.name);
    } finally { K.FEATS.humanoid.ears = saved; console.error = err; }
    return { mapOk, added: K.figFails() - before, logged, selfBad };
  });
  check('a figure that throws leaves the map drawing, is counted and logged once per type, and fails the self-check', guard.mapOk && guard.added >= 1 && guard.logged >= 1 && guard.selfBad.some((n) => /creature/i.test(n)), guard);
  const retry = await G(() => { // a figure that throws once is drawn again by the next redraw, and the cache keeps what it held (issue 183)
    const { Model, Render2D } = Gridwalk, K = Render2D.kit, saved = K.FEATS.humanoid.ears, err = console.error;
    const map = Model.makeMap({ settingId: 'dungeon', width: 6, height: 6 }), L = map.levels[0]; for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = Model.makeCell('stone');
    L.objects.push(Model.makeObject('goblin', 1, 1), Model.makeObject('chest', 3, 3));
    const draw = () => Array.from(Render2D.renderToCanvas(map, L, 47, { styleId: 'tactical', showLight: false, labels: false }).getContext('2d').getImageData(0, 0, 282, 282).data);
    const differ = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
    K.cache.off(true); const healthy = draw(); K.cache.off(false); // drawn with no copy read or kept
    const before = K.cache.stats().entries;
    let thrown = 0; console.error = () => {};
    K.FEATS.humanoid.ears = (P, d, front) => { if (!thrown++) throw new Error('once'); return saved(P, d, front); };
    let first, second;
    try { first = draw(); second = draw(); } finally { K.FEATS.humanoid.ears = saved; console.error = err; }
    return { thrown: thrown > 0, first: differ(first, healthy), second: differ(second, healthy), before, after: K.cache.stats().entries };
  });
  check('a figure that fails once is drawn whole by the next redraw, with the other copies kept in the cache', retry.thrown && retry.first > 0 && retry.second === 0 && retry.before > 0 && retry.after >= retry.before + 2, retry);
  // The editor draws the map through the picture of the level it keeps (createCache().present), which an idle frame or a pan only copies. A figure that failed must come back there too,
  // whole, with no edit; an edit whose repaint edge cuts the token must not leave half of it; and a painter that always fails must not have the whole level drawn on every frame.
  const keptPic = await G(() => {
    const { Model, Render2D } = Gridwalk, K = Render2D.kit, fig = K.FIGS.humanoid, err = console.error, out = [], W = 1320, H = 420;
    for (const [px, dpr, mode] of [[32, 1, 'level'], [128, 1, 'view']]) for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) { // 40 squares at 128 px pass the kept picture's 3,072 px, so only the view is kept
      const map = Model.makeMap({ settingId: 'dungeon', width: 40, height: 12 }), L = map.levels[0]; for (let y = 0; y < 12; y++) for (let x = 0; x < 40; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject('hill_giant', 4, 0); o.w = o.h = 3; L.objects.push(o);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
      const scene = (dx) => ({ map, level: L, pxPerCell: px, originX: dx, originY: 0, dpr, styleId, showGrid: true, showLight: false, below: null, overlay: {} });
      const token = (dx) => c.getImageData(4 * px + dx, 0, 3 * px, 3 * px).data; // the token's box
      const wrong = (a, b) => { let left = 0, right = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) { if ((i / 4) % (3 * px) < 1.5 * px) left++; else right++; } return [left, right]; };
      Render2D.createCache().present(c, W, H, scene(0), 'all', false); const good = token(0);
      let calls = 0, fails = 0; // the painter throws while fails is over 0
      K.FIGS.humanoid = Object.assign((P, cr) => { calls++; if (fails > 0) { fails--; throw new Error('test'); } fig(P, cr); }, { crop: fig.crop }); console.error = () => {};
      try {
        const run = (n, steps) => { K.cache.clear(); calls = 0; fails = n; const cache = Render2D.createCache(); return steps.map(([dirty, dx, before]) => { if (before) before(); cache.present(c, W, H, scene(dx), dirty, false); return wrong(token(dx), good); }); };
        const grass = () => { L.cells[1][18] = Model.makeCell('grass'); }, stone = () => { L.cells[1][18] = Model.makeCell('stone'); }; // 18 less the 13 squares a repaint reaches is 5: its edge cuts the token
        const cut = { x0: 18, y0: 1, x1: 18, y1: 1 };
        const idle = run(1, [['all', 0], [null, 0]]), pan = run(1, [['all', 0], [null, 9]]), edit = run(1, [['all', 0], [cut, 0, grass]]); stone();
        const late = run(0, [['all', 0], [cut, 0, () => { K.cache.clear(); fails = 1; grass(); }], [null, 0]]); stone();
        const always = run(1e9, Array.from({ length: 10 }, (_, i) => [i ? null : 'all', 0])), tries = calls;
        out.push({ at: styleId + ' ' + mode, blank: idle[0], idle: idle[1], pan: pan[1], edit: edit[1], failedInEdit: late[1], late: late[2], tries, always: always[9] });
      } finally { K.FIGS.humanoid = fig; console.error = err; }
    }
    return out;
  });
  const whole = (p) => p[0] + p[1] === 0, blankTok = (p) => p[0] > 100 && p[1] > 100;
  const keptBad = (fn) => keptPic.filter((r) => !fn(r));
  check('a creature that fails once is whole again on the next frame of the kept map: idle, after a pan, and after an edit whose repaint edge cuts its token (five styles, kept level and kept view)', keptPic.length === 10 && keptBad((r) => blankTok(r.blank) && whole(r.idle) && whole(r.pan) && whole(r.edit)).length === 0, keptBad((r) => blankTok(r.blank) && whole(r.idle) && whole(r.pan) && whole(r.edit)));
  check('a creature that fails while an edit is repainted is whole again on the next frame', keptBad((r) => r.failedInEdit[0] + r.failedInEdit[1] > 100 && whole(r.late)).length === 0, keptBad((r) => r.failedInEdit[0] + r.failedInEdit[1] > 100 && whole(r.late)));
  check('a creature that always fails is tried three times, not on every frame', keptBad((r) => r.tries === 3 && blankTok(r.always)).length === 0, keptBad((r) => r.tries === 3 && blankTok(r.always)));

  // ---- 2. A token stands upright: the same pixels at every turn, in three styles
  const rot = await G(() => {
    const { Model, Render2D } = Gridwalk, bad = [];
    for (const id of ['goblin', 'ogre', 'hill_giant']) for (const style of ['tactical', 'parchment', 'painted']) {
      const imgs = [0, 90, 180, 270].map((r) => {
        const map = Model.makeMap({ settingId: 'dungeon', width: 8, height: 8 }), L = map.levels[0]; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = Model.makeCell('stone');
        const o = Model.makeObject(id, 2, 2, r), n = Model.CATALOG_BY_ID[id].footprint[0]; o.w = o.h = n; o.props.label = 'X 4'; L.objects.push(o);
        const cv = Render2D.renderToCanvas(map, L, 40, { styleId: style, showLight: false, labels: false }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      });
      for (let r = 1; r < 4; r++) { let d = 0; for (let i = 0; i < imgs[0].length; i++) if (imgs[0][i] !== imgs[r][i]) d++; if (d) bad.push(id + ' ' + style + ' turn ' + r * 90 + ': ' + d + ' values differ'); }
    }
    return bad;
  });
  check('a creature token draws the same pixels at 0, 90, 180 and 270 degrees (goblin, ogre, hill giant; three styles)', rot.length === 0, rot);

  // ---- 3. The three rings, and 4. the badge
  const rings = await G(() => {
    const { Model, Render2D } = Gridwalk, z = 100, out = {}, near = (p, c, tol) => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) < tol;
    // The light line is about 1.8 px wide, so how much of a pixel it covers depends on the browser's anti-aliasing. At a tight tolerance (40), Chromium, Firefox and
    // Windows WebKit find it on about 97% of the angles and Linux WebKit (CI) on about 89%. So the check asks for it on more than 95% of the angles at a loose
    // tolerance (140: a pixel at least 60% cream; the ally blue is 338 from cream, the floor about 419, red 420) and on more than 80% at the tight one.
    // A missing line fails both; a line at 75% opacity or at 70% of its width passes the loose one but fails the tight one.
    const COL = { foe: [200, 55, 45], ally: [47, 127, 208], neutral: [217, 165, 33] }, CREAM = [246, 242, 232];
    for (const side of ['foe', 'ally', 'neutral']) {
      const map = Model.makeMap({ settingId: 'dungeon', width: 5, height: 5 }), L = map.levels[0]; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject('guard', 2, 2); if (side !== 'foe') o.props.side = side; L.objects.push(o); L.lighting.ambient = 1;
      const cv = Render2D.renderToCanvas(map, L, z, { styleId: 'tactical', showLight: false, labels: false, showGrid: false }), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const px = (x, y) => { const i = (Math.round(y) * cv.width + Math.round(x)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
      const R = 0.43, cx = 2.5 * z, cy = 2.5 * z; let onRing = 0, cream = 0, cream40 = 0; const hits = [], N = 360;
      for (let k = 0; k < N; k++) { // along the ring: is the side colour, or the light line, found within 2 px of its radius?
        const a = k / N * 2 * Math.PI; let c1 = false, c2 = false, c3 = false;
        for (let dr = -2; dr <= 2; dr += 0.5) { const p = px(cx + Math.cos(a) * (R * z + dr), cy + Math.sin(a) * (R * z + dr)); if (near(p, COL[side], 60)) c1 = true; if (near(p, CREAM, 140)) c2 = true; if (near(p, CREAM, 40)) c3 = true; }
        hits.push(near(px(cx + Math.cos(a) * R * z, cy + Math.sin(a) * R * z), COL[side], 60));
        if (c1) onRing++; if (c2) cream++; if (c3) cream40++;
      }
      let breaks = 0; for (let k = 0; k < N; k++) if (hits[k] !== hits[(k + 1) % N]) breaks++;
      out[side] = { colour: onRing / N, cream: cream / N, cream40: cream40 / N, onRadius: hits.filter(Boolean).length / N, breaks };
    }
    return out;
  });
  check('a foe ring is solid red all the way round', rings.foe.colour > 0.97 && rings.foe.cream < 0.03 && rings.foe.breaks === 0, rings.foe);
  check('an ally ring is blue with a light line down its middle', rings.ally.cream > 0.95 && rings.ally.cream40 > 0.8 && rings.ally.colour > 0.95, rings.ally);
  check('a neutral ring is dashed amber (the dashes break it about 30 times round, with no light line)', rings.neutral.colour > 0.8 && rings.neutral.colour < 0.99 && rings.neutral.cream < 0.03 && rings.neutral.breaks >= 20 && rings.neutral.onRadius > 0.4 && rings.neutral.onRadius < 0.95, rings.neutral);

  const badge = await G(() => {
    const { Model, Render2D } = Gridwalk, out = {}, CREAM = [246, 242, 232];
    const shot = (n, z) => {
      const map = Model.makeMap({ settingId: 'dungeon', width: 5, height: 5 }), L = map.levels[0]; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject('guard', 2, 2); o.props.label = 'Guard ' + n; L.objects.push(o); L.lighting.ambient = 1;
      const cv = Render2D.renderToCanvas(map, L, z, { styleId: 'tactical', showLight: false, labels: false, showGrid: false }), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const R = 0.43, r = 0.155, bx = (2.5 + 0.74 * R) * z, by = (2.5 + 0.74 * R) * z; let light = 0, dark = 0;
      for (let y = Math.floor(by - r * z); y <= Math.ceil(by + r * z); y++) for (let x = Math.floor(bx - r * z); x <= Math.ceil(bx + r * z); x++) {
        if (Math.hypot(x - bx, y - by) > r * z * 0.85) continue; const i = (y * cv.width + x) * 4, p = [d[i], d[i + 1], d[i + 2]];
        if (Math.abs(p[0] - CREAM[0]) + Math.abs(p[1] - CREAM[1]) + Math.abs(p[2] - CREAM[2]) < 30) light++; else if (p[0] + p[1] + p[2] < 200) dark++;
      }
      return { light, dark };
    };
    for (const [n, z] of [[1, 64], [12, 64], [103, 64], [1, 20], [1, 34], [12, 34], [12, 40]]) out[n + '@' + z] = shot(n, z);
    return out;
  });
  const has = (b) => b.light > 20 && b.dark > 3;
  check('the badge shows a one-digit number (1) and a two-digit number (12) at 64 px a cell', has(badge['1@64']) && has(badge['12@64']), badge);
  check('no badge for a three-digit number (103): it shows only in the label box', badge['103@64'].light === 0, badge['103@64']);
  check('the badge is left out when its number would stand under 6 px: one digit at 20 px a cell, two digits at 34, and present at 34 and 40', badge['1@20'].light === 0 && badge['12@34'].light === 0 && has(badge['1@34']) && has(badge['12@40']), { a: badge['1@20'], b: badge['12@34'], c: badge['1@34'], d: badge['12@40'] });

  // ---- 5. Numbering through the real Object tool: highest number plus one, no gap filled, one undo, 100 and above, paste renumbers
  await G(() => { const s = Gridwalk.Editor.state; s.view.zoom = 40; s.view.ox = 40; s.view.oy = 40; const L = Gridwalk.Editor.level(); L.objects = []; for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Gridwalk.Model.makeCell('stone'); Gridwalk.Editor.state.tool = 'brush'; });
  await page.waitForTimeout(400); // let the view change and the pending repaint settle before measuring the canvas
  const box = await G(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return { l: r.left, t: r.top }; });
  const click = async (cx, cy) => { await page.mouse.move(box.l + 40 + (cx + 0.5) * 40, box.t + 40 + (cy + 0.5) * 40); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(60); };
  const labels = (id) => G((id) => Gridwalk.Editor.level().objects.filter((o) => o.typeId === id).map((o) => o.props.label), id || 'goblin');
  const cells = await G(() => { const L = Gridwalk.Editor.level(), out = []; for (let y = 4; y < L.height && out.length < 10; y++) for (let x = 4; x < L.width && out.length < 10; x++) if (L.cells[y][x] && !L.objects.some((o) => o.x === x && o.y === y)) out.push([x, y]); return out; });
  await G(() => Gridwalk.Editor.pickCatalog('goblin'));
  for (const [x, y] of cells.slice(0, 3)) await click(x, y);
  check('placing three goblins numbers them Goblin 1, 2 and 3', JSON.stringify(await labels()) === '["Goblin 1","Goblin 2","Goblin 3"]', await labels());
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 2'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); Gridwalk.Editor.deleteSelection(); Gridwalk.Editor.pickCatalog('goblin'); });
  await click(cells[3][0], cells[3][1]);
  check('after deleting Goblin 2 the next goblin is Goblin 4: a gap is never filled', JSON.stringify(await labels()) === '["Goblin 1","Goblin 3","Goblin 4"]', await labels());
  await G(() => Gridwalk.Editor.undo());
  check('one undo removes the placed goblin and its label together', JSON.stringify(await labels()) === '["Goblin 1","Goblin 3"]', await labels());
  await G(() => Gridwalk.Editor.redo());
  check('one redo puts both back', JSON.stringify(await labels()) === '["Goblin 1","Goblin 3","Goblin 4"]', await labels());
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 4'); Gridwalk.Editor.updateObject(o.id, (x) => { x.props.label = 'Goblin 99'; }); Gridwalk.Editor.pickCatalog('goblin'); });
  await click(cells[4][0], cells[4][1]);
  check('numbering goes past 99, and the label holds the full number (Goblin 100)', (await labels()).includes('Goblin 100'), await labels());
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 3'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); Gridwalk.Editor.duplicateSelection(); });
  check('duplicating Goblin 3 numbers the copy Goblin 101, and no two goblins share a number', (await labels()).includes('Goblin 101') && new Set(await labels()).size === (await labels()).length, await labels());
  await G(() => Gridwalk.Editor.undo());
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 3'); Gridwalk.Editor.updateObject(o.id, (x) => { x.props.label = 'Grik the chief'; }); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); Gridwalk.Editor.duplicateSelection(); });
  check('a label the DM wrote is copied unchanged', (await labels()).filter((l) => l === 'Grik the chief').length === 2, await labels());
  await G(() => Gridwalk.Editor.undo());

  // ---- 6. The Side select writes a key only when it is not Foe, through one op, and an unknown stored side shows as Foe
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 1'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
  await page.waitForTimeout(200);
  const sideOf = () => G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 1'); return o.props.side === undefined ? 'absent' : o.props.side; });
  check('the inspector has a Side select for a creature, and no Locked or Trap DC', await G(() => !!document.querySelector('#prop-side') && !document.querySelector('#prop-locked') && !document.querySelector('#prop-trapdc')));
  await page.selectOption('#prop-side', 'ally'); const s1 = await sideOf();
  await page.selectOption('#prop-side', 'neutral'); const s2 = await sideOf();
  await page.selectOption('#prop-side', 'foe'); const s3 = await sideOf();
  check('Side writes ally, then neutral, then removes the key for Foe', s1 === 'ally' && s2 === 'neutral' && s3 === 'absent', [s1, s2, s3]);
  check('a map of foes saves no side key in any object', await G(() => JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)).levels.every((L) => L.objects.every((o) => !(o.props && 'side' in o.props)))));
  await G(() => Gridwalk.Editor.undo());
  check('one undo restores the previous side (neutral)', (await sideOf()) === 'neutral');
  await G(() => { const o = Gridwalk.Editor.level().objects.find((o) => o.props.label === 'Goblin 1'); Gridwalk.Editor.updateObject(o.id, (x) => { x.props.side = 'friend'; }); }); await page.waitForTimeout(200);
  check('an unknown stored side shows as Foe, and is kept', (await G(() => document.querySelector('#prop-side').value)) === 'foe' && (await sideOf()) === 'friend');

  // ---- 7. The Player copy: creatures hidden unless asked; an automatic label stays whole, a named creature gets a new number
  const pc = await G(() => {
    const { Model, Render2D } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 12, height: 6 }), L = map.levels[0];
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
    const add = (id, x, y, label, side) => { const o = Model.makeObject(id, x, y); o.props.label = label; if (side) o.props.side = side; L.objects.push(o); };
    add('goblin', 1, 1, 'Goblin 3'); add('goblin', 3, 1, 'Grik the chief 7', 'ally'); add('goblin', 5, 1, 'Ambush behind the door'); add('chest', 7, 1, 'Hoard'); add('monster_spawn', 9, 1, 'Spawn'); add('ogre', 1, 3, 'Ogre 12', 'neutral');
    const before = JSON.stringify(L), off = Model.playerView(L), on = Model.playerView(L, { creatures: true });
    const bare = Model.makeMap({ settingId: 'dungeon', width: 12, height: 6 }), BL = bare.levels[0]; for (let y = 0; y < BL.height; y++) for (let x = 0; x < BL.width; x++) BL.cells[y][x] = Model.makeCell('stone'); BL.objects.push(Model.makeObject('chest', 7, 1));
    const draw = (m, lv, labels) => { const cv = Render2D.renderToCanvas(m, lv, 40, { styleId: 'tactical', showLight: false, labels }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
    const a = draw(map, off, false), b = draw(bare, BL, false), c = draw(map, on, true); let same = a.length === b.length, differ = 0; for (let i = 0; same && i < a.length; i++) if (a[i] !== b[i]) { same = false; } for (let i = 0; i < a.length; i++) if (a[i] !== c[i]) differ++;
    return { offTypes: off.objects.map((o) => o.typeId).join(), on: on.objects.map((o) => o.typeId + ':' + (o.props.label || '')).join('|'), untouched: JSON.stringify(L) === before, sameAsWithoutCreatures: same, withDiffers: differ > 500 };
  });
  check('a Player copy drops every creature by default, and the level it came from is not changed', pc.offTypes === 'chest' && pc.untouched, pc);
  check('with { creatures: true } they stay: "Goblin 3" and "Ogre 12" whole, the same form with a new number for a named creature, a note blanked', pc.on === 'goblin:Goblin 3|goblin:Goblin 1|goblin:Goblin 2|chest:|ogre:Ogre 12', pc.on);
  check('a default Player copy draws exactly the pixels of the map with no creatures in it, and a copy with creatures differs', pc.sameAsWithoutCreatures && pc.withDiffers, pc);
  const dialog = async (player, creatures) => {
    await page.click('#btnFile'); await page.click('#btnExportPlayer'); await page.waitForTimeout(150);
    const state = await G(() => ({ player: document.querySelector('#exp-player').checked, creatures: document.querySelector('#exp-creatures').checked, disabled: document.querySelector('#exp-creatures').disabled, hint: document.querySelector('.modal .hint').textContent }));
    await page.uncheck('#exp-player'); const offState = await G(() => document.querySelector('#exp-creatures').disabled);
    await page.check('#exp-player'); if (creatures) await page.check('#exp-creatures');
    const hintThen = await G(() => document.querySelector('.modal .hint').textContent.replace(/\s+/g, ' '));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
    const file = path.resolve('e2e/out/x-creature-export-' + (creatures ? 'with' : 'without') + '.png'); await dl.saveAs(file);
    return { state, offState, hintThen, name: dl.suggestedFilename(), bytes: fs.statSync(file).size };
  };
  await G(() => { const { Model, Editor } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 12, height: 6 }), L = m.levels[0]; for (let y = 0; y < 6; y++) for (let x = 0; x < 12; x++) L.cells[y][x] = Model.makeCell('stone'); L.objects = [Model.makeObject('player_start', 0, 0)]; [['goblin', 2, 2], ['ogre', 5, 2]].forEach(([id, x, y], i) => { const o = Model.makeObject(id, x, y); o.props.label = Model.CATALOG_BY_ID[id].name + ' ' + (i + 1); L.objects.push(o); }); m.name = 'Innkeeper is the assassin'; L.name = 'Goblin ambush'; Editor.setMap(m); });
  const without = await dialog(true, false), withC = await dialog(true, true);
  check('in Export PNG the Creatures box starts unticked, is off while Player copy is off, and the hint names creatures', without.state.player === true && without.state.creatures === false && without.state.disabled === false && without.offState === true && /creatures/i.test(without.state.hint), without);
  // The whole sentence, because other sentences of the hint name creatures too (issue #185).
  check('with Creatures on, the hint says what a creature you named shows', withC.hintThen.includes('A creature you named shows its kind and a new number, or nothing, as you choose.'), withC.hintThen);
  await page.click('#btnFile'); await page.click('#btnExportPlayer'); await page.waitForTimeout(150);
  await page.uncheck('#exp-player');
  const [dm] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
  check('a DM copy keeps a descriptive file name, with the map, the level and the size', dm.suggestedFilename() === 'innkeeper-is-the-assassin-goblin-ambush-70px.png', dm.suggestedFilename());
  check('the Player copy suggested file name carries neither the map name nor the level name, and keeps the -player-<px>px.png tail', !/innkeeper|assassin|goblin|ambush/i.test(without.name + ' ' + withC.name) && /-player-\d+px\.png$/.test(without.name) && /-player-\d+px\.png$/.test(withC.name), { without: without.name, withCreatures: withC.name });
  check('ticking Player copy then Creatures exports a different, larger image', /-player-/.test(withC.name) && withC.bytes > without.bytes, { without: without.bytes, withCreatures: withC.bytes });

  // ---- 8. The painters: a test figure that calls every method draws something in both views
  const painters = await G(() => {
    const { Render2D, Raycaster } = Gridwalk, K = Render2D.kit, out = { map: {}, sprite: {} };
    const probe = (P) => { P.box(-26, 2, 10, 10, '#c03030', 0); P.cyl(-12, 2, 10, 10, '#30a030'); P.orb(2, 8, 5, '#3030c0'); P.pg([10, 12, 22, 12, 16, 2], '#c0c030', 0); P.bar(-26, 24, -4, 30, 4, '#30c0c0'); P.dot(14, 28, 3, '#c030c0'); }; // x runs from the centre line, as in every figure
    const spots = { box: [-21, 7], cyl: [-7, 7], orb: [2, 8], pg: [16, 9], bar: [-15, 27], dot: [14, 28], empty: [26, 45] };
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.translate(32, 0); probe(K.mapPainter(c, 1, 0, 0)); c.setTransform(1, 0, 0, 1, 0, 0);
    for (const [k, [x, y]] of Object.entries(spots)) out.map[k] = c.getImageData(32 + x, y, 1, 1).data[3];
    const saved = K.FIGS.humanoid, crop = saved.crop; K.FIGS.humanoid = (P) => probe(P); K.FIGS.humanoid.crop = crop;
    try {
      const sp = Raycaster.spriteCanvas('goblin', 96), d = sp.getContext('2d').getImageData(0, 0, 96, 96).data, a = 1 / 0.9; // goblin: wf 0.9, so the drawing is squeezed by 1/0.9
      for (const [k, [x, y]] of Object.entries(spots)) { const px = Math.round((32 + (x - 0) * a) * 1.5), py = Math.round(y * 1.5); out.sprite[k] = d[(py * 96 + px) * 4 + 3]; }
    } finally { K.FIGS.humanoid = saved; }
    return out;
  });
  for (const view of ['map', 'sprite']) {
    const o = painters[view], missing = ['box', 'cyl', 'orb', 'pg', 'bar', 'dot'].filter((k) => o[k] < 200);
    check('the test figure draws all six painter methods (box, cyl, orb, pg, bar, dot) in the ' + (view === 'map' ? 'map' : 'first-person') + ' view, and leaves the rest empty', missing.length === 0 && o.empty < 10, { missing, empty: o.empty });
  }

  // ---- 9. Sprite edges: no ink on the outermost column at 64 and 128 px (above the ground shade), for every creature
  const edge = await G(() => {
    const bad = []; let n = 0;
    for (const e of Gridwalk.Model.CATALOG.filter((x) => x.creature)) for (const S of [64, 128]) {
      const d = Gridwalk.Raycaster.spriteCanvas(e.typeId, S).getContext('2d').getImageData(0, 0, S, S).data; n++;
      for (let y = 0; y < S * 0.9; y++) for (const x of [0, S - 1]) if (d[(y * S + x) * 4 + 3] >= 64) { bad.push(e.typeId + '@' + S); y = S; break; }
    }
    return { n, bad };
  });
  check('no creature sprite has ink on its outermost column at 64 or 128 px (' + edge.n + ' sprites)', edge.bad.length === 0, edge.bad);

  // ---- 9b. The pieces of issue 177 tell apart without colour. Walk: the outlines alone (alpha) of each pair differ. Map: the knight's shield shows beside the number badge, and
  // two long labels two squares apart do not touch. Only shapes are measured here. Whether a person can name each piece is a matter for the contact sheets.
  const apart = await G(() => {
    const { Model, Render2D, Raycaster } = Gridwalk, out = { outline: {}, shield: {}, horse: {}, labels: {} };
    const mask = (id) => { const d = Raycaster.spriteCanvas(id, 128).getContext('2d').getImageData(0, 0, 128, 128).data, m = []; for (let i = 3; i < d.length; i += 4) m.push(d[i] >= 64); return m; };
    for (const [a, b] of [['winter_wolf', 'polar_bear'], ['ochre_jelly', 'gray_ooze'], ['stirge', 'bat'], ['bat', 'imp'], ['stirge', 'imp'], ['adult_red_dragon', 'adult_black_dragon'], ['adult_red_dragon', 'adult_green_dragon'], ['adult_black_dragon', 'adult_green_dragon'], ['adult_gold_dragon', 'adult_silver_dragon'], ['riding_horse', 'warhorse']]) {
      const p = mask(a), q = mask(b); let differ = 0, any = 0; for (let i = 0; i < p.length; i++) { if (p[i] !== q[i]) differ++; if (p[i] || q[i]) any++; } out.outline[a + '/' + b] = +(100 * differ / any).toFixed(1);
    }
    const room = (w, objs) => { const map = Model.makeMap({ settingId: 'dungeon', width: w, height: 5 }), L = map.levels[0]; for (let y = 0; y < 5; y++) for (let x = 0; x < w; x++) L.cells[y][x] = Model.makeCell('stone'); L.objects = objs.map(([id, x, label]) => { const o = Model.makeObject(id, x, 2); o.props.label = label; return o; }); return [map, L]; };
    const cr = Model.CATALOG_BY_ID.knight.creature, feat = cr.feat;
    for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const z of [27, 40, 64]) { // the share of the disc that the shield changes, with the badge drawn over it
      const [map, L] = room(5, [['knight', 2, 'Knight 3']]), shot = () => { Render2D.kit.cache.clear(); const cv = Render2D.renderToCanvas(map, L, z, { styleId, showLight: false, labels: false }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
      const a = shot(); cr.feat = ''; let b; try { b = shot(); } finally { cr.feat = feat; Render2D.kit.cache.clear(); }
      let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; out.shield[styleId + ' ' + z] = +(100 * n / (Math.PI * (0.43 * z) ** 2)).toFixed(1);
    }
    const war = Model.CATALOG_BY_ID.warhorse.creature, own = war.feat;
    for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const z of [27, 40, 64]) { // the share of the disc that the warhorse's cloth and saddle change against the riding horse's body in the same colours
      const map = Model.makeMap({ settingId: 'dungeon', width: 6, height: 6 }), L = map.levels[0]; for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = Model.makeCell('stone');
      const o = Model.makeObject('warhorse', 2, 2); o.props.label = 'Warhorse 3'; L.objects = [o];
      const shot = () => { Render2D.kit.cache.clear(); const cv = Render2D.renderToCanvas(map, L, z, { styleId, showLight: false, labels: false }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
      const a = shot(); war.feat = Model.CATALOG_BY_ID.riding_horse.creature.feat; let b; try { b = shot(); } finally { war.feat = own; Render2D.kit.cache.clear(); }
      let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; out.horse[styleId + ' ' + z] = +(100 * n / (Math.PI * (0.93 * z) ** 2)).toFixed(1);
    }
    const P = CanvasRenderingContext2D.prototype, fill = P.fillText;
    for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) for (const name of ['Hobgoblin', 'Giant poisonous snake']) {
      const id = name === 'Hobgoblin' ? 'hobgoblin' : 'giant_poisonous_snake', [map, L] = room(13, [[id, 5, name + ' 1'], [id, 7, name + ' 2']]), boxes = [];
      P.fillText = function (t, x, y, ...r) { if (t.startsWith(name)) { const w = this.measureText(t).width, h = parseFloat(/([\d.]+)px/.exec(this.font)[1]); boxes.push({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 }); } return fill.call(this, t, x, y, ...r); };
      try { Render2D.renderToCanvas(map, L, 27, { styleId, showLight: false }); } finally { P.fillText = fill; }
      const [a, b] = boxes; out.labels[styleId + ' ' + name] = boxes.length === 2 && (a.x1 + 3 < b.x0 || b.x1 + 3 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0);
    }
    // groups: a name must never lie on another creature, or be parted from its own by one, since it would then name the wrong one. In these small groups no two names touch either
    const groups = { row: [[4, 3], [5, 3], [6, 3]], rowOfFive: [[4, 3], [5, 3], [6, 3], [7, 3], [8, 3]], twoRows: [[4, 3], [5, 3], [6, 3], [5, 4], [6, 4]], column: [[5, 2], [5, 3], [5, 4], [5, 5]], block: [[4, 2], [5, 2], [6, 2], [4, 3], [5, 3], [6, 3], [4, 4], [5, 4], [6, 4]] };
    const names = (L, draw) => { const at = {}; P.fillText = function (t, x, y, ...r) { if (/^(Bandit|Hobgoblin) \d$/.test(t)) at[t] = { x, y, w: this.measureText(t).width, h: parseFloat(/([\d.]+)px/.exec(this.font)[1]) }; return fill.call(this, t, x, y, ...r); }; try { draw(); } finally { P.fillText = fill; } return at; };
    const group = (id, at) => { const map = Model.makeMap({ settingId: 'dungeon', width: 13, height: 9 }), L = map.levels[0], name = Model.CATALOG_BY_ID[id].name; for (let y = 0; y < 9; y++) for (let x = 0; x < 13; x++) L.cells[y][x] = Model.makeCell('stone'); L.objects = at.map(([x, y], i) => { const o = Model.makeObject(id, x, y); o.props.label = name + ' ' + (i + 1); return o; }); return [map, L]; };
    out.wrong = []; out.touch = []; out.named = 0;
    for (const g in groups) for (const id of ['bandit', 'hobgoblin']) for (const styleId of ['tactical', 'parchment', 'print']) for (const z of [16, 27, 40]) {
      const [map, L] = group(id, groups[g]), off = styleId === 'parchment' ? z : 0, at = names(L, () => Render2D.renderToCanvas(map, L, z, { styleId, showLight: false })), all = Object.values(at), what = [g, id, styleId, z].join(' ');
      for (const o of L.objects) {
        const n = at[o.props.label]; if (!n) continue; out.named++;
        const x = (n.x - off) / z, y = (n.y - off) / z, y0 = Math.min(y, o.y + 0.5), y1 = Math.max(y, o.y + 0.5);
        if (L.objects.some((q) => q !== o && x > q.x && x < q.x + 1 && q.y + 1 > y0 && q.y < y1)) out.wrong.push(what + ' ' + o.props.label);
      }
      if (g !== 'block' && z > 16) all.forEach((n, i) => all.forEach((m, j) => { if (j > i && (n.w + m.w) / 2 > Math.abs(n.x - m.x) && (n.h + m.h) / 2 > Math.abs(n.y - m.y)) out.touch.push(what); }));
    }
    // a picture file ends where the level does: a name that moves a line further away must not be cut there
    out.cut = []; for (const id of ['bandit', 'hobgoblin']) for (const styleId of ['tactical', 'print']) for (const y of [1, 7]) { const [map, L] = group(id, [[4, y], [5, y], [6, y], [4, 4], [5, 4], [6, 4]].concat(y === 1 ? [[4, 2], [5, 2], [6, 2]] : [[4, 6], [5, 6], [6, 6]])), at = names(L, () => Render2D.renderToCanvas(map, L, 27, { styleId, showLight: false, wholeTokens: true })); for (const t in at) if (at[t].y - at[t].h / 2 < 0 || at[t].y + at[t].h / 2 > 9 * 27) out.cut.push([id, styleId, y, t].join(' ')); }
    // panning: a name keeps its place beside its creature when a neighbour leaves the view, also at a part of a pixel
    const [pm, pl] = group('hobgoblin', [[2, 3], [4, 3], [6, 3], [8, 3]]), cv = document.createElement('canvas'), pc = cv.getContext('2d'); cv.width = 400; cv.height = 250;
    out.pan = [0, -40.3, -83.7, -140.1, -190.6].map((ox) => { const at = names(pl, () => Render2D.drawOverlay(pc, 400, 250, { map: pm, level: pl, pxPerCell: 27, originX: ox, originY: 0, dpr: 1, styleId: 'tactical', overlay: {} })); return Object.fromEntries(Object.entries(at).map(([t, n]) => [t, [+(n.x - ox).toFixed(2), +n.y.toFixed(2)].join()])); });
    return out;
  });
  console.log('issue 177: percent of the outline that differs in Walk ' + JSON.stringify(apart.outline) + '; percent of the disc that the shield changes ' + JSON.stringify(apart.shield));
  check('in Walk the outlines of each look-alike pair of issue 177 differ (at least 4 percent of the area they cover)', Object.values(apart.outline).every((v) => v >= 4), apart.outline);
  check('the knight\'s shield changes at least 12 percent of its token with a number badge on it, at 27, 40 and 64 px, in five styles', Object.values(apart.shield).every((v) => v >= 12), apart.shield);
  check('the warhorse\'s cloth and saddle change at least 12 percent of its token against the riding horse in the same colours, at 27, 40 and 64 px, in five styles', Object.values(apart.horse).every((v) => v >= 12), apart.horse);
  console.log('percent of the disc that the cloth and saddle change ' + JSON.stringify(apart.horse));
  check('two long labels two squares apart at 27 px a square do not touch, in five styles', Object.values(apart.labels).every(Boolean), apart.labels);

  check('in groups of 3 to 9 creatures at 16, 27 and 40 px a square, no name lies on another creature or beyond one (' + apart.named + ' names)', apart.named === 468 && apart.wrong.length === 0, [apart.named, apart.wrong]);
  check('in rows, two rows and a column of up to five creatures at 27 and 40 px a square, no two names touch', apart.touch.length === 0, apart.touch);
  check('in a picture file no name is cut by the top or bottom edge, also when its creature stands one square in', apart.cut.length === 0, apart.cut);
  check('a name keeps its place when the map is panned and its neighbours leave the view', Object.keys(apart.pan[4]).length === 1 && apart.pan.every((v) => Object.keys(v).every((t) => v[t] === apart.pan[0][t])), apart.pan);

  // ---- 10. Raycaster.drawSprite into a canvas of a set size
  const ds = await G(() => {
    const R = Gridwalk.Raycaster, e = Gridwalk.Model.CATALOG_BY_ID.goblin, out = { fn: typeof R.drawSprite };
    for (const [pw, ph] of [[90, 100], [180, 200], [300, 100]]) {
      const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; const c = cv.getContext('2d'); R.drawSprite(c, 'goblin', pw, ph);
      const d = c.getImageData(0, 0, pw, ph).data; let ink = 0, edge = 0, top = ph, bottom = -1;
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const a = d[(y * pw + x) * 4 + 3]; if (a >= 64) { ink++; top = Math.min(top, y); bottom = Math.max(bottom, y); if ((x === 0 || x === pw - 1) && y < ph * 0.9) edge++; } }
      out[pw + 'x' + ph] = { sized: cv.width === pw && cv.height === ph, ink, edge, top, bottom };
    }
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; R.drawSprite(cv.getContext('2d'), 'chest', 64, 64); out.chestInk = cv.getContext('2d').getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 === 3 && v > 0);
    out.height = e.sprite3d.height; return out;
  });
  check('Raycaster.drawSprite draws a creature into canvases of 90x100, 180x200 and 300x100, with ink and none at the left and right edges', ds.fn === 'function' && ['90x100', '180x200', '300x100'].every((k) => ds[k].sized && ds[k].ink > 200 && ds[k].edge === 0), ds);
  check('drawSprite keeps the drawing top-aligned and fills the height (ink from the top rows to the ground)', ['90x100', '180x200'].every((k) => ds[k].top < parseInt(k.split('x')[1]) * 0.15 && ds[k].bottom > parseInt(k.split('x')[1]) * 0.9) && ds.chestInk, ds);

  // ---- 11. The 3D handoff: one entry per creature type, with a picture, w, height and lift. The editor hands over only off file:, and every page here is served over HTTP by the shared server.
  const hp = await open();
  const hand = await hp.evaluate(() => {
    const { Model, Editor, UI, Raycaster } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 8, height: 8, levels: 2 }), out = {};
    m.levels.forEach((L) => { for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone'); });
    if (m.levels.length < 2) m.levels.push(Model.makeLevel({ width: 8, height: 8, name: 'Two' }));
    m.levels[1].cells = m.levels[1].cells.map((row) => row.map(() => Model.makeCell('stone')));
    m.levels[0].objects.push(Model.makeObject('goblin', 1, 1), Model.makeObject('goblin', 3, 1), Model.makeObject('chest', 5, 1)); m.levels[1].objects.push(Model.makeObject('hill_giant', 2, 2), Model.makeObject('goblin', 6, 6));
    Editor.setMap(m); out.ok = UI.handoff3d(); out.levelsOnMap = m.levels.length;
    const j = JSON.parse(localStorage.getItem('gridwalk.handoff3d')); out.keys = Object.keys(j.creatures || {}).sort(); out.fields = {};
    for (const k of out.keys) { const c = j.creatures[k], e = Model.CATALOG_BY_ID[k]; out.fields[k] = { png: /^data:image\/png;base64,/.test(c.picture), kb: Math.round(c.picture.length / 1024), w: c.w === e.sprite3d.w, height: c.height === e.sprite3d.height, lift: typeof c.lift === 'number' && c.lift === (e.sprite3d.lift || 0), wVal: c.w }; }
    out.top = Object.keys(j).sort();
    return out;
  });
  const dims = await hp.evaluate(async () => { const j = JSON.parse(localStorage.getItem('gridwalk.handoff3d')), res = {}; for (const [k, c] of Object.entries(j.creatures || {})) res[k] = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth + 'x' + i.naturalHeight); i.onerror = () => ok('error'); i.src = c.picture; }); return res; });
  check('handoff3d adds a creatures field with one entry per creature type on the map (two types, three on two levels)', hand.ok && JSON.stringify(hand.keys) === '["goblin","hill_giant"]' && hand.top.includes('creatures'), hand);
  check('each entry carries a 128 px PNG picture, w, height and lift from the catalog', hand.keys.every((k) => hand.fields[k].png && hand.fields[k].w && hand.fields[k].height && hand.fields[k].lift && dims[k] === '128x128'), { fields: hand.fields, dims });
  const plain = await hp.evaluate(() => { const { Model, Editor, UI } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 6, height: 6 }); m.levels[0].objects.push(Model.makeObject('chest', 1, 1)); Editor.setMap(m); UI.handoff3d(); return Object.keys(JSON.parse(localStorage.getItem('gridwalk.handoff3d'))).sort(); });
  check('a creature-free map hands over the map and Player copy without a creatures field', JSON.stringify(plain) === '["at","json","level","player","playerRule"]', plain);
  await hp.close();

  // ---- 12. First person: the sprite's width follows the drawing, lift raises it, a giant fits under a ceiling and stands full height under open sky
  const fpPage = async (mutate) => { // a fresh page, so sprite textures are built after the catalog change
    const p = await open(); if (mutate) await p.evaluate(mutate);
    return p;
  };
  const calm = (p) => p.waitForFunction(() => !document.getElementById('stTool').classList.contains('flash'), null, { timeout: 6000 });
  // Renders the room with and without the creature from the same spot, and returns the sprite's screen box (the pixels that differ) and the picture.
  const fpShot = async (p, o) => {
    const frame = async (typeId) => {
      await p.evaluate(([typeId, o]) => {
        const { Model, Editor, Raycaster } = Gridwalk, map = Model.makeMap({ settingId: o.setting || 'dungeon', width: 26, height: 14 }), L = map.levels[0];
        for (let y = 0; y < 14; y++) for (let x = 0; x < 26; x++) L.cells[y][x] = Model.makeCell('stone');
        L.objects = [Model.makeObject('player_start', 2, 7)]; if (o.openSky != null) L.lighting.openSky = o.openSky;
        if (typeId) { const n = o.n || Model.CATALOG_BY_ID[typeId].footprint[0], ob = Model.makeObject(typeId, 14, 7 - (n >> 1)); if (o.n) ob.w = ob.h = o.n; L.objects.push(ob); }
        Raycaster.setDetail(o.detail, { adapt: false, rows: o.detail === 'high' ? 720 : 380 }); Editor.setMap(map);
      }, [typeId, o]);
      await calm(p); await p.keyboard.press('Tab');
      await p.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 20000 });
      // The pixels stay in the page (window.__fpFrames) and are compared there: sending a High frame (about 3 million numbers) out through evaluate took most of this script's time.
      const r = await p.evaluate(([typeId, n, gap, detail]) => { const R = Gridwalk.Raycaster; R.setDetail(detail, { adapt: false, rows: detail === 'high' ? 720 : 380 }); R.poke({ x: 14 - gap, y: 7.5, a: 0, pitch: 0 }); R.renderOnce(); const cv = document.getElementById('fp'); (window.__fpFrames = window.__fpFrames || {})[typeId ? 'b' : 'a'] = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; return { w: cv.width, h: cv.height, url: typeId ? cv.toDataURL() : '', tex: R.debug().texSize }; }, [typeId, o.n || 1, o.gap, o.detail]);
      await p.keyboard.press('Escape'); await p.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 5000 }); await p.waitForTimeout(100);
      return r;
    };
    await frame(null); const b = await frame(o.typeId);
    const diff = await p.evaluate((W) => { const a = window.__fpFrames.a, c = window.__fpFrames.b; let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let i = 0; i < a.length; i += 4) if (a[i] !== c[i] || a[i + 1] !== c[i + 1] || a[i + 2] !== c[i + 2]) { n++; const q = i / 4, x = q % W, y = (q / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } window.__fpFrames = {}; return { n, x0, x1, y0, y1 }; }, b.w);
    const { n, x0, x1, y0, y1 } = diff;
    return { n, x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, url: b.url, tex: b.tex, W: b.w, H: b.h };
  };
  const fp = await fpPage();
  // 12a. Width: the figure on screen keeps the proportions of Raycaster.drawSprite's panel (the squeeze is undone), at Normal and High
  for (const [id, detail] of [['goblin', 'normal'], ['hill_giant', 'normal'], ['goblin', 'high']]) {
    const s = await fpShot(fp, { typeId: id, detail, gap: 6 }), e = await fp.evaluate((id) => Gridwalk.Model.CATALOG_BY_ID[id].sprite3d, id);
    const panel = await fp.evaluate(([id, w, h]) => { const pw = Math.round(100 * w / (h * 1.5)), cv = document.createElement('canvas'); cv.width = pw; cv.height = 100; Gridwalk.Raycaster.drawSprite(cv.getContext('2d'), id, pw, 100); const d = cv.getContext('2d').getImageData(0, 0, pw, 100).data; let x0 = pw, x1 = -1, y0 = 100, y1 = -1; for (let y = 0; y < 100; y++) for (let x = 0; x < pw; x++) if (d[(y * pw + x) * 4 + 3] >= 64) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { w: x1 - x0 + 1, h: y1 - y0 + 1 }; }, [id, e.w, e.height]);
    const aspectFp = s.w / s.h, aspectPanel = panel.w / panel.h;
    check(id + ' at ' + detail + ' detail (' + s.tex + ' px textures): the figure in first person has the proportions of its drawing (width over height ' + aspectFp.toFixed(3) + ' against ' + aspectPanel.toFixed(3) + ')', s.n > 200 && Math.abs(aspectFp / aspectPanel - 1) < 0.15, { s, panel });
  }
  // 12b. Pictures at 2, 4 and 8 cells, Normal and High, pinned
  for (const detail of ['normal', 'high']) for (const gap of [2, 4, 8]) {
    const s = await fpShot(fp, { typeId: 'ogre', detail, gap }); save('x-creature-fp-' + detail + '-' + gap + 'cells.png', s.url);
    check('first person ' + detail + ', an ogre ' + gap + ' cells ahead: it draws (' + s.w + ' x ' + s.h + ' px on screen)', s.n > 100, s);
  }
  // 12c. Lift: a flyer's catalog lift raises the sprite's lowest row; the figure keeps its size
  const flat = await fpShot(fp, { typeId: 'goblin', detail: 'normal', gap: 6 });
  await fp.evaluate(() => { Gridwalk.Model.CATALOG_BY_ID.goblin.sprite3d.lift = 0.3; });
  const lifted = await fpShot(fp, { typeId: 'goblin', detail: 'normal', gap: 6 });
  await fp.evaluate(() => { Gridwalk.Model.CATALOG_BY_ID.goblin.sprite3d.lift = 0; });
  const rise = flat.y1 - lifted.y1, want = flat.h * (0.3 * 1.5) / (0.45 * 1.5);
  check('a lift of 0.3 raises the goblin on screen by about 0.3 / 0.45 of its own height (' + rise + ' px, expected about ' + want.toFixed(0) + ') and keeps its height (' + flat.h + ' and ' + lifted.h + ')', Math.abs(rise - want) < 0.25 * want && Math.abs(lifted.h - flat.h) <= 2, { flat, lifted });
  // 12d. Ceiling fit: the hill giant (1.3 walls) under a ceiling is 1 / 1.3 of its height under open sky, width and all
  const indoors = await fpShot(fp, { typeId: 'hill_giant', detail: 'normal', gap: 8, openSky: false }), open2 = await fpShot(fp, { typeId: 'hill_giant', detail: 'normal', gap: 8, openSky: true });
  save('x-creature-fp-ceiling-indoors.png', indoors.url); save('x-creature-fp-ceiling-open-sky.png', open2.url);
  check('a hill giant indoors is scaled down evenly to the ceiling (height ratio open sky to indoors ' + (open2.h / indoors.h).toFixed(2) + ', width ' + (open2.w / indoors.w).toFixed(2) + ', both about 1.30)', Math.abs(open2.h / indoors.h - 1.3) < 0.08 && Math.abs(open2.w / indoors.w - 1.3) < 0.1, { indoors, open2 });
  await fp.close();
  // 12e. A Gargantuan humanoid indoors under a ceiling (a test entry: the hill giant made Gargantuan before any sprite is drawn), and a Tiny one
  const garg = await fpPage(() => { const e = Gridwalk.Model.CATALOG_BY_ID.hill_giant; e.creature.size = 'G'; e.footprint = [4, 4]; e.sprite3d.height = 1.6; e.sprite3d.w = 1.6 * 1.5 * 0.9; });
  const gs = {};
  for (const detail of ['normal', 'high']) for (const gap of [2, 4, 8]) {
    const s = await fpShot(garg, { typeId: 'hill_giant', detail, gap, n: 4 }); gs[detail + gap] = s; save('x-creature-fp-gargantuan-' + detail + '-' + gap + 'cells.png', s.url);
  }
  const room = gs.normal8.H;
  check('a Gargantuan humanoid indoors fills the room from floor to ceiling but not past it, at 2, 4 and 8 cells, Normal and High (box heights ' + Object.values(gs).map((s) => s.h).join(', ') + ' of ' + room + ' px)', Object.values(gs).every((s) => s.n > 300 && s.y0 >= 0 && s.y1 < s.H), gs.normal2);
  await garg.close();
  const tiny = await fpPage(() => { const e = Gridwalk.Model.CATALOG_BY_ID.goblin; e.creature.size = 'T'; e.sprite3d.height = 0.2; e.sprite3d.w = 0.2 * 1.5 * 0.9; });
  const ts = await fpShot(tiny, { typeId: 'goblin', detail: 'normal', gap: 2 }); save('x-creature-fp-tiny-normal-2cells.png', ts.url);
  check('a Tiny humanoid draws in first person, sharp for its size (' + ts.w + ' x ' + ts.h + ' px on screen)', ts.n > 30 && ts.h > 8, ts);
  await tiny.close();

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all creature checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
