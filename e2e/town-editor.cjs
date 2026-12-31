// The town editor (town/index.html, a beta that nothing links to): worked with a real mouse and keyboard, against the browser's real storage.
//   1. Every tool, handle, key and card. After each edit the town must have changed, Ctrl+Z must give back exactly the town before, and Ctrl+Y the town
//      after. The town is compared as the text of its file.
//   2. Keeping a town without asking: over a reload, over a tab that is closed at once, in two tabs, with storage that is full, slow or blocked, and with a
//      trace picture that is gone. Then the list of your towns. The rules themselves are tested without a browser in tests/town/keeper.test.ts.
//      Then what a tester found on 2026-12-22: closing with pictures or a road half done, towns that cannot be read, odd names, long lists, a held key.
//   3. "Make a battle map" on a building hands a map of that building to the real battle map editor. The map that is open there, its autosave and every map
//      that the editor keeps stay as they are, and the same map can be saved as a file. Then such a map in the editor: fences, open drops, links, Home and seeds.
//   4. The New town window: pictures to choose from, towns made in a worker while the page answers, a click that opens one, and the ten that stay.
//      Then what a second tester found on 2026-12-23: double clicks, a road half drawn, pictures that stayed blank, the ten that stay, the keyboard's place.
//   5. No line of text on the screen ends in a single leftover word, in every panel, card and dialog, at three window sizes.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// TOWN_SHOTS names a folder for the screenshots (default e2e/out). TOWN_ONLY runs the parts whose name matches this pattern (tools, keeping, mishaps, battle, joins, panels, making, found, words).
// TOWN_PART does the same for the pieces of mishaps and found, and TOWN_TIMES=1 prints how long each piece took.
// TOWN_WIDE=1 makes every letter a little wider and turns off the browser's own tidying of last lines, as a computer with other letters might. It is stricter
// than what anybody sees, so it is not part of a normal run.
const fs = require('fs')
const path = require('path')
const E2E = require('./browser.cjs')
const SHOTS = (process.env.TOWN_SHOTS || 'e2e/out').replace(/[\\/]$/, ''), ONLY = new RegExp(process.env.TOWN_ONLY || '.')
const SIZES = [[1440, 900], [1100, 750], [900, 600]]

let passed = 0, failed = 0
const ok = (name, good, detail) => { if (good) passed++; else { failed++; console.log('FAIL: ' + name + (detail === undefined ? '' : ' (' + JSON.stringify(detail).slice(0, 400) + ')')) } }

/** Runs in the page before its own code, on every load. The switches stay in sessionStorage, so they hold for a reload too.
 *  slot: every localStorage write throws, as on a full disk. room: a write of more letters than this throws. db: "full" refuses every write to the kept towns, and "slow" never lets one finish.
 *  blocked: neither storage can be reached at all. */
function switches(start) {
  const set = Storage.prototype.setItem, get = Storage.prototype.getItem, put = IDBObjectStore.prototype.put, quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError')
  const S = window.__sw = Object.assign({ slot: false, room: 0, db: '', blocked: false }, start, JSON.parse(get.call(sessionStorage, 'sw') || '{}'))
  window.__set = (s) => { Object.assign(S, s); set.call(sessionStorage, 'sw', JSON.stringify(S)) }
  Storage.prototype.setItem = function (k, v) { if (S.blocked || this === window.localStorage && (S.slot || S.room && v.length > S.room)) throw quota(); return set.call(this, k, v) }
  Storage.prototype.getItem = function (k) { if (S.blocked) throw new DOMException('The operation is insecure.', 'SecurityError'); return get.call(this, k) }
  IDBObjectStore.prototype.put = function (...a) {
    if (S.db === 'full') throw quota()
    const r = put.apply(this, a), store = this
    // a transaction with work left does not finish, so asking for one more count holds it open
    const spin = () => { try { if (S.db === 'slow') store.count().onsuccess = spin } catch { /* the page is closing */ } }
    if (S.db === 'slow') spin()
    return r
  }
  if (S.blocked) IDBFactory.prototype.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError') }
}

/** Finds copy runts: text that wraps onto more than one line and ends with a single word alone on the last line. Runs in the page. */
function findRunts(sel, root) {
  const out = [];
  for (const el of (root || document).querySelectorAll(sel)) {
    if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
    const words = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const re = /\S+/g;
      let m;
      while ((m = re.exec(n.data))) {
        const r = document.createRange();
        r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const rc = r.getClientRects();
        if (rc.length) words.push({ w: m[0], top: rc[rc.length - 1].top });
      }
    }
    if (words.length < 2) continue;   // stricter than the repository's copy: two words on two lines also count
    // group words into lines; tops within 6 px are one line (inline key caps sit a little higher)
    const lines = [];
    for (const x of words) {
      const line = lines.find((l) => Math.abs(l.top - x.top) < 6);
      if (line) line.words.push(x.w); else lines.push({ top: x.top, words: [x.w] });
    }
    if (lines.length < 2) continue;
    lines.sort((a, b) => a.top - b.top);
    const last = lines[lines.length - 1];
    if (last.words.length === 1) out.push({ text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 90), last: last.words[0] });
  }
  return out;
}
const COPY = 'p, li, li small, small, span, h1, h2, h3, b, strong, label, legend, button.btn, button.choice, button.more, button.fold, button.mi, #toast, #card .head strong, #keptWhy'

let browser
const errors = [], outside = []
async function context(start, size = SIZES[0]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, acceptDownloads: true })
  await ctx.addInitScript(switches, start || {})
  return ctx
}
async function tab(ctx) {
  const page = await ctx.newPage(), here = await E2E.url('/')
  page.setDefaultTimeout(15000)
  page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)))
  page.on('request', (r) => { if (!r.url().startsWith(here) && !/^(data|blob):/.test(r.url())) outside.push(r.url()) })
  await page.goto(await E2E.url('/town/index.html')); await ready(page)
  return page
}
const ready = (page) => page.waitForFunction(() => !!window.FiveFootTown, null, { timeout: 25000 })
const kept = (page) => page.waitForFunction(() => FiveFootTown.keeper.safe && FiveFootTown.keeper.state === 'kept')
const townName = (page) => page.evaluate(() => FiveFootTown.store.doc.name)
/** Gives the town another name by its box in the top bar. */
async function rename(page, name) { await page.click('#pathTown'); await page.fill('#pathName', name); await page.keyboard.press('Enter'); await page.waitForFunction((n) => FiveFootTown.store.doc.name === n, name) }
const fileMenu = async (page, item) => { await page.click('#btnFile'); await page.locator('.menu button', { hasText: item }).click() }
/** An empty town, by the New town window. */
const emptyTown = async (page) => { await fileMenu(page, 'New town'); await page.click('#newEmpty') }

/** Are there leftover words on the page now? For the notices that only come when something is wrong. */
async function tidy(page, what) { await page.addScriptTag({ content: findRunts.toString() }); for (const r of await page.evaluate((s) => findRunts(s), COPY)) ok(what + ': no leftover word', false, r) }

/** The hands that work one page. */
function hands(page) {
  const F = (fn, a) => page.evaluate(fn, a)
  const text = () => F(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc)), doc = async () => JSON.parse(await text())
  const state = () => F(() => { const S = FiveFootTown.S; return { tool: S.tool, sel: S.sel, details: S.details, naming: S.naming, stroke: !!S.stroke, measure: !!S.measure } })
  // a map that is being held never settles, so the wait has a limit
  const settle = () => Promise.race([F(() => FiveFootTown.town.settled()).catch(() => {}), page.waitForTimeout(6000)])
  const shot = async (name) => { await page.waitForTimeout(150); await settle(); await page.screenshot({ path: `${SHOTS}/town-${name}.png` }) }
  /** A picture for the trace layer, drawn here: paper with a frame, a few lines and one long line that "is 100 feet". */
  const sketch = async (name, w, h) => ({ name: name + '.png', mimeType: 'image/png', buffer: Buffer.from(await F(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#eee4c8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#603'; g.lineWidth = 4; g.strokeRect(20, 20, w - 40, h - 40)
    g.beginPath(); g.moveTo(w * .1, h * .6); g.quadraticCurveTo(w * .5, h * .2, w * .9, h * .5); g.moveTo(w * .25, h * .88); g.lineTo(w * .75, h * .88); g.stroke(); return c.toDataURL('image/png').split(',')[1]
  }, [w, h]), 'base64') })
  const choose = async (button, files) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]); await chooser.setFiles(files) }
  const pt = async (x, y) => { const box = await page.locator('#map').boundingBox(), p = await F(([x, y]) => FiveFootTown.town.toScreen(x, y), [x, y]); return [box.x + p[0], box.y + p[1]] }
  const click = async (x, y, opts) => { const p = await pt(x, y); await page.mouse.click(p[0], p[1], opts) }
  async function dragXY(a, b, { key, button = 'left', steps = 8 } = {}) {
    await page.mouse.move(a[0], a[1]); if (key) await page.keyboard.down(key); await page.mouse.down({ button })
    await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps }); await page.mouse.move(b[0], b[1], { steps }); await page.mouse.up({ button }); if (key) await page.keyboard.up(key)
  }
  const drag = async (a, b, o) => dragXY(await pt(...a), await pt(...b), o)
  const stroke = async (pts) => { const s = []; for (const q of pts) s.push(await pt(...q)); await page.mouse.move(...s[0]); await page.mouse.down(); for (const q of s.slice(1)) await page.mouse.move(q[0], q[1], { steps: 8 }); await page.mouse.up() }
  /** One edit: the town must change, Ctrl+Z must give back exactly the town before, and Ctrl+Y exactly the town after. */
  async function edit(name, action, expect) {
    const before = await text(); await action(); await page.waitForTimeout(30); const after = await text()
    ok(name + ': changes the town', after !== before)
    if (after === before) return
    if (expect) { const d = JSON.parse(after), r = expect(d, JSON.parse(before)); ok(name + ': result', r === true, r) }
    await F(() => document.activeElement?.blur?.())
    await page.keyboard.press('Control+z'); ok(name + ': undo', (await text()) === before)
    await page.keyboard.press('Control+y'); ok(name + ': redo', (await text()) === after)
  }
  /** A handle of the one selected thing, as a point of the page. The round turn handle is found above the thing, where the page puts it. */
  async function handle(role, i = 0) {
    const box = await page.locator('#map').boundingBox()
    const p = await F(([role, i]) => {
      const { S, store, T, town } = FiveFootTown, q = S.sel[0], o = store.doc[q.list].find((z) => z.id === q.id), f = T.frameOf(q.list, o), v = town.view
      const hs = T.handlesFor(q.list, o, v), h = hs.filter((z) => z.role === role)[i]; if (!h) return null
      if (role !== 'turn' || !f) return [h.x, h.y]
      const a = f.angle * Math.PI / 180, ys = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => town.toScreen(f.x + u * f.length / 2 * Math.cos(a) - w * f.depth / 2 * Math.sin(a), f.y + u * f.length / 2 * Math.sin(a) + w * f.depth / 2 * Math.cos(a))[1]), [cx, cy] = town.toScreen(f.x, f.y)
      return [cx, Math.min(...ys, cy - 8) - 34]
    }, [role, i])
    return p && [box.x + p[0], box.y + p[1]]
  }
  const selItem = () => F(() => { const { S, store } = FiveFootTown, q = S.sel[0]; return q ? store.doc[q.list].find((z) => z.id === q.id) : null })
  const tool = async (k) => { await F(() => document.activeElement?.blur?.()); await page.keyboard.press(k) }
  /** A thing that was just made is no longer selected after undo and redo, so the check clicks it again, as a person would. */
  const reselect = async (list, i = -1) => { const o = (await doc())[list].at(i), s = o.shape, x = o.x ?? s.x ?? s.points.reduce((a, p) => a + p[0], 0) / s.points.length, y = o.y ?? s.y ?? s.points.reduce((a, p) => a + p[1], 0) / s.points.length; await click(x, y) }
  const card = (label) => page.locator('#card').getByRole('button', { name: label, exact: true })
  const field = (label) => page.locator('#card').getByLabel(label, { exact: true })
  const setNumber = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await F(() => document.activeElement?.blur?.()) }
  const slide = async (loc, key = 'ArrowRight') => { await loc.focus(); await loc.press(key); await F(() => document.activeElement?.blur?.()) }
  const menu = async (item) => { await page.click('#btnFile'); await page.locator('.menu button', { hasText: item }).click() }
  return { F, text, doc, state, settle, shot, sketch, choose, pt, click, dragXY, drag, stroke, edit, handle, selItem, tool, reselect, card, field, setNumber, slide, menu }
}

