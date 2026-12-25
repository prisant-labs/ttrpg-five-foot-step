// The load-order measurement as a test. See "The load-order measurement" in docs/plans/2026-12-13-modernization-run.md.
// The plan measured the editor's ten sections. Since issue #302 the audit reads every module of src/core/ and src/editor/.
//
// The conversion to modules rests on one fact: almost nothing in the editor runs at load time across section
// boundaries. This test computes the gate lines and compares them with golden.txt, which began as the plan's
// loadtime-audit.golden.txt. "A new load-time reference" means any difference from it. Each line of the golden file is
// explained in docs/TESTING.md, "The section-dependency audit".
// It reads files only. It starts no browser and needs no build.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROLES, audit, fsSource, memorySource } from "./section-deps/audit";
import { buildLayout } from "./section-deps/fixtures";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const lines = (text: string): string[] => text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
// Every role in the order of ROLES, then the bootstrap: what the audit's layout must list.
const EVERY_ROLE = [...ROLES.map((r) => r.role), "Main"];
/** Every module under one folder of src/, as a repository path. Declaration files have no code to run. */
const modulesUnder = (dir: string): string[] => (readdirSync(join(REPO, dir), { recursive: true }) as string[])
  .map((f) => dir + "/" + f.replace(/\\/g, "/")).filter((f) => /\.(js|ts)$/.test(f) && !f.endsWith(".d.ts"));

describe("the repository", () => {
  const a = audit(fsSource(REPO));
  it("holds every section, and the bootstrap, as a module (no section is joined; legacy/ is gone since R1.5 S6)", () => {
    expect(Object.keys(a.layout)).toEqual(EVERY_ROLE);
    // A module is a .js file until stage R1.6 renames it to .ts, so the checks below accept either extension.
    expect(Object.values(a.layout).every((v) => /^src\/(core|editor)\/([a-z0-9-]+\/)?[a-z0-9-]+\.(js|ts)$/.test(v.file))).toBe(true);
    expect(a.layout.Editor.file).toMatch(/^src\/editor\/editor\.(js|ts)$/);
    expect(a.layout.Main.file).toMatch(/^src\/editor\/main\.(js|ts)$/);
  });
  it("reads every module of src/core/ and src/editor/: a new one needs a role in section-deps/audit.ts", () => {
    const onDisk = [...modulesUnder("src/core"), ...modulesUnder("src/editor")].sort();
    expect(Object.values(a.layout).map((v) => v.file).sort()).toEqual(onDisk);
  });
  it("has the gate lines of the golden file, line for line", () => {
    expect(a.gate).toEqual(lines(readFileSync(join(REPO, "tests/section-deps/golden.txt"), "utf8")));
  });
});

// The same code, as the clean fixture, gives the clean gate; each planted case changes it, or does not, as written.
const CLEAN_GATE = [
  "core -> application sections, at any time: none",
  "load-time references between application sections or inside the core, outside 08-io:",
  "  05-raycaster -> 04-render2d: Render2D.kit",
  "08-io bootstrap: 1 top-level statement line(s) name another section; functions run at load: start()",
];
const gateOf = (files: Record<string, string>): string[] => audit(memorySource(files)).gate;

