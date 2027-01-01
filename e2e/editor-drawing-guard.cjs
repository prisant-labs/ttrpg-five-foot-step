// One object whose drawing throws must not blank the 2D map (issue #347). The script replaces one icon in the built editor and checks that the object shows the
// "unknown" placeholder, that everything else is drawn, that the canvas state is put back (also after the drawing's own nested save() calls), that the error is logged
// once for each kind, that no copy of the failed drawing is kept, that the object can still be deleted, and that every way of drawing a map goes through the guard. Pixels are compared inside one page.
// Run `npm run build` first. Prints PASS/FAIL lines and exits non-zero on any failure. E2E_BROWSER picks chromium (default), firefox or webkit.
// GUARD_ONLY runs the checks whose name matches this pattern.
const E2E = require('./browser.cjs');

let failed = 0;
const report = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + JSON.stringify(detail) + ')'));
  if (!ok) failed++;
};

/** In the page: the test map, pixel reading and the drawings that throw. */
function helpers() {
  const G = window.Gridwalk, M = G.Model, R = G.Render2D, PX = 40;
  const T = (window.T = { PX, real: { table: R.ICONS.table, statue: R.ICONS.statue, unknown: R.ICONS.unknown } });
  /** A 10 by 8 stone floor. The two tables come first, so every other object is drawn after a failed one; the second table is turned 45 degrees, which is drawn straight and not from a kept copy. */
  T.map = (opts) => {
    const map = M.makeMap({ settingId: 'dungeon', width: 10, height: 8 }), L = map.levels[0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 10; x++) L.cells[y][x] = M.makeCell('stone');
    const put = (type, x, y, rotation) => { const o = M.makeObject(type, x, y); if (rotation) o.rotation = rotation; L.objects.push(o); return o; };
    put('table', 1, 1); if (!opts || !opts.kitOnly) put('table', 4, 2, 45);
    put('statue', 7, 1); put('pillar', 8, 3); put('chest', 2, 5); put('goblin', 5, 5);
    return map;
  };
  /** The squares a table can mark, its shadow and its turn included, as [x0, y0, x1, y1] in squares. */
  T.boxes = (L) => L.objects.filter((o) => o.typeId === 'table').map((o) => {
    const [w, h] = M.effSize(o), cx = o.x + w / 2, cy = o.y + h / 2, turned = (o.rotation || 0) % 90 !== 0, hw = (turned ? Math.hypot(w, h) / 2 : w / 2) + 0.3, hh = (turned ? Math.hypot(w, h) / 2 : h / 2) + 0.3;
    return [cx - hw, cy - hh, cx + hw, cy + hh];
  });
  T.data = (cv) => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  /** How many pixels of two pictures differ, inside and outside the given squares. */
  T.diff = (a, b, width, boxes, z, ox, oy) => {
    let inside = 0, outside = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) continue;
      const px = (i / 4) % width, py = Math.floor(i / 4 / width);
      if (boxes.some((q) => px >= ox + q[0] * z && px < ox + q[2] * z && py >= oy + q[1] * z && py < oy + q[3] * z)) inside++; else outside++;
    }
    return { inside, outside };
  };
  /** A drawing that saves several times, turns, moves, clips to almost nothing and fades, and then throws. ink: what it paints first. */
  T.breakIcon = (name, ink) => {
    T.calls = 0;
    R.ICONS[name] = (c, w, h) => {
      T.calls++;
      if (ink) { c.fillStyle = '#ff0000'; c.fillRect(0, 0, w, h); }
      c.save(); c.translate(3, 2); c.rotate(1); c.save(); c.beginPath(); c.rect(0, 0, 0.01, 0.01); c.clip(); c.save(); c.globalAlpha = 0.1; c.globalCompositeOperation = 'destination-over';
      throw new Error('planted');
    };
    R.kit.cache.clear(); // or the good copy of an earlier draw would be used and the planted drawing never called
  };
  T.mend = (name) => { R.ICONS[name] = T.real[name]; };
  T.picture = (map, styleId) => R.renderToCanvas(map, map.levels[0], PX, { styleId });
  /** A canvas that shows its state: a turned-on transform, alpha and line width of the caller's own. after(): whether they are still there and nothing is clipped away. */
  T.watched = () => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 200;
    const c = cv.getContext('2d'); c.setTransform(40, 0, 0, 40, 3, 5); c.globalAlpha = 0.8; c.lineWidth = 0.25;
    const after = () => {
      const m = c.getTransform(), kept = { transform: [m.a, m.b, m.c, m.d, m.e, m.f].join(), alpha: Math.round(c.globalAlpha * 100) / 100, width: c.lineWidth, mode: c.globalCompositeOperation, dash: c.lineDashOffset };
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, 200, 200);
      const d = c.getImageData(0, 0, 200, 200).data; let clipped = 0; for (let i = 0; i < d.length; i += 4) if (d[i] || d[i + 1] || d[i + 2] || d[i + 3] !== 255) clipped++;
      return { ...kept, clipped };
    };
    return { cv, c, after, want: { transform: '40,0,0,40,3,5', alpha: 0.8, width: 0.25, mode: 'source-over', dash: 0, clipped: 0 } };
  };
  /** Pixels of the placeholder's own colour, to within a little. */
  T.magenta = (cv) => { const d = T.data(cv); let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 196) < 8 && Math.abs(d[i + 1] - 79) < 8 && Math.abs(d[i + 2] - 181) < 8) n++; return n; };
}

