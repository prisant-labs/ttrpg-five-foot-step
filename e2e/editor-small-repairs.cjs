// Browser check of small interface repairs: the top bar on a narrow window, the brush size labels, no coloured left stripes, the speed
// readings switch, the zoom buttons on the map (and the Measure label that keeps clear of them), the Blank canvas row in the setting picker, the
// picker's category buttons on a narrow window, and no one-word last line in the picker, the shortcut list and the Style list. Then a double click
// with the Prebuilts tool, the zoom reading after Walk, and the stairs of a level that is made smaller.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures to e2e/out/repairs-*.png, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

const SIZES = [[1000, 700], [1100, 750], [1200, 800], [1440, 900]];
const LONG = 'The Very Long Name Of A Dungeon Under The Old Abbey Ruins';
// Linux fonts run wider than Windows ones (see editor-menu.cjs, 1l): there a normal name may end in an ellipsis, so it only has to stay readable.
const ON_WINDOWS = process.platform === 'win32';
const normalName = (t) => (ON_WINDOWS ? !t.nameCut : !t.nameCut || t.nameWidth >= 60);

/** Every child of the top bar, and every button in it: inside the window, and no two children on top of each other. */
const topBar = () => {
  const bar = document.getElementById('topbar'), W = window.innerWidth;
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const kids = [...bar.children].filter(shown).map((c) => ({ id: c.id || c.className, r: c.getBoundingClientRect() }));
  let overlap = null;
  for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (kids[i].r.left < kids[j].r.right - 0.5 && kids[j].r.left < kids[i].r.right - 0.5) overlap = kids[i].id + ' over ' + kids[j].id;
  const away = [...bar.querySelectorAll('button')].filter(shown).filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > W || r.width < 24; }).map((b) => b.id || b.textContent);
  const name = document.getElementById('mapChipName'), set = document.getElementById('mapChipSetting');
  const n = name.getBoundingClientRect(), s = set.getBoundingClientRect(), nb = document.getElementById('btnMapMenu').getBoundingClientRect(), sb = document.getElementById('btnSettingPart').getBoundingClientRect();
  return {
    overflow: bar.scrollWidth - bar.clientWidth, height: Math.round(bar.getBoundingClientRect().height), overlap, away,
    namesApart: n.right <= s.left + 0.5 && n.left >= nb.left - 0.5 && n.right <= nb.right + 0.5 && s.right <= sb.right + 0.5,
    nameWidth: name.clientWidth, nameCut: name.scrollWidth > name.clientWidth, settingWidth: set.clientWidth,
    nameTitle: document.getElementById('btnMapMenu').title, settingTitle: document.getElementById('btnSettingPart').title,
  };
};

/** Every text on screen under a root whose last line is one word. A no-break space holds two words together, so they count as two.
    A line that its own box cuts off (a long map name on the Continue button) is not on screen, so it does not count. */
const runts = (sel) => {
  const blocks = new Map(), found = [], walk = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim() || n.parentElement.closest('select,[hidden]')) continue;
    let b = n.parentElement; while (getComputedStyle(b).display === 'inline') b = b.parentElement;
    for (const m of n.textContent.matchAll(/[^ \t\n]+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const box = [...r.getClientRects()].filter((x) => x.width > 0).pop(); if (!box) continue;
      const clip = b.getBoundingClientRect(); if (getComputedStyle(b).overflowY === 'hidden' && box.top > clip.bottom - 4) continue;
      const words = blocks.get(b) || blocks.set(b, []).get(b), last = words[words.length - 1];
      if (last && Math.abs(last.top - box.top) < box.height * 0.6) last.n += m[0].split('\u00a0').length; else words.push({ top: box.top, n: m[0].split('\u00a0').length, w: m[0] });
    }
  }
  for (const [b, lines] of blocks) if (lines.length > 1 && lines[lines.length - 1].n === 1) found.push(lines[lines.length - 1].w + ' <- ' + b.textContent.trim().slice(0, 60));
  return found;
};

