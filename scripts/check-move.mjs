// Proof M1 (move proof). Check only: nothing here fixes or rewrites a file.
//   npm run check:move -- <module file> [--baseline <ref>] [--from <legacy file>]
//
// What it proves: a section moved into a module has the same body as the legacy file it came from.
// How: take the module, remove the import statements at the very top and the one `export ...` line at the bottom, and compare what is left,
// byte for byte, with the legacy file as it was at the baseline. Blank lines between the imports or the export line and the body are
// not part of the body, so they are trimmed from both ends of both texts; every other byte must match.
// The baseline is, in this order: --baseline <ref>, then the word or commit id in scripts/fp-ab.baseline. The word "main" means origin/main.
// The legacy file is --from <path>, or else the one in legacy/ whose name matches the module's (legacy/04-render2d.js for render2d.js).
// Any other difference must be listed in scripts/check-move.allow.json, with a reason (see that file). The allow-file is frozen after F1.
// An allow entry with "movedTo" fails unless that file exists and holds the entry's moved lines verbatim, in order.
// A second mode, --moved, proves a split: node scripts/check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--edits <json file>]. See scripts/lib/moved-lines.mjs.
// What it cannot see: whether the imports are complete. That is proof M2 (npm run check:imports).
// Options for tests: --legacy-root <dir> reads legacy files from <dir> instead of git; --allow <file>; --root <dir> is where an allow entry's
// "movedTo" file is looked up (default: the current folder).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runMoved } from "./lib/moved-lines.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
// The moved-lines mode: the lines an old file lost are the lines new files hold (scripts/lib/moved-lines.mjs says what it proves). The M1 mode below is untouched.
if (process.argv[2] === "--moved") process.exit(runMoved(process.argv.slice(3), { repo, here }));

const fail = (msg, code = 1) => { console.log("check:move FAILED: " + msg); process.exit(code); };
const usage = () => { console.error("usage: check-move.mjs <module file> [--baseline <ref>] [--from <legacy file>] [--legacy-root <dir>] [--allow <file>] [--root <dir>]"); process.exit(2); };

const opts = { baseline: null, from: null, legacyRoot: null, allow: path.join(repo, "scripts", "check-move.allow.json"), root: process.cwd() };
const positional = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--baseline") opts.baseline = argv[++i];
  else if (a === "--from") opts.from = argv[++i];
  else if (a === "--legacy-root") opts.legacyRoot = path.resolve(argv[++i]);
  else if (a === "--allow") opts.allow = path.resolve(argv[++i]);
  else if (a === "--root") opts.root = path.resolve(argv[++i]);
  else if (a.startsWith("--")) usage();
  else positional.push(a);
}
if (positional.length !== 1) usage();
const moduleFile = positional[0];

