// The platform contract in a real browser (stage R1.7, from L0). Two parts:
//   A. Today's editor, driven through its own buttons, with spies in place of the host: a Storage.prototype.setItem that can throw
//      QuotaExceededError, window.open, navigator.clipboard.writeText, the file input's click and the download link's click. Each check clicks
//      with element.click() inside one page.evaluate and reads the spies and the notices in the same call, before any await: a call that
//      starts after an await shows as zero calls there. These hold the two timing rules (rules 5 and 6 of section 2.2 of the modernization plan,
//      acceptance criteria 7 and 8) on the code as it is, so every move of L1 to L3 must keep them green.
//   B. The shared check list of tests/platform-contract.ts, bundled with rolldown from tests/helpers/platform-contract-page.ts and run in a page
//      served over http, once per rig that file lists (the in-memory reference, and the web adapter over the page's real window, localStorage and
//      document, with spies for window.open, navigator.clipboard and navigator.onLine: every check but the two held-file ones, since L3).
// No real pop-up, clipboard or file chooser is used: permissions differ across Chromium, Firefox and WebKit and across Windows and Linux.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, exits non-zero on any failure. E2E_BROWSER picks chromium (default),
// firefox or webkit. docs/TESTING.md ("The platform contract") lists the checks and what each pull request of R1.7 makes them prove.
const E2E = require('./browser.cjs');
const path = require('path');

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
  if (!ok) failed++;
};

// Every gridwalk.* key the editor reads, writes or removes in the session of check 12, sorted. Measured on main at 6385030 in Chromium; gridwalk.autosave.kept.v1 came with the earlier maps.
const EXPECTED_TOUCHED = [
  'gridwalk.ambience', 'gridwalk.ambienceVolume', 'gridwalk.autosave.kept.v1', 'gridwalk.autosave.v1', 'gridwalk.collapsed', 'gridwalk.fpDetail', 'gridwalk.fpMouse', 'gridwalk.fpSmooth',
  'gridwalk.handoff3d', 'gridwalk.levels3d', 'gridwalk.libOpen', 'gridwalk.newMapStarter', 'gridwalk.panel', 'gridwalk.readings', 'gridwalk.reduceMotion', 'gridwalk.style',
];

// Runs in the page before any of the editor's code, on every navigation. window.__ffs holds the spies' records.
//   __ffs.full: false, true (every localStorage write throws QuotaExceededError) or a number (a write longer than that throws).
//   __ffs.openGives: "window" (window.open gives a stand-in window) or "null" (a pop-up blocker).
function instrument() {
  const L = window.__ffs = { full: false, openGives: 'window', writes: [], touched: {}, open: [], clip: [], picker: [], downloads: [] };
  const P = Storage.prototype, set = P.setItem, get = P.getItem, rm = P.removeItem;
  const mine = (s) => { try { return s === window.localStorage; } catch (e) { return false; } };
  P.setItem = function (k, v) {
    if (mine(this)) {
      L.touched[k] = 1;
      const f = L.full, text = String(v);
      if (f === true || (typeof f === 'number' && text.length > f)) { L.writes.push({ k, n: text.length, threw: true }); throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }
      L.writes.push({ k, n: text.length, threw: false });
    }
    return set.call(this, k, v);
  };
  P.getItem = function (k) { if (mine(this)) L.touched[k] = 1; return get.call(this, k); };
  P.removeItem = function (k) { if (mine(this)) L.touched[k] = 1; return rm.call(this, k); };
  window.open = function (url, name) { L.open.push({ url: String(url), name: String(name) }); return L.openGives === 'null' ? null : { closed: false, focus() {} }; };
  const clip = { writeText(t) { L.clip.push(String(t)); return Promise.resolve(); }, readText() { return Promise.resolve(''); } };
  try { Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => clip }); } catch (e) { L.clipSpyFailed = String(e); }
  const inputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { L.picker.push(this.id || 'file input'); return; } return inputClick.call(this); };
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { L.downloads.push(this.download); return; } return anchorClick.call(this); };
}

// In the page: clear the records, find the element (selector, and optionally its exact text), click it, and read the records and the notices
// at once (sync) and again after a zero-length timer (nextTask). keydown: dispatch a key on the focused element instead of a click.
async function act(page, spec) {
  return page.evaluate(async (spec) => {
    const L = window.__ffs;
    L.writes.length = 0; L.open.length = 0; L.clip.length = 0; L.picker.length = 0; L.downloads.length = 0;
    const read = () => ({
      notice: [document.getElementById('stTool').innerText].concat([...document.querySelectorAll('.toast')].map((e) => e.innerText)).join(' | '),
      frames: document.querySelectorAll('.view3d-frame').length, open: L.open.slice(), clip: L.clip.slice(), picker: L.picker.slice(), downloads: L.downloads.slice(), writes: L.writes.slice(),
    });
    if (spec.keydown) {
      const t = document.activeElement || document.body;
      t.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, spec.keydown)));
    } else {
      const el = [...document.querySelectorAll(spec.sel)].find((e) => !spec.text || e.textContent.trim() === spec.text);
      if (!el) return { missing: spec.sel + (spec.text ? ' "' + spec.text + '"' : '') };
      el.click();
    }
    const sync = read();
    await new Promise((r) => setTimeout(r, 0));
    return { sync, nextTask: read() };
  }, spec);
}

