// index.html is the page Vite builds the editor from. Since stage R1.5 S5 no editor section is joined any more: scripts/vite-sections.mjs only fills src/editor/entry.js (empty on disk)
// with a hub that re-exports names of the peeled modules (stage R1.5 S6 deletes it). This test keeps the page's one script tag, the order the modules run in, and the hub's shape.
// (stage R1.4 C1 removed legacy/head.html and legacy/foot.html, the one-file build's page, so index.html is the only source of the page now).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { parseAst } from "rolldown/parseAst";
import { EDITOR_IMPORTS, JOINED_EXPORTS, hubText } from "../scripts/vite-sections.mjs";

const read = (f: string) => fs.readFileSync(f, "utf8");

describe("index.html", () => {
  it("holds exactly one script tag, the module entry (src/editor/main.js, which runs last)", () => {
    const index = read("index.html");
    expect(index.split("<script").length - 1).toBe(1);
    expect(index).toContain('<script type="module" src="/src/editor/main.js"></script>\n');
  });
});

describe("the order the editor's modules run in", () => {
  // The bodies of the editor modules must run in the order the nine sections ran in one scope: Render2D, Raycaster, Editor (./editor), UI (./ui),
  // IO, and then the lines of src/editor/main.js (which build window.Gridwalk and call start). The modules import one another in cycles, and in a cycle the module
  // entered first runs its body last, so the order depends on the order of the import lines of main.js, io.js, ui.js, editor.js and the generated lines of the hub (./entry).
  // This walks the import lines the way an ES module loader does (depth first, in the order written, a module runs after the modules it imports, a module already being entered
  // is skipped) and checks the result. The hub (./entry) has no body, so where it sits in the list does not change what runs; it is in the list to show the walk is the real one.
  const text: Record<string, string> = {
    main: read("src/editor/main.js"), io: read("src/editor/io.js"), ui: read("src/editor/ui.js"), editor: read("src/editor/editor.js"),
    raycaster: read("src/editor/raycaster.js"), render2d: read("src/editor/render2d.js"),
    entry: hubText(), // src/editor/entry.js is empty on disk; the build fills it with this text
  };
  const importsOf = (name: string, src: Record<string, string>): string[] => {
    const out: string[] = [];
    for (const node of parseAst(src[name], { sourceType: "module" }).body as { type: string; source?: { value: string } }[]) {
      if (node.type === "ImportDeclaration" && node.source!.value.startsWith("./")) out.push(node.source!.value.slice(2));
    }
    return out;
  };
  const runOrder = (first: string, src: Record<string, string> = text): string[] => {
    const seen = new Set<string>(), order: string[] = [];
    const visit = (m: string): void => { if (seen.has(m)) return; seen.add(m); importsOf(m, src).forEach(visit); order.push(m); };
    visit(first);
    return order;
  };
  const right = ["render2d", "raycaster", "editor", "entry", "ui", "io", "main"];
  it("is Render2D, Raycaster, Editor, the hub (no body), UI, IO, then main.js", () => {
    expect(runOrder("main")).toEqual(right);
  });
  it("would be wrong if main.js entered the hub before IO, ui.js entered the raycaster before the hub, or editor.js stopped entering the raycaster", () => {
    // Change the import lines of a copy of a module's text and walk again: the walk must notice.
    const swap = (src: string, a: string, b: string): string => {
      const lines = src.split("\n");
      const i = lines.findIndex((l) => l.endsWith(`from "${a}";`)), j = lines.findIndex((l) => l.endsWith(`from "${b}";`));
      expect(i >= 0 && j >= 0, `${a} and ${b} are both imported`).toBe(true);
      [lines[i], lines[j]] = [lines[j], lines[i]];
      return lines.join("\n");
    };
    const drop = (src: string, a: string): string => {
      const lines = src.split("\n");
      expect(lines.some((l) => l.endsWith(`from "${a}";`)), `${a} is imported`).toBe(true);
      return lines.filter((l) => !l.endsWith(`from "${a}";`)).join("\n");
    };
    expect(runOrder("main", { ...text, main: swap(text.main, "./io", "./entry") })).not.toEqual(right);
    expect(runOrder("main", { ...text, ui: swap(text.ui, "./entry", "./raycaster") })).not.toEqual(right);
    expect(runOrder("main", { ...text, editor: drop(text.editor, "./raycaster") })).not.toEqual(right);
  });
  it("keeps Editor between Raycaster and UI whatever the position of the hub", () => {
    // The hub has no body, so only the modules that have one count.
    const bodies = runOrder("main").filter((m) => m !== "entry");
    expect(bodies).toEqual(["render2d", "raycaster", "editor", "ui", "io", "main"]);
  });
});

describe("the peeled editor modules", () => {
  it("export every name the hub imports from them", () => {
    for (const [mod, names] of Object.entries(EDITOR_IMPORTS)) {
      const src = read(`src/editor/${mod}.js`);
      const exported = /export \{ ([^}]+) \};\s*$/.exec(src)![1].split(", ");
      for (const n of names) expect(exported, `${mod}: ${n}`).toContain(n);
    }
  });
});

describe("the hub (src/editor/entry.js, filled by scripts/vite-sections.mjs)", () => {
  it("is empty on disk, because dependency-cruiser must resolve every import it reads", () => {
    expect(fs.readFileSync("src/editor/entry.js", "utf8")).not.toMatch(/^(import|export) /m);
  });

  it("holds only import lines of peeled modules and one export line, so it has no body that could run at load", () => {
    const body = parseAst(hubText(), { sourceType: "module" }).body as { type: string; source?: { value: string } | null }[];
    const imports = body.filter((n) => n.type === "ImportDeclaration");
    const others = body.filter((n) => n.type !== "ImportDeclaration");
    expect(others.map((n) => n.type)).toEqual(["ExportNamedDeclaration"]);
    expect(imports.length).toBe(Object.keys(EDITOR_IMPORTS).length);
    for (const mod of Object.keys(EDITOR_IMPORTS)) {
      expect(fs.existsSync(`src/editor/${mod}.js`), mod).toBe(true);
      expect(hubText()).toContain(`from "./${mod}";`);
    }
    expect(hubText().endsWith(`export { ${JOINED_EXPORTS.join(", ")} };\n`)).toBe(true);
  });

  it("imports no core module, because it uses no core name", () => {
    expect(hubText()).not.toContain("../core/");
  });

  it("exports only names it imports from a peeled module", () => {
    const imported = Object.values(EDITOR_IMPORTS).flat();
    expect([...JOINED_EXPORTS].sort()).toEqual([...imported].sort());
  });

  it("joins nothing: no editor section file is left in legacy/", () => {
    const left = fs.existsSync("legacy") ? fs.readdirSync("legacy").filter((f) => /^0.*\.js$/.test(f)) : [];
    expect(left).toEqual([]);
  });
});
