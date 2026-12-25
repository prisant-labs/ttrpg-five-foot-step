// A/B check: does first person at Normal detail draw exactly the same pixels as a baseline build?
//
// Usage, from the repository root:
//   npm run fp-ab                                  build the baseline named in scripts/fp-ab.baseline ("main", or a commit id), build this checkout's with Vite (npm run build, fresh every run), compare them
//                                                  "main" means origin/main, or the local main in a repository that has no origin/main (scripts/lib/baseline-ref.cjs)
//   node scripts/fp-ab.cjs --ref <git ref>         the same, with another branch, tag or commit as the baseline (wins over the file)
//   node scripts/fp-ab.cjs <baseline> <candidate>  compare two built editors as they are (wins over the file); each is a built .html file or a build folder with an index.html
//   node scripts/fp-ab.cjs --candidate <path>      the baseline as usual, and the candidate is a built .html file or a build folder you name, built or not by you (nothing is rebuilt)
//   The candidate is the Vite build of this checkout (dist/) unless --candidate names another. R1.3 F3: the one-file build is no longer built here.
//   A baseline commit that has scripts/build-legacy.sh is built the old way (the one-file editor, in a temporary folder). A newer commit, which has no such script, is built with
//   Vite (npm run build of that commit) in a temporary git worktree, and its dist/ is compared. A frozen commit in scripts/fp-ab.baseline that still has the script is built that way. While the file holds main, the baseline is built with Vite.
//   add --detail high to any of them to check High detail instead of Normal (npm run fp-ab -- --detail high). It exits 1 on a difference, like Normal. CI runs Normal only.
// Each build is copied to a temporary folder and served over HTTP with e2e/serve.cjs (start({ root })), never opened from file:, because a Vite build has
// separate JavaScript files. The test hooks are looked for in every .html and .js file of the build, and after load the page must have a function
// Gridwalk.Raycaster.__abPrep, or the run stops with an error.
// scripts/fp-ab.baseline holds one word: "main" (compare with main, as always) or a full or short commit id (compare with that frozen commit).
// It prints both commit ids it compared, and for each built file whether the test hook was built in or injected.
// It prints one DIFF block per mismatch and ends with "fp-ab: N identical, M different". It exits 1 on any difference or page error.
//
// What it proves. For every sample map, at each of Normal's four row counts (220, 300, 380, 460; with --detail high: four of High's, 300, 460, 640, 720), it draws the start position at three
// view angles with the view level, and the candidate's first-person canvas matches the baseline's byte for byte (compared by a 32-bit
// FNV-1a hash of the pixels and the canvas size). The usual result is "60 identical, 0 different": 15 samples x 4 row counts, 4 frames each.
// The fourth frame looks up (pitch 30 rows) at another Normal row count, steps to the row count under test, and draws without resetting
// the pitch, so a change to what a step change does to the pitch shows up as a difference.
// A change that keeps this at 0 different has not changed how Normal draws walls, floors, ceilings, sprites, light or fog at those views.
//
// What it does not prove. Other positions, other pitches, walking, door animation, torch flicker (reduce motion holds it steady),
// the entry fade (frozen at 0, see below), the other detail level (High when run plain, Normal with --detail high), High's other rows, smooth scaling,
// the HUD and minimap (only the 3D canvas is compared), other view sizes (the view is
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
// row count through `RES`, `resIdx` and `setResolution()`). A build that has them (src/editor/raycaster.js since this check stopped patching) is
// used as it is. An older build (main before that change, or any earlier commit) gets the same two functions injected before the anchor
// "return { enter, exit,". A build with neither the hooks nor the anchor stops the run with an error, because nothing can pin its frames.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const { resolveBaseline } = require('./lib/baseline-ref.cjs');
let ROWS = [220, 300, 380, 460]; // Normal's four row counts
const ROWS_HIGH = [300, 460, 640, 720]; // four steps of High's ladder at the 780 px view this script pins
let DETAIL = 'normal';
const HOOK_AT = 'return { enter, exit,';
const HOOK_NAME = '__abPrep';
const BASELINE_FILE = path.join(__dirname, 'fp-ab.baseline');
const temps = [], worktrees = [];

/** Builds the phase 1 editor at a git ref, in a temporary folder, and returns the built file or build folder. The working tree is not touched.
 *  A commit with scripts/build-legacy.sh is built from legacy/ with that script. A commit without it is built with Vite in a temporary git worktree. */
