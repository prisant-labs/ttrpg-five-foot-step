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
//   no-circular             fails every cycle that passes through any file other than the four editor modules, such as render2d.js, main.ts, src/core/ or src/birdseye/.
//   no-circular-<module>    fails an import that closes a cycle when the importing file is one of the four and the imported file is not listed for it in
//                           EDITOR_CYCLES. So a new import of ./io in editor.js, or of ./ui in raycaster.js, fails, although each of the four may sit in cycles with others.
// To allow another cycle on purpose, add the import to EDITOR_CYCLES in a pull request that says why, and names the stage that removes it.
const EDITOR_CYCLES = {
  editor: ["raycaster", "ui"],
  raycaster: ["editor", "io"],
  ui: ["editor", "io", "raycaster"],
  io: ["editor", "raycaster", "ui"],
};
// Stage R1.6 renames these files from .js to .ts one at a time, so every pattern below accepts either extension. An extensionless import such as "./render2d" resolves to the
// .js file while it is JavaScript and to the .ts file once it is renamed, and never to a .d.ts stand-in of src/editor/ (dependency-cruiser tries .js before .ts and .d.ts,
// and a renamed module has no stand-in). tests/proof-tool-deps.test.ts plants a .d.ts beside a .js and checks which one a cycle names.
const EXT = "\\.(js|ts)$";
const EDITOR_FOUR = "^src/editor/(" + Object.keys(EDITOR_CYCLES).join("|") + ")" + EXT;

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
      // Stage R1.7 (platform layer, docs/ARCHITECTURE.md "The platform layer"): the platform layer is a leaf. A file in src/platform/ imports only
      // other files of src/platform/, never the editor, the core, the Bird's-eye page or an npm package, so either adapter fits under any caller.
      name: "platform-is-a-leaf",
      severity: "error",
      from: { path: "^src/platform/" },
      to: { pathNot: "^src/platform/" },
    },
    {
      // The adapters are private to src/platform/: index.ts picks one at build time (L4), so the web bundle carries no desktop code.
      // Callers import index.ts, types.ts or startup-link.ts, never web*.ts or desktop*.ts.
      name: "platform-adapters-private",
      severity: "error",
      from: { pathNot: "^src/platform/" },
      to: { path: "^src/platform/(web|desktop)" },
    },
    {
      // The core stays pure data and logic: no storage, no window, so generators stay deterministic and the tests reach it in Node.
      name: "core-not-to-platform",
      severity: "error",
      from: { path: "^src/core/" },
      to: { path: "^src/platform/" },
    },
    {
      // The town generator (src/town/generate/) makes an ordinary town document. It may use the town core and its own folder and nothing else: not the drawing
      // code, not the page and not a package. The core never imports it (the rule below). config/oxlintrc.town.json refuses the same globals here.
      name: "town-generate-is-headless",
      severity: "error",
      from: { path: "^src/town/generate/" },
      to: { pathNot: "^src/town/(core|generate)/" },
    },
    {
      // The town core (src/town/core/) is the data of the town editor: its document, its history and the geometry of editing. It must run in Node
      // and in a worker, and stay deterministic. Allowlist form: it imports its own folder and nothing else, so no import can bring a page in.
      // config/oxlintrc.town.json refuses the globals of a page, the network, the clock and Math.random, which an import rule cannot see
      // (check:deps runs both). Neither sees a global reached by another name, or Math.sin used as a source of chance.
      name: "town-core-is-headless",
      severity: "error",
      from: { path: "^src/town/core/" },
      to: { pathNot: "^src/town/core/" },
    },
    {
      // The battle map of a building (src/town/interiors/) is made of the battle map core's own floors and objects, so this one folder of the town reads that core:
      // its model and its types, and not the generators, which would come into the town page with it. Otherwise it is as headless as the town core.
      name: "town-interiors-is-headless",
      severity: "error",
      from: { path: "^src/town/interiors/" },
      to: { pathNot: "^src/(town/(core|interiors)/|core/(model|types)\\.ts$)" },
    },
    {
      // The town's drawing code (src/town/draw/) turns a town into a picture. It uses the browser's canvas, so it is not headless, but it knows nothing of
      // the interface that is around it, of the battle map editor or of a library. Allowlist form: its own folder and the town core, and nothing else.
      name: "town-draw-imports-town-core-only",
      severity: "error",
      from: { path: "^src/town/draw/" },
      to: { pathNot: "^src/town/(core|draw)/" },
    },
    {
      // Keeping towns (src/town/keep/) is a set of rules that the tests run in Node. The browser is handed to it, so of the platform layer it sees the types only.
      name: "town-keep-is-headless",
      severity: "error",
      from: { path: "^src/town/keep/" },
      to: { pathNot: "^src/(town/(core|keep)/|platform/types\\.ts$)" },
    },
    {
      // The town editor's page (src/town/main.ts and src/town/ui/) stands on the town's own folders and on its own door to the browser (src/platform/town.ts).
      // Allowlist form: the battle map editor, its core and its door (src/platform/index.ts) stay out, and so does every library.
      name: "town-page-imports-town-only",
      severity: "error",
      from: { path: "^src/town/(main\\.ts$|ui/)" },
      to: { pathNot: "^src/(town/|platform/(town|types)\\.ts$)" },
    },
    {
      // The other way round: nothing outside src/town/ imports the town editor, so the battle map editor and Bird's-eye never carry it.
      name: "nothing-imports-the-town",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(town/|platform/(town|web-towns)\\.ts$)" },
      to: { path: "^src/(town/|platform/(town|web-towns)\\.ts$)" },
    },
    {
      // Stage R1.9 X7 (plan section 5b bin 3, "first person in a Web Worker"; amendment GO-10): render() and its helpers live in fp-render.ts, and the types and
      // constants they share with raycaster.ts live in fp-shared.ts. Those two files must be able to run in a worker, so each may import only src/core/, the other of the
      // two, and render2d.ts (for rgbOf and mix). Allowlist form: a new import, of ./ui or ./io or anything else, fails at once. config/oxlintrc.worker.json adds the
      // browser globals a worker lacks (check:deps runs both).
      name: "fp-render-worker-safe",
      severity: "error",
      from: { path: "^src/editor/fp-(render|shared)\\.ts$" },
      to: { pathNot: "^src/(core/|editor/(fp-render|fp-shared|render2d)\\.ts$)" },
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
      from: { path: "^src/editor/" + module + EXT },
      to: { circular: true, pathNot: "^src/editor/(" + allowed.join("|") + ")" + EXT },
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
      // purpose until T11 (the last conversion step), so this rule only reports ("warn") and never fails the check. T11 left it at "warn": no .js file is
      // left in src/, so it cannot fire on the real tree; making it "error" would also change two assertions in tests/proof-tool-deps.test.ts.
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
