// Home: the DM's maps as pictures, with New map, Open a file and the sample maps beside them. Drives the page with real clicks and keys against the real
// localStorage and IndexedDB: opening each kind of thing, the question when the open map is not safely kept (storage full, blocked or slow), Home opened from
// the picker, Remove, no maps, 60 maps, the keyboard, a sweep of every width for one-word last lines and for anything that sticks out, a double click (its second click must answer no question and touch
// no map), a store that is busy, answers late or never answers, and leaving Home while a map is still being kept.
// The rules about which maps are kept, and the kept maps' own cards, are in e2e/editor-earlier-maps.cjs.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// HOME_SHOTS names a folder for the screenshots (default e2e/out). HOME_ONLY runs the checks whose name matches this pattern. HOME_STEP is the sweep's step in pixels (10).
const fs = require('fs');
const E2E = require('./browser.cjs');
const { WIDE, sweep } = require('./text-fit.cjs');
const SHOTS = (process.env.HOME_SHOTS || 'e2e/out').replace(/[\\/]$/, '');
const STEP = Number(process.env.HOME_STEP) || 10;
const DB = 'gridwalk-kept-maps';
const SLOW = 'This browser is slow to answer, so no maps are listed yet: wait a little, or save your work to a file and reload the page.';

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

// Runs in the page before the editor's code, on every load. db: "full" refuses every write to the kept maps; "slow" keeps each write from finishing until the
// switch changes. blocked: IndexedDB cannot be opened at all.
function switches(start) {
  const S = window.__sw = Object.assign({ db: '', blocked: false }, start), put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if (S.db === 'full') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    const r = put.apply(this, a), store = this;
    const spin = () => { try { if (S.db === 'slow') store.count().onsuccess = spin; } catch (e) { /* the page is closing, or the transaction has ended */ } }; // a transaction with work left does not finish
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
    async function fresh(start) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      open.push(ctx);
      await ctx.addInitScript(switches, start || {});
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on('console', (m) => { if (!E2E.ignoreConsole(m) && m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await E2E.openEditor(page);
      return page;
    }
    const ev = (page, fn, arg) => page.evaluate(fn, arg);
    const sw = (page, s) => ev(page, (x) => { Object.assign(window.__sw, x); }, s);
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    async function until(fn, ms = 6000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await pause(40); } }
    const now = (page) => ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
    const openName = (page) => ev(page, () => Gridwalk.Editor.state.map.name);
    const title = (page) => ev(page, () => { const r = document.getElementById('modalRoot'); return r.hidden ? '' : r.querySelector('h1').textContent.replace(/\u00a0/g, ' '); });
    const titled = (page, t) => until(async () => (await title(page)) === t);
    const text = (page) => ev(page, () => document.getElementById('modalRoot').innerText.replace(/\s+/g, ' '));
    const focus = (page) => ev(page, () => { const a = document.activeElement, c = a.closest('.kept-card, .sample-card'); return (c ? c.querySelector('strong').textContent.replace(/\u00a0/g, ' ') + ' ' : '') + (a.id || a.className || a.textContent); });
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const answer = (page, t) => page.click('#modalRoot .foot button:has-text("' + t + '")');
    const card = (name) => '.kept-card:has(strong:text-is("' + name + '"))';
    const sample = (id) => '.sample-card[data-sample="' + id + '"] button';
    async function home(page) {
      await page.click('#btnFile'); await page.click('#btnHome');
      await page.waitForSelector('.modal.home');
      await until(() => ev(page, () => (document.querySelector('.kept-card') || document.querySelector('.modal.home.empty')) && !/Looking for|slow to answer/.test(document.getElementById('modalRoot').innerText)));
    }
    const asked = async (page, what) => {
      await titled(page, 'Go on without keeping your map?');
      const q = await ev(page, () => ({ title: document.querySelector('#modalRoot h1')?.textContent.replace(/\u00a0/g, ' '), text: document.querySelector('#modalRoot p')?.textContent, focus: document.activeElement.textContent }));
      return q.title === 'Go on without keeping your map?' && q.focus === 'Cancel' && q.text.startsWith(what + ' replaces the map you have open') ? true : q;
    };
    async function create(page, name, setting = 'dungeon') {
      await page.click('.picker-settings .setting-card[data-setting="' + setting + '"]');
      await page.fill('#new-name', name); await page.fill('#new-seed', name); await page.click('#new-create');
      await page.waitForFunction((n) => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.name === n, name);
    }
    /** An edit with the Room tool and the mouse. */
    async function drawRoom(page, shift = 0) {
      await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('m');
      const b = await page.locator('#cv').boundingBox(), x = b.x + b.width / 2 + shift, y = b.y + b.height / 2, before = await ev(page, () => Gridwalk.History.sizes().undo);
      await page.mouse.move(x - 40, y - 40); await page.mouse.down(); await page.mouse.move(x + 20, y + 20, { steps: 3 }); await page.mouse.move(x + 60, y + 60, { steps: 3 }); await page.mouse.up();
      await page.waitForFunction((n) => Gridwalk.History.sizes().undo > n, before);
    }
    const stored = (page) => ev(page, (name) => new Promise((resolve) => {
      const rq = indexedDB.open(name);
      rq.onupgradeneeded = () => rq.transaction.abort();
      rq.onerror = (e) => { e.preventDefault(); resolve([]); };
      rq.onsuccess = () => { const db = rq.result, tx = db.transaction(['info', 'docs']), out = []; tx.objectStore('info').getAll().onsuccess = (e) => { for (const i of e.target.result) tx.objectStore('docs').get(i.id).onsuccess = (d) => out.push({ ...i, doc: d.target.result }); }; tx.oncomplete = () => { db.close(); resolve(out); }; };
    }), DB);
    const recorded = (page) => until(async () => { const doc = await now(page); return (await stored(page)).some((m) => m.doc === doc); });
    /** Put n maps in the store past the editor. The names and the times cover what a card can say. */
    const plant = (page, n) => ev(page, ([name, n]) => new Promise((done) => {
      const G = Gridwalk.Generators, names = ['The Gilded Flagon', 'Crypt of the Pale King', 'Harbour district', 'A map with a rather long name that has to be cut', 'Deep forest', 'Cellar'], ago = [2, 51, 200, 1500, 4000, 60000, 700000];
      const docs = G.SAMPLES.map((s) => JSON.parse(Gridwalk.IO.toJSON(G.newMap(s.settingId, s.seed + '-kept', { levels: 1 }, s.name)))), rq = indexedDB.open(name);
      rq.onsuccess = () => {
        const db = rq.result, tx = db.transaction(['info', 'docs'], 'readwrite');
        for (let i = 0; i < n; i++) {
          const doc = { ...docs[i % docs.length], name: names[i % 6] + (i > 5 ? ' ' + i : '') };
          tx.objectStore('info').put({ id: 'p' + i, name: doc.name, settingId: doc.settingId, rev: 1, changedAt: Date.now() - (i < 7 ? ago[i] : 700000 + i) * 60000, untouched: i % 3 === 2 }); tx.objectStore('docs').put(JSON.stringify(doc), 'p' + i);
        }
        tx.oncomplete = () => { db.close(); done(); };
      };
    }), [DB, n]);
    /** Keep the store busy, as another tab does while it saves, until free(). */
    const hold = (page) => ev(page, (name) => new Promise((done) => {
      const rq = indexedDB.open(name);
      rq.onsuccess = () => { const db = rq.result, s = db.transaction(['info', 'docs'], 'readwrite').objectStore('info'), spin = () => { if (window.__hold) s.count().onsuccess = spin; else db.close(); }; window.__hold = true; spin(); done(); };
    }), DB);
    const free = (page) => ev(page, () => { window.__hold = false; });
    /** Double-click the middle of an element. under: first put the last button of the question that will open exactly there. Where it falls by itself depends on the window and the letters. */
    async function twice(page, sel, under) {
      await page.locator(sel).scrollIntoViewIfNeeded();
      const b = await page.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (under) await page.addStyleTag({ content: '#modalRoot .modal:not(.home) .foot button:last-child { position: fixed; left: ' + (x - 40) + 'px; top: ' + (y - 15) + 'px; width: 80px; height: 30px; }' });
      await page.mouse.dblclick(x, y, { delay: 40 });
      return [x, y];
    }
    const drawn = (page, sel) => ev(page, (s) => [...document.querySelectorAll(s + ' canvas')].map((c) => c.width > 1), sel);
    const bankOf = async (page) => ev(page, () => { const g = document.querySelector('.kept-grid').getBoundingClientRect(), s = document.querySelector('.home-samples').getBoundingClientRect(); return { left: g.right <= s.left, samplesTop: Math.round(s.top), h: window.innerHeight }; });

    const checks = [];
    const add = (name, fn) => checks.push({ name, fn });

    add('1. A first visit', async () => {
      const page = await fresh();
      report('1. The editor still starts with the setting picker', (await title(page)) === 'Pick a setting', await title(page));
      await page.keyboard.press('Escape'); await home(page);
      const t = await text(page);
      report('1. With no maps, Home has New map, Open a file, one sentence about where maps will be, and every sample', /^Home New map Open a file Your maps The maps you work on will appear here as pictures, newest first\. Sample maps The Sunken Keep/.test(t) && (await page.locator('.sample-card').count()) === (await ev(page, () => Gridwalk.Generators.SAMPLES.length)), t.slice(0, 220));
      report('1. The keyboard starts on New map', (await focus(page)) === 'home-new', await focus(page));
      report('1. The samples are drawn as pictures', await until(async () => (await drawn(page, '.sample-card')).slice(0, 10).every(Boolean)), await drawn(page, '.sample-card'));
      const looks = await ev(page, () => { const c = document.querySelector('.sample-card canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 40) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; });
      report('1. A sample\'s picture shows a map, not one flat colour', looks > 50, looks);
      await answer(page, 'Close'); await closed(page);
      report('1. Close hands the keyboard to the map', (await focus(page)) === 'cv', await focus(page));
    });

    add('2. Opening each kind of thing', async () => {
      const page = await fresh();
      await create(page, 'Mine', 'tavern'); await drawRoom(page); await recorded(page);
      const mine = await now(page);
      await home(page);
      report('2. The open map is marked', /Mine .*Open now/.test(await text(page)), await text(page));
      await page.click(sample('ship')); await closed(page);
      report('2. A sample opens whole, with no question', (await now(page)) === (await ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Generators.sample('ship')))), await openName(page));
      report('2. The message says what it is', /The Gilded Gull: Ship, 3 decks\./.test(await ev(page, () => document.getElementById('status').textContent)));
      await pause(300);
      report('2. A sample nobody edited is not kept, and the DM\'s own map is', (await stored(page)).map((m) => m.name).join() === 'Mine' && (await stored(page))[0].doc === mine, (await stored(page)).map((m) => m.name));
      await home(page); await page.click(card('Mine') + ' .kept-open'); await closed(page);
      report('2. A kept map opens exactly as it was', (await now(page)) === mine);
      await home(page);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#home-file')]);
      report('2. Open a file asks for a file, and Home is gone', (await title(page)) === '', await title(page));
      await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(mine.replace('"Mine"', '"From a file"')) });
      report('2. The file opens', await until(async () => (await openName(page)) === 'From a file'), await openName(page));
      await home(page); await page.click('#home-new');
      report('2. New map opens the setting picker', await titled(page, 'Pick a setting'), await title(page));
      await create(page, 'Brand new');
      await home(page); await page.click(card('Brand new') + ' .kept-open'); await closed(page);
      report('2. A click on the open map goes back to it', (await openName(page)) === 'Brand new');
    });

    add('3. Home opened from the picker', async () => {
      const page = await fresh();
      await create(page, 'Before'); await recorded(page);
      const start = async () => { await E2E.reloadEditor(page); await page.click('#new-earlier'); await titled(page, 'Home'); await page.waitForSelector('.kept-card'); };
      await start();
      report('3. The picker\'s Earlier maps button opens Home, with Back', /Back$/.test(await text(page)), (await text(page)).slice(-40));
      await page.click('#home-new');
      report('3. New map goes to the picker', await titled(page, 'Pick a setting'));
      await page.click('#new-earlier'); await page.waitForSelector('.kept-card'); await answer(page, 'Back');
      report('3. Back goes to the picker', await titled(page, 'Pick a setting'));
      await page.click('#new-earlier'); await page.waitForSelector('.kept-card'); await page.click(sample('crypt')); await closed(page); await pause(300);
      report('3. After a sample opens, the picker does not come back over it', (await title(page)) === '' && (await openName(page)) === 'The Hollow Tombs', [await title(page), await openName(page)]);
      await start();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#home-file')]); await pause(300);
      report('3. Nor does it come up under the file chooser', (await title(page)) === '', await title(page));
      await chooser.setFiles([]);
    });

    for (const how of ['blocked', 'full']) add('4. The open map is not kept, storage is ' + how, async () => {
      const page = await fresh({ blocked: how === 'blocked' }), say = ' (' + how + ')';
      if (how === 'full') { await create(page, 'Kept before'); await recorded(page); await page.click('#btnFile'); await page.click('#btnNew'); await sw(page, { db: 'full' }); }
      await create(page, 'Mine'); await drawRoom(page); await until(() => ev(page, () => !!document.querySelector('.toast'))); await page.click('.toast');
      const mine = await now(page);
      await home(page);
      report('4. Home says so' + say, (how === 'full' ? /This browser's storage is full, so it cannot keep any more maps\./ : /This browser is blocking storage, so it is not keeping your maps\./).test(await text(page)), (await text(page)).slice(0, 200));
      await page.screenshot({ path: SHOTS + '/home-' + how + '.png' });
      await page.click(sample('ship'));
      const q = await asked(page, 'The sample map “The Gilded Gull”');
      report('4. A sample asks first, with the keyboard on Cancel' + say, q === true, q);
      await page.keyboard.press('Enter'); await closed(page);
      report('4. Enter keeps the map' + say, (await now(page)) === mine);
      await home(page); await page.click('#home-new');
      const q2 = await asked(page, 'A new map');
      report('4. New map asks first' + say, q2 === true, q2);
      await page.keyboard.press('Escape'); await closed(page);
      if (how === 'full') {
        await home(page); await page.click(card('Kept before') + ' .kept-open');
        const q3 = await asked(page, 'The map “Kept before”');
        report('4. A kept map asks first' + say, q3 === true, q3);
        await page.keyboard.press('Escape'); await closed(page);
      }
      await home(page);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#home-file')]);
      await chooser.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(mine.replace('"Mine"', '"Other"')) });
      const q4 = await asked(page, 'The file other.json');
      report('4. A file asks first' + say, q4 === true, q4);
      await page.keyboard.press('Escape'); await closed(page);
      report('4. The map is untouched after every Cancel' + say, (await now(page)) === mine);
      if (how === 'full') { // the DM has already said yes once, so Home from that picker does not ask a second time
        await page.click('#btnFile'); await page.click('#btnNew'); await titled(page, 'Go on without keeping your map?'); await answer(page, 'New map anyway');
        await page.click('#new-earlier'); await page.waitForSelector('.kept-card');
      } else await home(page);
      await page.click(sample('ship'));
      if (how === 'blocked') { await titled(page, 'Go on without keeping your map?'); await answer(page, 'Open anyway'); }
      await closed(page);
      report('4. After one yes the sample opens' + say, (await openName(page)) === 'The Gilded Gull', await openName(page));
    });

    add('5. A slow store', async () => {
      const page = await fresh();
      await create(page, 'One'); await recorded(page);
      await sw(page, { db: 'slow' }); await drawRoom(page); await ev(page, () => Gridwalk.IO.flushAutosave());
      await page.click('#btnFile'); await page.click('#btnNew'); await create(page, 'Two'); await drawRoom(page);
      const two = await now(page);
      await page.click('#btnFile'); await page.click('#btnHome'); await page.waitForSelector('.modal.home');
      const at = Date.now();
      await page.click(sample('ship')); await pause(100);
      report('5. While the save is on its way, nothing is replaced', (await now(page)) === two, await openName(page));
      const q = await asked(page, 'The sample map “The Gilded Gull”');
      report('5. After a bounded wait the sample asks, because the map is only on screen', q === true && Date.now() - at < 4000, [q, Date.now() - at]);
      await page.keyboard.press('Enter'); await closed(page);
      report('5. Enter keeps it', (await now(page)) === two);
      await sw(page, { db: '' }); await recorded(page); await home(page); await page.click(sample('ship')); await closed(page);
      report('5. Once the browser has it, the sample opens without a question, and the map is kept', (await openName(page)) === 'The Gilded Gull' && (await stored(page)).some((m) => m.doc === two), await openName(page));
    });

    add('6. Remove', async () => {
      const page = await fresh();
      await create(page, 'Only one'); await recorded(page);
      await home(page); await page.click(sample('ship')); await closed(page); await home(page);
      await page.click(card('Only one') + ' .kept-remove');
      report('6. Remove asks, with the keyboard on Cancel', (await title(page)) === 'Remove “Only one”?' && (await ev(page, () => document.activeElement.textContent)) === 'Cancel', await title(page));
      await page.keyboard.press('Escape'); await titled(page, 'Home'); await page.waitForSelector('.kept-card');
      report('6. Cancel goes back to Home, on the same Remove button', await until(async () => /^Only one .*kept-remove/.test(await focus(page))) && (await stored(page)).length === 1, await focus(page));
      await page.click(card('Only one') + ' .kept-remove'); await answer(page, 'Remove');
      report('6. After the last map is removed, Home says where maps will be, and the keyboard is on New map', await until(async () => /will appear here/.test(await text(page))) && (await stored(page)).length === 0 && (await focus(page)) === 'home-new', [(await text(page)).slice(0, 120), await focus(page)]);
    });

    add('7. The keyboard', async () => {
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page); await page.keyboard.press('Escape');
      await page.focus('#btnFile'); await page.keyboard.press('Enter');
      for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
      report('7. Home is a row of the File menu that the arrows reach', (await focus(page)) === 'btnHome', await focus(page));
      await page.keyboard.press('Enter'); await page.waitForSelector('.kept-card');
      report('7. The keyboard starts on the newest map', await until(async () => /^The Gilded Flagon kept-open/.test(await focus(page))), await focus(page));
      const walk = [];
      for (const k of ['Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab']) { await page.keyboard.press(k); walk.push((await focus(page)).replace(/^btn small home-/, 'home-').replace(/btn small /, '')); }
      report('7. Tab goes from the buttons to the maps, card by card', walk.join() === 'home-jump,home-file,home-new,home-file,home-jump,The Gilded Flagon kept-open,The Gilded Flagon kept-remove,Crypt of the Pale King kept-open', walk);
      await page.keyboard.press('Enter'); await closed(page);
      report('7. Enter opens a map and hands the keyboard to it', (await openName(page)) === 'Crypt of the Pale King' && (await focus(page)) === 'cv', [await openName(page), await focus(page)]);
      const shows = () => ev(page, () => getComputedStyle(document.querySelector('.home-jump')).opacity);
      await home(page); const before = await shows();
      await page.focus('.home-jump'); const on = await shows(); await page.keyboard.press('Enter');
      report('7. On a wide window the Sample maps button shows when the keyboard reaches it, and goes to the first sample', before === '0' && on === '1' && /^The Sunken Keep/.test(await focus(page)), [before, on, await focus(page)]);
      await page.focus(sample('tower')); await page.keyboard.press('Space'); await closed(page);
      report('7. Space opens a sample', (await openName(page)) === 'The Leaning Spire', await openName(page));
      await home(page); await page.keyboard.press('Escape');
      report('7. Esc closes Home, and the map has the keyboard', (await title(page)) === '' && (await focus(page)) === 'cv', await focus(page));
    });

    add('8. Sixty maps', async () => {
      const page = await fresh();
      await plant(page, 60); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await pause(200);
      await page.click('#btnFile');
      const ms = await ev(page, async () => { const t = performance.now(); document.getElementById('btnHome').click(); while (document.querySelectorAll('.kept-card').length < 60) await new Promise((r) => setTimeout(r, 4)); return Math.round(performance.now() - t); });
      const left = await ev(page, async () => { // close it at once, and count the pictures drawn after that: the one on its way may still land
        const all = [...document.querySelectorAll('#modalRoot canvas')], n = () => all.filter((c) => c.width > 1).length;
        document.querySelector('#modalRoot .foot button').click(); const at = n(); await new Promise((r) => setTimeout(r, 1500)); return n() - at;
      });
      report('8. No more pictures are drawn after Home is closed', left <= 1, left);
      await home(page);
      report('8. Home opens at once with 60 maps', ms < 1000, ms); console.log('NOTE: 60 cards after ' + ms + ' ms');
      await pause(2500);
      const first = (await drawn(page, '.kept-card')).filter(Boolean).length, side = await bankOf(page);
      report('8. Only the pictures in view are drawn', first >= 6 && first < 40, first);
      report('8. The samples are beside the maps, in view, and drawn', side.left && side.samplesTop < 300 && (await drawn(page, '.sample-card')).slice(0, 4).every(Boolean), side);
      await ev(page, () => { const g = document.querySelector('.kept-grid'); g.scrollTop = g.scrollHeight; });
      report('8. Scrolling draws the pictures that come into view', await until(async () => (await drawn(page, '.kept-card')).pop()));
      await page.keyboard.press('Escape'); await page.setViewportSize({ width: 390, height: 844 }); await home(page); await pause(1200);
      const few = (await drawn(page, '.kept-card')).filter(Boolean).length;
      report('8. On a phone only the pictures in view are drawn too', few >= 2 && few < 20, few);
      await page.click('.home-jump');
      const top = await until(async () => { const b = await bankOf(page); return b.samplesTop > 0 && b.samplesTop < 400 && b; });
      report('8. There, Sample maps goes straight down to the samples and draws them', !!top && /^The Sunken Keep/.test(await focus(page)) && await until(async () => (await drawn(page, '.sample-card'))[0]), [await bankOf(page), await focus(page)]);
      await page.setViewportSize({ width: 1440, height: 900 });
      report('8. A window that grows draws what comes into view', await until(async () => (await drawn(page, '.kept-card')).filter(Boolean).length > few), few);
    });

    add('9. Every width', async () => {
      const states = [['no maps', {}, 0], ['no maps, storage blocked', { blocked: true }, 0], ['maps', {}, 7], ['maps, storage full', { db: 'full' }, 7]];
      for (const [name, start, n] of states) {
        const page = await fresh(start);
        if (n) { await sw(page, { db: '' }); await plant(page, n); await sw(page, start); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await page.click('#btnFile'); await page.click('#btnNew'); await create(page, 'The open map'); if (start.db) { await drawRoom(page); await until(() => ev(page, () => !!document.querySelector('.toast'))); await page.click('.toast'); } } else await page.keyboard.press('Escape');
        for (const [w, h] of n ? [[1440, 900], [1100, 750], [390, 844]] : []) { await page.setViewportSize({ width: w, height: h }); await home(page); await pause(900); await page.screenshot({ path: SHOTS + '/home-maps' + (start.db ? '-full' : '') + '-' + w + '.png' }); await page.keyboard.press('Escape'); }
        const windows = [['Home', () => home(page)]];
        if (n) windows.push(['the picker, which says where the open map stays', async () => { await page.click('#btnFile'); await page.click('#btnNew'); await titled(page, start.db ? 'Go on without keeping your map?' : 'Pick a setting'); await ev(page, () => { for (const el of document.querySelectorAll('.picker-body')) el.remove(); }); }]);
        if (n && !start.db) windows.push(['Remove', async () => { await home(page); await page.click(card('Harbour district') + ' .kept-remove'); }]);
        if (start.db) windows.push(['the question', async () => { await home(page); await page.click(sample('road')); await titled(page, 'Go on without keeping your map?'); }]);
        for (const [what, show] of windows) for (const wide of [false, true]) {
          await page.setViewportSize({ width: 1440, height: 900 }); await show();
          const seen = await sweep(page, { wide, step: STEP });
          report('9. ' + what + ' reads well from 330 to 1440 px wide: ' + name + (wide ? ', wider letters' : ''), seen.length === 0, seen.slice(0, 8));
          await page.keyboard.press('Escape'); if (what === 'Remove') { await titled(page, 'Home'); await page.keyboard.press('Escape'); }
        }
      }
    });

    add('10. The pictures', async () => {
      const page = await fresh();
      await page.keyboard.press('Escape');
      for (const n of [0, 3, 60]) {
        if (n) { await plant(page, n); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); }
        for (const [w, h] of [[1440, 900], [1100, 750], [390, 844]]) { await page.setViewportSize({ width: w, height: h }); await home(page); await pause(1800); await page.screenshot({ path: SHOTS + '/home-' + n + '-' + w + '.png' }); await page.keyboard.press('Escape'); }
      }
      report('10. The pictures for a person to look at were written', fs.existsSync(SHOTS + '/home-60-390.png'));
    });

    add('11. A double click on a card does not answer the question it opens', async () => {
      const page = await fresh();
      await create(page, 'Kept before'); await recorded(page); await page.click('#btnFile'); await page.click('#btnNew'); await sw(page, { db: 'full' });
      await create(page, 'Mine'); await drawRoom(page); await until(() => ev(page, () => !!document.querySelector('.toast'))); await page.click('.toast');
      const mine = await now(page), ASK = 'Go on without keeping your map?';
      await home(page); await twice(page, sample('ship')); await pause(300);
      report('11. The question about a sample stays open, also when the second click is beside it', (await title(page)) === ASK && (await now(page)) === mine, [await title(page), await openName(page)]);
      if (await title(page)) await page.keyboard.press('Escape');
      await home(page); const [x, y] = await twice(page, sample('ship'), true); await pause(300);
      report('11. With Open anyway right under the pointer, the map is still there and the question waits', (await title(page)) === ASK && (await now(page)) === mine, [await title(page), await openName(page)]);
      await pause(700); await page.mouse.click(x, y);
      report('11. A click after that is an answer', await until(async () => (await openName(page)) === 'The Gilded Gull', 2000), await openName(page));
    });

    add('12. A double click on Remove… does not remove the map', async () => {
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page); await page.keyboard.press('Escape');
      await home(page); const [x, y] = await twice(page, card('Harbour district') + ' .kept-remove', true); await pause(500);
      report('12. The question waits, and the map is still in the browser', (await title(page)) === 'Remove “Harbour district”?' && (await stored(page)).length === 3, [await title(page), (await stored(page)).map((m) => m.name)]);
      await pause(500); if (await title(page) !== 'Home') await page.mouse.click(x, y);
      report('12. A click after that removes it', await until(async () => (await stored(page)).length === 2, 2000), (await stored(page)).length);
    });

    add('13. A double click on a card does not draw on the map it opens', async () => {
      for (const [what, sel, name] of [['kept map', card('Mine') + ' .kept-open', 'Mine'], ['sample', sample('ship'), 'The Gilded Gull']]) {
        const page = await fresh();
        await create(page, 'Mine'); await recorded(page); await page.click('#btnFile'); await page.click('#btnNew'); await create(page, 'Two', 'tavern'); await recorded(page);
        const was = (await stored(page)).map((m) => m.name + m.doc).sort().join();
        await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('m'); await home(page); await twice(page, sel); await closed(page); await pause(1300);
        report('13. A ' + what + ' opens without a stray edit, and nothing new is kept', (await openName(page)) === name && (await ev(page, () => Gridwalk.History.sizes().undo)) === 0 && (await stored(page)).map((m) => m.name + m.doc).sort().join() === was, [await openName(page), await ev(page, () => Gridwalk.History.sizes().undo), (await stored(page)).map((m) => m.name)]);
        await drawRoom(page); report('13. After that the mouse draws on the ' + what, true);
      }
    });

    add('14. The store is busy when Home opens', async () => {
      const page = await fresh();
      await plant(page, 60); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await until(() => ev(page, () => Gridwalk.IO && true)); await pause(200);
      for (const w of [1440, 390]) {
        await page.setViewportSize({ width: w, height: 844 }); await hold(page);
        await page.click('#btnFile'); await page.click('#btnHome'); await pause(700);
        const t = await text(page); await page.screenshot({ path: SHOTS + '/home-busy-' + w + '.png' });
        report('14. Home says that it is looking, and does not ask for a click on a map that is not there, ' + w + ' px', /Looking for your maps…|slow to answer/.test(t) && !/Click one|will appear here/.test(t), t.slice(0, 200));
        if (w === 390) { const s = await bankOf(page); report('14. On a phone the samples wait below the window, so they do not jump away under a finger', s.samplesTop >= s.h, s); }
        await free(page);
        report('14. Then the maps are there, ' + w + ' px', await until(async () => (await page.locator('.kept-card').count()) === 60 && !/Looking for/.test(await text(page))), (await text(page)).slice(0, 200));
        await page.keyboard.press('Escape');
      }
    });

    add('15. Leaving Home while a map is on its way', async () => {
      for (const [what, sel] of [['a sample', sample('ship')], ['New map', '#home-new']]) for (const lands of [true, false]) {
        const page = await fresh(), say = ', ' + what + (lands ? ', and the save lands' : ', and the save never lands');
        await create(page, 'One'); await recorded(page); await sw(page, { db: 'slow' }); await drawRoom(page); await ev(page, () => Gridwalk.IO.flushAutosave());
        await page.click('#btnFile'); await page.click('#btnNew'); await create(page, 'Two'); await drawRoom(page); const two = await now(page);
        await page.click('#btnFile'); await page.click('#btnHome'); await page.click(sel);
        if (what === 'a sample' && !lands) { await pause(500); const t = await page.locator(sel).innerText(); report('15. While it waits, the card says why', /Keeping your map\sfirst…/.test(t), t); await page.screenshot({ path: SHOTS + '/home-waits.png' }); }
        await page.keyboard.press('Escape'); await closed(page); if (lands) await sw(page, { db: '' }); await pause(2300);
        report('15. Esc cancels the choice' + say, (await title(page)) === '' && (await now(page)) === two, [await title(page), await openName(page)]);
      }
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page); await create(page, 'Two'); await recorded(page); await home(page); await hold(page);
      await page.click(card('Harbour district') + ' .kept-open'); await pause(500);
      const t = await page.locator(card('Harbour district')).innerText(); report('15. A kept map that the store is slow to give says that it is opening', /Opening…/.test(t), t);
      await page.keyboard.press('Escape'); await closed(page); await free(page); await pause(800);
      report('15. Esc cancels the choice, a kept map', (await title(page)) === '' && (await openName(page)) === 'Two', [await title(page), await openName(page)]);
    });

    add('16. Short and narrow windows', async () => {
      const page = await fresh();
      await plant(page, 7); await E2E.reloadEditor(page); await page.keyboard.press('Escape');
      for (const [w, h] of [[844, 390], [330, 500], [390, 844], [900, 500], [1280, 600]]) {
        await page.setViewportSize({ width: w, height: h }); await home(page); await pause(200);
        const at = await ev(page, () => { const b = document.querySelector('.home-body'), r = document.querySelector('.home-body h2').getBoundingClientRect(); return { by: b.scrollTop, seen: r.top >= b.getBoundingClientRect().top }; });
        report('16. Home opens at the top, ' + w + 'x' + h, at.by === 0 && at.seen, at);
        const names = () => ev(page, () => [...document.querySelectorAll('.kept-card strong')].slice(0, 3).filter((s) => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 2).map((s) => s.textContent));
        const cut = await names();
        report('16. Ordinary names are whole, ' + w + 'x' + h, cut.length === 0, cut);
        const style = await page.addStyleTag({ content: WIDE }), cutWide = await names();
        report('16. Ordinary names are whole, wider letters, ' + w + 'x' + h, cutWide.length === 0, cutWide);
        await style.evaluate((s) => s.remove());
        if (h < 844) await page.screenshot({ path: SHOTS + '/home-opens-' + w + 'x' + h + '.png' });
        await page.keyboard.press('Escape');
      }
      for (const wide of [false, true]) { // with the wide letters a card is taller than the space it scrolls in
      if (wide) await page.addStyleTag({ content: WIDE + ' .kept-card strong { min-height: 2.4em; }' });
      await page.setViewportSize({ width: 844, height: 390 }); await home(page); const last = page.locator('.kept-remove').last(), name = await last.getAttribute('aria-label');
      await last.click(); await page.keyboard.press('Escape'); await titled(page, 'Home');
      report('16. Back from the question, the same Remove button has the keyboard and is in view' + (wide ? ', wider letters' : ''), await until(() => ev(page, (n) => { const a = document.activeElement, r = a.getBoundingClientRect(), b = document.querySelector('.home-body').getBoundingClientRect(); return a.getAttribute('aria-label') === n && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }, name)), await focus(page));
      await page.keyboard.press('Escape');
      }
    });

    add('17. The keys of the start window', async () => {
      const page = await fresh();
      await ev(page, () => { window.__held = []; window.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.length === 1) window.__held.push(e.key + e.defaultPrevented); }); });
      let saved = 0; page.on('download', () => saved++);
      await page.focus('#new-name'); await page.keyboard.press('Control+s'); await pause(300);
      report('17. Ctrl+S in the start window is held back and saves nothing', saved === 0 && (await title(page)) === 'Pick a setting' && (await ev(page, () => window.__held.join())) === 'strue', [saved, await ev(page, () => window.__held.join())]);
      const asks = page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null); await page.keyboard.press('Control+o'); const chooser = await asks;
      report('17. Ctrl+O in the start window asks for a file, as Load a file does', !!chooser && (await title(page)) === '', [!!chooser, await title(page)]);
      if (chooser) await chooser.setFiles([]); else await page.keyboard.press('Escape');
      await ev(page, () => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
      await ev(page, () => Gridwalk.UI.goFirstPerson()); await page.click('#btnFile'); await page.click('#btnNew'); await titled(page, 'Pick a setting');
      await page.keyboard.press('Control+s'); await pause(300);
      const again = page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null); await page.keyboard.press('Control+o');
      report('17. The same two keys in a start window opened from Walk', !!(await again) && saved === 0, saved);
    });

    add('18. Home right after the first edit', async () => {
      const page = await fresh(); await page.keyboard.press('Escape');
      const file = { name: 'week.json', mimeType: 'application/json', buffer: Buffer.from(await ev(page, () => { const m = Gridwalk.Generators.sample('tavern'); m.name = 'Weekly'; return Gridwalk.IO.toJSON(m); })) };
      await page.setInputFiles('#fileInput', file);
      await until(async () => (await openName(page)) === 'Weekly'); await drawRoom(page); await home(page);
      const t = await text(page);
      report('18. Home right after the first edit shows the open map', /Weekly .*Open now/.test(t), t.slice(0, 200));
      // Nothing can be stored: the first save is refused while Home opens.
      const shut = await fresh({ blocked: true });
      await ev(shut, () => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
      await create(shut, 'Nowhere'); await drawRoom(shut); await home(shut);
      report('18. With storage refused, Home still opens and asks nothing', (await title(shut)) === 'Home' && /Nowhere .*Open now/.test(await text(shut)), (await text(shut)).slice(0, 250));
    });

    /** The line under Your maps, and whether it is marked as a warning. */
    const line = (page) => ev(page, () => { const p = document.querySelector('section[aria-label="Your maps"] > p'); return { text: p.textContent.replace(/\u00a0/g, ' '), warn: p.classList.contains('warn') }; });
    /** Open Home without waiting for the maps, and wait for the line to say that the browser is slow. */
    async function slowHome(page) {
      await page.click('#btnFile'); await page.click('#btnHome'); await page.waitForSelector('.modal.home');
      await until(async () => (await line(page)).text === SLOW);
    }
    async function readsWell(page, name, what) {
      for (const wide of [false, true]) {
        const seen = await sweep(page, { wide, step: STEP });
        report(name + ' reads well from 330 to 1440 px wide' + (wide ? ', wider letters' : ''), seen.length === 0, seen.slice(0, 8));
      }
      for (const [w, h] of [[1440, 900], [390, 844]]) { await page.setViewportSize({ width: w, height: h }); await page.screenshot({ path: SHOTS + '/home-' + what + '-' + w + '.png' }); }
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    add('19. The store answers late', async () => {
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await pause(200);
      await home(page); await pause(2200);
      const quick = await line(page);
      report('19. After a quick answer the line never says that the browser is slow', /^This browser keeps the maps you work on/.test(quick.text) && !quick.warn, quick);
      await page.keyboard.press('Escape');
      await hold(page); await slowHome(page);
      const late = await line(page), cards = await page.locator('.kept-card').count();
      report('19. After a while the line says that the browser is slow, and what to do', late.text === SLOW && late.warn && cards === 0, [late, cards]);
      await readsWell(page, '19. The line', 'late');
      await free(page);
      const after = await until(async () => { const l = await line(page); return (await page.locator('.kept-card').count()) === 3 && l.text !== SLOW && l; });
      report('19. The late answer fills the cards and takes over the line', !!after && /^This browser keeps the maps you work on/.test(after.text) && !after.warn && /3 maps/.test(await text(page)), [after, (await text(page)).slice(0, 200)]);
    });

    add('20. The store never answers', async () => {
      const page = await fresh();
      await create(page, 'Mine'); await drawRoom(page); await recorded(page);
      await page.addInitScript(() => { IDBFactory.prototype.open = () => ({}); }); // from the next load on: a request that neither succeeds nor fails
      await E2E.reloadEditor(page); await page.keyboard.press('Escape');
      await slowHome(page); await pause(1000);
      const hung = await line(page), cards = await page.locator('.kept-card').count();
      report('20. Home does not go on saying that it is looking', hung.text === SLOW && hung.warn && cards === 0, [hung, cards]);
      await readsWell(page, '20. Home', 'hangs');
      await page.click(sample('ship'));
      if (await titled(page, 'Go on without keeping your map?')) await answer(page, 'Open anyway');
      await closed(page);
      report('20. A sample still opens', (await openName(page)) === 'The Gilded Gull', await openName(page));
    });

    add('21. A double click on a dialog button does not draw on the map under it', async () => {
      const page = await fresh();
      const drawnOn = () => ev(page, () => [Gridwalk.History.sizes().undo, Gridwalk.Editor.level().cells.flat().filter(Boolean).length].join());
      await page.click('#new-blank'); const [x, y] = await twice(page, '#new-create'); await closed(page); await pause(300);
      report('21. A double click on Create blank map leaves the new map empty', (await drawnOn()) === '0,0', await drawnOn());
      await pause(600); await page.mouse.click(x, y);
      report('21. A click at that place a moment later draws', await until(async () => (await drawnOn()) === '1,1', 2000), await drawnOn());
      // Only the second press on the button is dropped. A press on the map is meant, and so is the next one beside it.
      await ev(page, () => { window.__presses = 0; document.getElementById('cv').addEventListener('pointerdown', () => window.__presses++); });
      await page.click('#btnHelp'); await page.click('#modalRoot .foot button:has-text("Close")'); await closed(page);
      await page.mouse.click(x - 200, y); await page.mouse.click(x - 200, y);
      report('21. Two quick presses on the map right after a window closed both arrive', (await ev(page, () => window.__presses)) === 2, await ev(page, () => window.__presses));
    });

    /** Enter held down: the press, then the repeats once what the press opened has the keyboard. */
    async function holdEnter(page, opened) {
      await page.keyboard.down('Enter'); await opened();
      for (let i = 0; i < 4; i++) { await page.keyboard.down('Enter'); await pause(60); }
      await page.keyboard.up('Enter'); await pause(400);
    }

    add('22. Enter held on a button of a window acts once', async () => {
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page); await page.keyboard.press('Escape'); await home(page);
      const was = await openName(page), onCard = () => until(async () => /kept-open/.test(await focus(page)));
      await page.focus(card('The Gilded Flagon') + ' .kept-remove'); await page.keyboard.press('Enter'); await titled(page, 'Remove “The Gilded Flagon”?');
      await page.focus('#modalRoot .foot button:has-text("Remove")'); await holdEnter(page, onCard);
      report('22. Enter held on Remove removes that map and opens no other', (await title(page)) === 'Home' && (await openName(page)) === was && (await stored(page)).length === 2, [await title(page), await openName(page), (await stored(page)).length]);
      await E2E.reloadEditor(page); await page.focus('#new-earlier'); await holdEnter(page, onCard);
      report('22. Enter held on Earlier maps… opens Home and no map', (await title(page)) === 'Home' && (await openName(page)) === was, [await title(page), await openName(page)]);
      await onCard(); await page.keyboard.press('Enter');
      report('22. A new press of Enter opens the map the keyboard is on', await until(async () => (await title(page)) === '' && (await openName(page)) !== was, 3000), [await title(page), await openName(page)]);
    });

    add('23. Earlier maps… and Back keep what the picker held', async () => {
      const page = await fresh();
      await create(page, 'Before'); await recorded(page);
      const held = () => ev(page, () => ({ ...Object.fromEntries(['name', 'width', 'height', 'seed', 'density', 'hazards', 'setting'].map((k) => [k, document.getElementById('new-' + k).value])), style: document.querySelector('#new-style span').firstChild.textContent, chosen: [...document.querySelectorAll('.setting-card.on')].map((c) => c.dataset.setting || c.id).join() }));
      const fill = async (blank) => {
        await page.click('.picker-settings .setting-card[data-setting="tavern"]');
        await page.fill('#new-name', 'Sunken Keep'); await page.fill('#new-width', '44'); await page.fill('#new-height', '21');
        await page.fill('#new-seed', 'tide'); await page.selectOption('#new-density', 'busy'); await page.selectOption('#new-hazards', 'many');
        await page.click('#new-style'); await page.click('.sdd-list .style-row[data-style="parchment"]');
        if (blank) { await page.click('#new-blank'); await page.selectOption('#new-setting', 'ship'); }
        return held();
      };
      const through = async (leave) => { await page.click('#new-earlier'); await page.waitForSelector('.kept-card'); await leave(); await titled(page, 'Pick a setting'); };
      await page.click('#btnFile'); await page.click('#btnNew'); await titled(page, 'Pick a setting');
      let was = await fill(false);
      await through(() => answer(page, 'Back'));
      report('23. From File, New map: Back keeps the name, size, seed, setting, style, objects and hazards', JSON.stringify(await held()) === JSON.stringify(was), await held());
      await E2E.reloadEditor(page);
      was = await fill(true);
      await through(() => page.keyboard.press('Escape'));
      report('23. From the start window: Esc keeps them, with Blank canvas chosen', JSON.stringify(await held()) === JSON.stringify(was), await held());
      await through(() => page.click('#home-new'));
      report('23. New map in that Home goes back to the same choices', JSON.stringify(await held()) === JSON.stringify(was), await held());
      await page.click('#new-create'); await closed(page);
      const made = await ev(page, () => { const { map, styleId } = Gridwalk.Editor.state; return [map.name, map.settingId, map.levels[0].width, map.levels[0].height, styleId].join(); });
      report('23. The map is made with them', made === 'Sunken Keep,ship,44,21,parchment', made);
    });

    add('24. Backspace never reaches the browser, and still edits', async () => {
      const page = await fresh();
      await page.addInitScript(() => { window.__back = []; window.addEventListener('keydown', (e) => { if (e.key === 'Backspace') window.__back.push(e); }, true); }); // the events: what the editor did with each is read afterwards
      await plant(page, 1); await E2E.reloadEditor(page);
      const at = page.url(), wrong = [];
      /** Press Backspace where the keyboard is. held: whether the editor should hold it back from the browser. */
      const press = async (where, held) => { await page.keyboard.press('Backspace'); await pause(80); const got = await ev(page, () => window.__back && window.__back.pop()?.defaultPrevented); if (got !== held || page.url() !== at) wrong.push([where, got, page.url()]); };
      await page.focus('#new-create'); await press('the start window', true);
      await page.fill('#new-name', 'Abc'); await press('a name field', false);
      await page.fill('#new-width', '44'); await press('a number field', false);
      const typed = await ev(page, () => [document.getElementById('new-name').value, document.getElementById('new-width').value].join());
      await ev(page, () => { const d = document.createElement('div'); d.id = 'e2e-editable'; d.contentEditable = 'true'; d.textContent = 'xy'; document.querySelector('#modalRoot .modal').prepend(d); });
      await page.click('#e2e-editable'); await page.keyboard.press('End'); await press('an editable element', false);
      report('24. In a text field, a number field and an editable element Backspace still deletes a letter', typed === 'Ab,4' && (await ev(page, () => document.getElementById('e2e-editable').textContent)) === 'x', typed);
      await page.click('#new-earlier'); await page.waitForSelector('.kept-card'); await press('Home', true);
      await page.keyboard.press('Escape'); await titled(page, 'Pick a setting'); await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => { const E = Gridwalk.Editor; E.setMap(Gridwalk.Generators.sample('dungeon')); E.setTool('select'); E.select({ kind: 'object', ids: [E.level().objects[0].id] }); Gridwalk.UI.focusMap(); });
      const count = () => ev(page, () => Gridwalk.Editor.level().objects.length), n = await count();
      await press('the map', true);
      report('24. On the map Backspace still deletes the selected object', (await count()) === n - 1, [n, await count()]);
      await page.focus('#btnHelp'); await press('a button in the top bar', true);
      await page.click('#btnHelp'); await page.waitForSelector('#modalRoot .modal'); await press('the shortcut list', true); await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => Gridwalk.UI.openShare()); await page.waitForFunction(() => /^http/.test(document.getElementById('share-link').value)); await page.focus('#share-link'); await press('a box that can only be read', true); await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
      await ev(page, () => Gridwalk.UI.goFirstPerson()); await press('Walk', true);
      report('24. Anywhere else it is held back from the browser', !wrong.length, wrong);
    });

    add('25. Esc held down closes one thing', async () => {
      const page = await fresh();
      await plant(page, 3); await E2E.reloadEditor(page);
      const holdEsc = async () => { await page.keyboard.down('Escape'); await pause(150); for (let i = 0; i < 4; i++) { await page.keyboard.down('Escape'); await pause(60); } await page.keyboard.up('Escape'); await pause(200); };
      const typed = () => ev(page, () => document.getElementById('new-name')?.value);
      await page.fill('#new-name', 'Typed'); await page.click('#new-earlier'); await page.waitForSelector('.kept-card'); await holdEsc();
      report('25. From Home opened in Pick a setting, it goes back to the filled window and no further', (await title(page)) === 'Pick a setting' && (await typed()) === 'Typed', [await title(page), await typed()]);
      if (!(await title(page))) { await page.click('#btnFile'); await page.click('#btnNew'); }
      await page.click('#new-style'); await page.waitForSelector('.sdd-list .style-row.on'); await holdEsc();
      report('25. On the Style list there, it closes the list and keeps the window', (await title(page)) === 'Pick a setting' && (await ev(page, () => document.querySelector('.sdd-list')?.hidden)) === true, await title(page));
      await page.keyboard.press('Escape');
      report('25. The next press of Esc closes the window', (await title(page)) === '', await title(page));
      // Walk: a held key does one thing there too.
      const hold = async (key) => { await page.keyboard.down(key); await pause(400); for (let i = 0; i < 5; i++) { await page.keyboard.down(key); await pause(100); } await page.keyboard.up(key); await pause(200); };
      const walking = () => ev(page, () => Gridwalk.Raycaster.isActive());
      await ev(page, () => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); Gridwalk.UI.focusMap(); });
      await hold('Tab');
      report('25. Tab held down on the map starts Walk and stays there', await walking(), await walking());
      if (!(await walking())) { await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Tab'); await pause(300); }
      await page.keyboard.press('?'); await page.waitForSelector('#modalRoot .modal'); await holdEsc();
      report('25. In Walk, Esc held down closes the shortcut list and stays in Walk', (await title(page)) === '' && (await walking()), [await title(page), await walking()]);
      if (!(await walking())) { await ev(page, () => Gridwalk.UI.focusMap()); await page.keyboard.press('Tab'); await pause(300); }
      await hold('Tab');
      report('25. Tab held down in Walk goes back to the map and stays there', !(await walking()), await walking());
    });

    add('26. Ctrl+S held down saves one file, and Ctrl+O asks once', async () => {
      const page = await fresh(); const files = [], asked = [];
      page.on('download', (d) => files.push(d.suggestedFilename())); page.on('filechooser', () => asked.push(1));
      await page.keyboard.press('Escape'); await closed(page);
      await ev(page, () => { Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); Gridwalk.UI.focusMap(); });
      const hold = async (key) => { files.length = asked.length = 0; await page.keyboard.down('Control'); await page.keyboard.down(key); await pause(400); for (let i = 0; i < 5; i++) { await page.keyboard.down(key); await pause(100); } await page.keyboard.up(key); await page.keyboard.up('Control'); await pause(700); };
      await hold('s'); report('26. On the map, Ctrl+S held down saves one file', files.length === 1, files);
      await hold('s'); report('26. The next press saves again', files.length === 1, files);
      await hold('o'); report('26. On the map, Ctrl+O held down asks for a file once', asked.length === 1, asked.length);
      await ev(page, () => Gridwalk.UI.goFirstPerson()); await hold('s');
      report('26. In Walk, Ctrl+S held down saves one file and Walk goes on', files.length === 1 && (await ev(page, () => Gridwalk.Raycaster.isActive())), files);
    });

    const only = process.env.HOME_ONLY ? new RegExp(process.env.HOME_ONLY) : null;
    for (const c of checks.filter((x) => !only || only.test(x.name))) {
      try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String((e && e.message) || e).split('\n').slice(0, 3).join(' ')); }
      for (const ctx of open.splice(0)) await ctx.close().catch(() => {});
    }
  } finally { await browser.close(); }
  report('no unexpected console errors or page errors', errors.length === 0, errors.slice(0, 5));
  console.log('home on ' + E2E.name + ': ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
  if (failed) { console.log('HOME FAILED: ' + failed); process.exitCode = 1; }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
