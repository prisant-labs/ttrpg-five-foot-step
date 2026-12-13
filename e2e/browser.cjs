// Shared browser launch for the phase 1 scripts (e2e/editor-*.cjs).
// E2E_BROWSER = chromium (default), firefox or webkit. Chromium keeps the launch the scripts always used.
const pw = require('playwright');

const NAME = (process.env.E2E_BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'firefox', 'webkit'].includes(NAME)) {
  throw new Error('E2E_BROWSER must be chromium, firefox or webkit, got "' + NAME + '"');
}

function launch(extraArgs) {
  if (NAME === 'chromium') {
    // Full Chromium (channel "chromium"), because the headless shell hangs in first person.
    return pw.chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'].concat(extraArgs || []) });
  }
  const launching = pw[NAME].launch();
  return NAME === 'webkit' ? launching.then(patchWebkit) : launching;
}

// Playwright's click waits for a button to hold still across two animation frames. In headless WebKit on Windows those frames
// sometimes never arrive, and a click on a plainly visible button times out after 30 s, in a different script each run. In WebKit
// only, the page-level pointer actions skip that wait (force: true). They still scroll the element into view and click its centre.
// Chromium and Firefox keep Playwright's full wait.
const FORCED = ['click', 'dblclick', 'hover', 'check', 'uncheck'];
function patchPage(page) {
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
    return ctx;
  };
  return browser;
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

module.exports = { name: NAME, isChromium: NAME === 'chromium', launch, skip, ignoreConsole };
