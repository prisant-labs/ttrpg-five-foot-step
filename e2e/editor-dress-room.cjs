// Browser check of Dress a room and Scatter in the Objects panel (#40), with real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/dress-*.png, exits non-zero on any failure.
// What goes where in a room is tested in tests/dress.test.ts, and the steps, the messages and Undo in tests/dress-tool.test.ts.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const { WIDE } = require('./text-fit.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

async function open(ctx, errors, size) {
  const page = await ctx.newPage();
  if (size) await page.setViewportSize(size);
  page.on('console', (m) => { if (E2E.ignoreConsole(m) || /willReadFrequently|WebGL/i.test(m.text())) return; // Chromium's advice about colour() below, and what a browser says about its own 3D drawing or the lack of it when Bird's-eye opens
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => { if (!/Error creating WebGL context/.test(e.message)) errors.push('pageerror: ' + e.message); }); // Firefox on GitHub has no 3D
  await E2E.openEditor(page);
  const G = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms || 60);
  if (await page.locator('#new-blank').count()) { await page.click('#new-blank'); await page.click('#new-create'); await wait(200); }
  /** Two rooms with a door between them, the first with a table of the DM's own, and an open cave below. */
  const rooms = () => G(() => {
    const M = Gridwalk.Model, E = Gridwalk.Editor, m = M.makeMap({ name: 'Dress test', width: 40, height: 40 }), L = m.levels[0];
    L.id = 'lvl_dress'; // the level is part of the seed
    for (const x0 of [2, 11]) {
      for (let y = 2; y < 9; y++) for (let x = x0; x < x0 + 9; x++) L.cells[y][x] = M.makeCell('stone');
      for (let x = x0; x < x0 + 9; x++) { M.setEdge(L, x, 2, 'n', { type: 'wall' }); M.setEdge(L, x, 9, 'n', { type: 'wall' }); }
      for (let y = 2; y < 9; y++) { M.setEdge(L, x0, y, 'w', { type: 'wall' }); M.setEdge(L, x0 + 9, y, 'w', { type: 'wall' }); }
    }
    M.setEdge(L, 11, 5, 'w', { type: 'door' });
    for (let y = 11; y < 40; y++) for (let x = 0; x < 40; x++) L.cells[y][x] = M.makeCell('cave');
    for (let y = 11; y < 40; y++) for (let x = 0; x < 40; x++) if (x + y < 14) L.cells[y][x] = null;
    const own = M.makeObject('table', 5, 5); own.id = 'own'; L.objects.push(own);
    E.setMap(m); const v = E.state.view; v.zoom = 26; v.ox = 150; v.oy = 20; E.invalidate();
  });
  const at = async (x, y) => { const v = await G(() => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return { z: v.zoom, x: r.left + v.ox, y: r.top + v.oy }; }); return [v.x + x * v.z, v.y + y * v.z]; };
  const move = async (x, y) => { await page.mouse.move(...(await at(x, y))); await wait(40); };
  const click = async (x, y) => { await move(x, y); await page.mouse.down(); await page.mouse.up(); await wait(); };
  const text = () => G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const undos = () => G(() => Gridwalk.History.sizes().undo);
  const objects = () => G(() => Gridwalk.Editor.level().objects.map((o) => ({ t: o.typeId, x: o.x, y: o.y, id: o.id })));
  const said = () => G(() => document.querySelector('#toasts .toast')?.innerText || document.getElementById('stTool').textContent);
  const note = () => G(() => document.getElementById('stTool').textContent); // the passing note in the line along the bottom
  const hush = () => G(() => document.querySelector('#toasts .toast')?.click());
  const mode = async (n) => { await page.locator('#objectModes button').nth(n).click(); await wait(); };
  /** The mean colour of a square in the middle of the map's canvas, as it is on screen. */
  const colour = async (x, y) => { const p = await at(x, y); return G(([px, py]) => { const c = document.getElementById('cv'), r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d').getImageData(Math.round((px - r.left) * k) - 3, Math.round((py - r.top) * k) - 3, 6, 6).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += d[i + j]; return s.map((v) => Math.round(v / (d.length / 4))); }, p); };
  return { page, G, wait, rooms, at, move, click, text, undos, objects, said, note, hush, mode, colour, press: async (k) => { await page.keyboard.press(k); await wait(); } };
}
/** The panel's texts whose last line is one word (a no-break space holds two together), and anything that sticks out of the panel. */
const faults = (page) => page.evaluate(() => {
  const out = [], panel = document.getElementById('left').getBoundingClientRect();
  for (const p of document.querySelectorAll('#optHow, #optSection button, #optSection .opt-label, #toasts .toast')) {
    if (!p.offsetParent && getComputedStyle(p).position !== 'fixed') continue;
    const lines = new Map(), walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/[^ \n]+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); for (const b of r.getClientRects()) { const k = Math.round(b.top); lines.set(k, (lines.get(k) || []).concat(m[0].split('\u00a0'))); } }
    const rows = [...lines].sort((a, b) => a[0] - b[0]);
    if (rows.length > 1 && rows[rows.length - 1][1].length === 1) out.push('one word: ' + p.textContent);
    const r = p.getBoundingClientRect(); if (p.closest('#left') && (r.left < panel.left || r.right > panel.right + 0.5 || p.scrollWidth > p.clientWidth + 1)) out.push('sticks out: ' + p.textContent);
  }
  return out;
});

