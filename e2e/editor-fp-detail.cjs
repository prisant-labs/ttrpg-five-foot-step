// Browser check of the first-person detail setting in the phase 1 editor: the step logic, pinning, texture size and light resolution per level, switching level inside first person, the 128 px fallback, the two High screenshots, and the Help panel controls.
// Run `npm run build-legacy` first (npm run e2e does). Prints results, writes screenshots to e2e/out/, and exits 1 if a check fails.
// Set CHROME_PATH to use an installed Chrome; otherwise Playwright's full Chromium is used (npx playwright install chromium).
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const path = require('path');
(async () => {
  const browser = await E2E.launch();
  // Reduced motion holds torch flicker steady, so the two High screenshots do not depend on the moment they are taken.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [], warnings = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); if (m.type() === 'warning') warnings.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  await E2E.openEditor(page);
  const G = (fn, a) => page.evaluate(fn, a);
  const check = (name, ok, detail) => { console.log('fp-detail ' + name + ': ' + JSON.stringify({ ok, detail })); if (!ok) errors.push('check failed: ' + name + ' ' + JSON.stringify(detail)); };
  const dbg = () => G(() => Gridwalk.Raycaster.debug());
  // A status message makes the status bar 2 px taller, and first person sizes its view on entry. Wait for it to clear before entering.
  const calm = () => page.waitForFunction(() => !document.getElementById('stTool').classList.contains('flash'), null, { timeout: 6000 });
  const enterSample = async (id) => { await G((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await calm(); await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 }); }; // wait for the entry fade, however slow the machine
  // In first person: look up by `pitch` rows, pin `level` at `rows`, and read back the rows and the pitch, in one synchronous step (poke returns the player).
  const stepPitch = (level, pitch, rows) => G(([l, p, r]) => { const R = Gridwalk.Raycaster; R.poke({ pitch: p }); R.setDetail(l, { adapt: false, rows: r }); return { H: R.debug().H, pitch: R.poke({}).pitch }; }, [level, pitch, rows]);
  const leave = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !Gridwalk.Raycaster.isActive(), null, { timeout: 5000 }); await page.waitForTimeout(150); };
  await page.click('#new-create');

  // ---- 1. The step logic, fed made-up frame costs. Pure functions: no browser timing involved.
  const steps = await G(() => {
    const R = Gridwalk.Raycaster, N = [220, 300, 380, 460], out = {};
    const feed = (s, cost, n, t0, dt = 16) => { const got = []; for (let i = 0; i < n; i++) got.push(s.push(cost, t0 + i * dt)); return got; };
    // sustained slow frames drop exactly one step, on the 30th frame, and not before
    let s = R.stepper({ ladder: N, index: 2 }), g = feed(s, 14, 30, 0);
    out.dropOnce = { before: g.slice(0, 29).every((v) => v === -1), at30: g[29], index: s.index };
    // right after a drop, fast frames do not raise it within the 5 s cool-down; after it they do
    g = feed(s, 2, 60, 1000); out.coolDown = { within: g.every((v) => v === -1), index: s.index };
    // the window is already full of fast frames, so the first frame after the cool-down rises, and the cleared window then waits again
    g = feed(s, 2, 30, 6000); out.afterCoolDown = { moves: g.filter((v) => v !== -1), first: g[0], index: s.index };
    // a rise needs the next step's predicted cost to fit in 0.75 x budget: 300 -> 380 rows is 1.604 x the pixels, so 4.6 ms fits (7.38) and 4.8 ms does not (7.70)
    s = R.stepper({ ladder: N, index: 1 }); g = feed(s, 4.8, 30, 0); out.noRise = { last: g[29], index: s.index };
    s = R.stepper({ ladder: N, index: 1 }); g = feed(s, 4.6, 30, 0); out.rise = { last: g[29], index: s.index };
    // a median at 13 ms or under never drops: High never settles below the step the original rule keeps
    s = R.stepper({ ladder: N, index: 2 }); g = feed(s, 12.9, 90, 0); out.underBudget = { all: g.every((v) => v === -1), index: s.index };
    // Normal's original rule: 26 frames in a row over 13 ms drop one step, 241 in a row under 5 ms rise one, anything between resets
    let L1 = R.legacyStepper({ ladder: N, index: 2 }); g = feed(L1, 14, 26, 0); out.legacyDrop = { before: g.slice(0, 25).every((v) => v === -1), at26: g[25] };
    L1 = R.legacyStepper({ ladder: N, index: 2 }); g = feed(L1, 4, 241, 0); out.legacyRise = { before: g.slice(0, 240).every((v) => v === -1), at241: g[240] };
    L1 = R.legacyStepper({ ladder: N, index: 2 }); g = feed(L1, 14, 25, 0).concat(feed(L1, 8, 1, 0), feed(L1, 14, 25, 0)); out.legacyReset = g.every((v) => v === -1);
    L1 = R.legacyStepper({ ladder: N, index: 2 }); g = feed(L1, 8.5, 600, 0); out.legacyHolds = g.every((v) => v === -1) && L1.index === 2;
    // never below the first step or above the last
    s = R.stepper({ ladder: N, index: 0 }); g = feed(s, 50, 120, 0); out.floor = { all: g.every((v) => v === -1), index: s.index };
    s = R.stepper({ ladder: N, index: 3 }); g = feed(s, 0.5, 120, 0); out.ceiling = { all: g.every((v) => v === -1), index: s.index };
    // stepping down repeatedly reaches the first step and stays there
    s = R.stepper({ ladder: N, index: 3 }); for (let i = 0; i < 10; i++) feed(s, 30, 30, i * 1000); out.toFloor = s.index;
    // entry measurement on High's ladder at 830 rows, measured at 460 rows (index 3)
    const HL = [220, 300, 380, 460, 540, 640, 720, 830];
    out.entry = { fast: R.entryRung(HL, 3, 2.8), slow: R.entryRung(HL, 3, 12.5), none: R.entryRung(HL, 3, 100), tiny: R.entryRung(HL, 3, 0.5) };
    out.ladders = { high830: R.ladderFor('high', 830), high400: R.ladderFor('high', 400.4), high5000: R.ladderFor('high', 5000), high0: R.ladderFor('high', 0), normal: R.ladderFor('normal', 830) };
    return out;
  });
  check('slow frames drop one step on the 30th frame', steps.dropOnce.before && steps.dropOnce.at30 === 1 && steps.dropOnce.index === 1, steps.dropOnce);
  check('no rise within the cool-down after a drop', steps.coolDown.within && steps.coolDown.index === 1, steps.coolDown);
  check('fast frames rise one step after the cool-down', steps.afterCoolDown.first === 2 && steps.afterCoolDown.moves.length === 1 && steps.afterCoolDown.index === 2, steps.afterCoolDown);
  check('no rise when the next step is predicted not to fit', steps.noRise.last === -1 && steps.noRise.index === 1, steps.noRise);
  check('a rise when the next step is predicted to fit', steps.rise.last === 2 && steps.rise.index === 2, steps.rise);
  check('frames at 13 ms or under never drop', steps.underBudget.all && steps.underBudget.index === 2, steps.underBudget);
  check('normal rule: drops on the 26th slow frame', steps.legacyDrop.before && steps.legacyDrop.at26 === 1, steps.legacyDrop);
  check('normal rule: rises on the 241st fast frame', steps.legacyRise.before && steps.legacyRise.at241 === 3, steps.legacyRise);
  check('normal rule: a frame between 5 and 13 ms resets the count', steps.legacyReset, steps.legacyReset);
  check('normal rule: 8.5 ms frames (380 rows on a 4x slower CPU) hold 380 rows', steps.legacyHolds, steps.legacyHolds);
  check('never below the first step', steps.floor.all && steps.floor.index === 0, steps.floor);
  check('never above the last step', steps.ceiling.all && steps.ceiling.index === 3, steps.ceiling);
  check('repeated drops stop at the first step', steps.toFloor === 0, steps.toFloor);
  // aiming for 10 ms: 2.8 ms at 460 rows predicts 9.11 ms at 830 (fits); 12.5 ms predicts 8.53 ms at 380 (fits) and 12.5 at 460 (does not)
  check('entry measurement picks the expected step', steps.entry.fast === 7 && steps.entry.slow === 2 && steps.entry.none === 0 && steps.entry.tiny === 7, steps.entry);
  const L = steps.ladders;
  check('ladders', L.high830.join() === '220,300,380,460,540,640,720,830' && L.high400.join() === '220,300,380,400' && L.high5000[L.high5000.length - 1] === 1440 && L.high0.join() === '220' && L.normal.join() === '220,300,380,460', L);

  // ---- 2. Normal pinned at 380 rows stays at 380 rows while walking.
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await enterSample('dungeon');
  const n0 = await dbg();
  check('normal pinned: 380 rows on entry', n0.H === 380 && n0.detail === 'normal' && n0.adapt === false, { H: n0.H, detail: n0.detail, adapt: n0.adapt });
  check('normal: 64 px textures and 2 light samples per square', n0.texSize === 64 && n0.lightRes === 2, { texSize: n0.texSize, lightRes: n0.lightRes });
  await page.keyboard.down('w');
  // the walker only moves in a rendered frame: hold until it has moved, then keep the fixed holds that make up the 2 s
  await page.waitForFunction(([x, y]) => { const d = Gridwalk.Raycaster.debug(); return d.x !== x || d.y !== y; }, [n0.x, n0.y], { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(700); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(600); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(700); await page.keyboard.up('w');
  const n1 = await dbg();
  check('normal pinned: still 380 rows after 2 s of walking', n1.H === 380 && (n1.x !== n0.x || n1.y !== n0.y), { H: n1.H, moved: [+(n1.x - n0.x).toFixed(2), +(n1.y - n0.y).toFixed(2)] });
  // Normal leaves the pitch alone when the row count changes, as main always did (scripts/fp-ab.cjs compares the drawn frames too).
  const np = await stepPitch('normal', 40, 300);
  check('normal: a step change leaves the pitch alone', np.H === 300 && np.pitch === 40, np);
  await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
  await leave();

  // ---- 3. High pinned at 720 rows: the two reference screenshots, taken at each sample's start without walking.
  await G(() => Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 720 }));
  for (const id of ['dungeon', 'village']) {
    await enterSample(id);
    const d = await dbg();
    check('high pinned at 720 rows: ' + id, d.H === 720 && d.detail === 'high' && d.adapt === false, { W: d.W, H: d.H });
    check('high: 128 px textures and 4 light samples per square: ' + id, d.texSize === 128 && d.lightRes === 4, { texSize: d.texSize, lightRes: d.lightRes });
    await E2E.repaintAll(page);
    await page.screenshot({ path: 'e2e/out/fp-high-' + id + '.png' });
    if (id === 'village') {
      // High scales the pitch with the row count, so a step change keeps the horizon at the same place on screen: 100 rows of 720 is 75 rows of 540.
      const hp = await stepPitch('high', 100, 540);
      check('high: a step change scales the pitch with the rows', hp.H === 540 && Math.abs(hp.pitch - 75) < 1e-9, hp);
      await G(() => Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 720 }));
    }
    await leave();
  }

  // ---- 3b. Switching detail while in first person rebuilds the level where the player stands, and High's finer light agrees with Normal's.
  // One synchronous step, so the animation loop cannot move anything in between. Reduced motion holds the torch flicker steady.
  await G(() => Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 720 }));
  await enterSample('dungeon');
  const sw = await G(() => {
    try {
      const R = Gridwalk.Raycaster, L = Gridwalk.Editor.state.map.levels[R.debug().level], o = L.objects.find((q) => q.typeId === 'torch');
      if (!o) return { noTorch: true };
      // the centre of the torch's own cell, then the centres of the four cells beside it
      const spots = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [o.x + dx + 0.5, o.y + dy + 0.5]);
      const read = () => spots.map(([x, y]) => +R.lightAt(x, y).toFixed(4));
      const pick = (d) => ({ x: d.x, y: d.y, a: d.a, texSize: d.texSize, lightRes: d.lightRes, H: d.H });
      const before = pick(R.debug()), high = read();
      R.setDetail('normal', { adapt: false, rows: 380 }); const normal = read(), n = pick(R.debug()), costN = R.renderOnce();
      R.setDetail('high', { adapt: false, rows: 720 }); const high2 = read(), h = pick(R.debug()), costH = R.renderOnce();
      return { torch: [o.x, o.y], before, n, h, high, normal, high2, drew: costN >= 0 && costH >= 0 };
    } catch (e) { return { threw: String(e && e.stack || e) }; }
  });
  check('switching detail in first person does not throw', !sw.threw && !sw.noTorch && sw.drew, sw.threw || (sw.noTorch ? 'no torch on the dungeon start level' : null));
  if (!sw.threw && !sw.noTorch) {
    const same = (p, q) => p.x === q.x && p.y === q.y && p.a === q.a;
    check('switching detail keeps the position', same(sw.before, sw.n) && same(sw.before, sw.h), { before: sw.before, normal: sw.n, high: sw.h });
    check('switching detail changes textures and light resolution', sw.n.texSize === 64 && sw.n.lightRes === 2 && sw.h.texSize === 128 && sw.h.lightRes === 4 && sw.n.H === 380 && sw.h.H === 720, { normal: sw.n, high: sw.h });
    // Beside the torch: every cell Normal lights is lit at High too.
    const lit = [1, 2, 3, 4].filter((i) => sw.normal[i] > 0);
    check('high: light is non-zero beside a torch', lit.length > 0 && lit.every((i) => sw.high[i] > 0), { torch: sw.torch, normal: sw.normal, high: sw.high });
    // At the centre of the torch's own cell, High samples (x + 0.625) and Normal (x + 0.75) differ a little in position, so the values differ a little.
    const own = Math.abs(sw.high[0] - sw.normal[0]) / sw.normal[0];
    check('high: light at the torch cell centre is within 10% of Normal', sw.normal[0] > 0 && own <= 0.1, { normal: sw.normal[0], high: sw.high[0], diff: +own.toFixed(3), besideRatios: [1, 2, 3, 4].map((i) => (sw.normal[i] ? +(sw.high[i] / sw.normal[i]).toFixed(3) : null)) });
    check('rebuilding High gives the same light again', JSON.stringify(sw.high) === JSON.stringify(sw.high2), { first: sw.high, again: sw.high2 });
  }
  await leave();

  // ---- 5. High, not pinned: entry lands on a step of the ladder and adaptation is on.
  await G(() => Gridwalk.Raycaster.setDetail('high'));
  await enterSample('dungeon');
  await page.waitForFunction(() => !Gridwalk.Raycaster.debug().measuring, null, { timeout: 15000 });
  const a = await dbg();
  check('high adaptive: entry measurement finished', a.measuring === false, { measuring: a.measuring });
  const viewH = await G(() => Math.round(document.getElementById('fpWrap').getBoundingClientRect().height));
  check('high adaptive: rows are a step of the ladder', a.ladder.includes(a.H) && a.adapt === true && a.detail === 'high', { H: a.H, ladder: a.ladder, fps: Math.round(a.fps) });
  check('high adaptive: the top step is the view height', a.ladder[a.ladder.length - 1] === Math.min(1440, viewH), { top: a.ladder[a.ladder.length - 1], viewH });
  await page.waitForTimeout(1500);
  const a2 = await dbg();
  check('high adaptive: still on a step 1.5 s later', a2.ladder.includes(a2.H), { H: a2.H, fps: Math.round(a2.fps) });
  await leave();

  // ---- 4. The Preferences controls (the gear in the top bar): detail is stored and survives a reload; smooth scaling changes how the view is scaled.
  await page.click('#btnPrefs');
  check('detail control shows High by default', (await page.inputValue('#help-fp-detail')) === 'high', await page.inputValue('#help-fp-detail'));
  await page.selectOption('#help-fp-detail', 'normal');
  const stored = await G(() => localStorage.getItem('gridwalk.fpDetail'));
  check('choosing Normal stores it', stored === '"normal"', stored);
  check('choosing Normal applies it', (await dbg()).detail === 'normal', null);
  await page.click('#modalRoot button:has-text("Close")');
  await E2E.reloadEditor(page);
  check('after a reload, detail is Normal', (await dbg()).detail === 'normal', (await dbg()).detail);
  await page.click('#new-create');
  await enterSample('dungeon');
  const look = () => G(() => getComputedStyle(document.getElementById('fp')).imageRendering);
  check('crisp pixels by default', (await look()) === 'pixelated', await look());
  await leave();
  await page.click('#btnPrefs');
  check('detail control shows Normal after the reload', (await page.inputValue('#help-fp-detail')) === 'normal', null);
  check('smooth box starts unticked', !(await page.isChecked('#help-fp-smooth')), null);
  await page.check('#help-fp-smooth');
  check('ticking smooth scaling blends pixels', (await look()) === 'auto' && (await G(() => localStorage.getItem('gridwalk.fpSmooth'))) === '"on"', await look());
  await page.screenshot({ path: 'e2e/out/fp-detail-help.png' });
  await page.uncheck('#help-fp-smooth');
  check('unticking it keeps pixels crisp', (await look()) === 'pixelated' && (await G(() => localStorage.getItem('gridwalk.fpSmooth'))) === '"off"', await look());
  await page.click('#modalRoot button:has-text("Close")');

  // ---- 6. Fallback: if 128 px textures cannot be made, High warns once and walks with 64 px textures. Last, because the fallback lasts for the page session.
  await G(() => {
    Gridwalk.Raycaster.setDetail('high', { adapt: false, rows: 720 });
    const orig = HTMLCanvasElement.prototype.getContext;
    window.__restoreCanvas = () => { HTMLCanvasElement.prototype.getContext = orig; };
    HTMLCanvasElement.prototype.getContext = function (...a) { if (this.width === 128 && this.height === 128) throw new Error('test: no 128 px canvas'); return orig.apply(this, a); };
  });
  const warnedBefore = warnings.length;
  await enterSample('dungeon');
  await G(() => window.__restoreCanvas());
  const fb = await dbg();
  const fbWarn = warnings.slice(warnedBefore).filter((t) => t.includes('128 px textures'));
  check('fallback: High walks with 64 px textures when 128 px fail', fb.texSize === 64 && fb.lightRes === 4 && fb.detail === 'high', { texSize: fb.texSize, lightRes: fb.lightRes });
  check('fallback: one console warning', fbWarn.length === 1, fbWarn);
  await leave();

  // ---- 7. High-only texture detail (#45 parts 1 and 2). The check hashes the textures of one setting as built, and with the detail stream forced off in texFrom
  // (what Normal and the 128 px fallback get). Detail must change the in-scope 128 px textures (walls, doors, window, floors, ceiling) and leave every 64 px texture alone.
  // The check that Normal's 64 px textures are unchanged compares every setting's 64 px set, ripple frames included, with a hash list generated from main
  // (e2e/reference/texture-hashes-64.json).
  // Two ways to get the hashes. (a) The built-in hooks Gridwalk.Raycaster.__ts, __sets64 and __noTexDetail (X-9, High-texture parity), in the source of legacy/05-raycaster.js: the page is
  // opened over HTTP from whichever build FFS_E2E_TARGET names, so the check runs against the Vite bundle too, where a text patch has no anchors. (b) The older way, for the one-file
  // build only (target legacy): two copies of the built file get the same hooks by a text patch, and are opened from disk (exception 'fp-detail-parity' in e2e/browser.cjs) and over HTTP.
  // FPD_BUILD points way (b) at another built one-file editor. To prove the check can fail, build a changed source and run this script against it (docs/TESTING.md).
  {
    const fs = require('fs'), os = require('os');
    const diff2 = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    const no128 = ({ s128, ...rest }) => rest;
    const pageHashes = (pg) => pg.evaluate(() => ({ n: Gridwalk.Raycaster.__ts('dungeon', 64), h: Gridwalk.Raycaster.__ts('dungeon', 128), s64: Gridwalk.Raycaster.__sets64(), s128: Gridwalk.Raycaster.__sets128 ? Gridwalk.Raycaster.__sets128() : null }));
    // (a) the built-in hooks, on two fresh pages: one as built, one with the detail stream forced off before any texture is made.
    let on = null, off = null;
    const hp = await ctx.newPage(); await E2E.openEditor(hp);
    const hasHooks = await hp.evaluate(() => ['__ts', '__sets64', '__sets128', '__noTexDetail'].every((k) => typeof Gridwalk.Raycaster[k] === 'function'));
    if (hasHooks) { on = await pageHashes(hp); }
    await hp.close();
    if (hasHooks) { const hp2 = await ctx.newPage(); await E2E.openEditor(hp2); await hp2.evaluate(() => Gridwalk.Raycaster.__noTexDetail(true)); off = await pageHashes(hp2); await hp2.close(); }
    // (b) the text patch of the one-file build (target legacy only; F3 retires it).
    if (E2E.target === 'legacy') {
      const src = fs.readFileSync(process.env.FPD_BUILD || 'dist-legacy/gridwalk.html', 'utf8'), HOOK = 'return { enter, exit,', DET = 'detail && k !== 1 ?';
      if (src.split(HOOK).length !== 2 || src.split(DET).length !== 2) check('texture detail: the hook and the detail switch are in the build once each', false, null);
      else {
        const hook = 'return { __ts: (id, size) => { const s = textureSet(getSetting(id), size), f = (u) => { let h = 2166136261 >>> 0; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h; }, e = (n) => f(s.list[s.edge[n]]); return { wall: e(E_WALL), wood: e(E_WOOD), iron: e(E_IRON), double: e(E_DOUBLE), port: e(E_PORT), window: e(E_WINDOW), arch: e(E_ARCH), stained: e(E_STAINED), curtain: e(E_CURTAIN), stone: f(s.list[s.floor.stone]), planks: f(s.list[s.floor.wood_planks]), ceil: f(s.list[s.ceil]), cobble: f(s.list[s.floor.cobblestone]), water: f(s.list[s.floor.water]), grass: f(s.list[s.floor.grass]) }; },'
          + ' __sets64: () => { const f = (u) => { let h = 2166136261 >>> 0; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h.toString(16); }, out = {}; for (const st of SETTINGS) { const s = textureSet(st, 64), rip = []; for (const fr of s.ripple.values()) rip.push(fr.map(f).join(".")); out[st.settingId] = s.list.map((t) => f(t) + (t.glow ? "g" : "")).join(" ") + " | " + rip.join(" "); } return out; }, enter, exit,';
        const tmp = (name, text) => { const p = path.join(os.tmpdir(), 'fpdetail-' + name + '.html'); fs.writeFileSync(p, text); return p; };
        const withDetail = tmp('on', src.replace(HOOK, hook)), without = tmp('off', src.replace(HOOK, hook).replace(DET, 'false ?'));
        // The copies are opened twice: from disk (exception 'fp-detail-parity' in e2e/browser.cjs: the one-file editor opened as a file: page), and over HTTP, from
        // copies written under e2e/out/ (gitignored), which the shared server serves like any repository file.
        const hashes = async (file, over) => { const p = await ctx.newPage(); if (over === 'http') { await E2E.openEditor(p, { path: '/' + path.relative('.', file).split(path.sep).join('/') }); } else { await E2E.gotoFile(p, 'fp-detail-parity', require('url').pathToFileURL(file).href); await p.waitForTimeout(300); } const r = await pageHashes(p); await p.close(); return r; };
        const onP = await hashes(withDetail), offP = await hashes(without);
        // The same check over HTTP: the copies sit in e2e/out/, where the server reaches them.
        const tmpHttp = (name, text) => { const p = path.resolve('e2e/out', 'fpdetail-http-' + name + '.html'); fs.writeFileSync(p, text); return p; };
        const withDetailH = tmpHttp('on', src.replace(HOOK, hook)), withoutH = tmpHttp('off', src.replace(HOOK, hook).replace(DET, 'false ?'));
        const onH = await hashes(withDetailH, 'http'), offH = await hashes(withoutH, 'http');
        check('texture detail (http): the hashes of the copies served over HTTP equal those opened from disk', JSON.stringify(onH) === JSON.stringify(onP) && JSON.stringify(offH) === JSON.stringify(offP), [diff2(onH.s64, onP.s64), diff2(offH.h, offP.h)]);
        for (const f of [withDetail, without, withDetailH, withoutH]) fs.unlinkSync(f);
        if (on && off) check('texture detail: the built-in hooks give the same hashes as the text patch (the patch has no 128 px sets)', JSON.stringify(no128(on)) === JSON.stringify(no128(onP)) && JSON.stringify(no128(off)) === JSON.stringify(no128(offP)), [diff2(on.h, onP.h), diff2(off.h, offP.h)]);
        else { on = onP; off = offP; } // a build without the built-in hooks (an older one named by FPD_BUILD)
      }
    }
    check('texture detail: the build under test has the hashing hooks (built in, or by the text patch)', !!(on && off), { target: E2E.target, builtIn: hasHooks });
    if (on && off) {
      const diff = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
      check('texture detail: every 64 px texture is the same with the detail switch on or off', diff(on.n, off.n).length === 0 && diff(on.s64, off.s64).length === 0, [diff(on.n, off.n), diff(on.s64, off.s64)]);
      const changed = diff(on.h, off.h).sort(), want = ['arch', 'ceil', 'cobble', 'curtain', 'double', 'grass', 'iron', 'planks', 'port', 'stained', 'stone', 'wall', 'water', 'window', 'wood'];
      check('texture detail: the 128 px walls, doors, window, ceiling and the stone, plank, cobble, grass and water floors gain detail', JSON.stringify(changed) === JSON.stringify(want), changed);
      // The checks that can fail: every setting's 64 px set and 128 px set (each texture, its glow flag and every ripple frame) against the lists generated from main
      // (e2e/reference/texture-hashes-64.json and texture-hashes-128.json). The 128 px list is what catches a change to the High-only texture detail.
      // Canvas drawing differs a little between engines and systems, so each list is keyed by browser and platform. With no entry for this one, off CI the check is skipped and the
      // observed hashes are written to e2e/out/ for adding. On CI, for Chromium, a missing entry fails, so a new runner cannot pass without the check. FPD_RECORD=1 writes this
      // build's hashes into both lists: do that only for main, or a build proven identical to it in texture art.
      const key = E2E.name + '-' + process.platform;
      for (const [px, sets] of [[64, on.s64], [128, on.s128]]) {
        const refFile = 'e2e/reference/texture-hashes-' + px + '.json', obsFile = 'e2e/out/texture-hashes-' + px + '-' + key + '.json';
        if (!sets) { check('texture detail: the build under test gives the ' + px + ' px texture sets', false, null); continue; }
        fs.mkdirSync('e2e/out', { recursive: true });
        fs.writeFileSync(obsFile, JSON.stringify(sets, null, 1) + '\n');
        if (process.env.FPD_RECORD) {
          const ref = fs.existsSync(refFile) ? JSON.parse(fs.readFileSync(refFile, 'utf8')) : { note: 'Hashes of every setting\'s ' + px + ' px texture set (textures in list order, then ripple frames), generated from main. See e2e/editor-fp-detail.cjs, check 7.', sets: {} };
          ref.sets[key] = sets; fs.writeFileSync(refFile, JSON.stringify(ref, null, 1) + '\n'); console.log('fp-detail: recorded the ' + px + ' px hashes for ' + key + ' in ' + refFile);
          continue;
        }
        const ref = JSON.parse(fs.readFileSync(refFile, 'utf8')).sets[key];
        if (!ref) {
          const why = 'no list for ' + key + ' in ' + refFile + '; the observed hashes are in ' + obsFile + ': copy them into the reference under "' + key + '"';
          if (process.env.CI && E2E.isChromium) check('texture detail: ' + px + ' px texture hashes against main exist for ' + key, false, why);
          else E2E.skip(px + ' px texture hashes against main', why);
        } else {
          const bad = Object.keys(ref).filter((k) => ref[k] !== sets[k]);
          check('texture detail: all ' + Object.keys(ref).length + ' settings\' ' + px + ' px texture sets, ripple frames included, equal main\'s', bad.length === 0, bad);
          console.log('Additional setting texture sets (' + px + ' px):', Object.keys(sets).filter((k) => !(k in ref)).join(', ') || 'none');
        }
      }
    }
  }
  console.log('errors: ' + JSON.stringify(errors));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
