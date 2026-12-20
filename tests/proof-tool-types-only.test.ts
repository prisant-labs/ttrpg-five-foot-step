// Proof tool M3: scripts/check-types-only.mjs (npm run check:types-only). Each test runs the real script.
// The planted defect is made from the clean .ts fixture, so a pass and a fail differ by one edit.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-types-only.mjs");
const fixtures = path.join(repo, "tests", "fixtures", "proof-tools", "types-only");
const temps: string[] = [];

function copyTs(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-types-"));
  temps.push(dir);
  fs.copyFileSync(path.join(fixtures, "sample.ts"), path.join(dir, "sample.ts"));
  return path.join(dir, "sample.ts");
}
function run(ts: string, extra: string[] = []) {
  const r = spawnSync(process.execPath, [script, ts, "--original", path.join(fixtures, "sample.js"), ...extra], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function replaceOnce(file: string, from: string, to: string) {
  const text = fs.readFileSync(file, "utf8");
  expect(text).toContain(from); // a planted defect that changed nothing would prove nothing
  fs.writeFileSync(file, text.replace(from, to));
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:types-only (M3)", { timeout: 30_000 }, () => {
  it("passes a conversion that added only types", () => {
    const r = run(path.join(fixtures, "sample.ts"));
    expect(r.out).toContain("check:types-only passed");
    expect(r.code).toBe(0);
  });

  it("fails on one added ?? 0, and says where", () => {
    const ts = copyTs();
    replaceOnce(ts, "return w * unit * (h * unit);", "return w * unit * (h * unit) ?? 0;");
    const r = run(ts);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/FAILED/);
    expect(r.out).toMatch(/\bat \//);
  });

  it("fails when a value changes", () => {
    const ts = copyTs();
    replaceOnce(ts, "const unit: number = 5;", "const unit: number = 6;");
    expect(run(ts).code).toBe(1);
  });

  it("fails on syntax that produces code, such as an enum", () => {
    const ts = copyTs();
    fs.appendFileSync(ts, "export enum Size { Small, Large }\n");
    const r = run(ts);
    expect(r.code).toBe(1);
    // Strip mode refuses an enum outright. Transform mode would turn it into code and fail later, as a syntax-tree difference instead.
    expect(r.out).toContain("Node cannot strip its types");
    expect(r.out).toMatch(/enum is not supported in strip-only mode/);
  });

  it("passes a change listed in an allow-file, and the real allow-file lists nothing", () => {
    const ts = copyTs();
    replaceOnce(ts, "const unit: number = 5;", "const unit: number = 6;");
    const allow = path.join(path.dirname(ts), "allow.json");
    const paths = [...run(ts).out.matchAll(/ at (\/\S+?):/g)].map((m) => m[1]); // a changed number differs in value and in raw text
    expect(paths.length).toBeGreaterThan(0);
    fs.writeFileSync(allow, JSON.stringify({ entries: paths.map((p) => ({ file: ts.split(path.sep).join("/"), path: p, reason: "test" })) }));
    expect(run(ts, ["--allow", allow]).code).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(repo, "scripts", "check-types-only.allow.json"), "utf8")).entries).toEqual([]);
  });
});
