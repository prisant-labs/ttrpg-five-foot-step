// Proof tool M1: scripts/check-move.mjs (npm run check:move). Each test runs the real script.
// Fixtures: tests/fixtures/proof-tools/move/ holds a fake legacy tree (legacy-root/legacy/) and the modules cut from it (modules/).
// The planted defect is made from the clean module, so a pass and a fail differ by one edit.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-move.mjs");
const fixtures = path.join(repo, "tests", "fixtures", "proof-tools", "move");
const legacyRoot = path.join(fixtures, "legacy-root");
const temps: string[] = [];

function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-move-"));
  temps.push(dir);
  return dir;
}
function copyModules(): string {
  const dir = tmp();
  fs.cpSync(path.join(fixtures, "modules"), dir, { recursive: true });
  return dir;
}
function run(args: string[], cwd?: string) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", cwd });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function replaceOnce(file: string, from: string, to: string) {
  const text = fs.readFileSync(file, "utf8");
  expect(text).toContain(from); // a planted defect that changed nothing would prove nothing
  fs.writeFileSync(file, text.replace(from, to));
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:move (M1)", { timeout: 30_000 }, () => {
  it("passes a module whose body equals the legacy file (imports and export line removed)", () => {
    const r = run([path.join(fixtures, "modules", "sample.js"), "--legacy-root", legacyRoot]);
    expect(r.out).toContain("check:move passed");
    expect(r.code).toBe(0);
  });

  it("fails when one character of the body changes, and says where", () => {
    const dir = copyModules();
    replaceOnce(path.join(dir, "sample.js"), "const GRID = 5;", "const GRID = 6;");
    const r = run([path.join(dir, "sample.js"), "--legacy-root", legacyRoot]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/body line 2/);
    expect(r.out).toContain("const GRID = 6;");
  });

  it("fails when a body line is deleted", () => {
    const dir = copyModules();
    replaceOnce(path.join(dir, "sample.js"), "const Sample = { snap, label: \"sample\" };\n", "");
    expect(run([path.join(dir, "sample.js"), "--legacy-root", legacyRoot]).code).toBe(1);
  });

  it("fails when the module has no export line at the bottom", () => {
    const dir = copyModules();
    replaceOnce(path.join(dir, "sample.js"), "\nexport { Sample };\n", "\n");
    const r = run([path.join(dir, "sample.js"), "--legacy-root", legacyRoot]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/export line/);
  });
});

describe("check:move allow entry for S3 (the end of legacy/08-io.js)", { timeout: 30_000 }, () => {
  const withMain = () => {
    const root = tmp();
    fs.mkdirSync(path.join(root, "src", "editor"), { recursive: true });
    fs.copyFileSync(path.join(fixtures, "modules", "main.js"), path.join(root, "src", "editor", "main.js"));
    return root;
  };

  it("passes io.js without the five moved lines and the closing line, when main.js holds the moved lines verbatim", () => {
    const root = withMain();
    const r = run([path.join(fixtures, "modules", "io.js"), "--legacy-root", legacyRoot, "--root", root]);
    expect(r.out).toContain("5 moved lines found verbatim in src/editor/main.js");
    expect(r.code).toBe(0);
  });

  it("fails when src/editor/main.js does not exist, so the removed lines are not anywhere", () => {
    const root = tmp(); // an empty folder: no src/editor/main.js
    const r = run([path.join(fixtures, "modules", "io.js"), "--legacy-root", legacyRoot, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/allow entry S3-io-tail: src\/editor\/main\.js does not exist/);
  });

  it("fails when the end of the legacy file is not the lines the entry removes", () => {
    const root = withMain();
    const legacy = tmp();
    fs.cpSync(legacyRoot, legacy, { recursive: true });
    replaceOnce(path.join(legacy, "legacy", "08-io.js"), "if (hot && typeof hot.ready", "if (hot && typeof hot.Ready");
    const r = run([path.join(fixtures, "modules", "io.js"), "--legacy-root", legacy, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/are not the lines the entry removes/);
  });

  it("fails when one character of a moved line differs in main.js", () => {
    const root = withMain();
    replaceOnce(path.join(root, "src", "editor", "main.js"), "hot.ready(start)", "hot.ready(Start)");
    const r = run([path.join(fixtures, "modules", "io.js"), "--legacy-root", legacyRoot, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/does not hold these lines verbatim/);
  });

  it("fails when io.js still carries the moved lines (they would be run twice)", () => {
    const root = withMain();
    const dir = copyModules();
    replaceOnce(path.join(dir, "io.js"), "export { IO, start };", "window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };\nexport { IO, start };");
    expect(run([path.join(dir, "io.js"), "--legacy-root", legacyRoot, "--root", root]).code).toBe(1);
  });

  it("the allow-file holds exactly the one entry, and the types-only allow-file is empty", () => {
    const move = JSON.parse(fs.readFileSync(path.join(repo, "scripts", "check-move.allow.json"), "utf8"));
    expect(move.entries.map((e: { id: string }) => e.id)).toEqual(["S3-io-tail"]);
    const types = JSON.parse(fs.readFileSync(path.join(repo, "scripts", "check-types-only.allow.json"), "utf8"));
    expect(types.entries).toEqual([]);
  });
});

// The real legacy/08-io.js at the freeze commit. Skipped where that commit is not in the clone (a shallow clone).
const FREEZE = "ee81ceb4c467ec8165da6dca48f2f5a71283e0f4";
const haveFreeze = spawnSync("git", ["cat-file", "-e", FREEZE + "^{commit}"], { cwd: repo }).status === 0;
describe.skipIf(!haveFreeze)("check:move on the real legacy/08-io.js at the freeze commit", () => {
  it("accepts a module made from it by cutting the allowed tail, and rejects a changed character", () => {
    const real = spawnSync("git", ["show", `${FREEZE}:legacy/08-io.js`], { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout;
    const lines = real.replace(/\s+$/, "").split("\n");
    const body = lines.slice(0, lines.length - 6).join("\n");
    const moved = lines.slice(lines.length - 6, lines.length - 1).join("\n");
    const root = tmp();
    fs.mkdirSync(path.join(root, "src", "editor"), { recursive: true });
    fs.writeFileSync(path.join(root, "src", "editor", "main.js"), 'import { start } from "./io.js";\n' + moved + "\n");
    const io = path.join(root, "src", "editor", "io.js");
    fs.writeFileSync(io, 'import { Model } from "./model.js";\n\n' + body + "\n\nexport { IO };\n");
    const args = [io, "--baseline", FREEZE, "--from", "legacy/08-io.js", "--root", root];
    const ok = run(args);
    expect(ok.out).toContain("check:move passed");
    expect(ok.code).toBe(0);
    fs.writeFileSync(io, fs.readFileSync(io, "utf8").replace("IO.markClean(", "IO.markClear("));
    expect(run(args).code).toBe(1);
  });
});