(async () => {
  const browser = await E2E.launch();
  const open = [];
  const errors = [];
  const started = Date.now();
  try {
    /** A fresh context with the spies in place, the Bird's-eye viewer address answered by a blank stand-in page, and the editor loaded. */
    async function fresh(opts) {
      opts = opts || {};
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      open.push(ctx);
      await ctx.addInitScript(instrument);
      if (opts.init) await ctx.addInitScript(opts.init);
      await ctx.route((u) => u.pathname.endsWith('/birdseye/index.html'), (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>viewer stand-in</title>' }));
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error') errors.push(m.type() + ': ' + m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await E2E.openEditor(page, opts.path ? { path: opts.path } : undefined);
      const spyProblem = await page.evaluate(() => window.__ffs.clipSpyFailed || null);
      if (spyProblem) throw new Error('could not put a spy on navigator.clipboard: ' + spyProblem);
      return { ctx, page };
    }
    const ev = (page, fn, arg) => page.evaluate(fn, arg);
    const setFull = (page, v) => ev(page, (x) => { window.__ffs.full = x; }, v);
    const dungeonMap = async (page, name) => { await page.click('.setting-card:has-text("Dungeon")'); if (name) await page.fill('#new-name', name); await page.click('#new-create'); await page.waitForTimeout(250); };
    const blankMap = async (page) => { await page.click('#new-blank'); await page.click('#new-create'); await page.waitForTimeout(250); };
    async function openBirdseye(page) {
      const r = await act(page, { sel: '#btnView3d' });
      await page.waitForSelector('#btnTab3d');
      return r;
    }
    const TOO_LARGE = /too large to hand over directly/;

    const checks = [];
    const add = (name, fn) => checks.push({ name, fn });

    // ---- Part A: today's editor ----------------------------------------------------------------------------------------------

    add('1. Bird\'s-eye on a full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Full disk');
      await setFull(page, true);
      const r = await act(page, { sel: '#btnView3d' });
      const handWrites = r.sync.writes.filter((w) => w.k === 'gridwalk.handoff3d');
      report('1. Criterion 7: on a full disk, Bird\'s-eye shows the "too large to hand over" notice inside the click, opens no view and no window',
        TOO_LARGE.test(r.sync.notice) && r.sync.frames === 0 && r.sync.open.length === 0 && handWrites.length >= 1 && handWrites.every((w) => w.threw), { notice: r.sync.notice, frames: r.sync.frames, open: r.sync.open.length, handWrites });
    });

    add('2. New tab on a full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Full disk tab');
      await openBirdseye(page);
      await setFull(page, true);
      const r = await act(page, { sel: '#btnTab3d' });
      report('2. Criterion 7: on a full disk, New tab shows the same notice inside the click and calls no window.open',
        TOO_LARGE.test(r.sync.notice) && r.sync.open.length === 0 && r.sync.writes.some((w) => w.k === 'gridwalk.handoff3d' && w.threw), { notice: r.sync.notice, open: r.sync.open, writes: r.sync.writes });
    });

    add('3. Bird\'s-eye on a nearly full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Nearly full');
      await setFull(page, 512 * 1024); // the padded probe write (512 Ki characters more than the hand-over) throws; the hand-over itself fits
      const r = await act(page, { sel: '#btnView3d' });
      const stored = await ev(page, () => { try { return JSON.parse(localStorage.getItem('gridwalk.handoff3d')); } catch (e) { return null; } });
      const hw = r.sync.writes.filter((w) => w.k === 'gridwalk.handoff3d');
      const ok = !TOO_LARGE.test(r.sync.notice) && r.sync.frames === 1 && hw.length >= 2 && hw[0].threw && !hw[hw.length - 1].threw
        && stored && stored.player === null && !('at' in stored) && typeof stored.json === 'string';
      report('3. Criterion 7: when only the padded probe fails, the smaller hand-over is stored (player null, no at) and the view opens inside the click',
        ok, { notice: r.sync.notice, frames: r.sync.frames, writes: hw, stored: stored && { player: stored.player, hasAt: 'at' in stored } });
    });

    add('4. New tab opens inside the click', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Popup');
      await openBirdseye(page);
      const r = await act(page, { sel: '#btnTab3d' });
      const o = r.sync.open[0];
      report('4a. Criterion 8: New tab calls window.open before the click handler returns, for the window fivefootstep3d at the viewer address',
        r.sync.open.length === 1 && o.name === 'fivefootstep3d' && /(^|\/)birdseye\/index\.html\?from=editor/.test(o.url), r.sync.open);
      await ev(page, () => { window.__ffs.openGives = 'null'; });
      const b = await act(page, { sel: '#btnTab3d' });
      report('4b. A blocked pop-up gives the "blocked the new tab" notice inside the click', b.sync.open.length === 1 && /blocked the new tab/.test(b.sync.notice), { notice: b.sync.notice });
    });

    add('5. Copy link', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Copy link');
      await page.click('#btnShare');
      // Both ways: the players' link, chosen at the start, and the game master's. Each is made before the click, so the write can start inside it.
      for (const way of ['players', 'link']) {
        await page.click('.share-way[data-way="' + way + '"] b');
        await page.waitForFunction(() => /^http/.test(document.getElementById('share-link').value));
        const link = await ev(page, () => document.getElementById('share-link').value);
        const r = await act(page, { sel: '#share-copy' });
        report('5. Criterion 8: Share, Copy link starts the clipboard write before the click handler returns, with the link (way ' + way + ')',
          !!link && r.sync.clip.length === 1 && r.sync.clip[0] === link, { link: link.slice(0, 60), clip: r.sync.clip.map((c) => c.slice(0, 60)) });
      }
    });

    add('6. Copy JSON', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Copy json');
      await ev(page, () => { URL.createObjectURL = () => { throw new Error('blocked on purpose'); }; }); // Save falls back to the Copy JSON dialog
      await page.click('#btnSave');
      await page.waitForSelector('#dump-text');
      const text = await ev(page, () => document.getElementById('dump-text').value);
      const r = await act(page, { sel: '#modalRoot button', text: 'Copy JSON' });
      report('6. Criterion 8: Copy JSON starts the clipboard write before the click handler returns, with the map JSON',
        !r.missing && r.sync.clip.length === 1 && r.sync.clip[0] === text, r.missing || { clip: r.sync.clip.length, same: r.sync.clip[0] === text });
    });

    add('7. Ctrl+C', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Ctrl C');
      await ev(page, () => Gridwalk.UI.focusMap());
      await page.keyboard.press('Control+a'); await page.waitForTimeout(100);
      const n = await ev(page, () => Gridwalk.Editor.selIds().length);
      const r = await act(page, { keydown: { key: 'c', ctrlKey: true } });
      let parsed = null; try { parsed = JSON.parse(r.sync.clip[0]); } catch (e) { /* reported */ }
      report('7. Criterion 8: Ctrl+C starts the clipboard write before the key handler returns, with the selected objects',
        n > 0 && r.sync.clip.length === 1 && parsed && parsed.gridwalkClipboard === 1 && parsed.objects.length === n, { n, clip: r.sync.clip.length });
    });

    add('8. File picker', async () => {
      const { page } = await fresh();
      await blankMap(page);
      const r = await act(page, { sel: '#btnLoad' });
      await ev(page, () => Gridwalk.UI.focusMap());
      const k = await act(page, { keydown: { key: 'o', ctrlKey: true } });
      report('8. File, Open and Ctrl+O start the file picker before the handler returns (browsers refuse a picker started after an await)',
        r.sync.picker.length === 1 && k.sync.picker.length === 1, { menu: r.sync.picker, key: k.sync.picker });
    });

    add('8b. UTF-16 map file', async () => {
      // A map saved as UTF-16 with a byte order mark. FileReader honours the mark; File.text() decodes UTF-8 only, so Firefox and WebKit refused it (L2 review).
      const { page } = await fresh();
      await dungeonMap(page, 'Wide probe');
      const json = await ev(page, () => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
      const le = Buffer.from(json, 'utf16le');
      const names = {};
      for (const [label, buf] of [['u16le', Buffer.concat([Buffer.from([0xff, 0xfe]), le])], ['u16be', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(le).swap16()])]]) {
        await page.click('#btnFile'); await page.click('#btnNew'); await blankMap(page);
        await page.setInputFiles('#fileInput', { name: label + '.battlemap.json', mimeType: 'application/json', buffer: buf });
        await page.waitForTimeout(300);
        names[label] = await ev(page, () => Gridwalk.Editor.state.map.name);
      }
      report('8b. A map file saved as UTF-16 (either byte order, with its byte order mark) opens, as it did before L2', names.u16le === 'Wide probe' && names.u16be === 'Wide probe', names);
    });

    add('9. Save', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Save probe');
      const r = await act(page, { sel: '#btnSave' });
      report('9. Save starts the download before the click handler returns, and its "Saved" notice shows before the next task',
        r.sync.downloads.length === 1 && /^save-probe\.battlemap\.json$/.test(r.sync.downloads[0]) && /Saved save-probe\.battlemap\.json/.test(r.nextTask.notice), { downloads: r.sync.downloads, notice: r.nextTask.notice });
    });

    add('9b. Hosted viewer save', async () => {
      // A stand-in window.claude with a downloads namespace, as the hosted viewer has. The adapter still routes a map and a PNG through it, and its failures still give today's notices.
      const hostInit = () => {
        const H = window.__host = { saves: [], mode: 'ok', offers: true };
        window.claude = { use: (name) => Promise.resolve(name === 'downloads' && H.offers ? { save: (f) => {
          H.saves.push({ filename: f.filename, kind: typeof f.data === 'string' ? 'text' : (f.data && f.data.type) || 'other' });
          if (H.mode === 'declined') return Promise.reject(Object.assign(new Error('declined'), { code: 'declined' }));
          return H.mode === 'fail' ? Promise.reject(new Error('the host failed')) : Promise.resolve();
        } } : null) };
      };
      const { page } = await fresh({ init: hostInit });
      await dungeonMap(page, 'Hosted probe');
      const inClick = await ev(page, () => { window.__ffs.downloads.length = 0; document.getElementById('btnSave').click(); return { hostCalls: window.__host.saves.length, downloads: window.__ffs.downloads.length }; });
      await page.waitForTimeout(150);
      const ok = await ev(page, () => ({ saves: window.__host.saves.slice(), downloads: window.__ffs.downloads.length, notice: document.getElementById('stTool').innerText + ' | ' + [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | ') }));
      report('9b. Inside the hosted viewer, Save goes through window.claude downloads (as text, under the file name), before the click handler returns, and starts no browser download',
        inClick.hostCalls === 1 && inClick.downloads === 0 && ok.saves.length === 1 && ok.saves[0].filename === 'hosted-probe.battlemap.json' && ok.saves[0].kind === 'text' && ok.downloads === 0 && /Saved hosted-probe\.battlemap\.json/.test(ok.notice), { inClick, ok });
      await page.click('#btnFile'); await page.click('#btnExport'); await page.selectOption('#exp-ppc', '50');
      await page.click('#modalRoot .foot button:has-text("Export PNG")');
      await page.waitForFunction(() => window.__host.saves.length === 2, null, { timeout: 5000 }).catch(() => {});
      const png = await ev(page, () => window.__host.saves[1] || null);
      report('9b. Inside the hosted viewer, the PNG export goes through window.claude downloads as a PNG file', !!png && /\.png$/.test(png.filename) && png.kind === 'image/png', png);
      await ev(page, () => { window.__host.mode = 'declined'; document.getElementById('toasts').replaceChildren(); document.getElementById('btnSave').click(); });
      await page.waitForTimeout(150);
      const declined = await ev(page, () => document.getElementById('stTool').innerText + ' | ' + [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | '));
      report('9b. A declined hosted save says "Save cancelled." and shows no dialog', /Save cancelled\./.test(declined) && !(await ev(page, () => !!document.getElementById('dump-text'))), declined);
      await ev(page, () => { window.__host.mode = 'fail'; document.getElementById('btnSave').click(); });
      await page.waitForSelector('#dump-text', { timeout: 5000 });
      const failed = await ev(page, () => document.querySelector('#modalRoot .modal').innerText);
      report('9b. A failed hosted save gives the Copy JSON dialog with "The download did not go through."', /The download did not go through\./.test(failed), failed.slice(0, 160));
      const bare = await fresh({ init: () => { window.claude = { use: () => Promise.resolve(null) }; } });
      await dungeonMap(bare.page, 'No route');
      await bare.page.click('#btnSave');
      await bare.page.waitForSelector('#dump-text', { timeout: 5000 });
      const none = await ev(bare.page, () => document.querySelector('#modalRoot .modal').innerText);
      report('9b. A hosted viewer with no downloads route gives the Copy JSON dialog with "File downloads are not available in this view."', /File downloads are not available in this view\./.test(none), none.slice(0, 160));
    });

    add('9c. Bird\'s-eye page Open and drop', async () => {
      // The Bird's-eye page has its own Open button and takes a dropped map anywhere on the window. Both go through the platform. Chromium only: the page needs WebGL.
      if (!E2E.isChromium) { E2E.skip('9c. Bird\'s-eye page Open and drop', 'the Bird\'s-eye page runs in Chromium only (WebGL)'); return; }
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
      open.push(ctx);
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => errors.push('pageerror (Bird\'s-eye page): ' + e.message));
      await page.goto(await E2E.url('/prototypes/spike3d/')); // a redirect to the built /birdseye/
      await page.waitForFunction(() => window.Spike && window.Spike.world && window.Spike.world.map, null, { timeout: 20000 });
      const sample = await ev(page, () => fetch('maps/gilded-gull.json').then((r) => r.text()));
      const named = (name) => JSON.stringify(Object.assign(JSON.parse(sample), { name }));
      const mapName = () => ev(page, () => window.Spike.world.map.name);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bLoad', { force: true })]);
      await chooser.setFiles({ name: 'opened.json', mimeType: 'application/json', buffer: Buffer.from(named('Opened by the button')) });
      await page.waitForFunction(() => window.Spike.world.map.name === 'Opened by the button').catch(() => {});
      report('9c. The Bird\'s-eye page\'s Open button opens the file the picker gives', (await mapName()) === 'Opened by the button', await mapName());
      const res = await page.evaluate((text) => {
        const dt = new DataTransfer();
        dt.items.add(new File([text], 'dropped.json', { type: 'application/json' }));
        const over = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true });
        document.getElementById('cardTitle').dispatchEvent(over);
        const drop = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
        document.getElementById('cardTitle').dispatchEvent(drop);
        return { dragoverPrevented: over.defaultPrevented, dropPrevented: drop.defaultPrevented };
      }, named('Dropped on the window'));
      await page.waitForFunction(() => window.Spike.world.map.name === 'Dropped on the window').catch(() => {});
      report('9c. A map file dropped anywhere on the Bird\'s-eye window opens, and the browser\'s own handling of the drop is cancelled', (await mapName()) === 'Dropped on the window' && res.dragoverPrevented && res.dropPrevented, { name: await mapName(), res });
      await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['not json'], 'broken.json')); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
      await page.waitForFunction(() => !document.getElementById('card').hidden).catch(() => {});
      const card = await ev(page, () => ({ shown: !document.getElementById('card').hidden, title: document.getElementById('cardTitle').textContent }));
      report('9c. A dropped file that is not a map shows the "not a Five Foot Step map" card, as before', card.shown && /not a Five Foot Step map/.test(card.title), card);
      await page.setInputFiles('#file', { name: 'tavern.prebuilts.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"five-foot-step-prebuilts","format":1,"prebuilts":[]}') });
      await page.waitForFunction(() => /prebuilts/.test(document.getElementById('cardTitle').textContent), null, { timeout: 5000 }).catch(() => {});
      const own = await ev(page, () => [document.getElementById('cardTitle').textContent, document.getElementById('cardText').textContent, document.getElementById('card').hidden].join('|'));
      report('9c. A prebuilts file opened there says what it is and where to add it, and the map stays', /^That file holds prebuilts, not a map\|To add them to your own, .* choose File, then Open, and pick this\s+file\.\|false$/.test(own) && (await mapName()) === 'Dropped on the window', own);
    });

    add('10. Autosave on a full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Autosave full');
      await setFull(page, true);
      // An edit through the history schedules the autosave 900 ms later. The write throws, and the editor says so (issue #274).
      const note = (text) => ev(page, (text) => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { window.__ffs.writes.length = 0; Gridwalk.Editor.updateCell(x, y, (c) => { c.note = text; }); return; } }, text);
      const look = () => ev(page, () => ({ writes: window.__ffs.writes.slice(), dirty: Gridwalk.IO.isDirty(), banner: [...document.querySelectorAll('.toast')].map((e) => e.className + ': ' + e.textContent), status: document.getElementById('stSave').textContent }));
      const triedAuto = (ws) => ws.some((w) => w.k === 'gridwalk.autosave.v1' && w.threw);
      const FULL = /^toast error: Autosave has stopped, because this browser's storage is full\. Save the map to a file/, OFF = /^Unsaved changes, autosave is not working/;
      await note('one'); await page.waitForTimeout(1500);
      const first = await look();
      report('10a. On a full disk a failed autosave shows one banner, the status bar says autosave is not working, and the map stays marked unsaved',
        triedAuto(first.writes) && first.dirty && first.banner.length === 1 && FULL.test(first.banner[0]) && OFF.test(first.status), first);
      await ev(page, () => document.querySelector('.toast').click());
      await note('two'); await page.waitForTimeout(1500);
      const second = await look();
      report('10b. The next edit tries again and shows no second banner, and the status bar still says so', triedAuto(second.writes) && second.banner.length === 0 && OFF.test(second.status), second);
      await setFull(page, false); await note('three'); await page.waitForTimeout(1500);
      const well = await look();
      report('10c. Once a write works, the status bar goes back to Unsaved changes', well.dirty && well.banner.length === 0 && /^Unsaved changes( ·|$)/.test(well.status) && well.writes.some((w) => w.k === 'gridwalk.autosave.v1' && !w.threw), well);
      await setFull(page, true); await note('four'); await page.waitForTimeout(1500);
      const again = await look();
      report('10d. A later failure shows the banner again', again.banner.length === 1 && FULL.test(again.banner[0]), again);
      await ev(page, () => document.querySelector('.toast').click());
      const flush = await ev(page, () => { window.__ffs.writes.length = 0; try { return { gave: Gridwalk.IO.flushAutosave(true), writes: window.__ffs.writes.slice() }; } catch (e) { return { threw: String(e) }; } });
      report('10e. flushAutosave does not throw, and gives false for a refused write', flush.gave === false && triedAuto(flush.writes), flush);
      // nextTask.writes is read after a zero-length timer and still holds everything the first reading saw, so it covers the click and the next task.
      const save = await act(page, { sel: '#btnSave' });
      report('10f. Save still says Saved before the next task: the file is safe, so the refused autosave behind it says nothing',
        triedAuto(save.nextTask.writes) && /Saved autosave-full\.battlemap\.json/.test(save.nextTask.notice) && !/Autosave/.test(save.nextTask.notice), { notice: save.nextTask.notice, writes: save.nextTask.writes });
    });

    add('10g. A pasted link on a full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Keep this one');
      await setFull(page, true);
      const LINK = 'v=2&s=tavern&seed=full-disk&w=24&h=20&l=1&d=normal&z=normal';
      const box = () => ev(page, () => { const r = document.getElementById('modalRoot'); return { text: r.hidden ? '' : r.innerText, focus: r.hidden ? '' : (document.activeElement || {}).textContent, map: Gridwalk.Editor.state.map.name, setting: Gridwalk.Editor.state.map.settingId }; });
      const paste = async () => { await ev(page, (h) => { location.hash = h; }, LINK); await page.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText)); await page.click('#modalRoot .foot button:has-text("Open it")'); await page.waitForTimeout(200); };
      await paste();
      const asked = await box();
      report('10g. The link asks a second time, keeps the open map, and puts the keyboard on Cancel', /could not keep a copy of yours/.test(asked.text) && asked.focus === 'Cancel' && asked.map === 'Keep this one', asked);
      await page.click('#modalRoot .foot button:has-text("Cancel")'); await page.waitForTimeout(200);
      const kept = await box();
      report('10h. Cancel keeps the open map', kept.text === '' && kept.map === 'Keep this one', kept);
      await paste(); await page.waitForTimeout(800); // the button is where "Open it" was: a click there at once is the second half of a double click, and answers nothing
      await page.click('#modalRoot .foot button:has-text("Open anyway")'); await page.waitForTimeout(300);
      const opened = await box(), flash = await ev(page, () => document.getElementById('stTool').textContent);
      report('10i. Open anyway opens the shared map, and no message claims the old map is still available', opened.setting === 'tavern' && opened.map !== 'Keep this one' && /Opened the shared map/.test(flash) && !/still available/.test(flash), { opened, flash });
      // Once autosave is known to be failing, the first question already says it: no promise of a copy.
      await ev(page, () => Gridwalk.IO.noteChange()); await page.waitForTimeout(1500);
      await ev(page, (h) => { location.hash = h; }, LINK.replace('full-disk', 'second')); await page.waitForTimeout(300);
      const known = await box();
      report('10j. When autosave is already failing, the first question says that no copy could be kept', /could not keep a copy of yours/.test(known.text) && !/stays in the autosave/.test(known.text) && known.focus === 'Cancel', known);
    });

    add('10k. Replacing an unsaved map on a full disk', async () => {
      // Issue #296: every other way to replace the open map asks too, when its unsaved changes are nowhere but on screen. One fresh page per way.
      const OTHER = 'Other map';
      const other = async (page) => ev(page, (name) => { const m = JSON.parse(Gridwalk.IO.toJSON(Gridwalk.Generators.sample('ship'))); m.name = name; return JSON.stringify(m); }, OTHER);
      const pick = async (page, name, text) => { await page.click('#btnFile'); await page.click('#btnLoad'); await page.setInputFiles('#fileInput', { name, mimeType: 'application/json', buffer: Buffer.from(text) }); await page.waitForTimeout(300); };
      const ways = {
        'New map': { go: async (page) => { await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForTimeout(200); }, yes: 'New map anyway', says: /^Go on without keeping your\smap\?\s+A new map replaces/ },
        'File, Open': { go: async (page) => pick(page, 'other.json', await other(page)), yes: 'Open anyway', says: /The file other\.json replaces/ },
        'Ctrl+O': { go: async (page) => { await ev(page, () => { Gridwalk.UI.focusMap(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, bubbles: true, cancelable: true })); }); await page.setInputFiles('#fileInput', { name: 'keyed.json', mimeType: 'application/json', buffer: Buffer.from(await other(page)) }); await page.waitForTimeout(300); }, yes: 'Open anyway', says: /The file keyed\.json replaces/ },
        'a dropped file': { go: async (page) => { await ev(page, (text) => { const dt = new DataTransfer(); dt.items.add(new File([text], 'dropped.json')); document.getElementById('stage').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, await other(page)); await page.waitForTimeout(300); }, yes: 'Open anyway', says: /The file dropped\.json replaces/ },
        'a pasted map': { go: async (page) => { await ev(page, (text) => { Gridwalk.UI.focusMap(); const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } }); document.activeElement.dispatchEvent(e); }, await other(page)); await page.waitForTimeout(200); }, yes: 'Load it anyway', says: /The pasted map replaces/ },
      };
      const edited = async (name) => { const { page } = await fresh(); await dungeonMap(page, name); await ev(page, () => Gridwalk.Editor.setProp(null, 'name', 'Edited, not saved')); return page; };
      const look = (page) => ev(page, () => { const r = document.getElementById('modalRoot'); return { text: r.hidden ? '' : r.innerText, focus: r.hidden ? '' : (document.activeElement || {}).textContent, json: Gridwalk.IO.toJSON(Gridwalk.Editor.state.map), dirty: Gridwalk.IO.isDirty(), undo: Gridwalk.History.sizes().undo, name: Gridwalk.Editor.state.map.name }; });
      const same = (a, b) => a.json === b.json && b.dirty && a.undo === b.undo;
      const brief = (o) => Object.assign({}, o, { json: o.json.length });
      for (const [way, w] of Object.entries(ways)) {
        const page = await edited('Way');
        await setFull(page, true); // the edit's own autosave is still waiting, so the question itself has to find out that the write is refused
        const before = await look(page); await w.go(page); const asked = await look(page);
        report('10k. ' + way + ' asks before it replaces unsaved changes that could not be autosaved, with the keyboard on Cancel', w.says.test(asked.text) && /You lose anything you have not saved to a file/.test(asked.text) && asked.focus === 'Cancel' && same(before, asked), brief(asked));
        if (way === 'New map') { await page.setViewportSize({ width: 1280, height: 800 }); await page.screenshot({ path: 'e2e/out/z2-replace-question.png' }); }
        await page.keyboard.press('Enter'); await page.waitForTimeout(150); const kept = await look(page);
        report('10l. ' + way + ', Enter: the focused Cancel keeps the map, its unsaved state and its undo history', kept.text === '' && same(before, kept), brief(kept));
        await w.go(page); await page.click('#modalRoot .foot button:has-text("' + w.yes + '")'); await page.waitForTimeout(300); const gone = await look(page);
        if (way !== 'New map') { report('10m. ' + way + ', ' + w.yes + ': the other map opens', gone.text === '' && gone.name === OTHER, brief(gone)); continue; }
        report('10m. New map, New map anyway: the dialog opens, and the map is still there until something is chosen', /Pick a setting/.test(gone.text) && same(before, gone), brief(gone));
        // The DM has answered: a file opened from this dialog does not ask a second time.
        await page.click('#modalRoot button:has-text("Load a file")'); await page.setInputFiles('#fileInput', { name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(await other(page)) }); await page.waitForTimeout(300);
        const once = await look(page); report('10n. Load a file in that dialog does not ask again', once.text === '' && once.name === OTHER, brief(once));
      }
      { // A sample map and Continue sit in the same dialog, so the one answer covers them too. Continue brings back the older autosave, the last one the browser took.
        const page = await edited('Sample'); await page.waitForTimeout(1500); await setFull(page, true); await ev(page, () => Gridwalk.Editor.setProp(null, 'name', 'Newer, not kept'));
        const answer = async () => { await ways['New map'].go(page); await page.click('#modalRoot .foot button:has-text("New map anyway")'); await page.waitForTimeout(200); };
        await answer(); await page.click('#modalRoot button:has-text("Continue")'); await page.waitForTimeout(300); const back = await look(page);
        await ev(page, () => Gridwalk.Editor.setProp(null, 'name', 'Changed again')); await answer(); await page.selectOption('#new-sample', 'ship'); await page.waitForTimeout(300); const sample = await look(page);
        report('10n. Continue and a sample map in that dialog do not ask again, and Continue brings back the newest text, which the kept maps took', back.text === '' && back.name === 'Newer, not kept' && sample.text === '' && sample.name !== 'Changed again', { back: brief(back), sample: brief(sample) });
      }
      { // A file that will not open must not ask the DM to give up a map for nothing.
        const page = await edited('Broken'); await setFull(page, true); const before = await look(page);
        // One message replaces another, and the one about full storage can come at any moment. So this keeps every message that was shown.
        await ev(page, () => { window.__notes = []; new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) for (const e of [n, ...n.querySelectorAll('*')]) if (e.matches('.toast.error')) window.__notes.push(e.textContent); }).observe(document.body, { childList: true, subtree: true }); });
        await pick(page, 'broken.json', '{ not json');
        await page.waitForFunction(() => window.__notes.some((t) => /broken/.test(t)), null, { timeout: 5000 }).catch(() => {});
        const r = await look(page), note = await ev(page, () => window.__notes.join(' | '));
        report('10o. A file that is not a map says so, asks nothing and keeps the map', r.text === '' && same(before, r) && /Could not load broken\.json/.test(note), { r: brief(r), note });
      }
      for (const [state, full, clean] of [['when autosave works', false, false], ['when the map has no unsaved changes', true, true]]) {
        const page = clean ? (await fresh()).page : await edited('Quiet'); if (clean) await dungeonMap(page, 'Quiet'); await setFull(page, full);
        await ways['New map'].go(page); const dialog = await look(page), slot = await ev(page, () => { const a = Gridwalk.IO.peekAutosave(); return a && a.name; }); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        await ways['a dropped file'].go(page); const dropped = await look(page);
        await ev(page, () => Gridwalk.Editor.setProp(null, 'name', 'Before the paste')); if (clean) await ev(page, () => Gridwalk.IO.markClean()); await ways['a pasted map'].go(page); const pasted = await look(page);
        report('10p. A pasted map asks only its usual question ' + state, /^Load the pasted map\?/.test(pasted.text) && !/could not keep a copy/.test(pasted.text), pasted.text);
        report('10p. New map and a dropped file do not ask ' + state, /Pick a setting/.test(dialog.text) && dropped.text === '' && dropped.name === OTHER && (clean || slot === 'Edited, not saved'), { dialog: dialog.text.slice(0, 60), slot, dropped: brief(dropped) });
      }
      { // Storage that has recovered: the write works again, so there is nothing to ask.
        const page = await edited('Recovered'); await setFull(page, true); await page.waitForTimeout(1500); const failing = await ev(page, () => Gridwalk.IO.autosaveFailing()); await setFull(page, false);
        await ways['New map'].go(page); const r = await look(page);
        report('10q. After a failure, nothing asks once the browser can write again', failing && /Pick a setting/.test(r.text), { failing, text: r.text.slice(0, 60) });
      }
    });

    add('11. Preferences on a full disk', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Prefs full');
      await setFull(page, true);
      await page.click('#btnStyle');
      const r = await act(page, { sel: '#styleMenu .style-row[data-style="parchment"]' });
      const style = await ev(page, () => Gridwalk.Editor.state.styleId);
      report('11. On a full disk a preference write (Style) fails quietly and the choice still takes effect',
        style === 'parchment' && r.sync.writes.some((w) => w.k === 'gridwalk.style' && w.threw), { style, writes: r.sync.writes });
    });

    add('12. The gridwalk.* keys a session touches', async () => {
      const { page } = await fresh();
      await dungeonMap(page, 'Keys');
      await ev(page, () => { Gridwalk.Editor.selectAll(); Gridwalk.Editor.deleteSelection(); });
      await page.click('#btnStyle'); await page.click('#styleMenu .style-row[data-style="parchment"]'); await page.keyboard.press('Escape');
      await page.click('#btnPrefs'); await page.waitForTimeout(250); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      await openBirdseye(page);
      await act(page, { sel: '#btnTab3d' });
      await page.waitForFunction(() => !!localStorage.getItem('gridwalk.autosave.v1'), null, { timeout: 8000 });
      const touched = await ev(page, () => Object.keys(window.__ffs.touched).filter((k) => k.startsWith('gridwalk.')).sort());
      report('12. Criterion 3: a session (start, a map, an edit, Style, Preferences, Bird\'s-eye, New tab, autosave) touches exactly these gridwalk.* keys: ' + EXPECTED_TOUCHED.join(', '),
        JSON.stringify(touched) === JSON.stringify(EXPECTED_TOUCHED), { touched });
    });

    add('13. Start-up link', async () => {
      const { page } = await fresh({ path: '/#share=abc123' });
      const start = await ev(page, () => ({ notice: [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | '), hash: location.hash, href: location.href }));
      report('13a. A start-up link with a key this build does not know (#share=) gives today\'s notice and leaves the address without it',
        /Could not open that link: the link is missing “v”\. Starting a new map\u00a0instead\./.test(start.notice) && start.hash === '' && !/#/.test(start.href), start);
      await page.click('#new-create'); await page.waitForTimeout(200);
      await ev(page, () => { document.getElementById('toasts').replaceChildren(); location.hash = '#share=xyz'; });
      await page.waitForFunction(() => location.hash === '' && /Could not open that link/.test([...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' ')), null, { timeout: 5000 }).catch(() => {});
      const later = await ev(page, () => ({ notice: [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | '), hash: location.hash, dialog: !!document.querySelector('#modalRoot:not([hidden]) .modal') }));
      report('13b. The same link pasted into the open tab gives the same notice, clears the address and asks nothing', /Could not open that link: the link is missing “v”/.test(later.notice) && later.hash === '' && !later.dialog, later);
      await ev(page, () => { location.hash = '#' + Gridwalk.Generators.encodeLink({ settingId: 'dungeon', seed: 'linked', width: 30, height: 20, levels: 1, density: 'normal', hazards: 'normal' }); });
      await page.waitForSelector('#modalRoot .modal h1:has-text("Open the shared map?")', { timeout: 5000 }).catch(() => {});
      const known = await ev(page, () => ({ title: (document.querySelector('#modalRoot .modal h1') || {}).textContent || '', hash: location.hash, notice: [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | ') }));
      report('13c. A generated-map link pasted into the open tab asks "Open the shared map?" and clears the address', known.title === 'Open the shared map?' && known.hash === '', known);
    });

    add('14. Share address', async () => {
      const here = await fresh();
      await dungeonMap(here.page, 'Here');
      // The game master's way: a generated map's own short link.
      const short = async (page) => { await page.click('#btnShare'); await page.click('.share-way[data-way="link"] b'); await page.waitForFunction(() => /^http/.test(document.getElementById('share-link').value)); };
      await short(here.page);
      const a = await ev(here.page, () => ({ link: document.getElementById('share-link').value, base: location.origin + location.pathname }));
      const hosted = await fresh({ init: () => { window.claude = {}; } });
      await dungeonMap(hosted.page, 'Hosted');
      await short(hosted.page);
      const b = await ev(hosted.page, () => document.getElementById('share-link').value);
      report('14. The share link points at this page when it is served over http, and at the public site inside the hosted viewer (window.claude)',
        a.link.startsWith(a.base + '#v=') && b.startsWith('https://projects.prisantlabs.com/ttrpg-five-foot-step/#v='), { a, b: b.slice(0, 70) });
    });

    // ---- Part B: the shared check list in the page ---------------------------------------------------------------------------

    add('15. The shared contract in the page', async () => {
      const { rolldown } = await import('rolldown');
      const bundle = await rolldown({ input: path.join(__dirname, '..', 'tests', 'helpers', 'platform-contract-page.ts'), platform: 'browser', logLevel: 'silent' });
      const { output } = await bundle.generate({ format: 'iife' });
      await bundle.close();
      const ctx = await browser.newContext();
      open.push(ctx);
      const base = await E2E.url('/');
      const host = base.replace(/\/$/, '') + '/__platform-contract.html';
      await ctx.route(host, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>platform contract</title><div id="stage"></div>' }));
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push('pageerror (contract page): ' + e.message));
      await page.goto(host);
      await page.addScriptTag({ content: output[0].code });
      const rigs = await ev(page, () => window.FFSPlatformContract.rigs);
      const expected = await ev(page, () => window.FFSPlatformContract.expected);
      for (const rig of rigs) {
        const results = await ev(page, (n) => window.FFSPlatformContract.run(n), rig);
        for (const r of results) report('15. [' + rig + '] ' + r.id + ': ' + r.title, r.ok, r.detail);
        report('15. [' + rig + '] ran every check it is meant to run (' + results.length + ' of ' + expected[rig] + ')', results.length === expected[rig] && results.length >= 7, { ran: results.length, expected: expected[rig] });
      }
    });

    for (const c of checks) {
      try { await c.fn(); } catch (e) { report(c.name, false, 'threw: ' + String(e && e.message || e).split('\n')[0]); }
    }
  } finally {
    for (const ctx of open) await ctx.close().catch(() => {});
    await browser.close();
  }
  report('no unexpected console errors or page errors', errors.length === 0, errors.slice(0, 5));
  console.log('platform contract on ' + E2E.name + ': ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
  if (failed) { console.log('PLATFORM CONTRACT FAILED: ' + failed); process.exitCode = 1; }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
