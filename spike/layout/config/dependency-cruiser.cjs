/** Rules: P7 (forbidden folder edges, no cycle) plus the .js -> .ts edge. */
module.exports = {
  forbidden: [
    { name: "core-not-to-editor", severity: "error", from: { path: "^src/core/" }, to: { path: "^src/editor/" } },
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    { name: "not-to-unresolvable", severity: "error", from: {}, to: { couldNotResolve: true } },
    { name: "js-not-to-ts", severity: "error", from: { path: "\\.js$" }, to: { path: "\\.ts$" } },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "require", "node", "default"] },
  },
};
