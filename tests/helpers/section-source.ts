// Reads the source text of one editor section by its role. Tests that check what a section's source contains use this,
// so they do not name a path. When a section moves (stage R1.4 moves the four core sections, R1.5 the rest), the move edits
// the PATHS table below and no test.
// A path with no extension (the core and editor modules) is a module name: it resolves to .ts first, then .js, so renaming a module in stage R1.6 needs no edit
// here, and its text is returned with the types stripped (tests/helpers/source-files.ts). A path with an extension is a file, read as written.
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findSource, readSource } from "./source-files";

export type SectionRole = "Birdseye" | "Model" | "Library" | "History" | "Editor" | "Render2D" | "Raycaster" | "Generators" | "UI" | "IO";

/** The known places of each section, relative to the repository root, tried in order. The first that exists wins. */
const PATHS: Record<SectionRole, string[]> = {
  // Not a section of the editor: the Bird's-eye page's PARCHMENT table. It moved with R1.8 BE1 from the one-file page to the module that holds the ink code.
  Birdseye: ["src/birdseye/ink.ts", "prototypes/spike3d/index.html"],
  Model: ["src/core/model"],
  Library: ["src/core/library"],
  History: ["src/core/history"],
  Editor: ["src/editor/editor"],
  Render2D: ["src/editor/render2d"],
  Raycaster: ["src/editor/raycaster"],
  Generators: ["src/core/generators"],
  UI: ["src/editor/ui"],
  IO: ["src/editor/io"],
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const isModule = (p: string): boolean => extname(p) === "";

/** Finds the first known place of a section that exists. `path` is relative to the repository root and has the extension the file has now. */
function locate(role: SectionRole): { path: string; module: boolean } {
  for (const p of PATHS[role]) {
    if (isModule(p)) {
      const found = findSource(join(ROOT, p));
      if (found) return { path: p + extname(found), module: true };
    } else if (existsSync(join(ROOT, p))) return { path: p, module: false };
  }
  throw new Error(`section ${role} was not found at any of: ${PATHS[role].join(", ")} (a name without an extension is tried as .ts, then .js)`);
}

/** The path of a section, relative to the repository root. Throws when none of its known paths exists. */
export function sectionPath(role: SectionRole): string {
  return locate(role).path;
}

/** The source text of a section. A module is read as JavaScript (a .ts file has its types stripped). */
export function sectionSource(role: SectionRole): string {
  const { path, module } = locate(role);
  return module ? readSource(join(ROOT, path.slice(0, -extname(path).length))) : readFileSync(join(ROOT, path), "utf8");
}
