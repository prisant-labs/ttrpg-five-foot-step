// Names that the nine editor sections own: every top-level var, let, const, function and class of the four core modules in src/core/ (model, library, history,
// generators) and of the editor modules in src/editor/ (render2d, raycaster, io, ui and editor). Since stage R1.5 S6 every section is a module and legacy/ is gone.
// "Top level" means the top of a module's own scope. A name declared at the top of one section is visible to the others through imports, and it must
// never be accepted as a browser global (proof M2, check:imports).
// A test (tests/proof-tool-imports.test.ts) uses this to check that config/oxlintrc.json lists no such name.
//   node scripts/lib/section-names.mjs [<repository root>]    prints the names as a JSON array
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst } from "rolldown/parseAst";
import sourceFiles from "./source-files.cjs";

function patternNames(pattern, out) {
  if (!pattern) return;
  switch (pattern.type) {
    case "Identifier": out.push(pattern.name); break;
    case "ObjectPattern": pattern.properties.forEach((p) => patternNames(p.type === "RestElement" ? p.argument : p.value, out)); break;
    case "ArrayPattern": pattern.elements.forEach((e) => patternNames(e, out)); break;
    case "AssignmentPattern": patternNames(pattern.left, out); break;
    case "RestElement": patternNames(pattern.argument, out); break;
  }
}

/** The top-level names of one source text. A section is parsed as a module, which is enough for declarations. */
export function topLevelNames(source) {
  const names = [];
  for (const node of parseAst(source, { sourceType: "module" }).body) {
    const decl = node.type === "ExportNamedDeclaration" && node.declaration ? node.declaration : node;
    if (decl.type === "VariableDeclaration") decl.declarations.forEach((d) => patternNames(d.id, names));
    else if ((decl.type === "FunctionDeclaration" || decl.type === "ClassDeclaration") && decl.id) names.push(decl.id.name);
  }
  return names;
}

const CORE_MODULES = ["model", "library", "history", "generators"];
const EDITOR_MODULES = ["render2d", "raycaster", "io", "ui", "editor"];

/** Every name owned by a section, read from src/core/ and src/editor/ under the repository root. Each file is parsed whole. A module is found as .ts or .js (stage R1.6 renames them
 * one at a time); a .ts file has its types stripped first, so the parse sees JavaScript. */
export function sectionOwnedNames(root = ".") {
  const owned = new Set();
  for (const [dir, modules] of [["core", CORE_MODULES], ["editor", EDITOR_MODULES]]) {
    for (const m of modules) {
      const base = path.join(root, "src", dir, m);
      if (sourceFiles.findSource(base)) topLevelNames(sourceFiles.readSource(base)).forEach((n) => owned.add(n));
    }
  }
  // Every file under src/core/tables/ (the object catalog and any table that follows it) is a core module too: model.ts imports its names.
  const tables = path.join(root, "src", "core", "tables");
  if (fs.existsSync(tables)) for (const m of sourceFiles.moduleNames(tables)) topLevelNames(sourceFiles.readSource(path.join(tables, m))).forEach((n) => owned.add(n));
  return [...owned].sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(sectionOwnedNames(process.argv[2] || ".")));
}
