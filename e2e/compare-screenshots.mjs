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
//
// The Bird's-eye set (R1.8 BE4): node e2e/compare-screenshots.mjs --set birdseye [--accept [folder]]. It compares the sixteen pictures that
// `node scripts/b3d-ab.cjs --draw e2e/out/birdseye` draws (listed in e2e/birdseye-shots.json) with the references in e2e/reference/birdseye/, by the same
// rules: Linux only (skipped elsewhere unless SCREENSHOTS=compare), a missing reference fails, and references are refreshed only from a CI artifact:
//   npm run screenshots:fetch -- <pull request number> --birdseye          downloads the e2e-birdseye artifact to _local/ci-shots/pr<NN>/birdseye/ and lists the pictures that differ or have no reference yet
//   the same command with --accept                                          copies those pictures into e2e/reference/birdseye/ (commit them with the change that caused them)
// On CI (the CI variable is set) this set cannot be skipped: SCREENSHOTS=skip, or a platform that is not Linux, fails the run instead of passing it.
// The tolerance is BIRDSEYE below, and its comment says why.
//
// Pair mode: node e2e/compare-screenshots.mjs --pair <old build's folder> <Vite build's folder>
// Compares each listed screenshot of the old build with the same screenshot of the Vite build, pixel for pixel, with no tolerance at all
// (decoded RGBA bytes must be equal). It runs on any operating system, because both sides come from one machine and one browser. A pair
// fails when the pixels differ, the sizes differ, or either image is missing. Each differing pair gets a diff image (changed pixels in red)
// in <old folder>/diff/vite-vs-old/, a subfolder so scripts/fetch-screenshots.mjs never mistakes it for a reference difference.
// The one exception to "every pixel": the frames-per-second readout of the first-person views (FPS_BOX), a live number that differs between two
// runs of one build (2026-12-19, locally: 61 against 63 fps). It is covered on both sides before the comparison, and nothing else is.
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

let OUT = "e2e/out", REF = "e2e/reference", DIFF = "e2e/out/diff";
// Bird's-eye pictures are WebGL drawn in software (SwiftShader), with every frame stepped by hand, the clock pinned and the random numbers seeded, so one machine draws
// the same bytes every time (scripts/b3d-ab.cjs --self proves it). Two Linux runners may still differ by a few pixels at shadow and outline edges, so the limit is 0.1%
// of the picture (about 970 of 972,800 pixels), with pixelmatch's threshold of 0.1. A changed object, light or ink line moves thousands of pixels; a blank or wrong
// picture moves almost all of them. If CI shows more noise than this between two runs of unchanged code, raise this number in a pull request that says what the noise was.
const BIRDSEYE = 0.001;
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

// The first-person top line ("... 63 fps") is right-aligned at the same place in every first-person screenshot (#fpTop in index.html).
// This box covers its fps digits, with room for a third digit. The pair comparison covers it in the first-person shots only.
// The digits show only with Preferences, Show speed readings on; the compared shots leave it off, so the box covers the end of the cell numbers.
const FPS_BOX = { x0: 1364, y0: 264, x1: 1420, y1: 298 };
function covered(png, box) {
  const c = Buffer.from(png.data);
  for (let y = box.y0; y < Math.min(box.y1, png.height); y++) for (let x = box.x0; x < Math.min(box.x1, png.width); x++) c.fill(0, (y * png.width + x) * 4, (y * png.width + x) * 4 + 4);
  return c;
}

const args = process.argv.slice(2);
let setName = "editor";
{
  const at = args.indexOf("--set");
  if (at >= 0) { setName = args[at + 1] || ""; args.splice(at, 2); }
  if (setName !== "editor" && setName !== "birdseye") { console.error('Unknown --set "' + setName + '". Use editor or birdseye.'); process.exit(2); }
}
let SET = SHOTS, STRICT_MAX = STRICT, ACCEPT_HINT = "accept one from a CI run (see the top of e2e/compare-screenshots.mjs)";
if (setName === "birdseye") {
  OUT = "e2e/out/birdseye"; REF = "e2e/reference/birdseye"; DIFF = "e2e/out/birdseye/diff";
  SET = JSON.parse(fs.readFileSync("e2e/birdseye-shots.json", "utf8"));
  // An empty list would compare nothing and print "All 0 screenshots match", so a run that checks nothing must not pass.
  if (!Array.isArray(SET) || !SET.length) { console.error("FAIL  e2e/birdseye-shots.json lists no pictures, so there is nothing to compare."); process.exit(1); }
  STRICT_MAX = BIRDSEYE;
  ACCEPT_HINT = "no reference yet: CI draws it, then accept it with npm run screenshots:fetch -- <pull request number> --birdseye --accept (look at the pictures first, then commit e2e/reference/birdseye/; steps at the top of e2e/compare-screenshots.mjs and in docs/TESTING.md)";
}

