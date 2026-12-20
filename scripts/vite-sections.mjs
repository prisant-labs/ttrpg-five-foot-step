// Vite plugin for the phase 1 editor (stage R1.3, F2). It began as the plugin that joined the editor section files of legacy/ into one module. Stage R1.4 C1 made the four core
// files modules, and stage R1.5 peeled the others out one at a time (S1 to S5), so nothing is joined any more: legacy/ holds no editor section. What is left of the plugin is
// a pure re-export hub. It fills src/editor/entry.js, which is empty on disk, with the import lines for the peeled modules that declare or re-export Bus, Editor, IO, TOOLS and UI,
// and one export line (JOINED_EXPORTS). The peeled modules import those names from "./entry" and use them only when a function runs, never at load, which makes import
// cycles that ES modules allow (stage R1.5 S2). Since S3, src/editor/main.js is the page's entry and the module that runs last (see the comment at its top).
// STAGE R1.5 S6 DELETES THIS FILE (and scripts/vite-sections.d.mts, and src/editor/entry.js): the modules then import one another directly, and main.js imports them directly.
// The core imports the hub carried while the Editor section was joined (CORE_IMPORTS) are gone: the hub uses no core name, and src/editor/editor.js imports its own.
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

/**
 * The names the hub imports from the editor modules, in the order written, from its own folder (src/editor/). The order is part of the running order (see below):
 * ./editor first, because entering it runs the raycaster (which editor.js imports) and then the Editor body, before ./ui. ./io and ./ui are already being entered
 * (main.js enters ./io, which enters ./ui, which enters this file), so the hub only re-exports them.
 */
export const EDITOR_IMPORTS = {
  editor: ["Bus", "Editor", "TOOLS"],
  io: ["IO"],
  ui: ["UI"],
};

/**
 * The names that peeled modules import from "./entry" (the hub's own file), for use at call time. Each peel added the names it needed.
 * Bus, Editor and TOOLS come from ./editor, IO from ./io and UI from ./ui (EDITOR_IMPORTS), so raycaster.js, ui.js and main.js keep the imports they had before the peels.
 * ui.js takes IO from here instead of from ./io: io.js imports UI from ./ui (for the running order), so ui.js importing io.js too would be a cycle that dependency-cruiser sees
 * (npm run check:deps). The real cycles (ui.js and io.js through IO and UI, editor.js through ui.js and raycaster.js, ui.js through ./entry and ./raycaster) stay invisible to
 * check:deps by design while this file is empty on disk, because the hub's imports are added only at build time. S6 makes them visible again, and then the import lines that
 * set the order are the ones written in the modules themselves.
 */
export const JOINED_EXPORTS = ["Bus", "Editor", "IO", "TOOLS", "UI"];

/** The import lines for the peeled editor modules, which sit beside the entry in src/editor/. */
export function editorImportLines() {
  return Object.entries(EDITOR_IMPORTS).map(([mod, names]) => `import { ${names.join(", ")} } from "./${mod}";\n`).join("");
}

/** The line that exports the peeled modules' names to the modules that import them from "./entry". */
export function joinedExportLine() {
  return `export { ${JOINED_EXPORTS.join(", ")} };\n`;
}

/** The hub text: the import lines, then the export line. It holds no statement that runs, so the module has no body of its own. */
export function hubText() {
  return editorImportLines() + joinedExportLine();
}

// src/editor/entry.js is an empty module on disk. Its text is replaced by the hub as Vite loads it, so no import names a module that
// dependency-cruiser cannot resolve (npm run check:deps fails on an import of a virtual id).
const ENTRY = path.join(ROOT, "src/editor/entry.js");

export function editorSections() {
  return {
    name: "editor-sections",
    enforce: "pre",
    transform(code, id) {
      if (path.resolve(id.split("?")[0]) !== ENTRY) return null;
      return { code: hubText(), map: null };
    },
  };
}
