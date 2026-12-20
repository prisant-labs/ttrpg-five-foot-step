// Shared browser launch for the phase 1 scripts (e2e/editor-*.cjs).
// E2E_BROWSER = chromium (default), firefox or webkit. Chromium keeps the launch the scripts always used.
// FFS_E2E_TARGET = legacy (default) or vite: the build every script opens at "/". legacy is dist-legacy/gridwalk.html (npm run build-legacy),
// vite is dist/ (npm run build). e2e/serve.cjs reads it; E2E.target tells a script which one it is running against.
// The four file: checks of FILE_EXCEPTIONS open the one-file editor from disk under either target, so they need dist-legacy/gridwalk.html built too (F3 retires them).
const pw = require('playwright');

const NAME = (process.env.E2E_BROWSER || 'chromium').toLowerCase();
const TARGET = require('./serve.cjs').target(); // throws on a value other than legacy or vite
if (!['chromium', 'firefox', 'webkit'].includes(NAME)) {
  throw new Error('E2E_BROWSER must be chromium, firefox or webkit, got "' + NAME + '"');
}

// Software drawing, for a local pixel comparison (finding X-7 of the modernization run). With GPU drawing, two runs of one build can give
// different pixels on the owner's PC. Nothing uses this by default. Ask for it with launch(args, { software: true }) or FFS_E2E_SOFTWARE=1.
//   Chromium: SwiftShader draws WebGL and compositing on the CPU, and the canvas is unaccelerated. (--disable-gpu alone also works for 2D.)
//   Firefox:  prefs turn off layer acceleration and accelerated canvas. Headless Firefox on Windows is largely software already, and
//             there is no flag that names SwiftShader, so this is as far as Firefox goes.
//   WebKit:   Playwright's WebKit build offers no switch. It is not changed.
const SOFTWARE_CHROMIUM_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization', '--disable-accelerated-2d-canvas'];
const SOFTWARE_FIREFOX_PREFS = { 'layers.acceleration.disabled': true, 'gfx.canvas.accelerated': false, 'gfx.webrender.software': true };

function launch(extraArgs, opts) {
  const software = !!((opts && opts.software) || process.env.FFS_E2E_SOFTWARE === '1');
  let launching;
  if (NAME === 'chromium') {
    // Full Chromium (channel "chromium"), because the headless shell hangs in first person.
    const args = ['--no-sandbox'].concat(software ? SOFTWARE_CHROMIUM_ARGS : [], extraArgs || []);
    launching = pw.chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args });
  } else if (NAME === 'firefox') {
    launching = pw.firefox.launch(software ? { firefoxUserPrefs: SOFTWARE_FIREFOX_PREFS } : undefined);
  } else {
    launching = pw.webkit.launch();
  }
  return launching.then(guardFiles).then(NAME === 'webkit' ? patchWebkit : (b) => b);
}

// Playwright's click waits for a button to hold still across two animation frames. In headless WebKit on Windows those frames
// sometimes never arrive, and a click on a plainly visible button times out after 30 s, in a different script each run. In WebKit
// only, the page-level pointer actions skip that wait (force: true). They still scroll the element into view and click its centre.
// Chromium and Firefox keep Playwright's full wait.
const FORCED = ['click', 'dblclick', 'hover', 'check', 'uncheck'];
function patchPage(page) {
  if (page.__forced) return page;
  page.__forced = true;
  for (const m of FORCED) {
    const orig = page[m].bind(page);
    page[m] = (selector, options) => orig(selector, { force: true, ...options });
  }
  return page;
}
function patchWebkit(browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => {
    const ctx = await newContext(...a);
    const newPage = ctx.newPage.bind(ctx);
    ctx.newPage = async (...b) => patchPage(await newPage(...b));
    ctx.on('page', patchPage);
    return ctx;
  };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...b) => patchPage(await newPage(...b));
  return browser;
}

