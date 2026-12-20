// Proof M2 (import completeness). Check only: nothing here fixes or rewrites a file.
//   npm run check:imports                            lints src/core/ and src/editor/ (whichever exist)
//   node scripts/check-imports.mjs [--root <dir>] [<dir or file> ...]
//
// Pass: every name a module uses is declared in it, imported into it, a JavaScript built-in, or on the browser-globals list in config/oxlintrc.json.
// oxlint does the work, through its no-undef rule with `env: { builtin: true }` (JavaScript built-ins only) and an explicit `globals` list.
// The rule that matters: a name owned by any section is never on that list. History is both a section (src/core/history.js) and a browser
// class, so a module that forgot `import { History }` would pass if the list held it and then call the browser's History at run time.
// tests/proof-tool-imports.test.ts computes the section-owned names from src/core/ and src/editor/ (and legacy/ while a section is left there) and fails if the list holds one.
//
// What it skips: src/core/gridwalk-core.js (the hand-written re-export file that T11 deletes; it declares nothing and re-exports the four modules) and the hand-written type file src/core/gridwalk-core.d.ts. Both go away in T11 (types complete).
// What it cannot see: a name reached through a string, such as window["Editor"].
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const OXLINT = path.join(repo, "node_modules", "oxlint", "bin", "oxlint");
const CONFIG = path.join(repo, "config", "oxlintrc.json");
const DEFAULT_DIRS = ["src/core", "src/editor"];
const SKIPPED = new Set(["src/core/gridwalk-core.js", "src/core/gridwalk-core.d.ts"]); // exact paths relative to the root; the same name in another folder is linted
const MODULE_FILE = /\.(js|mjs|cjs|ts|mts|cts|tsx)$/;

const argv = process.argv.slice(2);
let root = process.cwd();
const targets = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--root") root = path.resolve(argv[++i]);
  else if (argv[i].startsWith("--")) { console.error("check:imports: unknown option " + argv[i]); process.exit(2); }
  else targets.push(argv[i]);
}

function expand(target) {
  const abs = path.resolve(root, target);
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [abs];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return expand(path.join(target, e.name));
    const rel = path.relative(root, path.join(abs, e.name)).split(path.sep).join("/");
    return MODULE_FILE.test(e.name) && !SKIPPED.has(rel) ? [path.join(abs, e.name)] : [];
  });
}

const files = (targets.length ? targets : DEFAULT_DIRS).flatMap(expand).sort();
if (!files.length) { console.log("check:imports: no module files found under " + (targets.length ? targets : DEFAULT_DIRS).join(", ") + ", nothing to check"); process.exit(0); }

const run = spawnSync(process.execPath, [OXLINT, "-c", CONFIG, "--no-ignore", "-f", "json", ...files], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (run.status !== 0 && run.status !== 1) { console.error("check:imports: oxlint did not run (exit " + run.status + ")\n" + (run.stderr || run.error || "")); process.exit(2); }
const text = (run.stdout || "") + (run.stderr || "");
let report;
try { report = JSON.parse(text.slice(text.indexOf("{"))); } catch { console.error("check:imports: oxlint gave output this script cannot read:\n" + text.slice(0, 800)); process.exit(2); }

const byFile = new Map(files.map((f) => [path.relative(root, f).split(path.sep).join("/"), []]));
for (const d of report.diagnostics || []) {
  const file = String(d.filename).split(path.sep).join("/");
  const key = [...byFile.keys()].find((k) => file === k || file.endsWith("/" + k)) || file;
  (byFile.get(key) || byFile.set(key, []).get(key)).push(`${d.code || "oxlint"}: ${d.message}`);
}
let bad = 0;
for (const [file, problems] of [...byFile].sort()) {
  if (problems.length) {
    bad++;
    const counts = new Map();
    for (const p of problems) counts.set(p, (counts.get(p) || 0) + 1); // one line per distinct message, with how often it came up
    console.log(`FAIL ${file}\n  ` + [...counts].map(([p, n]) => (n > 1 ? `${p} (${n} places)` : p)).join("\n  "));
  } else console.log(`ok   ${file}`);
}
console.log(bad ? `check:imports FAILED in ${bad} of ${byFile.size} modules` : `check:imports passed: ${byFile.size} modules`);
process.exit(bad ? 1 : 0);
