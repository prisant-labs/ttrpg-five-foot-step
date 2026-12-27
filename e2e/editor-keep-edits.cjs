// No edit is lost: steady work is saved while it goes on, a page that is closed, reloaded or hidden saves first, a name or a note that is still being typed
// is saved and leaves the map on screen alone, work taken back with Undo or Escape stays back after a reload, and a browser whose storage is full opens the newest text and adds no copies at
// each visit. Two tabs with the same map do not lose the later work while the kept maps are full or blocked, nor the map on screen when another one replaces it, and a look at Home changes nothing. Then the mouse and the keyboard:
// a press on the map lands where the pointer is while a field is typed in, and Undo and Redo work by key in Walk. Real clicks and keys, the real localStorage (really filled to its limit) and the real IndexedDB.
// The rules about which maps are kept are in tests/earlier-maps.test.ts and e2e/editor-earlier-maps.cjs.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// KEEP_ONLY runs the checks whose name matches this pattern.
const fs = require('fs');
const E2E = require('./browser.cjs');
const DB = 'gridwalk-kept-maps', SLOT = 'gridwalk.autosave.v1', NOTE = 'gridwalk.autosave.kept.v1';

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

// Runs in the page before the editor's code, on every load: write down when the autosave was written, and with what.
function watchSlot(key) {
  window.__saves = [];
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { const r = set.call(this, k, v); if (k === key) window.__saves.push({ at: performance.now(), doc: v }); return r; };
}

// Runs in the page before the editor's code. Once window.__writes is set, only that many writes happen, to localStorage and to the kept maps, and every later
// one does nothing. That is what a page leaves behind when the browser stops it after a write.
function stopWrites() {
  window.__writes = null;
  const goes = (what) => { const w = window.__writes; if (!w) return true; if (w.left < 1) { w.stopped = true; return false; } w.left--; w.done.push(what); return true; };
  const set = Storage.prototype.setItem, saves = new WeakMap(); // one save of a map is one transaction, and the browser keeps all of it or nothing
  Storage.prototype.setItem = function (k, v) { if (goes(k.endsWith('.kept.v1') ? 'note' : k.endsWith('.autosave.v1') ? 'text' : k)) set.call(this, k, v); };
  for (const name of ['put', 'delete']) { const real = IDBObjectStore.prototype[name]; IDBObjectStore.prototype[name] = function (...a) { const tx = this.transaction; if (!saves.has(tx)) saves.set(tx, goes('store')); return saves.get(tx) ? real.apply(this, a) : undefined; }; }
}