(async () => {
  const browser = await E2E.launch(), errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await open(ctx, errors), { page, G } = p;
    await p.rooms();
    const start = await p.text();

    // ---- 1. The panel: pictures up front, and the object list as it was behind One by one.
    await p.press('o');
    check('the Objects panel starts on One by one, with the object list', /^One by.one$/.test(await page.locator('#objectModes button.on').innerText()) && await page.locator('#catalogSection').isVisible() && await page.locator('#catalog .cat-item').count() > 0);
    await p.mode(1);
    const cards = await page.$$eval('[data-look]', (els) => els.map((b) => { const c = b.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 37) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return { name: b.innerText.trim(), colours: seen.size, w: c.getBoundingClientRect().width }; }));
    check('Dress a room shows a drawn picture for each of the twelve themes, and no object list', cards.length === 12 && cards.every((c) => c.name && c.colours > 20 && c.w > 90) && !(await page.locator('#catalogSection').isVisible()), cards);
    check('the chosen theme is outlined, with no thicker left edge', await page.$eval('[data-look].on', (b) => { const s = getComputedStyle(b); return b.getAttribute('aria-pressed') === 'true' && s.borderLeftWidth === s.borderRightWidth && s.borderLeftColor === s.borderTopColor; }));
    check('the bar along the bottom names the theme and the keys', /Dress\s*Storeroom/.test(await page.locator('#mbChoice').innerText()) && /R\s*another arrangement/.test(await page.locator('#mbKeys').innerText()), await page.locator('#mapBar').innerText());
    check('Another arrangement waits for a room', (await page.getAttribute('#dressAgain', 'aria-disabled')) === 'true');
    check('the panel is as wide as it should be, and no text ends in one word', (await faults(page)).length === 0, await faults(page));

    // ---- 2. The outline before the click.
    await p.move(30.5, 1.5); const plain = await p.colour(4.7, 3.7), other = await p.colour(13.7, 3.7);
    await p.move(3.5, 7.5); const lit = await p.colour(4.7, 3.7);
    check('the room under the pointer is marked, the one next to it is not', lit[2] - lit[0] > plain[2] - plain[0] + 15 && JSON.stringify(await p.colour(13.7, 3.7)) === JSON.stringify(other), [plain, lit]);
    await page.screenshot({ path: 'e2e/out/dress-1-outline.png' });
    check('pointing changes nothing', (await p.text()) === start);

    // ---- 3. A click, Undo, another arrangement by key and by button.
    await page.click('[data-look="crypt"]'); await p.click(3.5, 7.5);
    const first = await p.text(), one = await p.objects();
    check('the finished room is not tinted, only outlined', JSON.stringify(await G(() => { const E = Gridwalk.Editor, ov = {}; E.dress.show(ov, E.state.hover, null, false); return [!!ov.squares, ov.edges.length > 0]; })) === '[false,true]');
    check('a click fills the room, in one step', one.length > 8 && one.every((o) => o.x < 11 && o.y < 9) && (await p.undos()) === 1 && one.some((o) => o.id === 'own' && o.x === 5 && o.y === 5), one.length);
    check('and says so', new RegExp('^Crypt: ' + (one.length - 1) + ' things added').test(await p.said()), await p.said());
    await page.screenshot({ path: 'e2e/out/dress-2-crypt.png' });
    await p.press('Control+z'); check('one Undo empties it again', (await p.text()) === start && (await p.undos()) === 0);
    check('and Another arrangement has nothing to replace', (await page.getAttribute('#dressAgain', 'aria-disabled')) === 'true');
    await p.press('Control+y'); check('Redo fills it as it was', (await p.text()) === first && (await page.getAttribute('#dressAgain', 'aria-disabled')) === null);
    await p.press('r'); const second = await p.text();
    check('R gives another arrangement, in one step', second !== first && (await p.undos()) === 2 && (await p.objects()).some((o) => o.id === 'own'));
    await p.press('Control+z'); check('the first Undo goes back to the arrangement before it', (await p.text()) === first);
    await p.press('Control+y'); await page.click('#dressAgain'); await p.wait();
    check('the button does the same as R', (await p.undos()) === 3 && ![first, second].includes(await p.text()));
    await page.keyboard.down('r'); await page.keyboard.down('r'); await page.keyboard.down('r'); await page.keyboard.up('r'); await p.wait();
    check('a held R gives one arrangement', (await p.undos()) === 4, await p.undos());
    /** Enter held on a button that the keyboard reached: the button is built again after each arrangement, and keeps the keyboard. */
    // The keyboard reaches the button by Tab, so it shows its ring. WebKit on Linux ignores the first Shift+Tab after a mouse click on the button, so look where Tab went.
    const hold = async (q, sel, key) => { for (let i = 0; i < 3; i++) { await q.page.locator(sel).focus(); await q.page.keyboard.press('Shift+Tab'); await q.page.keyboard.press('Tab'); if (await q.G((s) => document.activeElement === document.querySelector(s), sel)) break; } const n = await q.undos(); for (let i = 0; i < 4; i++) await q.page.keyboard.down(key); await q.wait(); const down = await q.undos(); await q.page.keyboard.up(key); await q.wait(); return [down - n, (await q.undos()) - n, await q.G((s) => document.activeElement === document.querySelector(s), sel)]; };
    const enter = await hold(p, '#dressAgain', 'Enter'); check('Enter held on the button gives one arrangement, and the button keeps the keyboard', JSON.stringify(enter) === '[1,1,true]', enter);
    const space = await hold(p, '#dressAgain', ' '); check('and a held Space at most one', space[1] <= 1, space); console.log('note: Space held on the button: ' + JSON.stringify(space));
    await p.press('b'); await p.click(20.5, 12.5); await p.press('o');
    const painted = await p.text(), steps = await p.undos(); await p.press('r');
    check('after any other change R leaves the room alone, and says why', steps > 4 && (await p.text()) === painted && /while nothing else has.changed/.test(await p.said()), await p.said());
    await p.hush(); check('and the button is off', (await page.getAttribute('#dressAgain', 'aria-disabled')) === 'true');
    while (await p.undos()) await p.press('Control+z');
    check('Undo to the start gives the map back', (await p.text()) === start);

    // A second click on the same room, for a DM who hopes for another room: R then gives the whole room a new arrangement, not only what the second click added.
    await page.click('[data-look="library"]'); await G(() => { Gridwalk.Editor.state.dressDensity = 'sparse'; }); await p.click(3.5, 7.5); const click1 = await p.text(); await p.wait(800);
    await G(() => { Gridwalk.Editor.state.dressDensity = 'normal'; }); await p.click(3.5, 7.5); const click2 = await p.text(), had = (await p.objects()).map((o) => o.id);
    check('a second click adds what is missing, and offers R', (await p.undos()) === 2 && /^Library: \d+ things? added\. R.tries another.arrangement\.$/.test(await p.note()), await p.note());
    await p.press('r'); const kept = (await p.objects()).filter((o) => had.includes(o.id)).map((o) => o.id);
    check('and R then re-arranges the whole room', (await p.undos()) === 3 && kept.join() === 'own', kept);
    await p.press('Control+z'); const back2 = await p.text(); await p.press('Control+z'); check('Undo goes back one click at a time', back2 === click2 && (await p.text()) === click1);
    await p.press('Control+z'); check('and to the empty room', (await p.text()) === start);
    await page.click('[data-look="bedroom"]'); await p.click(3.5, 7.5); await p.wait(800); await p.click(3.5, 7.5); const banner = await page.locator('#toasts .toast').innerText().catch(() => ''), bed = await p.text();
    check('a second click that adds nothing says so, offers R, and has one message only', /share of bedroom things.*R.tries another.arrangement\.$/.test(banner) && (await p.note()) === '', [banner, await p.note()]);
    await p.press('r'); check('R does it, and the banner makes room for the new note', (await p.text()) !== bed && (await page.locator('#toasts .toast').count()) === 0 && /^Bedroom: \d+ things added/.test(await p.note()), await p.note());
    while (await p.undos()) await p.press('Control+z');

    // The note about R goes away as soon as R would do something else, or a message says that nothing was added.
    const ends = [
      ['Undo', () => p.press('Control+z')],
      ['a click off the floor', async () => { await p.click(30.5, 1.5); check('and its message shows', /There is no floor here/.test(await p.said())); await p.hush(); }],
      ['Scatter', () => p.mode(2)], ['Select all, when R turns the selection', () => p.press('Control+a')], ['another tool', () => p.press('b')],
    ];
    for (const [name, end] of ends) {
      await p.press('o'); await p.mode(1); await p.click(13.5, 4.5); const before = await p.note(); await end();
      check('the note about R goes away with ' + name, /R.tries another/.test(before) && (await p.note()) === '', [before, await p.note()]);
      await p.press('Escape'); while (await p.undos()) await p.press('Control+z');
    }
    await p.press('o'); await p.mode(1); await page.click('[data-look="crypt"]');

    // ---- 4. A double click, Alt+click, and squares where nothing can go.
    await p.move(13.5, 4.5); await page.mouse.dblclick(...(await p.at(13.5, 4.5))); await p.wait();
    check('a double click fills once', (await p.undos()) === 1);
    const crate = (await p.objects()).find((o) => o.t === 'urn'); await page.keyboard.down('Alt'); await p.click(crate.x + 0.5, crate.y + 0.5); await page.keyboard.up('Alt');
    check('Alt+click removes one object, as with one object at a time', !(await p.objects()).some((o) => o.id === crate.id) && (await p.undos()) === 2);
    await p.press('Control+z'); await p.press('Control+z');
    await p.click(30.5, 1.5); check('a square with no floor says so', /There is no floor here/.test(await p.said()) && (await p.undos()) === 0, await p.said());
    check('and the message has no one-word line', (await faults(page)).length === 0, await faults(page));
    await p.hush(); await p.click(20.5, 28.5);
    check('an open cave also says how much was added', /things added/.test(await p.note()), await p.note());
    check('an open cave says which part was filled', /within 50 feet of your click/.test(await p.said()) && (await p.undos()) === 1 && (await p.objects()).every((o) => o.id === 'own' || Math.hypot(o.x - 20, o.y - 28) <= 10), await p.said());
    await page.screenshot({ path: 'e2e/out/dress-3-cave.png' }); await p.hush(); await p.press('Control+z');

    // ---- 5. By keyboard: the theme, how full, and the arrangement. The keyboard stays where it was.
    const focused = () => G(() => document.activeElement.dataset.keep || document.activeElement.id);
    await page.locator('#objectModes button').nth(1).focus(); const seen = [];
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); seen.push(await focused()); }
    check('Tab goes through every choice', ['mode2', 'full0', 'full1', 'full2', 'again', 'storeroom', 'crypt'].every((k, i) => seen[i] === k), seen);
    await page.locator('[data-look="barracks"]').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await p.wait();
    check('Enter picks a theme and keeps the keyboard on it', (await G(() => Gridwalk.Editor.state.dressThemeId)) === 'barracks' && (await focused()) === 'barracks', await focused());
    await page.locator('[data-keep="full1"]').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await p.wait();
    check('Enter picks Crowded, and keeps the keyboard', (await G(() => Gridwalk.Editor.state.dressDensity)) === 'crowded' && (await focused()) === 'full2', await focused());
    await p.click(3.5, 7.5); const crowded = (await p.objects()).length; await G(() => Gridwalk.Editor.setOption('dressDensity', 'sparse')); await p.press('r');
    check('Crowded holds more than Sparse', crowded > (await p.objects()).length + 5, [crowded, (await p.objects()).length]);
    await p.press('Control+z'); await p.press('Control+z'); await G(() => Gridwalk.Editor.setOption('dressDensity', 'normal'));

    // The panel keeps its place when it is built again: a theme far down stays in view, picked by mouse or by key, and so does the list when a room is clicked.
    await page.setViewportSize({ width: 1366, height: 600 }); await p.wait(200);
    const down = async () => { await page.mouse.move(200, 400); await page.mouse.wheel(0, 3000); await p.wait(400); };
    const place = (sel) => G((s) => { const l = document.getElementById('left'), a = l.getBoundingClientRect(), b = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(l.scrollTop), in: b.top >= a.top - 1 && b.bottom <= a.bottom + 1, x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
    /** Scroll down, do something, and compare. page.click is not used for a pick: it may scroll the panel itself. */
    const stays = async (name, sel, act) => { await down(); const was = await place(sel); await act(was); await p.wait(200); const now = await place(sel); check('the panel keeps its place: ' + name, was.top > 60 && now.top === was.top && now.in, [was, now]); };
    const press = async (q) => { await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.up(); };
    await stays('Smithy by mouse', '[data-look="smithy"]', press); check('and Smithy is chosen', (await G(() => Gridwalk.Editor.state.dressThemeId)) === 'smithy');
    await page.locator('[data-look="smithy"]').focus(); await page.keyboard.press('Tab');
    await stays('Laboratory by Enter', '[data-look="laboratory"]', () => page.keyboard.press('Enter')); check('and the keyboard is still on Laboratory', (await focused()) === 'laboratory', await focused());
    await stays('a click on a room', '[data-look="laboratory"]', () => p.click(3.5, 7.5)); await stays('another arrangement', '[data-look="laboratory"]', () => p.press('r')); check('and both did something', (await p.undos()) === 2);
    while (await p.undos()) await p.press('Control+z');
    await p.mode(2); await page.setViewportSize({ width: 1366, height: 480 }); await p.wait(200); await stays('Undergrowth by mouse', '[data-look="plants"]', press);
    await p.mode(0); await page.click('#libOpenAll'); const low = '#catalog .cat-item[data-type-id="wardrobe"]';
    await page.locator(low).last().scrollIntoViewIfNeeded(); await p.wait(200); const spot = () => page.locator(low).last().evaluate((b) => { const q = b.getBoundingClientRect(); const r = document.querySelector('#catalog .cat-grid[data-group="recent"]'); return { top: Math.round(document.getElementById('left').scrollTop), recent: r ? r.offsetHeight + r.previousElementSibling.offsetHeight : 0, x: q.left + q.width / 2, y: Math.round(q.top + q.height / 2) }; }), deep = await spot(); await press(deep); await p.wait(200); const still = await spot();
    check('the panel keeps its place: an object far down the list', deep.top > 300 && Math.abs(still.y - deep.y - (still.recent - deep.recent)) < 16, [deep, still]); // where it is on the screen. The cards for the table's wood (#47) go away at the bottom of the panel, which moves nothing; the Recent row that comes in moves it by its own height, as before
    await page.click('#libCloseAll');
    await page.setViewportSize({ width: 1440, height: 900 }); await p.mode(1); await page.locator('#left').evaluate((l) => { l.scrollTop = 0; }); await G(() => { Gridwalk.Editor.setOption('scatterKindId', 'bones'); }); await p.wait(200);

    // A temple, whose altar has one place, is set out anew as clearly as any other room.
    await page.click('[data-look="temple"]'); await p.click(13.5, 4.5); const things = async () => (await p.objects()).filter((o) => o.id !== 'own').map((o) => o.t + o.x + ',' + o.y);
    for (const k of [1, 2, 3]) { const was = new Set(await things()); await p.press('r'); const now = await things(); check('a temple: R moves at least a quarter of the things, press ' + k, now.filter((o) => !was.has(o)).length * 4 >= now.length - 4, [[...was], now]); }
    while (await p.undos()) await p.press('Control+z');

    // ---- 6. Scatter.
    await p.mode(2);
    check('Scatter shows a picture for each of its ten kinds', (await page.locator('[data-look] canvas').count()) === 10 && (await faults(page)).length === 0, await faults(page));
    await page.screenshot({ path: 'e2e/out/dress-4-scatter-panel.png' });
    const stroke = async (o = {}) => { await p.move(3.5, 3.5); if (o.alt) await page.keyboard.down('Alt'); await page.mouse.down(); for (const q of [[9.5, 3.5], [9.5, 7.5], [3.5, 7.5]]) await page.mouse.move(...(await p.at(...q)), { steps: 3 }); await p.wait(); if (o.hold) return; await page.mouse.up(); if (o.alt) await page.keyboard.up('Alt'); await p.wait(); };
    await stroke({ hold: true });
    check('nothing changes until the button goes up', (await p.text()) === start && (await G(() => Gridwalk.Editor.state.drag.type)) === 'scatter');
    await page.screenshot({ path: 'e2e/out/dress-5-stroke.png' });
    await p.press('r'); await p.press('Control+z'); await page.mouse.up(); await p.wait();
    check('Undo during the stroke only calls it off', (await p.text()) === start && (await p.undos()) === 0);
    await stroke({ hold: true }); await p.press('Escape'); await page.mouse.up(); await p.wait(); check('and so does Esc', (await p.text()) === start);
    await stroke(); const bones = await p.objects(), once = await p.text();
    check('one stroke sprinkles bones, in one step', bones.length > 3 && bones.every((o) => o.id === 'own' || o.t === 'bones') && (await p.undos()) === 1, bones);
    await stroke(); await stroke();
    check('the same squares again add nothing, and say so', (await p.text()) === once && (await p.undos()) === 1 && /already have their share of.bones/.test(await p.said()), await p.said());
    await page.screenshot({ path: 'e2e/out/dress-6-bones.png' }); await p.hush();
    await stroke({ alt: true }); check('Alt+drag takes them away again', (await p.objects()).length === 1 && (await p.undos()) === 2, await p.objects());
    await p.press('['); await p.press('['); check('[ and ] change the scatter brush, not the floor brush', await G(() => Gridwalk.Editor.state.scatterSize === 1 && Gridwalk.Editor.state.brushSize === 1)); await p.press(']'); await p.press(']'); await p.press(']');
    check('and stop at three squares', await G(() => Gridwalk.Editor.state.scatterSize === 3 && Gridwalk.Editor.state.brushSize === 1));
    while (await p.undos()) await p.press('Control+z');

    // The two small things for the ground (#40). Each card scatters its own, in one step with its own name in Undo. A doorway takes leaves and no rubble.
    for (const [kind, id] of [['rubble', 'rubble_scatter'], ['leaves', 'leaf_scatter']]) {
      await page.click('[data-look="' + kind + '"]'); await stroke();
      const on = await p.objects(), label = await G(() => { const H = Gridwalk.History, m = Gridwalk.Editor.state.map, l = H.undo(m); H.redo(m); return l; });
      check('the ' + kind + ' card scatters ' + kind + ' only, in one step named for them', on.length > 3 && on.every((o) => o.id === 'own' || o.t === id) && (await p.undos()) === 1 && label === 'Scatter ' + kind, [label, on]);
      await p.press('Control+z'); await p.press('['); await p.press('['); await p.click(10.5, 5.5); // one square, the one beside the door
      const there = (await p.objects()).filter((o) => o.x === 10 && o.y === 5).map((o) => o.t), told = await p.said();
      if (kind === 'leaves') check('a doorway takes leaves', there.join() === id && (await p.undos()) === 1, [there, told]);
      else check('a doorway takes no rubble, and says so', there.length === 0 && (await p.undos()) === 0 && /Nothing was scattered\. There is no room for.rubble.here/.test(told), [there, told]);
      await p.hush(); await p.press(']'); await p.press(']'); while (await p.undos()) await p.press('Control+z');
    }
    await G(() => Gridwalk.Editor.setOption('scatterKindId', 'bones'));
    // An Abandoned room gets some of both. One that was dressed before this version lacks them, and a click gives it some.
    const ground = (list) => list.filter((o) => o.t === 'rubble_scatter' || o.t === 'leaf_scatter');
    await p.mode(1); await page.click('[data-look="abandoned"]'); await p.click(13.5, 4.5); const left = await p.objects();
    check('an Abandoned room gets rubble or leaves', ground(left).length > 0, left.map((o) => o.t));
    for (const o of ground(left)) { await page.keyboard.down('Alt'); await p.click(o.x + 0.5, o.y + 0.5); await page.keyboard.up('Alt'); }
    const older = await p.objects(); await p.wait(800); await p.click(13.5, 4.5); const again = await p.objects();
    check('without them, a click on that room keeps what it holds and adds some', ground(older).length === 0 && older.length > 1 && older.every((o) => again.some((q) => q.id === o.id)) && ground(again).length > 0, [older.length, again.map((o) => o.t)]);
    while (await p.undos()) await p.press('Control+z');
    // What the two are drawn with: the map icon of the rubble is drawn once and reused, the flat leaves are not; in Walk the stones reach the floor, inside the sides of the picture.
    const icons = await G(() => Gridwalk.Render2D.kit.cache.icons());
    check('the rubble is a shaded kit icon and the flat leaves are not', icons.includes('rubble_scatter') && !icons.includes('leaf_scatter'));
    const stones = await G(() => [64, 128].map((n) => { const d = Gridwalk.Raycaster.spriteCanvas('rubble_scatter', n).getContext('2d').getImageData(0, 0, n, n).data, on = (x, y) => d[(y * n + x) * 4 + 3] > 128, col = [...Array(n).keys()];
      return { floor: col.filter((x) => on(x, n - 1) || on(x, n - 2)).length / n, sides: col.filter((y) => on(0, y) || on(n - 1, y)).length, all: col.reduce((s, y) => s + col.filter((x) => on(x, y)).length, 0) / (n * n) }; }));
    check('the Walk picture of the rubble stands on the floor and stays inside its sides', stones.every((s) => s.floor > 0.4 && s.sides === 0 && s.all > 0.15 && s.all < 0.8) && !(await G(() => Gridwalk.Raycaster.hasSprite('leaf_scatter'))), stones);

    // ---- 7. One object at a time still works as it did, and the result is a map like any other.
    await p.mode(1); await p.click(13.5, 4.5); const saved = await G(() => { const t = Gridwalk.IO.toJSON(Gridwalk.Editor.state.map); return t === Gridwalk.IO.toJSON(Gridwalk.Model.migrate(JSON.parse(t)).map || Gridwalk.Model.migrate(JSON.parse(t))); });
    check('a dressed map saves and loads byte for byte', saved);
    await p.mode(0); await page.locator('#catalog .cat-item').first().click(); await p.click(25.5, 20.5);
    check('One by one places one object, with its turn arrow', (await p.undos()) === 2 && (await G(() => !!Gridwalk.Editor.badge())));
    await p.mode(1); check('and the arrow goes away with the mode', !(await G(() => !!Gridwalk.Editor.badge())));
    await p.press('v'); check('another tool keeps the panel', (await G(() => Gridwalk.Editor.state.tool)) === 'select' && await page.locator('#objectModes').isVisible());
    await page.click('[data-look="library"]'); check('a theme picked there takes the Object tool up again', (await G(() => Gridwalk.Editor.state.tool)) === 'object' && (await G(() => Gridwalk.Editor.state.dressThemeId)) === 'library');
    // The choice stays behind in the Object tool: the keys and the pointer of every other tool do what they always did.
    await p.rooms(); await p.mode(1); await p.click(13.5, 4.5); const full = (await p.objects()).length; await p.press('v'); await p.click(5.5, 5.5);
    const turned = () => G(() => Gridwalk.Editor.level().objects.find((o) => o.id === 'own').rotation), was = await turned(); await p.press('r');
    check('Select: R turns the selected table, not the room', (await turned()) !== was && (await p.objects()).length === full && (await p.undos()) === 2, await p.undos());
    for (const k of ['v', 'b', 'm', 'w', 'p']) { await p.press(k); await p.move(30.5, 1.5); const off = await p.colour(13.7, 7.7); await p.move(17.5, 4.5); check('no room outline with the tool of key ' + k.toUpperCase(), JSON.stringify(await p.colour(13.7, 7.7)) === JSON.stringify(off)); }
    check('Prebuilt: its own library is in the panel', await page.locator('#catalogSection').isVisible() && !(await page.locator('#objectModes').count()));
    const turn = await G(() => Gridwalk.Editor.state.prefabRot); await p.press('r'); check('Prebuilt: R turns the prebuilt', (await G(() => Gridwalk.Editor.state.prefabRot)) !== turn && (await p.undos()) === 2);
    await p.press('o'); await p.mode(2); await p.press('b'); await p.press(']');
    check('Brush: ] changes the floor brush, not the scatter brush', await G(() => Gridwalk.Editor.state.brushSize === 2 && Gridwalk.Editor.state.scatterSize === 3)); await p.press('[');
    await p.click(20.5, 12.5); check('Brush: a click paints floor and scatters nothing', (await p.undos()) === 3 && (await p.objects()).length === full);
    const checks = await G(() => Gridwalk.IO.selfCheck().filter((r) => !r.ok)); check('the self-check passes', checks.length === 0, checks);

    // ---- 8. Reading: the wide letters of Firefox on Linux, and a window of 310 by 480.
    await p.press('o'); await page.addStyleTag({ content: WIDE + ' button { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' }); for (const m of [0, 1, 2]) { await p.mode(m); check('wide letters: nothing sticks out and no line of one word, choice ' + (m + 1), (await faults(page)).length === 0, await faults(page)); }
    const t = await open(ctx, errors, { width: 310, height: 480 }); await t.rooms(); await t.page.keyboard.press('o');
    if (!(await t.page.locator('#left').isVisible())) await t.page.click('#btnLeft'); await t.wait(); await t.mode(1);
    await t.page.screenshot({ path: 'e2e/out/dress-7-small.png' });
    check('310 x 480: the choices and the first themes are in the window', await t.page.$$eval('#objectModes button, #dressAgain', (els) => els.every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.bottom <= innerHeight; })) && (await t.page.$eval('[data-look]', (b) => b.getBoundingClientRect().top)) < 480);
    for (const m of [0, 2, 1]) { await t.mode(m); const wide = await t.page.$$eval('#optHow, #optSection button', (els) => els.filter((b) => b.getBoundingClientRect().right > innerWidth).map((b) => b.textContent)); check('310 x 480: nothing is cut off and no line of one word, choice ' + (m + 1), wide.length === 0 && (await faults(t.page)).length === 0, [wide, await faults(t.page)]); }
    const last = await t.G(() => { const l = document.getElementById('left'); l.scrollTop = 9999; const r = document.querySelector('[data-look="smithy"]').getBoundingClientRect(); return { top: l.scrollTop, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await t.page.mouse.click(last.x, last.y); await t.wait(200); const after = await t.G(() => [document.getElementById('left').scrollTop, Gridwalk.Editor.state.dressThemeId]);
    check('310 x 480: the panel keeps its place after a pick far down', last.top > 200 && after[0] === last.top && after[1] === 'smithy', [last, after]);
    await t.G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 20; v.ox = -20; v.oy = 100; }); await t.page.click('[data-look="crypt"]'); await t.page.click('#btnLeft'); await t.wait();
    await t.click(6.5, 7.5); check('310 x 480: with the panel closed a click fills the room', (await t.undos()) === 1);
    await t.page.screenshot({ path: 'e2e/out/dress-8-small-map.png' });
    await t.page.click('#btnLeft'); await t.page.click('#dressAgain'); await t.wait(); check('310 x 480: and the panel gives another arrangement', (await t.undos()) === 2);
    await t.page.click('#btnLeft'); await t.page.setViewportSize({ width: 800, height: 600 }); await t.wait(150);
    check('800 x 600, panel closed: the line along the bottom offers it', await t.page.evaluate(() => { const b = document.getElementById('mbAgain'), r = b && b.getBoundingClientRect(); return !!r && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
    await t.page.click('#mbAgain'); await t.wait(); check('and it works', (await t.undos()) === 3);
    const held = await hold(t, '#mbAgain', 'Enter'); check('and Enter held on it gives one arrangement', JSON.stringify(held) === '[1,1,true]', held);
    const kept2 = await hold(t, '#mbAgain', ' '); check('and a held Space at most one there', kept2[1] <= 1, kept2);
    // The line along the bottom, with its longest theme and with Scatter: nothing overlaps and nothing leaves it.
    for (const mode of ['dress', 'scatter']) for (const w of [1440, 1200, 1000, 800, 620, 480]) {
      await t.G((m) => { Gridwalk.Editor.setOption('dressThemeId', 'laboratory'); Gridwalk.Editor.setOption('scatterKindId', 'blood'); Gridwalk.Editor.setObjectMode(m); }, mode); await t.page.setViewportSize({ width: w, height: 600 }); await t.wait(120);
      const bad = await t.G(() => { const bar = document.getElementById('mapBar').getBoundingClientRect(), kids = [...document.querySelectorAll('#mapBar > *')].filter((e) => e.offsetWidth && getComputedStyle(e).display !== 'contents').map((e) => ({ id: e.id || e.className, r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left), out = []; kids.forEach((k, i) => { if (k.r.right > bar.right + 1 || k.r.left < bar.left - 1) out.push('leaves: ' + k.id); if (i && k.r.left < kids[i - 1].r.right - 1) out.push('overlaps: ' + kids[i - 1].id + ' ' + k.id); }); return out; });
      check(mode + ', ' + w + ' px, panel closed: the line along the bottom holds everything', bad.length === 0, bad);
    }
    await t.page.setViewportSize({ width: 800, height: 600 }); await t.G(() => Gridwalk.Editor.setObjectMode('dress')); await t.wait(150);
    await t.page.click('#btnLeft'); await t.wait(); check('with the panel open, only the panel has it', (await t.page.locator('#mbAgain').count()) === 0 && await t.page.locator('#dressAgain').isVisible());
    // ---- 9. The note after a click on a room, with the panel closed: at every width it shows whole, it covers nothing, and nothing beside it moves.
    const s = await open(ctx, errors, { width: 1440, height: 700 }); if (await s.page.locator('#left').isVisible()) await s.page.click('#btnLeft');
    await s.G(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...a) => (ms === 4200 ? ((window.__noteOver = fn), 0) : real(fn, ms, ...a)); }); // the note stays until the check ends it, as its 4.2 seconds do
    /** What of the line along the bottom is on screen, and where. A part that the bar cuts off counts as far as it shows. */
    const line = () => s.G(() => {
      const bar = document.getElementById('mapBar').getBoundingClientRect(), n = document.getElementById('stTool'), out = {};
      for (const id of ['mbTool', 'mbKeys', 'mbChoice', 'mbAgain', 'stHover', 'stZoom', 'stSave']) {
        const e = document.getElementById(id), r = e && e.getBoundingClientRect(); if (!r || !r.width) continue;
        const right = id.startsWith('mb') ? Math.min(r.right, bar.right) : r.right; if (right <= r.left) continue;
        out[id] = [Math.round(r.left), Math.round(right), getComputedStyle(e).visibility === 'visible'];
      }
      const r = n.getBoundingClientRect(), shown = r.width > 0 && getComputedStyle(n).visibility === 'visible';
      return { parts: out, keys: [...document.querySelectorAll('#mbKeys > :not([hidden])')].map((k) => k.textContent).join(), note: shown ? { text: n.textContent, title: n.title, left: r.left, right: r.right, whole: n.scrollWidth <= n.clientWidth } : null };
    });
    const WIDTHS = [310, 330, 360, 400, 440, 480, 520, 560, 600, 640, 700, 760, 820, 860, 900, 960, 1000, 1100, 1200, 1300, 1440], texts = {};
    const noteAt = async (theme, w, when = '') => {
      await s.page.setViewportSize({ width: w, height: 700 }); await s.wait(60); await s.rooms(); await s.page.keyboard.press('o');
      await s.G((id) => { const E = Gridwalk.Editor; E.setOption('dressThemeId', id); E.setObjectMode('dress'); Object.assign(E.state.view, { zoom: 20, ox: 60, oy: 60 }); E.invalidate(); }, theme);
      await s.click(5.5, 7.5); const during = await line(), n = during.note, at2 = theme + ', ' + w + ' px' + when + ': ';
      check(at2 + 'the note says what was added, whole', !!n && n.whole && /^(Storeroom|Laboratory): \d+ things added\.( R.tries another.arrangement\.)?$/.test(n.text) && /R.tries another.arrangement\.$/.test(n.title), during);
      const under = Object.entries(during.parts).filter(([, p]) => n && p[2] && p[0] < n.right && p[1] > n.left).map(([id]) => id);
      check(at2 + 'it covers nothing that shows, and stays in the window', under.length === 0 && (!n || (n.left >= 0 && n.right <= w)), [under, during]);
      if ([310, 600, 700, 820, 1200].includes(w)) await s.page.screenshot({ path: 'e2e/out/dress-9-note-' + theme + '-' + w + (when && '-refused') + '.png', clip: { x: 0, y: 600, width: w, height: 100 } });
      await s.G(() => window.__noteOver()); await s.wait(40); const after = await line(), where = (l) => JSON.stringify(Object.entries(l.parts).map(([id, p]) => [id, p[0], p[1]]));
      check(at2 + 'when it goes, everything is back, and nothing has moved', !after.note && where(after) === where(during) && after.keys === during.keys && Object.values(after.parts).every((p) => p[2]), [during.parts, after.parts]);
      return n && n.text;
    };
    for (const theme of ['storeroom', 'laboratory']) for (const w of WIDTHS) texts[theme + w] = await noteAt(theme, w);
    check('a wide window shows the whole sentence', [1200, 1300, 1440].every((w) => /arrangement\.$/.test(texts['storeroom' + w])), texts); console.log('note: the text at each width: ' + JSON.stringify(texts));
    // The save state is a longer text while the browser refuses the autosave.
    await s.G(() => { window.__setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; Gridwalk.IO.flushAutosave(); }); await s.wait(); await s.hush();
    for (const w of [440, 560, 600, 605, 612, 620, 640, 700, 820, 1000]) {
      await noteAt('laboratory', w, ', the autosave refused'); const reads = await s.G(() => document.getElementById('stSave').textContent);
      check(w + ' px: the save state says that the autosave is not working', /autosave is not working/.test(reads), reads);
    }
    await s.G(() => { Storage.prototype.setItem = window.__setItem; Gridwalk.IO.flushAutosave(); }); await s.wait(); await s.hush();
    // Another view takes the line over while the note shows: its own keys are there at once.
    for (const [name, sel] of [['Walk', '#btnViewFp'], ["Bird's-eye", '#btnView3d']]) {
      await s.page.setViewportSize({ width: 820, height: 700 }); await s.rooms(); await s.page.keyboard.press('o'); await s.wait(); await s.click(5.5, 7.5); const hid = await s.G(() => getComputedStyle(document.getElementById('mbKeys')).visibility); await s.page.click(sel); await s.wait(150);
      const l = await s.G(() => ({ tool: document.getElementById('mbTool').textContent, keys: getComputedStyle(document.getElementById('mbKeys')).visibility, save: getComputedStyle(document.getElementById('stSave')).visibility }));
      if (l.tool === name) check(name + ' while the note shows: its keys are not hidden with it', hid === 'hidden' && l.keys === 'visible' && l.save === 'visible', [hid, l]); else E2E.skip('the keys of ' + name + ' while the note shows', 'this browser cannot open it');
      if (await s.page.locator('#btnView2d').isVisible()) await s.page.click('#btnView2d'); await s.wait(600);
    }
    check('no console errors', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
