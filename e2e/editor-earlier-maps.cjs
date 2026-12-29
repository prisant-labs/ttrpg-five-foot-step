// The earlier maps: starting a second map must not lose the first. Drives the page with real clicks and keys against the real localStorage and
// IndexedDB: the owner's case (first map edited, and untouched), reload and Continue, two tabs, an autosave left by 0.7.1, storage that is full, blocked,
// slow, cleared, or refuses later (for the autosave slot and for the kept maps separately), the list's Remove, and the limit on untouched maps.
// The rules themselves are tested without a browser in tests/earlier-maps.test.ts.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// EARLIER_SHOTS names a folder for the screenshots (default e2e/out). EARLIER_ONLY runs the checks whose name matches this pattern.
const fs = require('fs');
const E2E = require('./browser.cjs');
const SHOTS = (process.env.EARLIER_SHOTS || 'e2e/out').replace(/[\\/]$/, '');
const DB = 'gridwalk-kept-maps', SLOT = 'gridwalk.autosave.v1';

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

// Runs in the page before the editor's code, on every load. The switches are kept in sessionStorage, so they hold for a reload too.
//   slot: true makes every localStorage write throw, as a full disk does.
//   db: "full" refuses every write to the kept maps; "slow" keeps each write from finishing until the switch changes: to "" and the write
//       lands, to "full" and it is refused after all.
//   blocked: IndexedDB cannot be opened at all.
function switches(start) {
  const S = window.__sw = Object.assign({ slot: false, db: '', blocked: false }, start);
  try { Object.assign(S, JSON.parse(sessionStorage.getItem('sw') || '{}')); } catch (e) { /* none set */ }
  const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (S.slot && this === window.localStorage) throw quota(); return set.call(this, k, v); };
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if (S.db === 'full') throw quota();
    const r = put.apply(this, a), store = this;
    // A transaction with work left does not finish, so asking for one more count holds it open.
    const spin = () => { try { if (S.db === 'slow') store.count().onsuccess = spin; else if (S.db === 'full') store.transaction.abort(); } catch (e) { /* the page is closing, or the transaction has ended */ } };
    if (S.db === 'slow') spin();
    return r;
  };
  if (S.blocked) IDBFactory.prototype.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
}

