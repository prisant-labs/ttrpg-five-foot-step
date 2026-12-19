// A/B check: does first person at Normal detail draw exactly the same pixels as a baseline build?
//
// Usage, from the repository root:
//   npm run fp-ab                                  build the baseline named in scripts/fp-ab.baseline ("main", or a commit id), build this checkout's, compare them
//   node scripts/fp-ab.cjs --ref <git ref>         the same, with another branch, tag or commit as the baseline (wins over the file)
//   node scripts/fp-ab.cjs <baseline.html> <candidate.html>   compare two built editors as they are (wins over the file)
// scripts/fp-ab.baseline holds one word: "main" (compare with main, as always) or a full or short commit id (compare with that frozen commit).
// It prints both commit ids it compared, and for each built file whether the test hook was built in or injected.
// It prints one DIFF block per mismatch and ends with "fp-ab: N identical, M different". It exits 1 on any difference or page error.
//
// What it proves. For every sample map, at each of Normal's four row counts (220, 300, 380, 460), it draws the start position at three
// view angles with the view level, and the candidate's first-person canvas matches the baseline's byte for byte (compared by a 32-bit
// FNV-1a hash of the pixels and the canvas size). The usual result is "60 identical, 0 different": 15 samples x 4 row counts, 4 frames each.
// The fourth frame looks up (pitch 30 rows) at another Normal row count, steps to the row count under test, and draws without resetting
// the pitch, so a change to what a step change does to the pitch shows up as a difference.
// A change that keeps this at 0 different has not changed how Normal draws walls, floors, ceilings, sprites, light or fog at those views.
//
// What it does not prove. Other positions, other pitches, walking, door animation, torch flicker (reduce motion holds it steady),
// the entry fade (frozen at 0, see below), High detail, the HUD and minimap (only the 3D canvas is compared), other view sizes (the view is
// pinned to 1100 x 780 px, see below), other browsers, or which row count the adaptive stepper picks. A 32-bit hash can in principle call two different frames equal,
// about once in four billion.
//
// How it stays repeatable. Each frame is drawn by renderOnce() inside one synchronous evaluate, so the animation loop cannot run in between.
// Reduce motion is on, so flicker and door animation do not depend on the clock. The entry fade is frozen at 0 just before each frame:
// without that, an unfinished fade darkens frames by an amount that depends on machine speed. A status-bar message makes the bar 2 px
// taller while it shows, which narrows the view's aspect and can change its width by 2 columns, so that padding is removed in both copies.
// The view itself (#fpWrap) is pinned to 1100 x 780 px at the window's top left in both copies. The canvas takes its shape from the view,
// so without the pin a change to the editor's layout around the view (the 2026-12-11 rail layout, say) would make every frame differ.
//
// The page needs two test hooks on Gridwalk.Raycaster: __abPrep (sets `fade = 0`) and __abRows (for a baseline that has no setDetail(), pins the
// row count through `RES`, `resIdx` and `setResolution()`). A build that has them (legacy/05-raycaster.js since this check stopped patching) is
// used as it is. An older build (main before that change, or any earlier commit) gets the same two functions injected before the anchor
// "return { enter, exit,". A build with neither the hooks nor the anchor stops the run with an error, because nothing can pin its frames.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const ROWS = [220, 300, 380, 460];
const HOOK_AT = 'return { enter, exit,';
const HOOK_NAME = '__abPrep';
const BASELINE_FILE = path.join(__dirname, 'fp-ab.baseline');
const temps = [];

