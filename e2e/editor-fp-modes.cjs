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

  // ---- Sound: the choice by setting, then the preference with real clicks.
  const walkMap = async (id) => { await G((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.keyboard.press('Tab'); return until(() => Gridwalk.Raycaster.isActive()); };
  for (const [id, bed, min] of [['desert', 'wind', 1], ['coast', 'sea', 0.5]]) {
    check('sample ' + id + ' enters first person', await walkMap(id), null);
    const b = (await dbg()).ambience.beds;
    check(id + ' picks ' + bed, b[bed] >= min && b.drip === 0, b);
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
    return { listed, shipped, withRow };
  });
  check('in a closed dry room, the sea plays on the settings whose data lists it and no other', sea.shipped === sea.listed && /coast:0.5/.test(sea.listed) && /cove:0.5/.test(sea.listed), sea);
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