async function tools(size) {
  const ctx = await context(undefined, size), page = await tab(ctx)
  const { F, text, doc, state, settle, shot, sketch, choose, pt, click, dragXY, drag, stroke, edit, handle, selItem, tool, reselect, card, field, setNumber, slide, menu } = hands(page)
  await settle()

  // ---- the sample: selecting the inn, turning it
  await shot('first-open'); await page.click('#showInn'); await F(() => FiveFootTown.town.centreOn(546, 344, 5))
  ok('the inn is selected', (await state()).sel[0]?.id === 'heron-and-hook')
  ok('common actions come first and details are folded', (await card('Make a battle map').isVisible()) && !(await field('Roof').isVisible()))
  await edit('turn the inn with the round handle', async () => { const h = await handle('turn'); await dragXY(h, [h[0] + 70, h[1] + 30]) }, (d, b) => d.buildings.find((q) => q.id === 'heron-and-hook').angle !== b.buildings.find((q) => q.id === 'heron-and-hook').angle)
  { const h = await handle('turn'); await dragXY(h, [h[0] + 110, h[1] + 70], { key: 'Shift' }); const a = (await selItem()).angle; ok('Shift snaps a turn to 15 degrees', Math.abs(a % 15) < .01, a) }
  await shot('inn'); await tool('v'); await page.keyboard.press('Escape')

  // ---- a blank canvas
  await F(() => FiveFootTown.town.fit()); await emptyTown(page); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town')
  ok('a new town is empty', (await doc()).roads.length === 0 && (await doc()).buildings.length === 0)
  await F(() => FiveFootTown.town.fit()); await settle()

  // ---- roads
  await tool('1'); await page.locator('.wcard[data-kind="street"]').click()
  await edit('draw a street by dragging', () => stroke([[150, 440], [500, 430], [900, 450], [1250, 440]]), (d) => d.roads.length === 1 && d.roads[0].kind === 'street')
  await page.locator('.wcard[data-kind="lane"]').click()
  await edit('draw a lane point by point', async () => { await click(700, 160); await click(660, 300); await click(690, 436); await page.keyboard.press('Enter') }, (d) => d.roads.length === 2 && Math.abs(d.roads[1].line.at(-1)[1] - 440) < 12 ? true : d.roads[1]?.line)
  for (const k of ['path', 'highway']) { await page.locator(`.wcard[data-kind="${k}"]`).click(); await edit('draw a ' + k, () => stroke(k === 'path' ? [[150, 180], [300, 250], [420, 430]] : [[1100, 80], [1060, 300], [1040, 800]]), (d) => d.roads.at(-1).kind === k) }
  { await click(200, 640); await click(300, 700); await page.keyboard.press('Backspace'); await page.keyboard.press('Escape'); ok('Escape drops an unfinished road', (await doc()).roads.length === 4 && !(await state()).stroke) }

  // ---- water
  await tool('2'); await page.locator('.wcard[data-kind="river"]').click()
  await edit('draw a river', () => stroke([[60, 640], [500, 680], [900, 640], [1360, 690]]), (d) => d.waters.length === 1)
  await edit('a second stroke joins it', () => stroke([[520, 850], [500, 680]]), (d) => d.waters.length === 2)
  await page.locator('[data-value="erase"]').click()
  await edit('take water away', () => stroke([[300, 590], [300, 760]]), (d) => d.waters.at(-1).op === 'erase')
  await page.locator('[data-value="add"]').click(); await page.locator('.wcard[data-kind="stream"]').click()
  await edit('draw a lake by closing a stroke', () => stroke([[180, 540], [260, 520], [280, 580], [200, 590], [180, 542]]), (d) => !!d.waters.at(-1).closed)

  // ---- buildings
  await tool('3'); await page.locator('.card[data-kind="house"]').click()
  
  await edit('place a house', () => click(300, 390), (d) => d.buildings.length === 1 && d.buildings[0].kind === 'house')
  await reselect('buildings')
  ok('a placed building is selected with its handles', !!(await handle('turn')) && !!(await handle('corner', 2)))
  ok('its door faces the street', Math.abs((await selItem()).angle % 180) < 8, (await selItem()).angle)
  await edit('turn it with the handle', async () => { const h = await handle('turn'); await dragXY(h, [h[0] + 60, h[1] + 25]) })
  await edit('resize it by a corner', async () => { const h = await handle('corner', 2); await dragXY(h, [h[0] + 30, h[1] + 22]) }, (d, b) => d.buildings[0].length !== b.buildings[0].length && d.buildings[0].depth !== b.buildings[0].depth)
  await edit('move it by dragging', async () => { const o = await selItem(); await drag([o.x, o.y], [o.x + 90, o.y - 60]) }, (d, b) => d.buildings[0].x > b.buildings[0].x)
  await edit('R turns it', () => tool('r'))
  await edit('an arrow key moves it a foot', () => tool('ArrowLeft'), (d, b) => Math.abs(b.buildings[0].x - d.buildings[0].x - 1) < .01)
  await edit('Turn to the road', () => card('Turn to the road').click())
  await edit('duplicate with Ctrl+D', () => tool('Control+d'), (d) => d.buildings.length === 2)
  await reselect('buildings')
  await edit('delete with the Delete key', () => tool('Delete'), (d) => d.buildings.length === 1)
  await click((await doc()).buildings[0].x, (await doc()).buildings[0].y)
  await tool('Control+c'); { const p = await pt(850, 340); await page.mouse.move(...p) }
  await edit('copy and paste at the pointer', () => tool('Control+v'), (d) => d.buildings.length === 2 && Math.abs(d.buildings[1].x - 850) < 3)
  await reselect('buildings')
  await page.locator('#card .more').click(); await shot('details')
  await edit('change the kind', () => field('Kind').selectOption('shop'), (d) => d.buildings[1].kind === 'shop')
  await edit('change the roof', () => field('Roof').selectOption('slate'), (d) => d.buildings[1].roof === 'slate')
  await edit('change the floors', () => setNumber(field('Floors'), 3), (d) => d.buildings[1].storeys === 3)
  await edit('move the door', () => field('Door side').selectOption('n'), (d) => d.buildings[1].door === 'n')
  await edit('type a length', () => setNumber(field('Length'), 44), (d) => d.buildings[1].length === 44)
  await edit('type a depth', () => setNumber(field('Depth'), 30), (d) => d.buildings[1].depth === 30)
  await edit('type a turn', () => setNumber(field('Turned'), 33), (d) => d.buildings[1].angle === 33)
  await edit('name it', () => setNumber(field('Name'), 'The Copper Kettle'), (d) => d.names.length === 1)
  await edit('lock it', () => card('Lock').click(), (d) => d.buildings[1].locked === true)
  { const t = await text(), o = await selItem(); await drag([o.x, o.y], [o.x + 80, o.y + 40]); await tool('Delete'); await tool('r'); ok('a locked building stays put', (await text()) === t); ok('a locked building has no handles', !(await handle('turn'))) }
  await edit('unlock it', () => card('Unlock').click(), (d) => !d.buildings[1].locked)
  { await tool('Escape'); ok('Escape folds the details first', !(await state()).details && (await state()).sel.length === 1); await tool('Escape'); ok('then drops the selection', (await state()).sel.length === 0 && (await state()).tool === 'building'); await tool('Escape'); ok('then returns to Select', (await state()).tool === 'select') }
  await tool('3'); await edit('Alt places a building just as it is', async () => { const p = await pt(300, 320); await page.keyboard.down('Alt'); await page.mouse.click(...p); await page.keyboard.up('Alt') }, (d) => d.buildings.at(-1).angle === 0)

  // ---- woods, in all five shapes, and clearing
  await tool('4'); await page.locator('.card[data-kind="conifer"]').click()
  await edit('paint a wood with the brush', () => stroke([[1180, 140], [1280, 170], [1330, 260]]), (d) => d.woods.at(-1).shape.type === 'brush')
  await page.locator('.choice[data-value="rect"]').click(); await edit('a boxed wood', () => drag([1150, 320], [1330, 420]), (d) => d.woods.at(-1).shape.type === 'rect')
  await page.locator('.choice[data-value="circle"]').click(); await edit('a round wood', () => drag([1250, 540], [1310, 560]), (d) => d.woods.at(-1).shape.type === 'circle')
  await page.locator('.choice[data-value="free"]').click(); await edit('a freehand wood', () => stroke([[840, 120], [960, 110], [990, 220], [880, 260], [830, 180]]), (d) => d.woods.at(-1).shape.type === 'free')
  await page.locator('.choice[data-value="poly"]').click(); await edit('a wood by its corners', async () => { for (const q of [[470, 80], [600, 90], [590, 190], [480, 170]]) await click(...q); await page.keyboard.press('Enter') }, (d) => d.woods.at(-1).shape.type === 'poly')
  await page.locator('.choice[data-value="brush"]').click(); await page.locator('.choice[data-value="erase"]').click()
  await edit('clear trees', () => stroke([[1150, 370], [1340, 370]]), (d) => d.woods.at(-1).op === 'erase')
  await page.locator('.choice[data-value="add"]').click()

  // ---- fields in four shapes, and their corners
  await tool('5')
  await edit('a rectangle field', () => drag([120, 250], [280, 360]), (d) => d.fields.at(-1).shape.type === 'rect')
  await reselect('fields')
  ok('a selected field shows four corners', !!(await handle('corner', 3)))
  await edit('drag a corner of the field', async () => { const h = await handle('corner', 2); await dragXY(h, [h[0] + 24, h[1] + 16]) }, (d, b) => d.fields[0].shape.length > b.fields[0].shape.length)
  await edit('change what grows', () => field('What grows there').selectOption('beans'), (d) => d.fields[0].crop === 'beans')
  await edit('give it a hedge', () => page.locator('#card [data-value="hedge"]').click(), (d) => d.fields[0].edge === 'hedge')
  await edit('Alt pulls one corner free', async () => { const h = await handle('corner', 0); await dragXY(h, [h[0] - 26, h[1] - 12], { key: 'Alt' }) }, (d) => d.fields[0].shape.type === 'poly')
  await edit('drag a point of it', async () => { const h = await handle('point', 1); await dragXY(h, [h[0] + 22, h[1] - 14]) })
  await edit('drag a side mark to add a corner', async () => { const h = await handle('add', 2); await dragXY(h, [h[0], h[1] + 26]) }, (d, b) => d.fields[0].shape.points.length === b.fields[0].shape.points.length + 1)
  await page.locator('[data-value="poly"]').first().click()
  await edit('a field by its corners, closed on the first', async () => { const c = [[800, 500], [920, 505], [940, 570], [810, 590]]; for (const q of c) await click(...q); await click(...c[0]) }, (d) => d.fields.at(-1).shape.type === 'poly' && d.fields.at(-1).shape.points.length === 4)
  await page.locator('[data-value="circle"]').first().click(); await edit('a round field', () => drag([180, 790], [240, 800]), (d) => d.fields.at(-1).shape.type === 'circle')
  await page.locator('[data-value="free"]').first().click(); await edit('a freehand field', () => stroke([[720, 750], [860, 735], [900, 820], [760, 840], [722, 760]]), (d) => d.fields.at(-1).shape.type === 'free')
  await tool('v')
  await edit('double-click adds a corner', async () => { await click(860, 540); const p = await pt(860, 502.5); await page.mouse.dblclick(...p) }, (d, b) => d.fields[1].shape.points.length === 5)
  await edit('right-click removes a corner', async () => { const h = await handle('point', 2); await page.mouse.click(h[0], h[1], { button: 'right' }) })
  await edit('turn a many-sided field with its handle', async () => { const h = await handle('turn'); await dragXY(h, [h[0] + 50, h[1] + 30]) })

  // ---- a road's own edits, and a crossing
  await click(400, 437); ok('the street is selected', (await selItem())?.kind === 'street')
  await edit('drag a point of the road', async () => { const h = await handle('point', 1); await dragXY(h, [h[0], h[1] - 20]) })
  await edit('double-click adds a point to the road', async () => { const l = (await selItem()).line, a = l[l.length - 2], b = l[l.length - 1]; const p = await pt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.dblclick(...p) }, (d, b) => d.roads[0].line.length === b.roads[0].line.length + 1)
  await edit('right-click removes it', async () => { const n = (await selItem()).line.length, h = await handle('point', n - 2); await page.mouse.click(h[0], h[1], { button: 'right' }) })
  await edit('change the kind of road', () => page.locator('#card [data-value="highway"]').click(), (d) => d.roads[0].kind === 'highway')
  await page.locator('#card .more').click()
  await edit('change the width of the road', () => slide(page.locator('#card input[type=range]')), (d) => d.roads[0].width > 0)
  await tool('Escape'); await tool('Escape')
  await tool('1'); await page.locator('.wcard[data-kind="street"]').click()
  await edit('a road across the river gets a bridge', () => stroke([[700, 450], [720, 800]]), (d) => d.roads.length === 5)
  await tool('v'); await click(712, 700)
  ok('the card offers bridge or ford', await page.locator('#card [data-value="ford"]').isVisible())
  await edit('make it a ford', () => page.locator('#card [data-value="ford"]').click(), (d) => d.roads.at(-1).crossing === 'ford')

  // ---- water selected
  await click(980, 655); ok('the whole river is one selection', (await state()).sel.length >= 2 && (await state()).sel[0].list === 'waters', await state())
  await page.locator('#card .more').click()
  await edit('widen the river', () => slide(page.locator('#card input[type=range]')))
  await edit('move the river', () => drag([980, 655], [980, 630]))
  await edit('delete the river', () => tool('Delete'), (d, b) => d.waters.length < b.waters.length)
  await page.keyboard.press('Control+z'); await tool('Escape'); await tool('Escape')

  // ---- objects
  await tool('o'); await page.fill('#objSearch', 'boat'); ok('search finds the boats', (await page.locator('#objResults .card').count()) >= 2)
  await page.locator('.card[data-kind="rowing-boat"]').click()
  await edit('place a rowing boat', () => click(900, 655), (d) => d.objects.length === 1)
  await reselect('objects')
  await edit('turn the boat with its handle', async () => { const h = await handle('turn'); await dragXY(h, [h[0] + 40, h[1] + 24]) })
  await page.fill('#objSearch', ''); await page.locator('.fold[data-group="market"]').click(); ok('a folded group opens', (await page.locator('.fold[data-group="market"] + .cards .card').count()) === 10)
  await page.locator('.fold[data-group="market"] + .cards .card[data-kind="stall"]').click()
  await edit('place a market stall', () => click(560, 370), (d) => d.objects.length === 2)
  await reselect('objects')
  await edit('make the stall bigger by a corner', async () => { await F(() => FiveFootTown.town.centreOn(560, 370, 6)); const h = await handle('corner', 2); await dragXY(h, [h[0] + 36, h[1] + 30]) }, (d) => d.objects[1].scale > 1)
  await page.locator('#card .more').click()
  await edit('change its colour', () => page.locator('#card [data-value="2"]').click(), (d) => d.objects[1].colour === 2)
  await edit('change its size with the slider', () => slide(page.locator('#card input[type=range]'), 'ArrowRight'))
  await F(() => FiveFootTown.town.fit())
  ok('the map now lists what is on it', (await page.locator('#objResults .fold').first().innerText()).replace(/\s+/g, ' ').trim() === 'Already on this map 2', await page.locator('#objResults .fold').first().innerText())

  // ---- measure and erase
  await tool('t'); { const t = await text(); await drag([200, 300], [500, 300]); const out = await page.locator('#measureOut').innerText(); ok('measure reads about 300 ft', /(299|300|301) ft · 60 squares/.test(out), out); await drag([700, 300], [760, 300], { key: 'Shift' }); ok('Shift measures a radius', /radius/.test(await page.locator('#measureOut').innerText())); await tool('Escape'); ok('Escape clears the line', !(await state()).measure); ok('measuring changes nothing', (await text()) === t) }
  await tool('x')
  await edit('erase a building with one click', async () => { const b = (await doc()).buildings[0]; await click(b.x, b.y) }, (d, b) => d.buildings.length === b.buildings.length - 1)
  await edit('erase everything in a box', () => drag([1100, 90], [1390, 620]), (d, b) => d.woods.length < b.woods.length)

  // ---- several things at once
  await tool('v'); await drag([60, 210], [330, 390]); ok('a box selects things', (await state()).sel.length >= 1)
  await drag([100, 60], [1000, 420]); const many = (await state()).sel.length; ok('a big box selects several', many >= 3, many)
  await edit('move several together', async () => { const s = await F(() => { const { S, store } = FiveFootTown, q = S.sel.find((z) => z.list === 'buildings'), o = store.doc.buildings.find((z) => z.id === q.id); return [o.x, o.y] }); await drag(s, [s[0] + 30, s[1] + 20]) })
  await tool('Control+a'); ok('Ctrl+A selects everything', (await state()).sel.length > 10); await tool('Escape')

  // ---- trace pictures
  await tool('i'); await F(() => FiveFootTown.town.fit())
  await choose('#addPicture', [await sketch('pencil-sketch', 800, 500), await sketch('Mill yard survey', 800, 600)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 2)
  await edit('add a picture from the computer', async () => { await choose('#addPicture', [await sketch('my-sketch', 320, 200)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 3) }, (d) => d.traces.length === 3 && d.traces[2].name === 'my-sketch')
  const mine = async () => { const id = (await state()).sel[0]?.id; return (await doc()).traces.find((t) => t.id === id) }
  await page.locator('.trace').first().locator('button.name').click()
  await edit('move the picture', async () => { const t = await mine(); await drag([t.x, t.y], [t.x - 260, t.y - 120]) }, (d, b) => d.traces[2].x < b.traces[2].x)
  await edit('resize it by a corner', async () => { const h = await handle('corner', 2); await dragXY(h, [h[0] + 40, h[1] + 30]) }, (d, b) => d.traces[2].length > b.traces[2].length && Math.abs(d.traces[2].length / d.traces[2].depth - 1.6) < .03)
  await edit('turn it with its handle', async () => { const h = await handle('turn'); await dragXY(h, [h[0] + 60, h[1] + 30]) }, (d, b) => d.traces[2].angle !== b.traces[2].angle)
  const rowOf = async () => page.locator(`.trace[data-trace="${(await state()).sel[0].id}"]`)
  await edit('change how strongly it shows', async () => slide((await rowOf()).locator('input[type=range]')), (d) => d.traces[2].opacity > .55)
  await shot('trace')
  await edit('hide it', async () => (await rowOf()).locator('[data-do="hide"]').click(), (d) => d.traces[2].hidden === true)
  await edit('show it', async () => (await rowOf()).locator('[data-do="hide"]').click(), (d) => !d.traces[2].hidden)
  await edit('move it down the pile', async () => (await rowOf()).locator('[data-do="down"]').click(), (d) => d.traces[1].name === 'my-sketch')
  await edit('move it up again', async () => (await rowOf()).locator('[data-do="up"]').click(), (d) => d.traces[2].name === 'my-sketch')
  await edit('lock it', async () => (await rowOf()).locator('[data-do="lock"]').click(), (d) => d.traces[2].locked === true)
  { ok('a locked picture has no handles', !(await handle('turn'))); const o = await mine(), was = JSON.stringify(o), t = await text(); await drag([o.x, o.y], [o.x + 100, o.y + 50]); const now = (await doc()).traces.find((q) => q.id === o.id); ok('a locked picture ignores the mouse', JSON.stringify(now) === was)
    // the drag passed through it to whatever lay beneath; put that back
    if ((await text()) !== t) await page.keyboard.press('Control+z'); await tool('Escape'); await page.locator('.trace', { hasText: 'my-sketch' }).locator('button.name').click() }
  await tool('1'); await edit('a road can be drawn across a locked picture', async () => { const o = (await doc()).traces[2]; await stroke([[o.x - 40, o.y], [o.x + 40, o.y]]) }, (d, b) => d.roads.length === b.roads.length + 1)
  await page.keyboard.press('Control+z'); await tool('i'); await page.locator('.trace').first().locator('button.name').click()
  await edit('unlock it', async () => (await rowOf()).locator('[data-do="lock"]').click(), (d) => !d.traces[2].locked)
  { // set the true size: the survey says its long line is 100 feet
    await page.locator('.trace', { hasText: 'Mill yard survey' }).locator('button.name').click()
    await (await rowOf()).locator('[data-do="up"]').click()
    await page.click('#trueSize'); const t = await mine(), k = t.length / 800, a = [t.x + (200 - 400) * k, t.y + (530 - 300) * k], b = [t.x + (600 - 400) * k, t.y + (530 - 300) * k]
    await drag(a, b); ok('a question asks for the length', await page.locator('#trueFeet').isVisible())
    await edit('set the true size', async () => { await page.fill('#trueFeet', '100'); await page.click('#trueApply') }, (d) => { const n = d.traces.find((q) => q.name === 'Mill yard survey'); return Math.abs(n.length - 200) < 4 ? true : n.length })
  }
  await edit('type a turn for a picture', async () => setNumber((await rowOf()).getByLabel('Turned'), 20), (d) => d.traces.some((q) => q.angle === 20))
  await edit('remove a picture', async () => (await rowOf()).locator('[data-do="remove"]').click(), (d) => d.traces.length === 2)

  // ---- names and places
  await page.click('[data-tool="places"]'); await page.click('#addName')
  await edit('put a name on the map', () => click(960, 300), (d, b) => d.names.length === b.names.length + 1 && !d.names.at(-1).of)
  await click(960, 300)
  await edit('rename it', () => setNumber(field('Name'), 'Old Quarry'), (d) => d.names.at(-1).text === 'Old Quarry')
  await edit('drag the name', () => drag([960, 300], [1000, 250]), (d, b) => d.names.at(-1).x > b.names.at(-1).x)
  ok('it is in the list of places', (await page.locator('#placeResults button', { hasText: 'Old Quarry' }).count()) === 1)
  await page.locator('#placeResults button', { hasText: 'The Copper Kettle' }).click(); ok('a name in the list selects its thing', (await state()).sel[0]?.list === 'buildings')
  await shot('places')
  await page.locator('#placeResults button', { hasText: 'Old Quarry' }).click(); await edit('delete the name', () => tool('Delete'), (d, b) => d.names.length === b.names.length - 1)
  await F(() => FiveFootTown.town.fit())

  // ---- the setting and the style
  await page.click('[data-tool="setting"]'); await edit('choose the setting City', () => page.locator('.wcard[data-kind="city"]').click(), (d) => d.setting === 'city')
  await edit('rename the town', () => setNumber(page.locator('#townName'), 'Larkford'), (d) => d.name === 'Larkford')
  ok('the path shows the new name', (await page.locator('#pathTown').innerText()) === 'Larkford')
  await edit('change the size of the map', () => page.locator('#mapSize').selectOption('2000x1400'), (d) => d.size[0] === 2000)
  await F(() => FiveFootTown.town.fit())
  for (const [id, label] of [['ink', 'Ink and wash'], ['storybook', 'Storybook'], ['painted', 'Painted']]) {
    await edit('draw it in ' + label, async () => { await page.click('#btnStyle');  await page.locator(`.stylecard[data-style="${id}"]`).click() }, (d) => d.style === id)
    ok(label + ' is on the screen', (await F(() => FiveFootTown.town.style)) === id)
  }
  await tool('g'); await shot('grid'); await tool('g')

  // ---- save, open, a damaged file, a picture
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnSave')]), saved = fs.readFileSync(await dl.path(), 'utf8'), mineText = await text()
  ok('Save writes the town to a file with its name', saved === mineText && dl.suggestedFilename() === 'larkford.town.json', dl.suggestedFilename())
  await menu('Open the sample'); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Larkweir')
  const openIt = async (text) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), menu('Open a town file')]); await chooser.setFiles({ name: 'a.town.json', mimeType: 'application/json', buffer: Buffer.from(text) }) }
  await openIt(saved); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Larkford'); ok('the saved file opens as it was', (await text()) === mineText)
  await openIt(mineText.slice(0, 400)); await page.waitForSelector('.modal'); ok('a damaged file says so plainly', /damaged or is not a town file/.test(await page.locator('.modal p').innerText())); await tool('Escape'); ok('and changes nothing', (await text()) === mineText)
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), menu('Save a picture')]); ok('a picture of the map is saved', fs.readFileSync(await dl2.path()).length > 100000)

  // ---- things dropped on the page
  const drop = (name, type, bytes) => F(([name, type, bytes]) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], name, { type })); document.getElementById('map').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })) }, [name, type, [...bytes]])
  { const n = (await doc()).traces.length; await tool('v'); await drop('dropped.png', 'image/png', (await sketch('dropped', 300, 200)).buffer); await page.waitForFunction((n) => FiveFootTown.store.doc.traces.length === n + 1, n); ok('a dropped picture goes to the trace layer', (await doc()).traces.at(-1).name === 'dropped' && (await state()).tool === 'trace')
    await drop('other.town.json', 'application/json', Buffer.from(saved.replace('"Larkford"', '"Dropped town"'))); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Dropped town'); ok('a dropped town file opens', true)
    await F((text) => { const d = new DataTransfer(); d.items.add(new File(['shopping'], 'notes.txt', { type: 'text/plain' })); d.items.add(new File([text], 'second.town.json', { type: 'application/json' })); document.getElementById('map').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })) }, saved.replace('"Larkford"', '"Second of two"')); ok('of two files dropped together, the town opens and not the notes before it', await until(() => F(() => FiveFootTown.store.doc.name === 'Second of two')))
    await page.click('#pathTown'); const free = await F(() => ['dragover', 'drop'].map((type) => ['pathName', 'map'].map((id) => { const d = new DataTransfer(); d.setData('text/plain', 'words'); return document.getElementById(id).dispatchEvent(new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true })) }))); ok('text that is dragged into a box is left to the box, and the page takes it nowhere else', JSON.stringify(free) === '[[true,false],[true,false]]', free); await page.keyboard.press('Escape'); await page.waitForTimeout(50)
    await tool('3'); await click(400, 300); await tool('v') }

  // ---- beside the map nothing is drawn, so nothing is lost there
  await tool('v'); await F(() => { const v = FiveFootTown.town.view; FiveFootTown.town.centreOn(0, 100, v.scale) }); await tool('3'); await click(-60, 120); const edge = (await doc()).buildings.at(-1); ok('a building that is placed beside the map stands at its edge', edge.x === 0 && edge.y > 0, [edge.x, edge.y])
  await tool('v'); await drag([edge.x + 1, edge.y], [edge.x + 90, edge.y]); const inside = (await doc()).buildings.at(-1); await drag([inside.x, inside.y], [-90, inside.y]); const pulled = (await doc()).buildings.at(-1); ok('and one that is dragged off the map stops at the edge', inside.x > 60 && pulled.x === 0 && pulled.id === edge.id, [inside.x, pulled.x])
  await page.keyboard.press('Shift+ArrowLeft'); ok('the arrow keys stop there too', (await doc()).buildings.at(-1).x === 0)

  // ---- undo everything back to the start and forward again, with the buttons
  await tool('v'); await F(() => FiveFootTown.town.fit()); await tool('3'); await click(1500, 900); await click(1600, 1000); const end = await text(); let back = 0
  while (await page.locator('#btnUndo').isEnabled()) { await page.click('#btnUndo'); back++ }
  while (await page.locator('#btnRedo').isEnabled()) await page.click('#btnRedo')
  ok('the undo and redo buttons walk the whole history and back', back >= 2 && (await text()) === end, back)
  await ctx.close()
}

