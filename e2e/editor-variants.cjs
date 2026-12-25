// Browser check of the colour or material of an object (#47), with the real mouse and keyboard. Run `npm run build` first (npm run e2e does).
// Chooses before placing and after, for one object and for several, copies, reloads, and compares pixels: the same square with one choice, another, and the first again, so that a
// drawing cache that forgets the choice fails here. Pictures to look at: x-variants-{tactical,parchment,painted,print}.png, x-variants-panel*.png, x-variants-fp*.png, x-variants-birdseye*.png.
// The rules without a browser are in tests/variants.test.ts.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs'), fs = require('fs');
const { WIDE } = require('./text-fit.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok ? '' : ' ' + JSON.stringify(detail))); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const browser = await E2E.launch([], { software: true }); // pixels are compared below
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), page = await context.newPage(), errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m) && !/WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => { if (!/WebGL/.test(e.message)) errors.push('pageerror: ' + e.message); });
    await E2E.openEditor(page); await page.click('#new-create');
    const G = (fn, a) => page.evaluate(fn, a), wait = (ms) => page.waitForTimeout(ms || 100);
    const save = (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
    const floor = (name, w, h) => G(([name, w, h]) => {
      const { Model: M, Editor: E } = Gridwalk, map = M.makeMap({ name, settingId: 'castle', width: w, height: h }), L = map.levels[0];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L.cells[y][x] = M.makeCell('stone');
      L.lighting.ambient = 1; E.setMap(map); const v = E.state.view; v.zoom = 60; v.ox = 40; v.oy = 60; E.invalidate();
    }, [name, w, h]);
    const at = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom]; }, [x, y]);
    const click = async (x, y) => { await page.mouse.click(...(await at(x, y))); await wait(450); }; // longer than a double click
    /** The objects of the level, in the order they were placed: "table:pine", or "table" when nothing is written. */
    const looks = () => G(() => Gridwalk.Editor.level().objects.map((o) => o.typeId + ('variant' in o.props ? ':' + o.props.variant : '')));
    const cards = (where) => G((where) => [...document.querySelectorAll(where + ' [data-variant]')].map((b) => ({ name: b.textContent.trim(), full: b.title, on: b.getAttribute('aria-pressed') === 'true' && b.classList.contains('on') })), where);
    const on = async (where) => (await cards(where)).filter((c) => c.on).map((c) => c.name).join();
    const undos = () => G(() => { let n = 0; const H = Gridwalk.History.sizes(); n = H.undo; return n; });
    const barName = () => G(() => document.getElementById('mapBar').innerText.replace(/\s+/g, ' '));
    const pickTool = async () => { await G(() => document.activeElement.blur()); await page.keyboard.press('o'); await wait(); };
    const pickObject = async (name, id) => { await page.fill('#catalogSearch', name); await wait(200); await page.locator('#catalog .cat-item[data-type-id="' + id + '"]').first().click(); await wait(); };

    // 1. before placing: the cards under the picked object
    await floor('Hall', 14, 10);
    await page.keyboard.press('o'); await pickObject('table', 'table');
    let c = await cards('#toolOptions');
    check('the table offers four woods, Oak chosen, with the whole name in the hover text', same(c.map((x) => [x.name, x.full, x.on]), [['Oak', 'Oak table', true], ['Pine', 'Pine table', false], ['Cherry', 'Cherry table', false], ['Ebony', 'Ebony table', false]]), c);
    const pics = await G(() => [...document.querySelectorAll('#toolOptions [data-variant] canvas')].map((cv) => [...cv.getContext('2d').getImageData(78, 60, 1, 1).data].join()));
    check('every card has a picture of its own', new Set(pics).size === 4, pics);
    await click(1.8, 1.5);
    await page.locator('#toolOptions [data-variant="pine"]').click(); await wait();
    check('the line under the map names the pine table', /Pine table/.test(await barName()) && (await on('#toolOptions')) === 'Pine', await barName());
    await page.mouse.move(...(await at(9, 4))); await wait(); await page.screenshot({ path: 'e2e/out/x-variants-panel.png' });
    await click(5, 1.5); await click(8, 1.5);
    check('the next tables are pine until that is changed, and the default writes nothing', same(await looks(), ['table', 'table:pine', 'table:pine']), await looks());
    await pickObject('round table', 'round_table');
    check('the round table starts with the wood that was chosen for the table', (await on('#toolOptions')) === 'Pine', await cards('#toolOptions'));
    await page.locator('#toolOptions [data-variant="ebony"]').click(); await wait(); await click(2, 4);
    await page.locator('#toolOptions [data-variant=""]').click(); await wait(); await click(5, 4);
    await pickObject('banner', 'banner'); c = await cards('#toolOptions');
    check('the banner offers six colours', same(c.map((x) => x.name), ['Red', 'Blue', 'Green', 'Yellow', 'Black', 'White']) && c[0].on, c);
    await page.locator('#toolOptions [data-variant="blue"]').click(); await wait(); await click(10.5, 1.5);
    await pickObject('statue', 'statue'); await page.locator('#toolOptions [data-variant="marble"]').click(); await wait(); await click(10.5, 4.5);
    const placed = ['table', 'table:pine', 'table:pine', 'round_table:ebony', 'round_table', 'banner:blue', 'statue:marble'];
    await G(() => document.activeElement.blur()); const tops = []; for (const k of ['b', 'o', 'w', 'o']) { await page.keyboard.press(k); await wait(); tops.push(await G(() => document.getElementById('left').scrollTop)); }
    check('from another tool back to Objects, the panel starts at the top, where the cards are', tops.every((t) => t === 0), tops);
    check('each object has the look it was placed with', same(await looks(), placed), await looks());
    await pickObject('chest', 'chest'); check('an object with one look shows no cards', !(await cards('#toolOptions')).length, await cards('#toolOptions'));
    await page.fill('#catalogSearch', ''); await G(() => document.activeElement.blur());

    // 2. after placing: the cards in the panel of the selected object, one Undo step for each change
    await page.keyboard.press('v'); await click(5, 1.5);
    const head = () => G(() => { const s = document.querySelector('#selSection strong'), cv = document.querySelector('#selSection .prop-head canvas'); return { name: s && s.textContent, pixel: cv && [...cv.getContext('2d').getImageData(72, 60, 1, 1).data].join() }; });
    const pine = await head(); check('the panel names the pine table and marks its card', pine.name === 'Pine table' && (await on('#props')) === 'Pine', pine);
    let before = await undos(); await page.locator('#props [data-variant="ebony"]').click(); await wait();
    const ebony = await head(); check('a click on Ebony changes the table, its name and its picture, as one step', (await looks())[1] === 'table:ebony' && ebony.name === 'Ebony table' && ebony.pixel !== pine.pixel && (await undos()) === before + 1, { ebony, looks: await looks() });
    await page.screenshot({ path: 'e2e/out/x-variants-panel-selected.png' });
    await page.keyboard.press('Control+z'); await wait(); check('one Undo brings the pine back, on the map and in the panel', same(await looks(), placed) && same(await head(), pine) && (await on('#props')) === 'Pine', await head());
    await page.keyboard.press('Control+y'); await wait(); check('and Redo the ebony', (await looks())[1] === 'table:ebony' && (await on('#props')) === 'Ebony', await looks());
    before = await undos(); await page.locator('#props [data-variant="ebony"]').click(); await wait(); check('a click on the chosen card is no step', (await undos()) === before, await undos());
    await page.focus('#props [data-variant="cherry"]'); await page.keyboard.press('Enter'); await wait();
    check('a choice made by key keeps the keyboard on its card', (await looks())[1] === 'table:cherry' && (await G(() => document.activeElement.dataset.variant)) === 'cherry', await looks());
    await page.locator('#props [data-variant=""]').click(); await wait(); check('Oak takes the word out of the map again', (await looks())[1] === 'table' && (await head()).name === 'Table', await looks());

    // 3. several at once
    const shift = async (x, y) => { await page.keyboard.down('Shift'); await click(x, y); await page.keyboard.up('Shift'); };
    await click(1.8, 1.5); await shift(8, 1.5); await shift(2, 4);
    check('three tables, a round one among them, get the cards, and none is marked while they differ', (await cards('#props')).length === 4 && (await on('#props')) === '', await cards('#props'));
    const was = await looks(); before = await undos(); await page.locator('#props [data-variant="cherry"]').click(); await wait();
    check('one click makes all three cherry, as one step', same(await looks(), ['table:cherry', 'table', 'table:cherry', 'round_table:cherry', 'round_table', 'banner:blue', 'statue:marble']) && (await undos()) === before + 1 && (await on('#props')) === 'Cherry', await looks());
    await page.screenshot({ path: 'e2e/out/x-variants-panel-several.png' });
    await page.keyboard.press('Control+z'); await wait(); check('one Undo gives each its own wood back', same(await looks(), was) && (await on('#props')) === '', await looks());
    await click(5, 1.5); await shift(5, 4); check('two others of the same number and kind have their own mark', (await on('#props')) === 'Oak', await cards('#props'));
    await shift(10.5, 1.5); check('with a banner among them there are no cards', !(await cards('#props')).length, await cards('#props'));

    // 4. copies, and a reload
    await click(8, 7); await click(10.5, 1.5); await page.keyboard.press('Control+c'); await page.mouse.move(...(await at(12.5, 1.5))); await page.keyboard.press('Control+v'); await wait(250);
    check('a pasted banner is blue too', (await looks()).slice(-1)[0] === 'banner:blue' && (await looks()).length === 8, await looks());
    await click(10.5, 4.5); await page.keyboard.press('Control+d'); await wait(); check('a duplicated statue is marble too', (await looks()).slice(-1)[0] === 'statue:marble' && (await looks()).length === 9, await looks());
    const whole = await looks(); await G(() => Gridwalk.Editor.duplicateLevel()); await wait(); check('a duplicated level keeps every look', same(await looks(), whole), await looks());
    const text = await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)); await wait(2500);
    await E2E.reloadEditor(page); await page.locator('#modalRoot .picker-pair button:has-text("Continue")').click(); await wait(300);
    check('after a reload the map is the same, byte for byte', (await G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map))) === text, (await looks()).length);

    // 5. a file with values this version does not know: they are drawn as the default, and kept
    const odd = await G(() => {
      const M = Gridwalk.Model, make = (values) => { const map = M.makeMap({ name: 'Odd', settingId: 'castle', width: 12, height: 4 }), L = map.levels[0]; map.id = 'map_odd'; L.id = 'lvl_odd'; for (let y = 0; y < 4; y++) for (let x = 0; x < 12; x++) L.cells[y][x] = M.makeCell('stone');
        values.forEach((v, i) => { const o = M.makeObject(['banner', 'statue'][i % 2], 1 + i, 1 + (i % 2)); o.id = 'o' + i; if (v !== undefined) o.props.variant = v; L.objects.push(o); }); return M.serialize(map); };
      const values = ['__proto__', 'toString', 'constructor', 7, null, ['blue'], { id: 'blue' }, 'jade', 'pine'];
      return { odd: JSON.stringify(make(values)), plain: JSON.stringify(make(values.map(() => undefined))) };
    });
    const opened = (json) => G((json) => { const E = Gridwalk.Editor; E.setMap(Gridwalk.Model.migrate(JSON.parse(json))); return { saved: JSON.stringify(Gridwalk.Model.serialize(E.state.map)), pics: ['tactical', 'parchment', 'painted', 'print'].map((styleId) => Gridwalk.Render2D.renderToCanvas(E.state.map, E.level(), 40, { styleId }).toDataURL()) }; }, json);
    const oddly = await opened(odd.odd), plainly = await opened(odd.plain);
    check('values that this version does not know are kept, and drawn as the default in every look', oddly.saved === odd.odd && same(oddly.pics, plainly.pics), oddly.saved.slice(0, 200));

    // 6. the looks. One square of the live map: one choice, another, and the first again; then the wheel out and back in, with the drawing cache warm.
    // near: the smallest mean difference between two choices, of 255 for each colour channel, over the pixels that differ at all; grey: the same after a black and white printer
    const SETS = { table: ['', 'pine', 'cherry', 'ebony'], round_table: ['', 'pine', 'cherry', 'ebony'], banner: ['', 'blue', 'green', 'yellow', 'black', 'white'], statue: ['', 'marble', 'bronze', 'obsidian'] };
    const LEAST = { tactical: 12, painted: 12, parchment: 8, print: 1 };
    await floor('Looks', 9, 7); await page.mouse.move(...(await at(8.5, 6.5)));
    await G(() => {
      const M = Gridwalk.Model, E = Gridwalk.Editor;
      /** Sets the two objects of one type, side by side, waits for the editor's own frame and reads both squares from the canvas on screen. */
      window.pairOf = async (type, a, b) => {
        const L = E.level(), [w, h] = M.CATALOG_BY_ID[type].footprint; L.objects.length = 0;
        [a, b].forEach((v, i) => { const o = M.makeObject(type, 1 + i * 3, 2); o.id = 'pair' + i; if (v) o.props.variant = v; L.objects.push(o); });
        E.setMap(E.state.map); // draws the whole level again; the kit cache keeps its copies
        const v = E.state.view; Object.assign(v, window.pairView || { zoom: 60, ox: 40, oy: 60 }); E.invalidate();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
        const cv = document.getElementById('cv'), z = v.zoom, g = cv.getContext('2d');
        return [0, 1].map((i) => g.getImageData(Math.round(v.ox + (1 + i * 3) * z), Math.round(v.oy + 2 * z), Math.round(w * z), Math.round(h * z)).data);
      };
      window.apart = (p, q) => { let n = 0, s = 0, grey = 0; for (let i = 0; i < p.length; i += 4) { const d = [0, 1, 2].map((k) => p[i + k] - q[i + k]), t = Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]); if (t) { n++; s += t / 3; grey += Math.abs(0.3 * d[0] + 0.59 * d[1] + 0.11 * d[2]); } } return n > p.length / 4 * 0.08 ? { colour: Math.round(s / n), grey: Math.round(grey / n) } : { colour: 0, grey: 0 }; };
    });
    for (const style of ['tactical', 'parchment', 'painted', 'print']) {
      const seen = await G(async ([SETS, style]) => {
        const E = Gridwalk.Editor, kit = Gridwalk.Render2D.kit.cache; E.setOption('styleId', style); kit.clear();
        const out = { again: [], near: {}, grey: {}, cached: 0 };
        for (const view of [{ zoom: 60, ox: 40, oy: 60 }, { zoom: 33, ox: 40, oy: 60 }]) { window.pairView = view;
          for (const [type, ids] of Object.entries(SETS)) {
            const first = {}; let least = { colour: 999, grey: 999 }, pair = '', gpair = '';
            for (const id of ids) first[id] = (await pairOf(type, id, ids[(ids.indexOf(id) + 1) % ids.length]))[0]; // beside another choice, on one map
            const built = kit.stats().built;
            for (const id of ids) { const other = ids[(ids.indexOf(id) + 2) % ids.length], [now, next] = await pairOf(type, id, other); if (now.some((v, i) => v !== first[id][i])) out.again.push(type + ':' + id); void next; }
            if (kit.stats().built === built) out.cached++; // the second time round, no copy was drawn anew
            for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const d = apart(first[ids[i]], first[ids[j]]), name = (ids[i] || 'default') + '/' + ids[j]; if (d.colour < least.colour) { least.colour = d.colour; pair = name; } if (d.grey < least.grey) { least.grey = d.grey; gpair = name; } }
            if (view.zoom === 60) { out.near[type] = [least.colour, pair]; out.grey[type] = [least.grey, gpair]; }
            else if (!least.colour) out.near[type] = [0, pair + ' at the small zoom'];
          } }
        window.pairView = null; return out;
      }, [SETS, style]);
      console.log('INFO: ' + style + ', the two choices that look most alike, by colour ' + JSON.stringify(seen.near) + ', and in black and white ' + JSON.stringify(seen.grey));
      check(style + ': two choices on one map look different, and the same choice looks the same each time, at two zooms', !seen.again.length && seen.cached >= 7 && Object.values(seen.near).every(([n]) => n >= LEAST[style]), seen);
      // the wheel, by hand: out and back in
      await G(() => pairOf('banner', 'blue', 'green')); await page.mouse.move(...(await at(4.5, 5))); for (const d of [240, 240, -240, -240]) { await page.mouse.wheel(0, d); await wait(60); } await wait(500);
      const wheel = await G(() => { const v = Gridwalk.Editor.state.view, g = document.getElementById('cv').getContext('2d'), z = v.zoom, px = (x) => [...g.getImageData(Math.round(v.ox + (x + 0.35) * z), Math.round(v.oy + 2.5 * z), 1, 1).data].slice(0, 3); return [px(1), px(4)]; });
      check(style + ': after the wheel the blue banner is still blue and the green one green', wheel[0][2] > wheel[0][1] && wheel[1][1] > wheel[1][2] && wheel[1][1] > wheel[1][0], wheel);
    }
    // every choice in every look, to look at
    await G((SETS) => { const { Model: M, Editor: E } = Gridwalk, map = M.makeMap({ name: 'Every look', settingId: 'castle', width: 14, height: 10 }), L = map.levels[0]; for (let y = 0; y < 10; y++) for (let x = 0; x < 14; x++) L.cells[y][x] = M.makeCell('stone'); L.lighting.ambient = 0.9;
      Object.entries(SETS).forEach(([type, ids]) => ids.forEach((v, i) => { const o = M.makeObject(type, ...{ table: [1 + i * 3, 3], round_table: [1 + i * 3, 5], banner: [1 + i * 2, 0], statue: [2 + i * 3, 1] }[type]); if (v) o.props.variant = v; L.objects.push(o); })); L.objects.push(M.makeObject('player_start', 6, 8)); E.setOption('styleId', 'tactical'); E.setMap(map); }, SETS);
    for (const style of ['tactical', 'parchment', 'painted', 'print']) save('x-variants-' + style + '.png', await G((styleId) => Gridwalk.Render2D.renderToCanvas(Gridwalk.Editor.state.map, Gridwalk.Editor.level(), 72, { styleId, labels: false }).toDataURL(), style));
    const player = await G(() => { const M = Gridwalk.Model, E = Gridwalk.Editor, L = E.level(), pic = (L) => Gridwalk.Render2D.renderToCanvas(E.state.map, L, 40, { styleId: 'tactical', labels: false }).toDataURL(), copy = M.playerView(L), bare = structuredClone(copy); for (const o of bare.objects) delete o.props.variant; return { all: copy.objects.filter((o) => o.props.variant).length, seen: pic(copy) !== pic(bare) }; });
    check('the Player copy shows the same colours', player.all === 14 && player.seen, player);

    // 7. Walk: one choice, another, and the first again, in Normal and in High
    await page.keyboard.press('v'); await page.mouse.click(...(await at(13.5, 9.5))); await wait(); await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 20000 });
    for (const [detail, rows] of [['normal', 380], ['high', 460]]) {
      await G(([detail, rows]) => { Gridwalk.Raycaster.setDetail(detail, { adapt: false, rows }); Gridwalk.Raycaster.pinClock(0); }, [detail, rows]);
      await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 20000 });
      await G(() => { Gridwalk.Raycaster.poke({ x: 7, y: 9.2, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); Gridwalk.Raycaster.renderOnce(); }); await wait(200);
      save('x-variants-fp' + (detail === 'high' ? '-high' : '') + '.png', await G(() => { Gridwalk.Raycaster.renderOnce(); return document.getElementById('fp').toDataURL(); }));
      const walk = await G((SETS) => {
        const { Model: M, Editor: E, Raycaster: R } = Gridwalk, out = { same: true, near: {} }, L = E.level(), was = L.objects.slice(), cv = document.getElementById('fp');
        const shot = (type, v, beside) => { L.objects.length = 0; [[6, v], [2, beside]].forEach(([x, v]) => { const o = M.makeObject(type, x, 4); if (v) o.props.variant = v; L.objects.push(o); }); R.noteOp({ t: 'prop', L: L.id, key: 'x', a: 0, b: 0 }); R.reconcile(); const [w, h] = M.CATALOG_BY_ID[type].footprint; R.poke({ x: 6 + w / 2, y: 4 + h / 2 + 1.7, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0 }); R.__abPrep(); R.renderOnce(); return cv.getContext('2d').getImageData(cv.width * 0.3 | 0, 0, cv.width * 0.4 | 0, cv.height).data; };
        for (const [type, ids] of Object.entries(SETS)) { const first = ids.map((v, i) => shot(type, v, ids[(i + 1) % ids.length])); ids.forEach((v, i) => { if (shot(type, v, ids[(i + 2) % ids.length]).some((p, k) => p !== first[i][k])) out.same = false; });
          let least = 999; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { let n = 0, s = 0; for (let k = 0; k < first[i].length; k += 4) { const t = Math.abs(first[i][k] - first[j][k]) + Math.abs(first[i][k + 1] - first[j][k + 1]) + Math.abs(first[i][k + 2] - first[j][k + 2]); if (t) { n++; s += t / 3; } } least = Math.min(least, n > 200 ? Math.round(s / n) : 0); } out.near[type] = least; }
        L.objects.splice(0, 9, ...was); R.noteOp({ t: 'prop', L: L.id, key: 'x', a: 0, b: 0 }); R.reconcile(); return out;
      }, SETS);
      check('Walk, ' + detail + ' detail: every choice looks different, and the same each time', walk.same && Object.values(walk.near).every((n) => n >= 10), walk);
    }
    await page.keyboard.press('Escape'); await wait(200);

    // 8. the words of both panels, also in the wider letters of GitHub's machines
    for (const wide of [false, true]) {
      const style = wide ? await page.addStyleTag({ content: WIDE + ' * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' }) : null;
      for (const [name, id] of [['table', 'table'], ['round table', 'round_table'], ['banner', 'banner'], ['statue', 'statue']]) {
        const bad = [];
        for (const where of ['#toolOptions', '#props']) {
          if (where === '#props') { await G(() => document.activeElement.blur()); await page.keyboard.press('v'); await G((id) => { const E = Gridwalk.Editor; E.select({ kind: 'object', ids: [E.level().objects.filter((o) => o.typeId === id).pop().id] }); }, id); } else { await pickTool(); await pickObject(name, id); await page.locator('#toolOptions [data-variant]').last().click(); }
          await wait(150);
          bad.push(...await G((where) => { const out = [], panel = document.getElementById('left').getBoundingClientRect(); for (const b of document.querySelectorAll(where + ' [data-variant]')) { const n = b.lastChild.firstChild, q = document.createRange(), r = b.getBoundingClientRect(); q.selectNodeContents(n); if (r.right > panel.right + 0.5 || b.scrollWidth > b.clientWidth + 1) out.push('sticks out: ' + b.textContent); if (new Set([...q.getClientRects()].map((x) => Math.round(x.top))).size !== 1) out.push('two lines: ' + b.textContent); }
            const h = document.querySelector('#selSection strong'); if (where === '#props' && h.scrollWidth > h.clientWidth + 1) out.push('heading: ' + h.textContent); return out; }, where));
          if (id === 'statue') await page.locator('#left').screenshot({ path: 'e2e/out/x-variants-' + (where === '#props' ? 'selected' : 'tool') + (wide ? '-wide' : '-only') + '.png' });
        }
        check('the cards of the ' + name + ' fit, each name on one line' + (wide ? ', in wide letters' : ''), !bad.length, bad);
      }
      if (style) await style.evaluate((s) => s.remove());
    }
    await page.fill('#catalogSearch', ''); await G(() => document.activeElement.blur());
    check('no errors in the editor', !errors.length, errors);

    // 9. Bird's-eye from the editor: the models take the colours, and equal choices share one material
    const berrors = []; page.on('pageerror', (e) => berrors.push(e.message));
    await page.click('#btnView3d');
    const started = await page.waitForFunction(() => { const w = document.querySelector('.view3d iframe')?.contentWindow; return w && w.Spike && w.Spike.world && w.Spike.world.map.name === 'Every look'; }, null, { timeout: 30000 }).then(() => true, (e) => { if (E2E.isChromium) throw e; return false; });
    if (!started) E2E.skip("the choices in Bird's-eye (section 9)", "Bird's-eye did not start within 30 s");
    else {
      await wait(1200);
      const see = (o) => G(async (o) => { const s = document.querySelector('.view3d iframe').contentWindow.Spike; Object.assign(s.state, o); await new Promise((r) => { let i = 0; const f = () => (++i > 5 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }); return s.info().calls; }, o);
      await see({ dist: 11, pitch: 0.85, yaw: Math.PI / 2 }); await page.screenshot({ path: 'e2e/out/x-variants-birdseye.png' });
      await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });
      const counts = {};
      for (const kind of ['plain', 'mixed']) {
        await G(([SETS, kind]) => { const { Model: M, Editor: E } = Gridwalk, map = M.makeMap({ name: kind, settingId: 'castle', width: 24, height: 24 }), L = map.levels[0]; for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) L.cells[y][x] = M.makeCell('stone'); let n = 0;
          for (let y = 1; y < 22; y += 3) for (let x = 1; x < 22; x += 3) { const type = Object.keys(SETS)[n % 4], ids = SETS[type], o = M.makeObject(type, x, y); if (kind === 'mixed' && ids[(n >> 2) % ids.length]) o.props.variant = ids[(n >> 2) % ids.length]; L.objects.push(o); n++; } E.setMap(map); }, [SETS, kind]);
        await page.click('#btnView3d'); await page.waitForFunction((n) => { const w = document.querySelector('.view3d iframe')?.contentWindow; return w && w.Spike && w.Spike.world && w.Spike.world.map.name === n; }, kind, { timeout: 30000 }); await wait(1200);
        counts[kind] = await see({ dist: 30, pitch: 1.2, yaw: Math.PI / 2 });
        counts[kind + 'Colours'] = await G(() => { const s = document.querySelector('.view3d iframe').contentWindow.Spike, seen = new Set(); s.world.levels[0].group.traverse((o) => { if (o.material && o.material.color) seen.add(o.material.color.getHexString()); }); return seen.size; });
        await page.screenshot({ path: 'e2e/out/x-variants-birdseye-' + kind + '.png' }); await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });
      }
      console.log("INFO: Bird's-eye, 49 of these objects: " + JSON.stringify(counts));
      check("Bird's-eye draws the choices in colours of their own, for less than two calls more for each object", counts.mixedColours >= counts.plainColours + 14 && counts.mixed - counts.plain < 98, counts);
      check("no errors in Bird's-eye", !berrors.length, berrors);
    }
  } finally { await browser.close(); }
  console.log(failed ? failed + ' check(s) failed' : 'all checks of the choices passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
