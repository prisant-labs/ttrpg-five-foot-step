// Reads the source files of src/core/ and src/editor/ by module name, so that a test does not care whether a module is still a .js file or has become a .ts file.
// Stage R1.6 renames those files one at a time (history.js to history.ts, and so on), and every test that named a literal ".js" path would break on its rename.
// This is the TypeScript twin of scripts/lib/source-files.cjs (for scripts and e2e); tests/source-files.test.ts checks that the two agree.
//
// A "base" is a path without its extension, such as "src/editor/editor". Rules:
//   - resolveSource looks for <base>.ts first, then <base>.js, and throws when neither exists (a missing file is never hidden). findSource returns null instead.
//   - readSource gives the text of that file. A .ts file is run through module.stripTypeScriptTypes in "strip" mode, which turns every type into spaces and
//     keeps every line and column, so a test that parses or pattern-matches the text sees plain JavaScript.
//   - moduleNames lists the modules of a folder as base names without an extension. It skips .d.ts stand-ins and the types-only files (types.ts).
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const EXTENSIONS = [".ts", ".js"];
const TYPES_ONLY = new Set(["types"]); // src/core/types.ts and src/editor/types.ts hold types only and own no runtime names

/** The path of the module whose base is given, or null. .ts wins over .js. */
export function findSource(base: string): string | null {
  for (const ext of EXTENSIONS) if (fs.existsSync(base + ext)) return base + ext;
  return null;
}

/** Like findSource, but a module that has neither a .ts nor a .js file is an error. */
export function resolveSource(base: string): string {
  const found = findSource(base);
  if (!found) throw new Error(`source file not found: ${EXTENSIONS.map((e) => base + e).join(" or ")}`);
  return found;
}

/** The source text of a module, as JavaScript: a .ts file has its types stripped first. */
export function readSource(base: string): string {
  const file = resolveSource(base);
  const text = fs.readFileSync(file, "utf8");
  return file.endsWith(".ts") ? stripTypeScriptTypes(text, { mode: "strip" }) : text;
}

/** The module names (file names without .ts or .js) in a folder, sorted, with .d.ts stand-ins and types-only files left out. */
export function moduleNames(dir: string): string[] {
  const names = new Set<string>();
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".d.ts")) continue;
    const ext = EXTENSIONS.find((e) => f.endsWith(e));
    if (!ext) continue;
    const name = f.slice(0, -ext.length);
    if (!TYPES_ONLY.has(name)) names.add(name);
  }
  return [...names].sort();
}
