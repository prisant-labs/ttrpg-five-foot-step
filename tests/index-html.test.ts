// index.html is the page Vite builds the editor from, and scripts/vite-sections.mjs joins the editor sections that are still joined into the module it loads
// (stage R1.4 C1 removed legacy/head.html and legacy/foot.html, the one-file build's page, so index.html is the only source of the page now).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseAst } from "rolldown/parseAst";
import { CORE_IMPORTS, EDITOR_IMPORTS, JOINED_EXPORTS, joinedSections, sectionFiles } from "../scripts/vite-sections.mjs";

const read = (f: string) => fs.readFileSync(f, "utf8");

// The names declared at the top level of a module text by const, let, var, function and class (destructuring is not used at the top of the sections).
const topLevelNames = (text: string): string[] => {
  const names: string[] = [];
  for (const node of parseAst(text, { sourceType: "module" }).body as { type: string; id?: { name: string }; declarations?: { id: { name: string } }[] }[]) {
    if (node.type === "VariableDeclaration") node.declarations!.forEach((d) => names.push(d.id.name));
    else if ((node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") && node.id) names.push(node.id.name);
  }
  return names;
};

describe("index.html", () => {
  it("holds exactly one script tag, the module entry (src/editor/main.js, which runs last)", () => {
    const index = read("index.html");
    expect(index.split("<script").length - 1).toBe(1);
    expect(index).toContain('<script type="module" src="/src/editor/main.js"></script>\n');
  });
});

describe("the order the editor's modules run in", () => {
  // The bodies of the editor modules must run in the order the nine sections ran in one scope: Render2D, Raycaster, Editor (the joined module, ./entry), UI (./ui),
  // IO, and then the lines of src/editor/main.js (which build window.Gridwalk and call start). The modules import one another in cycles, and in a cycle the module
  // entered first runs its body last, so the order depends on the order of the import lines of main.js, io.js, ui.js and the generated lines of the joined module. This walks the import lines the way an ES module
  // loader does (depth first, in the order written, a module runs after the modules it imports, a module already being entered is skipped) and checks the result.
  const text: Record<string, string> = {
    main: read("src/editor/main.js"), io: read("src/editor/io.js"), ui: read("src/editor/ui.js"), raycaster: read("src/editor/raycaster.js"), render2d: read("src/editor/render2d.js"),
    entry: joinedSections(), // src/editor/entry.js is empty on disk; the build fills it with this text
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
  it("is Render2D, Raycaster, the joined Editor, UI, IO, then main.js", () => {
    expect(runOrder("main")).toEqual(["render2d", "raycaster", "entry", "ui", "io", "main"]);
  });
  it("would be wrong if main.js entered the joined module before IO, io.js entered the joined module before UI, or ui.js entered the raycaster before the joined module", () => {
    // Swap two import lines in a copy of a module's text and walk again: the walk must notice.
    const swap = (src: string, a: string, b: string): string => {
      const lines = src.split("\n");
      const i = lines.findIndex((l) => l.endsWith(`from "${a}";`)), j = lines.findIndex((l) => l.endsWith(`from "${b}";`));
      expect(i >= 0 && j >= 0, `${a} and ${b} are both imported`).toBe(true);
      [lines[i], lines[j]] = [lines[j], lines[i]];
      return lines.join("\n");
    };
    const right = ["render2d", "raycaster", "entry", "ui", "io", "main"];
    expect(runOrder("main", { ...text, main: swap(text.main, "./io", "./entry") })).not.toEqual(right);
    expect(runOrder("main", { ...text, io: swap(text.io, "./ui", "./entry") })).not.toEqual(right);
    expect(runOrder("main", { ...text, ui: swap(text.ui, "./entry", "./raycaster") })).not.toEqual(right);
  });
});

describe("the peeled editor modules", () => {
  it("export every name the joined module imports from them", () => {
    for (const [mod, names] of Object.entries(EDITOR_IMPORTS)) {
      const src = read(`src/editor/${mod}.js`);
      const exported = /export \{ ([^}]+) \};\s*$/.exec(src)![1].split(", ");
      for (const n of names) expect(exported, `${mod}: ${n}`).toContain(n);
    }
  });
});

describe("the joined sections", () => {
  it("are the one editor file not yet peeled, and it exists", () => {
    expect(sectionFiles()).toEqual(["legacy/03-editor.js"]);
    for (const f of sectionFiles()) expect(fs.existsSync(f), f).toBe(true);
  });

  it("import from the four core modules and the peeled editor modules, then hold the file at the top level of the module, then export the names the peeled modules use", () => {
    const text = joinedSections();
    const importLines = text.slice(0, text.indexOf("/* ====="));
    expect(importLines.trim().split("\n").length).toBe(Object.keys(CORE_IMPORTS).length + Object.keys(EDITOR_IMPORTS).length);
    for (const mod of Object.keys(CORE_IMPORTS)) {
      expect(fs.existsSync(`src/core/${mod}.js`), mod).toBe(true);
      expect(importLines).toContain(`from "../core/${mod}";`);
    }
    for (const mod of Object.keys(EDITOR_IMPORTS)) {
      expect(fs.existsSync(`src/editor/${mod}.js`), mod).toBe(true);
      expect(importLines).toContain(`from "./${mod}";`);
    }
    // No wrapper function is added and nothing is cut: the file is joined byte for byte (03-editor.js ends with the "})();" that closes the Editor function, which stays), and the export line follows.
    const files = sectionFiles().map(read);
    expect(text.endsWith(files.join("") + `export { ${JOINED_EXPORTS.join(", ")} };\n`)).toBe(true);
    expect(text).not.toContain('(() => {\n"use strict";');
    expect(files[files.length - 1].endsWith("\n})();\n")).toBe(true);
  });

  it("parse as one module, hold no top-level name twice, and declare every name they export", () => {
    const text = joinedSections();
    expect(() => parseAst(text, { sourceType: "module" })).not.toThrow();
    const declared = topLevelNames(text);
    expect(declared.filter((n, i) => declared.indexOf(n) !== i)).toEqual([]);
    // A name the joined module exports is declared in it, or imported from a peeled module and exported again (IO, from ./io): then the joined text has that import line.
    for (const n of JOINED_EXPORTS) {
      const from = Object.entries(EDITOR_IMPORTS).find(([, names]) => names.includes(n));
      if (from) expect(text, `${n} is imported from ./${from[0]}`).toMatch(new RegExp(`^import \\{[^}]*\\b${n}\\b[^}]*\\} from "\\./${from[0]}";$`, "m"));
      else expect(declared, n).toContain(n);
    }
    for (const names of [...Object.values(CORE_IMPORTS), ...Object.values(EDITOR_IMPORTS)]) for (const n of names) expect(declared, `${n} is imported and declared`).not.toContain(n);
  });

  it("import every core name the sections use, and name none that a core module does not export (proof M2 on the joined module)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "joined-"));
    try {
      const file = path.join(dir, "joined.js");
      fs.writeFileSync(file, joinedSections());
      const run = spawnSync(process.execPath, ["node_modules/oxlint/bin/oxlint", "-c", "config/oxlintrc.json", "--no-ignore", "-f", "json", file], { encoding: "utf8", maxBuffer: 64 << 20 });
      const text = run.stdout + run.stderr;
      const report = JSON.parse(text.slice(text.indexOf("{")));
      expect(report.diagnostics.map((d: { message: string }) => d.message)).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("only name what the core modules export", () => {
    for (const [mod, names] of Object.entries(CORE_IMPORTS)) {
      const src = read(`src/core/${mod}.js`);
      const exported = /export \{ ([^}]+) \};\s*$/.exec(src)![1].split(", ");
      for (const n of names) expect(exported, `${mod}: ${n}`).toContain(n);
    }
  });
});
