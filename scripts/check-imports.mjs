// SPIKE ONLY. Proof M2 (import completeness), hand-written. npm run check:imports [-- <files>]
// Pass: for every module, every free name is declared in the module, imported, a JavaScript built-in, or a browser global.
// The rule that matters: a name owned by ANY section (declared at the top level of a legacy section or of a module) is never accepted
// as a browser global. History is both a section and a browser global, so a module that forgot to import it fails here.
import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { moduleNames, freeNames, JS_GLOBALS, BROWSER_GLOBALS } from "./lib/free-names.mjs";

const listDir = (d, re) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => re.test(f)).map((f) => path.posix.join(d, f)) : []);
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const files = args.length ? args : [...listDir("src/core", /^(?!gridwalk-core|index|nav).*\.(js|ts)$/), ...listDir("src/spike-modules", /\.js$/)];
const source = (f) => { const t = fs.readFileSync(f, "utf8"); return f.endsWith(".ts") ? stripTypeScriptTypes(t, { mode: "strip" }) : t; };

// Names owned by a section: every top-level name of the nine legacy sections (08 without its closing line) and of every module checked.
const owned = new Map();
for (const f of listDir("legacy", /^0.*\.js$/)) {
  let s = fs.readFileSync(f, "utf8"); if (path.basename(f).startsWith("08")) s = s.replace(/\n\}\)\(\);\s*$/, "\n");
  for (const n of moduleNames(s).declared) owned.set(n, f);
}
for (const f of files) for (const n of moduleNames(source(f)).declared) owned.set(n, f);

let bad = 0;
for (const f of files) {
  const missing = [];
  for (const n of freeNames(source(f))) {
    if (JS_GLOBALS.has(n)) continue;
    if (BROWSER_GLOBALS.has(n) && (!owned.has(n) || process.env.SPIKE_NO_OWNED_RULE === "1")) continue; /* SPIKE_NO_OWNED_RULE=1 switches the rule off, to show what it prevents */ // an owned name is never accepted as a browser global
    missing.push(owned.has(n) ? `${n} (owned by ${owned.get(n)}, not imported${BROWSER_GLOBALS.has(n) ? "; a browser global of the same name is not accepted" : ""})` : `${n} (unknown name)`);
  }
  if (missing.length) { bad++; console.log(`FAIL ${f}: ${missing.sort().join(", ")}`); } else console.log(`ok   ${f}`);
}
console.log(bad ? `check:imports FAILED in ${bad} of ${files.length} modules` : `check:imports passed: ${files.length} modules`);
process.exit(bad ? 1 : 0);
