// Runs the Bird's-eye browser checks, then draws the sixteen reference pictures and compares them with e2e/reference/birdseye/. `npm run e2e:birdseye` runs this file.
// Usage: node e2e/run-birdseye.cjs [--no-build] [--list]
// It builds the editor and Bird's-eye page first (npm run build, into dist/), unless --no-build says the build is already there (the CI job builds in its own step).
// Then, one after the other, and it keeps going after a failure so one run lists every failing step:
//   1. birdseye-smoke.cjs            the page loads, orbits, walks and opens a door; no request leaves the machine
//   2. birdseye-effects.cjs          switches, batching and the draw-call limit, standees, the Parchment ink, the post-processing seam (about 5 minutes locally)
//   3. birdseye-every-object.cjs     the viewer and editor agree on what blocks and how tall things are; one close-up of every catalog object (to e2e/out/birdseye-every-object/)
//   4. editor-birdseye-photo.cjs     the editor bar and the real page together: the hand-over, Photo, Fly, and opening Bird's-eye, seeing the map arrive and seeing the close message return
//   5. scripts/b3d-ab.cjs --draw     draws the sixteen fixed pictures from this checkout's build into e2e/out/birdseye/ (the folder the CI job uploads)
//   6. compare-screenshots.mjs --set birdseye   compares those pictures with e2e/reference/birdseye/ (Linux only; skipped elsewhere unless SCREENSHOTS=compare; a missing reference fails)
// birdseye-photo.cjs is not run: it compares today's page with a saved copy of an older one-file page and loads the deleted vendor/three.min.js, so it cannot run on the Vite page (docs/TESTING.md says what replaced it).
// Browsers: Playwright's own Chromium, the headless shell for steps 1 to 3 and 5, and full Chromium (channel "chromium") for step 4. Never installed Edge.
// FFS_E2E_PORT moves every script off its default port. The scripts run one at a time, so one port is enough.
const { spawnSync } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const noBuild = argv.includes('--no-build'), listOnly = argv.includes('--list');
for (const a of argv) if (a !== '--no-build' && a !== '--list') { console.error('Unknown argument "' + a + '". Use --no-build or --list.'); process.exit(2); }

const SHOTS_DIR = 'e2e/out/birdseye';
const STEPS = [
  { name: 'birdseye-smoke.cjs', args: ['e2e/birdseye-smoke.cjs'] },
  { name: 'birdseye-effects.cjs', args: ['e2e/birdseye-effects.cjs'] },
  { name: 'birdseye-every-object.cjs', args: ['e2e/birdseye-every-object.cjs', 'e2e/out/birdseye-every-object'], before: ['prototypes/spike3d/test/make-every-object.cjs'] },
  { name: 'editor-birdseye-photo.cjs', args: ['e2e/editor-birdseye-photo.cjs'] },
  { name: 'b3d-ab.cjs --draw ' + SHOTS_DIR, args: ['scripts/b3d-ab.cjs', '--draw', SHOTS_DIR] },
  { name: 'compare-screenshots.mjs --set birdseye', args: ['e2e/compare-screenshots.mjs', '--set', 'birdseye'] },
];
if (listOnly) { for (const s of STEPS) console.log(s.name); process.exit(0); }

function run(cmd, args, label) {
  console.log('\n==> ' + [cmd].concat(args).join(' ') + (label ? '  [' + label + ']' : ''));
  return spawnSync(cmd, args, { cwd: ROOT, env: process.env, stdio: 'inherit', shell: cmd === 'npm' }).status === 0;
}
const failed = [];
if (!noBuild && !run('npm', ['run', 'build'], 'build')) {
  console.log('\nFAILED: the build, so nothing was run.');
  process.exit(1);
}
for (const s of STEPS) {
  // A fixture a script reads (the every-object map) is made first; a failing fixture fails the step.
  const ready = (s.before || []).every((f) => run(process.execPath, [f], 'fixture for ' + s.name));
  if (!ready || !run(process.execPath, s.args, s.name)) failed.push(s.name);
}
console.log('\n' + (failed.length ? "FAILED in Bird's-eye checks: " + failed.join(', ') : "All Bird's-eye checks passed."));
process.exit(failed.length ? 1 : 0);
