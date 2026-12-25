// Runs the Bird's-eye browser checks, then draws the sixteen reference pictures and compares them with e2e/reference/birdseye/. `npm run e2e:birdseye` runs this file.
// Usage: node e2e/run-birdseye.cjs [--no-build] [--list] [--part <name> [--shard k/M]]
// With no --part it runs every step below, in order (what `npm run e2e:birdseye` does on a PC). --part runs one of the three parts the CI job runs side by side, as three jobs
// (.github/workflows/e2e.yml, matrix `part`): smoke-effects (steps 1, 2 and 8), every-object (step 3), pictures (steps 4 to 7, the part that uploads e2e-birdseye). --list names the steps, of one part with --part.
// --shard k/M (only with --part every-object) photographs one share of the every-object slots: slot i belongs to shard (i mod M) + 1, so M runs together photograph every slot once, and the floor check runs in shard 1 only.
// CI runs three, 1/3 to 3/3, as three jobs (e2e.yml), because the one every-object step took 18 minutes 54 seconds. With no --shard every step runs once, whole.
// It builds the editor and Bird's-eye page first (npm run build, into dist/), unless --no-build says the build is already there (the CI job builds in its own step).
// Then, one after the other, and it keeps going after a failure so one run lists every failing step:
//   1. birdseye-smoke.cjs            the page loads, orbits, walks and opens a door; no request leaves the machine
//   2. birdseye-effects.cjs          switches, batching and the draw-call limit, standees, the Parchment ink, the post-processing seam (about 5 minutes locally)
//   3. birdseye-every-object.cjs     the viewer and editor agree on what blocks and how tall things are; one close-up of every catalog object (to e2e/out/birdseye-every-object/)
//   4. editor-birdseye-photo.cjs     the editor bar and the real page together: the hand-over, Photo, Fly, and opening Bird's-eye, seeing the map arrive and seeing the close message return
//   5. scripts/b3d-ab.cjs --draw     draws the sixteen fixed pictures from this checkout's build into e2e/out/birdseye/ (the folder the CI job uploads)
//   6. compare-screenshots.mjs --set birdseye   compares those pictures with e2e/reference/birdseye/ (Linux only; skipped elsewhere unless SCREENSHOTS=compare; a missing reference fails)
//   7. birdseye-view-change.cjs      keys, messages, Reduce motion and the way back while the view opens, loads or closes (#178; about 2 minutes locally). After the pictures, so a stall here cannot cost them
//   8. birdseye-steady.cjs           the overview holds still while you zoom: wall joints, flat layers at far zoom, and no head through the floor above (#179; about 15 seconds locally). It runs in the smoke-effects part
// birdseye-photo.cjs is not run: it compares today's page with a saved copy of an older one-file page and loads the deleted vendor/three.min.js, so it cannot run on the Vite page (docs/TESTING.md says what replaced it).
// Browsers: Playwright's own Chromium, the headless shell for steps 1 to 3 and 5, and full Chromium (channel "chromium") for steps 4 and 7. Never installed Edge.
// FFS_E2E_PORT moves every script off its default port. The scripts run one at a time, so one port is enough.
const { spawnSync } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const noBuild = argv.includes('--no-build'), listOnly = argv.includes('--list');
const USAGE = 'Use --no-build, --list, --part <name> or --part every-object --shard k/M.';
let partName = null, shard = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--part') { partName = argv[i + 1]; i++; if (!partName || partName.startsWith('--')) { console.error('--part needs a name. ' + USAGE); process.exit(2); } }
  else if (argv[i] === '--shard') {
    shard = argv[i + 1]; i++;
    const m = /^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(shard || '');
    if (!m || Number(m[1]) > Number(m[2])) { console.error('--shard needs a value k/M, such as 1/3 (k at most M). ' + USAGE); process.exit(2); }
  }
  else if (argv[i] !== '--no-build' && argv[i] !== '--list') { console.error('Unknown argument "' + argv[i] + '". ' + USAGE); process.exit(2); }
}

