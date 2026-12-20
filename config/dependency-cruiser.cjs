/**
 * Proof P7 (dependency rules), read by scripts/check-deps.mjs. Paths are relative to the folder the script runs in (the repository root).
 * The rules are the ones the modernization spike (S-B12) ran on planted cases, hardened for the real tree.
 */

// THE ALLOWED IMPORT CYCLES (stage R1.5 S6). Four pairs of editor modules import each other: Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO.
// EDITOR_CYCLES below lists, for each of the four modules, the imports of the other three that sit in those cycles. It holds two imports beyond the pairs:
// io.js imports editor.js, and ui.js imports raycaster.js, and these close the longer cycles (ui, raycaster, editor, ui and io, editor, raycaster, io) that
// the pairs make together. Each module uses the others only when a function runs, never while the file loads, which ES modules allow.
// Stage R1.5 ruled that these cycles are not to be broken while the sections are moved. Stage R1.9 (split at the seams) may break them.
// Until then they are the only cycles that may exist, and any NEW cycle fails one of two rules:
//   no-circular             fails every cycle that passes through any file other than the four editor modules, such as render2d.js, main.js, src/core/ or src/birdseye/.
//   no-circular-<module>    fails an import that closes a cycle when the importing file is one of the four and the imported file is not listed for it in
//                           EDITOR_CYCLES. So a new import of ./io in editor.js, or of ./ui in raycaster.js, fails, although each of the four may sit in cycles with others.
// To allow another cycle on purpose, add the import to EDITOR_CYCLES in a pull request that says why, and names the stage that removes it.
const EDITOR_CYCLES = {
  editor: ["raycaster", "ui"],
  raycaster: ["editor", "io"],
  ui: ["editor", "io", "raycaster"],
  io: ["editor", "raycaster", "ui"],
};
const EDITOR_FOUR = "^src/editor/(" + Object.keys(EDITOR_CYCLES).join("|") + ")\\.js$";

module.exports = {
  forbidden: [
    {
      // Section 2.1 of the plan: the core knows nothing of the editor that uses it.
      name: "core-not-to-editor",
      severity: "error",
      from: { path: "^src/core/" },
      to: { path: "^src/editor/" },
    },
    {
      // Every cycle that passes through a file other than the four editor modules of EDITOR_CYCLES. via.pathNot matches "some module of the cycle is not one of the four".
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true, via: { pathNot: EDITOR_FOUR } },
    },
    ...Object.entries(EDITOR_CYCLES).map(([module, allowed]) => ({
      // An import that closes a cycle, written in one of the four editor modules, of a module that EDITOR_CYCLES does not list for it.
      name: "no-circular-" + module,
      severity: "error",
      from: { path: "^src/editor/" + module + "\\.js$" },
      to: { circular: true, pathNot: "^src/editor/(" + allowed.join("|") + ")\\.js$" },
    })),
    {
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      // A .js file that imports a .ts file. dependency-cruiser resolves an extensionless import to the .ts file and cannot tell it
      // from an explicit one, so this rule bans every such import. Stage R1.6 leaves .js importers pointing at renamed .ts files on
      // purpose until T11 (the last conversion step), so until T11 this rule only reports ("warn") and never fails the check.
      // At T11, change the severity to "error".
      name: "js-not-to-ts",
      severity: "warn",
      from: { path: "\\.js$" },
      to: { path: "\\.ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "require", "node", "default"] },
  },
};
