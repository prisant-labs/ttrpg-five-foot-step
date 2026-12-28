// A file can name any word as a kind of floor or object, also a name that every JavaScript object has ("constructor", "toString"). Such a map must behave
// exactly as a map with a kind of a newer version does, which is a plain unknown kind: in all four styles of the map, in Walk, and in Bird's-eye (from above
// and walking). Pixels are compared inside one page. A control map (grass in place of the floor, or no object) must look different from the plain unknown
// kind in Walk and in Bird's-eye, so equal pictures prove that the odd squares are in view. Bird's-eye needs WebGL; a browser without it skips those pictures.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
const E2E = require('./browser.cjs');

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

const NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty'];
const PLAIN = 'kind_of_a_newer_version';

/** A saved file of 6 by 4 stone squares. what "floor": the middle two columns have the word as their floor. what "object": one object of that kind, or none for null. */
function file(what, word) {
  const w = JSON.stringify(word);
  // Written as text: an object literal would take a value named "__proto__" in its own way.
  const row = '[' + [0, 1, 2, 3, 4, 5].map((x) => '{"terrainId":' + (what === 'floor' && (x === 2 || x === 3) ? w : '"stone"') + '}').join() + ']';
  const objects = what === 'object' && word !== null ? '{"id":"obj_odd","typeId":' + w + ',"x":2,"y":1}' : '';
  return '{"schemaVersion":2,"id":"map_odd","name":"Odd words","settingId":"dungeon","levels":[{"id":"lvl_1","name":"L","width":6,"height":4,"cells":[' +
    [row, row, row, row].join() + '],"edges":[],"objects":[' + objects + ']}]}';
}

