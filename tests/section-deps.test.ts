// The load-order measurement as a test. See "The load-order measurement" in docs/plans/2026-12-13-modernization-run.md.
//
// The conversion to modules rests on one fact: almost nothing in the editor runs at load time across section
// boundaries. This test computes the four gate lines and compares them with golden.txt, which is the plan's
// loadtime-audit.golden.txt. "A new load-time reference" means any difference from it.
// It reads files only. It starts no browser and needs no build.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { audit, fsSource, memorySource, type Role } from "./section-deps/audit";
import { buildLayout, LAYOUTS } from "./section-deps/fixtures";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const lines = (text: string): string[] => text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");

// The sections that are still joined in legacy/. Stage R1.5 removed one per pull request, and this list shrank with it; since S5 it is empty, so the test now checks that no section is joined.
// The test fails both ways: a joined section the list does not name, and a name that is no longer joined.
const STILL_JOINED: Role[] = [];

describe("the repository", () => {
  const a = audit(fsSource(REPO));
  it("holds every section, and the bootstrap, as a module, with no section file left in legacy/ (since R1.5 S5)", () => {
    expect(Object.entries(a.layout).filter(([, v]) => v.kind !== "module").map(([k]) => k)).toEqual([]);
    expect(Object.keys(a.layout)).toEqual(["Model", "Library", "History", "Editor", "Render2D", "Raycaster", "Generators", "UI", "IO", "Main"]);
    expect(a.layout.Editor.file).toBe("src/editor/editor.js");
  });
  it("has the gate lines of the golden file, line for line", () => {
    expect(a.gate).toEqual(lines(readFileSync(join(REPO, "tests/section-deps/golden.txt"), "utf8")));
  });
  // The test "names no top-level name twice among the joined sections" is gone: nothing is joined, and each module has its own scope.
  it("lists the joined sections (none since R1.5 S5, every section is a module), and the list matches the files both ways", () => {
    const notListed = a.joinedRoles.filter((r) => !STILL_JOINED.includes(r));
    const notJoined = STILL_JOINED.filter((r) => !a.joinedRoles.includes(r));
    expect({ joinedButNotListed: notListed, listedButNotJoined: notJoined }).toEqual({ joinedButNotListed: [], listedButNotJoined: [] });
  });
});

// The same code in each layout must give the same gate lines.
const CLEAN_GATE = [
  "core -> application sections, at any time: none",
  "load-time references between application sections or inside the core, outside 08-io:",
  "  05-raycaster -> 04-render2d: Render2D.kit",
  "08-io bootstrap: 1 top-level statement line(s) name another section; functions run at load: start()",
];
const gateOf = (files: Record<string, string>): string[] => audit(memorySource(files)).gate;

