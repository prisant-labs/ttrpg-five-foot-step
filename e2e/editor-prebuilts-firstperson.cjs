// Browser check of the phase 1 editor. Run `npm run build` first (npm run e2e does). Prints results and writes screenshots to e2e/out/.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium). Not the headless shell: it hangs and grows to about 8 GB in first person on Linux.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
(async () => {
  const browser = await E2E.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await E2E.openEditor(page);
  const G = (fn, a) => page.evaluate(fn, a), log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  // A verdict the script prints also fails the run when it is false: the failure goes into errors, which sets the exit code at the end. The printed line is unchanged.
  const verdict = (name, value, ok) => { log(name, value); if (!ok) { console.error('VERDICT FAILED: ' + name + ': ' + JSON.stringify(value)); errors.push('verdict failed: ' + name); } };
  await page.screenshot({ path: 'e2e/out/y1-newmap.png' });
  log('setting-cards', await page.locator('.setting-card').count());
  await page.click('.setting-card:has-text("Deep forest")'); await page.fill('#new-seed', 'demo'); await page.selectOption('#new-density', 'busy');
  await page.click('#new-create'); await page.waitForTimeout(700);
  log('map', await G(() => { const m = Gridwalk.Editor.state.map; return [m.settingId, m.levels.length, m.levels[0].objects.length]; }));
  // the rail's Prebuilts item shows the prebuilts: pick a tavern, stamp it, undo it
  await page.click('#rail .ri[data-tool="prefab"]'); await page.waitForTimeout(500);
  await page.click('#catalog .sub-head:has-text("Rooms")'); await page.waitForTimeout(200); // the prebuilt groups start folded (H2)
  log('prefab-items', await page.locator('.cat-item.pre').count());
  await E2E.repaintAll(page);
  await page.screenshot({ path: 'e2e/out/y2-prebuilts.png' });
  await page.click('.cat-item.pre:has-text("Tavern common room")');
  const box = await page.locator('#cv').boundingBox(), before = await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(200);
  await page.keyboard.press('r'); await page.waitForTimeout(200);
  await page.screenshot({ path: 'e2e/out/y3-ghost.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(400);
  const after = await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const stamped = [after !== before, await G(() => Gridwalk.Editor.state.map.levels[0].objects.filter((o) => o.typeId === 'keg_rack').length), await G(() => Gridwalk.History.sizes())];
  verdict('stamped', stamped, stamped[0] === true); // only the first value is a verdict; the count and sizes are measurements
  await E2E.repaintAll(page);
  await page.screenshot({ path: 'e2e/out/y4-stamped.png', clip: { x: 276, y: 44, width: 896, height: 830 } });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  const undone = (await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)))) === before;
  verdict('undo-restores', undone, undone);
  await page.keyboard.press('Control+y');
  const redone = (await G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)))) === after;
  verdict('redo-restores', redone, redone);
  const trip = await G(() => Gridwalk.Model.roundTripOk(Gridwalk.Editor.state.map));
  verdict('roundtrip', trip, trip === true);
  // generate panel options, in the Map panel
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(box.x + 6, box.y + 6);
  await page.click('#rail-map'); await page.waitForTimeout(100);
  log('gen-controls', [await page.locator('#gen-density').count(), await page.locator('#gen-hazards').count()]);
  // First person draws at a row count that depends on machine speed. Pin today's look (Normal, 380 rows, the size every reference screenshot was taken at) so screenshots match on any machine.
  await G(() => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Raycaster.pinClock(0); }); // pinClock(0): torch flicker and the water ripple hold their first moment (the plain water texture), so a screenshot never depends on when it is taken
  // first person in a handful of new settings
  for (const id of ['forest', 'tundra', 'tower', 'graveyard', 'volcanic', 'coast', 'castle', 'icecave']) {
    await G((id) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(id) && Gridwalk.Generators.SAMPLES.some((s) => s.id === id) ? Gridwalk.Generators.sample(id) : Gridwalk.Generators.newMap(id, 'fp', { levels: 1 })), id);
    await page.keyboard.press('Tab'); await page.waitForTimeout(900);
    await G(() => { const d = Gridwalk.Raycaster.debug(); let best = null; for (let a = 0; a < 6.28; a += 0.4) { let n = 0; while (n < 12 && Gridwalk.Raycaster.canStand(d.x + Math.cos(a) * n * 0.5, d.y + Math.sin(a) * n * 0.5)) n++; if (!best || n > best.n) best = { a, n }; } Gridwalk.Raycaster.poke({ a: best.a }); });
    await page.waitForTimeout(700);
    await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); if (id === 'tower') await E2E.repaintAll(page); /* only y-fp-tower.png is compared */ await page.screenshot({ path: 'e2e/out/y-fp-' + id + '.png' });
    log('fp-' + id, await G(() => { const d = Gridwalk.Raycaster.debug(); return [Math.round(d.fps), d.sprites]; }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  }
  // ---- Q1: share links. Each scenario gets its own browser context, so the autosave and the clipboard stay separate. ----
  const SITE = 'https://projects.prisantlabs.com/ttrpg-five-foot-step/';
  let failures = 0;
  const check = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' ' + JSON.stringify(extra))); if (!cond) failures++; };
  // Every page opens over HTTP. p1 (opts.hosted) is told it runs inside a hosting viewer, the way the editor's own check does (window.claude is set, see shareBase() in
  // src/editor/ui.js): the Share link then points at the public site and the dialog says so. These are the two Share link checks that a file: page used to hold (R1.3 F3;
  // the owner's answer to OD-12 ends the one-file copy opened from disk). p1 is the source of q1-share-dialog.png.
  const open = async (hash, setup, opts) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), pg = await ctx.newPage(), dialogs = [];
    pg.on('console', (m) => { if (m.type() === 'error') errors.push('[q1] ' + m.text().slice(0, 300)); });
    pg.on('pageerror', (e) => errors.push('[q1] pageerror: ' + e.message));
    pg.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
    pg.dialogs = dialogs; pg.ctx = ctx;
    if (setup) await setup(pg);
    if (opts && opts.hosted) await pg.addInitScript(() => { window.claude = {}; });
    // hash null: no hash at all; hash '': a bare '#'
    await E2E.openEditor(pg, { path: '/' + (hash == null ? '' : '#' + hash) });
    return pg;
  };
  // the map as the link rule compares it: everything except id and name
  const shapeIn = (pg) => pg.evaluate(() => { const c = Gridwalk.Model.canonical(Gridwalk.Editor.state.map); c.id = ''; c.name = ''; return JSON.stringify(c); });
  const shapeOfLink = (pg, hash) => pg.evaluate((h) => { const r = Gridwalk.Generators.decodeLink('#' + h); const c = Gridwalk.Model.canonical(Gridwalk.Generators.mapFromLink(r.params)); c.id = ''; c.name = ''; return JSON.stringify(c); }, hash);
  const pickerOpen = (pg) => pg.evaluate(() => !document.getElementById('modalRoot').hidden && !!document.querySelector('.setting-card'));
  const modalText = (pg) => pg.evaluate(() => (document.getElementById('modalRoot').hidden ? '' : document.getElementById('modalRoot').innerText));
  const openShare = async (pg) => { await pg.click('#btnShare'); await pg.click('.share-way[data-way="link"] b'); await pg.waitForFunction(() => /^http/.test(document.getElementById('share-link').value) && ![...document.querySelectorAll('.share-size')].some((e) => /making/.test(e.textContent))); return pg.evaluate(() => { const b = document.getElementById('share-body'); const f = document.getElementById('share-link'); return { kase: b && b.dataset.case, hasLink: b && b.dataset.hasLink, link: f ? f.value : '', text: b ? b.innerText : '' }; }); };
  const closeModal = async (pg) => { await pg.keyboard.press('Escape'); await pg.evaluate(() => { const r = document.getElementById('modalRoot'); if (!r.hidden) r.querySelector('.foot button').click(); }); await pg.waitForTimeout(150); };
  const hashOf = (link) => link.slice(link.indexOf('#') + 1);
  // what a map link carries, read with Node's own zlib (docs/SCHEMA.md, "Map links"): [version, schema, name, setting, feet, seed, levels]
  const unpacked = (link) => (/#map=1\./.test(link) ? JSON.parse(require('zlib').inflateSync(Buffer.from(link.slice(link.indexOf('#map=1.') + 7), 'base64url')).toString('utf8')) : null);

  // 1. a link opened as the page loads: non-default setting and seed, written by hand
  const LINK1 = 'v=3&s=crypt&seed=old%20keep&w=28&h=24&l=2&d=busy&z=many';
  const p1 = await open(LINK1, null, { hosted: true });
  check('link: map equals the regenerated map', (await shapeIn(p1)) === (await shapeOfLink(p1, LINK1)));
  check('link: Gridwalk.IO.toJSON of the open map equals the core regeneration, id and name included', await p1.evaluate((h) => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map) === Gridwalk.IO.toJSON(Gridwalk.Generators.mapFromLink(Gridwalk.Generators.decodeLink('#' + h).params)), LINK1));
  check('link: the map is the crypt, two levels, seed "old keep"', JSON.stringify(await p1.evaluate(() => { const m = Gridwalk.Editor.state.map; return [m.settingId, m.levels.length, m.seed, m.levels[0].width, m.levels[0].height]; })) === JSON.stringify(['crypt', 2, 'old keep', 28, 24]));
  check('link: the setting picker did not open', !(await pickerOpen(p1)));
  check('link: the hash was cleared', (await p1.evaluate(() => location.hash)) === '');
  check('link: the address bar has no hash left', !(await p1.evaluate(() => location.href)).includes('#'));
  const s1 = await openShare(p1);
  check('share: exact case with a link', s1.kase === 'exact' && s1.hasLink === 'yes', s1);
  check('share: in a hosting viewer the link points at the public site', s1.link === SITE + '#' + LINK1, s1.link);
  // the second Share link check: the public-site wording, on the same page
  check('share: says it opens the public site', /public Five Foot Step site/.test(s1.text), s1.text);
  check('share: says anyone gets this exact map', /Anyone who opens this link gets this exact\smap\./.test(s1.text), s1.text);
  await E2E.repaintAll(p1);
  await p1.screenshot({ path: 'e2e/out/q1-share-dialog.png' });
  await p1.click('#share-copy');
  const answer = () => p1.evaluate(() => document.getElementById('stTool').textContent + ' ' + document.getElementById('modalRoot').textContent);
  await p1.waitForFunction(() => /Link copied/.test(document.getElementById('stTool').textContent) || /Selected for you/.test(document.getElementById('modalRoot').textContent), null, { timeout: 5000 }).catch(() => {}); // the words come after the clipboard answers
  check('share: Copy link answers (copied, or selected for Ctrl+C when the clipboard is blocked)', /Link copied|Selected for you/.test(await answer()), await p1.locator('#stTool').innerText());
  await closeModal(p1);
  // edit one cell, then share again: the game master's link is now a map link that carries the edit (the link to the original layout is in editor-map-link)
  await p1.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'edited by the test'; }); return; } });
  const s1b = await openShare(p1);
  check('share: edited case after changing one cell', s1b.kase === 'edited' && s1b.hasLink === 'yes', s1b);
  const d1b = unpacked(s1b.link);
  check('share: the edited link is a map link that carries the edit, the setting and the seed', !!d1b && d1b[3] === 'crypt' && d1b[5] === 'old keep' && d1b[6].length === 2 && JSON.stringify(d1b).includes('edited by the test'), s1b.link);
  check('share: edited wording', /carries every level and every edit/.test(s1b.text) && !/original layout/.test(s1b.text), s1b.text);
  await p1.screenshot({ path: 'e2e/out/q1-share-dialog-edited.png' });
  await closeModal(p1);
  // undo the edit: the map matches the link again, so it is exact again
  await p1.keyboard.press('Control+z'); await p1.waitForTimeout(150);
  check('share: exact again after undoing the edit', (await openShare(p1)).kase === 'exact');
  await closeModal(p1);
  log('selfcheck', await p1.evaluate(() => Gridwalk.IO.selfCheck().filter((r) => !r.ok)));
  check('self-check: every entry passes, including the share link entry', (await p1.evaluate(() => { const r = Gridwalk.IO.selfCheck(); return r.length > 0 && r.every((x) => x.ok) && r.some((x) => x.name === 'A share link reproduces its map'); })));
  await p1.ctx.close();

  // 1b. the same Share checks on a page served over HTTP: the link points at the page itself, and there is no public-site note
  {
    const ph = await open(LINK1);
    check('http link: map equals the regenerated map', (await shapeIn(ph)) === (await shapeOfLink(ph, LINK1)));
    const sh1 = await openShare(ph);
    check('http share: exact case with a link', sh1.kase === 'exact' && sh1.hasLink === 'yes', sh1);
    check('http share: the link points at the page itself (the local server), not at the public site', sh1.link === (await E2E.url('/')) + '#' + LINK1, sh1.link);
    check('http share: no public-site note', !/public Five Foot Step site/.test(sh1.text), sh1.text);
    check('http share: says anyone gets this exact map', /Anyone who opens this link gets this exact\smap\./.test(sh1.text), sh1.text);
    await ph.ctx.close();
  }

  // 2. a map made by the generator panel, with non-default density, hazards and levels
  const p2 = await open();
  await p2.click('.setting-card:has-text("Dungeon")'); await p2.click('#new-create'); await p2.waitForTimeout(400);
  await p2.keyboard.press('Escape'); await p2.keyboard.press('v'); { const b = await p2.locator('#cv').boundingBox(); await p2.mouse.click(b.x + 6, b.y + 6); }
  await p2.click('#rail-map'); await p2.waitForTimeout(100);
  await p2.fill('#gen-seed', 'gen panel test'); await p2.selectOption('#gen-levels', '2'); await p2.selectOption('#gen-density', 'busy'); await p2.selectOption('#gen-hazards', 'many');
  await p2.click('text=Generate starter layout'); await p2.waitForTimeout(500);
  const s2 = await openShare(p2);
  check('panel map: share gives the exact case', s2.kase === 'exact' && s2.hasLink === 'yes', s2);
  check('panel map: the link carries the panel options', /seed=gen%20panel%20test&w=30&h=30&l=2&d=busy&z=many$/.test(s2.link), s2.link);
  await closeModal(p2);
  const mapShape2 = await shapeIn(p2);
  const p2b = await open(hashOf(s2.link));
  check('panel map: the link opens the same map in a fresh page', (await shapeIn(p2b)) === mapShape2);
  await p2b.ctx.close();
  // lose the remembered options by loading the same JSON as a file would: recoverLink alone must still find the link
  await p2.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Model.migrate(JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))));
  const s2c = await openShare(p2);
  check('panel map: still exact after a save and load, with no memory of the panel', s2c.kase === 'exact' && hashOf(s2c.link) === hashOf(s2.link), s2c);
  await p2.ctx.close();

  // 3. a map made by the new-map dialog
  const p3 = await open();
  await p3.click('.setting-card:has-text("Deep forest")'); await p3.fill('#new-seed', 'dialog seed'); await p3.fill('#new-width', '36'); await p3.fill('#new-height', '28');
  await p3.selectOption('#new-density', 'sparse'); await p3.selectOption('#new-hazards', 'none'); await p3.fill('#new-name', 'My renamed forest');
  await p3.click('#new-create'); await p3.waitForTimeout(500);
  const s3 = await openShare(p3);
  check('new-map dialog: share gives the exact case, whatever the map is named', s3.kase === 'exact' && s3.hasLink === 'yes', s3);
  check('new-map dialog: the link carries the dialog options', /s=forest&seed=dialog%20seed&w=36&h=28&l=1&d=sparse&z=none$/.test(s3.link), s3.link);
  const mapShape3 = await shapeIn(p3);
  const p3b = await open(hashOf(s3.link));
  check('new-map dialog: the link opens the same map in a fresh page', (await shapeIn(p3b)) === mapShape3);
  await p3b.ctx.close();
  await p3.ctx.close();

  // 3b. a small town with two levels, saved to a file and opened from it on a fresh page: the page knows none of the options (issue #81)
  const p7 = await open();
  await p7.click('.setting-card:has-text("Common town")'); await p7.fill('#new-width', '12'); await p7.fill('#new-height', '12');
  await p7.click('#new-create'); await p7.waitForTimeout(400);
  await p7.click('#rail-map'); await p7.waitForTimeout(100);
  await p7.fill('#gen-seed', 'p0'); await p7.selectOption('#gen-levels', '2'); await p7.selectOption('#gen-density', 'sparse'); await p7.selectOption('#gen-hazards', 'none');
  await p7.click('text=Generate starter layout'); await p7.waitForTimeout(500);
  const [file7] = await Promise.all([p7.waitForEvent('download'), p7.keyboard.press('Control+s')]);
  const saved7 = require('fs').readFileSync(await file7.path()), mapShape7 = await shapeIn(p7);
  await p7.ctx.close();
  const p7b = await open();
  await p7b.keyboard.press('Escape'); await p7b.waitForTimeout(200);
  const [chooser7] = await Promise.all([p7b.waitForEvent('filechooser'), p7b.keyboard.press('Control+o')]);
  await chooser7.setFiles({ name: file7.suggestedFilename(), mimeType: 'application/json', buffer: saved7 });
  await p7b.waitForFunction(() => Gridwalk.Editor.state.map.seed === 'p0', null, { timeout: 10000 });
  check('small town: the opened file is the map that was saved, 12 by 12 with two levels', (await shapeIn(p7b)) === mapShape7 && JSON.stringify(await p7b.evaluate(() => { const m = Gridwalk.Editor.state.map; return [m.settingId, m.levels.length, m.levels[0].width, m.levels[0].height]; })) === JSON.stringify(['town', 2, 12, 12]));
  const s7 = await openShare(p7b);
  check('small town: share gives the exact case after the file is opened again', s7.kase === 'exact' && /^v=3&s=town&seed=p0&w=12&h=12&l=2&d=sparse&z=(none|normal)$/.test(hashOf(s7.link)), s7); // this town has no hazards to leave out, so both are true
  await closeModal(p7b);
  const p7c = await p7b.ctx.newPage(); // a new tab of the same browser
  p7c.on('pageerror', (e) => errors.push('[q1] pageerror: ' + e.message));
  if (s7.link) { await E2E.openEditor(p7c, { path: '/#' + hashOf(s7.link) }); check('small town: the link opens the same map in a new tab', (await shapeIn(p7c)) === mapShape7); }
  else check('small town: the link opens the same map in a new tab', false, 'there is no link to open');
  await p7c.close();
  await p7b.evaluate(() => { const E = Gridwalk.Editor.state.map.levels[0], y = E.cells.findIndex((r) => r.some(Boolean)), x = E.cells[y].findIndex(Boolean); E.cells[y][x] = { ...E.cells[y][x], note: 'edited' }; });
  const s7b = await openShare(p7b);
  const d7b = unpacked(s7b.link);
  check('small town: no exact link once the opened map is edited, but a map link with the edit', s7b.kase === 'edited' && s7b.hasLink === 'yes' && !!d7b && d7b[6].length === 2 && JSON.stringify(d7b).includes('edited'), s7b);
  await p7b.ctx.close();

  // 4. a hand-drawn map has no seed, so its link carries the map
  const p4 = await open();
  await p4.click('.setting-card:has-text("Tavern")'); await p4.click('#new-blank'); await p4.click('#new-create'); await p4.waitForTimeout(300);
  const s4 = await openShare(p4);
  const d4 = unpacked(s4.link);
  check('hand-drawn: a map link, and the file is still offered', s4.kase === 'hand' && s4.hasLink === 'yes' && !!d4 && d4[5] === null && d4[6].length === 1 && /File \(\.json\)/.test(s4.text), s4);
  await p4.ctx.close();

  // 5. same-tab paste: setting the hash on an open page asks first
  const LINK5 = 'v=3&s=tavern&seed=pasted&w=24&h=20&l=1&d=normal&z=normal';
  const p5 = await open();
  await p5.click('.setting-card:has-text("Dungeon")'); await p5.click('#new-create'); await p5.waitForTimeout(400);
  const before5 = await shapeIn(p5), id5 = await p5.evaluate(() => Gridwalk.Editor.state.map.id), auto5 = () => p5.evaluate(() => { const r = localStorage.getItem('gridwalk.autosave.v1'); return r ? JSON.parse(r).id : null; });
  check('paste: the freshly created map is clean and was never autosaved', (await auto5()) === null && !(await p5.evaluate(() => Gridwalk.IO.isDirty())));
  await p5.evaluate((h) => { location.hash = h; }, LINK5);
  await p5.waitForFunction(() => !document.getElementById('modalRoot').hidden && /Open the shared map\?/.test(document.getElementById('modalRoot').innerText), null, { timeout: 5000 }).catch(() => {});
  const ask = await modalText(p5);
  check('paste: asks before replacing the open map', /Open the shared map\?/.test(ask) && /replaces the map you have open/.test(ask), ask);
  check('paste: the open map is untouched while asking', (await shapeIn(p5)) === before5);
  check('paste: the hash is already cleared', (await p5.evaluate(() => location.hash)) === '');
  await p5.click('#modalRoot .foot button:has-text("Cancel")');
  await p5.waitForFunction(() => document.getElementById('modalRoot').hidden, null, { timeout: 5000 }).catch(() => {});
  check('paste: Cancel keeps the open map and clears the hash', (await shapeIn(p5)) === before5 && (await p5.evaluate(() => location.hash)) === '' && !(await modalText(p5)));
  await p5.evaluate((h) => { location.hash = h; }, LINK5); await p5.waitForTimeout(400);
  await p5.click('#modalRoot .foot button:has-text("Open it")'); await p5.waitForTimeout(400);
  check('paste: accepting opens the linked map', (await shapeIn(p5)) === (await shapeOfLink(p5, LINK5)));
  check('paste: accepting writes the replaced clean map to the autosave, as the confirm promises', (await auto5()) === id5, { id5, saved: await auto5() });
  check('paste: the hash is cleared after accepting', (await p5.evaluate(() => location.hash)) === '');
  const s5 = await openShare(p5);
  check('paste: the opened map shares as exact', s5.kase === 'exact' && hashOf(s5.link) === LINK5, s5);
  await closeModal(p5);
  await p5.evaluate(() => { location.hash = 'v=2&s=nope&seed=x&w=30&h=30&l=1&d=normal&z=normal'; }); await p5.waitForTimeout(300);
  check('paste: a bad link on an open page toasts an error and changes nothing', /unknown setting/.test(await p5.locator('.toast.error').innerText()) && (await shapeIn(p5)) === (await shapeOfLink(p5, LINK5)));
  await p5.ctx.close();
  // 5b. pasting into the untouched start-up page must not write the blank start-up map over anything
  const p5b = await open();
  await p5b.evaluate((h) => { location.hash = h; }, LINK5); await p5b.waitForTimeout(400);
  await p5b.click('#modalRoot .foot button:has-text("Open it")'); await p5b.waitForTimeout(400);
  check('paste: on the untouched start-up page the blank map is not written to the autosave', (await p5b.evaluate(() => localStorage.getItem('gridwalk.autosave.v1'))) === null && (await shapeIn(p5b)) === (await shapeOfLink(p5b, LINK5)));
  await p5b.ctx.close();

  // 6. markup in the seed stays text
  const XSS = '<img src=x onerror=alert(1)>', LINK6 = 'v=2&s=tavern&seed=' + encodeURIComponent(XSS) + '&w=24&h=20&l=1&d=normal&z=normal';
  const p6 = await open(LINK6);
  const inj = () => p6.evaluate(() => ({ imgs: document.querySelectorAll('img[src="x"]').length, handlers: document.querySelectorAll('[onerror]').length, svgs: document.querySelectorAll('svg[onload]').length }));
  check('markup seed: the map opened with the seed as text', (await p6.evaluate(() => Gridwalk.Editor.state.map.seed)) === XSS);
  check('markup seed: nothing was injected into the page', JSON.stringify(await inj()) === JSON.stringify({ imgs: 0, handlers: 0, svgs: 0 }), await inj());
  const s6 = await openShare(p6);
  check('markup seed: the Share dialog shows it as text and injects nothing', s6.kase === 'exact' && JSON.stringify(await inj()) === JSON.stringify({ imgs: 0, handlers: 0, svgs: 0 }), s6);
  await closeModal(p6);
  await p6.click('#btnFile'); await p6.click('#btnNew'); await p6.waitForTimeout(300);
  check('markup seed: the New map dialog (map name in the Continue button) injects nothing', JSON.stringify(await inj()) === JSON.stringify({ imgs: 0, handlers: 0, svgs: 0 }), await inj());
  await closeModal(p6);
  await p6.waitForTimeout(300);
  check('markup seed: no alert dialog fired', p6.dialogs.length === 0, p6.dialogs);
  await p6.ctx.close();
  // the same through a hash change on an open page
  const p6b = await open();
  await p6b.evaluate((h) => { location.hash = h; }, LINK6);
  await p6b.waitForFunction(() => !document.getElementById('modalRoot').hidden && /Open the shared map\?/.test(document.getElementById('modalRoot').innerText), null, { timeout: 5000 }).catch(() => {});
  const ask6 = await modalText(p6b);
  check('markup seed: a pasted link raised the confirm', /Open the shared map\?/.test(ask6), ask6);
  await p6b.click('#modalRoot .foot button:has-text("Open it")'); await p6b.waitForTimeout(400);
  check('markup seed: accepting the pasted link opened the map with the seed as text', (await p6b.evaluate(() => Gridwalk.Editor.state.map.seed)) === XSS);
  check('markup seed: a pasted link injects nothing either', (await p6b.evaluate(() => document.querySelectorAll('img[src="x"], [onerror]').length)) === 0 && p6b.dialogs.length === 0, { dialogs: p6b.dialogs });
  await p6b.ctx.close();

  // 6c. served over HTTP by the local server (it used to be a routed stand-in https host): the link points at the page itself, with no public-site note
  {
    const pg = await open(LINK1);
    check('http: the link opened and the hash was cleared', (await pg.evaluate(() => location.hash)) === '' && (await pg.evaluate(() => Gridwalk.Editor.state.map.seed)) === 'old keep' && !(await pickerOpen(pg)));
    const sh = await openShare(pg);
    check('http: the Share link points at the page itself', sh.kase === 'exact' && sh.link === (await E2E.url('/')) + '#' + LINK1, sh.link);
    check('http: no public-site note', !/public Five Foot Step site/.test(sh.text), sh.text);
    await pg.ctx.close();
  }

  // 7. an invalid link toasts the reason, clears the hash and still starts normally
  for (const [hash, want] of [['v=2&s=nope&seed=x&w=30&h=30&l=1&d=normal&z=normal', /unknown setting/], ['garbage', /not a Five Foot Step share link/], ['v=2&s=dungeon&seed=x&w=500&h=30&l=1&d=normal&z=normal', /width/]]) {
    const pb = await open(hash);
    const t = await pb.locator('.toast.error').innerText().catch(() => '');
    check('invalid link "' + hash.slice(0, 24) + '": error toast names the reason', want.test(t), t);
    check('invalid link: the hash was cleared and the normal start ran', (await pb.evaluate(() => location.hash)) === '' && (await pickerOpen(pb)));
    if (hash === 'garbage') await pb.screenshot({ path: 'e2e/out/q1-invalid-link.png' });
    await pb.ctx.close();
  }
  const pe = await open(''); // a bare # is an empty hash and is ignored
  check('empty hash: no error toast, normal start', (await pe.locator('.toast.error').count()) === 0 && (await pickerOpen(pe)));
  await pe.ctx.close();

  // 8. an older generator version warns but still opens
  const p8 = await open('v=0&s=tavern&seed=old&w=24&h=20&l=1&d=normal&z=normal');
  const warn = await p8.locator('.toast.warn').innerText().catch(() => '');
  check('older version: warns that the map may differ', /older version of the generator, so the map may differ from what the sender saw/.test(warn), warn);
  check('older version: the map opened', !(await pickerOpen(p8)) && (await p8.evaluate(() => Gridwalk.Editor.state.map.seed)) === 'old');
  await p8.ctx.close();

  // 9. opening a link leaves the autosave alone, and the earlier map stays reachable from New map
  {
    const ctx9 = await browser.newContext({ viewport: { width: 1440, height: 900 } }), a = await ctx9.newPage();
    await E2E.openEditor(a);
    await a.click('.setting-card:has-text("Dungeon")'); await a.fill('#new-name', 'Earlier map'); await a.click('#new-create'); await a.waitForTimeout(300);
    await a.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'keep me'; }); return; } });
    await a.waitForFunction(() => /keep me/.test(localStorage.getItem('gridwalk.autosave.v1') || ''), null, { timeout: 8000 }).catch(() => {}); // autosave runs on a 900 ms debounce
    const saved = await a.evaluate(() => localStorage.getItem('gridwalk.autosave.v1'));
    check('autosave: the earlier map was autosaved', !!saved && /keep me/.test(saved));
    const b = await ctx9.newPage(); b.on('pageerror', (e) => errors.push('[q1] pageerror: ' + e.message));
    await E2E.openEditor(b, { path: '/#' + LINK1 });
    const flash = await b.locator('#stTool').innerText();
    check('autosave: the toast says the previous map is still available', /previous map is still available/.test(flash), flash);
    await b.waitForTimeout(1500);
    check('autosave: opening the link did not overwrite it', (await b.evaluate(() => localStorage.getItem('gridwalk.autosave.v1'))) === saved);
    await b.click('#btnFile'); await b.click('#btnNew'); await b.waitForTimeout(300);
    check('autosave: New map offers Continue for the earlier map', (await b.locator('#modalRoot button:has-text("Continue")').innerText().catch(() => '')).includes('Earlier map'));
    await b.screenshot({ path: 'e2e/out/q1-link-with-autosave.png' });
    await b.click('#modalRoot button:has-text("Continue")'); await b.waitForTimeout(300);
    check('autosave: Continue brings the earlier map back', (await b.evaluate(() => Gridwalk.Editor.state.map.name)) === 'Earlier map');
    // an unsaved edit waiting on the autosave timer is written before a pasted link replaces the map, and the link map does not take its place
    await b.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'late edit'; }); return; } });
    await b.evaluate((h) => { location.hash = h; }, LINK5); await b.waitForTimeout(300);
    await b.click('#modalRoot .foot button:has-text("Open it")'); await b.waitForTimeout(1500);
    const after = await b.evaluate(() => localStorage.getItem('gridwalk.autosave.v1'));
    check('autosave: a pasted link keeps the open map\'s last edit in the autosave', /late edit/.test(after) && /Earlier map/.test(after), after && after.slice(0, 80));
    await ctx9.close();
  }
  if (failures) { console.log('SHARE LINK CHECKS FAILED: ' + failures); process.exitCode = 1; }
  log('errors', errors);
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
