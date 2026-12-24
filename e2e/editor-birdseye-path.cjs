// The editor opens the built Bird's-eye page directly (R1.9 X8). Build first (npm run build); npm run e2e does.
// Checks, in the editor opened over the shared server (e2e/serve.cjs): the embedded 3D view's address ends with /birdseye/index.html and
// carries from=editor and embed=1; no request goes to the old redirect page /prototypes/spike3d/; the map arrives in the page; Esc inside the
// frame closes the view; and "New tab" opens its own tab at the same page. Runs in Chromium, Firefox and WebKit (E2E_BROWSER).
// The map and Esc checks need the page to start, which needs WebGL; a browser without it skips those two checks, as editor-menu.cjs does.
const E2E = require('./browser.cjs');

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
  if (!ok) failed++;
};

(async () => {
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const requests = [];
    ctx.on('request', (r) => requests.push(new URL(r.url()).pathname));
    await E2E.openEditor(page); await page.click('#new-create');
    await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
    const editorName = await page.evaluate(() => Gridwalk.Editor.state.map.name);
    const webgl = await page.evaluate(() => { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });

    await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
    const src = await page.locator('.view3d iframe').getAttribute('src');
    const url = new URL(src, page.url());
    check('the embedded 3D view opens the built page: the address path ends with /birdseye/index.html', url.pathname.endsWith('/birdseye/index.html'), src);
    check('the address carries from=editor and embed=1', url.searchParams.get('from') === 'editor' && url.searchParams.get('embed') === '1', src);
    check('the address is relative, so the site under a folder works', !/^([a-z]+:)?\/\//i.test(src) && !src.startsWith('/'), src);

    const frame = () => page.frames().find((f) => /\/birdseye\/index\.html/.test(f.url()));
    await page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'); return !!(f && f.contentDocument && /\/birdseye\/index\.html/.test(f.contentDocument.URL) && f.contentDocument.readyState === 'complete'); }); // the page itself: the empty frame that is there first is complete too
    if (!webgl) {
      E2E.skip("the map reaches the Bird's-eye page, and Esc closes the view", 'the browser has no WebGL context');
    } else {
      await frame().waitForFunction(() => window.Spike && window.Spike.world && window.Spike.world.map, null, { timeout: 30000 });
      const pageName = await frame().evaluate(() => window.Spike.world.map.name);
      check("the map arrives in the Bird's-eye page: its name matches the editor's", !!editorName && pageName === editorName, { editorName, pageName });
      await frame().evaluate(() => window.focus());
      await page.locator('.view3d iframe').focus();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.view3d iframe'), null, { timeout: 5000 }).catch(() => {});
      check('Esc inside the page closes the 3D view in the editor', (await page.locator('.view3d iframe').count()) === 0 && (await page.evaluate(() => Gridwalk.Editor.state.mode)) === '2d');
    }
    check('no request went to the old redirect page /prototypes/spike3d/', !requests.some((p) => p.includes('/prototypes/spike3d/')), requests.filter((p) => p.includes('spike3d')));

    // New tab: the same address in the page's own tab.
    await page.click('#btnView3d').catch(() => {});
    if ((await page.locator('.view3d iframe').count()) === 0) { await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); }
    const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('#btnTab3d')]);
    await popup.waitForLoadState('commit');
    check("'New tab' opens the page in its own tab: the address path ends with /birdseye/index.html", new URL(popup.url()).pathname.endsWith('/birdseye/index.html') && new URL(popup.url()).searchParams.get('from') === 'editor', popup.url());
    check("the own tab did not go through the old redirect page", !requests.some((p) => p.includes('/prototypes/spike3d/')), requests.filter((p) => p.includes('spike3d')));
    await popup.close();
  } finally {
    await browser.close();
  }
  console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
