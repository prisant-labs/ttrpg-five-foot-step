// Build twice, hash every file of both pages in dist/ (index.html, birdseye/index.html, assets/ and birdseye/ files) after each build, and fail naming every file whose bytes differ (or that exists in only one build).
//   npm run build is not used: tsc adds nothing here. This runs `vite build` directly, the step that writes dist/.
//   node scripts/check-build-repro.mjs
// Pass: both builds list the same files with the same SHA-256 hashes. A timestamp, a random id or an unsorted list in the output fails it.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITE = path.join(repo, "node_modules", "vite", "bin", "vite.js");
const DIST = path.join(repo, "dist");

function build() {
  const r = spawnSync(process.execPath, [VITE, "build"], { cwd: repo, stdio: ["ignore", "ignore", "inherit"] });
  if (r.status !== 0) { console.error("check-build-repro: vite build failed (exit " + r.status + ")"); process.exit(1); }
}

function hashes(dir, base = dir, out = new Map()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) hashes(p, base, out);
    else out.set(path.relative(base, p).split(path.sep).join("/"), crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"));
  }
  return out;
}

build();
const first = hashes(DIST);
build();
const second = hashes(DIST);

const bad = [];
for (const name of new Set([...first.keys(), ...second.keys()])) {
  if (!first.has(name)) bad.push(name + " (only in the second build)");
  else if (!second.has(name)) bad.push(name + " (only in the first build)");
  else if (first.get(name) !== second.get(name)) bad.push(name + " (" + first.get(name).slice(0, 12) + " then " + second.get(name).slice(0, 12) + ")");
}
if (bad.length) {
  console.error("check-build-repro failed: two builds of the same source differ in " + bad.length + " file(s):");
  for (const b of bad.sort()) console.error("  " + b);
  process.exit(1);
}
for (const need of ["index.html", "birdseye/index.html"]) if (!first.has(need)) { console.error("check-build-repro failed: dist/" + need + " was not built"); process.exit(1); }
console.log("check-build-repro passed: " + first.size + " files (both pages), identical hashes in two builds");
