// Vite plugin for the phase 1 editor (stage R1.3, F2; stage R1.4 C1 made the four core files modules). It joins the editor section files of
// legacy/ that are not modules yet (stage R1.5 peels them one at a time) into one module, in the order below, so they run in one scope as they always have. The model, library, history and generators sections
// are real modules in src/core/ now, and the joined module imports from them the names the sections use. The section files are not changed.
// The joined text runs at the top level of the module (a module is strict already, so no wrapper function and no "use strict" are needed). The
// plugin adds the import lines and one export line, because src/editor/entry.js is empty on disk, and it cuts nothing: the "})();" that closed
// the old wrapper left with 08-io.js (stage R1.5 S3). Since S4 only legacy/03-editor.js is joined, and it is the last one: S5 peels it. The export line
// (JOINED_EXPORTS) lets the peeled modules import the names they use at call time from "./entry", which makes an import cycle that ES modules
// allow (stage R1.5 S2). Since S3, src/editor/main.js is the page's entry and the module that runs last (see the comment at its top).
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

/** The editor sections still joined from legacy/, in the order they run. The four core sections are modules in src/core/. */
const SECTION_FILES = ["legacy/03-editor.js"];

/** The names the sections use from each core module (found with check:imports on the joined text; tests/index-html.test.ts keeps it complete). */
export const CORE_IMPORTS = {
  model: ["CATALOG", "CATALOG_BY_ID", "CATEGORIES", "COUNTERPART", "DEFAULT_SIZE", "DOOR_STATES", "DOOR_VARIANTS", "EDGE_TYPES", "GRID_FEET", "MAX_SIZE", "Model", "SCHEMA_VERSION", "SETTINGS", "SETTING_BY_ID", "SETTING_GROUPS", "TERRAINS", "TERRAIN_BY_ID", "VOID_BRUSH", "WINDOW_VARIANTS", "castRay", "catalogFor", "cellsEqual", "clamp", "clampObject", "clone", "creatureLabel", "edgeKey", "edgeValid", "edgesEqual", "effSize", "eraseIsEmpty", "eraseTargetAt", "eraseTargets", "feetBetween", "findObject", "flicker", "getCell", "getEdge", "getSetting", "inBounds", "isAutoLabel", "isConnector", "levelBelow", "locateObject", "makeCell", "makeEdge", "makeLevel", "makeMap", "makeObject", "measureFeet", "measureSquares", "migrate", "nearestEdge", "objectAt", "objectLayer", "playerView", "radiusCells", "roundTripOk", "serialize", "setEdge", "uid"],
  library: ["Library"],
  history: ["History", "createHistory"],
  generators: ["Generators"],
};

/** The names the joined module imports from the editor modules already peeled out of legacy/ (stage R1.5), from its own folder. Each peel adds one entry. */
export const EDITOR_IMPORTS = {
  render2d: ["Render2D"],
  raycaster: ["Raycaster"],
  io: ["IO"],
  ui: ["UI"],
};

/**
 * The names that peeled modules import from "./entry" (the joined module's own file), for use at call time. Each peel adds the names it needs.
 * Bus, Editor and TOOLS are declared in the joined section. IO is imported from ./io and UI from ./ui (EDITOR_IMPORTS) and exported again, so raycaster.js
 * and main.js keep the imports they had before IO and UI moved (stage R1.5 S3 and S4), and ui.js takes IO from here instead of from ./io. io.js imports UI from ./ui (for the running order),
 * so ui.js importing io.js too would be a cycle that dependency-cruiser sees (npm run check:deps); through this file it sees none, because the file is empty on disk.
 * TOOLS joined the list in S4, because ui.js uses it (at call time).
 */
export const JOINED_EXPORTS = ["Bus", "Editor", "IO", "TOOLS", "UI"];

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

/** The line that exports the joined sections' names to the peeled modules. */
export function joinedExportLine() {
  return `export { ${JOINED_EXPORTS.join(", ")} };\n`;
}

/** The sections still joined, byte for byte. */
function joinedBody() {
  return sectionFiles().map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("");
}

/** The joined module text: the core imports, the peeled editor modules' imports, the sections still joined at the top level of the module, then the export line. */
export function joinedSections() {
  return coreImportLines() + editorImportLines() + joinedBody() + joinedExportLine();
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
