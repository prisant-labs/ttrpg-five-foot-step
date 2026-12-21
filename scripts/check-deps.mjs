// Proof P7 (dependency rules). Check only: nothing here fixes or rewrites a file.
//   npm run check:deps                              checks src/
//   node scripts/check-deps.mjs [--cwd <dir>] [<dir> ...]
//
// dependency-cruiser reads the import graph and applies config/dependency-cruiser.cjs: core-not-to-editor (src/core/ must not import
// src/editor/), no-circular (any import cycle fails, except the four cycles among src/editor/editor.js, raycaster.js, ui.js and io.js that stage R1.5 ruled in;
// the config lists them as EDITOR_CYCLES, and no-circular-<module> fails any other import that closes a cycle), not-to-unresolvable, and js-not-to-ts
// (reports only until T11 of stage R1.6, see the config).
// It exits with the number of error-severity violations, so any violation fails the check. --cwd runs it in another folder, which is how
// the tests point it at fixtures with their own src/core/ and src/editor/.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const DEPCRUISE = path.join(repo, "node_modules", "dependency-cruiser", "bin", "dependency-cruiser.mjs");
const CONFIG = path.join(repo, "config", "dependency-cruiser.cjs");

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
console.log(run.status === 0 ? "check:deps passed" : "check:deps FAILED");
process.exit(run.status === 0 ? 0 : 1);
