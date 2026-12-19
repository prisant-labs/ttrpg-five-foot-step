// SPIKE ONLY (criterion S-B8). Opens a build folder over HTTP twice, with the switch off and with it on (?spikechunk=1), and lists every
// request for a .js file. With the switch off the page must fetch the entry file only; with it on, the dummy chunk as well.
//   FFS_E2E_ROOT=dist-vite FFS_E2E_PORT=4831 node scripts/spike-chunk-check.cjs
const E2E = require('../e2e/browser.cjs');
(async () => {
  const browser = await E2E.launch();
  let bad = 0;
  for (const on of (process.env.SPIKE_LIST_ONLY === '1' ? [false] : [false, true])) { // SPIKE_LIST_ONLY=1: only list the .js requests (a build without the dummy chunk)
    const page = await (await browser.newContext()).newPage();
    const js = [], errors = [];
    page.on('request', (r) => { if (/\.js(\?|$)/.test(new URL(r.url()).pathname)) js.push(new URL(r.url()).pathname); });
    page.on('pageerror', (e) => errors.push(e.message));
    const base = (await E2E.serve()).url;
    await page.goto(base + (on ? '?spikechunk=1' : '')); await E2E.ready(page);
    await page.waitForTimeout(500);
    const loaded = await page.evaluate(() => window.__spikeChunk || null);
    const chunkRequests = js.filter((p) => /dummy-chunk/.test(p));
    console.log('switch ' + (on ? 'ON ' : 'OFF') + ': .js requests = ' + JSON.stringify(js) + '; chunk requests = ' + chunkRequests.length + '; window.__spikeChunk = ' + JSON.stringify(loaded && loaded.slice(0, 22)) + '; page errors = ' + errors.length);
    if (process.env.SPIKE_LIST_ONLY === '1') continue;
    if (on ? !(chunkRequests.length === 1 && loaded) : (chunkRequests.length !== 0 || loaded)) bad++;
    if (errors.length) bad++;
  }
  await browser.close();
  console.log(bad ? 'S-B8 CHECK FAILED' : 'S-B8 CHECK PASSED: no chunk request with the switch off, one with it on');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