function buildAt(ref) {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 64 << 20 });
  const { name, sha } = resolveBaseline((a) => git(...a).toString(), ref);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpab-base-')); temps.push(dir);
  const files = git('ls-tree', '-r', '--name-only', sha, '--', 'legacy', 'scripts/build-legacy.sh').toString().split('\n').filter(Boolean);
  if (!files.includes('scripts/build-legacy.sh')) { fs.rmSync(dir, { recursive: true, force: true }); temps.pop(); return buildViteAt(name, sha); }
  for (const f of files) { const out = path.join(dir, f); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, git('show', sha + ':' + f)); }
  execFileSync('sh', ['scripts/build-legacy.sh'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('baseline: ' + name + ' (' + sha + ')');
  return path.join(dir, 'dist-legacy', 'gridwalk.html');
}
/** Builds a commit that has no scripts/build-legacy.sh with Vite: a detached git worktree in a temporary folder, this checkout's node_modules linked in, npm run build there. */
function buildViteAt(ref, sha) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpab-vite-')); temps.push(dir);
  const wt = path.join(dir, 'wt');
  execFileSync('git', ['worktree', 'add', '--detach', wt, sha], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  worktrees.push(wt);
  const nm = path.join(wt, 'node_modules');
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(ROOT, 'node_modules'), nm, 'junction'); // a junction on Windows, a plain link elsewhere
  npmBuild(wt);
  console.log('baseline: ' + ref + ' (' + sha + '), no scripts/build-legacy.sh, built with Vite in a temporary worktree');
  return path.join(wt, 'dist');
}
function npmBuild(cwd) {
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
}
/** The baseline the repository asks for: the word in scripts/fp-ab.baseline, "main" or a commit id. */
function baselineFromFile() {
  if (!fs.existsSync(BASELINE_FILE)) return 'main';
  const w = fs.readFileSync(BASELINE_FILE, 'utf8').trim();
  if (w !== 'main' && !/^[0-9a-f]{7,40}$/.test(w)) throw new Error('scripts/fp-ab.baseline must hold "main" or a commit id, found "' + w + '"');
  return w;
}
/** The files of a build copied into a new temporary folder: a build folder, or a single .html file (copied as index.html). The page is served from there. */
function copyBuild(input) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpab-serve-')); temps.push(dir);
  if (fs.statSync(input).isDirectory()) fs.cpSync(input, dir, { recursive: true });
  else fs.copyFileSync(input, path.join(dir, 'index.html'));
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(input + ' has no index.html');
  return dir;
}
function listText(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listText(f)); else if (/\.(html|js|mjs)$/i.test(e.name)) out.push(f);
  }
  return out;
}
/** A served copy of a built editor: the </head> style always; the test hook is looked for in every .html and .js file of the build, and injected at the anchor only when no file has it. */
function patched(input, label) {
  const dir = copyBuild(input);
  const files = listText(dir);
  const withHook = files.filter((f) => fs.readFileSync(f, 'utf8').includes(HOOK_NAME));
  const builtIn = withHook.length > 0;
  if (!builtIn) {
    const withAnchor = files.filter((f) => fs.readFileSync(f, 'utf8').includes(HOOK_AT));
    const count = withAnchor.reduce((n, f) => n + fs.readFileSync(f, 'utf8').split(HOOK_AT).length - 1, 0);
    if (count !== 1) throw new Error(label + ' (' + input + ') has neither the built-in test hook "' + HOOK_NAME + '" in any of its ' + files.length + ' .html/.js files nor the anchor "' + HOOK_AT + '" exactly once (found ' + count + '), so fp-ab cannot pin its frames');
    const t = fs.readFileSync(withAnchor[0], 'utf8').replace(HOOK_AT, 'return { __abPrep: () => { fade = 0; }, __abRows: (rows) => { if (typeof RES !== "undefined" && RES.indexOf(rows) >= 0) { resIdx = RES.indexOf(rows); setResolution(); return true; } return false; }, enter, exit,');
    fs.writeFileSync(withAnchor[0], t);
  }
  console.log(label + ' test hook: ' + (builtIn ? 'built in (' + path.relative(dir, withHook[0]).replace(/\\/g, '/') + ')' : 'injected at the anchor') + '; build files: ' + files.map((f) => path.relative(dir, f).replace(/\\/g, '/')).join(', '));
  // A status-bar message adds 2 px of padding for about four seconds, which shrinks the view and changes its width at some row counts.
  // Whether a message is showing when a frame is pinned depends on timing, so the padding is removed in both copies.
  const index = path.join(dir, 'index.html');
  let h = fs.readFileSync(index, 'utf8');
  if (!h.includes('</head>')) throw new Error('no </head> in ' + input);
  h = h.replace('</head>', '<style>#stTool.flash { padding-top: 0 !important; padding-bottom: 0 !important; } #fpWrap { position: fixed !important; inset: auto !important; left: 0 !important; top: 0 !important; width: 1100px !important; height: 780px !important; }</style></head>');
  fs.writeFileSync(index, h);
  return dir;
}
async function shoot(input, label) {
  const dir = patched(input, label); // before the browser starts, so a refusal leaves no browser running
  const server = await require('../e2e/serve.cjs').start({ root: dir });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox'] });
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(server.url); await page.waitForTimeout(500);
    const hookAtRun = await page.evaluate(() => !!(window.Gridwalk && window.Gridwalk.Raycaster && typeof window.Gridwalk.Raycaster.__abPrep === 'function'));
    if (!hookAtRun) throw new Error(label + ': window.Gridwalk.Raycaster.__abPrep is not a function at run time, so fp-ab cannot pin its frames');
    console.log(label + ' test hook at run time: __abPrep is a function');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); // close the start-up picker; each sample is loaded below
    const ids = await page.evaluate(() => Gridwalk.Generators.SAMPLES.map((s) => s.id));
    const res = {};
    for (const id of ids) {
      await page.evaluate((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.waitForTimeout(150);
      await page.keyboard.press('Tab'); await page.waitForTimeout(800); // let the entry fade finish
      for (const rows of ROWS) {
        res[id + '@' + rows] = await page.evaluate(([rows, detail]) => {
          const R = Gridwalk.Raycaster;
          R.setReduceMotion(true);
          const pin = (n) => (R.setDetail ? (R.setDetail(detail, { adapt: false, rows: n }), true) : R.__abRows(n));
          const hash = () => {
            R.__abPrep(); R.renderOnce();
            const cv = document.getElementById('fp'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;
            return cv.width + 'x' + cv.height + ':' + h.toString(16);
          };
          if (!pin(rows)) return null;
          const start = R.debug(), out = [];
          for (const a of [0, 2.1, 4.2]) { R.poke({ x: start.x, y: start.y, a: start.a + a, pitch: 0, vx: 0, vy: 0 }); out.push(hash()); }
          // Tilted view carried across a step change: look up at another row count, step to this one, draw without touching the pitch.
          // This catches a change to what a step does to the pitch, which the level views above cannot see.
          if (!pin(rows === 380 ? 300 : 380)) return null;
          R.poke({ x: start.x, y: start.y, a: start.a, pitch: 30, vx: 0, vy: 0 });
          if (!pin(rows)) return null;
          out.push('tilt ' + hash());
          R.poke({ x: start.x, y: start.y, a: start.a, pitch: 0 });
          return out;
        }, [rows, DETAIL]);
      }
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    }
    return { res, errs };
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
(async () => {
  const args = process.argv.slice(2);
  let a, b;
  const di = args.indexOf('--detail');
  if (di >= 0) { // --detail high | normal, removed from the arguments before the rest are read
    if (args[di + 1] === undefined) throw new Error('--detail needs a value: normal or high');
    if (!['normal', 'high'].includes(args[di + 1])) throw new Error('--detail takes normal or high');
    DETAIL = args[di + 1]; args.splice(di, 2);
  }
  if (DETAIL === 'high') ROWS = ROWS_HIGH;
  console.log('detail pinned: ' + DETAIL + ' (rows ' + ROWS.join(', ') + ')');
  const ci = args.indexOf('--candidate');
  if (ci >= 0 && !args[ci + 1]) throw new Error('--candidate needs a value: a built .html file or a build folder such as dist');
  if (ci >= 0) {
    const ref = args[0] === '--ref' && args[1] ? args[1] : baselineFromFile();
    console.log('baseline named by ' + (args[0] === '--ref' ? '--ref' : 'scripts/fp-ab.baseline') + ': ' + ref);
    a = buildAt(ref);
    b = path.resolve(args[ci + 1]);
    console.log('candidate: ' + b);
  } else if (args.length === 2 && !args[0].startsWith('--')) [a, b] = args;
  else {
    const ref = args[0] === '--ref' && args[1] ? args[1] : baselineFromFile();
    if (args[0] !== '--ref') console.log('baseline named by scripts/fp-ab.baseline: ' + ref);
    a = buildAt(ref);
    npmBuild(ROOT); // fresh every run, so a stale dist/ cannot pass
    b = path.join(ROOT, 'dist');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'legacy', 'src', 'index.html', 'vite.config.ts', 'scripts'], { cwd: ROOT }).toString().trim() ? ' plus uncommitted changes' : '';
    console.log('candidate: this checkout at ' + head + dirty + ', built with Vite into dist/');
  }
  const A = await shoot(a, 'baseline'), B = await shoot(b, 'candidate');
  let same = 0, diff = 0;
  for (const k of Object.keys(A.res)) {
    const x = JSON.stringify(A.res[k]), y = JSON.stringify(B.res[k]);
    if (x === y && A.res[k]) same++; else { diff++; console.log('DIFF ' + k + '\n  base ' + x + '\n  cand ' + y); }
  }
  if (A.errs.length || B.errs.length) console.log('page errors', A.errs, B.errs);
  console.log(`fp-ab: ${same} identical, ${diff} different (${Object.keys(A.res).length} map x row combinations, 4 frames each)`);
  const MIN_COMBOS = 60; // 15 sample maps x 4 row counts: fewer means maps or rows went missing and the comparison proves less than it claims
  const compared = same + diff;
  if (compared < MIN_COMBOS) console.log('fp-ab: only ' + compared + ' map x row combinations were compared; at least ' + MIN_COMBOS + ' are required');
  process.exitCode = diff || A.errs.length || B.errs.length || compared < MIN_COMBOS ? 1 : 0;
})().catch((e) => { console.error('FAILED', e.message || e); process.exitCode = 1; }).finally(() => {
  for (const w of worktrees) {
    try { fs.rmSync(path.join(w, 'node_modules'), { force: true }); } catch (e) { /* the link only: rmSync without recursive never follows it */ }
    try { execFileSync('git', ['worktree', 'remove', '--force', w], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* removed with its temporary folder below */ }
  }
  try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* nothing to prune */ }
  for (const t of temps) try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) { /* temp files only */ }
});
