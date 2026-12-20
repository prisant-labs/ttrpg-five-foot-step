// Run `node --check` on every .cjs and .mjs file under e2e/ and scripts/ (this includes e2e/birdseye-lib/), and list each file that fails.
//   node scripts/check-syntax.mjs
// npm run check never loads these files, so a broken one used to reach CI unnoticed (an apostrophe inside a single-quoted string in e2e/site-smoke.cjs, 2026-12-20).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function list(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") list(p, out); }
    else if (/\.(cjs|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = ["e2e", "scripts"].flatMap((d) => list(path.join(repo, d))).sort();
const bad = [];
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (r.status !== 0) bad.push({ file: path.relative(repo, f).split(path.sep).join("/"), msg: (r.stderr || "").trim().split("\n").slice(0, 5).join("\n    ") });
}
if (bad.length) {
  console.error("check-syntax failed: " + bad.length + " file(s) do not parse:");
  for (const b of bad) console.error("  " + b.file + "\n    " + b.msg);
  process.exit(1);
}
console.log("check-syntax passed: " + files.length + " files parse");
