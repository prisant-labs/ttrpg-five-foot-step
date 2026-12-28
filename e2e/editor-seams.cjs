// Browser checks of nine seams of the phase 1 editor that no other script covers: opening an old save through the file picker,
// the pixels of a PNG export, dropping a map file, the Copy JSON dialog and Ctrl+C, autosave restore after a reload, four preference
// keys across a reload, a draw of every 2D icon and every first-person sprite, the exact list of gridwalk.* storage keys, and a cold
// start from the storage the released 0.6.0 editor wrote. A later stage rebuilds the editor with a bundler and moves its storage behind a
// platform layer; these are the paths where such a change breaks the editor without another test noticing.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/seams-*.png (never compared with
// references), exits non-zero on any failure. SEAMS_HTML names another built editor file, so a deliberately broken copy can be tested
// without touching the editor modules in src/editor/. E2E_BROWSER picks chromium (default), firefox or webkit.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const V1_FILE = path.resolve(__dirname, 'fixtures/v1-save.battlemap.json');
const STORAGE_060_FILE = path.resolve(__dirname, 'fixtures/v0.6.0-storage.json');
let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
  if (!ok) failed++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// localStorage lists its keys in a different order in each browser, so stores are compared as sorted lists.
const sameStore = (a, b) => same(Object.entries(a).sort(), Object.entries(b).sort());

// The gridwalk.* keys the editor writes in the session that check 8 plays, sorted. A key added, renamed or dropped by a later stage fails here.
const EXPECTED_SESSION_KEYS = [
  'gridwalk.ambience',
  'gridwalk.autosave.kept.v1',
  'gridwalk.autosave.v1',
  'gridwalk.collapsed',
  'gridwalk.libOpen',
  'gridwalk.newMapStarter',
  'gridwalk.style',
];

