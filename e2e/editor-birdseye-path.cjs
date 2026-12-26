// The editor opens the built Bird's-eye page directly (R1.9 X8). Build first (npm run build); npm run e2e does.
// Checks, in the editor opened over the shared server (e2e/serve.cjs): the embedded 3D view's address ends with /birdseye/index.html and
// carries from=editor and embed=1; no request goes to the old redirect page /prototypes/spike3d/; the map arrives in the page; Esc inside the
// frame closes the view; and "New tab" opens its own tab at the same page. Runs in Chromium, Firefox and WebKit (E2E_BROWSER).
// Last, in Chromium only: twenty returns to the map keep no more old 3D views in memory than one return does (#184), neither their frames nor their pages.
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

    const frame = async () => { for (let i = 0; ; i++) { const f = page.frames().find((x) => /\/birdseye\/index\.html/.test(x.url())); if (f || i > 200) return f; await page.waitForTimeout(50); } }; // the frame is there before its page is
    await page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'); return !!(f && f.contentDocument && /\/birdseye\/index\.html/.test(f.contentDocument.URL) && f.contentDocument.readyState === 'complete'); }); // the page itself: the empty frame that is there first is complete too
    if (!webgl) {
      E2E.skip("the map reaches the Bird's-eye page, and Esc closes the view", 'the browser has no WebGL context');
    } else {
      await (await frame()).waitForFunction(() => window.Spike && window.Spike.world && window.Spike.world.map, null, { timeout: 30000 });
      const pageName = await (await frame()).evaluate(() => window.Spike.world.map.name);
      check("the map arrives in the Bird's-eye page: its name matches the editor's", !!editorName && pageName === editorName, { editorName, pageName });
      await (await frame()).evaluate(() => window.focus());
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
    if (webgl) {
      await popup.waitForFunction(() => window.early && window.early.message === null, null, { timeout: 30000 });
      check('in a tab of its own, Ctrl+S is left to the browser', await popup.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true }))));
    }
    await popup.close();

    // No shortcut key may change the map while the 3D view covers it, whichever button has the keyboard. The panel's own boxes still work. Refresh keeps the keyboard after a click.
    await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });
    await page.evaluate(() => { const E = Gridwalk.Editor, L = E.state.map.levels.find((l) => l.objects.some((o) => o.typeId === 'goblin')) || E.level(), o = L.objects.find((x) => x.typeId === 'goblin') || L.objects[0]; E.setLevel(E.state.map.levels.indexOf(L)); E.setTool('select'); E.select({ kind: 'object', ids: [o.id] }); Gridwalk.UI.focusMap(); });
    const state = () => page.evaluate(() => { const s = Gridwalk.Editor.state; return JSON.stringify([Gridwalk.IO.toJSON(s.map), Gridwalk.History.sizes(), s.selection, s.view, s.showGrid, s.showLight, s.showGhost, s.brushSize]); });
    const plain = await state();
    for (const k of ['ArrowRight', 'ArrowRight', 'Control+z', 'Control+c']) await page.keyboard.press(k); // something to undo, to redo and to paste
    check('on the map an arrow key moves the selected creature', (await state()) !== plain);
    await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe');
    await page.click('#btnRefresh3d');
    const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'r', 'Control+d', 'Control+v', 'Control+x', 'Control+z', 'Control+y', 'Control+Shift+Z', 'Control+a', 'Delete', 'Backspace', 'g', 'h', '[', ']', '0', '+', '-'];
    for (const id of ['btnRefresh3d', 'btnHelp']) {
      await page.locator('#' + id).focus();
      const changed = []; let was = await state();
      for (const k of KEYS) { await page.keyboard.press(k); if (k === 'Control+v') await page.waitForTimeout(150); const s = await state(); if (s !== was) changed.push(k); was = s; }
      check('in the 3D view, with the keyboard on #' + id + ', no shortcut key changes the map or how it is shown', changed.length === 0, changed);
    }
    check('the 3D view is still open after those keys', (await page.locator('.view3d iframe').count()) === 1);
    const said = (text) => page.waitForFunction((x) => document.getElementById('stTool').textContent.includes(x), text, { timeout: 3000 }).then(() => true, () => false);
    await page.locator('#btnRefresh3d').focus(); await page.keyboard.press('Control+c');
    check('Ctrl+C there says to go back to the map to paste', await said('Go back to the map to paste.'));
    await page.keyboard.press('Control+v');
    check('Ctrl+V there says that nothing was pasted', await said('Nothing was pasted.'));
    const x = () => page.evaluate(() => { const E = Gridwalk.Editor; return [E.level().objects.find((o) => o.id === E.state.selection.ids[0]).x, Number(document.getElementById('prop-x').value)]; });
    const x0 = (await x())[0]; await page.locator('#prop-x').focus(); await page.keyboard.press(x0 ? 'ArrowDown' : 'ArrowUp'); const x1 = await x();
    check('an arrow key in the panel\'s X box still moves the object, and the box shows it', x1[0] === (x0 ? x0 - 1 : 1) && x1[1] === x1[0], { x0, x1 });
    const count = () => page.evaluate(() => Gridwalk.Editor.level().objects.length), n = await count();
    await page.click('#props button:text-is("Delete")');
    check('the Delete button in the panel still deletes', (await count()) === n - 1, [n, await count()]);
    await page.locator('#btnRefresh3d').focus(); await page.keyboard.press('b');
    check('a tool key still goes back to the map with that tool', (await page.evaluate(() => Gridwalk.Editor.state.tool)) === 'brush' && (await page.locator('.view3d').count()) === 0);
    await page.keyboard.press('Control+z');
    check('back on the map, Ctrl+Z works again', (await count()) === n, [n, await count()]);

    // A closed window leaves the keyboard on the map that Bird's-eye covers. Tab there must move the keyboard, not start Walk.
    const mode = () => page.evaluate(() => Gridwalk.Editor.state.mode), views = () => page.locator('.view3d iframe').count();
    const closed = () => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const openBird = async () => { if ((await mode()) === 'fp') await page.evaluate(() => Gridwalk.Raycaster.exit()); if (!(await views())) await page.click('#btnView3d'); await page.waitForSelector('.view3d iframe'); };
    await openBird();
    for (const [button, what] of [['#btnHelp', 'the shortcut window'], ['#btnPrefs', 'Preferences']]) {
      await openBird(); await page.click(button); await page.waitForSelector('#modalRoot .modal'); await page.keyboard.press('Escape'); await closed();
      await page.keyboard.press('Tab'); await page.waitForTimeout(200);
      check("after " + what + " in Bird's-eye, Tab does not start Walk", (await mode()) === '2d' && (await views()) === 1, [await mode(), await views()]);
    }
    await openBird(); await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });

    // A held Esc does its one thing, and the repeats do not go on to drop the selection.
    const choose = () => page.evaluate(() => { const E = Gridwalk.Editor; E.setTool('select'); E.select({ kind: 'object', ids: [E.level().objects[0].id] }); Gridwalk.UI.focusMap(); });
    const chosen = () => page.evaluate(() => (Gridwalk.Editor.state.selection ? Gridwalk.Editor.state.selection.ids.length : 0));
    const holdEsc = async () => { await page.keyboard.down('Escape'); await page.waitForTimeout(150); for (let i = 0; i < 4; i++) { await page.keyboard.down('Escape'); await page.waitForTimeout(60); } await page.keyboard.up('Escape'); };
    await choose(); await openBird(); await page.locator('#btnRefresh3d').focus(); await holdEsc();
    check("Esc held in Bird's-eye closes the view and keeps the selection", (await views()) === 0 && (await chosen()) === 1, [await views(), await chosen()]);
    if (webgl) {
      await choose(); await openBird(); await (await frame()).waitForFunction(() => window.Spike && window.Spike.world && window.Spike.world.map, null, { timeout: 30000 });
      await (await frame()).evaluate(() => window.focus()); await page.locator('.view3d iframe').focus(); await holdEsc();
      await page.waitForFunction(() => !document.querySelector('.view3d iframe'), null, { timeout: 5000 }).catch(() => {});
      check('the same from the 3D picture', (await views()) === 0 && (await chosen()) === 1, [await views(), await chosen()]);
    } else E2E.skip('Esc held in the 3D picture', 'the browser has no WebGL context');
    await choose(); await page.click('#btnHelp'); await page.waitForSelector('#modalRoot .modal'); await holdEsc(); await closed();
    check('Esc held over a window closes it and keeps the selection', (await chosen()) === 1, await chosen());
    await page.keyboard.press('Escape');
    check('the next press of Esc drops the selection', (await chosen()) === 0, await chosen());

    // Save, open and Backspace with the keyboard in the 3D picture (src/birdseye/input.ts): the browser must not answer them.
    let downloads = 0; page.on('download', () => downloads++);
    const asks = async (event, key) => (await Promise.all([page.waitForEvent(event, { timeout: 4000 }).catch(() => null), page.keyboard.press(key)]))[0];
    const held = async () => { const n = downloads; await page.keyboard.down('Control'); for (let i = 0; i < 4; i++) { await page.keyboard.down('s'); await page.waitForTimeout(60); } await page.keyboard.up('s'); await page.keyboard.up('Control'); await page.waitForTimeout(500); return downloads - n; };
    const picture = async () => (await page.$('.view3d iframe')).contentFrame();
    const onMap = await held();
    await openBird();
    if (webgl) {
      const f = await picture(); await f.waitForFunction(() => window.Spike && window.Spike.world && window.early.message === null, null, { timeout: 30000 });
      const box = await page.locator('.view3d iframe').boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const chooser = await asks('filechooser', 'Control+o');
      check('Ctrl+O with the keyboard in the 3D picture asks for a map file', !!chooser);
      if (chooser) await chooser.setFiles([]);
      check('Ctrl+S there saves the map, and the view stays open', !!(await asks('download', 'Control+s')) && (await views()) === 1, await views());
      await f.evaluate(() => { window.__kept = []; window.addEventListener('keydown', (e) => window.__kept.push(e.key + ':' + e.defaultPrevented)); });
      await page.keyboard.press('Backspace'); await page.waitForTimeout(300);
      const kept = await f.evaluate(() => window.__kept.join()).catch(() => 'the page is gone');
      check('Backspace there is held back from the browser', kept === 'Backspace:true' && (await views()) === 1, kept);
      const inPicture = await held();
      check('a held Ctrl+S there saves once, which is no more often than on the map', inPicture === 1 && onMap >= 1, { inPicture, onMap });
      const at = () => f.evaluate(() => { const i = window.Spike.info(); return i.x.toFixed(2) + ',' + i.z.toFixed(2); });
      await f.evaluate(() => window.Spike.setMode('walk')); await page.waitForTimeout(300);
      await f.evaluate(() => { const s = window.Spike.state, p = s.P; for (let a = 0; a < 6.3; a += Math.PI / 2) if (window.Spike.canStand(p.x + Math.sin(a), p.z - Math.cos(a))) { p.a = a + Math.PI; break; } }); // open floor behind the walker
      const was = await at(); await page.keyboard.down('Control'); await page.keyboard.down('s'); await page.waitForTimeout(500); await page.keyboard.up('s'); await page.keyboard.up('Control'); await page.waitForTimeout(200);
      check('Ctrl+S while walking in the picture does not also step backwards', (await at()) === was, [was, await at()]);
      await f.evaluate(() => window.Spike.setMode('over'));
    } else E2E.skip('Ctrl+S, Ctrl+O and Backspace in the loaded 3D picture', 'the browser has no WebGL context');
    const n0 = downloads; await page.evaluate(() => window.postMessage({ type: 'ffs-file-key', key: 's' }, location.origin)); await page.waitForTimeout(400);
    check('the same message from anywhere but the view does nothing', downloads === n0, downloads - n0);
    await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });

    // The same keys while the 3D code is still on its way, with the keyboard already in the frame.
    let arrive; const gate = new Promise((r) => { arrive = r; });
    await ctx.route('**/assets/birdseye-*.js', async (route) => { await gate; await route.continue().catch(() => {}); }); // the browser may be closing by then
    await page.click('#btnView3d'); await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'IFRAME');
    check('while the 3D code loads, Ctrl+S in the frame saves the map', !!(await asks('download', 'Control+s')));
    const early = await asks('filechooser', 'Control+o');
    check('and Ctrl+O asks for a map file', !!early);
    if (early) await early.setFiles([]);
    arrive();

    // Twenty returns to the map with the mouse keep no more old views in memory than one return does (#184, repaired by #338). This counts the old
    // frames that a garbage collection cannot free, and the pages that were in them: a page is the part that holds the memory, and it can stay
    // behind without its frame, for example when something keeps its window. It reads no memory size and no time, and only Chromium lets a script
    // ask for the collection.
    if (!E2E.isChromium) E2E.skip('the count of old 3D views kept after twenty returns to the map', 'only Chromium lets a script ask for a garbage collection');
    else {
      // Motion on, because with Reduce motion the view is removed at once and never had this fault.
      const c2 = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference' }), p2 = await c2.newPage();
      p2.setDefaultTimeout(20000);
      // An empty page stands in for Bird's-eye: what counts is what the editor keeps, and twenty loads of the real page would take minutes.
      await p2.route(/\/birdseye\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>empty</title>' }));
      await E2E.openEditor(p2); await p2.click('#new-create');
      const cdp = await c2.newCDPSession(p2);
      await p2.evaluate(() => { window.__views = []; window.__pages = []; });
      const visit = async () => {
        await p2.click('#btnView3d');
        await p2.waitForFunction(() => { const f = document.querySelector('.view3d-frame'); return !!(f && f.contentDocument && f.contentDocument.URL !== 'about:blank' && f.contentDocument.readyState === 'complete'); });
        await p2.evaluate(() => { const f = document.querySelector('.view3d-frame'); window.__views.push(new WeakRef(f)); window.__pages.push(new WeakRef(f.contentDocument)); });
        await p2.click('#btnView2d');
        await p2.waitForFunction(() => !document.querySelector('.view3d, .view3d-out'));
      };
      const kept = async () => { await cdp.send('HeapProfiler.collectGarbage'); return p2.evaluate(() => { const alive = (l) => l.filter((w) => w.deref()).length; return { visits: window.__views.length, views: alive(window.__views), pages: alive(window.__pages) }; }); };
      await visit();
      const one = await kept();
      for (let i = 1; i < 20; i++) await visit();
      const twenty = await kept();
      for (const [what, k] of [['3D views', 'views'], ['pages of the 3D view', 'pages']])
        check('after twenty returns to the map with the mouse, no more old ' + what + ' stay in memory than after one (' + one[k] + ' after one, ' + twenty[k] + ' after twenty)',
          one.visits === 1 && twenty.visits === 20 && twenty[k] <= one[k], { one, twenty });
      await c2.close();
    }
  } finally {
    await browser.close();
  }
  console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
