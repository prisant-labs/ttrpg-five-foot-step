// No edit is lost: steady work is saved while it goes on, a page that is closed, reloaded or hidden saves first, a name or a note that is still being typed
// counts, and a browser whose storage is full opens the newest text and adds no copies. Then the keyboard: Enter in a field gives it back to the map, and
// Undo and Redo work by key in Walk. Real clicks and keys, the real localStorage (really filled to its limit) and the real IndexedDB.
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
    async function cards(page) {
      await page.waitForFunction(() => document.querySelector('.kept-card') || document.querySelector('.modal.home.empty'));
      return ev(page, () => [...document.querySelectorAll('.kept-card')].map((c) => ({ text: c.innerText.replace(/\s+/g, ' '), on: c.classList.contains('on') })));
    }
    const home = async (page) => { await page.click('#btnFile'); await page.click('#btnHome'); return cards(page); };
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

    for (const how of ['closed', 'reloaded', 'left for another page']) add('1b. The page is ' + how + ' right after an edit', async () => {
      const ctx = await context(); let page = await tab(ctx);
      await create(page, 'Quick'); await recorded(page);
      await place(page, 3); const text = await now(page);
      report('1b. The edit was not saved yet when the page was ' + how, (await slot(page)) !== text);
      if (how === 'closed') { await page.close(); page = await tab(ctx); } else if (how === 'reloaded') await E2E.reloadEditor(page);
      else { await page.goto('about:blank'); await E2E.openEditor(page); }
      report('1b. The next start files it under the same map: ' + how, await until(async () => { const s = await stored(page); return s.length === 1 && s[0].doc === text; }, 3000), await brief(page));
      if (!(await page.locator('#modalRoot .picker-pair button:has-text("Continue")').count())) { report('1b. Continue brings it back: ' + how, false, 'no Continue'); return; }
      await goOn(page);
      report('1b. Continue brings it back: ' + how, (await now(page)) === text && (await goblins(page)) >= 3, await goblins(page));
    });

    add('1c. The page is hidden', async () => {
      const page = await tab(await context());
      const hide = () => ev(page, () => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; delete document.hidden; });
      await hide();
      report('1c. Hiding a page where nothing was done writes nothing', (await slot(page)) === null && (await stored(page)).length === 0);
      await create(page, 'Hidden'); await recorded(page);
      await hide();
      report('1c. Hiding a map nobody changed does not take the autosave', (await slot(page)) === null);
      await place(page, 1); await hide();
      report('1c. Hiding the page saves an edit at once', (await slot(page)) === (await now(page)));
      await recorded(page); await pause(200);
      await ev(page, () => { window.__saves.length = 0; }); await hide(); await hide();
      report('1c. Hiding it again writes nothing more', (await ev(page, () => window.__saves.length)) === 0);
      await selectGoblin(page); await page.click('#prop-label'); await pause(1200); const steps = await undos(page); await hide();
      report('1c. A field nobody typed in makes no change', (await undos(page)) === steps);
      await page.keyboard.press('End'); await page.keyboard.type(' Zorbo'); await hide();
      report('1c. A name that is still being typed is saved too, and the keyboard stays in the field', /Zorbo/.test(await slot(page)) && (await ev(page, () => document.activeElement.id)) === 'prop-label');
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
        report('2. Ctrl+S saves ' + what + ' that is still being typed', file.text.includes(JSON.stringify(text)) && file.text === (await now(page)), file.name);
        report('2. The keyboard is still in the field after it, at the same place (' + what + ')', '#' + here.id === id && here.value === text && here.caret === text.length, here);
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
      const steps = await undos(page); await page.keyboard.press('Tab');
      report('2. Leaving the field after that adds no second step', (await undos(page)) === steps);
    });

    add('2c. A number that is still being typed', async () => {
      const page = await tab(await context());
      await create(page, 'Numbers'); await recorded(page); await page.click('#rail-levels');
      const width = () => ev(page, () => Gridwalk.Editor.level().width), was = await width(), steps = await undos(page);
      await page.click('#prop-level-w'); await page.keyboard.press('Control+a'); await page.keyboard.type('1');
      await ev(page, () => window.dispatchEvent(new Event('pagehide')));
      report('2c. A page that closes does not cut the level to a half-typed width', (await width()) === was && (await undos(page)) === steps, await width());
      await page.keyboard.type('2'); await download(page, () => page.keyboard.press('Control+s'));
      report('2c. Ctrl+S takes the number, as a click on Save does', (await width()) === 12 && (await undos(page)) === steps + 1, [await width(), await undos(page)]);
      await page.keyboard.press('Tab');
      report('2c. Leaving the field after that adds no second step', (await undos(page)) === steps + 1);
      const text = await now(page);
      await page.click('#prop-level-w'); await page.keyboard.press('Control+a'); await page.keyboard.type('6');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(text.replace('"name":"Numbers"', '"name":"Other"')) });
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Other'); await pause(500);
      report('2c. Opening a file does not cut the map it replaces', (await stored(page)).some((m) => m.name === 'Numbers' && m.doc === text), await brief(page));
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

    add('4. The note beside the autosave cannot be written', async () => {
      const { page, edited } = await crowded(60);
      report('4. There is no note', (await ev(page, (k) => localStorage.getItem(k), NOTE)) === null);
      const counts = [], before = JSON.stringify(await brief(page));
      for (let i = 0; i < 5; i++) { await E2E.reloadEditor(page); await pause(500); counts.push((await stored(page)).length); }
      report('4. Five visits that change nothing add nothing', counts.every((n) => n === 1) && JSON.stringify(await brief(page)) === before, counts);
      await goOn(page);
      report('4. Continue opens the newest text', (await now(page)) === edited);
    });

    add('3c. The kept maps do not answer', async () => {
      const ctx = await context(), busy = await tab(ctx);
      await create(busy, 'Slow'); await drawRoom(busy); await recorded(busy); await until(async () => (await slot(busy)) === (await now(busy)));
      const text = await now(busy);
      // A write that does not end holds up every read of the same database, in this tab and in the other.
      await ev(busy, (name) => new Promise((ok) => { const rq = indexedDB.open(name); rq.onsuccess = () => { const s = rq.result.transaction(['info', 'docs'], 'readwrite').objectStore('info'); const spin = () => { if (!window.__stop) s.count().onsuccess = spin; }; spin(); ok(); }; }), DB);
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
      await ev(busy, () => { window.__stop = true; });
      report('3c. Once the browser answers, the map is still one record', await until(async () => (await stored(page)).length === 1) && (await stored(page))[0].doc === text, await brief(page));
    });

    add('3b. The same map in two tabs', async () => {
      const ctx = await context(), one = await tab(ctx);
      await create(one, 'Shared'); await drawRoom(one); await recorded(one); await until(async () => (await slot(one)) === (await now(one)));
      const two = await tab(ctx); await goOn(two); await drawRoom(two, 8); await recorded(two);
      const newer = await now(two), older = await now(one);
      let list = await home(one);
      report('3b. The other tab\'s newer text is not called open here', older !== newer && list.length === 1 && !list[0].on, list);
      await one.click('.kept-card .kept-open'); await closed(one);
      report('3b. A click on it opens the newer text', await until(async () => (await now(one)) === newer, 2000));
      list = await home(one);
      report('3b. Now it is the open one, and there is still one map', list.length === 1 && list[0].on, list);
    });

    add('6. Enter in a field', async () => {
      const page = await tab(await context());
      await create(page, 'Enter'); await selectGoblin(page);
      await page.click('#prop-label'); await page.keyboard.press('Control+a'); await page.keyboard.type('Snik'); await page.keyboard.press('Enter'); await page.keyboard.press('b');
      const s = await ev(page, () => ({ tool: Gridwalk.Editor.state.tool, label: Gridwalk.Editor.level().objects.at(-1).props.label, focus: document.activeElement.id }));
      report('6. After Enter in Label, B picks the Brush and the name stays as typed', s.tool === 'brush' && s.label === 'Snik' && s.focus === 'cv', s);
      await page.keyboard.press('Control+z');
      report('6. One Undo takes the name back, and the goblin stays', (await ev(page, () => Gridwalk.Editor.level().objects.at(-1).props.label)) === 'Goblin 1');
      await ev(page, () => { const o = Gridwalk.Editor.level().objects.at(-1); Gridwalk.Editor.setTool('select'); Gridwalk.Editor.select({ kind: 'object', ids: [o.id] }); });
      await page.click('#prop-x'); await page.keyboard.press('Control+a'); await page.keyboard.type('5'); await page.keyboard.press('Enter'); await page.keyboard.press('b');
      const n = await ev(page, () => ({ tool: Gridwalk.Editor.state.tool, x: Gridwalk.Editor.level().objects.at(-1).x }));
      report('6. A number field does the same', n.tool === 'brush' && n.x === 5, n);
    });

    add('7. Undo and Redo by key in Walk', async () => {
      const page = await tab(await context());
      await create(page, 'Walk'); await place(page, 3); const all = await goblins(page);
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive());
      const seen = [];
      for (const key of ['Control+z', 'Control+z', 'Control+y', 'Control+Shift+Z']) { await page.keyboard.press(key); seen.push(await goblins(page)); }
      report('7. Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z undo and redo while walking', seen.join() === [all - 1, all - 2, all - 1, all].join(), seen);
      report('7. Walk goes on', await ev(page, () => Gridwalk.Raycaster.isActive()));
      await page.keyboard.press('?'); await page.waitForSelector('#modalRoot .modal'); await page.keyboard.press('Control+z');
      report('7. With a window open over Walk, Ctrl+Z changes nothing', (await goblins(page)) === all);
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