/** The town store's own checks, the ones that tests/platform-contract.test.ts runs in Node, on this browser's IndexedDB. */
async function storeChecks(page) {
  const { rolldown } = await import('rolldown'), at = (p) => JSON.stringify(path.resolve(__dirname, '..', p))
  const entry = `import { TOWN_STORE_CHECKS } from ${at('tests/helpers/memory-towns.ts')}; import { createWebKeptTowns } from ${at('src/platform/web-towns.ts')}
    globalThis.townStoreChecks = async () => { const out = []; for (const [i, c] of TOWN_STORE_CHECKS.entries()) { try { out.push({ title: c.title, got: await c.run(createWebKeptTowns('check-' + i)), expect: c.expect }) } catch (e) { out.push({ title: c.title, got: String(e), expect: c.expect }) } } return out }`
  const bundle = await rolldown({ input: 'checks', plugins: [{ name: 'checks', resolveId: (id) => id === 'checks' ? id : null, load: (id) => id === 'checks' ? entry : null }], logLevel: 'silent' }), { output } = await bundle.generate({ format: 'iife' }); await bundle.close()
  await page.addScriptTag({ content: output[0].code })
  const order = (v) => JSON.stringify(v, (_, o) => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort()) : o)
  const done = await page.evaluate(() => townStoreChecks()); ok('the store has checks', done.length >= 6)
  for (const c of done) ok('the town store ' + c.title, order(c.got) === order(c.expect), c.got)
}

/** The panels that were made clearer after the owner had tried the town builder: straight lines, the setting, folding lists, roofs, places, and the card on top. */
async function panels() {
  const ctx = await context(), page = await tab(ctx), { F, doc, state, settle, click, stroke, edit, tool, reselect, card, shot } = hands(page), on = (q) => page.locator(q).getAttribute('aria-pressed').then((v) => v === 'true')
  const drawn = () => page.waitForFunction(() => [...document.querySelectorAll('#left canvas')].every((c) => c.dataset.drawn))
  /** The pictures of a list as numbers, to see whether they changed or differ from one another. */
  const pictures = async (q) => { await drawn(); return page.locator(q).evaluateAll((l) => l.map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((a, v) => (a * 31 + v) >>> 0, 7))) }
  const folds = () => page.locator('.fold').evaluateAll((l) => l.map((b) => b.getAttribute('aria-expanded') === 'true')), all = async (v) => { const f = await folds(); return f.length > 2 && f.every((x) => x === v) }
  await settle(); await emptyTown(page); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); await F(() => FiveFootTown.town.fit())

  // ---- curved or straight
  await tool('1'); await page.locator('.wcard[data-kind="street"]').click(); ok('a road is curved at first', await on('.lines [data-value="curved"]'))
  await tool('c'); ok('C switches to straight', await on('.lines [data-value="straight"]'))
  await edit('a drag makes one straight stretch', () => stroke([[150, 500], [500, 380], [900, 500]]), (d) => d.roads.at(-1).straight === true && d.roads.at(-1).line.length === 2 ? true : d.roads.at(-1))
  await edit('clicks make corners', async () => { await click(200, 150); await click(500, 150); await click(500, 300); await page.keyboard.press('Enter') }, (d) => d.roads.at(-1).straight === true && d.roads.at(-1).line.length === 3 ? true : d.roads.at(-1))
  await tool('2'); ok('water has a switch of its own', await on('.lines [data-value="curved"]')); await page.click('.lines [data-value="straight"]')
  await edit('straight water', () => stroke([[150, 700], [600, 640], [1000, 700]]), (d) => d.waters.at(-1).straight === true && d.waters.at(-1).line.length === 2 ? true : d.waters.at(-1))
  await tool('1'); await tool('c'); ok('C switches back', await on('.lines [data-value="curved"]')); await edit('a curved road says nothing about it', () => stroke([[700, 150], [900, 250], [1200, 200]]), (d) => !('straight' in d.roads.at(-1)))
  await tool('v'); await click(500, 225); ok('a click on the straight street selects it', (await state()).sel[0]?.list === 'roads', (await state()).sel)
  await edit('a straight road becomes a curved one on its card', () => page.locator('#card [aria-label="Curved or straight"] [data-value="curved"]').click(), (d) => !d.roads[1].straight); await shot('straight')

  // ---- the setting: kept with the town, and what it changes
  await page.click('[data-tool="setting"]'); { const p = await pictures('.wcard canvas'); ok('the three settings have three pictures', new Set(p).size === 3, p) }
  { const n = await F(() => FiveFootTown.store.canUndo); await page.click('.wcard[data-kind="town"]'); ok('a click on the setting that is already on is no step', (await F(() => FiveFootTown.store.canUndo)) === n) }
  await tool('o'); const names = () => page.locator('.fold[data-group="picks"] + .inside .card').evaluateAll((l) => l.map((b) => b.dataset.kind).join()), before = await names()
  await page.click('[data-tool="setting"]'); await edit('choose City', () => page.click('.wcard[data-kind="city"]'), (d) => d.setting === 'city')
  await tool('o'); ok('a city has other picks', (await names()) !== before && (await names()).includes('lamp'), await names())
  await tool('3'); await page.click('.card[data-kind="cottage"]'); await edit('a new building in a city gets slate', () => click(300, 420), (d) => d.buildings.at(-1).roof === 'slate')
  await kept(page); await page.reload(); await ready(page); await F(() => FiveFootTown.town.fit()); await page.click('[data-tool="setting"]'); ok('the setting is there after a reload', await on('.wcard[data-kind="city"]'))

  // ---- roofs
  await tool('3'); { const p = await pictures('.roofs canvas'); ok('every roof has a picture of its own', new Set(p).size === 4 && p.length === 5, p) } // as usual is slate in a city
  for (const style of ['painted', 'ink', 'storybook']) {
    await F((s) => FiveFootTown.store.edit('style', (e) => e.set('style', s)), style); const seen = {}
    for (const roof of ['tile', 'slate', 'shingle', 'thatch']) { await page.click(`[aria-label="Roof"] [data-value="${roof}"]`); seen[roof] = await pictures('.cards .card canvas') }
    const kinds = await page.locator('.cards .card').evaluateAll((l) => l.map((b) => b.dataset.kind)), same = kinds.filter((k, i) => new Set(Object.values(seen).map((p) => p[i])).size !== (k === 'tower' || k === 'ruin' ? 1 : 4))
    ok(style + ': the pictures of the buildings show the chosen roof', !same.length && kinds.length === 14, same); ok(style + ': every roof looks different', new Set(await pictures('.roofs canvas')).size === 4)
  }
  ok('every building says how large it is', (await page.locator('.cards .card small').allInnerTexts()).every((t) => /^\d+ × \d+\sft$/.test(t))); await edit('a building gets the chosen roof', () => click(700, 420), (d) => d.buildings.at(-1).roof === 'thatch')
  await page.click('[aria-label="Roof"] [data-value=""]')

  // ---- the lists of objects
  await page.reload(); await ready(page); await fileMenu(page, 'Open the sample'); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Larkweir'); await settle(); await tool('o')
  await page.click('[data-do="close-all"]'); ok('Close all closes every list', await page.locator('#objResults .card').count() === 0); await page.click('[data-do="open-all"]'); ok('Open all opens every list', await all(true))
  { const other = await page.locator('.fold[data-group="other"] + .inside .card').evaluateAll((l) => l.map((b) => b.dataset.kind)); ok('the picks of the other settings are offered too', other.length === 16 && other.includes('fountain') && other.includes('stall'), other) }
  ok('every list has a mark and a number', await page.locator('.fold').evaluateAll((l) => l.every((b) => b.querySelector('svg') && +b.querySelector('small').textContent > 0)))
  { const b = page.locator('.fold[data-group="here"]'); await b.focus(); await page.keyboard.press('Enter'); ok('a list folds with the keyboard, which stays on it', (await b.getAttribute('aria-expanded')) === 'false' && await b.evaluate((e) => e === document.activeElement)) }

  // ---- places, and the card on top
  await page.click('[data-tool="places"]'); await page.click('[data-do="close-all"]'); ok('the lists of places fold', (await page.locator('#placeResults [data-id]').count()) === 0); await page.click('[data-do="open-all"]')
  { const row = page.locator('#placeResults button', { hasText: 'Reeve' }).first(), y = (await row.boundingBox()).y; await page.locator('#panelMain').evaluate((e) => { e.scrollTop += 180 }); const y1 = (await row.boundingBox()).y; ok('the list scrolls', y1 < y); await row.click()
    const y2 = (await page.locator('#placeResults button', { hasText: 'Reeve' }).first().boundingBox()).y, c = await page.locator('#panelCard #card').boundingBox(), m = await page.locator('#left').boundingBox()
    ok('the card of the selected thing is at the top of the panel', c && c.y - m.y < 4, c); ok('the name that was clicked stays under the pointer', Math.abs(y2 - y1) < 2, [y1, y2]); await shot('card-on-top') }
  await page.locator('#placeKind').selectOption('Shop'); { const l = await page.locator('#placeResults [data-id] small').allInnerTexts(); ok('one kind only', l.length > 1 && l.every((t) => t === 'Shop'), l) }
  await page.locator('#placeKind').selectOption(''); await page.click('[data-value="pictures"]'); { const p = await pictures('#placeResults canvas'); ok('every place has a picture', p.length > 30 && new Set(p).size > p.length * .9, [p.length, new Set(p).size]) }
  { const inn = '#placeResults [data-id="heron-and-hook"] canvas', a = await pictures(inn); await F(() => FiveFootTown.store.edit('roof', (e) => e.put('buildings', { ...e.get('buildings', 'heron-and-hook'), roof: 'thatch' }))); const b = await pictures(inn); await page.keyboard.press('Control+z'); const c = await pictures(inn); ok('the picture of a place follows the map', a[0] !== b[0] && a[0] === c[0]) }
  await page.locator('#placeResults [data-id="heron-and-hook"]').click(); ok('a picture goes to its place too', (await state()).sel[0]?.id === 'heron-and-hook'); await shot('places-pictures')
  await tool('v'); ok('in the Select tool the card is in the panel itself', (await page.locator('#panelMain #card').count()) === 1 && (await page.locator('#panelCard').innerText()) === ''); await ctx.close()
}