function git(args) {
  const r = spawnSync("git", args, { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout || "", err: r.stderr || "" };
}
function baselineRef() {
  let ref = opts.baseline;
  if (!ref) ref = fs.readFileSync(path.join(here, "fp-ab.baseline"), "utf8").trim();
  return ref === "main" ? "origin/main" : ref;
}

// ---- the legacy file at the baseline
let legacyPath = opts.from;
let legacyText;
const ref = opts.legacyRoot ? "(legacy root " + opts.legacyRoot + ")" : baselineRef();
if (!legacyPath) {
  const stem = path.basename(moduleFile).replace(/\.(js|ts)$/, "");
  const names = opts.legacyRoot
    ? (fs.existsSync(path.join(opts.legacyRoot, "legacy")) ? fs.readdirSync(path.join(opts.legacyRoot, "legacy")) : [])
    : git(["ls-tree", "--name-only", ref, "legacy/"]).out.split("\n").map((p) => path.posix.basename(p));
  const found = names.filter((n) => /^0.*\.js$/.test(n) && n.replace(/^\d+[a-z]?-/, "") === stem + ".js");
  if (found.length !== 1) fail(`cannot tell which legacy file ${moduleFile} came from (${found.length} matches for "${stem}"); pass --from legacy/<file>`, 2);
  legacyPath = "legacy/" + found[0];
}
if (opts.legacyRoot) {
  const p = path.join(opts.legacyRoot, legacyPath);
  if (!fs.existsSync(p)) fail(`${legacyPath} is not in ${opts.legacyRoot}`, 2);
  legacyText = fs.readFileSync(p, "utf8");
} else {
  const r = git(["show", `${ref}:${legacyPath}`]);
  if (!r.ok) fail(`git cannot read ${legacyPath} at ${ref}: ${r.err.trim()}`, 2);
  legacyText = r.out;
}

// ---- strip the module's import lines (top) and its one export line (bottom)
if (!fs.existsSync(moduleFile)) fail(`${moduleFile} does not exist`, 2);
const moduleLines = fs.readFileSync(moduleFile, "utf8").split("\n");
let top = 0;
while (top < moduleLines.length) {
  const line = moduleLines[top];
  if (line.trim() === "") { top++; continue; }
  if (!/^import[\s{*"']/.test(line)) break;
  while (top < moduleLines.length && !/;\s*$/.test(moduleLines[top])) top++; // a multi-line import ends at the line that ends with ";"
  top++;
}
let bottom = moduleLines.length;
while (bottom > top && moduleLines[bottom - 1].trim() === "") bottom--;
if (bottom <= top || !/^export\s/.test(moduleLines[bottom - 1])) fail(`${moduleFile} does not end with an export line`);
bottom--;
const moduleBody = moduleLines.slice(top, bottom).join("\n");

// ---- apply the allow-file entries for this legacy file to the legacy text
const allow = JSON.parse(fs.readFileSync(opts.allow, "utf8"));
const notes = [];
let legacyLines = legacyText.replace(/\s+$/, "").split("\n");
for (const entry of (allow.entries || []).filter((e) => e.legacy === legacyPath)) {
  const tail = entry.removeFromEnd;
  const slice = legacyLines.slice(legacyLines.length - tail.length);
  if (tail.length > legacyLines.length || slice.some((l, i) => l !== tail[i])) fail(`allow entry ${entry.id}: the last ${tail.length} lines of ${legacyPath} at ${ref} are not the lines the entry removes`);
  legacyLines = legacyLines.slice(0, legacyLines.length - tail.length);
  const movedTo = path.resolve(opts.root, entry.movedTo);
  if (!fs.existsSync(movedTo)) fail(`allow entry ${entry.id}: ${entry.movedTo} does not exist (looked in ${movedTo}), so the moved lines are not anywhere. The lines the entry removes must be moved, not dropped`);
  if (!fs.readFileSync(movedTo, "utf8").includes(entry.movedLines.join("\n"))) fail(`allow entry ${entry.id}: ${entry.movedTo} does not hold these lines verbatim, in this order:\n  ` + entry.movedLines.join("\n  "));
  notes.push(`allow entry ${entry.id}: ${entry.movedLines.length} moved lines found verbatim in ${entry.movedTo}`);
}
const legacyBody = legacyLines.join("\n");

// ---- compare
const trim = (s) => s.replace(/^(\r?\n)+/, "").replace(/\s+$/, "");
const a = trim(moduleBody), b = trim(legacyBody);
if (a !== b) {
  const al = a.split("\n"), bl = b.split("\n");
  let i = 0;
  while (i < al.length && i < bl.length && al[i] === bl[i]) i++;
  const show = (s) => (s === undefined ? "(end of text)" : JSON.stringify(s.length > 120 ? s.slice(0, 120) + "..." : s));
  fail(`${moduleFile} differs from ${legacyPath} at ${ref}.\n  first difference, body line ${i + 1}:\n    module: ${show(al[i])}\n    legacy: ${show(bl[i])}`);
}
for (const n of notes) console.log(n);
console.log(`check:move passed: ${moduleFile} equals ${legacyPath} at ${ref}, less its import lines and export line`);
