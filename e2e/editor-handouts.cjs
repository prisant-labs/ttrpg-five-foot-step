// Browser check of creature handouts (#175): what a Player copy, its printed pages and the paper standees show for a creature the DM named,
// the one "Creatures you named" choice the three dialogs share, the neutral file names, whole rings and labels on the outer squares of an exported
// picture, and the dragon standee's fold line. Every word drawn on a canvas and every saved file name is searched for the private digits.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures to e2e/out/, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const { sweep } = require('./text-fit.cjs');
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
    for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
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
    const same = await G(() => ['tactical', 'parchment', 'painted', 'print', 'inkwash'].filter((styleId) => {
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

    /* ---- 8. TV mode (#39): a level on a screen that lies on the table, one square to one inch ----
       Nobody has held a card or a ruler to a real screen here. These checks say that the squares are as large as the outline asks for. */
    {
    const tvFrom = Date.now(), tv = () => G(() => { const b = document.getElementById('tvMode'); return b && { ...b.dataset, square: +b.dataset.square, x: +b.dataset.originX, y: +b.dataset.originY, card: !document.getElementById('tv-step').hidden, idle: b.classList.contains('idle'), full: document.fullscreenElement === b }; });
    const openTv = async () => { await page.click('#btnFile'); await page.click('#btnTvMode'); await page.waitForSelector('#tvMode'); };
    const frames = () => G(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const press = async (...ks) => { for (const k of ks) await page.keyboard.press(k); await frames(); };
    const tvClosed = () => page.waitForFunction(() => !document.getElementById('tvMode') && !document.fullscreenElement);
    /** Keeps the picture on the TV under a name, or compares two kept ones: how many pixels differ by more than 6 of 255. */
    const keep = (name) => G((name) => { const cv = document.getElementById('tv-map'); (window.__tv = window.__tv || {})[name] = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; }, name);
    const differ = (a, b) => G(([a, b]) => { const p = window.__tv[a], q = window.__tv[b]; if (p.length !== q.length) return -1; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 6 || Math.abs(p[i + 1] - q[i + 1]) > 6 || Math.abs(p[i + 2] - q[i + 2]) > 6) n++; return n; }, [a, b]);
    /** Two rooms with every kind of secret, small enough to be on the screen as a whole, or the same level with each secret taken out by hand: the hidden things gone, the secret door a wall, no word the DM wrote. */
    const secrets = (clean) => G((clean) => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: clean ? 'Map' : 'Hidden Vault 8313', width: 22, height: 14 }), L = map.levels[0]; L.name = clean ? 'One' : 'Ambush cellar';
      for (let y = 1; y < 13; y++) for (let x = 1; x < 21; x++) L.cells[y][x] = M.makeCell('stone', clean ? '' : x % 5 === 4 && y % 4 === 3 ? 'Safe behind the wall 5561' : '');
      const edge = (x, y, side, type) => M.setEdge(L, x, y, side, { x, y, side, type, state: null, variant: null });
      for (let y = 1; y < 13; y++) edge(11, y, 'w', y % 6 === 3 && !clean ? 'secret' : 'wall');
      if (!clean) edge(5, 1, 'n', 'secret'); // on the outline, where it would be the only drawn wall
      const put = (type, x, y, label) => { const o = M.makeObject(M.CATALOG_BY_ID[type] ? type : 'chest', x, y); o.typeId = type; o.props.label = label; L.objects.push(o); };
      if (!clean) M.CATALOG.filter((e) => e.dmOnly).forEach((e, i) => put(e.typeId, 1 + (i % 5) * 2, 2 + Math.floor(i / 5) * 2, 'Hidden ' + e.name));
      if (!clean) put('lurker_from_a_newer_save', 14, 11, 'Lurker 9044');
      put('chest', 3, 11, clean ? '' : 'Hoard 6612'); put('brazier', 16, 3, clean ? '' : 'Vault light');
      if (clean !== 'without creatures') { put('goblin', 6, 9, 'Goblin 1'); put('goblin', 13, 6, clean ? 'Goblin 2' : 'Vault combination 4729'); put('ogre', 17, 8, clean ? 'Ogre 1' : 'Ambush 4730'); }
      if (!clean) { Editor.setMap(map); Editor.addLevel(); Editor.setLevel(0); map.levels[1].name = 'Lower Vault'; } else Editor.setMap(map);
    }, clean);
    /** A picture with no secret looks the same as the clean one, and nothing on the screen or in TV mode's part of the page says a secret word. */
    const leaks = () => G(() => {
      const b = document.getElementById('tvMode'), under = [];
      for (let y = 2; y < innerHeight; y += 31) for (let x = 2; x < innerWidth; x += 31) if (!b.contains(document.elementFromPoint(x, y))) under.push(x + ',' + y);
      return { said: b.textContent + [...b.querySelectorAll('*'), b].flatMap((el) => [...el.attributes].map((a) => a.value)).join(' '), title: document.title, under };
    });
    await G(() => { localStorage.removeItem('gridwalk.tvScale'); localStorage.removeItem('gridwalk.namedCreatures'); });
    await secrets(false);

    // the card
    await G(() => { const { Editor } = Gridwalk; Editor.setTool('wall'); Editor.setOption('showGrid', true); Editor.setTool('select'); Editor.state.selection = { kind: 'object', ids: [Editor.level().objects.find((o) => o.typeId === 'chest').id] }; });
    await page.waitForTimeout(150);
    const stateOf = () => G(() => { const s = Gridwalk.Editor.state; return JSON.stringify([Gridwalk.IO.toJSON(s.map), s.view, s.selection, s.tool, s.levelIndex, s.showGrid, s.showLight, s.styleId, s.mode, document.getElementById('btnUndo').disabled]); });
    const before = await stateOf();
    await openTv();
    await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 1500 }).catch(() => {});
    const first = await tv();
    console.log('TV mode on ' + E2E.name + ': ' + (first.full ? 'the browser gave full screen' : 'the browser refused full screen'));
    check('the first visit asks for a bank card', first.card && !(await page.isVisible('#tv-why')), first);
    const size = () => G(() => { const r = document.getElementById('tv-card').getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }; });
    const c0 = await size();
    check('the outline has the shape of a bank card', Math.abs(c0.w / c0.h - 85.6 / 53.98) < 0.01, c0);
    await page.click('#tv-more'); await page.click('#tv-more'); await page.click('#tv-less'); const c1 = await size();
    check('+ and - change it by one pixel, and its left edge stays under the card', Math.abs(c1.w - c0.w - 1) < 0.1 && c1.x === c0.x, [c0, c1]);
    await press('-', 'Shift+ArrowLeft', 'ArrowDown', '='); const c2 = await size();
    check('so do the keys, and Shift takes ten', Math.abs(c2.w - c1.w + 11) < 0.1, [c1, c2]);
    await page.mouse.move(c2.x + c2.w - 8, 300); await page.mouse.down(); await page.mouse.move(c2.x + c2.w - 148, 300, { steps: 4 }); await page.mouse.up(); const c3 = await size();
    check('a drag changes it by as much as the pointer moves', Math.abs(c3.w - c2.w + 140) < 0.1, [c2, c3]);
    await press('Delete', 'r', 'b', 'Control+z', 'Control+v', 'g', 'PageDown', '?');
    check('no editor key does anything on the card step', (await tv()).card && (await stateOf()) === before && (await page.locator('.modal').count()) === 1);
    await page.screenshot({ path: 'e2e/out/x-tv-card.png' });
    await press('Enter'); await page.waitForFunction(() => document.getElementById('tvMode').dataset.square);

    // the map
    const kept = await G(() => JSON.parse(localStorage.getItem('gridwalk.tvScale'))), m0 = await tv();
    check('Enter keeps the size with the pixel ratio, in the browser', Math.abs(kept.card - c3.w) < 0.1 && kept.dpr === (await G(() => devicePixelRatio)), kept);
    check('one square is 25.4 / 85.6 of the card', Math.abs(m0.square - kept.card * kept.dpr * 25.4 / 85.6) < 0.001, m0);
    check('the four edges are marked at the start', await G(() => { const r = document.getElementById('tv-edges').getBoundingClientRect(), s = getComputedStyle(document.getElementById('tv-edges')); return r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight && [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].every((b) => b === '4px'); }));
    const l0 = await leaks();
    check('the page behind is covered, and TV mode names no secret', l0.under.length === 0 && !SECRET.test(l0.said) && !SECRET.test(l0.title), { under: l0.under.slice(0, 5), said: SECRET.exec(l0.said), title: l0.title });
    const edgesAt = Date.now();
    await forget(); await G(() => { const b = document.getElementById('tv-creatures'); b.click(); b.click(); }); await frames();
    check('no word at all is drawn while Creatures is off', !(await page.isChecked('#tv-creatures')) && (await words()).length === 0, await words());
    await keep('secret');
    // Each secret is on the screen: the same place in the DM's picture of the level, drawn here beside it, looks different. Without this the comparison below could miss one.
    const seen = await G(() => {
      const { Editor, Render2D, Model: M } = Gridwalk, s = Editor.state, L = Editor.level(), b = document.getElementById('tvMode').dataset, z = +b.square, ox = +b.originX, oy = +b.originY, cv = document.getElementById('tv-map');
      const dm = document.createElement('canvas'); dm.width = cv.width; dm.height = cv.height; const c = dm.getContext('2d');
      Render2D.drawTile(c, { map: s.map, level: L, pxPerCell: z, originX: ox, originY: oy, dpr: Math.min(devicePixelRatio, z / 24), styleId: s.styleId, showGrid: s.showGrid, showLight: s.showLight, overlay: {} }, { x: 0, y: 0, w: dm.width, h: dm.height }, false);
      const places = L.objects.filter((o) => !M.CATALOG_BY_ID[o.typeId] || M.CATALOG_BY_ID[o.typeId].dmOnly).map((o) => [o.typeId, o.x, o.y]);
      for (const e of L.edges) if (e.type === 'secret') places.push(['secret door ' + e.x + ',' + e.y, e.side === 'w' ? e.x - 0.5 : e.x, e.side === 'n' ? e.y - 0.5 : e.y]);
      L.cells.forEach((row, y) => row.forEach((q, x) => { if (q && q.note) places.push(['note ' + x + ',' + y, x, y]); }));
      const shows = ([, x, y]) => { const X = Math.round(ox + x * z), Y = Math.round(oy + y * z), n = Math.round(z); if (X < 0 || Y < 0 || X + n > cv.width || Y + n > cv.height) return false; const p = cv.getContext('2d').getImageData(X, Y, n, n).data, q = c.getImageData(X, Y, n, n).data; let d = 0; for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > 12) d++; return d > 30; };
      return { kinds: places.length, dmOnly: M.CATALOG.filter((e) => e.dmOnly).length, unseen: places.filter((q) => !shows(q)).map((q) => q[0]) };
    });
    check('every secret is on the screen, and the DM copy would show it there (' + seen.kinds + ' places)', seen.unseen.length === 0 && seen.kinds >= seen.dmOnly + 1 + 3 + 4, seen);
    await page.click('#tv-creatures'); await frames(); await keep('secret, creatures');
    const said = [...new Set(await words())];
    check('Creatures shows their kinds and numbers, also for those the DM named', creatureWords(said) === '1,2,Goblin 1,Goblin 2,Ogre 1' && !said.some((w) => SECRET.test(w)), said);

    // moving: the kept part of the picture and the new strips are the picture a whole draw gives
    const far = await tv(); await press('ArrowRight', 'ArrowRight', 'ArrowDown'); const m1 = await tv();
    check('the arrow keys move the map by a square, and the squares stay as large', Math.abs(far.x - m1.x - 2 * m0.square) <= 1 && Math.abs(far.y - m1.y - m0.square) <= 1 && m1.square === m0.square, [far, m1]);
    await page.mouse.move(700, 300); await page.mouse.down(); await page.mouse.move(767, 341, { steps: 5 }); await page.mouse.up(); await frames(); const m2 = await tv();
    check('a drag moves it with the pointer', Math.abs(m2.x - m1.x - 67 * kept.dpr) <= 1 && Math.abs(m2.y - m1.y - 41 * kept.dpr) <= 1, [m1, m2]);
    await keep('moved'); await G(() => { const b = document.getElementById('tv-creatures'); b.click(); b.click(); }); await frames(); await keep('whole');
    const seams = await differ('moved', 'whole');
    check('after moving, the picture is the one a whole draw gives, but for the scattered pixels of issue 127 (' + seams + ' of 1,024,000)', seams >= 0 && seams < 1000, seams); // a missing strip of one square is 40,000 or more
    await press(...Array(60).fill('ArrowLeft')); const end = await tv(), wide = await G(() => document.getElementById('tv-map').width);
    check('the map stops when its edge is in the middle of the screen', end.x === Math.round(wide / 2), end);
    const black = await G(() => [...document.getElementById('tv-map').getContext('2d').getImageData(20, 400, 1, 1).data].join());
    check('it is black around the level', black === '0,0,0,255', black);

    // the size of a square, read from the grid lines in the picture
    const lines = await G(() => {
      const cv = document.getElementById('tv-map'), y = Math.round(+document.getElementById('tvMode').dataset.originY + 1.5 * +document.getElementById('tvMode').dataset.square), at = [];
      const x0 = Math.round(cv.width / 2) + 5, d = cv.getContext('2d').getImageData(x0, y > 0 ? y : 0, cv.width - x0 - 5, 1).data;
      for (let i = 4; i < d.length - 4; i += 4) if (d[i] - d[i - 4] > 3 && d[i] >= d[i + 4]) at.push(i / 4);
      return { y, at: at.slice(1) }; // the first may be a line on empty ground, which is light where the lines on a floor are dark
    });
    const run = lines.at[lines.at.length - 1] - lines.at[0], squares = Math.round(run / m0.square);
    check('the grid lines in the picture are one square apart', lines.at.length > 5 && squares > 8 && Math.abs(run - squares * m0.square) <= 1.01, { run, squares, square: m0.square, ...lines });

    // levels, the editor's keys, the buttons that go away
    await press('PageUp'); check('Page Up on the first level does nothing', (await tv()).level === '1');
    await press('PageDown'); check('Page Down goes one level down, and says its number and not its name', (await tv()).level === '2' && (await page.innerText('#tv-level')).replace(/\s/g, ' ') === 'Level 2', await page.innerText('#tv-level'));
    await press('PageUp');
    await press('Delete', 'Backspace', 'r', 'v', 'b', 'e', '[', 'g', 'l', '?', 'Tab', 'Shift+Tab', 'Control+z', 'Control+y', 'Control+d', 'Control+x', 'Control+v', 'Control+s');
    await G(() => { const d = new Event('paste', { bubbles: true }); d.clipboardData = { getData: () => JSON.stringify({ gridwalkClipboard: 1, x0: 0, y0: 0, objects: [{ typeId: 'chest', x: 0, y: 0, w: 1, h: 1, rotation: 0, props: {} }] }) }; document.getElementById('tv-map').dispatchEvent(d); });
    check('no key of the editor and no paste changes the map or the editor', (await stateOf()) === before && !!(await tv()));
    await page.mouse.move(300, 300); await page.mouse.move(310, 300);
    check('the buttons are there while the pointer moves', !(await tv()).idle && await page.isVisible('#tv-close'));
    await page.waitForTimeout(3150); check('and gone a moment after', (await tv()).idle && !(await page.isVisible('#tv-close')));
    await page.waitForTimeout(Math.max(0, 6200 - (Date.now() - edgesAt))); check('so are the marks at the edges', await G(() => document.getElementById('tv-edges').hidden));
    await press('c'); check('C asks for the card again', (await tv()).card && Math.abs((await size()).w - kept.card) < 0.1); await press('Enter');
    await press('Escape'); await tvClosed();
    check('Escape goes back to the editor as it was: map, view, selection, tool and level', (await stateOf()) === before && (await G(() => document.activeElement.id)) === 'cv');
    await openTv(); await press('Escape', 'Escape'); await tvClosed();
    check('a doubled Escape out of TV mode keeps the selection', (await stateOf()) === before, await stateOf());

    // the same level without its secrets gives the same picture
    for (const [clean, creatures, was] of [['without creatures', false, 'secret'], ['with creatures', true, 'secret, creatures']]) {
      await secrets(clean); await G((v) => { Gridwalk.Editor.state.view = { ...v }; }, JSON.parse(before)[1]); await openTv(); await page.waitForFunction(() => document.getElementById('tvMode').dataset.square); await page.waitForTimeout(250);
      if (creatures) await page.click('#tv-creatures'); await frames(); await keep(clean);
      const n = await differ(clean, was); check('TV mode draws the level with secrets as the one that has none, ' + clean, n === 0, n);
      await press('Escape'); await tvClosed(); await page.waitForTimeout(550);
    }
    const raw = await differ('without creatures', 'with creatures'); check('and that comparison sees a difference where there is one', raw > 500, raw);

    // a browser that refuses full screen, another pixel ratio, and a browser that ends full screen itself
    await G(() => { window.__ask = Element.prototype.requestFullscreen; Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('no')); });
    await openTv(); await page.waitForFunction(() => document.getElementById('tvMode').dataset.square);
    check('refused full screen: TV mode fills the window', await G(() => { const r = document.getElementById('tvMode').getBoundingClientRect(); return !document.fullscreenElement && r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight; }));
    const reads = async (name, step = 30) => { const out = [...await sweep(page, { step }), ...await sweep(page, { step, wide: true })]; await page.setViewportSize({ width: 1280, height: 800 }); check(name + ': no line ends in one word from 330 to 1440 px, and nothing sticks out', out.length === 0, out); };
    await G(() => { document.getElementById('tv-edges').hidden = false; }); await reads('the buttons and the note about the edges');
    await press('c'); await G(() => { for (const id of ['tv-why', 'tv-tight']) document.getElementById(id).hidden = false; }); await reads('the card step'); await press('Enter');
    await press('Escape'); await tvClosed();

    // where the map is on the screen: a visit to a smaller level, and a window that grows after the first picture, as full screen does (full screen is still refused here)
    const levels = (sizes, lone) => G(([sizes, lone]) => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'M', width: sizes[0][0], height: sizes[0][1] });
      sizes.slice(1).forEach(([width, height], i) => map.levels.push(M.makeLevel({ name: 'Cellar ' + (i + 1), width, height })));
      for (const L of map.levels) for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = M.makeCell('stone');
      if (lone) M.setEdge(map.levels[lone - 1], 5, 5, 'n', { x: 5, y: 5, side: 'n', type: 'secret', state: null, variant: null });
      Editor.setMap(map);
    }, [sizes, lone]);
    const storeCard = (card) => G((card) => localStorage.setItem('gridwalk.tvScale', JSON.stringify({ card, dpr: devicePixelRatio })), card), stored = () => G(() => JSON.parse(localStorage.getItem('gridwalk.tvScale')).card);
    const mapShows = () => page.waitForFunction(() => document.getElementById('tvMode').dataset.square), spot = async () => { const t = await tv(); return [t.x, t.y].join(); };
    await levels([[60, 40], [12, 8]]); await storeCard(168); await openTv(); await mapShows();
    await press(...Array(12).fill('ArrowRight'), ...Array(8).fill('ArrowDown')); const large = await spot();
    await press('PageDown'); const small = await tv(); await press('ArrowRight', 'ArrowDown', 'PageUp');
    check('a smaller level stays on the screen, and the larger one comes back at the same place', small.level === '2' && Math.abs(small.x - (640 - 12 * small.square)) <= 1 && Math.abs(small.y - (400 - 8 * small.square)) <= 1 && (await spot()) === large, [large, small, await spot()]);
    await press('PageDown', 'ArrowLeft'); const moved = await tv();
    check('the first arrow key moves the smaller level at once', Math.abs(moved.x - small.x - small.square) <= 1 && moved.y === small.y, [small, moved]);
    await press('Escape'); await tvClosed(); await levels([[20, 12]]); await page.setViewportSize({ width: 900, height: 560 }); await openTv(); await mapShows();
    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(250); const grown = await tv(), middle = (t, W) => (W / 2 - t.x) / t.square;
    check('a level that fits is in the middle after the window has grown', Math.abs(grown.x - (640 - 10 * grown.square)) <= 1 && Math.abs(grown.y - (400 - 6 * grown.square)) <= 1, grown);
    await press('ArrowRight'); await page.setViewportSize({ width: 1180, height: 800 }); await page.waitForTimeout(250); const held = await tv();
    check('a map that the DM has moved keeps its middle', Math.abs(middle(held, 1180) - 11) < 0.05, held);
    await page.setViewportSize({ width: 1280, height: 800 });

    // the card step: Enter after a mouse press on +, a window narrower than the card, and a browser that keeps nothing
    await press('c'); await page.click('#tv-more'); await page.click('#tv-more'); const twice = await size(); await press('Enter');
    check('after two clicks on Larger, Enter means it matches', !(await tv()).card && Math.abs(twice.w - 170) < 0.1 && Math.abs((await stored()) - twice.w) < 0.1, [twice, await stored()]);
    await press('c'); await page.focus('#tv-more'); await press('Enter');
    check('with the keyboard on Larger, Enter presses it', (await tv()).card && Math.abs((await size()).w - 171) < 0.1, await size());
    await press('Escape'); await tvClosed(); await storeCard(400); await openTv(); await mapShows(); await page.setViewportSize({ width: 360, height: 800 }); await press('c', 'Enter', '+');
    const narrow = await size();
    check('a window narrower than the card says so, and does not take the smaller outline for a match', (await tv()).card && Math.abs(narrow.w - 328) < 0.1 && (await stored()) === 400 && await page.isVisible('#tv-tight') && await page.isDisabled('#tv-done'), [narrow, await stored()]);
    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(150); const again = await size(), noted = await page.isVisible('#tv-tight'); await press('Enter');
    check('in a wider window the outline has its old size, and Enter keeps it', Math.abs(again.w - 400) < 0.1 && !noted && !(await tv()).card && (await stored()) === 400, [again, noted, await stored()]);
    await G(() => { const s = Storage.prototype; window.__storage = [s.getItem, s.setItem]; s.getItem = s.setItem = () => { throw new Error('blocked'); }; });
    await press('c', '-', 'Enter', 'Escape'); await tvClosed(); await openTv(); await mapShows(); const blocked = await tv();
    check('with storage blocked, the match holds until the page is closed', !blocked.card && Math.abs(blocked.square - (399 * 25.4 / 85.6) * (await G(() => devicePixelRatio))) < 0.01, blocked);
    await G(() => { [Storage.prototype.getItem, Storage.prototype.setItem] = window.__storage; }); await press('Escape'); await tvClosed();

    await G(() => { Element.prototype.requestFullscreen = window.__ask; localStorage.setItem('gridwalk.tvScale', JSON.stringify({ card: 200, dpr: 1.25 })); });
    await openTv(); const other = await size();
    check('another pixel ratio asks for the card again, says why, and starts at the same device pixels', (await tv()).card && /zoom/.test(await page.innerText('#tv-why')) && Math.abs(other.w - 250) < 0.1, other);
    if (first.full) {
      await press('Enter'); await page.waitForFunction(() => document.fullscreenElement); await G(() => document.exitFullscreen()); await tvClosed();
      check('when the browser ends full screen, TV mode closes', !(await tv()));
    } else { E2E.skip('the end of full screen', 'it was refused'); await press('Escape'); await tvClosed(); }
    // a secret door that a Player copy cannot hide, on the level below: the editor asks first, and yes still counts as the click that a browser wants for full screen
    await levels([[20, 12], [20, 14]], 2); await storeCard(168); await page.click('#btnFile'); await page.click('#btnTvMode');
    const asked = await G(() => ({ tv: !!document.getElementById('tvMode'), text: document.querySelector('#modalRoot .modal').innerText.replace(/\s+/g, ' '), on: document.activeElement.textContent }));
    check('a lone secret door on any level is named before TV mode opens, and the keyboard is on Cancel', !asked.tv && asked.on === 'Cancel' && /a secret door shows as a lone wall\. Draw walls beside it to hide it\. Look on: Cellar 1\./.test(asked.text), asked);
    await reads('the question about a secret door', 90);
    await press('Enter'); check('Cancel goes back to the editor', await G(() => document.getElementById('modalRoot').hidden && !document.fullscreenElement));
    await page.setViewportSize({ width: 900, height: 560 }); // the level is larger than this window, so its place has to be worked out again when full screen is larger
    await page.click('#btnFile'); await page.click('#btnTvMode'); await page.click('#modalRoot button:text("Open anyway")'); await mapShows();
    if (first.full) await page.waitForFunction(() => document.fullscreenElement); await page.waitForTimeout(300);
    const anyway = await tv(), screen = await G(() => ({ w: innerWidth, h: innerHeight }));
    check('Open anyway opens TV mode' + (first.full ? ' in full screen' : ''), anyway.full === first.full && !anyway.card, anyway);
    if (screen.w >= 20 * anyway.square && screen.h >= 12 * anyway.square) check('real full screen is larger than the window was (' + screen.w + ' by ' + screen.h + '), and the level is in its middle', Math.abs(middle(anyway, screen.w) - 10) < 0.05 && Math.abs((screen.h / 2 - anyway.y) / anyway.square - 6) < 0.05, [anyway, screen]);
    else E2E.skip('a window that full screen makes larger', 'this headless browser kept it at ' + screen.w + ' by ' + screen.h);
    await G(() => (document.fullscreenElement ? document.exitFullscreen() : Gridwalk.UI.closeModal())); await tvClosed(); await page.setViewportSize({ width: 1280, height: 800 });
    // after a yes, the same doors are not asked about again; another one is
    await page.click('#btnFile'); await page.click('#btnTvMode'); await mapShows(); check('after Open anyway, the next opening does not ask about the same door', !!(await tv())); await press('Escape'); await tvClosed();
    await G(() => Gridwalk.Editor.state.map.levels[1].edges.push({ x: 9, y: 9, side: 'n', type: 'secret' })); await page.click('#btnFile'); await page.click('#btnTvMode');
    check('one more secret door brings the question back', await G(() => !document.getElementById('tvMode') && /2 secret.doors/.test(document.querySelector('#modalRoot .modal').innerText))); await press('Enter');
    if (E2E.isChromium) { // a change of zoom while the map shows, and a picture as sharp as the screen at an uneven ratio
      const sharp = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1.25 })).newPage(); await sharp.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('no')); if (!localStorage.getItem('gridwalk.tvScale')) localStorage.setItem('gridwalk.tvScale', JSON.stringify({ card: 200, dpr: 1.25 })); });
      await E2E.openEditor(sharp); await sharp.keyboard.press('Escape'); await sharp.click('#btnFile'); await sharp.click('#btnTvMode'); await sharp.waitForFunction(() => document.getElementById('tvMode').dataset.square);
      const at = () => sharp.evaluate(() => { const c = document.getElementById('tv-map'); return { w: c.width, h: c.height, card: !document.getElementById('tv-step').hidden, why: document.getElementById('tv-why').innerText, dpr: devicePixelRatio }; }), one = await at();
      check('at a pixel ratio of 1.25 the picture has every device pixel', one.w === 1250 && one.h === 875 && !one.card, one);
      const cdp = await sharp.context().newCDPSession(sharp), zoom = (dpr) => cdp.send('Emulation.setDeviceMetricsOverride', { width: Math.round(1250 / dpr), height: Math.round(875 / dpr), deviceScaleFactor: dpr, mobile: false }); await zoom(2); await sharp.waitForTimeout(250); const two = await at();
      check('a change of the ratio while the map shows asks for the card, and says why', two.card && two.dpr === 2 && /zoom/.test(two.why), two);
      await zoom(1.25); await sharp.waitForTimeout(250); const back = await at(); check('and going back to the old ratio brings the map back', !back.card && back.w === 1250, back);
      await sharp.context().close();
    } else E2E.skip('a pixel ratio of 1.25 and a change of it', 'only Chromium can change it from outside');
    console.log('TV mode checks: ' + ((Date.now() - tvFrom) / 1000).toFixed(1) + ' s');

    }

    check('no console errors', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' check(s) FAILED' : 'all handout checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
