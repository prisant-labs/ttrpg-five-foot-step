// Print at one inch a square (issue #33): the dialog, its preview, the pages it prints and saves, and the printed scale. Run after npm run build.
// Every print call is stubbed. The File menu has no row for the dialog yet, so this script adds one that calls Gridwalk.openPrintDialog with what UI would
// hand it, and adds the dialog's CSS. Delete ROW, CSS and addRow() when index.html and ui.ts carry them.
const fs = require('node:fs');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const E2E = require('./browser.cjs');
const out = 'e2e/out/';
fs.mkdirSync(out, { recursive: true });
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name, ok || detail === undefined ? '' : JSON.stringify(detail));
  if (!ok) failures++;
}

const ROW = '<button id="btnPrintMap" class="mi" type="button" role="menuitem" title="Print the level you are looking at at one inch a square, over as many pages as it needs">Print at one inch a square…</button>';
const CSS = `
.modal.print-dialog { width: min(1060px, 100%); padding-bottom: 0; }
.print-dialog h1 + p { max-width: none; margin-bottom: 12px; }
.print-body { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 18px; align-items: start; }
.print-view .hint, .print-opts .hint { line-height: 1.35; margin-bottom: 8px; }
.print-looks { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 10px; }
.print-looks strong .beta { display: block; width: max-content; margin: 2px 0 0; }
.print-opts .name-row { margin-bottom: 9px; gap: 12px; }
.print-opts .name-row label.check { display: inline-flex; }
.print-opts input[type="number"] { width: 108px; }
.modal #print-total { color: var(--text); font-weight: 600; margin-bottom: 6px; text-wrap: pretty; }
.print-dialog .foot { position: sticky; bottom: 0; background: var(--panel); margin-top: 0; padding: 10px 0 16px; }
@media (max-width: 860px) { .print-body { grid-template-columns: minmax(0, 1fr); } }
`;

/** Add the menu row and the CSS. The row does what ui.ts's line will do. openModal is private to UI, so it borrows the box of a confirm box: every way of closing stays UI's own. */
async function addRow(page) {
  await page.addStyleTag({ content: CSS });
  await page.evaluate((row) => {
    const h = (tag, attrs, ...kids) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
      }
      for (const kid of kids.flat(3)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
      return el;
    };
    const G = window.Gridwalk;
    document.getElementById('btnMatSheet').insertAdjacentHTML('afterend', row);
    document.getElementById('btnPrintMap').onclick = () => G.openPrintDialog({
      h,
      openModal(content, _onClose, cls) {
        G.UI.confirmBox('', '', '', () => {});
        const box = document.querySelector('#modalRoot .modal'); box.className = 'modal ' + cls; box.replaceChildren(...content);
        box.querySelector('[data-autofocus]').focus({ preventScroll: true });
      },
      closeModal: () => G.UI.closeModal(), toast: G.UI.toast, io: G.IO, map: G.Editor.state.map, level: G.Editor.level(), showGrid: G.Editor.state.showGrid, showLight: G.Editor.state.showLight,
    });
  }, ROW);
}

/** 30 by 22 squares with a room in two corners and one lone thing on four other sheets, so which sheets are empty is known by hand (Letter, upright, 0.4 margin, 0.5 overlap, Print look). */
const fixture = (page, clean) => page.evaluate((clean) => {
  const { Model: M, Editor } = window.Gridwalk, map = M.makeMap({ name: clean ? 'Other map' : 'Hidden Vault', width: 30, height: 22 });
  const L = map.levels[0]; L.name = clean ? 'Other level' : 'Ambush';
  for (let y = 1; y <= 6; y++) for (let x = 1; x <= 6; x++) L.cells[y][x] = M.makeCell('stone');       // sheet A1
  for (let y = 17; y <= 20; y++) for (let x = 24; x <= 28; x++) L.cells[y][x] = M.makeCell('stone');   // sheets B4 B5 C4 C5
  L.cells[3][4] = M.makeCell('water', clean ? '' : 'A false bottom');
  L.edges.push({ x: 10, y: 2, side: 'w', type: 'wall' });                                              // sheet A2: a wall with no floor
  L.edges.push({ x: 3, y: 1, side: 'n', type: clean ? 'wall' : 'secret' });
  const chest = M.makeObject('chest', 5, 2); if (!clean) chest.props.label = 'The missing crown';
  L.objects.push(chest, M.makeObject('barrel', 20, 12));                                               // sheet B3
  if (!clean) {
    const trap = M.makeObject('pit', 3, 4); trap.props.trapDC = 14;
    L.objects.push(trap, M.makeObject('monster_spawn', 3, 14), M.makeObject('goblin', 10, 14));        // sheets B1 and B2 on a DM copy only
  }
  Editor.setMap(map);
}, !!clean);

