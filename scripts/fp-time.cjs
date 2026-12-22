// Frame-time check: does first person at Normal detail take about as long to draw a frame as a baseline build? (R1.9 X7: render() moved to its own module.)
// Not part of npm run check: timing depends on the machine, so it is a measurement to read, not a gate that can fail a pull request on a busy day.
//
// Usage, from the repository root:
//   node scripts/fp-time.cjs                 build origin/main (a detached git worktree, Vite) and this checkout (npm run build, fresh), time both
//   node scripts/fp-time.cjs --ref <git ref>  the same, with another branch, tag or commit as the baseline
//   node scripts/fp-time.cjs --runs <n> --frames <n> --warmup <n>   the defaults are 5, 300 and 30
//
// What it does. It opens each build in Playwright's own Chromium with --disable-gpu (so the canvas is drawn on the CPU), over e2e/serve.cjs, pins
// Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }) with reduce motion on, waits for debug().fade to reach 0, calls renderOnce() 30 times
// as a warm-up, then times 300 calls. It does that on three sample maps (the first, the middle and the last of Gridwalk.Generators.SAMPLES). It makes 5 runs
// of each build, interleaved (baseline, candidate, baseline, candidate, ...), so a change in the machine's load hits both builds alike, and each run opens a
// fresh page. It prints the median milliseconds per frame for each map and build, and the ratio candidate / baseline for each map.
// The agreed reading (R1.9 X7): every ratio at most 1.05 is a pass, and none may be above 1.10. A ratio between 1.05 and 1.10: run it once more and report both runs.
// Exit code: 0 when every ratio is at most 1.05, 2 when the worst ratio is above 1.05 but at most 1.10, 1 when one is above 1.10 or something failed.
//
// What it does not show. Frames at other detail levels, walking, door animation, a GPU, or other browsers. Noise on one machine is about 5 percent per ratio.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const temps = [], worktrees = [];

function git(...a) { return execFileSync('git', a, { cwd: ROOT, maxBuffer: 64 << 20 }).toString().trim(); }
function npmBuild(cwd) { execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' }); }
/** Builds a commit with Vite in a detached git worktree in a temporary folder, this checkout's node_modules linked in. Returns its dist/. */
function buildAt(ref) {
  const sha = git('rev-parse', '--verify', ref + '^{commit}');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fptime-base-')); temps.push(dir);
  const wt = path.join(dir, 'wt');
  execFileSync('git', ['worktree', 'add', '--detach', wt, sha], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  worktrees.push(wt);
  const nm = path.join(wt, 'node_modules');
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(ROOT, 'node_modules'), nm, 'junction');
  npmBuild(wt);
  console.log('baseline: ' + ref + ' (' + sha + ')');
  return path.join(wt, 'dist');
}
/** A served copy of a build, with the view pinned to 1100 x 780 px at the window's top left (the same pin fp-ab uses), so both builds draw the same number of columns. */
function copyBuild(input) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fptime-serve-')); temps.push(dir);
  fs.cpSync(input, dir, { recursive: true });
  const index = path.join(dir, 'index.html');
  const h = fs.readFileSync(index, 'utf8');
  if (!h.includes('</head>')) throw new Error('no </head> in ' + input);
  fs.writeFileSync(index, h.replace('</head>', '<style>#stTool.flash { padding-top: 0 !important; padding-bottom: 0 !important; } #fpWrap { position: fixed !important; inset: auto !important; left: 0 !important; top: 0 !important; width: 1100px !important; height: 780px !important; }</style></head>'));
  return dir;
}
const median = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

