// The two helpers that read src/core/ and src/editor/ by module name, so that a rename from .js to .ts (stage R1.6) breaks no reader:
// tests/helpers/source-files.ts (for tests) and scripts/lib/source-files.cjs (for scripts and e2e). They must agree, so every case runs against both.
// The readers built on them are covered by their own tests (tests/index-html.test.ts, tests/proof-tool-imports.test.ts) and by the e2e scripts.
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import * as tsHelper from "./helpers/source-files";
// @ts-expect-error TS7016: no declaration file for the .mjs script, by design.
import { sectionOwnedNames } from "../scripts/lib/section-names.mjs";

const cjsHelper = createRequire(import.meta.url)("../scripts/lib/source-files.cjs") as typeof tsHelper & { evalConstArray(text: string, name: string): unknown[] };
const temps: string[] = [];
function tmp(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-source-files-"));
  temps.push(dir);
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); }
  return dir;
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe.each([["tests/helpers/source-files.ts", tsHelper], ["scripts/lib/source-files.cjs", cjsHelper]])("%s", (_name, h) => {
  it("finds a .js module, a .ts module, and prefers .ts when both exist", () => {
    const dir = tmp({ "a.js": "export const a = 1;\n", "b.ts": "export const b: number = 2;\n", "c.js": "// js\n", "c.ts": "// ts\n" });
    expect(h.findSource(path.join(dir, "a"))).toBe(path.join(dir, "a.js"));
    expect(h.findSource(path.join(dir, "b"))).toBe(path.join(dir, "b.ts"));
    expect(h.findSource(path.join(dir, "c"))).toBe(path.join(dir, "c.ts"));
  });
  it("does not hide a missing file: resolveSource and readSource throw naming both paths, findSource gives null", () => {
    const dir = tmp({ "only.d.ts": "export declare const x: number;\n" }); // a .d.ts stand-in alone is not the module
    const base = path.join(dir, "only");
    expect(h.findSource(base)).toBeNull();
    expect(() => h.resolveSource(base)).toThrow(/only\.ts or .*only\.js/);
    expect(() => h.readSource(base)).toThrow(/source file not found/);
  });
  it("reads a .js file as written and a .ts file with its types stripped, keeping every line", () => {
    const dir = tmp({ "js.js": "const x = 1;\n", "ts.ts": "interface T { a: number }\nconst x: number = 1;\nexport { x };\n" });
    expect(h.readSource(path.join(dir, "js"))).toBe("const x = 1;\n");
    const stripped = h.readSource(path.join(dir, "ts"));
    expect(stripped).not.toContain("interface");
    expect(stripped).not.toContain(": number");
    expect(stripped).toContain("const x");
    expect(stripped.split("\n")).toHaveLength(4);
  });
  it("lists the modules of a folder without extensions, once each, leaving out .d.ts stand-ins, types.ts and other files", () => {
    const dir = tmp({ "editor.js": "", "editor.d.ts": "", "history.ts": "", "history.js": "", "types.ts": "", "main.js": "", "notes.md": "", "x.json": "" });
    expect(h.moduleNames(dir)).toEqual(["editor", "history", "main"]);
  });
});

describe("evalConstArray (scripts/lib/source-files.cjs)", () => {
  it("reads a table from plain JavaScript and from a .ts file with a type annotation and an `as` cast", () => {
    const js = "const TOOLS = [\n  { id: 'wall', key: 'W' },\n  { id: 'door', key: 'D' },\n];\n";
    const ts = "const TOOLS: Tool[] = [\n  { id: 'wall', key: 'W' },\n  { id: 'door', key: 'D' },\n] as Tool[];\n";
    const dir = tmp({ "a.js": js, "b.ts": ts });
    expect(cjsHelper.evalConstArray(cjsHelper.readSource(path.join(dir, "a")), "TOOLS")).toEqual([{ id: "wall", key: "W" }, { id: "door", key: "D" }]);
    expect(cjsHelper.evalConstArray(cjsHelper.readSource(path.join(dir, "b")), "TOOLS")).toEqual([{ id: "wall", key: "W" }, { id: "door", key: "D" }]);
  });
  it("throws when the table is not there", () => {
    expect(() => cjsHelper.evalConstArray("const OTHER = [];\n", "TOOLS")).toThrow(/TOOLS was not found/);
  });
});

describe("sectionOwnedNames (scripts/lib/section-names.mjs)", () => {
  it("reads the names a renamed .ts module owns, and finds it once only", () => {
    const root = tmp({
      "src/core/history.ts": "interface Op { a: number }\nconst History: object = {};\nfunction undo(): void {}\nexport { History, undo };\n",
      "src/core/model.js": "const Model = {};\nexport { Model };\n",
      "src/editor/editor.d.ts": "export declare const Hidden: number;\n", // a stand-in owns nothing
      "src/editor/types.ts": "export const NotAModule = 1;\n",
    });
    expect(sectionOwnedNames(root)).toEqual(["History", "Model", "undo"]);
  });
});
