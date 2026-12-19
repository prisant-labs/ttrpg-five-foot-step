// SPIKE ONLY (criterion S-B4, Windows half). Compares the 18 reference screenshots of two e2e/out folders, build against build.
// The names come from e2e/reference/. Pixels are compared exactly (pixelmatch threshold 0) and with the suite's own threshold (0.1).
//   node scripts/spike-shot-compare.mjs <folderA> <folderB>
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
const [A, B] = process.argv.slice(2);
const names = fs.readdirSync("e2e/reference").filter((f) => f.endsWith(".png")).sort();
let exact = 0, close = 0, bad = 0;
for (const f of names) {
  const pa = path.join(A, f), pb = path.join(B, f);
  if (!fs.existsSync(pa) || !fs.existsSync(pb)) { console.log("MISSING " + f + (fs.existsSync(pa) ? "" : " in A") + (fs.existsSync(pb) ? "" : " in B")); bad++; continue; }
  const a = PNG.sync.read(fs.readFileSync(pa)), b = PNG.sync.read(fs.readFileSync(pb));
  if (a.width !== b.width || a.height !== b.height) { console.log("SIZE    " + f + " " + a.width + "x" + a.height + " vs " + b.width + "x" + b.height); bad++; continue; }
  const n0 = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0 });
  const n1 = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.1 });
  const pct = (100 * n0 / (a.width * a.height)).toFixed(4);
  if (n0 === 0) exact++; else if (n1 === 0) close++; else bad++;
  console.log((n0 === 0 ? "exact   " : n1 === 0 ? "near    " : "DIFFERS ") + f.padEnd(26) + n0 + " px at threshold 0 (" + pct + "%), " + n1 + " px at threshold 0.1");
}
console.log("compared " + names.length + ": " + exact + " byte-identical pixels, " + close + " within threshold 0.1, " + bad + " different or missing");
process.exitCode = bad ? 1 : 0;
