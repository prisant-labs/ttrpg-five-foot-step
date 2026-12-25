// Reads the source files of src/core/ and src/editor/ by module name, so that a script does not care whether a module is still a .js file or has become a .ts file.
// Stage R1.6 renames those files one at a time (history.js to history.ts, and so on), and every reader that named a literal ".js" path would break on its rename.
// The tests have their own copy of this logic in tests/helpers/source-files.ts (TypeScript); tests/source-files.test.ts checks that the two agree.
//
// A "base" is a path without its extension, such as "src/editor/editor" or an absolute path. Rules:
//   - resolveSource looks for <base>.ts first, then <base>.js, and throws when neither exists (a missing file is never hidden). findSource returns null instead.
//   - readSource gives the text of that file. A .ts file is run through module.stripTypeScriptTypes in "strip" mode, which turns every type into spaces and
//     keeps every line and column, so a reader that parses or pattern-matches the text sees plain JavaScript.
//   - moduleNames lists the modules of a folder as base names without an extension. It skips .d.ts stand-ins and the types-only files (types.ts).
const fs = require("node:fs");
const path = require("node:path");
const { stripTypeScriptTypes } = require("node:module");

const EXTENSIONS = [".ts", ".js"];
const TYPES_ONLY = new Set(["types"]); // src/core/types.ts and src/editor/types.ts hold types only and own no runtime names

/** The path of the module whose base is given, or null. .ts wins over .js. */
function findSource(base) {
  for (const ext of EXTENSIONS) if (fs.existsSync(base + ext)) return base + ext;
  return null;
}

/** Like findSource, but a module that has neither a .ts nor a .js file is an error. */
function resolveSource(base) {
  const found = findSource(base);
  if (!found) throw new Error("source file not found: " + base + EXTENSIONS.join(" or " + base));
  return found;
}

/** The source text of a module, as JavaScript: a .ts file has its types stripped first. */
function readSource(base) {
  const file = resolveSource(base);
  const text = fs.readFileSync(file, "utf8");
  return file.endsWith(".ts") ? stripTypeScriptTypes(text, { mode: "strip" }) : text;
}

/** The module names (file names without .ts or .js) in a folder, sorted, with .d.ts stand-ins and types-only files left out. */
function moduleNames(dir) {
  const names = new Set();
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".d.ts")) continue;
    const ext = EXTENSIONS.find((e) => f.endsWith(e));
    if (!ext) continue;
    const name = f.slice(0, -ext.length);
    if (!TYPES_ONLY.has(name)) names.add(name);
  }
  return [...names].sort();
}

// The table files of src/core/tables/ that model.ts imports, in the order a vm must see them (model.ts reads their names at load time). A split that adds a table file adds it here.
const CORE_TABLE_FILES = ["src/core/tables/catalog", "src/core/tables/terrains", "src/core/tables/settings"];

/**
 * The text of the core model for a vm that has no module loader: the table files, fences.ts, then model.ts, as JavaScript with every import and export statement removed,
 * so the names of the tables are plain top-level names in front of model.ts. Three Bird's-eye browser scripts evaluate it. The repo root is found from this file.
 */
function readCoreModelText() {
  const root = path.join(__dirname, "..", "..");
  const strip = (t) => t.replace(/^import\b[^;]*;[ \t]*$/gm, "").replace(/^export\s*\{[^}]*\};?[ \t]*$/gm, "");
  return [...CORE_TABLE_FILES, "src/core/fences", "src/core/model"].map((b) => strip(readSource(path.join(root, b)))).join("\n");
}

/** Evaluates `const <name> = [ ... ];` from the text of a module and returns the array. Written for TOOLS in src/editor/editor.js; the text must be plain JavaScript (readSource). */
function evalConstArray(text, name) {
  const m = new RegExp("const " + name + "\\s*=\\s*(\\[[\\s\\S]*?\\n\\])\\s*;").exec(text);
  if (!m) throw new Error("const " + name + " was not found as an array in the source text");
  return (0, eval)(m[1]);
}

module.exports = { CORE_TABLE_FILES, findSource, resolveSource, readSource, moduleNames, evalConstArray, readCoreModelText };
