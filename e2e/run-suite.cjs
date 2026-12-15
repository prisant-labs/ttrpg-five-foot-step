// Runs the whole phase 1 browser suite for one browser, the same way on Windows PowerShell and Linux.
// Usage: node e2e/run-suite.cjs [chromium|firefox|webkit]   (or set E2E_BROWSER)
// Builds the editor first, runs each editor-*.cjs script in turn, and keeps going after a failure so one run lists every failing script.
// The screenshot comparison against e2e/reference/ runs for Chromium only.
const { spawnSync } = require('child_process');
const browser = (process.argv[2] || process.env.E2E_BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'firefox', 'webkit'].includes(browser)) {
  console.error('Unknown browser "' + browser + '". Use chromium, firefox or webkit.');
  process.exit(2);
}
const env = Object.assign({}, process.env, { E2E_BROWSER: browser });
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
  // ---- end lane C
];
function run(cmd, args) {
  console.log('\n==> ' + [cmd].concat(args).join(' ') + '  [' + browser + ']');
  return spawnSync(cmd, args, { env, stdio: 'inherit', shell: cmd === 'npm' }).status === 0;
}
let ok = run('npm', ['run', 'build-legacy']);
const failed = [];
if (ok) {
  for (const s of SCRIPTS) if (!run(process.execPath, ['e2e/' + s])) failed.push(s);
  if (browser === 'chromium') {
    if (!run(process.execPath, ['e2e/compare-screenshots.mjs'])) failed.push('compare-screenshots.mjs');
  } else {
    console.log('\nskipped on ' + browser + ': screenshot comparison with e2e/reference (the references are Chromium on Linux)');
  }
} else failed.push('build-legacy');
console.log('\n' + (failed.length ? 'FAILED on ' + browser + ': ' + failed.join(', ') : 'All phase 1 scripts passed on ' + browser + '.'));
process.exit(failed.length ? 1 : 0);
