// Proof P7 (dependency rules). Check only: nothing here fixes or rewrites a file.
//   npm run check:deps                              checks src/
//   node scripts/check-deps.mjs [--cwd <dir>] [<dir> ...]
//
// dependency-cruiser reads the import graph and applies config/dependency-cruiser.cjs: core-not-to-editor (src/core/ must not import
// src/editor/), no-circular (any import cycle fails, except the four cycles among src/editor/editor.js, raycaster.js, ui.js and io.js that stage R1.5 ruled in;
// the config lists them as EDITOR_CYCLES, and no-circular-<module> fails any other import that closes a cycle), not-to-unresolvable, and js-not-to-ts
// (reports only, see the config).
// Second, oxlint reads config/oxlintrc.platform.json (stage R1.7 L4, the platform guard): a file under src/ but outside src/platform/ must not
// call localStorage, sessionStorage, navigator.clipboard, window.open, a download link (.download), location.hash, history.replaceState or pushState,
// FileReader or navigator.onLine, also through self, globalThis and (for location) document. Text scans add what the rule form cannot see:
// addEventListener("hashchange" | "online" | "offline") and setAttribute("download"). Those calls live in src/platform/ and are reached through
// `platform` (src/platform/index.ts). The one fix for a hit is the interface member the message names. The guard allows no exemption outside
// src/platform/: an oxlint-disable or eslint-disable comment that names a guard rule, or no rule, fails too. What it cannot see is listed in docs/ARCHITECTURE.md.
// Third, oxlint reads config/oxlintrc.worker.json (stage R1.9 X7): src/editor/fp-render.ts and fp-shared.ts must not use document, window, localStorage,
// sessionStorage, requestAnimationFrame, cancelAnimationFrame, Image, HTMLElement, HTMLCanvasElement, alert, devicePixelRatio, getComputedStyle, matchMedia, innerWidth, innerHeight or screen, bare or through globalThis, self, window and frames, because first person is to run in a Web Worker. The dependency-cruiser
// rule fp-render-worker-safe holds their imports to src/core/, each other and render2d.ts.
// Fourth, oxlint reads config/oxlintrc.town.json: no file of src/town/core/ may use a page global (document, window, navigator, Image and the rest,
// and self, globalThis, top, parent and frames that lead to them), the network, the clock, crypto, a timer or Math.random.
// The dependency-cruiser rule town-core-is-headless lets it import its own folder only.
// Any violation, from any of them, fails the check (exit 1). --cwd runs it in another folder, which is how
// the tests point it at fixtures with their own src/core/ and src/editor/.
// A check that did not run is exit 2. That includes a dependency-cruiser that read nothing: it can end with status 0 after reading 0 modules (on a busy
// computer it once could not load TypeScript, and the check passed). So the count in its summary line is read, and a summary that cannot be found fails too.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const DEPCRUISE = path.join(repo, "node_modules", "dependency-cruiser", "bin", "dependency-cruiser.mjs");
const CONFIG = path.join(repo, "config", "dependency-cruiser.cjs");
const OXLINT = path.join(repo, "node_modules", "oxlint", "bin", "oxlint");
const PLATFORM_CONFIG = path.join(repo, "config", "oxlintrc.platform.json");
const WORKER_CONFIG = path.join(repo, "config", "oxlintrc.worker.json");
const WORKER_FILES = ["src/editor/fp-render.ts", "src/editor/fp-shared.ts"]; // stage R1.9 X7: these two must run in a Web Worker
const TOWN_CONFIG = path.join(repo, "config", "oxlintrc.town.json");
const TOWN_HEADLESS = ["src/town/core/", "src/town/generate/", "src/town/interiors/"]; // the town editor's data and geometry, the town generator and the battle maps of buildings: no page, no network, no clock, no Math.random
const MODULE_FILE = /\.(js|mjs|cjs|ts|mts|cts|tsx)$/;
const PLATFORM_DIR = "src/platform"; // exempt: the adapters are where the browser calls live

