// Load-order audit of every module of src/core/ and src/editor/, as a TypeScript module. A "section" below is one module.
//
// It is the plan's tool (docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.mjs) taught the layout the editor has had since stage R1.5 S6: every section is an ES module
// (src/core/ for Model, Library, History and Generators; src/editor/ for the rest), and the bootstrap lives in src/editor/main.js. Nothing is joined and legacy/ is gone.
// (Until S5 the tool also read joined sections in legacy/ and partly peeled layouts. That support went with the plugin that joined them.)
// A section is identified by its role (Model, Library, ...), never by its path. The gate lines name the first nine roles
// by their old legacy file names (01-model, 05-raycaster, ...), which the golden file keeps, and every later module by its path under src/.
// tests/section-deps.test.ts fails when a module under src/core/ or src/editor/ has no role here (issue #302).
// In a module a name reaches another section through an import binding, which the audit resolves to the module that defines the name.
//
// The analysis is the plan's: it follows immediately-invoked functions, load-time callbacks and local functions
// called at load time, and it reads the source with rolldown/parseAst. The full report of the plan's tool
// (parts 1 to 6) is not rebuilt here; only the gate is.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseAst } from "rolldown/parseAst";

export type Role = "Model" | "Library" | "History" | "Editor" | "Ink" | "Render2D" | "Raycaster" | "Generators" | "UI" | "IO"
  | "CoreIndex" | "CoreTypes" | "Nav" | "Catalog" | "Settings" | "Terrains"
  | "FpRender" | "FpShared" | "Sprites" | "PrintMap" | "PrintDialog" | "TvMode" | "EarlierMaps" | "HomeDialog" | "EditorTypes"
  | "AreaCore" | "PersonalCore" | "AreaTool" | "MyPrebuilts" | "PrebuiltsDialog"
  | "FencesCore" | "VariantsCore" | "DressCore" | "DressTool" | "DressPanel"
  | "MapLinkCore" | "SearchWordsCore" | "ShapesCore" | "ShapeFinder" | "OpenRoomsCore" | "Seeds";
type SectionRole = Role | "Main";