const SHOTS_DIR = 'e2e/out/birdseye';
const STEPS = [
  { name: 'birdseye-smoke.cjs', args: ['e2e/birdseye-smoke.cjs'] },
  { name: 'birdseye-effects.cjs', args: ['e2e/birdseye-effects.cjs'] },
  { name: 'birdseye-every-object.cjs', args: ['e2e/birdseye-every-object.cjs', 'e2e/out/birdseye-every-object'], before: ['prototypes/spike3d/test/make-every-object.cjs'] },
  { name: 'editor-birdseye-photo.cjs', args: ['e2e/editor-birdseye-photo.cjs'] },
  { name: 'b3d-ab.cjs --draw ' + SHOTS_DIR, args: ['scripts/b3d-ab.cjs', '--draw', SHOTS_DIR] },
  { name: 'compare-screenshots.mjs --set birdseye', args: ['e2e/compare-screenshots.mjs', '--set', 'birdseye'] },
  { name: 'birdseye-view-change.cjs', args: ['e2e/birdseye-view-change.cjs'] },
  { name: 'birdseye-steady.cjs', args: ['e2e/birdseye-steady.cjs'] },
];
// The parts of the CI job (e2e.yml, matrix `part`): each is a list of step names above. Together they are every step, once and in order.
const PARTS = {
  'smoke-effects': [STEPS[0].name, STEPS[1].name, STEPS[7].name],
  'every-object': [STEPS[2].name],
  'pictures': [STEPS[3].name, STEPS[4].name, STEPS[5].name, STEPS[6].name],
};
if (partName && !PARTS[partName]) { console.error('Unknown part "' + partName + '". The parts are: ' + Object.keys(PARTS).join(', ') + '.'); process.exit(2); }
if (shard && partName !== 'every-object') { console.error('--shard goes only with --part every-object. ' + USAGE); process.exit(2); }
const chosen = partName ? STEPS.filter((s) => PARTS[partName].includes(s.name)) : STEPS;
if (listOnly) { for (const s of chosen) console.log(s.name); process.exit(0); }

function run(cmd, args, label) {
  console.log('\n==> ' + [cmd].concat(args).join(' ') + (label ? '  [' + label + ']' : ''));
  const started = Date.now();
  const ok = spawnSync(cmd, args, { cwd: ROOT, env: process.env, stdio: 'inherit', shell: cmd === 'npm' }).status === 0;
  const secs = Math.round((Date.now() - started) / 1000); // the length of each step, so the next timeout is set from the log and not from a guess
  console.log('<== ' + (ok ? 'ok' : 'FAILED') + ' after ' + Math.floor(secs / 60) + 'm' + String(secs % 60).padStart(2, '0') + 's' + (label ? '  [' + label + ']' : ''));
  return ok;
}
const failed = [];
if (!noBuild && !run('npm', ['run', 'build'], 'build')) {
  console.log('\nFAILED: the build, so nothing was run.');
  process.exit(1);
}
for (const s of chosen) {
  // A fixture a script reads (the every-object map) is made first; a failing fixture fails the step.
  const ready = (s.before || []).every((f) => run(process.execPath, [f], 'fixture for ' + s.name));
  const args = shard && s.args[0] === 'e2e/birdseye-every-object.cjs' ? s.args.concat(['--shard', shard]) : s.args;
  const stepLabel = shard && s.args[0] === 'e2e/birdseye-every-object.cjs' ? s.name + ' ' + shard : s.name;
  if (!ready || !run(process.execPath, args, stepLabel)) failed.push(stepLabel);
}
// compare-screenshots.mjs skips on Windows and macOS unless SCREENSHOTS says otherwise (and refuses to skip when CI is set), so a pass there compared nothing: say so.
const compareRan = chosen.some((s) => s.args[0] === 'e2e/compare-screenshots.mjs');
const compareSkipped = compareRan && (process.env.SCREENSHOTS || (process.platform === 'linux' ? 'compare' : 'skip')) === 'skip';
const label = partName ? "Bird's-eye part " + partName + (shard ? ' ' + shard : '') : "Bird's-eye checks";
if (failed.length) console.log('\nFAILED in ' + label + ': ' + failed.join(', '));
else if (compareSkipped) console.log('\nThe ' + label + " passed, but the pictures were not compared with the references: the comparison is skipped on " + process.platform + ' (set SCREENSHOTS=compare to compare; the CI job always does).');
else console.log('\n' + (partName ? "All checks of Bird's-eye part " + partName + ' passed.' : "All Bird's-eye checks passed."));
process.exit(failed.length ? 1 : 0);
