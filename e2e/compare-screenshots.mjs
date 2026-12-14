// Compares chosen screenshots in e2e/out/ with the reference images in e2e/reference/. `npm run e2e` runs it last.
//
// Why Linux only: fonts and anti-aliasing differ between operating systems, so a reference made on one machine fails on
// another. The references come from the CI runner (ubuntu-latest), and the comparison runs there. Elsewhere it is skipped
// unless SCREENSHOTS=compare is set. SCREENSHOTS=skip turns it off everywhere.
//
// Refreshing the references (after an intended visual change, or when a Playwright update brings a new Chromium):
//   1. npm run screenshots:fetch -- <pull request number>   (scripts/fetch-screenshots.mjs downloads the pull request's
//      e2e-screenshots artifact to _local/ci-shots/pr<NN>/ and lists the screenshots that differ)
//   2. Look at each diff image it lists and confirm every change is one you meant.
//   3. The same command with --accept copies those screenshots into e2e/reference/.
//   4. Commit e2e/reference/ with the change that caused it.
// By hand: gh run download <run id> -n e2e-screenshots -D _local/ci-shots/pr<NN>, then
//   npm run screenshots:accept -- _local/ci-shots/pr<NN>
// Never accept screenshots taken on Windows or macOS: the script refuses unless they come from a folder you name.
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

const OUT = "e2e/out", REF = "e2e/reference", DIFF = "e2e/out/diff";
const STRICT = 0.0005; // share of pixels allowed to differ: 0.05%. These views matched exactly in every Linux CI run.
const FIRST_PERSON = 0.005; // 0.5%: first-person views showed up to 0.006% noise between runs (the fps counter). A blank view differs by about 97%.

// Only screenshots that came out the same on two consecutive runs are listed. Zoomed views, walking views and views with
// flickering torches change between runs and are left out. Each file adds to the repository, so the list is kept short.
const SHOTS = [
  { file: "x-icons-tactical.png", what: "object icons from the 38th on, tactical style" },
  { file: "x-sprites.png", what: "first-person sprites from the 35th on" },
  { file: "x-prefabs.png", what: "every prebuilt room" },
  { file: "x-creatures-tactical.png", what: "the fixed list of humanoid creature tokens, tactical style: foe, ally and neutral" },
  { file: "x-creature-sprites.png", what: "the same creatures' first-person sprites at 64 and 128 px" },
  { file: "a1-picker.png", what: "the start-up map picker over the editor" },
  { file: "y4-stamped.png", what: "a prebuilt room stamped onto a generated map" },
  { file: "y2-prebuilts.png", what: "the prebuilts panel" },
  { file: "q1-share-dialog.png", what: "the share link dialog" },
  { file: "b-dungeon-tactical.png", what: "the dungeon sample in the editor, tactical style" },
  { file: "p1-dungeon.png", what: "the dungeon sample, painted style with lighting" },
  { file: "c-dwarven.png", what: "a generated dwarven hall" },
  { file: "d1-fp-start.png", what: "first person at the dungeon start", max: FIRST_PERSON },
  { file: "d3-fp-level2.png", what: "first person on the dungeon's second level", max: FIRST_PERSON },
  { file: "p5-fp-door.png", what: "first person facing a painted door", max: FIRST_PERSON },
  { file: "y-fp-tower.png", what: "first person in a generated tower", max: FIRST_PERSON },
  { file: "fp-high-dungeon.png", what: "first person at High detail, 720 rows, at the dungeon start", max: FIRST_PERSON },
  { file: "fp-high-village.png", what: "first person at High detail, 720 rows, at the village start", max: FIRST_PERSON },
];

const args = process.argv.slice(2);

if (args[0] === "--accept") {
  const from = args[1];
  if (!from && process.platform !== "linux") {
    console.error("Refusing to accept screenshots taken on " + process.platform + ": references must come from the Linux CI runner.");
    console.error("Download the e2e-screenshots artifact from a CI run and pass its folder: npm run screenshots:accept -- <folder>");
    process.exit(1);
  }
  const dir = from || OUT;
  fs.mkdirSync(REF, { recursive: true });
  let missing = 0;
  for (const s of SHOTS) {
    const src = path.join(dir, s.file);
    if (!fs.existsSync(src)) { console.error("missing " + src); missing++; continue; }
    fs.copyFileSync(src, path.join(REF, s.file));
    console.log("accepted " + s.file);
  }
  const listed = new Set(SHOTS.map((s) => s.file));
  for (const f of fs.readdirSync(REF)) if (f.endsWith(".png") && !listed.has(f)) { fs.unlinkSync(path.join(REF, f)); console.log("removed " + f + " (no longer compared)"); }
  process.exit(missing ? 1 : 0);
}

const mode = process.env.SCREENSHOTS || (process.platform === "linux" ? "compare" : "skip");
if (mode === "skip") {
  console.log("Screenshot comparison skipped on " + process.platform + " (the references are from Linux). Set SCREENSHOTS=compare to run it anyway.");
  process.exit(0);
}

fs.rmSync(DIFF, { recursive: true, force: true });
let failed = 0;
const fail = (s, why) => { failed++; console.error("FAIL  " + s.file.padEnd(26) + why + "  (" + s.what + ")"); };
for (const s of SHOTS) {
  const out = path.join(OUT, s.file), ref = path.join(REF, s.file), max = s.max ?? STRICT;
  if (!fs.existsSync(out)) { fail(s, "no screenshot: the browser script did not write it"); continue; }
  if (!fs.existsSync(ref)) { fail(s, "no reference image yet: accept one from a CI run (see the top of e2e/compare-screenshots.mjs)"); continue; }
  const a = PNG.sync.read(fs.readFileSync(ref)), b = PNG.sync.read(fs.readFileSync(out));
  if (a.width !== b.width || a.height !== b.height) { fail(s, `size changed from ${a.width}x${a.height} to ${b.width}x${b.height}`); continue; }
  const diff = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
  const share = n / (a.width * a.height), pct = (100 * share).toFixed(3) + "%";
  if (share > max) {
    fs.mkdirSync(DIFF, { recursive: true });
    fs.writeFileSync(path.join(DIFF, s.file), PNG.sync.write(diff));
    fail(s, `${n} pixels differ (${pct}, limit ${(100 * max).toFixed(2)}%); see ${DIFF}/${s.file}`);
  } else console.log("ok    " + s.file.padEnd(26) + pct);
}
if (failed) {
  console.error(`\n${failed} of ${SHOTS.length} screenshots do not match their reference images.`);
  process.exit(1);
}
console.log(`\nAll ${SHOTS.length} screenshots match their reference images.`);
