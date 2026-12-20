// Proof tool P7: scripts/check-deps.mjs (npm run check:deps), with dependency-cruiser behind it.
// The planted defects are made from the clean fixture, so a pass and a fail differ by one added file.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-deps.mjs");
const clean = path.join(repo, "tests", "fixtures", "proof-tools", "deps", "clean");
const temps: string[] = [];

function copyFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-deps-"));
  temps.push(dir);
  fs.cpSync(clean, dir, { recursive: true });
  return dir;
}
function put(dir: string, file: string, body: string) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), body);
}
function check(dir: string) {
  const r = spawnSync(process.execPath, [script, "--cwd", dir, "src"], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
// The four editor modules and the imports between them that config/dependency-cruiser.cjs allows (EDITOR_CYCLES): the cycles stage R1.5 left in place.
const ALLOWED: Record<string, string[]> = {
  editor: ["raycaster", "ui"],
  raycaster: ["editor", "io"],
  ui: ["editor", "io", "raycaster"],
  io: ["editor", "raycaster", "ui"],
};
function putEditorCycles(dir: string, extra: Record<string, string[]> = {}) {
  for (const [mod, targets] of Object.entries(ALLOWED)) {
    const imports = [...targets, ...(extra[mod] ?? [])].map((t) => `import { ${t} } from "./${t}.js";`).join("\n");
    put(dir, `src/editor/${mod}.js`, `${imports}\nexport const ${mod} = () => [${[...targets, ...(extra[mod] ?? [])].join(", ")}];\n`);
  }
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:deps (P7)", { timeout: 30_000 }, () => {
  it("passes the clean fixture", () => {
    const r = check(clean);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });

  it("fails on an import from src/core/ into src/editor/, with rule core-not-to-editor", () => {
    const dir = copyFixture();
    put(dir, "src/core/plant.js", 'import { Editor } from "../editor/editor.js";\nexport const x = Editor;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("core-not-to-editor");
  });

  it("fails on a new import cycle, with rule no-circular", () => {
    const dir = copyFixture();
    put(dir, "src/core/a.js", 'import { b } from "./b.js";\nexport const a = () => b;\n');
    put(dir, "src/core/b.js", 'import { a } from "./a.js";\nexport const b = () => a;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("no-circular");
  });

  it("fails on an import of a file that does not exist, with rule not-to-unresolvable", () => {
    const dir = copyFixture();
    put(dir, "src/editor/plant.js", 'import { t } from "../core/nothing.js";\nexport const x = t;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("not-to-unresolvable");
  });

  it("reports a .js file that imports a .ts file but does not fail (js-not-to-ts is a warning until T11 of stage R1.6)", () => {
    const dir = copyFixture();
    put(dir, "src/core/typed.ts", "export const t: number = 1;\n");
    put(dir, "src/editor/plant.js", 'import { t } from "../core/typed";\nexport const x = t;\n');
    const r = check(dir);
    expect(r.out).toContain("js-not-to-ts");
    expect(r.code).toBe(0);
  });

  describe("the allowed cycles of the four editor modules (stage R1.5 S6)", () => {
    it("passes the four module cycles as they are", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      const r = check(dir);
      expect(r.out).toContain("check:deps passed");
      expect(r.code).toBe(0);
    });

    it("fails a cycle that passes through another file, here render2d.js, with rule no-circular", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      put(dir, "src/editor/render2d.js", 'import { editor } from "./editor.js";\nexport const render2d = () => editor;\n');
      put(dir, "src/editor/raycaster.js", 'import { editor } from "./editor.js";\nimport { io } from "./io.js";\nimport { render2d } from "./render2d.js";\nexport const raycaster = () => [editor, io, render2d];\n');
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("error no-circular: src/editor/");
      expect(r.out).toContain("src/editor/render2d.js");
    });

    it("fails a cycle between a core file and an editor module, with rules core-not-to-editor and no-circular", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      put(dir, "src/core/model.js", 'import { editor } from "../editor/editor.js";\nexport const model = () => editor;\n');
      put(dir, "src/editor/editor.js", 'import { raycaster } from "./raycaster.js";\nimport { ui } from "./ui.js";\nimport { model } from "../core/model.js";\nexport const editor = () => [raycaster, ui, model];\n');
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("core-not-to-editor");
      expect(r.out).toContain("no-circular:");
    });

    it("fails an import between two of the four that is not one of the four pairs (editor.js importing io.js), with rule no-circular-editor", () => {
      const dir = copyFixture();
      putEditorCycles(dir, { editor: ["io"] });
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("no-circular-editor");
      expect(r.out).not.toContain("no-circular-raycaster");
    });

    it("fails raycaster.js importing ui.js, with rule no-circular-raycaster", () => {
      const dir = copyFixture();
      putEditorCycles(dir, { raycaster: ["ui"] });
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("no-circular-raycaster");
    });
  });
});
