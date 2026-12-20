// Load-order audit of the editor's sections, as a TypeScript module.
//
// It is the plan's tool (docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.mjs) taught these layouts (the tests build five of them, tests/section-deps/fixtures.ts):
//   joined          every section is a file in legacy/ and the build joins them, so they share one global scope
//   partly peeled   some sections are ES modules (src/core/, src/editor/) and the rest are still joined in legacy/
//   fully modular   every section is a module, legacy/ is gone, and the bootstrap lives in src/editor/main.js
// A section is identified by its role (Model, Library, ...), never by its path. The gate lines name the roles
// by their legacy file names, so the same code gives the same gate lines in every layout.
// In a module a name reaches another section through an import binding. In a joined file it reaches it
// through the shared global scope, or through an import line that a peeled section left behind.
//
// The analysis is the plan's: it follows immediately-invoked functions, load-time callbacks and local functions
// called at load time, and it reads the source with rolldown/parseAst. The full report of the plan's tool
// (parts 1 to 6) is not rebuilt here; only the gate is.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseAst } from "rolldown/parseAst";

export type Role = "Model" | "Library" | "History" | "Editor" | "Render2D" | "Raycaster" | "Generators" | "UI" | "IO";
type SectionRole = Role | "Main";

interface RoleInfo { role: Role; legacy: string; module: string; label: string; core: boolean }
// Order is the order of the joined build, which the gate's labels keep.
export const ROLES: RoleInfo[] = [
  { role: "Model", legacy: "01-model.js", module: "src/core/model", label: "01-model", core: true },
  { role: "Library", legacy: "01b-library.js", module: "src/core/library", label: "01b-library", core: true },
  { role: "History", legacy: "02-history.js", module: "src/core/history", label: "02-history", core: true },
  { role: "Editor", legacy: "03-editor.js", module: "src/editor/editor", label: "03-editor", core: false },
  { role: "Render2D", legacy: "04-render2d.js", module: "src/editor/render2d", label: "04-render2d", core: false },
  { role: "Raycaster", legacy: "05-raycaster.js", module: "src/editor/raycaster", label: "05-raycaster", core: false },
  { role: "Generators", legacy: "06-generators.js", module: "src/core/generators", label: "06-generators", core: true },
  { role: "UI", legacy: "07-ui.js", module: "src/editor/ui", label: "07-ui", core: false },
  { role: "IO", legacy: "08-io.js", module: "src/editor/io", label: "08-io", core: false },
];
const MAIN_MODULE = "src/editor/main";
/** The editor's re-export hub. It is empty on disk; the build fills it with import lines and one export line (scripts/vite-sections.mjs). */
const ENTRY_FILES = ["src/editor/entry.js", "src/editor/entry.ts"];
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
  kind: "joined" | "module";
  file: string;
  src: string;
  ast: Node;
  top: Set<string>;
  exportNames: Set<string>;
  imports: Map<string, { spec: string; imported: string }>;
}
export interface Ref { from: string; to: string; name: string; member: string; line: number; via: string; file: string }
export interface Audit {
  layout: Record<string, { kind: "joined" | "module"; file: string }>;
  joinedRoles: Role[];
  gate: string[];
  loadRefs: Ref[];
  anyRefs: (Ref & { loadTime: boolean })[];
  warnings: string[];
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

/** Reads the layout and returns the gate. Throws when a role has no file, or both a joined and a module file. */
export function audit(source: Source): Audit {
  const warnings: string[] = [];
  const layout: Audit["layout"] = {};
  const sections: Section[] = [];
  const findModule = (stem: string): string | null => { for (const e of EXTS) if (source.exists(stem + e)) return stem + e; return null; };

  const addSection = (role: SectionRole, label: string, core: boolean, kind: "joined" | "module", file: string): void => {
    let src = source.read(file);
    // Until the bootstrap moved out, 08-io.js ended with the closing "})();" of the joined build. Cut it when it is there.
    if (kind === "joined" && role === "IO") { const cut = src.lastIndexOf("})();"); if (cut !== -1) src = src.slice(0, cut); }
    const p = parseSection(src, file);
    sections.push({ role, label, core, kind, file, src, ...p });
  };
  for (const r of ROLES) {
    const legacy = source.exists("legacy/" + r.legacy) ? "legacy/" + r.legacy : null;
    const mod = findModule(r.module);
    if (legacy && mod) throw new Error(`${r.role} exists both joined (${legacy}) and as a module (${mod})`);
    if (!legacy && !mod) throw new Error(`${r.role} was found neither as legacy/${r.legacy} nor as ${r.module}.js`);
    layout[r.role] = legacy ? { kind: "joined", file: legacy } : { kind: "module", file: mod! };
    addSection(r.role, r.label, r.core, legacy ? "joined" : "module", (legacy || mod)!);
  }
  const main = findModule(MAIN_MODULE);
  if (main) {
    if (layout.IO.kind === "joined") throw new Error("src/editor/main exists while IO is still joined: the bootstrap leaves 08-io.js together with IO");
    layout.Main = { kind: "module", file: main };
    addSection("Main", "08-io", false, "module", main);
  }
  const joinedRoles = ROLES.filter((r) => layout[r.role].kind === "joined").map((r) => r.role);

  // Joined sections share one scope: a name owned by any of them is visible in all of them.
  const joinedOwner = new Map<string, Section>();
  for (const s of sections) if (s.kind === "joined") for (const n of s.top) {
    if (joinedOwner.has(n)) warnings.push(`duplicate top-level name ${n}: ${joinedOwner.get(n)!.file}, ${s.file}`);
    joinedOwner.set(n, s);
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
    else if (imp) {
      // A peeled module reaches a joined section's name through "./entry": the file on disk is empty, and scripts/vite-sections.mjs fills it with the joined
      // sections and an export line, so a name imported from it is owned by the joined section that declares it (stage R1.5 S2), or, for a name the export
      // line takes from a peeled module (IO, since stage R1.5 S3; UI, S4; Bus, Editor and TOOLS, S5), by the peeled module that exports it.
      const target = resolveFile(s.file, imp.spec);
      o = target && ENTRY_FILES.includes(target) ? joinedOwner.get(imp.imported) || sections.find((m) => m.kind === "module" && !m.core && m.exportNames.has(imp.imported)) || null
        : resolveImport(s.file, imp.spec, imp.imported) || (imp.spec.startsWith(".") && !target ? joinedOwner.get(imp.imported) || null : null);
    }
    else if (s.kind === "joined") {
      // A name owned by a joined section is in the shared scope. A name owned by an application section that was peeled out reaches the joined file through
      // the import line scripts/vite-sections.mjs adds at build time (the legacy files themselves are not edited), so it is found by what the module exports.
      o = joinedOwner.get(name) || sections.find((m) => m.kind === "module" && !m.core && m.exportNames.has(name)) || null;
    }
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
  // 08-io is the bootstrap. In a modular layout its last lines live in src/editor/main.js, which counts as 08-io here.
  const ioRefs = loadRefs.filter((r) => r.from === "08-io");
  const ioDirect = new Set(ioRefs.filter((r) => !r.via).map((r) => r.file + ":" + r.line));
  const ioCalled = new Set(ioRefs.filter((r) => r.via).map((r) => r.via.split(" > ")[0]));
  gate.push("08-io bootstrap: " + ioDirect.size + " top-level statement line(s) name another section; functions run at load: " + ([...ioCalled].sort().join(", ") || "none"));

  return { layout, joinedRoles, gate, loadRefs, anyRefs, warnings };
}
