// The page does not get heavier with use: after many new maps and many windows opened and closed, the browser holds about as many page
// elements and event listeners as after a few. The counts are Chromium's own (Memory.getDOMCounters), taken after a forced garbage
// collection. They include every element that something still holds, also one that is no longer on the page.
// Firefox and WebKit give a script no such count, so the script skips there.
//
// Nothing here may keep an element handle. page.waitForSelector, page.$ and page.evaluateHandle hand the test a handle, and a handle that is
// not disposed keeps its whole window alive: about 860 elements and 112 listeners for each New map window. That looks exactly like a leak in
// the editor, and it is not one. Wait with locator().waitFor(), or with page.waitForFunction() and a function that returns true or false.
// waitForFunction hands back a handle to what its function returns, so a function that returns an element keeps that element alive too.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure.
const E2E = require('./browser.cjs');

const FIRST = 3, MORE = 8; // rounds before the first count, and between it and the second
const ALLOWED = 1.05;

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail === undefined ? '' : ' (' + detail + ')'));
  if (!ok) failed++;
};

(async () => {
  if (!E2E.isChromium) { E2E.skip('the count of page elements and listeners', 'only Chromium gives a script this count'); return; }
  const browser = await E2E.launch();
  const errors = [];
  const started = Date.now();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(page);
    const cdp = await context.newCDPSession(page);
    const count = async () => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))));
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const c = await cdp.send('Memory.getDOMCounters');
      return { nodes: c.nodes, listeners: c.jsEventListeners };
    };
    const open = () => page.locator('#modalRoot .modal').waitFor();
    const closed = () => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const escape = async () => { await open(); await page.keyboard.press('Escape'); await closed(); };
    const newMapWindow = async () => { await page.click('#btnFile'); await page.click('#btnNew'); await page.locator('.modal.picker').waitFor(); };
    // One round: a new map from the New map window, then each of the other windows once. Every round uses one seed, so it makes the same map.
    // The editor keeps drawn pictures of objects to use again, at most 600 of them (KIT_MAX in src/editor/render2d.ts), and Chromium counts each
    // as an element. With a new seed each round, new pictures would keep arriving, and the count would rise until that cache is full.
    async function round() {
      await newMapWindow();
      await page.fill('#new-seed', 'lighter');
      await page.dblclick('.picker-settings .setting-card[data-setting="dungeon"]');
      await closed();
      await page.click('#btnFile'); await page.click('#btnHome'); await page.locator('.modal.home .sample-card').first().waitFor(); await escape();
      await page.click('#btnShare'); await escape();
      await page.click('#btnHelp'); await escape();
      await page.click('#btnPrefs'); await escape();
      await page.click('#btnFile'); await page.click('#btnPrintMap'); await escape();
      await page.click('#btnFile'); await page.click('#btnMatSheet'); await escape();
    }

    await page.evaluate(() => Gridwalk.UI.closeModal()); // the New map window that a first visit opens
    for (let i = 0; i < FIRST; i++) await round();
    const before = await count();
    for (let i = 0; i < MORE; i++) await round();
    const after = await count();
    const said = (what) => before[what] + ' after ' + FIRST + ' rounds, ' + after[what] + ' after ' + (FIRST + MORE);
    report('page elements level off over new maps and windows', after.nodes <= before.nodes * ALLOWED, said('nodes'));
    report('event listeners level off over new maps and windows', after.listeners <= before.listeners * ALLOWED, said('listeners'));

    // The two checks above mean something only while the count sees a window that is held on to. So hold one, on purpose.
    await newMapWindow();
    const held = await page.waitForSelector('.modal.picker');
    await page.keyboard.press('Escape'); await closed();
    const holding = await count();
    await held.dispose();
    const let_go = await count();
    report('the count sees a closed window that is held on to', holding.nodes > after.nodes + 500 && let_go.nodes <= after.nodes * ALLOWED, after.nodes + ', ' + holding.nodes + ' while held, ' + let_go.nodes + ' after letting go');

    report('no console or page error', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : undefined);
  } catch (e) {
    report('the script ran to its end', false, e.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
  console.log('took ' + Math.round((Date.now() - started) / 1000) + ' s');
  process.exit(failed ? 1 : 0);
})();
