// A/B check: does this checkout generate exactly the same maps as a baseline, for every base setting?
//
// Usage, from the repository root:
//   npm run gen-ab                 compare this checkout's core with origin/main's
//   node scripts/gen-ab.mjs <ref>  the same, with another branch, tag or commit as the baseline
// It prints "gen-ab: N identical, M different" and, on a difference, the first few differing maps. It exits 1 when M is above 0.
//
// What it proves. It loads two copies of the generated core: src/core/gridwalk-core.js at the ref (through `git show`), and this checkout's.
// For every setting in tests/content/base.json it builds every case of the map-sweep matrix (tests/sweep/matrix.mjs: every level count,
// ten sizes, three seeds, and the density and hazard options) with both copies, and compares the full JSON.stringify(serialize(map)) text,
// the same text the fingerprint test hashes. Ids, labels and props count, not only cells and edges. A map that throws is compared by its
// error type. A change that keeps this at 0 different has not changed what any base setting generates in that matrix.
//
// What it does not prove. Settings added after the base list (they have no baseline), seeds and sizes outside the matrix, and the
// first-person pictures (use `npm run fp-ab` for those). The fingerprint test and `npm run fp-ab` are separate checks.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { sweepCases } from "../tests/sweep/matrix.mjs";

const ROOT = new URL("..", import.meta.url);
const ref = process.argv[2] || "origin/main";
const SHOW = 5;

const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 64 << 20 });
const sha = git("rev-parse", "--verify", ref + "^{commit}").toString().trim();
const tmp = mkdtempSync(join(tmpdir(), "gen-ab-"));
let code = 0;
try {
  const baseFile = join(tmp, "baseline-core.mjs");
  writeFileSync(baseFile, git("show", sha + ":src/core/gridwalk-core.js"));
  const A = await import(pathToFileURL(baseFile).href);
  const B = await import(new URL("src/core/gridwalk-core.js", ROOT).href);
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