(async () => {
  const browser = await E2E.launch();
  const errors = [], open = [];
  const started = Date.now();
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    async function context(start) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      open.push(ctx);
      await ctx.addInitScript(switches, start || {});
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
    const fresh = async (start) => tab(await context(start));
    const ev = (page, fn, arg) => page.evaluate(fn, arg);
    const sw = (page, s) => ev(page, (x) => { Object.assign(window.__sw, x); }, s);
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    async function until(fn, ms = 6000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await pause(40); } }
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    /** Fill in the picker that is open and press Create map, as a DM does. */
    async function create(page, name, setting = 'dungeon') {
      await page.click('.picker-settings .setting-card[data-setting="' + setting + '"]');
      await page.fill('#new-name', name); await page.fill('#new-seed', name);
      await page.click('#new-create');
      await page.waitForFunction((n) => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.name === n, name);
    }
    const newMap = async (page) => { await page.click('#btnFile'); await page.click('#btnNew'); };
    /** Draw a room with the Room tool and the mouse. It leaves the autosave timer running. */
    async function drawRoom(page, shift = 0) {
      await ev(page, () => Gridwalk.UI.focusMap());
      await page.keyboard.press('m');
      const b = await page.locator('#cv').boundingBox(), x = b.x + b.width / 2 + shift, y = b.y + b.height / 2;
      const before = await ev(page, () => Gridwalk.History.sizes().undo);
      await page.mouse.move(x - 40, y - 40); await page.mouse.down(); await page.mouse.move(x + 20, y + 20, { steps: 3 }); await page.mouse.move(x + 60, y + 60, { steps: 3 }); await page.mouse.up();
      await page.waitForFunction((n) => Gridwalk.History.sizes().undo > n, before);
    }
    const now = (page) => ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
    const openName = (page) => ev(page, () => Gridwalk.Editor.state.map.name);
    const slot = (page) => ev(page, (k) => localStorage.getItem(k), SLOT);
    const slotName = async (page) => { const t = await slot(page); return t ? JSON.parse(t).name : null; };
    /** Everything in the store, read past the editor. */
    const stored = (page) => ev(page, (name) => new Promise((resolve) => {
      const rq = indexedDB.open(name);
      rq.onupgradeneeded = () => rq.transaction.abort(); // not made yet: do not make it here
      rq.onerror = (e) => { e.preventDefault(); resolve([]); };
      rq.onsuccess = () => {
        const db = rq.result, tx = db.transaction(['info', 'docs']), out = [];
        tx.objectStore('info').getAll().onsuccess = (e) => { for (const i of e.target.result) tx.objectStore('docs').get(i.id).onsuccess = (d) => out.push({ ...i, doc: d.target.result }); };
        tx.oncomplete = () => { db.close(); resolve(out); };
      };
    }), DB);
    const names = async (page) => (await stored(page)).sort((a, b) => b.changedAt - a.changedAt).map((m) => m.name);
    /** Put a record in the store past the editor. */
    const plant = (page, maps) => ev(page, ([name, maps]) => new Promise((done) => {
      const rq = indexedDB.open(name);
      rq.onsuccess = () => { const db = rq.result, tx = db.transaction(['info', 'docs'], 'readwrite'); for (const { doc, ...info } of maps) { tx.objectStore('info').put(info); tx.objectStore('docs').put(doc, info.id); } tx.oncomplete = () => { db.close(); done(); }; };
    }), [DB, maps]);
    /** The open map reached the autosave slot; the open map reached the store. */
    const saved = (page) => until(async () => (await slot(page)) === (await now(page)));
    const recorded = (page) => until(async () => { const doc = await now(page); return (await stored(page)).some((m) => m.doc === doc); });
    const dialog = (page) => ev(page, () => { const r = document.getElementById('modalRoot'); return { title: r.hidden ? '' : ((r.querySelector('h1') || {}).textContent || '').replace(/\u00a0/g, ' '), text: r.hidden ? '' : r.innerText, focus: (document.activeElement || {}).textContent }; });
    const banner = (page) => ev(page, () => [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | '));
    /** Short messages show on the status bar for four seconds. */
    const flash = (page) => ev(page, () => document.getElementById('status').textContent);
    const status = (page) => ev(page, () => document.getElementById('stSave').textContent);
    async function cards(page) {
      await page.waitForFunction(() => document.querySelector('.kept-card') || document.querySelector('.modal.home.empty'));
      return ev(page, () => [...document.querySelectorAll('.kept-card')].map((c) => ({ name: c.querySelector('strong').textContent.replace(/\u00a0/g, ' '), text: c.innerText.replace(/\s+/g, ' '), on: c.classList.contains('on') })));
    }
    const fromMenu = async (page) => { await page.click('#btnFile'); await page.click('#btnHome'); return cards(page); };
    const card = (name) => '.kept-card:has(strong:text-is("' + name + '"))';
    const answer = (page, text) => page.click('#modalRoot .foot button:has-text("' + text + '")');
    const listed = (page) => until(async () => (await dialog(page)).title === 'Home');
    const isQuestion = (q) => q.title === 'Go on without keeping your map?' && q.focus === 'Cancel';

    const checks = [];
    const add = (name, fn) => checks.push({ name, fn });

    for (const edited of [true, false]) {
      const which = edited ? 'first map edited' : 'first map untouched';
      add('1. The lost map, ' + which, async () => {
        const page = await fresh();
        await create(page, 'Tavern A', 'tavern');
        if (edited) { await drawRoom(page); await saved(page); }
        const first = await now(page);
        await newMap(page);
        await create(page, 'Dungeon B');
        await drawRoom(page); await saved(page);
        const second = await now(page);
        await E2E.reloadEditor(page);
        const there = await page.waitForSelector('#new-earlier:visible', { timeout: 3000 }).then(() => true, () => false);
        report('1. After a second map, an edit and a reload, the picker offers Earlier maps beside Continue (' + which + ')', there && /Continue “Dungeon B”/.test((await dialog(page)).text), (await dialog(page)).text.slice(-120));
        if (!there) { report('1. The first map can be opened again (' + which + ')', false, { autosave: await slotName(page) }); return; }
        await page.click('#new-earlier');
        const list = await cards(page);
        report('1. The list shows both maps, newest first' + (edited ? '' : ', and says the first was not edited'), list.map((c) => c.name).join() === 'Dungeon B,Tavern A' && /Not edited/.test(list[1].text) === !edited, list);
        await page.click(card('Tavern A') + ' .kept-open'); await closed(page);
        report('1. A click opens the first map exactly as it was (' + which + ')', (await now(page)) === first);
        await fromMenu(page); await page.click(card('Dungeon B') + ' .kept-open'); await closed(page);
        report('1. The second map comes back the same way, edits included', (await now(page)) === second);
        await pause(300);
        report('1. Looking at both maps left two records', (await stored(page)).length === 2, await names(page));
      });
    }

    add('2. Reload, Continue, edit, three times', async () => {
      const page = await fresh();
      await create(page, 'Again'); await drawRoom(page); await saved(page); await recorded(page);
      for (let i = 1; i <= 3; i++) {
        await E2E.reloadEditor(page);
        await page.click('#modalRoot button:has-text("Continue")'); await closed(page);
        await drawRoom(page, i * 60); await saved(page); await recorded(page);
      }
      const all = await stored(page);
      report('2. Reload, Continue and an edit, three times, leave one record with the last edit in it', all.length === 1 && all[0].doc === (await now(page)), all.map((m) => [m.name, m.rev]));
      await E2E.reloadEditor(page); await page.click('#modalRoot button:has-text("Continue")'); await pause(400);
      const same = await stored(page);
      report('2. Continue alone changes nothing in the store', same.length === 1 && same[0].rev === all[0].rev && same[0].changedAt === all[0].changedAt, same.map((m) => [m.rev, m.changedAt]));
    });

    add('3. Two tabs', async () => {
      const ctx = await context(), one = await tab(ctx), two = await tab(ctx);
      await create(one, 'Left'); await create(two, 'Right');
      for (let i = 0; i < 3; i++) { await drawRoom(one, i * 60); await recorded(one); await drawRoom(two, i * 60); await recorded(two); }
      const all = await stored(one), l = await now(one), r = await now(two);
      report('3. Two tabs with two maps keep two records, each with its own last edit', all.length === 2 && all.some((m) => m.doc === l) && all.some((m) => m.doc === r), all.map((m) => [m.name, m.rev]));
      // The two notes about the autosave arrive one after the other: give this tab the text first and the note later.
      await saved(one); await saved(two);
      const slotWas = await slot(two), noteKey = 'gridwalk.autosave.kept.v1', note = await ev(two, (k) => localStorage.getItem(k), noteKey);
      await ev(one, ([k, n]) => { localStorage.setItem(n, localStorage.getItem(n).replace(/"check":"[^"]*"/, '"check":"late"')); }, [SLOT, noteKey]);
      await ev(one, () => Gridwalk.Editor.setProp(null, 'name', 'Left')); await drawRoom(one, 200); await ev(one, () => { Gridwalk.IO.flushAutosave(); });
      await ev(one, ([k, v]) => localStorage.setItem(k, v), [noteKey, note]);
      await pause(1200);
      const pair = await stored(one);
      report('3. A tab that reads the autosave before its note arrives makes no second copy', slotWas !== null && pair.length === 2, pair.map((m) => [m.id, m.name, m.rev]));
      await saved(two); await drawRoom(two, 220); await saved(two); await recorded(two);
      const three = await tab(ctx); await three.click('#modalRoot button:has-text("Continue")'); await closed(three);
      await drawRoom(three, -120); await recorded(three); await drawRoom(two, -180); await recorded(two);
      const after = await stored(one), a = await now(two), b = await now(three);
      report('3. The same map continued in another tab and edited in both becomes two maps, and neither edit is lost', after.length === 3 && after.some((m) => m.doc === a) && after.some((m) => m.doc === b), after.map((m) => [m.name, m.rev]));
    });

    add('4. The upgrade from 0.7.1', async () => {
      const page = await fresh();
      await create(page, 'From 0.7.1'); await drawRoom(page); await saved(page);
      const old = await slot(page);
      // What 0.7.1 leaves behind: the slot, no note beside it and no store.
      const p = await tab(await context(), (x) => x.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(k, v); } }, [SLOT, old]));
      report('4. An autosave from 0.7.1 is copied to the store at start, before anything is clicked', await until(async () => { const s = await stored(p); return s.length === 1 && s[0].doc === old && s[0].untouched === false; }), await names(p));
      await create(p, 'Newer'); await drawRoom(p); await saved(p); await recorded(p);
      await E2E.reloadEditor(p); await pause(300); await E2E.reloadEditor(p); await pause(300);
      const all = await stored(p);
      report('4. The first map made after the upgrade does not cost the old one, and reloads add no copies', all.length === 2 && all.some((m) => m.doc === old), all.map((m) => m.name));
    });

    add('5. The autosave slot is full, the store works', async () => {
      const page = await fresh();
      await create(page, 'Slot full'); await sw(page, { slot: true }); await drawRoom(page);
      await until(async () => (await banner(page)) !== '');
      report('5. The 0.7.1 banner and status text show', /^Autosave has stopped, because this browser's storage is full\. Save the map to a file to keep your changes\.$/.test(await banner(page)) && /autosave is not working/.test(await status(page)), [await banner(page), await status(page)]);
      await newMap(page);
      const q = await dialog(page);
      report('5. New map asks the 0.7.1 question, with the keyboard on Cancel', isQuestion(q), q);
      await page.keyboard.press('Enter');
      report('5. Enter keeps the map', (await openName(page)) === 'Slot full' && (await dialog(page)).title === '');
      report('5. The store kept the map all the same', await recorded(page));
    });

    add('6. The store is full, the slot works', async () => {
      const page = await fresh();
      await create(page, 'Kept before'); await drawRoom(page); await recorded(page);
      await newMap(page); await create(page, 'Too much'); await recorded(page);
      await sw(page, { db: 'full' }); await drawRoom(page);
      await until(async () => (await banner(page)) !== '');
      report('6. One banner says the storage is full and what to do', (await banner(page)) === 'This browser\'s storage is full, so it will not keep this map once you open another. Save this map to a file, or make room: choose File, then Home, and remove some.', await banner(page));
      await page.click('.toast'); await drawRoom(page, 90); await saved(page); await pause(200);
      report('6. The next edit says nothing more, and still goes into the autosave', (await banner(page)) === '' && (await slotName(page)) === 'Too much', [await banner(page), await slotName(page)]);
      await newMap(page);
      const q = await dialog(page);
      report('6. New map asks the 0.7.1 question, with the keyboard on Cancel', isQuestion(q), q);
      await page.keyboard.press('Enter');
      await fromMenu(page);
      report('6. The list says why no more maps are kept', /storage is full, so it cannot keep any more maps/.test((await dialog(page)).text), (await dialog(page)).text.slice(0, 200));
      await sw(page, { db: '' }); // removing a map makes room
      await page.click(card('Kept before') + ' .kept-remove'); await answer(page, 'Remove');
      report('6. After a map is removed the open map is kept, without another edit', await recorded(page) && (await stored(page)).length === 1, await names(page));
      await listed(page); await page.keyboard.press('Escape');
      await newMap(page);
      report('6. Then nothing asks any more, and the picker says the map stays', (await dialog(page)).title === 'Pick a setting' && /Yours stays in this browser/.test(await page.locator('.picker-warn').innerText()), (await dialog(page)).title);
    });

    add('7. The store is blocked, the slot works', async () => {
      const page = await fresh({ blocked: true });
      report('7. A first visit shows no banner and no Earlier maps button', (await banner(page)) === '' && !(await page.isVisible('#new-earlier')), await banner(page));
      await create(page, 'Only one'); await pause(300);
      report('7. A starter layout nobody edited brings no banner', (await banner(page)) === '', await banner(page));
      await drawRoom(page); await saved(page); await until(async () => (await banner(page)) !== '');
      report('7. After the first edit one banner says so in plain words', (await banner(page)) === 'This browser will not keep this map once you open another, because it is blocking storage. Save this map to a file first.', await banner(page));
      await newMap(page);
      const q = await dialog(page);
      report('7. New map asks first', isQuestion(q), q);
      await answer(page, 'New map anyway');
      report('7. The picker does not promise to keep the map', /Save it first if you want to keep\sit/.test(await page.locator('.picker-warn').innerText()), await page.locator('.picker-warn').innerText());
      await create(page, 'Second'); await drawRoom(page);
      report('7. After "New map anyway" the second map gets the autosave, as in 0.7.1', await saved(page) && (await slotName(page)) === 'Second', await slotName(page));
      // A reload, and a new map without Continue: nobody agreed to lose "Second".
      await E2E.reloadEditor(page);
      await create(page, 'Third'); await drawRoom(page);
      await until(async () => (await banner(page)) !== '');
      report('7. A map nobody agreed to lose keeps the autosave, and the banner names it and the way out', (await slotName(page)) === 'Second' && /^Autosave is not working for this map, because this browser has room for only one map and is still keeping “Second”\. .* remove “Second”\.$/.test(await banner(page)) && /autosave is not working/.test(await status(page)), [await slotName(page), await banner(page), await status(page)]);
      await page.click('.toast');
      const list = await fromMenu(page);
      report('7. That map is in the list', list.some((c) => c.name === 'Second'), list);
      await page.click(card('Second') + ' .kept-remove'); await answer(page, 'Remove');
      report('7. Once the DM removes it, the open map gets the autosave', await until(async () => (await slotName(page)) === 'Third') && await until(async () => !/not working/.test(await status(page))), [await slotName(page), await status(page)]);
    });

    add('7b. The store is blocked, and the map was saved to a file', async () => {
      const page = await fresh({ blocked: true });
      await create(page, 'On file'); await drawRoom(page); await saved(page);
      await until(async () => (await banner(page)) !== ''); await page.click('.toast');
      const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
      report('7b. The map went to a file', /\.json$/.test(file.suggestedFilename()), file.suggestedFilename());
      await newMap(page);
      report('7b. New map asks nothing, because the file has the map', (await dialog(page)).title === 'Pick a setting', (await dialog(page)).title);
      await create(page, 'Next one'); await drawRoom(page);
      report('7b. The next map gets the autosave, as in 0.7.1', await until(async () => (await slotName(page)) === 'Next one', 3000), await slotName(page));
      await pause(1800);
      report('7b. No banner says the map in the file is at risk', !/On file/.test(await banner(page)), await banner(page));
    });

    add('7c. The File menu while the first map is being kept', async () => {
      const page = await fresh({ db: 'slow' });
      await create(page, 'First'); await page.click('#btnFile');
      const rows = () => ev(page, () => [...document.querySelectorAll('#fileMenu .mi')].filter((b) => b.offsetParent).map((b) => b.id + '@' + Math.round(b.getBoundingClientRect().top)).join(' '));
      const before = await rows();
      await sw(page, { db: '' }); await recorded(page); await pause(200);
      report('7c. No row moves while the menu is open', /btnHome/.test(before) && (await rows()) === before, [before, await rows()]);
      await page.keyboard.press('Escape');
      report('7c. Home lists the map the next time the menu opens', (await fromMenu(page)).some((c) => c.name === 'First'));
    });

    add('8. A slow store', async () => {
      const page = await fresh();
      await create(page, 'Old map'); await recorded(page);
      await sw(page, { db: 'slow' }); await drawRoom(page); await saved(page);
      const old = await now(page);
      await newMap(page);
      report('8. New map asks nothing while the save is on its way: the autosave holds the map', (await dialog(page)).title === 'Pick a setting', (await dialog(page)).title);
      await create(page, 'New map'); await drawRoom(page); await pause(1300);
      report('8. The new map does not take the autosave while the old map is on its way', (await slot(page)) === old, await slotName(page));
      report('8. After a bounded wait the DM is told that the new map is not kept yet', await until(async () => /^This browser is slow to store “Old map”/.test(await banner(page)), 4000), await banner(page));
      await sw(page, { db: '' });
      report('8. Once the store answers, the new map gets the autosave by itself and the status is normal again', await saved(page) && await until(async () => !/not working/.test(await status(page))), [await slotName(page), await status(page)]);
      report('8. Both maps are in the store', await recorded(page) && (await stored(page)).some((m) => m.doc === old), await names(page));
    });

    add('8b. The page is closed while the store is slow', async () => {
      const ctx = await context(), page = await tab(ctx);
      await create(page, 'Old map'); await recorded(page);
      await sw(page, { db: 'slow' }); await drawRoom(page); await saved(page);
      const old = await now(page);
      await newMap(page); await create(page, 'New map'); await drawRoom(page); await pause(1000);
      await page.close();
      const again = await tab(ctx);
      report('8b. The old map is whole after the page was closed in that window', (await slot(again)) === old && await until(async () => (await stored(again)).some((m) => m.doc === old)), [await slotName(again), await names(again)]);
      report('8b. Its record was caught up, not doubled', (await names(again)).filter((n) => n === 'Old map').length === 1, await names(again));
      await again.click('#modalRoot button:has-text("Continue")'); await closed(again);
      report('8b. Continue opens it', (await now(again)) === old);
    });

    add('9. A write refused after the new map was made', async () => {
      const page = await fresh();
      await create(page, 'First'); await recorded(page);
      await sw(page, { db: 'slow' }); await drawRoom(page); await saved(page);
      const first = await now(page);
      await newMap(page); await create(page, 'Second');
      report('9. The new map opened without a question or a banner', (await banner(page)) === '', await banner(page));
      await sw(page, { db: 'full' }); // the write that was on its way is undone, and every retry fails
      await until(async () => (await banner(page)) !== '');
      report('9. The banner names the map that could not be stored and says where it is', /^This browser could not store “First”, because .* It is still under File, then Home, until you close this page\. Open it there and save it to a file\.$/.test(await banner(page)), await banner(page));
      await drawRoom(page); await pause(1400);
      report('9. The first map keeps the autosave, and the second does not write over it', (await slot(page)) === first, await slotName(page));
      report('9. The DM hears that the open map is not kept either', /still keeping “First”/.test(await banner(page)) && /autosave is not working/.test(await status(page)), [await banner(page), await status(page)]);
      const list = await fromMenu(page);
      report('9. The first map is in the list, marked as only in the autosave, because a reload would still offer it', list.some((c) => c.name === 'First' && /Only in the autosave/.test(c.text)), list);
      await page.click(card('First') + ' .kept-open');
      await until(async () => (await dialog(page)).title !== 'Home');
      report('9. Opening it asks first, because the open map has changes that are kept nowhere', isQuestion(await dialog(page)), await dialog(page));
      await answer(page, 'Open anyway'); await closed(page);
      report('9. It opens whole', (await now(page)) === first);
      await sw(page, { db: '' }); await drawRoom(page, 120);
      report('9. When the store takes maps again, both are kept', await recorded(page) && await until(async () => (await stored(page)).some((m) => m.name === 'Second' && !m.untouched)), (await stored(page)).map((m) => [m.name, m.untouched]));
    });

    add('10. Remove', async () => {
      const page = await fresh();
      await create(page, 'Stay'); await drawRoom(page); await recorded(page);
      await newMap(page); await create(page, 'Go away'); await drawRoom(page); await saved(page); await recorded(page);
      await newMap(page); await create(page, 'Open one'); await recorded(page);
      const list = await fromMenu(page);
      report('10. The open map is marked Open now and has no Remove', list[0].name === 'Open one' && list[0].on && /Open now/.test(list[0].text) && !/Remove/.test(list[0].text) && list.filter((c) => /Remove/.test(c.text)).length === 2, list);
      await page.focus(card('Go away') + ' .kept-remove'); await page.keyboard.press('Enter');
      const q = await dialog(page);
      report('10. Remove asks, with the keyboard on Cancel', q.title === 'Remove “Go away”?' && q.focus === 'Cancel', q);
      await page.keyboard.press('Enter'); await listed(page);
      const back = await cards(page);
      const place = () => ev(page, () => { const a = document.activeElement, c = a.closest('.kept-card'); return (c ? c.querySelector('strong').textContent.replace(/\u00a0/g, ' ') : '') + ' ' + a.className; });
      report('10. Enter keeps the map, and the list comes back with the keyboard on the same Remove', back.length === 3 && /^Go away .*kept-remove/.test(await place()), await place());
      await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
      report('10. Esc keeps it too, and goes back to the same place', await listed(page) && (await cards(page)).length === 3 && /^Go away .*kept-remove/.test(await place()), await place());
      await page.click(card('Go away') + ' .kept-remove'); await answer(page, 'Remove'); await listed(page);
      report('10. Yes removes that map and no other', (await cards(page)).map((c) => c.name).join() === 'Open one,Stay' && (await names(page)).join() === 'Open one,Stay', await cards(page));
      report('10. The keyboard is on the map that took its place, not at the top of the list', /^Stay kept-open/.test(await place()), await place());
      await E2E.reloadEditor(page); await page.waitForSelector('#new-earlier:visible'); await pause(300);
      report('10. It does not come back through Continue or at the next start', !/Go away/.test((await dialog(page)).text) && !(await names(page)).includes('Go away'), await names(page));
    });

    add('11. The limit of 10 untouched maps', async () => {
      const page = await fresh();
      await create(page, 'Worked on'); await drawRoom(page); await recorded(page);
      for (let i = 1; i <= 12; i++) { await newMap(page); await create(page, 'Try ' + i); await until(async () => (await names(page)).includes('Try ' + i)); }
      await until(async () => (await stored(page)).length === 11);
      report('11. The newest 10 untouched maps stay, and the edited map older than all of them stays too', (await names(page)).join() === [12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((n) => 'Try ' + n).concat('Worked on').join(), await names(page));
    });

    add('12. A healthy browser asks nothing new', async () => {
      const page = await fresh();
      await pause(300);
      report('12. A first visit shows no Earlier maps button', !(await page.isVisible('#new-earlier')));
      await page.click('#new-blank'); await page.click('#new-create'); await page.click('#btnFile'); await pause(200);
      report('12. The File menu has Home also while nothing is kept', await page.isVisible('#btnHome'));
      await page.keyboard.press('Escape');
      const other = await ev(page, () => { const m = JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Generators.sample('ship'))); m.name = 'From a file'; return JSON.stringify(m); });
      await newMap(page); await page.selectOption('#new-sample', 'ship'); await closed(page);
      await page.setInputFiles('#fileInput', { name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(other) }); await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'From a file');
      await pause(400);
      report('12. A blank canvas, a sample and an opened file that nobody edited are not kept', (await stored(page)).length === 0, await names(page));
      await drawRoom(page); await recorded(page); await newMap(page);
      report('12. New map opens at once, and says the map stays', (await dialog(page)).title === 'Pick a setting' && /Yours stays in this browser: to go back to it, choose File, then\sHome\./.test(await page.locator('.picker-warn').innerText()), await page.locator('.picker-warn').innerText());
      await page.keyboard.press('Escape');
      await ev(page, (text) => { Gridwalk.UI.focusMap(); const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } }); document.activeElement.dispatchEvent(e); }, other.replace('From a file', 'Pasted one'));
      report('12. A pasted map asks its usual question, and says the open map stays', (await dialog(page)).title === 'Load the pasted map?' && /Yours stays in this browser/.test((await dialog(page)).text), await dialog(page));
      await answer(page, 'Load it');
      report('12. The pasted map is kept at once', await until(async () => (await stored(page)).some((m) => m.name === 'Pasted one' && m.untouched)), await names(page));
      await ev(page, () => { location.hash = '#' + Gridwalk.Generators.encodeLink({ settingId: 'dungeon', seed: 'linked', width: 30, height: 20, levels: 1, density: 'normal', hazards: 'normal' }); });
      await page.waitForSelector('#modalRoot h1:has-text("Open the shared map?")');
      report('12. The share-link question says the open map stays', /Yours stays in this browser: to go back to it, choose File, then\sHome\./.test((await dialog(page)).text), (await dialog(page)).text);
      await pause(700); // Open it stands where Load it was just pressed: at once, that would be the second press of a double click
      await answer(page, 'Open it');
      report('12. The linked map is kept at once', await until(async () => (await stored(page)).filter((m) => m.untouched).length === 2), await names(page));
      report('12. No banner was shown', (await banner(page)) === '', await banner(page));
    });

    add('13. A kept map that will not open, and one from a newer version', async () => {
      const page = await fresh();
      await create(page, 'Fine'); await recorded(page);
      const doc = await now(page), odd = JSON.stringify({ ...JSON.parse(doc), name: 'Odd', settingId: 'moonbase', later: 1 });
      const base = { settingId: 'dungeon', rev: 4, changedAt: 5, untouched: false };
      await plant(page, [{ ...base, id: 'n', name: 'Newer', doc: JSON.stringify({ ...JSON.parse(doc), schemaVersion: 99, name: 'Newer' }) }, { ...base, id: 'b', name: 'Broken', doc: '{ not json' }, { ...base, id: 'o', name: 'Odd', settingId: 'moonbase', doc: odd }]);
      await fromMenu(page);
      await page.click(card('Newer') + ' .kept-open'); await until(async () => /Newer/.test(await banner(page)));
      const one = await banner(page); await page.click(card('Broken') + ' .kept-open'); await until(async () => /Broken/.test(await banner(page))); const two = await banner(page);
      report('13. Each says why it will not open, and both stay in the list', /^Could not open “Newer”\. .*newer build\. It stays in the list\.$/.test(one) && /^Could not open “Broken”\. It is damaged\. It stays in the list\.$/.test(two) && (await cards(page)).length === 4 && (await openName(page)) === 'Fine', [one, two]);
      await page.click(card('Odd') + ' .kept-open'); await closed(page); await pause(1200);
      const kept = (await stored(page)).find((m) => m.id === 'o');
      report('13. Opening a map from a newer version writes nothing', (await openName(page)) === 'Odd' && kept.doc === odd && kept.rev === 4 && kept.changedAt === 5, { rev: kept.rev, same: kept.doc === odd });
    });

    add('14. The pictures, and many maps', async () => {
      const page = await fresh();
      await create(page, 'The Gilded Flagon', 'tavern'); await drawRoom(page); await recorded(page);
      for (const [n, s] of [['Crypt of the Pale King', 'crypt'], ['Harbour district', 'village'], ['A map with a rather long name that has to be cut', 'castle'], ['Deep forest', 'forest'], ['Cellar', 'dungeon']]) {
        await newMap(page); const has = await page.locator('.setting-card[data-setting="' + s + '"]').count(); await create(page, n, has ? s : 'dungeon');
        if (n !== 'Deep forest') await drawRoom(page);
        await recorded(page);
      }
      const shot = (n) => page.screenshot({ path: SHOTS + '/earlier-' + n + '.png' });
      const pictures = () => page.waitForFunction(() => [...document.querySelectorAll('.kept-card canvas')].every((c) => c.width > 1));
      for (const [w, height] of [[1440, 900], [1100, 750]]) {
        await page.setViewportSize({ width: w, height }); await pause(200);
        await page.click('#btnFile'); await pause(200); await shot('menu-' + w); await page.keyboard.press('Escape');
        await fromMenu(page); await pictures(); await pause(150); await shot('dialog-' + w);
        await page.click(card('Harbour district') + ' .kept-remove'); await shot('remove-' + w); await page.keyboard.press('Escape'); await listed(page); await page.keyboard.press('Escape');
        await newMap(page); await pause(250); await shot('picker-' + w); await page.keyboard.press('Escape');
        await E2E.reloadEditor(page); await page.waitForSelector('#new-earlier:visible'); await pause(150); await shot('start-' + w);
        await page.click('#modalRoot button:has-text("Continue")'); await closed(page);
      }
      await E2E.reloadEditor(page); await page.waitForSelector('#new-earlier:visible');
      await page.click('#new-earlier'); await cards(page); await answer(page, 'Back');
      report('14. Back in the list goes back to the picker it was opened from', await until(async () => (await dialog(page)).title === 'Pick a setting', 1500), (await dialog(page)).title);
      await page.click('#new-earlier'); await cards(page); await page.keyboard.press('Escape');
      report('14. Esc goes back to that picker too', await until(async () => (await dialog(page)).title === 'Pick a setting', 1500), (await dialog(page)).title);
      await page.click('#new-earlier'); await cards(page); await page.click(card('Cellar') + ' .kept-open'); await closed(page); await pause(200);
      report('14. Opening a map from there does not bring the picker back', (await openName(page)) === 'Cellar' && (await dialog(page)).title === '', await dialog(page));
      await ev(page, () => Gridwalk.Editor.setProp(null, 'name', 'The Lost Library of Saint Orrin')); await saved(page);
      await page.setViewportSize({ width: 1000, height: 700 }); await E2E.reloadEditor(page); await page.waitForSelector('#new-earlier:visible');
      const at = await ev(page, () => { const box = document.querySelector('.picker-side').getBoundingClientRect(); return [...document.querySelectorAll('.picker-pair .btn')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent, bottom: Math.round(r.bottom), side: Math.round(box.bottom), in: r.bottom <= box.bottom && r.height < 60 && r.right <= box.right + 0.5 && b.scrollWidth <= b.clientWidth + 1 }; }); });
      report('14. In a window of 1000 by 700, Continue and Earlier maps are both in view without scrolling', at.length === 2 && at.every((b) => b.in), at);
      await shot('start-1000');
      await page.setViewportSize({ width: 1440, height: 900 });
      const doc = await ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Generators.sample('dungeon')));
      await plant(page, Array.from({ length: 100 }, (_, i) => ({ id: 'many' + i, name: 'Many ' + i, settingId: 'dungeon', rev: 1, changedAt: 1000 + i, untouched: false, doc })));
      await page.click('#new-earlier');
      const list = await cards(page); await pause(1500);
      const drawn = () => ev(page, () => [...document.querySelectorAll('.kept-card canvas')].filter((c) => c.width > 1).length);
      const first = await drawn();
      report('14. With 106 maps only the pictures in view are drawn', list.length === 106 && first >= 6 && first < 40, { cards: list.length, first });
      await ev(page, () => { const g = document.querySelector('.kept-grid'); g.scrollTop = g.scrollHeight; });
      report('14. Scrolling draws the ones that come into view', await until(() => ev(page, () => [...document.querySelectorAll('.kept-card canvas')].pop().width > 1)), await drawn());
    });

    add('15. A second map that is only on screen, with a slow store', async () => {
      const ctx = await context(), page = await tab(ctx);
      await create(page, 'One'); await recorded(page);
      await sw(page, { db: 'slow' }); await drawRoom(page); await saved(page);
      await newMap(page); await create(page, 'Two');
      for (let i = 0; i < 3; i++) await drawRoom(page, i * 60);
      const two = await now(page), asked = Date.now();
      await newMap(page);
      await until(async () => (await dialog(page)).title !== '', 5000);
      report('15. New map asks before it replaces a map that is kept nowhere yet, after a bounded wait', isQuestion(await dialog(page)) && Date.now() - asked < 4000, [await dialog(page), Date.now() - asked]);
      await page.keyboard.press('Enter');
      report('15. Enter keeps it on screen', (await openName(page)) === 'Two' && (await now(page)) === two, await openName(page));
      await sw(page, { db: '' }); await recorded(page); await saved(page);
      await newMap(page); await until(async () => (await dialog(page)).title !== '');
      report('15. Once the browser has it, New map opens at once and says so', (await dialog(page)).title === 'Pick a setting' && /Yours stays in this browser/.test(await page.locator('.picker-warn').innerText()), (await dialog(page)).title);
      // The same, but the save lands while the editor waits for it.
      await create(page, 'Three'); await recorded(page); await sw(page, { db: 'slow' }); await drawRoom(page); await saved(page); await newMap(page);
      await create(page, 'Four'); await drawRoom(page); const four = await now(page);
      await newMap(page); await pause(100);
      report('15. While the save is on its way, nothing is replaced', (await openName(page)) === 'Four' && (await dialog(page)).title === '', await dialog(page));
      await sw(page, { db: '' }); await until(async () => (await dialog(page)).title !== '');
      const safe = (await slot(page)) === four || (await stored(page)).some((m) => m.doc === four); // the autosave is enough: it holds this map until the store does
      report('15. A save that lands in that time needs no question', (await dialog(page)).title === 'Pick a setting' && safe, [(await dialog(page)).title, safe]);
    });

    add('16. The map on screen is removed or cleared elsewhere', async () => {
      for (const how of ['removed in another tab', 'storage cleared', 'only the kept maps deleted']) {
        const ctx = await context(), page = await tab(ctx);
        await create(page, 'Shared'); await drawRoom(page); await saved(page); await recorded(page);
        const doc = await now(page);
        if (how === 'removed in another tab') {
          const other = await tab(ctx); await create(other, 'Other'); await recorded(other);
          await fromMenu(other); await other.click(card('Shared') + ' .kept-remove'); await answer(other, 'Remove'); await until(async () => !(await names(other)).includes('Shared'));
        } else {
          await ev(page, (n) => new Promise((done) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = () => done(); }), DB);
          if (how === 'storage cleared') await ev(page, () => localStorage.clear());
        }
        await newMap(page); await create(page, 'Next'); await drawRoom(page); await saved(page); await recorded(page);
        const all = await stored(page);
        report('16. ' + how + ': the open map is saved again before the next one takes its place', all.filter((m) => m.name === 'Shared' && m.doc === doc).length === 1 && all.some((m) => m.name === 'Next'), await names(page));
        await ctx.close();
      }
    });

    add('17. Blocked storage: back to the map after "New map anyway"', async () => {
      const page = await fresh({ blocked: true });
      await create(page, 'Mine'); await drawRoom(page); await saved(page);
      const mine = await now(page);
      await newMap(page); await answer(page, 'New map anyway'); await page.click('#modalRoot button:has-text("Continue")'); await closed(page);
      await newMap(page); if (isQuestion(await dialog(page))) await answer(page, 'New map anyway');
      else { await create(page, 'Next'); await drawRoom(page); await pause(1300); }
      report('17. The map the DM went back to keeps the autosave', (await slot(page)) === mine, await slotName(page));
    });

    add('18. A map the store refused, opened again from the list', async () => {
      const page = await fresh();
      await create(page, 'First'); await recorded(page);
      await sw(page, { db: 'full' }); await drawRoom(page); await saved(page); await pause(200);
      await newMap(page); await answer(page, 'New map anyway'); await page.keyboard.press('Escape'); // First stays, and is let go
      await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
      await drawRoom(page, 60); await saved(page); // the answer no longer counts
      await sw(page, { db: 'slow' }); await newMap(page); if (isQuestion(await dialog(page))) await answer(page, 'New map anyway');
      await create(page, 'Second'); await drawRoom(page);
      const second = await now(page);
      await newMap(page); await until(async () => (await dialog(page)).title !== ''); await answer(page, 'New map anyway'); await create(page, 'Third');
      await sw(page, { db: 'full' }); await pause(400);
      await fromMenu(page); await page.click(card('Second') + ' .kept-open'); await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Second');
      report('18. The status bar says that it has unsaved changes', (await now(page)) === second && /^Unsaved changes/.test(await status(page)) && (await ev(page, () => Gridwalk.IO.isDirty())), await status(page));
      await newMap(page); await until(async () => (await dialog(page)).title !== '');
      report('18. New map asks before it replaces it', isQuestion(await dialog(page)), await dialog(page));
    });

    add('19. A store that worked before and is blocked after a reload', async () => {
      const page = await fresh();
      await create(page, 'Alpha'); await drawRoom(page); await saved(page); await recorded(page);
      const alpha = await now(page);
      await ev(page, () => sessionStorage.setItem('sw', '{"blocked":true}')); await E2E.reloadEditor(page);
      await create(page, 'Bravo'); await drawRoom(page); await until(async () => (await banner(page)) !== '');
      report('19. The map in the autosave is not given up, and the banner names it and both ways out', (await slot(page)) === alpha && /still keeping “Alpha”\. Save this map to a file .* remove “Alpha”\.$/.test(await banner(page)), [await slotName(page), await banner(page)]);
      await page.click('.toast');
      const list = await fromMenu(page);
      report('19. Its card says where it is', list.some((c) => c.name === 'Alpha' && /Only in the autosave/.test(c.text)), list);
      await page.click(card('Alpha') + ' .kept-remove'); await answer(page, 'Remove');
      report('19. Remove works as the banner says, and tells the truth', await until(async () => /Removed “Alpha”\. A stored copy may come back once this browser stops blocking storage\./.test(await flash(page))), await flash(page));
      report('19. The open map then gets the autosave', await until(async () => (await slotName(page)) === 'Bravo') && await until(async () => !/not working/.test(await status(page))), [await slotName(page), await status(page)]);
    });

    add('20. A share link opened at start', async () => {
      for (const blocked of [false, true]) {
        const ctx = await context(), page = await tab(ctx), say = blocked ? ' (storage blocked since)' : '';
        const hash = await ev(page, () => '#' + Gridwalk.Generators.encodeLink({ settingId: 'dungeon', seed: 'linked', width: 30, height: 20, levels: 1, density: 'normal', hazards: 'normal' }));
        await create(page, 'Tonight'); await drawRoom(page); await saved(page); await recorded(page);
        if (blocked) await ev(page, () => sessionStorage.setItem('sw', '{"blocked":true}'));
        const url = page.url().split('#')[0]; await page.goto('about:blank'); await page.goto(url + hash); await E2E.ready(page);
        const said = await until(async () => { const t = await flash(page); return /Opened the shared map/.test(t) && t; });
        report('20. The notice says the previous map is under Home' + say, /Your previous map is still available: choose File, then\sHome\./.test(said), said);
        await drawRoom(page); await pause(1300);
        report('20. It is there, also after the shared map was edited' + say, (await fromMenu(page)).some((c) => c.name === 'Tonight'), await dialog(page));
      }
    });

    const only = process.env.EARLIER_ONLY ? new RegExp(process.env.EARLIER_ONLY) : null;
    for (const c of checks.filter((x) => !only || only.test(x.name))) {
      try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String((e && e.message) || e).split('\n').slice(0, 3).join(' ')); }
      for (const ctx of open.splice(0)) await ctx.close().catch(() => {});
    }
  } finally { await browser.close(); }
  report('no unexpected console errors or page errors', errors.length === 0, errors.slice(0, 5));
  console.log('earlier maps on ' + E2E.name + ': ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
  if (failed) { console.log('EARLIER MAPS FAILED: ' + failed); process.exitCode = 1; }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
