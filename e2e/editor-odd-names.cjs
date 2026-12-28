// A file can name any word as a kind of floor or object, also a name that every JavaScript object has ("constructor", "toString"). Such a map must draw in
// all four styles exactly as a map with a kind of a newer version does, which is a plain unknown kind. Pixels are compared inside one page.
// Walk and Bird's-eye are not checked here.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
const E2E = require('./browser.cjs');

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

const NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty'];
const PLAIN = 'kind_of_a_newer_version';

/** A saved file of 6 by 4 stone squares. what "floor": the middle two columns have the word as their floor. what "object": one object of that kind. */
function file(what, word) {
  const w = JSON.stringify(word);
  // Written as text: an object literal would take a value named "__proto__" in its own way.
  const row = '[' + [0, 1, 2, 3, 4, 5].map((x) => '{"terrainId":' + (what === 'floor' && (x === 2 || x === 3) ? w : '"stone"') + '}').join() + ']';
  const objects = what === 'object' ? '{"id":"obj_odd","typeId":' + w + ',"x":2,"y":1}' : '';
  return '{"schemaVersion":2,"id":"map_odd","name":"Odd words","settingId":"dungeon","levels":[{"id":"lvl_1","name":"L","width":6,"height":4,"cells":[' +
    [row, row, row, row].join() + '],"edges":[],"objects":[' + objects + ']}]}';
}

(async () => {
  const browser = await E2E.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !E2E.ignoreConsole(m)) errors.push(m.type() + ': ' + m.text()); });
    await E2E.openEditor(page);
    /** Loads the file and draws its level in every style. */
    const draw = (text) => page.evaluate((text) => {
      const G = window.Gridwalk, R = G.Render2D, out = { loaded: G.IO.loadText(text, 'odd.json'), pictures: {} };
      if (!out.loaded) return out;
      for (const styleId of Object.keys(R.STYLES)) {
        try { out.pictures[styleId] = R.renderToCanvas(G.Editor.state.map, G.Editor.level(), 40, { styleId }).toDataURL(); } catch (e) { out.pictures[styleId] = 'THROWS ' + e.message; }
      }
      return out;
    }, text);
    for (const what of ['floor', 'object']) {
      const a = (what === 'floor' ? 'a ' : 'an ') + what;
      const plain = await draw(file(what, PLAIN));
      const styles = Object.keys(plain.pictures);
      report(a + ' of a plain unknown kind draws in four styles', plain.loaded && styles.length === 4 && styles.every((s) => !plain.pictures[s].startsWith('THROWS')), styles.map((s) => plain.pictures[s].slice(0, 80)));
      for (const name of NAMES) {
        errors.length = 0;
        const odd = await draw(file(what, name));
        report(a + ' named ' + name + ' loads', odd.loaded);
        if (!odd.loaded) continue;
        for (const s of styles) {
          report(a + ' named ' + name + ' draws as a plain unknown kind does in ' + s, odd.pictures[s] === plain.pictures[s], odd.pictures[s].startsWith('THROWS') ? odd.pictures[s] : 'another picture');
        }
        // the editor's own drawing of the screen, in every style
        await page.evaluate(async () => {
          const G = window.Gridwalk;
          for (const styleId of Object.keys(G.Render2D.STYLES)) { G.Editor.state.styleId = styleId; G.Editor.invalidate(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
        });
        report(a + ' named ' + name + ' gives no error in the console', !errors.length, errors.slice(0, 3));
      }
    }
  } finally {
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
