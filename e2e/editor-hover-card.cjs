// Browser check of the hover cards on the rail's drawing tools (#76) in the phase 1 editor, using real mouse and keyboard input.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes screenshots to e2e/out/x-hover-card-*.png, exits non-zero on any failure.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used. E2E_BROWSER picks firefox or webkit.
// The card's text is compared with the TOOLS table read from src/editor/editor.js, so the card and the bar on the map cannot drift apart unnoticed.
const fs = require('fs');
fs.mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };
const SRC = require('../scripts/lib/source-files.cjs'); // src/editor/editor is read as .ts or .js, whichever it is now (types stripped)
const TOOLS = SRC.evalConstArray(SRC.readSource('src/editor/editor'), 'TOOLS');
const RAIL = ['brush', 'room', 'wall', 'door', 'object', 'prefab'];
const pickStyle = async (p, id) => { await p.click('#btnStyle'); await p.click('#styleMenu .style-row[data-style="' + id + '"]'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await E2E.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page);
  const G = (fn, arg) => page.evaluate(fn, arg);
  await page.click('#new-blank'); await page.click('#new-create'); await page.waitForTimeout(300);

  const shown = () => G(() => { const e = document.getElementById('hcard'); return !!e && !e.hidden; });
  const waitShown = async (ms) => { try { await page.waitForFunction(() => { const e = document.getElementById('hcard'); return !!e && !e.hidden; }, null, { timeout: ms }); return true; } catch (e) { return false; } };
  const centre = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const toolSel = (id) => '#rail .ri[data-tool="' + id + '"]';
  const hover = async (id) => { const c = await centre(toolSel(id)); await page.mouse.move(c.x, c.y); };
  const leave = async () => { const c = await centre('#cv'); await page.mouse.move(c.x, c.y); };
  const hoverShown = async (id) => { await hover(id); return waitShown(2000); };
  const activeTool = () => G(() => Gridwalk.Editor.state.tool);
  const cardTitle = () => G(() => { const e = document.getElementById('hcard'); return e && !e.hidden ? e.querySelector('.hc-head b').textContent : null; });
  /** What the card says, in the same shape TOOLS holds it. */
  const cardText = () => G(() => {
    const e = document.getElementById('hcard');
    return { name: e.querySelector('.hc-head b').textContent, key: e.querySelector('.hc-head kbd').textContent, hint: e.querySelector('p').textContent,
      keys: [...e.querySelectorAll('li')].map((li) => [[...li.querySelectorAll('.k kbd')].map((k) => k.textContent).join('+'), li.lastElementChild.textContent]) };
  });
  /** Words that end a paragraph or a key row alone on their last line. A one-word last line is a runt. */
  const runts = (pg = page) => pg.evaluate(() => {
    const out = [];
    for (const e of document.querySelectorAll('#hcard p, #hcard li > span:last-child')) {
      const tn = e.firstChild, lines = {};
      if (!tn || tn.nodeType !== 3) continue;
      for (const m of tn.textContent.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
        const rects = r.getClientRects();
        if (!rects.length) continue; // a card that is not shown has no lines; the check beside this one says so
        const top = Math.round(rects[rects.length - 1].top);
        (lines[top] = lines[top] || []).push(m[0]);
      }
      const tops = Object.keys(lines).map(Number).sort((a, b) => a - b), last = lines[tops[tops.length - 1]];
      if (tops.length > 1 && last.length === 1) out.push(e.textContent);
    }
    return out;
  });
  const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  /** The card's box, the boxes it must stay off, the panel's box, and where the arrow points. */
  const geometry = (id) => G((id) => {
    const rect = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
    const card = document.getElementById('hcard'), btn = document.querySelector('#rail .ri[data-tool="' + id + '"]').getBoundingClientRect(), c = card.getBoundingClientRect();
    const arrow = c.top + parseFloat(card.style.getPropertyValue('--arrow')) + 5;
    return { card: { left: c.left, right: c.right, top: c.top, bottom: c.bottom }, map: rect('#cv'), bar: rect('#mapBar'), quick: rect('#quickTools'), status: rect('#status'), left: rect('#left'), btn: { top: btn.top, bottom: btn.bottom }, arrow };
  }, id);

  // ---- the native tooltip is gone from the rail's tools, and only from them ----
  const titles = await G(() => [...document.querySelectorAll('#rail .ri[data-tool]')].map((b) => b.hasAttribute('title')));
  check('no rail tool has a title while the panel is open (' + titles.length + ' tools)', titles.length === RAIL.length && titles.every((t) => !t), titles);
  const others = await G(() => ['#rail-levels', '#rail-setting', '#rail-map', '#mbTool'].map((s) => !!document.querySelector(s).title));
  check('every other control keeps its title (Levels, Setting, Map, the bar)', others.every(Boolean), others);
  const quickTitles = () => G(() => [...document.querySelectorAll('#quickTools button')].map((b) => b.getAttribute('title')));
  check('the map\'s three tools have no title either while the panel is open', (await quickTitles()).every((t) => !t), await quickTitles());

  // ---- a hover shows the card after a delay, with the tool's name, key and hint from TOOLS ----
  const before = await shown();
  await hover('wall');
  await sleep(120);
  check('the card is not up 120 ms after the pointer lands (it waits)', !before && !(await shown()));
  check('the card comes up once the pointer rests on Wall', await waitShown(2000));
  const t0 = TOOLS.find((t) => t.id === 'wall'), c0 = await cardText();
  check('Wall card: name, key and hint match TOOLS', c0.name === t0.name && c0.key === t0.key && c0.hint === t0.hint, c0);
  check('Wall card: each modifier key and what it does matches TOOLS', JSON.stringify(c0.keys) === JSON.stringify(t0.keys), c0.keys);
  check('the button is tied to the card with aria-describedby', await G(() => document.querySelector('#rail .ri[data-tool="wall"]').getAttribute('aria-describedby') === 'hcard' && document.getElementById('hcard').getAttribute('role') === 'tooltip'));
  check('the button keeps its accessible name (its label and key)', await G(() => document.querySelector('#rail .ri[data-tool="wall"]').textContent.includes('Wall')));
  // once a card is open, the next tool switches it without a new delay
  await hover('door'); await sleep(80);
  check('moving to the next tool switches the card at once', (await cardTitle()) === 'Door');
  // leaving closes it at once
  await leave(); await sleep(40);
  check('leaving the rail closes the card at once', !(await shown()));
  check('the card no longer describes a button', (await G(() => document.querySelectorAll('[aria-describedby="hcard"]').length)) === 0);
  // a quick pass shows nothing
  await G(() => { window.__hcShows = 0; new MutationObserver(() => { const e = document.getElementById('hcard'); if (e && !e.hidden) window.__hcShows++; }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] }); });
  for (const id of ['brush', 'room', 'wall']) { await hover(id); await sleep(60); }
  await leave(); await sleep(700);
  check('a quick pass over three tools shows no card', (await G(() => window.__hcShows)) === 0 && !(await shown()));
  // the pass ends on a tool: if the pointer stays, the card does come up
  await hover('room'); check('a pointer that stays does bring the card', await waitShown(2000)); await leave();

  // ---- a press, a drag and Escape close it ----
  await hoverShown('door');
  await page.mouse.down(); await sleep(40);
  check('a press closes the card', !(await shown()));
  await page.mouse.up(); await sleep(700);
  check('and the rebuilt rail does not bring it back while the pointer rests there', !(await shown()) && (await activeTool()) === 'door');
  await leave(); await hoverShown('door');
  check('leaving and coming back shows it again', (await cardTitle()) === 'Door');
  await leave();
  await hoverShown('room');
  const mapPt = await centre('#cv');
  await page.mouse.move(mapPt.x, mapPt.y); await page.mouse.down(); await page.mouse.move(mapPt.x + 40, mapPt.y + 40, { steps: 4 });
  const rp = await centre(toolSel('wall')); await page.mouse.move(rp.x, rp.y, { steps: 4 }); await sleep(700);
  check('no card while a drag is in progress, even over a rail tool', !(await shown()));
  await page.mouse.up(); await leave();
  await hoverShown('room');
  await page.keyboard.press('Escape'); await sleep(40);
  check('Escape closes the card', !(await shown()));
  await sleep(700);
  check('and it stays shut while the pointer rests on that tool', !(await shown()));
  await leave();
  await hoverShown('room');
  await page.keyboard.press('w'); await sleep(40);
  check('a tool change (the W key) closes the card', !(await shown()) && (await activeTool()) === 'wall');
  await sleep(700);
  check('and it stays shut after the rail is rebuilt under the pointer', !(await shown()));
  await leave();
  await hoverShown('prefab');
  await G(() => document.getElementById('left').dispatchEvent(new Event('scroll')));
  check('a scroll closes the card (synthetic scroll event on the panel)', !(await shown())); await leave();
  await hoverShown('prefab');
  await G(() => window.dispatchEvent(new Event('blur')));
  check('the window losing focus closes the card (synthetic blur)', !(await shown())); await leave();
  await hoverShown('object');
  await page.keyboard.press('?'); await sleep(60);
  check('opening a dialog closes the card', !(await shown()) && (await G(() => !document.getElementById('modalRoot').hidden)));
  await page.keyboard.press('Escape'); await leave();
  await hoverShown('object');
  await G(() => document.getElementById('btnFile').click()); await sleep(60);
  check('opening a menu closes the card', !(await shown()) && (await G(() => !document.getElementById('fileMenu').hidden)));
  await page.keyboard.press('Escape'); await leave(); await sleep(100);

  // ---- touch does not show it; a pen does ----
  await G(() => { const b = document.querySelector('#rail .ri[data-tool="wall"]'); b.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'touch', bubbles: true, buttons: 0 })); });
  await sleep(700);
  check('a touch pointer never brings the card (synthetic pointer event)', !(await shown()));
  await G(() => { const b = document.querySelector('#rail .ri[data-tool="wall"]'); b.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'pen', bubbles: true, buttons: 0 })); });
  check('a pen pointer does (synthetic pointer event)', await waitShown(2000));
  await G(() => document.getElementById('rail').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'pen' })));

  // ---- keyboard focus: the same card, with no delay, for Tab and not for a mouse click ----
  await G(() => document.activeElement && document.activeElement.blur());
  await page.mouse.move(5, 5);
  let landed = null;
  for (let i = 0; i < 60 && !landed; i++) { await page.keyboard.press('Tab'); landed = await G(() => { const a = document.activeElement; return a && a.matches('#rail .ri[data-tool]') ? a.dataset.tool : null; }); }
  if (!landed) { // some WebKit builds skip buttons when tabbing: start from the rail's first item and use the arrow of Tab from there
    await page.focus(toolSel('brush')); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    landed = await G(() => { const a = document.activeElement; return a && a.matches('#rail .ri[data-tool]') ? a.dataset.tool : null; });
  }
  check('Tab reaches a rail tool', !!landed, landed);
  await sleep(60);
  check('Tab focus shows the card with no delay', (await shown()) && (await cardTitle()) === TOOLS.find((t) => t.id === landed).name);
  check('the focused button is tied to the card', await G(() => document.activeElement.getAttribute('aria-describedby') === 'hcard'));
  await page.keyboard.press('Tab'); await sleep(60);
  const next = await G(() => document.activeElement.dataset.tool || null);
  check('Tab to the next tool moves the card to it', next && (await cardTitle()) === TOOLS.find((t) => t.id === next).name, next);
  await page.keyboard.press('Escape'); await sleep(40);
  check('Escape closes the focus card', !(await shown())); await sleep(500);
  check('and it stays shut while that tool keeps focus', !(await shown()));
  await page.keyboard.press('Tab'); await sleep(60);
  check('Tab on to another tool shows it again', await shown());
  await page.keyboard.press('Enter'); await sleep(100);
  check('Enter on a focused tool closes the card (the tool changed)', !(await shown()));
  await G(() => document.activeElement.blur());
  await page.click(toolSel('object')); await leave(); await sleep(700);
  check('a mouse click on a tool leaves no card behind once the pointer moves off', !(await shown()));

  // ---- the panel closed: no room beside the tool, so no card, and the plain browser tooltip stands in ----
  await page.click(toolSel('object')); await sleep(150); // the tool in use: a click closes its panel
  const closed = await G(() => document.getElementById('app').classList.contains('hide-left'));
  const LABEL = { object: 'Objects', prefab: 'Prebuilts' };
  const wantTitle = (id) => { const t = TOOLS.find((x) => x.id === id); return (LABEL[id] || t.name) + ' (' + t.key + '): ' + t.hint; };
  const closedTitles = () => G(() => [...document.querySelectorAll('#rail .ri[data-tool]')].map((b) => b.getAttribute('title')));
  const ct1 = await closedTitles();
  check('with the panel closed, each of the six tools has a title made from TOOLS', closed && ct1.length === RAIL.length && RAIL.every((id, i) => ct1[i] === wantTitle(id)), { closed, ct1 });
  await hover('wall'); await sleep(700);
  check('with the panel closed there is no card (it would cover the map)', closed && !(await shown()), { closed });
  await leave(); await page.focus(toolSel('brush')); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await sleep(150);
  check('with the panel closed, Tab focus shows no card', !(await shown()));
  await G(() => document.activeElement.blur());
  await page.screenshot({ path: 'e2e/out/x-hover-card-panel-closed.png' });
  await page.click('#btnLeft'); await sleep(150);
  check('the panel opens again', await G(() => !document.getElementById('app').classList.contains('hide-left')));
  const ot = await G(() => [...document.querySelectorAll('#rail .ri[data-tool]')].map((b) => b.hasAttribute('title')));
  check('once the panel is open again the titles are gone', ot.length === RAIL.length && ot.every((t) => !t), ot);
  await leave();
  check('and the card shows again on a tool', await hoverShown('wall'));
  await leave();

  // ---- a window of 860 px or narrower starts with the panel closed, and the titles are there ----
  const narrow = await browser.newContext({ viewport: { width: 800, height: 700 } });
  const np = await narrow.newPage();
  await E2E.openEditor(np);
  await np.click('#new-blank'); await np.click('#new-create'); await np.waitForTimeout(300);
  const nst = await np.evaluate(() => ({ closed: document.getElementById('app').classList.contains('hide-left'), titles: [...document.querySelectorAll('#rail .ri[data-tool]')].map((b) => b.getAttribute('title')) }));
  check('at 800 px the panel starts closed and the six tools carry their titles', nst.closed && nst.titles.length === RAIL.length && RAIL.every((id, i) => nst.titles[i] === wantTitle(id)), nst);
  const nb = await np.locator(toolSel('wall')).boundingBox(); await np.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2); await sleep(700);
  check('at 800 px with the panel closed, hovering a tool shows no card', !(await np.evaluate(() => { const e = document.getElementById('hcard'); return !!e && !e.hidden; })));
  await narrow.close();
  // ---- every tool's card: place, arrow, last lines ----
  for (const width of [1200, 1920]) {
    await page.setViewportSize({ width, height: width === 1200 ? 800 : 1080 }); await sleep(400);
    for (const id of RAIL) {
      await leave(); await sleep(30);
      if (!(await hoverShown(id))) { check(width + ' px: ' + id + ' card shows', false); continue; }
      const g = await geometry(id), tag = width + ' px, ' + id + ': ';
      check(tag + 'the card stays off the map, the bar on the map and the map\'s tools', !overlaps(g.card, g.map) && !overlaps(g.card, g.bar) && !overlaps(g.card, g.quick) && !overlaps(g.card, g.status), g);
      check(tag + 'the card is inside the left panel', g.card.left >= g.left.left - 0.5 && g.card.right <= g.left.right + 0.5 && g.card.top >= g.left.top - 0.5 && g.card.bottom <= g.status.top + 0.5, g);
      check(tag + 'the arrow points at the tool', g.arrow >= g.btn.top && g.arrow <= g.btn.bottom, g);
      const rr = await runts();
      check(tag + 'no one-word last line', rr.length === 0, rr);
      const tl = TOOLS.find((t) => t.id === id), ct = await cardText();
      check(tag + 'the text is the TOOLS entry', ct.name === tl.name && ct.key === tl.key && ct.hint === tl.hint && JSON.stringify(ct.keys) === JSON.stringify(tl.keys), ct);
    }
  }

  // ---- pictures at 1200 px, in Tactical and Parchment (and Painted) ----
  await page.setViewportSize({ width: 1200, height: 800 }); await sleep(400);
  for (const look of ['tactical', 'parchment', 'painted']) {
    await leave(); await pickStyle(page, look); await page.waitForTimeout(400);
    for (const id of ['brush', 'object']) {
      await leave(); await sleep(30);
      await hoverShown(id); await sleep(100);
      await page.screenshot({ path: 'e2e/out/x-hover-card-' + id + '-' + look + '.png' });
      const dark = await G(() => { const c = getComputedStyle(document.getElementById('hcard')).backgroundColor.match(/\d+/g).map(Number); return c[0] + c[1] + c[2] < 300; });
      check(look + ': the card stays dark (' + id + ')', dark);
    }
    await leave();
  }

  // ---- the gap between two tools (issue 176) ----
  await page.setViewportSize({ width: 1200, height: 800 }); await sleep(400);
  const under = async (id) => { const b = await page.locator(toolSel(id)).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height + 1 }; };
  const toGap = async (id) => { const g = await under(id); await page.mouse.move(g.x, g.y); await sleep(40); };
  await leave(); await hoverShown('brush');
  await toGap('brush'); await sleep(600);
  check('the gap under Brush keeps the open card, as the v0.6.0 notes say', (await cardTitle()) === 'Brush', await cardTitle());
  await hover('brush'); await sleep(40); await page.keyboard.press('Escape'); await sleep(40);
  await toGap('brush'); await hover('brush');
  check('after Escape, the gap and back shows the same tool\'s card again', await waitShown(2000));
  await leave(); await hoverShown('wall');
  await page.mouse.down(); await page.mouse.up(); await sleep(80); // a press closes it
  await toGap('wall'); await hover('wall');
  check('after a press, the gap and back shows the same tool\'s card again', await waitShown(2000));
  await leave(); await hoverShown('door'); await toGap('door'); await page.keyboard.press('Escape'); await sleep(40); await hover('door');
  check('after Escape pressed in the gap, the card comes back on the tool', await waitShown(2000));
  await leave();

  // ---- Select, Measure and Erase have the same card (issue 176) ----
  const QUICK = ['select', 'measure', 'erase'];
  const quickSel = (id) => '#quickTools button[data-tool="' + id + '"]';
  const inPanel = () => G(() => { const c = document.getElementById('hcard').getBoundingClientRect(), l = document.getElementById('left').getBoundingClientRect(), q = document.getElementById('quickTools').getBoundingClientRect(), s = document.getElementById('status').getBoundingClientRect();
    return { ok: c.left >= l.left - 0.5 && c.right <= l.right + 0.5 && c.top >= l.top - 0.5 && c.bottom <= s.top + 0.5 && c.right <= q.left, card: [c.left, c.top, c.right, c.bottom], quick: [q.left, q.top] }; });
  const isEntry = async (id) => { const t = TOOLS.find((x) => x.id === id), ct = await cardText(); return ct.name === t.name && ct.key === t.key && ct.hint === t.hint && JSON.stringify(ct.keys) === JSON.stringify(t.keys); };
  for (const id of QUICK) {
    await leave(); await sleep(30);
    const c = await centre(quickSel(id)); await page.mouse.move(c.x, c.y);
    const up = await waitShown(2000);
    check('hover: ' + id + ' shows its card, with the TOOLS text', up && (await isEntry(id)));
    check('hover: the ' + id + ' card is inside the panel, off the map and its tools', up && (await inPanel()).ok, up ? await inPanel() : 'no card');
    check('hover: no one-word last line in the ' + id + ' card', up && (await runts()).length === 0, await runts());
    check('hover: the ' + id + ' button is tied to its card', await G((s) => document.querySelector(s).getAttribute('aria-describedby') === 'hcard', quickSel(id)));
    if (up && id === 'select') await page.screenshot({ path: 'e2e/out/x-hover-card-quick-select.png' });
  }
  await leave(); await G(() => document.activeElement && document.activeElement.blur());
  await page.focus(quickSel('select')); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await sleep(80);
  for (const id of QUICK) {
    const on = await G(() => document.activeElement.dataset.tool || document.activeElement.id);
    check('keyboard: Tab to ' + id + ' shows its card with no delay', on === id && (await shown()) && (await isEntry(id)), { on, card: await cardTitle() });
    await page.keyboard.press('Tab'); await sleep(80);
  }
  await G(() => document.activeElement.blur());
  await page.click(toolSel('object')); await sleep(100); await page.click(toolSel('object')); await sleep(150); // close the panel
  const wantQuick = QUICK.map((id) => { const t = TOOLS.find((x) => x.id === id); return t.name + ' (' + t.key + '): ' + t.hint; });
  check('with the panel closed, the map\'s three tools carry their titles again', JSON.stringify(await quickTitles()) === JSON.stringify(wantQuick), await quickTitles());
  await page.click('#btnLeft'); await sleep(150);
  check('and lose them when the panel opens again', (await quickTitles()).every((t) => !t), await quickTitles());

  // ---- no card says the same thing twice (issue 176) ----
  const twice = [];
  for (const t of TOOLS) {
    const sel = QUICK.includes(t.id) ? quickSel(t.id) : toolSel(t.id);
    await leave(); await sleep(30); const c = await centre(sel); await page.mouse.move(c.x, c.y);
    if (!(await waitShown(2000))) { twice.push([t.id, 'no card']); continue; }
    const words = (await G(() => [...document.querySelectorAll('#hcard p, #hcard li > span:last-child')].map((e) => e.textContent).join(' | '))).toLowerCase().match(/[a-z]+|\|/g);
    const seen = new Set();
    for (let i = 0; i + 4 <= words.length; i++) { const run = words.slice(i, i + 4).join(' '); if (!run.includes('|') && seen.has(run)) { twice.push([t.id, run]); break; } seen.add(run); }
  }
  check('none of the nine cards repeats a run of four words', TOOLS.length === 9 && twice.length === 0, twice);
  await leave();

  // ---- a 310 by 480 window: every focused rail card is inside it (issue 176) ----
  const tiny = await browser.newContext({ viewport: { width: 310, height: 480 } });
  const tp = await tiny.newPage();
  await E2E.openEditor(tp);
  await tp.click('#new-blank'); await tp.click('#new-create'); await tp.waitForTimeout(300);
  await tp.click('#btnLeft'); await sleep(200);
  const onTool = () => tp.evaluate(() => { const a = document.activeElement; return a && a.matches('#rail .ri[data-tool]') ? a.dataset.tool : null; });
  const fits = () => tp.evaluate(() => { const e = document.getElementById('hcard'); if (!e || e.hidden) return { ok: false, card: null }; const r = e.getBoundingClientRect(); return { ok: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, card: [r.left, r.top, r.right, r.bottom].map(Math.round), win: [window.innerWidth, window.innerHeight] }; });
  for (const [dir, start, key, order] of [['forward', 'brush', 'Tab', RAIL], ['back', 'map', 'Shift+Tab', [...RAIL].reverse()]]) {
    await tp.evaluate(() => document.activeElement && document.activeElement.blur());
    // the pause lets the top bar's scroll, which closes a card, arrive before the next key, as it does for a person
    if (dir === 'forward') { await tp.focus(toolSel(start)); await tp.keyboard.press('Shift+Tab'); await sleep(150); await tp.keyboard.press('Tab'); }
    else { await tp.focus('#rail-map'); await tp.keyboard.press('Shift+Tab'); await tp.keyboard.press('Shift+Tab'); await tp.keyboard.press('Shift+Tab'); }
    for (const id of order) {
      await sleep(150);
      const on = await onTool(), f = await fits();
      check('310 x 480, Tab ' + dir + ': the ' + id + ' card shows, all of it in the window', on === id && f.ok, { on, ...f });
      if (dir === 'forward') check('310 x 480: no one-word last line in the ' + id + ' card', f.ok && (await runts(tp)).length === 0, await runts(tp));
      if (on === id) await tp.screenshot({ path: 'e2e/out/x-hover-card-310-' + id + '.png' });
      await tp.keyboard.press(key);
    }
  }
  await tiny.close();

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  console.log(failed ? failed + ' check(s) FAILED' : 'all hover card checks passed');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
