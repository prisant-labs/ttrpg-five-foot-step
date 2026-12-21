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
// FileReader or navigator.onLine. Those calls live in src/platform/ and are reached through `platform` (src/platform/index.ts). The one fix for a hit
// is the interface member the message names; an allowed use that the rules still catch gets one inline `oxlint-disable-next-line` comment with the reason.
// Any violation, from either tool, fails the check (exit 1). --cwd runs it in another folder, which is how
// the tests point it at fixtures with their own src/core/ and src/editor/.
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
const MODULE_FILE = /\.(js|mjs|cjs|ts|mts|cts|tsx)$/;
const PLATFORM_DIR = "src/platform"; // exempt: the adapters are where the browser calls live

/** Every module file under a path (a file or a folder), as absolute paths, without the files of src/platform/. */
function expand(abs) {
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return MODULE_FILE.test(abs) ? [abs] : [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(abs, e.name);
    const rel = path.relative(cwd, p).split(path.sep).join("/");
    if (rel === PLATFORM_DIR || rel.startsWith(PLATFORM_DIR + "/")) return [];
    return e.isDirectory() ? (e.name === "node_modules" ? [] : expand(p)) : MODULE_FILE.test(e.name) ? [p] : [];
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

// The platform guard. Runs after dependency-cruiser and does not depend on its result, so one run shows every kind of violation.
const files = [...new Set(dirs.flatMap((d) => expand(path.resolve(cwd, d))))].sort();
let guardFailed = false;
if (files.length) {
  const lint = spawnSync(process.execPath, [OXLINT, "-c", PLATFORM_CONFIG, "--no-ignore", "-f", "unix", ...files], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (lint.status !== 0 && lint.status !== 1) { console.error("check:deps: oxlint did not run (exit " + lint.status + ")\n" + (lint.stderr || lint.error || "")); process.exit(2); }
  if (lint.status === 1) {
    guardFailed = true;
    const lines = (lint.stdout || "").split("\n").filter((l) => /\[(Error|Warning)\//.test(l)).map((l) => path.relative(cwd, l).split(path.sep).join("/") || l);
    console.log("error platform-guard: a browser call outside src/platform/ (docs/ARCHITECTURE.md, \"The platform layer\"):");
    for (const l of lines) console.log("  " + l);
    console.log("  Use the `platform` object from src/platform/index.ts: prefs, autosave, files, birdseye, clipboard, share, startupLink, links, app.");
  }
}
const failed = run.status !== 0 || guardFailed;
console.log(failed ? "check:deps FAILED" : "check:deps passed");
process.exit(failed ? 1 : 0);
