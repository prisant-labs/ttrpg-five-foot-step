// Browser check of creature handouts (#175): what a Player copy, its printed pages and the paper standees show for a creature the DM named,
// the one "Creatures you named" choice the three dialogs share, the neutral file names, whole rings and labels on the outer squares of an exported
// picture, and the dragon standee's fold line. Every word drawn on a canvas and every saved file name is searched for the private digits.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures to e2e/out/, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const fs = require('fs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

/** Anything the DM wrote, or the map or level name. No word or file name that goes to the players may hold one. */
const SECRET = /4729|4730|8313|5561|6612|9044|Vault|Hidden|Ambush|cellar|combination|Safe|Hoard|Lurker|lurker/i;
/** The words a creature puts on a picture: the number on its badge, and its label. */
const creatureWords = (words) => [...new Set(words.filter((w) => /^\d+$|^(Goblin|Ogre)( \d+)?$/.test(w)))].sort().join(',');

(async () => {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true });
    // every piece of text drawn on a canvas, with the box it covers there, except on the editor's own map, which draws the DM's labels and may repaint at any moment
    await ctx.addInitScript(() => {
      window.__drawn = [];
      for (const method of ['fillText', 'strokeText']) {
        const real = CanvasRenderingContext2D.prototype[method];
        CanvasRenderingContext2D.prototype[method] = function (text, x, y, max) {
          if (this.canvas.id === 'cv') return max === undefined ? real.call(this, text, x, y) : real.call(this, text, x, y, max);
          const t = String(text), m = this.getTransform(), w = this.measureText(t).width, size = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 10])[1]);
          const left = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x;
          window.__drawn.push({ t, W: this.canvas.width, x0: left * m.a + m.e, x1: (left + w) * m.a + m.e, y0: (y - size / 2) * m.d + m.f, y1: (y + size / 2) * m.d + m.f, H: this.canvas.height });
          return max === undefined ? real.call(this, text, x, y) : real.call(this, text, x, y, max);
        };
      }
    });
    const page = await ctx.newPage(), errors = [], downloads = [];
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m)) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('download', (d) => downloads.push(d));
    await E2E.openEditor(page); await page.click('#new-create'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const G = (fn, a) => page.evaluate(fn, a);
    const forget = () => G(() => { window.__drawn = []; });
    const words = () => G(() => window.__drawn.map((d) => d.t));
    const closeDialog = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden); };

    /** A goblin with an automatic label, four creatures the DM named (one on the bottom row), a named chest and a type from a newer save. */
    const fixture = () => G(() => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Hidden Vault 8313', width: 14, height: 9 }), L = map.levels[0]; L.name = 'Ambush cellar';
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = M.makeCell('stone');
      const put = (type, x, y, label) => { const o = M.makeObject('chest', x, y); o.typeId = type; const e = M.CATALOG_BY_ID[type]; if (e) { o.w = e.footprint[0]; o.h = e.footprint[1]; } o.props.label = label; L.objects.push(o); };
      put('goblin', 1, 1, 'Goblin 3'); put('goblin', 3, 1, 'Vault combination 4729'); put('goblin', 5, 1, 'Goblin 0'); put('goblin', 7, 1, 'Vault 07');
      put('ogre', 9, 7, 'Safe code 5561'); put('chest', 1, 4, 'Hoard 6612'); put('lurker_from_a_newer_save', 4, 4, 'Lurker 9044');
      Editor.setMap(map);
    });
    await fixture();

    /* ---- the three ways out, each through its own dialog. named: the choice to make, or undefined to leave the control as it stands ---- */
    const exportPicture = async (named, player = true) => {
      await page.click('#btnFile'); await page.click('#btnExportPlayer'); await page.waitForSelector('#exp-named');
      if (player) { await page.check('#exp-creatures'); if (named) await page.selectOption('#exp-named', named); } else await page.uncheck('#exp-player');
      const shown = await page.inputValue('#exp-named');
      await forget();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .btn.primary')]);
      const bytes = fs.readFileSync(await dl.path());
      return { shown, words: await words(), names: [dl.suggestedFilename()], bytes };
    };
    const savedFiles = async (button) => {
      downloads.length = 0; await forget(); await page.click(button);
      await page.waitForFunction(() => document.getElementById('modalRoot').hidden); await page.waitForTimeout(250);
      for (const d of downloads) await d.path();
      return { words: await words(), names: downloads.map((d) => d.suggestedFilename()), files: await Promise.all(downloads.map(async (d) => fs.readFileSync(await d.path()))) };
    };
    const printPages = async (named) => {
      await page.click('#btnFile'); await page.click('#btnPrintMap'); await page.waitForSelector('#print-named');
      await page.check('#print-player'); await page.check('#print-creatures'); if (named) await page.selectOption('#print-named', named);
      const shown = await page.inputValue('#print-named');
      return { shown, ...(await savedFiles('#print-png')) };
    };
    const standees = async (named) => {
      await page.click('#btnFile'); await page.click('#btnStandees'); await page.waitForSelector('#sb-named');
      if (named) await page.selectOption('#sb-named', named);
      const shown = await page.inputValue('#sb-named');
      return { shown, ...(await savedFiles('#sb-png')) };
    };
    /** Keep the first saved file of a run under e2e/out, to look at. */
    const keep = (name, run) => fs.writeFileSync('e2e/out/' + name + '.png', run.bytes || run.files[0]);

    // ---- 1. The controls: off until there are creatures to name, "Show a number" first
    await page.click('#btnFile'); await page.click('#btnExportPlayer'); await page.waitForSelector('#exp-named');
    const off = () => G(() => document.getElementById('exp-named').disabled);
    const states = [await off()];
    await page.check('#exp-creatures'); states.push(await off());
    await page.uncheck('#exp-player'); states.push(await off());
    const control = await G(() => ({ label: document.querySelector('label[for="exp-named"]').firstChild.textContent, options: [...document.getElementById('exp-named').options].map((o) => o.text), value: document.getElementById('exp-named').value }));
    check('"Creatures you named" sits beside Creatures, starts at "Show a number", and is off until Player copy and Creatures are ticked', control.label === 'Creatures you named' && control.options.join() === 'Show a number,Show nothing' && control.value === 'number' && states.join() === 'true,false,true', { control, states });
    await closeDialog();

    // ---- 2. Both choices, on all three: no private digit, and the same numbers everywhere
    const before = await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
    const want = { number: { map: '1,2,3,4,Goblin 1,Goblin 2,Goblin 3,Goblin 4,Ogre 1', tabs: '1,2,3,4' }, nothing: { map: '3,Goblin 3', tabs: '3' } };
    for (const named of ['number', 'nothing']) {
      const runs = { picture: await exportPicture(named), pages: await printPages(named), standees: await standees(named) };
      for (const [what, run] of Object.entries(runs)) {
        const expected = what === 'standees' ? want[named].tabs : want[named].map;
        keep('x-handouts-' + what + '-' + named, run);
        check(what + ', show ' + named + ': the numbers and labels drawn are ' + expected, creatureWords(run.words) === expected, run.words);
        check(what + ', show ' + named + ': no word and no file name holds a private digit, a written label, the map name or the level name', run.words.length > 0 && run.names.length > 0 && !run.words.concat(run.names).some((w) => SECRET.test(w)), { names: run.names, words: run.words });
        check(what + ', show ' + named + ': the control shows the choice', run.shown === named, run.shown);
      }
      check('standee files have neutral numbered names (' + runs.standees.names.join() + ')', runs.standees.names.every((n, i) => n === 'creature-standees-' + (i + 1) + '.png'), runs.standees.names);
    }
    // creature by creature, the standee carries the number its map piece shows
    const pairs = await G(() => {
      const { IO, Model, Editor } = Gridwalk, L = Editor.level();
      return ['number', 'nothing'].map((named) => {
        const map = Model.playerView(L, { creatures: true, named }).objects.filter((o) => Model.CATALOG_BY_ID[o.typeId].creature)
          .map((o) => o.typeId + ':' + ((/(\d+)$/.exec(o.props.label) || [])[1] || ''));
        const tabs = IO.standeeItems(L, { goblin: 4, ogre: 1 }, named).map((i) => i.typeId + ':' + (i.number ?? ''));
        return { named, map: map.join(' '), tabs: tabs.join(' ') };
      });
    });
    check('standee and map agree creature by creature, also for "Goblin 0" and "Vault 07"', pairs.every((p) => p.map === p.tabs) && pairs[0].map === 'goblin:3 goblin:1 goblin:2 goblin:4 ogre:1', pairs);

    // with a number, nothing on the picture tells a named creature from the others: every label is a kind and a number
    const forms = await G(() => Gridwalk.Model.playerView(Gridwalk.Editor.level(), { creatures: true, named: 'number' }).objects.filter((o) => Gridwalk.Model.CATALOG_BY_ID[o.typeId].creature).map((o) => o.props.label));
    check('with Show a number, a named creature has the same form of label as the others', forms.length === 5 && forms.every((l) => /^(Goblin|Ogre) \d+$/.test(l)), forms);

    // ---- 2b. A private number does not come back through the next creature: a goblin placed by hand, named in its Label field, and a second one placed
    await G(() => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Lockers', width: 12, height: 9 }), L = map.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = M.makeCell('stone');
      Editor.setMap(map); Editor.pickCatalog('goblin');
    });
    const spot = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + (x + 0.5) * v.zoom, r.top + v.oy + (y + 0.5) * v.zoom]; }, [x, y]);
    await page.waitForTimeout(200);
    await page.mouse.click(...await spot(3, 3)); await page.waitForTimeout(100);
    await page.click('#quickTools button[data-tool="select"]'); await page.mouse.click(...await spot(3, 3)); await page.waitForSelector('#prop-label');
    await page.fill('#prop-label', 'Locker 41'); await page.press('#prop-label', 'Tab');
    await G(() => { document.activeElement.blur(); Gridwalk.Editor.pickCatalog('goblin'); });
    await page.mouse.click(...await spot(7, 3)); await page.waitForTimeout(100);
    const own = await G(() => Gridwalk.Editor.level().objects.map((o) => o.props.label));
    check('after a goblin named "Locker 41", which players see as Goblin 1, the next goblin placed is Goblin 2', own.join() === 'Locker 41,Goblin 2', own);
    const locker = await exportPicture('number');
    keep('x-handouts-locker', locker);
    check('and the players see no 41 and no 42', !locker.words.some((w) => /4[12]/.test(w)) && creatureWords(locker.words) === '1,2,Goblin 1,Goblin 2', locker.words);
    await exportPicture('nothing'); await fixture(); // back to the choice and the map the next part starts from

    // ---- 3. One setting, kept in the browser, never in the map
    const kept = await G(() => localStorage.getItem('gridwalk.namedCreatures'));
    const again = { picture: (await exportPicture()).shown, pages: (await printPages()).shown, standees: (await standees()).shown };
    await E2E.reloadEditor(page); if (await G(() => !document.getElementById('modalRoot').hidden)) await closeDialog(); await fixture();
    again.afterReload = (await standees()).shown;
    check('a choice made in one dialog is the choice in all three, and after a reload', kept === '"nothing"' && Object.values(again).join() === 'nothing,nothing,nothing,nothing', { kept, again });
    check('the choice is not part of the map', !/namedCreatures|nothing/.test(await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))));

    // ---- 4. The DM's own copy is as it was
    await fixture();
    const dm = await exportPicture(undefined, false);
    for (const label of ['Goblin 3', 'Vault combination 4729', 'Goblin 0', 'Vault 07', 'Safe code 5561', 'Hoard 6612']) check('the DM copy still shows "' + label + '"', dm.words.includes(label), dm.words);
    check('exporting changed nothing in the map', (await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))).replace(/"id":"[^"]*"/g, '') === before.replace(/"id":"[^"]*"/g, ''));

    await page.click('#btnFile'); await page.click('#btnStandees'); await page.waitForSelector('#sb-named');
    check('the standee window says when to print them again', /Print these again if you add, remove or rename creatures\./.test((await page.locator('.modal').innerText()).replace(/\s+/g, ' ')));
    await closeDialog();

    // ---- 5. The dialogs read well: no line that ends in one word
    const runts = () => G(() => {
      const found = [];
      for (const el of document.querySelectorAll('#modalRoot .modal :is(h1, p, label)')) {
        const lines = new Map(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('select') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
        for (let tn = walk.nextNode(); tn; tn = walk.nextNode()) {
          for (const m of tn.textContent.matchAll(/\S+/g)) { // \S leaves out a no-break space, so two words held together count as two
            const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
            const rect = r.getClientRects()[0]; if (!rect) continue;
            const top = Math.round(rect.top); lines.set(top, (lines.get(top) || []).concat(m[0]));
          }
        }
        const tops = [...lines.keys()].sort((a, b) => a - b);
        if (tops.length > 1 && lines.get(tops[tops.length - 1]).length === 1) found.push(el.textContent);
      }
      return found;
    });
    for (const [name, item, ready] of [['export', '#btnExportPlayer', '#exp-named'], ['print', '#btnPrintMap', '#print-named'], ['standees', '#btnStandees', '#sb-named']]) {
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.click('#btnFile'); await page.click(item); await page.waitForSelector(ready); await page.waitForTimeout(150);
        const found = await runts();
        check(name + ' dialog at ' + width + ' px: no line ends in one word', found.length === 0, found);
        await page.screenshot({ path: 'e2e/out/x-handouts-dialog-' + name + '-' + width + '.png' });
        if (width === 390) { // fonts differ by system, so one width proves little
          const swept = [];
          for (let w = 330; w <= 760; w += 10) { await page.setViewportSize({ width: w, height: 800 }); for (const r of await runts()) if (!swept.includes(r)) swept.push(r); }
          check(name + ' dialog from 330 to 760 px: no line ends in one word', swept.length === 0, swept);
        }
        await closeDialog();
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    // ---- 6. Outer squares of an exported picture: rings whole, labels inside
    const room = (spec) => G((spec) => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Edges', width: 16, height: 12 }), L = map.levels[0];
      for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) L.cells[y][x] = M.makeCell('stone');
      for (const [id, x, y, label] of spec) { const o = M.makeObject(id, x, y); o.props.label = label; L.objects.push(o); }
      Editor.setMap(map);
    }, spec);
    const EDGES = [['ancient_red_dragon', 0, 0, 'Ancient red dragon 1'], ['ogre', 14, 0, 'Ogre 1'], ['ogre', 0, 10, 'Ogre 2'], ['ancient_red_dragon', 12, 8, 'Ancient red dragon 2'],
      ['ogre', 7, 10, 'Ogre 3'], ['goblin', 5, 11, 'Goblin 1'], ['goblin', 10, 11, 'Goblin 2'], ['goblin', 15, 5, 'Goblin 3'], ['goblin', 0, 5, 'Goblin 4'], ['goblin', 7, 0, 'Goblin 5']];
    await room(EDGES);
    for (const styleId of ['tactical', 'parchment', 'painted', 'print']) {
      const r = await G(async (styleId) => {
        const { Render2D, Editor } = Gridwalk, L = Editor.level();
        window.__drawn = [];
        const cv = Render2D.renderToCanvas(Editor.state.map, L, 70, { styleId, wholeTokens: true });
        const labels = window.__drawn.filter((d) => d.W === cv.width && /[a-z] \d+$/i.test(d.t));
        const cut = labels.filter((d) => d.x0 < -0.5 || d.y0 < -0.5 || d.x1 > cv.width + 0.5 || d.y1 > cv.height + 0.5);
        // the side colour of a foe's ring on the picture's outermost pixels means a ring runs off the picture
        let red = 0; const g = cv.getContext('2d'), W = cv.width, H = cv.height;
        for (const [x, y, w, h] of [[0, 0, W, 1], [0, H - 1, W, 1], [0, 0, 1, H], [W - 1, 0, 1, H]]) { const d = g.getImageData(x, y, w, h).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 130 && d[i] > 2.5 * d[i + 1] && d[i] > 2.5 * d[i + 2]) red++; }
        return { labels: new Set(labels.map((d) => d.t)).size, cut: cut.map((d) => d.t), red, url: cv.toDataURL('image/png') };
      }, styleId);
      fs.writeFileSync('e2e/out/x-handouts-edges-' + styleId + '.png', Buffer.from(r.url.split(',')[1], 'base64'));
      check(styleId + ': all ' + EDGES.length + ' labels on the outer squares are drawn inside the picture (' + r.labels + ')', r.labels === EDGES.length && r.cut.length === 0, { labels: r.labels, cut: r.cut });
      check(styleId + ': no creature ring runs off the picture', r.red === 0, r.red);
    }
    const exported = await exportPicture(undefined, false);
    const direct = await G(() => { const { Render2D, Editor } = Gridwalk; return Render2D.renderToCanvas(Editor.state.map, Editor.level(), 70, { styleId: Editor.state.styleId, showGrid: Editor.state.showGrid, showLight: Editor.state.showLight, labels: true, dpr: 70 / 40, wholeTokens: true }).toDataURL('image/png'); });
    check('Export PNG draws the picture that way', exported.bytes.equals(Buffer.from(direct.split(',')[1], 'base64')));
    await room([['goblin', 1, 1, 'Goblin 1'], ['ogre', 3, 3, 'Ogre 2'], ['ancient_red_dragon', 6, 4, 'Ancient red dragon 1'], ['chest', 12, 8, 'Hoard']]);
    const same = await G(() => ['tactical', 'parchment', 'painted', 'print'].filter((styleId) => {
      const { Render2D, Editor } = Gridwalk, draw = (wholeTokens) => Render2D.renderToCanvas(Editor.state.map, Editor.level(), 70, { styleId, wholeTokens }).toDataURL();
      return draw(true) !== draw(false);
    }));
    check('with nothing on the outer squares an exported picture is byte for byte what it was', same.length === 0, same);

    // ---- 7. The red dragon standees fold on a clean line. The claws of every dragon are left off; only on a red one can a pixel check tell a claw from the skin
    const fold = await G(() => {
      const { IO, Model, Raycaster } = Gridwalk;
      /** Near black pixels, which on a red dragon only a claw draws: a foot's own outline is a dark red. */
      const black = (g, x, y, w, h) => { const d = g.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.max(d[i], d[i + 1], d[i + 2]) < 50) n++; return n; };
      return Model.CATALOG.filter((e) => e.creature && /red_dragon/.test(e.typeId)).map((e) => {
        const item = [{ typeId: e.typeId, side: 'foe', number: 1 }], s = IO.standeeLayout(item, 'letter')[0][0], cv = IO.standeePages(item, 'letter')[0], g = cv.getContext('2d');
        const left = (s.x + (s.w - s.pw) / 2) * 300 + 6, wide = s.pw * 300 - 12, first = (s.y + 0.5) * 300, last = first + 2 * s.ph * 300;
        const sprite = Raycaster.spriteCanvas(e.typeId, 128).getContext('2d');
        return { id: e.typeId, atFold: black(g, left, first + 3, wide, 24) + black(g, left, last - 27, wide, 24), onSprite: black(sprite, 0, 118, 128, 10) };
      });
    });
    check('no black foot mark stands at the fold of the ' + fold.length + ' red dragon standees', fold.length === 4 && fold.every((d) => d.atFold === 0), fold);
    check('the first-person ancient red dragon keeps its claws', fold.find((d) => d.id === 'ancient_red_dragon').onSprite > 0, fold);

    check('no console errors', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' check(s) FAILED' : 'all handout checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
