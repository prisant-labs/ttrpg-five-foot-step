// Browser check of the printable creature standees in the phase 1 editor (#37): File > Print creature standees, the dialog, the pages it draws and the print helper.
// Run `npm run build-legacy` first (npm run e2e does). Prints PASS/FAIL lines, writes the pages to e2e/out/, exits non-zero on any failure.
// window.print is stubbed in every page, so no print dialog can open. Chromium software canvas, as e2e/editor-creatures.cjs.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path'), fs = require('fs');
const FILE = path.resolve('dist-legacy/gridwalk.html');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
const save = (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
(async () => {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true });
  await ctx.addInitScript(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  const errors = [];
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + FILE); await page.waitForTimeout(400); await page.click('#new-create');
  const G = (fn, a) => page.evaluate(fn, a);

  /** Words that end a paragraph or a label alone on their last line (a one-word last line is a runt). */
  const runts = () => G(() => {
    const out = [];
    for (const e of document.querySelectorAll('#modalRoot .modal p')) {
      const tn = e.firstChild, lines = {};
      if (!tn || tn.nodeType !== 3) continue;
      for (const m of tn.textContent.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
        const rects = r.getClientRects(), top = Math.round(rects[rects.length - 1].top);
        (lines[top] = lines[top] || []).push(m[0]);
      }
      const tops = Object.keys(lines).map(Number).sort((a, b) => a - b), last = lines[tops[tops.length - 1]];
      if (tops.length > 1 && last.length === 1) out.push(e.textContent);
    }
    return out;
  });
  const openDialog = async () => { await page.click('#btnFile'); await page.click('#btnStandees'); await page.waitForSelector('#modalRoot .modal'); };
  const closeDialog = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(80); };
  const checkEditorPrint = async (when) => {
    await page.emulateMedia({ media: 'print' });
    const state = await G(() => ({
      editor: getComputedStyle(document.querySelector('#app')).display,
      canvasWidth: document.querySelector('#cv').getBoundingClientRect().width,
      printing: document.body.classList.contains('printing-sheets'),
      sheets: document.querySelector('#printRoot').childElementCount,
      paperRule: !!document.querySelector('#printPage'),
    }));
    check('browser Print shows the editor ' + when, state.editor !== 'none' && state.canvasWidth > 0 &&
      !state.printing && state.sheets === 0 && !state.paperRule, state);
  };
  await checkEditorPrint('before printing any sheets');
  if (E2E.isChromium) {
    const pdf = await page.pdf();
    check('the fresh editor PDF contains the map image (' + pdf.length + ' bytes)', pdf.length > 757 && /\/Subtype\s*\/Image\b/.test(pdf.toString('latin1')));
  }
  await page.emulateMedia({ media: 'screen' });

  // ---- 1. An empty level: the dialog says so and both buttons are disabled
  await G(() => { Gridwalk.Editor.level().objects = []; });
  await openDialog();
  const empty = await G(() => ({ title: document.querySelector('.modal h1').textContent, text: document.querySelector('.modal p').textContent, print: document.getElementById('sb-print').disabled, png: document.getElementById('sb-png').disabled, rows: document.querySelectorAll('.modal input[type=number]').length, hint: document.querySelector('.modal p.hint').textContent }));
  check('no creature on the level: the dialog says so and Print and Save pages as PNG are disabled', empty.title === 'Print creature standees' && /no creatures on this level/.test(empty.text) && empty.print && empty.png && empty.rows === 0, empty);
  check('the actual-size line is there', empty.hint === 'Print at 100% (actual size). One square is one inch.', empty.hint);
  check('no one-word last line (empty dialog)', (await runts()).length === 0, await runts());
  await closeDialog();

  // ---- 2. A level with a Medium humanoid, a Large beast, a flyer and the ancient red dragon
  const ids = await G(() => {
    const C = Gridwalk.Model.CATALOG.filter((e) => e.creature), pick = (f) => C.find(f).typeId;
    return { human: pick((e) => e.creature.shape === 'humanoid' && e.creature.size === 'M'), beast: pick((e) => e.creature.shape === 'beast' && e.creature.size === 'L'), flyer: pick((e) => e.creature.shape === 'flyer'), dragon: 'ancient_red_dragon' };
  });
  const fixture = (spec) => G((spec) => {
    const { Model, Editor } = Gridwalk, L = Editor.level(); L.objects = [];
    let x = 1;
    for (const [id, n, side] of spec) for (let i = 0; i < n; i++) { const o = Model.makeObject(id, x % 20, 1 + Math.floor(x / 20) * 5); o.props.label = Model.CATALOG_BY_ID[id].name + ' ' + (i + 1); if (side && i % 2) o.props.side = side; L.objects.push(o); x += 5; }
  }, spec);
  await fixture([[ids.human, 3, 'ally'], [ids.beast, 2, 'neutral'], [ids.flyer, 2, 'ally'], [ids.dragon, 1]]);
  await openDialog();
  const dlg = await G(() => ({ labels: [...document.querySelectorAll('.modal .name-row label')].map((l) => l.textContent), counts: [...document.querySelectorAll('.modal input[type=number]')].map((i) => +i.value), total: document.getElementById('sb-total').textContent, print: document.getElementById('sb-print').disabled, png: document.getElementById('sb-png').disabled }));
  check('the dialog lists each creature type with the number on the level as its count (' + dlg.counts.join(', ') + ')', dlg.counts.join() === '3,2,2,1' && dlg.labels.length === 5 && /^Paper/.test(dlg.labels[4]), dlg);
  check('the dialog totals the standees and pages ("' + dlg.total + '"), and both buttons work', /^8 standees on \d+ pages?\.$/.test(dlg.total) && !dlg.print && !dlg.png, dlg);
  for (const w of [1280, 390]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(100);
    const r = await runts(); check('no one-word last line in the dialog at ' + w + ' px', r.length === 0, r);
    if (w === 390) await page.screenshot({ path: 'e2e/out/x-standees-dialog-390.png' }); else await page.screenshot({ path: 'e2e/out/x-standees-dialog.png' });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await G(() => { const i = document.querySelector('.modal input[type=number]'); i.value = 5; i.dispatchEvent(new Event('input')); });
  check('changing a count updates the total', /^10 standees/.test(await G(() => document.getElementById('sb-total').textContent)), await G(() => document.getElementById('sb-total').textContent));
  await G(() => { for (const i of document.querySelectorAll('.modal input[type=number]')) { i.value = 0; i.dispatchEvent(new Event('input')); } });
  check('all counts at zero disables both buttons', await G(() => document.getElementById('sb-print').disabled && document.getElementById('sb-png').disabled));
  await closeDialog();

  // ---- 3. The sheet: items, layout and pictures
  const info = await G((ids) => {
    const { IO, Editor, Render2D } = Gridwalk, L = Editor.level(), before = Render2D.kit.cache.stats().pixels;
    const items = IO.standeeItems(L, { [ids.human]: 3, [ids.beast]: 2, [ids.flyer]: 2, ancient_red_dragon: 1 });
    const out = { items, sizes: {} };
    for (const id of [ids.human, ids.beast, ids.flyer, 'ancient_red_dragon']) out.sizes[id] = IO.standeeSize(id);
    out.layout = {}; for (const p of ['letter', 'a4']) out.layout[p] = IO.standeeLayout(items, p).map((pg) => pg.map((s) => ({ id: s.item.typeId, x: s.x, y: s.y, w: s.w, h: s.h })));
    out.cacheBefore = before; IO.standeePages(items, 'letter'); out.cacheAfter = Render2D.kit.cache.stats().pixels;
    return out;
  }, ids);
  check('standees take each creature\'s side and closing number (' + info.items.map((i) => i.number + i.side[0]).join(' ') + ')', info.items.map((i) => i.number + i.side[0]).join(' ') === '1f 2a 3f 1f 2n 1f 2a 1f', info.items);
  const dsz = info.sizes.ancient_red_dragon, hsz = info.sizes[ids.human];
  check('the ancient red dragon\'s panels are its billboard (' + dsz.pw.toFixed(2) + ' by ' + dsz.ph.toFixed(2) + ' in), on a 4 inch base; a Medium humanoid\'s ' + hsz.pw.toFixed(2) + ' by ' + hsz.ph.toFixed(2) + ' on 1', Math.abs(dsz.pw - 3.02) < 0.1 && Math.abs(dsz.ph - 1.68) < 0.1 && dsz.n === 4 && hsz.n === 1 && Math.abs(hsz.pw - 1.0) < 0.1, info.sizes);
  for (const p of ['letter', 'a4']) {
    const pw = p === 'letter' ? 8.5 : 8.2667, ph = p === 'letter' ? 11 : 11.6933, pages = info.layout[p];
    const all = pages.flat(), inside = all.every((s) => s.x >= 0.39 && s.y >= 0.39 && s.x + s.w <= pw - 0.39 && s.y + s.h <= ph - 0.39);
    let overlap = false; for (const pg of pages) for (let i = 0; i < pg.length; i++) for (let j = i + 1; j < pg.length; j++) { const a = pg[i], b = pg[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap = true; }
    check(p + ': all 8 standees are placed inside the margins and none overlap (' + pages.length + ' page' + (pages.length === 1 ? '' : 's') + ')', all.length === 8 && inside && !overlap, pages);
  }
  check('drawing the sheet adds nothing to the kit cache (' + info.cacheBefore + ' to ' + info.cacheAfter + ' px)', info.cacheBefore === info.cacheAfter);

  // ---- 4. The pictures: base width, nothing at the page edges, saved for a look
  const pics = await G(async (ids) => {
    const { IO, Editor } = Gridwalk, L = Editor.level(), out = {};
    const items = IO.standeeItems(L, { [ids.human]: 3, [ids.beast]: 2, [ids.flyer]: 2, ancient_red_dragon: 1 });
    for (const p of ['letter', 'a4']) {
      const pages = IO.standeePages(items, p); out[p] = { dims: pages.map((c) => [c.width, c.height]), urls: pages.map((c) => c.toDataURL('image/png')), edge: [] };
      pages.forEach((c) => { // ink inside the outer 0.3 inch (the footer line sits in the bottom margin and is left out)
        const g = c.getContext('2d'), W = c.width, H = c.height, m = 90; let ink = 0;
        for (const [x, y, w, h] of [[0, 0, W, m], [0, 0, m, H - 150], [W - m, 0, m, H - 150]]) { const d = g.getImageData(x, y, w, h).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) ink++; }
        out[p].edge.push(ink);
      });
    }
    // a 1 x 1 base: the longest run of the foe's red along any row of a one-standee page is the side band, as wide as the footprint
    const one = IO.standeePages([{ typeId: ids.human, side: 'foe', number: 7 }], 'letter')[0], g = one.getContext('2d'), W = one.width; let best = 0;
    for (let y = 0; y < one.height; y += 2) { const d = g.getImageData(0, y, W, 1).data; let run = 0; for (let x = 0; x < W; x++) { const r = d[x * 4], gg = d[x * 4 + 1], b = d[x * 4 + 2]; if (Math.abs(r - 200) < 12 && Math.abs(gg - 55) < 12 && Math.abs(b - 45) < 12) { run++; best = Math.max(best, run); } else run = 0; } }
    out.band = best; return out;
  }, ids);
  for (const p of ['letter', 'a4']) {
    pics[p].urls.forEach((u, i) => save('x-standees-' + p + '-' + (i + 1) + '.png', u));
    check(p + ': nothing is drawn in the outer 0.3 inch of the page edges', pics[p].edge.every((n) => n === 0), pics[p].edge);
  }
  check('the pages are 2550 by 3300 pixels on Letter and 2480 by 3508 on A4 (300 dpi)', pics.letter.dims.every(([w, h]) => w === 2550 && h === 3300) && pics.a4.dims.every(([w, h]) => w === 2480 && h === 3508), [pics.letter.dims, pics.a4.dims]);
  check('a 1 by 1 standee\'s base band is about 300 pixels (one inch at 300 dpi) wide, less the cut line drawn over its two edges (' + pics.band + ')', pics.band >= 294 && pics.band <= 302, pics.band);

  // ---- 5. The print check: print media, the images in inches, a 1 x 1 base of 96 CSS pixels, the PDF page count, the PNG fallback
  await fixture([[ids.human, 12], [ids.beast, 6], [ids.flyer, 6], ['ancient_red_dragon', 2], [ids.beast, 4]]);
  await openDialog(); await page.selectOption('#sb-paper', 'letter');
  const nWant = await G(() => +document.getElementById('sb-total').textContent.match(/ on (\d+) page/)[1]);
  await page.click('#sb-print'); await page.waitForFunction(() => document.querySelectorAll('#printRoot img').length > 0);
  check('Print calls window.print once and closes the dialog', (await G(() => window.__printed)) === 1 && (await G(() => document.getElementById('modalRoot').hidden)));
  await page.emulateMedia({ media: 'print' });
  const pr = await G(() => ({ imgs: [...document.querySelectorAll('#printRoot img')].map((i) => { const r = i.getBoundingClientRect(); return [r.width, r.height]; }), shown: document.getElementById('printRoot').getBoundingClientRect().width, app: getComputedStyle(document.getElementById('app')).display, natural: [...document.querySelectorAll('#printRoot img')].map((i) => [i.naturalWidth, i.naturalHeight]) }));
  check('in print media the app is hidden and each page is an image 816 by 1056 CSS pixels (8.5 by 11 in); ' + pr.imgs.length + ' page' + (pr.imgs.length === 1 ? '' : 's') + ' from the dialog\'s ' + nWant, pr.app === 'none' && pr.imgs.length === nWant && pr.imgs.every(([w, h]) => Math.abs(w - 816) <= 1 && Math.abs(h - 1056) <= 1) && pr.natural.every(([w, h]) => w === 2550 && h === 3300), pr);
  const basePx = 300 * (pr.imgs[0][0] / pr.natural[0][0]);
  const visible = await G(() => [...document.body.children].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.id));
  check('only the sheets show during a standee print', visible.length === 1 && visible[0] === 'printRoot', visible);
  check('in print media a 1 by 1 standee\'s base is ' + basePx.toFixed(2) + ' CSS pixels wide (96 within one)', Math.abs(basePx - 96) <= 1, basePx);
  // page.pdf() exists only in headless Chromium, so Firefox and WebKit skip the two PDF page counts and run every other check.
  if (E2E.isChromium) {
    const pdf = await page.pdf({ format: 'Letter', preferCSSPageSize: true, printBackground: true }), count = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    check('page.pdf() on Letter has one PDF page for each sheet (' + count + ' of ' + nWant + ')', count === nWant && nWant > 1, { count, nWant });
    fs.writeFileSync('e2e/out/x-standees-letter.pdf', pdf);
  } else E2E.skip('the PDF page counts', 'page.pdf() is only supported in headless Chromium');
  await G(() => window.dispatchEvent(new Event('afterprint')));
  await checkEditorPrint('after the standee print finishes');
  await page.emulateMedia({ media: 'screen' });
  await fixture([[ids.human, 4], [ids.beast, 2]]);
  await openDialog(); await page.selectOption('#sb-paper', 'a4'); await page.click('#sb-print'); await page.waitForFunction(() => document.querySelectorAll('#printRoot img').length > 0);
  await page.emulateMedia({ media: 'print' });
  const a4s = await G(() => [...document.querySelectorAll('#printRoot img')].length);
  if (E2E.isChromium) {
    const a4 = await page.pdf({ preferCSSPageSize: true, printBackground: true }), a4n = (a4.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    check('page.pdf() on A4 has one PDF page for each sheet (' + a4n + ' of ' + a4s + ')', a4n === a4s && a4n >= 1, { a4n, a4s });
  } else check('A4 print shows at least one page image (' + a4s + ')', a4s >= 1, a4s);
  await page.emulateMedia({ media: 'screen' });
  // page.pdf() can fire afterprint itself. Hold a separate print and omit the event.
  await openDialog(); await page.click('#sb-print');
  await page.waitForFunction(() => document.querySelector('#printRoot img'));
  await openDialog(); await closeDialog();
  await checkEditorPrint('after reopening and cancelling the dialog without an afterprint event');
  await page.emulateMedia({ media: 'screen' });
  await fixture([[ids.dragon, 3]]);
  await openDialog();
  const dls = []; page.on('download', (d) => dls.push(d));
  await G(() => { window.__printed = 0; }); await page.selectOption('#sb-paper', 'letter');
  const expected = Number((await page.locator('#sb-total').innerText()).match(/ on (\d+) page/)[1]);
  const lastDownload = page.waitForEvent('download', (d) => d.suggestedFilename().endsWith('-' + expected + '.png'));
  await page.click('#sb-png'); await lastDownload;
  const names = dls.map((d) => d.suggestedFilename());
  for (const download of dls) {
    const b = fs.readFileSync(await download.path());
    check(download.suggestedFilename() + ' is 2550 by 3300 pixels', b.readUInt32BE(16) === 2550 && b.readUInt32BE(20) === 3300);
    check(download.suggestedFilename() + ' records 300 dpi directly after IHDR, with a valid CRC',
      b.toString('ascii', 12, 16) === 'IHDR' && b.readUInt32BE(8) === 13 &&
      b.toString('ascii', 37, 41) === 'pHYs' && b.readUInt32BE(33) === 9 &&
      b.readUInt32BE(41) === 11811 && b.readUInt32BE(45) === 11811 && b[49] === 1 &&
      b.readUInt32BE(50) === require('node:zlib').crc32(b.subarray(37, 50)));
  }
  check('Save pages as PNG downloads one numbered PNG for each sheet (' + names.join(', ') + ')', expected > 1 && dls.length === expected && names.every((n, i) => n.endsWith('-standees-' + (i + 1) + '.png')), names);
  check('the PNG route did not call window.print', (await G(() => window.__printed)) === 0);

  // ---- 6. Time: 30 standees on Letter pages (a one-time cost)
  const timing = await G(() => {
    const { IO, Model } = Gridwalk, C = Model.CATALOG.filter((e) => e.creature), pick = (f) => C.find(f).typeId;
    const types = [pick((e) => e.creature.shape === 'humanoid' && e.creature.size === 'M'), pick((e) => e.creature.shape === 'beast' && e.creature.size === 'L'), pick((e) => e.creature.shape === 'flyer'), 'young_red_dragon', 'adult_red_dragon', 'ancient_red_dragon'];
    const counts = {}; types.forEach((t, i) => { counts[t] = [10, 6, 6, 3, 3, 2][i]; });
    const items = IO.standeeItems({ objects: [] }, counts), n = items.length, ms = [];
    for (let k = 0; k < 4; k++) { const t0 = performance.now(); const pages = IO.standeePages(items, 'letter'); ms.push([performance.now() - t0, pages.length]); }
    return { n, ms };
  });
  console.log('TIMING: ' + timing.n + ' standees on ' + timing.ms[0][1] + ' Letter pages: first ' + timing.ms[0][0].toFixed(0) + ' ms, then ' + timing.ms.slice(1).map((m) => m[0].toFixed(0)).join(', ') + ' ms');
  check('30 standees render on Letter pages in under 3 s, cold (' + timing.ms[0][0].toFixed(0) + ' ms)', timing.n === 30 && timing.ms[0][0] < 3000, timing);

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all standee checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