async function keeping() {
  const status = (page) => page.locator('#stKept').innerText(), list = async (page) => { await fileMenu(page, 'Your towns'); await page.waitForSelector('.town'); return page.locator('.town strong').allInnerTexts() }
  { // ---- a reload, a new tab, and the list
    const ctx = await context(), page = await tab(ctx); await storeChecks(page)
    ok('the first visit shows Larkweir and keeps nothing yet', (await townName(page)) === 'Larkweir' && (await status(page)) === '' && (await page.evaluate(() => FiveFootTown.keeper.list())).length === 0)
    await rename(page, 'Millford'); await kept(page); ok('the line at the bottom says that the town is kept', (await status(page)) === 'Kept in this browser')
    const before = await page.evaluate(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc)); await page.reload(); await ready(page)
    ok('after a reload the town is there exactly as it was', (await page.evaluate(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc))) === before); ok('and nothing was asked or announced', (await page.locator('#toast').isHidden()) && (await page.locator('#modalRoot').isHidden()))
    await emptyTown(page); await rename(page, 'Saltmarsh End'); await kept(page); ok('both towns are in the list, the newest first', JSON.stringify(await list(page)) === JSON.stringify(['Saltmarsh End', 'Millford']))
    ok('the open town says so and has no Remove', (await page.locator('.town.on .town-now').innerText()) === 'Open now' && (await page.locator('.town.on .btn').count()) === 0)
    await page.waitForFunction(() => [...document.querySelectorAll('.town canvas')].every((c) => { const d = c.getContext('2d').getImageData(180, 112, 1, 1).data; return d[3] === 255 })); await page.screenshot({ path: `${SHOTS}/town-your-towns.png` })
    await page.locator('.town-open', { hasText: 'Millford' }).click(); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Millford'); ok('a click opens a town', (await page.evaluate(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc))) === before)
    const next = await tab(ctx); ok('a new tab opens the town that was changed last', (await townName(next)) === 'Saltmarsh End'); await next.close(); await page.reload(); await ready(page); ok('a reload stays with the town of this tab', (await townName(page)) === 'Millford')
    await list(page); { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#listFile')]); await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(before.replace('"Millford"', '"From a file"')) }) } await page.waitForFunction(() => FiveFootTown.store.doc.name === 'From a file'); ok('the list opens a town file too, and keeps nothing before its first change', (await list(page)).length === 2)
    await page.click('#listNew'); await page.click('#newEmpty'); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); ok('and starts a new town', (await list(page)).length === 2); await page.locator('.town-open', { hasText: 'Millford' }).click(); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Millford')
    await list(page); await page.getByRole('button', { name: 'Remove Saltmarsh End' }).click(); await page.locator('.modal').getByRole('button', { name: 'Cancel' }).click(); await page.waitForSelector('.town'); ok('Cancel removes nothing', (await page.locator('.town').count()) === 2)
    await page.getByRole('button', { name: 'Remove Saltmarsh End' }).click(); await page.click('#removeYes'); await page.waitForFunction(() => document.querySelectorAll('.town').length === 1); ok('Remove removes that one', (await page.locator('.town strong').innerText()) === 'Millford')
    await ctx.close()
  }
  { // ---- a tab that is closed the moment after an edit: the store never finishes, so only what the page leaves behind can save it
    const ctx = await context(), page = await tab(ctx); await rename(page, 'Before'); await kept(page); await page.evaluate(() => __set({ db: 'slow' })); await rename(page, 'Typed last'); await page.close({ runBeforeUnload: true }); await until(() => page.isClosed())
    ok('the tab closes without a question', page.isClosed())
    const next = await tab(ctx); ok('the last edit of a tab that was closed at once is there', (await townName(next)) === 'Typed last'); await kept(next); ok('and there is one town, not two', JSON.stringify(await list(next)) === JSON.stringify(['Typed last'])); await ctx.close()
  }
  { // ---- two tabs change the same town
    const ctx = await context(), one = await tab(ctx); await rename(one, 'Start'); await kept(one); const two = await tab(ctx); ok('the second tab has the same town', (await townName(two)) === 'Start')
    await rename(two, 'From two'); await kept(two); await one.bringToFront(); await rename(one, 'From one'); await kept(one); ok('the tab that was second to save says that both are kept', await until(() => one.locator('#toast').innerText().then((s) => /both versions are kept/.test(s)).catch(() => false))); await tidy(one, 'the notice of two tabs')
    ok('both versions are in the list', JSON.stringify((await list(one)).sort()) === JSON.stringify(['From one', 'From two'])); await ctx.close()
  }
  { // ---- a full store
    const ctx = await context({ db: 'full' }), page = await tab(ctx); await rename(page, 'No room'); await page.waitForSelector('#keptWhy'); ok('a full browser is told at once, in plain words', /no room left/.test(await page.locator('#toast').innerText()) && /Not kept/.test(await status(page)), await status(page))
    ok('Save shows its dot', await page.locator('#btnSave .dot').isVisible()); await page.screenshot({ path: `${SHOTS}/town-not-kept.png` })
    await emptyTown(page); await page.waitForSelector('#leaveSave'); ok('leaving a town that is kept nowhere asks first', (await townName(page)) === 'No room'); const [file] = await Promise.all([page.waitForEvent('download'), page.click('#leaveSave')])
    await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); ok('and can save it to a file on the way', file.suggestedFilename() === 'no-room.town.json')
    await rename(page, 'Room again'); await page.waitForSelector('#keptWhy'); await page.evaluate(() => __set({ db: '' })); await rename(page, 'Kept again'); await kept(page); ok('when there is room again the warning goes away', (await status(page)) === 'Kept in this browser' && (await page.locator('#btnSave .dot').isHidden())); await ctx.close()
  }
  { // ---- a store that takes the town and never answers
    const ctx = await context({ db: 'slow' }), page = await tab(ctx); await rename(page, 'Waiting'); await page.waitForSelector('#keptWhy', { timeout: 9000 }); ok('a browser that does not answer is told as that', /no answer/.test(await status(page)) && /does not answer/.test(await page.locator('#toast').innerText())); await tidy(page, 'the notice of no answer')
    await page.click('#keptWhy'); await tidy(page, 'why there is no answer'); await ctx.close()
  }
  { // ---- no storage at all, as in some private windows
    const ctx = await context({ blocked: true }), page = await tab(ctx); ok('the page works with storage blocked', (await townName(page)) === 'Larkweir'); await rename(page, 'Nowhere'); await page.waitForSelector('#keptWhy'); await page.click('#keptWhy'); ok('the warning explains itself', /does not let the page keep/.test(await page.locator('.modal p').innerText())); await page.keyboard.press('Escape')
    await fileMenu(page, 'Your towns'); await page.waitForFunction(() => /does not let the page keep towns/.test(document.querySelector('.towns').textContent)); await page.keyboard.press('Escape')
    let asked = ''; page.on('dialog', (d) => { asked = d.type(); void d.accept() }); await page.close({ runBeforeUnload: true }); await until(() => page.isClosed()); ok('closing the page asks, because the town is kept nowhere', asked === 'beforeunload', asked); await ctx.close()
  }
  { // ---- a trace picture that is gone from the store, and pictures over a reload
    const ctx = await context(), page = await tab(ctx), { sketch, choose, doc, tool } = hands(page); await tool('i'); await choose('#addPicture', [await sketch('one', 400, 300), await sketch('two', 300, 300)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 2); await kept(page)
    const had = await doc(); await page.reload(); await ready(page); ok('trace pictures are there after a reload', JSON.stringify((await doc()).traces) === JSON.stringify(had.traces) && !had.traces[0].src.startsWith('picture:'))
    await page.evaluate(() => new Promise((done, fail) => { const r = indexedDB.open('fivefootstep-kept-towns'); r.onerror = fail; r.onsuccess = () => { const s = r.result.transaction('pictures', 'readwrite').objectStore('pictures'); s.getAllKeys().onsuccess = (e) => { s.delete(e.target.result[0]).onsuccess = () => { r.result.close(); done() } } } }))
    await page.reload(); await ready(page); const now = await doc(); ok('a town opens although one of its pictures is gone, and says so', now.traces.length === 2 && now.traces.filter((t, i) => t.src !== had.traces[i].src).length === 1 && /One trace picture of this town is gone/.test(await page.locator('#toast').innerText()), now.traces.length); await tidy(page, 'the notice of a lost picture')
    await page.screenshot({ path: `${SHOTS}/town-lost-picture.png` }); await ctx.close()
  }
}
/** Closes a page as a person does, so that it may ask. Gives what it asked, or an empty text when it closed without a word. `stay` answers the question with Cancel. */
async function closing(page, stay) {
  let asked = ''; const heard = (d) => { asked = d.type(); void (stay ? d.dismiss() : d.accept()) }; page.on('dialog', heard)
  await page.close({ runBeforeUnload: true }); await until(() => page.isClosed() || stay && asked); page.off('dialog', heard); return asked
}

/** One piece of a part, in a browser of its own. When it fails half way, the others still run. */
const part = async (name, run) => { if (process.env.TOWN_PART && !new RegExp(process.env.TOWN_PART).test(name)) return; const t = Date.now(), ctx = await context(); try { await run(ctx, await tab(ctx)) } catch (e) { ok(name + ' ran to its end', false, e.message.split('\n').slice(0, 4).join(' ')) } finally { await ctx.close() } if (process.env.TOWN_TIMES) console.log('  ' + name + ' ' + (Date.now() - t) + ' ms') }

/** Things that go wrong, or are only half done when the page closes. */
async function mishaps() {
  const toastText = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t.hidden ? '' : t.textContent.replace(/\u00a0/g, ' ') }), status = (page) => page.locator('#stKept').innerText()
  const blank = async (page, name) => { await emptyTown(page); await page.waitForFunction(() => !FiveFootTown.store.doc.buildings.length); if (name) { await rename(page, name); await kept(page) } }
  const open = async (page, text, name) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), fileMenu(page, 'Open a town file')]); await chooser.setFiles({ name: 'a.town.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await page.waitForFunction((n) => FiveFootTown.store.doc.name === n, name) }
  const fileOf = (page) => page.evaluate(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc)), list = async (page) => { await fileMenu(page, 'Your towns'); await page.waitForSelector('.town') }

  await part('pictures on their way', async (ctx, page) => {
    const { sketch, choose, tool, doc } = hands(page); await blank(page, 'With scans'); await tool('i'); await page.evaluate(() => __set({ db: 'slow', room: 3000 }))
    await choose('#addPicture', [await sketch('one', 400, 300), await sketch('two', 300, 300)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 2)
    ok('the bar does not say that a town is kept while its new pictures are on their way', (await status(page)) === 'Keeping…', await status(page))
    ok('closing asks when a new picture is kept nowhere yet', (await closing(page, true)) === 'beforeunload' && !page.isClosed()); await page.evaluate(() => __set({ db: '' }))
    // the held save ends when the switch is turned, and the pictures are then in the store: an edit after that needs no question
    await kept(page); ok('and the bar says so when they are there', (await status(page)) === 'Kept in this browser'); const had = await doc(); await page.evaluate(() => __set({ db: 'slow' })); await rename(page, 'Typed last')
    ok('closing asks nothing when the store has the pictures', (await closing(page)) === ''); const next = await tab(ctx), now = await hands(next).doc(); ok('and nothing is lost', now.name === 'Typed last' && JSON.stringify(now.traces) === JSON.stringify(had.traces), now.name)
  })
  await part('a long save', async (ctx, page) => {
    await blank(page, 'Slow'); await page.evaluate(() => __set({ db: 'slow' })); await rename(page, 'Slower'); await page.waitForTimeout(700); ok('the bar says that it is keeping when a save lasts', (await status(page)) === 'Keeping…', await status(page))
    await emptyTown(page); await page.waitForTimeout(900); ok('leaving a town says that it is being kept first', (await toastText(page)) === 'Keeping your town first…', await toastText(page)); await tidy(page, 'the notice of waiting')
    await page.evaluate(() => __set({ db: '' })); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); ok('and then goes on, and the notice is gone', /blank canvas/.test(await toastText(page)), await toastText(page))
  })
  await part('odd pictures', async (ctx, page) => {
    const { tool, choose, sketch, click } = hands(page); await blank(page); await tool('i'); await choose('#addPicture', [await sketch('one', 200, 100)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 1); const d = JSON.parse(await fileOf(page)), src = d.traces[0].src, told = errors.length
    for (const [name, odd] of [['Wrapped', src.slice(0, 90) + '\n' + src.slice(90)], ['Quoted', src.slice(0, 90) + '"' + src.slice(90)], ['Slashed', src.slice(0, 90) + '\\' + src.slice(90)]]) {
      await open(page, JSON.stringify({ ...d, name, traces: [{ ...d.traces[0], src: odd }] }), name); await tool('3'); await click(300, 300); await kept(page); const before = await fileOf(page); await page.reload(); await ready(page); ok('a town with an odd picture opens again: ' + name, (await fileOf(page)) === before, await townName(page))
    }
    errors.splice(told, Infinity, ...errors.slice(told).filter((e) => !/ERR_INVALID_URL|Data URL decoding failed/.test(e)))      // the browser's own word about a picture that it cannot draw
  })
  await part('a town that cannot be read', async (ctx, page) => {
    await blank(page, 'Aldermere'); await page.evaluate(() => new Promise((done) => { const r = indexedDB.open('fivefootstep-kept-towns'); r.onsuccess = () => { const t = r.result.transaction('docs', 'readwrite'), s = t.objectStore('docs'); s.getAllKeys().onsuccess = (e) => s.put('{"broken', e.target.result[0]); t.oncomplete = () => { r.result.close(); done() } } }))
    await page.reload(); await ready(page); ok('the page says that the last town could not be opened', (await toastText(page)) === 'Aldermere could not be opened. It is still in this browser, under File, Your towns.', await toastText(page)); await tidy(page, 'the notice of a town that cannot be read'); await page.screenshot({ path: `${SHOTS}/town-unread.png` })
    await list(page); await page.waitForFunction(() => /cannot open it/.test(document.querySelector('.town').textContent)); await tidy(page, 'the card of a town that cannot be read'); await page.screenshot({ path: `${SHOTS}/town-unread-card.png` })
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save Aldermere to a file' }).click()]); ok('its text can be saved to a file', fs.readFileSync(await dl.path(), 'utf8') === '{"broken' && dl.suggestedFilename() === 'aldermere.town.json', dl.suggestedFilename())
  })
  await part('half done when the page closes', async (ctx, page) => {
    let { tool, click, F } = hands(page), now; await blank(page, 'Half done'); await tool('1'); for (let i = 0; i < 6; i++) await click(200 + i * 150, 300 + i % 2 * 120)
    await F(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState }); ok('a road that is being laid is still there after a look at another tab', (await F(() => FiveFootTown.S.stroke?.points.length)) === 6)
    ok('closing with a road half done asks nothing', (await closing(page)) === ''); page = await tab(ctx); ({ tool, click, F } = hands(page)); now = JSON.parse(await fileOf(page)); ok('a road of clicked points is there after the page was closed', now.roads.length === 1 && now.roads[0].line.length >= 6, now.roads.length)
    await page.click('#pathTown'); await page.keyboard.type('Named at the end'); await closing(page); page = await tab(ctx); ({ tool, click, F } = hands(page)); ok('a town name that was being typed is there too', (await townName(page)) === 'Named at the end', await townName(page))
    await tool('3'); await click(700, 600); await page.locator('#card').getByLabel('Name').click(); await page.keyboard.type('The Red Hen'); await closing(page); page = await tab(ctx); now = JSON.parse(await fileOf(page)); ok('and so is the name of a building', now.names[0]?.text === 'The Red Hen', now.names)
  })
  await part('odd names', async (ctx, page) => {
    const base = JSON.parse(await fileOf(page)), long = 'Llanfairpwll '.repeat(4000), { tool, F } = hands(page); await open(page, JSON.stringify({ ...base, name: long }), long); const said = await toastText(page), box = await page.locator('#toast').boundingBox()
    ok('the notice of a very long name is short', said.length < 90 && box.height < 80, [said.length, box.height]); await tidy(page, 'the notice of a long name'); await page.screenshot({ path: `${SHOTS}/town-long-name.png` })
    ok('and a click goes through it to the map', (await F(([x, y]) => document.elementFromPoint(x, y).id, [box.x + box.width / 2, box.y + box.height / 2])) === 'map'); await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 11000 }); ok('and it goes away by itself', true)
    await tool('v'); const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnSave')]); ok('the name of the saved file has a sensible length', dl.suggestedFilename().length < 100 && JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).name === long, dl.suggestedFilename().length)
    await open(page, JSON.stringify({ ...base, name: '  ', style: 'ink' }), '  '); ok('a town without a name is called that', (await page.locator('#pathTown').innerText()) === 'Unnamed town' && /Unnamed town/.test(await toastText(page))); await tool('g'); await F(() => { const S = FiveFootTown.store; S.edit('Move', (e) => { const b = S.doc.buildings[0]; e.put('buildings', { ...b, x: b.x + 1 }) }) }); await kept(page)
    await list(page); ok('also in the list', (await page.locator('.town strong').innerText()) === 'Unnamed town')
  })
  await part('two tabs and one town', async (ctx, one) => {
    await blank(one, 'Shared'); const two = await tab(ctx), both = (page, x) => page.evaluate((x) => { const S = FiveFootTown.store; S.edit('Place', (e) => e.add('buildings', { id: e.newId('cottage'), ...FiveFootTown.T.newBuilding(S.doc, 'cottage', x, 200) })) }, x)
    await both(two, 200); await kept(two); await both(one, 900); await kept(one); await one.waitForFunction(() => !document.getElementById('toast').hidden); await list(one); const small = await one.locator('.town small').allInnerTexts()
    ok('of two versions with one name, the second says what it is', small.filter((t) => /^A second version, changed/.test(t.replace(/\u00a0/g, ' '))).length === 1 && small.length === 2, small); await tidy(one, 'the list with a copy'); await one.screenshot({ path: `${SHOTS}/town-two-versions.png` }); await one.keyboard.press('Escape')
    await blank(two); await list(two); const id = await one.evaluate(() => FiveFootTown.keeper.openId); await two.locator(`[data-town="${id}"] .btn.danger`).click(); await two.click('#removeYes'); await two.waitForFunction(() => document.querySelectorAll('.town').length === 1)
    await both(one, 600); await kept(one); await one.waitForFunction(() => /removed/.test(document.getElementById('toast').textContent), null, { timeout: 4000 }).catch(() => {}); ok('a town that another tab removed is not called two versions', (await toastText(one)) === 'Another tab removed this town. Your version is kept, under File, Your towns.', await toastText(one)); await tidy(one, 'the notice of a removed town')
  })
  await part('a held key', async (ctx, page) => {
    const { tool, click, doc, F } = hands(page); await blank(page); await tool('3'); await click(400, 400); await tool('v'); await click(400, 400); const x = (await doc()).buildings[0].x
    for (let i = 0; i < 334; i++) await page.keyboard.down('ArrowRight'); await page.keyboard.up('ArrowRight'); ok('a held arrow moves a building', (await doc()).buildings[0].x === x + 334, (await doc()).buildings[0].x)
    await page.keyboard.press('Control+z'); ok('and one Ctrl+Z takes all of it back', (await doc()).buildings[0].x === x, (await doc()).buildings[0].x - x); await page.keyboard.press('Control+z'); ok('and the next one takes the building away', !(await doc()).buildings.length); await page.keyboard.press('Control+z'); ok('then there is nothing to undo', (await toastText(page)) === 'There is nothing to undo.')
    await F(() => { const S = FiveFootTown.store; for (let i = 0; i < 302; i++) S.edit('Rename', (e) => e.set('name', 'Name ' + i)); while (S.canUndo) S.undo() }); await page.keyboard.press('Control+z'); ok('at the end of a full history the page says that older steps are gone', (await toastText(page)) === 'Older steps are no longer kept.', await toastText(page)); await tidy(page, 'the notice of older steps')
  })
  await part('large towns in the list', async (ctx, page) => {
    const { F } = hands(page); await blank(page)
    // the sample four times over, each with ids and places of its own: about 380 buildings, 580 objects, and the fields and woods between them
    await fileMenu(page, 'Open the sample'); await F(async () => { const T = FiveFootTown.T, one = FiveFootTown.store.doc, [w, h] = one.size; for (let n = 0; n < 2; n++) { const d = { ...T.newTown({ name: 'Large ' + n }), size: [Math.min(6000, w * 2), Math.min(6000, h * 2)] }
      for (const l of T.LISTS) d[l] = [0, 1, 2, 3].flatMap((k) => one[l].filter((o) => !o.of).map((o) => ({ ...T.moved(o, k % 2 * w, (k >> 1) * h), id: k + o.id })))
      await FiveFootTown.platform.towns.put({ id: 'large' + n, name: d.name, changedAt: n, untouched: false, doc: T.saveTown(d), pictures: [] }, null, {}) } })
    await F(() => FiveFootTown.town.settled()); await F(() => { let last = performance.now(); window.__gap = 0; const beat = () => { const now = performance.now(); window.__gap = Math.max(window.__gap, now - last); last = now; setTimeout(beat, 0) }; beat() })
    const drawnAll = () => page.waitForFunction(() => { const all = [...document.querySelectorAll('.town canvas')]; return all.length === 2 && all.every((c) => c.getContext('2d').getImageData(180, 112, 1, 1).data[3] === 255) }, null, { timeout: 60000, polling: 100 })
    let t = Date.now(); await list(page); await drawnAll(); const first = Date.now() - t, gap = Math.round(await F(() => window.__gap)); console.log(`  two towns of 380 buildings: pictures after ${first} ms, the page stood still for at most ${gap} ms`)
    ok('the page answers while the pictures of large towns are drawn', gap < 700, gap); await page.screenshot({ path: `${SHOTS}/town-large-list.png` }); await page.keyboard.press('Escape'); t = Date.now(); await list(page); await drawnAll(); ok('a list that is opened again has its pictures at once', Date.now() - t < 1500, Date.now() - t)
  })
  await part('what a stroke writes', async (ctx, page) => {
    const { tool, drag } = hands(page); await blank(page); await tool('1'); await drag([200, 300], [700, 330]); await tool('2'); await drag([200, 500], [700, 530]); await tool('4'); await drag([900, 200], [1000, 260]); await tool('5'); await drag([900, 500], [1050, 600])
    const d = JSON.parse(await fileOf(page)); ok('every entry of a file begins with its id', ['roads', 'waters', 'woods', 'fields'].every((l) => d[l].length === 1 && Object.keys(d[l][0])[0] === 'id'), ['roads', 'waters', 'woods', 'fields'].map((l) => Object.keys(d[l][0] ?? {})[0]))
  })
}
/** Waits until something is so, and says whether it came to that. */
async function until(fn, ms = 8000) { const end = Date.now() + ms; let so = false; while (!(so = await fn()) && Date.now() < end) await new Promise((r) => setTimeout(r, 40)); return !!so }

