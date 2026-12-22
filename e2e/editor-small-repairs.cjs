// Browser check of six small interface repairs: the top bar on a narrow window, the brush size labels, no coloured left stripes, the speed
// readings switch, the zoom buttons on the map, and the Blank canvas row in the setting picker.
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

  // Chromium in software logs a driver performance note when a screenshot reads the 3D canvas back; the page did not cause it.
  const counted = errors.filter((e) => !/GL Driver Message \([^,]*, Performance,/.test(e));
  check('no console errors', counted.length === 0, counted);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all small-repair checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
