// Browser check of level names and windows. Build first (npm run build; npm run e2e does). Prints PASS/FAIL lines and exits non-zero on any failure.
// In Bird's-eye: a renamed level marks Refresh; a climb to a level that was deleted says so; a level picked during a climb wins, also the level
// that the button shows; and Refresh or New tab open on the level of the walker while the map waits. Then: the one-inch print window names its
// level; Undo and Redo work while a drop-down in Levels has the keyboard; and every window has a name for a screen reader and gives the keyboard
// back to the button that opened it, when Enter or Space opened it; a window of the ? key leaves the keyboard on the map.
// The Bird's-eye checks need WebGL; a browser without it skips them, as editor-birdseye-path.cjs does.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
  if (!ok) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = { timeout: 30000, polling: 50 };
const LONG = 'The<b>Long</b>NameOfACellarUnderTheOldAbbey';

(async () => {
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  const errors = [];

  /** A page with a map of three levels: Ground with stairs down to the Cellar under it, and an Attic. */
  const fresh = async (opts) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 800 } }, opts));
    // The frames of the Bird's-eye page are stepped by hand, so that a climb of 0.9 seconds takes as long as the test wants.
    await ctx.addInitScript(() => {
      if (parent === window || !parent.__manual) return;
      const q = []; let k = 1000; window.requestAnimationFrame = (cb) => q.push(cb);
      window.__frames = (n, ms) => { for (let i = 0; i < n; i++) { k += ms; for (const cb of q.splice(0)) cb(k); } };
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000); // a click waits while Bird's-eye draws in software: up to 2 s on a PC, and once more than 10 s on GitHub
    page.on('pageerror', (e) => errors.push(e.message));
    await E2E.openEditor(page);
    await page.click('#new-create');
    await page.evaluate(() => {
      const { Model: M, Editor } = Gridwalk, map = M.makeMap({ settingId: 'dungeon', width: 24, height: 16 });
      map.levels[0].name = 'Ground';
      map.levels.push(M.makeLevel({ name: 'Cellar', elevation: -15, width: 24, height: 16 }), M.makeLevel({ name: 'Attic', elevation: 15, width: 24, height: 16 }));
      const [top, low, attic] = map.levels;
      for (let y = 5; y < 11; y++) for (let x = 8; x < 16; x++) top.cells[y][x] = M.makeCell('stone');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) { low.cells[y][x] = M.makeCell('wood_planks'); attic.cells[y][x] = M.makeCell('stone'); }
      const start = M.makeObject('player_start', 10, 8, 90), down = M.makeObject('stairs_down', 13, 6), up = M.makeObject('stairs_up', 13, 6);
      Object.assign(down.props, { linkedLevelId: low.id, linkedObjectId: up.id }); Object.assign(up.props, { linkedLevelId: top.id, linkedObjectId: down.id });
      top.objects.push(start, down); low.objects.push(up);
      Editor.setMap(map);
    });
    return { ctx, page };
  };
  const names = (page) => page.evaluate(() => ({ map: Gridwalk.Editor.level().name, button: document.getElementById('btnLevelName').textContent }));
  const active = (page) => page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + (a.id ? '#' + a.id : '') + (a.dataset.act ? '[' + a.dataset.act + ']' : '') : ''; });
  const hidden = (page) => page.evaluate(() => document.getElementById('modalRoot').hidden);

  /** One part of the script. A part that stops on an error fails and the others still run. */
  const section = async (name, run) => {
    try { await run(); }
    catch (e) { check(name + ' ran to its end', false, String(e.message).split('\n')[0]); }
  };

  /* ---------------- Bird's-eye (faults 5, 6 and 7) ---------------- */
  const webgl = await (async () => {
    const { ctx, page } = await fresh();
    const ok = await page.evaluate(() => { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
    await ctx.close();
    return ok;
  })();
  /** Bird's-eye on the test map, the walker on Ground. */
  const inside = async (before) => {
    const e = await fresh(), { page } = e;
    if (before) await page.evaluate(before);
    await page.evaluate(() => { window.__manual = true; });
    const frame = async () => {
      const f = await (await page.waitForSelector('.view3d iframe', { state: 'attached' })).contentFrame();
      await f.waitForFunction(() => window.Spike && Spike.world && window.early.message === null, null, POLL);
      return f;
    };
    await page.click('#btnView3d');
    const f = await frame();
    const step = (n, on) => (on || f).evaluate((k) => __frames(k, 50), n);
    await step(120); // the rise from the map ends
    await f.evaluate(() => Spike.setMode('walk'));
    await step(2);
    const walker = (on) => (on || f).evaluate(() => ({ name: Spike.world.levels[Spike.state.level].L.name, going: !!Spike.state.travel, x: +Spike.state.P.x.toFixed(2), z: +Spike.state.P.z.toFixed(2), mode: Spike.state.mode }));
    /** E on the stairs and the first frames of the climb, so that the walker is still on the way. */
    const setOff = async () => {
      await f.evaluate(() => { Object.assign(Spike.state.P, { x: 13.5, z: 6.5, a: 0, vx: 0, vz: 0 }); Spike.interact(); });
      await step(3);
    };
    /** The rest of the climb, and time for the message about it to reach the editor. */
    const arrive = async () => { await step(40); await sleep(400); await step(2); };
    return { ...e, f, frame, step, walker, setOff, arrive };
  };
  const refresh = (page) => page.evaluate(() => { const b = document.getElementById('btnRefresh3d'); return { stale: b.dataset.stale, text: b.textContent, title: b.title.replace(/\u00a0/g, ' ') }; });
  const banner = (page) => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent.replace(/\u00a0/g, ' ')));

  if (!webgl) E2E.skip("the level names, climbs and picks in Bird's-eye", 'the browser has no WebGL context');
  else {
    await section('A renamed level', async () => {
      const e = await inside(), { page } = e;
      await page.waitForSelector('#prop-level-name');
      const first = await refresh(page);
      await page.fill('#prop-level-name', 'Wine cellar');
      await page.press('#prop-level-name', 'Enter');
      await sleep(150);
      const after = await refresh(page);
      check('a renamed level marks Refresh', first.stale === '0' && after.stale === '1' && after.text === 'Refresh •', { first, after });
      check('and its hint says that a level has a new name', /new name/.test(after.title), after.title);
      await page.click('#btnUndo');
      await sleep(150);
      const undone = await refresh(page);
      check('Undo of the rename takes the mark away', undone.stale === '0' && undone.text === 'Refresh', undone);
      await page.click('#btnRedo');
      await sleep(150);
      await page.click('#btnRefresh3d');
      await sleep(300);
      const again = await refresh(page);
      check('Refresh takes the new name and the mark goes', again.stale === '0', again);
      await e.ctx.close();
    });

    await section('A deleted level', async () => {
      const e = await inside(), { page } = e;
      await page.waitForSelector('#lvRows .lv');
      await page.click('#lvRows .lv[data-i="1"]', { button: 'right' });
      await page.click('#levelMenu .mi[data-act="del"]');
      await sleep(200);
      await page.click('#lvRows .lv[data-i="0"]');
      await sleep(200);
      await e.setOff();
      await e.arrive();
      const s = { walker: await e.walker(), ...(await names(page)), banner: await banner(page), refresh: await refresh(page) };
      check('the walker can climb to the deleted level, as the picture still holds it', s.walker.name === 'Cellar' && !s.walker.going, s);
      check('the level button and the map go on naming a level that they have', s.map === 'Ground' && s.button === 'Ground', s);
      check('the game master is told once that the level is deleted and that Refresh shows the map as it is', s.banner.length === 1 && /deleted/.test(s.banner[0]) && /Refresh/.test(s.banner[0]), s.banner);
      check('and Refresh is marked', s.refresh.stale === '1', s.refresh);
      const seen = await page.locator('#toasts .toast').first().isVisible().catch(() => false);
      check('the sentence is on screen', seen);
      await page.screenshot({ path: 'e2e/out/level-names-deleted.png' });
      await page.click('#btnShare');
      await page.waitForSelector('#share-body');
      const share = await page.evaluate(() => document.getElementById('share-body').textContent.replace(/\u00a0/g, ' '));
      check('Share names the level that it carries', /“Ground” \(level 1 of 2\)/.test(share), share.slice(0, 200));
      await page.keyboard.press('Escape');
      // The walker goes back up, and then down again: the sentence goes, and it comes again, once.
      await e.f.evaluate(() => Spike.interact()); // on the stairs up of the deleted level
      await e.arrive();
      const up = { walker: await e.walker(), banner: await banner(page) };
      check('once the walker is on a level of the map again, the sentence is gone', up.walker.name === 'Ground' && up.banner.length === 0, up);
      await e.setOff();
      await e.arrive();
      const twice = await banner(page);
      check('a second arrival on the deleted level says it again, once', twice.length === 1 && /deleted/.test(twice[0]), twice);
      await page.click('#btnRefresh3d');
      await sleep(400);
      const after = { banner: await banner(page), refresh: await refresh(page) };
      check('Refresh takes the sentence and the mark away', after.banner.length === 0 && after.refresh.stale === '0', after);
      await e.ctx.close();
    });

    await section('A pick of the level that the button shows, during a climb', async () => {
      const e = await inside(), { page } = e;
      await e.setOff();
      const mid = await e.walker();
      await page.click('#btnLevel');
      await page.click('#levelPick button[data-i="0"]');
      await sleep(300);
      await e.arrive();
      const s = { mid, walker: await e.walker(), ...(await names(page)) };
      check('a level picked with the level button during a climb wins, also the one that the button shows', mid.going && s.walker.name === 'Ground' && !s.walker.going && s.map === 'Ground' && s.button === 'Ground', s);
      await e.ctx.close();
    });

    await section('A pick in the Levels panel during a climb', async () => {
      const e = await inside(), { page } = e;
      await page.waitForSelector('#lvRows .lv');
      await e.setOff();
      await page.click('#lvRows .lv[data-i="0"]');
      await sleep(300);
      await e.arrive();
      const s = { walker: await e.walker(), ...(await names(page)) };
      check('the same from the list in the Levels panel', s.walker.name === 'Ground' && s.map === 'Ground', s);
      await e.f.evaluate(() => Object.assign(Spike.state.P, { x: 11.5, z: 9.5 }));
      await page.click('#btnLevel');
      await page.click('#levelPick button[data-i="0"]');
      await sleep(300);
      await e.step(3);
      const stood = await e.walker();
      check('a pick of the level that a standing walker is on does not move him', stood.x === 11.5 && stood.z === 9.5, stood);
      await e.ctx.close();
    });

    await section('A pick of a level that the picture does not have, during a climb', async () => {
      const e = await inside(), { page } = e;
      await page.evaluate(() => { Gridwalk.Editor.addLevel(); Gridwalk.Editor.setLevel(0); });
      await sleep(200);
      await e.setOff();
      await page.click('#btnLevel');
      await page.click('#levelPick button[data-i="3"]');
      await sleep(300);
      await e.arrive();
      const s = { walker: await e.walker(), ...(await names(page)), picked: await page.evaluate(() => Gridwalk.Editor.state.levelIndex) };
      check('the map stays on a level picked during a climb, also one that was added after the view opened', s.picked === 3 && s.walker.name === 'Ground' && !s.walker.going, s);
      await e.ctx.close();
    });

    /** A choice by hand during a climb: the map stays where the choice put it. The keyboard leaves the panel first, because the map waits while it is there. */
    const stays = async (name, choose, level, before) => {
      await section(name, async () => {
        const e = await inside(before), { page } = e;
        await page.waitForSelector('#lvRows .lv');
        await e.setOff();
        await choose(page);
        const chosen = await names(page);
        await sleep(300); // the choice reaches the 3D page
        await e.arrive();
        await page.evaluate(() => document.activeElement.blur());
        await sleep(500);
        const s = { chosen, walker: await e.walker(), ...(await names(page)) };
        check('the map stays on the level, and the walker on the one he left: ' + name, s.chosen.map === level && s.map === level && s.button === level && s.walker.name === 'Ground' && !s.walker.going, s);
        await e.ctx.close();
      });
    };
    await stays('a level added during a climb', (page) => page.click('#btnAddLevel'), 'Level 4');
    await stays('a level duplicated during a climb', (page) => page.click('#levelActs button[data-act="dup"]'), 'Ground copy');
    await stays('a deleted level that Undo brings back during a climb', (page) => page.click('#btnUndo'), 'Attic',
      () => { Gridwalk.Editor.setLevel(2); Gridwalk.Editor.deleteLevel(); Gridwalk.Editor.setLevel(0); });

    for (const how of ['a click', 'a press that leaves the keyboard in the field']) {
      await section('Refresh while the map waits, by ' + how, async () => {
        const e = await inside(), { page } = e;
        await page.waitForSelector('#prop-level-name');
        await e.setOff();
        await page.click('#prop-level-name');
        await e.arrive();
        const waits = await names(page);
        check('the map waits for the field (' + how + ')', waits.map === 'Ground' && (await e.walker()).name === 'Cellar', waits);
        if (how === 'a click') await page.click('#btnRefresh3d');
        else await page.evaluate(() => document.getElementById('btnRefresh3d').click());
        await sleep(300);
        const next = await e.frame();
        await sleep(200);
        await e.step(5, next);
        const s = { walker: await e.walker(next), ...(await names(page)) };
        check('Refresh by ' + how + ' opens on the level where the walker is', s.walker.name === 'Cellar', s);
        await page.evaluate(() => document.querySelector('.view3d iframe').focus()); // whatever held the keyboard is left
        await sleep(500);
        await e.step(3, next);
        const then = { walker: await e.walker(next), ...(await names(page)) };
        check('and the map then names that level too (' + how + ')', then.walker.name === 'Cellar' && then.map === 'Cellar' && then.button === 'Cellar', then);
        await e.ctx.close();
      });
    }

    await section('New tab while the map waits', async () => {
      const e = await inside(), { page } = e;
      await page.waitForSelector('#prop-level-name');
      await e.setOff();
      await page.click('#prop-level-name');
      await e.arrive();
      const [tab] = await Promise.all([e.ctx.waitForEvent('page'), page.evaluate(() => document.getElementById('btnTab3d').click())]);
      await tab.waitForFunction(() => window.Spike && Spike.world, null, POLL);
      const level = await tab.evaluate(() => Spike.world.levels[Spike.state.level].L.name);
      check('New tab opens on the level where the walker is', level === 'Cellar', level);
      await e.ctx.close();
    });
  }

  /* ---------------- the one-inch print window (fault 8) ---------------- */
  await section('Print at one inch a square', async () => {
    const { ctx, page } = await fresh();
    const open = async () => { await page.click('#btnFile'); await page.click('#btnPrintMap'); await page.waitForSelector('.print-dialog'); };
    const words = () => page.evaluate(() => document.querySelector('.print-dialog > p').textContent.replace(/\u00a0/g, ' '));
    await page.evaluate(() => Gridwalk.Editor.setLevel(1));
    await open();
    const three = await words();
    check('the window names its level and its number', three.includes('“Cellar” (level 2 of 3)'), three);
    await page.keyboard.press('Escape');
    await page.evaluate((n) => { Gridwalk.Editor.setProp(Gridwalk.Editor.level().id, 'name', n); }, LONG);
    await open();
    const long = await page.evaluate(() => ({ text: document.querySelector('.print-dialog > p').textContent, tags: document.querySelector('.print-dialog > p').children.length }));
    check('a long name is cut as Share cuts it, and it is text and never HTML', long.text.includes('“' + LONG.slice(0, 40) + '…”') && !long.text.includes(LONG) && long.tags === 0, long);
    await page.addStyleTag({ content: '* { font-family: Verdana !important; }' });
    await page.setViewportSize({ width: 375, height: 740 });
    await sleep(150);
    const narrow = await page.evaluate(() => { const p = document.querySelector('.print-dialog > p'), box = document.querySelector('.print-dialog'); return { over: p.scrollWidth - p.clientWidth, box: box.scrollWidth - box.clientWidth }; });
    check('the long name stays inside a window 375 wide, with wide letters', narrow.over <= 0 && narrow.box <= 0, narrow);
    await page.screenshot({ path: 'e2e/out/level-names-print-375.png' });
    await page.keyboard.press('Escape');
    await page.evaluate(() => { Gridwalk.Editor.deleteLevel(); Gridwalk.Editor.deleteLevel(); });
    await open();
    const one = await words();
    const only = await page.evaluate(() => Gridwalk.Editor.level().name);
    check('with one level the window names it, with no number', one.includes('“' + only + '”') && !/level \d/.test(one), one);
    await ctx.close();
  });

  /* ---------------- Undo and Redo from a drop-down in Levels (fault 9) ---------------- */
  await section('Undo from a drop-down', async () => {
    const { ctx, page } = await fresh();
    await page.click('#rail-levels');
    await page.waitForSelector('#prop-level-sky');
    const state = () => page.evaluate(() => ({ sky: Gridwalk.Editor.level().lighting.openSky ?? null, value: document.getElementById('prop-level-sky')?.value, focus: document.activeElement.id, tool: Gridwalk.Editor.state.tool, level: Gridwalk.Editor.level().name }));
    await page.focus('#prop-level-sky');
    await page.selectOption('#prop-level-sky', 'closed');
    await page.keyboard.press('Control+z');
    const undone = await state();
    check('Ctrl+Z works while a drop-down in Levels has the keyboard, and the drop-down shows the map', undone.sky === null && undone.value === '' && undone.focus === 'prop-level-sky', undone);
    await page.keyboard.press('Control+y');
    const redone = await state();
    check('Ctrl+Y redoes there', redone.sky === false && redone.value === 'closed' && redone.focus === 'prop-level-sky', redone);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+Shift+Z');
    const shift = await state();
    check('Ctrl+Shift+Z redoes there', shift.sky === false && shift.value === 'closed', shift);
    await page.keyboard.press('x');
    const letter = await state();
    check('a letter still belongs to the drop-down', letter.tool === redone.tool, letter);
    // Undo of a change on another level goes to that level and draws the panel again.
    await page.evaluate(() => Gridwalk.Editor.setLevel(1));
    await page.focus('#prop-level-sky');
    await page.keyboard.press('Control+z');
    await sleep(100);
    const moved = await state();
    check('when Undo goes to another level, the keyboard stays in the same drop-down', moved.level === 'Ground' && moved.sky === null && moved.value === '' && moved.focus === 'prop-level-sky', moved);
    // A drop-down that Undo takes away: the map gets the keyboard.
    await page.evaluate(() => {
      const { Model: M, Editor, History } = Gridwalk;
      Editor.setLevel(0);
      History.begin('Place'); History.exec(Editor.state.map, { t: 'obj', L: Editor.level().id, id: 'gob', a: null, b: Object.assign(M.makeObject('goblin', 9, 9), { id: 'gob' }) }); History.commit();
      Editor.setTool('select'); Editor.select({ kind: 'object', ids: ['gob'] });
    });
    await page.waitForSelector('#prop-side');
    await page.focus('#prop-side');
    await page.keyboard.press('Control+z');
    await sleep(100);
    const gone = await page.evaluate(() => ({ side: !!document.getElementById('prop-side'), focus: document.activeElement.id || document.activeElement.tagName }));
    check('when Undo takes the drop-down away, the map gets the keyboard', !gone.side && gone.focus === 'cv', gone);
    // A text field keeps the undo of the browser.
    await page.waitForSelector('#prop-level-name');
    await page.evaluate(() => Gridwalk.Editor.setProp(Gridwalk.Editor.level().id, 'elevation', 5));
    await page.focus('#prop-level-name');
    await page.keyboard.press('Control+z');
    check('in a text field, Ctrl+Z is left to the browser', (await page.evaluate(() => Gridwalk.Editor.level().elevation)) === 5);
    // Walk.
    await page.evaluate(() => Gridwalk.Editor.setLevel(0));
    await page.focus('#prop-level-sky');
    await page.selectOption('#prop-level-sky', 'closed');
    await page.click('#btnViewFp');
    await page.waitForFunction(() => Gridwalk.Editor.state.mode === 'fp');
    await page.focus('#prop-level-sky');
    await page.keyboard.press('Control+z');
    const walk = await state();
    check('Ctrl+Z works from the drop-down in Walk', walk.sky === null && walk.value === '', walk);
    await page.keyboard.press('Control+y');
    const walkAgain = await state();
    check('and Ctrl+Y', walkAgain.sky === false && walkAgain.value === 'closed', walkAgain);
    // A drop-down in a window belongs to the window: Undo from it leaves the map behind the window alone.
    await page.click('#btnFile'); await page.click('#btnExport'); await page.waitForSelector('#exp-ppc');
    await page.focus('#exp-ppc');
    await page.keyboard.press('Control+z');
    const behind = await page.evaluate(() => ({ sky: Gridwalk.Editor.level().lighting.openSky ?? null, mode: Gridwalk.Editor.state.mode, focus: document.activeElement.id }));
    check('in Walk, Ctrl+Z from a drop-down in a window does not undo the map behind it', behind.mode === 'fp' && behind.sky === false && behind.focus === 'exp-ppc', behind);
    await ctx.close();
  });

  /* ---------------- Undo and Redo from a tick box ---------------- */
  await section('Undo from a tick box', async () => {
    const { ctx, page } = await fresh();
    const place = () => page.evaluate(() => {
      const { Model: M, Editor, History } = Gridwalk;
      History.begin('Place'); History.exec(Editor.state.map, { t: 'obj', L: Editor.level().id, id: 'keg', a: null, b: Object.assign(M.makeObject('barrel', 9, 9), { id: 'keg' }) }); History.commit();
      Editor.setTool('select'); Editor.select({ kind: 'object', ids: ['keg'] });
    });
    const state = () => page.evaluate(() => ({ locked: !!Gridwalk.Editor.level().objects.find((o) => o.id === 'keg')?.props.locked, ticked: document.getElementById('prop-locked')?.checked, focus: document.activeElement.id, objects: Gridwalk.Editor.level().objects.length, tool: Gridwalk.Editor.state.tool }));
    const is = (s, locked) => s.locked === locked && s.ticked === locked && s.focus === 'prop-locked';
    await place();
    await page.focus('#prop-locked');
    await page.keyboard.press(' ');
    const ticked = await state();
    check('Space ticks the box', is(ticked, true), ticked);
    await page.keyboard.press('Control+z');
    const undone = await state();
    check('Ctrl+Z works while a tick box has the keyboard, and the box keeps it', is(undone, false), undone);
    await page.keyboard.press('Control+y');
    const redone = await state();
    check('Ctrl+Y redoes there', is(redone, true), redone);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+Shift+Z');
    const shift = await state();
    check('Ctrl+Shift+Z redoes there', is(shift, true), shift);
    await page.keyboard.press('Control+d');
    await page.keyboard.press('x');
    const other = await state();
    check('Ctrl+D and a letter do from a tick box what they did before: nothing', other.objects === shift.objects && other.tool === shift.tool && other.locked, other);
    // Bird's-eye holds Undo by key back. The 3D page is not needed for that.
    await page.route(/\/birdseye\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>empty</title>' }));
    await page.click('#btnView3d');
    await page.waitForSelector('.view3d iframe');
    await page.focus('#prop-locked');
    await page.keyboard.press('Control+z');
    const bird = await state();
    check('in Bird\'s-eye, Ctrl+Z from a tick box changes nothing', bird.locked === true, bird);
    await page.click('#btnView2d');
    await page.waitForSelector('.view3d', { state: 'detached' });
    // Walk.
    await page.click('#btnViewFp');
    await page.waitForFunction(() => Gridwalk.Editor.state.mode === 'fp');
    await page.evaluate(() => Gridwalk.Editor.select({ kind: 'object', ids: ['keg'] }));
    if (await page.locator('#prop-locked').isVisible()) {
      await page.focus('#prop-locked');
      await page.keyboard.press('Control+z');
      const walk = await state();
      check('Ctrl+Z works from a tick box in Walk', is(walk, false), walk);
      await page.keyboard.press('Control+y');
      const again = await state();
      check('and Ctrl+Y', is(again, true), again);
    } else check('a tick box can be on screen in Walk', false);
    await ctx.close();
  });

  /* ---------------- windows: their names and the keyboard after them (fault 10) ---------------- */
  await section('Window names', async () => {
    const { ctx, page } = await fresh();
    const named = async (title, open) => {
      await open();
      const n = await page.getByRole('dialog', { name: title, exact: true }).count();
      check('the window "' + title + '" has its heading as its name', n === 1, await page.evaluate(() => { const b = document.querySelector('#modalRoot .modal'); return b ? { label: b.getAttribute('aria-label'), by: b.getAttribute('aria-labelledby'), h1: b.querySelector('h1')?.textContent } : 'no window'; }));
      await page.evaluate(() => Gridwalk.UI.closeModal());
    };
    const file = (id) => async () => { await page.click('#btnFile'); await page.click('#' + id); await page.waitForSelector('#modalRoot .modal'); };
    await named('Keyboard shortcuts', () => page.click('#btnHelp'));
    await named('Preferences', () => page.click('#btnPrefs'));
    await named('Export PNG', file('btnExport'));
    await named('Export PNG', file('btnExportPlayer'));
    await named('Print creature standees', file('btnStandees'));
    await named('Print mat sheet Beta', file('btnMatSheet'));
    await named('Print at one inch a square', file('btnPrintMap'));
    await named('TV mode', file('btnTvMode'));
    await named('Home', file('btnHome'));
    await named('Pick a setting', async () => { await file('btnNew')(); });
    await named('Share this map', () => page.click('#btnShare'));
    await named('Rename map', async () => { await page.click('#btnMapMenu'); await page.click('#btnRename'); });
    await named('Rename level', async () => { await page.click('#rail-levels'); await page.click('#levelActs button[data-act="rename"]'); });
    await named('A title', () => page.evaluate(() => Gridwalk.UI.openTextDump('A title', 'A message.', '{}')));
    await named('A picture', () => page.evaluate(() => Gridwalk.UI.openImage('A picture', 'A message.', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=')));
    await named('A question?', () => page.evaluate(() => { Gridwalk.UI.confirmBox('A question?', 'A message.', 'Yes', () => {}); }));
    await named('Go on without keeping your map?', () => page.evaluate(() => { Gridwalk.UI.askToReplace('A new map', 'Yes', () => {}); }));
    await named('Save as prebuilt', async () => {
      await page.evaluate(() => { const E = Gridwalk.Editor; E.setTool('select'); E.setSelectArea(true); E.select({ kind: 'area', x0: 8, y0: 5, x1: 12, y1: 8 }); });
      await page.click('#mbSaveArea');
    });
    await ctx.close();
  });

  await section('The keyboard after a window', async () => {
    const { ctx, page } = await fresh();
    const press = async (sel, key = 'Enter') => { await page.focus(sel); await page.keyboard.press(key); };
    const closeByKey = async () => { await page.keyboard.press('Escape'); await sleep(120); };
    for (const [name, sel] of [['Help', '#btnHelp'], ['Preferences', '#btnPrefs'], ['Share', '#btnShare']]) {
      await press(sel);
      await closeByKey();
      check(name + ' opened by keyboard gives the keyboard back to its button', (await active(page)) === 'BUTTON' + sel, await active(page));
    }
    // From the File menu: back to File.
    await press('#btnFile');
    await page.focus('#btnExport');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.export-dialog');
    await closeByKey();
    check('a window from the File menu gives the keyboard back to File', (await active(page)) === 'BUTTON#btnFile', await active(page));
    // Home, and TV mode.
    for (const id of ['btnHome', 'btnTvMode']) {
      await press('#btnFile');
      await page.focus('#' + id);
      await page.keyboard.press('Enter');
      await page.waitForSelector('#modalRoot .modal');
      await sleep(600);
      await closeByKey();
      check('after ' + (id === 'btnHome' ? 'Home' : 'TV mode') + ' the keyboard is back on File', (await active(page)) === 'BUTTON#btnFile', await active(page));
    }
    // A window from a window: the first button gets the keyboard.
    await press('#btnHelp');
    await page.focus('#modalRoot .foot .left button:nth-child(2)');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#help-fp-detail');
    await closeByKey();
    check('Preferences opened from Help gives the keyboard back to the Help button', (await active(page)) === 'BUTTON#btnHelp', await active(page));
    // The button of a window that closes itself, and a held Enter does not open it again.
    await press('#btnHelp');
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await sleep(120);
    check('a held Enter on Close does not open the window again', (await hidden(page)) && (await active(page)) === 'BUTTON#btnHelp', await active(page));
    // A panel that is built again: rename a level, and rename from the Levels panel.
    await page.click('#rail-levels');
    await press('#levelActs button[data-act="rename"]');
    await page.waitForSelector('#rename-level');
    await page.keyboard.type('Hall');
    await page.keyboard.press('Enter');
    await sleep(150);
    check('Rename level gives the keyboard back to its button', (await active(page)) === 'BUTTON[rename]', await active(page));
    // Ctrl+O and other letters still work from the button.
    await page.focus('#btnHelp');
    await page.keyboard.press('Enter');
    await closeByKey();
    await page.keyboard.press('b');
    check('a tool key still works with the keyboard on that button', (await page.evaluate(() => Gridwalk.Editor.state.tool)) === 'brush');
    // A new map takes the keyboard to the map.
    await press('#btnFile');
    await page.focus('#btnNew');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#new-create');
    await page.focus('#new-create');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    await sleep(120);
    const after = await active(page);
    check('a window that brought another map leaves the keyboard on the map', after === 'CANVAS#cv', after);
    // The mouse: the map, and the single-letter keys, as before.
    await page.click('#btnHelp');
    await page.click('#modalRoot .foot .btn.primary');
    await sleep(120);
    await page.keyboard.press('m');
    const mouse = await page.evaluate(() => ({ tool: Gridwalk.Editor.state.tool, focus: document.activeElement.id }));
    check('after the mouse, single-letter keys work as before and the map has the keyboard', mouse.tool === 'room' && mouse.focus === 'cv', mouse);
    await page.click('#btnFile');
    await page.click('#btnExport');
    await page.keyboard.press('Escape');
    await sleep(120);
    check('a window opened with the mouse and closed with Esc gives the map the keyboard', (await active(page)) === 'CANVAS#cv', await active(page));
    await ctx.close();
  });

  await section('The ? key after a click with the mouse', async () => {
    const { ctx, page } = await fresh();
    const help = async () => {
      await page.keyboard.press('?');
      await page.waitForSelector('#modalRoot .modal');
      await page.keyboard.press('Escape');
      await sleep(120);
    };
    await page.click('#rail .ri[data-tool="wall"]');
    const clicked = await active(page); // WebKit does not focus a clicked button, so the map may have the keyboard already
    await help();
    const map = await active(page);
    check('no button opened the window of the ? key, so the map gets the keyboard, not the tool button that was clicked before', map === 'CANVAS#cv', { clicked, after: map });
    await page.keyboard.press('Tab');
    await sleep(200);
    check('and Tab starts Walk', (await page.evaluate(() => Gridwalk.Editor.state.mode)) === 'fp', await active(page));
    await page.evaluate(() => Gridwalk.Raycaster.exit());
    await page.click('#btnViewFp');
    await page.waitForFunction(() => Gridwalk.Editor.state.mode === 'fp');
    await sleep(120);
    await help();
    const walk = { focus: await active(page), mode: await page.evaluate(() => Gridwalk.Editor.state.mode) };
    check('the same in Walk after a click on the Walk button: no button gets the keyboard', walk.focus === 'BODY' && walk.mode === 'fp', walk); // the walker reads the keys of the window, the map is hidden
    await page.evaluate(() => Gridwalk.Raycaster.exit());
    // Space presses a menu item, as Enter does (on a button of the page itself, Space pans and presses nothing).
    await page.focus('#btnFile');
    await page.keyboard.press('Enter');
    await page.focus('#btnExport');
    await page.keyboard.press(' ');
    await page.waitForSelector('.export-dialog');
    await page.keyboard.press('Escape');
    await sleep(120);
    check('a window opened from the menu with Space gives the keyboard back to File', (await active(page)) === 'BUTTON#btnFile', await active(page));
    await ctx.close();
  });

  check('no page error', !errors.length, errors);
  await browser.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL: ' + e.message); process.exit(1); });
