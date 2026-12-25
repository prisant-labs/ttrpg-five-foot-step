// The table files of src/core/tables/ (the object catalog since R1.9 X1) are core modules that model.ts imports. Two readers must know about every one of them:
// sectionOwnedNames (the oxlint globals guard: a name a section owns is never an accepted browser global) and readCoreModelText (the text the Bird's-eye browser
// scripts evaluate in a vm, which has no module loader). A table file that either reader does not know would leave names undeclared or unowned without any other test failing.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
// @ts-expect-error TS7016: no declaration file for the .mjs script, by design.
import { sectionOwnedNames, topLevelNames } from "../scripts/lib/section-names.mjs";
import { CATALOG } from "../src/core/model";

const repo = path.resolve(__dirname, "..");
const sourceFiles = createRequire(import.meta.url)("../scripts/lib/source-files.cjs") as {
  CORE_TABLE_FILES: string[];
  readCoreModelText(): string;
  readSource(base: string): string;
  moduleNames(dir: string): string[];
};
const tablesDir = path.join(repo, "src", "core", "tables");
const tableModules = sourceFiles.moduleNames(tablesDir);

describe("the table files of src/core/tables/", () => {
  it("there is at least one table file, so the tests below check something", () => {
    expect(tableModules).toContain("catalog");
  });

  it("sectionOwnedNames owns every top-level name of every table file", () => {
    const owned = new Set<string>(sectionOwnedNames(repo));
    for (const m of tableModules) {
      const names: string[] = topLevelNames(sourceFiles.readSource(path.join(tablesDir, m)));
      expect(names.length, `${m} declares no names`).toBeGreaterThan(0);
      for (const n of names) expect(owned.has(n), `${n} (declared in src/core/tables/${m}) is not a section-owned name`).toBe(true);
    }
    for (const n of ["CATALOG", "ALL", "entry", "door", "cr", "SIZES"]) expect(owned.has(n), n).toBe(true);
  });

  it("CORE_TABLE_FILES lists every file under src/core/tables/", () => {
    const listed = sourceFiles.CORE_TABLE_FILES.map((f) => path.basename(f)).sort();
    expect(listed).toEqual(tableModules.slice().sort());
  });

  it("readCoreModelText evaluates in a vm, and its CATALOG has as many rows as the module's", () => {
    const sandbox: Record<string, unknown> = { console };
    vm.createContext(sandbox);
    const length = vm.runInContext(sourceFiles.readCoreModelText() + "\n;CATALOG.length", sandbox);
    expect(length).toBe(CATALOG.length);
    expect(length).toBeGreaterThan(100);
    expect(vm.runInContext('makeEdge(0, 0, "n", "door", "closed", "hedge").variant', sandbox)).toBe("wood"); // makeEdge reads fences.ts, which the text must hold too
  });

  it("no two of the files that readCoreModelText joins declare the same top-level name", () => {
    const seen = new Map<string, string>();
    for (const b of [...sourceFiles.CORE_TABLE_FILES, "src/core/fences", "src/core/model"]) {
      for (const n of topLevelNames(sourceFiles.readSource(path.join(repo, b))) as string[]) {
        expect(seen.has(n), `${n} is declared in ${seen.get(n)} and in ${b}`).toBe(false);
        seen.set(n, b);
      }
    }
  });

  it("every file in CORE_TABLE_FILES exists", () => {
    for (const b of sourceFiles.CORE_TABLE_FILES) expect(fs.existsSync(path.join(repo, b + ".ts")), b).toBe(true);
  });
});
