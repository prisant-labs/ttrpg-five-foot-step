// Browser check of the Select tool's Area choice and My prebuilts (#43), with real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/area-*.png, exits non-zero on any failure.
// What a move, a turn or a paste does to the map in detail is tested in tests/area-tool.test.ts, and the stored library in tests/my-prebuilts.test.ts.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const KEY = 'gridwalk.prebuilts';
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A page with the editor on a blank map that holds one room, and the helpers the checks use. */
async function open(ctx, errors, size) {
  const page = await ctx.newPage();
  if (size) await page.setViewportSize(size);
  page.on('console', (m) => { if (E2E.ignoreConsole(m) || /WebGL warning|A WebGL context could not be created|Failed to create WebGL context|Error creating WebGL context|GL Driver Message/.test(m.text())) return; /* the browser's own notes on Bird's-eye: Firefox on GitHub has no WebGL, and Chromium's driver reports slow reads */ if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => { if (!/Error creating WebGL context/.test(e.message)) errors.push('pageerror: ' + e.message); });
  await E2E.openEditor(page);
  const G = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms || 60);
  if (await page.locator('#new-blank').count()) { await page.click('#new-blank'); await page.click('#new-create'); await wait(200); }
  /** The room: planks from (2, 2) to (6, 5) with walls, a door at the bottom, a goblin and a chest. A statue stands at (12, 3) on stone. more: also a ladder to a second level. */
  const room = (more) => G((more) => {
    const M = Gridwalk.Model, E = Gridwalk.Editor, m = M.makeMap({ name: 'Area test', width: 24, height: 18 }), L = m.levels[0];
    for (let y = 2; y <= 5; y++) for (let x = 2; x <= 6; x++) L.cells[y][x] = M.makeCell('wood_planks');
    for (let y = 1; y <= 7; y++) for (let x = 10; x <= 16; x++) L.cells[y][x] = M.makeCell('stone');
    for (let x = 2; x <= 6; x++) { M.setEdge(L, x, 2, 'n', { type: 'wall' }); M.setEdge(L, x, 6, 'n', { type: x === 4 ? 'door' : 'wall' }); }
    for (let y = 2; y <= 5; y++) { M.setEdge(L, 2, y, 'w', { type: 'wall' }); M.setEdge(L, 7, y, 'w', { type: 'wall' }); }
    const goblin = M.makeObject('goblin', 3, 3); goblin.props.label = 'Goblin 1';
    L.objects.push(goblin, M.makeObject('chest', 5, 2), M.makeObject('statue', 12, 3));
    const two = M.makeLevel({ name: 'Cellar', width: 24, height: 18, elevation: -10 }); m.levels.push(two);
    if (more) { const a = M.makeObject('ladder', 6, 5), b = M.makeObject('ladder', 6, 5); a.props.linkedLevelId = two.id; a.props.linkedObjectId = b.id; b.props.linkedLevelId = L.id; b.props.linkedObjectId = a.id; two.cells[5][6] = M.makeCell('stone'); L.objects.push(a); two.objects.push(b); }
    E.setMap(m); const v = E.state.view; v.zoom = 30; v.ox = 190; v.oy = 40; E.invalidate();
  }, more);
  const at = async (x, y) => { const v = await G(() => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return { z: v.zoom, x: r.left + v.ox, y: r.top + v.oy }; }); return [v.x + x * v.z, v.y + y * v.z]; };
  const move = async (x, y) => { await page.mouse.move(...(await at(x, y))); await wait(30); };
  const drag = async (a, b, o = {}) => { await move(...a); if (o.key) await page.keyboard.down(o.key); await page.mouse.down(); await page.mouse.move(...(await at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), { steps: 3 }); await page.mouse.move(...(await at(...b)), { steps: 3 }); if (!o.hold) { await page.mouse.up(); if (o.key) await page.keyboard.up(o.key); } await wait(); };
  const area = () => G(() => { const s = Gridwalk.Editor.state.selection; return s && s.kind === 'area' ? [s.x0, s.y0, s.x1, s.y1] : null; });
  const text = () => G(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const undos = () => G(() => Gridwalk.History.sizes().undo);
  const types = () => G(() => Gridwalk.Editor.level().objects.map((o) => o.typeId + ' ' + o.x + ',' + o.y).sort());
  const toast = () => G(() => document.querySelector('#toasts .toast')?.innerText || document.getElementById('stTool').textContent);
  /** Paste text as the browser would hand it over after a copy in another window. */
  const pasteText = async (t) => { await G((t) => { const d = new DataTransfer(); d.setData('text/plain', t); const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: d }); if (!ev.clipboardData || !ev.clipboardData.getData('text')) Object.defineProperty(ev, 'clipboardData', { value: { getData: () => t } }); document.getElementById('cv').dispatchEvent(ev); }, t); await wait(120); };
  const areaMode = async (on = true) => { await page.keyboard.press('v'); await page.locator('#mbSelect button').nth(on ? 1 : 0).click(); await wait(); };
  const modal = () => page.locator('#modalRoot .modal');
  return { page, G, wait, room, at, move, drag, area, text, undos, types, toast, pasteText, areaMode, modal, press: async (k) => { await page.keyboard.press(k); await wait(); } };
}
/** Lines of a box's text that hold one word only, after a line with more. */
const runts = (page, sel) => page.evaluate((sel) => {
  const out = [];
  for (const p of document.querySelectorAll(sel)) {
    if (!p.offsetParent || !p.textContent.trim().includes(' ')) continue;
    const lines = new Map(), walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/[^ \n]+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); for (const b of r.getClientRects()) { const k = Math.round(b.top); lines.set(k, (lines.get(k) || []).concat(m[0].split('\u00a0'))); } }
    const last = [...lines].sort((a, b) => a[0] - b[0]);
    if (last.length > 1 && last[last.length - 1][1].length === 1) out.push(p.textContent);
  }
  return out;
}, sel);

