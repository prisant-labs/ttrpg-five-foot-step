// The DM's printed mat guide. Run after npm run build. Every print call is stubbed.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const E2E = require('./browser.cjs');
const out = 'e2e/out/';
fs.mkdirSync(out, { recursive: true });
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name, detail ?? '');
  if (!ok) failures++;
}
function runts() {
  const found = [];
  for (const el of document.querySelectorAll('.mat-dialog p, .mat-dialog small, .mat-dialog label')) {
    const tn = el.firstChild;
    if (!tn || tn.nodeType !== 3) continue;
    const lines = new Map();
    for (const m of tn.textContent.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
      const top = Math.round(r.getBoundingClientRect().top);
      lines.set(top, (lines.get(top) || 0) + 1);
    }
    if (lines.size > 1 && [...lines.values()].pop() === 1) found.push(el.textContent);
  }
  return found;
}
async function main() {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, reducedMotion: 'reduce' });
    // Sheets must not go through canvas.toBlob: Chromium encodes it in idle time and, on a busy page, waits up to 6.7 s a sheet.
    await ctx.addInitScript(() => {
      window.sheetToBlob = 0;
      const toBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (...args) { if (this.width * this.height > 8e6) window.sheetToBlob++; return toBlob.apply(this, args); };
    });
    await ctx.addInitScript(() => { window.prints = 0; window.print = () => { window.prints++; }; });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text()); });
    await E2E.openEditor(page);
    await page.click('#new-create');
    const open = async () => { await page.click('#btnFile'); await page.click('#btnMatSheet'); };
    const fixture = () => page.evaluate(() => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Hidden Vault', width: 12, height: 10 });
      const L = map.levels[0]; L.name = 'Ambush';
      map.levels.push(M.makeLevel({ name: 'Hidden Crypt', width: 10, height: 8, elevation: -1 }));
      for (let y = 1; y <= 7; y++) for (let x = 1; x <= 9; x++) L.cells[y][x] = M.makeCell('stone');
      L.cells[3][4] = M.makeCell('water', 'A false bottom');
      L.edges.push({ x: 4, y: 4, side: 'n', type: 'secret' }, { x: 6, y: 5, side: 'w', type: 'door', variant: 'wood', state: 'closed' });
      const chest = M.makeObject('chest', 5, 2); chest.props.label = 'The missing crown';
      const trap = M.makeObject('pit', 3, 4); trap.props.trapDC = 14;
      const stair = M.makeObject('stairs_down', 2, 2); stair.props.linkedLevelId = map.levels[1].id;
      L.objects.push(chest, trap, stair, M.makeObject('monster_spawn', 6, 3), M.makeObject('goblin', 2, 5));
      Editor.setMap(map);
    });
    await fixture();
    await page.click('#btnFile');
    check('mat sheet follows creature standees in File', await page.locator('#btnStandees + #btnMatSheet').isVisible());
    check('mat sheet menu row carries a visible Beta label', await page.locator('#btnMatSheet .beta').isVisible() && (await page.locator('#btnMatSheet .beta').textContent()) === 'Beta');
    await page.screenshot({ path: out + 'x-mat-menu.png' });
    await page.click('#btnMatSheet');
    check('mat dialog heading carries a visible Beta label', await page.locator('.mat-dialog h1 .beta').isVisible() && (await page.locator('.mat-dialog h1').textContent()).trim() === 'Print mat sheet Beta');
    await page.screenshot({ path: out + 'x-mat-dialog-beta.png' });
    const fields = page.locator('.mat-level input');
    check('all levels ticked with mat sizes and counts, DM copy first', await fields.count() === 2 && await fields.nth(0).isChecked()
      && await fields.nth(1).isChecked() && !await page.locator('#mat-player').isChecked()
      && (await page.locator('.mat-level small').allTextContents()).join('/') === '12 columns (A to L) by 10 rows · 1\u00a0page/10 columns (A to J) by 8 rows · 1\u00a0page'
      && await page.locator('#mat-total').innerText() === '2 pages selected.');
    for (const w of [1280, 390]) {
      await page.setViewportSize({ width: w, height: 800 });
      const lonely = await page.evaluate(runts);
      check('dialog has no one-word last line at ' + w, !lonely.length, lonely);
      await page.screenshot({ path: out + 'x-mat-dialog-' + w + '.png' });
    }
    await fields.nth(0).uncheck(); await fields.nth(1).uncheck();
    check('empty selection disables Print and Save', await page.isDisabled('#mat-print') && await page.isDisabled('#mat-png'));
    await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1280, height: 800 });

    const result = await page.evaluate(() => {
      const { IO, Model: M, Editor } = Gridwalk, map = Editor.state.map, l = map.levels[0];
      const before = IO.toJSON(map), dm = IO.matLevel(l, false), player = IO.matLevel(l, true);
      const clean = JSON.parse(JSON.stringify(map)); clean.name = 'Other map';
      clean.levels.forEach((v, i) => { v.name = 'Other level ' + i; });
      const c = clean.levels[0]; c.edges[0].type = 'wall'; c.cells[3][4].note = '';
      c.objects = c.objects.filter(o => !['pit', 'monster_spawn'].includes(o.typeId)); c.objects[0].props.label = '';
      function pixels(set, i) { const cv = set.draw(i); const png = cv.toDataURL(); cv.width = 0; return png; }
      let same = true, privatePages = true, distinct = true;
      for (let n = 0; n < map.levels.length; n++) {
        const handout = IO.matPages(map, n, true, 'letter'), control = IO.matPages(clean, n, true, 'letter');
        const master = IO.matPages(map, n, false, 'letter');
        privatePages &&= handout.count === control.count;
        for (let j = 0; j < handout.count; j++) {
          const first = pixels(handout, j); privatePages &&= first === pixels(control, j);
          same &&= first === pixels(IO.matPages(map, n, true, 'letter'), j);
        }
        for (let j = 0; j < master.count; j++) {
          const first = pixels(master, j);
          distinct &&= first !== pixels(handout, j); same &&= first === pixels(IO.matPages(map, n, false, 'letter'), j);
        }
      }
      const direct = dm !== l && dm.objects.length === l.objects.length - 1 && dm.objects.some(o => o.typeId === 'pit')
        && !dm.objects.some(o => M.CATALOG_BY_ID[o.typeId].creature) && dm.edges[0].type === 'secret' && !!dm.cells[3][4].note
        && player.edges[0].type === 'wall' && !player.cells[3][4].note && player.objects.every(o => !o.props.label && !M.CATALOG_BY_ID[o.typeId].dmOnly && !M.CATALOG_BY_ID[o.typeId].creature);
      return { direct, privatePages, same, distinct, unchanged: IO.toJSON(map) === before,
        columns: [0,25,26,27,51,52,199].map(IO.colName).join() };
    });
    check('A, Z, AA, AB, AZ, BA, GR', result.columns === 'A,Z,AA,AB,AZ,BA,GR');
    for (const [k, name] of Object.entries({ direct: 'matLevel keeps DM details and filters both copies', privatePages: 'renamed clean control and secret-filled Player PNGs match byte for byte',
      distinct: 'DM pages differ from Player pages', same: 'both copies reproduce every page byte for byte', unchanged: 'serialized map unchanged after drawing every page twice' })) check(name, result[k]);

    // A trapped chest or web is no concealed trap, yet the DM needs its DC and a player must not read it (#35).
    // The words of every page come from the real Print button, so they are what goes on paper.
    await page.evaluate(() => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Snares', width: 12, height: 10 });
      map.levels.push(M.makeLevel({ name: 'Below', width: 12, height: 10, elevation: -1 }));
      const put = (level, typeId, x, y, dc) => { const o = M.makeObject(typeId, x, y); o.props.trapDC = dc; level.objects.push(o); };
      for (const l of map.levels) for (let y = 1; y <= 8; y++) for (let x = 1; x <= 10; x++) l.cells[y][x] = M.makeCell('stone');
      put(map.levels[0], 'chest', 2, 2, 12); put(map.levels[0], 'web', 4, 4, 13); put(map.levels[0], 'pit', 6, 6, 14);
      put(map.levels[1], 'chest', 3, 3, 15); put(map.levels[1], 'web', 5, 5, 16);
      Editor.setMap(map);
    });
    const printedWords = async (player) => {
      await open(); if (player) await page.check('#mat-player');
      await page.evaluate(() => {
        const proto = CanvasRenderingContext2D.prototype, original = proto.fillText; window.words = [];
        proto.fillText = function (v, ...args) { window.words.push(String(v)); return original.call(this, v, ...args); };
        window.stopWords = () => { proto.fillText = original; };
      });
      const n = await page.evaluate(() => prints);
      await page.click('#mat-print'); await page.waitForFunction((k) => prints === k + 1, n);
      return page.evaluate(() => { window.stopWords(); return { words: window.words, pages: document.querySelectorAll('#printRoot img').length }; });
    };
    const dcLines = (words) => words.filter((w) => /\bDC\b/.test(w)).map((w) => w.replace(/^\d+\. [A-Z]+\d+\s+/, ''));
    const dmWords = await printedWords(false), playerWords = await printedWords(true);
    check('the DM copy prints the DC of a trapped chest and web on each level, as for a pit',
      dmWords.pages === 2 && JSON.stringify(dcLines(dmWords.words).sort()) === JSON.stringify(['Chest DC 12', 'Chest DC 15', 'Pit DC 14', 'Spider web DC 13', 'Spider web DC 16']), dcLines(dmWords.words));
    check('no printed Player page says DC, pit or any trap number', playerWords.pages === 2 && playerWords.words.length > 40
      && !playerWords.words.some((w) => /\bDC\b|\bpit\b|trap/i.test(w)) && playerWords.words.filter((w) => w === 'Chest').length === 2, playerWords.words.filter((w) => /DC|pit|trap|Chest|1[2-6]/i.test(w)));
    check('Player pages are byte for byte those of the same map without any DC', await page.evaluate(() => {
      const { IO, Editor } = Gridwalk, map = Editor.state.map, clean = JSON.parse(JSON.stringify(map));
      for (const l of clean.levels) for (const o of l.objects) o.props.trapDC = null;
      return map.levels.every((_, i) => { const a = IO.matPages(map, i, true, 'letter'), b = IO.matPages(clean, i, true, 'letter');
        return a.count === b.count && Array.from({ length: a.count }, (_, j) => j).every((j) => a.draw(j).toDataURL() === b.draw(j).toDataURL()); })
        && map.levels[0].objects[0].props.trapDC === 12;
    }));
    await fixture();

    // Read the actual ink inside each grid square, independent of the layout's object list.
    const footprints = await page.evaluate(() => {
      const { IO, Model: M } = Gridwalk, map = M.makeMap({ width: 30, height: 6 });
      const l = map.levels[0];
      const objects = [M.makeObject('stairs_up', 2, 1), M.makeObject('stairs_down', 6, 1, 90), M.makeObject('round_table', 14, 2)];
      l.objects.push(...objects);
      const sheets = IO.matPages(map, 0, false, 'letter');
      const ink = [], legends = [];
      for (let i = 0; i < sheets.count; i++) {
        const text = [], proto = CanvasRenderingContext2D.prototype, original = proto.fillText;
        let origin, cv;
        try {
          proto.fillText = function(value, ...args) {
            text.push(String(value));
            if (!origin && this.textAlign === 'center') origin = this.getTransform();
            return original.call(this, value, ...args);
          };
          cv = sheets.draw(i);
        } finally { proto.fillText = original; }
        const s = sheets.layout.sections[i], cell = sheets.layout.cell;
        const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        // Leave the grid lines out. Empty fixture squares are pure white.
        for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
          let dark = 0;
          for (let dy = 8; dy < cell - 8; dy += 2) for (let dx = 8; dx < cell - 8; dx += 2) {
            const px = origin.e + x * cell + dx, py = origin.f + y * cell + dy;
            if (data[4 * (py * cv.width + px)] < 215) dark++;
          }
          if (dark) ink.push(IO.colName(x + s.x) + (y + s.y + 1));
        }
        legends.push(text.includes('Round table'));
        cv.width = 0;
      }
      return { ink: ink.sort(), legends };
    });
    check('eight occupied squares print across both sheets, including turned stairs and both halves of the table',
      footprints.ink.join() === ['C2','C3','G2','H2','O3','O4','P3','P4'].sort().join()
      && footprints.legends.length === 2 && footprints.legends.every(Boolean), footprints);

    await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({width: 1, height: 1})));
    await open();
    check('a single square has singular mat dimensions', await page.locator('.mat-level small').innerText() === '1 column (A) by 1 row · 1\u00a0page');
    const subtitle = await page.evaluate(() => {
      const proto = CanvasRenderingContext2D.prototype, original = proto.fillText, lines = [];
      try {
        proto.fillText = function(v, ...args) { lines.push(String(v)); return original.call(this, v, ...args); };
        Gridwalk.IO.matPages(Gridwalk.Editor.state.map, 0, false, 'letter').draw(0).width = 0;
      } finally { proto.fillText = original; }
      return lines;
    });
    check('single-square sheet says Column A and Row 1 without a section number', subtitle.includes('Column A   ·   Row 1') && !subtitle.some(s => s.includes('Section')));
    await page.keyboard.press('Escape'); await fixture();

    const catalog = await page.evaluate(() => {
      const { IO, Model: M } = Gridwalk, map = M.makeMap({ name: 'Vocabulary', width: 20, height: 20 }), L = map.levels[0];
      const expected = [], excluded = [];
      M.CATALOG.forEach((e, i) => {
        const x = i % 20, y = Math.floor(i / 20);
        if (e.edge) { L.edges.push({ x, y, side: 'n', ...e.edge }); expected.push(e.typeId === 'door_locked' ? 'Locked wood door' : e.typeId === 'door_gate' ? 'Wooden gate' : e.name); }
        else { L.objects.push(M.makeObject(e.typeId, x, y)); (e.creature ? excluded : expected).push(e.name); }
      });
      M.TERRAINS.forEach((t, i) => { L.cells[Math.floor(i / 20)][i % 20] = M.makeCell(t.terrainId); });
      const set = IO.matPages(map, 0, false, 'letter'), printed = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      try {
        CanvasRenderingContext2D.prototype.fillText = function(t, ...args) { printed.push(String(t)); return orig.call(this, t, ...args); };
        for (let i = 0; i < set.count; i++) set.draw(i).width = 0;
      } finally { CanvasRenderingContext2D.prototype.fillText = orig; }
      return { missing: expected.filter(n => !printed.includes(n)), creatureLeaks: excluded.filter(n => printed.includes(n)),
        floors: M.TERRAINS.filter(t => !printed.some(s => s.split(', ').includes(t.name))).map(t => t.name), count: set.count };
    });
    check('every floor, object and edge stamp gets a printed key entry, creatures excluded', !catalog.missing.length && !catalog.floors.length && !catalog.creatureLeaks.length, catalog);

    // Open floor edges (#63): where nobody drew anything the key says Drop and the grid shows a thin line with ticks, also where the Player copy leaves out a secret door.
    const drops = await page.evaluate(() => {
      const { IO, Model: M } = Gridwalk, map = M.makeMap({ name: 'Cliff post', width: 10, height: 8 }), L = map.levels[0];
      for (let y = 1; y <= 6; y++) for (let x = 1; x <= 8; x++) if (!(x > 5 && y > 4)) L.cells[y][x] = M.makeCell('stone');   // a notch, so there is an inside corner
      for (let x = 1; x <= 8; x++) M.setEdge(L, x, 1, 'n', { type: 'wall' });   // the north side has walls, the others have nothing drawn
      M.setEdge(L, 4, 7, 'n', { type: 'secret' });
      const read = (player) => {
        const pages = IO.matPages(map, 0, player, 'letter'), cell = pages.layout.cell, words = [], proto = CanvasRenderingContext2D.prototype, original = proto.fillText;
        let origin, cv;
        try {
          proto.fillText = function (value, ...args) { words.push(String(value)); if (!origin && this.textAlign === 'center') origin = this.getTransform(); return original.call(this, value, ...args); };
          cv = pages.draw(0);
        } finally { proto.fillText = original; }
        const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        /** The dark pixels within a quarter square of the line v, along the square in column x, without its corners: rows above the line and rows below it. */
        const ink = (x, v) => {
          let above = 0, below = 0; const line = origin.f + v * cell;
          for (let px = Math.round(origin.e + x * cell + 8); px < origin.e + (x + 1) * cell - 8; px++) for (let py = Math.round(line - cell / 4); py < line + cell / 4; py++)
            if (data[4 * (py * cv.width + px)] < 110) { if (py < line - 7) above++; else if (py > line + 7) below++; else above += 0.5, below += 0.5; }
          return { above, below, all: above + below };
        };
        /** The same for the upright line u, along the square in row y: columns left of the line and columns right of it. */
        const side = (u, y) => {
          let left = 0, right = 0; const line = origin.e + u * cell;
          for (let py = Math.round(origin.f + y * cell + 8); py < origin.f + (y + 1) * cell - 8; py++) for (let px = Math.round(line - cell / 4); px < line + cell / 4; px++)
            if (data[4 * (py * cv.width + px)] < 110) { if (px < line - 7) left++; else if (px > line + 7) right++; }
          return { left, right };
        };
        /** Whether there is a dark pixel at (x, y) in the grid, in pixels, or within two of it. */
        const dark = (x, y) => [-2, 0, 2].some((i) => [-2, 0, 2].some((j) => data[4 * ((Math.round(origin.f + y) + j) * cv.width + Math.round(origin.e + x) + i)] < 110));
        // The inside corner at column 6, row 5: nine pixels into the empty square from each of the two edges, on their nearest ticks.
        const corner = { upright: dark(6 * cell + 9, (5 + 1 / 6) * cell), level: dark((6 + 1 / 6) * cell, 5 * cell + 9) };
        return { corner, words: ['Drop', 'Wall', 'Secret door'].filter((w) => words.includes(w)), wall: ink(2, 1), drop: ink(2, 7), secret: ink(4, 7), west: side(1, 3), east: side(9, 3) };
      };
      const walls = read(false);
      L.lighting.openEdges = true;
      return { walls, dm: read(false), player: read(true) };
    });
    check('without the switch the sheet says Wall and no Drop, and both sides are drawn alike', drops.walls.words.join() === 'Wall,Secret door' && Math.abs(drops.walls.drop.all - drops.walls.wall.all) < drops.walls.wall.all * 0.1, drops.walls);
    check('with open edges the key says Drop beside Wall', drops.dm.words.join() === 'Drop,Wall,Secret door' && drops.player.words.join() === 'Drop,Wall', { dm: drops.dm.words, player: drops.player.words });
    check('a drop holds less ink than a wall, with ticks on the empty side only', drops.dm.drop.all < drops.dm.wall.all * 0.65 && drops.dm.drop.below > 20 && drops.dm.drop.above < drops.dm.drop.below, { wall: drops.dm.wall, drop: drops.dm.drop });
    check('the ticks of an upright drop point to the empty side, west and east', drops.dm.west.left > 20 && drops.dm.west.right === 0 && drops.dm.east.right > 20 && drops.dm.east.left === 0, { west: drops.dm.west, east: drops.dm.east });
    check('the ticks do not close a box at an inside corner', drops.dm.corner.level && !drops.dm.corner.upright, drops.dm.corner);
    check('the Player copy draws the left-out secret door as the drop beside it', drops.player.secret.all === drops.player.drop.all && drops.dm.secret.all > drops.dm.drop.all, { player: drops.player.secret, beside: drops.player.drop, dm: drops.dm.secret });

    // The key's own mark for Drop has ticks under its line, and on a map whose floor reaches the left edge the row numbers stand clear of the ticks there.
    const sheet = await page.evaluate(() => {
      const { IO, Model: M } = Gridwalk, map = M.makeMap({ name: 'Ledge', width: 6, height: 6 }), L = map.levels[0];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) L.cells[y][x] = M.makeCell('stone');
      const read = () => {
        const pages = IO.matPages(map, 0, false, 'letter'), cell = pages.layout.cell, proto = CanvasRenderingContext2D.prototype, original = proto.fillText;
        let origin, key, cv;
        try {
          proto.fillText = function (value, x, y, ...rest) { if (!origin && this.textAlign === 'center') origin = this.getTransform(); if (value === 'Drop') key = { x: x - 33, y: y - 9 }; return original.call(this, value, x, y, ...rest); };
          cv = pages.draw(0);
        } finally { proto.fillText = original; }
        const c = cv.getContext('2d'), dark = (x, y) => c.getImageData(Math.round(x), Math.round(y), 1, 1).data[0] < 110;
        /** The dark pixels between the ticks and the row numbers, beside the middle of each of the first six rows. */
        let between = 0;
        for (let row = 0; row < 6; row++) {
          const d = c.getImageData(Math.round(origin.e) - 36, Math.round(origin.f + (row + 0.5) * cell) - 12, 14, 24).data;
          for (let i = 0; i < d.length; i += 4) if (d[i] < 140) between++;
        }
        return { between, mark: key && { tick: dark(key.x, key.y + 5), beside: dark(key.x + 7, key.y + 5) } };
      };
      const walls = read();
      L.lighting.openEdges = true;
      return { walls, drops: read() };
    });
    check('the key draws Drop as a line with ticks', sheet.drops.mark && sheet.drops.mark.tick && !sheet.drops.mark.beside, sheet.drops);
    check('a row number stands clear of the ticks on the left edge, and where it stood without the switch', sheet.drops.between === 0 && sheet.walls.between > 0, sheet);

    const editorState = () => page.evaluate(() => {
      const { IO, Editor, History } = Gridwalk;
      return { json: IO.toJSON(Editor.state.map), ...History.sizes(), dirty: IO.isDirty() };
    });
    // Leave real entries on both stacks, so clearing either stack would fail the comparison.
    await page.evaluate(() => {
      const { Editor } = Gridwalk;
      Editor.setProp(null, 'name', 'Hidden Vault draft'); Editor.setProp(null, 'name', 'Hidden Vault alternate'); Editor.undo();
    });
    const beforeOutput = await editorState();
    check('history fixture has both undo and redo steps', beforeOutput.undo > 0 && beforeOutput.redo > 0);

    for (const paper of ['letter', 'a4']) {
      const dims = paper === 'letter' ? [2550, 3300] : [2480, 3508];
      await open(); await page.selectOption('#mat-paper', paper);
      const before = await page.evaluate(() => prints);
      await page.click('#mat-print'); await page.waitForFunction(n => prints === n + 1, before);
      check(paper + ' Print called once and closed the dialog', await page.isHidden('#modalRoot'));
      await page.emulateMedia({ media: 'print' });
      const print = await page.evaluate(() => ({ app: getComputedStyle(document.querySelector('#app')).display,
        pages: [...document.querySelectorAll('#printRoot img')].map(i => [i.naturalWidth, i.naturalHeight, i.getBoundingClientRect().width, i.getBoundingClientRect().height]) }));
      check(paper + ' hides the app and shows both sheets in physical inches', print.app === 'none' && print.pages.length === 2
        && print.pages.every(([w,h,cw,ch]) => w === dims[0] && h === dims[1] && Math.abs(cw-w*96/300)<1 && Math.abs(ch-h*96/300)<1), print.pages);
      const images = await page.evaluate(async () => Promise.all([...document.querySelectorAll('#printRoot img')].map(async img => {
        const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const w = cv.width, h = cv.height, m = 90;
        const clear = [[0,0,w,m],[0,h-m,w,m],[0,m,m,h-2*m],[w-m,m,m,h-2*m]].every(rect => g.getImageData(...rect).data.every(v => v === 255));
        return { clear, url: cv.toDataURL() };
      })));
      images.forEach(({url}, i) => fs.writeFileSync(out + 'x-mat-' + paper + '-' + (i+1) + '.png', Buffer.from(url.split(',')[1], 'base64')));
      check(paper + ' has white outer margins on all four sides including the footer', images.every(img => img.clear));
      if (E2E.isChromium) {
        const pdf = await page.pdf({ path: out + 'x-mat-' + paper + '.pdf', preferCSSPageSize: true, printBackground: true });
        check(paper + ' PDF has one page per printed sheet', (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length === print.pages.length);
      }
      await page.emulateMedia({ media: 'screen' });
    }

    // The stubbed print never fires afterprint, as with a cancelled print. Opening the dialog must clear the held sheets, so Ctrl+P shows the editor.
    // page.pdf() can fire afterprint itself, so hold a fresh print and send no event.
    await open(); { const n = await page.evaluate(() => prints); await page.click('#mat-print'); await page.waitForFunction(k => prints === k + 1, n); }
    check('a held mat print leaves sheets behind before the dialog reopens', await page.evaluate(() => document.querySelector('#printRoot').childElementCount > 0 && document.body.classList.contains('printing-sheets')));
    await open();
    await page.emulateMedia({ media: 'print' });
    const editorPrint = await page.evaluate(() => ({ editor: getComputedStyle(document.querySelector('#app')).display,
      canvasWidth: document.querySelector('#cv').getBoundingClientRect().width, printing: document.body.classList.contains('printing-sheets'),
      sheets: document.querySelector('#printRoot').childElementCount, paperRule: !!document.querySelector('#printPage') }));
    check('opening the mat dialog clears held sheets, so browser Print shows the editor', editorPrint.editor !== 'none' && editorPrint.canvasWidth > 0
      && !editorPrint.printing && editorPrint.sheets === 0 && !editorPrint.paperRule, editorPrint);
    if (E2E.isChromium) {
      const pdf = await page.pdf();
      check('the editor PDF after a mat print contains the map image (' + pdf.length + ' bytes)', pdf.length > 757 && /\/Subtype\s*\/Image\b/.test(pdf.toString('latin1')));
    }
    await page.emulateMedia({ media: 'screen' });
    await page.keyboard.press('Escape'); await page.waitForSelector('#modalRoot', { state: 'hidden' });
    const downloads = [], before = await page.evaluate(() => prints);
    page.on('download', dl => downloads.push(dl));
    async function waitFiles(count) {
      for (let trial = 0; downloads.length < count && trial < 600; trial++) await page.waitForTimeout(100);
      return downloads.map(d => d.suggestedFilename());
    }
    await open(); await page.click('#mat-png');
    check('DM PNGs use the map name and consecutive page numbers', (await waitFiles(2)).join() === 'hidden-vault-draft-mat-1.png,hidden-vault-draft-mat-2.png');
    await page.waitForSelector('#modalRoot', {state:'hidden'});
    const dmDownloads = downloads.splice(0); await open(); await page.check('#mat-player'); await page.click('#mat-png');
    check('Player PNGs use only level and section numbers', (await waitFiles(2)).join() === 'handout-mat-level-1-1.png,handout-mat-level-2-1.png');
    await page.waitForSelector('#modalRoot', {state:'hidden'});
    const dpiBad = [];
    const savedPngs = dmDownloads.concat(downloads);
    for (const dl of savedPngs) {
      const b = fs.readFileSync(await dl.path());
      const ok = b.toString('ascii', 12, 16) === 'IHDR' && b.readUInt32BE(8) === 13 && b.toString('ascii', 37, 41) === 'pHYs' && b.readUInt32BE(33) === 9
        && b.readUInt32BE(41) === 11811 && b.readUInt32BE(45) === 11811 && b[49] === 1 && b.readUInt32BE(50) === require('node:zlib').crc32(b.subarray(37, 50));
      if (!ok) dpiBad.push(dl.suggestedFilename());
    }
    check('mat PNGs, DM and Player copies, record 300 dpi directly after IHDR, with a valid CRC (' + savedPngs.length + ' files)', savedPngs.length === 4 && !dpiBad.length, dpiBad);
    check('print and both saves preserve map JSON, undo, redo and dirty flag',
      JSON.stringify(await editorState()) === JSON.stringify(beforeOutput));

    // Compare actual numbered PNG downloads, including a square on the last page.
    await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({width:60, height:60})));
    async function packet(editDuringSave) {
      downloads.length = 0; await open();
      if (editDuringSave) {
        // Change a square BEFORE pressing Save too. Both packets must contain this edit.
        await page.evaluate(() => {
          window.paintMatTest(0,0,'stone');
          const io = Gridwalk.IO, original = io.savePages;
          io.savePages = async (...args) => {
            if (args[2] === 4) {
              io.savePages = original;
              await new Promise(resolve => { window.releaseMatBatch = resolve; });
            }
            return original(...args);
          };
        });
      }
      const count = Number((await page.locator('#mat-total').innerText()).match(/^\d+/)[0]);
      await page.click('#mat-png');
      let afterEdit;
      if (editDuringSave) {
        await page.waitForFunction(() => window.releaseMatBatch && /^Drawing page 6 of /.test(document.querySelector('#mat-total')?.textContent));
        check('save reports progress with every control disabled', await page.locator('.mat-dialog :is(button,input,select):enabled').count() === 0);
        await page.screenshot({path:out + 'x-mat-drawing.png'});
        await page.keyboard.press('Escape'); await page.locator('#modalRoot').click({position:{x:1,y:1}});
        await page.evaluate(() => {
          document.querySelector('#mat-png').dispatchEvent(new Event('click'));
          window.paintMatTest(59,59,'sand');
        });
        check('Escape and the backdrop leave the active packet open', await page.locator('.mat-dialog[data-drawing]').isVisible());
        afterEdit = await editorState();
        await page.evaluate(() => window.releaseMatBatch());
      }
      const names = await waitFiles(count);
      await page.waitForSelector('#modalRoot', {state:'hidden'});
      check('the packet finishes once with all numbered pages', count > 6 && names.length === count && new Set(names).size === count);
      if (editDuringSave) check('only the intentional paint changes the map or history', JSON.stringify(afterEdit) === JSON.stringify(await editorState()));
      return Promise.all(downloads.map(async d => [d.suggestedFilename(), createHash('sha256').update(fs.readFileSync(await d.path())).digest('hex')]));
    }
    await page.evaluate(() => {
      window.paintMatTest = (x,y,id) => {
        const { Editor, Model, History } = Gridwalk, l = Editor.level();
        History.exec(Editor.state.map, {t:'cell', L:l.id, x,y, a:l.cells[y][x], b:Model.makeCell(id)});
        Editor.changed();
      };
      window.paintMatTest(0,0,'stone');
      Gridwalk.IO.markClean();
    });
    const controlStart = await editorState(), cleanPacket = await packet(false);
    check('a multi-batch save leaves JSON, history and dirty flag alone', JSON.stringify(controlStart) === JSON.stringify(await editorState()));
    await page.evaluate(() => Gridwalk.Editor.undo());
    const editedPacket = await packet(true);
    check('painting during a save leaves every downloaded page byte-identical to the control', JSON.stringify(cleanPacket) === JSON.stringify(editedPacket));

    const large = await page.evaluate(() => {
      const { Generators, IO, Editor } = Gridwalk, map = Generators.newMap('town','crossroads',{width:120,height:120,levels:1});
      Editor.setMap(map);
      const set = IO.matPages(map, 0, false, 'letter'), { sections, cell, pages } = set.layout;
      const proto = CanvasRenderingContext2D.prototype, original = proto.fillText;
      let labels = [], correct = true;
      try {
        proto.fillText = function(t,...args) { labels.push(String(t)); return original.call(this,t,...args); };
        for (let i=0; i<set.count; i++) {
          labels = []; set.draw(i).width = 0;
          const s = sections[pages[i].section];
          correct &&= labels.some(t => t.includes('Columns '+IO.colName(s.x)+'–'+IO.colName(s.x+s.w-1)) && t.includes('Rows '+(s.y+1)+'–'+(s.y+s.h)));
          if (pages[i].grid) correct &&= Array.from({length:s.w},(_,j)=>IO.colName(s.x+j)).every(k=>labels.includes(k))
            && Array.from({length:s.h},(_,j)=>String(s.y+j+1)).every(k=>labels.includes(k));
        }
      } finally { proto.fillText = original; }
      return {count:set.count, correct, cell, area:sections.reduce((a,s)=>a+s.w*s.h,0)};
    });
    check('120-square map covers every square at full coordinates on its promised sheets', large.count > 1 && large.area === 14400 && large.cell >= 90 && large.correct, large);
    // Use the actual download route above the cap. Track live canvases at the save helper boundary as well as file numbers.
    await page.evaluate(() => {
      const io = Gridwalk.IO, save = io.savePages; window.batches = [];
      io.savePages = async (...args) => { batches.push(args[0].length); return save(...args); };
    });
    await open();
    check('over 24 pages disables Print and explains how to print PNGs', large.count > 24 && await page.isDisabled('#mat-print')
      && !await page.isDisabled('#mat-png') && (await page.locator('#mat-total').innerText()).includes('another program'));
    downloads.length = 0; await page.check('#mat-player');
    const want = Number((await page.locator('#mat-total').innerText()).match(/^\d+/)[0]);
    await page.click('#mat-png');
    const names = await waitFiles(want), batches = await page.evaluate(() => window.batches);
    check('every large-packet PNG downloads in batches of at most three', want > 24 && names.length === want
      && names.every((n,i) => n === 'handout-mat-level-1-'+(i+1)+'.png') && Math.max(...batches) <= 3, {want,received:names.length,batches, missing:Array.from({length:want},(_,i)=>i+1).filter(i=>!names.includes('handout-mat-level-1-'+i+'.png'))});
    check('PNG output never calls print', await page.evaluate(() => prints) === before);
    // A busy page (15 ms of work every frame) must not slow a save. Chromium's idle-time toBlob took up to 6.7 s a sheet here;
    // WebKit encodes a sheet in about 0.8 s either way on a 2-core runner, so the limit is 3 s a sheet.
    const busySave = await page.evaluate(async () => {
      const { IO, Editor } = Gridwalk, set = IO.matPages(Editor.state.map, 0, true, 'letter'), n = Math.min(9, set.count);
      let busy = true; const spin = () => { if (!busy) return; const t = performance.now(); while (performance.now() - t < 15) { /* a busy frame */ } requestAnimationFrame(spin); };
      requestAnimationFrame(spin);
      const pages = Array.from({ length: n }, (_, i) => set.draw(i)), t0 = performance.now();
      try { await IO.savePages(pages, 'busy-check'); } finally { busy = false; for (const cv of pages) cv.width = 0; }
      return { n, ms: Math.round(performance.now() - t0) };
    });
    check('saving sheets on a busy page takes under three seconds a sheet', busySave.n > 0 && busySave.ms < busySave.n * 3000, busySave);
    check('every printed and saved sheet is encoded directly, never through canvas.toBlob', await page.evaluate(() => window.sheetToBlob) === 0, await page.evaluate(() => window.sheetToBlob));

    // A hatch under a rug: the Player copy says and draws nothing of it. It leads to another level, so it would also bring a note and a badge.
    const covered = await page.evaluate(() => {
      const { IO, Model: M } = Gridwalk, map = M.makeMap({ name: 'Rug Room', width: 12, height: 10 }), L = map.levels[0];
      map.levels.push(M.makeLevel({ name: 'Cellar', width: 12, height: 10, elevation: -1 }));
      for (let y = 1; y <= 7; y++) for (let x = 1; x <= 9; x++) L.cells[y][x] = M.makeCell('stone');
      const hatch = M.makeObject('hatch', 3, 3); hatch.props.linkedLevelId = map.levels[1].id;
      const table = M.makeObject('table', 6, 2); table.w = 2; table.h = 2; // made larger, with crates on half of it
      L.objects.push(hatch, M.makeObject('rug', 2, 2), table, M.makeObject('crate', 6, 2), M.makeObject('crate', 6, 3));
      L.objects.push(M.makeObject('chest', 8, 5), M.makeObject('torch', 8, 5));
      const without = { ...map, levels: [{ ...L, objects: L.objects.filter(o => o !== hatch) }, map.levels[1]] };
      const sheet = (m, player) => {
        const set = IO.matPages(m, 0, player, 'letter'), s = set.layout.sections[0];
        return { count: set.count, key: s.legend.map(r => r.name), notes: s.notes.map(n => n.name), badges: s.badges.size,
          occupants: [...s.occupants.values()].map(p => p.x + ',' + p.y + ' ' + p.keys.map(k => k.name).join('+')), footprints: s.footprints.length,
          pages: [...Array(set.count).keys()].map(i => set.draw(i).toDataURL()).join() };
      };
      const player = sheet(map, true), bare = sheet(without, true), dm = sheet(map, false);
      const png = player.pages.split(',')[1];
      const same = player.pages === bare.pages; delete player.pages; delete bare.pages; delete dm.pages;
      return { player, bare, dm, same, png };
    });
    fs.writeFileSync(out + 'x-mat-rug-over-hatch.png', Buffer.from(covered.png, 'base64'));
    check('a Player copy does not name a hatch that lies under a rug, and keeps no note, badge or mark of it',
      !covered.player.key.includes('Hatch') && JSON.stringify(covered.player) === JSON.stringify(covered.bare), covered.player);
    check('its pages are drawn as for the same level without the hatch', covered.same);
    check('a Player copy still names a table that was made larger and has crates on half of it', covered.player.key.includes('Table'), covered.player.key);
    check('a Player copy still names a chest under a torch, which shows round it', covered.player.key.includes('Chest') && covered.player.key.includes('Torch'), covered.player.key);
    await page.click('#btnFile'); await page.click('#btnMatSheet');
    const hint = await page.locator('.mat-dialog .hint').first().textContent();
    check('the Mat sheet window says that hidden pieces stay off a Player copy', /pieces that lie hidden under others/.test(hint), hint);
    await page.keyboard.press('Escape');
    check('the DM copy of that level names the hatch, with its note', covered.dm.key.includes('Hatch') && covered.dm.notes.some(n => n.includes('Hatch')), covered.dm);

    if (E2E.isChromium) for (const size of [60, 200]) {
      const measure = () => page.evaluate(size => {
        const { IO, Model: M } = Gridwalk, map = M.makeMap({ name: 'Timing', width:size, height:size }), level = map.levels[0];
        for (let y=0;y<size;y++) for (let x=0;x<size;x++) level.cells[y][x] = M.makeCell((x+y)%13 ? 'stone' : 'rubble');
        for (let y=3;y<size;y+=8) for (let x=3;x<size;x+=8) level.objects.push(M.makeObject('chest',x,y));
        const start = performance.now(), set = IO.matPages(map,0,false,'letter');
        for (let i=0;i<set.count;i++) {
          const cv=set.draw(i); cv.getContext('2d').getImageData(0,0,1,1); cv.width=0;
        }
        return { pages:set.count, ms:performance.now()-start };
      },size);
      const limit = size === 60 ? 1000 : 5000, first = await measure();
      console.log('TIMING', size+' × '+size, first);
      let time = first.ms;
      if (time >= limit && time < limit * 1.05) { const retry = await measure(); console.log('TIMING retry',retry); time = retry.ms; }
      check(size+' × '+size+' draws within '+limit+' ms', time < limit);
    }
    // A link that arrives while a mat sheet is being drawn: its question waits for the drawing to end and the window to close. The print is held by a
    // stand-in that the check ends, well or not.
    const seedLink = (seed) => '#v=3&s=crypt&seed=' + seed + '&w=28&h=24&l=2&d=busy&z=many';
    const asked = (words) => page.waitForFunction((w) => !document.getElementById('modalRoot').hidden && document.getElementById('modalRoot').innerText.includes(w), words, { timeout: 8000 }).then(() => true, () => false);
    const holdDrawing = async () => {
      await page.evaluate(() => {
        window.printed = 0;
        window.realPrint = window.realPrint || Gridwalk.IO.printPages;
        Gridwalk.IO.printPages = () => new Promise((done, fail) => { window.endPrint = (ok) => { window.printed++; if (ok) done(); else fail(new Error('the printer said no')); }; });
      });
      await open(); await page.click('#mat-print');
      await page.waitForFunction(() => !!window.endPrint && !!document.querySelector('.mat-dialog[data-drawing]'));
    };
    const arrive = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForFunction(() => location.hash === ''); };
    const end = (ok) => page.evaluate((ok) => { const go = window.endPrint; window.endPrint = null; go(ok); }, ok);
    const openIt = async () => {
      await page.click('#modalRoot .foot button:has-text("Open")', { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(300);
      return page.evaluate(() => Gridwalk.Editor.state.map.seed);
    };
    const closeAll = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden); };
    for (const ok of [true, false]) {
      await closeAll(); await fixture();
      await holdDrawing();
      await arrive(seedLink('first-' + ok)); await arrive('#map=1.damaged'); await arrive(seedLink('last-' + ok));
      const told = await page.waitForFunction(() => /Could not open that link/.test([...document.querySelectorAll('.toast')].map((e) => e.innerText).join()), null, { timeout: 5000 }).then(() => true, () => false);
      const during = await page.evaluate(() => ({ mat: !!document.querySelector('.mat-dialog[data-drawing]'), windows: document.querySelectorAll('#modalRoot .modal').length, total: document.getElementById('mat-total').textContent }));
      const how = ok ? 'ends' : 'fails';
      check('a link during a drawing that ' + how + ': the drawing is not disturbed, and a damaged link says so at once', told && during.mat && during.windows === 1 && /^Drawing page/.test(during.total), { told, during });
      await end(ok);
      check('a drawing that ' + how + ' is followed by the question about the link', await asked('Open the shared map?'), await page.evaluate(() => document.getElementById('modalRoot').innerText.slice(0, 200)));
      const seed = await openIt();
      check('after a drawing that ' + how + ', the last of the links is the one that opens', seed === 'last-' + ok && await page.evaluate(() => window.printed) === 1, seed);
    }
    // The other question, for a map the browser cannot keep.
    await closeAll(); await fixture();
    await page.evaluate(() => {
      window.realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      Gridwalk.Editor.updateCell(1, 1, (c) => { c.note = 'not kept'; });
    });
    await page.waitForFunction(() => Gridwalk.IO.autosaveFailing(), null, { timeout: 10000 });
    await holdDrawing(); await arrive(seedLink('unkept')); await end(true);
    check('a link for a map the browser cannot keep is asked about after the drawing too', await asked('Go on without keeping your\u00a0map?') && await openIt() === 'unkept');
    await page.evaluate(() => { Storage.prototype.setItem = window.realSet; Gridwalk.IO.printPages = window.realPrint; });

    check('no browser errors', !errors.length, errors);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); failures++; }).finally(() => { if (failures) process.exitCode = 1; });
