// Proof tool M2: scripts/check-imports.mjs (npm run check:imports), with oxlint behind it.
// Each test runs the real script on a fixture. The planted defects are made from the clean fixture, so a pass and a fail differ by one edit.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-imports.mjs");
const clean = path.join(repo, "tests", "fixtures", "proof-tools", "imports", "clean");
const temps: string[] = [];

function copyFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-imports-"));
  temps.push(dir);
  for (const f of fs.readdirSync(clean)) fs.copyFileSync(path.join(clean, f), path.join(dir, f));
  return dir;
}
function check(dir: string) {
  const r = spawnSync(process.execPath, [script, "--root", dir, "."], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function edit(dir: string, file: string, fn: (text: string) => string) {
  const p = path.join(dir, file);
  const before = fs.readFileSync(p, "utf8");
  const after = fn(before);
  expect(after).not.toBe(before); // a planted defect that changed nothing would prove nothing
  fs.writeFileSync(p, after);
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:imports (M2)", () => {
  it("passes the clean fixture", () => {
    const r = check(clean);
    expect(r.out).toContain("check:imports passed: 2 modules");
    expect(r.code).toBe(0);
  });

  it("fails when the History import is removed, and names History", () => {
    const dir = copyFixture();
    edit(dir, "editor.js", (t) => t.replace('import { History } from "./history.js";\n', ""));
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/FAIL editor\.js/);
    expect(r.out).toMatch(/History/);
  });

  it("fails on a free browser name that is not on the list", () => {
    const dir = copyFixture();
    edit(dir, "editor.js", (t) => t + "export const wide = () => matchMedia('(min-width: 1px)').matches;\n");
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/matchMedia/);
  });

  it("fails on a browser global kept off the list on purpose (sessionStorage)", () => {
    const dir = copyFixture();
    edit(dir, "editor.js", (t) => t + "export const s = () => sessionStorage.getItem('x');\n");
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/sessionStorage/);
  });
});

describe("oxlint globals list (M2 rule that matters)", () => {
  it("names no section-owned name, computed from the legacy section files", () => {
    const run = spawnSync(process.execPath, [path.join(repo, "scripts", "lib", "section-names.mjs")], { cwd: repo, encoding: "utf8" });
    const owned: string[] = JSON.parse(run.stdout);
    // The computation must see the names the plan calls out, or it is reading the wrong files.
    for (const n of ["Model", "Library", "History", "Editor", "Render2D", "Raycaster", "Generators", "UI", "IO", "Bus", "TOOLS"]) expect(owned).toContain(n);
    const config = JSON.parse(fs.readFileSync(path.join(repo, "config", "oxlintrc.json"), "utf8"));
    const globals = Object.keys(config.globals);
    expect(globals.length).toBeGreaterThan(10);
    expect(globals.filter((g) => owned.includes(g))).toEqual([]);
    expect(config.env).toEqual({ builtin: true });
    expect(config.rules["no-undef"]).toBe("error");
  });
});