// ---- The refusal of file: addresses --------------------------------------------------------------------------------------------
// Every phase 1 script opens the editor over HTTP from e2e/serve.cjs. page.goto of every page of every browser (Chromium, Firefox, WebKit),
// of every context, however the page was made (browser.newPage(), context.newPage(), a popup a page opens later), refuses any address
// whose scheme is file:, however it was built (a string, pathToFileURL, a URL object, mixed case, stray tabs).
// The only page loads that may open a file: address are the four named in FILE_EXCEPTIONS, and only through gotoFile(page, id, url).
// They test the one-file editor opened from disk, which stays the product until the Vite build replaces it. F3 retires them.
const FILE_EXCEPTIONS = {
  'fp-modes-requests': 'e2e/editor-fp-modes.cjs: the check that counts network requests of a file: page',
  'prebuilts-share-link-a': 'e2e/editor-prebuilts-firstperson.cjs: the first Share link check, which expects a file: page to point at the public site (page p1)',
  'prebuilts-share-link-b': 'e2e/editor-prebuilts-firstperson.cjs: the second Share link check, on the same page p1 (also the source of q1-share-dialog.png)',
  'fp-detail-parity': 'e2e/editor-fp-detail.cjs: the texture parity check, which opens two patched copies of the built file',
};
const rawGoto = new WeakMap();
const GUARD = Symbol('fileGuard');
function isFileAddress(url) {
  const s = String(url).replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '');
  if (/^file:/i.test(s)) return true;
  try { return new URL(s).protocol === 'file:'; } catch (e) { return false; }
}
function refuse(url) {
  return new Error('e2e/browser.cjs: refusing to open a file: address (' + String(url).slice(0, 120) + '). Open the editor over HTTP with E2E.openEditor(page). '
    + 'Only the four checks in FILE_EXCEPTIONS (' + Object.keys(FILE_EXCEPTIONS).join(', ') + ') may open a file: page, through E2E.gotoFile(page, id, url).');
}
function guardPage(page) {
  if (!page || page[GUARD]) return page;
  page[GUARD] = true;
  const orig = page.goto.bind(page);
  page.goto = (url, options) => (isFileAddress(url) ? Promise.reject(refuse(url)) : orig(url, options));
  const frame = page.mainFrame();
  const origFrame = frame.goto.bind(frame);
  rawGoto.set(page, origFrame); // page.goto calls frame.goto inside Playwright, so the unguarded one is the frame's
  frame.goto = (url, options) => (isFileAddress(url) ? Promise.reject(refuse(url)) : origFrame(url, options));
  return page;
}
function guardFiles(browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => {
    const ctx = await newContext(...a);
    guardContext(ctx);
    return ctx;
  };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...a) => {
    const page = guardPage(await newPage(...a));
    guardContext(page.context());
    return page;
  };
  // browser.close() also stops the shared server, so a script needs no extra line to close it.
  const close = browser.close.bind(browser);
  browser.close = async (...a) => { try { return await close(...a); } finally { await stopServer(); } };
  return browser;
}
function guardContext(ctx) {
  if (ctx[GUARD]) return ctx;
  ctx[GUARD] = true;
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => guardPage(await newPage(...a));
  ctx.on('page', guardPage);
  for (const p of ctx.pages()) guardPage(p);
  return ctx;
}
// The only way to open a file: address. `id` must be one of FILE_EXCEPTIONS.
function gotoFile(page, id, url, options) {
  if (!Object.prototype.hasOwnProperty.call(FILE_EXCEPTIONS, id)) return Promise.reject(new Error('e2e/browser.cjs: "' + id + '" is not one of the four file: exceptions (' + Object.keys(FILE_EXCEPTIONS).join(', ') + ')'));
  if (!isFileAddress(url)) return Promise.reject(new Error('e2e/browser.cjs: gotoFile is for file: addresses only; use page.goto for ' + String(url).slice(0, 80)));
  const orig = rawGoto.get(page);
  if (!orig) return Promise.reject(new Error('e2e/browser.cjs: this page was not made through a browser from E2E.launch()'));
  return orig(url, options);
}

// ---- The server and the editor page --------------------------------------------------------------------------------------------
// The server starts when a script opens its first page and closes with browser.close(). `editor` names another built file to serve at /
// (for FP_MOTION_HTML, REPAINT_SEAM_HTML, FPD_BUILD, SEAMS_HTML); it may sit outside the repository.
let serverPromise = null, serverEditor;
function serve(opts) {
  const editor = (opts && opts.editor) ? require('path').resolve(opts.editor) : undefined;
  if (serverPromise) {
    if (editor !== undefined && editor !== serverEditor) return Promise.reject(new Error('e2e/browser.cjs: the server already serves ' + (serverEditor || 'the built editor') + ' at /; one script serves one editor file'));
    return serverPromise;
  }
  serverEditor = editor;
  serverPromise = require('./serve.cjs').start({ editor });
  return serverPromise;
}
async function stopServer() {
  if (!serverPromise) return;
  const p = serverPromise; serverPromise = null; serverEditor = undefined;
  try { (await p).close(); } catch (e) { /* the server never started */ }
}
// The full address of a path on the server, for example E2E.url('/prototypes/spike3d/index.html').
async function url(p) { return (await serve()).url.replace(/\/$/, '') + (p || '/'); }
// After a page load: wait for window.Gridwalk and for the first two animation frames to run. This replaces the fixed 400 to 500 ms waits.
async function ready(page) {
  await page.waitForFunction(() => !!(window.Gridwalk && window.Gridwalk.Editor));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}