interface RoleInfo { role: Role; module: string; label: string; core: boolean }
// The first nine keep the order of the old joined build, which the gate's labels keep. A new module of src/core/ or src/editor/ gets a line at the end.
export const ROLES: RoleInfo[] = [
  { role: "Model", module: "src/core/model", label: "01-model", core: true },
  { role: "Library", module: "src/core/library", label: "01b-library", core: true },
  { role: "History", module: "src/core/history", label: "02-history", core: true },
  { role: "Editor", module: "src/editor/editor", label: "03-editor", core: false },
  { role: "Ink", module: "src/editor/inkwash", label: "editor/inkwash", core: false },
  { role: "Render2D", module: "src/editor/render2d", label: "04-render2d", core: false },
  { role: "Raycaster", module: "src/editor/raycaster", label: "05-raycaster", core: false },
  { role: "Generators", module: "src/core/generators", label: "06-generators", core: true },
  { role: "UI", module: "src/editor/ui", label: "07-ui", core: false },
  { role: "IO", module: "src/editor/io", label: "08-io", core: false },
  { role: "CoreIndex", module: "src/core/index", label: "core/index", core: true },
  { role: "CoreTypes", module: "src/core/types", label: "core/types", core: true },
  { role: "Nav", module: "src/core/nav", label: "core/nav", core: true },
  { role: "Catalog", module: "src/core/tables/catalog", label: "core/tables/catalog", core: true },
  { role: "Settings", module: "src/core/tables/settings", label: "core/tables/settings", core: true },
  { role: "Terrains", module: "src/core/tables/terrains", label: "core/tables/terrains", core: true },
  { role: "FpRender", module: "src/editor/fp-render", label: "editor/fp-render", core: false },
  { role: "FpShared", module: "src/editor/fp-shared", label: "editor/fp-shared", core: false },
  { role: "Sprites", module: "src/editor/sprites", label: "editor/sprites", core: false },
  { role: "PrintMap", module: "src/editor/print-map", label: "editor/print-map", core: false },
  { role: "PrintDialog", module: "src/editor/print-dialog", label: "editor/print-dialog", core: false },
  { role: "TvMode", module: "src/editor/tv-mode", label: "editor/tv-mode", core: false },
  { role: "EarlierMaps", module: "src/editor/earlier-maps", label: "editor/earlier-maps", core: false },
  { role: "HomeDialog", module: "src/editor/home-dialog", label: "editor/home-dialog", core: false },
  { role: "EditorTypes", module: "src/editor/types", label: "editor/types", core: false },
  { role: "AreaCore", module: "src/core/area", label: "core/area", core: true },
  { role: "PersonalCore", module: "src/core/personal", label: "core/personal", core: true },
  { role: "AreaTool", module: "src/editor/area-tool", label: "editor/area-tool", core: false },
  { role: "MyPrebuilts", module: "src/editor/my-prebuilts", label: "editor/my-prebuilts", core: false },
  { role: "PrebuiltsDialog", module: "src/editor/prebuilts-dialog", label: "editor/prebuilts-dialog", core: false },
  { role: "FencesCore", module: "src/core/fences", label: "core/fences", core: true },
  { role: "VariantsCore", module: "src/core/variants", label: "core/variants", core: true },
  { role: "DressCore", module: "src/core/dress", label: "core/dress", core: true },
  { role: "DressTool", module: "src/editor/dress-tool", label: "editor/dress-tool", core: false },
  { role: "DressPanel", module: "src/editor/dress-panel", label: "editor/dress-panel", core: false },
  { role: "MapLinkCore", module: "src/core/map-link", label: "core/map-link", core: true },
  { role: "SearchWordsCore", module: "src/core/search-words", label: "core/search-words", core: true },
  { role: "ShapesCore", module: "src/core/shapes", label: "core/shapes", core: true },
  { role: "ShapeFinder", module: "src/editor/shape-finder", label: "editor/shape-finder", core: false },
  { role: "OpenRoomsCore", module: "src/core/open-rooms", label: "core/open-rooms", core: true },
  { role: "Seeds", module: "src/editor/seeds", label: "editor/seeds", core: false },
];
const MAIN_MODULE = "src/editor/main";
const EXTS = [".js", ".ts"];

