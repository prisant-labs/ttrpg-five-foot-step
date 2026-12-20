// Proof P5 (size). Check only: nothing here fixes or rewrites a file.
//   npm run check:size                                  measures dist/ (the Vite build) against size-budget.json
//   node scripts/check-size.mjs [--budget <file>] [<built folder or file> ...]
//
// For each file of each target it prints the raw size, the gzip size (level 9) and the brotli size (quality 11), and the total of the target.
// It then compares them with size-budget.json. With no budgets in that file it prints the sizes and passes: F3 of stage R1.3 fills it.
// size-budget.json looks like:
//   { "entries": { "assets/index-*.js": { "raw": 595000 }, ... }, "total": { "raw": 664000, "gzip": 221000 } }
// A key of "entries" is a path under the target, where * matches any run of characters except "/" (build file names carry a hash).
// Each limit is optional; "raw", "gzip" and "brotli" are in bytes. A budget fails if a file or the total is over a limit, and also if an
// entry matches no file, because a stale budget would let a renamed bundle grow unchecked.
// The one-file editor (dist-legacy/gridwalk.html) is measured the same way, but its own budget of 1,500,000 bytes lives in scripts/build-legacy.sh.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
let budgetFile = path.join(here, "..", "size-budget.json");
const targets = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--budget") budgetFile = path.resolve(argv[++i]);
  else if (argv[i].startsWith("--")) { console.error("usage: check-size.mjs [--budget <file>] [<built folder or file> ...]"); process.exit(2); }
  else targets.push(argv[i]);
}
if (!targets.length) targets.push("dist");

const walk = (p) => (fs.statSync(p).isFile() ? [p] : fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => walk(path.join(p, e.name))));
const KINDS = ["raw", "gzip", "brotli"];
const budget = JSON.parse(fs.readFileSync(budgetFile, "utf8"));
const entryBudgets = Object.entries(budget.entries || {});
const totalBudget = budget.total || {};
const globToRegExp = (g) => new RegExp("^" + g.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
const hasBudgets = entryBudgets.length > 0 || Object.keys(totalBudget).length > 0;

const problems = [];
for (const target of targets) {
  if (!fs.existsSync(target)) { console.error(`check:size: ${target} does not exist (build first)`); process.exit(2); }
  const isDir = fs.statSync(target).isDirectory();
  const total = { raw: 0, gzip: 0, brotli: 0 };
  const matched = new Set();
  console.log(target);
  for (const file of walk(target).sort()) {
    const buf = fs.readFileSync(file);
    const size = {
      raw: buf.length,
      gzip: zlib.gzipSync(buf, { level: 9 }).length,
      brotli: zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    };
    for (const k of KINDS) total[k] += size[k];
    const rel = isDir ? path.relative(target, file).split(path.sep).join("/") : path.basename(file);
    console.log("  " + rel.padEnd(34) + KINDS.map((k) => `${k} ${String(size[k]).padStart(9)}`).join("  "));
    for (const [pattern, limits] of entryBudgets) {
      if (!globToRegExp(pattern).test(rel)) continue;
      matched.add(pattern);
      for (const k of KINDS) if (limits[k] !== undefined && size[k] > limits[k]) problems.push(`${rel}: ${k} ${size[k]} is over its budget of ${limits[k]} by ${size[k] - limits[k]}`);
    }
  }
  console.log("  " + "TOTAL".padEnd(34) + KINDS.map((k) => `${k} ${String(total[k]).padStart(9)}`).join("  "));
  for (const k of KINDS) if (totalBudget[k] !== undefined && total[k] > totalBudget[k]) problems.push(`total of ${target}: ${k} ${total[k]} is over its budget of ${totalBudget[k]} by ${total[k] - totalBudget[k]}`);
  for (const [pattern] of entryBudgets) if (!matched.has(pattern)) problems.push(`budget entry "${pattern}" matches no file in ${target}`);
}
if (problems.length) {
  console.log("check:size FAILED:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(hasBudgets ? "check:size passed: every file is within its budget" : "check:size passed: size-budget.json holds no budgets yet, so these sizes are only reported");