(async () => {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt; };
  const ref = opt('--ref', 'origin/main'), RUNS = +opt('--runs', 5), FRAMES = +opt('--frames', 300), WARMUP = +opt('--warmup', 30);
  const baseDist = buildAt(ref);
  npmBuild(ROOT); // fresh every run, so a stale dist/ cannot be timed
  console.log('candidate: this checkout at ' + git('rev-parse', 'HEAD') + ' (dist/, built with Vite)');
  const builds = [{ name: 'baseline', dir: copyBuild(baseDist), port: 4795 }, { name: 'candidate', dir: copyBuild(path.join(ROOT, 'dist')), port: 4796 }];
  const serve = require('../e2e/serve.cjs');
  const servers = [];
  let browser;
  try {
    for (const b of builds) { process.env.FFS_E2E_PORT = String(b.port); servers.push(await serve.start({ root: b.dir })); }
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox', '--disable-gpu'] });
    const times = { baseline: {}, candidate: {} }; // build -> map id -> [ms per frame, one per run]
    let mapIds = null;
    for (let run = 1; run <= RUNS; run++) {
      for (let k = 0; k < builds.length; k++) {
        const b = builds[k];
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage();
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        try {
          await page.goto(servers[k].url); await page.waitForTimeout(500);
          await page.keyboard.press('Escape'); await page.waitForTimeout(200);
          const ids = await page.evaluate(() => Gridwalk.Generators.SAMPLES.map((s) => s.id));
          if (!mapIds) { mapIds = [ids[0], ids[ids.length >> 1], ids[ids.length - 1]]; console.log('maps: ' + mapIds.join(', ') + '; ' + RUNS + ' runs per build, ' + WARMUP + ' warm-up and ' + FRAMES + ' timed frames per map'); }
          for (const id of mapIds) {
            await page.evaluate((i) => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(i)), id); await page.waitForTimeout(150);
            await page.keyboard.press('Tab'); await page.waitForTimeout(300);
            await page.evaluate(() => { const R = Gridwalk.Raycaster; R.setReduceMotion(true); R.setDetail('normal', { adapt: false, rows: 380 }); });
            let fade = 1;
            for (let i = 0; i < 100 && fade !== 0; i++) { fade = await page.evaluate(() => Gridwalk.Raycaster.debug().fade); if (fade !== 0) await page.waitForTimeout(100); }
            if (fade !== 0) throw new Error(b.name + ': the entry fade did not reach 0 on map ' + id);
            const ms = await page.evaluate(([warm, n]) => { const R = Gridwalk.Raycaster; for (let i = 0; i < warm; i++) R.renderOnce(); const t0 = performance.now(); for (let i = 0; i < n; i++) R.renderOnce(); return (performance.now() - t0) / n; }, [WARMUP, FRAMES]);
            ((times[b.name][id] = times[b.name][id] || [])).push(ms);
            await page.keyboard.press('Escape'); await page.waitForTimeout(150);
          }
          if (errs.length) throw new Error(b.name + ' page errors: ' + errs.join('; '));
        } finally { await ctx.close(); }
      }
      console.log('run ' + run + ' of ' + RUNS + ' done');
    }
    let worst = 0;
    console.log('\nmedian ms per frame (Normal, 380 rows, reduce motion, CPU drawing):');
    for (const id of mapIds) {
      const base = median(times.baseline[id]), cand = median(times.candidate[id]), ratio = cand / base;
      worst = Math.max(worst, ratio);
      console.log('  ' + id.padEnd(22) + ' baseline ' + base.toFixed(3) + '  candidate ' + cand.toFixed(3) + '  ratio ' + ratio.toFixed(3) + '   (runs: baseline ' + times.baseline[id].map((x) => x.toFixed(2)).join(' ') + '; candidate ' + times.candidate[id].map((x) => x.toFixed(2)).join(' ') + ')');
    }
    console.log('fp-time: worst ratio ' + worst.toFixed(3) + (worst <= 1.05 ? ' (within 1.05)' : worst <= 1.10 ? ' (above 1.05 but within 1.10: run it once more and report both)' : ' (ABOVE 1.10)'));
    process.exitCode = worst <= 1.05 ? 0 : worst <= 1.10 ? 2 : 1;
  } finally {
    if (browser) await browser.close();
    for (const s of servers) await s.close();
  }
})().catch((e) => { console.error('FAILED', e.message || e); process.exitCode = 1; }).finally(() => {
  for (const w of worktrees) {
    try { fs.rmSync(path.join(w, 'node_modules'), { force: true }); } catch (e) { /* the link only */ }
    try { execFileSync('git', ['worktree', 'remove', '--force', w], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* removed with its temporary folder below */ }
  }
  try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* nothing to prune */ }
  for (const t of temps) try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) { /* temp files only */ }
});
