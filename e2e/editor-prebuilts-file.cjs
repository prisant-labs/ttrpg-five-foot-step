// Browser check of the DM's own prebuilts as a file (#44): Save to a file, Add from a file, and a prebuilts file on the way of a map, with real clicks,
// a real download and the real file chooser. A drop is the event a browser sends, with a real File in it. In Chromium one drop comes from the disk, through the browser's own drag.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/pbfile-*.png, exits non-zero on any failure.
// What a file may hold, and what each message says, is tested in tests/prebuilts-file.test.ts.
const fs = require('fs'), path = require('path');
fs.mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const { WIDE } = require('./text-fit.cjs');
const KEY = 'gridwalk.prebuilts';
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const dir = path.resolve('e2e/out/pbfile'); fs.mkdirSync(dir, { recursive: true });
const onDisk = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };

async function open(ctx, errors) {
  const page = await ctx.newPage(), G = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms || 120);
  page.on('console', (m) => { if (!E2E.ignoreConsole(m) && (m.type() === 'error' || m.type() === 'warning')) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); page.on('dialog', (d) => { errors.push('a dialog opened: ' + d.message()); d.dismiss(); });
  await E2E.openEditor(page);
  if (await page.locator('#new-blank').count()) { await page.click('#new-blank'); await page.click('#new-create'); await wait(200); }
  /** A map with a room of planks and a goblin, and an edit that is not saved yet. */
  const room = () => G(() => {
    const M = Gridwalk.Model, E = Gridwalk.Editor, m = M.makeMap({ name: 'My open map', width: 24, height: 18 }), L = m.levels[0];
    for (let y = 2; y <= 5; y++) for (let x = 2; x <= 6; x++) L.cells[y][x] = M.makeCell('wood_planks');
    for (let x = 2; x <= 6; x++) { M.setEdge(L, x, 2, 'n', { type: 'wall' }); M.setEdge(L, x, 6, 'n', { type: x === 4 ? 'door' : 'wall' }); }
    for (let y = 2; y <= 5; y++) { M.setEdge(L, 2, y, 'w', { type: 'wall' }); M.setEdge(L, 7, y, 'w', { type: 'wall' }); }
    L.objects.push(M.makeObject('chest', 5, 2), M.makeObject('table', 3, 4)); E.setMap(m); const v = E.state.view; v.zoom = 30; v.ox = 190; v.oy = 40; E.invalidate();
  });
  const at = async (x, y) => { const v = await G(() => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return { z: v.zoom, x: r.left + v.ox, y: r.top + v.oy }; }); return [v.x + x * v.z, v.y + y * v.z]; };
  /** Mark an area by hand and save it as a prebuilt, as the DM does. */
  const keep = async (a, b, name) => {
    await page.keyboard.press('v'); await page.locator('#mbSelect button').nth(1).click(); await wait();
    await page.mouse.move(...(await at(...a))); await page.mouse.down(); await page.mouse.move(...(await at(...b)), { steps: 4 }); await page.mouse.up(); await wait();
    await page.click('#mbSaveArea'); await page.fill('#pb-name', name); await page.press('#pb-name', 'Enter'); await wait(150);
  };
  const map = () => G(() => JSON.stringify([Gridwalk.Model.serialize(Gridwalk.Editor.state.map), Gridwalk.History.sizes().undo]));
  const names = () => G((k) => (JSON.parse(localStorage.getItem(k)) || { prebuilts: [] }).prebuilts.map((p) => p.name), KEY);
  const listed = () => page.locator('#catalog [data-sub="pre:mine"] .cat-item.pre span').allInnerTexts();
  const said = () => G(() => document.querySelector('#toasts .toast')?.innerText || document.getElementById('stTool').textContent);
  /** What a file that arrives changes: the stored prebuilts, the open map or the message. A file is read in the background, so wait for that and not for a time. */
  const seen = () => G((k) => [localStorage.getItem(k), Gridwalk.Editor.state.map.name, Gridwalk.History.sizes().undo, document.getElementById('toasts').innerText, document.getElementById('stTool').textContent].join('|'), KEY);
  const arrival = async (act) => {
    let was = await seen(); await act();
    for (let i = 0; i < 200; i++) { const now = await seen(); if (now !== was) { if (await said()) break; was = now; } await wait(50); } // an older message that goes away is not the answer
    await wait();
  };
  const hush = async () => { const t = page.locator('#toasts .toast'); if (await t.count()) await t.first().click(); };
  /** Press a button that opens the file chooser, and pick a file from the disk in it. */
  const choose = async (press, file) => { await hush(); const [c] = await Promise.all([page.waitForEvent('filechooser'), press()]); await arrival(() => c.setFiles(file)); };
  const addFrom = (file) => choose(() => page.locator('.pb-files button', { hasText: 'from a file' }).click(), file);
  const fileOpen = (file) => choose(async () => { await page.click('#btnFile'); await page.click('#btnLoad'); }, file);
  /** Drop files, given as name and text, on a part of the page. Gives back whether the page took them: if not, the browser opens the file itself. */
  const dropOn = async (sel, ...files) => { await hush(); let took; await arrival(async () => { took = await G(([sel, files]) => {
    const on = document.querySelector(sel), dt = new DataTransfer(); for (const [name, text] of files) dt.items.add(new File([text], name, { type: 'application/json' }));
    return ['dragenter', 'dragover', 'drop'].map((type) => { const ev = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }); on.dispatchEvent(ev); return ev.defaultPrevented; }).every(Boolean);
  }, [sel, files]); }); return took; };
  const drop = (name, text) => dropOn('#stage', [name, text]);
  const paste = async (t) => { await hush(); await arrival(() => G((t) => { const d = new DataTransfer(); d.setData('text/plain', t); const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: d }); if (!ev.clipboardData || !ev.clipboardData.getData('text')) Object.defineProperty(ev, 'clipboardData', { value: { getData: () => t } }); document.getElementById('cv').dispatchEvent(ev); }, t)); };
  /** Press a button that saves, and give back the file's name and text. */
  const download = async (press) => { const [d] = await Promise.all([page.waitForEvent('download'), press()]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  const modal = () => page.locator('#modalRoot .modal');
  return { page, G, wait, room, keep, map, names, listed, said, addFrom, fileOpen, drop, dropOn, arrival, hush, paste, download, modal };
}
/** Lines of a box's text that hold one word only, after a line with more. */
const runts = (page, sel) => page.evaluate((sel) => {
  const out = [];
  for (const p of document.querySelectorAll(sel)) {
    if (!p.offsetParent && getComputedStyle(p).position !== 'fixed') continue;
    const lines = new Map(), walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/[^ \n]+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); for (const b of r.getClientRects()) { const k = Math.round(b.top / 6); lines.set(k, (lines.get(k) || []).concat(m[0].split('\u00a0'))); } }
    const last = [...lines].sort((a, b) => a[0] - b[0]);
    if (last.length > 1 && last[last.length - 1][1].length === 1) out.push(p.textContent);
    if (p.scrollWidth > p.clientWidth + 1) out.push('too wide: ' + p.textContent);
  }
  return out;
}, sel);

