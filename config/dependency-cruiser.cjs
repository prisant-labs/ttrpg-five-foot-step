/**
 * Proof P7 (dependency rules), read by scripts/check-deps.mjs. Paths are relative to the folder the script runs in (the repository root).
 * The rules are the ones the modernization spike (S-B12) ran on planted cases, hardened for the real tree.
 */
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
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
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
