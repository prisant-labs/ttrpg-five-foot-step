// SPIKE ONLY. Proof M3 (types-only), hand-written. npm run check:types-only -- <file.ts> [<the .js file it replaced>]
// Strips the types from the .ts file with Node's module.stripTypeScriptTypes, parses the result and the .js file it replaced, and compares the
// two syntax trees, ignoring positions. With no second argument, the original is scripts/spike-fixtures/<name>.original.js.
import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { parseAst } from "rolldown/parseAst";

const [tsFile, jsArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!tsFile || !tsFile.endsWith(".ts")) { console.error("usage: check-types-only.mjs <file.ts> [<original.js>]"); process.exit(2); }
const jsFile = jsArg || path.posix.join("scripts/spike-fixtures", path.basename(tsFile, ".ts") + ".original.js");
const POSITION = new Set(["start", "end", "range", "loc"]);
const strip = (n) => (Array.isArray(n) ? n.map(strip) : n && typeof n === "object" ? Object.fromEntries(Object.entries(n).filter(([k]) => !POSITION.has(k)).map(([k, v]) => [k, strip(v)])) : n);
const tree = (code) => strip(parseAst(code, { sourceType: "module" }));

const stripped = stripTypeScriptTypes(fs.readFileSync(tsFile, "utf8"), { mode: "strip" });
const a = tree(stripped), b = tree(fs.readFileSync(jsFile, "utf8"));
// Find the first place the trees differ, as a path, so a failure says where.
function firstDiff(x, y, p = "") {
  if (typeof x !== typeof y || Array.isArray(x) !== Array.isArray(y) || (x === null) !== (y === null)) return `${p}: ${JSON.stringify(x)?.slice(0, 80)} vs ${JSON.stringify(y)?.slice(0, 80)}`;
  if (x && typeof x === "object") {
    const ks = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of ks) { const d = firstDiff(x[k], y[k], p + "/" + k); if (d) return d; }
    return null;
  }
  return x === y ? null : `${p}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`;
}
const d = firstDiff(a, b);
if (d) { console.log(`check:types-only FAILED for ${tsFile} against ${jsFile}\n  first difference at ${d}`); process.exit(1); }
console.log(`check:types-only passed: ${tsFile} equals ${jsFile} once types are stripped`);