(async () => {
  const browser = await E2E.launch(), errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const p = await open(ctx, errors), { page, G } = p; await p.room();

    // ---- 1. Save to a file.
    await page.keyboard.press('p'); await p.wait(250);
    check('with none of your own yet, the list ends in a way to add some, and offers no save', same(await page.locator('.pb-files button').allInnerTexts(), ['Add prebuilts from a file…']) && await page.locator('.pb-files button').isVisible(), await page.locator('.pb-files').allInnerTexts());
    await page.screenshot({ path: 'e2e/out/pbfile-1-empty.png' });
    await p.keep([2.5, 2.5], [6.5, 5.5], 'Guard post'); await p.keep([4.5, 2.5], [6.5, 3.5], 'Strongroom');
    await page.keyboard.press('p'); await p.wait(250);
    check('both files buttons are in My prebuilts', same(await page.locator('.pb-files button').allInnerTexts(), ['Add from a file…', 'Save all to a file']), await page.locator('.pb-files button').allInnerTexts());
    const all = await p.download(() => page.locator('.pb-files button', { hasText: 'Save all' }).click()); await p.wait();
    check('Save all gives one file with both, under a name no map has', all.name === 'my-own.prebuilts.json' && same(JSON.parse(all.text).prebuilts.map((x) => x.name), ['Guard post', 'Strongroom']) && /^Saved 2 prebuilts to my-own\.prebuilts\.json\.$/.test(await p.said()), [all.name, await p.said()]);
    await page.locator('#catalog .cat-item.pre', { hasText: 'Guard post' }).click(); await p.wait(); await page.screenshot({ path: 'e2e/out/pbfile-2-buttons.png' });
    const one = await p.download(() => page.locator('#myPrebuiltActs button', { hasText: 'Save file' }).click());
    check('a chosen prebuilt saves on its own', one.name === 'guard-post.prebuilts.json' && same(JSON.parse(one.text).prebuilts.map((x) => x.name), ['Guard post']), one.name);

    // ---- 2. Another computer: the browser holds none. A second tab is open.
    await G((k) => localStorage.removeItem(k), KEY); await E2E.reloadEditor(page); if (await p.modal().count()) await page.keyboard.press('Escape'); await p.room(); await page.keyboard.press('p'); await p.wait(250);
    const q = await open(ctx, errors); await q.page.keyboard.press('p'); await q.wait(250);
    await page.bringToFront(); const was = await p.map();
    await p.addFrom(onDisk(all.name, all.text));
    check('Add prebuilts from a file brings both back, and shows them', same(await p.names(), ['Guard post', 'Strongroom']) && same(await p.listed(), ['Guard post', 'Strongroom']) && /^Added 2 prebuilts under My\s+prebuilts\.$/.test(await p.said()), [await p.names(), await p.listed(), await p.said()]);
    check('the map and its Undo are as they were', (await p.map()) === was);
    await page.screenshot({ path: 'e2e/out/pbfile-3-added.png' });
    check('the other tab sees them', (await q.page.locator('#catalog .sub-head').first().innerText()).includes('My prebuilts') && (await q.G(() => document.getElementById('catalogCount').textContent)) === (await p.G(() => document.getElementById('catalogCount').textContent)), await q.page.locator('#catalog .sub-head').allInnerTexts());
    const text = () => G((k) => localStorage.getItem(k), KEY), held = await text();
    await p.addFrom(path.join(dir, all.name));
    check('the same file again adds nothing, and says so', (await text()) === held && /You already have all 2 prebuilts in\s+it\.$/.test(await p.said()), await p.said());
    await page.locator('#catalog .cat-item.pre', { hasText: 'Strongroom' }).click(); await page.mouse.move(900, 500); await p.wait(); await page.mouse.down(); await page.mouse.up(); await p.wait();
    check('one that came from the file can be stamped', (await G(() => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'chest').length)) === 2);

    // ---- 3. A drop, with a name in use, one that is there already and one that cannot be read.
    const other = JSON.parse(all.text); other.prebuilts[0].floors[0].note = 'Loose board'; other.prebuilts.push(Object.assign(JSON.parse(one.text).prebuilts[0], { id: 'campsite', name: '<img src=x onerror=alert(1)>' }), { format: 9, name: 'Later' });
    const edited = await p.map(); await p.drop('from-a-friend.prebuilts.json', JSON.stringify(other, null, 2));
    check('a dropped prebuilts file adds its prebuilts, and says what was added, renamed and skipped', same(await p.names(), ['Guard post', 'Strongroom', 'Guard post (2)', '<img src=x onerror=alert(1)>']) && /^Added 2 prebuilts under My prebuilts\. “Guard post” came in as “Guard post \(2\)”, because that name was taken\. 1 was skipped, because you already have it\. 1 could not be read and was left\s+out\.$/.test(await p.said()), [await p.names(), await p.said()]);
    check('the open map stays, with no question', (await p.map()) === edited && !(await p.modal().count()));
    check('no one-word last line in the message or the note', same(await runts(page, '#toasts .toast, .pb-came p'), []), await runts(page, '#toasts .toast, .pb-came p'));
    await p.wait(250); await page.screenshot({ path: 'e2e/out/pbfile-4-dropped.png' });
    check('the built-in prebuilt whose id the file used is as it was', (await G(() => Gridwalk.Library.get('campsite').name)) === 'Campsite');
    await page.locator('.pb-came button').click(); await p.wait();
    check('Take them out again removes what the file added, and nothing else', same(await p.names(), ['Guard post', 'Strongroom']) && !(await page.locator('.pb-came').count()) && (await p.map()) === edited, await p.names());

    // On the list, where the prebuilts are, and several files at once.
    const alone = JSON.parse(one.text).prebuilts[0], fileOf = (...items) => JSON.stringify({ kind: 'five-foot-step-prebuilts', format: 1, prebuilts: items }), named = (name) => Object.assign({}, alone, { name });
    check('a file dropped on the list is added too, and the browser does not open it', (await p.dropOn('#catalog', ['on-the-list.prebuilts.json', fileOf(named('On the list'))])) && same(await p.names(), ['Guard post', 'Strongroom', 'On the list']) && !(await G(() => document.getElementById('stage').classList.contains('dropping'))), await p.names());
    if (E2E.isChromium) {
      const c = await ctx.newCDPSession(page), box = await page.locator('#catalog').boundingBox(), tabs = ctx.pages().length, data = { items: [], files: [onDisk('from-disk.prebuilts.json', fileOf(named('From the disk')))], dragOperationsMask: 1 };
      await p.hush(); await p.arrival(async () => { for (const type of ['dragEnter', 'dragOver', 'drop']) await c.send('Input.dispatchDragEvent', { type, x: box.x + 60, y: box.y + 60, data }); });
      check('so is a file from the disk, through the browser\'s own drag, and no tab opens', (await p.names()).at(-1) === 'From the disk' && ctx.pages().length === tabs && /^Added under My prebuilts: “From the\sdisk”\.$/.test(await p.said()), [await p.names(), ctx.pages().length, await p.said()]);
      const had = await p.names(), here = page.url(); await page.click('#btnFile'); await page.click('#btnNew'); await p.wait(); const win = await p.modal().boundingBox();
      for (const type of ['dragEnter', 'dragOver', 'drop']) await c.send('Input.dispatchDragEvent', { type, x: win.x + win.width / 2, y: win.y + 30, data }); await p.wait(400);
      check('on an open window a file from the disk is refused, and the browser does not open it', (await p.modal().count()) === 1 && page.url() === here && ctx.pages().length === tabs && same(await p.names(), had), [await p.names(), page.url(), ctx.pages().map((x) => x.url())]);
      await page.keyboard.press('Escape'); await p.wait();
    } else await p.dropOn('#catalog', ['from-disk.prebuilts.json', fileOf(named('From the disk'))]);
    await page.click('#btnFile'); await page.click('#btnNew'); await p.wait(); const before = await p.names(), refused = await G((text) => {
      const on = document.querySelector('#modalRoot .modal'), files = new DataTransfer(), words = new DataTransfer(); files.items.add(new File([text], 'on-a-window.prebuilts.json')); words.setData('text/plain', 'cave');
      const field = document.createElement('input'); on.append(field);
      const sent = (at, type, dataTransfer) => { const ev = new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }); at.dispatchEvent(ev); return ev.defaultPrevented; };
      const out = [sent(on, 'dragenter', files), sent(on, 'dragover', files), !document.querySelector('.dropping'), sent(on, 'drop', files), sent(field, 'dragover', words), sent(on, 'dragover', words)]; field.remove(); return out;
    }, fileOf(named('On a window'))); await p.wait(200); await page.keyboard.press('Escape'); await p.wait();
    check('a file dropped on an open window is refused with no outline, and only a text field takes dragged text', same(refused, [true, true, true, true, false, true]) && same(await p.names(), before) && !(await p.modal().count()), [refused, await p.names()]);
    // Menus and messages lie beside the editor in the page, and a second file is often dropped while the first one's message still shows.
    await G(() => Gridwalk.UI.toast('Only a message.', 'warn')); const onMessage = await G((text) => {
      const files = new DataTransfer(); files.items.add(new File([text], 'on-a-message.prebuilts.json'));
      return ['dragenter', 'dragover', 'drop'].map((type) => { const ev = new DragEvent(type, { dataTransfer: files, bubbles: true, cancelable: true }); document.querySelector('#toasts .toast').dispatchEvent(ev); return ev.defaultPrevented; });
    }, fileOf(named('On a message'))); for (let i = 0; i < 100 && (await p.names()).at(-1) !== 'On a message'; i++) await p.wait(50);
    check('a file dropped on a message is added', same(onMessage, [true, true, true]) && (await p.names()).at(-1) === 'On a message', [onMessage, await p.names()]);
    if (E2E.isChromium) { // the browser's own drag: over a message that goes away meanwhile, and out of the window
      const c = await ctx.newCDPSession(page), stage = await page.locator('#stage').boundingBox(), data = { items: [], files: [path.join(dir, 'from-disk.prebuilts.json')], dragOperationsMask: 1 }, outline = () => G(() => document.getElementById('stage').classList.contains('dropping'));
      await p.hush(); await G(() => Gridwalk.UI.toast('Only a message.', 'warn')); await p.wait(250); const m = await page.locator('#toasts .toast').boundingBox(), over = { x: m.x + m.width / 2, y: m.y + m.height / 2 }, map = { x: stage.x + stage.width / 2, y: stage.y + stage.height - 80 }, seen = [];
      const go = async (type, at) => { await c.send('Input.dispatchDragEvent', { type, ...at, data }); await p.wait(60); };
      await go('dragEnter', map); await go('dragOver', map); await go('dragOver', over); seen.push(await outline());
      await page.evaluate(() => document.querySelector('#toasts .toast').click()); await p.wait(300); await go('dragOver', over); await go('dragOver', map); seen.push(await outline());
      await go('dragOver', { x: -20, y: -20 }); seen.push(await outline()); // a scripted dragCancel sends the page nothing
      check('the outline goes when the drag leaves, also after a message went away under it', same(seen, [true, true, false]) && !(await page.locator('#toasts .toast').count()), seen);
    }
    const mapNow = await G(() => Gridwalk.IO.toJSON(Object.assign(Gridwalk.Generators.newMap('dungeon', 'beside', { levels: 1 }), { name: 'Beside' })));
    await p.dropOn('#stage', ['m1.prebuilts.json', fileOf(named('M1'))], ['beside.battlemap.json', mapNow], ['m2.prebuilts.json.txt', fileOf(named('M2'))]);
    check('of several files, all prebuilts are added, and the message names the one that was not used', same((await p.names()).slice(-2), ['M1', 'M2']) && /^Added 2 prebuilts under My prebuilts\. “beside\.battlemap\.json” was not used, because it holds no prebuilts\. To open a map, drop it on its\s+own\.$/.test(await p.said()) && (await p.map()) === edited, [await p.names(), await p.said()]);
    check('one-word last lines: none there', same(await runts(page, '#toasts .toast, .pb-came p'), []), await runts(page, '#toasts .toast, .pb-came p')); await p.wait(250); await page.screenshot({ path: 'e2e/out/pbfile-9-several.png' });
    await page.fill('#catalogSearch', 'M1'); await p.wait(); check('a search shows what it finds, without the buttons for files', same(await p.listed(), ['M1']) && !(await page.locator('.pb-files, .pb-came').count()), await p.listed()); await page.fill('#catalogSearch', ''); await p.wait();
    await p.addFrom(onDisk('backup.prebuilts.json', fileOf(alone, { format: 9, name: 'Crypt' }, { format: 9, name: 'Pier' }, { format: 1, name: 'Bad' })));
    check('a file with nothing new says how many in it could not be read', /^Nothing was added from “backup\.prebuilts\.json”\. You already have 1 of the 4 prebuilts in it, and the other 3 could not be\s+read\.$/.test(await p.said()), await p.said()); await p.wait(250); await page.screenshot({ path: 'e2e/out/pbfile-10-unread.png' });
    // A name of 78 letters in a small window: the bottom line may cut off its end, but not where the prebuilt went.
    await page.setViewportSize({ width: 900, height: 620 });
    for (const css of ['', '* { font-family: Verdana, sans-serif !important; }']) {
      const style = await page.addStyleTag({ content: css || 'i {}' }); await p.addFrom(onDisk('long.prebuilts.json', fileOf(named((css ? 'Another' : 'The very') + ' long hall of the forgotten mountain king below the old north gate')))); await p.wait();
      const line = await G(() => { const e = document.getElementById('stTool'), r = document.createRange(); r.setStart(e.firstChild, 0); r.setEnd(e.firstChild, 'Added under My prebuilts: “'.length); return { text: e.textContent, needs: r.getBoundingClientRect().width, has: e.clientWidth, hidden: getComputedStyle(e).visibility }; });
      check('a long name leaves the place readable' + (css ? ', in Verdana' : ''), /^Added under My prebuilts:\s“/.test(line.text) && line.hidden === 'visible' && line.needs < line.has, line); await page.screenshot({ path: 'e2e/out/pbfile-11-long' + (css ? '-verdana' : '') + '.png' });
      await page.locator('#catalogList .cat-item, #catalogSection .cat-item').filter({ hasText: 'long hall' }).last().click(); await p.wait();
      const turn = await G(() => { const b = [...document.querySelectorAll('.opt-row .btn')].find((e) => e.textContent === 'Turn (R)'), r = b && document.createRange(); if (b) r.selectNodeContents(b); return b && { lines: new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size, beside: b.previousSibling.textContent }; });
      check('and the button Turn (R) beside it stays on one line' + (css ? ', in Verdana' : ''), !!turn && turn.lines === 1 && /long hall/.test(turn.beside), turn); await style.evaluate((s) => s.remove());
    }
    // A name that is one very long word breaks inside its line, and the button beside it stays in the panel.
    await p.addFrom(onDisk('word.prebuilts.json', fileOf(named('Donaudampfschifffahrtsgesellschaftskapitaenswitwenversammlungshaus')))); await p.wait();
    await page.locator('#catalogList .cat-item, #catalogSection .cat-item').filter({ hasText: 'Donaudampf' }).last().click();
    for (const width of [1440, 900, 700]) {
      await page.setViewportSize({ width, height: 800 }); await p.wait(200);
      const far = await G(() => { const b = [...document.querySelectorAll('.opt-row .btn')].find((e) => e.textContent === 'Turn (R)'), l = b.previousSibling, panel = document.getElementById('toolOptions').getBoundingClientRect(), r = b.getBoundingClientRect(); return { name: l.textContent, over: Math.round(r.right - panel.right), wide: r.width, apart: Math.round(r.left - l.getBoundingClientRect().right), spill: l.scrollWidth - l.clientWidth }; });
      check('a name of one very long word leaves Turn (R) in the panel, ' + width + ' pixels wide', /^Donaudampf/.test(far.name) && far.wide > 0 && far.over <= 0 && far.apart >= 0 && far.spill <= 0, far); await page.screenshot({ path: 'e2e/out/pbfile-12-word-' + width + '.png' });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    check('Open a file in Home names both kinds of file, as File, then Open does', await G(() => { document.getElementById('btnHome').click(); const t = document.getElementById('home-file').title; return t === document.getElementById('btnLoad').title && t.includes('.prebuilts.json'); })); await page.keyboard.press('Escape'); await p.wait(900);

    // ---- 4. The wrong way in, both directions.
    await G(([k, text]) => localStorage.setItem(k, text), [KEY, all.text]); await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.prebuilts', storageArea: localStorage }))); await p.wait();
    const mapText = await G(() => Gridwalk.IO.toJSON(Object.assign(Gridwalk.Generators.newMap('dungeon', 'file-seed', { levels: 1 }), { name: 'Another map' }))), mapFile = onDisk('another-map.battlemap.json', mapText);
    await p.addFrom(mapFile);
    check('a map picked under Add from a file is not opened, and the message says how to', (await p.map()) === edited && same(await p.names(), ['Guard post', 'Strongroom']) && /^Nothing was added from “another-map\.battlemap\.json”\. This is a map, .* choose File, then\s+Open\.$/.test(await p.said()), await p.said());
    check('that message has no one-word last line', same(await runts(page, '#toasts .toast'), []), await runts(page, '#toasts .toast')); await p.wait(250); await page.screenshot({ path: 'e2e/out/pbfile-5-map.png' });
    await G((k) => localStorage.removeItem(k), KEY); await E2E.reloadEditor(page); if (await p.modal().count()) await page.keyboard.press('Escape'); await p.room(); const kept = await p.map();
    await p.fileOpen(onDisk('plain.json', all.text));
    check('File, then Open knows a prebuilts file under any name: it adds, and the map stays', (await p.map()) === kept && same(await p.names(), ['Guard post', 'Strongroom']) && /^Added 2 prebuilts/.test(await p.said()), [await p.names(), await p.said()]);
    await p.drop('trick.battlemap.json', JSON.stringify(Object.assign(JSON.parse(mapText), JSON.parse(one.text))));
    check('a prebuilts file with levels in it never replaces the map', (await p.map()) === kept && /You already have the prebuilt in\s+it\./.test(await p.said()), await p.said());
    for (const [name, bad] of [['cut short', all.text.slice(0, 200)], ['newer', '{"kind":"five-foot-step-prebuilts","format":7,"prebuilts":[]}'], ['too many', JSON.stringify({ kind: 'five-foot-step-prebuilts', format: 1, prebuilts: Array(1001).fill({}) })], ['too large', all.text + ' '.repeat(2e6)]]) {
      await p.drop('bad.prebuilts.json', bad); check('refused, and nothing changes: ' + name, (await p.map()) === kept && same(await p.names(), ['Guard post', 'Strongroom']) && /^Nothing was added from “bad\.prebuilts\.json”\. /.test(await p.said()), await p.said());
    }
    await G(() => { const real = JSON.parse; window.__longest = 0; window.__parse = real; JSON.parse = function (t, ...more) { window.__longest = Math.max(window.__longest, String(t).length); return real.call(this, t, ...more); }; });
    for (const [where, huge] of [['first', all.text + ' '.repeat(3e6)], ['last', '{"format":1,"prebuilts":[],' + ' '.repeat(3e6) + '"kind":"five-foot-step-prebuilts"}']]) { await p.drop('huge.prebuilts.json', huge); check('a file that is too large is refused before it is parsed, with the mark ' + where, (await G(() => window.__longest)) < 2e6 && /too large\./.test(await p.said()), [await G(() => window.__longest), await p.said()]); }
    await G(() => { JSON.parse = window.__parse; });
    await p.paste(JSON.stringify(other)); check('the pasted text of a prebuilts file adds them too', same(await p.names(), ['Guard post', 'Strongroom', 'Guard post (2)', '<img src=x onerror=alert(1)>']) && (await p.map()) === kept, [await p.names(), await p.said()]);
    await p.paste(one.text); check('the text of one prebuilt is a copied area, and lands on the map', (await p.map()) !== kept && (await p.names()).length === 4 && (await p.said()) === 'Pasted.', await p.said());
    await p.drop('another-map.battlemap.json', mapText); await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Another map', null, { timeout: 10000 }).catch(() => {}); check('a dropped map still opens', (await G(() => Gridwalk.Editor.state.map.name)) === 'Another map');

    // ---- 5. A browser that refuses: the download, then the storage.
    await page.keyboard.press('p'); await p.wait(250); await G(() => { window.__url = URL.createObjectURL; URL.createObjectURL = () => { throw new Error('blocked on purpose'); }; });
    await page.locator('.pb-files button', { hasText: 'Save all' }).click(); await p.wait(200);
    const dump = await page.inputValue('#dump-text');
    check('with downloads blocked, the text is there to copy', JSON.parse(dump).prebuilts.length === 4 && /This browser blocked the download/.test(await p.modal().innerText()), await p.modal().allInnerTexts());
    check('that window has no one-word last line', same(await runts(page, '#modalRoot p'), []), await runts(page, '#modalRoot p')); await page.screenshot({ path: 'e2e/out/pbfile-6-blocked.png' });
    await page.keyboard.press('Escape'); await G(() => { URL.createObjectURL = window.__url; });
    await G((k) => localStorage.removeItem(k), KEY); await E2E.reloadEditor(page); if (await p.modal().count()) await page.keyboard.press('Escape'); await p.room(); await page.keyboard.press('p'); await p.wait(250);
    await G(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('Full', 'QuotaExceededError'); }; });
    await p.addFrom(path.join(dir, all.name)); check('a full browser says so, and nothing is half added', (await text()) === null && /^Nothing was added from “my-own\.prebuilts\.json”\. This browser has no room left/.test(await p.said()), await p.said());
    await G(() => { Storage.prototype.setItem = window.__set; });
    await p.addFrom(onDisk('copied.prebuilts.json', dump)); check('the copied text, kept in a file, brings them back', (await p.names()).length === 4, await p.names());

    // ---- 6. Wide letters, as on GitHub's Linux machines, and a small window.
    for (const [css, what] of [[WIDE, 'wide'], ['* { font-family: Verdana, sans-serif !important; } p, .toast { text-wrap: wrap !important; }', 'Verdana']]) {
      const style = await page.addStyleTag({ content: css }); await G((k) => localStorage.removeItem(k), KEY); await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'gridwalk.prebuilts', storageArea: localStorage }))); await p.wait();
      check(what + ' letters: the button of an empty list fits', same(await runts(page, '.pb-files, .pb-files button'), []), await runts(page, '.pb-files, .pb-files button'));
      await p.addFrom(path.join(dir, all.name)); await p.wait(); const few = await runts(page, '.pb-files, .pb-files button, .pb-came p, .pb-came button');
      await p.drop('a-very-long-name-without-a-space-that-a-friend-gave-to-this-file-of-rooms.prebuilts.json', JSON.stringify(other)); await page.locator('#catalog .cat-item.pre').first().click(); await p.wait();
      check(what + ' letters: nothing in the list or the message ends in one word or sticks out', same([...few, ...(await runts(page, '#toasts .toast, .pb-files, .pb-files button, .pb-came p, .pb-came button, #myPrebuiltActs'))], []), [...few, ...(await runts(page, '#toasts .toast, .pb-files, .pb-files button, .pb-came p, .pb-came button, #myPrebuiltActs'))]);
      await page.screenshot({ path: 'e2e/out/pbfile-7-' + what.toLowerCase() + '.png' });
      const odd = []; for (const w of [320, 390, 480, 620, 900]) { await page.setViewportSize({ width: w, height: 800 }); await p.wait(60); odd.push(...(await runts(page, '#toasts .toast')).map((t) => w + ' px: ' + t)); }
      check(what + ' letters: the message at five widths', same(odd, []), odd);
      await p.addFrom(mapFile).catch(() => {}); await style.evaluate((s) => s.remove()); await page.setViewportSize({ width: 1440, height: 900 });
    }
    // The outline while a file hangs over the map.
    await page.setViewportSize({ width: 1000, height: 700 }); await G(() => document.getElementById('stage').classList.add('dropping')); await p.wait(); await page.screenshot({ path: 'e2e/out/pbfile-8-over.png' });
    check('no errors in the console', !errors.length, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' failed' : 'All prebuilts file checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
