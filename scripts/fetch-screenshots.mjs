// Downloads the e2e-screenshots artifact of a pull request's Browser tests run, lists the screenshots that differ from
// their reference images, and on request copies them into e2e/reference/. It replaces the hand steps of finding the run,
// running gh run download into a folder and accepting from it. The references still come only from the Linux CI runner.
//
//   npm run screenshots:fetch                    the pull request of the branch you are on
//   npm run screenshots:fetch -- 84              pull request 84
//   npm run screenshots:fetch -- --run <run id>  one run, by its id
//
// Add --accept to copy the screenshots that differ (the ones in the artifact's diff/ folder) into e2e/reference/.
// Add --accept-all to copy every compared screenshot, as `npm run screenshots:accept` does. Use that after an intended
// first-person change that still passes, because a passing screenshot has no diff image.
//
// Add --birdseye for the Bird's-eye pictures (R1.8 BE4): it downloads the e2e-birdseye artifact of the "e2e (birdseye pictures)" job to _local/ci-shots/pr<NN>/birdseye/,
// lists the pictures that differ from e2e/reference/birdseye/, the ones that have no reference yet (the first run has none) and the ones whose size changed, and --accept copies all three kinds there.
// --accept-all copies all sixteen. Example: npm run screenshots:fetch -- 250 --birdseye --accept
//
// Look at the diff images it lists before you accept. The download goes to _local/ci-shots/pr<NN>/ (or run-<run id>/
// with --run), the folder _local/README.md names for CI screenshots, and replaces an earlier download of the same one.
// Fetching the editor's screenshots clears only the editor's own files in that folder, so an earlier --birdseye download in its birdseye/ subfolder stays.
// It needs the GitHub CLI (gh), signed in to an account that can read the repository.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const WORKFLOW = "e2e.yml";
const usage = "Usage: npm run screenshots:fetch [-- <pull request number> | -- --run <run id>] [--birdseye] [--accept | --accept-all]";

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const accept = flag("--accept"), acceptAll = flag("--accept-all"), birdseye = flag("--birdseye");
const ARTIFACT = birdseye ? "e2e-birdseye" : "e2e-screenshots", REF = birdseye ? "e2e/reference/birdseye" : "e2e/reference";
let runId = null, folder = null;
const runAt = args.indexOf("--run");
if (runAt >= 0) { runId = args[runAt + 1]; args.splice(runAt, 2); }
const pr = args.shift();
if (args.length || (accept && acceptAll) || (runAt >= 0 && !/^\d+$/.test(runId || "")) || (pr && !/^\d+$/.test(pr))) stop(usage);

