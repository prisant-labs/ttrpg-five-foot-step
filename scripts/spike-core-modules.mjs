// SPIKE ONLY (S-B9, S-B10). Sets up the core-as-modules layout and runs the three tools on it.
//   node scripts/spike-core-modules.mjs setup        writes src/core/gridwalk-core.js (hand-written re-export of the four modules) and makes all four modules .js
//   node scripts/spike-core-modules.mjs rename ts    renames src/core/history.js to history.ts (its importers, library.js and generators.js? no: only the .js files that import it stay .js)
//   node scripts/spike-core-modules.mjs rename js    renames it back
//   node scripts/spike-core-modules.mjs run <allowjs: on|off> <label>   runs vite build, npm test and tsc --noEmit, prints one result line each
// The hand-written gridwalk-core.js keeps the exact export list of the generated file (taken from scripts/sync-core.mjs), so no name leaks or goes missing.
import fs from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { moduleNames } from "./lib/free-names.mjs";

const MODS = { model: "01-model.js", library: "01b-library.js", history: "02-history.js", generators: "06-generators.js" };
const [cmd, a1, a2] = process.argv.slice(2);

if (cmd === "setup") {
  if (fs.existsSync("src/core/history.ts")) execSync("git mv src/core/history.ts src/core/history.js");
  fs.copyFileSync("scripts/spike-fixtures/history.original.js", "src/core/history.js");
  const sync = fs.readFileSync("scripts/sync-core.mjs", "utf8");
  const names = [...sync.match(/const names = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const lines = [];
  for (const m of Object.keys(MODS)) {
    const own = new Set(moduleNames(fs.readFileSync(`src/core/${m}.js`, "utf8")).declared);
    const mine = names.filter((n) => own.has(n));
    lines.push(`export { ${mine.join(", ")} } from "./${m}";`);
    mine.forEach((n) => names.splice(names.indexOf(n), 1));
  }
  if (names.length) throw new Error("names with no module: " + names.join(", "));
  fs.writeFileSync("src/core/gridwalk-core.js", "// Hand-written (spike S-B10). Re-exports the four core modules, with the same names the generated file exported. Imports carry no file extension.\n" + lines.join("\n") + "\n");
  console.log("wrote src/core/gridwalk-core.js,", lines.length, "lines");
} else if (cmd === "rename") {
  if (a1 === "ts") execSync("git mv src/core/history.js src/core/history.ts"); else execSync("git mv src/core/history.ts src/core/history.js");
  console.log("history is now", a1);
} else if (cmd === "run") {
  const cfg = a1 === "on" ? "tsconfig.allowjs.json" : "tsconfig.json";
  const steps = [
    ["vite build", "npx vite build --outDir E:/tmp/spike-modernization-build-a/vite-out --emptyOutDir"],
    ["npm test", "npm test"],
    ["tsc --noEmit (" + cfg + ")", "npx tsc --noEmit -p " + cfg],
  ];
  for (const [name, c] of steps) {
    const r = spawnSync(c, { shell: true, encoding: "utf8" });
    const out = (r.stdout + r.stderr).split("\n").filter((l) => /error|Tests |Test Files|built in|FAIL|✗/.test(l)).slice(0, 6).join(" | ");
    console.log(`${a2} | allowJs ${a1} | ${name}: ${r.status === 0 ? "PASS" : "FAIL"} | ${out.slice(0, 600)}`);
  }
}
