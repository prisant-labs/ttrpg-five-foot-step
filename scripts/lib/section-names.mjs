// Names that the nine editor sections own: every top-level var, let, const, function and class of the sections still in legacy/0*.js, of the
// four core modules in src/core/ (model, library, history, generators; stage R1.4 moved them there) and of the editor modules in src/editor/
// that stage R1.5 peeled out of legacy/ (render2d and raycaster so far).
// "Top level" means the top of a section's own scope. The sections run in one scope or import from one another, so a name declared at the
// top of one section is visible to the others, and it must never be accepted as a browser global (proof M2, check:imports).
// A test (tests/proof-tool-imports.test.ts) uses this to check that config/oxlintrc.json lists no such name.
//   node scripts/lib/section-names.mjs [<legacy dir>]    prints the names as a JSON array
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst } from "rolldown/parseAst";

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
/** The editor sections stage R1.5 has peeled into src/editor/. Each peel adds its file name here. */
const EDITOR_MODULES = ["render2d", "raycaster"];

/** Every name owned by a section. legacy/08-io.js ends with the line that closes the wrapping function, which is cut off before parsing. The core modules are read from src/core/ and the peeled editor modules from src/editor/, beside the legacy folder. */
export function sectionOwnedNames(legacyDir = "legacy") {
  const owned = new Set();
  for (const m of CORE_MODULES) {
    const file = path.join(legacyDir, "..", "src", "core", m + ".js");
    if (fs.existsSync(file)) topLevelNames(fs.readFileSync(file, "utf8")).forEach((n) => owned.add(n));
  }
  for (const m of EDITOR_MODULES) {
    const file = path.join(legacyDir, "..", "src", "editor", m + ".js");
    if (fs.existsSync(file)) topLevelNames(fs.readFileSync(file, "utf8")).forEach((n) => owned.add(n));
  }
  for (const file of fs.readdirSync(legacyDir).filter((f) => /^0.*\.js$/.test(f)).sort()) {
    let source = fs.readFileSync(path.join(legacyDir, file), "utf8");
    if (file.startsWith("08")) source = source.replace(/\n\}\)\(\);\s*$/, "\n");
    topLevelNames(source).forEach((n) => owned.add(n));
  }
  return [...owned].sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(sectionOwnedNames(process.argv[2] || "legacy")));
}