// Open the editor over HTTP and wait until it is ready. opts: { editor: another built file to serve at /, path: another address on the server
// (default "/"), waitUntil: passed to goto }. Call page.clock.install() or addInitScript before this, as before.
async function openEditor(page, opts) {
  opts = opts || {};
  const base = await serve({ editor: opts.editor });
  const res = await page.goto(base.url.replace(/\/$/, '') + (opts.path || '/'), opts.waitUntil ? { waitUntil: opts.waitUntil } : undefined);
  await ready(page);
  if (!opts.path || opts.path === '/') await proveBuild(page);
  return res;
}
// Prove the build under test: the page at the served root must be the build FFS_E2E_TARGET names. The Vite build loads a module script from assets/ and
// has no inline script of editor size; the one-file build is the opposite. A mismatch throws, naming the target. An explicitly named editor file
// (opts.editor, as FP_MOTION_HTML, REPAINT_SEAM_HTML, SEAMS_HTML and FPD_BUILD pass) or FFS_E2E_ROOT is not checked; one line names the file once.
const BIG_INLINE = 100000;
let namedNoted = false;
async function proveBuild(page) {
  if (serverEditor || process.env.FFS_E2E_ROOT) {
    if (!namedNoted) { namedNoted = true; console.log('build check skipped: the page was opened from ' + (serverEditor || ('FFS_E2E_ROOT=' + process.env.FFS_E2E_ROOT))); }
    return;
  }
  const f = await page.evaluate((big) => ({
    moduleAssets: [...document.scripts].filter((s) => s.type === 'module' && (s.getAttribute('src') || '').includes('assets/')).length,
    bigInline: [...document.scripts].filter((s) => !s.src && s.textContent.length > big).length,
  }), BIG_INLINE);
  const isVite = f.moduleAssets > 0 && f.bigInline === 0, isLegacy = f.moduleAssets === 0 && f.bigInline > 0;
  if (TARGET === 'vite' ? !isVite : !isLegacy) {
    throw new Error('e2e/browser.cjs: FFS_E2E_TARGET=' + TARGET + ' but the page at the served root is not that build (module scripts from assets/: ' + f.moduleAssets + ', inline scripts over ' + BIG_INLINE + ' characters: ' + f.bigInline + ')');
  }
}
// Reload the page and wait until the editor is ready again (replaces page.reload() followed by a fixed wait).
async function reloadEditor(page) {
  await page.reload();
  await ready(page);
}

// Print a skip line in the shape docs/TESTING.md lists, e.g. skip('clipboard', 'no permission grant').
function skip(what, reason) {
  console.log('skipped on ' + NAME + ': ' + what + ' (' + reason + ')');
}

// True for a console message that the browser itself prints and the page did not cause. Firefox warns about
// layout forced before stylesheets load, in any page that uses a script before the CSS finishes. Chromium prints nothing like it.
function ignoreConsole(m) {
  return NAME === 'firefox' && m.type() === 'warning' && /Layout was forced before the page was fully loaded/.test(m.text());
}

// Draw every pixel of the page afresh, before each of the 18 screenshots that CI compares pixel for pixel between the one-file build and the Vite build.
// Chromium keeps what it drew and redraws only the parts that change. A few anti-aliased corners come out one level apart,
// depending on how their patch was last redrawn. That depends on paint timing, not on the page's state.
// On 2026-12-19 it gave 28 corner pixels of the Save, Share, Preferences and Help buttons in p5-fp-door.png, and then more in y-fp-tower.png, in the same page state.
// A temporary rule changes every element's background for two frames and is then removed, and two more frames pass, so the shot shows only the current page.
// Call it after every other wait and immediately before page.screenshot. Do not use it before a shot that is not compared.
const repaintAll = (p) => p.evaluate(() => new Promise((resolve) => {
  const s = document.createElement('style');
  s.textContent = '*, *::before, *::after { background-color: rgb(1, 2, 3) !important; }';
  document.head.appendChild(s);
  requestAnimationFrame(() => requestAnimationFrame(() => { s.remove(); requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
}));
module.exports = { repaintAll, name: NAME, target: TARGET, isChromium: NAME === 'chromium', launch, skip, ignoreConsole, openEditor, reloadEditor, ready, serve, url, gotoFile, FILE_EXCEPTIONS, isFileAddress };