async function battle() {
  const DB = 'gridwalk-kept-maps', SLOT = 'gridwalk.autosave.v1', MARK = 'gridwalk.autosave.kept.v1', card = (name) => '.kept-card:has(strong:text-is("' + name + '"))'
  const ctx = await context(), page = await tab(ctx), box = page.locator('#modalRoot')
  /** Everything in the store of the battle map editor, read past both pages. */
  const stored = (p) => p.evaluate((name) => new Promise((done) => {
    const rq = indexedDB.open(name); rq.onupgradeneeded = () => rq.transaction.abort(); rq.onerror = (e) => { e.preventDefault(); done([]) }
    rq.onsuccess = () => { const db = rq.result, tx = db.transaction(['info', 'docs']), out = []; tx.objectStore('info').getAll().onsuccess = (e) => { for (const i of e.target.result) tx.objectStore('docs').get(i.id).onsuccess = (d) => out.push({ ...i, doc: d.target.result }) }; tx.oncomplete = () => { db.close(); done(out) } }
  }), DB)
  const slots = (p) => p.evaluate(([a, b]) => [localStorage.getItem(a), localStorage.getItem(b)], [SLOT, MARK]), now = (p) => p.evaluate(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)), named = (p, n) => p.waitForFunction((n) => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.name === n, n)
  const make = async (button) => { await page.click(button); await page.waitForSelector('#battleGo') }, said = async () => (await box.innerText()).replace(/\u00a0/g, ' ')
  const editor = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push('editor: ' + e.message)); await E2E.openEditor(p); return p }

  // somebody has a map open in the battle map editor, drawn on by hand
  const own = await editor(); await own.fill('#new-name', 'My own map'); await own.click('#new-create'); await named(own, 'My own map')
  const draw = async (p, shift) => { const b = await p.locator('#cv').boundingBox(), x = b.x + b.width / 2 + shift, y = b.y + b.height / 2, was = await p.evaluate(() => { Gridwalk.UI.focusMap(); return Gridwalk.History.sizes().undo }); await p.keyboard.press('m'); await p.mouse.move(x - 40, y - 40); await p.mouse.down(); await p.mouse.move(x + 20, y + 20, { steps: 3 }); await p.mouse.move(x + 60, y + 60, { steps: 3 }); await p.mouse.up(); await p.waitForFunction((n) => Gridwalk.History.sizes().undo > n, was) }
  await draw(own, 0); const mine = await now(own); ok('a map drawn by hand is in the autosave of the battle map editor before the check begins', await until(async () => (await slots(own))[0] === mine)); await until(async () => (await stored(own)).some((m) => m.doc === mine))
  const before = await slots(own), others = await stored(own)

  // the inn of the town becomes a battle map
  await page.bringToFront(); await page.click('#showInn'); await make('#btnInside'); const inn = await page.evaluate(() => { const b = FiveFootTown.store.doc.buildings.find((b) => b.id === 'heron-and-hook'); return { squares: [b.length, b.depth].map((n) => Math.round(n / 5)), floors: b.storeys } })
  const after = await stored(page), fresh = after.filter((m) => !others.some((o) => o.id === m.id)), map = JSON.parse(fresh[0]?.doc ?? '{"levels":[]}'), name = fresh[0]?.name
  ok('the button under an inn adds one map to the maps of the battle map editor, as one that nobody has edited', fresh.length === 1 && fresh[0].untouched === true && fresh[0].rev === 1 && after.length === others.length + 1, after.map((m) => m.name))
  ok('every map that was there is there still, unchanged', JSON.stringify(after.filter((m) => m !== fresh[0]).sort((a, b) => (a.id < b.id ? -1 : 1))) === JSON.stringify([...others].sort((a, b) => (a.id < b.id ? -1 : 1))))
  ok('the autosave of the open map is not touched', JSON.stringify(await slots(page)) === JSON.stringify(before))
  const outer = map.levels[1] && (() => { const xs = [], ys = []; map.levels[1].cells.forEach((r, y) => r.forEach((c, x) => { if (c) { xs.push(x); ys.push(y) } })); return [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1] })()
  ok('the map has the name, the floors and the size of the inn in the town', name === 'The Heron & Hook' && map.levels.length === inn.floors && JSON.stringify([...(outer || [])].sort()) === JSON.stringify([...inn.squares].sort()), { name, floors: map.levels.length, outer, inn })
  ok('the window names the map and says where to find it', /The battle map is ready/.test(await said()) && (await said()).includes(`“${name}”`) && /click Earlier maps, and pick it by its name/.test(await said()) && /keeps only the 10 newest maps that nobody has edited, your own maps among them/.test(await said()), await said()); await tidy(page, 'the battle map window'); await page.screenshot({ path: `${SHOTS}/town-battle-ready.png` })
  ok('the way to the editor has the keyboard', await focus(page) === 'battleGo', await focus(page))

  // from the window to the open map. The window's button lies where the button under the inn was, and the page drops a second click there that comes at once (dom.ts)
  await page.waitForTimeout(800); const [there] = await Promise.all([ctx.waitForEvent('page'), page.click('#battleGo')]); there.setDefaultTimeout(15000); await E2E.ready(there); ok('the window closes when the editor opens', await box.isHidden())
  await there.click('#new-earlier'); await there.click(card(name) + ' button'); await named(there, name); ok('the editor opens the map of the inn, letter for letter', await now(there) === JSON.stringify(map), there.url()); await there.waitForTimeout(500); await there.screenshot({ path: `${SHOTS}/town-battle-map.png` })
  ok('the map drawn by hand is still open in its own tab', await now(own) === mine); await there.click('#btnFile'); await there.click('#btnHome'); await there.waitForSelector('.kept-card')
  ok('the map drawn by hand is still in the list', await there.locator(card('My own map')).count() === 1); await there.click(card('My own map') + ' button'); await named(there, 'My own map'); ok('and it opens as it was', await now(there) === mine)

  // buildings without a name, and one that is asked for again after others: it is the newest then, so the editor gives up another one first
  const pickOne = async (id) => { await page.keyboard.press('Escape'); await page.click('[data-tool="places"]'); await page.evaluate((id) => { FiveFootTown.S.sel = [{ list: 'buildings', id }] }, id); await page.click('[data-tool="select"]') }, newest = async () => (await stored(page)).sort((a, b) => b.changedAt - a.changedAt)[0]
  const plain = await page.evaluate(() => { const d = FiveFootTown.store.doc; return d.buildings.filter((b) => b.kind === 'house' && !d.names.some((n) => n.of === b.id)).slice(0, 3).map((b) => b.id) }), called = []
  await page.bringToFront(); for (const id of plain) { await pickOne(id); await make('#cardInside'); called.push((await said()).match(/“(.+?)”/)?.[1]) } await tidy(page, 'the window for a building without a name')
  ok('houses without a name get maps with names of their own', new Set(called).size === 3 && called.every((n) => /^House \d+, /.test(n)) && called.every((n, i) => plain[i]) && (await newest()).name === called[2], called)
  await pickOne(plain[0]); await make('#cardInside'); const again = await newest(); ok('a map that is asked for again is the newest one, and there is still one of it', again.name === called[0] && again.rev === 1 && again.untouched === true && (await stored(page)).filter((m) => m.name === called[0]).length === 1, again.name)
  await there.bringToFront(); await there.click('#btnFile'); await there.click('#btnHome'); await there.waitForSelector('.kept-card'); ok('the list in the editor shows it first', await until(async () => (await there.locator('.kept-card').first().innerText()).replace(/\u00a0/g, ' ').startsWith(called[0])), await there.locator('.kept-card').first().innerText()); await there.screenshot({ path: `${SHOTS}/town-battle-list.png` }); await there.keyboard.press('Escape')
  await page.bringToFront(); await pickOne('heron-and-hook')

  // the same building again, and one that was changed in the meantime
  await page.bringToFront(); await page.keyboard.press('ArrowRight'); await make('#cardInside'); ok('the button on the card gives the same map, also after the inn was moved, and keeps no second copy', (await stored(page)).filter((m) => m.name === name).length === 1 && await page.locator('#battleChanged').count() === 0); await page.click('text=Close')
  await there.bringToFront(); await there.click('#btnFile'); await there.click('#btnHome'); await there.click(card(name) + ' button'); await named(there, name); await draw(there, 0); const changed = await now(there); ok('a change to the map of the inn is kept by the editor', await until(async () => (await stored(there)).some((m) => m.name === name && m.doc === changed)))
  await page.bringToFront(); await make('#cardInside'); const two = (await stored(page)).filter((m) => m.name === name)
  ok('a map of the inn that somebody changed stays as it is, and a fresh one lies beside it', two.length === 2 && two.some((m) => m.doc === changed && !m.untouched) && two.some((m) => m.doc === JSON.stringify(map)), two.map((m) => [m.id, m.rev, m.untouched])); ok('the window says so', /That one is still there, as you left it/.test(await said()), await said()); await tidy(page, 'the window after a change')

  // the file
  const saves = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#battleFile')]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') } }, file = await saves()
  ok('the same map can be saved as a battle map file', file.name === 'the-heron-hook.battlemap.json' && file.text === JSON.stringify(map), file.name)
  const reader = await editor(), [chooser] = await Promise.all([reader.waitForEvent('filechooser'), reader.click('button:has-text("Load a file")')]); await chooser.setFiles({ name: file.name, mimeType: 'application/json', buffer: Buffer.from(file.text) }); await named(reader, name); ok('the battle map editor opens that file unchanged', await now(reader) === file.text)
  await page.evaluate(() => { window.open = () => null }); await page.click('#battleGo'); ok('a browser that refuses the new tab gets a word about it, and the window stays', /did not open a new tab/.test(await page.locator('#toast').innerText()) && await box.isVisible()); await tidy(page, 'the notice of a refused tab'); await page.keyboard.press('Escape')

  // a browser that cannot keep the map
  await page.click('[data-tool="places"]'); await page.evaluate(() => { __set({ db: 'full' }); const S = FiveFootTown.S; S.sel = [{ list: 'buildings', id: FiveFootTown.store.doc.buildings.find((b) => b.kind === 'smithy' || b.kind === 'shop' || b.kind === 'house').id }] }); await page.click('[data-tool="select"]'); await make('#cardInside')
  ok('a full browser says that it cannot keep the map, and offers the file first', /cannot keep it for the battle map editor\. Save it as a file, and choose Load a file in the editor/.test(await said()) && await focus(page) === 'battleFile', await said()); await tidy(page, 'the window of a full browser'); ok('and the file is there', JSON.parse((await saves()).text).levels.length > 0)
  await page.keyboard.press('Escape'); await page.evaluate(() => __set({ db: 'slow' })); await page.click('#cardInside'); ok('a store that never answers does not hold the map up: the file is offered', await until(() => page.locator('#battleFile.primary').isVisible(), 9000) && /cannot keep it/.test(await said()))
  await page.keyboard.press('Escape'); await page.click('#cardInside'); ok('and the button works again after that', await until(() => page.locator('#battleFile.primary').isVisible(), 9000))
  await ctx.close()
}

