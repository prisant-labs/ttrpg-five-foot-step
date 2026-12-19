// Check-only driver for S-B11 (import and global checks) and S-B12 (dependency checks).
// Usage: node spike/layout/run.mjs [b11|b12|all]. Run from the repository root after npm ci.
// Each case is built fresh under spike/layout/out/<case>/. No tool is run with a fix or write flag.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildLayout } from "./build-layout.mjs";

const root = process.cwd();
const here = path.join(root, "spike/layout");
const bin = (p) => path.join(root, "node_modules", p);
const BIOME = ["node", [bin("@biomejs/biome/bin/biome")]];
const OXLINT = ["node", [bin("oxlint/bin/oxlint")]];
const TSC = ["node", [bin("typescript/bin/tsc")]];
const DEPCRUISE = ["node", [bin("dependency-cruiser/bin/dependency-cruiser.mjs")]];

function run(tool, args, cwd) {
  const r = spawnSync(tool[0], [...tool[1], ...args], { cwd, encoding: "utf8", shell: false });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const rel = (s) => s.replaceAll("\\", "/");

// Each tool returns the sorted list of "file :: rule" findings that matter to the check.
function biome(dir) {
  const r = run(BIOME, ["lint", "--reporter=json", "src"], dir);
  const jl = r.out.split("\n").find((l) => l.startsWith('{"summary"'));
  let j; try { j = JSON.parse(jl); } catch { return { ...r, finds: ["(unparsed) " + r.out.slice(0, 300)] }; }
  const finds = (j.diagnostics || []).filter((d) => d.severity !== "information" && d.category !== "deserialize")
    .map((d) => `${rel(d.location?.path || "(config)")} :: ${d.category} ${JSON.stringify(String(d.message).slice(0, 70))}`);
  return { ...r, finds };
}
function oxlint(dir) {
  const r = run(OXLINT, ["-c", ".oxlintrc.json", "--no-ignore", "-f", "json", "src"], dir);
  let j; try { j = JSON.parse(r.out.slice(r.out.indexOf("{"))); } catch { return { ...r, finds: ["(unparsed) " + r.out.slice(0, 200)] }; }
  return { ...r, finds: (j.diagnostics || []).map((d) => `${rel(d.filename)} :: ${d.code} ${JSON.stringify(d.message.slice(0, 70))}`) };
}
function tsc(dir) {
  const r = run(TSC, ["-p", "."], dir);
  const lines = r.out.split("\n").filter((l) => /error TS/.test(l));
  const names = lines.filter((l) => /Cannot find (name|module)/.test(l) || /Property '(open|localStorage|sessionStorage|location|history|clipboard)' does not exist/.test(l)); // free names, plus narrow-type member misses
  return { ...r, finds: names.map((l) => rel(l.replace(/\(\d+,\d+\)/, "").slice(0, 120))), allErrors: lines.length };
}
function depcruise(dir) {
  const r = run(DEPCRUISE, ["--config", "dependency-cruiser.cjs", "--output-type", "json", "src"], dir);
  r.code = run(DEPCRUISE, ["--config", "dependency-cruiser.cjs", "src"], dir).code; // exit code of the default (err) reporter
  let j; try { j = JSON.parse(r.out.slice(r.out.indexOf("{"))); } catch { return { ...r, finds: ["(unparsed) " + r.out.slice(0, 300)] }; }
  const finds = (j.summary?.violations || []).map((v) => `${v.rule.name} :: ${v.from}${v.to && v.to !== v.from ? " -> " + v.to : ""}${v.cycle ? " cycle=" + v.cycle.map((c) => c.name).join(">") : ""}`);
  return { ...r, finds };
}

function makeCase(name, plant) {
  const dir = path.join(here, "out", name);
  buildLayout(root, dir);
  for (const f of ["biome.json", "rule11-members.grit", "tsconfig.json", "globals.d.ts", "dependency-cruiser.cjs"]) fs.copyFileSync(path.join(here, "config", f), path.join(dir, f));
  fs.copyFileSync(path.join(here, "config/oxlintrc.json"), path.join(dir, ".oxlintrc.json"));
  if (plant) plant(dir);
  return dir;
}
const put = (dir, f, body) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); };