(async () => {
  const browser = await E2E.launch(['--disable-gpu', '--disable-accelerated-2d-canvas']);
  const open = [], started = Date.now();
  try {
    let logs = [], uncaught = [];
    async function fresh() {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
      open.push(ctx);
      const page = await ctx.newPage(); page.setDefaultTimeout(10000);
      page.on('console', (m) => { if (!E2E.ignoreConsole(m) && m.type() === 'error') logs.push(m.text()); });
      page.on('pageerror', (e) => uncaught.push(e.message));
      await E2E.openEditor(page);
      await page.click('#new-create'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
      await page.evaluate(helpers);
      return page;
    }
    const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const count = (start) => logs.filter((t) => t.startsWith(start)).length;
    const checks = [], add = (name, fn) => checks.push({ name, fn });

    add('1. the picture export draws the rest of the map, in all five looks', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => Object.fromEntries(['tactical', 'parchment', 'painted', 'print', 'inkwash'].map((look) => {
        const map = T.map(), boxes = T.boxes(map.levels[0]), good = T.picture(map, look), a = T.data(good);
        T.breakIcon('table'); const bad = T.picture(map, look), calls = T.calls; T.mend('table'); Gridwalk.Render2D.kit.cache.clear();
        const m = Gridwalk.Render2D.STYLES[look].sketch ? T.PX : 0;
        return [look, { calls, ...T.diff(a, T.data(bad), bad.width, boxes, T.PX, m, m) }];
      })));
      for (const look of Object.keys(r)) report(name + ': ' + look + ' differs only where the two tables stand', r[look].calls >= 2 && r[look].inside > 0 && r[look].outside === 0, r[look]);
    });

    add('2. the placeholder is exactly what an unknown object shows, so the state is put back', async (name) => {
      const page = await fresh();
      // Print and Parchment cast no object shadows, so there the whole picture must be byte for byte the one with two unknown objects in the tables' places.
      const r = await page.evaluate(() => Object.fromEntries(['parchment', 'print'].map((look) => {
        const map = T.map(), L = map.levels[0], boxes = T.boxes(L);
        T.breakIcon('table'); const bad = T.picture(map, look); T.mend('table');
        for (const o of L.objects) if (o.typeId === 'table') o.typeId = 'no_such_object';
        const want = T.picture(map, look), m = Gridwalk.Render2D.STYLES[look].sketch ? T.PX : 0;
        return [look, T.diff(T.data(want), T.data(bad), bad.width, boxes, T.PX, m, m)];
      })));
      for (const look of Object.keys(r)) report(name + ': ' + look, r[look].inside === 0 && r[look].outside === 0, r[look]);
    });

    add('3. what a failed drawing had painted is not kept', async (name) => {
      const page = await fresh();
      // The table is painted into a copy first; a copy that failed half way is thrown away, so none of its red reaches the map.
      const r = await page.evaluate(() => {
        const map = T.map({ kitOnly: true }), L = map.levels[0], boxes = T.boxes(L);
        T.breakIcon('table', true); const bad = T.picture(map, 'print'), entries = Gridwalk.Render2D.kit.cache.stats().entries; T.picture(map, 'print'); const calls = T.calls, again = Gridwalk.Render2D.kit.cache.stats().entries;
        T.mend('table'); L.objects[0].typeId = 'no_such_object'; const want = T.picture(map, 'print');
        return { calls, entries, again, ...T.diff(T.data(want), T.data(bad), bad.width, boxes, T.PX, 0, 0) };
      });
      report(name, r.calls === 2 && r.entries === r.again && r.inside === 0 && r.outside === 0, r);
    });

    add('4. the map on screen, the log and the mended drawing', async (name) => {
      const page = await fresh();
      await page.evaluate(() => { const E = Gridwalk.Editor; E.setMap(T.map()); E.setTool('select'); E.fitView(); });
      await settle(page);
      await page.evaluate(() => { const cv = document.getElementById('cv'), v = Gridwalk.Editor.state.view; T.good = T.data(cv); T.view = [v.zoom, v.ox, v.oy]; T.cv = cv; });
      const before = logs.length;
      await page.evaluate(() => { T.breakIcon('table'); Gridwalk.Editor.dirtyAll(); });
      await settle(page);
      const bad = await page.evaluate(() => T.diff(T.good, T.data(T.cv), T.cv.width, T.boxes(Gridwalk.Editor.level()), ...T.view));
      report(name + ': the live map differs only where the two tables stand', bad.inside > 0 && bad.outside === 0, bad);
      for (let i = 0; i < 3; i++) { await page.evaluate(() => Gridwalk.Editor.dirtyAll()); await settle(page); }
      const calls = await page.evaluate(() => T.calls);
      report(name + ': eight or more failed draws log one line for the table', calls >= 8 && count('object drawing failed: table') === 1 && logs.length === before + 1, { calls, logs: logs.slice(before) });
      await page.evaluate(() => { T.breakIcon('statue'); Gridwalk.Editor.dirtyAll(); });
      await settle(page);
      report(name + ': another kind of object logs its own line', count('object drawing failed: statue') === 1 && logs.length === before + 2, logs.slice(before));
      await page.evaluate(() => { T.mend('table'); T.mend('statue'); Gridwalk.Editor.dirtyAll(); }); // no cache.clear(): a kept bad copy would show here
      await settle(page);
      const mended = await page.evaluate(() => T.diff(T.good, T.data(T.cv), T.cv.width, [], ...T.view));
      report(name + ': the next redraw of a mended drawing shows the map as it was', mended.outside === 0, mended);
      // The DM can still find the object and take it off the map.
      const at = await page.evaluate(() => { T.breakIcon('table'); Gridwalk.Editor.dirtyAll(); const v = Gridwalk.Editor.state.view, r = T.cv.getBoundingClientRect(); return [r.left + v.ox + 1.5 * v.zoom, r.top + v.oy + 1.5 * v.zoom]; });
      await page.mouse.click(at[0], at[1]); await page.keyboard.press('Delete'); await settle(page);
      const left = await page.evaluate(() => Gridwalk.Editor.level().objects.filter((o) => o.typeId === 'table').length);
      report(name + ': the placeholder can be clicked and deleted', left === 1, left);
    });

    add('5. a drawing that fails once is drawn again', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const R = Gridwalk.Render2D, map = T.map();
        const scene = { map, level: map.levels[0], pxPerCell: 40, originX: 0, originY: 0, dpr: 1, styleId: 'tactical', showGrid: true, showLight: false, overlay: {} };
        const frame = (cache) => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 320; cache.present(cv.getContext('2d'), 400, 320, scene, null, false); return T.data(cv); };
        R.kit.cache.clear(); const want = frame(R.createCache());
        let once = 1; R.ICONS.table = (c, w, h) => { if (once) { once = 0; throw new Error('planted'); } T.real.table(c, w, h); }; R.kit.cache.clear();
        const cache = R.createCache(), first = frame(cache), second = frame(cache);
        T.mend('table');
        return { first: T.diff(want, first, 400, [], 1, 0, 0).outside, second: T.diff(want, second, 400, [], 1, 0, 0).outside };
      });
      report(name, r.first > 0 && r.second === 0, r);
    });

    add('6. the caller\'s canvas state is left as it was', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const R = Gridwalk.Render2D, o = Gridwalk.Model.makeObject('table', 1, 1); o.rotation = 45; // drawn straight onto the caller's canvas
        const w = T.watched(); T.breakIcon('table'); R.stamp(w.c, o); T.mend('table');
        const out = { object: w.after(), want: w.want, magenta: T.magenta(w.cv) };
        // A creature's figure that throws inside its own nested save() calls must leave no clip or turn behind either.
        const f = T.watched(), saved = R.kit.FIGS.humanoid, before = R.kit.figFails();
        R.kit.FIGS.humanoid = Object.assign(() => { const c = f.c; c.save(); c.translate(5, 5); c.save(); c.beginPath(); c.rect(0, 0, 0.01, 0.01); c.clip(); c.save(); c.globalAlpha = 0.1; throw new Error('planted figure'); }, { crop: saved.crop });
        try { R.ICONS[Gridwalk.Model.CATALOG_BY_ID.goblin.icon2d](f.c, 1, 1); } finally { R.kit.FIGS.humanoid = saved; }
        out.creature = f.after(); out.counted = R.kit.figFails() - before;
        return out;
      });
      report(name + ': after an object', JSON.stringify(r.object) === JSON.stringify(r.want), r);
      report(name + ': after a creature, which is still counted', JSON.stringify(r.creature) === JSON.stringify(r.want) && r.counted === 1, r);
    });

    add('7. every way of drawing goes through the guard', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const R = Gridwalk.Render2D, map = T.map(), L = map.levels[0], out = {};
        const canvas = () => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 320; return cv; };
        const scene = { map, level: L, pxPerCell: 40, originX: 0, originY: 0, dpr: 1, styleId: 'tactical', showGrid: true, showLight: false, overlay: {} };
        const ghost = { ...scene, overlay: { ghost: { typeId: 'table', x: 6, y: 6, w: 2, h: 1, rotation: 0 } } };
        const ways = {
          'draw (Home pictures and previews)': (cv) => R.draw(cv.getContext('2d'), 400, 320, scene),
          'drawTile (print pages and TV mode)': (cv) => R.drawTile(cv.getContext('2d'), scene, { x: 0, y: 0, w: 400, h: 320 }, true),
          'drawOverlay ghost (the object about to be placed)': (cv) => R.drawOverlay(cv.getContext('2d'), 400, 320, ghost),
          'thumb (object list and inspector)': (cv) => R.thumb(cv, Gridwalk.Model.CATALOG_BY_ID.table, 'dungeon'),
          'stamp (floor marks in Walk)': (cv) => { const c = cv.getContext('2d'); c.setTransform(40, 0, 0, 40, 0, 0); R.stamp(c, L.objects[0]); },
        };
        for (const key of Object.keys(ways)) {
          const cv = canvas();
          T.breakIcon('table');
          try { ways[key](cv); out[key] = { calls: T.calls, magenta: T.magenta(cv) }; } catch (e) { out[key] = { threw: e.message }; }
          T.mend('table'); R.kit.cache.clear();
        }
        T.breakIcon('table');
        try { const cv = T.picture(map, 'tactical'); out['renderToCanvas (PNG export, handouts, prebuilt stamp preview, minimap)'] = { calls: T.calls, magenta: T.magenta(cv) }; } catch (e) { out['renderToCanvas'] = { threw: e.message }; }
        T.mend('table');
        return out;
      });
      for (const way of Object.keys(r)) report(name + ': ' + way, r[way].calls > 0 && r[way].magenta > 0, r[way]);
    });

    add('8. Print and TV mode, opened from the File menu', async (name) => {
      const page = await fresh();
      await page.evaluate(() => Gridwalk.Editor.setMap(T.map()));
      // Of the pixels the good map draws over its background (the commonest colour), the share that differs with the broken table. A blank map gives nearly all of them.
      const changed = async (menu, ready, canvas, before) => {
        const shoot = async () => {
          await page.click('#btnFile'); await page.click(menu); await page.waitForSelector(before || ready);
          if (before) await page.click(before);
          await page.waitForSelector(ready); await settle(page); await settle(page);
          const d = await page.evaluate((q) => { const cv = document.querySelector(q); return { url: cv.toDataURL(), w: cv.width, h: cv.height }; }, canvas);
          await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
          return d;
        };
        const good = await shoot();
        await page.evaluate(() => T.breakIcon('table'));
        const bad = await shoot();
        const calls = await page.evaluate(() => { const n = T.calls; T.mend('table'); Gridwalk.Render2D.kit.cache.clear(); return n; });
        const share = await page.evaluate(async ([a, b]) => {
          const load = async (u) => { const img = new Image(); img.src = u; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; cv.getContext('2d').drawImage(img, 0, 0); return T.data(cv); };
          const x = await load(a.url), y = await load(b.url), key = (d, i) => (d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3], seen = new Map();
          for (let i = 0; i < x.length; i += 4) seen.set(key(x, i), (seen.get(key(x, i)) || 0) + 1);
          const back = [...seen].sort((p, q) => q[1] - p[1])[0][0]; let drawn = 0, n = 0;
          for (let i = 0; i < x.length; i += 4) { if (key(x, i) !== back) drawn++; if (key(x, i) !== key(y, i) && key(x, i) !== back) n++; }
          return a.w === b.w && a.h === b.h && drawn ? n / drawn : 1;
        }, [good, bad]);
        return { calls, share };
      };
      const print = await changed('#btnPrintMap', '#print-preview', '#print-preview canvas, canvas#print-preview');
      report(name + ': the print preview shows the map with two placeholders', print.calls >= 2 && print.share > 0 && print.share < 0.2, print);
      // The first time, TV mode asks for the bank card; the second time it opens on the map. Two calls or more: the drawing went on past the first table.
      await page.click('#btnFile'); await page.click('#btnTvMode'); await page.click('#tv-done'); await settle(page); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
      const tv = await changed('#btnTvMode', '#tv-map', '#tv-map');
      report(name + ': TV mode shows the map with two placeholders', tv.calls >= 2 && tv.share > 0 && tv.share < 0.2, tv);
    });

    add('9. a placeholder that throws too still leaves the map', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const map = T.map(), boxes = T.boxes(map.levels[0]), good = T.picture(map, 'tactical'), a = T.data(good);
        T.breakIcon('table'); T.breakIcon('unknown'); const bad = T.picture(map, 'tactical'); T.picture(map, 'tactical'); T.mend('table'); T.mend('unknown');
        return T.diff(a, T.data(bad), bad.width, boxes, T.PX, 0, 0);
      });
      report(name, r.inside > 0 && r.outside === 0 && count('placeholder failed: table') === 1, { ...r, logs: count('placeholder failed: table') });
    });

    add('10. a drawing that throws with 150 saves open, straight on the map', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const map = T.map(), boxes = T.boxes(map.levels[0]), good = T.picture(map, 'tactical'), a = T.data(good); // the second table is turned 45 degrees, so it is not painted into a copy first
        Gridwalk.Render2D.ICONS.table = (c) => { for (let i = 0; i < 150; i++) { c.save(); c.translate(0.01, 0); } c.beginPath(); c.rect(0, 0, 0.01, 0.01); c.clip(); throw new Error('planted'); };
        Gridwalk.Render2D.kit.cache.clear(); const bad = T.picture(map, 'tactical'); T.mend('table');
        return T.diff(a, T.data(bad), bad.width, boxes, T.PX, 0, 0);
      });
      report(name, r.inside > 0 && r.outside === 0, r);
    });

    add('11. the self-check in Help names an object whose drawing throws', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const failed = () => Gridwalk.IO.selfCheck().filter((x) => !x.ok).map((x) => x.name + ': ' + x.detail);
        const healthy = failed(); T.breakIcon('statue'); const broken = failed(); T.mend('statue'); Gridwalk.Render2D.kit.cache.clear();
        return { healthy, broken };
      });
      report(name, !r.healthy.length && r.broken.length === 1 && /^Every object draws: .*statue: planted/.test(r.broken[0]), r);
    });

    add('12. every kind of object draws at every size from 1 by 1 to 4 by 4 squares, and as a strip of 20, in every look', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        const { Model: M, Render2D: R } = Gridwalk, map = M.makeMap({ settingId: 'dungeon', width: 20, height: 20 }), L = map.levels[0], bad = [];
        const sizes = [[1, 20], [20, 1]]; for (let w = 1; w <= 4; w++) for (let h = 1; h <= 4; h++) sizes.push([w, h]);
        let drawn = 0;
        for (const e of M.CATALOG) if (e.placement !== 'edge') for (const styleId of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
          // All sizes of a kind stand in one picture. Only when that throws is each size drawn by itself, to name it.
          const all = sizes.map(([w, h]) => Object.assign(M.makeObject(e.typeId, 0, 0), { w, h })), draw = (objects) => { L.objects = objects; R.renderToCanvas(map, L, 8, { styleId, showGrid: false, labels: false }); };
          try { draw(all); } catch (err) { for (const o of all) try { draw([o]); } catch (one) { bad.push(e.typeId + ' ' + o.w + 'x' + o.h + ' ' + styleId + ': ' + one.message.slice(0, 80)); } }
          drawn += all.length;
        }
        return { drawn, bad: bad.slice(0, 8), n: bad.length };
      });
      report(name, r.drawn > 20000 && r.n === 0, r);
    });

    add('13. an object that is made smaller stays inside its squares', async (name) => {
      const page = await fresh();
      const r = await page.evaluate(() => {
        // The older kinds whose drawing is wider than a small size. A new kind has to fit, or it would cover the squares beside it, and what stands there.
        const { Model: M, Render2D: R } = Gridwalk, KNOWN = new Set(['banquet_table', 'bier', 'bonfire', 'burial_niches', 'cart', 'catapult', 'open_sarcophagus', 'orrery', 'ossuary_wall', 'outfall_pipe', 'pump_cylinder', 'silt_fan', 'unfinished_golem']), Z = 24, map = M.makeMap({ settingId: 'dungeon', width: 12, height: 12 }), L = map.levels[0], out = {};
        for (const row of L.cells) row.fill(M.makeCell('stone'));
        // Print draws no shadow. A line at the edge of a square may reach a little over it.
        const data = () => { const cv = R.renderToCanvas(map, L, Z, { styleId: 'print', showGrid: false, labels: false }); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
        const empty = data(), slack = Math.round(0.15 * Z);
        let tried = 0;
        for (const e of M.CATALOG) if (e.placement !== 'edge' && !e.creature) for (let w = 1; w <= e.footprint[0]; w++) for (let h = 1; h <= e.footprint[1]; h++) {
          if (w === e.footprint[0] && h === e.footprint[1]) continue;
          L.objects = [Object.assign(M.makeObject(e.typeId, 4, 4), { w, h })]; tried++;
          const d = data(); let n = 0;
          for (let y = 0; y < 12 * Z; y++) for (let x = 0; x < 12 * Z; x++) {
            if (x >= 4 * Z - slack && x < (4 + w) * Z + slack && y >= 4 * Z - slack && y < (4 + h) * Z + slack) continue;
            const i = (y * 12 * Z + x) * 4; if (d[i] !== empty[i] || d[i + 1] !== empty[i + 1] || d[i + 2] !== empty[i + 2]) n++;
          }
          if (n > 3) out[e.typeId] = Math.max(out[e.typeId] || 0, n);
        }
        return { tried, reach: Object.keys(out).filter((k) => !KNOWN.has(k)).map((k) => k + ' ' + out[k]), gone: [...KNOWN].filter((k) => !out[k]) };
      });
      report(name, r.tried > 100 && !r.reach.length && !r.gone.length, r);
    });

    const only = process.env.GUARD_ONLY ? new RegExp(process.env.GUARD_ONLY) : null;
    for (const c of checks) {
      if (only && !only.test(c.name)) continue;
      logs = []; uncaught = [];
      try { await c.fn(c.name); } catch (e) { report(c.name, false, e.message.split('\n')[0]); }
      const other = logs.filter((t) => !/^(object drawing failed|creature figure failed|placeholder failed): /.test(t));
      if (other.length || uncaught.length) report(c.name + ': no other error reaches the console', false, { other: other.slice(0, 3), uncaught: uncaught.slice(0, 3) });
      while (open.length) await open.pop().close();
    }
  } finally { await browser.close(); }
  console.log('\n' + (failed ? failed + ' check(s) failed' : 'all checks passed') + ' on ' + E2E.name + ' in ' + Math.round((Date.now() - started) / 1000) + ' s');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
