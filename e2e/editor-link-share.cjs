// Browser check of links and Share: a short link that a chat app changed or cut, a link that arrives while an earlier one still waits, the layout
// Share offers after Undo, and a copy that the browser refuses, on a phone and on a desktop.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures to e2e/out/link-share-*.png, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
let failed = 0;
const report = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')')); if (!ok) failed++; };

const DAMAGED = 'it arrived damaged or incomplete, so ask for it to be sent\u00a0again';
const link = (seed) => '#v=3&s=dungeon&seed=' + seed + '&w=30&h=30&l=1&d=normal&z=normal';
const BAD = '#v=3&s=dungeon&seed=second&w=30&h=30&l=1&d=normal&z=norm';

// Runs in the page before the editor. window.__slow keeps every write of the kept maps from finishing, window.__full makes both stores refuse,
// window.__hold keeps a map link from being read until window.__release() is called, and window.__refuse makes the clipboard say no.
const switches = () => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if (window.__full) throw new DOMException('full', 'QuotaExceededError');
    const request = put.apply(this, a), store = this;
    const spin = () => { try { if (window.__slow) store.count().onsuccess = spin; } catch (e) { /* the transaction has ended */ } };
    spin();
    return request;
  };
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (...a) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return setItem.apply(this, a); };
  const Real = window.DecompressionStream;
  window.DecompressionStream = function (format) {
    const real = new Real(format);
    if (!window.__hold) return real;
    const gate = new Promise((ok) => { window.__release = ok; });
    const wait = new TransformStream({ async transform(chunk, out) { await gate; out.enqueue(chunk); } });
    return { writable: wait.writable, readable: wait.readable.pipeThrough(real) };
  };
  window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: (text) => (window.__refuse ? Promise.reject(new DOMException('no', 'NotAllowedError')) : (window.__copied.push(text), Promise.resolve())),
    readText: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
  } });
};

