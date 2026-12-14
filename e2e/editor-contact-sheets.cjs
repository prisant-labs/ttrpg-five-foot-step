// Browser check of the phase 1 editor. Run `npm run build-legacy` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
(async () => {
  const browser = await E2E.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await page.goto('file://' + path.resolve('dist-legacy/gridwalk.html')); await page.waitForTimeout(400);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  const save = async (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
  await page.click('#new-create');
  // 1. every new object, in three styles
  for (const style of ['tactical', 'parchment', 'painted']) {
    await save('x-icons-' + style + '.png', await G((style) => {
      const { Model } = Gridwalk, items = Model.CATALOG.filter((e) => e.placement !== 'edge' && !e.creature).slice(43 - 6), cols = 13, map = Model.makeMap({ settingId: 'town', width: cols * 3 + 1, height: Math.ceil(items.length / cols) * 4 + 1 }), L = map.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
      items.forEach((e, i) => { const o = Model.makeObject(e.typeId, 1 + (i % cols) * 3, 1 + Math.floor(i / cols) * 4, 0); o.props.label = e.typeId.slice(0, 9); L.objects.push(o); });
      L.lighting.ambient = 0.9;
      return Gridwalk.Render2D.renderToCanvas(map, L, 34, { styleId: style, showLight: false }).toDataURL();
    }, style));
  }
  // 2. sprites
  await save('x-sprites.png', await G(() => {
    const ids = Gridwalk.Model.CATALOG.filter((e) => e.sprite3d.kind === 'billboard' && !e.creature).map((e) => e.typeId).slice(34), cols = 12, cv = document.createElement('canvas'); cv.width = cols * 100; cv.height = Math.ceil(ids.length / cols) * 116;
    const c = cv.getContext('2d'); c.fillStyle = '#3a3d46'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false; c.font = '11px sans-serif'; c.fillStyle = '#fff';
    ids.forEach((id, i) => { const x = (i % cols) * 100 + 4, y = Math.floor(i / cols) * 116 + 4; c.drawImage(Gridwalk.Raycaster.spriteCanvas(id), x, y, 92, 92); c.fillText(id.slice(0, 15), x, y + 106); });
    return cv.toDataURL();
  }));
  // 2b. Creatures (#37). The creature sheets are kept out of the two above (a Huge token would overlap its neighbours in the three-cell slots, and every creature added later
  // would grow them), and get sheets of their own. The two FIXED sheets hold a list written here, so adding creatures never changes them: they are compared with e2e/reference/.
  // The GROWING sheets show every creature in CATALOG and are not compared: they are for a reviewer's eyes.
  const FIXED = ['goblin', 'kobold', 'orc', 'skeleton', 'guard', 'ogre', 'hill_giant', 'hobgoblin', 'bugbear', 'gnoll', 'lizardfolk', 'zombie', 'ghoul', 'mummy', 'vampire', 'bandit', 'cultist', 'knight', 'scout', 'mage', 'commoner', 'veteran', 'troll', 'minotaur', 'stone_giant', 'frost_giant', 'fire_giant'];
  // Each creature stands at true size in its own slot, as foe, ally and neutral, labelled "Name 3" (a one-digit badge on each).
  const tokens = ({ ids, style, z, cols }) => G(({ ids, style, z, cols }) => {
    const { Model, Render2D } = Gridwalk, sw = 4, rows = Math.ceil(ids.length / cols), map = Model.makeMap({ settingId: 'dungeon', width: cols * sw * 3 + 1, height: rows * 5 + 1 }), L = map.levels[0];
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
    ids.forEach((id, i) => {
      const e = Model.CATALOG_BY_ID[id], n = e.footprint[0];
      ['foe', 'ally', 'neutral'].forEach((side, s) => { const o = Model.makeObject(id, 1 + (i % cols) * sw * 3 + s * sw, 1 + Math.floor(i / cols) * 5); if (side !== 'foe') o.props.side = side; o.props.label = e.name + ' 3'; L.objects.push(o); });
    });
    L.lighting.ambient = 0.9;
    return Render2D.renderToCanvas(map, L, z, { styleId: style, showLight: false }).toDataURL();
  }, { ids, style, z, cols });
  const sprites = (ids, cols) => G(({ ids, cols }) => {
    const cw = 64 + 128 + 20, ch = 150, cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = Math.ceil(ids.length / cols) * ch;
    const c = cv.getContext('2d'); c.fillStyle = '#3a3d46'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false; c.font = '11px sans-serif'; c.fillStyle = '#fff';
    ids.forEach((id, i) => { const x = (i % cols) * cw + 4, y = Math.floor(i / cols) * ch + 4; c.drawImage(Gridwalk.Raycaster.spriteCanvas(id, 64), x, y + 64, 64, 64); c.drawImage(Gridwalk.Raycaster.spriteCanvas(id, 128), x + 72, y, 128, 128); c.fillText(id.slice(0, 20), x, y + 142); });
    return cv.toDataURL();
  }, { ids, cols });
  await save('x-creatures-tactical.png', await tokens({ ids: FIXED, style: 'tactical', z: 34, cols: 4 }));
  await save('x-creature-sprites.png', await sprites(FIXED, 6));
  const ALL = await G(() => Gridwalk.Model.CATALOG.filter((e) => e.creature).map((e) => e.typeId));
  for (const style of ['tactical', 'parchment', 'painted']) await save('x-creatures-all-' + style + '.png', await tokens({ ids: ALL, style, z: 34, cols: 4 }));
  await save('x-creature-sprites-all.png', await sprites(ALL, 6));
  log('creatures on the sheets', { fixed: FIXED.length, all: ALL.length });
  if (FIXED.some((id) => !ALL.includes(id))) { console.error('a creature in the fixed list is not in the catalog'); process.exitCode = 1; }
  // 3. prebuilts
  await save('x-prefabs.png', await G(() => {
    const L = window.Library || null; return null;
  }) || await G(() => {
    const lib = Gridwalk.Library, cols = 8, cw = 240, ch = 250, cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = Math.ceil(lib.PREFABS.length / cols) * ch;
    const c = cv.getContext('2d'); c.fillStyle = '#16181d'; c.fillRect(0, 0, cv.width, cv.height); c.font = '13px sans-serif';
    lib.PREFABS.forEach((d, i) => { const pf = lib.get(d.id, 0, 'grass'), lv = lib.toLevel(pf), img = Gridwalk.Render2D.renderToCanvas({ settingId: 'town', gridFeetPerCell: 5, levels: [lv] }, lv, 24, { styleId: 'tactical', labels: false, showLight: false }); const x = (i % cols) * cw + 8, y = Math.floor(i / cols) * ch + 6; c.drawImage(img, x, y); c.fillStyle = '#fff'; c.fillText(d.name, x, y + ch - 20); });
    return cv.toDataURL();
  }));
  // 4. every new setting, generated, in tactical and painted
  for (const style of ['tactical', 'painted']) {
    await save('x-settings-' + style + '.png', await G((style) => {
      const ids = Gridwalk.Model.SETTINGS.slice(7).map((s) => s.settingId), cols = 7, cell = 300, cv = document.createElement('canvas'); cv.width = cols * cell; cv.height = Math.ceil(ids.length / cols) * (cell + 18);
      const c = cv.getContext('2d'); c.fillStyle = '#101114'; c.fillRect(0, 0, cv.width, cv.height); c.font = '13px sans-serif';
      ids.forEach((id, i) => { const m = Gridwalk.Generators.newMap(id, 'show', { levels: Gridwalk.Generators.defaultLevels(id) }), L = m.levels.find((l) => l.objects.some((o) => o.typeId === 'player_start')), img = Gridwalk.Render2D.renderToCanvas(m, L, 10, { styleId: style, labels: false }); const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18); c.drawImage(img, x, y, cell, cell * img.height / img.width); c.fillStyle = '#fff'; c.fillText(id, x + 4, y + cell + 13); });
      return cv.toDataURL();
    }, style));
  }
  // 5. player copy: the dungeon sample drawn as the DM sees it and as a player would, then the real Export dialog
  const pc = await G(() => {
    const { Model, Render2D, Generators } = Gridwalk, map = Generators.sample('dungeon'), hide = (L) => ({
      secretDoors: L.edges.filter((e) => e.type === 'secret').length,
      hiddenObjects: L.objects.filter((o) => Model.CATALOG_BY_ID[o.typeId].dmOnly).length,
      labels: L.objects.filter((o) => o.props.label).length,
      notes: L.cells.flat().filter((c) => c && c.note).length,
      visibleHazards: L.objects.filter((o) => Model.CATALOG_BY_ID[o.typeId].category === 'hazard' && !Model.CATALOG_BY_ID[o.typeId].dmOnly).length,
    });
    const score = (L) => { const h = hide(L); return h.secretDoors * 3 + h.hiddenObjects + h.labels; };
    const L = map.levels.slice().sort((a, b) => score(b) - score(a))[0], P = Model.playerView(L), before = JSON.stringify(L);
    const opts = { styleId: 'tactical', showGrid: true, showLight: true, dpr: 1.5 };
    const dm = Render2D.renderToCanvas(map, L, 60, Object.assign({ labels: true }, opts)), pl = Render2D.renderToCanvas(map, P, 60, Object.assign({ labels: false }, opts));
    return { level: L.name, dm: dm.toDataURL(), player: pl.toDataURL(), dmCounts: hide(L), playerCounts: hide(P), originalUntouched: JSON.stringify(L) === before };
  });
  await save('q4-dm-copy.png', pc.dm); await save('q4-player-copy.png', pc.player);
  log('q4 level', pc.level); log('q4 dm copy counts', pc.dmCounts); log('q4 player copy counts', pc.playerCounts); log('q4 original untouched', pc.originalUntouched);
  const bad = (what) => { console.error('Q4 CHECK FAILED: ' + what); process.exitCode = 1; };
  if (!(pc.dmCounts.secretDoors > 0 && pc.dmCounts.hiddenObjects > 0)) bad('the sample level has nothing to hide, pick another sample');
  if (pc.playerCounts.secretDoors || pc.playerCounts.hiddenObjects || pc.playerCounts.labels || pc.playerCounts.notes) bad('the player view still has hidden items');
  if (!pc.originalUntouched) bad('playerView changed the level');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  const exportName = async (tick) => {
    await page.click('#btnFile'); await page.click('#btnExport');
    if (tick) await page.check('#exp-player');
    const labelsDisabled = await page.$eval('#exp-labels', (el) => el.disabled);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
    const file = path.resolve('e2e/out/q4-dialog-' + (tick ? 'player' : 'dm') + '.png'); await dl.saveAs(file);
    return { name: dl.suggestedFilename(), bytes: fs.statSync(file).size, labelsDisabled };
  };
  const dmExport = await exportName(false), plExport = await exportName(true);
  log('q4 dialog dm export', dmExport); log('q4 dialog player export', plExport);
  if (dmExport.name.includes('-player') || dmExport.labelsDisabled) bad('a normal export looks like a player copy');
  if (!/-player-\d+px\.png$/.test(plExport.name) || !plExport.labelsDisabled) bad('the player copy download name or the labels checkbox is wrong');
  if (dmExport.bytes === plExport.bytes) bad('player and DM exports have the same size, the checkbox may do nothing');
  const checks = await G(() => Gridwalk.IO.selfCheck());
  log('selfcheck', checks.map((r) => (r.ok ? 'ok ' : 'FAIL ') + r.name.slice(0, 70)));
  for (const r of checks) if (!r.ok) { console.error('SELF-CHECK FAILED: ' + r.name + ' -> ' + (r.detail || '(no detail)')); process.exitCode = 1; }
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
