// Proof tool M1, moved-lines mode: scripts/check-move.mjs --moved (the logic is in scripts/lib/moved-lines.mjs). Each test runs the real script on temp files.
// The old file at the baseline is a file of its own (--old-at-baseline), so no test needs git. Every planted defect is one edit to a split that passes,
// and each failing test checks that the rule it plants is named in the output and that the rules it does not plant are not.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-move.mjs");
const temps: string[] = [];
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

// The old file: two imports, then a header of three init lines, a table of six lines, and a tail.
const OLD = [
  'import { a } from "./a";',
  'import { b } from "./b";',
  "",
  "let counter = 0;",
  "counter += 1;",
  "const TABLE = [",
  "  { id: 1 },",
  "  { id: 2 },",
  "];",
  "function tail() { return TABLE.length; }",
  "export { tail };",
];
const MOVED = ["let counter = 0;", "counter += 1;", "const TABLE = [", "  { id: 1 },", "  { id: 2 },", "];"];
// The old file after a correct split: the moved lines gone, one import added.
const OLD_NOW = ['import { a } from "./a";', 'import { b } from "./b";', 'import { TABLE } from "./new";', "", "function tail() { return TABLE.length; }", "export { tail };"];
const NEW = ['import type { T } from "./t";', "", ...MOVED, "", "export { TABLE };"];

interface Setup { old: string[]; now: string[]; news: string[][]; edits?: unknown[]; dedent?: number }
function run({ old, now, news, edits, dedent }: Setup) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-moved-"));
  temps.push(dir);
  const w = (name: string, lines: string[]) => { const f = path.join(dir, name); fs.writeFileSync(f, lines.join("\n") + "\n"); return f; };
  const base = w("old-at-baseline.ts", old), cur = w("old.ts", now);
  const newFiles = news.map((lines, i) => w(`new${i}.ts`, lines));
  const args = ["--moved", cur, ...newFiles, "--old-at-baseline", base];
  if (dedent !== undefined) args.push("--dedent", String(dedent));
  if (edits) {
    const json = JSON.stringify(edits).split("__NEW0__").join(JSON.stringify(newFiles[0] ?? "").slice(1, -1)).split("__NEW1__").join(JSON.stringify(newFiles[1] ?? "").slice(1, -1));
    args.push("--edits", w("edits.json", [json]));
  }
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const base = (): Setup => ({ old: OLD, now: OLD_NOW, news: [NEW] });
const only = (out: string, rule: string) => {
  expect(out).toContain(`rule ${rule}:`);
  for (const other of ["a", "b", "c", "d"].filter((x) => x !== rule)) expect(out).not.toContain(`rule ${other}:`);
};

