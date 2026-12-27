// Browser check of the library's folding rows (#82): a small drawn shape before each group name, and no small pictures on any row.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures of the left panel to e2e/out/library-rows-*.png,
// exits non-zero on any failure. Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

(async () => {
  const browser = await E2E.launch();
  for (const width of [1280, 1700]) {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    const G = (fn, a) => page.evaluate(fn, a), tag = (s) => s + ' at ' + width;
    await E2E.openEditor(page);
    await page.click('.setting-card:has-text("Dungeon")'); await page.click('#new-create'); await page.waitForTimeout(500);
    const settingName = await G(() => Gridwalk.Model.getSetting(Gridwalk.Editor.state.map.settingId).name);

    // ---- Objects
    await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    const groups = await G(() => ['picks', 'rest', 'other'].map((g) => {
      const b = document.querySelector('#catalog .cat-head[data-group="' + g + '"]'), m = b && b.querySelector('.grp-mark');
      return { g, title: b && b.querySelector('span').textContent, count: b && b.querySelector('small').textContent, svg: !!(m && m.querySelector('svg path')), hidden: !!(m && m.getAttribute('aria-hidden') === 'true'), paints: !!(m && getComputedStyle(m.querySelector('svg')).color === getComputedStyle(b).color), size: m && Math.round(m.getBoundingClientRect().width) };
    }));
    check(tag('each of the three Objects groups has a drawn shape, hidden from screen readers'), groups.every((x) => x.svg && x.hidden), groups);
    check(tag('the shapes are about 14 to 16 px and follow the heading colour'), groups.every((x) => x.size >= 14 && x.size <= 16 && x.paints), groups);
    check(tag('each group still shows its name and count'), groups[0].title === 'Picks for ' + settingName && groups[1].title === 'Everything else' && groups[2].title === 'Usually in other settings' && groups.every((x) => /^\d+$/.test(x.count)), groups);
    check(tag('the Recent heading, when shown, has no shape'), (await G(() => !document.querySelector('#catalog .cat-head[data-group="recent"] .grp-mark'))));
    await page.click('#libCloseAll'); await page.waitForTimeout(150);
    const rows = await G(() => [...document.querySelectorAll('#catalog .sub-head')].map((b) => ({ name: b.querySelector('b').textContent, n: b.querySelector('small').textContent, mark: !!b.querySelector('.grp-mark'), canvas: b.querySelectorAll('canvas').length, strip: !!b.querySelector('.sub-strip'), open: b.getAttribute('aria-expanded') === 'true' })));
    check(tag('the kind rows (Doors, Hazards, Furniture, Creatures...) have no shape'), rows.length >= 8 && rows.every((r) => !r.mark) && rows.some((r) => r.name === 'Creatures') && rows.some((r) => r.name === 'Doors'), rows.map((r) => r.name));
    check(tag('no folding row holds a picture'), rows.every((r) => r.canvas === 0 && !r.strip), rows.filter((r) => r.canvas || r.strip));
    check(tag('every row shows its name and count, and all are folded'), rows.every((r) => r.name && /^\d+$/.test(r.n) && !r.open));
    check(tag('no heading or row holds a canvas anywhere'), (await G(() => document.querySelectorAll('#catalog .cat-head canvas, #catalog .sub-head canvas').length)) === 0);
    await G(() => { document.getElementById('left').scrollTop = 0; });
    await page.mouse.move(width - 5, 5); await page.waitForTimeout(100);
    await page.locator('#left').screenshot({ path: 'e2e/out/library-rows-objects-folded-' + width + '.png' });
    // one row open
    await page.locator('#catalog .sub-head', { hasText: 'Furniture' }).first().click(); await page.waitForTimeout(200);
    check(tag('opening a row shows its large tiles'), (await page.locator('#catalog .cat-grid .cat-item canvas').count()) >= 3);
    check(tag('a focused row keeps its keyboard ring (not a left stripe)'), await (async () => {
      await page.locator('#catalog .sub-head').first().focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
      const st = await G(() => { const b = document.activeElement, c = getComputedStyle(b); return { cls: b.className, outline: c.outlineStyle + ' ' + c.outlineWidth, shadow: c.boxShadow, left: c.borderLeftWidth + ' ' + c.borderLeftColor, right: c.borderRightWidth + ' ' + c.borderRightColor }; });
      return /sub-head/.test(st.cls) && (st.outline.indexOf('none') !== 0 || st.shadow !== 'none') && st.left === st.right;
    })());
    await G(() => { document.activeElement.blur(); document.getElementById('left').scrollTop = 0; });
    await page.mouse.move(width - 5, 5); await page.waitForTimeout(100);
    await page.locator('#left').screenshot({ path: 'e2e/out/library-rows-objects-open-' + width + '.png' });
    // keyboard: Enter on a row folds and opens it
    await page.locator('#catalog .sub-head', { hasText: 'Furniture' }).first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    check(tag('Enter on a row folds it'), (await page.locator('#catalog .sub-head', { hasText: 'Furniture' }).first().getAttribute('aria-expanded')) === 'false');
    // Open all and Close all
    await page.click('#libOpenAll'); await page.waitForTimeout(200);
    const nSub = await page.locator('#catalog .sub-head').count();
    check(tag('Open all opens every row'), nSub >= 8 && (await page.locator('#catalog .sub-head[aria-expanded="true"]').count()) === nSub && (await page.locator('#catalog .cat-head[aria-expanded="true"]').count()) >= 3);
    await page.click('#libCloseAll'); await page.waitForTimeout(200);
    check(tag('Close all folds every row'), (await page.locator('#catalog .sub-head[aria-expanded="true"]').count()) === 0 && (await page.locator('#catalog .sub-head').count()) === nSub);
    // search
    await page.locator('#catalogSearch').click(); await page.keyboard.type('goblin'); await page.waitForTimeout(250);
    const found = await G(() => [...document.querySelectorAll('#catalog .cat-item')].map((b) => b.dataset.typeId));
    const want = await G(() => Gridwalk.Model.CATALOG.filter((e) => e.name.toLowerCase().includes('goblin') || e.category.includes('goblin') || (e.hint || '').toLowerCase().includes('goblin')).map((e) => e.typeId));
    check(tag('search filters the rows to what matches'), found.length >= 1 && JSON.stringify(found.slice().sort()) === JSON.stringify(want.slice().sort()), { found, want });
    check(tag('a search keeps the shapes on the group headings'), (await page.locator('#catalog .cat-head[data-group] .grp-mark').count()) >= 1);
    // a setting change keeps the creature tiles
    await G(() => { for (const c of document.querySelectorAll('#catalog .cat-item canvas')) c.__kept = true; });
    await G(() => Gridwalk.Editor.setSetting('forest')); await page.waitForTimeout(300);
    const kept = await G(() => [...document.querySelectorAll('#catalog .cat-item')].filter((b) => b.querySelector('canvas').__kept).map((b) => b.dataset.typeId));
    const creatureIds = await G((ids) => ids.filter((id) => Gridwalk.Model.CATALOG_BY_ID[id] && Gridwalk.Model.CATALOG_BY_ID[id].creature), found);
    check(tag('a setting change keeps the creature tiles'), creatureIds.length >= 1 && creatureIds.every((id) => kept.includes(id)), { creatureIds, kept });
    await G(() => Gridwalk.Editor.setSetting('dungeon')); await page.keyboard.press('Escape');
    await page.locator('#catalogSearch').fill(''); await page.waitForTimeout(200);

    // ---- Prebuilts
    await page.click('#rail .ri[data-tool="prefab"]'); await page.waitForTimeout(300);
    await page.click('#libCloseAll'); await page.waitForTimeout(150);
    const pre = await G(() => [...document.querySelectorAll('#catalog .sub-head')].map((b) => { const m = b.querySelector('.grp-mark'); return { name: b.querySelector('b').textContent, n: b.querySelector('small').textContent, svg: !!(m && m.querySelector('svg path')), hidden: !!(m && m.getAttribute('aria-hidden') === 'true'), size: m && Math.round(m.getBoundingClientRect().width), canvas: b.querySelectorAll('canvas').length, strip: !!b.querySelector('.sub-strip'), open: b.getAttribute('aria-expanded') === 'true' }; }));
    check(tag('each of the five Prebuilts group rows has a drawn shape'), JSON.stringify(pre.map((r) => r.name)) === JSON.stringify(['Rooms', 'Dungeon', 'Buildings', 'Outdoors', 'Nature']) && pre.every((r) => r.svg && r.hidden && r.size >= 14 && r.size <= 16), pre);
    check(tag('no Prebuilts row holds a picture, and each shows its name and count'), pre.every((r) => r.canvas === 0 && !r.strip && /^\d+$/.test(r.n) && !r.open), pre);
    check(tag('the five shapes are all different'), (await G(() => new Set([...document.querySelectorAll('#catalog .sub-head .grp-mark path')].map((p) => p.getAttribute('d'))).size)) === 5);
    await page.mouse.move(width - 5, 5); await page.waitForTimeout(100);
    await page.locator('#left').screenshot({ path: 'e2e/out/library-rows-prebuilts-folded-' + width + '.png' });
    await page.locator('#catalog .sub-head', { hasText: 'Dungeon' }).click(); await page.waitForTimeout(250);
    check(tag('clicking a Prebuilts row opens its large tiles'), (await page.locator('#catalog .cat-grid.pre .cat-item.pre canvas').count()) >= 2);
    await page.mouse.move(width - 5, 5); await page.waitForTimeout(100);
    await page.locator('#left').screenshot({ path: 'e2e/out/library-rows-prebuilts-open-' + width + '.png' });
    await page.click('#libOpenAll'); await page.waitForTimeout(200);
    check(tag('Open all opens every Prebuilts group'), (await page.locator('#catalog .cat-item.pre').count()) === (await G(() => Gridwalk.Library.PREFABS.length)));
    await page.click('#libCloseAll'); await page.waitForTimeout(200);
    check(tag('Close all folds every Prebuilts group'), (await page.locator('#catalog .sub-head[aria-expanded="true"]').count()) === 0);
    await page.locator('#catalogSearch').click(); await page.keyboard.type('tavern'); await page.waitForTimeout(250);
    const preFound = await G(() => [...document.querySelectorAll('#catalog .cat-item.pre')].length), preWant = await G(() => Gridwalk.Library.PREFABS.filter((d) => d.name.toLowerCase().includes('tavern') || d.group.toLowerCase().includes('tavern')).length);
    check(tag('Prebuilts search still filters'), preFound >= 1 && preFound === preWant, { preFound, preWant });
    check(tag('no console errors'), errors.length === 0, errors);
    await page.context().close();
  }
  // ---- keyboard folding keeps the keyboard on the heading, and the prebuilt search knows a room's setting (issue 176, issue 46) ----
  {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    const G = (fn, a) => page.evaluate(fn, a);
    await E2E.openEditor(page);
    await page.click('.setting-card:has-text("Dungeon")'); await page.click('#new-create'); await page.waitForTimeout(500);
    for (const [tool, heads] of [['object', ['.cat-head[data-group="rest"]', '.sub-head[data-sub="rest:door"]']], ['prefab', ['.sub-head[data-sub="pre:Dungeon"]']]]) {
      await page.click('#rail .ri[data-tool="' + tool + '"]'); await page.waitForTimeout(300);
      for (const head of heads) for (const [name, key] of [['Enter', 'Enter'], ['Space', ' ']]) {
        const row = page.locator('#catalog ' + head);
        await row.focus();
        const was = await row.getAttribute('aria-expanded');
        for (const turn of ['once', 'and back']) {
          const before = await row.getAttribute('aria-expanded');
          await page.keyboard.press(key); await page.waitForTimeout(150);
          const after = await row.getAttribute('aria-expanded');
          const kept = await G((s) => document.activeElement === document.querySelector('#catalog ' + s), head);
          check(name + ' ' + turn + ' on ' + head + ' folds or opens it and keeps the keyboard there', before !== after && kept, { before, after, kept, on: await G(() => document.activeElement.tagName + ' ' + document.activeElement.className) });
          if (!kept) await row.focus();
        }
        check(name + ' twice leaves ' + head + ' as it was', (await row.getAttribute('aria-expanded')) === was);
        // Held down: Playwright sends a repeated keydown for each further down() before the up().
        for (let i = 0; i < 6; i++) await page.keyboard.down(key);
        await page.keyboard.up(key); await page.waitForTimeout(150);
        const held = await row.getAttribute('aria-expanded');
        check(name + ' held down on ' + head + ' folds or opens it once', held !== was, { was, held });
        await row.focus(); await page.keyboard.press(key); await page.waitForTimeout(150);
        if ((await row.getAttribute('aria-expanded')) !== was) await row.click();
      }
    }
    // A mouse click is as before: the list is built again and the map takes the keyboard.
    await page.locator('#catalog .sub-head[data-sub="pre:Dungeon"]').click(); await page.waitForTimeout(100);
    check('a mouse click on a heading still hands the keyboard to the map', await G(() => document.activeElement === document.getElementById('cv')), await G(() => document.activeElement.tagName + ' ' + document.activeElement.className));
    const search = async (q) => { await page.locator('#catalogSearch').fill(q); await page.waitForTimeout(200); return G(() => [...document.querySelectorAll('#catalog .cat-item.pre')].map((b) => b.dataset.prefabId).sort()); };
    const sewer = await search('sewer');
    check('a search for "sewer" finds the Sewer junction and the four rooms made for Sewers', JSON.stringify(sewer) === JSON.stringify(['pump_house', 'sewer_cistern', 'sewer_hideout', 'sewer_junction', 'sewer_outfall']), sewer);
    check('the count says how many', (await page.locator('#catalogCount').textContent()) === '5 of ' + (await G(() => Gridwalk.Library.PREFABS.length)), await page.locator('#catalogCount').textContent());
    const crypt = await search('crypt');
    check('a search for "crypt" still finds every crypt room', ['crypt_chamber', 'crypt_chapel', 'robbed_crypt', 'sealed_crypt'].every((id) => crypt.includes(id)), crypt);
    const manor = await search('manor');
    check('a search for "manor" finds the Haunted manor rooms, none of which says manor', ['manor_foyer', 'manor_gallery', 'manor_parlour'].every((id) => manor.includes(id)) && manor.length === 3, manor);
    // A setting's name counts from the start of a word only, so two letters from the middle of one do not fill the list.
    const mid = await search('ewer');
    check('letters from the middle of a setting name add nothing', JSON.stringify(mid) === JSON.stringify(['sewer_junction']), mid);
    const wizard = await search('wizard');
    check('a search for "wizard" finds the study and the three rooms made for the Wizard\'s tower', JSON.stringify(wizard) === JSON.stringify(['tower_library', 'tower_observatory', 'tower_workshop', 'wizard_study']), wizard);
    // People leave the apostrophe out, and a tablet types a curly one. The searches do not look at apostrophes.
    const same = async (find, ways, want) => { for (const q of ways) { const got = await find(q); check('a search for "' + q + '" finds the same ' + want.length, JSON.stringify(got) === JSON.stringify(want), got); } };
    await same(search, ["wizard's tower", 'wizards tower', 'wizard\u2019s tower', 'wizard\u2018s tower'], ['tower_library', 'tower_observatory', 'tower_workshop']);
    await same(search, ["wizard's study", 'wizards study', 'wizard\u2019s study'], ['wizard_study']);
    await search('dragon\u2019s den');
    check('a search that finds nothing repeats what was typed', (await page.locator('#catalog .hint').last().textContent()).includes('"dragon\u2019s den"'), await page.locator('#catalog').textContent());
    // Words that neither a name nor a setting holds (src/core/search-words.ts).
    for (const [q, ids] of [['ruins', ['desert_court', 'desert_dig', 'desert_gate']], ['mushroom', ['cave_grove']], ['spider', ['cave_hollow']], ['winter', ['winter_cache', 'winter_camp', 'winter_lake']]]) {
      const got = await search(q);
      check('a search for "' + q + '" finds ' + ids.join(', '), ids.every((id) => got.includes(id)), got);
    }
    const lighthouse = await search('lighthouse');
    check('the telescope, which two settings share, puts no tower room under "lighthouse"', lighthouse.length >= 1 && lighthouse.every((id) => id.startsWith('lighthouse_')), lighthouse);
    // The object search follows the same rule: the name of the one setting a piece is made for. It also looks in the piece's tooltip.
    await page.locator('#catalogSearch').fill(''); await page.click('#rail .ri[data-tool="object"]'); await page.waitForTimeout(300);
    const things = async (q) => { await page.locator('#catalogSearch').fill(q); await page.waitForTimeout(200); return G(() => [...new Set([...document.querySelectorAll('#catalog .cat-item')].map((b) => b.dataset.typeId))].sort()); };
    const towerPieces = ['book_stacks', 'crystal_ball', 'magic_mirror', 'orrery', 'scroll_rack', 'specimen_tank', 'star_map', 'unfinished_golem'];
    const sewerPieces = ['channel_weir', 'drain_mouth', 'floor_grate', 'flotsam', 'outfall_pipe', 'pipe_manifold', 'pump_cylinder', 'refuse_heap', 'scum_patch', 'silt_fan', 'sludge_vat', 'sluice_wheel'];
    for (const [q, want] of [['wizard', towerPieces], ['tower', towerPieces], ['sewer', sewerPieces], ['ewer', []], ['scry', ['crystal_ball']], ['tome', ['book_stacks']]]) {
      const got = await things(q);
      check('an object search for "' + q + '" finds ' + (want.length ? 'exactly its ' + want.length : 'nothing'), JSON.stringify(got) === JSON.stringify(want), got);
    }
    for (const [q, ids] of [['ruin', ['broken_column', 'buried_head', 'dig_hoist', 'half_buried_wall', 'jackal_statue', 'pot_shards', 'sand_drift', 'stone_stele']], ['rubbish', ['flotsam', 'refuse_heap']], ['mushroom', ['mushrooms', 'puffballs', 'shelf_fungus']]]) {
      const got = await things(q);
      check('an object search for "' + q + '" finds ' + ids.join(', '), ids.every((id) => got.includes(id)), got);
    }
    await same(things, ["wizard's tower", 'wizards tower', 'wizard\u2019s tower', 'Wizards Tow'], towerPieces);
    // Seven of the eight names fit on one line of their tile. "Unfinished golem" takes two, as many older names do.
    await things('wizard');
    const wrapped = await G(() => [...document.querySelectorAll('#catalog .cat-item[data-type-id] span')].filter((s) => { const r = document.createRange(); r.selectNodeContents(s); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1; }).map((s) => s.textContent));
    check('the name "Book stacks" fits on one line of its tile', !wrapped.includes('Book stacks') && !(await G(() => Gridwalk.Model.CATALOG_BY_ID.book_stacks.name.split(' ').length > 2)), wrapped);
    // The two small things for the ground (#40) are found by the words a DM would try, and their names fit on one line.
    for (const [q, id] of [['rubble', 'rubble_scatter'], ['stones', 'rubble_scatter'], ['leaves', 'leaf_scatter'], ['leaf litter', 'leaf_scatter']]) {
      const got = await things(q), lines = await G(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#catalog .cat-item[data-type-id] span')); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; });
      check('an object search for "' + q + '" finds ' + id + ', with its name on one line', JSON.stringify(got) === JSON.stringify([id]) && lines === 1, [got, lines]);
    }
    // The names of the eight newer Sewers pieces fit on their tiles: one line each.
    await things('sewer');
    const broken = await G((ids) => ids.filter((id) => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#catalog .cat-item[data-type-id="' + id + '"] span')); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1; }), ['floor_grate', 'pipe_manifold', 'refuse_heap', 'drain_mouth', 'channel_weir', 'scum_patch', 'flotsam', 'sludge_vat']);
    check('each of the eight newer Sewers names fits on one line of its tile', broken.length === 0, broken);
    const lair = await things("dragon's lair");
    check('an object search for "dragon\'s lair" finds the objects made for it', lair.length >= 1, lair);
    await same(things, ['dragons lair', 'dragon\u2019s lair'], lair);
    await things("'");
    check('an apostrophe alone hides nothing', (await page.locator('#catalogCount').textContent()) === String(await G(() => Gridwalk.Model.CATALOG.length)), await page.locator('#catalogCount').textContent());
    check('no console errors (keyboard and search)', errors.length === 0, errors);
    await page.context().close();
  }
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all library-row checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
