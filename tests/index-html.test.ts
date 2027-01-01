// index.html is the page Vite builds the editor from. Since stage R1.5 S6 the editor modules (src/editor/) import one another directly: there is no plugin and no re-export hub
// (scripts/vite-sections.mjs and src/editor/entry.js are gone). This test keeps the page's one script tag, the order the modules run in, and the shape of the imports.
// (stage R1.4 C1 removed legacy/head.html and legacy/foot.html, the one-file build's page, so index.html is the only source of the page now).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { parseAst } from "rolldown/parseAst";
import { moduleNames, readSource, resolveSource } from "./helpers/source-files";

const read = (f: string) => fs.readFileSync(f, "utf8");
// The editor and core modules are read by name (no extension), so a module renamed from .js to .ts (stage R1.6) is found and its types are stripped.

describe("index.html", () => {
  it("holds exactly one script tag, the module entry (src/editor/main.ts, which runs last)", () => {
    const index = read("index.html");
    expect(index.split("<script").length - 1).toBe(1);
    expect(index).toContain('<script type="module" src="/src/editor/main.ts"></script>\n');
  });
});

describe("the order the editor's modules run in", () => {
  // The bodies of the editor modules must run in the order the nine sections ran in one scope: Render2D, Raycaster, Editor (./editor), UI (./ui),
  // IO, and then the lines of src/editor/main.ts (which build window.Gridwalk and call start). The modules import one another in cycles, and in a cycle the module
  // entered first runs its body last, so the order depends on the order of the import lines of main.ts, io.js, ui.js and editor.js.
  // This walks the import lines the way an ES module loader does (depth first, in the order written, a module runs after the modules it imports, a module already being entered
  // is skipped) and checks the result.
  const text: Record<string, string> = {
    main: readSource("src/editor/main"), io: readSource("src/editor/io"), ui: readSource("src/editor/ui"), editor: readSource("src/editor/editor"),
    raycaster: readSource("src/editor/raycaster"), inkwash: readSource("src/editor/inkwash"), render2d: readSource("src/editor/render2d"),
    "fp-shared": readSource("src/editor/fp-shared"), "fp-render": readSource("src/editor/fp-render"), sprites: readSource("src/editor/sprites"),
    "print-map": readSource("src/editor/print-map"), "print-dialog": readSource("src/editor/print-dialog"), "tv-mode": readSource("src/editor/tv-mode"),
    "earlier-maps": readSource("src/editor/earlier-maps"), "home-dialog": readSource("src/editor/home-dialog"),
    "shape-finder": readSource("src/editor/shape-finder"), "seeds": readSource("src/editor/seeds"),
    "area-tool": readSource("src/editor/area-tool"), "dress-tool": readSource("src/editor/dress-tool"), "dress-panel": readSource("src/editor/dress-panel"), "my-prebuilts": readSource("src/editor/my-prebuilts"), "prebuilts-dialog": readSource("src/editor/prebuilts-dialog"),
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
  const right = ["inkwash", "render2d", "fp-shared", "fp-render", "sprites", "raycaster", "area-tool", "dress-tool", "my-prebuilts", "editor", "print-map", "print-dialog", "tv-mode", "earlier-maps", "home-dialog", "seeds", "shape-finder", "prebuilts-dialog", "dress-panel", "ui", "io", "main"];
  // earlier-maps, home-dialog, seeds, shape-finder, prebuilts-dialog, dress-panel, print-map, print-dialog and tv-mode import no module of a cycle, so they only have to run before UI, the first to use them.
  // area-tool, dress-tool and my-prebuilts do not either, and Editor is the first to use them: it makes its area tool and its dress tool while its body runs.
  it("is Render2D, Raycaster, Editor, UI, IO, then main.ts", () => {
    expect(runOrder("main")).toEqual(right);
  });
  describe("would be wrong if an import line moved", () => {
    // Change the import lines of a copy of a module's text and walk again: the walk must give the exact wrong order written here, not only some other order.
    // The right order is inkwash, render2d, fp-shared, fp-render, raycaster, editor, ui, io, main. Every wrong order below puts at least one body before a module whose value it may read at load.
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
    it("main.ts entered ./editor before ./io (UI and IO run before the Raycaster and Editor)", () => {
      expect(runOrder("main", { ...text, main: swap(text.main, "./io", "./editor") })).toEqual(["inkwash", "render2d", "print-map", "print-dialog", "tv-mode", "earlier-maps", "home-dialog", "seeds", "shape-finder", "area-tool", "my-prebuilts", "prebuilts-dialog", "dress-panel", "ui", "io", "fp-shared", "fp-render", "sprites", "raycaster", "dress-tool", "editor", "main"]);
    });
    it("main.ts entered ./ui before ./io", () => {
      expect(runOrder("main", { ...text, main: swap(text.main, "./io", "./ui") })).toEqual(["inkwash", "render2d", "earlier-maps", "io", "fp-shared", "fp-render", "sprites", "raycaster", "area-tool", "dress-tool", "my-prebuilts", "editor", "print-map", "print-dialog", "tv-mode", "home-dialog", "seeds", "shape-finder", "prebuilts-dialog", "dress-panel", "ui", "main"]);
    });
    it("io.js entered ./editor before ./ui", () => {
      expect(runOrder("main", { ...text, io: swap(text.io, "./ui", "./editor") })).toEqual(["inkwash", "render2d", "fp-shared", "fp-render", "sprites", "raycaster", "print-map", "print-dialog", "tv-mode", "earlier-maps", "home-dialog", "seeds", "shape-finder", "area-tool", "my-prebuilts", "prebuilts-dialog", "dress-panel", "ui", "dress-tool", "editor", "io", "main"]);
    });
    it("ui.js entered ./raycaster before ./editor", () => {
      expect(runOrder("main", { ...text, ui: swap(text.ui, "./editor", "./raycaster") })).toEqual(["inkwash", "render2d", "area-tool", "dress-tool", "my-prebuilts", "editor", "fp-shared", "fp-render", "sprites", "raycaster", "print-map", "print-dialog", "tv-mode", "earlier-maps", "home-dialog", "seeds", "shape-finder", "prebuilts-dialog", "dress-panel", "ui", "io", "main"]);
    });
    it("editor.js stopped entering ./raycaster", () => {
      expect(runOrder("main", { ...text, editor: drop(text.editor, "./raycaster") })).toEqual(["inkwash", "render2d", "area-tool", "dress-tool", "my-prebuilts", "editor", "fp-shared", "fp-render", "sprites", "raycaster", "print-map", "print-dialog", "tv-mode", "earlier-maps", "home-dialog", "seeds", "shape-finder", "prebuilts-dialog", "dress-panel", "ui", "io", "main"]);
    });
  });
});

describe("the editor modules' imports", () => {
  type ImportNode = { type: string; source?: { value: string }; specifiers?: { imported?: { name?: string; value?: string } }[] };
  // The module names in src/editor/ without an extension: .d.ts stand-ins and types.ts are not modules.
  const editorFiles = moduleNames("src/editor");
  const exportsOf = (base: string): string[] => {
    const exportLine = /export \{ ([^}]+) \};\s*$/.exec(readSource(base));
    expect(exportLine, `${base} ends with one export line`).not.toBeNull();
    return exportLine![1].split(", ");
  };
  const importedNames = (file: string, prefix: string): { module: string; name: string }[] => {
    const out: { module: string; name: string }[] = [];
    for (const node of parseAst(readSource(`src/editor/${file}`), { sourceType: "module" }).body as ImportNode[]) {
      if (node.type !== "ImportDeclaration" || !node.source!.value.startsWith(prefix)) continue;
      for (const sp of node.specifiers ?? []) out.push({ module: node.source!.value.slice(prefix.length), name: (sp.imported?.name ?? sp.imported?.value)! });
    }
    return out;
  };
  it("are these files, and no hub or plugin is left", () => {
    expect(editorFiles).toEqual(["area-tool", "dress-panel", "dress-tool", "earlier-maps", "editor", "fp-render", "fp-shared", "home-dialog", "inkwash", "io", "main", "my-prebuilts", "prebuilts-dialog", "print-dialog", "print-map", "raycaster", "render2d", "seeds", "shape-finder", "sprites", "tv-mode", "ui"]);
    expect(fs.existsSync("scripts/vite-sections.mjs")).toBe(false);
  });
  it("import only names the core modules export (each ends with one export line)", () => {
    let checked = 0, fromModel = 0;
    for (const file of editorFiles) {
      for (const { module, name } of importedNames(file, "../core/")) {
        expect(exportsOf(`src/core/${module}`), `${file} imports ${name} from ../core/${module}`).toContain(name);
        checked++;
        if (file === "editor" && module === "model") fromModel++;
      }
    }
    expect(fromModel).toBeGreaterThanOrEqual(35);
    expect(checked).toBeGreaterThanOrEqual(100);
  });
  it("import only names the other editor modules export, each from the module that defines it", () => {
    let checked = 0;
    const seen = new Set<string>();
    for (const file of editorFiles) {
      for (const { module, name } of importedNames(file, "./")) {
        expect(() => resolveSource(`src/editor/${module}`), `${file} imports ./${module}`).not.toThrow();
        expect(exportsOf(`src/editor/${module}`), `${file} imports ${name} from ./${module}`).toContain(name);
        seen.add(`${name} from ${module}`);
        checked++;
      }
    }
    // The three names the old hub carried come straight from the modules that declare them.
    for (const wanted of ["Bus from editor", "Editor from editor", "TOOLS from editor", "IO from io", "UI from ui"]) expect(seen, wanted).toContain(wanted);
    expect(checked).toBeGreaterThanOrEqual(15);
  });
});