/** Loads the file and draws its level in every style of the map, then the editor's own screen in every style. */
const drawMap = (page, text) => page.evaluate(async (text) => {
  const G = window.Gridwalk, R = G.Render2D, out = { loaded: G.IO.loadText(text, 'odd.json'), pictures: {} };
  if (!out.loaded) return out;
  for (const styleId of Object.keys(R.STYLES)) {
    try { out.pictures[styleId] = R.renderToCanvas(G.Editor.state.map, G.Editor.level(), 40, { styleId }).toDataURL(); } catch (e) { out.pictures[styleId] = 'THROWS ' + e.message; }
  }
  const was = G.Editor.state.styleId;
  for (const styleId of Object.keys(R.STYLES)) { G.Editor.state.styleId = styleId; G.Editor.invalidate(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
  G.Editor.state.styleId = was; G.Editor.invalidate();
  return out;
}, text);

/** Walk, from the west edge of the loaded map, looking east at the odd squares. */
async function drawWalk(page) {
  try {
    await page.evaluate(() => { const R = window.Gridwalk.Raycaster; R.setReduceMotion(true); R.setDetail('normal', { adapt: false, rows: 380 }); R.pinClock(0); R.pinRipple(0); });
    await page.click('#btnViewFp');
    await page.waitForFunction(() => window.Gridwalk.Raycaster.isActive() && window.Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
    return await page.evaluate(() => { const R = window.Gridwalk.Raycaster; R.poke({ x: 0.5, y: 1.5, a: 0, pitch: -40, vx: 0, vy: 0 }); R.__abPrep(); R.renderOnce(); return document.getElementById('fp').toDataURL(); });
  } catch (e) {
    return 'THROWS ' + e.message.split('\n')[0];
  } finally {
    await page.click('#btnView2d').catch(() => {});
  }
}

/** Bird's-eye of the loaded map, opened as the DM opens it: one picture from above and one walking. */
async function drawBirdseye(page) {
  try {
    await page.click('#btnView3d');
    await page.waitForFunction(() => { const f = document.querySelector('.view3d iframe'); return !!(f && f.contentDocument && /\/birdseye\/index\.html/.test(f.contentDocument.URL) && f.contentDocument.readyState === 'complete'); }, null, { timeout: 30000 });
    const frame = await (await page.locator('.view3d iframe').elementHandle()).contentFrame();
    await frame.waitForFunction(() => (window.Spike && window.Spike.world) || /Could not build that map/.test(document.body.innerText), null, { timeout: 30000 });
    if (!(await frame.evaluate(() => !!window.Spike.world))) {
      const said = await frame.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200));
      return { over: 'THROWS ' + said, walk: 'THROWS ' + said };
    }
    const shoot = (walk) => frame.evaluate(async (walk) => {
      const S = window.Spike;
      S.fx.setReduced(true); S.lift.skip();
      if (walk) { S.setMode('walk'); Object.assign(S.state.P, { x: 0.5, z: 1.5, a: 0, pitch: -0.3, vx: 0, vz: 0 }); }
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (let i = 0; i < 200 && S.fx.bake().some((b) => b && b.pending); i++) await frames();
      await frames();
      S.ink.draw(); // one whole frame, read in the same task
      return S.renderer.domElement.toDataURL();
    }, walk);
    return { over: await shoot(false), walk: await shoot(true) };
  } catch (e) {
    const what = 'THROWS ' + e.message.split('\n')[0];
    return { over: what, walk: what };
  } finally {
    await page.click('#btnView2d').catch(() => {});
    await page.waitForSelector('.view3d', { state: 'detached', timeout: 10000 }).catch(() => {});
  }
}

const broken = (p) => (p.startsWith('THROWS') ? p.slice(0, 200) : 'another picture');

(async () => {
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' })).newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    // the browsers' own notes about their WebGL drivers are warnings too, and say nothing about the map
    page.on('console', (m) => { if ((m.type() === 'error' || (m.type() === 'warning' && !/WebGL/.test(m.text()))) && !E2E.ignoreConsole(m)) errors.push(m.type() + ': ' + m.text()); });
    await E2E.openEditor(page);
    await page.click('#new-create'); // the start-up picker covers the view buttons
    await page.addStyleTag({ content: '#stTool.flash { padding-top: 0 !important; padding-bottom: 0 !important; }' }); // a status message would change the size of the view for a few seconds
    const webgl = await page.evaluate(() => { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
    if (!webgl) E2E.skip("Bird's-eye shows an oddly named kind as a plain unknown kind", 'the browser has no WebGL context');

    /** Every picture of one file: the four styles, Walk, and the two of Bird's-eye. null when the file did not load. */
    const draw = async (text) => {
      const map = await drawMap(page, text);
      if (!map.loaded) return null;
      const views = { Walk: await drawWalk(page) };
      if (webgl) { const bird = await drawBirdseye(page); views["Bird's-eye from above"] = bird.over; views["Bird's-eye walking"] = bird.walk; }
      return Object.assign(map.pictures, views);
    };

    for (const what of ['floor', 'object']) {
      const a = (what === 'floor' ? 'a ' : 'an ') + what;
      errors.length = 0;
      const plain = await draw(file(what, PLAIN));
      const views = Object.keys(plain || {});
      report(a + ' of a plain unknown kind draws in every view', !!plain && views.length === (webgl ? 7 : 5) && views.every((v) => !plain[v].startsWith('THROWS')), views.map((v) => v + ' ' + plain[v].slice(0, 120)));
      const control = await draw(file(what, what === 'floor' ? 'grass' : null));
      for (const v of views.filter((v) => /Walk|Bird/.test(v))) report('the odd ' + what + ' is in view in ' + v + ': the control map looks different', !!control && control[v] !== plain[v] && !control[v].startsWith('THROWS'), control && control[v].slice(0, 120));
      report(a + ' of a plain unknown kind gives no error in the console', !errors.length, errors.slice(0, 3));
      for (const name of NAMES) {
        errors.length = 0;
        const odd = await draw(file(what, name));
        report(a + ' named ' + name + ' loads', !!odd);
        if (!odd) continue;
        for (const v of views) report(a + ' named ' + name + ' looks as a plain unknown kind does in ' + v, odd[v] === plain[v] && !odd[v].startsWith('THROWS'), broken(odd[v]));
        report(a + ' named ' + name + ' gives no error in the console', !errors.length, errors.slice(0, 3));
      }
    }
  } finally {
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
