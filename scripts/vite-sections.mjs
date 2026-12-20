// Vite plugin for the phase 1 editor (stage R1.3, F2; stage R1.4 C1 made the four core files modules). It joins the editor section files of
// legacy/ that are not modules yet (stage R1.5 peels them one at a time) into one module, in the order below, so they run in one scope as they always have. The model, library, history and generators sections
// are real modules in src/core/ now, and the joined module imports from them the names the sections use. The section files are not changed.
// The module supplies the opener and imports, because src/editor/entry.js is empty on disk, and 08-io.js ends with "})();".
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OPEN = '(() => {\n"use strict";\n';

/** The editor sections still joined from legacy/, in the order they run. The four core sections are modules in src/core/. */
const SECTION_FILES = ["legacy/03-editor.js", "legacy/05-raycaster.js", "legacy/07-ui.js", "legacy/08-io.js"];

/** The names the five sections use from each core module (found with check:imports on the joined text; tests/index-html.test.ts keeps it complete). */
export const CORE_IMPORTS = {
  model: ["CATALOG", "CATALOG_BY_ID", "CATEGORIES", "COUNTERPART", "DEFAULT_SIZE", "DOOR_STATES", "DOOR_VARIANTS", "EDGE_TYPES", "GRID_FEET", "MAX_SIZE", "Model", "SCHEMA_VERSION", "SETTINGS", "SETTING_BY_ID", "SETTING_GROUPS", "TERRAINS", "TERRAIN_BY_ID", "VOID_BRUSH", "WINDOW_VARIANTS", "castRay", "catalogFor", "cellsEqual", "clamp", "clampObject", "clone", "creatureLabel", "edgeKey", "edgeValid", "edgesEqual", "effSize", "eraseIsEmpty", "eraseTargetAt", "eraseTargets", "feetBetween", "findObject", "flicker", "getCell", "getEdge", "getSetting", "inBounds", "isAutoLabel", "isConnector", "levelBelow", "locateObject", "makeCell", "makeEdge", "makeLevel", "makeMap", "makeObject", "measureFeet", "measureSquares", "migrate", "nearestEdge", "objectAt", "objectLayer", "playerView", "radiusCells", "roundTripOk", "serialize", "setEdge", "uid"],
  library: ["Library"],
  history: ["History", "createHistory"],
  generators: ["Generators"],
};

/** The names the joined module imports from the editor modules already peeled out of legacy/ (stage R1.5), from its own folder. Each peel adds one entry. */
export const EDITOR_IMPORTS = {
  render2d: ["Render2D"],
};

export function sectionFiles() {
  return [...SECTION_FILES];
}

/** The import lines at the top of the joined module, from the entry's own folder (src/editor/). */
export function coreImportLines() {
  return Object.entries(CORE_IMPORTS).map(([mod, names]) => `import { ${names.join(", ")} } from "../core/${mod}";\n`).join("");
}

/** The import lines for the peeled editor modules, which sit beside the entry in src/editor/. */
export function editorImportLines() {
  return Object.entries(EDITOR_IMPORTS).map(([mod, names]) => `import { ${names.join(", ")} } from "./${mod}";\n`).join("");
}

/** The joined module text: the core imports, the peeled editor modules' imports, the opener, then the sections still joined, byte for byte. */
export function joinedSections() {
  return coreImportLines() + editorImportLines() + OPEN + sectionFiles().map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("");
}

// src/editor/entry.js is an empty module on disk. Its text is replaced by the joined sections as Vite loads it, so no import names a module that
// dependency-cruiser cannot resolve (npm run check:deps fails on an import of a virtual id).
const ENTRY = path.join(ROOT, "src/editor/entry.js");

export function editorSections() {
  return {
    name: "editor-sections",
    enforce: "pre",
    transform(code, id) {
      if (path.resolve(id.split("?")[0]) !== ENTRY) return null;
      for (const f of sectionFiles()) this.addWatchFile(path.join(ROOT, f));
      return { code: joinedSections(), map: null };
    },
  };
}