function stop(msg) { console.error(msg); process.exit(1); }
function gh(cmd) {
  try { return execFileSync("gh", cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { stop("gh " + cmd.join(" ") + " failed:\n" + (e.stderr || e.message).trim()); }
}

// Find the run: the newest Browser tests run on the pull request's head commit. An older commit's run is never used,
// because its screenshots would not show the code that is about to be committed.
if (!runId) {
  const view = JSON.parse(gh(["pr", "view", ...(pr ? [pr] : []), "--json", "number,headRefOid"]));
  const runs = JSON.parse(gh(["run", "list", "--workflow", WORKFLOW, "--commit", view.headRefOid,
    "--json", "databaseId,status,conclusion,createdAt", "--limit", "20"]));
  runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!runs.length) stop(`Pull request ${view.number} has no Browser tests run on its head commit ${view.headRefOid.slice(0, 7)}. ` +
    "The workflow skips pull requests that change only docs; start it by hand from the Actions tab if you need one.");
  runId = String(runs[0].databaseId);
  folder = "pr" + view.number;
  console.log(`Pull request ${view.number}, head ${view.headRefOid.slice(0, 7)}: Browser tests run ${runId}`);
}

const run = JSON.parse(gh(["run", "view", runId, "--json", "status,conclusion,headSha,workflowName,url"]));
if (run.workflowName !== "Browser tests") stop(`Run ${runId} is "${run.workflowName}", not "Browser tests".`);
if (run.status !== "completed") stop(`Run ${runId} is still ${run.status}. Wait for it to finish: ${run.url}`);
if (run.conclusion === "cancelled") stop(`Run ${runId} was cancelled, usually by a newer push. Fetch the newer run instead.`);
console.log(`Run ${runId} on ${run.headSha.slice(0, 7)} finished: ${run.conclusion}`);

const base = path.join("_local", "ci-shots", folder || "run-" + runId);
const dir = birdseye ? path.join(base, "birdseye") : base; // the editor's pictures replace an earlier download of the same one; the Bird's-eye ones sit beside them
if (birdseye) fs.rmSync(dir, { recursive: true, force: true });
else if (fs.existsSync(base)) for (const e of fs.readdirSync(base)) if (e !== "birdseye") fs.rmSync(path.join(base, e), { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
gh(["run", "download", runId, "-n", ARTIFACT, "-D", dir]);
console.log("Downloaded " + ARTIFACT + " to " + dir);

const diffDir = path.join(dir, "diff");
const differing = fs.existsSync(diffDir) ? fs.readdirSync(diffDir).filter((f) => f.endsWith(".png")).sort() : [];
// A Bird's-eye picture with no reference yet fails the comparison without a diff image, so it is listed (and accepted) as well.
const fresh = birdseye ? JSON.parse(fs.readFileSync("e2e/birdseye-shots.json", "utf8")).map((s) => s.file).filter((f) => fs.existsSync(path.join(dir, f)) && !fs.existsSync(path.join(REF, f))) : [];
// A picture whose size changed also fails the comparison without a diff image (a diff needs two pictures of one size), so it is listed and accepted as well.
const pngSize = (f) => { const b = fs.readFileSync(f); return b.readUInt32BE(16) + "x" + b.readUInt32BE(20); }; // the IHDR chunk: width, then height
const resized = birdseye ? JSON.parse(fs.readFileSync("e2e/birdseye-shots.json", "utf8")).map((s) => s.file).filter((f) => fs.existsSync(path.join(dir, f)) && fs.existsSync(path.join(REF, f)) && pngSize(path.join(dir, f)) !== pngSize(path.join(REF, f))) : [];
if (resized.length) {
  console.log(`\n${resized.length} picture(s) changed size from their reference image. Look at each one before you accept it:`);
  for (const f of resized) console.log("  " + path.join(dir, f) + "   was " + pngSize(path.join(REF, f)) + ", now " + pngSize(path.join(dir, f)));
}
if (fresh.length) {
  console.log(`\n${fresh.length} picture(s) have no reference image yet. Look at each one before you accept it:`);
  for (const f of fresh) console.log("  " + path.join(dir, f));
}
if (differing.length) {
  console.log(`\n${differing.length} screenshot(s) differ from their reference images. Look at each diff image (changed pixels in red):`);
  for (const f of differing) console.log("  " + path.join(diffDir, f) + "   new screenshot: " + path.join(dir, f));
} else if (!fresh.length && !resized.length) {
  console.log("\nNo screenshot differs from its reference image.");
  if (run.conclusion === "failure") console.log("The run failed for another reason: read its log before accepting anything. " + run.url);
}

if (acceptAll) {
  console.log("\nAccepting all compared screenshots:");
  execFileSync(process.execPath, ["e2e/compare-screenshots.mjs", ...(birdseye ? ["--set", "birdseye"] : []), "--accept", dir], { stdio: "inherit" });
} else if (accept) {
  const toAccept = [...differing, ...fresh, ...resized];
  if (!toAccept.length) { console.log("\nNothing to accept."); process.exit(0); }
  console.log("\nAccepting the screenshots that differ" + (fresh.length ? " or are new" : "") + (resized.length ? " or changed size" : "") + ":");
  for (const f of toAccept) {
    const src = path.join(dir, f);
    if (!fs.existsSync(src)) stop("missing " + src + " in the artifact; accept nothing and read the run's log: " + run.url);
  }
  fs.mkdirSync(REF, { recursive: true });
  for (const f of toAccept) { fs.copyFileSync(path.join(dir, f), path.join(REF, f)); console.log("accepted " + f); }
} else if (differing.length || fresh.length || resized.length) {
  console.log("\nIf every change is one you meant, run the same command again with --accept, then commit " + REF + "/.");
}
