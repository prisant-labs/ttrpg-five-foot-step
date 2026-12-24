// Proof tool P5: scripts/check-size.mjs (npm run check:size). Each test runs the real script on a fixture build folder.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-size.mjs");
const built = path.join(repo, "tests", "fixtures", "proof-tools", "size", "built");
const bundle = fs.statSync(path.join(built, "assets", "index-abc123.js")).size;
const temps: string[] = [];

function budgetFile(budget: object): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-size-"));
  temps.push(dir);
  const file = path.join(dir, "budget.json");
  fs.writeFileSync(file, JSON.stringify(budget));
  return file;
}
function run(budget: object) {
  const r = spawnSync(process.execPath, [script, "--budget", budgetFile(budget), built], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:size (P5)", { timeout: 30_000 }, () => {
  it("with no budgets, prints raw, gzip and brotli sizes and passes", () => {
    const r = run({ entries: {}, total: {} });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/assets\/index-abc123\.js\s+raw\s+\d+\s+gzip\s+\d+\s+brotli\s+\d+/);
    expect(r.out).toContain("holds no budgets yet");
  });

  it("the real size-budget.json holds a limit for the bundle and the page of the editor and of the town editor, for the worker that makes towns, for the maker of battle maps, and for the total", () => {
    const real = JSON.parse(fs.readFileSync(path.join(repo, "size-budget.json"), "utf8"));
    expect(Object.keys(real.entries).sort()).toEqual(["assets/index-*.js", "assets/town-*.js", "assets/town-interiors-*.js", "assets/town-maker-*.js", "index.html", "town/index.html"]);
    for (const e of Object.values(real.entries) as Record<string, number>[]) expect(Object.keys(e).sort()).toEqual(["brotli", "gzip", "raw"]);
    expect(Object.keys(real.total).sort()).toEqual(["brotli", "gzip", "raw"]);
  });

  it("passes when every file and the total are within budget", () => {
    const r = run({ entries: { "assets/index-*.js": { raw: bundle, gzip: bundle } }, total: { raw: bundle + 1000 } });
    expect(r.out).toContain("every file is within its budget");
    expect(r.code).toBe(0);
  });

  it("fails when a budget is one byte smaller than the file, and names the file", () => {
    const r = run({ entries: { "assets/index-*.js": { raw: bundle - 1 } } });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/assets\/index-abc123\.js: raw \d+ is over its budget of \d+ by 1/);
  });

  it("fails when gzip is over its budget, and when the total is over", () => {
    expect(run({ entries: { "assets/index-*.js": { gzip: 10 } } }).code).toBe(1);
    expect(run({ total: { brotli: 10 } }).code).toBe(1);
  });

  it("fails when a budget entry matches no file", () => {
    const r = run({ entries: { "assets/renamed-*.js": { raw: 1e9 } } });
    expect(r.code).toBe(1);
    expect(r.out).toContain("matches no file");
  });
});