/** One room of 6 by 6 squares: a sheet to measure. */
const room = (page) => page.evaluate(() => {
  const { Model: M, Editor } = window.Gridwalk, map = M.makeMap({ name: 'Ruler', width: 7, height: 7 }), L = map.levels[0];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = M.makeCell('stone');
  Editor.setMap(map);
});
const sized = (page, n) => page.evaluate((n) => {
  const { Model: M, Editor } = window.Gridwalk, map = M.makeMap({ name: 'Wide', width: n, height: n }), L = map.levels[0];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) L.cells[y][x] = M.makeCell('stone');
  Editor.setMap(map);
}, n);

const open = async (page) => { await page.click('#btnFile'); await page.click('#btnPrintMap'); await page.waitForSelector('#print-preview'); };
const state = (page) => page.evaluate(() => {
  const $ = (id) => document.getElementById(id), cv = $('print-preview');
  return {
    paper: $('print-paper').value, orient: $('print-orient').value, margin: $('print-margin').value, overlap: $('print-overlap').value,
    style: document.querySelector('.print-looks .on')?.dataset.style, grid: $('print-grid').checked, player: $('print-player').checked,
    creatures: $('print-creatures').checked, creaturesOff: $('print-creatures').disabled, skip: $('print-skip').checked, skipText: $('print-skip').parentElement.textContent,
    total: $('print-total').textContent, pages: cv.dataset.pages.split(' ').filter(Boolean), out: cv.dataset.out.split(' ').filter(Boolean),
    printOff: $('print-go').disabled, pngOff: $('print-png').disabled,
  };
});
/** Select all of a number field and type over it, then leave it. */
async function typeIn(page, id, text) { await page.click(id); await page.keyboard.press('Control+A'); await page.keyboard.type(text); await page.keyboard.press('Tab'); }
const hash = (page) => page.evaluate(() => document.getElementById('print-preview').toDataURL()).then((u) => createHash('sha256').update(u).digest('hex'));

/** Click Print and return what #printRoot holds: each page's size and a hash of its bytes. */
async function printNow(page) {
  const before = await page.evaluate(() => window.prints);
  await page.click('#print-go');
  await page.waitForFunction((n) => window.prints === n + 1, before, { timeout: 60000 });
  await page.waitForSelector('#modalRoot', { state: 'hidden' });
  return page.evaluate(async () => Promise.all([...document.querySelectorAll('#printRoot img')].map(async (img) => {
    const bytes = await (await fetch(img.src)).arrayBuffer();
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { w: img.naturalWidth, h: img.naturalHeight, sum };
  })));
}

/** Each page's image as the PDF places it: its width and height in points, from the page's transforms. */
function placedImages(pdf) {
  const text = pdf.toString('latin1'), found = [];
  for (const m of text.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length, end = text.indexOf('endstream', start);
    let body;
    try { body = zlib.inflateSync(pdf.subarray(start, end)).toString('latin1'); } catch (e) { continue; }
    if (!/\bDo\b/.test(body) || !/\bcm\b/.test(body)) continue;
    let m6 = [1, 0, 0, 1, 0, 0]; const stack = [], words = body.split(/\s+/);
    words.forEach((word, i) => {
      if (word === 'q') stack.push(m6);
      else if (word === 'Q') m6 = stack.pop();
      else if (word === 'cm') {
        const [a, b, c, d, e, f] = words.slice(i - 6, i).map(Number), [A, B, C, D, E, F] = m6;
        m6 = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
      } else if (word === 'Do') found.push({ w: Math.hypot(m6[0], m6[1]), h: Math.hypot(m6[2], m6[3]) });
    });
  }
  return found;
}