const B11 = [
  ["control-clean", null],
  ["missing-History-import", (d) => {
    const f = path.join(d, "src/editor/editor.js"); const t = fs.readFileSync(f, "utf8");
    const line = 'import { History } from "../core/history.js";\n';
    if (!t.includes(line)) throw new Error("History import line not found");
    fs.writeFileSync(f, t.replace(line, ""));
  }],
  ["free-name-document-not-on-list", (d) => put(d, "src/editor/plant.js", "export const f = () => document.body;\n")],
  ["missing-History-import+biome-denies-History", (d) => {
    const f = path.join(d, "src/editor/editor.js"); const t = fs.readFileSync(f, "utf8");
    fs.writeFileSync(f, t.replace('import { History } from "../core/history.js";\n', ""));
    const c = path.join(d, "biome.json"); const b = fs.readFileSync(c, "utf8");
    fs.writeFileSync(c, b.replace('"localStorage":', '"History": "section name, never a browser global",\n              "localStorage":'));
  }],
  ["control-clean+biome-denies-History", (d) => {
    const c = path.join(d, "biome.json"); const b = fs.readFileSync(c, "utf8");
    fs.writeFileSync(c, b.replace('"localStorage":', '"History": "section name, never a browser global",\n              "localStorage":'));
  }],
  ...[
    ["bare-localStorage", "export const f = () => localStorage.getItem('gridwalk.x');"],
    ["bare-sessionStorage", "export const f = () => sessionStorage.getItem('x');"],
    ["bare-showOpenFilePicker", "export const f = () => showOpenFilePicker();"],
    ["bare-FileReader", "export const f = () => new FileReader();"],
    ["bare-location", "export const f = () => location.href;"],
    ["bare-history", "export const f = () => history.pushState({}, '', '#x');"],
    ["member-navigator.clipboard", "export const f = () => navigator.clipboard.writeText('x');"],
    ["member-window.open", "export const f = () => window.open('about:blank');"],
    ["member-window.localStorage", "export const f = () => window.localStorage.getItem('x');"],
    ["member-window.location", "export const f = () => window.location.href;"],
    ["member-window.history", "export const f = () => window.history.pushState({}, '', '#x');"],
  ].map(([n, body]) => ["rule11-" + n, (d) => put(d, "src/editor/plant.js", body + "\n")]),
];
const B12 = [
  ["control-clean", null],
  ["forbidden-core-imports-editor", (d) => put(d, "src/core/plant-forbidden.js", 'import { Editor } from "../editor/editor.js";\nexport const x = Editor;\n')],
  ["new-cycle", (d) => { put(d, "src/core/cycle-a.js", 'import { b } from "./cycle-b.js";\nexport const a = () => b;\n'); put(d, "src/core/cycle-b.js", 'import { a } from "./cycle-a.js";\nexport const b = () => a;\n'); }],
  ["js-imports-ts-no-extension", (d) => { put(d, "src/core/typed.ts", "export const t: number = 1;\n"); put(d, "src/editor/plant-ext.js", 'import { t } from "../core/typed";\nexport const x = t;\n'); }],
  ["js-imports-ts-dot-ts", (d) => { put(d, "src/core/typed.ts", "export const t: number = 1;\n"); put(d, "src/editor/plant-ext.js", 'import { t } from "../core/typed.ts";\nexport const x = t;\n'); }],
  ["js-imports-ts-dot-js", (d) => { put(d, "src/core/typed.ts", "export const t: number = 1;\n"); put(d, "src/editor/plant-ext.js", 'import { t } from "../core/typed.js";\nexport const x = t;\n'); }],
  ["js-imports-missing-file", (d) => put(d, "src/editor/plant-ext.js", 'import { t } from "../core/nothing.js";\nexport const x = t;\n')],
];

const which = process.argv[2] || "all";
function report(group, cases, tools) {
  for (const [name, plant] of cases) {
    const dir = makeCase(`${group}-${name}`, plant);
    for (const [tname, fn] of tools) {
      const r = fn(dir);
      const verdict = r.finds.some((f) => f.startsWith("(unparsed)")) ? "TOOL-ERROR" : r.finds.length ? "CAUGHT" : "clean";
      console.log(`${group} | ${name} | ${tname} | exit=${r.code} | ${verdict} (${r.finds.length})${r.allErrors !== undefined ? ` [tsc total errors incl. unrelated types: ${r.allErrors}]` : ""}`);
      for (const f of r.finds.slice(0, 4)) console.log(`      ${f}`);
    }
  }
}
if (which === "b11" || which === "all") report("S-B11", B11, [["biome", biome], ["oxlint", oxlint], ["tsc-checkJs", tsc]]);
if (which === "b12" || which === "all") report("S-B12", B12, [["dependency-cruiser", depcruise]]);
