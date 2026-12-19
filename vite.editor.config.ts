// SPIKE ONLY (branch spike/modernization-build-a, never merged). Builds the phase 1 editor with Vite from the unchanged
// legacy/head.html and the legacy/*.js sections, in the order scripts/build-legacy.sh joins them.
// Build step 1 (default): all nine sections are joined into one module by this small plugin.
// Build step 2 (npm run build:vite:module, or EDITOR_STEP=2; criterion S-B2): legacy/04-render2d.js is a real ES module. The file itself is
// untouched on disk. A transform hook adds one import line on top (17 names from the core) and one export line at the bottom, so the module
// is the real file at its real path. 01, 01b and 02 become a "core" module that exports every top-level name; 03, 05, 06, 07 and 08 stay joined
// in the IIFE and import the core names and Render2D.
// EDITOR_ORDER=1 appends a line to every module that records the order in which the modules ran (globalThis.__order), for the load-order check.
import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { parseAst } from "rolldown/parseAst";

const ROOT = import.meta.dirname;
const STEP = process.env.EDITOR_STEP === "2" || process.argv.join(" ").includes("--mode module") ? 2 : 1; // the mode flag works the same on Windows and Linux
const ORDER = process.env.EDITOR_ORDER === "1";
const MAIN_ID = "virtual:editor-main";
const CORE_ID = "virtual:editor-core";
// S-B8: a dummy chunk behind a switch. The page asks for it only when its address has ?spikechunk=1 (a dynamic import), so with the switch off no request is made.
const CHUNK_ID = "virtual:dummy-chunk";
const SWITCH = '\nif (new URLSearchParams(location.search).get("spikechunk") === "1") import("' + CHUNK_ID + '").then((m) => { window.__spikeChunk = m.default; });\n';
const CORE = ["01-model.js", "01b-library.js", "02-history.js"];
const MODULE_FILE = path.resolve(ROOT, "legacy/04-render2d.js");
// The free names of 04-render2d.js: found with the type checker (each file as its own project, checkJs, "Cannot find name"). All are top-level names of the core.
const RENDER2D_NEEDS = ["clamp", "getEdge", "effSize", "findObject", "TERRAIN_BY_ID", "CATALOG_BY_ID", "getSetting", "measureSquares", "radiusCells", "objectLayer", "measureFeet", "isConnector", "getCell", "castRay", "TERRAINS", "SETTINGS", "CATALOG"];
const mark = (name: string) => (ORDER ? `\n;(globalThis.__order = globalThis.__order || []).push("${name}");\n` : "");

// Top-level declared names of a piece of source, found with the parser that Vite already ships.
function topLevelNames(code: string): string[] {
  const names: string[] = [];
  const pat = (p: any): void => {
    if (!p) return;
    if (p.type === "Identifier") names.push(p.name);
    else if (p.type === "ObjectPattern") p.properties.forEach((q: any) => pat(q.value ?? q.argument));
    else if (p.type === "ArrayPattern") p.elements.forEach(pat);
    else if (p.type === "AssignmentPattern") pat(p.left);
    else if (p.type === "RestElement") pat(p.argument);
  };
  for (const n of parseAst(code).body as any[]) {
    if (n.type === "VariableDeclaration") n.declarations.forEach((d: any) => pat(d.id));
    else if ((n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") && n.id) names.push(n.id.name);
  }
  return names;
}
const OPEN = '<script>\n(() => {\n"use strict";\n';
const legacy = (f: string) => fs.readFileSync(path.resolve(ROOT, "legacy", f), "utf8");

// The order of the sections is read from the cat line of scripts/build-legacy.sh, so the two builds cannot drift apart.
const sectionFiles = (): string[] => {
  const cat = fs.readFileSync(path.resolve(ROOT, "scripts/build-legacy.sh"), "utf8").split("\n").find((l) => l.startsWith("cat "));
  if (!cat) throw new Error("no cat line in scripts/build-legacy.sh");
  return cat.split(/\s+/).filter((t) => /^legacy\/\d.*\.js$/.test(t)).map((t) => t.slice("legacy/".length));
};
// 08-io.js ends the IIFE that head.html opens. foot.html then closes the script, body and html.
const joined = (files: string[]) => files.map(legacy).join("");

function editorPlugin(): Plugin {
  return {
    name: "editor-sections",
    resolveId(id, importer) {
      if (id === MAIN_ID || id === CORE_ID || id === CHUNK_ID) return "\0" + id;
      if (STEP === 2 && id === "./04-render2d.js" && importer === "\0" + MAIN_ID) return MODULE_FILE;
      return null;
    },
    load(id) {
      if (id === "\0" + MAIN_ID) {
        const files = sectionFiles();
        if (STEP === 1) return '(() => {\n"use strict";\n' + joined(files) + SWITCH;
        const coreNames = topLevelNames(joined(CORE));
        const rest = files.filter((f) => !CORE.includes(f) && f !== "04-render2d.js");
        return `import { ${coreNames.join(", ")} } from "${CORE_ID}";\nimport { Render2D } from "./04-render2d.js";\n(() => {\n"use strict";\n` + joined(rest) + SWITCH + mark("main");
      }
      if (id === "\0" + CHUNK_ID) return 'export default "dummy chunk loaded: ' + "x".repeat(2000) + '";\n';
      if (id === "\0" + CORE_ID) {
        const code = joined(CORE);
        return code + `\nexport { ${topLevelNames(code).join(", ")} };\n` + mark("core");
      }
      return null;
    },
    transform(code, id) {
      if (STEP === 2 && id === MODULE_FILE) return `import { ${RENDER2D_NEEDS.join(", ")} } from "${CORE_ID}";\n` + code.replace(/\n*$/, "\n") + "export { Render2D };\n" + mark("render2d");
      return null;
    },
    transformIndexHtml: {
      order: "pre",
      handler() {
        const head = legacy("head.html");
        const i = head.lastIndexOf(OPEN);
        if (i < 0) throw new Error("head.html does not end with the script opener");
        const foot = legacy("foot.html");
        const tail = foot.slice(foot.indexOf("</script>") + "</script>".length); // "\n</body>\n</html>\n"
        return head.slice(0, i) + '<script type="module">import "' + MAIN_ID + '";</script>' + tail;
      },
    },
  };
}

export default defineConfig({
  root: path.resolve(ROOT, "trial-editor"),
  base: "./",
  plugins: [editorPlugin()],
  // cssMinify off keeps head.html's inline <style> block byte for byte (criterion S-B4).
  build: { outDir: path.resolve(ROOT, process.env.OUT || (STEP === 2 ? "dist-vite-module" : "dist-vite")), emptyOutDir: true, cssMinify: false, chunkSizeWarningLimit: 1600 },
});
