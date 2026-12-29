// Browser check of the editor under a finger (issue #301): what a DM does on a tablet, with a real touch context. Run `npm run build` first (npm run e2e does).
// The tablet is held sideways (1180 by 820) for the whole list, and upright (820 by 1180) for a shorter one.
// Every gesture goes in as touch input, so the browser applies touch-action and makes the pointer events itself. No check sends a made-up pointer event.
// Taps run in Chromium, Firefox and WebKit. Drags, two-finger pan, pinch and swipes run in Chromium only: Playwright's touchscreen can only tap,
// and the Chromium protocol (Input.dispatchTouchEvent) is what can hold, move and add fingers.
// A green run is emulation: no real tablet, no iPad Safari, no palm, no fingertip size (every touch here lands on an exact point).
// What has no check, because touch cannot do it today or it was not tried, is listed in docs/TESTING.md ("Touch").
// Prints PASS/FAIL lines, writes a screenshot to e2e/out/, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + JSON.stringify(detail) + ')' : '')); if (!ok) failed++; };

/** A pinch on Walk, on what lies on it and on the bars around it must not zoom the page. Texts in the panel and in windows can still be zoomed, for people who need it, and from there every view can be zoomed back. */
async function pagePinch({ page, G, until, send, frames, tap, map, cdp }) {
  await tap('#new-blank'); await tap('#new-create');
  await page.keyboard.press('Shift');
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  const scale = () => G(() => Math.round(visualViewport.scale * 100) / 100);
  /** After a check that failed the page is still zoomed, and the next ones would fail for that alone. */
  const reset = async () => { await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }); await until(() => visualViewport.scale === 1); };
  /** Two fingers go from `from` to `to` pixels on either side of a point, beside it or above and below. */
  const spread = async (x, y, from, to, upright) => {
    const at = (d) => (upright ? [{ x, y: y - d, id: 1 }, { x, y: y + d, id: 2 }] : [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }]);
    await send('touchStart', at(from));
    for (let i = 1; i <= 6; i++) { await send('touchMove', at(from + (to - from) * i / 6)); await page.waitForTimeout(16); }
    await send('touchEnd', []);
    await page.waitForTimeout(200);
    await frames();
  };
  /** Two fingers start inside the element and go to 300 pixels apart. */
  const pinch = async (selector) => {
    const b = await page.locator(selector).first().boundingBox(), narrow = b.width < 100, x = Math.min(b.x + b.width / 2, 1000), y = b.y + (narrow ? 200 : Math.min(b.height / 2, 60)), near = narrow ? 60 : Math.min(b.width * 0.35, 60);
    await spread(x, y, near, 150, narrow);
  };
  const before = await scale();
  await page.locator('#btnViewFp').click();
  await until(() => Gridwalk.Editor.state.mode === 'fp');
  // The hint at a door, the warning and a message come and go, so they are kept on screen for this check.
  await page.addStyleTag({ content: '#fpPrompt[hidden], #fpAlert[hidden] { display: block !important; min-width: 200px; min-height: 30px; }' });
  await G(() => Gridwalk.UI.toast('A message over the view.', 'warn'));
  for (const [what, selector] of [['the view', '#fp'], ['the small map', '#fpMini'], ['the line under the small map', '#fpTop'], ['the hint at a door', '#fpPrompt'], ['a warning', '#fpAlert'], ['a message', '#toasts .toast'], ['the level button', '#btnLevel'], ['the line under it', '#status'], ['the top bar', '#topbar'], ['the rail', '#rail']]) {
    const was = await scale();
    await pinch(selector);
    check('in Walk a pinch on ' + what + ' does not zoom the page', was === 1 && (await scale()) === 1, { before, was, now: await scale() });
    await reset();
  }
  await page.locator('#btnView2d').click();
  await until(() => Gridwalk.Editor.state.mode === '2d');
  await page.locator('#rail-levels').click();
  await pinch('#levelProps');
  check('a pinch on the texts of the panel still zooms the page', before === 1 && (await scale()) > 1.5, await scale());
  // What is left of the page on the screen can be all map or all 3D view, so two fingers there have to bring the page back.
  await reset();
  for (const [what, button, selector] of [['the map', '#btnView2d', '#cv'], ['Walk', '#btnViewFp', '#fp'], ["Bird's-eye", '#btnView3d', '.view3d-frame']]) {
    await page.locator(button).click();
    await until((s) => { const el = document.querySelector(s); return !!el && el.getBoundingClientRect().width > 400; }, selector);
    if (selector === '.view3d-frame') await page.waitForFunction(() => { const w = document.querySelector('.view3d-frame').contentWindow; return !!(w && w.Spike && w.Spike.world && w.Spike.world.map); }, null, { timeout: 90000 });
    const first = await scale();
    // The page zooms about the middle of the panel, so a part of the view stays on the screen.
    const edge = await page.locator('#left').boundingBox();
    await spread(edge.x + edge.width / 2, 560, 60, 100);
    const zoomed = await scale(), was = await map();
    /** The middle of the view's visible part, counted from the corner of what is visible, which is how the browser takes a finger's place while the page is zoomed. */
    const place = () => G((s) => { const v = visualViewport, r = document.querySelector(s).getBoundingClientRect(), x0 = Math.max(r.left, v.offsetLeft), x1 = Math.min(r.right, v.offsetLeft + v.width), y0 = Math.max(r.top, v.offsetTop), y1 = Math.min(r.bottom, v.offsetTop + v.height), x = (x0 + x1) / 2, y = (y0 + y1) / 2; return { x: x - v.offsetLeft, y: y - v.offsetTop, half: (x1 - x0) * 0.4, on: [-0.4, 0.4].every((k) => document.elementFromPoint(x + (x1 - x0) * k, y) === document.querySelector(s)) }; }, selector);
    const spot = await place();
    for (let i = 0; i < 4 && (await scale()) > 1; i++) { const p = await place(); if (p.on) await spread(p.x, p.y, p.half, p.half / 12); }
    check('a page that was zoomed on the panel is zoomed back by a pinch on ' + what + ', which changes nothing on the map', first === 1 && zoomed > 1.2 && spot.on && (await scale()) === 1 && (await map()).undo === was.undo, { first, zoomed, spot, now: await scale() });
    await reset();
  }
}

/** A swipe must not leave the editor. Chromium goes back a page when nothing on the page wants the swipe, so each one starts with an earlier page to go back to. */
async function swipes({ page, G, until, send }) {
  const FROM = 'data:text/html,the page before the editor';
  for (const [where, open, selector] of [['the map', null, '#cv'], ['Walk', '#btnViewFp', '#fp'], ['the line under Walk', '#btnViewFp', '#status'], ["Bird's-eye", '#btnView3d', '.view3d-frame'], ["the bar of Bird's-eye in its own tab", 'tab', '#bar']]) {
    await page.goto(FROM);
    if (open === 'tab') await page.goto(await E2E.url('/birdseye/index.html'));
    else {
      await E2E.openEditor(page);
      await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
      await page.keyboard.press('Shift');
      if (await G(() => !document.getElementById('modalRoot').hidden)) await page.keyboard.press('Escape');
      if (open) await page.locator(open).click();
    }
    const there = await until((s) => { const el = document.querySelector(s), box = document.getElementById('modalRoot'); return !!el && el.getBoundingClientRect().width > 400 && (!box || box.hidden); }, selector);
    const b = await page.locator(selector).boundingBox(), y = b.y + b.height / 2, x = b.x + b.width * 0.2;
    await send('touchStart', [{ x, y }]);
    for (let i = 1; i <= 8; i++) { await send('touchMove', [{ x: x + b.width * 0.075 * i, y }]); await page.waitForTimeout(16); }
    await send('touchEnd', []);
    await page.waitForTimeout(600); // going back takes a moment, and there is nothing to wait for when it does not happen
    check('a swipe to the right on ' + where + ' stays in the editor', there && page.url().startsWith('http'), { there, url: page.url().slice(0, 40) });
  }
}

/** A shorter list on the tablet held upright, where the panel starts closed and the top bar is narrow. `t` is a tablet() of the run below. */
async function upright(t) {
  const { viewport, G, afterWindow, tapAt, tap, cdp, drag, twoFingers, cutShort, fresh, furnish, view, at, map, unchanged, pick } = t;
  await tap('#new-blank'); await tap('#new-create');
  await afterWindow();
  // Held upright, the panel lies over the left of the map and over Select, Measure and Erase. A tap on a rail tool opens it, so the list closes it again.
  const panelWidth = () => G(() => document.getElementById('left').getBoundingClientRect().width);
  const first = await panelWidth();
  await tap('#btnLeft');
  const wide = await panelWidth();
  await tap('#btnLeft');
  check('upright: the panel starts closed, opens and closes', first === 0 && wide > 200 && (await panelWidth()) === 0, { first, wide, now: await panelWidth() });
  const use = async (tool) => { await pick(tool); if (await panelWidth()) await tap('#btnLeft'); };
  await fresh();
  check('upright: a new map by touch, and the map under the finger fits on the canvas', await G(() => 170 + 14 * 40 <= document.getElementById('cv').clientWidth && document.getElementById('modalRoot').hidden));
  // Compared with the size the tablet was given. innerWidth would not do: on a mobile page Chromium lets it grow with whatever sticks out.
  const pageWidth = await G(() => document.documentElement.scrollWidth);
  check('upright: the page is no wider than the screen', pageWidth <= viewport.width, { pageWidth, screen: viewport.width });
  await use('brush');
  await tapAt(await at(2.5, 2.5));
  let m = await map();
  const painted = JSON.stringify(m.floor) === '["2,2"]' && m.undo === 1;
  await tap('#btnUndo');
  check('upright: a tap paints a square and a tap on Undo takes it back', painted && (await map()).floor.length === 0, m);
  await use('object');
  await tapAt(await at(7.5, 7.5));
  m = await map();
  check('upright: a tap with Objects places the object', m.objects.length === 1 && m.objects[0].x === 7 && m.objects[0].y === 7, m.objects);
  await tap('#btnHelp');
  const open = await G(() => !document.getElementById('modalRoot').hidden);
  await afterWindow();
  await tap('#modalRoot button:text-is("Close")');
  check('upright: a window opens and closes', open && (await G(() => document.getElementById('modalRoot').hidden)));
  await afterWindow();
  if (!cdp) return;
  await fresh();
  await use('wall');
  await drag(await at(2.2, 3), await at(5.8, 3));
  m = await map();
  check('upright: a drag with Wall draws four walls', m.edges.length === 4 && m.undo === 1, m.edges);
  await fresh();
  await use('select');
  await furnish();
  await tapAt(await at(4.5, 6.5));
  await drag(await at(4.5, 6.5), await at(8.5, 7.5));
  m = await map();
  check('upright: a tap selects an object and a drag moves it', m.selected.length === 1 && m.objects[0].x === 8 && m.objects[0].y === 7 && m.undo === 1, m);
  await fresh();
  await use('brush');
  let v0 = await view();
  let a = await at(4, 6), b = await at(8, 6);
  await twoFingers(a, b, { x: a.x - 60, y: a.y }, { x: b.x + 60, y: b.y });
  let v = await view();
  check('upright: a pinch zooms and paints nothing', v.zoom > v0.zoom * 1.2 && (await map()).undo === 0 && (await map()).floor.length === 0, { v0, v });
  await fresh();
  v0 = await view();
  a = await at(4, 6); b = await at(8, 6);
  await twoFingers(a, b, { x: a.x + 50, y: a.y + 90 }, { x: b.x + 50, y: b.y + 90 });
  v = await view();
  check('upright: two fingers move the map and paint nothing', Math.abs(v.ox - v0.ox - 50) < 1 && Math.abs(v.oy - v0.oy - 90) < 1 && (await map()).undo === 0, { v0, v });
  await fresh();
  const was = await map(), started = await cutShort(await at(2.5, 2.5), await at(6.5, 2.5), () => G(() => Gridwalk.Editor.level().cells[2][4] !== null));
  m = await map();
  check('upright: a second finger during a Brush stroke takes it back', started && unchanged(m, was), { started, m });
}