/** In page 1's own pixels: the two grid lines that are furthest apart along the row and the column through the middle of the room, and how far apart neighbours are.
    The page has the grid on; a grid line is a dip in brightness on pale floor. Returns the median gap between neighbouring dips. */
const gridGaps = (page) => page.evaluate(async () => {
  const img = document.querySelector('#printRoot img'); await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const w = cv.width, ht = cv.height, data = g.getImageData(0, 0, w, ht).data, lum = (x, y) => { const i = 4 * (y * w + x); return (data[i] + data[i + 1] + data[i + 2]) / 3; };
  /** Where the lines of one direction fall: the average brightness of every column (or row) over the printed area, and its local minima. */
  const lines = (along) => {
    const n = along === 'x' ? w : ht, m = along === 'x' ? ht : w, sum = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = 200; j < m - 200; j += 3) { s += lum(along === 'x' ? i : j, along === 'x' ? j : i); k++; } sum[i] = s / k; }
    const dips = [];
    for (let i = 40; i < n - 40; i++) {
      const around = (sum[i - 12] + sum[i + 12]) / 2;
      if (around - sum[i] > 8 && sum[i] <= Math.min(...sum.slice(i - 6, i + 7))) { if (!dips.length || i - dips[dips.length - 1] > 100) dips.push(i); }
    }
    return dips;
  };
  const found = { x: lines('x'), y: lines('y') };
  cv.width = 0;
  return found;
});
const middleGap = (dips) => { const gaps = dips.slice(1).map((v, i) => v - dips[i]).sort((a, b) => a - b); return gaps[Math.floor(gaps.length / 2)]; };

/** Paragraphs and labels whose last line holds one word. */
function runts() {
  const found = [];
  for (const el of document.querySelectorAll('.print-dialog h1, .print-dialog p, .print-dialog label, .print-dialog strong')) {
    const lines = new Map(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let tn = walk.nextNode(); tn; tn = walk.nextNode()) {
      if (tn.parentElement.closest('select, .beta')) continue;
      for (const m of tn.textContent.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
        const top = Math.round(r.getBoundingClientRect().top / 6);
        lines.set(top, (lines.get(top) || 0) + 1);
      }
    }
    if (lines.size > 1 && [...lines.entries()].sort((a, b) => a[0] - b[0]).pop()[1] === 1) found.push(el.textContent);
  }
  return found;
}