/** What the battle map editor of 0.10.0 can do, on a map that was made from a building of the town: fences, open drops, longer seeds, links and Home. */
async function joins() {
  const ctx = await context(), page = await tab(ctx), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  await page.click('#showInn'); await page.click('#btnInside'); await page.waitForSelector('#battleGo'); await page.waitForTimeout(800)
  const [there] = await Promise.all([ctx.waitForEvent('page'), page.click('#battleGo')]); there.setDefaultTimeout(15000); there.on('pageerror', (e) => errors.push('editor: ' + e.message)); there.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push('editor: ' + m.text()) }); await E2E.ready(there)
  const G = (fn, a) => there.evaluate(fn, a), now = () => G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)), wait = (ms = 120) => there.waitForTimeout(ms), inn = 'The Heron & Hook'
  const card = (name) => there.locator('.kept-card:has(strong:text-is("' + name + '"))'), opened = (n) => there.waitForFunction((n) => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map?.name === n, n)
  await there.click('#new-earlier'); await card(inn).locator('button').first().click(); await opened(inn); const made = await now(), map = JSON.parse(made)
  ok('the map of a building has no seed and saves as schema 2, with no field that the editor adds or drops', map.seed === null && map.schemaVersion === 2 && made === await G(() => JSON.stringify(Gridwalk.Model.canonical(Gridwalk.Model.migrate(JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)))))))

  // a fence in the yard, along the top of the lowest row of squares
  await there.keyboard.press('Escape'); await G(() => { Gridwalk.UI.focusMap(); const v = Gridwalk.Editor.state.view; v.zoom = 26; v.ox = 300; v.oy = 60; Gridwalk.Editor.invalidate() })
  const at = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom] }, [x, y]), fences = () => G(() => Gridwalk.Editor.level().edges.filter((e) => e.type === 'window' && e.variant === 'fence').length)
  await there.keyboard.press('w'); await there.locator('#toolOptions [data-wall="fence"]').click(); await wait(); const from = await at(.05, 1), to = await at(3.95, 1); await there.mouse.move(...from); await there.mouse.down(); await there.mouse.move((from[0] + to[0]) / 2, from[1], { steps: 4 }); await there.mouse.move(...to, { steps: 4 }); await there.mouse.up(); await wait()
  ok('a fence can be drawn in the yard of the inn', await fences() === 4, await fences()); await there.screenshot({ path: `${SHOTS}/town-battle-fence.png` }); await there.click('#btnUndo'); await wait(); ok('and one Undo gives back the map as the town made it', await now() === made)

  // an open drop on the floor above, which has no walls of its own round the empty squares outside the house
  await there.click('#rail-levels').catch(() => there.click('[id="rail-levels"]')); await G(() => Gridwalk.Editor.setLevel(1)); await wait(); await there.selectOption('#prop-level-edges', 'open'); await wait()
  const open = JSON.parse(await now()), without = structuredClone(open); delete without.levels[1].lighting.openEdges; ok('the floor above can have open drops, and nothing else in the map changes', open.levels[1].lighting.openEdges === true && same(without, map)); await there.click('#btnUndo'); await wait(); ok('and Undo takes them back', await now() === made); await G(() => Gridwalk.Editor.setLevel(0))

  // links: the one for players holds one floor and no words of the town, and the other one gives the whole map in another browser
  const share = async (way) => { await there.click('#btnShare'); await there.waitForSelector('#share-body'); const kase = await there.locator('#share-body').getAttribute('data-case'); await there.click(`.share-way[data-way="${way}"] b`); await there.waitForFunction(() => /^http.*#/.test(document.getElementById('share-link')?.value ?? ''), null, { timeout: 30000 }); const link = await there.inputValue('#share-link'); await tidyIn(); await there.keyboard.press('Escape'); await there.waitForFunction(() => document.getElementById('modalRoot').hidden); return { kase, link } }
  const tidyIn = () => there.screenshot({ path: `${SHOTS}/town-battle-share.png` }), read = (link) => require('zlib').inflateSync(Buffer.from(link.slice(link.indexOf('#map=1.') + 7), 'base64url')).toString('utf8')
  const players = await share('players'), whole = await share('link'), told = read(players.link), notes = [...new Set(map.levels.flatMap((l) => l.cells.flat().map((c) => c?.note).filter(Boolean)))], secret = [inn, 'Heron', 'Larkweir', ...notes, ...map.levels.map((l) => l.name)]
  ok('the floors of the inn are ten feet apart, as in the sample maps', same(map.levels.map((l) => l.elevation), map.levels.map((_, i) => i * 10)))
  ok('Share offers a link that carries the map, and not a seed link that would make another one', players.kase === 'hand' && players.link.includes('#map=1.') && whole.link.includes('#map=1.'), [players.kase, players.link.slice(0, 60)])
  ok('the link for players has no name, no room name and no floor name of the inn in it', notes.length > 3 && !secret.some((w) => told.includes(w)), secret.filter((w) => told.includes(w)))
  const plainShape = (m) => { const names = new Map(); m.levels.forEach((l, i) => { names.set(l.id, 'l' + i); l.objects.forEach((o, j) => names.set(o.id, `o${i}.${j}`)) }); return JSON.stringify({ ...m, id: '', levels: m.levels.map((l) => ({ ...l, id: names.get(l.id), objects: l.objects.map((o) => ({ ...o, id: names.get(o.id), props: { ...o.props, linkedLevelId: names.get(o.props.linkedLevelId) ?? null, linkedObjectId: names.get(o.props.linkedObjectId) ?? null } })) })) }) }
  const guest = await (await context()).newPage(); guest.setDefaultTimeout(15000); await guest.goto(whole.link); await guest.waitForFunction((n) => window.Gridwalk?.Editor.state.map?.name === n, inn); const got = JSON.parse(await guest.evaluate(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))); ok('the link for a game master opens the same inn in another browser, with every floor and stair', plainShape(got) === plainShape(map)); await guest.context().close()
  const player = await (await context()).newPage(); player.setDefaultTimeout(15000); await player.goto(players.link); await player.waitForFunction(() => window.Gridwalk?.Editor.state.map); const seen = await player.evaluate(() => { const m = Gridwalk.Editor.state.map; return [m.name, m.levels.length] }); ok('the link for players opens with one floor', same(seen, ['Shared map', 1]), seen); await player.context().close()

  // Home shows the inn with its picture, and a starter layout made in its place gets one of the longer seeds and takes nothing away
  await there.click('#btnFile'); await there.click('#btnHome'); await card(inn).waitFor(); ok('Home shows the map of the inn once, with a drawn picture', await card(inn).count() === 1 && await until(() => card(inn).locator('canvas, img').first().evaluate((e) => { if (e.tagName === 'IMG') return e.complete && e.naturalWidth > 0; const d = e.getContext('2d').getImageData(0, 0, e.width, e.height).data, colours = new Set(); for (let i = 0; i < d.length; i += 40) colours.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return colours.size > 5 })))
  await there.screenshot({ path: `${SHOTS}/town-battle-home.png` }); await there.keyboard.press('Escape'); await there.waitForFunction(() => document.getElementById('modalRoot').hidden); await there.locator('#rail-map').click(); ok('the map panel shows no seed for the inn', await there.inputValue('#gen-seed') === '')
  await there.locator('#mapProps button', { hasText: 'Generate starter layout' }).click(); await wait(400); const seed = await G(() => Gridwalk.Editor.state.map.seed); ok('a starter layout in its place gets a seed of nine letters and digits', /^[a-hjkmnp-z2-9]{9}$/.test(seed ?? ''), seed); await there.click('#btnUndo'); await wait(); ok('and Undo gives the inn back', await now() === made)
  await ctx.close()
}

// ---- the New town window, as the checks work it
const MADE = 'button.newtown', tiles = (page) => page.locator(MADE), all = (page, n = 12) => page.waitForFunction((n) => document.querySelectorAll('button.newtown').length === n && !/Making/.test(document.getElementById('madeState').textContent), n, { timeout: 60000, polling: 50 })
const drawnAll = (page) => page.waitForFunction(() => [...document.querySelectorAll('.new-box canvas')].every((c) => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255), null, { timeout: 60000, polling: 100 })
const names = (page) => page.locator(MADE + ' strong').allInnerTexts(), about = (page) => page.locator(MADE + ' small').evaluateAll((l) => l.map((e) => e.textContent.replace(/\u00a0/g, ' ')))
const pick = (page, what, id) => page.locator(`input[name="new-${what}"][value="${id}"]`).check({ force: true }), focus = (page) => page.evaluate(() => { const a = document.activeElement; return a.id || a.name || a.className || a.tagName }), records = (page) => page.evaluate(async () => (await FiveFootTown.keeper.list()).map((t) => ({ id: t.id, name: t.name, untouched: t.untouched })))
const calm = async (page) => { await page.waitForTimeout(500); await all(page) }, open = (page) => fileMenu(page, 'New town')
/** Opens the town at place i of the window, and gives its name. */
const take = async (page, i) => { await open(page); await tiles(page).nth(i).waitFor(); const n = (await names(page))[i], was = await page.evaluate(() => FiveFootTown.keeper.openId); await tiles(page).nth(i).click(); await page.waitForFunction((w) => FiveFootTown.keeper.openId !== w, was); await kept(page); return n }
/** Watches the workers of a page: how many run now, and how many towns were asked for. Runs in the page before its own code. */
function watchWorkers() {
  const Real = window.Worker; window.__workers = { alive: 0, asked: 0 }
  window.Worker = class extends Real { constructor(...a) { super(...a); __workers.alive++ } postMessage(...a) { __workers.asked++; return super.postMessage(...a) } terminate() { __workers.alive--; return super.terminate() } }
}
/** The New town window: pictures to choose from, towns made in a worker, and a click that opens one. The rules without a browser are in tests/town/new-town.test.ts. */
async function making() {
  const fresh = async (start) => { const ctx = await context(start); await ctx.addInitScript(watchWorkers); return ctx }
  { // ---- the window, its pictures and its words, and how long the page stands still
    const ctx = await fresh(), page = await tab(ctx), { F, tool, selItem } = hands(page), loads = []; page.on('request', (r) => { if (/town-maker/.test(r.url())) loads.push(r.url()) })
    await F(() => FiveFootTown.town.settled()); ok('the town generator is not loaded with the page', !loads.length && (await F(() => __workers.alive)) === 0)
    await F(() => { let last = performance.now(); window.__gap = 0; const beat = () => { const now = performance.now(); window.__gap = Math.max(window.__gap, now - last); last = now; setTimeout(beat, 0) }; beat() })
    const t = Date.now(); await open(page); ok('the keyboard starts in the first choice', (await focus(page)) === 'new-size'); ok('the page behind takes no keys and no clicks', await F(() => document.getElementById('app').inert))
    await tiles(page).first().waitFor(); const one = Date.now() - t; await all(page); const made = Date.now() - t; await drawnAll(page); console.log(`  the first town after ${one} ms, twelve after ${made} ms, every picture after ${Date.now() - t} ms, the page stood still for at most ${Math.round(await F(() => __gap))} ms`)
    ok('the page answers while towns are made and drawn', (await F(() => __gap)) < 400, await F(() => __gap)); ok('the generator is loaded when the window opens', (await F(() => __workers.alive)) === 1 && loads.length === 1, loads)
    const flat = await page.locator('.new-box canvas').evaluateAll((l) => l.filter((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 404) seen.add(d[i] + d[i + 1] * 256 + d[i + 2] * 65536); return seen.size < 20 }).length); ok('every choice and every town has a picture', flat === 0 && (await page.locator('.pick canvas').count()) === 21, flat)
    ok('every group has a Surprise me, and it is chosen at first', (await page.locator('.pick input:checked').evaluateAll((l) => l.map((e) => e.value).join())) === 'surprise,surprise,surprise,surprise,surprise' && (await page.locator('#farmAny').isChecked()))
    await page.screenshot({ path: `${SHOTS}/town-new.png` })
    // Escape stops everything, the keyboard goes home, and the same towns are there when the window opens again
    const was = await names(page); await page.click('#madeMore'); await page.waitForTimeout(60); await page.keyboard.press('Escape'); ok('Escape closes the window and gives the keyboard back', (await page.locator('#modalRoot').isHidden()) && (await focus(page)) === 'btnFile' && !(await F(() => document.getElementById('app').inert)))
    const asked = await F(() => __workers.asked); ok('the worker is ended with the window', (await F(() => __workers.alive)) === 0); await page.waitForTimeout(700); ok('and no more towns are asked for', (await F(() => __workers.asked)) === asked); ok('looking at towns keeps nothing and changes nothing', (await records(page)).length === 0 && (await townName(page)) === 'Larkweir')
    await open(page); await page.waitForTimeout(100); ok('the same towns are there at once when the window opens again', JSON.stringify((await names(page)).slice(0, 12)) === JSON.stringify(was)); await all(page, 24); ok('Show 12 more adds to them', JSON.stringify((await names(page)).slice(0, 12)) === JSON.stringify(was))
    ok('the towns differ', new Set(await about(page)).size > 6)
    // a click, while towns are still being drawn
    await F(() => { window.__gap = 0 }); const name = (await names(page))[2], at = await F(() => { const t = performance.now(); document.querySelectorAll('button.newtown')[2].click(); return new Promise((done) => { const see = () => FiveFootTown.store.doc.name !== 'Larkweir' ? done(performance.now() - t) : setTimeout(see, 0); see() }) }); await F(() => FiveFootTown.town.settled()); console.log(`  a click opened a town after ${Math.round(at)} ms, and the page stood still for at most ${Math.round(await F(() => __gap))} ms`)
    ok('a click on a town opens it at once', (await townName(page)) === name && at < 600, at); ok('and the window is gone, with its worker', (await page.locator('#modalRoot').isHidden()) && (await F(() => __workers.alive)) === 0); await kept(page); ok('the town is kept at once, as one that nobody edited', JSON.stringify((await records(page)).map((r) => [r.name, r.untouched])) === JSON.stringify([[name, true]]))
    const file = await F(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc)); ok('its file has the parts of every town file, and nothing of a word or of choices', JSON.stringify(Object.keys(JSON.parse(file))) === (await F(() => JSON.stringify(Object.keys(JSON.parse(FiveFootTown.T.saveTown(FiveFootTown.T.newTown({ name: 'x', size: [900, 620] }))))))) && !/surprise|chance [0-9a-z]{6}/.test(file)); await page.screenshot({ path: `${SHOTS}/town-new-opened.png` })
    // the start panel's "Show me the inn" and the way inside work in a made town as in the sample, also in a hamlet (not every hamlet has an inn)
    for (const size of ['hamlet', 'town']) { await open(page); await pick(page, 'size', size); await calm(page); for (let i = 0; i < 12; i++) { if (i) await open(page); const was = await F(() => FiveFootTown.keeper.openId); await tiles(page).nth(i).click(); await page.waitForFunction((w) => FiveFootTown.keeper.openId !== w, was); if (await F(() => FiveFootTown.store.doc.buildings.some((q) => q.kind === 'inn'))) break } await tool('v'); await page.keyboard.press('Escape'); await page.click('#showInn'); const q = await selItem(); ok('the inn of a made ' + size + ' is shown', q?.kind === 'inn' && await until(() => page.locator('#btnInside').isVisible()), q) }
    await fileMenu(page, 'Your towns'); await page.locator('.town-open', { hasText: name }).last().click(); await page.waitForFunction((n) => FiveFootTown.store.doc.name === n, name)
    await page.reload(); await ready(page); ok('after a reload it is there exactly as it was', (await F(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc))) === file); await rename(page, 'My town'); await kept(page); ok('a new name makes it a town that somebody edited', (await records(page)).filter((r) => !r.untouched).map((r) => r.name).join() === 'My town')
    await ctx.close()
  }
  { // ---- words, choices and the farmland slider
    const ctx = await fresh(), page = await tab(ctx), { F } = hands(page); await open(page); await page.fill('#newWord', 'bramble'); await calm(page); const first = await names(page); const asked = await F(() => __workers.asked)
    await page.fill('#newWord', ' Bramble'); await page.waitForTimeout(700); ok('the same word, typed another way, gives the same towns, and nothing is made again', JSON.stringify(await names(page)) === JSON.stringify(first) && (await F(() => __workers.asked)) - asked <= 12)
    await page.fill('#newWord', 'thimble'); await calm(page); ok('another word gives other towns', JSON.stringify(await names(page)) !== JSON.stringify(first))
    const next = await tab(ctx); await open(next); await next.fill('#newWord', 'BRAMBLE'); await calm(next); ok('the word gives the same towns in another tab', JSON.stringify(await names(next)) === JSON.stringify(first)); await next.close()
    for (const [what, id] of [['size', 'village'], ['reason', 'harbour'], ['water', 'coast'], ['walls', 'walls'], ['layout', 'planned']]) await pick(page, what, id); await calm(page)
    ok('every town has what was chosen', (await about(page)).length === 12 && (await about(page)).every((a) => a === 'Village, a harbour, coast, walls'), (await about(page))[0]); await page.screenshot({ path: `${SHOTS}/town-new-chosen.png` })
    ok('there is no word about water while the choices fit', await page.locator('.wishes .hint', { hasText: 'needs water' }).isHidden()); await pick(page, 'water', 'dry'); await calm(page); ok('a harbour on dry land gets water, and the window says so', (await page.locator('.wishes .hint', { hasText: 'needs water' }).isVisible()) && (await about(page)).every((a) => /harbour, (river|coast|pond),/.test(a)))
    // the slider: the same towns, with other fields
    await pick(page, 'reason', 'market'); await calm(page); const slide = async (v) => { await page.locator('#farm').fill(String(v)); await calm(page) }, plain = await names(page)
    await slide(0); ok('moving the farmland slider takes Surprise me off', !(await page.locator('#farmAny').isChecked()) && (await page.locator('.wishes output').innerText()) === 'Almost none'); const little = await names(page); await slide(100); ok('the slider leaves the towns the same', JSON.stringify(await names(page)) === JSON.stringify(little) && JSON.stringify(little) === JSON.stringify(plain), await names(page))
    await tiles(page).first().click(); await page.waitForFunction(() => FiveFootTown.store.doc.name !== 'Larkweir'); const much = await F(() => { const d = FiveFootTown.store.doc; return [d.fields.length, JSON.stringify(d.buildings.slice(0, 20).map((b) => [b.kind, b.x, b.y]))] })
    await open(page); ok('the window comes back with the word and the choices', (await page.inputValue('#newWord')) === 'thimble' && (await page.locator('.pick input:checked').evaluateAll((l) => l.map((e) => e.value).join())) === 'village,market,dry,walls,planned'); await slide(0); await tiles(page).first().click(); await page.waitForFunction((n) => FiveFootTown.store.doc.fields.length < n, much[0]); ok('and more farmland is more fields round the same houses', (await F(() => JSON.stringify(FiveFootTown.store.doc.buildings.slice(0, 20).map((b) => [b.kind, b.x, b.y])))) === much[1])
    await ctx.close()
  }
  { // ---- with the keyboard only
    const ctx = await fresh(), page = await tab(ctx), { F } = hands(page), key = (k) => page.keyboard.press(k); await page.focus('#btnFile'); await key('Enter'); await key('Enter'); await page.waitForSelector('.new-box'); await all(page)
    await key('ArrowRight'); ok('an arrow key goes to the next choice', (await page.locator('.pick input:checked').first().inputValue()) === 'hamlet'); ok('and the choice shows where the keyboard is', await F(() => getComputedStyle(document.activeElement.closest('.pick')).outlineStyle !== 'none')); await page.screenshot({ path: `${SHOTS}/town-new-keys.png` }); await calm(page); ok('and the towns follow', (await about(page)).every((a) => a.startsWith('Hamlet,')))
    const way = []; for (let i = 0; i < 9; i++) { await key('Tab'); way.push(await focus(page)) } ok('Tab goes through the choices, the farmland, the word and then the towns', way.join() === 'new-reason,new-water,new-walls,new-layout,farm,farmAny,newWord,newtown,newtown', way)
    await page.focus('#newWord'); await page.keyboard.type('fern'); await key('Enter'); await calm(page); ok('letters in the word are not shortcuts', (await F(() => FiveFootTown.S.tool)) === 'select' && (await page.inputValue('#newWord')) === 'fern')
    await key('Tab'); await key('Tab'); const name = (await names(page))[1]; await key('Enter'); await page.waitForFunction((n) => FiveFootTown.store.doc.name === n, name); ok('Enter opens the town that has the keyboard', true); await kept(page)
    await open(page); await page.focus('#newEmpty'); await key('Enter'); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); ok('the empty town is one clear choice, as before', (await F(() => { const d = FiveFootTown.store.doc; return d.buildings.length + d.roads.length + d.waters.length })) === 0 && /blank canvas/.test(await page.locator('#toast').innerText())); ok('and it is not kept before its first change', (await records(page)).length === 1)
    await ctx.close()
  }
  { // ---- nothing that is open is lost, and the newest ten that nobody edited stay, in two tabs
    const ctx = await fresh(), one = await tab(ctx)
    await rename(one, 'Drawn by hand'); const asked = []; one.on('dialog', (d) => { asked.push(d.type()); void d.dismiss() }); await open(one); await one.fill('#newWord', 'one'); await calm(one); await one.keyboard.press('Escape')
    const first = await take(one, 0), id = await one.evaluate(() => FiveFootTown.keeper.openId); ok('the town that was open is kept, and nothing was asked', (await records(one)).some((r) => r.name === 'Drawn by hand' && !r.untouched) && !asked.length && (await one.locator('#modalRoot').isHidden()))
    const two = await tab(ctx); await open(two); await two.fill('#newWord', 'two'); await calm(two); await two.keyboard.press('Escape'); const edited = await take(two, 0); await rename(two, 'Taken up'); await kept(two); void edited
    for (let i = 1; i < 12; i++) await take(two, i)
    await two.waitForFunction(async () => (await FiveFootTown.keeper.list()).filter((t) => t.untouched).length <= 11); let now = await records(two); ok('of the towns that nobody edited the newest ten stay, and the one that the other tab has open', now.filter((r) => r.untouched).length === 11 && now.some((r) => r.id === id), now); ok('an edited town is never removed', now.some((r) => r.name === 'Taken up' && !r.untouched) && now.some((r) => r.name === 'Drawn by hand'))
    await one.bringToFront(); await rename(one, first + ' again'); await kept(one); now = await records(one); ok('the other tab goes on with its town, and there is one of it', now.filter((r) => r.id === id && !r.untouched && r.name === first + ' again').length === 1 && !now.some((r) => r.name === first && !r.untouched) && (await one.locator('#toast').isHidden()))
    await fileMenu(one, 'Your towns'); await one.waitForSelector('.town'); ok('the list says which towns were never changed', (await one.locator('.town small', { hasText: 'Not changed yet, made' }).count()) === 10); await tidy(one, 'the list with made towns'); await one.screenshot({ path: `${SHOTS}/town-new-list.png` })
    await ctx.close()
  }
  { // ---- a browser that keeps nothing, and a generator that does not load
    const ctx = await fresh({ blocked: true }), page = await tab(ctx); await open(page); await tiles(page).nth(1).waitFor(); await tiles(page).first().click(); await page.waitForSelector('#keptWhy'); ok('a town that cannot be kept says so', /does not let the page keep/.test(await page.locator('#toast').innerText()))
    const name = await townName(page); await open(page); await tiles(page).nth(1).click(); await page.waitForSelector('#leaveSave'); ok('and the only copy of it is not given up without a word', (await townName(page)) === name); await page.click('#leaveAnyway'); await page.waitForFunction((n) => FiveFootTown.store.doc.name !== n, name); await ctx.close()
    const off = await fresh(), p = await tab(off), told = errors.length; await off.route(/town-maker/, (r) => r.abort()); await open(p); await p.waitForFunction(() => /could not be made/.test(document.getElementById('madeState').textContent)); ok('a generator that does not load is told in plain words, and the empty town is still there', (await p.locator('#newEmpty').isEnabled()) && (await tiles(p).count()) === 0 && (await p.locator('.newtown.wait').count()) === 0); await tidy(p, 'the word about a generator that does not load')
    await off.unroute(/town-maker/); await p.click('#madeMore'); await all(p); ok('and it can be asked again', (await tiles(p).count()) === 12); errors.length = told; await off.close()
  }
}

