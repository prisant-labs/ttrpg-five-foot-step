// What reaches the table, and what a narrow window hides: the words that say whether a DM copy or a Player copy will print or be saved, the warning on a share link,
// the number players see for a creature the DM named and the message when it changes, a secret door on the edge of a brushed floor, beside another room and with no wall
// near it, a double click with the Object tool, the ways back in the setting picker on a narrow window, the Tab key in small windows, and every width from 330 to 1440 px
// for one-word last lines, once more with wider letters.
// Real clicks and keys in the built editor. Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// TABLE_SHOTS names a folder for the screenshots (default e2e/out). TABLE_ONLY runs the checks whose name matches this pattern. TABLE_STEP is the sweep's step in pixels (6).
const fs = require('fs');
const E2E = require('./browser.cjs');
const { WIDE, sweep } = require('./text-fit.cjs');
const SHOTS = (process.env.TABLE_SHOTS || 'e2e/out').replace(/[\\/]$/, '');
const STEP = Number(process.env.TABLE_STEP) || 6;

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

const DM_LINE = 'This is the DM copy, with secret doors, traps and labels. A note on a square shows as a mark, without its text.', PLAYER_LINE = 'This is the Player copy, without secrets.';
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
    /** Open the Share window and wait until both of its links are made, so that widths and words are read on the finished window. */
    const shareWindow = async (page) => { await page.click('#btnShare'); await page.waitForSelector('#share-body'); await page.waitForFunction(() => ![...document.querySelectorAll('.share-size')].some((e) => /making/.test(e.textContent))); };
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const file = async (page, item, ready) => { await page.click('#btnFile'); await page.click(item); await page.waitForSelector(ready); await settle(page); };
    const shot = (page, name) => page.screenshot({ path: SHOTS + '/table-' + name + '.png' });
    /** A 14 by 9 floor with a secret door in a piece of wall, a trap, a note, two goblins with automatic labels, and one goblin and one ogre the DM named. */
    const fixture = (page, only) => ev(page, (only) => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'The Butler Did It', width: 14, height: 9 }), L = map.levels[0]; L.name = 'Ambush';
      for (let y = 0; y < 9; y++) for (let x = 0; x < 14; x++) L.cells[y][x] = M.makeCell('stone');
      L.cells[4][4].note = 'Poison in the wine'; M.setEdge(L, 6, 4, 'n', { type: 'secret' }); for (const x of [5, 7]) M.setEdge(L, x, 4, 'n', { type: 'wall' });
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
    const all = (o) => Object.values(o).every(Boolean);
    const checks = [], add = (name, fn) => checks.push({ name, fn });
    const start = async (page) => { await page.click('#new-create'); await closed(page); };

    add('1. Print at one inch a square', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      for (const [w, h] of [[1440, 900], [1100, 750], [800, 720], [390, 800]]) {
        const tag = '1. Print at ' + w + ' by ' + h + ': ';
        await page.setViewportSize({ width: w, height: h }); await file(page, '#btnPrintMap', '#print-preview');
        const line = () => page.locator('#print-copy').innerText({ timeout: 1000 }).then(plain, () => 'no line');
        report(tag + 'it opens on the Player copy, and the line beside the buttons says so', (await page.isChecked('#print-player')) && (await line()) === PLAYER_LINE, await line());
        const v = await inView(page, ['#print-copy', '#print-go', '#print-player']);
        report(tag + 'the line, Print and the Player copy box are in view', all(v), v);
        await shot(page, 'print-' + w);
        await page.uncheck('#print-player');
        report(tag + 'with Player copy unticked, the line says DM copy', (await line()) === DM_LINE, await line());
        await ev(page, () => { const m = document.querySelector('.print-dialog'); m.scrollTop = m.scrollHeight; }); await settle(page);
        const low = await inView(page, ['#print-copy', '#print-go']);
        report(tag + 'at the bottom of the window, the line and Print are still in view', all(low), low);
        if (w === 800) await shot(page, 'print-800-dm');
        await page.keyboard.press('Escape'); await closed(page);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await ev(page, () => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Two rooms', width: 30, height: 22 }), L = map.levels[0]; for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { L.cells[i][j] = M.makeCell('stone'); L.cells[i + 15][j + 23] = M.makeCell('stone'); } Editor.setMap(map); });
      await file(page, '#btnPrintMap', '#print-preview');
      report('1. "Leave out empty or repeated pages" starts ticked when there are any', await page.isChecked('#print-skip') && /to print, of 15/.test(await page.innerText('#print-total')), await page.innerText('#print-total'));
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
      report('2. A goblin with no label shows a number too, so that the named goblin is not the only one with one', (await seen()) === 'Goblin 1', await seen());
      await ev(page, () => { const { Editor } = Gridwalk; Editor.select({ kind: 'object', ids: [Editor.level().objects.find((o) => o.props.label === 'The traitor').id] }); });
      await page.fill('#prop-label', ''); await page.press('#prop-label', 'Tab');
      report('2. With no named ogre, an ogre with no label: "No label"', (await seen()) === 'No label', await seen());
      await page.fill('#prop-label', 'The traitor'); await page.press('#prop-label', 'Tab');
      await file(page, '#btnStandees', '#sb-named');
      report('2. The standee window lists the creatures with a name, not the goblin without a label', (await ev(page, () => [...document.querySelectorAll('#sb-pairs dt')].map((d) => d.textContent))).join() === 'Grizzle 4729,The traitor');
      await page.keyboard.press('Escape'); await closed(page); await pick(1, 1);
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
      await fixture(page, [['goblin', 1, 1, ''], ['goblin', 3, 1, ''], ['goblin', 5, 1, 'Grik'], ['goblin', 7, 1, '']]);
      const both = await ev(page, () => { const { Model, IO, Editor } = Gridwalk, L = Editor.level(); return { picture: Model.playerView(L, { creatures: true }).objects.map((o) => o.props.label).join(), tabs: IO.standeeItems(L, { goblin: 4 }).map((i) => 'Goblin ' + i.number).join() }; });
      report('2. Of four goblins of which one is named, the picture and the standees number all four, alike', both.picture === 'Goblin 1,Goblin 2,Goblin 3,Goblin 4' && both.tabs === both.picture, both);
      // Two creatures with one name: only the square tells them apart, so the list says it for them, and for no other.
      await fixture(page, [['goblin', 1, 1, 'Grik'], ['goblin', 7, 3, 'Grik '], ['ogre', 9, 5, 'Grik'], ['goblin', 5, 1, 'Snik'], ['goblin', 11, 1, 'The captain of the northern gate'], ['goblin', 12, 8, 'The captain of the northern gate']]); await file(page, '#btnStandees', '#sb-named');
      await page.selectOption('#sb-named', 'number');
      const same = [['Grik, square 1, 1', 'Goblin 1'], ['Grik, square 7, 3', 'Goblin 2'], ['Grik, square 9, 5', 'Ogre 1'], ['Snik', 'Goblin 3'], ['The captain of the northern gate, square 11, 1', 'Goblin 4'], ['The captain of the northern gate, square 12, 8', 'Goblin 5']];
      const listed = async () => (await pairs()).map((p) => p.map((t) => t.replace(/\u00a0/g, ' ')));
      report('2. When a name repeats, the standee window adds the square to it, and to no other name', JSON.stringify(await listed()) === JSON.stringify(same), await listed());
      const wide = await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans" !important; }' });
      for (const w of [1440, 390]) {
        await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(150);
        const bad = await ev(page, () => [...document.querySelectorAll('#sb-pairs > div')].filter((d) => { const dt = d.children[0], n = dt.firstChild, r = document.createRange(), line = (i) => { r.setStart(n, i); r.setEnd(n, i + 1); return Math.round(r.getBoundingClientRect().top); }, end = n.data.length - 1; return d.scrollWidth > d.clientWidth || d.children[1].getBoundingClientRect().right > d.getBoundingClientRect().right + 1 || line(n.data.lastIndexOf('square') < 0 ? end : n.data.lastIndexOf('square')) !== line(end); }).map((d) => d.textContent));
        report('2. and the square stays in one piece, in wide letters at ' + w + ' px', !bad.length, bad); await shot(page, 'standees-same-name-' + w);
      }
      await wide.evaluate((e) => e.remove()); await page.setViewportSize({ width: 1440, height: 800 }); await page.keyboard.press('Escape'); await closed(page);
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

    add('3b. A named creature gets another number', async () => {
      const page = await fresh(); await start(page); const said = () => page.innerText('#stTool').then(plain);
      const drop = async (...labels) => { await ev(page, (labels) => { const { Editor } = Gridwalk; Gridwalk.UI.toast('-'); Editor.select({ kind: 'object', ids: Editor.level().objects.filter((o) => labels.includes(o.props.label)).map((o) => o.id) }); document.getElementById('cv').focus(); }, labels); await page.keyboard.press('Delete'); await settle(page); };
      const goblins = (...labels) => fixture(page, labels.map((l, i) => ['goblin', 1 + 2 * i, 1, l]));
      await goblins('Goblin 1', 'Goblin 2', 'Grik'); await drop('Goblin 1');
      report('3b. After Goblin 1 is deleted, the status line says what players see for Grik', (await said()) === 'Players now see Grik as Goblin 1.', await said());
      await shot(page, 'renumbered');
      await page.keyboard.press('Control+z'); await settle(page);
      report('3b. and after Undo, that it is back', (await said()) === 'Players now see Grik as Goblin 3.', await said());
      await drop('Goblin 2');
      await ev(page, () => Gridwalk.UI.toast('-')); await page.keyboard.press('Control+z'); await settle(page);
      await goblins('Ann', 'Bob', 'Cy', 'Dee'); await drop('Ann');
      report('3b. It names two and counts the rest', (await said()) === 'Players now see Bob as Goblin 1, Cy as Goblin 2 and 1 more with a new number.', await said());
      await goblins('Goblin 1', 'Goblin 2', 'Grik', 'Goblin 4'); await drop('Goblin 1', 'Goblin 2');
      report('3b. Two deleted at once give one message, with the number that holds', (await said()) === 'Players now see Grik as Goblin 1.', await said());
      await goblins('Goblin 1', 'Grik', 'Goblin 3'); await ev(page, () => { const { Editor } = Gridwalk; Gridwalk.UI.toast('-'); Editor.updateObject(Editor.level().objects[2].id, (o) => { o.props.label = 'Goblin 2'; }); }); await settle(page);
      report('3b. It also speaks when another goblin takes the number', (await said()) === 'Players now see Grik as Goblin 3.', await said());
      await goblins('Goblin 1', 'Grik'); await ev(page, () => { Gridwalk.UI.toast('-'); Gridwalk.Editor.pickCatalog('goblin'); }); await page.mouse.click(...await spot(page, 9, 5)); await settle(page);
      report('3b. It says nothing when a goblin is placed', (await said()) === '-', await said());
      await goblins('Goblin 1', 'Goblin 2', 'Grik'); await ev(page, () => { localStorage.setItem('gridwalk.namedCreatures', 'nothing'); }); await file(page, '#btnStandees', '#sb-named'); await page.selectOption('#sb-named', 'nothing'); await page.keyboard.press('Escape'); await closed(page);
      await drop('Goblin 1'); report('3b. It says nothing when named creatures show nothing', (await said()) === '-', await said());
    });

    add('4. The setting picker', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      await ev(page, () => { const { Editor, IO } = Gridwalk; Editor.setProp(null, 'name', 'The Butler Did It'); IO.noteChange(); });
      await page.waitForFunction(() => /Butler/.test(localStorage.getItem('gridwalk.autosave.v1') || Object.values(localStorage).join()));
      const ways = ['#new-continue', '#new-earlier', '#new-create', '#new-sample', '.picker-other > button']; // on a wide, short window the last two may need a scroll of the side column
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
      await page.setViewportSize({ width: 800, height: 720 }); await E2E.reloadEditor(page); await page.waitForSelector('#new-continue'); await page.click('#new-continue'); await closed(page);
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

    add('5b. More clicks with the Object tool', async () => {
      const page = await fresh(); await start(page); await fixture(page, []); await ev(page, () => { window.at = 0; performance.now = () => window.at; Gridwalk.Editor.pickCatalog('chest'); }); await settle(page);
      const p = await spot(page, 3, 3), click = async (t) => { await ev(page, (t) => { window.at = t; }, t); await page.mouse.click(p[0] + 5, p[1] + 5); }, turns = () => ev(page, () => Gridwalk.Editor.level().objects.map((o) => o.rotation).join());
      for (const t of [10000, 10300, 10600]) await click(t); const three = await turns(); await click(10900);
      report('5b. Clicks that go on after 0.7 seconds put the next one down', three === '0' && (await turns()) === '0,0', [three, await turns()]);
      await fixture(page, []); await ev(page, () => Gridwalk.Editor.pickCatalog('chest')); await click(20000); await page.keyboard.press('r'); await click(20200);
      report('5b. A quick click after R puts the turned one down', (await turns()) === '0,90', await turns());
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
        await shareWindow(page); await settle(page);
        const link = plain(await page.locator('.share-way[data-way="link"]').innerText());
        report('7. At ' + w + ' px the Link choice says that it shows the secrets', link.endsWith('It shows secret doors, traps, labels and notes, so it is only for someone who may see them.'), link);
        await shot(page, 'share-' + w);
        await page.click('.share-way[data-way="image"]'); await page.click('#share-go'); await page.waitForSelector('#exp-player'); await settle(page);
        const line = () => page.locator('#exp-copy').innerText({ timeout: 1000 }).then(plain, () => 'no line'), modal = async () => plain(await page.locator('#modalRoot .modal').innerText());
        report('7. At ' + w + ' px the picture window opens on the DM copy and says so', !(await page.isChecked('#exp-player')) && (await line()) === DM_LINE, await line());
        report('7. No sentence claims that this picture hides secrets', !/(^|[.!?] )Hides secret/.test(await modal()) && /Player copy hides secret doors/.test(await modal()), await modal());
        const v = await inView(page, ['#exp-copy', '#exp-player']); report('7. The line and the box are in view', all(v), v);
        await page.uncheck('#exp-labels'); report('7. With Labels off the line names no labels', (await line()) === 'This is the DM copy, with secret doors and traps. A note on a square shows as a mark, without its text.', await line());
        await shot(page, 'export-' + w);
        await page.check('#exp-player'); report('7. With Player copy ticked the line says that', (await line()) === PLAYER_LINE, await line());
        await page.keyboard.press('Escape'); await closed(page);
      }
      await file(page, '#btnExportPlayer', '#exp-player');
      report('7. File, Player copy opens on the Player copy and says so', (await page.isChecked('#exp-player')) && plain(await page.locator('#exp-copy').innerText({ timeout: 1000 }).catch(() => '')) === PLAYER_LINE);
      await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => { const { Editor } = Gridwalk, L = Editor.level(), y = L.cells.findIndex((r) => r.some(Boolean)), x = L.cells[y].findIndex(Boolean); Editor.updateCell(x, y, (c) => { c.note = 'mine'; }); });
      await shareWindow(page);
      const edited = plain(await page.locator('.share-way[data-way="link"]').innerText({ timeout: 1000 }).catch(() => ''));
      report('7. The link for an edited map says it too', /It shows secret doors, traps, labels and notes/.test(edited), edited);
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

    add('8b. A secret door beside walls of another room', async () => {
      const page = await fresh(1280, 900); await start(page);
      const drag = async (a, b, mod) => { const p = await spot(page, ...a), q = await spot(page, ...b); if (mod) await page.keyboard.down(mod); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(...q, { steps: 4 }); await page.mouse.up(); if (mod) await page.keyboard.up(mod); await settle(page); };
      const blank = async () => { await ev(page, () => { const { Model: M, Editor } = Gridwalk; Editor.setMap(M.makeMap({ name: 'X', width: 14, height: 9 })); document.getElementById('cv').focus(); }); await settle(page); };
      const secret = async (x, y) => { await page.keyboard.press('w'); await ev(page, () => Gridwalk.Editor.setOption('wallType', 'secret')); await drag([x - 0.4, y - 0.5], [x + 0.4, y - 0.5]); };
      const pictures = () => ev(page, () => { const { Render2D, Model, Editor } = Gridwalk, L = Model.playerView(Editor.level()); return { secret: Editor.level().edges.filter((e) => e.type === 'secret').length, pics: Object.keys(Render2D.STYLES).map((styleId) => Render2D.renderToCanvas(Editor.state.map, L, 70, { wholeTokens: true, styleId, showGrid: true, showLight: true, labels: false }).toDataURL()) }; });
      const same = async (name, draw, x, y) => {
        await blank(); await draw(); const clean = await pictures(); if (name.includes('corridor')) await shot(page, 'corridor-clean'); await secret(x, y); const made = await pictures();
        report('8b. ' + name, made.secret === 1 && !clean.secret && clean.pics.length === 4 && clean.pics.every((p, i) => p === made.pics[i]), { secret: made.secret, differ: clean.pics.filter((p, i) => p !== made.pics[i]).length });
      };
      await same('On the first square of a brushed corridor beside a drawn room, no style of the Player copy shows it', async () => { await page.keyboard.press('m'); await drag([1, 2], [5, 6]); await page.keyboard.press('b'); await drag([6, 4], [12, 4], 'Shift'); }, 6, 4);
      await same('nor where a brushed floor touches a drawn room at a corner', async () => { await page.keyboard.press('m'); await drag([1, 1], [4, 4]); await page.keyboard.press('b'); await drag([5, 5], [9, 7], 'Shift'); }, 5, 5);
      await blank(); await page.keyboard.press('b'); await drag([2, 3], [9, 6], 'Shift'); await secret(5, 3);
      await page.keyboard.press('b'); const paint = await ev(page, () => { const was = Gridwalk.Editor.state.terrainId; Gridwalk.Editor.setOption('terrainId', '__void__'); return was; }); await drag([2, 3], [9, 3], 'Shift'); await ev(page, (t) => Gridwalk.Editor.setOption('terrainId', t), paint);
      const left = await ev(page, () => { const { Model, Editor } = Gridwalk, L = Editor.level(); return { floor: L.cells.flat().filter(Boolean).length, dm: L.edges.map((e) => e.type).join(), players: Model.playerView(L).edges.length }; });
      report('8b. A door left in empty space by the Brush is not on the Player copy', left.floor === 24 && left.dm === 'secret' && left.players === 0, left);
    });

    add('8c. A secret door that shows as a lone wall', async () => {
      const page = await fresh(); await start(page);
      const doors = (n, walls) => ev(page, ([n, walls]) => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'X', width: 14, height: 9 }), L = map.levels[0]; for (let y = 1; y < 8; y++) for (let x = 1; x < 13; x++) L.cells[y][x] = M.makeCell(y < 4 ? 'stone' : 'dirt'); for (let i = 0; i < n; i++) M.setEdge(L, 3 + 4 * i, 4, 'n', { type: 'secret' }); if (walls) for (const x of [2, 4]) M.setEdge(L, x, 4, 'n', { type: 'wall' }); Editor.setMap(map); }, [n, walls]);
      const ONE = 'This is the Player copy, but a secret door shows as a lone wall. Draw walls beside it to hide it.', TWO = 'This is the Player copy, but 2 secret doors show as lone walls. Draw walls beside them to hide them.';
      for (const [w, h] of [[1440, 900], [390, 800]]) {
        await page.setViewportSize({ width: w, height: h });
        for (const [n, walls, want] of [[1, false, ONE], [2, false, TWO], [1, true, PLAYER_LINE], [0, false, PLAYER_LINE]]) {
          await doors(n, walls); const got = [];
          // The picture window opens on the DM copy and the print window on the Player copy. Each is read, its box is clicked, and it is read again.
          for (const [item, box, line, startsPlayer] of [['#btnExport', '#exp-player', '#exp-copy', false], ['#btnPrintMap', '#print-player', '#print-copy', true]]) {
            const look = async () => { if (n === 1 && !walls && (await page.isChecked(box))) await shot(page, 'lone' + item.slice(4) + '-' + w); got.push(plain(await page.innerText(line))); };
            await file(page, item, box); if ((await page.isChecked(box)) !== startsPlayer) got.push('the box of ' + item + ' starts the other way'); await look(); await page.click(box); await look(); await page.keyboard.press('Escape'); await closed(page);
          }
          report('8c. At ' + w + ' px with ' + n + ' such door(s)' + (walls ? ' and walls beside it' : '') + ', the picture and the print window say what players see', got.join('|') === [DM_LINE, want, want, DM_LINE].join('|'), got);
        }
      }
      // The mat sheet counts the doors of the ticked levels, and has a line only when a Player copy would show one.
      await ev(page, () => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'X', width: 14, height: 9 }); map.levels.push(M.makeLevel({ name: 'Below', width: 14, height: 9 })); map.levels.forEach((L, i) => { for (const row of L.cells) for (let x = 0; x < 14; x++) row[x] = M.makeCell('stone'); for (let n = 0; n <= i; n++) M.setEdge(L, 3 + 4 * n, 4, 'n', { type: 'secret' }); }); Editor.setMap(map); });
      const line = async () => plain(await ev(page, () => { const l = document.getElementById('mat-copy'); return l && !l.hidden ? l.textContent : ''; }));
      for (const [w, h] of [[1440, 900], [390, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await file(page, '#btnMatSheet', '#mat-player');
        const level = page.locator('.mat-level input'), got = [await line()];
        await page.check('#mat-player'); got.push(await line()); await shot(page, 'lone-mat-' + w);
        for (const [i, tick] of [[1, false], [0, false], [1, true]]) { await level.nth(i).setChecked(tick); got.push(await line()); }
        await page.uncheck('#mat-player'); got.push(await line());
        const THREE = 'This is the Player copy, but 3 secret doors show as lone walls. Draw walls beside them to hide them.';
        report('8c. At ' + w + ' px the mat sheet window says it for the levels that are ticked, on a Player copy only', got.join('|') === ['', THREE, ONE, '', TWO, ''].join('|'), got);
        await page.keyboard.press('Escape'); await closed(page);
      }
    });

    add('9. Every width', async () => {
      const page = await fresh(); await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page);
      const share = async () => { await shareWindow(page); };
      const lone = (n) => ev(page, (n) => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'X', width: 14, height: 9 }), L = map.levels[0]; for (const row of L.cells) for (let x = 0; x < 14; x++) row[x] = M.makeCell('stone'); for (let i = 0; i < n; i++) M.setEdge(L, 3 + 4 * i, 4, 'n', { type: 'secret' }); Editor.setMap(map); }, n);
      const windows = [ // the picker comes first: the fixture replaces the map from code while an edit waits to be saved, and New map would then ask first
        ['the setting picker', async () => { await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForSelector('#new-create'); }, '.picker-head, .picker-other > :not(.picker-pair), .picker-make, .blank-card'],
        ['Share, a link that gives this map', share],
        ['Share, an edited map', async () => { await fixture(page); await ev(page, () => Gridwalk.Editor.setProp(null, 'seed', 'x')).catch(() => {}); await share(); }],
        ['Export PNG', () => file(page, '#btnExport', '#exp-player')], ['Export PNG, Player copy', () => file(page, '#btnExportPlayer', '#exp-player')],
        ['Print at one inch a square', () => file(page, '#btnPrintMap', '#print-preview')], ['the same, DM copy', async () => { await file(page, '#btnPrintMap', '#print-preview'); await page.uncheck('#print-player'); }],
        ['Export PNG, a lone secret door', async () => { await lone(1); await file(page, '#btnExportPlayer', '#exp-player'); }], ['Print, two lone secret doors', async () => { await lone(2); await file(page, '#btnPrintMap', '#print-preview'); await page.check('#print-player'); }],
        ['Creature standees', async () => { await fixture(page); await file(page, '#btnStandees', '#sb-named'); }], ['Creature standees, none', async () => { await fixture(page, []); await page.click('#btnFile'); await page.click('#btnStandees'); await page.waitForSelector('.modal'); }],
        ['Mat sheet', () => file(page, '#btnMatSheet', '#mat-player')], ['Mat sheet, two lone secret doors', async () => { await lone(2); await file(page, '#btnMatSheet', '#mat-player'); await page.check('#mat-player'); }],
      ];
      for (const [what, show, only] of windows) {
        await page.setViewportSize({ width: 1440, height: 900 }); await show();
        for (const wide of [false, true]) { const seen = await sweep(page, { wide, only, step: STEP }); report('9. ' + what + ' reads well from 330 to 1440 px wide' + (wide ? ', wider letters' : ''), seen.length === 0, seen.slice(0, 8)); }
        await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Escape'); await closed(page);
      }
    });

    add('10. Small windows', async () => {
      const page = await fresh(); await start(page); await fixture(page);
      /** Walks through the open window with Tab, once round. Names each stop that is not wholly in view, or outside the window. */
      const walk = async () => {
        const hidden = new Set(), away = new Set(); let stops = 0;
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press('Tab'); await settle(page);
          const s = await ev(page, () => {
            const a = document.activeElement, m = document.querySelector('#modalRoot .modal'); if (!a || a === document.body || a === document.documentElement) return { name: '-' };
            const name = a.id || a.dataset.style || a.textContent.trim().slice(0, 20) || a.className; if (!m.contains(a)) return { name, away: true }; if (a === m) return { name: '-' }; // Firefox stops on a window that scrolls
            const again = a === window.firstStop; window.firstStop = window.firstStop || a;
            const r = a.getBoundingClientRect(), foot = m.querySelector('.foot'), b = m.getBoundingClientRect(), low = Math.min(innerHeight, b.bottom, foot.contains(a) ? 1e9 : foot.getBoundingClientRect().top);
            return { name, again, hidden: r.top < Math.max(0, b.top) - 1 || r.bottom > low + 1 };
          });
          if (s.again) break; if (s.name === '-') continue; stops++; if (s.away) away.add(s.name); else if (s.hidden) hidden.add(s.name);
        }
        await ev(page, () => { delete window.firstStop; });
        return { stops, hidden: [...hidden], away: [...away] };
      };
      for (const [w, h, long] of [[1920, 480], [1024, 480], [861, 480], [600, 480], [600, 720], [390, 720], [330, 720], [330, 480], [330, 480, 'the lone-wall line'], [600, 480, 'the lone-wall line']]) {
        if (long) await ev(page, () => { const { Model: M, Editor } = Gridwalk, L = Editor.level(); for (const x of [5, 7]) M.setEdge(L, x, 4, 'n', null); }); // the line beside the buttons is then twice as long
        await page.setViewportSize({ width: w, height: h }); await file(page, '#btnPrintMap', '#print-preview'); await page.check('#print-player'); await page.check('#print-creatures');
        await page.focus('#print-player'); const got = await walk();
        report('10. Print at ' + w + ' by ' + h + (long ? ' with ' + long : '') + ': every field that Tab reaches is in view, above the buttons', got.stops >= 12 && !got.hidden.length && !got.away.length, got);
        if (h === 480 && w < 700) { await page.focus('#print-margin'); await shot(page, 'print-margin-' + w); }
        await page.keyboard.press('Escape'); await closed(page);
      }
      for (const [w, h] of [[330, 480], [390, 480], [600, 400], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: h }); await file(page, '#btnExport', '#exp-player');
        const v = await inView(page, ['#exp-copy', '.modal .foot .primary']); report('10. Export PNG at ' + w + ' by ' + h + ' opens with the DM copy line and its button in view', all(v), v);
        await shot(page, 'export-' + w + 'x' + h);
        await page.check('#exp-player'); await page.check('#exp-creatures'); await page.focus('#exp-player'); const got = await walk();
        report('10. and Tab hides nothing behind the buttons', got.stops >= 7 && !got.hidden.length && !got.away.length, got);
        await page.keyboard.press('Escape'); await closed(page);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const [what, item, ready] of [['Creature standees', '#btnStandees', '#sb-named'], ['Mat sheet', '#btnMatSheet', '#mat-player']]) {
        await file(page, item, ready); const got = await walk(); report('10. ' + what + ': Tab stays in the window', got.stops > 2 && !got.away.length, got); await page.keyboard.press('Escape'); await closed(page);
      }
      await page.focus('#btnFile'); await page.keyboard.press('Tab');
      report('10. Once the window is closed, Tab moves through the page again', await ev(page, () => !!document.activeElement.closest('#app')));
      await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForSelector('#new-create'); const wide = [];
      for (const letters of [false, true]) {
        const style = letters ? await page.addStyleTag({ content: WIDE }) : null;
        for (let w = 330; w <= 900; w += w < 430 ? 5 : 30) { await page.setViewportSize({ width: w, height: 800 }); wide.push(...await ev(page, (w) => { const c = document.getElementById('new-blank'), b = c.getBoundingClientRect(); return [...c.children].filter((k) => { const r = document.createRange(); r.selectNodeContents(k); return [r, k].some((q) => { const x = q.getBoundingClientRect(); return x.right > b.right || x.bottom > b.bottom; }); }).map((k) => w + ' ' + k.tagName); }, w)); if (w === 330 && !letters) { await page.locator('#new-blank').scrollIntoViewIfNeeded(); await shot(page, 'blank-330'); } }
        if (style) await style.evaluate((s) => s.remove());
      }
      report('10. The Blank canvas card holds its text at every narrow width, also with wider letters', !wide.length, wide);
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
