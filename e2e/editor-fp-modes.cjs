// Browser check of two first-person modes in the phase 1 editor: G (walk through walls) and M (mouse look off and on).
// Run `npm run build` first (npm run e2e does). Prints results, writes screenshots to e2e/out/, and exits 1 if a check fails.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  // Sound in Walk: count every AudioContext the page makes, and every request it sends.
  await page.addInitScript(() => { window.__acCount = 0; const A = window.AudioContext; if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__acCount++; } }; });
  const requests = []; page.on('request', (r) => requests.push(r.url()));
  await E2E.openEditor(page);
  const G = (fn, a) => page.evaluate(fn, a);
  const check = (name, ok, detail) => { console.log('fp-modes ' + name + ': ' + JSON.stringify({ ok, detail })); if (!ok) errors.push('check failed: ' + name + ' ' + JSON.stringify(detail)); };
  const dbg = () => G(() => Gridwalk.Raycaster.debug());
  // Waits until fn returns true in the page, or the timeout passes; returns whether it did. The HUD and movement update once per frame, and frames are slow on a CI runner.
  const until = (fn, a, ms = 5000) => page.waitForFunction(fn, a, { timeout: ms }).then(() => true, () => false);
  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  // M and the click-to-look prompt belong to Mouse lock. Hold and drag is the default since 2026-12-11, so choose Mouse lock, as the Walk bar would.
  await G(() => { localStorage.setItem('gridwalk.fpMouse', '"lock"'); Gridwalk.Raycaster.setMouseMode('lock'); });
  await page.click('#new-create');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.keyboard.press('Tab'); await page.waitForTimeout(700);
  check('first person on', await G(() => Gridwalk.Raycaster.isActive()), null);
  // ---- Sound: off by default, so no AudioContext exists; the readout still shows what it would choose.
  const amb0 = (await dbg()).ambience;
  check('sound off by default: readout says so, state none, no AudioContext made', amb0.on === false && amb0.state === 'none' && (await G(() => window.__acCount)) === 0, amb0);
  check('underground sample picks drips, not wind', amb0.beds.drip === 1 && amb0.beds.wind === 0 && amb0.beds.sea === 0, amb0.beds);
  const torch = await G(() => { const { Editor, Raycaster } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level]; const o = L.objects.find((q) => q.typeId === 'torch' || q.typeId === 'brazier' || q.typeId === 'campfire'); return o ? { x: o.x, y: o.y } : null; });
  check('found a fire object on the walked level', !!torch, torch);
  if (torch) {
    await G((t) => Gridwalk.Raycaster.poke({ x: t.x + 1.5, y: t.y + 0.5 }), torch);
    const near = (await dbg()).ambience.beds.fire;
    const away = await G(() => { // a spot at least 6.5 cells from every fire object on the level
      const { Editor, Raycaster } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level], F = L.objects.filter((q) => ['torch', 'brazier', 'campfire', 'forge', 'fireplace', 'fire', 'bonfire', 'lava'].includes(q.typeId));
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (F.every((q) => Math.hypot(q.x + 0.5 - x - 0.5, q.y + 0.5 - y - 0.5) > 7)) return { x: x + 0.5, y: y + 0.5 };
      return null;
    });
    check('found a spot far from every fire', !!away, away);
    await G((t) => Gridwalk.Raycaster.poke(t), away);
    const far = (await dbg()).ambience.beds.fire;
    check('fire is loud one cell away and silent beyond 6 cells', near > 0.7 && far === 0, { near, far });
  }

  // ---- G: walk through walls. Find open floor with empty space (rock) straight to the east.
  const spot = await G(() => {
    const { Editor, Raycaster } = Gridwalk, L = Editor.state.map.levels[Raycaster.debug().level];
    for (let y = 1; y < L.height - 1; y++) for (let x = 1; x < L.width - 3; x++) {
      if (L.cells[y][x] && !L.cells[y][x + 1] && !L.cells[y][x + 2] && Raycaster.canStand(x + 0.5, y + 0.5)) return { x, y };
    }
    return null;
  });
  check('found floor beside empty space', !!spot, spot);
  await G((s) => Gridwalk.Raycaster.poke({ x: s.x + 0.5, y: s.y + 0.5, a: 0, vx: 0, vy: 0 }), spot);
  check('empty space blocks before G', !(await G((s) => Gridwalk.Raycaster.canStand(s.x + 1.5, s.y + 0.5), spot)), null);
  await page.keyboard.press('g'); await page.waitForTimeout(100);
  check('G turns walking through walls on', (await dbg()).ghost === true, null);
  check('the top line says so', await until(() => /walking through walls/.test(document.getElementById('fpTop').textContent)), null);
  await page.keyboard.down('w'); await until((s) => Gridwalk.Raycaster.debug().x > s.x + 1.6, spot); await page.keyboard.up('w'); await page.waitForTimeout(150);
  const inside = await dbg();
  check('walked east into the empty space', inside.x > spot.x + 1, { from: spot.x + 0.5, to: +inside.x.toFixed(2) });
  check('a frame draws from inside empty space', await G(() => Number.isFinite(Gridwalk.Raycaster.renderOnce())), null);
  await until(() => Gridwalk.Raycaster.debug().fade === 0, null, 15000); // AGENTS.md: no first-person screenshot mid-fade
  await page.screenshot({ path: 'e2e/out/fp-ghost-inside.png' });
  check('the level edge still stops you', !(await G(() => Gridwalk.Raycaster.canStand(-0.5, 2))), null);
  await page.keyboard.press('g'); await page.waitForTimeout(100);
  const back = await dbg();
  check('G again turns it off and steps back onto open floor', back.ghost === false && (await G((d) => Gridwalk.Raycaster.canStand(d.x, d.y), back)), { x: back.x, y: back.y });

  // ---- M: mouse look off and on, with the prompt following the pointer lock.
  await until(() => Gridwalk.Raycaster.debug().locked, null, 2000); // the lock is granted asynchronously; a browser that refuses it just runs out the 2 s and takes the skip branch
  const before = await dbg();
  console.log('fp-modes pointer locked on entry: ' + before.locked);
  if (before.locked) {
    check('no mouse prompt while mouse look is on', await until(() => document.getElementById('fpMouse').hidden), null);
    await page.keyboard.press('m'); await until(() => !Gridwalk.Raycaster.debug().locked);
    const off = await dbg();
    check('M frees the mouse and first person stays open', !off.locked && (await G(() => Gridwalk.Raycaster.isActive())), off.locked);
  } else E2E.skip('no mouse prompt while mouse look is on, and M frees the mouse', 'this browser refused the pointer lock on entry');
  check('the mouse prompt shows while mouse look is off', await until(() => !document.getElementById('fpMouse').hidden), null);
  await until(() => Gridwalk.Raycaster.debug().fade === 0, null, 15000); // AGENTS.md: no first-person screenshot mid-fade
  await page.screenshot({ path: 'e2e/out/fp-mouse-prompt.png' });
  await page.mouse.click(720, 400); await until(() => Gridwalk.Raycaster.debug().locked, null, 2000);
  const on = await dbg();
  console.log('fp-modes pointer locked after a click: ' + on.locked);
  if (on.locked) check('clicking the view hides the mouse prompt', await until(() => document.getElementById('fpMouse').hidden), null);
  else E2E.skip('clicking the view hides the mouse prompt', 'this browser refused the pointer lock after a click');

  // ---- Ctrl+S and Ctrl+O work while walking. They free the mouse for a browser window that may come up, and Walk stays open.
  await G(() => { window.__held = []; window.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.length === 1) window.__held.push(e.key + e.defaultPrevented); }); });
  const at = async () => { const d = await dbg(); return [d.x, d.y, d.a]; }, start = await at();
  const got = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.keyboard.down('w'); await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control'); await page.keyboard.up('w');
  const file = await got;
  check('Ctrl+S while walking saves the map, and Walk stays open', !!file && /\.battlemap\.json$/.test(file.suggestedFilename()) && (await G(() => Gridwalk.Raycaster.isActive())), file && file.suggestedFilename());
  check('the message about the saved file shows over Walk', await until(() => { const s = document.getElementById('status'), r = s.getBoundingClientRect(); return /Saved \S+\.battlemap\.json/.test(s.textContent) && r.height > 0 && s.contains(document.elementFromPoint(r.left + 20, r.top + r.height / 2)); }), await G(() => document.getElementById('status').textContent));
  await page.waitForTimeout(400); const rest = await at(); await page.waitForTimeout(300); const later = await at();
  check('after the save the walker stands still', Math.hypot(later[0] - rest[0], later[1] - rest[1]) < 0.05, { rest, later }); // it slows down over a few frames; a held W walks about a square in this time
  check('the mouse is free after the save', !(await dbg()).locked, null);
  await page.keyboard.down('ArrowRight'); const turned = await until((a) => Math.abs(Gridwalk.Raycaster.debug().a - a) > 0.2, rest[2]); await page.keyboard.up('ArrowRight');
  check('the walker still answers the keys after the save', turned, { start, rest });
  if (on.locked) { await page.mouse.click(720, 400); check('a click takes the mouse again', await until(() => Gridwalk.Raycaster.debug().locked, null, 3000), null); }
  const asks = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null); await page.keyboard.press('Control+o'); const chooser = await asks;
  check('Ctrl+O while walking asks for a file, frees the mouse, and Walk stays open', !!chooser && (await until(() => !Gridwalk.Raycaster.debug().locked)) && (await G(() => Gridwalk.Raycaster.isActive())), !!chooser);
  if (chooser) await chooser.setFiles([]);
  check('the browser gets neither key', (await G(() => window.__held.join())) === 'strue,otrue', await G(() => window.__held.join()));
  await page.keyboard.press('Escape');
  check('Esc goes back to the editor', await until(() => !Gridwalk.Raycaster.isActive()), null);

  // ---- An object that blocks on the start square: the walker goes to the nearest open square of that room, or no key would move them.
  const toolBefore = await G(() => Gridwalk.Editor.state.tool); // these blocks leave the tool and the detail as they found them
  const detailBefore = await dbg();
  const room = (walled) => G((walled) => { // level 1: one click starts on (6, 6). Level 2: tables cover where the walker stands and its Player start
    const { Model: M, Editor } = Gridwalk, m = M.makeMap({ name: 'blocked start', settingId: 'dungeon', width: 14, height: 12 });
    m.levels.push(JSON.parse(JSON.stringify(m.levels[0]))); m.levels[1].id += 'b'; m.levels[1].name = 'Upper';
    for (const L of m.levels) for (let y = 1; y < 11; y++) for (let x = 1; x < 13; x++) L.cells[y][x] = M.makeCell('stone');
    m.levels[0].objects = [M.makeObject(walled ? 'statue' : 'table', 6, 6, 0)];
    m.levels[1].objects = [[6, 6], [6, 7], [9, 8]].map(([x, y]) => M.makeObject('table', x, y, 0)).concat(M.makeObject('player_start', 9, 8, 0));
    if (walled) for (let x = 1; x < 13; x++) M.setEdge(m.levels[0], x, 6, 'n', { type: 'wall' });
    Editor.setMap(m); Editor.setLevel(0); Editor.setTool('select'); Editor.fitView(); // setMap opens the level with a Player start
  }, walled);
  const startOnObject = async () => {
    const p = await G(() => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left + v.ox + 6.5 * v.zoom, y: r.top + v.oy + 6.5 * v.zoom }; });
    await page.mouse.click(p.x, p.y); await page.keyboard.press('Tab'); await until(() => Gridwalk.Raycaster.isActive());
    return G(() => { const d = Gridwalk.Raycaster.debug(); return { x: d.x, y: d.y, free: Gridwalk.Raycaster.canStand(d.x, d.y) }; });
  };
  await room(false);
  const byTable = await startOnObject();
  await page.keyboard.down('w'); const moved = await until((y) => Math.abs(Gridwalk.Raycaster.debug().y - y) > 0.1, byTable.y, 3000); await page.keyboard.up('w');
  check('a table on the clicked square: Walk starts on open floor and W moves the walker', byTable.free && moved, { start: byTable, moved });
  if ((await dbg()).locked) { await page.keyboard.press('m'); await until(() => !Gridwalk.Raycaster.debug().locked); } // a taken mouse cannot reach the level button
  await page.click('#btnLevel'); await page.click('#levelPick .mi[data-i="1"]');
  const upper = await G(() => { const d = Gridwalk.Raycaster.debug(); return { level: d.level, x: d.x, y: d.y, free: Gridwalk.Raycaster.canStand(d.x, d.y) }; });
  check('a table on the other level\'s Player start: the level list puts the walker on open floor', upper.level === 1 && upper.free, upper);
  await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
  await room(true);
  const byStatue = await startOnObject();
  check('a statue against a wall: the walker stays in the statue\'s room', byStatue.free && byStatue.y > 6 && Math.hypot(byStatue.x - 6.5, byStatue.y - 6.5) <= 1.01, byStatue);
  await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());

  const landed = await G(() => { // stairs whose other end is covered by a table
    const { Model: M, Editor } = Gridwalk, m = M.makeMap({ name: 'blocked stairs', settingId: 'dungeon', width: 14, height: 12 });
    m.levels.push(JSON.parse(JSON.stringify(m.levels[0]))); m.levels[1].id += 'b'; m.levels[1].name = 'Upper';
    for (const L of m.levels) for (let y = 1; y < 11; y++) for (let x = 1; x < 13; x++) L.cells[y][x] = M.makeCell('stone');
    const up = M.makeObject('ladder', 6, 6, 0), down = M.makeObject('ladder', 6, 6, 0); up.props.linkedObjectId = down.id; down.props.linkedObjectId = up.id;
    m.levels[0].objects = [up]; m.levels[1].objects = [down, M.makeObject('table', 6, 6, 0)];
    Editor.setMap(m); Editor.setLevel(0); Editor.enterFirstPerson({ x: 6, y: 6 }); return Gridwalk.Raycaster.debug().level;
  });
  await page.keyboard.press('e'); await until(() => Gridwalk.Raycaster.debug().level === 1);
  const after = await G(() => { const d = Gridwalk.Raycaster.debug(); return { level: d.level, x: d.x, y: d.y, free: Gridwalk.Raycaster.canStand(d.x, d.y) }; });
  check('a table on the other end of a ladder: E puts the walker on open floor beside it', landed === 0 && after.level === 1 && after.free && Math.hypot(after.x - 6.5, after.y - 6.5) <= 2.01, after);
  await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());

  // ---- High keeps a flat object's stamped floor from one prepare() to the next: a changed object, or a changed floor under it, must look as in a new walk.
  const kept = await G(() => {
    const { Model: M, Editor: E, Raycaster: R, History: H } = Gridwalk, m = M.makeMap({ name: 'stamps', settingId: 'dungeon', width: 14, height: 12 }), L = m.levels[0];
    for (let y = 1; y < 11; y++) for (let x = 1; x < 13; x++) L.cells[y][x] = M.makeCell('stone');
    L.objects = [M.makeObject('pit', 6, 5, 0)];
    E.setMap(m); R.setReduceMotion(true); R.setDetail('high', { adapt: false, rows: 380 });
    const frame = () => { // looking down at the square north of the walker
      R.poke({ x: 6.5, y: 6.5, a: -Math.PI / 2, pitch: -80, vx: 0, vy: 0 }); R.__abPrep(); R.renderOnce();
      const cv = document.getElementById('fp'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let h = 0; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619); return h;
    };
    const walk = () => { R.exit(); E.enterFirstPerson({ x: 6, y: 6 }); return frame(); };
    const edit = (op) => { H.exec(m, op); E.syncWalk(); return frame(); };
    const first = walk(), was = JSON.parse(JSON.stringify(L.objects[0]));
    const swapped = edit({ t: 'obj', L: L.id, id: was.id, idx: 0, a: was, b: Object.assign({}, was, { typeId: 'spike_trap' }) }), swappedNew = walk();
    const floored = edit({ t: 'cell', L: L.id, x: 6, y: 5, a: Object.assign({}, L.cells[5][6]), b: M.makeCell('grass') }), flooredNew = walk();
    R.exit(); R.setReduceMotion(false);
    return { first, swapped, swappedNew, floored, flooredNew };
  });
  check('High: a changed flat object, or floor under it, shows at once', kept.first !== kept.swapped && kept.swapped !== kept.floored && kept.swapped === kept.swappedNew && kept.floored === kept.flooredNew, kept);
  await G(([tool, d]) => { Gridwalk.Editor.setTool(tool); Gridwalk.Raycaster.setDetail(d.detail, { adapt: d.adapt, rows: d.rows }); }, [toolBefore, detailBefore]);

  // ---- Sound: the choice by setting, then the preference with real clicks.
  const walkMap = async (id) => { await G((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.keyboard.press('Tab'); return until(() => Gridwalk.Raycaster.isActive()); };
  for (const [id, bed, min] of [['desert', 'wind', 1], ['coast', 'sea', 0.5]]) {
    check('sample ' + id + ' enters first person', await walkMap(id), null);
    const b = (await dbg()).ambience.beds;
    check(id + ' picks ' + bed, b[bed] >= min && b.drip === 0, b);
    await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
  }
  // The signal fire (#46) is a fire in Walk: it crackles, and two clock times draw two frames. A lantern in its place holds steady.
  for (const [id, lit] of [['signal_fire', true], ['lantern', false]]) {
    await G((t) => {
      const { Model, Editor } = Gridwalk, m = Model.makeMap({ settingId: 'castle', width: 9, height: 9 }), L = m.levels[0];
      for (let y = 1; y < 8; y++) for (let x = 1; x < 8; x++) L.cells[y][x] = Model.makeCell('stone');
      L.objects.push(Model.makeObject(t, 4, 2, 0)); Editor.setMap(m);
    }, id);
    await page.keyboard.press('Tab'); await until(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, 15000);
    const f = await G(() => {
      const R = Gridwalk.Raycaster, at = (t) => { R.pinClock(t); R.renderOnce(); return document.getElementById('fp').toDataURL(); };
      R.poke({ x: 4.5, y: 4.5, a: -Math.PI / 2, vx: 0, vy: 0 });
      const frames = [0, 137, 411, 977].map(at), again = at(0); R.pinClock(null);
      return { fire: R.debug().ambience.beds.fire, frames: new Set(frames).size, repeats: again === frames[0] };
    });
    check(id + (lit ? ' crackles and flickers' : ' neither crackles nor flickers'), f.repeats && (lit ? f.fire > 0.5 && f.frames > 1 : f.fire === 0 && f.frames === 1), f);
    await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
  }
  check('still no AudioContext after walking three samples', (await G(() => window.__acCount)) === 0, null);
  // Which settings always have the sea is setting data (#184). Walk one closed, dry room, where no water can bring the sea, and try every setting on it.
  await G(() => { const { Model, Editor } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 8, height: 8 }); for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) m.levels[0].cells[y][x] = Model.makeCell('stone'); Editor.setMap(m); });
  await page.keyboard.press('Tab');
  check('the dry room enters first person', await until(() => Gridwalk.Raycaster.isActive()), null);
  const sea = await G(() => {
    const { Model, Editor, Raycaster } = Gridwalk, map = Editor.state.map, dungeon = Model.SETTING_BY_ID.dungeon;
    const heard = () => Model.SETTINGS.map((s) => { map.settingId = s.settingId; const v = Raycaster.debug().ambience.beds.sea; return v ? s.settingId + ':' + v : ''; }).filter(Boolean).join();
    const listed = Model.SETTINGS.filter((s) => s.ambience && s.ambience.includes('sea')).map((s) => s.settingId + ':0.5').join();
    const shipped = heard(); dungeon.ambience = ['sea']; const withRow = heard(); delete dungeon.ambience; map.settingId = 'dungeon';
    const drips = Model.SETTINGS.filter((s) => { map.settingId = s.settingId; return !Raycaster.debug().ambience.beds.drip; }).map((s) => s.settingId).join(); map.settingId = 'dungeon';
    return { listed, shipped, withRow, drips };
  });
  check('in a closed dry room, the sea plays on the settings whose data lists it and no other', sea.shipped === sea.listed && /coast:0.5/.test(sea.listed) && /cove:0.5/.test(sea.listed), sea);
  check('in the same room the Lighthouse sounds like the coast, without the drips of a cave', /lighthouse:0.5/.test(sea.shipped) && /(^|,)lighthouse(,|$)/.test(sea.drips) && !/dungeon|cove/.test(sea.drips), sea.drips);
  check('a setting given the sea in its data gets it too', sea.withRow === 'dungeon:0.5,' + sea.shipped, sea.withRow);
  await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
  await page.click('#btnPrefs');
  const volOff = await page.isDisabled('#help-ambience-volume');
  check('Preferences: the volume slider is disabled while the box is off', volOff && !(await page.isChecked('#help-ambience')), null);
  await page.click('#help-ambience');
  check('ticking the box enables the slider and stores the preference', !(await page.isDisabled('#help-ambience-volume')) && (await G(() => localStorage.getItem('gridwalk.ambience'))) === '"on"', null);
  await page.screenshot({ path: 'e2e/out/a3-prefs-ambience.png' });
  check('ticking the box makes no AudioContext outside Walk', (await G(() => window.__acCount)) === 0, null);
  await page.click('.modal .foot .btn.primary, [role=dialog] .foot .btn.primary');
  check('desert enters first person with sound on', await walkMap('desert'), null);
  const amb1 = (await dbg()).ambience;
  const webAudio = await G(() => !!(window.AudioContext || window.webkitAudioContext));
  if (webAudio) {
    check('entering Walk made exactly one AudioContext', amb1.on === true && (await G(() => window.__acCount)) === 1 && amb1.state !== 'none', amb1);
    await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
    check('leaving Walk suspends it', await until(() => Gridwalk.Raycaster.debug().ambience.state === 'suspended', null, 3000), (await dbg()).ambience);
    check('walking again reuses the same AudioContext', (await walkMap('coast')) && (await G(() => window.__acCount)) === 1, null);
    await G(() => Gridwalk.Raycaster.setAmbience(false));
    check('turning it off while walking suspends it', await until(() => Gridwalk.Raycaster.debug().ambience.state === 'suspended', null, 3000), (await dbg()).ambience);
  } else {
    // A browser build without Web Audio (Playwright's WebKit on Windows): sound on must fail quietly, and Walk still works.
    check('with no Web Audio, sound on makes nothing and Walk still works', amb1.on === true && amb1.state === 'none' && (await G(() => window.__acCount)) === 0, amb1);
    E2E.skip('the four AudioContext checks (made, suspended, reused, turned off)', 'this browser build has no Web Audio');
  }
  await page.keyboard.press('Escape'); await until(() => !Gridwalk.Raycaster.isActive());
  const saved = await G(() => JSON.stringify(Gridwalk.Editor.state.map));
  check('the preference is not in the map', !/ambience/i.test(saved), null);
  const origin = new URL(await E2E.url('/')).origin;
  const outside = requests.filter((u) => !/^(data|blob):/.test(u) && new URL(u).origin !== origin);
  check('no network requests beyond the local server (every request is same-origin, data: or blob:)', outside.length === 0, outside.slice(0, 5));

  console.log('errors: ' + JSON.stringify(errors));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
