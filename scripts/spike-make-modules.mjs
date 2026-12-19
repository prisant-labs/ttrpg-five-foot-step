// SPIKE ONLY (S-B5, S-B7, S-B9, S-B10). Writes each legacy section as an ES module, with the import line(s) and the one export line that
// stage R1.4 describes. The body of each file is the legacy file unchanged (08-io.js loses its closing "})();" line, which closed the IIFE).
//   src/core/{model,library,history,generators}.js   the four core sections
//   src/spike-modules/{editor,render2d,raycaster,ui,io}.js   the other five, so proof M2 has modules that use History
// Imports have no file extension. Usage: node scripts/spike-make-modules.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { moduleNames, freeNames } from "./lib/free-names.mjs";

export const SECTIONS = [
  ["01-model.js", "src/core/model.js"], ["01b-library.js", "src/core/library.js"], ["02-history.js", "src/core/history.js"], ["06-generators.js", "src/core/generators.js"],
  ["03-editor.js", "src/spike-modules/editor.js"], ["04-render2d.js", "src/spike-modules/render2d.js"], ["05-raycaster.js", "src/spike-modules/raycaster.js"],
  ["07-ui.js", "src/spike-modules/ui.js"], ["08-io.js", "src/spike-modules/io.js"],
];
const read = (f) => { let s = fs.readFileSync("legacy/" + f, "utf8"); if (f.startsWith("08")) s = s.replace(/\n\}\)\(\);\s*$/, "\n"); return s; };

const owner = {};
for (const [f, out] of SECTIONS) for (const n of moduleNames(read(f)).declared) owner[n] = out;
const rel = (from, to) => { let r = path.posix.relative(path.posix.dirname(from), to.replace(/\.js$/, "")); return r.startsWith(".") ? r : "./" + r; };

export function build() {
  const files = {};
  for (const [f, out] of SECTIONS) {
    const code = read(f);
    const { declared } = moduleNames(code);
    const need = [...freeNames(code)].filter((n) => owner[n] && owner[n] !== out).sort();
    const by = {};
    for (const n of need) (by[owner[n]] ??= []).push(n);
    const imports = Object.entries(by).map(([o, names]) => `import { ${names.join(", ")} } from "${rel(out, o)}";\n`).join("");
    files[out] = imports + code.replace(/\n*$/, "\n") + `export { ${declared.join(", ")} };\n`;
  }
  return files;
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const files = build();
  for (const [out, text] of Object.entries(files)) {
    if (process.argv.includes("--check")) { if (!fs.existsSync(out) || fs.readFileSync(out, "utf8") !== text) { console.log("DIFFERS", out); process.exitCode = 1; } continue; }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, text);
    console.log("wrote", out, text.split("\n")[0].slice(0, 90));
  }
}
