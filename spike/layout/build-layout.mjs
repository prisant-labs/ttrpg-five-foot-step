// Builds a small ES-module copy of four real sections (model, library, history, editor)
// from legacy/, into <outDir>/src/{core,editor,other}. Check-only trial scaffold; nothing here is merged.
import fs from "node:fs";
import path from "node:path";

const NAME_RE = /^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm;
const SECTIONS = [
  { file: "01-model.js", out: "src/core/model.js" },
  { file: "01b-library.js", out: "src/core/library.js" },
  { file: "02-history.js", out: "src/core/history.js" },
  { file: "03-editor.js", out: "src/editor/editor.js" },
];
// Sections not part of the trial layout become one-line stubs, so the editor still resolves their names.
const STUBS = ["Render2D", "Raycaster", "UI", "Generators"];

export function buildLayout(repoRoot, outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  const owners = new Map(); // name -> module path (relative to src)
  const texts = SECTIONS.map((s) => {
    const text = fs.readFileSync(path.join(repoRoot, "legacy", s.file), "utf8");
    const names = [...text.matchAll(NAME_RE)].map((m) => m[1]);
    for (const n of names) owners.set(n, s.out);
    // Comments are blanked before matching names, so a word in a comment does not create an import.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:\\"'`])\/\/.*$/gm, "$1");
    return { ...s, text, code, names };
  });
  for (const st of STUBS) owners.set(st, `src/other/${st.toLowerCase()}.js`);
  const write = (rel, body) => {
    const f = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  };
  for (const st of STUBS) write(`src/other/${st.toLowerCase()}.js`, `export const ${st} = {};\n`);
  for (const s of texts) {
    const own = new Set(s.names);
    const byModule = new Map();
    for (const [name, mod] of owners) {
      if (mod === s.out || own.has(name)) continue;
      if (!new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`).test(s.code)) continue;
      if (!byModule.has(mod)) byModule.set(mod, []);
      byModule.get(mod).push(name);
    }
    // Only core modules may be imported by core modules, so the clean layout has no cycle and no forbidden edge.
    const imports = [...byModule].map(([mod, names]) => {
      let rel = path.posix.relative(path.posix.dirname(s.out), mod);
      if (!rel.startsWith(".")) rel = "./" + rel;
      return `import { ${names.sort().join(", ")} } from "${rel}";`;
    });
    const exp = `\nexport { ${s.names.join(", ")} };\n`;
    write(s.out, imports.join("\n") + (imports.length ? "\n" : "") + s.text + exp);
  }
  return { owners };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  buildLayout(process.cwd(), process.argv[2]);
}