(async () => {
  const browser = await E2E.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const G = (fn, a) => page.evaluate(fn, a);
  const settle = () => G(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const size = async (w, h) => { await page.setViewportSize({ width: w, height: h }); await settle(); await page.waitForTimeout(60); };
  const park = () => page.mouse.move(2, 300);
  await E2E.openEditor(page);

  // ---- 6. The setting picker: one column of categories, Blank canvas as a small row above them.
  for (const [w, h] of SIZES) {
    await size(w, h);
    const tag = w + 'x' + h + ' picker: ';
    await G(() => { document.querySelector('.picker-settings').scrollTop = 0; });
    const p = await G(() => {
      const list = document.querySelector('.picker-settings');
      const boxes = [...list.querySelectorAll(':scope > section')].map((s) => { const r = (s.classList.contains('blank-panel') ? s.firstElementChild : s).getBoundingClientRect(); return { g: s.dataset.group, left: Math.round(r.left), width: Math.round(r.width), top: r.top, bottom: r.bottom }; });
      const card = document.getElementById('new-blank'), cv = card.querySelector('canvas').getBoundingClientRect(), name = card.querySelector('strong').getBoundingClientRect(), note = card.querySelector('small');
      const nr = note.getBoundingClientRect(), lh = parseFloat(getComputedStyle(note).fontSize) * 1.45;
      return { boxes, row: card.getBoundingClientRect().height, picture: [cv.width, cv.height], oneLine: nr.height <= lh, inRow: cv.right <= name.left && name.right <= nr.left, heading: !!list.querySelector('.blank-panel h2') };
    });
    check(tag + 'every category starts at the same left edge, one under another', p.boxes.length === 6 && new Set(p.boxes.map((b) => b.left)).size === 1 && new Set(p.boxes.map((b) => b.width)).size === 1 && p.boxes.every((b, i) => i === 0 || b.top >= p.boxes[i - 1].bottom), p.boxes);
    check(tag + 'Blank canvas is a small row above Underground, with no heading of its own', p.boxes[0].g === 'Blank canvas' && p.boxes[1].g === 'Underground' && p.row <= 48 && !p.heading, { row: p.row });
    check(tag + 'the row holds a small picture, the name and the sentence on one line', p.picture[0] > 40 && p.picture[0] <= 72 && p.oneLine && p.inRow, p);
    const edges = await G(() => [...document.querySelectorAll('.set-panel')].map((s) => { const c = getComputedStyle(s), d = s.querySelector('.set-panel-head i').getBoundingClientRect(); return { left: c.borderLeftWidth + ' ' + c.borderLeftColor, top: c.borderTopWidth + ' ' + c.borderTopColor, dot: d.width }; }));
    check(tag + 'every category panel has the same edge on every side, and a small dot by its name', edges.length === 5 && edges.every((e) => e.left === e.top && e.dot > 6 && e.dot <= 12), edges);
    await park();
    await page.screenshot({ path: 'e2e/out/repairs-picker-' + w + '.png' });
    const pills = await G(() => [...document.querySelectorAll('.picker-index button[data-g]')].map((b) => b.dataset.g));
    const jumps = [];
    for (const g of pills.slice().reverse()) {
      await page.click('.picker-index button[data-g="' + g + '"]'); await settle();
      jumps.push(await G((group) => { const l = document.querySelector('.picker-settings').getBoundingClientRect(), s = document.querySelector('.picker-settings section[data-group="' + group + '"]').getBoundingClientRect(); return { group, lit: [...document.querySelectorAll('.picker-index button.here')].map((b) => b.dataset.g).join(), seen: s.top >= l.top - 3 && s.top < l.bottom }; }, g));
    }
    check(tag + 'each category button lights and brings its category into view', jumps.length === 6 && jumps.every((j) => j.lit === j.group && j.seen), jumps);
    check(tag + 'Load a file is still there', await page.locator('.picker-other button', { hasText: 'Load a file' }).isVisible());
  }
  await page.click('#new-blank');
  check('a click on the Blank canvas row chooses it', await G(() => document.getElementById('new-blank').classList.contains('on') && document.getElementById('new-create').textContent === 'Create blank map'));
  await page.dblclick('#new-blank'); await settle();
  check('a double-click on the row creates a blank map', await G(() => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.levels[0].objects.length === 0));

  // ---- 1. The top bar at four widths, with short, normal and very long names.
  const longest = await G(() => Gridwalk.Model.SETTINGS.slice().sort((a, b) => b.name.length - a.name.length)[0].settingId);
  for (const [w, h] of SIZES) {
    await size(w, h);
    for (const [kind, name, setting] of [['short', 'Den', 'dungeon'], ['normal', 'The Sunken Keep', 'tavern'], ['very long', LONG, longest]]) {
      await G(([n, s]) => { Gridwalk.Editor.setProp(null, 'name', n); Gridwalk.Editor.setSetting(s); }, [name, setting]); await settle();
      const t = await G(topBar), tag = w + ' px, ' + kind + ' name: ';
      check(tag + 'the top bar is one 43 px row with nothing scrolled away or overlapping', t.overflow <= 0 && t.height === 43 && !t.overlap && !t.away.length, t);
      check(tag + "the map's name and the setting's name stay apart", t.namesApart && t.settingWidth >= 40, t);
      if (kind === 'very long') check(tag + 'the name ends in an ellipsis, keeps a readable width and is whole in the tooltip', t.nameCut && t.nameWidth >= (ON_WINDOWS ? 80 : 40) && t.nameTitle.startsWith(LONG), t);
      else check(tag + 'the name shows whole', normalName(t), t);
      check(tag + "the setting's full name is in its tooltip", t.settingTitle.includes(await G((s) => Gridwalk.Model.getSetting(s).name, setting)), t.settingTitle);
      await page.screenshot({ path: 'e2e/out/repairs-topbar-' + w + '-' + kind.replace(' ', '-') + '.png', clip: { x: 0, y: 0, width: w, height: 44 } });
    }
    await G(() => { Gridwalk.Editor.setProp(null, 'name', 'The Sunken Keep'); Gridwalk.Editor.setSetting('dungeon'); Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(0); }); await settle(); // the Below button joins the bar
    const t = await G(topBar);
    check(w + ' px with a level below: the extra Below button still fits, and a normal name stays whole', t.overflow <= 0 && !t.overlap && !t.away.length && normalName(t) && (await page.locator('#mbShow .mb-tog').count()) === 3, t);
    await G(() => Gridwalk.Editor.undo()); await settle();
  }

  // ---- 2. Brush sizes are lengths, not areas.
  await size(1440, 900);
  await page.click('#rail .ri[data-tool="brush"]'); await settle();
  const sizes = await G(() => [...document.querySelectorAll('#brushSizeRow .seg button')].map((b) => [b.textContent, b.title.split(':')[0]]));
  check('the brush sizes read 5 ft, 10 ft and 15 ft', JSON.stringify(sizes) === JSON.stringify([['5 ft', 'A 5 ft square'], ['10 ft', 'A 10 ft square'], ['15 ft', 'A 15 ft square']]), sizes);

  // ---- 3. No coloured left stripes: no rule draws a thick left border (the folding rows' triangle arrow is a shape, not a stripe).
  const stripes = await G(() => {
    const out = [], walk = (rules) => {
      for (const r of rules) {
        if (r.cssRules && !r.selectorText) walk(r.cssRules);
        else if (r.selectorText && !/::before/.test(r.selectorText)) {
          // The rule's text, not r.style: a shorthand that holds var() reads back as an empty longhand.
          const m = /border-(?:left|inline-start)(?:-width)?:\s*([\d.]+)px/.exec(r.cssText);
          if (m && +m[1] >= 2) out.push(r.selectorText + ' ' + m[1] + 'px');
        }
      }
    };
    for (const s of document.styleSheets) walk(s.cssRules);
    return out;
  });
  check('no style rule draws a thick left border', stripes.length === 0, stripes);
  const dots = {};
  for (const kind of ['error', 'warn']) {
    await G((k) => Gridwalk.UI.toast('A message of the ' + k + ' kind', k), kind); await settle();
    dots[kind] = await G(() => { const e = document.querySelector('#toasts .toast'), c = getComputedStyle(e), d = getComputedStyle(e, '::before'); return { left: c.borderLeftWidth + ' ' + c.borderLeftColor, top: c.borderTopWidth + ' ' + c.borderTopColor, dot: d.backgroundColor, dotWidth: d.width, text: e.textContent }; });
    await page.screenshot({ path: 'e2e/out/repairs-toast-' + kind + '.png', clip: { x: 420, y: 40, width: 600, height: 60 } });
  }
  check('a message has the same edge on every side, and its kind is a small dot', Object.values(dots).every((d) => d.left === d.top && d.dotWidth === '8px') && dots.error.dot !== dots.warn.dot, dots);
  await G(() => document.getElementById('toasts').replaceChildren());

  // ---- 5. Zoom out, Fit and Zoom in at the map's lower right.
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await settle();
  const zoom = () => G(() => Gridwalk.Editor.state.view.zoom);
  for (const [w, h] of SIZES) {
    await size(w, h);
    const tag = w + 'x' + h + ' zoom buttons: ';
    await page.click('#btnZoomFit'); await settle();
    await G(() => Gridwalk.UI.toast('A passing warning, long enough to be wide, about nothing in particular at all', 'warn')); await settle();
    const f = await G(() => {
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      const z = box('zoomTools'), stage = box('stage'), v = Gridwalk.Editor.state.view, L = Gridwalk.Editor.level();
      const apart = (r) => z.right <= r.left || r.right <= z.left || z.bottom <= r.top || r.bottom <= z.top;
      const mapRight = stage.left + v.ox + L.width * v.zoom, mapBottom = stage.top + v.oy + L.height * v.zoom;
      return {
        corner: [Math.round(stage.right - z.right), Math.round(stage.bottom - z.bottom)],
        level: apart(box('btnLevel')), quick: apart(box('quickTools')), panel: apart(box('left')), toast: apart(document.querySelector('.toast').getBoundingClientRect()), bottomLine: apart(box('status')),
        map: !(mapRight > z.left && mapBottom > z.top), labels: [...document.querySelectorAll('#zoomTools button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()),
      };
    });
    check(tag + 'sit in the lower right of the map', f.corner[0] === 8 && f.corner[1] === 8 && JSON.stringify(f.labels) === JSON.stringify(['Zoom out', 'Fit', 'Zoom in']), f);
    check(tag + 'cover no level button, quick tool, panel, message or bottom line', f.level && f.quick && f.panel && f.toast && f.bottomLine, f);
    check(tag + 'a fitted map does not reach under them', f.map, f);
    await G(() => document.getElementById('toasts').replaceChildren());
    await park();
    await page.screenshot({ path: 'e2e/out/repairs-map-' + w + '.png' });
  }
  await page.click('#rail .ri[data-tool="object"]'); await settle();
  await G(() => Gridwalk.Editor.setOption('objectTypeId', 'barrel'));
  const at = await G(() => { const b = document.getElementById('cv').getBoundingClientRect(), v = Gridwalk.Editor.state.view; return { x: b.left + v.ox + 2.5 * v.zoom, y: b.top + v.oy + 2.5 * v.zoom }; });
  await page.mouse.click(at.x, at.y); await settle();
  const badge = await G(() => { // pan so the arrow's own place would be in the very corner
    const v = Gridwalk.Editor.state.view, b = document.getElementById('cv').getBoundingClientRect(), z = document.getElementById('zoomTools').getBoundingClientRect();
    v.ox = b.width - 30 - 3 * v.zoom; v.oy = b.height - 2 - 2 * v.zoom; Gridwalk.Editor.invalidate();
    const at = Gridwalk.Editor.badge();
    return at && { x: at.x, y: at.y, zoomLeft: z.left - b.left, zoomTop: z.top - b.top };
  });
  check('the rotate arrow never sits under the zoom buttons', !!badge && (badge.x < badge.zoomLeft - 9 || badge.y <= badge.zoomTop - 9), badge);
  await page.click('#rail .ri[data-tool="brush"]'); await page.click('#btnZoomFit'); await settle();
  const fitted = await zoom();
  await page.click('#btnZoomIn'); await page.waitForTimeout(500);
  const bigger = await zoom();
  await page.click('#btnZoomFit'); await page.waitForTimeout(200);
  const again = await zoom();
  await page.click('#btnZoomOut'); await page.waitForTimeout(500);
  check('Zoom in makes the map larger, Fit puts it back and Zoom out makes it smaller', bigger > fitted * 1.2 && Math.abs(again - fitted) < 0.01 && (await zoom()) < fitted * 0.9, { fitted, bigger, again, smaller: await zoom() });
  await page.click('#btnZoomFit');
  await page.focus('#btnLevel'); await page.keyboard.press('Tab');
  const order = [await G(() => document.activeElement.id)];
  await page.keyboard.press('Tab'); order.push(await G(() => document.activeElement.id));
  await page.keyboard.press('Tab'); order.push(await G(() => document.activeElement.id));
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const byKey = await zoom();
  await page.keyboard.press('Tab'); order.push(await G(() => document.activeElement.id));
  check('the keyboard reaches all three after the level button, then the map, and Enter works', JSON.stringify(order) === JSON.stringify(['btnZoomOut', 'btnZoomFit', 'btnZoomIn', 'cv']) && byKey > fitted * 1.2, { order, byKey, fitted });
  check('they are hidden in Walk and back on the map', await (async () => {
    await page.click('#btnViewFp'); await page.waitForTimeout(300);
    const walking = await page.isVisible('#zoomTools');
    await page.click('#btnView2d'); await page.waitForTimeout(300);
    return !walking && (await page.isVisible('#zoomTools'));
  })());

  // ---- 4. Speed readings: hidden until Preferences shows them, in Walk and in Bird's-eye, and remembered by the browser.
  const webgl = await G(() => { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
  const FIGURES = /fps|draws|tris/;
  const walkLine = async () => {
    await page.click('#btnViewFp'); await page.waitForFunction(() => /,/.test((document.getElementById('fpTop') || {}).textContent || ''), null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const text = await G(() => document.getElementById('fpTop').textContent);
    return text;
  };
  const birdInfo = () => G(() => { const f = document.querySelector('.view3d iframe'), d = f && f.contentDocument, i = d && d.getElementById('info'); return i ? i.textContent : ''; });
  const birdWait = (want) => page.waitForFunction(([src, yes]) => { const f = document.querySelector('.view3d iframe'), i = f && f.contentDocument && f.contentDocument.getElementById('info'); return !!i && i.textContent.includes(' ft') && new RegExp(src).test(i.textContent) === yes; }, [FIGURES.source, want], { timeout: 45000 }).then(() => true, () => false);
  check('by default Walk names the level and cell, with no frame figure', !FIGURES.test(await walkLine()));
  await page.screenshot({ path: 'e2e/out/repairs-walk-plain.png' });
  await page.click('#btnView2d'); await page.waitForTimeout(200);
  if (webgl) {
    await page.click('#btnView3d');
    check("by default Bird's-eye names the map and level, with no frame or drawing figures", await birdWait(false), await birdInfo());
    check("the zoom buttons are hidden in Bird's-eye", !(await page.isVisible('#zoomTools')));
  } else E2E.skip("the Bird's-eye readings", 'the browser has no WebGL context');
  await page.click('#btnPrefs');
  check('the Preferences switch starts off', !(await page.isChecked('#help-readings')));
  await page.click('#help-readings');
  await page.screenshot({ path: 'e2e/out/repairs-preferences.png' });
  check('the switch is remembered in this browser', (await G(() => localStorage.getItem('gridwalk.readings'))) === '"on"');
  await page.click('.modal .foot .btn.primary');
  if (webgl) {
    check("the switch reaches the open Bird's-eye view", await birdWait(true), await birdInfo());
    await page.screenshot({ path: 'e2e/out/repairs-birdseye-readings.png' });
    await page.click('#btnView2d'); await page.waitForTimeout(700);
  }
  check('with the switch on, Walk shows the frame figure', /\d+ fps/.test(await walkLine()));
  await page.screenshot({ path: 'e2e/out/repairs-walk-readings.png' });
  await page.click('#btnView2d'); await page.waitForTimeout(200);
  await E2E.reloadEditor(page);
  await page.keyboard.press('Escape'); // the start-up picker
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await settle(); // the map behind the picker has no floor to walk
  await page.click('#btnPrefs');
  check('the switch is still on after a reload', await page.isChecked('#help-readings'));
  await page.click('#help-readings');
  await page.click('.modal .foot .btn.primary');
  if (webgl) {
    await page.click('#btnView3d');
    check("switched off again, Bird's-eye opens without the figures", await birdWait(false), await birdInfo());
    await page.screenshot({ path: 'e2e/out/repairs-birdseye-plain.png' });
    await page.click('#btnView2d'); await page.waitForTimeout(700);
  }
  check('and so does Walk', !FIGURES.test(await walkLine()));

  // ---- 7. The top bar under 1000 px (a 1000 or 1100 px window at 125 percent zoom), and which name gives way first.
  await G(() => { const m = Gridwalk.Generators.sample('dungeon'); m.name = 'The Sunken Keep'; Gridwalk.Editor.setMap(m); }); await settle(); // three levels, so the Below button shows
  const LONG_SETTING = 'Dwarven landscape';
  const useSetting = (name) => G((n) => Gridwalk.Editor.setSetting(Gridwalk.Model.SETTINGS.find((s) => s.name === n).settingId), name);
  for (const w of [800, 880, 960]) {
    await size(w, 560);
    for (const setting of ['Dungeon', LONG_SETTING]) {
      await useSetting(setting); await settle();
      const t = await G(topBar);
      check(w + ' px, ' + setting + ', a level below: every top bar button is in the window, and the map\'s name can be read', t.overflow <= 0 && t.height === 43 && !t.overlap && !t.away.length && t.namesApart && t.nameWidth >= (ON_WINDOWS ? 80 : 45), t);
    }
    await page.screenshot({ path: 'e2e/out/repairs-topbar-' + w + '-below.png', clip: { x: 0, y: 0, width: w, height: 44 } });
    const views = await G(() => [...document.querySelectorAll('#topbar .seg.view button')].map((b) => ({ name: b.textContent.trim(), icon: b.querySelector('svg').getBoundingClientRect().width, read: getComputedStyle(b.querySelector('span')).display !== 'none' })));
    check(w + ' px: Map, Bird\'s-eye and Walk are pictures that still have their names for a screen reader', views.map((v) => v.name).join() === "Map,Bird's-eye,Walk" && views.every((v) => v.icon >= 14 && v.read), views);
  }
  await page.click('#btnPrefs'); await page.waitForSelector('#help-readings');
  check('at 960 px a click on the gear opens Preferences', await page.isVisible('#help-readings'));
  await page.keyboard.press('Escape');
  for (const w of [1100, 1280, 1359]) {
    await size(w, 800);
    const cut = await G(async () => {
      const E = Gridwalk.Editor, out = [];
      E.setMap(Gridwalk.Model.makeMap({ name: 'Untitled map', width: 10, height: 10 }));
      for (const s of Gridwalk.Model.SETTINGS) {
        E.setSetting(s.settingId); await new Promise((r) => requestAnimationFrame(r));
        const e = document.getElementById('mapChipSetting'), free = [...document.querySelectorAll('#topbar .grow')].reduce((a, g) => a + g.getBoundingClientRect().width, 0);
        if (e.scrollWidth > e.clientWidth && free > 2) out.push(s.name + ' with ' + Math.round(free) + ' px free');
      }
      return out;
    });
    check(w + ' px: no setting name is cut while the bar has room', cut.length === 0, cut);
  }
  for (const w of [1200, 1280, 1359]) {
    await size(w, 800);
    await G(() => { const m = Gridwalk.Generators.sample('dungeon'); m.name = 'The Sunken Keep'; Gridwalk.Editor.setMap(m); }); await useSetting(LONG_SETTING); await settle();
    const t = await G(topBar), brand = await G(() => document.querySelector('.brand').getBoundingClientRect().width);
    check(w + ' px, a long setting name and a level below: the map\'s name is whole, and the product\'s name has made room', normalName(t) && brand === 0, { name: t.nameWidth, cut: t.nameCut, brand });
  }

  // ---- 8. The Measure label keeps clear of the zoom buttons, wherever the drag ends near them.
  await size(1440, 900);
  await G(() => { // the box of the last distance label drawn on the map, in window pixels
    const real = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (this.canvas.id === 'cv' && / ft/.test(text) && /square/.test(text)) {
        const b = this.canvas.getBoundingClientRect(), k = this.canvas.width / b.width, w = this.measureText(text).width / k + 16;
        window.__label = { text, left: b.left + x / k - w / 2, right: b.left + x / k + w / 2, top: b.top + y / k - 11.5, bottom: b.top + y / k + 11.5 };
      }
      return real.call(this, text, x, y, ...rest);
    };
    Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'));
  });
  await settle();
  for (let i = 0; i < 3; i++) { await page.click('#btnZoomIn'); await page.waitForTimeout(250); }
  await page.click('#quickTools button[data-tool="measure"]'); await settle();
  const zb = await page.locator('#zoomTools').boundingBox(), covered = [];
  let seen = 0;
  await page.mouse.move(zb.x - 200, zb.y - 120); await page.mouse.down();
  for (const dx of [-150, -90, -40, -4, 30, 60, 100]) for (const dy of [-30, -4, 12, 26, 44]) {
    await G(() => { window.__label = null; });
    await page.mouse.move(zb.x + dx, zb.y + dy); await settle();
    const l = await G(() => window.__label); if (!l) continue;
    seen++;
    if (l.right > zb.x && l.left < zb.x + zb.width && l.bottom > zb.y && l.top < zb.y + zb.height) covered.push({ dx, dy, text: l.text });
    if (l.left < 0 || l.right > 1440 || l.bottom > zb.y + zb.height + 8) covered.push({ dx, dy, offScreen: true });
    if (dx === -4 && dy === 26) await page.screenshot({ path: 'e2e/out/repairs-measure-corner.png', clip: { x: zb.x - 320, y: zb.y - 160, width: 320 + zb.width + 8, height: 160 + zb.height + 8 } });
  }
  await page.mouse.up(); await settle();
  check('the Measure label is never under the zoom buttons (' + seen + ' places near them)', seen >= 25 && covered.length === 0, covered);
  await page.click('#rail .ri[data-tool="brush"]');

  // ---- 9. The setting picker again: the small Blank canvas picture, the category buttons on a narrow window, and short last lines.
  await G(() => { Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')); Gridwalk.Editor.setProp(null, 'name', 'Goblin warren under the mill'); });
  await page.waitForTimeout(1800); // the autosave, so that the picker offers Continue
  await E2E.reloadEditor(page); await page.waitForSelector('#new-blank'); await park(); await settle();
  const small = (await page.locator('#new-blank canvas').screenshot({ path: 'e2e/out/repairs-blank-picture.png' })).toString('base64');
  const pic = await G(async (data) => { // what is on screen, at the size it is on screen
    const im = new Image(); im.src = 'data:image/png;base64,' + data; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const W = im.width, H = im.height, d = g.getImageData(0, 0, W, H).data, lum = (x, y) => { const i = (y * W + x) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; };
    const all = []; for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) all.push(lum(x, y));
    const ground = all.slice().sort((a, b) => a - b)[Math.floor(all.length * 0.2)];
    // a grid line shows as a column that is clearly lighter than the ground from top to bottom
    let lines = 0, was = false;
    for (let x = 3; x < W - 3; x++) { let low = 255; for (let y = 3; y < H - 3; y++) low = Math.min(low, lum(x, y)); const on = low > ground + 12; if (on && !was) lines++; was = on; }
    let plus = 0; for (let y = Math.floor(H / 2) - 1; y <= Math.floor(H / 2) + 1; y++) for (let x = Math.floor(W / 2) - 1; x <= Math.floor(W / 2) + 1; x++) plus = Math.max(plus, lum(x, y));
    return { W, H, ground: Math.round(ground), lines, plus: Math.round(plus) };
  }, small);
  check('the small Blank canvas picture shows a grid and a bright plus', pic.lines >= 4 && pic.plus > pic.ground + 90, pic);
  for (const [w, h] of [[1440, 900], [1000, 700], [800, 560]]) {
    await size(w, h);
    const found = await G(runts, '#modalRoot');
    check(w + ' px: no text in the setting picker ends in a one-word line', found.length === 0 && (await page.locator('.picker-pair button', { hasText: 'Goblin warren' }).count()) === 1, found);
  }
  for (const [w, h] of [[800, 560], [880, 600]]) {
    await size(w, h);
    const tag = w + 'x' + h + ' picker: ';
    await page.keyboard.press('Escape'); await page.click('#btnFile'); await page.click('#btnNew'); await page.waitForSelector('#new-blank'); await settle();
    const where = () => G(() => {
      const m = document.querySelector('.modal.picker').getBoundingClientRect(), nav = document.querySelector('.picker-index').getBoundingClientRect();
      return { lit: [...document.querySelectorAll('.picker-index button.here')].map((b) => b.dataset.g).join(), nav: nav.top >= m.top - 1 && nav.bottom <= m.bottom,
        tops: Object.fromEntries([...document.querySelectorAll('.picker-settings section[data-group]')].map((s) => [s.dataset.group, Math.round(s.getBoundingClientRect().top - nav.bottom)])), room: m.bottom - nav.bottom };
    });
    const first = await where();
    check(tag + 'Blank canvas is lit when the dialog opens', first.lit === 'Blank canvas', first);
    const jumps = [];
    for (const g of ['Buildings', 'Wilderness', 'Sea and shore', 'Underground', 'Settlements', 'Blank canvas']) {
      await page.click('.picker-index button[data-g="' + g + '"]'); await page.waitForTimeout(120);
      const at = await where(); jumps.push({ g, lit: at.lit, top: at.tops[g], ok: at.lit === g && at.nav && at.tops[g] >= -3 && at.tops[g] < Math.min(60, at.room) });
      if (g === 'Wilderness') await page.screenshot({ path: 'e2e/out/repairs-picker-narrow-' + w + '.png' });
    }
    check(tag + 'each category button brings its category into view, lights it, and stays on screen', jumps.every((j) => j.ok), jumps);
    { // a scroll by hand, not by a button
      const box = await page.locator('.modal.picker').boundingBox();
      await page.mouse.move(box.x + 200, box.y + box.height - 60); await page.mouse.wheel(0, first.tops.Settlements); await page.waitForTimeout(500);
      const at = await where(), best = Object.entries(at.tops).filter(([, top]) => top <= 60).pop()[0];
      check(tag + 'a scroll by hand lights the category in view', at.lit === best && best !== 'Blank canvas', { lit: at.lit, best });
    }
  }
  await page.keyboard.press('Escape');
  for (const [w, h] of [[1440, 900], [1000, 700], [800, 560]]) {
    await size(w, h);
    await page.click('#btnHelp'); await page.waitForSelector('.keys'); await settle();
    const help = await G(runts, '#modalRoot');
    check(w + ' px: no line of the shortcut list ends in one word', help.length === 0, help);
    await page.screenshot({ path: 'e2e/out/repairs-help-' + w + '.png' });
    await page.keyboard.press('Escape');
    await page.click('#btnStyle'); await page.waitForSelector('#styleMenu .style-row'); await settle();
    const styles = await G(runts, '#styleMenu');
    check(w + ' px: no note in the Style list ends in one word', styles.length === 0, styles);
    await page.screenshot({ path: 'e2e/out/repairs-styles-' + w + '.png' });
    await page.keyboard.press('Escape');
  }

  // ---- 10. The Prebuilts tool: the second press of a double click stamps nothing, with a built-in prebuilt and with one of the DM's own.
  await size(1200, 800);
  const undos = () => G(() => Gridwalk.History.sizes().undo), mapText = () => G(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map));
  const spot = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom]; }, [x, y]);
  const plain = () => G(() => { const E = Gridwalk.Editor; E.setMap(Gridwalk.Model.makeMap({ name: 'Stamps', width: 30, height: 20 })); Object.assign(E.state.view, { zoom: 24, ox: 90, oy: 60 }); E.invalidate(); });
  await plain();
  await G(() => { const M = Gridwalk.Model, E = Gridwalk.Editor, L = E.level(); for (let y = 2; y < 5; y++) for (let x = 2; x < 6; x++) L.cells[y][x] = M.makeCell('stone'); const gob = M.makeObject('goblin', 3, 3); gob.props.label = 'Goblin 1'; L.objects.push(gob); E.setTool('select'); E.setSelectArea(true); E.select({ kind: 'area', x0: 2, y0: 2, x1: 5, y1: 4 }); });
  await page.click('#mbSaveArea'); await page.fill('#pb-name', 'Goblin room'); await page.press('#pb-name', 'Enter'); await settle();
  const own = await G(() => JSON.parse(localStorage.getItem('gridwalk.prebuilts')).prebuilts[0].id);
  // An own prebuilt is measured in squares, as the Area panel and the window that saved it say.
  await G((id) => Gridwalk.Editor.pickPrefab(id), own); await settle();
  const sizes2 = await G((id) => [document.querySelector('#optSection .opt-label').textContent, document.querySelector('#catalog [data-prefab-id="' + id + '"]').title], own);
  check('an own prebuilt says its size in squares, in the panel and on its card', sizes2[0] === 'Goblin room, 4 x 3 squares' && sizes2[1].startsWith('Goblin room (4 x 3 squares). Click'), sizes2);
  for (const [name, id] of [['a built-in prebuilt', 'campsite'], ['an own prebuilt', own]]) {
    // Another Goblin 1 stands far off, so the goblin of the own prebuilt gets a new number with each stamp, and a second stamp is a step.
    const tool = async () => { await plain(); await G((id) => { const E = Gridwalk.Editor, gob = Gridwalk.Model.makeObject('goblin', 28, 18); gob.props.label = 'Goblin 1'; E.level().objects.push(gob); E.pickPrefab(id); }, id); await settle(); };
    await tool(); await page.mouse.dblclick(...await spot(8, 8)); await settle();
    check('Prebuilts: a double click stamps ' + name + ' once', (await undos()) === 1, await undos());
    await page.keyboard.press('Control+z'); check('and one Undo takes ' + name + ' away', (await G(() => Gridwalk.Editor.level().cells.flat().filter(Boolean).length)) === 0 && (await undos()) === 0);
    await page.mouse.click(...await spot(8, 8)); await settle(); check('a click right after that Undo stamps ' + name + ' again', (await undos()) === 1, await undos());
    await tool(); await page.mouse.click(...await spot(8, 8)); await page.mouse.click(...await spot(20, 8)); await settle();
    check('two quick clicks on two places stamp ' + name + ' twice', (await undos()) === 2, await undos());
    await tool(); await page.mouse.click(...await spot(8, 8)); await page.keyboard.press('r'); await page.mouse.click(...await spot(8, 8)); await settle();
    check('a quick click after R stamps ' + name + ' turned', (await undos()) === 2, await undos());
    // An own prebuilt that already stands there whole can change nothing, so one of its things goes first.
    await tool(); await page.mouse.click(...await spot(8, 8)); await settle(); await G(() => { const E = Gridwalk.Editor; E.removeObject(E.level().objects[1].id); E.changed(); }); await page.waitForTimeout(900);
    const n = await undos(); await page.mouse.click(...await spot(8, 8)); await settle(); check('a later click on the same place stamps ' + name + ' there again', (await undos()) === n + 1, [n, await undos()]);
  }
  await plain(); await G(() => { Gridwalk.Editor.pickPrefab('campsite'); }); await page.mouse.click(...await spot(8, 8)); await page.waitForTimeout(900); await page.mouse.click(...await spot(8, 8)); await settle();
  check('Prebuilts: a second click on purpose, with nothing in between, still stamps', (await undos()) === 2, await undos());

  // ---- 11. After Walk the line along the bottom shows the zoom that the map has now. The pointer stays off the map: moving it there writes the line again.
  for (const [w, h, zoom] of [[1000, 700, 9], [1440, 900, 33]]) for (const key of ['Escape', 'Tab']) {
    await size(w, h); await plain();
    await G((z) => { const M = Gridwalk.Model, E = Gridwalk.Editor, L = E.level(); for (let y = 3; y < 12; y++) for (let x = 3; x < 15; x++) L.cells[y][x] = M.makeCell('stone'); L.objects.push(M.makeObject('player_start', 9, 8)); E.dirtyAll(); E.state.view.zoom = z; Gridwalk.UI.refreshAll(); }, zoom);
    await page.click('#btnViewFp'); await page.waitForFunction(() => Gridwalk.Editor.state.mode === 'fp'); await page.waitForTimeout(150);
    await page.keyboard.press(key); await page.waitForFunction(() => Gridwalk.Editor.state.mode === '2d'); await settle();
    const z = await G(() => { const v = Gridwalk.Editor.state.view, c = document.getElementById('cv'); return { says: document.getElementById('stZoom').textContent, zoom: Math.round(v.zoom), mid: [Math.floor((c.clientWidth / 2 - v.ox) / v.zoom), Math.floor((c.clientHeight / 2 - v.oy) / v.zoom)].join() }; });
    check(w + ' px, back from Walk with ' + key + ': the zoom reading is true', z.says === z.zoom + ' px/square' && z.zoom === (zoom < 20 ? 28 : zoom), z);
    check('and the map still shows the place where the DM stood', z.mid === '9,8', z.mid);
  }

  // ---- 12. A level made smaller removes the stairs outside it, and frees their other ends, in one step.
  await size(1200, 800);
  /** Every end that leads to stairs that are not there, or that lead somewhere else. */
  const dead = () => G(() => { const M = Gridwalk.Model, m = Gridwalk.Editor.state.map; return m.levels.flatMap((l) => l.objects.filter((o) => { const to = o.props.linkedObjectId, at = to && M.locateObject(m, to); return (to || o.props.linkedLevelId) && !(at && at.level.id === o.props.linkedLevelId && at.object.props.linkedObjectId === o.id); }).map((o) => l.name + ' ' + o.typeId + ' ' + o.id)); });
  const links = () => G(() => Gridwalk.Editor.state.map.levels.flatMap((l) => l.objects).filter((o) => o.props.linkedObjectId).map((o) => o.id).sort().join());
  await G(() => {
    const M = Gridwalk.Model, E = Gridwalk.Editor, m = M.makeMap({ name: 'Three floors', width: 20, height: 14 });
    for (const name of ['Middle', 'Bottom']) m.levels.push(M.makeLevel({ name, elevation: -10 * m.levels.length, width: 20, height: 14 }));
    for (const l of m.levels) for (const row of l.cells) for (let x = 0; x < 20; x++) row[x] = M.makeCell('stone');
    const put = (i, id, type, x) => { const o = M.makeObject(type, x, 5); o.id = id; m.levels[i].objects.push(o); return [m.levels[i], o]; };
    const pair = ([la, a], [lb, b]) => { a.props.linkedLevelId = lb.id; a.props.linkedObjectId = b.id; b.props.linkedLevelId = la.id; b.props.linkedObjectId = a.id; };
    pair(put(0, 'a1', 'stairs_down', 16), put(1, 'a2', 'stairs_up', 16)); pair(put(1, 'b1', 'stairs_down', 17), put(2, 'b2', 'stairs_up', 3)); // the middle level loses both of these
    pair(put(0, 'c1', 'ladder', 2), put(2, 'c2', 'ladder', 2)); pair(put(0, 'd1', 'ladder', 4), put(1, 'd2', 'ladder', 4)); // these stay
    pair(put(1, 'e1', 'portal', 6), put(1, 'e2', 'portal', 18)); // two ends on one level
    E.setMap(m); E.setLevel(1);
  });
  await page.click('#rail-levels'); await settle(); const tall = await mapText();
  await page.fill('#prop-level-w', '10'); await page.keyboard.press('Enter'); await settle(); const cut = await mapText();
  check('a smaller level: no stairs lead to stairs that are gone', (await dead()).length === 0 && (await links()) === 'c1,c2,d1,d2', [await dead(), await links()]);
  check('and it is one step', (await undos()) === 1, await undos());
  await page.click('#btnUndo'); await settle(); check('one Undo brings back both ends and their links', (await mapText()) === tall && (await links()) === 'a1,a2,b1,b2,c1,c2,d1,d2,e1,e2' && (await dead()).length === 0, await links());
  const here = () => G(() => [Gridwalk.Editor.level().name, document.getElementById('stTool').textContent, document.querySelectorAll('#toasts .toast').length].join('|'));
  check('and the DM is still on that level', (await here()) === 'Middle||0', await here());
  await page.click('#btnRedo'); await settle(); check('Redo frees them again', (await mapText()) === cut && (await here()) === 'Middle||0', await here());
  const made = await G(() => {
    const { Model: M, Editor: E, Generators, IO, History } = Gridwalk, out = [], text = () => IO.toJSON(E.state.map); let freed = 0;
    const count = () => E.state.map.levels.flatMap((l) => l.objects).filter((o) => o.props.linkedObjectId).length;
    const broken = () => E.state.map.levels.flatMap((l) => l.objects).filter((o) => o.props.linkedObjectId && !M.locateObject(E.state.map, o.props.linkedObjectId)).length;
    for (const setting of ['dungeon', 'tower', 'castle', 'mine', 'caverns']) for (const seed of ['one', 'two']) {
      const map = Generators.newMap(setting, seed, { width: 34, height: 34, levels: 3 }); if (!map || map.levels.length < 2) continue;
      for (let i = 0; i < map.levels.length; i++) {
        E.setMap(M.migrate(JSON.parse(JSON.stringify(map)))); E.setLevel(i); const was = text(), had = count(); if (broken()) out.push('broken before: ' + setting);
        E.resizeLevel(14, 14); const now = text(); freed += had - count(); if (broken()) out.push(setting + ' ' + seed + ' level ' + i + ': ' + broken() + ' dead');
        if (History.sizes().undo !== 1) out.push('steps ' + History.sizes().undo); E.undo(); if (text() !== was) out.push('undo ' + setting + seed + i); E.redo(); if (text() !== now) out.push('redo ' + setting + seed + i);
      }
    }
    return { out, freed };
  });
  check('generated maps of several levels: the same, each with one Undo and one Redo', made.out.length === 0 && made.freed > 20, made);

  // ---- What you can click in the line along the bottom stays where it is while the pointer goes there. The readings at the right change their width when the
  // pointer leaves the map or the map is saved, and the keys come and go with the room. WebKit on Linux lost a click on Save as prebuilt that way.
  const spots = () => G(() => [...document.querySelectorAll('#mbChoice button')].map((b) => { const r = b.getBoundingClientRect(); return (b.id || b.textContent) + '@' + Math.round(r.left) + '-' + Math.round(r.right); }).join(' '));
  const stage = async (tool) => { await page.keyboard.press('Escape'); await page.keyboard.press(tool); await page.mouse.move(700, 300); await settle(); };
  const floor = () => G(() => { const { Model: M, Editor: E } = Gridwalk, m = M.makeMap({ name: 'Line', width: 40, height: 30 }); for (const row of m.levels[0].cells) for (let x = 0; x < 40; x++) row[x] = M.makeCell('stone'); E.setMap(m); }); await floor();
  const moved = [], wide = await page.addStyleTag({ content: '#status, #status * { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
  for (const letters of ['wide', 'own']) {
    if (letters === 'own') await wide.evaluate((el) => el.remove());
    for (const width of [1440, 1280, 1200, 1160, 1080, 960, 880, 800]) {
      await page.setViewportSize({ width, height: 800 });
      for (const tool of ['v', 'x', 'o']) {
        await stage(tool); if (tool === 'v') await page.locator('#mbSelect button').nth(1).click(); if (tool === 'o') await G(() => Gridwalk.Editor.setObjectMode('dress'));
        await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(560, 360, { steps: 3 }); await page.mouse.up(); if (width % 160 === 0) await G(() => { Gridwalk.Editor.state.anchor = null; }); await page.mouse.move(561, 361); await settle(); // with and without the words "from last click"
        const on = await spots(); await page.mouse.move(560, 775); await settle(); const off = await spots();
        const saved = []; for (const text of ['Unsaved changes · 12 undo', 'Saved · 12 undo']) { await G((s) => { document.getElementById('stSave').textContent = s; }, text); await settle(); saved.push(await spots()); }
        const there = on.includes({ v: 'mbSaveArea', x: 'Walls', o: '' }[tool]);
        if (!there || on !== off || (width >= 1280 && saved.some((s) => s !== on))) moved.push([letters, width, tool, on, off, ...saved]);
      }
    }
  }
  check('the choices in the bottom line stay where they are when the pointer leaves the map, and in a wide window when the save reading changes', moved.length === 0, moved.slice(0, 3));
  await floor(); await page.setViewportSize({ width: 1200, height: 800 }); await stage('v'); await page.locator('#mbSelect button').nth(1).click(); await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(560, 360, { steps: 3 }); await page.mouse.up(); await settle();
  const goal = await page.locator('#mbSaveArea').boundingBox(); await page.mouse.move(goal.x + goal.width / 2, goal.y + goal.height / 2); await page.mouse.down(); await page.mouse.up(); await settle();
  check('a quick click from the map on Save as prebuilt opens its window', (await page.locator('#pb-name').count()) === 1); await page.keyboard.press('Escape'); await stage('v');
  await page.screenshot({ path: 'e2e/out/small-line.png' });

  // ---- 13. A square of the map is called a square everywhere, and never a cell: in every panel, in what can be selected, in the tips, and in the windows for a new map and
  // for a picture. (A cell of a prison is a cell: the Cell block, the Solitary cells, and the texts of the settings that have them.)
  await page.setViewportSize({ width: 1200, height: 900 }); await floor();
  const words = () => G(() => {
    const out = new Set(), prison = /Cell block|Solitary cells|Stone halls, cells and crypts|cloister and cells|Straw-lined cells|one-door cell/g, root = document.getElementById('modalRoot').hidden ? document.body : document.getElementById('modalRoot');
    for (const el of root.querySelectorAll('*')) { if (/^(SCRIPT|STYLE)$/.test(el.tagName)) continue; for (const t of [el.title, el.getAttribute('aria-label'), ...[...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data)]) if (t && /\bcells?\b/i.test(t.replace(prison, ''))) out.add(t.slice(0, 90)); }
    return [...out];
  });
  const cells = {}, read = async (what) => { const w = await words(); if (w.length) cells[what] = w; };
  for (const key of ['b', 'm', 'w', 'd', 'o', 'p', 'v', 'x', 'l']) { await stage(key); await page.mouse.move(520, 320); await settle(); await read('key ' + key); }
  await G(() => { const { Editor, Model } = Gridwalk, L = Editor.level(); L.objects.push(Model.makeObject('banquet_table', 2, 2), Model.makeObject('barrel', 2, 4)); Model.setEdge(L, 3, 3, 'n', { type: 'door', variant: 'wood', state: 'closed' }); L.cells[0][0] = null; Editor.setTool('select'); });
  for (const [what, sel] of [['a square', { kind: 'cell', x: 2, y: 5 }], ['an empty square', { kind: 'cell', x: 0, y: 0 }], ['a door', { kind: 'edge', x: 3, y: 3, side: 'n' }], ['a table', 0], ['a barrel', 1]]) {
    await G((s) => { const E = Gridwalk.Editor, o = E.level().objects; E.select(typeof s === 'number' ? { kind: 'object', ids: [o[o.length - 2 + s].id] } : s); }, sel); await settle(); await read(what);
  }
  await G(() => Gridwalk.Editor.select(null));
  const fits = [];
  for (const wide of [false, true]) {
    const style = wide ? await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans" !important; }' }) : null;
    for (const p of ['levels', 'map']) { await page.click('#rail-' + p); if (!(await page.locator('#' + (p === 'map' ? 'mapProps' : 'levelProps')).isVisible())) await page.click('#rail-' + p); await settle(); await read(p); const bad = await G(runts, '#left'); if (bad.length) fits.push([p, wide, bad]); await page.locator('#left').screenshot({ path: 'e2e/out/repairs-squares-' + p + (wide ? '-wide' : '') + '.png' }); }
    const line = await G(() => ({ over: document.getElementById('status') ? document.getElementById('status').scrollWidth - document.getElementById('status').clientWidth : 0, zoom: document.getElementById('stZoom').scrollWidth - document.getElementById('stZoom').clientWidth })); if (line.over > 1 || line.zoom > 1) fits.push(['line', wide, line]);
    for (const [what, id, shows] of [['picture', '#btnExport', '#exp-ppc'], ['new', '#btnNew', '#new-width']]) { await page.click('#btnFile'); await page.click(id); await page.waitForSelector(shows); await read(what); const bad = await G(runts, '#modalRoot'); if (bad.length) fits.push([what, wide, bad]); await page.screenshot({ path: 'e2e/out/repairs-squares-' + what + (wide ? '-wide' : '') + '.png' }); await page.keyboard.press('Escape'); }
    if (style) await style.evaluate((s) => s.remove());
  }
  check('a square of the map is called a square in every panel, tip and window, and never a cell', Object.keys(cells).length === 0, cells);
  check('those texts fit, with no last line of one word, also in wide letters', fits.length === 0, fits);

  /** A page of its own for the sections below. init runs before the editor. */
  const apart = async (options, init, path) => {
    const c = await browser.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, options));
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await E2E.openEditor(p, path ? { path } : undefined);
    return { c, p };
  };
  /** A clipboard whose answers the check gives by hand, in any order. */
  const byHand = () => {
    window.__waiting = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: () => new Promise((ok, no) => window.__waiting.push({ ok, no: () => no(new Error('refused')) })),
      readText: () => Promise.reject(new Error('refused')),
    } });
  };
  const copyState = (p, button, field) => p.evaluate(([button, field]) => {
    const b = document.querySelector(button), f = document.querySelector(field), note = document.querySelector('#modalRoot .copy-refused'), news = document.querySelector('#modalRoot .share-news');
    return {
      button: b.textContent, note: /Selected for you/.test(note.textContent), picked: f.selectionEnd - f.selectionStart > 0,
      said: news ? (news.textContent.match(/Link copied[^.]*\.|The text is copied\./g) || []) : [],
      notice: document.getElementById('stTool').textContent,
    };
  }, [button, field]);
  const settleCopy = async (p, i, ok) => { await p.evaluate(([i, ok]) => window.__waiting[i][ok ? 'ok' : 'no'](), [i, ok]); await p.waitForTimeout(60); };

  // ---- 14. Two copies at the same moment: the browser answers the newer one first, and only that answer counts.
  for (const [newer, older] of [[true, true], [true, false], [false, true], [false, false]]) {
    const tag = 'newer copy ' + (newer ? 'works' : 'refused') + ', then the older one ' + (older ? 'works' : 'is refused');
    { // the Share window: the older click was for the players, the newer one for another game master
      const { c, p } = await apart({}, byHand);
      await p.click('#new-create'); await p.click('#btnShare');
      await p.waitForFunction(() => !document.getElementById('share-link-way').disabled && /characters/.test(document.querySelector('.share-way[data-way="link"]').textContent) && /characters/.test(document.querySelector('.share-way[data-way="players"]').textContent));
      await p.evaluate(() => { document.getElementById('stTool').textContent = ''; });
      await p.click('#share-copy'); await p.click('.share-way[data-way="link"] b'); await p.click('#share-copy');
      await settleCopy(p, 1, newer);
      const first = await copyState(p, '#share-copy', '#share-link');
      await settleCopy(p, 0, older);
      const last = await copyState(p, '#share-copy', '#share-link');
      const right = newer
        ? last.button === 'Copied' && !last.note && !last.picked && last.said.join() === 'Link copied for another game master.' && /Link copied for another game master/.test(last.notice)
        : last.button === 'Copy link' && last.note && last.picked && !last.said.length && !/Link copied/.test(last.notice);
      check('Share, ' + tag + ': only the newer answer shows', right && JSON.stringify(first) === JSON.stringify(last), { first, last });
      await c.close();
    }
    { // the Copy JSON window
      const { c, p } = await apart({}, byHand);
      await p.evaluate(() => { Gridwalk.UI.closeModal(); Gridwalk.UI.openTextDump('Copy your map', 'Copy it.', '{"a":1}'); });
      const go = '#modalRoot .foot .btn.primary';
      await p.click(go); await p.click(go);
      await settleCopy(p, 1, newer);
      const first = await copyState(p, go, '#dump-text');
      await settleCopy(p, 0, older);
      const last = await copyState(p, go, '#dump-text');
      const right = newer
        ? last.button === 'Copied' && !last.note && !last.picked && last.said.length === 1 && /Copied\. Paste it/.test(last.notice)
        : last.button === 'Copy JSON' && last.note && last.picked && !last.said.length && !/Copied\. Paste it/.test(last.notice);
      check('Copy JSON, ' + tag + ': only the newer answer shows', right && JSON.stringify(first) === JSON.stringify(last), { first, last });
      await c.close();
    }
  }

  // ---- 15. Copy JSON on a phone: the button says Copied, because the message at the bottom lies under the window.
  {
    const { c, p } = await apart({ viewport: { width: 390, height: 844 }, hasTouch: true }, byHand);
    await p.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans" !important; }' });
    await p.evaluate(() => { Gridwalk.UI.closeModal(); Gridwalk.UI.openTextDump('Copy your map', 'Copy it.', '{"a":1}'); });
    const go = p.locator('#modalRoot .foot .btn.primary'), before = await go.boundingBox();
    await p.click('#modalRoot .foot .btn.primary'); await settleCopy(p, 0, true);
    const after = await go.boundingBox(), s = await copyState(p, '#modalRoot .foot .btn.primary', '#dump-text');
    check('on a phone, Copy JSON reads Copied after a copy and keeps its width', s.button === 'Copied' && Math.abs(after.width - before.width) < 0.6, { s, before, after });
    check('a screen reader is told that the text is copied, and the message at the bottom stays', s.said.join() === 'The text is copied.' && /Copied\. Paste it/.test(s.notice), s);
    await p.waitForTimeout(800);
    const held = await go.textContent();
    await p.screenshot({ path: 'e2e/out/repairs-copy-json-phone.png' });
    await p.waitForFunction(() => document.querySelector('#modalRoot .foot .btn.primary').textContent === 'Copy JSON', null, { timeout: 5000 }).catch(() => {});
    check('and after two seconds it reads Copy JSON again', held === 'Copied' && (await go.textContent()) === 'Copy JSON', [held, await go.textContent()]);
    await c.close();
  }

  // ---- 16. The Map panel shows the Objects and Hazards of the layout that is open.
  {
    const shown = (p) => p.evaluate(() => [document.getElementById('gen-density').value, document.getElementById('gen-hazards').value].join());
    const layout = (p) => p.evaluate(() => JSON.stringify(Gridwalk.Editor.state.map.levels).replace(/"(id|linkedLevelId|linkedObjectId)":"[^"]*"/g, '"$1":0'));
    const openMapPanel = async (p) => { if (!(await p.locator('#gen-density').isVisible())) await p.click('#rail-map'); await p.waitForSelector('#gen-density'); };
    const generate = (p) => p.click('#mapProps button:has-text("Generate starter layout")');
    const { c, p } = await apart();
    await p.selectOption('#new-density', 'busy'); await p.selectOption('#new-hazards', 'many'); await p.fill('#new-seed', 'panel'); await p.click('#new-create');
    await openMapPanel(p);
    check('after New map with Busy and Many, the Map panel shows them', (await shown(p)) === 'busy,many', await shown(p));
    const made = await layout(p);
    await generate(p);
    check('Generate starter layout at once then gives the same map', (await layout(p)) === made);
    await p.selectOption('#gen-density', 'sparse');
    await p.evaluate(() => Gridwalk.Editor.setProp(null, 'name', 'Renamed')); await p.click('#btnUndo');
    check('a value that the DM sets stays through an edit and its Undo', (await shown(p)) === 'sparse,many', await shown(p));
    await generate(p);
    await p.selectOption('#gen-hazards', 'none');
    await p.click('#btnUndo');
    check('after Undo of a generation the panel shows the layout that is then open', (await shown(p)) === 'busy,many', await shown(p));
    await p.click('#btnRedo');
    check('and after Redo the generated one', (await shown(p)) === 'sparse,many', await shown(p));
    await p.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Model.makeMap({ name: 'Blank', width: 10, height: 10 })));
    await p.selectOption('#gen-density', 'normal'); await p.evaluate(() => Gridwalk.Editor.setProp(null, 'name', 'Still blank'));
    check('a map with no known values leaves the choice alone', (await shown(p)) === 'normal,many', await shown(p));
    const hash = await p.evaluate(() => Gridwalk.Generators.encodeLink({ settingId: 'dungeon', seed: 'linked', width: 30, height: 20, levels: 1, density: 'sparse', hazards: 'none' }));
    await c.close();
    const link = await apart({}, undefined, '/#' + hash);
    await link.p.waitForFunction(() => Gridwalk.Editor.state.map.seed === 'linked');
    await openMapPanel(link.p);
    check('after a short link to a generated map, the panel shows its values', (await shown(link.p)) === 'sparse,none', await shown(link.p));
    await link.c.close();
  }

  // Chromium in software logs a driver performance note when a screenshot reads the 3D canvas back; the page did not cause it.
  const counted = errors.filter((e) => !/GL Driver Message \([^,]*, Performance,/.test(e));
  check('no console errors', counted.length === 0, counted);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all small-repair checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