describe("the modular layout", () => {
  it("reads the layout it was built in", () => {
    const a = audit(memorySource(buildLayout()));
    expect(Object.keys(a.layout)).toEqual(EVERY_ROLE);
  });
  it("gives the clean gate for the clean fixture", () => {
    expect(gateOf(buildLayout())).toEqual(CLEAN_GATE);
  });
  it("differs when Render2D reads a name of Raycaster at load", () => {
    const gate = gateOf(buildLayout({ plant: { Render2D: "const planted = Raycaster.go;\n" } }));
    expect(gate).not.toEqual(CLEAN_GATE);
    expect(gate).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("differs when Render2D calls a function of Raycaster at load", () => {
    const gate = gateOf(buildLayout({ plant: { Render2D: "(function () { return Raycaster.go; })();\n" } }));
    expect(gate).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("stays the same when Render2D reads CATALOG, a name of the core, at load", () => {
    const plant = { Render2D: "Object.keys(CATALOG).forEach((k) => { ICONS[k] = 1; });\n" };
    expect(gateOf(buildLayout({ plant }))).toEqual(CLEAN_GATE);
  });
  it("stays the same when Render2D reads a name of Raycaster only when a function runs", () => {
    expect(gateOf(buildLayout({ plant: { Render2D: "function later() { return Raycaster.go; }\n" } }))).toEqual(CLEAN_GATE);
  });
  it("differs when the core names an application section", () => {
    const gate = gateOf(buildLayout({ plant: { Model: "function leak() { return Editor.state; }\n" } }));
    expect(gate[0]).toBe("core -> application sections, at any time: 01-model -> Editor.state");
  });
  // The modules that came after the ten sections (issue #302). Each case is one wrong import.
  it("differs when a later editor module reads Editor at load", () => {
    const gate = gateOf(buildLayout({ plant: { Sprites: "const planted = Editor.state;\n" } }));
    expect(gate).toContain("  editor/sprites -> 03-editor: Editor.state");
  });
  it("differs when a section reads a later module at load", () => {
    const gate = gateOf(buildLayout({ plant: { Raycaster: "const planted = SPRITES.goblin;\n" } }));
    expect(gate).toContain("  05-raycaster -> editor/sprites: SPRITES.goblin");
  });
  it("differs when a core table names an application section", () => {
    const gate = gateOf(buildLayout({ plant: { Catalog: "function leak() { return Editor.state; }\n" } }));
    expect(gate[0]).toBe("core -> application sections, at any time: core/tables/catalog -> Editor.state");
  });
  it("differs when the bootstrap reads another section at a second line", () => {
    const gate = gateOf(buildLayout({ plant: { Bootstrap: "window.Other = Render2D;\n" } }));
    expect(gate[3]).toContain("2 top-level statement line(s)");
  });
});

describe("module details", () => {
  it("reads Editor, imported from ./editor, as owned by the Editor module, and adds a gate line only for a read at load", () => {
    const files = buildLayout({ plant: { Raycaster: "const planted = Editor.state;\n" } });
    expect(files["src/editor/raycaster.js"]).toContain('import { Editor } from "./editor";');
    expect(gateOf(files)).toContain("  05-raycaster -> 03-editor: Editor.state");
    // Used only when a function runs, the same import is not a load-time reference.
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace("const planted = Editor.state;", "function later() { return Editor.state; }");
    expect(gateOf(files)).toEqual(CLEAN_GATE);
  });
  it("reads IO, imported from ./io, as owned by the IO module", () => {
    const files = buildLayout({ plant: { Raycaster: "const planted = IO.state;\n" } });
    expect(files["src/editor/raycaster.js"]).toContain('import { IO } from "./io";');
    expect(gateOf(files)).toContain("  05-raycaster -> 08-io: IO.state");
  });
  it("follows start() from main.js into the IO module, so a section that start() reads at load still shows in the gate", () => {
    const files = buildLayout();
    expect(files["src/editor/main.js"]).toContain('import { IO, start } from "./io";');
    expect(gateOf(files)).toEqual(CLEAN_GATE);
    // start() reads Render2D: the reference is found through the call in main.js, with start() as the way it got there.
    files["src/editor/io.js"] = 'import { Render2D } from "./render2d";\n' + files["src/editor/io.js"].replace("function start() {", "function start() { Render2D.draw();");
    expect(audit(memorySource(files)).loadRefs.some((r) => r.from === "08-io" && r.to === "04-render2d" && r.via === "start()")).toBe(true);
  });
  it("follows imports that go through a file that re-exports the core", () => {
    const files = buildLayout({ viaCore: true, plant: { Render2D: "Object.keys(CATALOG).forEach((k) => { ICONS[k] = 1; });\n" } });
    expect(files["src/editor/render2d.js"]).toContain("gridwalk-core");
    expect(gateOf(files)).toEqual(CLEAN_GATE);
    const leak = buildLayout({ viaCore: true, plant: { Render2D: "const planted = Raycaster.go;\n" } });
    expect(gateOf(leak)).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("reports a renamed import under the name the other section exports", () => {
    const files = buildLayout({ plant: { Render2D: "const planted = Raycaster.go;\n" } });
    files["src/editor/render2d.js"] = files["src/editor/render2d.js"].replace('import { Raycaster }', 'import { Raycaster as R }').replace("= Raycaster.go;\nexport", "= R.go;\nexport");
    expect(gateOf(files)).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("ignores names that only appear in TypeScript types", () => {
    const files = buildLayout();
    const ts = "import type { Raycaster } from \"./raycaster\";\ntype K = Raycaster;\ninterface Z { r: Raycaster }\n" + files["src/editor/render2d.js"];
    delete files["src/editor/render2d.js"];
    files["src/editor/render2d.ts"] = ts;
    expect(gateOf(files)).toEqual(CLEAN_GATE);
  });
  it("refuses a section that has no module", () => {
    const files = buildLayout();
    delete files["src/editor/ui.js"];
    expect(() => audit(memorySource(files))).toThrow(/not found as src\/editor\/ui\.js/);
  });
});