/** Where the audit reads files from. Paths are relative to the repository root and use forward slashes. */
export interface Source { exists(rel: string): boolean; read(rel: string): string }
export function fsSource(root: string): Source {
  return { exists: (rel) => existsSync(join(root, rel)), read: (rel) => readFileSync(join(root, rel), "utf8") };
}
export function memorySource(files: Record<string, string>): Source {
  return { exists: (rel) => rel in files, read: (rel) => { if (!(rel in files)) throw new Error("no such file " + rel); return files[rel]; } };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;

interface Section {
  role: SectionRole;
  label: string;
  core: boolean;
  file: string;
  src: string;
  ast: Node;
  top: Set<string>;
  exportNames: Set<string>;
  imports: Map<string, { spec: string; imported: string }>;
}
export interface Ref { from: string; to: string; name: string; member: string; line: number; via: string; file: string }
export interface Audit {
  layout: Record<string, { file: string }>;
  gate: string[];
  loadRefs: Ref[];
  anyRefs: (Ref & { loadTime: boolean })[];
}

const patternNames = (p: Node, out: string[]): void => {
  if (!p) return;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") p.properties.forEach((q: Node) => patternNames(q.type === "RestElement" ? q.argument : q.value, out));
  else if (p.type === "ArrayPattern") p.elements.forEach((q: Node) => patternNames(q, out));
  else if (p.type === "AssignmentPattern") patternNames(p.left, out);
  else if (p.type === "RestElement") patternNames(p.argument, out);
};
const isFn = (n: Node): boolean => !!n && (n.type === "FunctionDeclaration" || n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression");
const moduleName = (n: Node): string => (n.type === "Identifier" ? n.name : String(n.value));
// TypeScript syntax that has no run-time effect. Wrappers that still evaluate their expression are kept.
const TS_KEEP = new Set(["TSAsExpression", "TSNonNullExpression", "TSSatisfiesExpression", "TSTypeAssertion", "TSInstantiationExpression"]);
const isTypeOnly = (n: Node): boolean => typeof n.type === "string" && n.type.startsWith("TS") && !TS_KEEP.has(n.type);

// Names declared directly in a function body (hoisted approximation: every var/let/const/function/class not inside a nested function).
function declaredIn(body: Node, out: Set<string> = new Set()): Set<string> {
  const visit = (n: Node): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    if (isTypeOnly(n)) return;
    if (n.type === "VariableDeclaration") { n.declarations.forEach((d: Node) => { const a: string[] = []; patternNames(d.id, a); a.forEach((x) => out.add(x)); visit(d.init); }); return; }
    if (n.type === "FunctionDeclaration") { if (n.id) out.add(n.id.name); return; }
    if (n.type === "ClassDeclaration") { if (n.id) out.add(n.id.name); return; }
    if (isFn(n)) return;
    if (n.type === "CatchClause") { const a: string[] = []; patternNames(n.param, a); a.forEach((x) => out.add(x)); }
    for (const k of Object.keys(n)) if (k !== "type" && k !== "start" && k !== "end") visit(n[k]);
  };
  visit(body);
  return out;
}

function parseSection(src: string, file: string): { ast: Node; top: Set<string>; exportNames: Set<string>; imports: Section["imports"] } {
  const lang = file.endsWith(".ts") ? "ts" : "js";
  const ast = parseAst(src, { lang }, file) as Node;
  const top = new Set<string>();
  const exportNames = new Set<string>();
  const imports: Section["imports"] = new Map();
  const declare = (st: Node): void => {
    if (st.type === "VariableDeclaration") st.declarations.forEach((d: Node) => { const a: string[] = []; patternNames(d.id, a); a.forEach((x) => top.add(x)); });
    else if ((st.type === "FunctionDeclaration" || st.type === "ClassDeclaration") && st.id) top.add(st.id.name);
  };
  for (const st of ast.body) {
    if (st.type === "ImportDeclaration") {
      for (const sp of st.specifiers || []) {
        if (sp.type === "ImportSpecifier") imports.set(sp.local.name, { spec: st.source.value, imported: moduleName(sp.imported) });
        else if (sp.type === "ImportDefaultSpecifier") imports.set(sp.local.name, { spec: st.source.value, imported: "default" });
        else if (sp.type === "ImportNamespaceSpecifier") imports.set(sp.local.name, { spec: st.source.value, imported: "*" });
      }
    } else if (st.type === "ExportNamedDeclaration" || st.type === "ExportDefaultDeclaration") {
      if (st.declaration) {
        declare(st.declaration);
        if (st.type === "ExportNamedDeclaration") {
          const a: string[] = [];
          if (st.declaration.type === "VariableDeclaration") st.declaration.declarations.forEach((d: Node) => patternNames(d.id, a));
          else if (st.declaration.id) a.push(st.declaration.id.name);
          a.forEach((x) => exportNames.add(x));
        }
      }
      if (st.type === "ExportNamedDeclaration" && !st.source) for (const sp of st.specifiers || []) exportNames.add(moduleName(sp.exported));
    } else declare(st);
  }
  return { ast, top, exportNames, imports };
}

/** Reads the layout and returns the gate. Throws when a role has no module file. */
export function audit(source: Source): Audit {
  const layout: Audit["layout"] = {};
  const sections: Section[] = [];
  const findModule = (stem: string): string | null => { for (const e of EXTS) if (source.exists(stem + e)) return stem + e; return null; };

  const addSection = (role: SectionRole, label: string, core: boolean, file: string): void => {
    const src = source.read(file);
    const p = parseSection(src, file);
    sections.push({ role, label, core, file, src, ...p });
  };
  for (const r of ROLES) {
    const mod = findModule(r.module);
    if (!mod) throw new Error(`${r.role} was not found as ${r.module}.js`);
    layout[r.role] = { file: mod };
    addSection(r.role, r.label, r.core, mod);
  }
  const main = findModule(MAIN_MODULE);
  if (main) {
    layout.Main = { file: main };
    addSection("Main", "08-io", false, main);
  }

  const byFile = new Map(sections.map((s) => [s.file, s]));

  // ---- import resolution ----
  const extraCache = new Map<string, Node>();
  const resolveFile = (from: string, spec: string): string | null => {
    if (!spec.startsWith(".")) return null;
    const p = posix.normalize(posix.join(posix.dirname(from), spec));
    const cands = [p, ...EXTS.map((e) => p + e), ...EXTS.map((e) => p + "/index" + e)];
    if (p.endsWith(".js")) cands.push(p.slice(0, -3) + ".ts");
    for (const c of cands) if (source.exists(c) && /\.(js|ts)$/.test(c)) return c;
    return null;
  };
  const provides = (s: Section, name: string): boolean => s.exportNames.has(name) || s.top.has(name);
  // Which section owns the name that `file` imports as `imported` from `spec`? Follows re-export files such as src/core/gridwalk-core.js.
  const resolveImport = (from: string, spec: string, imported: string, depth = 0): Section | null => {
    const target = resolveFile(from, spec);
    if (!target) return null;
    const direct = byFile.get(target);
    if (direct) return direct;
    if (depth > 4 || imported === "default" || imported === "*") return null;
    if (!extraCache.has(target)) extraCache.set(target, parseAst(source.read(target), { lang: target.endsWith(".ts") ? "ts" : "js" }, target));
    const body: Node[] = extraCache.get(target).body;
    for (const st of body) if (st.type === "ExportNamedDeclaration" && st.source) for (const sp of st.specifiers || []) {
      if (moduleName(sp.exported) === imported) { const r = resolveImport(target, st.source.value, moduleName(sp.local), depth + 1); if (r) return r; }
    }
    for (const st of body) if (st.type === "ExportAllDeclaration" && st.source && !st.exported) {
      const r = resolveImport(target, st.source.value, imported, depth + 1);
      if (r && provides(r, imported)) return r;
    }
    return null;
  };
  const ownerCache = new Map<string, Section | null>();
  const ownerOf = (s: Section, name: string): Section | null => {
    const key = s.file + "\0" + name;
    if (ownerCache.has(key)) return ownerCache.get(key)!;
    let o: Section | null = null;
    const imp = s.imports.get(name);
    if (s.top.has(name)) o = s;
    else if (imp) o = resolveImport(s.file, imp.spec, imp.imported);
    ownerCache.set(key, o);
    return o;
  };

  // ---- the walk, as in the plan's tool ----
  const loadRefs: Ref[] = [];
  const anyRefs: (Ref & { loadTime: boolean })[] = [];
  const lineOf = (src: string, pos: number): number => src.slice(0, pos).split("\n").length;
  // The functions of a section by name, found anywhere in it (indexed once for each section).
  const fnIndexes = new Map<Section, Map<string, Node[]>>();
  const fnIndexOf = (sec: Section): Map<string, Node[]> => {
    let fnByName = fnIndexes.get(sec);
    if (fnByName) return fnByName;
    const found = new Map<string, Node[]>();
    fnByName = found;
    const add = (name: string, fn: Node): void => { (found.get(name) || found.set(name, []).get(name)!).push(fn); };
    const index = (n: Node): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(index); return; }
      if (isTypeOnly(n)) return;
      if (n.type === "FunctionDeclaration" && n.id) add(n.id.name, n);
      if (n.type === "VariableDeclarator" && n.id.type === "Identifier" && isFn(n.init)) add(n.id.name, n.init);
      for (const k of Object.keys(n)) if (k !== "type" && k !== "start" && k !== "end") index(n[k]);
    };
    index(sec.ast);
    fnIndexes.set(sec, found);
    return found;
  };
  for (const s of sections) {
    // The section whose code the walk is reading. It is `s` except inside a function of another section that the bootstrap calls (see below).
    let cur: Section = s;
    const followed = new Set<string>();
    const queue: { name: string; via: string; sec: Section }[] = [];
    const DEFER = new Set(["addEventListener", "on", "setTimeout", "setInterval", "requestAnimationFrame", "then", "catch", "finally", "onApply", "observe", "ready", "snapshot"]);

    const walk = (n: Node, scopes: Set<string>[], loadTime: boolean, via: string, parent: Node, key: string | null): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach((c) => walk(c, scopes, loadTime, via, parent, key)); return; }
      if (isTypeOnly(n)) return;
      if (n.type === "ImportDeclaration" || n.type === "ExportSpecifier" || (n.type === "ExportNamedDeclaration" && n.source) || n.type === "ExportAllDeclaration") return;
      if (isFn(n)) {
        const argNow = parent && parent.type === "CallExpression" && key === "arguments"
          && !(parent.callee.type === "MemberExpression" && parent.callee.property.type === "Identifier" && DEFER.has(parent.callee.property.name))
          && !(parent.callee.type === "Identifier" && DEFER.has(parent.callee.name));
        const iife = (parent && parent.type === "CallExpression" && parent.callee === n) || argNow;
        const names = new Set<string>(); n.params.forEach((p: Node) => { const a: string[] = []; patternNames(p, a); a.forEach((x) => names.add(x)); });
        if (n.type === "FunctionExpression" && n.id) names.add(n.id.name);
        declaredIn(n.body, names);
        const inner = scopes.concat([names]);
        n.params.forEach((p: Node) => walk(p, inner, loadTime && iife, via, n, "params"));
        walk(n.body, inner, loadTime && iife, via, n, "body");
        return;
      }
      if (n.type === "Identifier") {
        if (parent) {
          if (parent.type === "MemberExpression" && key === "property" && !parent.computed) return;
          if (parent.type === "Property" && key === "key" && !parent.computed && !parent.shorthand) return;
          if (parent.type === "MethodDefinition" && key === "key") return;
          if (parent.type === "PropertyDefinition" && key === "key") return;
          if ((parent.type === "LabeledStatement" || parent.type === "BreakStatement" || parent.type === "ContinueStatement") && key === "label") return;
          if (parent.type === "VariableDeclarator" && key === "id") return;
          if ((parent.type === "FunctionDeclaration" || parent.type === "ClassDeclaration") && key === "id") return;
        }
        const name = n.name;
        for (let i = scopes.length - 1; i >= 1; i--) if (scopes[i].has(name)) return; // shadowed by a function-local name
        const o = ownerOf(cur, name);
        // Main and IO carry the one label, 08-io: a name that the bootstrap in main.js takes from the IO module (start) is not a reference to another section.
        if (!o || o === cur || o.label === cur.label) return;
        let member = "";
        if (parent && parent.type === "MemberExpression" && key === "object" && !parent.computed && parent.property.type === "Identifier") member = parent.property.name;
        // An import that was renamed reports the name the other section exports.
        const imp = cur.imports.get(name);
        const shown = imp && imp.imported !== "default" && imp.imported !== "*" ? imp.imported : name;
        const ref = { from: cur.label, to: o.label, name: shown, member, line: lineOf(cur.src, n.start), via, file: cur.file };
        anyRefs.push({ ...ref, loadTime });
        if (loadTime) loadRefs.push(ref);
        return;
      }
      if (n.type === "CallExpression" && loadTime) {
        const c = n.callee;
        const fnByName = fnIndexOf(cur);
        if (c.type === "Identifier" && fnByName.has(c.name) && !followed.has(cur.file + ":" + c.name)) {
          let shadow = false; for (let i = scopes.length - 1; i >= 1; i--) if (scopes[i].has(c.name) && !fnByName.has(c.name)) shadow = true;
          if (!shadow) { followed.add(cur.file + ":" + c.name); queue.push({ name: c.name, via: (via ? via + " > " : "") + c.name + "()", sec: cur }); }
        } else if (c.type === "Identifier" && !scopes.slice(1).some((sc) => sc.has(c.name))) {
          // A call to a function the section imports from the other half of the bootstrap (main.js calls start() of the IO module): follow it into that module.
          const imp = cur.imports.get(c.name);
          const target = imp ? ownerOf(cur, c.name) : null;
          if (imp && target && target !== cur && target.label === cur.label && fnIndexOf(target).has(imp.imported) && !followed.has(target.file + ":" + imp.imported)) {
            followed.add(target.file + ":" + imp.imported);
            queue.push({ name: imp.imported, via: (via ? via + " > " : "") + imp.imported + "()", sec: target });
          }
        }
      }
      for (const k of Object.keys(n)) {
        if (k === "type" || k === "start" || k === "end") continue;
        walk(n[k], scopes, loadTime, via, n, k);
      }
    };
    walk(s.ast, [s.top], true, "", null, null);
    while (queue.length) {
      const { name, via, sec } = queue.shift()!;
      cur = sec;
      for (const fn of fnIndexOf(sec).get(name)!) {
        const names = new Set<string>(); fn.params.forEach((p: Node) => { const a: string[] = []; patternNames(p, a); a.forEach((x) => names.add(x)); });
        declaredIn(fn.body, names);
        walk(fn.body, [sec.top, names], true, via, fn, "body");
      }
    }
  }

  // ---- the gate, line for line as in the plan's tool ----
  const coreLabels = new Set(ROLES.filter((r) => r.core).map((r) => r.label));
  const nameOf = (r: Ref): string => (r.member ? r.name + "." + r.member : r.name);
  const gate: string[] = [];
  const coreOut = anyRefs.filter((r) => coreLabels.has(r.from) && !coreLabels.has(r.to));
  gate.push("core -> application sections, at any time: " + (coreOut.length ? [...new Set(coreOut.map((r) => r.from + " -> " + nameOf(r)))].sort().join("; ") : "none"));
  // A load-time reference from an application section into the core is left out of the gate: the core names no
  // application section, so a module loader always evaluates the core first. The plan's section
  // "The load-order measurement" explains it.
  const intoCore = (r: Ref): boolean => coreLabels.has(r.to) && !coreLabels.has(r.from);
  gate.push("load-time references between application sections or inside the core, outside 08-io:");
  const cross = new Map<string, Set<string>>();
  for (const r of loadRefs) if (r.from !== "08-io" && !intoCore(r)) { const k = r.from + " -> " + r.to; (cross.get(k) || cross.set(k, new Set()).get(k)!).add(nameOf(r)); }
  for (const [k, set] of [...cross].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) gate.push("  " + k + ": " + [...set].sort().join(", "));
  if (!cross.size) gate.push("  none");
  // 08-io is the bootstrap. Its last lines live in src/editor/main.js, which counts as 08-io here.
  const ioRefs = loadRefs.filter((r) => r.from === "08-io");
  const ioDirect = new Set(ioRefs.filter((r) => !r.via).map((r) => r.file + ":" + r.line));
  const ioCalled = new Set(ioRefs.filter((r) => r.via).map((r) => r.via.split(" > ")[0]));
  gate.push("08-io bootstrap: " + ioDirect.size + " top-level statement line(s) name another section; functions run at load: " + ([...ioCalled].sort().join(", ") || "none"));

  return { layout, gate, loadRefs, anyRefs };
}