/** Every module file under a path (a file or a folder), as absolute paths, without the files of src/platform/ unless withPlatform is set. */
function expand(abs, withPlatform = false) {
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return MODULE_FILE.test(abs) ? [abs] : [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(abs, e.name);
    const rel = path.relative(cwd, p).split(path.sep).join("/");
    if (!withPlatform && (rel === PLATFORM_DIR || rel.startsWith(PLATFORM_DIR + "/"))) return [];
    return e.isDirectory() ? (e.name === "node_modules" ? [] : expand(p, withPlatform)) : MODULE_FILE.test(e.name) ? [p] : [];
  });
}

const argv = process.argv.slice(2);
let cwd = process.cwd();
const targets = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--cwd") cwd = path.resolve(argv[++i]);
  else if (argv[i].startsWith("--")) { console.error("check:deps: unknown option " + argv[i]); process.exit(2); }
  else targets.push(argv[i]);
}
const dirs = targets.length ? targets : ["src"];
if (!dirs.some((d) => fs.existsSync(path.resolve(cwd, d)))) { console.error("check:deps: nothing to check, none of " + dirs.join(", ") + " exists in " + cwd); process.exit(2); }

const args = [DEPCRUISE, "--config", CONFIG, "--output-type", "err"];
if (fs.existsSync(path.join(cwd, "tsconfig.json"))) args.push("--ts-config", "tsconfig.json");
const run = spawnSync(process.execPath, [...args, "--", ...dirs], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(run.stdout || "");
process.stderr.write(run.stderr || "");
if (run.error || run.status === null) { console.error("check:deps: dependency-cruiser did not run: " + (run.error && run.error.message)); process.exit(2); }
// The last match is the summary line: "(N modules, M dependencies cruised)" with no violation, "N modules, M dependencies cruised." with some.
const summary = [...(run.stdout || "").matchAll(/(\d+) modules, \d+ dependencies cruised/g)].pop();
const didNotRun = (why) => { console.error("check:deps: dependency-cruiser " + why); process.exit(2); };
if (!summary) didNotRun(run.status ? "failed, see its message above. Nothing was checked." : "did not say how many modules it read. The wording of its summary line may have changed. Nothing was checked.");
if (summary[1] === "0" && dirs.some((d) => expand(path.resolve(cwd, d), true).length)) didNotRun("read 0 modules, although " + dirs.join(", ") + " holds module files. Nothing was checked: run it again.");

// The platform guard. Runs after dependency-cruiser and does not depend on its result, so one run shows every kind of violation.
const files = [...new Set(dirs.flatMap((d) => expand(path.resolve(cwd, d))))].sort();
let guardFailed = false;
const rel = (p) => path.relative(cwd, p).split(path.sep).join("/");
// Text scans: what the oxlint rule form cannot express. Comments are scanned too, on purpose: a disable comment is a comment.
const SCANS = [
  [/addEventListener\s*\(\s*(["'`])(hashchange|online|offline|fullscreenchange)\1/g, (m) => 'addEventListener("' + m[2] + '"): use platform.startupLink.onArrive(), platform.app.onOnlineChange() or platform.fullScreen.onChange()'],
  [/setAttribute\s*\(\s*(["'`])download\1/g, () => 'setAttribute("download"): use platform.files.save() (a download link is the web adapter\'s job)'],
];
const DISABLE = /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b([^\n]*)/g;
const scanHits = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const lineOf = (i) => text.slice(0, i).split("\n").length;
  for (const m of text.matchAll(DISABLE)) {
    const named = m[1].replace(/\*\/.*$/, "").split(/\s--\s|\s--$/)[0].trim();
    if (named === "" || /no-restricted-(globals|properties)/.test(named))
      scanHits.push(rel(file) + ":" + lineOf(m.index) + ": disable comment: the guard allows no exemption outside src/platform/ (" + m[0].trim() + ")");
  }
  for (const [re, say] of SCANS) for (const m of text.matchAll(re)) scanHits.push(rel(file) + ":" + lineOf(m.index) + ": " + say(m));
}
if (scanHits.length) {
  guardFailed = true;
  console.log("error platform-guard: a browser call or exemption outside src/platform/ (docs/ARCHITECTURE.md, \"The platform layer\"):");
  for (const l of scanHits) console.log("  " + l);
}
if (files.length) {
  const lint = spawnSync(process.execPath, [OXLINT, "-c", PLATFORM_CONFIG, "--no-ignore", "-f", "unix", ...files], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (lint.status !== 0 && lint.status !== 1) { console.error("check:deps: oxlint did not run (exit " + lint.status + ")\n" + (lint.stderr || lint.error || "")); process.exit(2); }
  if (lint.status === 1) {
    guardFailed = true;
    const lines = (lint.stdout || "").split("\n").filter((l) => /\[(Error|Warning)\//.test(l)).map((l) => rel(l) || l);
    const guard = lines.filter((l) => /no-restricted-(globals|properties)/.test(l));
    const other = lines.filter((l) => !guard.includes(l));
    if (guard.length) {
      console.log("error platform-guard: a browser call outside src/platform/ (docs/ARCHITECTURE.md, \"The platform layer\"):");
      for (const l of guard) console.log("  " + l);
      console.log("  Use the `platform` object from src/platform/index.ts: prefs, autosave, files, birdseye, clipboard, share, startupLink, links, fullScreen, app.");
    }
    if (other.length || !guard.length) {
      console.log("error oxlint: oxlint reported a problem that is not a platform-guard rule (a parse error, for example):");
      for (const l of other.length ? other : [(lint.stdout || "").trim()]) console.log("  " + l);
    }
  }
}
// The worker guard (stage R1.9 X7). fp-render.ts and fp-shared.ts may not use the globals a Web Worker lacks (config/oxlintrc.worker.json); the import side is the
// dependency-cruiser rule fp-render-worker-safe. Runs only on those two files, when they are among the files checked.
const workerFiles = files.filter((f) => WORKER_FILES.includes(rel(f)));
if (workerFiles.length) {
  const lint = spawnSync(process.execPath, [OXLINT, "-c", WORKER_CONFIG, "--no-ignore", "-f", "unix", ...workerFiles], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (lint.status !== 0 && lint.status !== 1) { console.error("check:deps: oxlint did not run for the worker guard (exit " + lint.status + ")\n" + (lint.stderr || lint.error || "")); process.exit(2); }
  if (lint.status === 1) {
    guardFailed = true;
    const lines = (lint.stdout || "").split("\n").filter((l) => /\[(Error|Warning)\//.test(l)).map((l) => rel(l) || l);
    console.log("error fp-render-worker-safe: a browser global in a file that must run in a Web Worker (docs/ARCHITECTURE.md, \"First person in a worker\"):");
    for (const l of lines.length ? lines : [(lint.stdout || "").trim()]) console.log("  " + l);
  }
}
// The town guard. The town core and the town generator may not use the page, the network, the clock or Math.random (config/oxlintrc.town.json); the import side is the
// dependency-cruiser rules town-core-is-headless and town-generate-is-headless. A disable comment that names the rule, or no rule, already fails in the scan above.
const townFiles = files.filter((f) => TOWN_HEADLESS.some((d) => rel(f).startsWith(d)));
if (townFiles.length) {
  const lint = spawnSync(process.execPath, [OXLINT, "-c", TOWN_CONFIG, "--no-ignore", "-f", "unix", ...townFiles], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (lint.status !== 0 && lint.status !== 1) { console.error("check:deps: oxlint did not run for the town guard (exit " + lint.status + ")\n" + (lint.stderr || lint.error || "")); process.exit(2); }
  if (lint.status === 1) {
    guardFailed = true;
    const lines = (lint.stdout || "").split("\n").filter((l) => /\[(Error|Warning)\//.test(l)).map((l) => rel(l) || l);
    console.log("error town-core-is-headless: a page, network, clock or random global in src/town/core/ or src/town/generate/, which must run without a page:");
    for (const l of lines.length ? lines : [(lint.stdout || "").trim()]) console.log("  " + l);
  }
}
const failed = run.status !== 0 || guardFailed;
console.log(failed ? "check:deps FAILED" : "check:deps passed");
process.exit(failed ? 1 : 0);
