// Reads the source text of one editor section by its role. Tests that check what a section's source contains use this,
// so they do not name a path. When a section moves (stage R1.4 moves the four core sections, R1.5 the rest), the move edits
// the PATHS table below and no test.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type SectionRole = "Birdseye" | "Model" | "Library" | "History" | "Editor" | "Render2D" | "Raycaster" | "Generators" | "UI" | "IO";

/** The known places of each section, relative to the repository root, tried in order. The first that exists wins. */
const PATHS: Record<SectionRole, string[]> = {
  // Not a section of the editor: the Bird's-eye page's PARCHMENT table. It moved with R1.8 BE1 from the one-file page to the module that holds the ink code.
  Birdseye: ["src/birdseye/ink.js", "prototypes/spike3d/index.html"],
  Model: ["legacy/01-model.js"],
  Library: ["legacy/01b-library.js"],
  History: ["legacy/02-history.js"],
  Editor: ["legacy/03-editor.js"],
  Render2D: ["legacy/04-render2d.js"],
  Raycaster: ["legacy/05-raycaster.js"],
  Generators: ["legacy/06-generators.js"],
  UI: ["legacy/07-ui.js"],
  IO: ["legacy/08-io.js"],
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** The path of a section, relative to the repository root. Throws when none of its known paths exists. */
export function sectionPath(role: SectionRole): string {
  const found = PATHS[role].find((p) => existsSync(join(ROOT, p)));
  if (!found) throw new Error(`section ${role} was not found at any of: ${PATHS[role].join(", ")}`);
  return found;
}

/** The source text of a section. */
export function sectionSource(role: SectionRole): string {
  return readFileSync(join(ROOT, sectionPath(role)), "utf8");
}
