// index.html is the page Vite builds the editor from, and scripts/vite-sections.mjs joins the editor sections that are still joined into the module it loads
// (stage R1.4 C1 removed legacy/head.html and legacy/foot.html, the one-file build's page, so index.html is the only source of the page now).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CORE_IMPORTS, EDITOR_IMPORTS, joinedSections, sectionFiles } from "../scripts/vite-sections.mjs";

const read = (f: string) => fs.readFileSync(f, "utf8");

describe("index.html", () => {
  it("holds exactly one script tag, the module entry", () => {
    const index = read("index.html");
    expect(index.split("<script").length - 1).toBe(1);
    expect(index).toContain('<script type="module" src="/src/editor/entry.js"></script>\n');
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
  it("are the four editor files not yet peeled, in the order they run, and all exist", () => {
    expect(sectionFiles()).toEqual(["legacy/03-editor.js", "legacy/05-raycaster.js", "legacy/07-ui.js", "legacy/08-io.js"]);
    for (const f of sectionFiles()) expect(fs.existsSync(f), f).toBe(true);
  });

  it("import from the four core modules and the peeled editor modules, then open the wrapper, then hold the four files byte for byte", () => {
    const text = joinedSections();
    const importLines = text.slice(0, text.indexOf('(() => {\n"use strict";\n'));
    expect(importLines.trim().split("\n").length).toBe(Object.keys(CORE_IMPORTS).length + Object.keys(EDITOR_IMPORTS).length);
    for (const mod of Object.keys(CORE_IMPORTS)) {
      expect(fs.existsSync(`src/core/${mod}.js`), mod).toBe(true);
      expect(importLines).toContain(`from "../core/${mod}";`);
    }
    for (const mod of Object.keys(EDITOR_IMPORTS)) {
      expect(fs.existsSync(`src/editor/${mod}.js`), mod).toBe(true);
      expect(importLines).toContain(`from "./${mod}";`);
    }
    expect(text.endsWith(sectionFiles().map(read).join(""))).toBe(true);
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