(async () => {
  const browser = await E2E.launch(), errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await open(ctx, errors), { page, G } = p;
    await p.room();

    // ---- 1. The switch. Objects is the start, and does what it did.
    await page.keyboard.press('v'); await p.wait();
    check('Select starts on Objects', (await page.locator('#mbSelect button.on').innerText()) === 'Objects' && !(await G(() => Gridwalk.Editor.state.selectArea)));
    await p.drag([1.5, 1.5], [7.5, 6.5]);
    check('Objects: a drag selects the objects in it, as before', (await G(() => Gridwalk.Editor.selIds().length)) === 2 && (await page.locator('#mbSize').count()) === 0);
    await p.areaMode();
    check('Area lets go of the objects', (await G(() => Gridwalk.Editor.state.selection)) === null && (await page.locator('#mbSelect button[aria-pressed="true"]').innerText()) === 'Area');
    const start = await p.text();
    await p.drag([2.5, 2.5], [6.5, 5.5], { hold: true });
    check('the bar shows the size while the drag goes on', (await page.locator('#mbSize').innerText()) === '5 x 4 squares, 25 x 20 ft', await page.locator('#mbSize').allInnerTexts());
    await page.mouse.up(); await p.wait();
    check('a drag marks whole squares, and changes nothing', same(await p.area(), [2, 2, 6, 5]) && (await p.text()) === start && (await p.undos()) === 0);
    check('the panel shows the area', /5 x 4 squares/.test(await page.locator('#selSection').innerText()) && /2 objects/.test(await page.locator('#selSection').innerText()), await page.locator('#selSection').innerText());
    await page.screenshot({ path: 'e2e/out/area-1-marked.png' });
    await p.press('Escape'); check('Esc clears the area', (await p.area()) === null && (await page.locator('#mbSize').count()) === 0);
    await p.drag([2.5, 2.5], [6.5, 5.5], { hold: true }); await p.press('Escape'); await page.mouse.up(); await p.wait();
    check('Esc during the drag marks nothing', (await p.area()) === null);

    // By keyboard: V, then Shift+Tab from the map back to the switch, and Enter; Ctrl+A marks the level. Tab on the map would start Walk.
    await p.areaMode(false); await page.locator('#cv').focus(); const focused = () => G(() => document.activeElement.innerText);
    for (let i = 0; i < 15 && (await focused()) !== 'Area'; i++) await page.keyboard.press('Shift+Tab');
    check('Shift+Tab from the map reaches the switch', (await focused()) === 'Area', await focused()); await page.keyboard.press('Enter'); await p.wait();
    check('Enter on Area turns it on and keeps the keyboard there', (await G(() => Gridwalk.Editor.state.selectArea)) && (await focused()) === 'Area', await G(() => document.activeElement.outerHTML.slice(0, 90)));
    await p.press('Control+a'); check('Ctrl+A marks the whole level', same(await p.area(), [0, 0, 23, 17]));
    await p.press('Escape');

    // ---- 2. Moving, turning and deleting: one Undo each.
    await p.drag([2.5, 2.5], [6.5, 5.5]);
    await p.drag([3.5, 3.5], [11.5, 4.5], { hold: true });
    check('nothing moves until the button goes up', (await p.text()) === start && (await G(() => Gridwalk.Editor.state.drag.type)) === 'area');
    await page.screenshot({ path: 'e2e/out/area-2-moving.png' });
    for (const k of ['r', 'Delete', 'ArrowDown', 'Control+d', 'Control+x', 'Control+v']) { await page.keyboard.press(k); if (k === 'Control+v') await p.wait(150); }
    check('R, Delete, the arrows, Ctrl+D, X and V wait while an area is dragged', (await p.text()) === start && same(await p.area(), [2, 2, 6, 5]) && !(await p.modal().count()));
    await p.press('Control+z'); await page.mouse.up(); await p.wait();
    check('Undo during the drag only calls the drag off', (await p.text()) === start && (await p.undos()) === 0 && same(await p.area(), [2, 2, 6, 5]));
    await p.drag([3.5, 3.5], [11.5, 4.5]);
    check('a drag moves floor, walls, door and objects together', same(await p.area(), [10, 3, 14, 6]) && same(await p.types(), ['chest 13,3', 'goblin 11,4']) && (await G(() => { const M = Gridwalk.Model, L = Gridwalk.Editor.level(); return M.getEdge(L, 12, 7, 'n')?.type === 'door' && !M.getCell(L, 2, 2) && !M.getEdge(L, 4, 6, 'n'); })), await p.types());
    check('and is one step', (await p.undos()) === 1);
    await p.press('ArrowRight'); await p.press('ArrowRight'); await p.press('ArrowRight');
    check('what the area passed over comes back', (await p.types()).includes('statue 12,3') && same(await p.area(), [13, 3, 17, 6]), await p.types());
    // Onto the statue again, one step too far, back with Undo, and away: the floating area gives the statue back.
    const past = await p.text(); await p.press('ArrowLeft'); await p.press('ArrowLeft'); check('the area stands on the statue', !(await p.types()).includes('statue 12,3'));
    await p.press('ArrowLeft'); await p.press('Control+z'); await p.press('ArrowDown'); await p.press('ArrowDown'); await p.press('ArrowDown'); await p.press('ArrowDown');
    check('what it stood on comes back when it moves on after Undo', (await p.types()).includes('statue 12,3') && same(await p.area(), [11, 7, 15, 10]), [await p.area(), await p.types()]);
    await p.press('Control+z'); await p.press('Control+z'); await p.press('Control+y'); await p.drag([12.5, 7.5], [12.5, 12.5]);
    check('and after Redo, with the mouse', (await p.types()).includes('statue 12,3') && same(await p.area(), [11, 11, 15, 14]), [await p.area(), await p.types()]);
    for (let i = 0; i < 6; i++) await p.press('Control+z');
    check('Undo goes back past all of it', (await p.text()) === past && same(await p.area(), [13, 3, 17, 6]) && (await p.undos()) === 4, [await p.area(), await p.undos()]);
    const beforeTurn = await p.text(); await p.press('r');
    check('R turns it a quarter, in one step', same(await p.area(), [13, 3, 16, 7]) && (await p.undos()) === 5);
    await p.press('Control+z'); check('Undo turns it back, and the outline with it', (await p.text()) === beforeTurn && same(await p.area(), [13, 3, 17, 6]));
    for (let i = 0; i < 4; i++) await p.press('Control+z');
    check('Undo to the start gives back the same map', (await p.text()) === start && same(await p.area(), [2, 2, 6, 5]));
    await p.press('Delete'); check('Delete empties the area in one step', same(await p.types(), ['statue 12,3']) && (await p.undos()) === 1 && (await p.area()) === null);
    await p.press('Control+z'); check('and Undo brings it back', (await p.text()) === start);
    await p.press('Control+d'); check('Ctrl+D lays a copy beside it', same(await p.area(), [7, 2, 11, 5]) && (await p.types()).length === 5, [await p.area(), await p.types()]);
    await p.press('Control+z');
    await page.keyboard.down('Shift'); await p.drag([3.5, 3.5], [4.5, 4.5]); await page.keyboard.up('Shift');
    check('Shift+drag inside an area marks a new one', same(await p.area(), [3, 3, 4, 4]), await p.area());
    await p.move(20.5, 12.5); await page.mouse.down(); await page.mouse.up(); await p.wait(); check('a click outside clears it', (await p.area()) === null);

    // ---- 3. Copy, cut and paste: another level, another tab, and text from a stranger.
    if (E2E.isChromium) await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.drag([2.5, 2.5], [6.5, 5.5]);
    await p.press('Control+c'); check('Ctrl+C says what it copied', /Copied 5 x 4 squares/.test(await p.toast()), await p.toast());
    const copied = await G(() => Gridwalk.Editor.state.areaClip.text);
    await G(() => Gridwalk.Editor.setLevel(1)); await p.move(5.5, 6.5); await page.keyboard.press('Control+v'); await p.wait(200);
    check('Ctrl+V on another level puts it at the pointer', same(await p.area(), [5, 6, 9, 9]) && (await p.types()).includes('goblin 6,7') && (await p.undos()) === 1, [await p.area(), await p.types()]);
    await p.press('Control+z'); check('one Undo takes the paste back', (await p.text()) === start);
    await G(() => Gridwalk.Editor.setLevel(0)); await p.drag([2.5, 2.5], [6.5, 5.5]); await p.press('Control+x');
    check('Ctrl+X takes the area out in one step', same(await p.types(), ['statue 12,3']) && (await p.undos()) === 1 && /^Cut 5 x 4 squares/.test(await p.toast()), await p.toast());
    await p.press('Control+z');
    const q = await open(ctx, errors); await q.room(); await q.page.keyboard.press('b'); await q.move(15.5, 10.5);
    await q.pasteText(copied); check('an area pastes into another tab, and Select takes over', same(await q.area(), [15, 10, 19, 13]) && (await q.G(() => Gridwalk.Editor.state.tool)) === 'select', await q.area());
    const was = await q.text();
    for (const bad of ['{"kind":"five-foot-step-prebuilts","format":1,"prebuilts":[{"w":1e9,"h":1}]}', '{"kind":"something","prebuilts":[]}', copied.replace('"w":5', '"w":-5')]) { await q.pasteText(bad); check('a stranger\'s text is refused with a sentence: ' + bad.slice(0, 60), (await q.text()) === was && /^Nothing was pasted/.test(await q.toast()), await q.toast()); }
    const sneaky = JSON.parse(copied); sneaky.prebuilts[0].objects[0].props.label = '<img src=x onerror=alert(1)>'; q.page.on('dialog', (d) => { errors.push('a dialog opened: ' + d.message()); d.dismiss(); });
    await q.pasteText(JSON.stringify(sneaky)); await q.wait(200); check('a name that looks like HTML stays text', (await q.G(() => document.querySelectorAll('img[src="x"]').length)) === 0);
    await q.pasteText('{"gridwalkClipboard":1,"objects":[]}'); // an empty object payload changes nothing

    // ---- 3b. One creature that is cut and pasted keeps its automatic number, as in an area. A copy gets the next one.
    {
      const goblins = (o = p) => o.G(() => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'goblin').map((o) => o.props.label + ' ' + o.x + ',' + o.y).sort());
      const start = async () => { await p.room(); await G(() => { const { Editor: E, Model: M } = Gridwalk; for (const [n, x, y] of [[2, 4, 3], [3, 4, 4]]) { const o = M.makeObject('goblin', x, y); o.props.label = 'Goblin ' + n; E.level().objects.push(o); } E.invalidate(); }); await p.areaMode(false); };
      const cut = async (x, y) => { await p.move(x + 0.5, y + 0.5); await page.mouse.down(); await page.mouse.up(); await p.press('Control+x'); }, paste = async (x, y) => { await p.move(x + 0.5, y + 0.5); await page.keyboard.press('Control+v'); await p.wait(200); };
      const others = ['Goblin 1 3,3', 'Goblin 3 4,4'], news = () => G(() => (document.querySelector('#toasts .toast')?.innerText || '').replace(/\s+/g, ' '));
      await start(); const whole = await p.text(); await cut(4, 3); check('Ctrl+X takes one goblin away', same(await goblins(), others), await goblins());
      await paste(12, 5); check('the goblin that was cut comes back as Goblin 2, without a message', same(await goblins(), [...others, 'Goblin 2 12,5'].sort()) && (await news()) === '', [await goblins(), await news()]); const moved = await p.text();
      await paste(13, 5); check('a second paste of the same cut is a copy, with the next number', same(await goblins(), [...others, 'Goblin 2 12,5', 'Goblin 4 13,5'].sort()), await goblins());
      await p.press('Control+z'); check('Undo of the second paste leaves Goblin 2', (await p.text()) === moved);
      await p.press('Control+z'); await p.press('Control+z'); check('two more steps of Undo, and the map is as it was before the cut', (await p.text()) === whole);
      await p.press('Control+y'); await p.press('Control+y'); check('Redo brings the cut and the paste again', (await p.text()) === moved);
      await p.press('Control+z'); await paste(14, 5); check('after an Undo of the paste, the next one brings Goblin 2 again', same(await goblins(), [...others, 'Goblin 2 14,5'].sort()), await goblins());
      await p.press('Control+z'); await p.press('Control+z'); await paste(12, 5); check('after an Undo of the cut, a paste is a copy', same(await goblins(), [...others, 'Goblin 2 4,3', 'Goblin 4 12,5'].sort()), await goblins());
      await start(); await cut(4, 3); await G(() => { const E = Gridwalk.Editor, o = Gridwalk.Model.makeObject('goblin', 11, 2); o.props.label = 'Goblin 2'; E.addObject(o); E.changed(); });
      await paste(12, 5); check('a number that another goblin has by now is not given twice', same(await goblins(), [...others, 'Goblin 2 11,2', 'Goblin 4 12,5'].sort()), await goblins());
      check('and a message says which number changed', (await news()) === 'Goblin 2 is now Goblin 4, because the old number is taken.', await news()); await G(() => document.querySelector('#toasts .toast')?.getAnimations().forEach((a) => a.finish())); await page.screenshot({ path: 'e2e/out/area-18-new-number.png' });
      await p.press('Control+z'); check('it goes away with an Undo', (await news()) === '', await news()); await p.press('Control+y'); await paste(13, 7); check('a second paste is a copy, and no message comes', (await news()) === '' && (await goblins()).includes('Goblin 5 13,7'), [await news(), await goblins()]);
      await start(); await cut(4, 3); await G(() => Gridwalk.Editor.setLevel(1)); await paste(5, 5); check('on another level it keeps its number too', same(await goblins(), ['Goblin 2 5,5']), await goblins());
      await start(); await p.move(3.5, 3.5); await page.mouse.down(); await page.mouse.up(); await page.keyboard.down('Shift'); for (const [x, y] of [[4.5, 3.5], [4.5, 4.5]]) { await p.move(x, y); await page.mouse.down(); await page.mouse.up(); } await page.keyboard.up('Shift'); await p.press('Control+x');
      await paste(12, 4); check('three goblins that are cut together keep their numbers', same(await goblins(), ['Goblin 1 12,4', 'Goblin 2 13,4', 'Goblin 3 13,5']), await goblins());
      await start(); await p.move(4.5, 3.5); await page.mouse.down(); await page.mouse.up(); await p.press('Control+c'); await p.press('Delete'); await paste(12, 5); check('a goblin that is copied and then deleted is pasted as a copy, with the next number', same(await goblins(), [...others, 'Goblin 4 12,5']), await goblins());
      await start(); await p.move(4.5, 3.5); await page.mouse.down(); await page.mouse.up(); await p.press('Control+c'); await paste(12, 5); check('a copy still gets the next number', same(await goblins(), [...others, 'Goblin 2 4,3', 'Goblin 4 12,5'].sort()), await goblins());
      await start(); await cut(3, 3); const payload = await G(() => JSON.stringify(Gridwalk.Editor.state.clipboard)); await q.room(); await q.areaMode(false); await q.move(12.5, 5.5); await q.pasteText(payload); check('in another tab it is a copy', same(await goblins(q), ['Goblin 1 3,3', 'Goblin 2 12,5']), await goblins(q));
      await G((doc) => Gridwalk.IO.loadText(doc), whole); await paste(12, 5); check('on another map it is a copy too', (await goblins()).includes('Goblin 4 12,5'), await goblins());
    }

    // ---- 4. Stairs: never without a word.
    await p.room(true); await p.areaMode(); const withStairs = await p.text();
    // An area that lands on the ladder removes it with a message, not a question: a question would come up in the middle of a drag.
    const banner = () => G(() => document.querySelector('#toasts .toast')?.innerText || ''), dismiss = async () => { if (await page.locator('#toasts .toast').count()) await page.locator('#toasts .toast').click(); };
    const ladder = async () => (await p.types()).some((t) => t.startsWith('ladder')), lost = /^Removed where the area landed: Ladder\. Undo brings it\s+back\.$/;
    await p.drag([10.5, 4.5], [12.5, 6.5]); await p.drag([11.5, 5.5], [6.5, 5.5]);
    check('a drag onto a ladder removes it in one step, and says so', !(await p.modal().count()) && !(await ladder()) && (await p.undos()) === 1 && lost.test(await banner()), [await banner(), await p.types()]);
    await page.screenshot({ path: 'e2e/out/area-9-landed.png' });
    await p.press('Control+z'); check('Undo brings that ladder back', (await p.text()) === withStairs); await dismiss();
    await p.press('Control+c'); await p.move(6.5, 5.5); await page.keyboard.press('Control+v'); await p.wait(200);
    check('a paste onto a ladder says so too, and "Pasted." does not take its place', !(await ladder()) && lost.test(await banner()) && (await G(() => document.getElementById('stTool').textContent)) === 'Pasted.', [await banner(), await p.types()]);
    await p.press('Control+z'); check('and Undo brings it back', (await p.text()) === withStairs); await dismiss();
    // A built-in prebuilt removes what it covers, stairs too, without a word. The area's messages do not change that.
    await G(() => Gridwalk.Editor.pickPrefab(Gridwalk.Library.PREFABS[0].id)); await p.move(6.5, 5.5); await page.mouse.down(); await page.mouse.up(); await p.wait();
    check('a built-in prebuilt stamped on a ladder removes it, with no question and no message', !(await ladder()) && (await p.undos()) === 1 && !(await p.modal().count()) && (await banner()) === '', [await banner(), await p.types()]);
    await p.press('Control+z'); check('and one Undo brings it back', (await p.text()) === withStairs); await p.areaMode();
    await p.drag([2.5, 2.5], [6.5, 5.5]); await p.press('Delete');
    check('Delete takes the ladder with the area, and says so in a message that stays', !(await ladder()) && /^Deleted the area and its stairs\. Undo brings them\s+back\.$/.test(await banner()), await banner());
    await page.screenshot({ path: 'e2e/out/area-11-deleted.png' });
    await p.press('Control+z'); check('Undo brings both back', (await p.text()) === withStairs); await dismiss(); await p.press('Escape');
    await p.drag([2.5, 2.5], [6.5, 5.5]); await p.press('r');
    check('a turn with a ladder asks first', (await p.modal().count()) === 1 && /Ladder/.test(await p.modal().innerText()) && (await p.text()) === withStairs, await p.modal().allInnerTexts());
    await page.screenshot({ path: 'e2e/out/area-3-stairs.png' });
    check('the question has no one-word last line', same(await runts(page, '#modalRoot h1, #modalRoot p'), []), await runts(page, '#modalRoot h1, #modalRoot p'));
    await p.press('Escape'); check('Esc keeps the stairs', (await p.text()) === withStairs && same(await p.area(), [2, 2, 6, 5]));
    await p.drag([3.5, 3.5], [3.5, 9.5]); await page.locator('#modalRoot button', { hasText: 'Move it' }).click(); await p.wait();
    check('a yes moves the area without them', same(await p.area(), [2, 8, 6, 11]) && !(await p.types()).some((t) => t.startsWith('ladder')) && (await p.undos()) === 1);
    await p.press('Control+z'); check('Undo brings the ladder back', (await p.text()) === withStairs);
    await p.press('Control+c'); check('a copy says the stairs are not in it', /without the stairs/.test(await p.toast()), await p.toast());

    // ---- 5. Save as prebuilt, and the picker.
    await page.click('#mbSaveArea'); await p.wait(150);
    check('Save as prebuilt shows a picture and what is left out', (await page.locator('.pb-pic canvas').count()) === 1 && /Left out, because it leads to another level: Ladder/.test(await p.modal().innerText()), await p.modal().innerText());
    await page.click('#pb-ok'); check('a name is asked for', /name/i.test(await page.locator('#pb-why').innerText()) && (await p.modal().count()) === 1);
    await page.fill('#pb-name', 'Guard post'); await page.selectOption('#pb-group', 'Buildings'); await page.screenshot({ path: 'e2e/out/area-4-save.png' });
    check('no one-word last line in the window', same(await runts(page, '#modalRoot p'), []), await runts(page, '#modalRoot p'));
    await G(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('Full', 'QuotaExceededError'); }; });
    await page.click('#pb-ok'); await p.wait();
    check('a full store says so, and changes neither the map nor the library', /not saved/.test(await page.locator('#pb-why').innerText()) && (await G((k) => localStorage.getItem(k), KEY)) === null && (await p.text()) === withStairs, await page.locator('#pb-why').innerText());
    await G(() => { Storage.prototype.setItem = window.__set; });
    await page.press('#pb-name', 'Enter'); await p.wait(150);
    check('Enter saves it', !(await p.modal().count()) && /Guard post/.test(await G((k) => localStorage.getItem(k), KEY)) && (await p.text()) === withStairs, await p.modal().allInnerTexts());
    // The other tab has it too, and both may save without losing each other's.
    await q.page.keyboard.press('p'); await q.wait(200);
    check('another tab shows it', (await q.page.locator('#catalog .sub-head').first().innerText()).includes('My prebuilts'), await q.page.locator('#catalog .sub-head').allInnerTexts());
    await q.areaMode(); await q.drag([10.5, 1.5], [12.5, 3.5]); await q.page.click('#mbSaveArea'); await q.page.fill('#pb-name', 'Statue corner'); await q.page.press('#pb-name', 'Enter'); await q.wait(150);
    check('both tabs\' prebuilts are kept', same(await q.G((k) => JSON.parse(localStorage.getItem(k)).prebuilts.map((x) => x.name), KEY), ['Guard post', 'Statue corner']));

    await page.keyboard.press('p'); await p.wait(250);
    check('My prebuilts is the first row, and open', /^My prebuilts/.test((await page.locator('#catalog .sub-head').first().innerText()).trim()) && (await page.locator('#catalog [data-sub="pre:mine"] .cat-item.pre canvas').count()) === 2, await page.locator('#catalog .sub-head').allInnerTexts());
    const card = page.locator('#catalog .cat-item.pre', { hasText: 'Guard post' }); await card.click(); await p.move(15.5, 11.5); await p.press('r');
    await page.screenshot({ path: 'e2e/out/area-5-picker.png' });
    const n = await p.undos(); await page.mouse.down(); await page.mouse.up(); await p.wait();
    check('it can be turned and stamped, in one step', (await p.undos()) === n + 1 && (await p.types()).filter((t) => t.startsWith('goblin')).length === 2 && (await G(() => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'goblin').map((o) => o.props.label).sort().join())) === 'Goblin 1,Goblin 2', await p.types());
    await p.press('Control+z'); check('Undo takes the stamp back', (await p.text()) === withStairs);
    await page.fill('#catalogSearch', 'statue'); await p.wait(200);
    check('the search finds one of mine', (await page.locator('#catalog .cat-item.pre', { hasText: 'Statue corner' }).count()) === 1);
    await page.fill('#catalogSearch', ''); await p.wait(200);
    await page.locator('#myPrebuiltActs button', { hasText: 'Rename' }).click(); await page.fill('#pb-name', 'Old guard post'); await page.click('#pb-ok'); await p.wait(150);
    check('Rename changes the name in the list and the bar', (await page.locator('#catalog .cat-item.pre', { hasText: 'Old guard post' }).count()) === 1 && /Old guard post/.test(await page.locator('#mbChoice').innerText()), await page.locator('#mbChoice').innerText());
    await page.locator('#myPrebuiltActs button', { hasText: 'Remove' }).click(); await p.wait();
    check('Remove asks first', /Remove Old guard post\?/.test(await p.modal().innerText())); check('the question has no one-word last line (2)', same(await runts(page, '#modalRoot h1, #modalRoot p'), []), await runts(page, '#modalRoot h1, #modalRoot p'));
    await page.locator('#modalRoot button', { hasText: 'Remove it' }).click(); await p.wait(150);
    check('Remove takes it out, and a built-in one is chosen again', (await page.locator('#catalog .cat-item.pre', { hasText: 'Old guard post' }).count()) === 0 && (await G(() => !!Gridwalk.Library.BY_ID[Gridwalk.Editor.state.prefabId])) && (await page.locator('#myPrebuiltActs').count()) === 0);
    await E2E.reloadEditor(page); if (await p.modal().count()) await p.press('Escape'); await page.keyboard.press('p'); await p.wait(250);
    check('after a reload the other one is still there', (await page.locator('#catalog .cat-item.pre', { hasText: 'Statue corner' }).count()) === 1);

    // A library that cannot be read is never written over, and the built-in prebuilts still show.
    await G((k) => localStorage.setItem(k, '{"kind":"five-foot-step-prebuilts","format":99,"prebuilts":[]}'), KEY); await E2E.reloadEditor(page); if (await p.modal().count()) await p.press('Escape');
    await p.room(); await page.keyboard.press('p'); await p.wait(250);
    check('a library from a newer version is told, not dropped', (await page.locator('.pb-trouble').count()) === 1 && (await page.locator('#catalog .sub-head').count()) === 5, await page.locator('#catalog').innerText());
    await page.locator('#catalog').screenshot({ path: 'e2e/out/area-6-trouble.png' });
    await p.areaMode(); await p.drag([2.5, 2.5], [6.5, 5.5]); await page.click('#mbSaveArea'); await page.fill('#pb-name', 'X'); await page.click('#pb-ok'); await p.wait();
    check('and never written over', /not saved/.test(await page.locator('#pb-why').innerText()) && /"format":99/.test(await G((k) => localStorage.getItem(k), KEY)), await page.locator('#pb-why').innerText());
    await p.press('Escape');
    // One damaged prebuilt that cannot be kept: a question first, and Cancel goes back to the window with what was typed.
    const deep = '['.repeat(150) + ']'.repeat(150), damaged = '{"kind":"five-foot-step-prebuilts","format":1,"prebuilts":[{"format":1,"name":"Deep","deep":' + deep + '}]}';
    await G(([k, t]) => localStorage.setItem(k, t), [KEY, damaged]); await page.click('#mbSaveArea'); await page.fill('#pb-name', 'After damage'); await page.selectOption('#pb-group', 'Buildings'); await page.click('#pb-ok'); await p.wait();
    check('a write that would lose a damaged prebuilt asks first', /lose a damaged/.test(await p.modal().innerText()), await p.modal().allInnerTexts());
    await p.press('Escape'); await p.wait(150);
    check('Esc goes back to the window, with the name and the group', (await p.modal().count()) === 1 && (await page.inputValue('#pb-name')) === 'After damage' && (await page.inputValue('#pb-group')) === 'Buildings' && (await page.locator('.pb-pic canvas').count()) === 1 && (await G((k) => localStorage.getItem(k), KEY)) === damaged, await p.modal().allInnerTexts());
    await page.screenshot({ path: 'e2e/out/area-8-again.png' });
    // Go on, and the browser then refuses the write: the window comes back with what was typed, and says why.
    const fill = () => G(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('Full', 'QuotaExceededError'); }; }), unfill = () => G(() => { Storage.prototype.setItem = window.__set; });
    const goOn = async () => { await page.locator('#modalRoot button', { hasText: 'Go on' }).click(); await p.wait(150); };
    await page.click('#pb-ok'); await fill(); await goOn();
    check('Go on into a full store goes back to the window, with the name, the group and why', (await p.modal().count()) === 1 && (await page.locator('#pb-name').count()) === 1 && (await page.inputValue('#pb-name')) === 'After damage' && (await page.inputValue('#pb-group')) === 'Buildings' && (await page.locator('.pb-pic canvas').count()) === 1 && /^It was not saved\. This browser has no room left/.test(await page.locator('#pb-why').innerText()) && (await G((k) => localStorage.getItem(k), KEY)) === damaged, await p.modal().allInnerTexts());
    check('that window has no one-word last line', same(await runts(page, '#modalRoot p'), []), await runts(page, '#modalRoot p'));
    await page.screenshot({ path: 'e2e/out/area-10-refused.png' });
    await unfill(); await page.press('#pb-name', 'Enter'); await p.wait(); await goOn();
    check('Go on saves it', !(await p.modal().count()) && /After damage/.test(await G((k) => localStorage.getItem(k), KEY)), await p.modal().allInnerTexts());
    // Rename goes the same way.
    const again = await G(([k, d]) => { const lib = JSON.parse(localStorage.getItem(k)), text = JSON.stringify(lib).replace('"prebuilts":[', '"prebuilts":[' + d + ','); localStorage.setItem(k, text); return text; }, [KEY, '{"format":1,"name":"Deep","deep":' + deep + '}']);
    await page.keyboard.press('p'); await p.wait(250); await page.locator('#catalog .cat-item.pre', { hasText: 'After damage' }).click(); await page.locator('#myPrebuiltActs button', { hasText: 'Rename' }).click(); await page.fill('#pb-name', 'New name'); await page.press('#pb-name', 'Enter'); await p.wait(); await fill(); await goOn();
    check('Rename too: a refused write goes back to its window', (await page.locator('#pb-name').count()) === 1 && (await page.inputValue('#pb-name')) === 'New name' && /^Nothing was changed\. This browser has no room left/.test(await page.locator('#pb-why').innerText()) && (await G((k) => localStorage.getItem(k), KEY)) === again, await p.modal().allInnerTexts());
    await unfill(); await p.press('Escape');
    await G((k) => localStorage.removeItem(k), KEY); await q.page.close();

    // ---- 5b. Creatures and what the DM wrote: named where the area lands, and the message goes when it is no longer true.
    /** More objects on the level: type, label, x, y. */
    const put = (...rows) => G((rows) => { const M = Gridwalk.Model, L = Gridwalk.Editor.level(); for (const [type, label, x, y] of rows) { const o = M.makeObject(type, x, y); o.props.label = label; L.objects.push(o); } }, rows);
    const goblins = () => G(() => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'goblin').map((o) => o.props.label).sort());
    /** Each goblin's label and the number players see for it. */
    const players = () => G(() => { const L = Gridwalk.Editor.level(), n = Gridwalk.Model.publicNumbers(L); return L.objects.filter((o) => o.typeId === 'goblin').map((o) => o.props.label + ' ' + n.get(o)).sort(); });
    await E2E.reloadEditor(page); if (await p.modal().count()) await p.press('Escape'); await p.room(); await p.areaMode();
    await put(['goblin', 'Grik the Sly', 11, 4], ['goblin', 'Goblin 2', 12, 5], ['goblin', 'Goblin 3', 13, 5], ['goblin', '', 14, 5], ['chest', 'Hoard', 11, 5], ['barrel', '', 13, 4], ['ogre', '', 14, 4], ['wolf', 'Wolf 1', 14, 3], ['wolf', 'Wolf 2', 13, 3], ['wolf', 'Wolf 3', 12, 4]);
    const crowd = await p.text(); await p.drag([2.5, 2.5], [6.5, 5.5]); await p.drag([3.5, 3.5], [11.5, 4.5]);
    check('a drag onto creatures and a named chest names them in a short message, with no question', !(await p.modal().count()) && (await p.undos()) === 1 && /^Removed where the area landed: Grik the Sly, Hoard, 3 goblins and 4 more\. Undo brings them\s+back\.$/.test(await banner()), [await banner(), await p.types()]);
    check('that message has no one-word last line', same(await runts(page, '#toasts .toast'), []), await runts(page, '#toasts .toast'));
    await p.wait(250); await page.screenshot({ path: 'e2e/out/area-12-creatures.png' });
    await p.press('Control+z'); check('Undo brings them back and takes the message away', (await p.text()) === crowd && (await banner()) === '', await banner());
    // An error stays: here the one that autosave has stopped, while Undo leaves the area on the same creatures.
    await p.press('Control+y'); await page.keyboard.press('ArrowDown'); await p.wait(); await G(() => Gridwalk.UI.toast('Autosave has stopped.', 'error')); await page.keyboard.press('Control+z'); await p.wait(); const error = await banner();
    await dismiss(); await page.keyboard.press('Control+y'); await p.wait(); check('a message that comes again after Undo leaves an error on screen, and comes when the error is gone', error === 'Autosave has stopped.' && /^Removed where the area landed: /.test(await banner()), [error, await banner()]);
    await page.keyboard.press('Control+z'); await p.press('Control+z'); await p.drag([3.5, 3.5], [11.5, 4.5]); const told = await banner(); for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown'); await p.wait();
    check('so does the next step, when the area has moved on and they are back', /^Removed/.test(told) && (await banner()) === '' && (await goblins()).includes('Grik the Sly') && same(await p.area(), [10, 12, 14, 15]), [told, await banner(), await p.area()]);
    for (let i = 0; i < 7; i++) await page.keyboard.press('Control+z'); await p.wait(); const back = [await p.area(), await banner()]; await p.press('Control+z'); back.push(await p.area(), await banner());
    check('an Undo that puts the area back on some of them names those, and the next one all that are gone then', same(back[0], [10, 5, 14, 8]) && /^Removed where the area landed: Hoard, 3 goblins and Ogre\. /.test(back[1]) && same(back[2], [10, 4, 14, 7]) && /: Grik the Sly, Hoard, 3 goblins and 2 more\. /.test(back[3]), back);

    // A letter typed into a name field, and a save in between, change nothing for an area that lies on something.
    await p.room(); await p.press('Escape'); await p.drag([2.5, 2.5], [6.5, 5.5]); await p.drag([3.5, 3.5], [11.5, 4.5]);
    const lies = await p.text(); check('the area lies on the statue', !(await p.types()).includes('statue 12,3') && (await p.undos()) === 1);
    await page.click('#rail [data-panel="map"]'); await page.click('#prop-map-name'); await page.keyboard.press('End'); await page.keyboard.type('x');
    const saved = await G(() => { Gridwalk.IO.flushAutosave(); return /"name":"Area testx"/.test(localStorage.getItem('gridwalk.autosave.v1')); }); // the save that a pause, another map or a closing page would make
    await page.keyboard.press('Backspace'); await p.wait(); check('an autosave took in the letter, and it is no step', saved && (await p.undos()) === 1 && (await p.text()) === lies, [saved, await p.undos()]);
    await p.move(12.5, 5.5); await page.mouse.down(); await page.mouse.up(); await p.wait(); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); await p.wait();
    check('what it lies on still comes back when it moves on', (await p.types()).includes('statue 12,3') && same(await p.area(), [10, 9, 14, 12]) && (await G(() => Gridwalk.Editor.state.map.name)) === 'Area test', [await p.types(), await p.area()]);

    // Cut and paste. Snik stands outside, and players see him as Goblin 1 while the room's goblin is on the clipboard.
    await p.press('Escape'); await p.room(); await put(['goblin', 'Snik', 15, 6], ['goblin', 'Grik', 4, 4]); const seen = await players(); await p.drag([2.5, 2.5], [6.5, 5.5]);
    await p.press('Control+x'); await p.wait(); check('after the cut players see another number for Snik', same(await players(), ['Snik 1']) && /Players now see Snik as Goblin 1\./.test(await p.toast()), [await players(), await p.toast()]);
    await p.move(3.5, 10.5); await page.keyboard.press('Control+v'); await p.wait(200);
    check('the paste brings the goblins back with their labels, and every number is as before', same(await players(), seen) && (await banner()) === '' && same(await p.area(), [3, 10, 7, 13]), [seen, await players(), await banner()]);
    await p.press('ArrowRight'); await p.press('r'); check('also while the area moves on and turns', same(await players(), seen), await players());
    const once = await p.text(); await p.move(17.5, 10.5); await page.keyboard.press('Control+v'); await p.wait(200);
    check('a second paste is a copy: Goblin 1 is another number there, and the message says so', same((await goblins()).slice(1), ['Goblin 5', 'Grik', 'Grik', 'Snik']) && /^In the copy, Goblin 1 is now Goblin 5, because the old number is\s+taken\.$/.test(await banner()), [await goblins(), await banner()]);
    check('that message has no one-word last line (2)', same(await runts(page, '#toasts .toast'), []), await runts(page, '#toasts .toast'));
    await p.wait(250); await page.screenshot({ path: 'e2e/out/area-13-renamed.png' });
    await p.press('Control+z'); check('Undo takes the copy and the message away', (await p.text()) === once && (await banner()) === '', await banner());
    // It lands on another Goblin 1 first. Only when it moves on are there two of them, and the message comes then.
    await p.press('Escape'); await p.room(); await p.drag([2.5, 2.5], [6.5, 5.5]); await p.press('Control+x'); await put(['goblin', 'Goblin 1', 12, 12]);
    await p.move(10.5, 10.5); await page.keyboard.press('Control+v'); await p.wait(200); const onIt = [await goblins(), await banner()]; for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight'); await p.wait();
    check('a label that changes when the pasted area moves on is named then', same(onIt, [['Goblin 1'], '']) && same(await goblins(), ['Goblin 1', 'Goblin 2']) && /^Goblin 1 is now Goblin 2, because the old number is\s+taken\.$/.test(await banner()), [onIt, await goblins(), await banner()]);
    await p.wait(250); await page.screenshot({ path: 'e2e/out/area-17-renamed-later.png' });

    // One square is "1 square", in the bar, the panel and the window.
    await p.press('Escape'); await p.drag([12.2, 3.2], [12.8, 3.8]);
    check('one square is 1 square in the bar and the panel', (await page.locator('#mbSize').innerText()) === '1 square, 5 x 5 ft' && /1 square\n/.test(await page.locator('#selSection').innerText()), [await page.locator('#mbSize').innerText(), await page.locator('#selSection').innerText()]);
    await page.click('#mbSaveArea'); await p.wait(150); check('and in the window', /(^|\n)1 square, 1 object\./.test(await p.modal().innerText()), await p.modal().innerText());
    await page.screenshot({ path: 'e2e/out/area-14-one-square.png' });
    await page.fill('#pb-name', 'One square'); await page.click('#pb-ok'); await p.wait(150); await p.press('p'); await page.locator('#catalog .cat-item.pre', { hasText: 'One square' }).click(); await p.wait(150);
    const named = await page.locator('#catalog .cat-item.pre', { hasText: 'One square' }).getAttribute('title'), chosen = await page.locator('#myPrebuiltActs').evaluate((el) => el.previousElementSibling.innerText);
    check('and on its card and in the tool options', /\(1 square\)\./.test(named) && /One square, 1 square(\n|$)/.test(chosen), [named, chosen]);
    await page.locator('#myPrebuiltActs button', { hasText: 'Remove' }).click(); await page.locator('#modalRoot button', { hasText: 'Remove it' }).click(); await p.wait(150); await p.press('v'); await p.press('Escape');

    // ---- 6. The other views, with an area marked.
    await E2E.reloadEditor(page); if (await p.modal().count()) await p.press('Escape'); await p.room(); await p.areaMode(); await p.drag([2.5, 2.5], [6.5, 5.5]);
    const plain = await p.text(), mode = () => G(() => Gridwalk.Editor.state.mode);
    await page.click('#btnFile'); await page.click('#btnTvMode'); await page.click('#tv-done'); await page.waitForSelector('#tv-map'); await p.wait(200); await page.keyboard.press('r'); await page.keyboard.press('Delete'); await p.wait();
    check('TV mode: the map keys do nothing to the area', (await p.text()) === plain);
    for (let i = 0; i < 4 && ((await page.locator('#tvMode').isVisible().catch(() => false)) || !(await G(() => document.getElementById('modalRoot').hidden))); i++) await p.press('Escape');
    check('and the area is still marked after it', same(await p.area(), [2, 2, 6, 5]), await p.area());
    await page.click('#btnViewFp'); await p.wait(500);
    check('Walk opens with an area marked', (await mode()) === 'fp');
    await page.keyboard.press('r'); await page.keyboard.press('Delete'); await p.wait(); check('Walk: the map keys do nothing to the area', (await p.text()) === plain);
    await page.click('#btnView2d'); await p.wait(400);
    check('the area is marked after Walk', same(await p.area(), [2, 2, 6, 5]) && (await mode()) === '2d', [await p.area(), await mode()]);
    await page.click('#btnView3d'); await p.wait(1500);
    for (const k of ['r', 'Delete', 'ArrowDown', 'Control+d', 'Control+x', 'Control+v']) { await page.keyboard.press(k); if (k === 'Control+v') await p.wait(150); }
    check('Bird\'s-eye: the map keys do nothing to the area', (await p.text()) === plain && !(await p.modal().count()));
    await page.click('#btnView2d'); await p.wait(400);
    check('and it is still marked after Bird\'s-eye', same(await p.area(), [2, 2, 6, 5]) && (await mode()) === '2d', [await p.area(), await mode()]);

    // The buttons of the Area panel go back to the map first, so that the DM sees what they do.
    const away = async () => (await page.locator('.view3d').count()) === 0 && (await mode()) === '2d';
    const bird = async (name) => { await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); await p.wait(400); await page.locator('#selSection button', { hasText: name }).click(); await p.wait(); };
    await bird('Turn (R)'); check('Bird\'s-eye: Turn in the panel goes back to the map and turns the area there', (await away()) && same(await p.area(), [2, 2, 5, 6]) && (await p.undos()) === 1, [await away(), await p.area()]);
    await p.press('Control+z'); check('and one Undo takes it back, with the keyboard on the map', (await p.text()) === plain);
    await bird('Duplicate'); check('Bird\'s-eye: Duplicate too', (await away()) && same(await p.area(), [7, 2, 11, 5]), [await away(), await p.area()]);
    await p.press('Control+z');
    await bird('Save as prebuilt'); check('Bird\'s-eye: Save as prebuilt too, and its window opens over the map', (await away()) && (await p.modal().count()) === 1 && (await p.text()) === plain, [await away(), await p.modal().count()]);
    await page.screenshot({ path: 'e2e/out/area-15-birdseye-save.png' }); await p.press('Escape');
    await p.room(true); await p.press('Escape'); await p.drag([2.5, 2.5], [6.5, 5.5]); const laddered = await p.text();
    await bird('Delete'); const onTop = await G(() => { const t = document.querySelector('#toasts .toast'), r = t && t.getBoundingClientRect(); return !!r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === t; });
    check('Bird\'s-eye: Delete too, and its message can be read', (await away()) && onTop && /^Deleted the area and its stairs/.test(await banner()) && same(await p.types(), ['statue 12,3']), [await away(), onTop, await banner(), await p.types()]);
    await p.wait(700); await page.screenshot({ path: 'e2e/out/area-16-birdseye-delete.png' });
    await p.press('Control+z'); check('and Undo brings the room back', (await p.text()) === laddered && (await banner()) === '', await banner());
    await bird('Turn (R)'); check('Bird\'s-eye: a turn with a ladder asks over the map', (await away()) && (await p.modal().count()) === 1 && (await p.text()) === laddered); await p.press('Escape');
    await p.press('Escape'); await p.room(); await p.drag([2.5, 2.5], [6.5, 5.5]);

    // ---- 6b. A floor note that another one replaces is named in the same message, and the message fits its box in a narrow window, also in wide letters.
    await p.press('Escape'); await page.setViewportSize({ width: 900, height: 800 }); await p.wait(200);
    const long = (word) => (word + ' of the long and winding road').slice(0, 40), wideLetters = { content: '* { font-family: Verdana, "DejaVu Sans" !important; }' };
    const crowds = [[['Loose stone'], []], [['Loose stone', 'Cold wind'], [['goblin', 'Grik the Sly']]], [[long('Secret'), long('Hidden')], [['goblin', long('Marshal')], ['chest', long('Wardrobe')], ['ogre', long('Magistrate')], ['wolf', ''], ['ladder', '']]]];
    for (const [i, [notes, rows]] of crowds.entries()) for (const wide of [false, true]) {
      await p.press('Escape'); await p.room(); await p.areaMode(); await G(([notes]) => { const L = Gridwalk.Editor.level(); notes.forEach((note, i) => { L.cells[3][2 + i].note = 'Mine ' + i; L.cells[4][10 + i].note = note; }); }, [notes]); await put(...rows.map(([type, label], i) => [type, label, 11 + (i % 4), 5 + (i >> 2)]));
      const style = wide ? await page.addStyleTag(wideLetters) : null, start = await p.text(); await p.drag([2.5, 2.5], [6.5, 5.5]); await p.drag([3.5, 3.5], [11.5, 4.5]); await p.wait(250);
      const said = await banner(), named = [/the note “Loose stone”/, /Grik the Sly, the note “Loose stone” and the note “Cold wind”/, /Ladder, Marshal.*Wardrobe.*Magistrate.*, the note “Secret of the long and…”, the note “Hidden of the long and…” and 1 more/][i].test(said.replace(/\s+/g, ' '));
      const box = await G(() => { const t = document.querySelector('#toasts .toast'), r = t.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(t); const b = range.getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && b.left >= r.left && b.right <= r.right && b.bottom <= r.bottom && t.scrollWidth <= t.clientWidth, lines: Math.round(b.height / parseFloat(getComputedStyle(t).lineHeight) || 0) }; });
      check('900 px' + (wide ? ', wide letters' : '') + ': the message names what replaced notes said, and fits its box: ' + said, named && box.in && same(await runts(page, '#toasts .toast'), []), [said, box, await runts(page, '#toasts .toast')]);
      await page.screenshot({ path: 'e2e/out/area-13-notes-' + i + (wide ? '-wide' : '') + '.png' });
      await p.press('Control+z'); check('Undo brings the notes back and takes the message away', (await p.text()) === start && (await banner()) === '', await banner());
      if (style) await style.evaluate((e) => e.remove());
    }
    await p.press('Escape'); await p.room(); await p.areaMode();

    // ---- 7. The bar and the words fit, in each look and width.
    for (const width of [1440, 1200, 1000, 800, 620]) {
      await page.setViewportSize({ width, height: 800 }); await p.wait(250); await G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 22; v.ox = 130; v.oy = 60; Gridwalk.Editor.invalidate(); });
      if (!(await p.area())) await p.drag([2.5, 2.5], [6.5, 5.5]);
      const fit = await G(() => { const bar = document.getElementById('mapBar').getBoundingClientRect(), one = (id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return r.width > 0 && r.left >= bar.left && r.right <= bar.right + 0.5 && e.scrollWidth <= e.clientWidth + 1 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#' + id) === e; }; return { sw: one('mbSelect'), size: one('mbSize'), save: one('mbSaveArea'), row: bar.height, page: document.documentElement.scrollWidth <= innerWidth }; });
      check(width + ' px: the switch, the size and Save are whole and can be clicked', fit.sw && fit.size && fit.save && fit.page, fit);
      await page.screenshot({ path: 'e2e/out/area-7-' + width + '.png' });
    }
    await page.setViewportSize({ width: 1440, height: 900 }); await p.wait(200);
    check('the panel has no one-word last line', same(await runts(page, '#selSection small, #nowHow'), []), await runts(page, '#selSection small, #nowHow'));
    check('no errors or warnings in the console', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
