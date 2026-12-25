// Browser check of the phase 1 editor. Run `npm run build` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
// The map style is chosen in the Display panel on the map (menu plan slice 3): open it, click the style, close it with Esc.
const pickStyle = async (p, id) => { await p.click('#btnStyle'); await p.click('#styleMenu .style-row[data-style="' + id + '"]'); };
const fs = require('fs'), path = require('path');
const only = process.argv[2] || 'all';
(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  await E2E.openEditor(page);
  const log = (k, v) => console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
  // A verdict the script prints also fails the run when it is false: the failure goes into errors, which sets the exit code at the end. The printed line is unchanged.
  const verdict = (name, value, ok) => { log(name, value); if (!ok) { console.error('VERDICT FAILED: ' + name + ': ' + JSON.stringify(value)); errors.push('verdict failed: ' + name); } };
  const G = (fn, arg) => page.evaluate(fn, arg);
  await E2E.repaintAll(page);
  await page.screenshot({ path: 'e2e/out/a1-picker.png' });
  await page.click('#new-blank'); await page.click('#new-create'); await page.waitForTimeout(200);
  const box = await page.locator('#cv').boundingBox();
  const cell = async (x, y) => { const v = await G(() => Gridwalk.Editor.state.view); return { x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom }; };
  const drag = async (a, b, opts = {}) => { const p = await cell(...a), q = await cell(...b); await page.mouse.move(p.x, p.y); if (opts.key) await page.keyboard.down(opts.key); await page.mouse.down(); await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 5 }); await page.mouse.move(q.x, q.y, { steps: 5 }); await page.mouse.up(); if (opts.key) await page.keyboard.up(opts.key); };
  const click = async (x, y, opts = {}) => { const p = await cell(x, y); await page.mouse.move(p.x, p.y); if (opts.key) await page.keyboard.down(opts.key); await page.mouse.down(); await page.mouse.up(); if (opts.key) await page.keyboard.up(opts.key); };
  const stats = () => G(() => { const L = Gridwalk.Editor.level(); let n = 0; for (const r of L.cells) for (const c of r) if (c) n++; return { floor: n, edges: L.edges.length, objects: L.objects.length, undo: Gridwalk.History.sizes().undo, levels: Gridwalk.Editor.state.map.levels.length }; });
  const objs = () => G(() => Gridwalk.Editor.level().objects.map((o) => [o.typeId, o.x, o.y, o.rotation, o.w, o.h]));

  // ---------- M1 + polish: tools
  await page.keyboard.press('m'); await drag([2.5, 2.5], [8.5, 6.5]);
  await page.keyboard.press('b'); await drag([9.5, 4.5], [12.5, 4.5]);
  await page.keyboard.press('w'); await drag([9.4, 4.02], [12.6, 4.1]);
  await page.keyboard.press('d'); await click(9.03, 4.5);
  await page.keyboard.press('o'); await click(3.9, 3.5);
  await page.click('.cat-item[data-type-id="barrel"] >> nth=0'); await click(5.5, 5.5); await click(7.5, 5.5);
  await page.click('.cat-item[data-type-id="torch"] >> nth=0'); await click(2.5, 2.5);
  log('built', await stats());
  // marquee select 2 barrels, move together, copy/paste, undo
  await page.keyboard.press('v');
  await drag([4.6, 4.6], [8.4, 6.4]);
  log('marquee', await G(() => Gridwalk.Editor.state.selection));
  await drag([5.5, 5.5], [5.5, 4.5]);
  log('moved-group', await objs());
  await page.keyboard.press('Control+c');
  await page.mouse.move((await cell(4.5, 6.5)).x, (await cell(4.5, 6.5)).y);
  await page.keyboard.press('Control+v'); await page.waitForTimeout(150);
  log('pasted', await objs());
  await page.keyboard.press('Control+z'); log('undo-paste', (await objs()).length);
  // single select: resize handle and rotate handle on the table
  await click(3.5, 3.5);
  const hd = async () => G(() => { const st = Gridwalk.Editor.state, o = Gridwalk.Model.findObject(Gridwalk.Editor.level(), st.selection.ids[0]), v = st.view, e = Gridwalk.Model.effSize(o); return { rx: v.ox + (o.x + e[0]) * v.zoom + 4, ry: v.oy + (o.y + e[1]) * v.zoom + 4, tx: v.ox + (o.x + e[0] / 2) * v.zoom, ty: v.oy + o.y * v.zoom - 24 }; });
  let H = await hd();
  await page.mouse.move(box.x + H.rx, box.y + H.ry); await page.mouse.down(); const q = await cell(6.5, 4.5); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up();
  log('resized', (await objs())[0]);
  H = await hd();
  await page.mouse.move(box.x + H.tx, box.y + H.ty); await page.mouse.down(); await page.mouse.move(box.x + H.tx + 120, box.y + H.ty + 40, { steps: 6 }); await page.mouse.up();
  log('rotated', (await objs())[0]);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  log('after-2-undo', (await objs())[0]);
  // a large map shown whole: a creature is a few pixels wide there, and its resize handle lies over its middle. A press on the creature moves it, and the handle outside its corner still resizes
  const small = await G(() => { const { Editor, Model } = Gridwalk, st = Editor.state, was = { ...st.view }, id = Editor.addObject(Model.makeObject('goblin', 14, 8)); Object.assign(st.view, { ox: 40, oy: 40, zoom: 7.2 }); Editor.select({ kind: 'object', ids: [id] }); return { id, was }; });
  const goblin = () => G((id) => { const o = Gridwalk.Model.findObject(Gridwalk.Editor.level(), id); return [o.x, o.y, o.w, o.h].join(); }, small.id), sizes = [];
  for (const x of [14.5, 18.5]) { await drag([x, 8.5], [x + 4, 8.5]); sizes.push(await goblin()); }
  { const p = await cell(23, 9), q = await cell(24.5, 10.5); await page.mouse.move(p.x + 6, p.y + 6); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up(); sizes.push(await goblin()); }
  verdict('small-creature', sizes.join(' | '), sizes.join(' | ') === '18,8,1,1 | 22,8,1,1 | 22,8,3,3');
  // the same for a creature beside the selected one, where the handles of the selected one lie over it: past its corner, and above it
  const beside = [];
  for (const [x, y] of [[25, 11], [23, 5]]) {
    const other = await G(([id, x, y]) => { const E = Gridwalk.Editor, b = E.addObject(Gridwalk.Model.makeObject('goblin', x, y)); E.select({ kind: 'object', ids: [id] }); return b; }, [small.id, x, y]);
    await drag([x + 0.5, y + 0.5], [x + 3.5, y + 0.5]);
    beside.push(await goblin(), await G((id) => { const o = Gridwalk.Model.findObject(Gridwalk.Editor.level(), id); return [o.x, o.y, o.w, o.h].join(); }, other));
  }
  verdict('small-creature-beside', beside.join(' | '), beside.join(' | ') === '22,8,3,3 | 28,11,1,1 | 22,8,3,3 | 26,5,1,1');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Control+z');
  await G((v) => { Object.assign(Gridwalk.Editor.state.view, v); Gridwalk.Editor.dirtyAll(); }, small.was); await click(3.5, 3.5);
  await page.keyboard.press('Escape');
  await page.mouse.move((await cell(9.03, 4.5)).x - 30, (await cell(9.03, 4.5)).y);
  await page.keyboard.press('d'); await page.mouse.move((await cell(11.5, 5.02)).x, (await cell(11.5, 5.02)).y); await page.waitForTimeout(100);
  await page.screenshot({ path: 'e2e/out/a2-edit.png', clip: { x: 276, y: 44, width: 620, height: 360 } });

  // ---------- M2: levels and linking
  await page.keyboard.press('v');
  await page.click('#rail-levels'); await page.click('#btnAddLevel'); await page.waitForTimeout(100);
  log('level-added', await G(() => ({ n: Gridwalk.Editor.state.map.levels.length, idx: Gridwalk.Editor.state.levelIndex, name: Gridwalk.Editor.level().name, elev: Gridwalk.Editor.level().elevation })));
  await page.keyboard.press('m'); await drag([2.5, 2.5], [8.5, 6.5]);
  await page.click('#btnLevel'); await page.click('#levelPick .mi[data-i="0"]'); await page.waitForTimeout(100);
  // The library follows the rail: the Objects item shows the object list.
  await page.click('#rail .ri[data-tool="object"]'); await page.click('.cat-item[data-type-id="stairs_down"] >> nth=0'); await click(7.5, 3.5);
  await page.keyboard.press('v'); await click(7.5, 3.5);
  await page.selectOption('#prop-link-object', '+new'); await page.waitForTimeout(100);
  log('linked', await G(() => { const m = Gridwalk.Editor.state.map, a = m.levels[0].objects.find((o) => o.typeId === 'stairs_down'), b = m.levels[1].objects.find((o) => o.typeId === 'stairs_up'); return { a: a && a.props, b: b && [b.x, b.y, b.props.linkedObjectId === a.id, b.props.linkedLevelId === m.levels[0].id] }; }));
  await page.click('text=Go to the other end'); await page.waitForTimeout(100);
  log('goto', await G(() => [Gridwalk.Editor.state.levelIndex, Gridwalk.Editor.state.selection]));
  await page.keyboard.press('Delete');
  const unlinked = await G(() => Gridwalk.Editor.state.map.levels[0].objects.find((o) => o.typeId === 'stairs_down').props.linkedObjectId);
  verdict('partner-unlinked', unlinked, unlinked === null);
  await page.keyboard.press('Control+z');
  const relinked = await G(() => !!Gridwalk.Editor.state.map.levels[0].objects.find((o) => o.typeId === 'stairs_down').props.linkedObjectId);
  verdict('relinked-by-undo', relinked, relinked === true);
  await page.keyboard.press('Escape');
  // The level menu: right-click the current level in the Levels panel's list. Manage levels in the level button's list opens that panel.
  await page.click('#btnLevel'); await page.click('#btnManageLevels'); await page.waitForTimeout(100);
  const panel = [await page.locator('#levelsSection').isVisible(), await page.locator('#rail-levels.open').count()];
  verdict('levels-panel', panel, panel[0] === true && panel[1] === 1);
  const lvAct = async (act) => { await page.click('#lvRows .lv.on', { button: 'right' }); await page.click('#levelMenu .mi[data-act="' + act + '"]'); await page.waitForTimeout(80); };
  await lvAct('dup');
  await lvAct('up');
  log('dup+move', await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.name + '@' + l.elevation) + ' idx ' + Gridwalk.Editor.state.levelIndex));
  await page.fill('#prop-level-w', '20'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  log('resized-level', await G(() => [Gridwalk.Editor.level().width, Gridwalk.Editor.level().cells[0].length, Gridwalk.Editor.level().height]));
  await page.locator('#prop-level-w').blur();
  await lvAct('del');
  log('deleted', await G(() => Gridwalk.Editor.state.map.levels.map((l) => l.name)));
  await page.click('#lvRows .lv >> nth=0'); await page.waitForTimeout(150);
  await page.screenshot({ path: 'e2e/out/a3-ghost.png', clip: { x: 276, y: 44, width: 620, height: 360 } });
  const full = await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)), n = (await stats()).undo;
  for (let i = 0; i < n; i++) await page.keyboard.press('Control+z');
  log('all-undone', await stats());
  for (let i = 0; i < n; i++) await page.keyboard.press('Control+y');
  const redoSame = (await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))) === full;
  verdict('redo-identical', redoSame, redoSame);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnSave')]);
  const file = path.resolve('e2e/out/' + dl.suggestedFilename()); await dl.saveAs(file);
  await page.click('#btnFile'); await page.click('#btnNew'); await page.click('#new-create');
  // Opening a file takes a moment. The page's own signal that it has loaded is the save status "Loaded", set once the loaded map is on screen.
  // The new map made just above says "New map" and has another id, so it cannot be mistaken for the loaded one. A file that never loads fails here.
  const newId = await G(() => Gridwalk.Editor.state.map.id);
  await page.setInputFiles('#fileInput', file);
  const notLoaded = await page.waitForFunction((id) => document.getElementById('stSave').textContent.startsWith('Loaded') && Gridwalk.Editor.state.map.id !== id, newId, { timeout: 15000 })
    .then(() => null, (e) => e.message.split('\n')[0]);
  if (notLoaded) verdict('file-loaded', 'The file did not load. The save status says "' + (await G(() => document.getElementById('stSave').textContent)) + '". ' + notLoaded, false);
  const fileSame = (await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))) === full;
  verdict('file-roundtrip-identical', fileSame, fileSame);

  // ---------- self-check (includes generators + samples)
  const checks = await G(() => Gridwalk.IO.selfCheck());
  log('selfcheck', checks.map((r) => (r.ok ? 'ok ' : 'FAIL ') + r.name + (r.detail ? ' -> ' + r.detail : '')));
  for (const r of checks) if (!r.ok) { console.error('SELF-CHECK FAILED: ' + r.name + ' -> ' + (r.detail || '(no detail)')); process.exitCode = 1; }
  // 13 entries at the start line of the modernization run on 2026-12-18, and 14 since "Every object draws" (#347). A new self-check entry must update this number, so that an entry that silently disappears is noticed.
  verdict('selfcheck-count', checks.length, checks.length === 14);

  // ---------- samples: screenshots in both styles, JSON files out
  for (const id of ['dungeon', 'ship', 'village']) {
    const json = await G((i) => { const m = Gridwalk.Generators.sample(i); Gridwalk.Editor.setMap(m); return JSON.stringify(Gridwalk.Model.serialize(m)); }, id);
    fs.writeFileSync('e2e/out/sample-' + id + '.json', json);
    await page.waitForTimeout(250);
    if (id === 'dungeon') await E2E.repaintAll(page); // b-dungeon-tactical.png is compared; the ship and village shots are not
    await page.screenshot({ path: 'e2e/out/b-' + id + '-tactical.png' });
  }
  await pickStyle(page, 'parchment'); await page.waitForTimeout(300);
  await page.screenshot({ path: 'e2e/out/b-village-parchment.png' });
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await page.waitForTimeout(300);
  await page.screenshot({ path: 'e2e/out/b-dungeon-parchment.png' });
  await page.mouse.move(box.x + 400, box.y + 300); await page.mouse.wheel(0, -700); await page.waitForTimeout(700);
  await page.screenshot({ path: 'e2e/out/b-dungeon-parchment-zoom.png' });
  await pickStyle(page, 'tactical'); await page.waitForTimeout(400);
  await page.screenshot({ path: 'e2e/out/b-dungeon-tactical-zoom.png' });
  await page.keyboard.press('0'); await page.waitForTimeout(200);
  // other settings
  for (const s of ['dwarven', 'elven', 'city', 'town']) { await G((sid) => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap(sid, 'shot-1', { levels: 1 })), s); await page.waitForTimeout(250); if (s === 'dwarven') await E2E.repaintAll(page); /* only c-dwarven.png is compared */ await page.screenshot({ path: 'e2e/out/c-' + s + '.png', clip: { x: 276, y: 44, width: 896, height: 830 } }); }

  // ---------- export PNG
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.click('#btnFile'); await page.click('#btnExport'); await page.selectOption('#exp-ppc', '32'); await page.selectOption('#exp-style', 'parchment');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
  const png = path.resolve('e2e/out/export.png'); await dl2.saveAs(png);
  log('export', [dl2.suggestedFilename(), fs.statSync(png).size]);

  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.pinClock(0); }); // pinClock(0): torch flicker and the water ripple hold their first moment (the plain water texture), so a screenshot never depends on when it is taken
  // ---------- M3 first person
  await page.keyboard.press('Tab'); await page.waitForTimeout(900);
  log('fp', await G(() => Object.assign({ mode: Gridwalk.Editor.state.mode }, Gridwalk.Raycaster.debug())));
  // The view fades in on entry and on a level change; a slow machine may still be fading after a fixed wait.
  await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); 
  await E2E.repaintAll(page);
  await page.screenshot({ path: 'e2e/out/d1-fp-start.png' });
  const p0 = await G(() => Gridwalk.Raycaster.debug());
  await page.keyboard.down('w'); await page.waitForTimeout(700); await page.keyboard.up('w');
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight');
  await page.keyboard.down('w'); await page.waitForTimeout(900); await page.keyboard.up('w');
  const p1 = await G(() => Gridwalk.Raycaster.debug());
  log('walked', [p0.x.toFixed(2), p0.y.toFixed(2), '->', p1.x.toFixed(2), p1.y.toFixed(2), 'fps', Math.round(p1.fps), p1.W + 'x' + p1.H]);
  await page.screenshot({ path: 'e2e/out/d2-fp-walk.png' });
  // collision: every position reached must be standable; walk into walls for a while in several directions
  for (const a of [0, 1.57, 3.14, 4.71]) { await G((ang) => Gridwalk.Raycaster.poke({ a: ang }), a); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); }
  const standable = await G(() => { const d = Gridwalk.Raycaster.debug(); return Gridwalk.Raycaster.canStand(d.x, d.y); });
  verdict('still-standable', standable, standable === true);
  // teleport onto a linked connector and use it
  log('use-connector', await G(() => { const m = Gridwalk.Editor.state.map, d = Gridwalk.Raycaster.debug(), L = m.levels[d.level], c = L.objects.find((o) => o.props.linkedObjectId); Gridwalk.Raycaster.poke({ x: c.x + 0.5, y: c.y + 0.5 }); Gridwalk.Raycaster.use(); const d2 = Gridwalk.Raycaster.debug(); return [c.typeId, 'level', d.level, '->', d2.level, d2.x, d2.y]; }));
  await page.waitForTimeout(600);
  // The view fades in on entry and on a level change; a slow machine may still be fading after a fixed wait.
  await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); 
  await E2E.repaintAll(page);
  await page.screenshot({ path: 'e2e/out/d3-fp-level2.png' });
  log('render-ms', await G(() => { let t = 0; for (let i = 0; i < 40; i++) t += Gridwalk.Raycaster.renderOnce(); const d = Gridwalk.Raycaster.debug(); return [(t / 40).toFixed(2), d.W + 'x' + d.H]; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const back = await G(() => [Gridwalk.Editor.state.mode, Gridwalk.Editor.state.levelIndex, Gridwalk.Raycaster.isActive()]);
  verdict('back-in-editor', back, back[0] === '2d' && back[2] === false);
  // ship + village first person shots
  for (const id of ['ship', 'village']) { await G((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.waitForTimeout(200); await page.keyboard.press('Tab'); await page.waitForTimeout(700); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }).catch(() => {}); await page.screenshot({ path: 'e2e/out/d4-fp-' + id + '.png' }); log('fp-' + id, await G(() => Gridwalk.Raycaster.debug())); await page.keyboard.press('Tab'); await page.waitForTimeout(200); }

  // ---------- New map with a setting that names no generator (issue #253): the dialog says so and stays open. No setting is like this today, so the page changes one.
  await G(() => { const d = Gridwalk.Model.SETTINGS.find((s) => s.settingId === 'tavern'); window.__gen = d.generator; d.generator = { algo: 'none', params: {} }; Gridwalk.UI.openNewMap(); });
  const beforeName = await G(() => Gridwalk.Editor.state.map.name);
  await page.click('.setting-card[data-setting="tavern"]'); await page.click('#new-create'); await page.waitForTimeout(200);
  const noGen = await G(() => ({ open: !document.getElementById('modalRoot').hidden, banner: [...document.querySelectorAll('.toast.error')].map((e) => e.textContent), map: Gridwalk.Editor.state.map.name }));
  verdict('new-map-no-generator', noGen, noGen.open && noGen.map === beforeName && noGen.banner.length === 1 && /has no starter layout\. Choose Blank canvas/.test(noGen.banner[0]));
  // A share link to such a setting is refused, not opened and crashed.
  await G(() => { document.querySelector('.toast.error').click(); location.hash = 'v=2&s=tavern&seed=x&w=24&h=20&l=1&d=normal&z=normal'; }); await page.waitForTimeout(300);
  const noGenLink = await G(() => ({ banner: [...document.querySelectorAll('.toast.error')].map((e) => e.textContent), map: Gridwalk.Editor.state.map.name }));
  verdict('link-no-generator', noGenLink, noGenLink.map === beforeName && noGenLink.banner[0] === 'Could not open that link: the setting has no map generator.');
  await G(() => { Gridwalk.Model.SETTINGS.find((s) => s.settingId === 'tavern').generator = window.__gen; document.querySelector('.toast.error').click(); });
  await page.click('#new-create'); await page.waitForTimeout(300);
  const withGen = await G(() => ({ open: !document.getElementById('modalRoot').hidden, setting: Gridwalk.Editor.state.map.settingId }));
  verdict('new-map-with-generator', withGen, !withGen.open && withGen.setting === 'tavern');
  // The Map panel's Generate button says so too, and leaves the map alone.
  await page.click('#rail-map');
  const mapPanel = await G(() => { const d = Gridwalk.Model.SETTINGS.find((s) => s.settingId === 'tavern'), before = Gridwalk.IO.toJSON(Gridwalk.Editor.state.map); d.generator = { algo: 'none', params: {} }; try { [...document.querySelectorAll('#mapProps button')].find((b) => b.textContent === 'Generate starter layout').click(); } finally { d.generator = window.__gen; } return { banner: [...document.querySelectorAll('.toast.error')].map((e) => e.textContent), same: before === Gridwalk.IO.toJSON(Gridwalk.Editor.state.map) }; });
  verdict('map-panel-no-generator', mapPanel, mapPanel.same && mapPanel.banner[0] === 'The Tavern and inn setting has no starter layout.');
  await G(() => document.querySelector('.toast.error').click());

  // ---------- A map whose setting this version does not know (issue #295): the id survives an edit and a save, the page says it is unknown, and every view draws it as a dungeon.
  // "constructor" is a name every object inherits, so a plain table lookup would find a function.
  for (const id of ['future_setting', 'constructor']) {
    const before = errors.length;
    const loaded = await G((id) => {
      const m = JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Generators.sample('dungeon'))); m.settingId = id; m.name = 'From a newer version';
      return Gridwalk.IO.loadText(JSON.stringify(m), 'newer.json');
    }, id);
    const said = await G(() => document.getElementById('status').innerText); // a plain notice shows on the line along the bottom
    verdict('unknown-setting-loads ' + id, said, loaded && said.includes('Unknown setting "' + id + '" kept.'));
    const saved = await G(() => { Gridwalk.Editor.setProp(null, 'name', 'Edited'); return JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)); });
    verdict('unknown-setting-saved ' + id, [saved.name, saved.settingId], saved.name === 'Edited' && saved.settingId === id);
    await page.click('#btnSettingPart'); await page.waitForTimeout(200);
    const shown = await G(() => ({ chip: document.getElementById('mapChipSetting').textContent, line: document.getElementById('setcapLine').textContent, on: document.querySelectorAll('#settingMenu .setting-card.on').length }));
    verdict('unknown-setting-shown ' + id, shown, shown.chip === 'Unknown setting' && shown.line.includes(id) && shown.on === 0);
    if (id === 'future_setting') await page.screenshot({ path: 'e2e/out/z1-unknown-setting.png' });
    await page.keyboard.press('Escape');
    const drawn = await G((id) => Object.keys(Gridwalk.Render2D.STYLES).map((styleId) => { const m = Gridwalk.Editor.state.map, as = (sid) => { const c = Gridwalk.Render2D.renderToCanvas(Object.assign({}, m, { settingId: sid }), m.levels[0], 20, { styleId }); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; }, a = as(id), b = as('dungeon'); let far = a.length === b.length ? 0 : -1; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8) far++; return far; }), id);
    verdict('unknown-setting-drawn ' + id, drawn, drawn.length >= 3 && drawn.every((far) => far === 0)); // colour values more than 8 levels from Dungeon's; two GPU draws of one map differ by a level or two
    await G(() => Gridwalk.UI.focusMap()); await page.keyboard.press('Tab'); await page.waitForTimeout(700);
    const walk = await G(() => Gridwalk.Raycaster.isActive()); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const bad = errors.slice(before).filter((e) => !/^(warning|verdict failed)/.test(e)); verdict('unknown-setting-walk ' + id, { walk, bad }, walk && !bad.length);
    const picker = await G(() => { Gridwalk.UI.openNewMap(); const v = document.getElementById('new-setting').value, on = document.querySelector('#modalRoot .setting-card.on'); Gridwalk.UI.closeModal(); return [v, on && on.dataset.setting]; });
    verdict('unknown-setting-new-map ' + id, picker, picker[0] === 'dungeon' && picker[1] === 'dungeon');
    // Picking Dungeon by hand is a real change, and undo brings the unknown setting back.
    const swap = await G(() => { const s = () => Gridwalk.Editor.state.map.settingId, a = s(); Gridwalk.Editor.setSetting('dungeon'); const b = s(); Gridwalk.Editor.undo(); return [a, b, s()]; });
    verdict('unknown-setting-replaced-and-undone ' + id, swap, swap[0] === id && swap[1] === 'dungeon' && swap[2] === id);
    await G(() => document.querySelectorAll('.toast').forEach((t) => t.click()));
  }

  // ---------- Undo and Redo show the level their step belongs to, and say so when the view moves
  // go() runs one action and gives the level on screen, its zoom and place, the selection, and what the status line said ("-" when it said nothing).
  await G(() => {
    const { Editor, UI } = Gridwalk;
    window.go = (act) => {
      UI.toast('quiet'); const v0 = JSON.stringify(Editor.state.view);
      if (typeof act === 'string') document.getElementById(act).click(); else act();
      const s = Editor.state, said = document.getElementById('status').innerText;
      return [Editor.level().name, s.map.levels[s.levelIndex].id === s.levelId, said.includes('quiet') ? '-' : (/(Undo|Redo) took you to .*?\./.exec(said) || ['?'])[0], JSON.stringify(s.view) === v0, s.selection];
    };
    window.fresh = () => { // First (12 by 12), Second (20 by 15), Third (12 by 12), each with floor; First is on screen
      const M = Gridwalk.Model, L = (name, w, h) => { const l = M.makeLevel({ name, width: w, height: h }); for (const r of l.cells) r.fill(null).forEach((_, x) => { r[x] = M.makeCell('stone_floor'); }); return l; };
      const m = M.makeMap({}); m.levels = [L('First', 12, 12), L('Second', 20, 15), L('Third', 12, 12)]; Editor.setMap(m); Editor.setLevel(0);
    };
  });
  const undoCase = async (name, fn, want) => { const got = await G(fn); verdict('undo-level ' + name, got, JSON.stringify(got) === JSON.stringify(want)); };
  await undoCase('edit on the level on screen', () => { fresh(); const E = Gridwalk.Editor; E.updateCell(2, 2, (c) => { c.note = 'a'; }); return [go('btnUndo'), go('btnRedo')]; },
    [['First', true, '-', true, null], ['First', true, '-', true, null]]);
  await undoCase('edit on another level', () => { fresh(); const E = Gridwalk.Editor; E.updateCell(2, 2, (c) => { c.note = 'a'; }); E.setLevel(2); E.select({ kind: 'cell', x: 5, y: 5 }); const u = go('btnUndo'); E.setLevel(2); return [u, go('btnRedo')]; },
    [['First', true, 'Undo took you to First.', true, null], ['First', true, 'Redo took you to First.', true, null]]);
  await undoCase('a level of another size is fitted, as from the list', () => { fresh(); const E = Gridwalk.Editor; E.updateCell(2, 2, (c) => { c.note = 'a'; }); E.setLevel(1); const u = go('btnUndo'), v = JSON.stringify(E.state.view); E.setLevel(1); E.setLevel(0); return [u.slice(0, 4), v === JSON.stringify(E.state.view)]; },
    [['First', true, 'Undo took you to First.', false], true]);
  await undoCase('Delete', () => { fresh(); const E = Gridwalk.Editor; E.setLevel(1); E.deleteLevel(); E.setLevel(1); return [go('btnUndo').slice(0, 3), go('btnRedo').slice(0, 3)]; },
    [['Second', true, 'Undo took you to Second.'], ['First', true, 'Redo took you to First.']]);
  await undoCase('Delete of the first level', () => { fresh(); Gridwalk.Editor.deleteLevel(); return go('btnUndo').slice(0, 3); }, ['First', true, 'Undo took you to First.']);
  await undoCase('Add level', () => { fresh(); Gridwalk.Editor.addLevel(); return [go('btnUndo'), go('btnRedo')]; },
    [['First', true, 'Undo took you to First.', true, null], ['Level 4', true, 'Redo took you to Level 4.', true, null]]);
  await undoCase('Duplicate', () => { fresh(); Gridwalk.Editor.duplicateLevel(); return [go('btnUndo'), go('btnRedo')]; },
    [['First', true, 'Undo took you to First.', true, null], ['First copy', true, 'Redo took you to First copy.', true, null]]);
  await undoCase('rename', () => { fresh(); const E = Gridwalk.Editor; E.setProp(E.state.levelId, 'name', 'Crypt'); const a = [go('btnUndo'), go('btnRedo')]; E.setLevel(2); return [...a, go('btnUndo')]; },
    [['First', true, '-', true, null], ['Crypt', true, '-', true, null], ['First', true, 'Undo took you to First.', true, null]]);
  await undoCase('reorder', () => { fresh(); const E = Gridwalk.Editor; E.moveLevel(1); const a = [go('btnUndo'), go('btnRedo')]; E.setLevel(2); return [...a, go('btnUndo')]; },
    [['First', true, '-', true, null], ['First', true, '-', true, null], ['First', true, 'Undo took you to First.', true, null]]);
  await undoCase('linked stairs touch two levels', () => { fresh(); const E = Gridwalk.Editor, ids = E.state.map.levels.map((l) => l.id), o = Gridwalk.Model.makeObject('stairs_down', 3, 3, 0); E.addObject(o); E.createCounterpart(o.id, ids[2]); const a = go('btnUndo'); go('btnRedo'); E.setLevel(2); return [a, go('btnUndo'), E.state.map.levels[2].objects.length]; },
    [['First', true, '-', true, null], ['First', true, 'Undo took you to First.', true, null], 0]);
  await undoCase('Generate starter layout, from the second level', () => { fresh(); const E = Gridwalk.Editor; E.setLevel(1); E.generate('u', { levels: 2 }); const u = go('btnUndo').slice(0, 3), r = go('btnRedo'); return [u, r[1], E.state.levelIndex]; },
    [['Second', true, 'Undo took you to Second.'], true, 0]);
  await undoCase('a map-wide change moves nothing', () => { fresh(); const E = Gridwalk.Editor; E.setProp(null, 'name', 'New name'); E.setLevel(2); return go('btnUndo'); }, ['Third', true, '-', true, null]);

  // ---------- perf of the cached 2D layer
  log('perf2d', await G(() => {
    const { Editor, Render2D, Generators } = Gridwalk; const m = Generators.sample('dungeon'); Editor.setMap(m);
    const cv = document.getElementById('cv'), c = cv.getContext('2d'), cache = Render2D.createCache();
    const scene = (sid) => ({ map: m, level: m.levels[0], pxPerCell: 28, originX: 40, originY: 20, dpr: 1, styleId: sid, showGrid: true, showLight: true, overlay: {} });
    const time = (fn, n) => { const t = performance.now(); for (let i = 0; i < n; i++) fn(); c.getImageData(0, 0, 1, 1); return +((performance.now() - t) / n).toFixed(2); };
    const out = {};
    for (const sid of ['tactical', 'parchment']) { const s = scene(sid); out[sid + '-full'] = time(() => cache.present(c, cv.width, cv.height, s, 'all', false), 8); out[sid + '-hover'] = time(() => { cache.present(c, cv.width, cv.height, s, null, false); Render2D.drawOverlay(c, cv.width, cv.height, s); }, 40); out[sid + '-edit'] = time(() => cache.present(c, cv.width, cv.height, s, { x0: 5, y0: 5, x1: 5, y1: 5 }, false), 8); }
    out.objects = m.levels.map((l) => l.objects.length);
    return out;
  }));
  log('console-errors', errors);
  await browser.close();
  if (errors.some((e) => !e.startsWith('warning'))) process.exitCode = 1; // warnings are printed, only errors fail the run
})().catch((e) => { console.error('TEST FAILED', e); process.exit(1); });