(async () => {
  const browser = await E2E.launch();
  const open = [];
  const errors = [];

  /** A fresh context (so a fresh localStorage), with the editor loaded. init runs before any of the editor's own code, on every navigation. */
  async function fresh(opts) {
    opts = opts || {};
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    open.push(ctx);
    if (opts.grantClipboard && E2E.isChromium) await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    if (opts.init) await ctx.addInitScript(opts.init.fn, opts.init.arg);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error') errors.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(page, { editor: process.env.SEAMS_HTML }); // the server serves the named build at /
    return { ctx, page };
  }
  const ev = (page, fn, arg) => page.evaluate(fn, arg);
  const blankMap = async (page, name) => { await page.click('#new-blank'); if (name) await page.fill('#new-name', name); await page.click('#new-create'); await page.waitForTimeout(250); };
  const dungeonMap = async (page, name) => { await page.click('.setting-card:has-text("Dungeon")'); if (name) await page.fill('#new-name', name); await page.click('#new-create'); await page.waitForTimeout(250); };
  /** Draws a room with the Room tool, by mouse, like a DM would. */
  async function drawRoom(page) {
    const box = await page.locator('#cv').boundingBox();
    await ev(page, () => { const v = Gridwalk.Editor.state.view; v.zoom = 38; v.ox = 184; v.oy = 30; Gridwalk.Editor.invalidate(); });
    const v = await ev(page, () => Gridwalk.Editor.state.view);
    const at = (x, y) => ({ x: box.x + v.ox + x * v.zoom, y: box.y + v.oy + y * v.zoom });
    const a = at(3.5, 3.5), b = at(9.5, 8.5);
    await page.keyboard.press('m');
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 }); await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up(); await page.waitForTimeout(100);
  }
  const mapJson = (page) => ev(page, () => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
  const storageKeys = (page) => ev(page, () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('gridwalk.')) o[k] = localStorage.getItem(k); } return o; });
  // A plain toast shows in the status line (#stTool); a warning or error is a banner (.toast).
  const toastText = (page) => ev(page, () => [document.getElementById('stTool').innerText].concat([...document.querySelectorAll('.toast')].map((e) => e.innerText)).join(' | '));

  const checks = [];
  const add = (name, fn) => checks.push({ name, fn });

  // 1. An old save through the file picker
  add('1. Open button and file picker open a schema v1 save, which migrates', async () => {
    const { page } = await fresh();
    const v1 = JSON.parse(fs.readFileSync(V1_FILE, 'utf8'));
    await blankMap(page, 'Before the open');
    await page.click('#btnFile');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btnLoad')]);
    await chooser.setFiles(V1_FILE);
    await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Old Keep v1');
    const got = await ev(page, () => {
      const m = JSON.parse(JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map))), L = m.levels[0];
      return { v: m.schemaVersion, seed: m.seed, openSky: L.lighting.openSky, w: L.width, h: L.height, cells: L.cells.flat().filter(Boolean).length, edges: L.edges.length, types: L.objects.map((o) => o.typeId).sort(),
        door: L.edges.find((e) => e.type === 'door' && e.x === 3 && e.y === 1 && e.side === 'n'), note: L.cells[1][1] && L.cells[1][1].note, water: L.cells[2][3] && L.cells[2][3].terrainId, setting: m.settingId };
    });
    const L1 = v1.levels[0];
    const want = { v: 2, seed: null, openSky: null, w: L1.width, h: L1.height, cells: L1.cells.flat().filter(Boolean).length, edges: L1.edges.length, types: L1.objects.map((o) => o.typeId).sort(), note: 'Old note', water: 'water', setting: 'dungeon' };
    const ok = v1.schemaVersion === 1 && same({ ...got, door: undefined }, { ...want, door: undefined }) && got.door && got.door.state === 'closed';
    report('1. Open button and file picker open a schema v1 save, which migrates to v2 and shows the right map', ok, { got, want });
    await page.screenshot({ path: 'e2e/out/seams-1-open-v1.png' });
  });

  // 2. The pixels of a PNG export
  add('2. PNG export', async () => {
    const { page } = await fresh();
    await blankMap(page);
    await ev(page, (t) => Gridwalk.IO.loadText(t, 'seams.json'), fs.readFileSync(V1_FILE, 'utf8'));
    await page.click('#btnFile'); await page.click('#btnExport');
    await page.selectOption('#exp-ppc', '50');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#modalRoot .foot button:has-text("Export PNG")')]);
    const png = PNG.sync.read(fs.readFileSync(await download.path()));
    const px = (cx, cy) => { const i = (Math.floor(cy) * png.width + Math.floor(cx)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]]; };
    const cell = (x, y) => px((x + 0.5) * 50, (y + 0.5) * 50);
    const colours = new Set(); for (let i = 0; i < png.data.length; i += 4 * 97) colours.add(png.data.slice(i, i + 4).join(','));
    const empty = cell(0, 0), stone = cell(4, 3), water = cell(3, 2);
    const differ = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 40;
    const sized = png.width === 8 * 50 && png.height === 6 * 50;
    const detail = { size: png.width + 'x' + png.height, colours: colours.size, empty, stone, water, name: download.suggestedFilename() };
    report('2. The PNG export has the size the map implies (8 x 6 cells at 50 px) and a floor, water and empty cell look different', sized && colours.size >= 6 && differ(empty, stone) && differ(stone, water) && water[2] > water[0] && /\.png$/.test(download.suggestedFilename()), detail);
  });

  // 3. Dropping a map file on the page
  add('3. Drop a map file', async () => {
    const { page } = await fresh();
    await blankMap(page, 'Before the drop');
    const text = await ev(page, () => { const m = Gridwalk.Generators.newMap('dungeon', 'drop-seed', { levels: 1 }); m.name = 'Dropped map'; return Gridwalk.IO.toJSON(m); });
    const res = await page.evaluate((t) => {
      const stage = document.getElementById('stage'), dt = new DataTransfer();
      dt.items.add(new File([t], 'dropped.battlemap.json', { type: 'application/json' }));
      stage.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const highlighted = stage.classList.contains('dropping');
      // A browser only lets a drop happen when dragover and drop are both cancelled; otherwise it opens the file as a page.
      const over = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true });
      stage.dispatchEvent(over);
      const drop = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
      stage.dispatchEvent(drop);
      return { highlighted, clearedAtOnce: !stage.classList.contains('dropping'), dragoverPrevented: over.defaultPrevented, dropPrevented: drop.defaultPrevented };
    }, text);
    await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Dropped map');
    const got = await ev(page, () => ({ name: Gridwalk.Editor.state.map.name, seed: Gridwalk.Editor.state.map.seed, setting: Gridwalk.Editor.state.map.settingId }));
    report('3. Dropping a map file on the page opens that map', res.highlighted && res.clearedAtOnce && res.dragoverPrevented && res.dropPrevented && got.name === 'Dropped map' && got.seed === 'drop-seed' && got.setting === 'dungeon', { res, got });
  });

  // 4. The Copy JSON dialog and Ctrl+C
  add('4. Copy JSON dialog and Ctrl+C', async () => {
    const { page } = await fresh({ grantClipboard: true });
    await dungeonMap(page, 'Copy probe');
    // The Copy JSON dialog is what Save falls back to when the browser blocks downloads: make the download fail, then press Save.
    await ev(page, () => { URL.createObjectURL = () => { throw new Error('blocked on purpose'); }; });
    await page.click('#btnSave');
    await page.waitForSelector('#dump-text');
    const dump = await ev(page, () => ({ text: document.getElementById('dump-text').value, saved: Gridwalk.IO.toJSON(Gridwalk.Editor.state.map), canon: JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)) }));
    let parsed = null; try { parsed = JSON.parse(dump.text); } catch (e) { /* reported below */ }
    report('4a. The Copy JSON dialog shows the map JSON: it parses and equals what the editor saves', !!parsed && dump.text === dump.saved && JSON.stringify(parsed) === dump.canon && parsed.name === 'Copy probe', { len: dump.text.length, parses: !!parsed });
    await page.click('#modalRoot button:has-text("Copy JSON")');
    await page.waitForTimeout(300);
    const toast = await toastText(page);
    if (E2E.isChromium) {
      const clip = await ev(page, () => navigator.clipboard.readText());
      report('4b. The Copy JSON button puts the same JSON on the clipboard', clip === dump.text && /Copied/.test(toast), { toast, clipEqual: clip === dump.text });
    } else {
      E2E.skip('4b. clipboard read-back of the Copy JSON button', 'no clipboard-read permission grant in this browser; only the toast is checked');
      const inWindow = await ev(page, () => document.getElementById('modalRoot').textContent);
      report('4b. The Copy JSON button reports a copy, or selects the text for the DM to copy', /Copied/.test(toast) || /Selected for you/.test(inWindow), toast);
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    // Ctrl+A selects every object on the level; Ctrl+C copies them; Ctrl+V pastes them.
    const before = await ev(page, () => Gridwalk.Editor.level().objects.length);
    await page.keyboard.press('Control+a'); await page.waitForTimeout(100);
    const n = await ev(page, () => Gridwalk.Editor.selIds().length);
    await page.keyboard.press('Control+c'); await page.waitForTimeout(300);
    const toast2 = await toastText(page);
    const inApp = await ev(page, () => { const c = Gridwalk.Editor.state.clipboard; return c ? { flag: c.gridwalkClipboard, n: c.objects.length } : null; });
    let clipOk = true, clipNote = '';
    if (E2E.isChromium) {
      const clip = await ev(page, () => navigator.clipboard.readText());
      let o = null; try { o = JSON.parse(clip); } catch (e) { /* reported */ }
      clipOk = !!o && o.gridwalkClipboard === 1 && o.objects.length === n; clipNote = clip.slice(0, 60);
    } else E2E.skip('4c. clipboard read-back after Ctrl+C', 'no clipboard-read permission grant in this browser; the in-editor clipboard and toast are checked');
    report('4c. Ctrl+C copies the selected objects: toast, editor clipboard' + (E2E.isChromium ? ', system clipboard' : ''), n > 0 && inApp && inApp.flag === 1 && inApp.n === n && new RegExp('Copied ' + n + ' object').test(toast2) && clipOk, { n, inApp, toast2, clipNote });
    await page.keyboard.press('Control+v'); await page.waitForTimeout(400);
    const after = await ev(page, () => Gridwalk.Editor.level().objects.length);
    report('4d. Ctrl+V pastes what Ctrl+C copied', after === before + n, { before, n, after });
  });

  // 5. Autosave restore after a reload
  add('5. Autosave restore after a reload', async () => {
    const { page } = await fresh();
    await blankMap(page, 'Autosave probe');
    await drawRoom(page);
    const drawn = await ev(page, () => Gridwalk.Editor.level().cells.flat().filter(Boolean).length);
    await page.waitForFunction(() => { const s = localStorage.getItem('gridwalk.autosave.v1'); return !!s && s === Gridwalk.IO.toJSON(Gridwalk.Editor.state.map) && !!Gridwalk.Editor.level().cells.flat().find(Boolean); }, null, { timeout: 8000 });
    const before = await mapJson(page);
    await E2E.reloadEditor(page);
    const offered = await page.locator('#modalRoot button:has-text("Continue")').innerText().catch(() => '');
    await page.click('#modalRoot button:has-text("Continue")'); await page.waitForTimeout(300);
    const after = await mapJson(page);
    report('5. After a reload, Continue brings back the same autosaved map', drawn > 0 && /Autosave probe/.test(offered) && after === before, { drawn, offered, same: after === before });
  });

  // 6. Preference keys round trip
  add('6. Preference round trip', async () => {
    const { page } = await fresh();
    const catalogState = () => ev(page, () => ({ heads: [...document.querySelectorAll('#catalog .cat-head')].map((b) => b.dataset.group + ':' + b.getAttribute('aria-expanded')), subs: [...document.querySelectorAll('#catalog .sub-head')].map((b) => b.dataset.sub + ':' + b.getAttribute('aria-expanded')) }));
    const soundState = async () => { await page.click('#btnPrefs'); await page.waitForTimeout(250); const s = await ev(page, () => ({ on: document.getElementById('help-ambience').checked, vol: document.getElementById('help-ambience-volume').value, volDisabled: document.getElementById('help-ambience-volume').disabled })); await page.keyboard.press('Escape'); await page.waitForTimeout(150); return s; };
    await page.click('#new-blank');                               // newMapStarter: false
    await page.click('#new-create'); await page.waitForTimeout(250);
    await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    await page.locator('#catalog .cat-head').first().click(); await page.waitForTimeout(100);   // collapsed
    await page.locator('#catalog .sub-head').first().click(); await page.waitForTimeout(100);   // libOpen
    await page.click('#btnPrefs'); await page.waitForTimeout(250);                               // ambience and its volume
    await page.check('#help-ambience');
    await ev(page, () => { const r = document.getElementById('help-ambience-volume'); r.value = 30; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    const cat1 = await catalogState(), snd1 = await soundState(), keys1 = await storageKeys(page);
    const wanted = ['gridwalk.ambience', 'gridwalk.collapsed', 'gridwalk.libOpen', 'gridwalk.newMapStarter'];
    const stored = wanted.map((k) => keys1[k] !== undefined);
    await E2E.reloadEditor(page);
    const blankOn = await ev(page, () => document.getElementById('new-blank').classList.contains('on'));
    await page.click('#new-create'); await page.waitForTimeout(250);
    await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    const cat2 = await catalogState(), snd2 = await soundState(), keys2 = await storageKeys(page);
    const folded = cat1.heads.some((h) => /:false$/.test(h)), opened = cat1.subs.some((s) => /:true$/.test(s));
    report('6. ambience, collapsed, libOpen and newMapStarter come back after a reload', stored.every(Boolean) && folded && opened && snd1.on && snd1.vol === '30' && blankOn && same(cat1, cat2) && same(snd1, snd2) && wanted.every((k) => keys1[k] === keys2[k]), { stored, cat1, cat2, snd1, snd2, blankOn });
  });

  // 7. A sweep of every icon and every sprite
  add('7. Icon and sprite sweep', async () => {
    const { page } = await fresh();
    const res = await ev(page, () => {
      const R = Gridwalk.Render2D, K = Gridwalk.Raycaster, out = { icons: 0, sprites: 0, bad: [] };
      const filled = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; };
      for (const id of Object.keys(R.ICONS)) {
        try { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.scale(64, 64); R.ICONS[id](c, 1, 1); out.icons++; if (!filled(cv)) out.bad.push('icon ' + id + ': empty'); } catch (e) { out.bad.push('icon ' + id + ': ' + e.message); }
      }
      // SPRITES is private to the raycaster, so its names come from every name the editor knows, filtered by hasSprite, plus the keys read off the SPRITES block in the page's own script.
      const names = new Set([...Gridwalk.Model.CATALOG.map((e) => e.typeId), ...Object.keys(R.ICONS), 'unknown']);
      const src = [...document.scripts].map((s) => s.textContent).join('\n'), at = src.indexOf('const SPRITES = {');
      if (at >= 0) { let depth = 0; const lines = src.slice(src.indexOf('{', at)).split('\n'); for (let n = 0; n < lines.length; n++) { const m = n > 0 && depth === 1 && /^\s{4}["']?([\w$]+)["']?\s*[(:]/.exec(lines[n]); if (m) names.add(m[1]); for (const ch of lines[n]) { if (ch === '{') depth++; else if (ch === '}') depth--; } if (depth === 0 && n > 0) break; } }
      for (const id of names) {
        if (!K.hasSprite(id)) continue;
        try { const cv = K.spriteCanvas(id, 64); out.sprites++; if (!filled(cv)) out.bad.push('sprite ' + id + ': empty'); } catch (e) { out.bad.push('sprite ' + id + ': ' + e.message); }
      }
      return out;
    });
    report('7. Every ICONS entry and every SPRITES entry draws without throwing and leaves pixels (' + res.icons + ' icons, ' + res.sprites + ' sprites)', res.icons >= 200 && res.sprites >= 140 && res.bad.length === 0, res.bad.slice(0, 6).concat(['icons ' + res.icons + ', sprites ' + res.sprites]));
  });

  // 8. The exact list of gridwalk.* keys in a typical session
  add('8. Storage keys of a typical session', async () => {
    const { page } = await fresh();
    await dungeonMap(page, 'Key probe');                                                // newMapStarter
    await drawRoom(page);                                                               // autosave.v1
    await page.click('#btnStyle'); await page.click('#styleMenu .style-row[data-style="parchment"]'); await page.keyboard.press('Escape'); // style
    await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    await page.locator('#catalog .cat-head').first().click(); await page.waitForTimeout(100);   // collapsed
    await page.locator('#catalog .sub-head').first().click(); await page.waitForTimeout(100);   // libOpen
    await page.click('#btnPrefs'); await page.waitForTimeout(250); await page.check('#help-ambience'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); // ambience
    await page.waitForFunction(() => localStorage.getItem('gridwalk.autosave.v1') === Gridwalk.IO.toJSON(Gridwalk.Editor.state.map), null, { timeout: 8000 });
    const keys = Object.keys(await storageKeys(page)).sort();
    const other = await ev(page, () => Object.keys(localStorage).filter((k) => !k.startsWith('gridwalk.')));
    report('8. A typical session writes exactly these gridwalk.* keys: ' + EXPECTED_SESSION_KEYS.join(', '), same(keys, EXPECTED_SESSION_KEYS) && other.length === 0, { keys, other });
  });

  // 9. Cold start from the storage the released 0.6.0 editor wrote
  // The one key start-up may add is the note that ties the autosave to its kept copy: an autosave from an older version is copied to the kept
  // maps at start, so that a new map cannot cost it. The autosave itself and every preference must stay as they were.
  const KEPT_NOTE = 'gridwalk.autosave.kept.v1';
  const withoutNote = (store) => Object.fromEntries(Object.entries(store).filter(([k]) => k !== KEPT_NOTE));
  add('9. Cold start from 0.6.0 storage', async () => {
    const seed = JSON.parse(fs.readFileSync(STORAGE_060_FILE, 'utf8'));
    // The values go in before any of the editor's own code runs, once: a reload inside the page would keep what the build wrote since.
    const { page } = await fresh({ init: { arg: seed, fn: (values) => { if (sessionStorage.getItem('seams.seeded')) return; sessionStorage.setItem('seams.seeded', '1'); for (const k of Object.keys(values)) localStorage.setItem(k, values[k]); } } });
    const at = withoutNote(await storageKeys(page));
    const untouched = sameStore(at, seed);                                                   // nothing written, nothing dropped, by start-up
    const offered = await page.locator('#modalRoot button:has-text("Continue")').innerText().catch(() => '');
    const blankOn = await ev(page, () => document.getElementById('new-blank').classList.contains('on'));
    await page.click('#modalRoot button:has-text("Continue")'); await page.waitForTimeout(400);
    const restored = await ev(page, () => ({ map: JSON.parse(JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map))), clean: !Gridwalk.IO.isDirty() }));
    const want = JSON.parse(seed['gridwalk.autosave.v1']);
    const afterContinue = withoutNote(await storageKeys(page));
    await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    const cat = await ev(page, () => ({ heads: [...document.querySelectorAll('#catalog .cat-head')].map((b) => b.dataset.group + ':' + b.getAttribute('aria-expanded')), open: document.querySelector('#catalog .sub-head[data-sub="rest:door"]') && document.querySelector('#catalog .sub-head[data-sub="rest:door"]').getAttribute('aria-expanded') }));
    await page.click('#btnPrefs'); await page.waitForTimeout(250);
    const snd = await ev(page, () => ({ on: document.getElementById('help-ambience').checked, vol: document.getElementById('help-ambience-volume').value }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    const all = await storageKeys(page), final = withoutNote(all), noted = KEPT_NOTE in all;
    const ok = untouched && /Cold start map/.test(offered) && blankOn && same(restored.map, want) && restored.clean && sameStore(afterContinue, seed) && cat.heads.includes('picks:false') && cat.open === 'true' && snd.on && snd.vol === '30' && sameStore(final, seed) && noted;
    report('9. A cold start from the 0.6.0 autosave and preferences restores the same map and the same preferences, and writes only the note about the kept copy', ok, { noted, untouched, offered, blankOn, mapSame: same(restored.map, want), clean: restored.clean, afterContinueSame: sameStore(afterContinue, seed), cat, snd, finalSame: sameStore(final, seed) });
    await page.screenshot({ path: 'e2e/out/seams-9-cold-start.png' });
  });

  for (const c of checks) {
    try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String(e && e.message || e).split('\n')[0]); }
  }
  for (const ctx of open) await ctx.close().catch(() => {});
  await browser.close();
  report('no unexpected console errors or page errors', errors.length === 0, errors.slice(0, 5));
  if (failed) { console.log('SEAM CHECKS FAILED: ' + failed); process.exitCode = 1; }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