(async () => {
  const browser = await E2E.launch();
  const errors = [], open = [];
  const started = Date.now();
  try {
    async function context() {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      open.push(ctx);
      await ctx.addInitScript(watchSlot, SLOT);
      return ctx;
    }
    async function tab(ctx, before) {
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on('console', (m) => { if (!E2E.ignoreConsole(m) && m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      if (before) await before(page);
      await E2E.openEditor(page);
      return page;
    }
    const ev = (page, fn, arg) => page.evaluate(fn, arg);
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    async function until(fn, ms = 6000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await pause(40); } }
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    async function create(page, name, setting = 'dungeon') {
      await page.click('.picker-settings .setting-card[data-setting="' + setting + '"]');
      await page.fill('#new-name', name); await page.fill('#new-seed', name);
      await page.click('#new-create');
      await page.waitForFunction((n) => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.name === n, name);
    }
    const now = (page) => ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
    const slot = (page) => ev(page, (k) => localStorage.getItem(k), SLOT);
    const goblins = (page) => ev(page, () => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'goblin').length);
    const undos = (page) => ev(page, () => Gridwalk.History.sizes().undo);
    const status = (page) => ev(page, () => document.getElementById('stSave').textContent);
    /** The screen place of a square of the map. */
    const at = (page, x, y) => ev(page, ([x, y]) => { const v = Gridwalk.Editor.state.view, b = document.getElementById('cv').getBoundingClientRect(); return [b.left + v.ox + (x + 0.5) * v.zoom, b.top + v.oy + (y + 0.5) * v.zoom]; }, [x, y]);
    /** Pick goblins in the Object tool and place n of them, one square apart, with ms between two clicks. */
    async function place(page, n, ms = 0, row = 12) {
      await ev(page, () => { Gridwalk.Editor.pickCatalog('goblin'); Gridwalk.UI.focusMap(); });
      for (let i = 0; i < n; i++) { const p = await at(page, 4 + (i % 22), row + Math.floor(i / 22)); await page.mouse.click(p[0], p[1]); if (ms) await pause(ms); }
    }
    /** Place one goblin and select it, so that its fields show. */
    async function selectGoblin(page) {
      await place(page, 1);
      await ev(page, () => { const o = Gridwalk.Editor.level().objects.filter((x) => x.typeId === 'goblin').at(-1); Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
      await page.waitForSelector('#prop-label');
    }
    /** Draw a room by dragging, away from the buttons on the map. */
    async function drawRoom(page, shift = 0) {
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('m');
      const a = await at(page, 6 + shift, 6), b = await at(page, 9 + shift, 9), was = await undos(page);
      await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up();
      await page.waitForFunction((n) => Gridwalk.History.sizes().undo > n, was);
    }
    const stored = (page) => ev(page, (name) => new Promise((resolve) => {
      const rq = indexedDB.open(name);
      rq.onupgradeneeded = () => rq.transaction.abort();
      rq.onerror = (e) => { e.preventDefault(); resolve([]); };
      rq.onsuccess = () => {
        const db = rq.result, tx = db.transaction(['info', 'docs']), out = [];
        tx.objectStore('info').getAll().onsuccess = (e) => { for (const i of e.target.result) tx.objectStore('docs').get(i.id).onsuccess = (d) => out.push({ ...i, doc: d.target.result }); };
        tx.oncomplete = () => { db.close(); resolve(out); };
      };
    }), DB);
    const recorded = (page) => until(async () => { const doc = await now(page); return (await stored(page)).some((m) => m.doc === doc); });
    const docsOf = async (page) => JSON.stringify((await stored(page)).map((m) => m.doc).sort());
    const brief = async (page) => (await stored(page)).map((m) => [m.id, m.name, m.rev, m.doc.length]);
    async function goOn(page) { await page.click('#modalRoot .picker-pair button:has-text("Continue")'); await closed(page); }
    /** Fill localStorage to its real limit, and then leave this many characters free. */
    const fill = (page, free) => ev(page, (free) => {
      const key = 'e2e.fill'; localStorage.removeItem(key);
      let text = ''; const take = (n) => { try { localStorage.setItem(key, text + 'x'.repeat(n)); text += 'x'.repeat(n); return true; } catch (e) { return false; } };
      for (let n = 1 << 22; n >= 1; n >>= 1) while (take(n)) { /* as much as fits */ }
      localStorage.setItem(key, text.slice(0, text.length - free));
      return text.length;
    }, free);
    /** Keep the kept maps busy from this tab until release(): a write that does not end holds up every read and write of the same database, in every tab. */
    const hog = (page) => ev(page, (name) => new Promise((ok) => { const rq = indexedDB.open(name); rq.onsuccess = () => { const db = rq.result, tx = db.transaction(['info', 'docs'], 'readwrite'), s = tx.objectStore('info'); tx.oncomplete = () => db.close(); const spin = () => { if (!window.__stop) s.count().onsuccess = spin; }; spin(); ok(); }; }), DB);
    const release = (page) => ev(page, () => { window.__stop = true; });
    async function cards(page) {
      await page.waitForFunction(() => document.querySelector('.kept-card') || document.querySelector('.modal.home.empty'));
      return ev(page, () => [...document.querySelectorAll('.kept-card')].map((c) => ({ text: c.innerText.replace(/\s+/g, ' '), on: c.classList.contains('on') })));
    }
    const home = async (page) => { await page.click('#btnFile'); await page.click('#btnHome'); return cards(page); };
    /** The page says that it is hidden, as when the DM goes to another tab. */
    const hide = (page) => ev(page, () => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; delete document.hidden; });
    const download = async (page, act) => { const [file] = await Promise.all([page.waitForEvent('download'), act()]); return { name: file.suggestedFilename(), text: fs.readFileSync(await file.path(), 'utf8') }; };

    const checks = [];
    const add = (name, fn) => checks.push({ name, fn });

    add('1. Steady work', async () => {
      const page = await tab(await context());
      await create(page, 'Steady'); await pause(300);
      await ev(page, () => { window.__first = null; window.__saves.length = 0; const seen = () => { if (window.__first === null) window.__first = performance.now(); }; document.getElementById('cv').addEventListener('pointerdown', seen); });
      await place(page, 12, 420);
      const t = await ev(page, () => ({ first: window.__first, end: performance.now(), saves: window.__saves.map((s) => s.at) }));
      const gaps = [...t.saves, t.end].map((x, i) => Math.round(x - (i ? t.saves[i - 1] : t.first)));
      report('1. With an edit every half second, the autosave is written about every two seconds and not only at the end', t.end - t.first > 4500 && t.saves.length >= 2 && gaps.every((g) => g < 2700), { gaps, ran: Math.round(t.end - t.first) });
      await pause(1100);
      report('1. The last edit is saved a moment after the work stops', (await slot(page)) === (await now(page)) && await recorded(page) && (await stored(page)).length === 1, await brief(page));
    });

    add('1a. The first edit after a pause', async () => {
      const page = await tab(await context());
      await create(page, 'Rested'); await place(page, 1); await recorded(page);
      await ev(page, () => { for (const e of ['pointerdown', 'pointerup', 'input']) document.addEventListener(e, () => { window['__' + e] = performance.now(); }, true); });
      /** After a pause: do something, and tell how long after that event the first save came. */
      const saved = async (event, act) => { await pause(1200); await ev(page, () => { window.__saves.length = 0; }); await act(); await until(() => ev(page, () => window.__saves.length)); return ev(page, (e) => Math.round(window.__saves[0].at - window['__' + e]), event); };
      const placed = await saved('pointerdown', () => place(page, 1, 0, 14));
      report('1a. An object that is placed is saved at once', placed < 600 && (await slot(page)) === (await now(page)), placed);
      const p = await at(page, 4, 14), q = await at(page, 7, 15);
      const dragged = await saved('pointerup', async () => { await ev(page, () => { Gridwalk.Editor.setTool('select'); Gridwalk.UI.focusMap(); }); await page.mouse.move(p[0], p[1]); await page.mouse.down(); await page.mouse.move(q[0], q[1], { steps: 5 }); await page.mouse.up(); });
      report('1a. A creature that is dragged is saved as the drag ends', dragged < 600 && (await slot(page)) === (await now(page)), dragged);
      await pause(1200);
      const t = await ev(page, async () => {
        const s = window.__saves, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), t0 = performance.now(); s.length = 0;
        Gridwalk.Editor.undo(); const inside = s.length; while (!s.length) await wait(5);
        const t1 = performance.now(); Gridwalk.Editor.redo(); while (s.length < 2) await wait(5);
        const t2 = performance.now(); let n = 0; await wait(1200); s.length = 0; const t3 = performance.now();
        for (; n < 40; n++) { if (n % 2) Gridwalk.Editor.redo(); else Gridwalk.Editor.undo(); await wait(30); }
        return { inside, first: Math.round(t1 - t0), second: Math.round(t2 - t1), held: s.length, took: Math.round(performance.now() - t3) };
      });
      report('1a. An Undo is saved at once, but not inside the event', t.inside === 0 && t.first < 600, t);
      report('1a. The next step waits for a pause, and a held key saves once and then about every two seconds', t.second > 800 && t.held <= 1 + Math.floor(t.took / 1900), t);
      await ev(page, () => { const o = Gridwalk.Editor.level().objects.filter((x) => x.typeId === 'goblin').at(-1); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
      await page.click('#prop-label'); await page.keyboard.press('Control+a'); await page.keyboard.type('Zor'); await hide(page);
      const typed = await saved('input', () => page.keyboard.type('b'));
      report('1a. A name that a save took in the middle of typing waits as before at the next letter', typed > 800 && /"Zorb"/.test(await slot(page)), typed);
      await pause(1200);
      const opened = await ev(page, async () => { const E = Gridwalk.Editor, s = window.__saves; E.setMap(structuredClone(E.state.map)); s.length = 0; const t0 = performance.now(); E.addLevel(); while (!s.length && performance.now() - t0 < 6000) await new Promise((ok) => setTimeout(ok, 5)); return Math.round(performance.now() - t0); });
      report('1a. An edit right after a map is opened waits as before, because the kept maps may still be looking for that map', opened > 800 && opened < 6000, opened);
    });

    /** Closes the tab and opens a new one at once. Firefox may stop the script of a closing tab at any function call, and on a busy computer it does. An edit that is missing in the new tab was never
        written: in more than 500 runs on two busy processor cores, storage held the same in the first moment after the close as a second later. So there is nothing to wait for (8c has the stops one by one). */
    const reopen = async (ctx, page) => { await page.close(); return tab(ctx); };
    for (const how of ['closed', 'reloaded', 'left for another page']) add('1b. The page is ' + how + ' right after an edit', async () => {
      const ctx = await context(); let page = await tab(ctx);
      await create(page, 'Quick'); await recorded(page);
      await place(page, 3); const text = await now(page);
      report('1b. The edit was not saved yet when the page was ' + how, (await slot(page)) !== text);
      if (how === 'closed') { page = await reopen(ctx, page); } else if (how === 'reloaded') await E2E.reloadEditor(page);
      else { await page.goto('about:blank'); await E2E.openEditor(page); }
      report('1b. The next start files it under the same map: ' + how, await until(async () => { const s = await stored(page); return s.length === 1 && s[0].doc === text; }, 3000), await brief(page));
      if (!(await page.locator('#modalRoot .picker-pair button:has-text("Continue")').count())) { report('1b. Continue brings it back: ' + how, false, 'no Continue'); return; }
      await goOn(page);
      report('1b. Continue brings it back: ' + how, (await now(page)) === text && (await goblins(page)) >= 3, await goblins(page));
    });

    add('1c. The page is hidden', async () => {
      const page = await tab(await context());
      await hide(page);
      report('1c. Hiding a page where nothing was done writes nothing', (await slot(page)) === null && (await stored(page)).length === 0);
      await create(page, 'Hidden'); await recorded(page);
      await hide(page);
      report('1c. Hiding a map nobody changed does not take the autosave', (await slot(page)) === null);
      await place(page, 1); await hide(page);
      report('1c. Hiding the page saves an edit at once', (await slot(page)) === (await now(page)));
      await recorded(page); await pause(200);
      await ev(page, () => { window.__saves.length = 0; }); await hide(page); await hide(page);
      report('1c. Hiding it again writes nothing more', (await ev(page, () => window.__saves.length)) === 0);
      await selectGoblin(page); await page.click('#prop-label'); await pause(1200); const steps = await undos(page); await hide(page);
      report('1c. A field nobody typed in makes no change', (await undos(page)) === steps);
      const plain = await now(page); await page.keyboard.press('End'); await page.keyboard.type(' Zorbo'); await hide(page);
      report('1c. A name that is still being typed is saved too, and the keyboard stays in the field', /Zorbo/.test(await slot(page)) && (await ev(page, () => document.activeElement.id)) === 'prop-label');
      report('1c. The map on screen and Undo know nothing of that', (await now(page)) === plain && (await undos(page)) === steps);
      await page.keyboard.type(' the Bold'); await page.keyboard.press('Tab');
      report('1c. The rest of the name can be typed after that', (await ev(page, () => Gridwalk.Editor.level().objects.at(-1).props.label)).endsWith(' Zorbo the Bold'));
    });

    add('1d. A name typed as the page closes', async () => {
      const page = await tab(await context());
      await create(page, 'Typed'); await selectGoblin(page); await recorded(page);
      await page.click('#prop-label'); await page.keyboard.press('Control+a'); await page.keyboard.type('Zorbo');
      await E2E.reloadEditor(page); await goOn(page);
      report('1d. A reload while a name is being typed keeps the name', /"Zorbo"/.test(await now(page)));
    });

    add('2. Ctrl+S while typing', async () => {
      const page = await tab(await context());
      await create(page, 'Before'); await selectGoblin(page);
      const field = async (id, text, what) => {
        await page.click(id); await page.keyboard.press('Control+a'); await page.keyboard.type(text);
        const file = await download(page, () => page.keyboard.press('Control+s'));
        await until(async () => /verified/.test(await status(page)));
        const here = await ev(page, () => { const a = document.activeElement; return { id: a.id, caret: a.selectionStart, value: a.value }; });
        const saved = file.text.includes(JSON.stringify(text)), kept = (await slot(page)) === file.text;
        report('2. The keyboard is still in the field after it, at the same place (' + what + ')', '#' + here.id === id && here.value === text && here.caret === text.length, here);
        const steps = await undos(page); await page.keyboard.press('Tab');
        report('2. Ctrl+S saves ' + what + ' that is still being typed, in the file and in the browser', saved && kept, [file.name, saved, kept]);
        report('2. Leaving the field tells the map the same, in one step (' + what + ')', (await now(page)) === file.text && (await undos(page)) === steps + 1, await undos(page) - steps);
        return file;
      };
      await field('#prop-label', 'Zorbo', 'a label');
      const cell = await ev(page, () => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) return { x, y }; });
      await ev(page, (c) => Gridwalk.Editor.select({ kind: 'cell', x: c.x, y: c.y }), cell);
      await field('#prop-note', 'The lever is behind the altar', 'a note');
      await ev(page, () => Gridwalk.Editor.select(null));
      await page.click('#rail-map');
      const file = await field('#prop-map-name', 'After', 'the map\'s name');
      report('2. The file is named after the new name', file.name === 'after.battlemap.json', file.name);
    });

    add('2c. A number that is still being typed', async () => {
      const page = await tab(await context());
      await create(page, 'Numbers'); await recorded(page); await page.click('#rail-levels');
      const width = () => ev(page, () => Gridwalk.Editor.level().width), was = await width(), steps = await undos(page);
      await page.click('#prop-level-w'); await page.keyboard.press('Control+a'); await page.keyboard.type('1');
      await ev(page, () => window.dispatchEvent(new Event('pagehide')));
      report('2c. A page that closes does not cut the level to a half-typed width', (await width()) === was && (await undos(page)) === steps, await width());
      await page.keyboard.press('Control+a'); await page.keyboard.type(String(was)); await page.keyboard.press('Tab');
      const size = (text) => { const L = JSON.parse(text).levels[0]; return [L.width, L.height, L.objects.length]; };
      for (const [id, side] of [['#prop-level-w', 'width'], ['#prop-level-h', 'height']]) {
        const before = await now(page), n = await undos(page), [w, h, all] = size(before);
        await page.click(id); await page.keyboard.press('Control+a'); await page.keyboard.type('4');
        const file = await download(page, () => page.keyboard.press('Control+s'));
        await page.waitForFunction(() => /verified/.test(document.getElementById('stSave').textContent));
        report('2c. Ctrl+S on a half-typed ' + side + ' does not cut the level, on screen or in the file', all > 5 && file.text === before && (await now(page)) === before && (await undos(page)) === n, [size(before), size(file.text), size(await now(page))]);
        const here = await ev(page, () => [document.activeElement.id, document.activeElement.value]);
        await page.keyboard.type('0'); await page.keyboard.press('Tab');
        report('2c. The ' + side + ' can be typed to the end after that: one step, and nothing is cut', here.join() === id.slice(1) + ',4' && size(await now(page)).join() === (side === 'width' ? [40, h, all] : [w, 40, all]).join() && (await undos(page)) === n + 1, [here, size(await now(page)), await undos(page) - n]);
      }
      const text = await now(page);
      await page.click('#prop-level-w'); await page.keyboard.press('Control+a'); await page.keyboard.type('6');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(text.replace('"name":"Numbers"', '"name":"Other"')) });
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Other'); await pause(500);
      report('2c. Opening a file does not cut the map it replaces', (await stored(page)).some((m) => m.name === 'Numbers' && m.doc === text), await brief(page));
    });

    add('2d. Ctrl+S takes every other number that is still being typed', async () => {
      const page = await tab(await context());
      await create(page, 'Others'); await selectGoblin(page);
      await page.click('#prop-x'); await page.keyboard.press('Control+a'); await page.keyboard.type('9');
      let file = await download(page, () => page.keyboard.press('Control+s'));
      report('2d. Ctrl+S saves a creature\'s position that is still being typed', JSON.parse(file.text).levels[0].objects.at(-1).x === 9 && (await slot(page)) === file.text);
      await page.keyboard.press('Tab');
      report('2d. Leaving the field puts the creature there', (await now(page)) === file.text);
      await page.click('#rail-levels'); await page.click('#prop-level-elev'); await page.keyboard.press('Control+a'); await page.keyboard.type('15');
      file = await download(page, () => page.keyboard.press('Control+s'));
      report('2d. Ctrl+S saves a level\'s elevation that is still being typed', JSON.parse(file.text).levels[0].elevation === 15 && (await slot(page)) === file.text, JSON.parse(file.text).levels[0].elevation);
    });

    add('2b. Ctrl+O while typing', async () => {
      const page = await tab(await context());
      await create(page, 'First'); await selectGoblin(page); await recorded(page);
      const other = (await now(page)).replace('"name":"First"', '"name":"Other"');
      await page.click('#prop-label'); await page.keyboard.press('Control+a'); await page.keyboard.type('Zorbo');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(other) });
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Other');
      report('2b. A name typed before Ctrl+O is kept with the map it belongs to', await until(async () => (await stored(page)).some((m) => m.name === 'First' && /"Zorbo"/.test(m.doc)), 2000), await brief(page));
    });

    // What is typed belongs to the map it was typed for: a file that is dropped or opened at that moment keeps its own name, level and size.
    for (const [what, id, text] of [['a map name', '#prop-map-name', 'Zorbo'], ['an emptied map name', '#prop-map-name', ''], ['a level name', '#prop-level-name', 'Zorbo'], ['a level width', '#prop-level-w', '7'], ['an elevation', '#prop-level-elev', '35'], ['a creature\'s name', '#prop-label', 'Zorbo']]) for (const how of ['dropped', 'opened with Ctrl+O']) {
      add('2e. ' + what + ' while a file is ' + how, async () => {
        const page = await tab(await context());
        await create(page, 'First'); await selectGoblin(page); await recorded(page);
        const other = (await now(page)).replace('"name":"First"', '"name":"Other"'), first = (await now(page)); // with the same ids, as a copy of the same file has
        if (id !== '#prop-label') await ev(page, (tool) => { Gridwalk.Editor.select(null); document.getElementById('rail-' + tool).click(); }, /map/.test(id) ? 'map' : 'levels');
        await page.click(id); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); if (text) await page.keyboard.type(text);
        if (how === 'dropped') await ev(page, (doc) => { const dt = new DataTransfer(); dt.items.add(new File([doc], 'other.json', { type: 'application/json' })); for (const type of ['dragenter', 'dragover', 'drop']) document.getElementById('stage').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); }, other);
        else { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]); await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(other) }); }
        await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Other');
        await page.mouse.move(700, 400); await page.keyboard.press('Shift'); await ev(page, () => document.activeElement.blur()); await pause(150);
        report('2e. The opened map stays as its file has it: ' + what + ', ' + how, (await now(page)) === other && (await undos(page)) === 0, [(await now(page)).slice(0, 160), await undos(page)]);
        if (text === 'Zorbo') report('2e. The map it was typed for keeps it: ' + what + ', ' + how, await until(async () => (await stored(page)).some((m) => m.doc !== first && m.doc !== other && /"Zorbo"/.test(m.doc) && !/"Other"/.test(m.doc)), 2000), await brief(page));
        else report('2e. The map it was typed for stays as it was: ' + what + ', ' + how, await until(async () => (await stored(page)).some((m) => m.doc === first), 2000), await brief(page));
      });
    }

    /** A map from 0.7.1 (its autosave, no note, no store) in a browser with this much room, continued here and edited with six rooms. */
    async function crowded(free) {
      const seed = await tab(await context());
      await create(seed, 'Old Keep'); await drawRoom(seed); await until(async () => (await slot(seed)) === (await now(seed)));
      const old = await slot(seed), ctx = await context();
      const page = await tab(ctx, async (p) => { await p.goto(await E2E.url('/birdseye/maps/gilded-gull.json')); // any page of this address, so that the editor has not run yet
        await ev(p, ([k, v]) => localStorage.setItem(k, v), [SLOT, old]); await fill(p, free); });
      await until(async () => (await stored(page)).length === 1);
      await goOn(page);
      report('3. The first visit opens the map from 0.7.1 as it was (' + free + ' characters free)', (await now(page)) === old);
      for (let i = 1; i <= 6; i++) await drawRoom(page, i * 3);
      await recorded(page); await pause(1200);
      return { ctx, page, old, edited: await now(page) };
    }
    add('3. The autosave space is full', async () => {
      const { page, old, edited } = await crowded(1200);
      report('3. The autosave still holds the older text, and the store has the newest', (await slot(page)) === old && old !== edited && (await stored(page)).some((m) => m.doc === edited), await brief(page));
      await E2E.reloadEditor(page); await goOn(page);
      report('3. Continue opens the newest text', (await now(page)) === edited);
      const list = await home(page);
      report('3. Home lists the map once, as the open one', list.length === 1 && list[0].on, list);
      await page.keyboard.press('Escape'); await drawRoom(page, 2); await recorded(page);
      report('3. The next edit goes on in the same map', (await stored(page)).length === 1, await brief(page));
    });

    // With no note, nobody can say whether the autosave is older than the store or was put back by an Undo. So its text is kept beside the newest one, once.
    add('4. The note beside the autosave cannot be written', async () => {
      const { page, old, edited } = await crowded(60);
      report('4. There is no note', (await ev(page, (k) => localStorage.getItem(k), NOTE)) === null);
      await E2E.reloadEditor(page);
      report('4. The next visit keeps the older text of the autosave beside the newest one', await until(async () => (await docsOf(page)) === JSON.stringify([old, edited].sort())), await brief(page));
      const counts = [], opened = [], before = JSON.stringify((await brief(page)).sort());
      for (let i = 0; i < 5; i++) { await E2E.reloadEditor(page); await goOn(page); opened.push((await now(page)) === edited); counts.push((await stored(page)).length); } // Continue waits for the store's answer
      report('4. Five more visits that change nothing add nothing', JSON.stringify((await brief(page)).sort()) === before, counts);
      report('4. Continue opens the newest text each time', opened.every(Boolean), opened);
    });

    add('3c. The kept maps do not answer', async () => {
      const ctx = await context(), busy = await tab(ctx);
      await create(busy, 'Slow'); await drawRoom(busy); await recorded(busy); await until(async () => (await slot(busy)) === (await now(busy)));
      const text = await now(busy);
      await hog(busy);
      const page = await tab(ctx), asked = Date.now();
      await page.click('#new-continue'); await closed(page);
      const took = Date.now() - asked, said = await ev(page, () => [...document.querySelectorAll('.toast')].map((e) => e.textContent.replace(/\u00a0/g, ' ')).join());
      report('3c. Continue waits a moment, then opens the text of the autosave and says where a newer one would be', (await now(page)) === text && took > 1000 && took < 4000 && said === 'This browser is slow to answer. If your last changes are not on this map, look under File, then Home.', [took, said]);
      await page.addStyleTag({ content: '* { letter-spacing: .02em !important; } .toast { font-family: "DejaVu Sans", Verdana, sans-serif !important; text-wrap: wrap !important; }' });
      const bad = [];
      for (let w = 360; w <= 1440; w += 20) {
        await page.setViewportSize({ width: w, height: 800 });
        const last = await ev(page, () => {
          const el = document.querySelector('.toast'); if (!el) return 'gone';
          const n = el.firstChild, words = [...n.textContent.matchAll(/[^ ]+/g)].map((m) => { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); return { top: Math.round([...r.getClientRects()].pop().top), n: m[0].split('\u00a0').length }; });
          const top = Math.max(...words.map((x) => x.top)), b = el.getBoundingClientRect();
          return b.left < 0 || b.right > innerWidth ? 'sticks out' : words.filter((x) => x.top === top).reduce((s, x) => s + x.n, 0);
        });
        if (typeof last !== 'number' || last < 2) bad.push([w, last]);
      }
      report('3c. That message fits every width, with no one-word last line', bad.length === 0, bad);
      await release(busy);
      report('3c. Once the browser answers, the map is still one record', await until(async () => (await stored(page)).length === 1) && (await stored(page))[0].doc === text, await brief(page));
    });

    add('3b. The same map in two tabs', async () => {
      const ctx = await context(), one = await tab(ctx);
      await create(one, 'Shared'); await drawRoom(one); await recorded(one); await until(async () => (await slot(one)) === (await now(one)));
      const two = await tab(ctx); await goOn(two); await drawRoom(two, 8); await recorded(two);
      const newer = await now(two), older = await now(one); await two.close();
      let list = await home(one);
      report('3b. Home in the older tab still calls the map the open one, with no Remove', older !== newer && list.length === 1 && list[0].on && !(await one.locator('.kept-remove').count()), list);
      await one.keyboard.press('Escape'); await closed(one); await NEXT['a new map'](one); await recorded(one);
      report('3b. Once another map is open, both versions are kept', await until(async () => { const docs = (await stored(one)).map((m) => m.doc); return docs.length === 3 && docs.includes(older) && docs.includes(newer); }), await brief(one));
      list = await home(one);
      report('3b. Home lists both, and either can be opened', list.length === 3 && list.filter((c) => !c.on && /^Shared/.test(c.text)).length === 2, list);
      await one.click('.kept-card:not(.on) .kept-open'); await closed(one);
      report('3b. A click opens one of them', await until(async () => [older, newer].includes(await now(one))));
    });

    /** The autosave holds the text on screen, the store has it, and the note says so. */
    const isSettled = async (page) => { const doc = await now(page); return (await slot(page)) === doc && (await stored(page)).some((m) => m.doc === doc) && /"kept":true/.test(await ev(page, (k) => localStorage.getItem(k), NOTE)); };
    const settled = (page) => until(() => isSettled(page), 15000);
    const things = (page) => ev(page, () => Gridwalk.Editor.level().objects.length);
    /** A saved map, all of it deleted, and that saved too. Gives the text and the number of objects from before. */
    async function emptied(page) {
      await create(page, 'Keep'); await place(page, 1); const ready = await settled(page), text = await now(page), all = await things(page);
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('v'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
      report('8. Everything is deleted, and that is saved', ready && all > 1 && (await things(page)) === 0 && await settled(page) && (await stored(page)).length === 1, [ready, all, await things(page), await brief(page)]);
      return { text, all };
    }
    /** After a reload: Continue opens this text, Home lists one map, and the next edit goes on in it. */
    async function back(page, n, how, text) {
      await goOn(page);
      report(n + ' Continue opens the map as it was on screen: ' + how, (await now(page)) === text, await things(page));
      const one = await until(async () => (await docsOf(page)) === JSON.stringify([text]), 15000), list = await home(page);
      report(n + ' It is the only map, in the store and in Home: ' + how, one && list.length === 1 && list[0].on, [await brief(page), list]);
      await page.keyboard.press('Escape'); await closed(page); await drawRoom(page, 2);
      report(n + ' The next edit goes on in it: ' + how, await settled(page) && (await stored(page)).length === 1, await brief(page));
    }
    for (const how of ['closed', 'reloaded', 'left for another page']) add('8. Undo, and the page is ' + how + ' at once', async () => {
      const ctx = await context(); let page = await tab(ctx);
      const { text } = await emptied(page);
      await page.keyboard.press('Control+z');
      report('8. Undo brings it back on screen: ' + how, (await now(page)) === text);
      if (how === 'closed') { page = await reopen(ctx, page); } else if (how === 'reloaded') await E2E.reloadEditor(page);
      else { await page.goto('about:blank'); await E2E.openEditor(page); }
      await back(page, '8.', how, text);
    });

    // Firefox stops the script of a tab that closes, at any point. Here each point has its turn: no luck, and no closing tab to race with.
    add('8c. Undo, and the browser stops the closing page after any of its writes', async () => {
      const ALL = ['note', 'text', 'note', 'store', 'note'];
      const runs = await Promise.all([...ALL, 'and one that is not stopped'].map(async (_, k) => {
        const ctx = await context(); await ctx.addInitScript(stopWrites);
        let page = await tab(ctx); await create(page, 'Stopped'); await place(page, 1); await ev(page, () => Gridwalk.IO.flushAutosave());
        const ready = await settled(page), was = await now(page);
        // One task, so that no timer of the editor comes in between.
        const text = await ev(page, (k) => { window.__writes = { left: k, done: [], stopped: false }; Gridwalk.Editor.undo(); window.dispatchEvent(new Event('pagehide')); return Gridwalk.IO.toJSON(Gridwalk.Editor.state.map); }, k);
        await until(async () => (await ev(page, () => window.__writes.stopped)) || isSettled(page), 5000);
        const { done, stopped } = await ev(page, () => window.__writes);
        await page.close(); page = await tab(ctx);
        const left = await slot(page); await goOn(page);
        const opens = await now(page), one = await until(async () => (await docsOf(page)) === JSON.stringify([left]), 3000), list = await home(page), saved = done.includes('text');
        return { done, stopped, saved, ok: ready && text !== was && left === (saved ? text : was) && opens === left && one && list.length === 1 && list[0].on, detail: [ready, left === was, left === text, opens === left, await brief(page), list.length] };
      }));
      runs.forEach((r, k) => report('8c. ' + (k < ALL.length ? 'Stopped after ' + k + ' writes' : 'Not stopped') + ': one map, as it was ' + (r.saved ? 'on screen' : 'before the Undo'), r.ok && r.stopped === k < ALL.length, [r.done, ...r.detail]));
      report('8c. The note says what the autosave gets before it gets it', runs.every((r, k) => String(r.done) === String(ALL.slice(0, k))), runs.map((r) => r.done));
    });

    for (const how of ['refuses', 'does not answer']) add('8b. Undo while the store ' + how, async () => {
      const ctx = await context(), busy = how === 'refuses' ? null : await tab(ctx), page = await tab(ctx);
      const { text } = await emptied(page);
      if (busy) await hog(busy); else await ev(page, () => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
      await page.keyboard.press('Control+z');
      report('8b. The autosave takes the Undo while the store ' + how, await until(async () => (await slot(page)) === text));
      if (!busy) report('8b. The store still has the emptied map', (await stored(page)).length === 1 && (await stored(page))[0].doc !== text, await brief(page));
      await E2E.reloadEditor(page); if (busy) await release(busy);
      await back(page, '8b.', 'the store ' + how, text);
    });

    add('9. A long drag, Escape and a reload', async () => {
      const page = await tab(await context());
      await create(page, 'Drag'); await place(page, 1); const ready = await settled(page), text = await now(page);
      await ev(page, () => { Gridwalk.Editor.select(null); Gridwalk.Editor.setTool('select'); });
      const from = await at(page, 4, 12); await page.mouse.move(from[0], from[1]); await page.mouse.down();
      let i = 0;
      const saved = await until(async () => { const p = await at(page, 6 + (i++ % 3), 13); await page.mouse.move(p[0], p[1]); const doc = await slot(page); return doc !== text && (await stored(page)).some((m) => m.doc === doc); }, 20000);
      report('9. A long drag is saved while it goes on', ready && saved, await brief(page));
      await page.keyboard.press('Escape'); await page.mouse.up();
      report('9. Escape puts the goblin back', (await now(page)) === text);
      await E2E.reloadEditor(page);
      await back(page, '9.', 'after a drag that was cancelled', text);
    });

    // 0.7.1 knows no note and no store: it only writes the autosave. The old tab is a page of the same address that does the same.
    add('10. A tab from 0.7.1 beside a new one', async () => {
      const ctx = await context(), page = await tab(ctx), old = await ctx.newPage();
      await old.goto(await E2E.url('/birdseye/maps/gilded-gull.json'));
      const write = (doc) => ev(old, ([k, v]) => localStorage.setItem(k, v), [SLOT, doc]);
      await create(page, 'M1'); await drawRoom(page); const ready = await settled(page), m1 = await now(page), o1 = m1.replace('"name":"M1"', '"name":"O1"');
      await write(o1); await drawRoom(page, 8); const both = await settled(page), m2 = await now(page);
      report('10. The new tab saves its own map after the old one saved another text', ready && both && (await docsOf(page)) === JSON.stringify([o1, m2].sort()), await brief(page));
      await write(m1); await old.close(); await page.close(); // Undo in the old tab
      const next = await tab(ctx); await goOn(next);
      report('10. Continue opens what the old tab had on screen after an Undo', (await now(next)) === m1);
      const three = JSON.stringify([m1, o1, m2].sort());
      report('10. All three texts are kept', await until(async () => (await docsOf(next)) === three, 15000), await brief(next));
      for (let i = 0; i < 2; i++) { await E2E.reloadEditor(next); await goOn(next); }
      report('10. Two more visits add nothing', (await docsOf(next)) === three && (await now(next)) === m1, await brief(next));
    });

    /** The kept maps refuse in every tab for as long as localStorage has this key: 'full' refuses each write, 'blocked' each read as well. */
    const REFUSE = 'e2e.refuse';
    const refusable = async (ctx) => { await ctx.addInitScript((key) => {
      for (const name of ['put', 'get', 'getAll']) { const real = IDBObjectStore.prototype[name]; IDBObjectStore.prototype[name] = function (...a) { const how = localStorage.getItem(key); if (how === 'blocked' || (how === 'full' && name === 'put')) throw new DOMException('refused', how === 'full' ? 'QuotaExceededError' : 'SecurityError'); return real.apply(this, a); }; }
    }, REFUSE); return ctx; };
    const refuse = (page, how) => ev(page, ([k, how]) => { if (how) localStorage.setItem(k, how); else localStorage.removeItem(k); }, [REFUSE, how]);
    const undo = async (page) => { await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Control+z'); };
    const autosaved = (page) => until(async () => (await slot(page)) === (await now(page)));
    /** A saved map, and then all of it deleted while the kept maps refuse: only the autosave has that. */
    async function onlyInSlot(ctx, how) {
      const page = await tab(ctx);
      await create(page, 'Keep'); await place(page, 1); const ready = await settled(page), text = await now(page), all = await things(page);
      await refuse(page, how);
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('v'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
      return { page, text, all, ready: ready && (await things(page)) === 0 && await autosaved(page) };
    }
    for (const how of ['full', 'blocked']) for (const act of ['Undo', 'an edit']) add('11. The kept maps are ' + how + ', and a second tab continues the map and closes, then ' + act, async () => {
      const name = '(' + how + ', ' + act + ')', ctx = await refusable(await context()), { page, text, ready } = await onlyInSlot(ctx, how);
      const other = await tab(ctx); await goOn(other); const same = (await now(other)) === (await now(page)); await pause(300); await other.close();
      if (act === 'Undo') await undo(page); else await place(page, 2);
      report('11. The first tab still has the autosave ' + name, ready && same && await autosaved(page) && (act !== 'Undo' || (await slot(page)) === text), [ready, same, await status(page)]);
      await drawRoom(page, 2); await autosaved(page); const last = await now(page);
      report('11. The status bar does not say that autosave stopped ' + name, !/not working/.test(await status(page)), await status(page));
      await E2E.reloadEditor(page); await goOn(page);
      report('11. Continue opens the last work after a reload ' + name, (await now(page)) === last, await things(page));
      await refuse(page, null); await E2E.reloadEditor(page); await goOn(page);
      report('11. Once the kept maps work again, it is one map with that work ' + name, (await now(page)) === last && await until(async () => (await docsOf(page)) === JSON.stringify([last])), await brief(page));
    });

    for (const then of ['only on the start window', 'on the map']) add('12. A text that a second tab saw is taken back in the first tab, with the second tab ' + then, async () => {
      const ctx = await refusable(await context()), { page, text, ready } = await onlyInSlot(ctx, 'full');
      const other = await tab(ctx); if (then === 'on the map') await goOn(other); await pause(500);
      const emptied = await slot(page);
      await undo(page); const back = await autosaved(page) && (await slot(page)) === text;
      await pause(300); await refuse(page, null); await page.close();
      if (then === 'on the map') await drawRoom(other, 2); else { await create(other, 'Next'); await drawRoom(other, 2); }
      const last = await now(other), kept = await until(async () => { const docs = (await stored(other)).map((m) => m.doc); return docs.includes(text) && docs.includes(last); });
      report('12. What the first tab had on screen is kept beside the work of the second (' + then + ')', ready && back && emptied !== text && kept, await brief(other));
      report('12. The text that was taken back adds no map (' + then + ')', (await stored(other)).length === 2, await brief(other));
    });

    /** A saved map, a tab whose start window offers to continue it, and a second tab with a map of its own that then removes the first map in Home. */
    async function removedElsewhere() {
      const ctx = await context(), first = await tab(ctx);
      await create(first, 'Gone'); await place(first, 1); const ready = await settled(first); await first.close();
      const page = await tab(ctx), other = await tab(ctx), shown = await page.locator('#new-continue').textContent();
      await create(other, 'Other'); await home(other);
      await other.click('.kept-card:has-text("Gone") .kept-remove');
      await other.click('#modalRoot .foot button:has-text("Remove")');
      const removed = await until(async () => !(await slot(other)) && !(await stored(other)).some((m) => m.name === 'Gone'));
      return { page, other, ok: ready && removed && shown === 'Continue “Gone”' };
    }
    const banner = (page) => until(() => ev(page, () => { const t = document.querySelector('.toast'); return t && t.textContent.replace(/\u00a0/g, ' '); }));
    const GONE = 'That map is no longer in this browser. It may have been removed in another tab.';
    add('13. Continue on a map that another tab removed', async () => {
      const { page, ok } = await removedElsewhere();
      await page.click('#new-continue'); const said = await banner(page);
      report('13. Continue says that the map is gone', ok && said === GONE, [ok, said]);
      report('13. The button is gone, and the window is still there', await until(async () => (await page.locator('#new-continue').count()) === 0) && await page.locator('#new-create').isVisible());
      await page.waitForFunction(() => document.querySelector('.toast').getAnimations().every((a) => a.playState === 'finished'));
      await page.screenshot({ path: 'e2e/out/keep-continue-gone.png' });
      await create(page, 'Next');
      report('13. A new map can be started from there, and the removed one does not come back', await until(async () => (await stored(page)).some((m) => m.name === 'Next')) && !(await stored(page)).some((m) => m.name === 'Gone'), await brief(page));
    });
    add('13b. The same, and the other tab has gone on with its own map', async () => {
      const { page, other, ok } = await removedElsewhere();
      await other.keyboard.press('Escape'); await closed(other); await place(other, 1); const saved = await settled(other), text = await now(other);
      await page.click('#new-continue'); const said = await banner(page);
      report('13b. Continue says that the map it named is gone, and opens no other map in its place', ok && saved && said === GONE && await page.locator('#new-create').isVisible(), [ok, saved, said]);
      report('13b. The button then names the map of the other tab', await until(async () => (await page.locator('#new-continue').count()) === 1 && (await page.locator('#new-continue').textContent()) === 'Continue “Other”'));
      if (await page.locator('#new-continue').count()) await goOn(page);
      report('13b. A second click opens that one as it is', (await now(page)) === text);
    });

    /** Select the first square that has a floor. */
    const selectFloor = (page) => ev(page, () => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'cell', x, y }); return; } });
    const nameField = async (page) => { await ev(page, () => Gridwalk.Editor.select(null)); if (!(await page.locator('#prop-map-name').isVisible())) await page.click('#rail-map'); };
    const EARLY = { 'Ctrl+S': (page) => download(page, () => page.keyboard.press('Control+s')), 'a hidden page': hide };
    /** Type this in place of what the field says. Real keys. */
    const retype = async (page, text) => { await page.keyboard.press('Control+a'); if (text) await page.keyboard.type(text); else await page.keyboard.press('Delete'); };
    for (const [what, id, show, text] of [['a label', '#prop-label', selectGoblin, 'Zorbo'], ['a position', '#prop-x', selectGoblin, '9'], ['a note', '#prop-note', selectFloor, 'secret'], ['the map\'s name', '#prop-map-name', nameField, 'Other']])
      for (const how of Object.keys(EARLY).slice(0, what === 'a position' ? 1 : 2)) add('14. The old text typed back after ' + how + ' (' + what + ')', async () => {
        const name = ' (' + what + ', ' + how + ')', page = await tab(await context());
        await create(page, 'Back'); await place(page, 1); await show(page); await settled(page);
        const before = await now(page), steps = await undos(page);
        await page.click(id); const was = await page.inputValue(id);
        await retype(page, text); await EARLY[how](page);
        const half = await slot(page);
        report('14. The half-typed text is saved, and the map on screen is as it was' + name, half !== before && half.includes(what === 'a position' ? '"x":9' : JSON.stringify(text)) && (await now(page)) === before && (await undos(page)) === steps);
        await retype(page, was); const said = await page.inputValue(id); await page.keyboard.press('Tab');
        report('14. With the old text typed back, the map has the old text and no step more' + name, said === was && (await now(page)) === before && (await undos(page)) === steps, [said, await page.inputValue(id), (await now(page)) === before, await undos(page) - steps]);
        report('14. So has the autosave' + name, await until(async () => (await slot(page)) === before));
      });
    add('14b. Redo after a letter that is typed and taken away again', async () => {
      for (const how of Object.keys(EARLY)) {
        const page = await tab(await context());
        await create(page, 'Redo'); await place(page, 2); const all = await goblins(page), text = await now(page);
        await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); const none = await goblins(page);
        await nameField(page); await page.click('#prop-map-name'); await page.keyboard.press('End'); await page.keyboard.type('x'); await EARLY[how](page);
        await page.keyboard.press('Backspace'); await page.keyboard.press('Escape'); await ev(page, () => Gridwalk.UI.focusMap());
        await page.keyboard.press('Control+y'); await page.keyboard.press('Control+y');
        report('14b. Redo still brings the work back after ' + how, none === all - 2 && (await goblins(page)) === all && (await now(page)) === text, [none, await goblins(page), all]);
      }
    });
    add('14c. A field that is emptied to type something new, and the page closes', async () => {
      const ctx = await context(); let page = await tab(ctx);
      await create(page, 'Keep it'); await selectGoblin(page); await settled(page); const text = await now(page);
      for (const [id, show] of [['#prop-label', null], ['#prop-map-name', nameField]]) {
        if (show) await show(page);
        await page.click(id); await retype(page, ''); const empty = (await page.inputValue(id)) === '';
        page = await reopen(ctx, page); await goOn(page);
        report('14c. The old text is still there (' + id + ')', empty && (await now(page)) === text);
        if (!show) await ev(page, () => { const o = Gridwalk.Editor.level().objects.at(-1); Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
      }
      await nameField(page); await page.click('#prop-map-name'); await retype(page, ''); await page.keyboard.press('Tab');
      report('14c. A field that is left empty counts', (await ev(page, () => Gridwalk.Editor.state.map.name)) === 'Untitled map');
    });
    // Firefox and WebKit say nothing when a field goes away with the keyboard in it.
    add('14d. A click on another creature while a name is being typed', async () => {
      const page = await tab(await context());
      await create(page, 'Two'); await place(page, 2);
      const labels = () => ev(page, () => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'goblin').slice(-2).map((o) => o.props.label).join());
      const first = () => ev(page, () => { const o = Gridwalk.Editor.level().objects.filter((x) => x.typeId === 'goblin').at(-2); Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
      const old = await labels(), press = async () => { const p = await at(page, 5, 12); await page.mouse.click(p[0], p[1]); await page.waitForFunction(() => document.getElementById('prop-label').value === 'Goblin 2'); };
      await first(); await page.click('#prop-label'); await retype(page, 'Zorbo'); await EARLY['Ctrl+S'](page); await retype(page, 'Goblin 1'); await press();
      report('14d. The old name typed back after Ctrl+S is the one that stays', old === 'Goblin 1,Goblin 2' && (await labels()) === old, [old, await labels()]);
      await first(); await page.click('#prop-label'); await retype(page, 'Grik'); await press();
      report('14d. A new name is taken', (await labels()) === 'Grik,Goblin 2', await labels());
    });

    /** A full map on screen, saved, and a second tab that continues it, deletes everything, saves that and closes. */
    async function emptiedElsewhere(ctx) {
      const page = await tab(ctx); await create(page, 'Full'); await place(page, 1); const ready = await settled(page), text = await now(page);
      const other = await tab(ctx); await goOn(other); await ev(other, () => Gridwalk.UI.focusMap()); await other.keyboard.press('v'); await other.keyboard.press('Control+a'); await other.keyboard.press('Delete');
      const empty = await settled(other), gone = await now(other); await other.close();
      return { page, text, gone, ok: ready && empty && (await now(page)) === text && gone !== text && (await docsOf(page)) === JSON.stringify([gone]) };
    }
    const look = async (page) => { await home(page); await page.keyboard.press('Escape'); await closed(page); };
    const NEXT = {
      'a new map': async (page) => { await page.click('#btnFile'); await page.click('#btnNew'); await create(page, 'Next'); },
      'a sample map': async (page) => { await home(page); await page.click('.sample-card .kept-open'); await closed(page); },
    };
    for (const next of Object.keys(NEXT)) for (const looked of [true, false]) add('15. Another tab empties the map on screen, and ' + next + ' replaces it' + (looked ? ' after a look at Home' : ''), async () => {
      const name = ' (' + next + (looked ? ', after a look at Home)' : ')'), ctx = await context(), { page, text, gone, ok } = await emptiedElsewhere(ctx);
      if (looked) await look(page);
      report('15. The look changes nothing' + name, ok && (await now(page)) === text && (await docsOf(page)) === JSON.stringify([gone]));
      await NEXT[next](page); await place(page, 1); await settled(page); const last = await now(page); await page.close();
      const again = await tab(ctx);
      report('15. The map that was on screen is kept beside the emptied one and the next one' + name, (await docsOf(again)) === JSON.stringify([text, gone, last].sort()), await brief(again));
    });
    add('15b. The same, and the kept maps are full by then', async () => {
      const ctx = await refusable(await context()), { page, text, ok } = await emptiedElsewhere(ctx);
      await look(page); await refuse(page, 'full');
      await NEXT['a new map'](page); await place(page, 1);
      report('15b. The editor says that it does not keep the next map', ok && await until(async () => /not working/.test(await status(page))), await status(page));
      await page.close();
      const again = await tab(ctx, async (p) => { await p.goto(await E2E.url('/birdseye/maps/gilded-gull.json')); await refuse(p, null); }); await goOn(again); // the kept maps work again before the editor starts
      report('15b. Continue opens the map that was on screen, and the kept maps get it', (await now(again)) === text && await until(async () => (await stored(again)).some((m) => m.doc === text)), [await things(again), await brief(again)]);
    });

    // ---- As on main. Each of these went wrong for a while, because a save or a press in the middle of typing changed more than the save. ----
    /** A level of 30 by 30 with two goblins, a chest and stairs, and two more levels. Nothing else is on it, so every square is known. */
    async function board(page) {
      await create(page, 'Any');
      await ev(page, () => {
        const { Model, IO, Editor, History } = Gridwalk, m = Model.makeMap({ name: 'Board', width: 30, height: 30 });
        for (const [name, elevation] of [['Lower', -10], ['Cellar', -20]]) m.levels.push(Model.makeLevel({ name, elevation, width: 20, height: 20 }));
        for (const L of m.levels) L.cells = L.cells.map((row) => row.map(() => Model.makeCell('stone')));
        for (const [type, x, y, label] of [['goblin', 8, 12, 'Old'], ['goblin', 12, 12, 'Bee'], ['chest', 8, 16, 'Box'], ['stairs_down', 20, 20, '']]) m.levels[0].objects.push(Object.assign(Model.makeObject(type, x, y, 0), { id: 'obj_' + (label || 'stairs') }));
        m.levels[0].objects.forEach((o) => { o.props.label = o.id === 'obj_stairs' ? '' : o.id.slice(4); }); m.levels[0].name = 'Upper';
        IO.loadText(JSON.stringify(Model.serialize(m)), 'the board', 'pasted'); History.clear(); Editor.setTool('select');
      });
      await recorded(page);
    }
    const choose = (page, id) => ev(page, (id) => { Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'object', ids: ['obj_' + id] }); }, id);
    const thing = (page, id) => ev(page, (id) => { const o = Gridwalk.Editor.state.map.levels[0].objects.find((q) => q.id === 'obj_' + id); return o ? { x: o.x, y: o.y, label: o.props.label, dc: o.props.trapDC } : null; }, id);
    const chosen = (page) => ev(page, () => { const q = Gridwalk.Editor.state.selection; return q && q.kind === 'object' ? q.ids.join() : null; });
    const pressAt = async (page, x, y) => { const p = await at(page, x, y); await page.mouse.click(p[0], p[1]); };
    /** The page has drawn a frame and run what was waiting, so an event that the last press caused has been heard. */
    const settle = (page) => ev(page, () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
    const dragOver = async (page, x0, y0, x1, y1, button = 'left') => { const a = await at(page, x0, y0), b = await at(page, x1, y1); await page.mouse.move(a[0], a[1]); await page.mouse.down({ button }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up({ button }); };

    add('16. A press on the map right after a level\'s size is typed', async () => {
      const added = (page) => ev(page, () => Gridwalk.Editor.level().objects.filter((o) => !/^obj_(Old|Bee|Box|stairs)$/.test(o.id)).map((o) => o.x + ',' + o.y).join());
      const PRESS = {
        'the Objects tool places on that square': ['w', '50', (page) => ev(page, () => Gridwalk.Editor.pickCatalog('goblin')), (page) => pressAt(page, 18, 14), async (page) => (await added(page)) === '18,14', added],
        'the same with a height': ['h', '50', (page) => ev(page, () => Gridwalk.Editor.pickCatalog('goblin')), (page) => pressAt(page, 18, 14), async (page) => (await added(page)) === '18,14', added],
        'the Brush paints that square': ['w', '50', (page) => ev(page, () => { Gridwalk.Editor.setTool('brush'); Gridwalk.Editor.setOption('terrainId', 'grass'); }), (page) => pressAt(page, 18, 14), async (page) => (await grass(page)) === '18,14', (page) => grass(page)],
        'the Room tool builds there': ['w', '50', (page) => ev(page, () => Gridwalk.Editor.setTool('room')), (page) => pressAt(page, 18, 14), async (page) => (await walls(page)) === '18,14n 18,14w 18,15n 19,14w', (page) => walls(page)],
        'Erase takes the chest under the pointer': ['w', '20', (page) => ev(page, () => Gridwalk.Editor.setTool('erase')), (page) => pressAt(page, 8, 16), async (page) => (await thing(page, 'Box')) === null, (page) => thing(page, 'Box')],
        'Select takes the goblin under the pointer': ['w', '50', async () => {}, (page) => pressAt(page, 12, 12), async (page) => (await chosen(page)) === 'obj_Bee', chosen],
      };
      const grass = (page) => ev(page, () => { const out = []; Gridwalk.Editor.level().cells.forEach((row, y) => row.forEach((c, x) => { if (c && c.terrainId === 'grass') out.push(x + ',' + y); })); return out.join(); });
      const walls = (page) => ev(page, () => Gridwalk.Editor.level().edges.map((e) => e.x + ',' + e.y + e.side).sort().join(' '));
      const page = await tab(await context()); await board(page); const text = await now(page);
      for (const [what, [side, size, tool, press, right, found]] of Object.entries(PRESS)) {
        await ev(page, (text) => { Gridwalk.IO.loadText(text, 'the board', 'pasted'); Gridwalk.Editor.setTool('select'); }, text);
        await tool(page); await page.click('#rail-levels'); if (!(await page.locator('#prop-level-w').isVisible())) await page.click('#rail-levels');
        await page.click('#prop-level-' + side); await retype(page, size);
        await ev(page, (id) => { window.__told = false; document.getElementById(id).addEventListener('change', () => { window.__told = true; }); }, 'prop-level-' + side); await press(page); await settle(page);
        // Firefox and WebKit do not report a field that goes away when a creature is selected, so the level keeps its size there, as on main (see 16b)
        if (/^Select/.test(what) && !(await ev(page, () => window.__told))) {
          report('16. After a level\'s size is typed, ' + what, await right(page), await found(page));
          report('16. And the level keeps the size it had (' + what + ')', (await ev(page, () => Gridwalk.Editor.level().width)) === 30); continue;
        }
        const took = await until(() => ev(page, ([side, size]) => Gridwalk.Editor.level()[side === 'w' ? 'width' : 'height'] === Number(size), [side, size]), 3000);
        report('16. After a level\'s size is typed, ' + what, await right(page), await found(page));
        report('16. And the level gets its size (' + what + ')', took);
      }
    });

    // The press selects a creature, so the panel is drawn again and the field goes away with the keyboard in it. Chromium reports the change itself (a trusted
    // event), as on main. Firefox and WebKit report nothing, and the editor must then not speak for a level's size or for an emptied field.
    add('16b. A creature is pressed while a level\'s size is half typed or a label is emptied', async () => {
      const page = await tab(await context()); await board(page); const text = await now(page);
      const PRESS = { 'a click': (page) => pressAt(page, 12, 12), 'a drag': (page) => dragOver(page, 12, 12, 14, 14) };
      const shape = () => ev(page, () => { const L = Gridwalk.Editor.level(), o = L.objects.find((q) => q.id === 'obj_Old'); return [L.width, L.height, L.objects.length, o && o.props.label].join(); });
      for (const [what, id, value] of [['width', '#prop-level-w', '4'], ['height', '#prop-level-h', '4'], ['label', '#prop-label', '']]) for (const [how, press] of Object.entries(PRESS)) {
        await ev(page, (text) => { Gridwalk.IO.loadText(text, 'the board', 'pasted'); Gridwalk.Editor.setTool('select'); }, text);
        if (what === 'label') await choose(page, 'Old');
        else { await ev(page, () => Gridwalk.Editor.select(null)); if (!(await page.locator(id).isVisible())) await page.click('#rail-levels'); }
        await page.click(id); await retype(page, value);
        const typed = await ev(page, (id) => {
          const el = document.querySelector(id); window.__told = []; window.__up = false;
          el.addEventListener('change', (e) => window.__told.push(e.isTrusted ? 'the browser' : 'the editor'));
          window.addEventListener('pointerup', () => { window.__up = true; }, { once: true }); // after the editor's own listener on the document
          return document.activeElement === el && el.value;
        }, id);
        await press(page); await page.waitForFunction(() => window.__up); await settle(page);
        const told = await ev(page, () => window.__told.join()), found = await shape(), picked = await chosen(page), name = ' (' + what + ', ' + how + ')';
        if (told === 'the browser') report('16b. The browser itself reports the field that went away, and the editor does not repeat it' + name, typed === value);
        else report('16b. The level and the label stay as they were, and the creature is selected' + name, typed === value && told === '' && found === '30,30,4,Old' && picked === 'obj_Bee', [typed, told, found, picked]);
      }
    });

    add('17. A creature that is typed about, and then dragged', async () => {
      const page = await tab(await context()); await board(page);
      await choose(page, 'Old'); await page.click('#prop-x'); await retype(page, '10'); await dragOver(page, 8, 12, 8, 8);
      const o = await thing(page, 'Old');
      report('17. The drag wins over the typed number, and the creature stays selected', o.x === 8 && o.y === 8 && (await chosen(page)) === 'obj_Old', [o, await chosen(page)]);
    });

    add('18. Moving the map with the middle or right button while typing', async () => {
      for (const button of ['middle', 'right']) {
        const page = await tab(await context()); await board(page); const steps = await undos(page);
        await choose(page, 'Old'); await page.click('#prop-label'); await retype(page, 'Zorr'); const from = await at(page, 0, 0);
        await dragOver(page, 20, 20, 23, 23, button); const to = await at(page, 0, 0);
        await page.keyboard.press('Backspace'); await page.keyboard.type('bed');
        const field = await ev(page, () => [document.activeElement.id, document.activeElement.value, Gridwalk.Editor.state.tool].join());
        report('18. The map moves, and the typing goes on in the field (' + button + ' button)', to[0] !== from[0] && field === 'prop-label,Zorbed,select', field);
        await page.keyboard.press('Tab'); const o = await thing(page, 'Old');
        report('18. The creature is still there, with the whole name, in one step (' + button + ' button)', !!o && o.label === 'Zorbed' && (await undos(page)) === steps + 1, o);
      }
      // Linux pastes the text selected last when the middle button is let go, in the same turn as the pointerup. The drag above meets the real one there.
      // Here a real drag gets an imitated paste in that same turn, so every browser has the check.
      const page = await tab(await context()); await board(page); await choose(page, 'Old'); await page.click('#prop-label');
      await ev(page, () => {
        window.__pastes = []; window.__paste = () => { const e = new Event('paste', { bubbles: true, cancelable: true }); document.getElementById('prop-label').dispatchEvent(e); window.__pastes.push(e.defaultPrevented); };
        window.addEventListener('pointerup', () => window.__paste());
      });
      await dragOver(page, 20, 20, 23, 23, 'middle'); await settle(page); await ev(page, () => window.__paste()); await dragOver(page, 23, 23, 20, 20, 'right');
      const pastes = await ev(page, () => window.__pastes.join());
      report('18. Letting go of the middle button on the map pastes nothing, and an ordinary paste still works', pastes === 'true,false,false', pastes);
    });

    add('19. A number after Ctrl+S', async () => {
      const CASES = [['a position typed back', 'Old', '#prop-x', '9', '8', (o) => o.x === 8], ['a trap DC cleared again', 'Box', '#prop-trapdc', '15', '', (o) => o.dc == null], ['a position left as it was saved', 'Old', '#prop-x', '9', null, (o) => o.x === 9]];
      for (const [what, id, field, first, then, right] of CASES) for (const way of ['reload', 'another file']) {
        const page = await tab(await context()), name = ' (' + what + ', ' + way + ')'; await board(page);
        await choose(page, id); await page.click(field); await retype(page, first);
        const file = await download(page, () => page.keyboard.press('Control+s')); await until(async () => (await slot(page)) === file.text);
        if (then !== null) await retype(page, then);
        if (way === 'reload') { await E2E.reloadEditor(page); await goOn(page); } else {
          const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
          await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(file.text.replace('"name":"Board"', '"name":"Other"')) });
          await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Other');
        }
        const of = (text) => { const o = JSON.parse(text).levels[0].objects.find((q) => q.id === 'obj_' + id); return { x: o.x, dc: o.props.trapDC }; };
        const seen = async () => (way === 'reload' ? [of(await now(page))] : (await stored(page)).filter((m) => m.name === 'Board').map((m) => of(m.doc)));
        report('19. What the field said last is what the browser keeps' + name, await until(async () => { const all = await seen(); return all.length === 1 && right(all[0]); }, 3000), await seen());
      }
    });

    add('20. The panel after Ctrl+S in the middle of typing', async () => {
      const page = await tab(await context()); await board(page);
      await page.click('#rail-levels'); await page.click('#prop-level-name'); await retype(page, 'Cel'); await EARLY['Ctrl+S'](page); await retype(page, 'Upper');
      await page.click('#lvRows .lv >> nth=1');
      report('20. With the old level name typed back, one click opens another level', await until(() => ev(page, () => Gridwalk.Editor.level().name === 'Lower'), 2000), await ev(page, () => Gridwalk.Editor.level().name));
      await page.click('#lvRows .lv >> nth=0'); await page.waitForFunction(() => Gridwalk.Editor.level().name === 'Upper');
      await choose(page, 'stairs'); const levels = await ev(page, () => [...document.getElementById('prop-link-level').options].map((o) => o.value)), first = await page.inputValue('#prop-link-level'), other = levels.find((v) => v !== first);
      await page.selectOption('#prop-link-level', other); await page.click('#prop-x'); await retype(page, '21'); await EARLY['Ctrl+S'](page); await page.keyboard.press('Tab');
      const s = await ev(page, () => [document.getElementById('prop-link-level').value, document.activeElement.id]);
      report('20. The level chosen for the stairs stays, and Tab goes to the next field', levels.length === 2 && s.join() === other + ',prop-y', s);
      await choose(page, 'Old'); await page.click('#prop-label'); await retype(page, 'Zorr'); await page.keyboard.press('Enter'); await page.keyboard.press('Backspace'); await page.keyboard.press('Tab');
      const o = await thing(page, 'Old');
      report('20. Backspace right after Enter corrects the name, and the creature is still there', !!o && o.label === 'Zor', o);
    });

    for (const [room, act] of [['room to spare', 'adds a goblin'], ['room to spare', 'empties the map'], ['a full autosave', 'adds a goblin']]) add('21. Home in the older of two tabs, with ' + room + ', after the other tab ' + act, async () => {
      const name = ' (' + room + ', the other tab ' + act + ')', ctx = await context(), page = await tab(ctx);
      await create(page, 'Twice'); await place(page, 1); const ready = await settled(page), text = await now(page);
      if (room !== 'room to spare') await fill(page, 0);
      const other = await tab(ctx); await goOn(other);
      if (act === 'adds a goblin') await place(other, 1, 0, 14); else { await ev(other, () => Gridwalk.UI.focusMap()); await other.keyboard.press('v'); await other.keyboard.press('Control+a'); await other.keyboard.press('Delete'); }
      const theirs = await recorded(other), newer = await now(other); await other.close();
      await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForSelector('#new-create'); await page.keyboard.press('Escape'); await closed(page);
      const here = await until(async () => (await slot(page)) === text), list = await home(page);
      report('21. The map on screen is the open one, and nothing offers to remove it' + name, ready && theirs && here && newer !== text && list.length === 1 && list[0].on && !(await page.locator('.kept-remove').count()), [ready, theirs, here, list]);
      if (await page.locator('.kept-remove').count()) { await page.click('.kept-remove'); await page.click('#modalRoot .foot button:has-text("Remove")'); await page.waitForSelector('.modal.home'); }
      await page.keyboard.press('Escape'); await closed(page); await page.close();
      const again = await tab(ctx);
      report('21. The next start has both versions' + name, await until(async () => { const all = [await slot(again), ...(await stored(again)).map((m) => m.doc)]; return all.includes(text) && all.includes(newer); }, 4000), await brief(again));
      if (await again.locator('#new-continue').count()) await goOn(again);
      report('21. Continue opens the one that was on screen here' + name, (await now(again)) === text);
    });

    for (const looked of [true, false]) add('22. A shared link over a pasted map that another tab changed' + (looked ? ', after a look at Home' : ''), async () => {
      const name = looked ? ' (after a look at Home)' : '', ctx = await context(), page = await tab(ctx);
      await board(page); const text = await now(page), other = await tab(ctx);
      await other.click('#new-earlier'); await cards(other); await other.click('.kept-card:has-text("Board") .kept-open'); await closed(other); const same = (await now(other)) === text;
      await ev(other, () => Gridwalk.UI.focusMap()); await other.keyboard.press('Control+a'); await other.keyboard.press('Delete'); const theirs = await recorded(other), newer = await now(other); await other.close();
      if (looked) await look(page);
      await ev(page, () => { location.hash = '#' + Gridwalk.Generators.encodeLink({ settingId: 'dungeon', seed: 'linked', width: 30, height: 20, levels: 1, density: 'normal', hazards: 'normal' }); });
      await page.click('#modalRoot button:has-text("Open it")'); await page.waitForFunction(() => /linked/.test(Gridwalk.Editor.state.map.name) || Gridwalk.Editor.state.map.seed === 'linked'); await page.close();
      const again = await tab(ctx); await goOn(again);
      report('22. Continue opens the map as it was on screen' + name, same && theirs && newer !== text && (await now(again)) === text, [same, theirs, await things(again)]);
      report('22. The other tab\'s version is kept as well' + name, (await stored(again)).some((m) => m.doc === newer), await brief(again));
    });

    /** Open this text as a file, with Ctrl+O and the browser's own chooser. */
    async function openFile(page, text) {
      await ev(page, () => { window.__was = Gridwalk.Editor.state.map; Gridwalk.UI.focusMap(); });
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await chooser.setFiles({ name: 'map.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await page.waitForFunction(() => Gridwalk.Editor.state.map !== window.__was);
    }
    add('23. The same file, week after week', async () => {
      const page = await tab(await context());
      await create(page, 'Weekly'); await place(page, 1); await recorded(page); const [first] = await stored(page), counts = [];
      let text = await now(page);
      for (let week = 1; week <= 2; week++) {
        await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await closed(page);
        await openFile(page, text);
        await page.waitForFunction(() => Gridwalk.IO.openMapFate() === 'kept'); // the store said which map this file is, about 0.1 s in WebKit. A script that edits and saves sooner gets a map of its own
        await place(page, 1, 0, 14 + week);
        const file = await download(page, () => page.keyboard.press('Control+s')); await recorded(page);
        counts.push((await stored(page)).length); text = file.text;
      }
      const [last] = await stored(page), list = await home(page);
      report('23. A file that is opened, changed and saved twice stays one map in Home', counts.join() === '1,1' && last.id === first.id && last.doc === text && list.length === 1 && list[0].on, [counts, list]);
      await page.keyboard.press('Escape'); await closed(page);
      await openFile(page, text.replace('"name":"Weekly"', '"name":"Weekly two"')); await place(page, 1, 0, 19); await recorded(page);
      report('23. A file with another text is a map of its own', (await stored(page)).length === 2 && (await stored(page)).some((m) => m.doc === text), await brief(page));
    });

    add('24. Tools that change nothing', async () => {
      const page = await tab(await context());
      await create(page, 'Still');
      const text = await ev(page, () => { // one room of stone with a wall and a door, 6 to 9 across and 6 to 9 down, and nothing else
        const M = Gridwalk.Model, L = M.makeLevel({ width: 30, height: 30 }), map = M.makeMap({ name: 'Nothing', settingId: 'dungeon', width: 30, height: 30 }); L.name = 'Level 1'; map.levels = [L];
        for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) L.cells[y][x] = M.makeCell('stone');
        for (let i = 6; i < 10; i++) { M.setEdge(L, i, 6, 'n', { type: 'wall' }); M.setEdge(L, i, 10, 'n', { type: 'wall' }); M.setEdge(L, 6, i, 'w', { type: 'wall' }); M.setEdge(L, 10, i, 'w', { type: 'wall' }); }
        M.setEdge(L, 8, 8, 'n', { type: 'door', state: 'locked', variant: 'wood' }); // locked, and the card is Locked door: a click on a closed door of the chosen kind opens it (#55)
        return JSON.stringify(M.serialize(M.migrate(M.serialize(map))));
      });
      const before = (await stored(page)).length; await openFile(page, text);
      const point = async (x, y) => at(page, x - 0.5, y - 0.5); // a place on the grid, not the middle of a square
      const drag = async (a, b, held, esc) => { const p = await point(...a), q = await point(...b); if (held) await page.keyboard.down(held); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(...q, { steps: 4 }); if (esc) await page.keyboard.press('Escape'); await page.mouse.up(); if (held) await page.keyboard.up(held); };
      await ev(page, () => { const E = Gridwalk.Editor; E.setOption('terrainId', 'stone'); E.setOption('doorTypeId', 'door_locked'); Gridwalk.UI.focusMap(); });
      const acts = {
        'a Brush press on the same floor': async () => { await page.keyboard.press('b'); await drag([7.5, 7.5], [7.5, 7.5]); },
        'a Brush stroke over the same floor': () => drag([6.5, 7.5], [9.5, 7.5]),
        'a Brush rectangle over the same floor': () => drag([6.5, 6.5], [9.5, 9.5], 'Shift'),
        'erasing where nothing is': () => drag([15.5, 7.5], [17.5, 7.5], 'Alt'),
        'a rectangle called off with Esc': () => drag([14.5, 6.5], [16.5, 9.5], 'Shift', true),
        'the same room again': async () => { await page.keyboard.press('m'); await drag([6.5, 6.5], [9.5, 9.5]); },
        'a room called off with Esc': () => drag([14.5, 6.5], [16.5, 9.5], null, true),
        'the same wall again': async () => { await page.keyboard.press('w'); await drag([6.5, 6.02], [9.5, 6.02]); },
        'the same door again': async () => { await page.keyboard.press('d'); await drag([8.5, 8.02], [8.5, 8.02]); },
        'the Erase tool on an empty square': async () => { await page.keyboard.press('x'); await drag([15.5, 15.5], [15.5, 15.5]); },
        'Delete on an empty square': async () => { await page.keyboard.press('v'); await drag([15.5, 15.5], [15.5, 15.5]); await page.keyboard.press('Delete'); },
      }, wrong = [];
      for (const [name, act] of Object.entries(acts)) {
        await ev(page, () => Gridwalk.IO.markClean('Loaded')); await act();
        if ((await now(page)) !== text) wrong.push(name + ': the map changed'); else if ((await status(page)) !== 'Loaded' || (await undos(page)) !== 0) wrong.push(name + ': ' + (await status(page)) + ', ' + (await undos(page)) + ' steps');
      }
      await pause(1100);
      report('24. No unsaved changes and no Undo step after a tool that changed nothing', !wrong.length, wrong);
      report('24. No new map in Home either', (await stored(page)).length === before, await brief(page));
      await page.keyboard.press('b'); await drag([15.5, 7.5], [16.5, 7.5]);
      report('24. A stroke that changes a square still counts', /^Unsaved changes/.test(await status(page)) && (await undos(page)) === 1 && !(await ev(page, () => document.getElementById('btnUndo').disabled)) && await recorded(page), await status(page));
    });

    add('7. Undo and Redo by key in Walk', async () => {
      const page = await tab(await context());
      await create(page, 'Walk'); await place(page, 3); const all = await goblins(page);
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive());
      const seen = [];
      for (const key of ['Control+z', 'Control+z', 'Control+y', 'Control+Shift+Z']) { await page.keyboard.press(key); seen.push(await goblins(page)); }
      report('7. Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z undo and redo while walking', seen.join() === [all - 1, all - 2, all - 1, all].join(), seen);
      report('7. Walk goes on', await ev(page, () => Gridwalk.Raycaster.isActive()));
      const place3 = () => ev(page, () => { const d = Gridwalk.Raycaster.debug(); return [d.x, d.y]; });
      /** How far the walker goes in the next moment, once a step that was let go has run out. */
      const goes = async (rest) => { await pause(rest); const a = await place3(); await pause(250); const b = await place3(); return Math.hypot(b[0] - a[0], b[1] - a[1]); };
      await page.keyboard.press('g'); // through walls, so that none stops the walker
      await page.keyboard.down('w'); const held = await goes(50);
      await page.keyboard.down('Control'); await page.keyboard.up('w'); await page.keyboard.up('Control'); const after = await goes(350);
      report('7. Letting go of W while Ctrl is down stops the walker', held > 0.1 && after < 0.02, [held, after]);
      await page.keyboard.up('w'); await page.keyboard.down('w'); await ev(page, () => window.dispatchEvent(new Event('blur'))); const away = await goes(350); await page.keyboard.up('w');
      report('7. The walker stops when the window loses the keyboard', away < 0.02, away);
      await page.keyboard.press('g');
      await page.keyboard.press('?'); await page.waitForSelector('#modalRoot .modal'); await page.keyboard.press('Control+z');
      report('7. With a window open over Walk, Ctrl+Z changes nothing', (await goblins(page)) === all);
    });

    // ---- A drag in progress: Undo, Redo, the command keys and the handles. A bare 20 by 14 map with no kept history, so every step counted is the check's own.
    async function bare(page, objects = [], floor = true) {
      await ev(page, ([objects, floor]) => {
        const { Model, Editor, UI } = Gridwalk, m = Model.makeMap({ name: 'Drags', width: 20, height: 14 });
        if (floor) m.levels[0].cells = m.levels[0].cells.map((row) => row.map(() => Model.makeCell('stone')));
        for (const [type, x, y, r] of objects) m.levels[0].objects.push(Model.makeObject(type, x, y, r || 0));
        Editor.setMap(m); Editor.setTool('select'); UI.focusMap();
        if (objects.length) Editor.select({ kind: 'object', ids: [m.levels[0].objects[0].id] });
      }, [objects, floor]);
      await settle(page);
    }
    const dragTab = async () => { const page = await tab(await context()); await create(page, 'Drags'); return page; };
    /** Floor squares, the objects, and the Undo and Redo steps, as one line. */
    const state = (page) => ev(page, () => { const L = Gridwalk.Editor.level(), h = Gridwalk.History.sizes(); return L.cells.flat().filter(Boolean).length + ' floor [' + L.objects.map((o) => o.typeId + ' ' + o.x + ',' + o.y + ' ' + o.w + 'x' + o.h + ' r' + o.rotation).join('; ') + '] undo ' + h.undo + ' redo ' + h.redo; });
    const tool = (page, id) => ev(page, (id) => Gridwalk.Editor.setTool(id), id);
    /** Press on one square and move to another, and keep the button down. */
    const hold = async (page, x0, y0, x1, y1) => { const a = await at(page, x0, y0), b = await at(page, x1, y1); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 4 }); };
    const on = async (page, x, y) => { const p = await at(page, x, y); await page.mouse.move(p[0], p[1], { steps: 4 }); };
    const stroke = async (page, x0, y0, x1, y1) => { await hold(page, x0, y0, x1, y1); await page.mouse.up(); };

    add('25. Undo and Redo during a drag', async () => {
      const page = await dragTab();
      await bare(page, [], false); await tool(page, 'brush'); await stroke(page, 2, 2, 6, 2); const one = await state(page);
      await hold(page, 2, 5, 6, 5); await page.keyboard.press('Control+z'); await page.mouse.up();
      report('25. Ctrl+Z in a Brush stroke takes back that stroke and nothing older', (await state(page)) === one && one === '5 floor [] undo 1 redo 0', [one, await state(page)]);
      await page.keyboard.press('Control+z'); await hold(page, 2, 5, 4, 5); await page.keyboard.press('Control+y'); await page.mouse.up();
      report('25. Ctrl+Y in a Brush stroke takes back the stroke and redoes nothing', (await state(page)) === '0 floor [] undo 0 redo 1', await state(page));
      await bare(page, [['goblin', 3, 8]], false); await tool(page, 'brush'); await stroke(page, 2, 2, 6, 2); await tool(page, 'select'); const before = await state(page);
      await hold(page, 3, 8, 6, 8); await page.keyboard.press('Control+z'); await page.mouse.up();
      report('25. Ctrl+Z while carrying a creature puts it back and keeps the step before', (await state(page)) === before && before === '5 floor [goblin 3,8 1x1 r0] undo 1 redo 0', [before, await state(page)]);
      await hold(page, 3, 8, 3, 8); await page.keyboard.press('Control+z'); await page.mouse.up();
      report('25. Ctrl+Z on a press that has moved nothing undoes the step before, as always', (await state(page)) === '0 floor [goblin 3,8 1x1 r0] undo 0 redo 1', await state(page));
      // A rectangle drag shows a preview. The press only calls it off, and neither the step before nor the step to redo is touched.
      const wrong = [];
      for (const [what, id, shift] of [['Room', 'room'], ['Wall', 'wall'], ['Erase', 'erase'], ['Brush rectangle', 'brush', true]]) {
        for (const key of ['Control+z', 'Control+y']) {
          await bare(page, [['goblin', 3, 8]], false); await tool(page, 'brush'); await stroke(page, 2, 2, 6, 2); await stroke(page, 2, 3, 6, 3); await page.keyboard.press('Control+z'); // one step done, one to redo
          await tool(page, id); const was = await state(page);
          if (shift) await page.keyboard.down('Shift');
          await hold(page, 2, 2, 6, 5); if (shift) await page.keyboard.up('Shift'); // Shift with Ctrl+Z is Redo
          await page.keyboard.press(key); await page.mouse.up();
          if ((await state(page)) !== was || was !== '5 floor [goblin 3,8 1x1 r0] undo 1 redo 1') wrong.push([what, key, was, await state(page)]);
        }
      }
      report('25. Ctrl+Z and Ctrl+Y in a Room, Wall, Erase or Brush rectangle only call the drag off', !wrong.length, wrong);
      await bare(page, [['goblin', 3, 8]], false); await tool(page, 'brush'); await stroke(page, 2, 2, 6, 2); await tool(page, 'select'); await hold(page, 10, 10, 12, 12); await page.keyboard.press('Control+z'); await page.mouse.up();
      report('25. In a box-select drag Ctrl+Z still undoes the step before', (await state(page)) === '0 floor [goblin 3,8 1x1 r0] undo 0 redo 1', await state(page));
    });

    add('26. A press on a handle', async () => {
      const page = await dragTab();
      for (const [what, object, which, moved] of [['resize', ['goblin', 5, 5], 'resize', 'goblin 5,5 2x2 r0'], ['rotate', ['table', 5, 5, 90], 'rotate', 'table 5,5 2x1 r0']]) {
        const press = async () => {
          const p = await ev(page, (which) => { const { Editor, Model } = Gridwalk, v = Editor.state.view, o = Editor.level().objects[0], [w, h] = Model.effSize(o), b = document.getElementById('cv').getBoundingClientRect(); return which === 'resize' ? [b.left + v.ox + (o.x + w) * v.zoom + 4, b.top + v.oy + (o.y + h) * v.zoom + 4] : [b.left + v.ox + (o.x + w / 2) * v.zoom, b.top + v.oy + o.y * v.zoom - 24]; }, which);
          await page.mouse.move(p[0], p[1]); await page.mouse.down(); return p;
        };
        await bare(page, [object]); const start = await state(page), wrong = [];
        for (const d of [1, 3]) { const p = await press(); await page.mouse.move(p[0] + d, p[1]); await page.mouse.up(); if ((await state(page)) !== start) wrong.push(d + ' px: ' + await state(page)); }
        report('26. A press on the ' + what + ' handle that moves 1 or 3 pixels changes nothing', !wrong.length, wrong);
        await bare(page, [object]); const p = await press(); await page.mouse.move(p[0] + 7, p[1]); await page.mouse.move(p[0] + 1, p[1]); await page.mouse.up();
        report('26. Past 4 pixels the ' + what + ' drag acts, also back near the press', (await state(page)) === '280 floor [' + moved + '] undo 1 redo 0', await state(page));
      }
    });

    add('27. Command keys during a drag', async () => {
      const page = await dragTab(), wrong = [];
      for (const key of ['r', 'ArrowDown', 'ArrowLeft', 'Delete', 'Backspace', 'Control+d', 'Control+x', 'Control+v']) {
        await bare(page, [['table', 3, 2]]); await page.keyboard.press('Control+c');
        await hold(page, 3, 2, 8, 2); await page.keyboard.press(key); if (key === 'Control+v') await pause(150); // the key's own paste waits 60 ms
        await on(page, 12, 6); await page.mouse.up(); const dropped = await state(page);
        await page.keyboard.press('Control+z'); const undone = await state(page);
        if (dropped !== '280 floor [table 12,6 2x1 r0] undo 1 redo 0' || undone !== '280 floor [table 3,2 2x1 r0] undo 0 redo 1') wrong.push([key, dropped, undone]);
      }
      report('27. While an object is carried, no command key records a step: one Move, and one Undo takes it back', !wrong.length, wrong);
      await bare(page, [['goblin', 1, 12]], false); await page.keyboard.press('Control+c'); await tool(page, 'brush');
      await hold(page, 2, 2, 6, 2); await page.keyboard.press('Control+v'); await pause(150); await on(page, 12, 2); await page.mouse.up();
      report('27. Ctrl+V in a Brush stroke pastes nothing, and the stroke stays one step', (await state(page)) === '11 floor [goblin 1,12 1x1 r0] undo 1 redo 0', await state(page));
      await page.keyboard.down('Shift'); await hold(page, 2, 5, 6, 6); await page.keyboard.press('Control+v'); await pause(150); await page.mouse.up(); await page.keyboard.up('Shift');
      report('27. The same for a Brush rectangle', (await state(page)) === '21 floor [goblin 1,12 1x1 r0] undo 2 redo 0', await state(page));
      // a paste that does not come from the key, as from the browser's own menu
      await hold(page, 2, 9, 6, 9); await ev(page, () => window.dispatchEvent(new Event('paste', { cancelable: true }))); await page.mouse.up();
      report('27. A paste from the browser itself waits too', (await state(page)) === '26 floor [goblin 1,12 1x1 r0] undo 3 redo 0', await state(page));
      await bare(page, [['table', 5, 5]]);
      const corner = await ev(page, () => { const v = Gridwalk.Editor.state.view, b = document.getElementById('cv').getBoundingClientRect(); return [b.left + v.ox + 7 * v.zoom + 4, b.top + v.oy + 6 * v.zoom + 4]; });
      await page.mouse.move(corner[0], corner[1]); await page.mouse.down(); await on(page, 7, 6); await page.keyboard.press('r'); await page.keyboard.press('Delete'); await page.mouse.up();
      report('27. R and Delete wait while an object is resized', (await state(page)) === '280 floor [table 5,5 3x2 r0] undo 1 redo 0', await state(page));
      await page.keyboard.press('r'); await page.keyboard.press('Delete');
      report('27. After the button is let go the keys work again', (await state(page)) === '280 floor [] undo 3 redo 0', await state(page));
    });

    add('28. A new level and the selected square', async () => {
      const page = await dragTab();
      await bare(page); const chosenSquare = () => ev(page, () => JSON.stringify(Gridwalk.Editor.state.selection));
      await page.click('#rail-levels'); await pressAt(page, 6, 6); const picked = await chosenSquare();
      await page.click('#btnAddLevel'); const added = await chosenSquare();
      report('28. Add level leaves no square selected on the new level', /"cell"/.test(picked) && added === 'null', [picked, added]);
      await pressAt(page, 6, 6); await page.click('#btnUndo'); const undone = await chosenSquare(); await page.click('#btnRedo');
      report('28. Undo and Redo of it change level with nothing selected', undone === 'null' && (await chosenSquare()) === 'null', [undone, await chosenSquare()]);
      await page.click('#btnUndo'); await pressAt(page, 6, 6);
      await page.click('#lvRows .lv.on', { button: 'right' }); await page.click('#levelMenu .mi[data-act="dup"]'); const copied = await chosenSquare(), copy = await state(page);
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Delete');
      report('28. Duplicate level too: Delete right after it takes nothing off the copy', copied === 'null' && (await state(page)) === copy, [copied, copy, await state(page)]);
    });

    add('29. A whole map on the clipboard, after objects were copied', async () => {
      const page = await tab(await context()); await page.click('#new-create'); await closed(page);
      await selectGoblin(page);
      const map = await ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Generators.sample('ship')));
      // The paste is made here, so that every browser hands the page the same text. take: whether the browser takes the next Ctrl+C.
      const paste = (text) => ev(page, (text) => { const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } }); window.dispatchEvent(e); }, text);
      const copy = async (take) => { await ev(page, (take) => { navigator.clipboard.writeText = () => (take ? Promise.resolve() : Promise.reject(new Error('refused'))); Gridwalk.UI.focusMap(); }, take); await page.keyboard.press('Control+c'); };
      const title = () => ev(page, () => { const r = document.getElementById('modalRoot'); return r.hidden ? '' : r.querySelector('h1').textContent.replace(/\u00a0/g, ' '); });
      /** Paste the map. Resolves to true when the editor asked about it and pasted no object. */
      const asks = async () => { const n = await goblins(page); await paste(map); await until(async () => (await title()) !== '', 1500); const got = [await title(), (await goblins(page)) - n]; if (got[0]) { await page.keyboard.press('Escape'); await closed(page); } return got.join() === 'Load the pasted map?,0' || got; };
      let got;
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Control+d');
      report('29. After a Duplicate, a pasted map is offered', (got = await asks()) === true, got);
      await copy(true);
      report('29. After a Ctrl+C, a pasted map is offered', (got = await asks()) === true, got);
      let n = await goblins(page); await paste('some words');
      report('29. Other text still pastes the objects copied here', (await goblins(page)) === n + 1 && (await title()) === '', [n, await goblins(page), await title()]);
      await copy(false); n = await goblins(page); await paste(map);
      report('29. When the browser refused the Ctrl+C, the objects copied here are pasted, as before', (await goblins(page)) === n + 1 && (await title()) === '', [n, await goblins(page), await title()]);
      await copy(true);
      report('29. After the next Ctrl+C that it takes, a pasted map is offered again', (got = await asks()) === true, got);
      // An empty page in the frame: the paste is the editor's, and Firefox on CI has no WebGL, so the real 3D page would log errors there.
      await page.route(/\/birdseye\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>empty</title>' }));
      await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
      report('29. In Bird\'s-eye too', (got = await asks()) === true, got);
      await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' }); await page.unroute(/\/birdseye\//);
      // A refused Ctrl+C no longer counts once something else has been copied in the page.
      const refused = async () => { await selectGoblin(page); await copy(false); };
      const button = async (open, label, take) => { await ev(page, (take) => { navigator.clipboard.writeText = () => (take ? Promise.resolve() : Promise.reject(new Error('refused'))); }, take); await ev(page, open); await page.waitForSelector('#modalRoot button:has-text("' + label + '"):not([disabled])'); await page.click('#modalRoot button:has-text("' + label + '")'); await pause(100); await page.keyboard.press('Escape'); await closed(page); await selectGoblin(page); };
      const link = () => Gridwalk.UI.openShare(), dump = () => Gridwalk.UI.openTextDump('Copy your map', 'Copy it.', '{}');
      await refused(); await button(link, 'Copy link', false); n = await goblins(page); await paste(map);
      report('29. After a refused Ctrl+C and a refused Copy link, the objects are still pasted', (await goblins(page)) === n + 1 && (await title()) === '', [n, await goblins(page), await title()]);
      await refused(); await ev(page, () => { Gridwalk.Editor.select(null); Gridwalk.UI.focusMap(); }); await page.keyboard.press('Control+c'); n = await goblins(page); await paste(map);
      report('29. After a refused Ctrl+C, a Ctrl+C with nothing selected leaves the objects as what is pasted', (await goblins(page)) === n + 1 && (await title()) === '', [n, await goblins(page), await title()]);
      if (await title()) { await page.keyboard.press('Escape'); await closed(page); }
      await refused(); await ev(page, link); await page.waitForFunction(() => /^http/.test(document.getElementById('share-link').value)); await page.focus('#share-link'); await page.press('#share-link', 'Control+a'); await page.press('#share-link', 'Control+x'); await page.keyboard.press('Escape'); await closed(page); await selectGoblin(page); n = await goblins(page); await paste(map);
      report('29. After a refused Ctrl+C, a Ctrl+X in a box that can only be read leaves the objects as what is pasted', (await goblins(page)) === n + 1 && (await title()) === '', [n, await goblins(page), await title()]);
      if (await title()) { await page.keyboard.press('Escape'); await closed(page); }
      for (const [open, label] of [[link, 'Copy link'], [dump, 'Copy JSON']]) {
        await refused(); await button(open, label, true);
        report('29. After a refused Ctrl+C, a ' + label + ' that works makes a pasted map offered again', (got = await asks()) === true, got);
      }
      for (const key of ['Control+c', 'Control+x']) {
        await refused(); await page.click('#btnFile'); await page.click('#btnNew'); await page.fill('#new-name', 'Copied by hand');
        await page.press('#new-name', 'Control+a'); await page.press('#new-name', key); await page.keyboard.press('Escape'); await closed(page); await selectGoblin(page);
        report('29. After a refused Ctrl+C, ' + key + ' in a field makes a pasted map offered again', (got = await asks()) === true, got);
      }
    });

    add('30. A whole map pasted while a wall is drawn', async () => {
      const page = await dragTab();
      const map = await ev(page, () => { const m = Gridwalk.Generators.sample('ship'); m.name = 'Pasted'; return Gridwalk.IO.toJSON(m); });
      // Ctrl+V as the page gets it: the key, and the browser's own paste with the text.
      const paste = async () => { await page.keyboard.press('Control+v'); await ev(page, (text) => { const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } }); window.dispatchEvent(e); }, map); };
      const title = () => ev(page, () => { const r = document.getElementById('modalRoot'); return r.hidden ? '' : r.querySelector('h1').textContent.replace(/\u00a0/g, ' '); });
      const edges = () => ev(page, () => Gridwalk.Editor.level().edges.length), wrong = [];
      for (const [id, more] of [['wall', 1], ['erase', -1]]) {
        await bare(page); await tool(page, 'wall'); await hold(page, 3, 3, 8, 3); await page.mouse.up(); // something for Erase to take
        await tool(page, id); const n = await edges();
        if (id === 'wall') await hold(page, 3, 6, 8, 6); else await hold(page, 2, 1, 10, 4);
        await paste(); await pause(200); const asked = await title();
        await page.mouse.up(); if (asked || Math.sign((await edges()) - n) !== more) wrong.push([id, asked, n, await edges()]);
      }
      report('30. The question waits until the button is let go, and the wall or the erasing goes on', !wrong.length, wrong);
      // Right after a wall, while its save may still wait: the question comes, and Home keeps the old map with that wall.
      await page.keyboard.press('Escape'); if (await title()) await closed(page);
      await tool(page, 'wall'); await hold(page, 3, 9, 8, 9); await page.mouse.up(); await hold(page, 3, 11, 8, 11); await page.mouse.up();
      const old = await now(page); await paste(); await until(async () => (await title()) !== '', 1500);
      const asked = await title(); await page.click('#modalRoot .foot button:has-text("Load it")'); await closed(page);
      const loaded = await until(() => ev(page, () => Gridwalk.Editor.state.map.name === 'Pasted'), 5000);
      const kept = await until(async () => (await stored(page)).some((m) => m.name === 'Drags' && m.doc === old), 5000);
      report('30. Pasted right after a wall, Home keeps the old map with that wall', asked === 'Load the pasted map?' && loaded && kept, [asked, loaded, kept, (await stored(page)).map((m) => [m.name, m.doc.length]), old.length]);
      // Objects copied here do not wait: they land during a wall, as they always did.
      await bare(page, [['goblin', 1, 12]]); await page.keyboard.press('Control+c'); await tool(page, 'wall');
      await hold(page, 3, 3, 8, 3); await page.keyboard.press('Control+v'); await pause(150); await page.mouse.up();
      report('30. Copied objects are pasted during a wall, and the wall is drawn', (await ev(page, () => Gridwalk.Editor.level().objects.length)) === 2 && (await edges()) > 0, [await state(page), await edges()]);
    });

    add('31. A map pasted where the browser can keep no maps', async () => {
      for (const how of ['full', 'blocked']) {
        const page = await tab(await refusable(await context())); await create(page, 'Mine'); await place(page, 1); await settled(page);
        await refuse(page, how); await place(page, 1); await autosaved(page);
        const paste = () => ev(page, () => { const m = Gridwalk.Generators.sample('ship'); m.name = 'Pasted'; const text = Gridwalk.IO.toJSON(m), e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } }); window.dispatchEvent(e); });
        // Until the browser has answered the last save, the question is the ordinary one: the autosave then keeps the old map. Paste again until the answer is in.
        const button = '#modalRoot .foot button:has-text("Load it anyway")', asked = await until(async () => {
          await paste(); await page.waitForSelector('#modalRoot .foot button:has-text("Load it")'); if (await page.$(button)) return true;
          await page.keyboard.press('Escape'); await closed(page); return false;
        }, 10000);
        if (asked) { await page.click(button); await closed(page); }
        await place(page, 1); const n = await things(page), saved = await autosaved(page);
        await E2E.reloadEditor(page); await goOn(page);
        const back = await ev(page, () => Gridwalk.Editor.state.map.name);
        report('31. Kept maps ' + how + ': after Load it anyway the pasted map is saved, and Continue opens it with the edit', saved && back === 'Pasted' && (await things(page)) === n, [saved, back, n, await things(page)]);
      }
    });

    const only = process.env.KEEP_ONLY ? new RegExp(process.env.KEEP_ONLY) : null;
    for (const c of checks.filter((x) => !only || only.test(x.name))) {
      try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String((e && e.message) || e).split('\n').slice(0, 3).join(' ')); }
      for (const ctx of open.splice(0)) await ctx.close().catch(() => {});
    }
  } finally { await browser.close(); }
  report('no unexpected console errors or page errors', errors.length === 0, errors.slice(0, 5));
  console.log('keep edits on ' + E2E.name + ': ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
  if (failed) { console.log('KEEP EDITS FAILED: ' + failed); process.exitCode = 1; }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
