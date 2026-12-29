// A/B check: does this checkout generate exactly the same maps as a baseline, for every base setting?
//
// Usage, from the repository root:
//   npm run gen-ab                 compare this checkout's core with origin/main's
//   node scripts/gen-ab.mjs <ref>  the same, with another branch, tag or commit as the baseline ("main" means origin/main when there is one)
// It prints "gen-ab: N identical, M different" and, on a difference, the first few differing maps. It exits 1 when M is above 0.
//
// What it proves. It loads two copies of the core, each built with the bundler (rolldown) from the core's entry: the one at the ref (its
// src/core/ files read through `git show`), and this checkout's. The entry is chosen per tree by which file exists: src/core/gridwalk-core.js
// when the tree has it (the one generated file before stage R1.4 C1, then four re-export lines), else src/core/index.ts (stage R1.6 T11 deleted
// the .js entry; index.ts re-exports the four modules, the types and nav). So the same tool reads every layout (row X-3 of the amendments).
// If either side fails to build or load, or lacks serialize or Generators.newMap, the tool stops with an error (exit 2): a missing export is
// never read as an equal map.
// For every setting in tests/content/base.json it builds every case of the map-sweep matrix (tests/sweep/matrix.mjs: every level count,
// ten sizes, three seeds, and the density and hazard options) with both copies, and compares the full JSON.stringify(serialize(map)) text,
// the same text the fingerprint test hashes. Ids, labels and props count, not only cells and edges. A map that throws is compared by its
// error type. A change that keeps this at 0 different has not changed what any base setting generates in that matrix.
//
// What it does not prove. Settings added after the base list (they have no baseline), seeds and sizes outside the matrix, and the
// first-person pictures (use `npm run fp-ab` for those). The fingerprint test and `npm run fp-ab` are separate checks.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";
import { resolveBaseline } from "./lib/baseline-ref.cjs";
import { sweepCases } from "../tests/sweep/matrix.mjs";

const ROOT = new URL("..", import.meta.url);
const asked = process.argv[2] || "origin/main";
const SHOW = 5;

const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 64 << 20 });
const ENTRIES = ["src/core/gridwalk-core.js", "src/core/index.ts"]; // tried in order: the first that exists in the tree is its entry
const fail = (msg) => { console.error("gen-ab: ERROR " + msg); process.exit(2); };

/** Builds the core's entry with the bundler into one module and loads it. From a folder when given, else from this checkout. */
async function loadCore(label, entryFile, outFile) {
  let core;
  try {
    const bundle = await rolldown({ input: entryFile, logLevel: "silent" });
    await bundle.write({ file: outFile, format: "esm" });
    await bundle.close();
    core = await import(pathToFileURL(outFile).href);
  } catch (e) {
    fail("the core at " + label + " did not build or load: " + (e && e.message ? e.message.split("\n")[0] : e));
  }
  for (const [name, ok] of [["serialize", typeof core.serialize === "function"], ["Generators.newMap", !!core.Generators && typeof core.Generators.newMap === "function"]]) {
    if (!ok) fail("the core at " + label + " does not export " + name);
  }
  return core;
}
const { name: ref, sha } = resolveBaseline((a) => git(...a).toString(), asked);
const tmp = mkdtempSync(join(tmpdir(), "gen-ab-"));
let code = 0;
try {
  // The baseline's src/core/ files, as they were at the ref, written to a folder so the bundler can follow the entry's imports.
  const files = git("ls-tree", "-r", "--name-only", sha, "--", "src/core/").toString().split("\n").filter((p) => /\.(js|mjs|ts)$/.test(p) && !p.endsWith(".d.ts"));
  const baseEntry = ENTRIES.find((e) => files.includes(e));
  if (!baseEntry) fail("none of " + ENTRIES.join(", ") + " exists at " + ref);
  const thisEntry = ENTRIES.find((e) => existsSync(fileURLToPath(new URL(e, ROOT))));
  if (!thisEntry) fail("none of " + ENTRIES.join(", ") + " exists in this checkout");
  for (const p of files) { mkdirSync(dirname(join(tmp, "base", p)), { recursive: true }); writeFileSync(join(tmp, "base", p), git("show", sha + ":" + p)); }
  const A = await loadCore(ref, join(tmp, "base", baseEntry), join(tmp, "baseline-core.mjs"));
  const B = await loadCore("this checkout", fileURLToPath(new URL(thisEntry, ROOT)), join(tmp, "candidate-core.mjs"));
  const base = JSON.parse(readFileSync(new URL("tests/content/base.json", ROOT), "utf8"));
  console.log("baseline: " + ref + " (" + sha.slice(0, 7) + ")");

  const text = (core, c) => {
    try { return JSON.stringify(core.serialize(core.Generators.newMap(c.settingId, c.seed, c.opts))); }
    catch (e) { return "crashes: " + e.name; }
  };
  let same = 0, different = 0;
  const shown = [];
  for (const id of base.settings) {
    // Both cores build the same cases in the same order. The cases come from the baseline's level choices, so a changed choice list shows up too.
    for (const c of sweepCases(A.Generators, id)) {
      const a = text(A, c), b = text(B, c);
      if (a === b) { same++; continue; }
      different++;
      if (shown.length < SHOW) {
        let i = 0; while (i < a.length && a[i] === b[i]) i++;
        shown.push({ key: c.key, at: i, baseline: a.slice(Math.max(0, i - 40), i + 60), candidate: b.slice(Math.max(0, i - 40), i + 60) });
      }
    }
  }
  for (const d of shown) console.log("DIFF " + d.key + "\n  first difference at character " + d.at + "\n  baseline:  ..." + d.baseline + "...\n  candidate: ..." + d.candidate + "...");
  if (different > shown.length) console.log("(" + (different - shown.length) + " more differing maps not listed)");
  console.log("gen-ab: " + same + " identical, " + different + " different");
  if (different > 0) code = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