/** What a second tester found on 2026-12-23. Each piece failed on the page before it was repaired. */
async function found() {
  const file = (page) => page.evaluate(() => FiveFootTown.T.saveTown(FiveFootTown.store.doc)), undo = (page) => page.evaluate(() => FiveFootTown.store.canUndo), id = (page) => page.evaluate(() => FiveFootTown.keeper.openId)
  const middle = async (thing) => { const r = await thing.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }, list = async (page) => { await fileMenu(page, 'Your towns'); await page.waitForSelector('.town') }
  /** Two clicks on one spot, as quick as a hand makes them. */
  const twice = async (page, [x, y]) => { await page.mouse.move(x, y); for (const clickCount of [1, 2]) { await page.mouse.down({ clickCount }); await page.waitForTimeout(30); await page.mouse.up({ clickCount }); if (clickCount === 1) await page.waitForTimeout(90) } }
  const word = async (page, text) => { await open(page); await page.fill('#newWord', text); await calm(page) }
  /** What has the keyboard: the place of a town in the window, or else a name. */
  const at = (page) => page.evaluate(() => { const a = document.activeElement, i = [...document.querySelectorAll('button.newtown')].indexOf(a); return i < 0 ? a.id || a.name || a.tagName : i })

  await part('a double click in the New town window', async (ctx, page) => {
    const { tool, click } = hands(page); await word(page, 'fern'); await page.keyboard.press('Escape')
    for (const [i, key] of ['3', 'o', 'x', 'v', '3', 'x'].entries()) {
      await tool(key); await open(page); const was = await id(page), spot = await middle(tiles(page).nth(i)); await twice(page, spot); await page.waitForFunction((w) => FiveFootTown.keeper.openId !== w, was); await page.waitForTimeout(300); await kept(page)
      const now = await id(page); ok(`a double click on a town opens it and changes nothing, with the tool ${key}`, !(await undo(page)) && (await records(page)).find((r) => r.id === now).untouched, await undo(page))
    }
    // the page does not hold back a click that is meant: at once in another place, or a moment later in the same one
    await tool('v'); await page.keyboard.press('Escape'); await tool('3'); await open(page); const spot = await middle(tiles(page).nth(8)); const was = await id(page); await page.mouse.click(...spot); await page.waitForFunction((w) => FiveFootTown.keeper.openId !== w, was)
    const houses = () => page.evaluate(() => FiveFootTown.store.doc.buildings.length), free = await page.evaluate(() => { const { T, store } = FiveFootTown, scene = T.buildScene(store.doc), [w, h] = store.doc.size; for (let x = 60; x < w; x += 20) for (let y = 60; y < h; y += 20) if (!T.hitAt(scene, x, y, 30, .5)) return [x, y] })
    const had = await houses(); await click(...free); ok('a click in another place counts at once', (await houses()) === had + 1, [had, await houses(), free])
  })
  await part('a double click in the list and in a menu', async (ctx, page) => {
    const { tool } = hands(page); await rename(page, 'My own town'); await kept(page); const mine = await file(page)
    for (const key of ['3', 'x', 'o', 'v']) {
      await fileMenu(page, 'Open the sample'); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Larkweir'); await tool(key); await list(page); await twice(page, await middle(page.locator('.town-open', { hasText: 'My own town' }).first().locator('canvas'))); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'My own town'); await page.waitForTimeout(400)
      ok(`a double click in the list opens a town and changes nothing, with the tool ${key}`, (await file(page)) === mine && !(await undo(page)), await undo(page)); if (await undo(page)) { await page.keyboard.press('Control+z'); await kept(page) }
    }
    await tool('3'); await page.click('#btnFile'); await twice(page, await middle(page.locator('.menu button', { hasText: 'Open the sample' }))); await page.waitForTimeout(400); ok('a double click in the menu changes nothing on the map under it', (await townName(page)) === 'Larkweir' && !(await undo(page)), await undo(page))
    await list(page); await page.locator('.town-open', { hasText: 'My own town' }).first().click(); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'My own town'); await tool('3'); await open(page); await twice(page, await middle(page.locator('#newEmpty'))); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'New town'); await page.waitForTimeout(300); ok('a double click on the empty town leaves it empty', !(await undo(page)), await undo(page))
  })
  await part('a road half drawn when another town is opened', async (ctx, page) => {
    const { tool, click, F } = hands(page), roads = (which) => F(async (which) => (await FiveFootTown.keeper.look(which)).roads.length, which), lay = async () => { await tool('1'); for (const x of [200, 420, 640, 860]) await click(x, 300 + x % 3 * 60) }
    await emptyTown(page); await rename(page, 'Mine'); await kept(page); const mine = await id(page); let had = 0
    const back = async () => { await list(page); await page.locator('.town-open', { hasText: 'Mine' }).click(); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Mine') }
    for (const [name, go] of [['a generated town', async () => { await open(page); await tiles(page).first().click() }], ['the sample', () => fileMenu(page, 'Open the sample')], ['an empty town', () => emptyTown(page)]]) {
      await lay(); ok('four points are laid', (await F(() => FiveFootTown.S.stroke?.points.length)) === 4); await go(); await page.waitForFunction(() => FiveFootTown.store.doc.name !== 'Mine'); await page.waitForTimeout(200); const now = await roads(mine); ok('a road half drawn is finished and kept when somebody opens ' + name, now === had + 1, [had, now]); had = now; await back()
    }
    await tool('1'); await lay(); await open(page); await page.keyboard.press('Escape'); ok('a look into the New town window leaves the road as it is', (await F(() => FiveFootTown.S.stroke?.points.length)) === 4); await page.keyboard.press('Escape'); ok('and Escape still takes it away', !(await F(() => !!FiveFootTown.S.stroke)) && (await roads(mine)) === had)
    // a road that is begun while the page waits for the browser to keep the town
    await F(() => __set({ db: 'slow' })); await rename(page, 'Mine too'); await fileMenu(page, 'Open the sample'); await lay(); await F(() => __set({ db: '' })); await page.waitForFunction(() => FiveFootTown.store.doc.name === 'Larkweir'); await page.waitForTimeout(200); ok('and a road that was begun while the page was waiting is kept too', (await roads(mine)) === had + 1, [had, await roads(mine)])
  })
  await part('Show 12 more before the pictures are there', async (ctx, page) => {
    await open(page); await all(page); const blank = await page.locator(MADE + ' canvas').evaluateAll((l) => l.filter((c) => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0).length); await page.click('#madeMore'); ok('some pictures were still to come', blank > 0, blank); await all(page, 24)
    // the pictures come in turn, so with the thirteenth the first twelve must be there. (WebKit takes more than a minute for all 24.)
    const drawn = () => page.locator(MADE + ' canvas').evaluateAll((l) => l.map((c) => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] ? 1 : 0).join('')); await until(async () => (await drawn())[12] === '1', 60000); ok('every town gets its picture, also when more were asked for meanwhile', /^1{13}/.test(await drawn()), await drawn())
  })
  await part('a generator that was not there', async (ctx, page) => {
    const told = errors.length, trouble = () => page.waitForFunction(() => /could not be made/.test(document.getElementById('madeState').textContent)); await ctx.route(/town-maker/, (r) => r.abort()); await open(page); await trouble(); await page.keyboard.press('Escape'); await ctx.unroute(/town-maker/); await open(page)
    ok('the window makes its towns when it is opened again', await page.waitForFunction(() => document.querySelectorAll('button.newtown').length === 12, null, { timeout: 30000 }).then(() => true, () => false), await page.locator('#madeState').innerText())
    // it goes missing in the middle of the second twelve
    await word(page.keyboard.press('Escape') && page, 'fern'); const first = await names(page); await page.keyboard.press('Escape'); await ctx.route(/town-maker/, (r) => r.abort()); await open(page); await page.click('#madeMore'); await trouble(); ok('the towns that were there stay', JSON.stringify(await names(page)) === JSON.stringify(first)); await ctx.unroute(/town-maker/)
    await page.click('#madeMore'); await all(page, 24); ok('and Try again brings the ones that were missing', JSON.stringify((await names(page)).slice(0, 12)) === JSON.stringify(first)); errors.length = told
  })
  /** Puts towns that nobody edited into the browser, as if somebody had looked through them just now. */
  const looked = (page, from, n) => page.evaluate(async ([from, n]) => { const { T, platform } = FiveFootTown, doc = T.saveTown(T.newTown({ name: 'Seen', size: [900, 620] })), now = Date.now(); for (let i = from; i < from + n; i++) await platform.towns.put({ id: 'seen-' + i, name: 'Seen ' + i, changedAt: now + i - from, untouched: true, doc, pictures: [] }, null, {}); await new Promise((r) => setTimeout(r, n + 5)) }, [from, n])
  const has = async (page, which) => (await records(page)).some((r) => r.id === which), gone = (page, which) => until(async () => !(await has(page, which)), 4000)
  await part('the ten that stay are the ones that were open last', async (ctx, page) => {
    await word(page, 'fern'); await page.keyboard.press('Escape'); await take(page, 0); const first = await id(page); await take(page, 1); const second = await id(page); await looked(page, 0, 8)
    await take(page, 0); await take(page, 2); ok('a town that was opened again in the window stays, and the next one goes', (await gone(page, second)) && (await has(page, first)), (await records(page)).map((r) => r.name))
    await list(page); await page.locator('[data-town="seen-0"] .town-open').click(); await page.waitForFunction(() => FiveFootTown.keeper.openId === 'seen-0'); await kept(page); await take(page, 3); ok('and so does one that was opened again from the list', (await gone(page, 'seen-1')) && (await has(page, 'seen-0')) && (await records(page)).length === 10, (await records(page)).map((r) => r.name))
    await list(page); const says = (await page.locator('.modal > p').innerText()).replace(/\u00a0/g, ' '); ok('the list says which ones stay', /the 10 it made for you that you opened last/.test(says), says); await tidy(page, 'the list with its new words')
  })
  await part('a page that is being loaded again', async (ctx, one) => {
    await word(one, 'fern'); await one.keyboard.press('Escape'); const name = await take(one, 0), mine = await id(one), two = await tab(ctx); ok('the other tab begins with the same town', (await id(two)) === mine); await word(two, 'thimble'); await two.keyboard.press('Escape'); await looked(two, 0, 10)
    // its script takes long to come, and meanwhile the other tab opens one more town
    let goOn; const gate = new Promise((go) => { goOn = go }); await one.route(/assets\/town-(?!maker)/, async (r) => { await gate; await r.continue() }); await one.reload({ waitUntil: 'commit' }); await one.waitForTimeout(300)
    await take(two, 0); ok('the oldest town goes', await gone(two, 'seen-0')); ok('the town of the page that is loading stays', await has(two, mine)); goOn(); await ready(one); ok('and it is there when the page is', (await townName(one)) === name, await townName(one)); await one.unroute(/assets\/town-/)
    // from then on it is a town like the others, and goes when ten more were opened. A closed tab may come back too, so its town waits for a day
    await take(one, 1); const last = await id(one); await one.close(); await looked(two, 10, 10); await take(two, 1); ok('it is let go when that page has opened another town', await gone(two, mine)); ok('the town of a tab that was closed stays for now', await has(two, last))
    // (a browser that is busy lets go of the lock of a closed tab only after some seconds)
    await until(() => two.evaluate(async (w) => !(await navigator.locks.query()).held.some((l) => l.name.endsWith(w)), last), 20000)
    await two.evaluate((w) => { const key = Object.keys(localStorage).find((k) => k.startsWith('fivefootstep.town.open.left.') && k.endsWith('.' + w)); if (key) localStorage.setItem(key, String(Date.now() - 25 * 3600 * 1000)) }, last); await take(two, 2); ok('and goes after a day', await gone(two, last)); ok('and no word about it is left', await two.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('fivefootstep.town.open.left.'))))
  })
  await part('two words within a moment', async (ctx, page) => {
    await word(page, 'fern'); await page.click('#madeMore'); await all(page, 24); const right = await names(page), next = await tab(ctx); await word(next, 'fern')
    // one letter more, a click, and the letter is gone again, all of it before the window has followed
    await next.evaluate(() => { const w = document.getElementById('newWord'), type = (v) => { w.value = v; w.dispatchEvent(new Event('input')) }; type('ferns'); document.getElementById('madeMore').click(); type('fern') }); await next.waitForTimeout(600); if ((await tiles(next).count()) <= 12 && !(await next.evaluate(() => document.getElementById('madeMore').dataset.busy))) await next.click('#madeMore'); await all(next, 24)
    const got = await names(next); ok('one grid holds the towns of one word', JSON.stringify(got) === JSON.stringify(right), got.map((n, i) => n === right[i] ? 1 : 0).join(''))
  })
  await part('the place of the keyboard', async (ctx, page) => {
    const key = (k) => page.keyboard.press(k); await open(page); await all(page); await page.focus('#newWord'); await page.keyboard.type('fern', { delay: 30 }); await key('Tab'); await page.waitForTimeout(60); await key('Enter'); await page.waitForTimeout(100); ok('Enter right after a new word opens no town of the old one', (await page.locator('.new-box').count()) === 1 && (await townName(page)) === 'Larkweir', await townName(page))
    if (!(await page.locator('.new-box').count())) { await open(page); await page.focus('#newWord'); await page.keyboard.type('s', { delay: 30 }); await key('Tab') }
    await calm(page); ok('the first of the new towns has the keyboard', (await at(page)) === 0, await at(page))
    await page.focus('#madeMore'); await key('Enter'); await all(page, 24); ok('after Show 12 more the first of those has it', (await at(page)) === 12, await at(page))
    ok('and it can be seen', await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), g = document.getElementById('made').getBoundingClientRect(); return [r.top - g.top, g.bottom - r.bottom] }).then((room) => room.every((n) => n > -2) || (console.log('  room above and below: ' + room), false))); await page.screenshot({ path: `${SHOTS}/town-new-more-by-keys.png` })
    // with the mouse the towns stay where they are
    await page.keyboard.press('Escape'); await word(page, 'plover'); const top = () => page.evaluate(() => document.getElementById('made').scrollTop); await page.evaluate(() => { document.getElementById('made').scrollTop = 1e6 }); const was = await top(); await page.mouse.click(...await middle(page.locator('#madeMore'))); await all(page, 24); ok('with the mouse the grid stays where it is', (await top()) === was, [was, await top()])
    // Tab while the towns of a word are still being made
    await page.focus('#newWord'); await page.keyboard.type('s'); await page.waitForTimeout(430); await key('Tab'); await all(page); ok('Tab goes to the towns also while they are being made', (await at(page)) === 0, await at(page))
    { const told = errors.length; await key('Escape'); await ctx.route(/town-maker/, (r) => r.abort()); await open(page); await page.focus('#newWord'); await page.keyboard.type('t'); await key('Tab'); await page.waitForFunction(() => /could not be made/.test(document.getElementById('madeState').textContent)); ok('and to Try again when none could be made', (await at(page)) === 'madeMore', await at(page)); errors.length = told }
  })
}