/** Walk on a phone held upright (issue #301): the words in the view stay inside it, no line holds one word alone, and the page never scrolls sideways.
    Verdana stands in for the wider letters of other machines. `t` is a tablet() of the run below, at a phone's size. */
async function phoneWalk({ page, G, until, tap, viewport }) {
  const at = 'on a screen ' + viewport.width + ' pixels wide, ';
  await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
  await page.keyboard.press('Shift');
  if (await G(() => !document.getElementById('modalRoot').hidden)) await page.keyboard.press('Escape');
  await tap('#btnViewFp');
  await until(() => Gridwalk.Editor.state.mode === 'fp');
  /** The element's words as they are drawn: whether they stay in the view, and how many words the last line holds. */
  const read = (id) => G((id) => {
    const el = document.getElementById(id), view = document.getElementById('fpWrap').getBoundingClientRect(), box = el.getBoundingClientRect(), blocks = [];
    let inside = !el.hidden && box.left >= view.left && box.right <= view.right && box.top >= view.top && box.bottom <= view.bottom, lone = false;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const lines = new Map();
      for (const m of n.textContent.matchAll(/[^ \u00a0]+/g)) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const w = r.getBoundingClientRect(), y = Math.round(w.top / 4);
        if (w.left < view.left || w.right > view.right) inside = false;
        lines.set(y, (lines.get(y) || 0) + 1);
      }
      if (lines.size > 1 && lines.get(Math.max(...lines.keys())) < 2) lone = true;
      blocks.push(n.textContent);
    }
    return { inside, lone, text: blocks.join(' | ').replace(/\u00a0/g, ' '), box: [Math.round(box.left), Math.round(box.right)], view: [Math.round(view.left), Math.round(view.right)], page: document.documentElement.scrollWidth };
  }, id);
  const fits = (s) => s.inside && !s.lone && s.page <= viewport.width;
  for (const font of ['', 'Verdana']) {
    if (font) await page.addStyleTag({ content: '* { font-family: ' + font + ' !important; }' });
    const with_ = font ? ' with ' + font : '';
    await G(() => Gridwalk.Raycaster.setMouseMode('drag'));
    await until(() => !document.getElementById('fpMouse').hidden);
    let s = await read('fpMouse');
    check(at + 'the Walk hint speaks of a drag, not of a mouse, and stays in the view' + with_, fits(s) && /^Drag on the view to look around \|/.test(s.text) && !/mouse/i.test(s.text), s);
    s = await read('fpHelp');
    check(at + 'the line of keys in Walk stays in the view' + with_, fits(s), s);
    await page.keyboard.press('m'); // the longest of the messages
    await until(() => !document.getElementById('fpPrompt').hidden);
    s = await read('fpPrompt');
    check(at + 'a long message in Walk stays in the view' + with_, fits(s) && /Hold and drag is on/.test(s.text), s);
    const clear = await G(() => document.getElementById('fpPrompt').getBoundingClientRect().bottom <= document.getElementById('fpHelp').getBoundingClientRect().top);
    check(at + 'that message does not cover the line of keys' + with_, clear);
    // The warning at a trap goes away at the next frame unless a step set it, so it is filled and read in one go.
    const warning = await G(() => {
      const el = document.getElementById('fpAlert'), view = document.getElementById('fpWrap').getBoundingClientRect();
      el.textContent = 'Poisoned needle in the lock of the old chest  \u00b7  DC 15  \u00b7  hazard'; el.hidden = false;
      const b = el.getBoundingClientRect();
      return { inside: b.left >= view.left && b.right <= view.right, page: document.documentElement.scrollWidth };
    });
    check(at + 'a long warning in Walk stays in the view' + with_, warning.inside && warning.page <= viewport.width, warning);
    // A level's name can be one long word. The next frame writes these lines again, so each is filled and read in one go.
    const name = await G(() => ['fpPrompt', 'fpAlert', 'fpTop'].map((id) => {
      const el = document.getElementById(id), view = document.getElementById('fpWrap').getBoundingClientRect();
      el.textContent = 'E  Trapdoor to Schwarzwasserkatakombenuntergeschossgewoelbe'; el.hidden = false;
      const range = document.createRange(); range.selectNodeContents(el);
      const words = range.getBoundingClientRect(), box = el.getBoundingClientRect();
      return { id, inside: Math.min(words.left, box.left) >= view.left && Math.max(words.right, box.right) <= view.right + 0.5, page: document.documentElement.scrollWidth };
    }));
    check(at + 'a level name of one long word breaks and stays in the view' + with_, name.every((n) => n.inside && n.page <= viewport.width), name);
    await G(() => Gridwalk.Raycaster.setMouseMode('lock'));
    s = await read('fpMouse');
    check(at + 'the hint of Mouse lock stays in the view' + with_, fits(s) && /^Click the view to look around with the mouse \|/.test(s.text), s);
    await until(() => document.getElementById('fpPrompt').hidden);
  }
  await G(() => Gridwalk.Raycaster.setMouseMode('drag'));
  await page.screenshot({ path: 'e2e/out/x-touch-walk-' + viewport.width + '.png' });
  await tap('#btnView2d');
}

