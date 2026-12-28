// Twelve maps to choose from (issue 405): in the New map window, with the Dungeon setting, the DM asks for a shape and picks a picture.
// Every search uses fresh random seeds, so this script checks rules that hold for every result, never one fixed result.
// The last part counts page elements after many searches. Only Chromium gives a script that count, so Firefox and WebKit skip it.
// Nothing here keeps an element handle (see editor-lighter-page.cjs). Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure.
const fs = require('fs');
const path = require('path');
const E2E = require('./browser.cjs');
const { WIDE, faults } = require('./text-fit.cjs');

const OUT = path.join(__dirname, 'out');
const HUB = /^([3-9]|\d\d) ways into an? \d+ by \d+ room(, and (a secret door|\d+ secret doors))?$/;
const LONG = /^\d+ squares of walking to the farthest room(, past (1 locked door|\d+ locked doors))?$/;
const SEED = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
  if (!ok) failed++;
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await E2E.launch();
  const errors = [];
  const started = Date.now();
  try {
    const open = async (viewport, touch) => {
      const context = await browser.newContext({ viewport, hasTouch: !!touch, acceptDownloads: true });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await E2E.openEditor(page);
      // Count the maps that are generated, to see whether a search is still running.
      await page.evaluate(() => { const G = window.Gridwalk.Generators, make = G.newMap; window.made = 0; G.newMap = (...a) => { window.made++; return make(...a); }; });
      return page;
    };
    const page = await open({ width: 1280, height: 800 });

    const pause = (ms) => page.waitForTimeout(ms);
    const status = () => page.locator('#shape-status').textContent();
    const found = () => page.waitForFunction(() => /found/.test(document.getElementById('shape-status').textContent));
    const closed = () => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const cards = (p = page) => p.evaluate(() => [...document.querySelectorAll('.shape-card')].map((c) => ({ seed: c.dataset.seed, why: c.querySelector('.shape-why').textContent.replace(/\u00a0/g, ' '), name: (c.getAttribute('aria-label') || '').replace(/\u00a0/g, ' ') })));
    const newMapWindow = async () => { await page.click('#btnFile'); await page.click('#btnNew'); await page.locator('.modal.picker').waitFor(); };
    const shaped = async (id) => { await page.click('#new-shape'); await page.click('.shape-choice[data-shape="' + id + '"]'); await found(); };
    const levels = () => page.evaluate(() => JSON.stringify(window.Gridwalk.Editor.state.map.levels));
    /** The pictures without their mark: how many pixels of the mark's colour each has, and the fewest that a mark of its size shows. */
    const marks = () => page.evaluate(() => [...document.querySelectorAll('.shape-card canvas')].map((cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let pink = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 255) + Math.abs(d[i + 1] - 31) + Math.abs(d[i + 2] - 107) < 40) pink++;
      return { pink, least: Math.max(cv.width, cv.height), size: cv.width + 'x' + cv.height };
    }).filter((m) => m.pink < m.least));
    const head = () => page.evaluate(() => document.querySelector('.picker-head h1').textContent + ' ' + document.querySelector('.picker-head p').textContent.replace(/\u00a0/g, ' '));
    /** Whether the generator goes quiet: no map is made in half a second. */
    const quiet = async () => { await pause(100); const before = await page.evaluate(() => window.made); await pause(500); return (await page.evaluate(() => window.made)) === before; };
    /** The most floor that two of the pictured maps share, under every turn and mirroring of the square map. */
    const closest = (seeds, size) => page.evaluate(([seeds, size]) => {
      const floors = seeds.map((s) => window.Gridwalk.Generators.newMap('dungeon', s, { levels: 1, width: size, height: size, density: 'normal', hazards: 'normal' }).levels[0].cells);
      let most = 0;
      floors.forEach((a, i) => floors.slice(i + 1).forEach((b) => {
        for (let t = 0; t < 8; t++) {
          let both = 0, either = 0;
          for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            let u = t & 1 ? y : x, v = t & 1 ? x : y;
            if (t & 2) u = size - 1 - u;
            if (t & 4) v = size - 1 - v;
            const p = !!a[y][x], q = !!b[v][u];
            if (p && q) both++;
            if (p || q) either++;
          }
          most = Math.max(most, both / either);
        }
      }));
      return most;
    }, [seeds, size]);

    /* 1. Where the choice is offered */
    const offered = () => page.locator('#new-shape').isVisible();
    report('1. The Dungeon setting offers a shape', await offered());
    await page.click('.picker-settings .setting-card[data-setting="tavern"]');
    const tavern = await offered();
    await page.click('#new-blank');
    const blank = await offered();
    await page.click('.picker-settings .setting-card[data-setting="dungeon"]');
    report('1. Another setting and a blank canvas offer none', !tavern && !blank && await offered(), { tavern, blank });

    /* 2. Nothing is chosen beforehand */
    const headBefore = await head();
    await page.click('#new-shape');
    const headShaping = await head();
    report('2. The head of the window says what is on screen', /^Pick a setting /.test(headBefore) && !/Pick a setting|Double-click/.test(headShaping) && /picture/.test(headShaping), headShaping);
    const start = await page.evaluate(() => ({
      pressed: [...document.querySelectorAll('.shape-choice')].map((b) => b.getAttribute('aria-pressed')), pictures: document.querySelectorAll('.shape-card').length,
      focus: document.activeElement.className, seedShown: !!document.getElementById('new-seed').offsetParent, createShown: !!document.getElementById('new-create').offsetParent, list: !!document.querySelector('.picker-settings').offsetParent,
      made: window.made,
    }));
    report('2. No shape is chosen beforehand, and nothing is searched', start.pressed.join() === 'false,false' && start.pictures === 0 && /shape-choice/.test(start.focus), start);
    report('2. The list, the seed and Create map make way', !start.seedShown && !start.createShown && !start.list);
    await page.click('#shape-back');
    report('2. Back to settings brings the head back', (await head()) === headBefore);
    report('2. Back to settings brings them back', await page.evaluate(() => !!document.getElementById('new-seed').offsetParent && !!document.getElementById('new-create').offsetParent && !!document.querySelector('.picker-settings').offsetParent && document.activeElement.id === 'new-shape'));

    /* 3. Twelve of each shape */
    const seen = [];
    await page.click('#new-shape');
    for (const [id, words] of [['hub', HUB], ['long', LONG]]) {
      await page.click('.shape-choice[data-shape="' + id + '"]');
      await found();
      const got = await cards();
      seen.push(...got.map((c) => c.seed));
      report('3. ' + id + ': twelve pictures, and the search says so', got.length === 12 && /^Twelve maps found/.test(await status()), got.length + ', ' + await status());
      report('3. ' + id + ': each says why it fits', got.every((c) => words.test(c.why)), got.find((c) => !words.test(c.why)) || got[0].why);
      report('3. ' + id + ': each picture carries its mark', (await marks()).length === 0, (await marks()).slice(0, 3));
      report('3. ' + id + ': each has a name for a screen reader', got.every((c, i) => c.name === 'Map ' + (i + 1) + '. ' + c.why), got[0].name);
      report('3. ' + id + ': each seed is an ordinary new one', got.every((c) => SEED.test(c.seed)) && new Set(got.map((c) => c.seed)).size === 12);
      const most = await closest(got.map((c) => c.seed), 30);
      report('3. ' + id + ': no two share more than 60 percent of their floor', most <= 0.6, most.toFixed(2));
      await page.screenshot({ path: path.join(OUT, 'shape-' + id + '-desktop.png') });
    }
    await page.click('#shape-more');
    await found();
    const others = (await cards()).map((c) => c.seed);
    report('3. Twelve others are twelve others', others.length === 12 && !others.some((s) => seen.includes(s)));
    seen.push(...others);
    report('3. No search repeats a seed of another', new Set(seen).size === seen.length, seen.length + ' seeds');

    /* 4. A picture opens the map it shows */
    const opens = async (label, width, height, density, hazards) => {
      await page.fill('#new-width', String(width)); await page.fill('#new-height', String(height));
      await page.selectOption('#new-density', density); await page.selectOption('#new-hazards', hazards);
      report('4. ' + label + ': the old pictures go at once when an option changes', (await cards()).length === 0 || (await cards()).every((c) => !others.includes(c.seed)));
      await pause(400); await found();
      const got = await cards();
      if (!got.length) { report('4. ' + label + ': there is a picture to click', false, await status()); return; }
      const at = got.length > 2 ? 2 : 0, seed = got[at].seed;
      await page.fill('#new-name', 'Typed by hand');
      const picture = await page.evaluate((i) => { const cv = document.querySelectorAll('.shape-card canvas')[i]; window.shot = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; return [cv.width, cv.height]; }, at);
      await page.locator('.shape-card').nth(at).click();
      await closed();
      const made = await levels(), mapSeed = await page.evaluate(() => [window.Gridwalk.Editor.state.map.seed, window.Gridwalk.Editor.state.map.name]);
      report('4. ' + label + ': the click makes a map of that seed, with the name typed', mapSeed[0] === seed && mapSeed[1] === 'Typed by hand', mapSeed);
      // The picture is this map drawn small, with a mark on top: nearly every pixel is the same.
      const same = await page.evaluate(([w]) => {
        const map = window.Gridwalk.Editor.state.map, L = map.levels[0];
        const cv = window.Gridwalk.Render2D.renderToCanvas(map, L, w / L.width, { styleId: 'tactical', showGrid: false, labels: false }), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - window.shot[i]) + Math.abs(d[i + 1] - window.shot[i + 1]) + Math.abs(d[i + 2] - window.shot[i + 2]) < 24) n++;
        delete window.shot;
        return n / (d.length / 4);
      }, picture);
      report('4. ' + label + ': the picture is that map', same > 0.85, same.toFixed(3));
      await newMapWindow();
      await page.click('.picker-settings .setting-card[data-setting="dungeon"]');
      await page.fill('#new-width', String(width)); await page.fill('#new-height', String(height));
      await page.selectOption('#new-density', density); await page.selectOption('#new-hazards', hazards);
      await page.fill('#new-seed', seed); await page.click('#new-create'); await closed();
      report('4. ' + label + ': typing that seed in the New map window gives the same map', (await levels()) === made);
    };
    await opens('40 by 25, sparse, no hazards', 40, 25, 'sparse', 'none');
    await newMapWindow(); await shaped('hub');
    await opens('30 by 30, busy, many hazards', 30, 30, 'busy', 'many');

    /* 5. A search stops */
    const big = async () => {
      await newMapWindow(); await page.fill('#new-width', '100'); await page.fill('#new-height', '100');
      await page.click('#new-shape'); await page.click('.shape-choice[data-shape="long"]');
      await page.waitForFunction((n) => window.made > n + 3, await page.evaluate(() => window.made));
    };
    await big(); await page.keyboard.press('Escape'); await closed();
    report('5. Closing the window ends the search', await quiet());
    await big(); await page.click('#shape-back');
    report('5. Back to settings ends the search', await quiet() && (await page.locator('.shape-card').count()) === 0);
    await page.keyboard.press('Escape'); await closed();
    await big(); await page.locator('.shape-card').first().click(); await closed();
    report('5. Making a map ends the search', await quiet());
    await big(); await page.click('.shape-choice[data-shape="hub"]'); await found();
    const mixed = await cards();
    report('5. Another shape ends the first search', mixed.length > 0 && mixed.every((c) => HUB.test(c.why)) && await quiet(), mixed.length + ' pictures');
    await page.keyboard.press('Escape'); await closed();

    /* 6. Where nothing fits */
    await newMapWindow();
    await page.fill('#new-width', '8'); await page.fill('#new-height', '8');
    await shaped('hub');
    report('6. A map too small for the shape says so, in one sentence, and stops', (await cards()).length === 0 && /^No map of this shape was found at this size\. Try a larger map\.$/.test((await status()).replace(/\u00a0/g, ' ')) && await quiet(), await status());
    await page.fill('#new-width', '15'); await page.fill('#new-height', '15');
    await pause(400); await found();
    const few = await cards(), said = (await status()).replace(/\u00a0/g, ' ');
    report('6. Fewer than twelve are shown with their number', few.length === 12 || (few.length === 0 ? /^No map/ : few.length === 1 ? /^Only one map of this shape was found at this size/ : new RegExp('^Only ' + few.length + ' maps of this shape were found at this size')).test(said), few.length + ': ' + said);
    await page.keyboard.press('Escape'); await closed();

    // A very narrow map: the picture is 20 pixels wide, and its mark must still be seen.
    await newMapWindow();
    await page.fill('#new-width', '5'); await page.fill('#new-height', '100'); await page.selectOption('#new-density', 'sparse');
    await shaped('long');
    const thin = (await cards()).length, unmarked = await marks();
    report('6. A very narrow map still shows each mark', thin > 0 && unmarked.length === 0, { pictures: thin, unmarked: unmarked.slice(0, 3) });
    await page.screenshot({ path: path.join(OUT, 'shape-long-narrow.png') });
    await page.keyboard.press('Escape'); await closed();
    // A main room cannot be had on so narrow a map, with furniture or without: the advice is size, not objects.
    await newMapWindow();
    await page.fill('#new-width', '5'); await page.fill('#new-height', '100');
    await shaped('hub');
    const narrow = (await status()).replace(/\u00a0/g, ' ');
    report('6. Where furniture is not the trouble, the advice does not blame it', (await cards()).length === 0 && narrow === 'No map of this shape was found at this size. Try a larger map.', narrow);
    await page.keyboard.press('Escape'); await closed();
    // Busy objects on a large map: furniture closes off a room on nearly every one, so the search gives up soon and says what helps.
    await newMapWindow();
    await page.fill('#new-width', '60'); await page.fill('#new-height', '60'); await page.selectOption('#new-density', 'busy');
    const madeBefore = await page.evaluate(() => window.made);
    await shaped('hub');
    const tried = (await page.evaluate(() => window.made)) - madeBefore, advice = (await status()).replace(/\u00a0/g, ' ');
    report('6. Busy objects on a large map: the search stops after 100 maps and names fewer objects', tried === 100 && (await cards()).length === 0
      && advice === 'Furniture closes off a room on most maps of this size, so no map was found. Try fewer objects or a smaller map.', { tried, advice });
    await page.setViewportSize({ width: 390, height: 844 });
    const narrowPlain = await page.evaluate(faults, '.shape-finds'), extra = await page.addStyleTag({ content: WIDE });
    const narrowWide = await page.evaluate(faults, '.shape-finds');
    await extra.evaluate((e) => e.remove()); await extra.dispose();
    report('6. That sentence leaves no word alone on a phone, also in wide letters', narrowPlain.length === 0 && narrowWide.length === 0, narrowPlain.concat(narrowWide).slice(0, 4));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.keyboard.press('Escape'); await closed();

    /* 7. The keyboard alone */
    await newMapWindow();
    await page.focus('#new-shape'); await page.keyboard.press('Enter');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); // the second shape
    await found();
    report('7. The keyboard reaches a shape', await page.evaluate(() => document.querySelector('.shape-choice[data-shape="long"]').getAttribute('aria-pressed') === 'true' && document.getElementById('shape-status').getAttribute('role') === 'status'));
    await page.keyboard.press('Tab'); // Twelve others
    await page.keyboard.press('Tab'); // the first picture
    const onCard = await page.evaluate(() => document.activeElement.dataset.seed || '');
    await page.keyboard.press('Enter'); await closed();
    report('7. Enter on a picture makes its map', !!onCard && (await page.evaluate(() => window.Gridwalk.Editor.state.map.seed)) === onCard, onCard);

    /* 8. Nothing about the choice is kept */
    await newMapWindow(); await shaped('hub');
    const shown = (await cards()).map((c) => c.seed), chosen = shown[0], rest = shown.slice(1);
    await page.locator('.shape-card').first().click(); await closed();
    // A new map is written to the browser's storage once it is edited: give it a name, and wait for the autosave.
    await page.evaluate(() => window.Gridwalk.Editor.setProp(null, 'name', 'Kept for the check'));
    await page.waitForFunction((s) => JSON.stringify(window.localStorage).includes(s), chosen);
    const download = page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    const saved = fs.readFileSync(await (await download).path(), 'utf8');
    await page.click('#btnShare');
    await page.waitForFunction(() => /#map=1\./.test(document.getElementById('share-link').value));
    // The link holds the map deflated: read it as written, and unpacked.
    const link = await page.evaluate(async () => {
      const text = document.getElementById('share-link').value, letters = text.split('#map=1.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(window.atob(letters), (c) => c.charCodeAt(0));
      return text + ' ' + await new window.Response(new window.Blob([bytes]).stream().pipeThrough(new window.DecompressionStream('deflate'))).text();
    });
    await page.keyboard.press('Escape'); await closed();
    const kept = await page.evaluate(async () => {
      const stores = [];
      for (const { name } of window.indexedDB.databases ? await window.indexedDB.databases() : [{ name: 'gridwalk-kept-maps' }]) {
        const db = await new Promise((ok, no) => { const q = window.indexedDB.open(name); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
        for (const store of db.objectStoreNames) stores.push(await new Promise((ok, no) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => ok(JSON.stringify(q.result)); q.onerror = () => no(q.error); }));
        db.close();
      }
      return { storage: JSON.stringify(window.localStorage) + JSON.stringify(window.sessionStorage), database: stores.join(' '), address: window.location.href, map: JSON.stringify(window.Gridwalk.Editor.state.map) };
    });
    const places = { ...kept, file: saved, link };
    for (const [where, text] of Object.entries(places)) {
      const leak = rest.filter((s) => text.includes(s));
      report('8. The other eleven seeds and the shape are not in the ' + where, text.length > 0 && leak.length === 0 && !/shape|main room|many ways|long walk/i.test(text), { leak, length: text.length });
    }
    report('8. The map and the file hold the chosen seed, as for any new map', places.map.includes(chosen) && places.file.includes(chosen) && places.storage.includes(chosen));

    /* 9. A phone, by touch */
    const phone = await open({ width: 390, height: 844 }, true);
    await phone.tap('#new-shape');
    await phone.tap('.shape-choice[data-shape="hub"]');
    await phone.waitForFunction(() => /found/.test(document.getElementById('shape-status').textContent));
    const fit = await phone.evaluate(() => {
      const box = document.querySelector('.modal.picker'), list = [...document.querySelectorAll('.shape-card')].map((c) => c.getBoundingClientRect());
      return { wide: box.scrollWidth - box.clientWidth, columns: new Set(list.map((r) => Math.round(r.left))).size, outside: list.filter((r) => r.left < 0 || r.right > window.innerWidth).length };
    });
    report('9. At 390 by 844 the pictures are in two columns, and nothing sticks out', fit.wide <= 0 && fit.columns === 2 && fit.outside === 0, fit);
    await phone.screenshot({ path: path.join(OUT, 'shape-hub-phone.png') });
    for (const [p, size] of [[phone, { width: 390, height: 844 }], [phone, { width: 1280, height: 800 }]]) {
      for (const id of ['hub', 'long']) {
        await p.setViewportSize(size);
        await p.locator('.shape-choice[data-shape="' + id + '"]').click();
        await p.waitForFunction(() => /found/.test(document.getElementById('shape-status').textContent));
        const plain = await p.evaluate(faults, '.shape-finds, .picker-head');
        const style = await p.addStyleTag({ content: WIDE });
        const wide = await p.evaluate(faults, '.shape-finds, .picker-head');
        await style.evaluate((s) => s.remove()); await style.dispose();
        report('9. ' + id + ' at ' + size.width + ': no line holds one word alone, also in wide letters', plain.length === 0 && wide.length === 0, plain.concat(wide).slice(0, 4));
      }
    }
    const card = phone.locator('.shape-card').first(), tapped = await card.getAttribute('data-seed');
    await phone.setViewportSize({ width: 390, height: 844 });
    await card.tap();
    await phone.waitForFunction(() => document.getElementById('modalRoot').hidden);
    report('9. A tap on a picture makes its map', (await phone.evaluate(() => window.Gridwalk.Editor.state.map.seed)) === tapped);
    await phone.context().close();

    /* 10. Nothing stays behind */
    if (!E2E.isChromium) E2E.skip('the count of page elements and listeners after many searches', 'only Chromium gives a script this count');
    else {
      const cdp = await page.context().newCDPSession(page);
      const count = async () => {
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150)))));
        await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
        const c = await cdp.send('Memory.getDOMCounters');
        const kit = await page.evaluate(() => window.Gridwalk.Render2D.kit.cache.stats().entries);
        return { nodes: c.nodes, listeners: c.jsEventListeners, kit };
      };
      // Each round: the window, one search, and another way of ending it. The same map is put back, so only the searches add up.
      const ends = [
        async () => { await page.keyboard.press('Escape'); await closed(); },
        async () => { await page.click('#shape-back'); await page.keyboard.press('Escape'); await closed(); },
        async () => { await page.locator('.shape-card').first().click(); await closed(); },
        async () => { await page.selectOption('#new-density', 'sparse'); await page.keyboard.press('Escape'); await closed(); },
        async () => { await page.mouse.click(4, 4); await closed(); },
      ];
      const round = async (i) => {
        await newMapWindow();
        await shaped(i % 2 ? 'long' : 'hub');
        await ends[i % ends.length]();
        await newMapWindow(); await page.click('.picker-settings .setting-card[data-setting="dungeon"]');
        await page.fill('#new-seed', 'lighter'); await page.click('#new-create'); await closed();
      };
      for (let i = 0; i < 5; i++) await round(i);
      const before = await count();
      for (let i = 5; i < 20; i++) await round(i);
      const after = await count();
      // The editor keeps small pictures of objects to draw with again, at most 600. Chromium counts each as an element, so they are taken out.
      const own = (c) => c.nodes - c.kit;
      const said = 'after 5 searches ' + JSON.stringify(before) + ', after 20 ' + JSON.stringify(after);
      report('10. Page elements level off over 20 searches', own(after) <= own(before) * 1.05 && after.kit <= 600, said);
      report('10. Event listeners level off over 20 searches', after.listeners <= before.listeners * 1.05, said);
      report('10. Nothing is still searching', await quiet());
    }

    report('no console or page error', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : undefined);
  } catch (e) {
    report('the script ran to its end', false, e.message.split('\n').slice(0, 6).join(' / '));
  } finally {
    await browser.close();
  }
  console.log('took ' + Math.round((Date.now() - started) / 1000) + ' s');
  process.exit(failed ? 1 : 0);
})();
