// K1 licence check: scripts/check-licences.mjs reads installed packages and fails on a licence outside the allowed list.
// The fixture node_modules is written into a temporary folder at test time, because a node_modules folder inside the repository is gitignored.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-licences.mjs");
const temps: string[] = [];

type Pkg = { name: string; version: string; fields: Record<string, unknown> };

function makeRoot(packages: Pkg[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-lic-"));
  temps.push(root);
  for (const p of packages) {
    const dir = path.join(root, "node_modules", ...p.name.split("/"));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: p.name, version: p.version, ...p.fields }));
  }
  return root;
}
// package-lock.json marks a package that only the build uses with "dev": true.
function writeLock(root: string, dev: Record<string, boolean>): void {
  const packages = Object.fromEntries(Object.entries(dev).map(([name, isDev]) => [`node_modules/${name}`, isDev ? { dev: true } : {}]));
  fs.writeFileSync(path.join(root, "package-lock.json"), JSON.stringify({ packages }));
}
function writeAllow(root: string, allowed: unknown[]): string {
  const file = path.join(root, "allow.json");
  fs.writeFileSync(file, JSON.stringify({ allowed }));
  return file;
}
function run(root: string, allow?: string) {
  // With no allow-file given, point at one that does not exist, so the repository's real allow-file never changes a result.
  const r = spawnSync(process.execPath, [script, "--root", root, "--allow", allow ?? path.join(root, "none.json")], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

const fixture: Pkg[] = [
  { name: "good-mit", version: "1.0.0", fields: { license: "MIT" } },
  { name: "bad-gpl", version: "2.0.0", fields: { license: "GPL-2.0-only" } },
  { name: "bad-none", version: "3.0.0", fields: {} },
  { name: "@scope/dual", version: "4.0.0", fields: { license: "(MIT OR GPL-3.0)" } },
];

describe("check-licences (K1)", { timeout: 30_000 }, () => {
  it("fails naming exactly the GPL package and the unlicensed package", () => {
    const r = run(makeRoot(fixture));
    expect(r.code).toBe(1);
    expect(r.out).toContain("bad-gpl@2.0.0: GPL-2.0-only");
    expect(r.out).toContain("bad-none@3.0.0: (no licence field)");
    expect(r.out).not.toContain("good-mit");
    expect(r.out).not.toContain("@scope/dual");
    expect(r.out).toContain("2 installed package(s)");
  });

  it("passes when every package is allowed, including an OR expression and the older licenses array", () => {
    const r = run(makeRoot([
      fixture[0],
      fixture[3],
      { name: "old-array", version: "1.0.0", fields: { licenses: [{ type: "MIT", url: "x" }] } },
      { name: "apache-exc", version: "1.0.0", fields: { license: "Apache-2.0 WITH LLVM-exception" } },
    ]));
    expect(r.out).toContain("Licence check passed");
    expect(r.code).toBe(0);
  });

  it("reads a nested package and fails on its licence", () => {
    const root = makeRoot([{ name: "outer", version: "1.0.0", fields: { license: "MIT" } }]);
    const nested = path.join(root, "node_modules", "outer", "node_modules", "inner");
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, "package.json"), JSON.stringify({ name: "inner", version: "0.1.0", license: "AGPL-3.0-only" }));
    const r = run(root);
    expect(r.code).toBe(1);
    expect(r.out).toContain("inner@0.1.0: AGPL-3.0-only");
  });

  it("does not let an AND expression through when one side is not allowed", () => {
    const r = run(makeRoot([{ name: "both", version: "1.0.0", fields: { license: "MIT AND GPL-3.0-only" } }]));
    expect(r.code).toBe(1);
    expect(r.out).toContain("both@1.0.0");
  });

  it("lets an allow-file entry with an empty owner_yes through, and says it waits for the owner", () => {
    const root = makeRoot([fixture[1]]);
    writeLock(root, { "bad-gpl": true });
    const r = run(root, writeAllow(root, [{ name: "bad-gpl", licence: "GPL-2.0-only", owner_yes: "" }]));
    expect(r.code).toBe(0);
    expect(r.out).toContain("WAITING FOR OWNER: bad-gpl@2.0.0");
  });

  it("lets every version of an approved build tool through while its licence stays the same", () => {
    for (const version of ["2.0.0", "3.1.0"]) {
      const root = makeRoot([{ ...fixture[1], version }]);
      writeLock(root, { "bad-gpl": true });
      const r = run(root, writeAllow(root, [{ name: "bad-gpl", licence: "GPL-2.0-only", owner_yes: "yes" }]));
      expect(r.code).toBe(0);
      expect(r.out).toContain("0 waiting for the owner");
    }
  });

  it("fails when an approved build tool changes its licence", () => {
    const root = makeRoot([fixture[1]]);
    writeLock(root, { "bad-gpl": true });
    const r = run(root, writeAllow(root, [{ name: "bad-gpl", licence: "MPL-2.0", owner_yes: "yes" }]));
    expect(r.code).toBe(1);
    expect(r.out).toContain("bad-gpl@2.0.0: GPL-2.0-only");
  });

  it("fails when an approved build tool is no longer a development dependency, or there is no lockfile to say so", () => {
    const root = makeRoot([fixture[1]]);
    const allow = writeAllow(root, [{ name: "bad-gpl", licence: "GPL-2.0-only", owner_yes: "yes" }]);
    expect(run(root, allow).code).toBe(1);
    writeLock(root, { "bad-gpl": false });
    const r = run(root, allow);
    expect(r.code).toBe(1);
    expect(r.out).toContain("approved for build tools only");
  });

  it("exits 2 when there is no node_modules", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-lic-"));
    temps.push(root);
    expect(run(root).code).toBe(2);
  });
});