(async () => {
  // Not forced onto software drawing: the checks read the map and the view, not pixels, and a graphics card keeps the run short.
  // A computer without one still gets a WebGL context from --enable-unsafe-swiftshader. Chromium without any WebGL fails here, so a
  // runner that lost it cannot pass with the two Bird's-eye gestures silently left out.
  const browser = await E2E.launch(['--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    const errors = [];
    /** A tablet of this size: its own page, and what a finger does on it. */
    async function tablet(viewport) {
      // isMobile is not offered by Firefox.
      const ctx = await browser.newContext(Object.assign({ viewport, hasTouch: true, reducedMotion: 'reduce' }, E2E.name === 'firefox' ? {} : { isMobile: true }));
      const page = await ctx.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (e) => { if (!/Error creating WebGL context/.test(e.message)) errors.push('pageerror: ' + e.message); }); // Firefox on GitHub has no WebGL, and Bird's-eye says so to the user
      await E2E.openEditor(page);
      const G = (fn, arg) => page.evaluate(fn, arg);
      const frames = () => G(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 }).then(() => true, () => false);
      // The editor ignores a second press at the same place for 0.7 s after a window opens or closes. A key in between ends that
      // (src/editor/ui.ts), so the script presses Shift, which does nothing else, and does not wait.
      const afterWindow = () => page.keyboard.press('Shift');

      /* ---- the finger ---- */
      const tapAt = async (p) => { await page.touchscreen.tap(p.x, p.y); await frames(); };
      /** The middle of an element, and only if a finger there would reach it: nothing lies over it. */
      const spot = async (selector) => {
        const el = page.locator(selector).first();
        await el.waitFor({ state: 'visible' });
        await el.scrollIntoViewIfNeeded();
        const b = await el.boundingBox(), p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        const over = await el.evaluate((e, p) => { const at = document.elementFromPoint(p.x, p.y); return at && (e === at || e.contains(at)) ? null : (at ? at.outerHTML.slice(0, 80) : 'nothing'); }, p);
        if (over) throw new Error(selector + ' is covered by ' + over);
        return p;
      };
      const tap = async (selector) => tapAt(await spot(selector));
      const cdp = E2E.isChromium ? await ctx.newCDPSession(page) : null;
      const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id || 1 })) });
      const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, id: a.id });
      // The fingers come to rest before they lift. A lift while still moving is a flick, and Chromium then takes the next tap as "stop", with no click.
      const rest = async (points) => { await page.waitForTimeout(100); await send('touchMove', points); };
      /** The finger that is down goes from `a` to `b` in steps. */
      const slide = async (a, b, steps = 4) => { for (let i = 1; i <= steps; i++) await send('touchMove', [between(a, b, i / steps)]); };
      /** One finger down at `a`, moved to `b`, lifted. */
      const drag = async (a, b, steps) => {
        await send('touchStart', [a]);
        await slide(a, b, steps);
        await rest([b]);
        await send('touchEnd', []);
        await frames();
      };
      /** A finger that stays where it is for `ms`, then lifts. */
      const hold = async (p, ms) => { await send('touchStart', [p]); await page.waitForTimeout(ms); await send('touchEnd', []); await frames(); };
      /** Two fingers, landing one after the other as they do, from a0 and b0 to a1 and b1. `after` runs while both are still down. */
      const twoFingers = async (a0, b0, a1, b1, after, steps = 4) => {
        const a = Object.assign({ id: 1 }, a0), b = Object.assign({ id: 2 }, b0);
        await send('touchStart', [a]);
        await send('touchStart', [a, b]);
        for (let i = 1; i <= steps; i++) await send('touchMove', [between(a, a1, i / steps), between(b, b1, i / steps)]);
        await rest([Object.assign({ id: 1 }, a1), Object.assign({ id: 2 }, b1)]);
        if (after) await after(Object.assign({ id: 1 }, a1), Object.assign({ id: 2 }, b1));
        await send('touchEnd', []);
        await frames();
      };

      // The map under the finger: 14 by 14 empty squares at a known place, clear of the buttons that float over the map, at either size.
      const fresh = async () => {
        await G(() => { const { Model, Editor } = Gridwalk, map = Model.makeMap({ settingId: 'dungeon', width: 14, height: 14 }); Editor.setMap(map); });
        await frames();
        await G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 40; v.ox = 170; v.oy = 60; Gridwalk.Editor.invalidate(); });
        await frames();
      };
      /** A patch of floor and a barrel on square 4,6, put straight into the map, so a gesture there has something to spoil and Undo starts empty. */
      const furnish = async () => {
        await G(() => {
          const { Model, Editor } = Gridwalk, L = Editor.level();
          for (let y = 5; y <= 8; y++) for (let x = 3; x <= 9; x++) L.cells[y][x] = Model.makeCell('stone');
          L.objects.push(Model.makeObject('barrel', 4, 6));
          Editor.invalidate();
        });
        await frames();
      };
      const view = () => G(() => Object.assign({}, Gridwalk.Editor.state.view));
      /** The page point of a map position, given in squares. */
      const at = async (x, y) => { const b = await page.locator('#cv').boundingBox(), v = await view(); return { x: b.x + v.ox + x * v.zoom, y: b.y + v.oy + y * v.zoom }; };
      const map = () => G(() => {
        const { Editor, History } = Gridwalk, L = Editor.level(), floor = [];
        L.cells.forEach((row, y) => row.forEach((c, x) => { if (c) floor.push(x + ',' + y); }));
        return {
          floor: floor.sort(), edges: L.edges.map((e) => e.x + ',' + e.y + ',' + e.side + ':' + e.type).sort(),
          objects: L.objects.map((o) => ({ id: o.id, type: o.typeId, x: o.x, y: o.y, w: o.w, h: o.h, rotation: o.rotation })),
          undo: History.sizes().undo, redo: History.sizes().redo, selected: Editor.selIds(), selection: Editor.state.selection, tool: Editor.state.tool,
        };
      });
      const unchanged = (m, was) => ['floor', 'edges', 'objects', 'undo', 'redo'].every((k) => JSON.stringify(m[k]) === JSON.stringify(was[k]));
      const pick = async (tool) => {
        if ((await G(() => Gridwalk.Editor.state.tool)) !== tool) await tap((['select', 'measure', 'erase'].includes(tool) ? '#quickTools button' : '#rail .ri') + '[data-tool="' + tool + '"]');
        await frames();
        const now = await G(() => Gridwalk.Editor.state.tool);
        // A check that went on with the wrong tool would prove nothing, so a tap that did not pick the tool fails here.
        if (now !== tool) check('a tap picks the ' + tool + ' tool', false, now);
        return now === tool;
      };
      /** One finger starts to draw at `a` and reaches `b`; then a second finger lands and both move by 30 and 20, then lift.
          `under` says whether the stroke had started before the second finger came, so that the check cannot pass with no stroke at all. */
      const cutShort = async (a, b, under, lift) => {
        await send('touchStart', [a]);
        await slide(a, b);
        await frames();
        const started = await under();
        const one = { x: b.x, y: b.y, id: 1 }, two = { x: b.x + 60, y: b.y + 130, id: 2 }, by = (p) => ({ x: p.x + 30, y: p.y + 20, id: p.id });
        await send('touchStart', [one, two]);
        await send('touchMove', [by(one), by(two)]);
        await rest([by(one), by(two)]);
        if (lift) await lift(by(one), by(two));
        await send('touchEnd', []);
        await frames();
        return started;
      };
      return { viewport, page, G, frames, until, afterWindow, tapAt, spot, tap, cdp, send, rest, slide, drag, hold, twoFingers, cutShort, fresh, furnish, view, at, map, unchanged, pick };
    }

    const { page, G, frames, until, afterWindow, tapAt, spot, tap, cdp, send, rest, slide, drag, hold, twoFingers, cutShort, fresh, furnish, view, at, map, unchanged, pick } = await tablet({ width: 1180, height: 820 });

    /* ---- 1. A new map, by touch, and the proof that the browser sees a finger ---- */
    await tap('#new-blank'); await tap('#new-create');
    await afterWindow();
    check('tapping Blank map and Create map closes the start window', await G(() => document.getElementById('modalRoot').hidden));
    // Not navigator.maxTouchPoints: emulated Firefox and WebKit leave it at 0.
    check('the browser reports a touch screen', await G(() => matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window));
    await G(() => {
      window.__kinds = []; window.__touches = [];
      const cv = document.getElementById('cv');
      cv.addEventListener('pointerdown', (e) => window.__kinds.push(e.pointerType), true);
      for (const type of ['pointerdown', 'pointermove', 'pointerup']) cv.addEventListener(type, (e) => window.__touches.push({ type, id: e.pointerId }), true);
    });

    /* ---- 2. Tools and taps (every browser) ---- */
    await fresh();
    for (const tool of ['room', 'wall', 'door', 'object', 'prefab', 'select', 'measure', 'erase', 'brush']) check('a tap picks the ' + tool + ' tool', await pick(tool));

    await fresh();
    await tapAt(await at(2.5, 2.5));
    let m = await map();
    check('a tap with Brush paints that one square, as one undo step', JSON.stringify(m.floor) === '["2,2"]' && m.undo === 1, m);
    await tap('#btnUndo');
    check('a tap on Undo takes it back', (await map()).floor.length === 0);
    await tap('#btnRedo');
    check('a tap on Redo paints it again', JSON.stringify((await map()).floor) === '["2,2"]');
    check('the map saw a finger, not a mouse', await G(() => window.__kinds.length > 0 && window.__kinds.every((k) => k === 'touch')), await G(() => window.__kinds));

    // docs/FEATURES.md says what a click with Room does, so the mouse is asked too.
    await pick('room');
    for (const [who, press] of [['a tap', tapAt], ['a mouse click', async (p) => { await page.mouse.click(p.x, p.y); await frames(); }]]) {
      await fresh();
      await press(await at(5.5, 5.5));
      m = await map();
      check(who + ' with Room builds one square with four walls, as one undo step', JSON.stringify(m.floor) === '["5,5"]' && m.edges.length === 4 && m.edges.every((e) => e.endsWith(':wall')) && m.undo === 1, m);
    }
    await fresh();

    await pick('door');
    await tapAt(await at(5, 5.5));
    m = await map();
    check('a tap on a grid line with Door places a door there', JSON.stringify(m.edges) === '["5,5,w:door"]', m.edges);

    await pick('object');
    await tapAt(await at(7.5, 7.5));
    m = await map();
    check('a tap with Objects places the object on that square', m.objects.length === 1 && m.objects[0].x === 7 && m.objects[0].y === 7, m.objects);
    const badge = await G(() => Gridwalk.Editor.badge()), box = await page.locator('#cv').boundingBox();
    if (badge) await tapAt({ x: box.x + badge.x, y: box.y + badge.y });
    m = await map();
    check('a tap on the round turn arrow turns it, and places nothing', !!badge && m.objects.length === 1 && m.objects[0].rotation === 90, { badge, objects: m.objects });

    // A fingertip seldom lands on the middle of the arrow. It reaches further than the mouse, but the middle of the next square still means that square.
    const barrel = async () => { await fresh(); await pick('object'); await G(() => Gridwalk.Editor.pickCatalog('barrel')); await tapAt(await at(7.5, 7.5)); const b = await G(() => Gridwalk.Editor.badge()), c = await page.locator('#cv').boundingBox(); return { x: c.x + b.x, y: c.y + b.y }; };
    for (const [dx, dy] of [[0, -15], [15, 0], [12, -14], [0, 11]]) {
      const b = await barrel();
      await tapAt({ x: b.x + dx, y: b.y + dy });
      m = await map();
      check('a tap ' + Math.round(Math.hypot(dx, dy)) + ' pixels beside the turn arrow (' + dx + ', ' + dy + ') still turns the object', m.objects.length === 1 && m.objects[0].rotation === 90, m.objects);
    }
    await barrel();
    await tapAt(await at(8.5, 6.5));
    m = await map();
    check('a tap on the middle of the square under the turn arrow places there', m.objects.length === 2 && m.objects[1].x === 8 && m.objects[1].y === 6 && m.objects[0].rotation === 0, m.objects);
    { const b = await barrel(); await page.mouse.click(b.x, b.y - 15); }
    m = await map();
    check('a mouse click 15 pixels beside the turn arrow places, as before', m.objects.length === 2 && m.objects[0].rotation === 0, m.objects);

    await fresh();
    await pick('object');
    await tapAt(await at(7.5, 7.5));
    await G(() => { const E = Gridwalk.Editor; E.rotateObject(E.level().objects[0].id, 1); });
    await pick('select');
    await tapAt(await at(7.5, 7.5));
    check('a tap with Select selects the object', (await map()).selected.length === 1);
    await tap('#props button:text-is("Rotate (R)")');
    check('a tap on Rotate in the panel turns it again', (await map()).objects[0].rotation === 180);
    await tap('#props button:text-is("Duplicate")');
    check('a tap on Duplicate makes a second one', (await map()).objects.length === 2);
    await tap('#props button:text-is("Delete")');
    check('a tap on Delete removes it', (await map()).objects.length === 1);

    await pick('erase');
    await tapAt(await at(7.5, 7.5));
    check('a tap with Erase removes the object', (await map()).objects.length === 0);

    await fresh();
    await pick('prefab');
    await tapAt(await at(6.5, 6.5));
    m = await map();
    check('a tap with Prebuilts stamps the prebuilt, as one undo step', m.floor.length > 1 && m.undo === 1, { floor: m.floor.length, undo: m.undo });

    await fresh();
    await pick('brush');
    let v0 = await view();
    await tap('#btnZoomIn');
    const zoomed = await until((z) => Gridwalk.Editor.state.view.zoom > z * 1.2, v0.zoom);
    await tap('#btnZoomOut');
    const back = await until((z) => Math.abs(Gridwalk.Editor.state.view.zoom - z) < 0.5, v0.zoom);
    // Half of the map is pushed off the canvas, so Fit has work to do.
    await G(() => { Gridwalk.Editor.state.view.ox = -280; Gridwalk.Editor.invalidate(); });
    const wholeMap = () => G(() => { const v = Gridwalk.Editor.state.view, c = document.getElementById('cv'); return v.ox >= 0 && v.oy >= 0 && v.ox + 14 * v.zoom <= c.clientWidth && v.oy + 14 * v.zoom <= c.clientHeight; });
    const cut = !(await wholeMap());
    await tap('#btnZoomFit');
    const fitted = await wholeMap();
    check('taps on zoom in and zoom out change the zoom, Fit brings the whole map back, and none of them paints', zoomed && back && cut && fitted && (await map()).undo === 0, { zoomed, back, cut, fitted, view: await view() });

    /* ---- 3. One finger dragged over the map (Chromium) ---- */
    if (!cdp) E2E.skip('drags, two fingers, held fingers and swipes by touch', 'Playwright can only tap here');
    else {
      await fresh();
      await pick('brush');
      v0 = await view();
      await drag(await at(2.5, 2.5), await at(6.5, 2.5));
      m = await map();
      check('a drag with Brush paints the line as one undo step, and the map does not move', JSON.stringify(m.floor) === '["2,2","3,2","4,2","5,2","6,2"]' && m.undo === 1 && JSON.stringify(await view()) === JSON.stringify(v0), { floor: m.floor, undo: m.undo, view: await view() });

      await fresh();
      await pick('room');
      await drag(await at(2.5, 2.5), await at(4.5, 4.5));
      m = await map();
      check('a drag with Room builds 3 by 3 squares of floor with 12 walls', m.floor.length === 9 && m.edges.length === 12 && m.edges.every((e) => e.endsWith(':wall')), { floor: m.floor.length, edges: m.edges });

      await fresh();
      await pick('wall');
      await drag(await at(2.2, 3), await at(5.8, 3));
      m = await map();
      check('a drag along a grid line with Wall draws four walls', JSON.stringify(m.edges) === '["2,3,n:wall","3,3,n:wall","4,3,n:wall","5,3,n:wall"]', m.edges);

      await fresh();
      await pick('object');
      await tapAt(await at(4.5, 4.5));
      await pick('select');
      await tapAt(await at(4.5, 4.5));
      await drag(await at(4.5, 4.5), await at(8.5, 6.5));
      m = await map();
      check('with Select, a drag on an object moves it', m.objects.length === 1 && m.objects[0].x === 8 && m.objects[0].y === 6 && m.undo === 2, m);
      // The two handles of the selected object. The finger lands on their exact middle: a real fingertip is far wider than the handle.
      const handle = async (which) => {
        const o = (await map()).objects[0], [w, h] = o.rotation % 180 ? [o.h, o.w] : [o.w, o.h];
        if (which === 'resize') { const p = await at(o.x + w, o.y + h); return { x: p.x + 4, y: p.y + 4 }; }
        const p = await at(o.x + w / 2, o.y); return { x: p.x, y: p.y - 24 };
      };
      const before = m.objects[0];
      const corner = await handle('resize');
      await drag(corner, await at(before.x + before.w + 0.5, before.y + before.h - 0.5));
      m = await map();
      check('a drag on the resize handle makes it one square wider', m.objects[0].w === before.w + 1 && m.objects[0].h === before.h, { before, after: m.objects[0] });
      const top = await handle('rotate');
      await drag(top, await at(m.objects[0].x + 4, m.objects[0].y + m.objects[0].h / 2));
      check('a drag on the round handle turns it', (await map()).objects[0].rotation === 90, (await map()).objects);
      for (const [dx, dy] of [[0, -16], [16, 0], [-14, 14]]) {
        await fresh();
        await furnish();
        await tapAt(await at(4.5, 6.5));
        const h = await handle('rotate');
        await drag({ x: h.x + dx, y: h.y + dy }, await at(8.5, 6.5));
        m = await map();
        check('a drag that starts ' + Math.round(Math.hypot(dx, dy)) + ' pixels beside the round handle (' + dx + ', ' + dy + ') turns the object', m.objects[0].rotation === 90 && m.undo === 1, m);
      }
      // The reach ends where something else is meant: the object itself, a neighbour, a wall.
      await fresh();
      await furnish();
      await G(() => { const E = Gridwalk.Editor, L = E.level(); L.objects.push(Gridwalk.Model.makeObject('crate', 4, 5)); E.putEdge(3, 6, 'n', { type: 'wall' }); E.putEdge(4, 6, 'n', { type: 'wall' }); E.invalidate(); });
      const ids = (await map()).objects.map((o) => o.id), turn = async () => { await tapAt(await at(2.5, 2.5)); await tapAt(await at(4.5, 6.5)); return handle('rotate'); };
      let h = await turn();
      await tapAt({ x: h.x, y: h.y - 13 });
      check('a tap 13 pixels above the round handle, on an object that stands there, selects that object', (await map()).selected[0] === ids[1], { ids, m: await map() });
      h = await turn();
      await tapAt({ x: h.x + 6, y: h.y + 19 });
      check('a tap on the wall between them selects the wall', ((await map()).selection || {}).kind === 'edge', (await map()).selection);
      h = await turn();
      { const was = await map(); await drag({ x: h.x, y: h.y + 32 }, await at(7.5, 6.3)); m = await map(); check('a drag from the top of the object still moves it', m.objects[0].x === 7 && m.objects[0].rotation === was.objects[0].rotation, m.objects); }

      await fresh();
      await pick('object');
      await tapAt(await at(3.5, 3.5));
      await tapAt(await at(5.5, 3.5));
      await pick('select');
      await drag(await at(1.5, 2.5), await at(8.5, 5.5));
      check('a drag from empty space box-selects both objects', (await map()).selected.length === 2, await map());

      await fresh();
      await pick('room');
      await drag(await at(2.5, 2.5), await at(6.5, 6.5));
      await pick('erase');
      await drag(await at(2.5, 2.5), await at(4.5, 6.5));
      m = await map();
      check('a drag with Erase clears the floor in the area', m.floor.length === 10 && m.floor.every((c) => +c.split(',')[0] >= 5), m.floor);

      await fresh();
      await pick('measure');
      await drag(await at(2.5, 2.5), await at(6.5, 2.5));
      const measured = await G(() => Gridwalk.Editor.state.measure);
      await tapAt(await at(9.5, 9.5));
      check('a drag with Measure measures, and a tap clears it', !!measured && measured.x0 === 2 && measured.x1 === 6 && (await G(() => Gridwalk.Editor.state.measure)) === null, measured);

      await fresh();
      await pick('room');
      await drag(await at(2.5, 2.5), await at(4.5, 4.5));
      await pick('select');
      await tap('#mbSelect button >> nth=1');
      await drag(await at(2.5, 2.5), await at(4.5, 4.5));
      const marked = await G(() => Gridwalk.Editor.state.selection);
      await drag(await at(3.5, 3.5), await at(7.5, 7.5));
      m = await map();
      check('with Area, a drag marks squares and a drag inside them moves them, as one more undo step', !!marked && marked.kind === 'area' && marked.x0 === 2 && marked.y1 === 4 && m.floor.length === 9 && m.floor.every((c) => c.split(',').every((n) => +n >= 6 && +n <= 8)) && m.edges.length === 12 && m.undo === 2, { marked, m });
      await tap('#mbSelect button >> nth=0');

      /* ---- 4. Two fingers on the map (Chromium) ---- */
      const ghost = () => G(() => { const h = Gridwalk.Editor.state.hover; return h && h.cx + ',' + h.cy; });
      for (const tool of ['brush', 'room', 'wall', 'erase', 'select']) {
        await fresh();
        await pick(tool);
        // Erase and Select can only do harm where something is, so for them the first finger lands on the barrel.
        const onBarrel = tool === 'erase' || tool === 'select', y = onBarrel ? 6.5 : 6;
        if (onBarrel) await furnish();
        v0 = await view();
        const was = await map(), a = await at(4.5, y), b = await at(8.5, y);
        let shown = 'not asked';
        await twoFingers(a, b, { x: a.x + 60, y: a.y + 40 }, { x: b.x + 60, y: b.y + 40 }, async () => { shown = await ghost(); });
        const v = await view();
        m = await map();
        check('while two fingers are down with ' + tool + ', no preview is drawn', shown === null, shown);
        check('two fingers with ' + tool + ' move the map with them and change nothing on it', Math.abs(v.ox - v0.ox - 60) < 1 && Math.abs(v.oy - v0.oy - 40) < 1 && Math.abs(v.zoom - v0.zoom) < 0.01 && was.objects.length === (onBarrel ? 1 : 0) && ['floor', 'edges', 'objects', 'undo'].every((k) => JSON.stringify(m[k]) === JSON.stringify(was[k])), { v0, v, was, m });
      }
      // The tools that work at a press wait for the finger to lift, because the first finger of a pinch comes down like any other. The second
      // one lands at once or after a moment. The map has a step to undo and one to redo, and something is selected or measured: all of it must stay.
      const placed = async () => { await fresh(); await furnish(); await G(() => { const E = Gridwalk.Editor; E.addObject(Gridwalk.Model.makeObject('crate', 11, 11)); E.addObject(Gridwalk.Model.makeObject('crate', 12, 11)); E.changed(); E.undo(); }); };
      const wallType = (label) => page.locator('#left button', { hasText: label }).first();
      for (const [what, tool, prepare, first] of [
        ['Door', 'door', null, [6.5, 5.1]],
        ['Objects', 'object', () => tap('#objectModes button >> nth=0'), [7.5, 7.5]],
        ['Scatter', 'object', () => tap('#objectModes button >> nth=2'), [7.5, 7.5]],
        ['Prebuilts', 'prefab', null, [6.5, 6.5]],
        ['Fence', 'wall', async () => { await wallType('Fence').click(); }, [6.2, 9]],
        ['Measure', 'measure', async () => { await drag(await at(3.5, 3.5), await at(8.5, 3.5)); }, [6.5, 6.5]],
        ['Select on an object', 'select', async () => { await tapAt(await at(11.5, 11.5)); }, [4.5, 6.5]],
      ]) for (const pause of [0, 400]) {
        await placed();
        await pick(tool);
        if (prepare) await prepare();
        const look = () => G(() => JSON.stringify([Gridwalk.Editor.state.measure, Gridwalk.Editor.state.selection, Gridwalk.Editor.state.anchor])), had = await look();
        const was = await map(), v0 = await view(), a = await at(...first), b = { x: a.x + 160, y: a.y + 40 };
        await send('touchStart', [a]);
        await page.waitForTimeout(pause);
        await twoFingers(a, b, { x: a.x + 60, y: a.y + 40 }, { x: b.x + 60, y: b.y + 40 });
        const v = await view(), m = await map();
        check('two fingers with ' + what + ', the second one ' + (pause ? 'after a moment' : 'at once') + ', move the map and change nothing', was.undo > 0 && was.redo > 0 && unchanged(m, was) && (await look()) === had && Math.abs(v.ox - v0.ox - 60) < 1 && Math.abs(v.oy - v0.oy - 40) < 1, { was, m, had, now: await look(), v0, v });
      }
      await tap('#rail .ri[data-tool="object"]'); await tap('#objectModes button >> nth=0');
      await fresh();
      await tapAt(await at(7.5, 7.5));
      const arrow = await G(() => { const b = Gridwalk.Editor.badge(), c = document.getElementById('cv').getBoundingClientRect(); return { x: c.x + b.x, y: c.y + b.y }; });
      { const was = await map(); await twoFingers(arrow, { x: arrow.x + 150, y: arrow.y }, { x: arrow.x - 30, y: arrow.y }, { x: arrow.x + 180, y: arrow.y }); check('two fingers, the first one on the turn arrow, do not turn the object', was.objects.length === 1 && unchanged(await map(), was), await map()); }
      // One finger: the preview is there as soon as it is down, a tremble does not move it, and past that it goes along and lands where the finger lifts.
      await fresh();
      { const p = await at(7.6, 7.5); await send('touchStart', [p]); await frames(); const down = await ghost(); await send('touchMove', [{ x: p.x - 8, y: p.y }]); await send('touchEnd', []); await frames(); m = await map(); check('a finger that trembles with Objects places on the square where it came down', down === '7,7' && m.objects.length === 1 && m.objects[0].x === 7 && m.objects[0].y === 7, { down, objects: m.objects }); }
      await drag(await at(3.5, 3.5), await at(9.5, 4.5));
      m = await map();
      check('a finger that slides with Objects places one, where it lifts', m.objects.length === 2 && m.objects[1].x === 9 && m.objects[1].y === 4 && m.undo === 2, m.objects);
      await drag(await at(3.5, 3.5), { x: (await at(0, 3.5)).x - 30, y: (await at(0, 3.5)).y });
      check('and one that slides off the map places nothing', (await map()).objects.length === 2, (await map()).objects);
      await send('touchStart', [await at(4.5, 9.5)]); await frames(); await send('touchCancel', []); await frames();
      check('a touch that the system cancels places nothing', (await map()).objects.length === 2, (await map()).objects);
      // The same for a stroke that is half done: a tablet takes the touch away for a gesture of its own, or when it finds that a palm rests on the glass.
      for (const [tool, a, b] of [['brush', [4.5, 10.5], [9.5, 11.5]], ['room', [4.5, 9.5], [8.5, 12.5]], ['wall', [4.5, 10.02], [8.5, 10.02]], ['erase', [3.5, 5.5], [7.5, 7.5]], ['select', [4.5, 6.5], [8.5, 7.5]], ['measure', [3.5, 5.5], [8.5, 8.5]]]) {
        await fresh(); await furnish(); await pick(tool); await G(() => { Gridwalk.Editor.state.anchor = { x: 12, y: 3 }; }); const was = await map(), p = await at(...a), q = await at(...b); // anchor: the ring where Walk starts
        await send('touchStart', [p]); await slide(p, q); await frames(); const under = await G(() => Gridwalk.Editor.state.drag && Gridwalk.Editor.state.drag.type); await send('touchCancel', []); await frames();
        check('a stroke of ' + tool + ' that the system cancels changes nothing', !!under && unchanged(await map(), was) && !(await G(() => Gridwalk.Editor.state.drag || Gridwalk.Editor.state.measure)), { under, now: await map() });
        const ring = await G(() => Gridwalk.Editor.state.anchor); check('and the ring where Walk starts stays, after ' + tool, !!ring && ring.x === 12 && ring.y === 3, ring);
      }
      // Two fingers straight after a zoom button, while the view still eases to its new size.
      await page.emulateMedia({ reducedMotion: 'no-preference' }); await fresh(); await pick('select');
      { const b = await page.locator('#btnZoomIn').boundingBox(), c = await at(7, 7); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(40);
        await twoFingers({ x: c.x - 60, y: c.y }, { x: c.x + 60, y: c.y }, { x: c.x - 120, y: c.y }, { x: c.x + 120, y: c.y }, null, 12); await page.waitForTimeout(500); const z = (await view()).zoom; check('a pinch right after a zoom button follows the fingers', z > 75, z); }
      await page.emulateMedia({ reducedMotion: 'reduce' }); await fresh(); await pick('object');
      // A zoomed-in map goes on under the panel, the bars and the buttons that lie on it. A piece placed there would be out of sight.
      const huge = async () => {
        await G(() => { const { Model, Editor } = Gridwalk; Editor.setMap(Model.makeMap({ settingId: 'dungeon', width: 60, height: 60 })); });
        await frames();
        await G(() => { const v = Gridwalk.Editor.state.view; v.zoom = 40; v.ox = -600; v.oy = -400; Gridwalk.Editor.invalidate(); });
        await frames();
      };
      const middle = async () => { const b = await page.locator('#cv').boundingBox(); return { x: b.x + b.width / 2 + 7, y: b.y + b.height / 2 + 9 }; };
      for (const tool of ['object', 'door', 'prefab']) for (const [what, selector] of [['the panel', '#left'], ['the top bar', '#topbar'], ['the line under the map', '#status'], ['Select, Measure and Erase', '#quickTools'], ['the zoom buttons', '#btnZoomIn']]) {
        await huge();
        await pick(tool);
        const from = await middle(), box = await page.locator(selector).boundingBox(), to = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 300) };
        await send('touchStart', [from]);
        await slide(from, to);
        await frames();
        const over = await ghost();
        await rest([to]);
        await send('touchEnd', []);
        await frames();
        m = await map();
        check('a finger with ' + tool + ' that slides from the map onto ' + what + ' shows no preview there and places nothing', over === null && m.undo === 0 && m.objects.length === 0 && m.edges.length === 0, { over, objects: m.objects, edges: m.edges });
      }
      await huge();
      await pick('object');
      { const from = await middle(), over = await spot('#btnZoomIn'), to = { x: from.x - 80, y: from.y }; await send('touchStart', [from]); await slide(from, over); await slide(over, to); await rest([to]); await send('touchEnd', []); await frames(); m = await map(); const p = await at(m.objects[0] ? m.objects[0].x : 0, m.objects[0] ? m.objects[0].y : 0); check('and one that comes back onto the map places the piece where it lifts', m.objects.length === 1 && Math.abs(p.x - to.x) <= 40 && Math.abs(p.y - to.y) <= 40, { p, to, objects: m.objects }); }
      // A second finger that lands on a button of the map means a pinch as well, so the first one places nothing.
      for (const tool of ['object', 'door', 'prefab']) for (const [what, selector] of [['Select, Measure and Erase', '#quickTools'], ['a zoom button', '#btnZoomIn'], ['the level button', '#btnLevel']]) {
        await fresh();
        await pick(tool);
        const a = await at(7.5, 7.4), b = await page.locator(selector).boundingBox();
        await twoFingers(a, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, { x: a.x + 50, y: a.y }, { x: b.x + b.width / 2 + 50, y: b.y + b.height / 2 });
        m = await map();
        check('two fingers with ' + tool + ', the second one on ' + what + ', place nothing', m.undo === 0 && m.objects.length === 0 && m.edges.length === 0, { objects: m.objects, edges: m.edges });
        await page.keyboard.press('Escape'); await afterWindow();
      }
      // The preview under the finger is what Undo takes back, not the piece before it, and Ctrl+A leaves no drag behind.
      await fresh();
      await pick('object');
      await tapAt(await at(3.5, 3.5));
      await send('touchStart', [await at(9.5, 9.5)]); await frames();
      await page.keyboard.press('Control+z');
      const shown = await ghost();
      await send('touchEnd', []); await frames();
      m = await map();
      check('Undo while a finger holds a preview takes only the preview away', shown === null && m.objects.length === 1 && m.undo === 1 && m.redo === 0, { shown, m });
      await page.keyboard.press('Control+z');
      check('and the next Undo takes the piece before it', (await map()).objects.length === 0);
      await page.keyboard.press('Control+Shift+z');
      await send('touchStart', [await at(9.5, 9.5)]); await frames();
      await page.keyboard.press('Control+a');
      await send('touchMove', [await at(10.5, 10.5)]);
      await send('touchEnd', []); await frames();
      m = await map();
      check('Ctrl+A while a finger holds a preview selects everything, places nothing and leaves no selection box open', m.tool === 'select' && m.objects.length === 1 && m.selected.length === 1 && (await G(() => Gridwalk.Editor.state.drag)) === null, { m, drag: await G(() => Gridwalk.Editor.state.drag) });

      // A hand that rests on the glass is a third finger. When any of the three lifts, the two that stay go on from where they are.
      for (const gone of [0, 1, 2]) {
        await fresh();
        await pick('brush');
        const three = [await at(3, 5), await at(6, 5), await at(9, 12)].map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })), stay = three.filter((_, i) => i !== gone), by = (p, k) => ({ x: p.x + 40 * k, y: p.y + 30 * k, id: p.id });
        for (const n of [1, 2, 3]) await send('touchStart', three.slice(0, n));
        const v0 = await view();
        await send('touchEnd', [three[gone]]);
        await frames();
        const lifted = await view();
        for (const k of [0.5, 1]) await send('touchMove', stay.map((p) => by(p, k)));
        await frames();
        const v = await view();
        await send('touchEnd', []);
        await frames();
        check('with three fingers down, the ' + ['first', 'second', 'third'][gone] + ' one lifts and the other two move the map on from there', JSON.stringify(lifted) === JSON.stringify(v0) && Math.abs(v.zoom - 40) < 0.1 && Math.abs(v.ox - v0.ox - 40) < 1 && Math.abs(v.oy - v0.oy - 30) < 1 && (await map()).floor.length === 0, { v0, lifted, v });
      }

      await fresh();
      await pick('brush');
      for (const [what, from, to, factor] of [['apart', 100, 200, 2], ['together', 200, 100, 0.5]]) {
        v0 = await view();
        const c = await at(6, 6), b = await page.locator('#cv').boundingBox();
        const side = (d) => [{ x: c.x - d / 2, y: c.y }, { x: c.x + d / 2, y: c.y }];
        await twoFingers(...side(from), ...side(to));
        const v = await view();
        const was = (c.x - b.x - v0.ox) / v0.zoom, is = (c.x - b.x - v.ox) / v.zoom;
        check('a pinch with the fingers moving ' + what + ' zooms by ' + factor + ' about the point between them', Math.abs(v.zoom / v0.zoom - factor) < 0.03 && Math.abs(was - is) < 0.1, { v0, v, was, is });
      }
      check('the pinches painted nothing', (await map()).floor.length === 0 && (await map()).undo === 0);

      await fresh();
      await pick('brush');
      const a = await at(3.5, 6.5), b = await at(8.5, 6.5);
      // Lift the second finger and keep moving the first: the leftover finger of a pinch must not start to paint.
      // A touchMove that leaves a finger out does not lift it, so it is lifted by name, and the check asks the page whether it saw that.
      let seen = [], left = 'not asked';
      await twoFingers(a, b, { x: a.x, y: a.y + 40 }, { x: b.x, y: b.y + 40 }, async (first, second) => {
        await frames();
        await G(() => { window.__fingers = window.__touches.filter((t) => t.type === 'pointerdown').slice(-2).map((t) => t.id); window.__touches = []; });
        await send('touchEnd', [second]);
        await frames();
        await send('touchMove', [{ x: first.x + 80, y: first.y, id: 1 }]);
        await send('touchMove', [{ x: first.x + 160, y: first.y, id: 1 }]);
        await frames();
        seen = await G(() => window.__touches.map((t) => t.type + ' ' + (window.__fingers.indexOf(t.id) + 1)));
        left = await ghost();
      });
      check('after a pinch the second finger lifts and the first moves on alone', seen[0] === 'pointerup 2' && seen.length > 1 && seen.slice(1).every((t) => t === 'pointermove 1'), seen);
      m = await map();
      check('the finger left on the glass after a pinch paints nothing, and shows no preview', m.floor.length === 0 && m.undo === 0 && left === null, { m, left });
      await tapAt(await at(2.5, 2.5));
      check('and the next tap paints as usual', (await map()).floor.length === 1);

      /* ---- 4a. A second finger that lands during a stroke (Chromium) ---- */
      const dragging = (type) => () => G((t) => !!Gridwalk.Editor.state.drag && Gridwalk.Editor.state.drag.type === t, type);
      /** Runs one cut-short stroke and checks that the map and the selection are as they were, and that the two fingers then moved the view. */
      const cut = async (what, a, b, under, lift) => {
        const was = await map(), v0 = await view(), started = await cutShort(a, b, under, lift);
        const m = await map(), v = await view();
        check('a second finger during ' + what + ' takes it back and moves the map', started && unchanged(m, was) && JSON.stringify(m.selection) === JSON.stringify(was.selection) && Math.abs(v.ox - v0.ox - 30) < 1 && Math.abs(v.oy - v0.oy - 20) < 1, { started, was, m, v0, v });
      };
      // Brush paints while the finger moves, so this is the stroke that leaves marks to take back. There is a step to redo, which must survive.
      await fresh();
      await pick('brush');
      await tapAt(await at(12.5, 1.5));
      await tap('#btnUndo');
      await cut('a Brush stroke', await at(2.5, 2.5), await at(6.5, 2.5), () => G(() => Gridwalk.Editor.level().cells[2][4] !== null));
      await tap('#btnRedo');
      check('and Redo still brings back the step from before', JSON.stringify((await map()).floor) === '["12,1"]', (await map()).floor);
      // The other order of lifting: the finger that drew goes first, and the second one, left on the glass, moves on.
      await fresh();
      await cut('a Brush stroke, the first finger lifted first', await at(2.5, 2.5), await at(6.5, 2.5), () => G(() => Gridwalk.Editor.level().cells[2][4] !== null), async (one, two) => {
        await send('touchEnd', [one]);
        await send('touchMove', [{ x: two.x - 200, y: two.y, id: 2 }]);
        await frames();
      });
      await tapAt(await at(2.5, 2.5));
      await tapAt(await at(3.5, 2.5));
      await tap('#btnUndo');
      check('after that each tap is its own undo step again', JSON.stringify((await map()).floor) === '["2,2"]' && (await map()).undo === 1, await map());
      for (const [tool, what, from, to, type] of [['room', 'a Room drag', [2.5, 2.5], [5.5, 4.5], 'rect'], ['wall', 'a Wall drag', [2.2, 3], [6.8, 3], 'wall'], ['erase', 'an Erase drag', [3.5, 5.5], [8.5, 7.5], 'erase']]) {
        await fresh();
        await pick(tool);
        await furnish();
        await cut(what, await at(...from), await at(...to), dragging(type));
      }
      for (const [what, from, to, started] of [
        ['the move of an object', () => at(4.5, 6.5), () => at(8.5, 7.5), (o) => o.x === 8],
        ['a pull on the resize handle', () => handle('resize'), () => at(7.5, 6.5), (o) => o.w > 1],
        ['a pull on the turn handle', () => handle('rotate'), () => at(8.5, 6.5), (o) => o.rotation === 90],
      ]) {
        await fresh();
        await pick('select');
        await furnish();
        await tapAt(await at(4.5, 6.5)); // selected first: that shows the handles, and the drag itself then selects nothing
        await cut(what, await from(), await to(), async () => started((await map()).objects[0]));
      }
      // These four change nothing before the finger lifts, so a drag that is not taken back does its harm at the end.
      await fresh();
      await furnish();
      await cut('a box-select drag', await at(2.5, 4.5), await at(6.5, 8.5), dragging('marquee'));
      await tap('#mbSelect button >> nth=1');
      await cut('marking an area', await at(3.5, 5.5), await at(5.5, 7.5), dragging('mark'));
      await fresh();
      await furnish();
      await drag(await at(3.5, 5.5), await at(5.5, 7.5));
      check('an area is marked before the next check moves it', ((await map()).selection || {}).kind === 'area', (await map()).selection);
      await cut('the move of an area', await at(4.5, 6.5), await at(8.5, 9.5), dragging('area'));
      await tap('#mbSelect button >> nth=0');
      await fresh();
      await pick('object');
      await furnish();
      await tap('#objectModes button >> nth=2');
      await cut('a Scatter drag', await at(3.5, 7.5), await at(9.5, 7.5), dragging('scatter'));
      await tap('#objectModes button >> nth=0');

      /* ---- 4c. A finger held still (Chromium) ---- */
      await fresh();
      await pick('brush');
      await hold(await at(2.5, 2.5), 600);
      m = await map();
      check('a held finger with Brush paints one square, as one undo step', JSON.stringify(m.floor) === '["2,2"]' && m.undo === 1, m);
      await fresh();
      await pick('object');
      await hold(await at(7.5, 7.5), 600);
      m = await map();
      check('a held finger with Objects places one object', m.objects.length === 1 && m.undo === 1, m.objects);
      await fresh();
      await pick('select');
      await furnish();
      let was = await map();
      await hold(await at(4.5, 6.5), 600);
      m = await map();
      check('a held finger with Select selects the object and moves nothing', m.selected.length === 1 && unchanged(m, was), m);
      { const a = await at(4.5, 6.5), b = await at(8.5, 7.5); await send('touchStart', [a]); await page.waitForTimeout(600); await slide(a, b); await rest([b]); await send('touchEnd', []); await frames(); } // held, then dragged
      m = await map();
      check('held and then dragged, the object moves, as one undo step', m.objects[0].x === 8 && m.objects[0].y === 7 && m.undo === 1, m);
    }

    /* ---- 4b. Dress a room: a finger that lifts where it came down fills the room, and a pinch does not ---- */
    const things = async () => { const m = await map(); return { placed: m.objects.length - 1, undo: m.undo }; }; // without the barrel of furnish()
    await fresh();
    await pick('object');
    await tap('#objectModes button >> nth=1');
    check('a tap on Dress a room chooses it', (await G(() => Gridwalk.Editor.state.objectMode)) === 'dress');
    await furnish();
    await tapAt(await at(7.5, 6.5));
    let filled = await things();
    check('a tap on a room fills it, as one undo step', filled.placed > 3 && filled.undo === 1, filled);
    await tap('#btnUndo');
    { const p = await at(7.5, 6.5); await page.touchscreen.tap(p.x, p.y); await page.touchscreen.tap(p.x, p.y); await frames(); }
    filled = await things();
    check('two quick taps fill it once', filled.placed > 3 && filled.undo === 1, filled);
    if (cdp) {
      const look = () => G(() => document.getElementById('cv').toDataURL());
      const start = async () => { await fresh(); await furnish(); };
      const none = (t) => t.placed === 0 && t.undo === 0;
      for (const [what, pause] of [['at once', 0], ['after a moment', 400]]) {
        await start(); v0 = await view();
        const a = await at(4.5, 5.5), b = await at(8.5, 7.5);
        await send('touchStart', [a]); await page.waitForTimeout(pause);
        await twoFingers(a, b, { x: a.x - 40, y: a.y }, { x: b.x + 40, y: b.y });
        const z = await view();
        check('a pinch that starts on a room zooms and fills nothing, with the second finger down ' + what, z.zoom > v0.zoom * 1.2 && none(await things()), { zoom: [v0.zoom, z.zoom], now: await things() });
      }
      await start();
      const empty = await look(), p = await at(7.5, 6.5);
      await send('touchStart', [p]); await frames();
      check('the room shows its outline as soon as the finger is down, and is still empty', (await look()) !== empty && none(await things()), await things());
      await send('touchMove', [{ x: p.x + 5, y: p.y - 4, id: 1 }]); await send('touchEnd', []); await frames();
      filled = await things();
      check('a finger that trembles a little still fills it', filled.placed > 3 && filled.undo === 1, filled);
      await start(); v0 = await view();
      await drag(await at(4.5, 6.5), await at(8.5, 6.5));
      check('a finger dragged over the room fills nothing, and the map does not move', none(await things()) && JSON.stringify(await view()) === JSON.stringify(v0), { now: await things(), view: await view() });
      await send('touchStart', [p]); for (const x of [40, 80, 40, 0]) await send('touchMove', [{ x: p.x + x, y: p.y, id: 1 }]); await send('touchEnd', []); await frames();
      check('nor does one that comes back to where it started', none(await things()), await things());
      await send('touchStart', [p]); await frames(); await send('touchCancel', []); await frames();
      check('a touch that the system cancels fills nothing', none(await things()), await things());
      await send('touchStart', [p]); await frames(); await page.keyboard.press('Escape'); await send('touchEnd', []); await frames();
      check('and neither does one that Esc calls off', none(await things()), await things());
      await tapAt(p); filled = await things();
      check('and the next tap fills the room', filled.placed > 3 && filled.undo === 1, filled);
      await tap('#objectModes button >> nth=2'); await start();
      await drag(await at(3.5, 7.5), await at(9.5, 7.5)); filled = await things();
      check('with Scatter, a finger dragged over the floor sprinkles things, as one undo step', filled.placed > 0 && filled.undo === 1, filled);
    }
    await tap('#objectModes button >> nth=0');

    /* ---- 5. Menus, windows and lists ---- */
    await fresh();
    await pick('brush');
    await tap('#btnFile');
    check('a tap on File opens its menu', await G(() => !document.getElementById('fileMenu').hidden));
    await tap('#btnFile');
    check('a second tap on File closes it', await G(() => document.getElementById('fileMenu').hidden));
    // The map is moved so that a square lies under the spot tapped below: a tap that reached the map would paint it.
    const outside = { x: 1150, y: 400 };
    await G((p) => { const v = Gridwalk.Editor.state.view, b = document.getElementById('cv').getBoundingClientRect(); v.ox = p.x - b.left - 10.5 * v.zoom; v.oy = p.y - b.top - 6.5 * v.zoom; Gridwalk.Editor.invalidate(); }, outside);
    await tap('#btnHelp');
    check('a tap on ? opens the help window', await G(() => !document.getElementById('modalRoot').hidden));
    await afterWindow();
    await tapAt(outside);
    m = await map();
    check('a tap outside the window, over the map, closes it and paints nothing', (await G(() => document.getElementById('modalRoot').hidden)) && m.floor.length === 0 && m.undo === 0, m);
    await afterWindow();
    await tapAt(outside);
    check('the next tap on that spot paints the square there', JSON.stringify((await map()).floor) === '["10,6"]', (await map()).floor);
    // Over a button and over a field, the tap that closes the window or the menu does that one thing: no Undo, and no cursor in the field.
    const front = () => G(() => ({ undo: Gridwalk.History.sizes().undo, open: !document.getElementById('modalRoot').hidden || [...document.querySelectorAll('.menu')].some((el) => !el.hidden), field: /INPUT|TEXTAREA/.test(document.activeElement.tagName) }));
    await pick('object');
    for (const [what, button] of [['Preferences', '#btnPrefs'], ['the File menu', '#btnFile'], ['the list of levels', '#btnLevel']]) for (const [over, selector] of [['Undo', '#btnUndo'], ['the search field', '#left input[type="search"]']]) {
      const p = await spot(selector);
      await tap(button);
      const open = (await front()).open;
      await afterWindow();
      await tapAt(p);
      await page.waitForTimeout(100);
      const now = await front();
      check('a tap beside ' + what + ', over ' + over + ', closes it and does nothing else', open && !now.open && now.undo === 1 && !now.field, { open, now });
      await afterWindow();
    }
    if (cdp) {
      await pick('brush');
      for (const [what, button] of [['Preferences', '#btnPrefs'], ['the File menu', '#btnFile']]) {
        await tap(button);
        await afterWindow();
        const was = await map(), a = { x: 1000, y: 600 }, b = { x: 1120, y: 600 };
        await twoFingers(a, b, { x: a.x - 40, y: a.y }, { x: b.x + 30, y: b.y });
        check('two fingers beside ' + what + ' close it and paint nothing', !(await front()).open && unchanged(await map(), was), { front: await front(), m: await map() });
        await afterWindow();
      }
    }
    await tap('#btnUndo');
    check('and the next tap on Undo undoes', (await front()).undo === 0, await front());
    await tap('#btnPrefs');
    await afterWindow();
    await tap('#modalRoot button:text-is("Close")');
    check('Preferences opens and its Close button closes it', await G(() => document.getElementById('modalRoot').hidden));
    await afterWindow();

    const panelWidth = () => G(() => document.getElementById('left').getBoundingClientRect().width);
    await tap('#btnLeft');
    const shut = await panelWidth();
    await tap('#btnLeft');
    check('a tap on the panel button closes the panel, and another opens it', shut === 0 && (await panelWidth()) > 200, { shut, now: await panelWidth() });
    await tap('#rail-levels');
    check('a tap on Levels in the rail opens the Levels panel', await until(() => !document.getElementById('levelsSection').hidden), await G(() => ({ tool: Gridwalk.Editor.state.tool, shown: document.getElementById('left').innerText.slice(0, 80) })));
    await tap('#btnAddLevel');
    const levels = () => G(() => ({ n: Gridwalk.Editor.state.map.levels.length, on: Gridwalk.Editor.state.levelIndex }));
    const added = await levels();
    await tap('#btnLevel'); await tap('#levelPick .mi[data-i="0"]');
    check('a level is added by touch, and the level button switches back', added.n === 2 && added.on === 1 && (await levels()).on === 0, { added, now: await levels() });
    await tap('#rail-levels');
    const closed = await panelWidth();
    await tap('#rail-levels');
    check('a second tap on Levels in the rail closes the panel, and a third opens it', closed === 0 && (await panelWidth()) > 200, { closed, now: await panelWidth() });
    if (!E2E.isChromium) E2E.skip('two quick taps on a level open its name box', 'emulated taps here give no dblclick event, so the box does not open');
    else {
      await afterWindow();
      await tap('#lvRows .lv[data-i="0"]'); await tap('#lvRows .lv[data-i="0"]');
      check('two quick taps on a level open its name box', await until(() => !!document.activeElement && document.activeElement.id === 'prop-level-name'));
    }

    await tap('#rail .ri[data-tool="object"]');
    await tap('#libOpenAll');
    const first = await G(() => Gridwalk.Editor.state.objectTypeId);
    await tap('#catalog .cat-item[data-type-id]:not(.on) >> nth=0');
    const chosen = await G(() => Gridwalk.Editor.state.objectTypeId);
    check('a tap on an object in the list picks it', chosen !== first, { first, chosen });
    if (cdp) {
      const panel = await page.locator('#left').boundingBox();
      await G(() => { document.getElementById('left').scrollTop = 0; });
      await drag({ x: panel.x + panel.width / 2, y: panel.y + panel.height - 60 }, { x: panel.x + panel.width / 2, y: panel.y + 100 });
      const scrolled = await until(() => document.getElementById('left').scrollTop > 100);
      check('a swipe up the object list scrolls it and picks nothing', scrolled && (await G(() => Gridwalk.Editor.state.objectTypeId)) === chosen, { scrolled, now: await G(() => Gridwalk.Editor.state.objectTypeId) });
    }

    await tap('#btnFile'); await tap('#btnHome');
    await page.waitForSelector('#modalRoot .home');
    await afterWindow();
    await tap('#modalRoot .sample-card[data-sample="forest"] .kept-open');
    check('File, Home and a tap on a sample map open that map', await until(() => document.getElementById('modalRoot').hidden && Gridwalk.Editor.state.map.settingId === 'forest'), await G(() => Gridwalk.Editor.state.map.settingId));
    await afterWindow();

    /* ---- 5b. TV mode: the card step has the one press-and-hold of the editor ---- */
    await fresh();
    await furnish();
    let tvWas = await map();
    const tvView = JSON.stringify(await view());
    await tap('#btnFile'); await tap('#btnTvMode');
    const card = () => G(() => parseFloat(document.getElementById('tv-card').style.width));
    const w0 = await card();
    await tap('#tv-more');
    const w1 = await card();
    check('TV mode opens, and a tap on + Larger makes the card outline one step larger', w1 > w0 && w1 - w0 < 1.5, { w0, w1 });
    if (cdp) {
      await hold(await spot('#tv-more'), 900);
      const w2 = await card();
      await page.waitForTimeout(200);
      check('held down, + Larger goes on growing the outline, and stops when the finger lifts', w2 - w1 >= 4 && (await card()) === w2, { w1, w2, later: await card() });
      const c = await spot('#tv-card');
      await drag(c, { x: c.x - 40, y: c.y });
      check('a finger dragged on the outline resizes it', Math.abs(w2 - (await card()) - 40) < 2, { w2, now: await card() });
    }
    await tap('#tv-done');
    if (cdp) {
      // A piece of the picture, 120 pixels square, `dx` and `dy` away from the middle. After the drag the piece from the middle has to lie where the finger went.
      const piece = ([dx, dy]) => { const cv = document.getElementById('tv-map'), k = devicePixelRatio, to = document.createElement('canvas'); to.width = to.height = 120; to.getContext('2d').drawImage(cv, cv.width / 2 + dx * k - 60, cv.height / 2 + dy * k - 60, 120, 120, 0, 0, 120, 120); return to.toDataURL(); };
      const c = await spot('#tv-map'), middle = await G(piece, [0, 0]), other = await G(piece, [200, 100]);
      await drag(c, { x: c.x + 200, y: c.y + 100 });
      let there = '';
      for (let i = 0; i < 50 && there !== middle; i++) { there = await G(piece, [200, 100]); if (there !== middle) await page.waitForTimeout(100); }
      check('a finger dragged in TV mode takes the picture along, as far and the same way', middle !== other && there === middle, { unlike: middle !== other, moved: there !== other });
      await tapAt(c); // wakes the buttons
    }
    await tap('#tv-close');
    m = await map();
    check('a tap on Back to the editor leaves TV mode, with the map and the view as they were', (await G(() => !document.getElementById('tvMode') && document.getElementById('modalRoot').hidden)) && unchanged(m, tvWas) && JSON.stringify(await view()) === tvView, { m, view: await view() });
    await afterWindow();

    /* ---- 6. Walk and Bird's-eye: in and out, and the gestures Bird's-eye has ---- */
    await G(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
    await tap('#btnViewFp');
    check('a tap on Walk opens first person', await until(() => Gridwalk.Editor.state.mode === 'fp'));
    const walker = () => G(() => { const d = Gridwalk.Raycaster.debug(); return { a: d.a, x: d.x, y: d.y, hint: !document.getElementById('fpMouse').hidden, locked: !!document.pointerLockElement }; });
    const eye = await page.locator('#fp').boundingBox(), E = (x, y) => ({ x: eye.x + eye.width * x, y: eye.y + eye.height * y });
    let w = await walker();
    for (const mode of ['drag', 'lock']) {
      await G((m) => Gridwalk.Raycaster.setMouseMode(m), mode);
      await tapAt(E(0.6, 0.4));
      await page.waitForTimeout(150); // a pointer lock comes a moment later
      check('in Walk with the mouse on ' + mode + ', a tap on the view does nothing', JSON.stringify(await walker()) === JSON.stringify(w) && w.hint && !w.locked, { was: w, now: await walker() });
    }
    await G(() => Gridwalk.Raycaster.setMouseMode('drag'));
    if (cdp) {
      await drag(E(0.4, 0.5), { x: E(0.4, 0.5).x + 5, y: E(0.4, 0.5).y });
      check('nor does a finger that trembles', (await walker()).a === w.a, { was: w, now: await walker() });
      await drag(E(0.4, 0.5), { x: E(0.4, 0.5).x + 200, y: E(0.4, 0.5).y }, 8);
      let now = await walker();
      const turned = now.a - w.a;
      check('one finger that drags to the right looks to the right, as a mouse drag does, and the hint goes away', turned > 0.35 && turned < 0.55 && !now.hint && now.x === w.x && now.y === w.y, { was: w, now });
      w = now;
      await drag(E(0.6, 0.5), { x: E(0.6, 0.5).x - 200, y: E(0.6, 0.5).y }, 8);
      now = await walker();
      check('and to the left looks back', Math.abs(w.a - now.a - turned) < 0.03, { was: w, now });
      // Up and down has no reading of its own, so the picture is compared: the mouse, dragged up as far as the finger went down, has to bring the same one back.
      // The finger's first 12.5 pixels only tell a drag from a tap.
      await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
      await until(() => Gridwalk.Raycaster.debug().fade === 0);
      const picture = async () => { await frames(); return G(() => document.getElementById('fp').toDataURL()); }, level = await picture(), p = E(0.5, 0.4);
      await drag(p, { x: p.x, y: p.y + 100 }, 8);
      const down = await picture();
      await page.mouse.move(p.x, p.y + 87.5); await page.mouse.down(); await page.mouse.move(p.x, p.y); await page.mouse.up();
      check('a finger that drags down looks down, as far as the mouse does', down !== level && (await picture()) === level);
      w = await walker();
      await twoFingers(E(0.3, 0.5), E(0.6, 0.5), E(0.3, 0.5), E(0.8, 0.5));
      check('a second finger does not turn the view', (await walker()).a === w.a, { was: w, now: await walker() });
      // A thumb that holds the tablet by its edge is the first finger on the glass, but not the one that looks.
      for (const [what, selector] of [['the panel', '#left'], ['the line under the view', '#status'], ['the rail', '#rail']]) {
        w = await walker();
        const b = await page.locator(selector).boundingBox(), thumb = { x: b.x + b.width / 2, y: b.y + b.height - 6, id: 1 }, p = Object.assign({ id: 2 }, E(0.4, 0.5));
        await send('touchStart', [thumb]);
        await send('touchStart', [thumb, p]);
        for (let i = 1; i <= 8; i++) await send('touchMove', [thumb, { x: p.x + 25 * i, y: p.y, id: 2 }]);
        await send('touchEnd', []);
        await frames();
        now = await walker();
        check('a finger looks around while a thumb rests on ' + what, Math.abs(now.a - w.a - turned) < 0.03, { was: w, now });
        await page.keyboard.press('Shift');
      }
    }
    await tap('#btnView2d');
    check('a tap on Map leaves it', await until(() => Gridwalk.Editor.state.mode === '2d'));

    const webgl = await G(() => { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
    await tap('#btnView3d');
    await page.waitForSelector('.view3d-frame');
    if (E2E.isChromium) check("Chromium has WebGL, so Bird's-eye can be checked", webgl);
    if (!webgl) E2E.skip("one-finger turn and pinch zoom in Bird's-eye", 'the browser has no WebGL context');
    else {
      await page.waitForFunction(() => { const f = document.querySelector('.view3d-frame'), w = f && f.contentWindow; return !!(w && w.Spike && w.Spike.world && w.Spike.world.map); }, null, { timeout: 90000 });
      const bird = () => G(() => { const S = document.querySelector('.view3d-frame').contentWindow.Spike.state; return { yaw: S.yaw, pitch: S.pitch, dist: S.dist, mode: S.mode, x: S.target.x, z: S.target.z }; });
      await page.screenshot({ path: 'e2e/out/x-touch-birdseye.png' });
      if (cdp) {
        const b = await page.locator('.view3d-frame').boundingBox(), P = (x, y) => ({ x: b.x + b.width * x, y: b.y + b.height * y });
        let was = await bird();
        await drag(P(0.4, 0.5), P(0.6, 0.6), 2); // two steps: each event waits for a frame, and software frames are slow
        let now = await bird();
        // To the right and down: the view turns one way and tilts one way (src/birdseye/input.ts), and a sign that flips is a fault.
        check("one finger dragged to the right and down in Bird's-eye turns and tilts the view the right way", now.yaw - was.yaw > 0.3 && now.pitch - was.pitch > 0.1, { was, now });
        was = now;
        await twoFingers(P(0.45, 0.5), P(0.55, 0.5), P(0.3, 0.5), P(0.7, 0.5), undefined, 2);
        now = await bird();
        check("a pinch outward in Bird's-eye comes closer, and does not turn the view", now.dist < was.dist * 0.8 && now.yaw === was.yaw && now.pitch === was.pitch, { was, now });
        was = now;
        await twoFingers(P(0.3, 0.5), P(0.7, 0.5), P(0.45, 0.5), P(0.55, 0.5), undefined, 2);
        now = await bird();
        check("a pinch inward in Bird's-eye moves away", now.dist > was.dist * 1.2, { was, now });
        /** Where a place on the ground shows in the view, with the camera where src/birdseye/frame.ts puts it: on a ball round the target, 70 degrees high. */
        const seen = (s, [x, z]) => {
          const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch), cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), v = [x - s.x - s.dist * cp * cy, -s.dist * sp, z - s.z - s.dist * cp * sy];
          const along = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], deep = along([-cp * cy, -sp, -cp * sy]), k = b.height / 2 / Math.tan(35 * Math.PI / 180);
          return { x: b.width / 2 + along([sy, 0, -cy]) / deep * k, y: b.height / 2 - along([-sp * cy, cp, -sp * sy]) / deep * k };
        };
        const turned = (a, c) => a.yaw !== c.yaw || a.pitch !== c.pitch, near = (p, x, y) => Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4;
        was = now;
        await twoFingers(P(0.4, 0.5), P(0.6, 0.5), P(0.5, 0.6), P(0.7, 0.6), undefined, 2);
        now = await bird();
        let middle = seen(now, [was.x, was.z]); // the target was in the middle of the view, which is also the middle between the fingers
        check("two fingers in Bird's-eye take the ground along, as far and the same way, and do not turn or zoom it", near(middle, b.width * 0.6, b.height * 0.6) && !turned(was, now) && Math.abs(now.dist / was.dist - 1) < 0.01, { was, now, middle, view: b });
        was = now;
        await twoFingers(P(0.4, 0.5), P(0.6, 0.5), P(0.2, 0.45), P(0.6, 0.45), undefined, 2);
        now = await bird();
        middle = seen(now, [was.x, was.z]);
        check("and they move and zoom it in one gesture", near(middle, b.width * 0.4, b.height * 0.45) && !turned(was, now) && Math.abs(was.dist / now.dist - 2) < 0.1, { was, now, middle, view: b });
        /** The place on the ground under a point of the view: seen() the other way round. */
        const ground = (s, px, py) => {
          const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch), cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), k = b.height / 2 / Math.tan(35 * Math.PI / 180), u = (px - b.width / 2) / k, v = (b.height / 2 - py) / k;
          const dir = [-cp * cy + sy * u - sp * cy * v, -sp + cp * v, -cp * sy - cy * u - sp * sy * v], t = -s.dist * sp / dir[1];
          return [s.x + s.dist * cp * cy + dir[0] * t, s.z + s.dist * cp * sy + dir[2] * t];
        };
        // A hand that rests on the glass is a third finger. It turns nothing while it is there, and when any of the three lifts, the two that stay go on from where they are.
        for (const gone of [0, 1, 2]) {
          const three = [P(0.4, 0.5), P(0.6, 0.55), P(0.45, 0.8)].map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })), right = (p, by) => ({ x: p.x + by, y: p.y, id: p.id });
          was = await bird();
          for (const n of [1, 2, 3]) await send('touchStart', three.slice(0, n));
          await send('touchMove', three.map((p) => right(p, 20)));
          await frames();
          const held = await bird();
          await send('touchEnd', [right(three[gone], 20)]);
          await frames();
          const lifted = await bird(), stay = three.filter((_, i) => i !== gone);
          await rest(stay.map((p) => right(p, 80)));
          await frames();
          now = await bird();
          await send('touchEnd', []);
          await frames();
          const x = (stay[0].x + stay[1].x) / 2 - b.x + 20, y = (stay[0].y + stay[1].y) / 2 - b.y;
          middle = seen(now, ground(lifted, x, y));
          check("with three fingers down in Bird's-eye, the " + ['first', 'second', 'third'][gone] + ' one lifts and the other two take the ground along from there', !turned(was, now) && Math.abs(held.dist / was.dist - 1) < 0.01 && JSON.stringify(lifted) === JSON.stringify(held) && Math.abs(now.dist / was.dist - 1) < 0.01 && near(middle, x + 60, y), { was, held, lifted, now, middle, x, y });
        }
      }
    }
    await tap('#btnView2d');
    check("a tap on Map leaves Bird's-eye", await until(() => !document.querySelector('.view3d-frame') && Gridwalk.Editor.state.mode === '2d'));

    /* ---- 7. The same tablet held upright ---- */
    await upright(await tablet({ width: 820, height: 1180 }));
    for (const width of [390, 320]) await phoneWalk(await tablet({ width, height: 844 }));
    if (cdp) await pagePinch(await tablet({ width: 1180, height: 820 }));
    if (cdp) await swipes(await tablet({ width: 1180, height: 820 }));

    check('no page errors', errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log(failed ? failed + ' touch check(s) FAILED' : 'all touch checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
