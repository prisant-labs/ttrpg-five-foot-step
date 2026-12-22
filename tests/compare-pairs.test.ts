// Proves the pair mode of e2e/compare-screenshots.mjs (the gather job's old-build-against-Vite-build check): it passes 18 identical pairs, and it
// fails, with a diff image, on a one-channel difference of one pixel, on a missing image on either side, and on a size change.
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
// pngjs ships no types and the project adds no @types package, so it is loaded untyped.
const { PNG } = createRequire(import.meta.url)("pngjs");

const script = path.resolve(__dirname, "../e2e/compare-screenshots.mjs");
const files = [...fs.readFileSync(script, "utf8").matchAll(/\{ file: "([^"]+\.png)"/g)].map((m) => m[1]);

function png(w: number, h: number, tweak?: (d: Buffer) => void): Buffer {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < p.data.length; i += 4) { p.data[i] = i % 251; p.data[i + 1] = 90; p.data[i + 2] = 30; p.data[i + 3] = 255; }
  if (tweak) tweak(p.data);
  return PNG.sync.write(p);
}
function pair(a: string, b: string) {
  return spawnSync(process.execPath, [script, "--pair", a, b], { encoding: "utf8" });
}

let root: string, oldDir: string, viteDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-pairs-"));
  oldDir = path.join(root, "old"); viteDir = path.join(root, "vite");
  fs.mkdirSync(oldDir); fs.mkdirSync(viteDir);
  for (const f of files) { fs.writeFileSync(path.join(oldDir, f), png(8, 8)); fs.writeFileSync(path.join(viteDir, f), png(8, 8)); }
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("compare-screenshots.mjs --pair", () => {
  it("lists 18 screenshots", () => expect(files.length).toBe(18));
  it("passes when every pair is identical", () => {
    const r = pair(oldDir, viteDir);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("All 18 screenshot pairs are identical");
  });
  it("fails on a difference of one channel of one pixel, names the pair and writes a diff image", () => {
    fs.writeFileSync(path.join(viteDir, files[3]), png(8, 8, (d: Buffer) => { d[2] += 1; }));
    const r = pair(oldDir, viteDir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(files[3]);
    expect(r.stderr).toContain("1 pixels differ");
    expect(fs.existsSync(path.join(oldDir, "diff", "vite-vs-old", files[3]))).toBe(true);
  });
  it("fails when an image is missing on either side", () => {
    fs.rmSync(path.join(viteDir, files[0]));
    expect(pair(oldDir, viteDir).status).toBe(1);
    fs.writeFileSync(path.join(viteDir, files[0]), png(8, 8));
    fs.rmSync(path.join(oldDir, files[1]));
    const r = pair(oldDir, viteDir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(files[1]);
  });
  it("fails when the sizes differ", () => {
    fs.writeFileSync(path.join(viteDir, files[5]), png(8, 9));
    const r = pair(oldDir, viteDir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("size differs");
  });
});

describe("compare-screenshots.mjs --pair, the fps readout", () => {
  const big = (tweak?: (d: Buffer) => void) => {
    const p = new PNG({ width: 1440, height: 320 });
    for (let i = 0; i < p.data.length; i += 4) { p.data[i] = 40; p.data[i + 1] = 40; p.data[i + 2] = 40; p.data[i + 3] = 255; }
    if (tweak) tweak(p.data);
    return PNG.sync.write(p);
  };
  const at = (x: number, y: number) => (d: Buffer) => { d[(y * 1440 + x) * 4] = 255; };
  beforeEach(() => { for (const f of files) { fs.writeFileSync(path.join(oldDir, f), big()); fs.writeFileSync(path.join(viteDir, f), big()); } });
  it("ignores a change inside the fps box of a first-person shot", () => {
    fs.writeFileSync(path.join(viteDir, "d1-fp-start.png"), big(at(1390, 280)));
    expect(pair(oldDir, viteDir).status).toBe(0);
  });
  it("still fails on a change just outside the fps box of a first-person shot", () => {
    fs.writeFileSync(path.join(viteDir, "d1-fp-start.png"), big(at(1390, 299)));
    expect(pair(oldDir, viteDir).status).toBe(1);
  });
  it("does not ignore the same place in a shot that is not first person", () => {
    fs.writeFileSync(path.join(viteDir, "a1-picker.png"), big(at(1390, 280)));
    expect(pair(oldDir, viteDir).status).toBe(1);
  });
});
