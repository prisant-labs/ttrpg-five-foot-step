// What reaches the table, and what a narrow window hides: the words that say whether a DM copy or a Player copy will print or be saved, the warning on a share link,
// the number players see for a creature the DM named, a secret door on the edge of a brushed floor, a double click with the Object tool, the ways back in the setting
// picker on a narrow window, and every width from 330 to 1440 px for one-word last lines, once more with wider letters.
// Real clicks and keys in the built editor. Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// TABLE_SHOTS names a folder for the screenshots (default e2e/out). TABLE_ONLY runs the checks whose name matches this pattern. TABLE_STEP is the sweep's step in pixels (6).
const fs = require('fs');
const E2E = require('./browser.cjs');
const { sweep } = require('./text-fit.cjs');
const SHOTS = (process.env.TABLE_SHOTS || 'e2e/out').replace(/[\\/]$/, '');
const STEP = Number(process.env.TABLE_STEP) || 6;

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

const DM_LINE = 'This is the DM copy, with secret doors, traps, labels and notes.', PLAYER_LINE = 'This is the Player copy, without secrets.';
const plain = (s) => (s || '').replace(/\s+/g, ' ').trim();

(async () => {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const errors = [], open = [], started = Date.now();
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    async function fresh(w = 1440, h = 900) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', acceptDownloads: true });
      open.push(ctx);
      await ctx.addInitScript(() => { window.print = () => {}; });
      const page = await ctx.newPage(); page.setDefaultTimeout(10000);
      page.on('console', (m) => { if (!E2E.ignoreConsole(m) && m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await E2E.openEditor(page);
      return page;
    }
    const ev = (page, fn, a) => page.evaluate(fn, a);
    const settle = (page) => ev(page, () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const file = async (page, item, ready) => { await page.click('#btnFile'); await page.click(item); await page.waitForSelector(ready); await settle(page); };
    const shot = (page, name) => page.screenshot({ path: SHOTS + '/table-' + name + '.png' });
    /** A 14 by 9 floor with a secret door, a trap, a note, two goblins with automatic labels, and one goblin and one ogre the DM named. */
    const fixture = (page, only) => ev(page, (only) => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'The Butler Did It', width: 14, height: 9 }), L = map.levels[0]; L.name = 'Ambush';
      for (let y = 0; y < 9; y++) for (let x = 0; x < 14; x++) L.cells[y][x] = M.makeCell('stone');
      L.cells[4][4].note = 'Poison in the wine'; M.setEdge(L, 6, 4, 'n', { type: 'secret' });
      for (const [type, x, y, label] of only || [['pit', 2, 6, ''], ['goblin', 1, 1, 'Goblin 1'], ['goblin', 3, 1, 'Goblin 2'], ['goblin', 5, 1, 'Grizzle 4729'], ['ogre', 9, 5, 'The traitor']]) { const o = M.makeObject(type, x, y); o.props.label = label; L.objects.push(o); }
      Editor.setMap(map); Editor.setTool('select');
    }, only);
    /** Where the middle of a square is on the screen. */
    const spot = (page, x, y) => ev(page, ([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + (x + 0.5) * v.zoom, r.top + v.oy + (y + 0.5) * v.zoom]; }, [x, y]);
    /** Whether each selector's element is wholly inside the window and the dialog, and not under the dialog's foot. */
    const inView = (page, list) => ev(page, (list) => {
      const m = document.querySelector('#modalRoot .modal').getBoundingClientRect();
      return Object.fromEntries(list.map((q) => {
        const el = document.querySelector(q); if (!el || !el.offsetParent) return [q, false];
        const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
        return [q, r.width > 0 && r.top >= Math.max(0, m.top) - 1 && r.bottom <= Math.min(innerHeight, m.bottom) + 1 && !!hit && (el.contains(hit) || hit.contains(el))];
      }));
    }, list);
    const all = (o) => Object.values(o).every(Boolean), CONTINUE = '.picker-pair > button[title^="Continue"]';
    const checks = [], add = (name, fn) => checks.push({ name, fn });
    const start = async (page) => { await page.click('#new-create'); await closed(page); };

    add('1. Print at one inch a square', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      for (const [w, h] of [[1440, 900], [1100, 750], [800, 720], [390, 800]]) {
        const tag = '1. Print at ' + w + ' by ' + h + ': ';
        await page.setViewportSize({ width: w, height: h }); await file(page, '#btnPrintMap', '#print-preview');
        const line = () => page.locator('#print-copy').innerText({ timeout: 1000 }).then(plain, () => 'no line');
        report(tag + 'it opens on the DM copy, and the line beside the buttons says so', !(await page.isChecked('#print-player')) && (await line()) === DM_LINE, await line());
        const v = await inView(page, ['#print-copy', '#print-go', '#print-player']);
        report(tag + 'the line, Print and the Player copy box are in view', all(v), v);
        await shot(page, 'print-' + w);
        await page.check('#print-player');
        report(tag + 'with Player copy ticked, the line says that', (await line()) === PLAYER_LINE, await line());
        await ev(page, () => { const m = document.querySelector('.print-dialog'); m.scrollTop = m.scrollHeight; }); await settle(page);
        const low = await inView(page, ['#print-copy', '#print-go']);
        report(tag + 'at the bottom of the window, the line and Print are still in view', all(low), low);
        if (w === 800) await shot(page, 'print-800-player');
        await page.keyboard.press('Escape'); await closed(page);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await ev(page, () => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Two rooms', width: 30, height: 22 }), L = map.levels[0]; for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { L.cells[i][j] = M.makeCell('stone'); L.cells[i + 15][j + 23] = M.makeCell('stone'); } Editor.setMap(map); });
      await file(page, '#btnPrintMap', '#print-preview');
      report('1. "Leave out empty pages" starts ticked when there are any', await page.isChecked('#print-skip') && /to print, of 15/.test(await page.innerText('#print-total')), await page.innerText('#print-total'));
      await page.uncheck('#print-skip'); await page.fill('#print-overlap', '0.4'); await page.press('#print-overlap', 'Tab');
      report('1. and stays unticked once the DM unticks it', !(await page.isChecked('#print-skip')) && !/to print/.test(await page.innerText('#print-total')));
      await page.keyboard.press('Escape'); await closed(page); await fixture(page);
      await file(page, '#btnPrintMap', '#print-preview');
      report('1. With no empty page, the box is off and not ticked', await page.isDisabled('#print-skip') && !(await page.isChecked('#print-skip')));
    });

    add('2. The number players see', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      const seen = () => page.locator('#prop-players').innerText({ timeout: 1000 }).then(plain, () => 'no line');
      const pick = async (x, y) => { await page.mouse.click(...await spot(page, x, y)); await page.waitForSelector('#prop-label'); };
      for (const w of [1440, 1100, 800]) { // at 800 the panel floats over the map, and is closed at first
        await page.setViewportSize({ width: w, height: 800 }); await settle(page); await ev(page, () => { Gridwalk.Editor.select(null); });
        if (w === 800) { await ev(page, () => { const L = Gridwalk.Editor.level(); Gridwalk.Editor.select({ kind: 'object', ids: [L.objects.find((o) => o.props.label === 'Grizzle 4729').id] }); }); if (!(await page.isVisible('#prop-label'))) await page.click('#btnLeft'); await page.waitForSelector('#prop-label'); await page.waitForTimeout(300); } else await pick(5, 1);
        report('2. At ' + w + ' px the panel of the goblin named "Grizzle 4729" says what players see', (await seen()) === 'Goblin 3', await seen()); await shot(page, 'creature-' + w);
      }
      await page.setViewportSize({ width: 1440, height: 800 }); await settle(page);
      await pick(9, 5); report('2. The one ogre, named "The traitor", is Ogre 1', (await seen()) === 'Ogre 1', await seen());
      await pick(1, 1); report('2. Goblin 1 is Goblin 1', (await seen()) === 'Goblin 1', await seen());
      await page.fill('#prop-label', ''); await page.press('#prop-label', 'Tab');
      report('2. A creature with no label: "No label"', (await seen()) === 'No label', await seen());
      await page.fill('#prop-label', 'Boss Grik'); await page.press('#prop-label', 'Tab');
      report('2. The line follows the label at once', (await seen()) === 'Goblin 1', await seen());
      await pick(5, 1); // the same creature is selected while the choice changes in a window
      await file(page, '#btnStandees', '#sb-named');
      const pairs = () => ev(page, () => [...document.querySelectorAll('#sb-pairs > div')].map((d) => [...d.children].map((c) => c.textContent)));
      const want = [['Boss Grik', 'Goblin 1'], ['Grizzle 4729', 'Goblin 3'], ['The traitor', 'Ogre 1']];
      report('2. The standee window lists the named creatures and what players see', JSON.stringify(await pairs()) === JSON.stringify(want), await pairs());
      await shot(page, 'standees');
      await page.selectOption('#sb-named', 'nothing');
      report('2. With Show nothing it says "No label" for each', JSON.stringify(await pairs()) === JSON.stringify(want.map(([n]) => [n, 'No label'])), await pairs());
      await page.keyboard.press('Escape'); await closed(page);
      report('2. and so does the panel, once the window closes', (await seen()) === 'No label', await seen());
      await fixture(page, [['goblin', 1, 1, 'Goblin 1']]); await file(page, '#btnStandees', '#sb-named');
      report('2. With no named creature there is no list', !(await page.locator('#sb-pairs').count()));
    });

    add('3. One more creature renumbers nobody', async () => {
      const page = await fresh(); await start(page); await fixture(page, [['goblin', 1, 1, 'Boss Grik']]);
      const labels = () => ev(page, () => Gridwalk.Model.playerView(Gridwalk.Editor.level(), { creatures: true }).objects.map((o) => o.props.label));
      const place = async (type, x, y) => { await ev(page, (t) => Gridwalk.Editor.pickCatalog(t), type); await page.mouse.click(...await spot(page, x, y)); await settle(page); };
      const first = await labels();
      await place('wolf', 6, 3); const wolf = await labels(); await place('goblin', 9, 3); const goblin = await labels();
      report('3. A wolf and a goblin placed by hand leave the number of the named goblin alone', first.join() === 'Goblin 1' && wolf.join() === 'Goblin 1,Wolf 1' && goblin.join() === 'Goblin 1,Wolf 1,Goblin 2', { first, wolf, goblin });
    });

    add('4. The setting picker', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      await ev(page, () => { const { Editor, IO } = Gridwalk; Editor.setProp(null, 'name', 'The Butler Did It'); IO.noteChange(); });
      await page.waitForFunction(() => /Butler/.test(localStorage.getItem('gridwalk.autosave.v1') || Object.values(localStorage).join()));
      const ways = [CONTINUE, '#new-earlier', '#new-create', '#new-sample', '.picker-other > button']; // on a wide, short window the last two may need a scroll of the side column
      for (const [w, h] of [[1440, 900], [1100, 750], [900, 700], [800, 720], [800, 560], [390, 800], [1000, 1300]]) {
        const tag = '4. Picker at ' + w + ' by ' + h + ': ', narrow = w <= 900 || h > w;
        await page.setViewportSize({ width: w, height: h }); await E2E.reloadEditor(page); await page.waitForSelector('#new-earlier:visible'); await settle(page);
        const v = await inView(page, narrow ? ways : ways.slice(0, 3)); report(tag + 'Continue, Earlier maps' + (narrow ? ', the samples, Load a file' : '') + ' and Create map are in view', all(v), v);
        await shot(page, 'picker-' + w + 'x' + h);
        if (!narrow) continue;
        const order = await ev(page, () => document.querySelector('.picker-other').getBoundingClientRect().bottom <= document.querySelector('.picker-index').getBoundingClientRect().top + 1);
        report(tag + 'the ways back are above the settings', order);
        const make = [];
        for (const part of [0.3, 0.7, 1]) { await ev(page, (p) => { const m = document.querySelector('.modal.picker'); m.scrollTop = (m.scrollHeight - m.clientHeight) * p; }, part); await settle(page); make.push((await inView(page, ['#new-create']))['#new-create']); }
        report(tag + 'Create map stays in view all the way down', make.every(Boolean), make);
        const under = await ev(page, () => { const m = document.querySelector('.modal.picker'); m.scrollTop = 900; const b = document.getElementById('new-create').getBoundingClientRect(), r = m.getBoundingClientRect(); return [...document.elementsFromPoint(b.left + 30, Math.min(r.bottom, innerHeight) - 4)].findIndex((e) => e.closest('.picker-make')) === 0 || b.bottom >= r.bottom - 5; });
        report(tag + 'no setting shows below the button', under);
        await shot(page, 'picker-' + w + 'x' + h + '-down');
        await page.click('#new-width'); await page.keyboard.press('Tab'); await settle(page);
        report(tag + 'a field below is not under the button when the keyboard reaches it', (await inView(page, ['#new-height']))['#new-height']);
      }
      const words = await ev(page, () => { const m = document.querySelector('.modal.picker'); return m.textContent + ' ' + [...m.querySelectorAll('[title]')].map((e) => e.title).join(' '); });
      report('4. No text of the picker says "on the right"', !/on the.right/.test(words), (/.{40}on the.right.{10}/.exec(words) || [])[0]);
      await page.setViewportSize({ width: 800, height: 720 }); await E2E.reloadEditor(page); await page.waitForSelector(CONTINUE); await page.click(CONTINUE); await closed(page);
      report('4. Continue at 800 by 720 opens the map', (await ev(page, () => Gridwalk.Editor.state.map.name)) === 'The Butler Did It');
    });

    add('5. A double click with the Object tool', async () => {
      const page = await fresh(); await start(page);
      const things = () => ev(page, () => Gridwalk.Editor.level().objects.map((o) => o.typeId + '@' + o.x + ',' + o.y).join(' '));
      for (const [type, at] of [['goblin', '3,3'], ['ogre', '3,3'], ['chest', '3,3']]) {
        await fixture(page, []); await ev(page, (t) => Gridwalk.Editor.pickCatalog(t), type); await settle(page);
        const p = await spot(page, 3, 3);
        await page.mouse.dblclick(p[0] + 5, p[1] + 5); await settle(page);
        report('5. A double click puts one ' + type + ' down', (await things()).split(' ').length === 1 && (await things()).startsWith(type), await things());
        await page.keyboard.press('Control+z');
        report('5. and one undo takes the ' + type + ' away', (await things()) === '', await things());
      }
      await fixture(page, []); await ev(page, () => Gridwalk.Editor.pickCatalog('goblin')); await settle(page);
      await page.mouse.click(...await spot(page, 3, 3)); await page.mouse.click(...await spot(page, 4, 3)); await settle(page);
      report('5. Two quick clicks on two squares put two goblins down', (await things()) === 'goblin@3,3 goblin@4,3', await things());
      await page.waitForTimeout(900); await page.mouse.click(...await spot(page, 4, 3)); await settle(page);
      report('5. A later click on the same square still puts one there', (await things()) === 'goblin@3,3 goblin@4,3 goblin@4,3', await things());
      await ev(page, () => Gridwalk.Editor.pickCatalog('wolf')); await page.mouse.click(...await spot(page, 4, 3)); await settle(page);
      report('5. A quick click with another kind puts that down', (await things()).endsWith('wolf@4,3'), await things());
    });

    add('6. Words after a new layout', async () => {
      const page = await fresh(1100, 750);
      await page.dblclick('.picker .setting-card:has(strong:text-is("Ice caverns"))'); await closed(page);
      const said = () => page.innerText('#stTool');
      const made = await said(); report('6. A new map: "Generated a starter layout for Ice caverns"', /^Generated a starter layout for Ice caverns from seed “.+”\. Everything is editable\.$/.test(made), made);
      await page.click('#rail-map'); await page.waitForSelector('#gen-seed'); await page.fill('#gen-seed', '928371'); await page.click('text=Generate starter layout'); await settle(page);
      const again = await said(); report('6. A new layout: the way back comes first', again === 'Undo brings your map back. Generated a new layout for Ice caverns, seed “928371”.', again);
      await shot(page, 'new-layout-1100');
    });

    add('7. What a picture and a link give away', async () => {
      const page = await fresh(); await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page);
      for (const w of [1440, 800]) {
        await page.setViewportSize({ width: w, height: 720 });
        await page.click('#btnShare'); await page.waitForSelector('#share-body'); await settle(page);
        const link = plain(await page.locator('.share-way[data-way="link"]').innerText());
        report('7. At ' + w + ' px the Link choice says that it shows the secrets', link.endsWith('It shows secret doors, traps and labels, so send it only to someone who may see them.'), link);
        await shot(page, 'share-' + w);
        await page.click('.share-way[data-way="image"]'); await page.click('#share-go'); await page.waitForSelector('#exp-player'); await settle(page);
        const line = () => page.locator('#exp-copy').innerText({ timeout: 1000 }).then(plain, () => 'no line'), modal = async () => plain(await page.locator('#modalRoot .modal').innerText());
        report('7. At ' + w + ' px the picture window opens on the DM copy and says so', !(await page.isChecked('#exp-player')) && (await line()) === DM_LINE, await line());
        report('7. No sentence claims that this picture hides secrets', !/(^|[.!?] )Hides secret/.test(await modal()) && /Player copy hides secret doors/.test(await modal()), await modal());
        const v = await inView(page, ['#exp-copy', '#exp-player']); report('7. The line and the box are in view', all(v), v);
        await page.uncheck('#exp-labels'); report('7. With Labels off the line names no labels', (await line()) === 'This is the DM copy, with secret doors, traps and notes.', await line());
        await shot(page, 'export-' + w);
        await page.check('#exp-player'); report('7. With Player copy ticked the line says that', (await line()) === PLAYER_LINE, await line());
        await page.keyboard.press('Escape'); await closed(page);
      }
      await file(page, '#btnExportPlayer', '#exp-player');
      report('7. File, Player copy opens on the Player copy and says so', (await page.isChecked('#exp-player')) && plain(await page.locator('#exp-copy').innerText({ timeout: 1000 }).catch(() => '')) === PLAYER_LINE);
      await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => { const { Editor } = Gridwalk, L = Editor.level(), y = L.cells.findIndex((r) => r.some(Boolean)), x = L.cells[y].findIndex(Boolean); Editor.updateCell(x, y, (c) => { c.note = 'mine'; }); });
      await page.click('#btnShare'); await page.waitForSelector('#share-body');
      const edited = plain(await page.locator('.share-way[data-way="link"]').innerText({ timeout: 1000 }).catch(() => ''));
      report('7. A link to the original layout says it too', /It shows secret doors, traps and labels/.test(edited), edited);
    });

    add('8. A secret door on the edge of a brushed floor', async () => {
      const page = await fresh(1280, 900); await start(page);
      /** A floor painted by hand, and a secret door drawn on its top edge with the Wall tool. tool: b is the Brush with Shift and drag, m is the Room tool. */
      const room = async (key, secret, thenWall) => {
        await ev(page, () => { const { Model: M, Editor } = Gridwalk; Editor.setMap(M.makeMap({ name: 'X', width: 12, height: 8 })); document.getElementById('cv').focus(); }); await settle(page);
        const drag = async (a, b, mod) => { const p = await spot(page, ...a), q = await spot(page, ...b); if (mod) await page.keyboard.down(mod); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(...q, { steps: 4 }); await page.mouse.up(); if (mod) await page.keyboard.up(mod); await settle(page); };
        await page.keyboard.press(key); await drag([2, 2], [9, 5], key === 'b' ? 'Shift' : null);
        if (secret) { await page.keyboard.press('w'); await ev(page, () => Gridwalk.Editor.setOption('wallType', 'secret')); await drag([4.6, 1.5], [5.4, 1.5]); if (thenWall) { await ev(page, () => Gridwalk.Editor.setOption('wallType', 'wall')); await drag([4.6, 1.5], [5.4, 1.5]); } }
        return ev(page, () => { const L = Gridwalk.Editor.level(); return { floor: L.cells.flat().filter(Boolean).length, secret: L.edges.filter((e) => e.type === 'secret').length, other: L.edges.filter((e) => e.type !== 'secret').length }; });
      };
      const pictures = () => ev(page, async () => {
        const { Render2D, Model, Editor } = Gridwalk, L = Model.playerView(Editor.level()), out = {};
        for (const styleId of Object.keys(Render2D.STYLES)) out[styleId] = Render2D.renderToCanvas(Editor.state.map, L, 70, { wholeTokens: true, styleId, showGrid: true, showLight: true, labels: false }).toDataURL();
        return out;
      });
      const saved = async () => { await file(page, '#btnExportPlayer', '#exp-player'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]); await closed(page); return fs.readFileSync(await d.path()); };
      const clean = await room('b', false), cleanPics = await pictures(), cleanFile = await saved(), made = await room('b', true), pics = await pictures(), madeFile = await saved();
      report('8. The Brush paints the floor and the Wall tool puts one secret door on its edge', clean.floor === 32 && clean.other === 0 && !clean.secret && made.floor === 32 && made.secret === 1 && made.other === 0, { clean, made });
      const differ = Object.keys(pics).filter((k) => pics[k] !== cleanPics[k]);
      report('8. The Player copy is the picture of a floor that never had the door, in every style', Object.keys(pics).length === 4 && !differ.length, differ);
      report('8. and so is the file that Export PNG saves', madeFile.equals(cleanFile));
      // both rooms had that one wall drawn again, because the order in which walls were drawn moves a few pixels by a shade of 3 in 255
      const cleanRoom = await room('m', true, true), roomPics = await pictures(), madeRoom = await room('m', true), madePics = await pictures();
      report('8. In a room drawn with walls, the door is the wall that was there', cleanRoom.other === 24 && !cleanRoom.secret && madeRoom.secret === 1 && Object.keys(roomPics).every((k) => roomPics[k] === madePics[k]) , { cleanRoom, madeRoom });
    });

    add('9. Every width', async () => {
      const page = await fresh(); await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page);
      const share = async () => { await page.click('#btnShare'); await page.waitForSelector('#share-body'); };
      const windows = [ // the picker comes first: the fixture replaces the map from code while an edit waits to be saved, and New map would then ask first
        ['the setting picker', async () => { await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForSelector('#new-create'); }, '.picker-head, .picker-other > :not(.picker-pair), .picker-make, .blank-card'],
        ['Share, a link that gives this map', share],
        ['Share, an edited map', async () => { await fixture(page); await ev(page, () => Gridwalk.Editor.setProp(null, 'seed', 'x')).catch(() => {}); await share(); }],
        ['Export PNG', () => file(page, '#btnExport', '#exp-player')], ['Export PNG, Player copy', () => file(page, '#btnExportPlayer', '#exp-player')],
        ['Print at one inch a square', () => file(page, '#btnPrintMap', '#print-preview')], ['the same, Player copy', async () => { await file(page, '#btnPrintMap', '#print-preview'); await page.check('#print-player'); }],
        ['Creature standees', () => file(page, '#btnStandees', '#sb-named')], ['Creature standees, none', async () => { await fixture(page, []); await page.click('#btnFile'); await page.click('#btnStandees'); await page.waitForSelector('.modal'); }],
        ['Mat sheet', () => file(page, '#btnMatSheet', '#mat-player')],
      ];
      for (const [what, show, only] of windows) {
        await page.setViewportSize({ width: 1440, height: 900 }); await show();
        for (const wide of [false, true]) { const seen = await sweep(page, { wide, only, step: STEP }); report('9. ' + what + ' reads well from 330 to 1440 px wide' + (wide ? ', wider letters' : ''), seen.length === 0, seen.slice(0, 8)); }
        await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Escape'); await closed(page);
      }
    });

    const only = process.env.TABLE_ONLY ? new RegExp(process.env.TABLE_ONLY) : null;
    for (const c of checks.filter((x) => !only || only.test(x.name))) {
      try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String((e && e.message) || e).split('\n').slice(0, 4).join(' ')); }
      for (const ctx of open.splice(0)) await ctx.close().catch(() => {});
    }
    report('no console errors', errors.length === 0, errors.slice(0, 5));
  } finally { await browser.close(); }
  console.log('took ' + ((Date.now() - started) / 1000).toFixed(0) + ' s');
  console.log(failed ? failed + ' check(s) FAILED' : 'all table checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