/** Goes through the page with everything open that can be, and looks for a last line of one word. */
async function words(size) {
  const ctx = await context(undefined, size), page = await tab(ctx), { F, sketch, choose, tool, settle, shot } = hands(page), at = size.join('x')
  await page.addScriptTag({ content: findRunts.toString() }); let looks = 0
  const look = async (name) => { looks++; await page.waitForTimeout(60); for (const r of await F((s) => findRunts(s), COPY)) ok(`${at}, ${name}: no leftover word`, false, r)
    const old = await F(() => document.body.innerText.match(/prototype|not live|round 2b|Larkvale|what is real/i)?.[0]); if (old) ok(`${at}, ${name}: no words of the prototype`, false, old)
    const cut = await F(() => [...document.querySelectorAll('#topbar button, #topbar span, #stKept')].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).map((e) => e.id || e.textContent)); if (cut.length) ok(`${at}, ${name}: the bars fit the window`, false, cut) }
  const pickIn = async (list, id) => { await page.click('[data-tool="places"]'); await F(([list, id]) => { const S = FiveFootTown.S; S.sel = [{ list, id }]; S.details = false }, [list, id]); await page.click('[data-tool="select"]') }
  const esc = () => page.keyboard.press('Escape')
  ok(at + ': the search for leftover words finds one that is there', await F(() => { const p = document.createElement('p'); p.style.cssText = 'position:fixed;top:0;width:60px;text-wrap:wrap'; p.textContent = 'one two three four fivefivefive'; document.body.append(p); const n = findRunts('p').filter((r) => r.last === 'fivefivefive').length; p.remove(); return n === 1 }))
  if (process.env.TOWN_WIDE) await page.addStyleTag({ content: '* { text-wrap: wrap !important; letter-spacing: .35px !important }' })
  await settle(); await look('first'); await shot('first-' + at)
  ok(at + ': every tool of the rail is on the screen', await F(() => { const r = document.querySelector('#rail [data-tool="erase"]').getBoundingClientRect(); return r.bottom <= document.getElementById('rail').getBoundingClientRect().bottom }))
  for (const k of ['1', '2', '3', '4', '5', 'o', 'i', 't', 'x']) { await tool(k); await look('tool ' + k) }
  await tool('2'); await page.click('[data-value="erase"]'); await look('take water away'); await page.click('[data-value="add"]')
  await tool('4'); for (const s of ['rect', 'poly', 'circle', 'free']) { await page.click(`.choice[data-value="${s}"]`); await look('woods ' + s) }
  await tool('5'); for (const s of ['poly', 'circle', 'free', 'rect']) { await page.click(`.choice[data-value="${s}"]`); await look('field ' + s) }
  await tool('o'); await page.click('[data-do="open-all"]'); await look('all objects'); await page.click('#allOnMap'); await look('all on this map')
  // a picked card has heavier letters, so each one is looked at while it is picked
  for (const id of await F(() => Object.keys(FiveFootTown.T.OBJECTS))) { await page.locator(`#objResults .card[data-kind="${id}"]`).last().click(); for (const r of await F((s) => findRunts(s), COPY)) ok(`${at}, picked ${id}: no leftover word`, false, r) }
  for (const word of ['zzzz qqqq', 'a', 'barn', 'hedge', 'bridge', 'field', 'house', 'water', 'wood', 'road', 'shop', 'fence', 'wall', 'garden']) { await page.fill('#objSearch', word); await look('search ' + word) }
  await page.fill('#objSearch', ''); await page.click('[data-tool="places"]'); await look('places'); await page.click('[data-value="pictures"]'); await look('places as pictures'); await page.locator('#placeKind').selectOption('Lane'); await look('only the lanes'); await page.locator('#placeKind').selectOption(''); await page.click('[data-value="list"]'); await page.click('[data-do="close-all"]'); await look('places, closed'); await page.click('[data-do="open-all"]'); await page.fill('#placeSearch', 'nothing like this'); await look('no such place'); await page.fill('#placeSearch', ''); await page.click('[data-tool="setting"]'); await look('setting')
  // the line under the roofs says something else for every roof, and more in Ink and wash and in a city
  for (const setting of ['town', 'city']) for (const style of ['ink', 'painted']) { await F(([setting, style]) => FiveFootTown.store.edit('x', (e) => { e.set('setting', setting); e.set('style', style) }), [setting, style]); await tool('3'); for (const roof of ['tile', 'slate', 'shingle', 'thatch', '']) { await page.click(`[aria-label="Roof"] [data-value="${roof}"]`); await look(`roof ${roof || 'as usual'}, ${style}, ${setting}`) } }
  await F(() => FiveFootTown.store.edit('x', (e) => { e.set('setting', 'town'); e.set('style', 'painted') }))
  for (const setting of ['village', 'city', 'town']) { await F((s) => FiveFootTown.store.edit('x', (e) => e.set('setting', s)), setting); await tool('o'); await look('objects, ' + setting) }
  const some = await F(() => { const d = FiveFootTown.store.doc, first = new Map(); for (const l of ['buildings', 'objects', 'roads', 'waters', 'fields', 'woods', 'walls']) for (const o of d[l]) { const k = l + (l === 'buildings' ? o.kind : l === 'fields' ? o.shape.type : ''); if (!first.has(k)) first.set(k, [l, o.id]) } return [...first.values()] })
  for (const [list, id] of some) { await pickIn(list, id); await look('card ' + id); await page.locator('#card .more').click(); await look('details ' + id) }
  await page.locator('#card').getByRole('button', { name: 'Lock', exact: true }).click(); await look('locked'); await page.keyboard.press('Control+z')
  { await tool('v'); await F(() => FiveFootTown.town.fit()); const shape = await F(() => FiveFootTown.store.doc.buildings.length); for (const key of ['3', 'o']) { await tool(key); const b = await page.locator('#map').boundingBox(); await page.mouse.click(b.x + b.width * .93, b.y + b.height * (key === '3' ? .42 : .55)); await page.waitForTimeout(60) } ok(at + ': a click places a thing at this size', (await F(() => FiveFootTown.store.doc.buildings.length)) === shape + 1); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z') }
  await tool('v'); await page.keyboard.press('Control+a'); await look('everything selected'); await esc(); await esc()
  await tool('i'); await choose('#addPicture', [await sketch('the-old-survey-of-the-mill-yard', 400, 300), await sketch('b', 300, 300)]); await page.waitForFunction(() => FiveFootTown.store.doc.traces.length === 2); await look('two pictures'); await page.click('#trueSize'); await look('true size'); await esc(); await page.locator('.trace.on [data-do="lock"]').click(); await look('locked picture')
  await choose('#addPicture', [await sketch('a-very-long-strip-of-a-picture-scan', 3000, 2)]); await page.waitForFunction(() => /long and thin/.test(document.getElementById('toast').textContent)); await look('a strip')
  await page.click('#btnStyle'); await look('styles'); await esc(); await page.click('#btnFile'); await look('file menu'); if (size[0] < 1000) await shot('file-menu-' + at); await esc(); await page.keyboard.press('?'); await look('keys'); await esc()
  await fileMenu(page, 'Your towns'); await page.waitForSelector('.town'); await look('your towns'); await esc()
  // the New town window: every sentence that can stand in it, and nothing cut off
  await fileMenu(page, 'New town'); await look('new town, at first'); const inside = () => F(() => { const box = document.querySelector('.new-box').getBoundingClientRect(), out = []
    for (const e of document.querySelectorAll('.new-box h1, .new-box p, .new-box label, .new-box span, .new-box legend, .new-box output, .new-box small, .new-box strong, .new-box button, .new-box input, .new-box .newbody')) { if (!e.getClientRects().length) continue; const r = e.getBoundingClientRect(); if (r.left < box.left || r.right > box.right || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(e.textContent.slice(0, 40) || e.id) }
    const foot = document.querySelector('.new-box .foot').getBoundingClientRect(); if (box.top < 0 || box.bottom > innerHeight || foot.bottom > box.bottom) out.push('the window itself'); return out })
  for (const word of ['', 'bramble', 'a word']) { await page.fill('#newWord', word); await page.waitForTimeout(450); await page.waitForFunction(() => document.querySelectorAll('button.newtown').length === 12 && /Click/.test(document.getElementById('madeState').textContent), null, { timeout: 60000 }); await look('new town, ' + (word || 'by chance')); const cut = await inside(); if (cut.length) ok(at + ', new town: nothing is cut off', false, cut) }
  for (const v of [0, 20, 50, 80, 100]) { await page.locator('#farm').fill(String(v)); await look('farmland ' + v) }
  for (const [what, id] of [['reason', 'harbour'], ['water', 'dry']]) { await page.locator(`input[name="new-${what}"][value="${id}"]`).check({ force: true }) } await look('a harbour on dry land'); { const cut = await inside(); ok(at + ', new town: nothing is cut off', !cut.length, cut) }
  await page.waitForFunction(() => document.querySelectorAll('button.newtown').length === 12 && [...document.querySelectorAll('.new-box canvas')].every((c) => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255), null, { timeout: 60000, polling: 100 }); await shot('new-' + at)
  await page.click('#newEmpty'); await look('blank'); await tool('o'); await look('objects, blank'); await page.click('[data-tool="places"]'); await look('places, blank'); await tool('i'); await look('trace, blank'); await tool('v'); await look('select, blank'); await rename(page, 'A town with a rather long name'); await kept(page); await look('a long name')
  await fileMenu(page, 'Your towns'); await page.waitForSelector('.town .btn'); await look('two towns'); await page.locator('.town .btn').first().click(); await look('remove?'); await esc()
  await F(async () => { const put = (id, doc) => FiveFootTown.platform.towns.put({ id, name: 'A town with a rather long name', changedAt: 1e12, untouched: false, doc, pictures: [] }, null, {}); await put('copy_1', FiveFootTown.T.saveTown(FiveFootTown.store.doc)); await put('broken', '{') })
  await fileMenu(page, 'Your towns'); await page.waitForFunction(() => /cannot open it/.test(document.querySelector('.towns').textContent) && /second version/.test(document.querySelector('.towns').textContent)); await look('a second version, and a town that cannot be opened'); await shot('odd-cards-' + at); await esc()
  // every sentence that shows only when something is wrong
  await F(() => __set({ db: 'full', slot: true })); await rename(page, 'Full'); await page.waitForSelector('#keptWhy'); await look('full'); await page.click('#keptWhy'); await look('why it is not kept'); await esc(); await emptyTown(page); await page.waitForSelector('#leaveSave'); await look('leave this town?'); await page.click('#leaveAnyway')
  const other = await tab(await context({ blocked: true }, size)); await other.addScriptTag({ content: findRunts.toString() }); await rename(other, 'Shut'); await other.waitForSelector('#keptWhy'); for (const r of await other.evaluate((s) => findRunts(s), COPY)) ok(at + ', blocked: no leftover word', false, r); await fileMenu(other, 'Your towns'); await other.waitForTimeout(300); for (const r of await other.evaluate((s) => findRunts(s), COPY)) ok(at + ', blocked list: no leftover word', false, r); await other.context().close()
  ok(at + ': looked at the whole page', looks > 60, looks); await ctx.close()
}

;(async () => {
  browser = await E2E.launch(); fs.mkdirSync(SHOTS, { recursive: true })
  try {
    for (const [name, run] of [['tools', () => tools(SIZES[0])], ['keeping', keeping], ['mishaps', mishaps], ['battle', battle], ['joins', joins], ['panels', panels], ['making', making], ['found', found], ...SIZES.map((s) => ['words ' + s.join('x'), () => words(s)])]) {
      if (!ONLY.test(name)) continue
      const before = failed, t = Date.now()
      try { await run() } catch (e) { ok(name + ' ran to its end', false, e.message.split('\n').slice(0, 5).join(' ') + ' ' + (e.stack.match(/town-editor\.cjs:\d+/g) || []).slice(0, 3)) }
      console.log(`${failed === before ? 'PASS' : 'FAIL'}: ${name} (${Math.round((Date.now() - t) / 1000)} s)`)
    }
    ok('no error in the console', !errors.length, errors.slice(0, 5)); ok('no request to another address', !outside.length, outside.slice(0, 5))
  } finally { await browser.close() }
  console.log(`${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0
})().catch((e) => { console.error(e); process.exit(1) })
