// Runs the whole phase 1 browser suite for one browser, the same way on Windows PowerShell and Linux.
// Usage: node e2e/run-suite.cjs [chromium|firefox|webkit] [--shard N/M] [--list]   (or set E2E_BROWSER, E2E_SHARD)
// Builds the editor first, runs each editor-*.cjs script in turn, and keeps going after a failure so one run lists every failing script.
// The screenshot comparison against e2e/reference/ runs for Chromium only, and only when no shard is named.
// --shard N/M runs shard N of M (N from 1): script number i (from 0) belongs to shard (i mod M) + 1, so each script is in exactly one shard.
// A shard does not run the comparison, because it needs every screenshot in one folder: CI gathers the shards' e2e/out and compares once.
// --list prints the scripts that would run, one per line, and exits without building or running anything.
// FFS_E2E_TARGET=legacy|vite (default legacy) picks the build under test: the one-file editor (dist-legacy/gridwalk.html) or the Vite build (dist/).
// The first step builds the target (npm run build-legacy, or npm run build). The Vite target also builds the one-file editor, because the four
// file: checks (FILE_EXCEPTIONS in e2e/browser.cjs) open it from disk until F3 retires them. Both targets run the same scripts.
const { spawnSync } = require('child_process');
const argv = process.argv.slice(2);
const listOnly = argv.includes('--list');
let shardText = process.env.E2E_SHARD || '';
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--list') continue;
  if (argv[i] === '--shard') shardText = argv[++i] || '';
  else if (argv[i].startsWith('--shard=')) shardText = argv[i].slice(8);
  else positional.push(argv[i]);
}
const browser = (positional[0] || process.env.E2E_BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'firefox', 'webkit'].includes(browser)) {
  console.error('Unknown browser "' + browser + '". Use chromium, firefox or webkit.');
  process.exit(2);
}
let shard = null;
if (shardText) {
  const m = /^(\d+)\/(\d+)$/.exec(shardText);
  if (!m || +m[1] < 1 || +m[2] < 1 || +m[1] > +m[2]) {
    console.error('Bad shard "' + shardText + '". Use N/M with 1 <= N <= M, for example 1/2.');
    process.exit(2);
  }
  shard = { index: +m[1], count: +m[2] };
}
const target = require('./serve.cjs').target(); // throws on a value other than legacy or vite
const env = Object.assign({}, process.env, { E2E_BROWSER: browser, FFS_E2E_TARGET: target });
// The one list of browser scripts. `npm run e2e` runs this file too (for Chromium), so CI and a local run use the same list.
// Add a new script on its own line, above your lane's end marker below, so pull requests built in parallel lanes never add at the same place.
// With no lane, add it above `// ---- end lane C`. The order up to editor-creatures.cjs is the one `npm run e2e` used before this file ran it.
const SCRIPTS = [
  'editor-regression.cjs',
  'editor-painted-doors.cjs',
  'editor-door-types.cjs',
  'editor-fp-motion.cjs',
  'editor-prebuilts-firstperson.cjs',
  'editor-fp-modes.cjs',
  'editor-contact-sheets.cjs',
  'editor-fp-detail.cjs',
  'editor-measure.cjs',
  'editor-erase.cjs',
  'editor-hover-card.cjs',
  'editor-menu.cjs',
  'editor-kit-cache.cjs',
  'editor-repaint-seam.cjs',
  'editor-creatures.cjs',
  // ---- lane A (creatures, #37): add above the end marker
  'editor-standees.cjs',
  // ---- end lane A
  // ---- lane B (Bird's-eye, #46 objects for existing settings): add above the end marker
  'editor-pack-sewers.cjs',
  'editor-birdseye-photo.cjs',
  // ---- end lane B
  // ---- lane C (tooling, #82, the rotate badge, #96 nine new settings): add above the end marker
  'editor-library-rows.cjs',
  'editor-rotate-badge.cjs',
  'editor-print-look.cjs',
  'editor-settings-new.cjs',
  'editor-mat-sheet.cjs',
  'editor-seams.cjs',
  'editor-file-guard.cjs',
  'editor-fingerprints.cjs',
  // ---- end lane C
];
const toRun = shard ? SCRIPTS.filter((_, i) => i % shard.count === shard.index - 1) : SCRIPTS;
if (listOnly) {
  for (const s of toRun) console.log(s);
  process.exit(0);
}
function run(cmd, args) {
  console.log('\n==> ' + [cmd].concat(args).join(' ') + '  [' + browser + ', target ' + target + (shard ? ', shard ' + shard.index + '/' + shard.count : '') + ']');
  return spawnSync(cmd, args, { env, stdio: 'inherit', shell: cmd === 'npm' }).status === 0;
}
// The first step builds the target. The Vite target needs the one-file editor too (the file: checks), so that is built second.
const steps = target === 'vite' ? ['build', 'build-legacy'] : ['build-legacy'];
let ok = true;
const failed = [];
for (const step of steps) if (ok && !run('npm', ['run', step])) { ok = false; failed.push(step); }
if (ok) {
  for (const s of toRun) if (!run(process.execPath, ['e2e/' + s])) failed.push(s);
  if (shard) {
    console.log('\nskipped on shard ' + shard.index + '/' + shard.count + ': screenshot comparison (CI gathers every shard\'s screenshots and compares once)');
  } else if (browser === 'chromium') {
    if (!run(process.execPath, ['e2e/compare-screenshots.mjs'])) failed.push('compare-screenshots.mjs');
  } else {
    console.log('\nskipped on ' + browser + ': screenshot comparison with e2e/reference (the references are Chromium on Linux)');
  }
}
const label = browser + (shard ? ' shard ' + shard.index + '/' + shard.count : '') + (target === 'vite' ? ' (vite build)' : ''); // the default target keeps the text it always had
console.log('\n' + (failed.length ? 'FAILED on ' + label + ': ' + failed.join(', ') : 'All phase 1 scripts passed on ' + label + '.'));
process.exit(failed.length ? 1 : 0);