describe("check:move --moved", { timeout: 30_000 }, () => {
  it("passes a clean split", () => {
    const r = run(base());
    expect(r.out).toContain("check:move --moved passed");
    expect(r.code).toBe(0);
  });

  it("passes a split into two new files whose lines alternate in the old file", () => {
    const old = ["let x = 1;", "let y = 2;", "x += 1;", "y += 1;", "export { x, y };"];
    const now = ['import { x, y } from "./n";', "export { x, y };"];
    const r = run({ old, now, news: [["let x = 1;", "x += 1;", "export { x };"], ["let y = 2;", "y += 1;", "export { y };"]] });
    expect(r.out).toContain("check:move --moved passed");
    expect(r.code).toBe(0);
  });

  it("rule c: fails when a moved line is edited in the new file", () => {
    const news = [NEW.map((l) => (l === "counter += 1;" ? "counter += 2;" : l))];
    const r = run({ ...base(), news });
    expect(r.code).toBe(1);
    only(r.out, "c");
    expect(r.out).toContain("edited or dropped");
  });

  it("rule c: fails when two moved initialisation lines swap order (finding V-5)", () => {
    const swapped = ["counter += 1;", "let counter = 0;", ...MOVED.slice(2)];
    const r = run({ ...base(), news: [["", ...swapped, "", "export { TABLE };"]] });
    expect(r.code).toBe(1);
    only(r.out, "c");
    expect(r.out).toContain("out of order");
  });

  it("rule c: fails when a moved line is left behind in the old file", () => {
    const now = [...OLD_NOW.slice(0, 4), "counter += 1;", ...OLD_NOW.slice(4)];
    const r = run({ ...base(), now });
    expect(r.code).toBe(1);
    only(r.out, "c");
    expect(r.out).toContain("left behind in the old file");
  });

  it("rule c: fails when a moved line is dropped (in neither the new file nor the old one)", () => {
    const news = [NEW.filter((l) => l !== "  { id: 2 },")];
    const r = run({ ...base(), news });
    expect(r.code).toBe(1);
    only(r.out, "c");
  });

  it("rule c: fails when a line is duplicated in the new file", () => {
    const news = [[...NEW.slice(0, 3), "let counter = 0;", ...NEW.slice(3)]];
    const r = run({ ...base(), news });
    expect(r.code).toBe(1);
    only(r.out, "c");
  });

  it("rule d: fails when a non-import line is added to the old file", () => {
    const now = [...OLD_NOW, "const extra = 1;"];
    const r = run({ ...base(), now });
    expect(r.code).toBe(1);
    only(r.out, "d");
    expect(r.out).toContain("const extra = 1;");
  });

  it("rule a: fails when a new file has no body", () => {
    const r = run({ ...base(), news: [['import type { T } from "./t";', "", "export { TABLE };"]] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("rule a:");
  });

  describe("--dedent", () => {
    const old = ["function f() {", "  const a = 1;", "  const b = 2;", "  return a + b;", "}"];
    const news = [["const a = 1;", "const b = 2;", "export { a };"]];
    // The moved lines are lines 2 and 3 only, so line 4 stays: the old file loses two lines, indented by 2.
    const nowKeep = ["function f() {", "  return a + b;", "}"];

    it("passes when each moved line is its source line less n spaces", () => {
      const r = run({ old, now: nowKeep, news: [["const a = 1;", "const b = 2;", "export { a };"]], dedent: 2 });
      expect(r.out).toContain("check:move --moved passed");
      expect(r.code).toBe(0);
    });

    it("rule b: fails when a source line has fewer than n spaces", () => {
      const r = run({ old: ["function f() {", "  const a = 1;", " const b = 2;", "}"], now: ["function f() {", "}"], news, dedent: 2 });
      expect(r.code).toBe(1);
      only(r.out, "b");
      expect(r.out).toContain("fewer than 2 leading spaces");
    });

    it("rule b: fails when the moved block holds a template literal spanning lines", () => {
      const o = ["function f() {", "  const s = `one", "  two`;", "}"];
      const r = run({ old: o, now: ["function f() {", "}"], news: [["const s = `one", "two`;", "export { s };"]], dedent: 2 });
      expect(r.code).toBe(1);
      only(r.out, "b");
      expect(r.out).toContain("template literal");
    });

    it("passes a template literal on one line, and one with a nested expression, under --dedent", () => {
      const o = ["function f() {", "  const s = `one ${a + `x`} two`;", "}"];
      const r = run({ old: o, now: ["function f() {", "}"], news: [["const s = `one ${a + `x`} two`;", "export { s };"]], dedent: 2 });
      expect(r.out).toContain("check:move --moved passed");
      expect(r.code).toBe(0);
    });

    it("without --dedent a leading-space difference is a failure (byte for byte)", () => {
      const r = run({ old, now: nowKeep, news: [["const a = 1;", "const b = 2;", "export { a };"]] });
      expect(r.code).toBe(1);
      only(r.out, "c");
    });
  });

  describe("--edits", () => {
    // An old-file edit outside the moved block: line 10 changes in place.
    const editedNow = OLD_NOW.map((l) => (l === "function tail() { return TABLE.length; }" ? "function tail() { return TABLE.length + 1; }" : l));
    const entry = { line: 10, now: "function tail() { return TABLE.length; }", becomes: ["function tail() { return TABLE.length + 1; }"], why: "the tail counts one more" };

    it("fails an unlisted edit of an old-file line", () => {
      const r = run({ ...base(), now: editedNow });
      expect(r.code).toBe(1);
      expect(r.out).toContain("rule c:");
      expect(r.out).toContain("rule d:");
    });

    it("passes the same edit when it is listed", () => {
      const r = run({ ...base(), now: editedNow, edits: [entry] });
      expect(r.out).toContain("check:move --moved passed");
      expect(r.code).toBe(0);
    });

    it("rule d: fails a listed edit whose old text does not match", () => {
      const r = run({ ...base(), now: editedNow, edits: [{ ...entry, now: "function tail() {}" }] });
      expect(r.code).toBe(1);
      expect(r.out).toContain("rule d:");
    });

    it("passes a line added to a new file when it is listed, and fails it when it is not", () => {
      const news = [[...NEW.slice(0, -2), "const EXTRA = 1;", "", "export { TABLE };"]];
      expect(run({ ...base(), news }).code).toBe(1);
      const r = run({ ...base(), news, edits: [{ file: "__NEW0__", added: ["const EXTRA = 1;"], why: "a helper the table needs" }] });
      expect(r.out).toContain("check:move --moved passed");
      expect(r.code).toBe(0);
    });

    it("rule d: fails an entry with no reason", () => {
      const r = run({ ...base(), now: editedNow, edits: [{ ...entry, why: "" }] });
      expect(r.code).toBe(1);
      expect(r.out).toContain("rule d:");
    });
  });
});
