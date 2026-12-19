// Browser check of the shared helper's refusal of file: addresses (e2e/browser.cjs). No editor change is involved.
// Test one: every way of making a file: address is refused, for every kind of page.
// Test two: the only file: loads let through are the four named exceptions, and only through E2E.gotoFile.
// Prints PASS/FAIL lines, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
// True when the promise rejects with the helper's own refusal.
const refused = async (p) => { try { await p; return false; } catch (e) { return /refusing to open a file: address/.test(e.message); } };
const FOUR = ['fp-modes-requests', 'prebuilts-share-link-a', 'prebuilts-share-link-b', 'fp-detail-parity'];

(async () => {
  const target = path.resolve('e2e/out/file-guard-target.html');
  fs.writeFileSync(target, '<!doctype html><title>file guard target</title><p id="m">from disk</p>');
  const builtFile = path.resolve('dist-legacy/gridwalk.html');
  const browser = await E2E.launch();
  const ctx = await browser.newContext();
  const ctx2 = await browser.newContext();
  const pages = {
    'browser.newPage()': await browser.newPage(),
    'context.newPage()': await ctx.newPage(),
    'a page of a second context': await ctx2.newPage(),
  };

  // Test one: the ways of making an address, on each kind of page.
  const addresses = {
    'a literal string': 'file://' + target.replace(/\\/g, '/'),
    'a literal string with three slashes': 'file:///' + target.replace(/\\/g, '/').replace(/^\//, ''),
    'pathToFileURL, as a string': pathToFileURL(target).href,
    'pathToFileURL, as a URL object': pathToFileURL(target),
    'upper case scheme': pathToFileURL(target).href.replace(/^file:/, 'FILE:'),
    'a stray tab in the scheme': pathToFileURL(target).href.replace(/^file:/, 'fi\tle:'),
    'leading space': ' ' + pathToFileURL(target).href,
    'the built editor': pathToFileURL(builtFile).href,
  };
  for (const [pageName, page] of Object.entries(pages)) {
    for (const [how, addr] of Object.entries(addresses)) {
      check('refused: ' + how + ' on ' + pageName, await refused(page.goto(addr)));
    }
    check('refused: the main frame\'s goto on ' + pageName, await refused(page.mainFrame().goto(pathToFileURL(target).href)));
    check('the page stayed blank after the refusals on ' + pageName, page.url() === 'about:blank', page.url());
  }
  // A page the first page opens later (a popup) is guarded too.
  {
    const opener = pages['context.newPage()'];
    const popupWait = ctx.waitForEvent('page');
    await opener.evaluate(() => { window.open('about:blank'); });
    const popup = await popupWait;
    check('refused: a popup opened later by a page', await refused(popup.goto(pathToFileURL(target).href)));
    // And a page the context makes after the context was handed out, by a second newPage call.
    const later = await ctx.newPage();
    check('refused: a second page of the same context', await refused(later.goto(pathToFileURL(target).href)));
  }
  // The refusal does not get in the way of anything else.
  {
    const p = pages['browser.newPage()'];
    await p.goto('about:blank');
    await p.goto('data:text/html,<p id="d">data</p>');
    check('about: and data: addresses still open', (await p.locator('#d').count()) === 1);
    await E2E.openEditor(p);
    check('the editor opens over HTTP from the local server', /^http:\/\/127\.0\.0\.1:\d+\//.test(p.url()) && (await p.evaluate(() => !!window.Gridwalk)), p.url());
    const other = await p.evaluate(async () => (await fetch('/package.json')).status);
    check('the server also serves a repository file at its own path', other === 200, other);
    const missing = await p.evaluate(async () => (await fetch('/no/such/file.txt')).status);
    check('the server answers 404 for a missing file', missing === 404, missing);
    const outside = await p.evaluate(async () => (await fetch('/..%2f..%2fwindows/win.ini')).status);
    check('the server does not serve a path outside the repository', outside === 404, outside);
  }

  // Test two: the only addresses let through are the four named exceptions.
  check('exactly four exceptions are named', JSON.stringify(Object.keys(E2E.FILE_EXCEPTIONS).sort()) === JSON.stringify(FOUR.slice().sort()), Object.keys(E2E.FILE_EXCEPTIONS));
  for (const id of FOUR) {
    const p = await ctx2.newPage();
    await E2E.gotoFile(p, id, pathToFileURL(target).href);
    check('exception "' + id + '" opens a file: page', (await p.locator('#m').count()) === 1 && p.url().startsWith('file:'), p.url());
    await p.close();
  }
  {
    const p = await ctx2.newPage();
    check('an unknown exception name is refused', await (async () => { try { await E2E.gotoFile(p, 'my-own-check', pathToFileURL(target).href); return false; } catch (e) { return /not one of the four/.test(e.message); } })());
    check('a name from Object.prototype is refused', await (async () => { try { await E2E.gotoFile(p, 'constructor', pathToFileURL(target).href); return false; } catch (e) { return /not one of the four/.test(e.message); } })());
    check('gotoFile refuses an address that is not file:', await (async () => { try { await E2E.gotoFile(p, FOUR[0], 'http://127.0.0.1:1/'); return false; } catch (e) { return /file: addresses only/.test(e.message); } })());
    check('page.goto still refuses file: after the exceptions ran', await refused(p.goto(pathToFileURL(target).href)));
    await p.close();
  }

  await browser.close();
  fs.rmSync(target, { force: true });
  console.log(failed ? '\n' + failed + ' check(s) FAILED' : '\nAll file-guard checks passed on ' + E2E.name + '.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAIL: script error', e); process.exit(1); });