/** Builds the phase 1 editor from legacy/ at a git ref, in a temporary folder, and returns the built file. The working tree is not touched. */
function buildAt(ref) {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 64 << 20 });
  let sha;
  try { sha = git('rev-parse', '--verify', ref + '^{commit}').toString().trim(); }
  catch (e) { if (ref !== 'main') throw e; sha = git('rev-parse', '--verify', 'origin/main^{commit}').toString().trim(); } // a pull request checkout has no local main
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpab-base-')); temps.push(dir);
  const files = git('ls-tree', '-r', '--name-only', sha, '--', 'legacy', 'scripts/build-legacy.sh').toString().split('\n').filter(Boolean);
  if (!files.includes('scripts/build-legacy.sh')) throw new Error(ref + ' has no scripts/build-legacy.sh to build the baseline with');
  for (const f of files) { const out = path.join(dir, f); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, git('show', sha + ':' + f)); }
  execFileSync('sh', ['scripts/build-legacy.sh'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('baseline: ' + ref + ' (' + sha + ')');
  return path.join(dir, 'dist-legacy', 'gridwalk.html');
}
/** The baseline the repository asks for: the word in scripts/fp-ab.baseline, "main" or a commit id. */
function baselineFromFile() {
  if (!fs.existsSync(BASELINE_FILE)) return 'main';
  const w = fs.readFileSync(BASELINE_FILE, 'utf8').trim();
  if (w !== 'main' && !/^[0-9a-f]{7,40}$/.test(w)) throw new Error('scripts/fp-ab.baseline must hold "main" or a commit id, found "' + w + '"');
  return w;
}
/** A copy of a built editor for the page, in the temp folder: the </head> style always, the test hook only when the build lacks it. */
function patched(file, label) {
  let s = fs.readFileSync(file, 'utf8');
  const builtIn = s.includes(HOOK_NAME);
  if (!builtIn && s.split(HOOK_AT).length !== 2) throw new Error(label + ' (' + file + ') has neither the built-in test hook "' + HOOK_NAME + '" nor the anchor "' + HOOK_AT + '" exactly once, so fp-ab cannot pin its frames');
  console.log(label + ' test hook: ' + (builtIn ? 'built in' : 'injected at the anchor'));
  // A status-bar message adds 2 px of padding for about four seconds, which shrinks the view and changes its width at some row counts.
  // Whether a message is showing when a frame is pinned depends on timing, so the padding is removed in both copies.
  if (!s.includes('</head>')) throw new Error('no </head> in ' + file);
  s = s.replace('</head>', '<style>#stTool.flash { padding-top: 0 !important; padding-bottom: 0 !important; } #fpWrap { position: fixed !important; inset: auto !important; left: 0 !important; top: 0 !important; width: 1100px !important; height: 780px !important; }</style></head>');
  if (!builtIn) s = s.replace(HOOK_AT, 'return { __abPrep: () => { fade = 0; }, __abRows: (rows) => { if (typeof RES !== "undefined" && RES.indexOf(rows) >= 0) { resIdx = RES.indexOf(rows); setResolution(); return true; } return false; }, enter, exit,');
  const out = path.join(os.tmpdir(), 'fpab-' + crypto.createHash('md5').update(path.resolve(file)).digest('hex').slice(0, 8) + '.html');
  fs.writeFileSync(out, s); temps.push(out);
  return out;
}
async function shoot(file, label) {
  const html = patched(file, label); // before the browser starts, so a refusal leaves no browser running
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file://' + html); await page.waitForTimeout(500);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); // close the start-up picker; each sample is loaded below
  const ids = await page.evaluate(() => Gridwalk.Generators.SAMPLES.map((s) => s.id));
  const res = {};
  for (const id of ids) {
    await page.evaluate((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.waitForTimeout(150);
    await page.keyboard.press('Tab'); await page.waitForTimeout(800); // let the entry fade finish
    for (const rows of ROWS) {
      res[id + '@' + rows] = await page.evaluate((rows) => {
        const R = Gridwalk.Raycaster;
        R.setReduceMotion(true);
        const pin = (n) => (R.setDetail ? (R.setDetail('normal', { adapt: false, rows: n }), true) : R.__abRows(n));
        const hash = () => {
          R.__abPrep(); R.renderOnce();
          const cv = document.getElementById('fp'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
          let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;
          return cv.width + 'x' + cv.height + ':' + h.toString(16);
        };
        if (!pin(rows)) return null;
        const start = R.debug(), out = [];
        for (const a of [0, 2.1, 4.2]) { R.poke({ x: start.x, y: start.y, a: start.a + a, pitch: 0, vx: 0, vy: 0 }); out.push(hash()); }
        // Tilted view carried across a step change: look up at another Normal row count, step to this one, draw without touching the pitch.
        // This catches a change to what a step does to the pitch, which the level views above cannot see.
        if (!pin(rows === 380 ? 300 : 380)) return null;
        R.poke({ x: start.x, y: start.y, a: start.a, pitch: 30, vx: 0, vy: 0 });
        if (!pin(rows)) return null;
        out.push('tilt ' + hash());
        R.poke({ x: start.x, y: start.y, a: start.a, pitch: 0 });
        return out;
      }, rows);
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  }
  await browser.close();
  return { res, errs };
}
(async () => {
  const args = process.argv.slice(2);
  let a, b;
  if (args.length === 2 && !args[0].startsWith('--')) [a, b] = args;
  else {
    const ref = args[0] === '--ref' && args[1] ? args[1] : baselineFromFile();
    if (args[0] !== '--ref') console.log('baseline named by scripts/fp-ab.baseline: ' + ref);
    a = buildAt(ref);
    execFileSync('sh', ['scripts/build-legacy.sh'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
    b = path.join(ROOT, 'dist-legacy', 'gridwalk.html');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'legacy', 'scripts'], { cwd: ROOT }).toString().trim() ? ' plus uncommitted changes' : '';
    console.log('candidate: this checkout at ' + head + dirty + ', built into dist-legacy/gridwalk.html');
  }
  const A = await shoot(a, 'baseline'), B = await shoot(b, 'candidate');
  let same = 0, diff = 0;
  for (const k of Object.keys(A.res)) {
    const x = JSON.stringify(A.res[k]), y = JSON.stringify(B.res[k]);
    if (x === y && A.res[k]) same++; else { diff++; console.log('DIFF ' + k + '\n  base ' + x + '\n  cand ' + y); }
  }
  if (A.errs.length || B.errs.length) console.log('page errors', A.errs, B.errs);
  console.log(`fp-ab: ${same} identical, ${diff} different (${Object.keys(A.res).length} map x row combinations, 4 frames each)`);
  process.exitCode = diff || A.errs.length || B.errs.length ? 1 : 0;
})().catch((e) => { console.error('FAILED', e.message || e); process.exitCode = 1; }).finally(() => {
  for (const t of temps) try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) { /* temp files only */ }
});