describe.each(Object.entries(LAYOUTS))("the %s layout", (_name, peeled) => {
  it("reads the layout it was built in", () => {
    const a = audit(memorySource(buildLayout(peeled)));
    expect(a.joinedRoles).toEqual(["Model", "Library", "History", "Editor", "Render2D", "Raycaster", "Generators", "UI", "IO"].filter((r) => !peeled.includes(r as Role)));
  });
  it("gives the clean gate for the clean fixture", () => {
    expect(gateOf(buildLayout(peeled))).toEqual(CLEAN_GATE);
  });
  it("differs when Render2D reads a name of Raycaster at load", () => {
    const gate = gateOf(buildLayout(peeled, { plant: { Render2D: "const planted = Raycaster.go;\n" } }));
    expect(gate).not.toEqual(CLEAN_GATE);
    expect(gate).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("differs when Render2D calls a function of Raycaster at load", () => {
    const gate = gateOf(buildLayout(peeled, { plant: { Render2D: "(function () { return Raycaster.go; })();\n" } }));
    expect(gate).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("stays the same when Render2D reads CATALOG, a name of the core, at load", () => {
    const plant = { Render2D: "Object.keys(CATALOG).forEach((k) => { ICONS[k] = 1; });\n" };
    expect(gateOf(buildLayout(peeled, { plant }))).toEqual(CLEAN_GATE);
  });
  it("stays the same when Render2D reads a name of Raycaster only when a function runs", () => {
    expect(gateOf(buildLayout(peeled, { plant: { Render2D: "function later() { return Raycaster.go; }\n" } }))).toEqual(CLEAN_GATE);
  });
  it("differs when the core names an application section", () => {
    const gate = gateOf(buildLayout(peeled, { plant: { Model: "function leak() { return Editor.state; }\n" } }));
    expect(gate[0]).toBe("core -> application sections, at any time: 01-model -> Editor.state");
  });
  it("differs when the bootstrap reads another section at a second line", () => {
    const gate = gateOf(buildLayout(peeled, { plant: { Bootstrap: "window.Other = Render2D;\n" } }));
    expect(gate[3]).toContain("2 top-level statement line(s)");
  });
});

describe("module details", () => {
  const full = LAYOUTS["fully modular"];
  it("reads a name a peeled module imports from the joined module's own file, ./entry, as owned by the joined section", () => {
    const files = buildLayout(LAYOUTS["partly peeled"], { plant: { Raycaster: "const planted = Editor.state;\n" } });
    files["src/editor/entry.js"] = "";
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace(/from "[^"]*03-editor";/, 'from "./entry";');
    expect(files["src/editor/raycaster.js"]).toContain('import { Editor } from "./entry";');
    expect(gateOf(files)).toContain("  05-raycaster -> 03-editor: Editor.state");
    // Used only when a function runs, the same import is not a load-time reference.
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace("const planted = Editor.state;", "function later() { return Editor.state; }");
    expect(gateOf(files)).toEqual(CLEAN_GATE);
  });
  it("reads Editor from ./entry in the repository's real layout (every section a module), as owned by the Editor module", () => {
    const files = buildLayout(full, { plant: { Raycaster: "const planted = Editor.state;\n" } });
    files["src/editor/entry.js"] = "";
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace(/from "[^"]*editor";/, 'from "./entry";');
    expect(files["src/editor/raycaster.js"]).toContain('import { Editor } from "./entry";');
    expect(gateOf(files)).toContain("  05-raycaster -> 03-editor: Editor.state");
    // Used only when a function runs, the same import is not a load-time reference.
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace("const planted = Editor.state;", "function later() { return Editor.state; }");
    expect(gateOf(files)).toEqual(CLEAN_GATE);
  });
  it("reads IO, which ./entry exports again from the IO module, as owned by the IO module (R1.5 S3)", () => {
    const files = buildLayout(LAYOUTS["IO peeled"], { plant: { Raycaster: "const planted = IO.state;\n" } });
    files["src/editor/entry.js"] = "";
    files["src/editor/raycaster.js"] = files["src/editor/raycaster.js"].replace(/from "[^"]*io";/, 'from "./entry";');
    expect(files["src/editor/raycaster.js"]).toContain('import { IO } from "./entry";');
    expect(gateOf(files)).toContain("  05-raycaster -> 08-io: IO.state");
  });
  it("follows start() from main.js into the IO module, so a section that start() reads at load still shows in the gate", () => {
    const files = buildLayout(LAYOUTS["IO peeled"]);
    expect(files["src/editor/main.js"]).toContain('import { IO, start } from "./io";');
    expect(gateOf(files)).toEqual(CLEAN_GATE);
    // start() reads Render2D: the reference is found through the call in main.js, with start() as the way it got there.
    files["src/editor/io.js"] = 'import { Render2D } from "./render2d";\n' + files["src/editor/io.js"].replace("function start() {", "function start() { Render2D.draw();");
    expect(audit(memorySource(files)).loadRefs.some((r) => r.from === "08-io" && r.to === "04-render2d" && r.via === "start()")).toBe(true);
  });
  it("follows imports that go through a file that re-exports the core", () => {
    const files = buildLayout(full, { viaCore: true, plant: { Render2D: "Object.keys(CATALOG).forEach((k) => { ICONS[k] = 1; });\n" } });
    expect(files["src/editor/render2d.js"]).toContain("gridwalk-core");
    expect(gateOf(files)).toEqual(CLEAN_GATE);
    const leak = buildLayout(full, { viaCore: true, plant: { Render2D: "const planted = Raycaster.go;\n" } });
    expect(gateOf(leak)).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("reports a renamed import under the name the other section exports", () => {
    const files = buildLayout(full, { plant: { Render2D: "const planted = Raycaster.go;\n" } });
    files["src/editor/render2d.js"] = files["src/editor/render2d.js"].replace('import { Raycaster }', 'import { Raycaster as R }').replace("= Raycaster.go;\nexport", "= R.go;\nexport");
    expect(gateOf(files)).toContain("  04-render2d -> 05-raycaster: Raycaster.go");
  });
  it("ignores names that only appear in TypeScript types", () => {
    const files = buildLayout(full);
    const ts = "import type { Raycaster } from \"./raycaster\";\ntype K = Raycaster;\ninterface Z { r: Raycaster }\n" + files["src/editor/render2d.js"];
    delete files["src/editor/render2d.js"];
    files["src/editor/render2d.ts"] = ts;
    expect(gateOf(files)).toEqual(CLEAN_GATE);
  });
  it("refuses a section that is both joined and a module", () => {
    const files = buildLayout(full);
    files["legacy/04-render2d.js"] = "const Render2D = {};\n";
    expect(() => audit(memorySource(files))).toThrow(/both joined/);
  });
  it("refuses a section that is neither", () => {
    const files = buildLayout(full);
    delete files["src/editor/ui.js"];
    expect(() => audit(memorySource(files))).toThrow(/neither/);
  });
  it("refuses a main module while IO is still joined", () => {
    const files = buildLayout(LAYOUTS["partly peeled"]);
    files["src/editor/main.js"] = "start();\n";
    expect(() => audit(memorySource(files))).toThrow(/bootstrap/);
  });
  it("still cuts the closing of the joined build at the end of 08-io.js, and does not need it", () => {
    const files = buildLayout([]);
    const clean = gateOf(files);
    files["legacy/08-io.js"] += "})();\n";
    expect(gateOf(files)).toEqual(clean);
  });
});
