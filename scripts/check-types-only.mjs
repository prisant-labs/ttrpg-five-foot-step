// Proof M3 (types-only proof). Check only: nothing here fixes or rewrites a file.
//   npm run check:types-only -- <file.ts> [--baseline <ref>] [--original <the .js file it replaced>]
//
// What it proves: converting a .js file to .ts added types and nothing else.
// How: strip the types from the .ts file with Node's module.stripTypeScriptTypes (mode "strip", so only erasable syntax goes), parse the result and
// the .js file it replaced, and compare the two syntax trees, ignoring positions. Any difference fails the check, and the check prints where
// (a path into the tree). A difference is allowed only if scripts/check-types-only.allow.json lists it, which is empty and frozen after F1.
// The original is --original <path> (read from disk), or else the same path with .js at the baseline: --baseline <ref>, default origin/main,
// because a converted file did not exist at the freeze commit of scripts/fp-ab.baseline. Needs Node 22.13 or later for stripTypeScriptTypes.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { parseAst } from "rolldown/parseAst";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const usage = () => { console.error("usage: check-types-only.mjs <file.ts> [--baseline <ref>] [--original <file.js>] [--allow <file>]"); process.exit(2); };

let baseline = "origin/main", original = null, allowFile = path.join(here, "check-types-only.allow.json");
const positional = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--baseline") baseline = argv[++i];
  else if (argv[i] === "--original") original = argv[++i];
  else if (argv[i] === "--allow") allowFile = path.resolve(argv[++i]);
  else if (argv[i].startsWith("--")) usage();
  else positional.push(argv[i]);
}
if (positional.length !== 1 || !positional[0].endsWith(".ts")) usage();
const tsFile = positional[0];

let originalText, originalName;
if (original) {
  originalText = fs.readFileSync(original, "utf8");
  originalName = original;
} else {
  // The .js file at the same place, read from git. A path outside the repository (a test) is tried relative to the repository first.
  const rel = path.relative(repo, path.resolve(tsFile)).split(path.sep).join("/").replace(/\.ts$/, ".js");
  const r = spawnSync("git", ["show", `${baseline}:${rel}`], { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) { console.error(`check:types-only: git cannot read ${rel} at ${baseline}: ${(r.stderr || "").trim()}`); process.exit(2); }
  originalText = r.stdout;
  originalName = `${rel} at ${baseline}`;
}

const POSITION = new Set(["start", "end", "range", "loc"]);
const clean = (n) => (Array.isArray(n) ? n.map(clean) : n && typeof n === "object" ? Object.fromEntries(Object.entries(n).filter(([k]) => !POSITION.has(k)).map(([k, v]) => [k, clean(v)])) : n);
const tree = (code) => clean(parseAst(code, { sourceType: "module" }));

// Every place the two trees differ, as paths. Where two arrays or two kinds of node differ, the path stops there.
function differences(x, y, p = "", out = []) {
  const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  if (kind(x) !== kind(y)) out.push(`${p || "/"}: ${JSON.stringify(x)?.slice(0, 80)} vs ${JSON.stringify(y)?.slice(0, 80)}`);
  else if (kind(x) === "array") {
    if (x.length !== y.length) out.push(`${p || "/"}: ${x.length} items vs ${y.length} items`);
    else x.forEach((v, i) => differences(v, y[i], `${p}/${i}`, out));
  } else if (kind(x) === "object") {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) differences(x[k], y[k], `${p}/${k}`, out);
  } else if (x !== y) out.push(`${p || "/"}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
  return out;
}

let stripped;
try { stripped = stripTypeScriptTypes(fs.readFileSync(tsFile, "utf8"), { mode: "strip" }); }
catch (e) { console.log(`check:types-only FAILED for ${tsFile}: Node cannot strip its types (${e.message}). A feature that produces code, such as an enum, is not allowed.`); process.exit(1); }

const allowed = (JSON.parse(fs.readFileSync(allowFile, "utf8")).entries || []).filter((e) => path.resolve(e.file) === path.resolve(tsFile) || e.file === tsFile.split(path.sep).join("/"));
const found = differences(tree(stripped), tree(originalText));
const blocking = found.filter((d) => !allowed.some((e) => d.startsWith(e.path + ":")));
if (blocking.length) {
  console.log(`check:types-only FAILED for ${tsFile} against ${originalName}: ${blocking.length} difference(s) in the syntax trees`);
  for (const d of blocking.slice(0, 10)) console.log("  at " + d);
  process.exit(1);
}
console.log(`check:types-only passed: ${tsFile} equals ${originalName} once types are stripped`);