if (args[0] === "--accept") {
  const from = args[1];
  if (!from && process.platform !== "linux") {
    console.error("Refusing to accept screenshots taken on " + process.platform + ": references must come from the Linux CI runner.");
    console.error("Download the " + (setName === "birdseye" ? "e2e-birdseye" : "e2e-screenshots") + " artifact from a CI run and pass its folder: " + (setName === "birdseye" ? "node e2e/compare-screenshots.mjs --set birdseye --accept <folder>" : "npm run screenshots:accept -- <folder>"));
    process.exit(1);
  }
  const dir = from || OUT;
  fs.mkdirSync(REF, { recursive: true });
  let missing = 0;
  for (const s of SET) {
    const src = path.join(dir, s.file);
    if (!fs.existsSync(src)) { console.error("missing " + src); missing++; continue; }
    fs.copyFileSync(src, path.join(REF, s.file));
    console.log("accepted " + s.file);
  }
  const listed = new Set(SET.map((s) => s.file));
  for (const f of fs.readdirSync(REF)) if (f.endsWith(".png") && !listed.has(f)) { fs.unlinkSync(path.join(REF, f)); console.log("removed " + f + " (no longer compared)"); }
  process.exit(missing ? 1 : 0);
}

if (args[0] === "--pair") {
  if (setName !== "editor") { console.error("--pair works on the editor's screenshots only."); process.exit(2); }
  const [oldDir, viteDir] = [args[1], args[2]];
  if (!oldDir || !viteDir) { console.error("Usage: node e2e/compare-screenshots.mjs --pair <old build folder> <Vite build folder>"); process.exit(2); }
  const pairDiff = path.join(oldDir, "diff", "vite-vs-old");
  fs.rmSync(pairDiff, { recursive: true, force: true });
  let bad = 0;
  const failPair = (s, why) => { bad++; console.error("FAIL  " + s.file.padEnd(26) + why + "  (" + s.what + ")"); };
  for (const s of SHOTS) {
    const fa = path.join(oldDir, s.file), fb = path.join(viteDir, s.file);
    if (!fs.existsSync(fa)) { failPair(s, "missing from the old build's folder " + oldDir); continue; }
    if (!fs.existsSync(fb)) { failPair(s, "missing from the Vite build's folder " + viteDir); continue; }
    const a = PNG.sync.read(fs.readFileSync(fa)), b = PNG.sync.read(fs.readFileSync(fb));
    if (a.width !== b.width || a.height !== b.height) { failPair(s, `size differs: old ${a.width}x${a.height}, Vite ${b.width}x${b.height}`); continue; }
    const da = s.max === FIRST_PERSON ? covered(a, FPS_BOX) : a.data, db = s.max === FIRST_PERSON ? covered(b, FPS_BOX) : b.data;
    if (Buffer.compare(da, db) === 0) { console.log("same  " + s.file.padEnd(26) + "0 pixels differ"); continue; }
    const diff = new PNG({ width: a.width, height: a.height });
    pixelmatch(da, db, diff.data, a.width, a.height, { threshold: 0 });
    let n = 0;
    for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) n++;
    fs.mkdirSync(pairDiff, { recursive: true });
    fs.writeFileSync(path.join(pairDiff, s.file), PNG.sync.write(diff));
    failPair(s, `${n} pixels differ between the old build and the Vite build; see ${pairDiff}/${s.file}`);
  }
  if (bad) { console.error(`\n${bad} of ${SHOTS.length} screenshot pairs are not identical.`); process.exit(1); }
  console.log(`\nAll ${SHOTS.length} screenshot pairs are identical (old build against Vite build, no tolerance).`);
  process.exit(0);
}

const mode = process.env.SCREENSHOTS || (process.platform === "linux" ? "compare" : "skip");
if (mode === "skip" && setName === "birdseye" && process.env.CI) {
  console.error("FAIL  the Bird's-eye comparison cannot be skipped on CI (SCREENSHOTS=" + (process.env.SCREENSHOTS || "unset") + ", platform " + process.platform + "): a run that compares nothing must not pass.");
  process.exit(1);
}
if (mode === "skip") {
  console.log("Screenshot comparison skipped on " + process.platform + " (the references are from Linux). Set SCREENSHOTS=compare to run it anyway.");
  process.exit(0);
}

fs.rmSync(DIFF, { recursive: true, force: true });
let failed = 0;
const NAME_W = Math.max(26, ...SET.map((s) => s.file.length + 2));
const fail = (s, why) => { failed++; console.error("FAIL  " + s.file.padEnd(NAME_W) + why + "  (" + s.what + ")"); };
for (const s of SET) {
  const out = path.join(OUT, s.file), ref = path.join(REF, s.file), max = s.max ?? STRICT_MAX;
  if (!fs.existsSync(out)) { fail(s, "no screenshot: the browser script did not write it"); continue; }
  if (!fs.existsSync(ref)) { fail(s, (setName === "birdseye" ? "" : "no reference image yet: ") + ACCEPT_HINT); continue; }
  const a = PNG.sync.read(fs.readFileSync(ref)), b = PNG.sync.read(fs.readFileSync(out));
  if (a.width !== b.width || a.height !== b.height) { fail(s, `size changed from ${a.width}x${a.height} to ${b.width}x${b.height}`); continue; }
  const diff = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
  const share = n / (a.width * a.height), pct = (100 * share).toFixed(3) + "%";
  if (share > max) {
    fs.mkdirSync(DIFF, { recursive: true });
    fs.writeFileSync(path.join(DIFF, s.file), PNG.sync.write(diff));
    fail(s, `${n} pixels differ (${pct}, limit ${(100 * max).toFixed(2)}%); see ${DIFF}/${s.file}`);
  } else console.log("ok    " + s.file.padEnd(NAME_W) + pct);
}
if (failed) {
  console.error(`\n${failed} of ${SET.length} screenshots do not match their reference images.`);
  process.exit(1);
}
console.log(`\nAll ${SET.length} screenshots match their reference images.`);
