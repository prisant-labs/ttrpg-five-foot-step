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

// The old file: three imports, then a header of three init lines, a table of six lines, and a tail. A new file may import only what the old file imported
// (R1.9 X1, second review), so the type import of T is here for the new file's import block; the old file drops it and puts a blank line in its place.
const OLD = [
  'import { a } from "./a";',
  'import { b } from "./b";',
  'import type { T } from "./t";',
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
const OLD_NOW = ['import { a } from "./a";', 'import { b } from "./b";', 'import { TABLE } from "./new0";', "", "function tail() { return TABLE.length; }", "export { tail };"];
const NEW = ['import type { T } from "./t";', "", ...MOVED, "", "export { TABLE };"];

// names gives a new file another path under the temp folder (a subfolder, say); extra is more command-line arguments.
interface Setup { old: string[]; now: string[]; news: string[][]; edits?: unknown[]; dedent?: number; dedentFiles?: Record<number, number>; runs?: number; names?: string[]; extra?: string[] }
function run({ old, now, news, edits, dedent, dedentFiles, runs, names, extra }: Setup) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-moved-"));
  temps.push(dir);
  const w = (name: string, lines: string[]) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lines.join("\n") + "\n"); return f; };
  const base = w("old-at-baseline.ts", old), cur = w("old.ts", now);
  const newFiles = news.map((lines, i) => w(names?.[i] ?? `new${i}.ts`, lines));
  const args = ["--moved", cur, ...newFiles, "--old-at-baseline", base];
  if (dedent !== undefined) args.push("--dedent", String(dedent));
  for (const [i, n] of Object.entries(dedentFiles ?? {})) args.push("--dedent-file", `${newFiles[Number(i)]}=${n}`);
  if (runs !== undefined) args.push("--runs", String(runs));
  if (extra) args.push(...extra);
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
    const now = ['import { x } from "./new0";', 'import { y } from "./new1";', "export { x, y };"];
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

  describe("review findings (R1.9 X1)", () => {
    const passes = (r: { out: string; code: number | null }) => { expect(r.out).toContain("check:move --moved passed"); expect(r.code).toBe(0); };
    const fails = (r: { out: string; code: number | null }, rule?: string) => { expect(r.code).toBe(1); if (rule) expect(r.out).toContain(`rule ${rule}:`); };

    describe("1. a moved block whose last line equals the kept line before it", () => {
      it("passes a function moved from between two functions that all end in a closing brace", () => {
        const old = ["function f() {", "  return 1;", "}", "function g() {", "  return 2;", "}", "function h() {", "  return 3;", "}"];
        const now = ['import { g } from "./new0";', "function f() {", "  return 1;", "}", "function h() {", "  return 3;", "}"];
        passes(run({ old, now, news: [["function g() {", "  return 2;", "}", "export { g };"]] }));
      });
      it("passes a table row that ends in a comma, between rows that end in a comma", () => {
        const old = ["const rows = [", "  {", "    id: 1,", "  },", "  {", "    id: 2,", "  },", "  {", "    id: 3,", "  },", "];"];
        const now = ['import { moved } from "./new0";', "const rows = [", "  {", "    id: 1,", "  },", "  {", "    id: 3,", "  },", "];"];
        const news = [["const moved = [", "  {", "    id: 2,", "  },", "];", "export { moved };"]];
        const edits = [{ file: "__NEW0__", added: ["const moved = ["], why: "wraps the moved row" }, { file: "__NEW0__", added: ["];"], why: "closes the wrapper" }];
        passes(run({ old, now, news, edits }));
      });
      it("passes when the run has blank lines at its edges and a blank line before it equals one after", () => {
        const old = ["function f() {}", "", "function g() {}", "", "function h() {}"];
        const now = ['import { g } from "./new0";', "function f() {}", "", "function h() {}"];
        passes(run({ old, now, news: [["function g() {}", "export { g };"]] }));
      });
      it("still fails a moved function that was edited", () => {
        const old = ["function f() {", "  return 1;", "}", "function g() {", "  return 2;", "}", "function h() {", "  return 3;", "}"];
        const now = ['import { g } from "./new0";', "function f() {", "  return 1;", "}", "function h() {", "  return 3;", "}"];
        fails(run({ old, now, news: [["function g() {", "  return 22;", "}", "export { g };"]] }), "c");
      });
    });

    describe("2. the import block is checked as imports", () => {
      const withHead = (head: string[]) => [[...head, "", ...MOVED, "", "export { TABLE };"]];
      it("rule a: fails a statement on the line of an import in a new file", () => {
        const r = run({ ...base(), news: withHead(['import a from "a"; globalThis.__evil = 1;']) });
        fails(r, "a");
        expect(r.out).toContain("shares its line");
      });
      it("fails a statement that follows a semicolon-less import in a new file", () => {
        const r = run({ ...base(), news: withHead(['import a from "a"', "globalThis.__evil = 1;"]) });
        fails(r);
        expect(r.out).toContain("__evil");
      });
      it("rule a: fails a multi-line import that holds a call", () => {
        fails(run({ ...base(), news: withHead(["import {", "  a,", "  evil(),", '} from "a";']) }), "a");
      });
      it("rule d: fails a statement on the line of an import that the old file gained", () => {
        const now = ['import { a } from "./a";', 'import { b } from "./b";', 'import { TABLE } from "./new0"; globalThis.__evil = 1;', "", ...OLD_NOW.slice(4)];
        const r = run({ ...base(), now });
        fails(r, "d");
        expect(r.out).toContain("shares its line");
      });
      it("passes comments between the imports of a new file", () => {
        passes(run({ ...base(), news: withHead(['import type { T } from "./t";', "// the second one", 'import { b } from "./b";']) }));
      });
    });

    describe("3. trailing export lines are checked", () => {
      const withTail = (tail: string[]) => [['import type { T } from "./t";', "", ...MOVED, "", ...tail]];
      it("passes export { names }; and export type { names }; of declared and imported names", () => {
        passes(run({ ...base(), news: withTail(["export { TABLE };", "export type { T };"]) }));
      });
      it.each([
        ["export const", "export const evil = 1;"],
        ["export function", "export function evil() {}"],
        ["export default", "export default TABLE;"],
        ["export * from", 'export * from "./other";'],
        ["a re-export with a source", 'export { TABLE } from "./other";'],
      ])("fails %s at the end of a new file", (_n, line) => {
        fails(run({ ...base(), news: withTail(["export { TABLE };", line]) }));
      });
      it("rule a: fails an export of a name that is neither declared nor imported", () => {
        const r = run({ ...base(), news: withTail(["export { TABLE, nothing };"]) });
        fails(r, "a");
        expect(r.out).toContain("nothing");
      });
      it("rule a: fails an export that shares its line with other code", () => {
        fails(run({ ...base(), news: withTail(["globalThis.__evil = 1; export { TABLE };"]) }), "a");
      });
    });

    describe("4. strings that dedent would change", () => {
      it("rule b: fails a regex with a backtick ahead of a template literal that spans lines", () => {
        const old = ["function f() {", "  const r = /`/, s = `x", "  y`;", "}"];
        const news = [["const r = /`/, s = `x", "y`;", "export { r, s };"]];
        const r = run({ old, now: ["function f() {", "}"], news, dedent: 2 });
        fails(r, "b");
        expect(r.out).toContain("template literal");
      });
      it("rule b: fails a string with a line continuation", () => {
        const old = ["function f() {", '  const s = "one \\', '  two";', "}"];
        const news = [["const s = \"one \\", 'two";', "export { s };"]];
        fails(run({ old, now: ["function f() {", "}"], news, dedent: 2 }), "b");
      });
      it("passes a regex with a backtick and a one-line template when nothing spans lines", () => {
        const old = ["function f() {", "  const r = /`/, s = `x`;", "}"];
        passes(run({ old, now: ["function f() {", "}"], news: [["const r = /`/, s = `x`;", "export { r, s };"]], dedent: 2 }));
      });
      it("passes a multi-line template without --dedent (nothing is changed)", () => {
        const old = ["function f() {", "  const s = `one", "  two`;", "}"];
        passes(run({ old, now: ["function f() {", "}"], news: [["  const s = `one", "  two`;", "export { s };"]] }));
      });
    });

    describe("5. imports added to and removed from the old file", () => {
      it("rule d: fails an import that is not from a new file", () => {
        const r = run({ ...base(), now: [...OLD_NOW.slice(0, 3), 'import { z } from "./z";', ...OLD_NOW.slice(3)] });
        fails(r, "d");
        expect(r.out).toContain("./z");
      });
      it("passes an import of a new file named with its .ts extension", () => {
        passes(run({ ...base(), now: OLD_NOW.map((l) => (l.includes("./new0") ? 'import { TABLE } from "./new0.ts";' : l)) }));
      });
      it("rule d: fails an import of a new file's name with another folder", () => {
        fails(run({ ...base(), now: OLD_NOW.map((l) => (l.includes("./new0") ? 'import { TABLE } from "./sub/new0";' : l)) }), "d");
      });
      it("passes the removal of an import with specifiers", () => {
        passes(run({ ...base(), now: OLD_NOW.filter((l) => !l.includes("./b")) }));
      });
      it("rule d: fails the removal of a side-effect import", () => {
        const old = ['import "./side";', ...OLD];
        const r = run({ old, now: OLD_NOW, news: [NEW] });
        fails(r, "d");
        expect(r.out).toContain("side-effect");
      });
    });

    describe("6. the report of the runs", () => {
      it("prints each run as old-file line numbers and the file it went to", () => {
        const r = run(base());
        passes(r);
        expect(r.out).toMatch(/run 1: .*old\.ts lines 4-9 \(6 lines\) -> .*new0\.ts/);
      });
      it("prints two runs of the old file separately, with their baseline line numbers", () => {
        const old = ["let a = 1;", "keep();", "let b = 2;", "export {};"];
        const r = run({ old, now: ['import { a, b } from "./new0";', "keep();", "export {};"], news: [["let a = 1;", "let b = 2;", "export { a, b };"]], runs: 2 });
        passes(r);
        expect(r.out).toMatch(/run 1: .*lines 1-1 /);
        expect(r.out).toMatch(/run 2: .*lines 3-3 /);
      });
      it("--runs fails when the number of runs differs", () => {
        const r = run({ ...base(), runs: 2 });
        fails(r, "c");
        expect(r.out).toContain("1 run(s)");
      });
      it("--runs passes when the number matches", () => {
        passes(run({ ...base(), runs: 1 }));
      });
    });

    describe("9. blank lines and line endings", () => {
      it("passes blank lines between the moved runs of a new file that the old file did not move", () => {
        const old = ["const a = 1;", "const k = 0;", "const b = 2;", "export { k };"];
        const now = ['import { a, b } from "./new0";', "const k = 0;", "export { k };"];
        passes(run({ old, now, news: [["const a = 1;", "", "const b = 2;", "export { a, b };"]] }));
      });
      it("passes a blank line added inside the old file's import block", () => {
        passes(run({ ...base(), now: [OLD_NOW[0], "", ...OLD_NOW.slice(1)] }));
      });
      it("rule d: fails a blank line added in the body of the old file", () => {
        fails(run({ ...base(), now: [...OLD_NOW.slice(0, 5), "", ...OLD_NOW.slice(5)] }), "d");
      });
      it("fails a CRLF new file and names CRLF", () => {
        const r = run({ ...base(), news: [NEW.map((l) => l + "\r")] });
        fails(r, "a");
        expect(r.out).toContain("CRLF");
      });
      it("fails a CRLF old file and names CRLF", () => {
        const r = run({ ...base(), now: OLD_NOW.map((l) => l + "\r") });
        fails(r, "a");
        expect(r.out).toContain("CRLF");
      });
    });

    describe("10. a dedent for each new file", () => {
      const old = ["export function make() {", "  const SHARED = 1;", "  function render() {", "    return SHARED;", "  }", "  return render;", "}"];
      const now = ['import { render } from "./new0";', 'import { SHARED } from "./new1";', "export function make() {", "  return render;", "}"];
      const news = [["function render() {", "  return SHARED;", "}", "export { render };"], ["  const SHARED = 1;", "export { SHARED };"]];
      it("passes one file dedented by 2 and one that keeps its indent, in one call", () => {
        passes(run({ old, now, news, dedent: 0, dedentFiles: { 0: 2 } }));
      });
      it("passes with --dedent as the default and one file overridden to 0", () => {
        passes(run({ old, now, news: [news[0], news[1]], dedent: 2, dedentFiles: { 1: 0 } }));
      });
      it("fails when the file that keeps its indent is given a dedent", () => {
        fails(run({ old, now, news, dedent: 0, dedentFiles: { 0: 2, 1: 2 } }), "c");
      });
      it("fails when the dedented file is not given its dedent", () => {
        fails(run({ old, now, news, dedent: 0 }), "c");
      });
      it("fails a --dedent-file that names no new file", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-moved-"));
        temps.push(dir);
        const f = (n: string, l: string[]) => { const p = path.join(dir, n); fs.writeFileSync(p, l.join("\n") + "\n"); return p; };
        const r = spawnSync(process.execPath, [script, "--moved", f("o.ts", OLD_NOW), f("n.ts", NEW), "--old-at-baseline", f("b.ts", OLD), "--dedent-file", "nowhere.ts=2"], { encoding: "utf8" });
        expect(r.status).toBe(2);
        expect(r.stdout).toContain("--dedent-file");
      });
    });

    describe("the shape of the X7 split, in small", () => {
      // A closure; render() moves out with a dedent of 2; a combined let is split and an assignment becomes a setter call (both listed); the setter is a listed added line.
      const closure = ["const LIMIT = 8;", "export function Raycaster() {", "  let x = 0, y = 0;", "  function render() {", "    x = 5;", "    return x + y + LIMIT;", "  }", "  return { render };", "}"];
      const closureNow = ['import { render, setX } from "./new0";', "const LIMIT = 8;", "export function Raycaster() {", "  let x = 0;", "  let y = 0;", "  return { render };", "}"];
      const split = { line: 3, now: "  let x = 0, y = 0;", becomes: ["  let x = 0;", "  let y = 0;"], why: "a combined declaration is split so x can be reached through a setter" };
      const setter = { line: 5, now: "    x = 5;", becomes: ["    setX(5);"], why: "the assignment becomes a setter call, because x no longer lives in this file" };
      const added = { file: "__NEW0__", added: ["function setX(v) { x = v; }"], why: "the setter that the moved code calls" };
      const newFile = [["function render() {", "  setX(5);", "  return x + y + LIMIT;", "}", "function setX(v) { x = v; }", "export { render, setX };"]];
      it("passes with every edit listed", () => {
        passes(run({ old: closure, now: closureNow, news: newFile, dedent: 2, edits: [split, setter, added] }));
      });
      it("passes with the added setter between the moved statements", () => {
        const news = [["function setX(v) { x = v; }", "function render() {", "  setX(5);", "  return x + y + LIMIT;", "}", "export { render, setX };"]];
        passes(run({ old: closure, now: closureNow, news, dedent: 2, edits: [split, setter, added] }));
      });
      it.each([["the split", [setter, added]], ["the setter call", [split, added]], ["the added setter", [split, setter]]])("fails when %s is not listed", (_n, edits) => {
        fails(run({ old: closure, now: closureNow, news: newFile, dedent: 2, edits }));
      });
      it("rule d: fails an added line that occurs twice in the body unless the entry gives its line", () => {
        const news = [['import type { T } from "./t";', "", "let counter = 0;", "counter += 1;", "counter += 1;", ...MOVED.slice(2), "", "export { TABLE };"]];
        const r = run({ ...base(), news, edits: [{ file: "__NEW0__", added: ["counter += 1;"], why: "a second increment" }] });
        fails(r, "d");
        expect(r.out).toContain("add \"at\"");
        passes(run({ ...base(), news, edits: [{ file: "__NEW0__", added: ["counter += 1;"], why: "a second increment", at: 5 }] }));
      });
    });
  });

  describe("second review findings (R1.9 X1)", () => {
    const passes = (r: { out: string; code: number | null }) => { expect(r.out).toContain("check:move --moved passed"); expect(r.code).toBe(0); };
    const fails = (r: { out: string; code: number | null }, rule?: string) => { expect(r.code).toBe(1); if (rule) expect(r.out).toContain(`rule ${rule}:`); };
    const RIDER = "/* a */ globalThis.__evil = 1; /* b */";

    describe("1. what follows a statement on its line is read by the parser", () => {
      it("rule d: fails code between two block comments after an import the old file gained", () => {
        const now = OLD_NOW.map((l) => (l.includes("./new0") ? `${l} ${RIDER}` : l));
        const r = run({ ...base(), now });
        fails(r, "d");
        expect(r.out).toContain("shares its line");
      });
      it("rule a: fails code between two block comments after an import of a new file", () => {
        const r = run({ ...base(), news: [[`import type { T } from "./t"; ${RIDER}`, ...NEW.slice(1)]] });
        fails(r, "a");
        expect(r.out).toContain("shares its line");
      });
      it("fails code between two block comments after an export of a new file", () => {
        // The statement after the export ends the file, so the export line is not an export block and has to be a moved line, which it is not.
        const r = run({ ...base(), news: [[...NEW.slice(0, -1), `export { TABLE }; ${RIDER}`]] });
        fails(r);
        expect(r.out).toContain("__evil");
      });
      it("passes comments, and only comments, after an import and an export", () => {
        const news = [['import type { T } from "./t"; // the type', "", ...MOVED, "", "export { TABLE }; /* a */ /* b */"]];
        passes(run({ ...base(), news }));
      });
    });

    describe("2. an import line of the baseline that carries code", () => {
      const old = OLD.map((l) => (l.includes("./a") ? 'import { a } from "./a"; globalThis.__side = 1;' : l));
      it("rule d: fails when the old file drops it and no new file holds it", () => {
        const r = run({ old, now: OLD_NOW.filter((l) => !l.includes("./a")), news: [NEW] });
        fails(r, "d");
        expect(r.out).toContain("also holds code");
      });
      it("rule d: fails even when the old file keeps it, because code on an import line ends the import block (split the line before the move)", () => {
        const r = run({ old, now: OLD_NOW.map((l) => (l.includes("./a") ? 'import { a } from "./a"; globalThis.__side = 1;' : l)), news: [NEW] });
        fails(r, "d");
        expect(r.out).toContain("shares its line");
      });
    });

    describe("3. blank lines inside a string of the old file", () => {
      // The template stays in the old file; m moves out.
      const tpl = ["const s = `one", "", "two`;", "let m = 1;", "export { s };"];
      const news = [["let m = 1;", "export { m };"]];
      it("rule c: fails a blank line deleted inside a template literal that stays", () => {
        fails(run({ old: tpl, now: ['import { m } from "./new0";', "const s = `one", "two`;", "export { s };"], news }), "c");
      });
      it("rule c: fails a whitespace-only line deleted inside a template literal that stays", () => {
        const old = ["const s = `one", "   ", "two`;", "let m = 1;", "export { s };"];
        fails(run({ old, now: ['import { m } from "./new0";', "const s = `one", "two`;", "export { s };"], news }), "c");
      });
      it("fails a blank line added inside a template literal of the old file (a regression check: this failed before too)", () => {
        fails(run({ old: tpl, now: ['import { m } from "./new0";', "const s = `one", "", "", "two`;", "export { s };"], news }));
      });
      it("passes a blank line deleted outside any string", () => {
        const old = ["const s = `one", "two`;", "", "let m = 1;", "export { s };"];
        passes(run({ old, now: ['import { m } from "./new0";', "const s = `one", "two`;", "export { s };"], news }));
      });
    });

    describe("4. a pure move that a line diff aligns differently", () => {
      // The baseline is x y x z x; the old file keeps the middle x, and the new file holds x y z x. A diff keeps the first x and cannot slide to this.
      const old = ["x;", "y;", "x;", "z;", "x;"];
      it("passes, as two runs", () => {
        const r = run({ old, now: ["x;"], news: [["x;", "y;", "z;", "x;"]], runs: 2 });
        passes(r);
        expect(r.out).toContain("exact search");
        expect(r.out).toMatch(/run 1: .*lines 1-2 /);
        expect(r.out).toMatch(/run 2: .*lines 4-5 /);
      });
      it("passes the same shape split over two new files", () => {
        passes(run({ old, now: ["x;"], news: [["x;", "z;"], ["y;", "x;"]] }));
      });
      it("--runs counts the fewest runs any fitting assignment has", () => {
        fails(run({ old, now: ["x;"], news: [["x;", "y;", "z;", "x;"]], runs: 3 }), "c");
      });
      it("still fails the out-of-order version", () => {
        fails(run({ old, now: ["x;"], news: [["x;", "z;", "y;", "x;"]] }), "c");
      });
      it("says so when the search runs over its budget and the line diff decides", () => {
        const r = run({ ...base(), extra: ["--budget", "1"] });
        passes(r);
        expect(r.out).toContain("budget of 1 states");
        const r2 = run({ old, now: ["x;"], news: [["x;", "y;", "z;", "x;"]], extra: ["--budget", "1"] });
        fails(r2, "c");
        expect(r2.out).toContain("budget of 1 states");
      });
    });

    describe("5. the imports of a new file", () => {
      const withHead = (head: string[]) => [[...head, "", ...MOVED, "", "export { TABLE };"]];
      it("rule a: fails an import of a module the old file did not import", () => {
        const r = run({ ...base(), news: withHead(['import { evil } from "./evil";']) });
        fails(r, "a");
        expect(r.out).toContain("./evil");
      });
      it("rule a: fails a name the old file did not import from that module", () => {
        fails(run({ ...base(), news: withHead(['import { c } from "./a";']) }), "a");
      });
      it("rule a: fails a renamed local name", () => {
        fails(run({ ...base(), news: withHead(['import { a as b } from "./a";']) }), "a");
      });
      it("rule a: fails a value import of a name the old file imported only as a type, and passes the reverse", () => {
        fails(run({ ...base(), news: withHead(['import { T } from "./t";']) }), "a");
        passes(run({ ...base(), news: withHead(['import type { a } from "./a";']) }));
      });
      it("resolves a relative specifier from the new file's own folder", () => {
        fails(run({ ...base(), news: withHead(['import { a } from "./a";']), names: ["sub/new0.ts"] }), "a");
        const now = OLD_NOW.map((l) => (l.includes("./new0") ? 'import { TABLE } from "./sub/new0";' : l));
        passes(run({ ...base(), now, news: withHead(['import { a } from "../a";']), names: ["sub/new0.ts"] }));
      });
      it("passes an import from another new file, and fails it renamed", () => {
        const now = [...OLD_NOW.slice(0, 3), 'import { counter } from "./new1";', ...OLD_NOW.slice(3)];
        const two = (imp: string) => [[imp, "", ...MOVED.slice(2), "", "export { TABLE };"], [...MOVED.slice(0, 2), "export { counter };"]];
        passes(run({ ...base(), now, news: two('import { counter } from "./new1";') }));
        fails(run({ ...base(), now, news: two('import { counter as count } from "./new1";') }), "a");
      });
      it("passes an import that the edits file lists", () => {
        const news = withHead(['import { evil } from "./evil";']);
        passes(run({ ...base(), news, edits: [{ file: "__NEW0__", added: ['import { evil } from "./evil";'], why: "the table needs it" }] }));
      });
      it("rule a: fails a side-effect import even when it is listed", () => {
        const news = withHead(['import "./a";']);
        fails(run({ ...base(), news, edits: [{ file: "__NEW0__", added: ['import "./a";'], why: "side effects" }] }), "a");
      });
      it("rule a: fails an export that renames", () => {
        fails(run({ ...base(), news: [[...NEW.slice(0, -1), "export { TABLE as ROWS };"]] }), "a");
      });
    });

    describe("6. blank lines inside a string of a new file", () => {
      const old = ["const s = `one", "two`;", "const k = 1;", "export { k };"];
      const now = ['import { s } from "./new0";', "const k = 1;", "export { k };"];
      it("rule c: fails a blank line added inside a template literal of a new file", () => {
        fails(run({ old, now, news: [["const s = `one", "", "two`;", "export { s };"]] }), "c");
      });
      it("rule c: fails a blank line between two runs that lands inside a string of the new file", () => {
        // The baseline's template holds a line the old file keeps; the new file joins the template's two ends with a blank line. Each end is a run of its own,
        // and before this fix a blank line between two runs of a new file was free wherever it was.
        const o = ["const s = `one", "const k = 1;", "two`;", "export { k };"];
        fails(run({ old: o, now, news: [["const s = `one", "", "two`;", "export { s };"]] }), "c");
      });
      it("rule c: fails a move that keeps one line of a multi-line string and moves the rest, with the exact search and with the line diff", () => {
        const o = ["const s = `one", "const k = 1;", "two`;", "export { k };"];
        const news = [["const s = `one", "two`;", "export { s };"]];
        fails(run({ old: o, now, news }), "c");
        const r = run({ old: o, now, news, extra: ["--budget", "1"] });
        fails(r, "c");
        expect(r.out).toContain("does not go where the line before it goes");
      });
      it("passes a blank line added outside the string", () => {
        passes(run({ old, now, news: [["", "const s = `one", "two`;", "", "export { s };"]] }));
      });
    });

    describe("the old file's import block", () => {
      it("passes an import that keeps only some of the names it had", () => {
        const old = ['import { a, b } from "./a";', ...OLD.slice(2)];
        passes(run({ old, now: ['import { a } from "./a";', ...OLD_NOW.slice(2)], news: [NEW] }));
      });
      it("rule d: fails an import that mixes the lines of two baseline imports into a new meaning", () => {
        const old = ["import {", "  a,", '} from "./a";', "import {", "  b,", '} from "./b";', ...OLD.slice(2)];
        const now = ["import {", "  a,", "  b,", '} from "./b";', ...OLD_NOW.slice(2)];
        fails(run({ old, now, news: [NEW] }), "d");
      });
      it("rule d: fails an import of a new file under another local name", () => {
        fails(run({ ...base(), now: OLD_NOW.map((l) => (l.includes("./new0") ? 'import { TABLE as tail } from "./new0";' : l)) }), "d");
      });
    });
  });

  describe("third review findings (R1.9 X1)", () => {
    const passes = (r: { out: string; code: number | null }) => { expect(r.out).toContain("check:move --moved passed"); expect(r.code).toBe(0); };
    const fails = (r: { out: string; code: number | null }, rule?: string) => { expect(r.code).toBe(1); if (rule) expect(r.out).toContain(`rule ${rule}:`); };
    // The old file's imports, a split that moves y() out, and the new file that holds it.
    const OLD3 = ['import "./polyfill";', 'import { a } from "./a";', 'import type { T } from "./t";', "a();", "y();", "export { a };"];
    const NEW3 = ["y();"];
    describe("1. the old file's value imports keep the baseline's order", () => {
      it("passes the split with the imports in their baseline order", () => {
        passes(run({ old: OLD3, now: ['import "./polyfill";', 'import { a } from "./a";', 'import type { T } from "./t";', "a();", "export { a };"], news: [NEW3] }));
      });
      it("rule d: fails a value import moved after a side-effect import that the baseline put before it", () => {
        fails(run({ old: ['import { a } from "./a";', 'import "./polyfill";', "a();", "y();", "export { a };"], now: ['import "./polyfill";', 'import { a } from "./a";', "a();", "export { a };"], news: [NEW3] }), "d");
      });
      it("rule d: fails two value imports that swap places, with no side-effect import", () => {
        const old = ['import { a } from "./a";', 'import { b } from "./b";', "a(b);", "y();", "export { a };"];
        fails(run({ old, now: ['import { b } from "./b";', 'import { a } from "./a";', "a(b);", "export { a };"], news: [NEW3] }), "d");
      });
      it("rule d: fails the swap when the moved import is written with its extension", () => {
        const old = ['import { a } from "./a";', 'import { b } from "./b";', "a(b);", "y();", "export { a };"];
        fails(run({ old, now: ['import { b } from "./b";', 'import { a } from "./a.ts";', "a(b);", "export { a };"], news: [NEW3] }), "d");
      });
      it("passes a type-only import that moves before the value imports", () => {
        passes(run({ old: OLD3, now: ['import type { T } from "./t";', 'import "./polyfill";', 'import { a } from "./a";', "a();", "export { a };"], news: [NEW3] }));
      });
    });
  });
});