(async () => {
  const browser = await E2E.launch();
  const errors = [];
  /** One part of the check. A part that cannot go on is a failure, and the parts after it still run. */
  const part = async (name, run) => { try { await run(); } catch (e) { report(name + ' ran to its end', false, e.message.split('\n')[0]); for (const c of browser.contexts()) await c.close(); } };
  const open = async (hash, options) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, options));
    ctx.setDefaultTimeout(10000);
    await ctx.addInitScript(switches);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(page, { path: '/' + (hash || '') });
    await page.waitForFunction(() => !!Gridwalk.Editor.state.map);
    return page;
  };
  const close = (page) => page.context().close();
  const seed = (page) => page.evaluate(() => Gridwalk.Editor.state.map.seed);
  const banner = (page) => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).join(' | '));
  const title = (page) => page.evaluate(() => { const root = document.getElementById('modalRoot'); return root.hidden ? '' : (root.querySelector('h1') || {}).textContent || ''; });
  const arrive = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(250); };
  const keyboard = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'body' : a.id || a.tagName; });
  const press = (page, name) => page.locator('#modalRoot button', { hasText: name }).click();
  const ASK = 'Open the shared map?', OTHER = 'Go on without keeping your\u00a0map?';
  /** Leaves the browser busy keeping one map while a second one, of the seed "two", is open with a change: a link now has to wait. The slot holds
      the only copy of the first map, so the second is on screen only. */
  const busy = (page) => page.evaluate(() => {
    const G = Gridwalk; window.__slow = true;
    G.Editor.addLevel(); G.IO.flushAutosave();
    G.Editor.setMap(G.Generators.newMap('dungeon', 'two')); G.IO.mapArrived('starter'); G.Editor.addLevel();
  });

  // ---- 1. A short link with a mark after it, or cut short -----------------------------------------------------------------
  await part('1.', async () => {
    for (const [what, mark] of [['a full stop', '.'], ['a bracket', ')'], ['a quote', '"'], ['a curly quote', '\u201d'], ['an angle bracket', '>'], ['a mark of omission', '\u2026']]) {
      const page = await open(link('castle') + mark);
      report('1. A link with ' + what + ' after it opens', (await seed(page)) === 'castle' && !/Could not/.test(await banner(page)), [await seed(page), await banner(page)]);
      await close(page);
    }
    for (const [what, hash] of [['its last letter cut off', link('castle').slice(0, -1)], ['only its first half', link('castle').slice(0, 40)]]) {
      const page = await open(hash);
      report('1. A link with ' + what + ' says that it arrived damaged', (await banner(page)) === 'Could not open that link: ' + DAMAGED + '. Starting a new map\u00a0instead.', await banner(page));
      await close(page);
    }
  });

  // ---- 2. An earlier link must not win -------------------------------------------------------------------------------------
  await part('2. The question of an earlier link', async () => {
    const page = await open(link('castle'));
    await arrive(page, link('first'));
    report('2. A link that arrives asks first', (await title(page)) === ASK, await title(page));
    await arrive(page, BAD);
    report('2. A damaged link closes the question of the link before it', (await title(page)) === '' && (await seed(page)) === 'castle', [await title(page), await seed(page)]);
    report('2. It says what was wrong', (await banner(page)) === 'Could not open that link: ' + DAMAGED + '.', await banner(page));
    report('2. The keyboard is on the map', (await keyboard(page)) === 'cv', await keyboard(page));
    if (await title(page)) await page.keyboard.press('Escape');
    await arrive(page, link('first'));
    await arrive(page, link('third'));
    await press(page, 'Open it');
    await page.waitForTimeout(250);
    report('2. Of two good links the later one opens', (await seed(page)) === 'third' && (await title(page)) === '', [await seed(page), await title(page)]);
  });
  await part('2. A map link, and other windows', async () => {
    const page = await open(link('castle'));
    await page.click('#btnShare');
    await page.waitForFunction(() => { const f = document.getElementById('share-link'); return f && /#map=/.test(f.value); });
    const mapHash = await page.evaluate(() => document.getElementById('share-link').value.replace(/^[^#]*/, ''));
    await arrive(page, BAD);
    report('2. A damaged link leaves the Share window open', (await title(page)) === 'Share this map', await title(page));
    await page.keyboard.press('Escape');
    await arrive(page, link('first'));
    await page.evaluate(() => { window.__hold = true; });
    await arrive(page, mapHash);
    report('2. A map link that is still being read has already closed the question', (await title(page)) === '', await title(page));
    if (await title(page)) await page.keyboard.press('Escape');
    await arrive(page, BAD);
    await page.evaluate(() => { window.__hold = false; window.__release(); });
    await page.waitForTimeout(400);
    report('2. A map link that a later link overtook asks nothing', (await title(page)) === '' && (await seed(page)) === 'castle', [await title(page), await seed(page)]);
    // A question of a link that was answered must not take another window with it.
    await arrive(page, link('first'));
    await press(page, 'Cancel');
    await page.click('#btnShare');
    await arrive(page, BAD);
    report('2. After Cancel, a later damaged link leaves the Share window open', (await title(page)) === 'Share this map', await title(page));
    await close(page);
  });
  await part('2. The New map window', async () => {
    const page = await open();
    await page.waitForFunction(() => !document.getElementById('modalRoot').hidden);
    const before = await title(page);
    await arrive(page, BAD);
    report('2. A damaged link leaves the New map window open', before !== '' && (await title(page)) === before, [before, await title(page)]);
    await close(page);
  });
  // A link waits while the browser is still keeping the open map.
  for (const [say, later] of [['a damaged one', BAD], ['a good one', link('third')]]) await part('2. A slow browser, then ' + say, async () => {
    const page = await open(link('castle'));
    await busy(page);
    await arrive(page, link('first'));
    report('2. With a slow browser, a link waits without asking (then ' + say + ' arrives)', (await title(page)) === '' && (await page.evaluate(() => Gridwalk.IO.isDirty())), await title(page));
    await arrive(page, later);
    await page.waitForTimeout(2200); // longer than the editor waits for the browser
    if (later === BAD) report('2. The overtaken link does not ask afterwards', (await title(page)) === '', await title(page));
    else {
      report('2. Only the later link asks', (await title(page)) === OTHER, await title(page));
      await press(page, 'Open anyway');
      await page.waitForTimeout(250);
      report('2. And it is the later one that opens', (await seed(page)) === 'third' && (await title(page)) === '', [await seed(page), await title(page)]);
    }
    await close(page);
  });
  // The answer "Open it" was given, and the browser is still keeping the map when another link arrives. Only a link that reads well overtakes it.
  for (const [say, later] of [['a damaged one', BAD], ['a good one', link('third')]]) await part('2. After "Open it", then ' + say, async () => {
    const page = await open(link('castle'));
    await arrive(page, link('first'));
    await busy(page);
    await press(page, 'Open it');
    await arrive(page, later);
    report('2. After "Open it", nothing has opened while the browser is slow (then ' + say + ' arrives)', (await seed(page)) === 'two', await seed(page));
    await page.evaluate(() => { window.__slow = false; });
    await page.waitForTimeout(2200);
    if (later === BAD) {
      report('2. The answered map opens although a damaged link arrived meanwhile', (await seed(page)) === 'first' && (await title(page)) === '', [await seed(page), await title(page)]);
      report('2. And the damaged link is still reported', (await banner(page)) === 'Could not open that link: ' + DAMAGED + '.', await banner(page));
    } else {
      report('2. A newer good link still wins over the answered one, and asks', (await seed(page)) === 'two' && (await title(page)) === ASK, [await seed(page), await title(page)]);
      await press(page, 'Open it');
      await page.waitForTimeout(250);
      report('2. And it is the newer one that opens', (await seed(page)) === 'third' && (await title(page)) === '', [await seed(page), await title(page)]);
    }
    await close(page);
  });
  // After "Open it" the wait can run out while a later map link is still being read. The first link then asks again, and that question must go when the later one has been read.
  await part('2. A map link that is read slowly', async () => {
    const page = await open(link('castle'));
    await page.click('#btnShare');
    await page.waitForFunction(() => { const f = document.getElementById('share-link'); return f && /#map=/.test(f.value); });
    const mapHash = await page.evaluate(() => document.getElementById('share-link').value.replace(/^[^#]*/, ''));
    await page.keyboard.press('Escape');
    await arrive(page, link('first'));
    await busy(page);
    await press(page, 'Open it');
    await page.evaluate(() => { window.__hold = true; });
    await arrive(page, mapHash);
    await page.waitForFunction((other) => { const h = document.querySelector('#modalRoot:not([hidden]) h1'); return h && h.textContent === other; }, OTHER);
    report('2. While a map link is being read, the answered link asks again when the browser is too slow', (await seed(page)) === 'two', await seed(page));
    // The later link is read now, and the browser takes a moment again before that link can ask. In that moment nothing may offer the first map.
    await page.evaluate(() => { const IO = Gridwalk.IO, whenSafe = IO.whenSafe; IO.whenSafe = (...a) => { IO.whenSafe = whenSafe; setTimeout(() => whenSafe(...a), 1000); }; IO.autosaveFailing = () => false; window.__hold = false; window.__release(); });
    await page.waitForTimeout(400);
    report('2. Once the later map link is read, the question of the first one is gone', (await title(page)) === '', await title(page));
    await page.waitForFunction(() => !document.getElementById('modalRoot').hidden);
    await page.waitForTimeout(800); // a press right after a window changed does not count
    await press(page, 'Open anyway');
    await page.waitForFunction(() => Gridwalk.Editor.state.map.seed !== 'two');
    { const name = await page.evaluate(() => Gridwalk.Editor.state.map.name); report('2. And the later map opens', name === 'Shared map' && (await title(page)) === '', [name, await title(page)]); } // a link for players carries no seed
    await close(page);
  });
  await part('2. The other question', async () => {
    // The browser cannot keep the open map at all.
    const page = await open(link('castle'));
    await page.evaluate(() => { window.__full = true; Gridwalk.Editor.addLevel(); });
    await arrive(page, link('first'));
    await page.waitForTimeout(300);
    report('2. A browser that cannot keep the map asks the other question', (await title(page)) === OTHER, await title(page));
    await arrive(page, BAD);
    report('2. A damaged link closes that question too', (await title(page)) === '' && (await seed(page)) === 'castle', [await title(page), await seed(page)]);
    report('2. The keyboard is on the map after it', (await keyboard(page)) === 'cv', await keyboard(page));
    await close(page);
  });

  // ---- 3. Share after Undo, on a map with too many levels for a map link -----------------------------------------------------
  await part('3.', async () => {
    const page = await open(link('castle'));
    /** What the short link in Share stands for: its level count and density, or "none". */
    const offer = async () => {
      await page.click('#btnShare');
      await page.waitForFunction(() => document.querySelector('.share-way') && ![...document.querySelectorAll('.share-size')].some((e) => /making/.test(e.textContent)), null, { timeout: 30000 });
      const off = await page.evaluate(() => document.getElementById('share-link-way').disabled);
      if (!off) await page.click('.share-way[data-way="link"] b');
      const text = off ? 'none' : await page.evaluate(() => document.getElementById('share-link').value.replace(/^[^#]*#/, ''));
      await page.keyboard.press('Escape');
      const q = new URLSearchParams(text);
      return q.get('l') ? 'l=' + q.get('l') + ' d=' + q.get('d') : /^map=/.test(text) ? 'map' : text;
    };
    const generate = async (levels, density) => {
      if (!(await page.isVisible('#gen-levels'))) await page.click('#rail-map');
      await page.selectOption('#gen-levels', String(levels));
      await page.selectOption('#gen-density', density || 'normal');
      await page.click('#mapProps button:has-text("Generate starter layout")');
      await page.waitForTimeout(150);
    };
    const fill = () => page.evaluate(() => { for (let i = 0; i < 20; i++) Gridwalk.Editor.addLevel(); });
    const undo = async (n) => { for (let i = 0; i < (n || 1); i++) await page.click('#btnUndo'); };
    const redo = async (n) => { for (let i = 0; i < (n || 1); i++) await page.click('#btnRedo'); };
    const is = async (name, want) => { const got = await offer(); report('3. ' + name, got === want, { got, want, levels: await page.evaluate(() => Gridwalk.Editor.state.map.levels.length) }); };

    await fill();
    await is('A map with too many levels for a map link offers the layout it came from', 'l=1 d=normal');
    await generate(2);
    await undo();
    await is('After a new layout and Undo, the undone layout is not offered', 'l=1 d=normal');
    await redo();
    await fill();
    await is('After Redo, the new layout is offered', 'l=2 d=normal');
    await undo(20);
    await undo();
    await is('Undo takes it back again', 'l=1 d=normal');
    await redo(21);
    await generate(3);
    await fill();
    await is('Of two new layouts in a row, the second is offered', 'l=3 d=normal');
    await undo(21);
    await fill(); // a new edit after an Undo: Redo can no longer bring the second layout back
    await is('With the second undone and a new edit after it, the first is offered', 'l=2 d=normal');
    await undo(20);
    await generate(1, 'busy'); // one level again, and the same seed: only the density differs
    await fill();
    await is('A layout with another density only is offered', 'l=1 d=busy');
    await undo(21);
    await fill();
    await is('And after Undo of it, the layout before is offered', 'l=2 d=normal');
    // A map that came from a file has no layout to go back to, so Undo of the only one leaves no link.
    await page.evaluate(() => { const G = Gridwalk; G.IO.loadText(G.IO.toJSON(G.Editor.state.map), 'the check'); });
    await generate(2);
    await undo();
    await is('A map from a file does not offer a layout that was undone', 'none');
    await close(page);
  });

  // ---- 4. A copy that the browser refuses ----------------------------------------------------------------------------------
  const phone = Object.assign({ viewport: { width: 390, height: 844 }, hasTouch: true }, E2E.name === 'firefox' ? {} : { isMobile: true }); // Firefox has no isMobile
  for (const [where, options, touch] of [['phone', phone, true], ['desktop', { viewport: { width: 1280, height: 800 } }, false]]) for (const font of ['', 'Verdana']) {
    const tag = '4. ' + where + (font ? ' with ' + font : '') + ': ';
    await part(tag, async () => {
      const page = await open(link('castle'), options);
      if (font) await page.addStyleTag({ content: '*, *::before, *::after { font-family: ' + font + ' !important; }' });
      const click = (selector) => (touch ? page.locator(selector).tap() : page.locator(selector).click());
      const words = touch ? 'Selected for you: hold a finger on the selected text, then choose\u00a0Copy.' : 'Selected for you: press Ctrl+C to\u00a0copy.';
      /** Where the line in the window that says so is, and whether it and the selected text can be seen. */
      const seen = (fieldId) => page.evaluate((id) => {
        const root = document.getElementById('modalRoot');
        const lines = [...root.querySelectorAll('*')].filter((e) => !e.children.length && /^Selected for you/.test(e.textContent));
        const line = lines[0], field = document.getElementById(id);
        const uncovered = (el, x, y) => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight && el.contains(document.elementFromPoint(x, y));
        let shown = false, lastLine = 0;
        if (line) {
          const range = document.createRange(); range.selectNodeContents(line);
          const rects = [...range.getClientRects()];
          shown = rects.length > 0 && rects.every((r) => uncovered(line, r.left + 2, r.top + 2) && uncovered(line, r.right - 2, r.bottom - 2));
          const tops = [];
          for (const m of line.textContent.matchAll(/[^ ]+/g)) { const r = document.createRange(); r.setStart(line.firstChild, m.index); r.setEnd(line.firstChild, m.index + m[0].length); tops.push([Math.round(r.getBoundingClientRect().top), m[0].split('\u00a0').length]); }
          const bottom = tops[tops.length - 1][0];
          lastLine = tops.some((t) => t[0] !== bottom) ? tops.filter((t) => t[0] === bottom).reduce((n, t) => n + t[1], 0) : 2;
        }
        const f = field.getBoundingClientRect(), live = [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')].filter((e) => !e.closest('[inert]') && /Selected for you/.test(e.textContent));
        return { text: lines.map((l) => l.textContent), shown, lastLine, live: live.length,
          selected: document.activeElement === field && field.selectionStart === 0 && field.selectionEnd === field.value.length && field.value.length > 0,
          fieldShown: uncovered(field, f.left + f.width / 2, f.top + Math.min(f.height / 2, 20)),
          status: document.getElementById('stTool').textContent };
      }, fieldId);
      const check = async (what, fieldId, picture) => {
        await page.waitForTimeout(300);
        const s = await seen(fieldId);
        report(tag + what + ': the window says it, in words for this device', s.text.length === 1 && s.text[0] === words, s.text);
        report(tag + what + ': the words can be seen, and the selected text too', s.shown && s.fieldShown && s.selected, s);
        report(tag + what + ': a screen reader is told once', s.live === 1 && !/Selected for you/.test(s.status), s);
        report(tag + what + ': no last line with one word', s.lastLine > 1, s.lastLine);
        await page.screenshot({ path: 'e2e/out/link-share-' + picture + '-' + where + (font ? '-verdana' : '') + '-' + E2E.name + '.png' });
      };
      const none = () => page.evaluate(() => !/Selected for you/.test(document.getElementById('modalRoot').textContent));

      await click('#btnShare');
      await page.waitForFunction(() => { const b = document.getElementById('share-copy'); return b && !b.disabled; });
      report(tag + 'Share says nothing before a copy', await none());
      await page.evaluate(() => { window.__refuse = true; });
      await click('#share-copy');
      await check('Share', 'share-link', 'share');
      report(tag + 'Share: the button does not read Copied', (await page.textContent('#share-copy')) === 'Copy link', await page.textContent('#share-copy'));
      await click('.share-way[data-way="link"] b');
      report(tag + 'Share: another row takes the words away', await none());
      await click('#share-copy');
      await page.waitForTimeout(200);
      await page.evaluate(() => { window.__refuse = false; });
      await click('#share-copy');
      await page.waitForTimeout(200);
      report(tag + 'Share: a copy that works takes the words away, and the button reads Copied', (await none()) && (await page.textContent('#share-copy')) === 'Copied' && (await page.evaluate(() => window.__copied.length)) === 1, await page.textContent('#share-copy'));
      await page.keyboard.press('Escape');

      await page.evaluate(() => { window.__refuse = true; Gridwalk.UI.openTextDump('Copy your map', 'This browser blocked the download. Copy the JSON below and keep it in a file named check.battlemap.json.', Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)); });
      report(tag + 'Copy JSON says nothing before a copy', await none());
      await click('#modalRoot button:has-text("Copy JSON")');
      await check('Copy JSON', 'dump-text', 'json');
      await page.evaluate(() => { window.__refuse = false; });
      await click('#modalRoot button:has-text("Copy JSON")');
      await page.waitForTimeout(200);
      report(tag + 'Copy JSON: a copy that works takes the words away', await none());
      await close(page);
    });
  }

  report('No console errors', errors.length === 0, errors.slice(0, 5));
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'All links-and-Share checks passed');
  process.exit(failed ? 1 : 0);
})();