async function main() {
  const started = Date.now();
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      window.prints = 0; window.print = () => { window.prints++; };
      // Every canvas made, and at each encoding of a sheet how many canvases of a sheet's size exist at once: a long print must not keep its pages.
      const made = [], create = Document.prototype.createElement;
      Document.prototype.createElement = function (tag, ...rest) { const el = create.call(this, tag, ...rest); if (String(tag).toLowerCase() === 'canvas') made.push(el); return el; };
      window.sheetsAlive = 0; window.biggest = 0; window.words = [];
      const toDataURL = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function (...args) {
        const area = this.width * this.height;
        if (area > 8e6) { window.sheetsAlive = Math.max(window.sheetsAlive, made.filter((c) => c.width * c.height > 8e6).length); window.biggest = Math.max(window.biggest, area); }
        return toDataURL.apply(this, args);
      };
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t, ...args) { if (this.canvas.width * this.canvas.height > 8e6) window.words.push(String(t)); return fillText.call(this, t, ...args); };
    });
    const page = await ctx.newPage(), errors = [], downloads = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text()); });
    page.on('download', (d) => downloads.push(d));
    await E2E.openEditor(page);
    await page.click('#new-create');
    await addRow(page);
    const focused = () => page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
    const editorState = () => page.evaluate(() => { const { IO, History } = window.Gridwalk; return JSON.stringify({ json: IO.toJSON(window.Gridwalk.Editor.state.map), ...History.sizes(), dirty: IO.isDirty() }); });

    // ---- the starting state, the count and each option ----
    await fixture(page);
    await open(page);
    let s = await state(page);
    check('starts on Letter, 0.4 inch margin, 0.5 overlap, the Print look, the DM copy, nothing left out', s.paper === 'letter' && s.margin === '0.4' && s.overlap === '0.5' && s.style === 'print'
      && !s.player && !s.creatures && s.creaturesOff && !s.skip, s);
    check('starts upright, the way that needs fewer pages for this map (15 against 16)', s.orient === 'portrait' && s.total === '15 pages: 5 across and 3 down.', s);
    check('the preview names every page', s.pages.join() === 'A1,A2,A3,A4,A5,B1,B2,B3,B4,B5,C1,C2,C3,C4,C5' && !s.out.length, s.pages);
    check('Print has the keyboard when the dialog opens', await focused() === 'print-go');
    check('the four looks are pictures, Print marked Beta', (await page.$$eval('.print-looks button', (b) => b.map((x) => [x.dataset.style, !!x.querySelector('canvas'), x.textContent])))
      .every(([id, pic, text]) => pic && (id === 'print') === text.endsWith('Beta')) && await page.locator('.print-looks button').count() === 4);
    await page.screenshot({ path: out + 'x-print-1440.png' });
    check('no one-word last line at 1440 by 900', !(await page.evaluate(runts)).length, await page.evaluate(runts));

    await page.selectOption('#print-orient', 'landscape');
    s = await state(page);
    check('Landscape gives 16 pages', s.total === '16 pages: 4 across and 4 down.', s.total);
    await page.selectOption('#print-paper', 'a4');
    s = await state(page);
    check('A4 keeps the orientation that was picked, and counts again', s.orient === 'landscape' && /pages:/.test(s.total) && s.pages.length > 0, s);
    await page.selectOption('#print-paper', 'letter'); await page.selectOption('#print-orient', 'portrait');
    await typeIn(page, '#print-margin', '1.5');
    s = await state(page);
    check('a 1.5 inch margin, typed, gives 18 pages', s.total === '18 pages: 6 across and 3 down.' && s.margin === '1.5', s);
    await typeIn(page, '#print-overlap', '2');
    s = await state(page);
    check('a 2 inch overlap on top gives 36 pages', s.total === '36 pages: 9 across and 4 down.', s);
    await typeIn(page, '#print-margin', '0.1'); await typeIn(page, '#print-overlap', '7');
    s = await state(page);
    check('a margin or overlap out of range is brought into it, and the field says what is used', s.margin === '0.3' && s.overlap === '2', s);
    await typeIn(page, '#print-margin', '0.4'); await typeIn(page, '#print-overlap', '0.5');

    const pictures = new Set();
    for (const id of ['tactical', 'parchment', 'painted', 'print']) {
      await page.click('.print-looks [data-style="' + id + '"]');
      pictures.add(await hash(page));
      check(id + ' is selected', (await state(page)).style === id && await page.getAttribute('.print-looks [data-style="' + id + '"]', 'aria-pressed') === 'true');
      if (id !== 'print') await page.screenshot({ path: out + 'x-print-look-' + id + '.png' });
    }
    check('each look draws its own preview', pictures.size === 4, pictures.size);
    const gridOn = await hash(page); await page.click('#print-grid');
    check('Grid changes the preview', await hash(page) !== gridOn);
    await page.click('#print-grid');

    // ---- leaving out empty pages ----
    s = await state(page);
    check('the DM copy offers to leave out its 6 empty pages', s.skipText === 'Leave out 6 empty pages' && !s.out.length, s);
    await page.click('#print-skip');
    s = await state(page);
    check('left out: the count and the names', s.out.join() === 'A3,A4,A5,C1,C2,C3' && s.total === '9 pages to print, of 15: 5 across and 3 down.', s);
    const grey = await page.evaluate(() => {
      const cv = document.getElementById('print-preview'), c = cv.getContext('2d'), k = cv.width / 30.3;
      const at = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
      return { left: at(25, 4), kept: at(2.5, 2.5) }; // the middle of the empty sheet A4, and floor on sheet A1
    });
    check('a left-out page is greyed in the preview', Math.max(...grey.left) < 130 && Math.min(...grey.kept) > 150, grey);
    await page.screenshot({ path: out + 'x-print-left-out.png' });
    await page.click('#print-player');
    s = await state(page);
    check('a Player copy also leaves out the sheets that hold only what it hides', s.out.join() === 'A3,A4,A5,B1,B2,C1,C2,C3' && !s.creaturesOff && s.skipText === 'Leave out 8 empty pages', s);
    await page.click('#print-creatures');
    s = await state(page);
    check('with Creatures ticked the goblin’s sheet prints', s.out.join() === 'A3,A4,A5,B1,C1,C2,C3', s);
    await page.click('#print-creatures'); await page.click('#print-player');

    // ---- smaller window ----
    await page.setViewportSize({ width: 1100, height: 750 });
    await page.keyboard.press('Escape');
    await open(page);
    await page.screenshot({ path: out + 'x-print-1100.png' });
    check('no one-word last line at 1100 by 750', !(await page.evaluate(runts)).length, await page.evaluate(runts));
    const fits = await page.evaluate(() => { const box = document.querySelector('.print-dialog'), go = document.getElementById('print-go').getBoundingClientRect(), r = box.getBoundingClientRect();
      return { scroll: box.scrollHeight - box.clientHeight, go: go.bottom, box: r.bottom, wide: box.scrollWidth - box.clientWidth }; });
    check('at 1100 by 750 the buttons are in view and nothing scrolls sideways', fits.go <= fits.box && fits.go <= 750 && fits.wide <= 0, fits);

    await page.setViewportSize({ width: 390, height: 800 });
    await page.keyboard.press('Escape'); await open(page);
    await page.screenshot({ path: out + 'x-print-390.png' });
    const narrow = await page.evaluate(runts);
    check('at 390 wide there is no one-word last line and nothing scrolls sideways', !narrow.length && await page.evaluate(() => { const b = document.querySelector('.print-dialog'); return b.scrollWidth - b.clientWidth <= 0; }), narrow);
    await page.setViewportSize({ width: 1100, height: 750 });

    // ---- focus ----
    await page.keyboard.press('Escape');
    check('Esc closes the dialog and the map has the keyboard again', await page.isHidden('#modalRoot') && await focused() === 'cv', await focused());
    await open(page); await page.click('#print-cancel');
    check('Cancel does the same', await page.isHidden('#modalRoot') && await focused() === 'cv', await focused());
    await page.setViewportSize({ width: 1440, height: 900 });

    // ---- print: size, scale and the PDF, both papers and both orientations ----
    await room(page);
    for (const paper of ['letter', 'a4']) {
      for (const orient of ['portrait', 'landscape']) {
        const dims = paper === 'letter' ? [2550, 3300] : [2480, 3508], points = paper === 'letter' ? [612, 792] : [595.28, 841.89], name = paper + ' ' + orient;
        await open(page); await page.selectOption('#print-paper', paper); await page.selectOption('#print-orient', orient);
        await page.click('.print-looks [data-style="print"]');
        const want = (await state(page)).pages.length, sheets = await printNow(page);
        check(name + ': one image a page, each the whole portrait sheet at 300 dots per inch', sheets.length === want && sheets.every((p) => p.w === dims[0] && p.h === dims[1]), { want, sheets });
        check(name + ': the map has the keyboard after printing', await focused() === 'cv', await focused());
        const lines = await gridGaps(page), px = [middleGap(lines.x), middleGap(lines.y)];
        check(name + ': the printed grid lines are 300 pixels apart both ways', lines.x.length >= 4 && lines.y.length >= 4 && px.every((v) => Math.abs(v - 300) <= 1), { px, lines });
        await page.emulateMedia({ media: 'print' });
        const css = await page.evaluate(() => [...document.querySelectorAll('#printRoot img')].map((i) => [i.getBoundingClientRect().width, i.getBoundingClientRect().height]));
        check(name + ': print media sizes each sheet in inches, and hides the editor', css.every(([w, h]) => Math.abs(w - dims[0] * 96 / 300) < 1 && Math.abs(h - dims[1] * 96 / 300) < 1)
          && await page.evaluate(() => getComputedStyle(document.getElementById('app')).display) === 'none', css);
        if (E2E.isChromium) {
          const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
          fs.writeFileSync(out + 'x-print-' + paper + '-' + orient + '.pdf', pdf);
          const boxes = [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [+m[1], +m[2]]);
          check(name + ': the PDF has one page a sheet, each the size of the paper', boxes.length === want && boxes.every(([w, h]) => Math.abs(w - points[0]) < 1 && Math.abs(h - points[1]) < 1), { want, boxes });
          const placed = placedImages(pdf), mm = placed.length ? [px[0] * (placed[0].w / dims[0]) / 72 * 25.4, px[1] * (placed[0].h / dims[1]) / 72 * 25.4] : [];
          console.log('  one square in the ' + name + ' PDF: ' + mm.map((v) => v.toFixed(3)).join(' by ') + ' mm');
          check(name + ': one square in the PDF measures 25.4 mm both ways', placed.length === want && mm.every((v) => Math.abs(v - 25.4) < 0.15), { placed, mm });
        } else E2E.skip('the PDF page size and scale', 'page.pdf() is only supported in headless Chromium');
        await page.emulateMedia({ media: 'screen' });
      }
    }
    await open(page);
    check('opening the dialog clears the held sheets, so Ctrl+P shows the editor again', await page.evaluate(() => !document.getElementById('printRoot').childElementCount && !document.body.classList.contains('printing-sheets') && !document.getElementById('printPage')));
    await page.keyboard.press('Escape');

    // ---- the Player copy: the same bytes as a map that never had the secrets ----
    const playerPages = async (clean, extra) => {
      await fixture(page, clean); await open(page);
      await page.click('#print-player'); await page.click('#print-skip');
      if (extra) await extra();
      await page.evaluate(() => { window.words = []; });
      return { sheets: await printNow(page), words: await page.evaluate(() => window.words) };
    };
    const secret = await playerPages(false), control = await playerPages(true);
    check('Player pages are byte for byte those of a renamed map with no secrets', secret.sheets.length === 7 && secret.sheets.map((p) => p.sum).join() === control.sheets.map((p) => p.sum).join(), { secret: secret.sheets.length, control: control.sheets.length });
    check('no word on a Player page names the map, the level or a secret', secret.words.length > 0 && !secret.words.some((w) => /Hidden|Vault|Ambush|crown|false bottom/i.test(w)), secret.words);
    await fixture(page); await open(page); await page.click('#print-skip');
    await page.evaluate(() => { window.words = []; });
    const dm = await printNow(page), dmWords = await page.evaluate(() => window.words);
    check('the DM copy has 9 pages, differs from the Player copy, and names the map and level in its footer', dm.length === 9 && dm[0].sum !== secret.sheets[0].sum && dmWords.some((w) => w.includes('Hidden Vault · Ambush')), dmWords);

    // ---- saved PNG files ----
    const saved = async () => {
      downloads.length = 0;
      await page.click('#print-png');
      await page.waitForSelector('#modalRoot', { state: 'hidden', timeout: 60000 });
      await page.waitForTimeout(300);
      return Promise.all(downloads.map(async (d) => { const b = fs.readFileSync(await d.path()); return { name: d.suggestedFilename(), w: b.readUInt32BE(16), h: b.readUInt32BE(20), dpi: b.toString('ascii', 37, 41) === 'pHYs' && b.readUInt32BE(41) === 11811 }; }));
    };
    const before = await editorState();
    await open(page); await page.click('#print-skip');
    let files = await saved();
    check('DM files: the map and level names, numbered as the page footers are, at 300 dpi', files.map((f) => f.name).join() === [1, 2, 6, 7, 8, 9, 10, 14, 15].map((n) => 'hidden-vault-ambush-print-' + n + '.png').join()
      && files.every((f) => f.w === 2550 && f.h === 3300 && f.dpi), files);
    await open(page); await page.click('#print-player'); await page.selectOption('#print-orient', 'landscape'); await page.click('#print-skip');
    files = await saved();
    check('Player files carry no name, and a landscape file stays landscape', files.length > 1 && files.every((f) => /^handout-level-1-player-print-\d+\.png$/.test(f.name) && f.w === 3300 && f.h === 2550 && f.dpi), files);
    check('printing and saving leave the map, its history and the unsaved flag alone', (await editorState()) === before, { before: before.slice(-120), after: (await editorState()).slice(-120) });

    // ---- Cancel while pages are drawn ----
    await sized(page, 40);
    await open(page);
    s = await state(page);
    check('a 40 by 40 level is 30 Letter pages, which Print takes', s.total === '30 pages: 6 across and 5 down.' && !s.printOff, s);
    const midRun = async (button, stop) => {
      const prints = await page.evaluate(() => window.prints);
      downloads.length = 0;
      await page.click(button);
      await page.waitForFunction(() => /^Drawing page ([3-9]|1\d) of 30/.test(document.getElementById('print-total')?.textContent || ''), null, { timeout: 60000 });
      const locked = await page.locator('.print-dialog :is(button, input, select):enabled').evaluateAll((els) => els.map((e) => e.id));
      await stop();
      await page.waitForTimeout(700);
      return { locked, hidden: await page.isHidden('#modalRoot'), printed: await page.evaluate(() => window.prints) - prints, sheets: await page.evaluate(() => document.getElementById('printRoot').childElementCount), files: downloads.length, focus: await focused(), said: await page.evaluate(() => document.getElementById('stTool').textContent) };
    };
    let r = await midRun('#print-go', async () => { await page.screenshot({ path: out + 'x-print-drawing.png' }); await page.click('#print-cancel'); });
    check('while drawing, only Cancel can be used', r.locked.join() === 'print-cancel', r.locked);
    check('Cancel stops a print: no print window, no held pages, the map has the keyboard', r.hidden && !r.printed && !r.sheets && r.focus === 'cv' && r.said === 'Print cancelled.', r);
    await open(page);
    r = await midRun('#print-go', () => page.keyboard.press('Escape'));
    check('Esc stops it too', r.hidden && !r.printed && !r.sheets && r.focus === 'cv', r);
    await open(page);
    r = await midRun('#print-go', () => page.locator('#modalRoot').click({ position: { x: 3, y: 3 } }));
    check('and a click outside the dialog', r.hidden && !r.printed && !r.sheets, r);
    await open(page);
    let count = 0;
    r = await midRun('#print-png', async () => { await page.click('#print-cancel'); await page.waitForTimeout(300); count = downloads.length; });
    check('Cancel stops a save: no more files arrive, and the status says how many went', r.files === count && count > 0 && count < 30 && r.said === 'Stopped after saving ' + count + ' pages.', { ...r, count });

    // ---- a long print ----
    await open(page);
    await page.evaluate(() => { window.sheetsAlive = 0; window.biggest = 0; });
    const t0 = Date.now(), long = await printNow(page);
    console.log('  30 pages of a 40 by 40 level: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    const alive = await page.evaluate(() => [window.sheetsAlive, window.biggest]);
    check('all 30 pages print, with one sheet-sized canvas at a time and none larger than a sheet', long.length === 30 && alive[0] === 1 && alive[1] === 2550 * 3300, alive);
    if (E2E.isChromium) {
      await page.emulateMedia({ media: 'print' });
      const pages = ((await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
      check('the browser lays all 30 out as 30 PDF pages', pages === 30, pages);
      await page.emulateMedia({ media: 'screen' });
    } else E2E.skip('the 30-page PDF', 'page.pdf() is only supported in headless Chromium');
    await sized(page, 100);
    await open(page);
    s = await state(page);
    check('past 80 pages Print is off, says so, and Save still works', s.printOff && !s.pngOff && /Print takes up to 80 pages at a time/.test(s.total) && s.pages.length > 80, s);
    await page.screenshot({ path: out + 'x-print-many.png' });
    await page.keyboard.press('Escape');

    check('no page or console errors', !errors.length, errors);
  } finally { await browser.close(); }
  console.log('took ' + ((Date.now() - started) / 1000).toFixed(0) + ' s');
  if (failures) { console.log(failures + ' FAILED'); process.exit(1); }
  console.log('all print checks passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
