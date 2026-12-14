// Load-time audit of legacy/ sections. Read-only.
// Usage: node loadtime-audit.mjs <repo root>           the full report
//        node loadtime-audit.mjs <repo root> --gate    a short summary with no line numbers, to compare with loadtime-audit.golden.txt
// Parses each section with Rolldown's parser (ESTree), then reports:
//   1. top-level names declared per section
//   2. load-time references from one section to a name declared in another section
//   3. load-time side effects (addEventListener, document/window/localStorage use, timers)
//   4. all references (any time) from an earlier section to a later section ("backward" references, call-time by necessity)
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

// A relative root would break createRequire below, so make it absolute first.
const root = resolve(process.argv[2] || ".");
const require = createRequire(join(root, "package.json"));
const { parseAst } = await import("file://" + require.resolve("rolldown/parseAst").replace(/\\/g, "/"));

const FILES = ["01-model.js", "01b-library.js", "02-history.js", "03-editor.js", "04-render2d.js", "05-raycaster.js", "06-generators.js", "07-ui.js", "08-io.js"];
const CORE = new Set(["01-model.js", "01b-library.js", "02-history.js", "06-generators.js"]);

function load(file) {
  let src = readFileSync(join(root, "legacy", file), "utf8");
  if (file === "08-io.js") {
    // Until stage R1.1 (groundwork) moves them to legacy/foot.html, the closing tags sit at the end of this file.
    const cut = src.lastIndexOf("})();");
    if (cut !== -1) src = src.slice(0, cut);
  }
  return src;
}
const lineOf = (src, pos) => src.slice(0, pos).split("\n").length;

function patternNames(p, out) {
  if (!p) return;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") p.properties.forEach((q) => patternNames(q.type === "RestElement" ? q.argument : q.value, out));
  else if (p.type === "ArrayPattern") p.elements.forEach((q) => patternNames(q, out));
  else if (p.type === "AssignmentPattern") patternNames(p.left, out);
  else if (p.type === "RestElement") patternNames(p.argument, out);
}
const isFn = (n) => n && (n.type === "FunctionDeclaration" || n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression");

// Collect names declared directly in a function body (hoisted approximation: every var/let/const/function/class not inside a nested function).
function declaredIn(body, out = new Set()) {
  const visit = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === "VariableDeclaration") { n.declarations.forEach((d) => { const a = []; patternNames(d.id, a); a.forEach((x) => out.add(x)); visit(d.init); }); return; }
    if (n.type === "FunctionDeclaration") { if (n.id) out.add(n.id.name); return; }
    if (n.type === "ClassDeclaration") { if (n.id) out.add(n.id.name); return; }
    if (isFn(n)) return;
    if (n.type === "CatchClause") { const a = []; patternNames(n.param, a); a.forEach((x) => out.add(x)); }
    for (const k of Object.keys(n)) if (k !== "type" && k !== "start" && k !== "end") visit(n[k]);
  };
  visit(body);
  return out;
}

const sections = FILES.map((file, idx) => {
  const src = load(file);
  const ast = parseAst(src);
  const top = new Set();
  for (const st of ast.body) {
    if (st.type === "VariableDeclaration") st.declarations.forEach((d) => { const a = []; patternNames(d.id, a); a.forEach((x) => top.add(x)); });
    else if (st.type === "FunctionDeclaration" || st.type === "ClassDeclaration") top.add(st.id.name);
  }
  return { file, idx, src, ast, top };
});
const owner = new Map();
for (const s of sections) for (const n of s.top) { if (owner.has(n)) console.log("DUPLICATE top-level name", n, owner.get(n).file, s.file); owner.set(n, s); }

const loadRefs = [];   // {from, to, name, line, via}
const anyRefs = [];    // {from, to, name, member, line, loadTime}
const sideFx = [];     // {file, what, line}
const FX_CALLS = new Set(["addEventListener", "setInterval", "setTimeout", "requestAnimationFrame", "matchMedia", "getElementById", "querySelector", "querySelectorAll", "createElement", "getItem", "setItem", "observe"]);
const FX_GLOBALS = new Set(["document", "window", "localStorage", "navigator", "location"]);

for (const s of sections) {
  // name -> function nodes in this file, for following load-time calls to local functions
  const fnByName = new Map();
  const index = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(index);
    if (n.type === "FunctionDeclaration" && n.id) (fnByName.get(n.id.name) || fnByName.set(n.id.name, []).get(n.id.name)).push(n);
    if (n.type === "VariableDeclarator" && n.id.type === "Identifier" && isFn(n.init)) (fnByName.get(n.id.name) || fnByName.set(n.id.name, []).get(n.id.name)).push(n.init);
    for (const k of Object.keys(n)) if (k !== "type" && k !== "start" && k !== "end") index(n[k]);
  };
  index(s.ast);
  const followed = new Set();
  const queue = [];

  // walk(node, scopes, loadTime, via)
  const walk = (n, scopes, loadTime, via, parent, key) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach((c) => walk(c, scopes, loadTime, via, parent, key));
    if (isFn(n)) {
      const DEFER = new Set(["addEventListener","on","setTimeout","setInterval","requestAnimationFrame","then","catch","finally","onApply","observe","ready","snapshot"]);
      const argNow = parent && parent.type === "CallExpression" && key === "arguments" && !(parent.callee.type === "MemberExpression" && parent.callee.property.type === "Identifier" && DEFER.has(parent.callee.property.name)) && !(parent.callee.type === "Identifier" && DEFER.has(parent.callee.name));
      const iife = (parent && parent.type === "CallExpression" && parent.callee === n) || argNow;
      const names = new Set(); n.params.forEach((p) => { const a = []; patternNames(p, a); a.forEach((x) => names.add(x)); });
      if (n.type === "FunctionExpression" && n.id) names.add(n.id.name);
      declaredIn(n.body, names);
      const inner = scopes.concat([names]);
      n.params.forEach((p) => walk(p, inner, loadTime && iife, via, n, "params"));
      walk(n.body, inner, loadTime && iife, via, n, "body");
      return;
    }
    if (n.type === "Identifier") {
      // is this a reference?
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
      const o = owner.get(name);
      if (loadTime && FX_GLOBALS.has(name) && scopes.length >= 1) sideFx.push({ file: s.file, what: name, line: lineOf(s.src, n.start), via });
      if (!o || o === s) {
        if (loadTime && o === s) { /* same-section */ }
        return;
      }
      let member = "";
      if (parent && parent.type === "MemberExpression" && key === "object" && !parent.computed && parent.property.type === "Identifier") member = parent.property.name;
      anyRefs.push({ from: s.file, to: o.file, name, member, line: lineOf(s.src, n.start), loadTime });
      if (loadTime) loadRefs.push({ from: s.file, to: o.file, name, member, line: lineOf(s.src, n.start), via });
      return;
    }
    if (n.type === "CallExpression" && loadTime) {
      const c = n.callee;
      if (c.type === "Identifier" && fnByName.has(c.name) && !followed.has(c.name)) {
        let shadow = false; for (let i = scopes.length - 1; i >= 1; i--) if (scopes[i].has(c.name) && !fnByName.has(c.name)) shadow = true;
        if (!shadow) { followed.add(c.name); queue.push({ name: c.name, via: (via ? via + " > " : "") + c.name + "()" }); }
      }
      if (c.type === "MemberExpression" && !c.computed && c.property.type === "Identifier" && FX_CALLS.has(c.property.name))
        sideFx.push({ file: s.file, what: "." + c.property.name + "()", line: lineOf(s.src, n.start), via });
    }
    for (const k of Object.keys(n)) {
      if (k === "type" || k === "start" || k === "end") continue;
      walk(n[k], scopes, loadTime, via, n, k);
    }
  };
  walk(s.ast, [s.top], true, "", null, null);
  while (queue.length) {
    const { name, via } = queue.shift();
    for (const fn of fnByName.get(name)) {
      const names = new Set(); fn.params.forEach((p) => { const a = []; patternNames(p, a); a.forEach((x) => names.add(x)); });
      declaredIn(fn.body, names);
      // approximate scope: section top plus the function's own names (enclosing function locals are not tracked for followed functions)
      walk(fn.body, [s.top, names], true, via, fn, "body");
    }
  }
}

const short = (f) => f.replace(/\.js$/, "");

// The gate: what the conversion design depends on, in a form that stays the same while other work edits the sections.
// It prints names and never line numbers. 08-io is the bootstrap, so only its shape is reported:
// how many top-level statement lines name another section, and which functions run at load.
const nameOf = (r) => (r.member ? r.name + "." + r.member : r.name);
const gate = [];
const coreOut = anyRefs.filter((r) => CORE.has(r.from) && !CORE.has(r.to));
gate.push("core -> application sections, at any time: " + (coreOut.length ? [...new Set(coreOut.map((r) => short(r.from) + " -> " + nameOf(r)))].sort().join("; ") : "none"));
// A load-time reference from an application section into the core is left out of the gate. It cannot break the conversion:
// the first gate line shows that the core names no application section, so a module loader always evaluates the core first.
// Content work adds such references often (a loop over CATALOG that fills ICONS, for example). The full report still lists them, in part 2.
const intoCore = (r) => CORE.has(r.to) && !CORE.has(r.from);
gate.push("load-time references between application sections or inside the core, outside 08-io:");
const cross = new Map();
for (const r of loadRefs) if (r.from !== "08-io.js" && !intoCore(r)) { const k = short(r.from) + " -> " + short(r.to); (cross.get(k) || cross.set(k, new Set()).get(k)).add(nameOf(r)); }
for (const [k, set] of [...cross].sort()) gate.push("  " + k + ": " + [...set].sort().join(", "));
if (!cross.size) gate.push("  none");
const ioRefs = loadRefs.filter((r) => r.from === "08-io.js");
const ioDirect = new Set(ioRefs.filter((r) => !r.via).map((r) => r.line));
const ioCalled = new Set(ioRefs.filter((r) => r.via).map((r) => r.via.split(" > ")[0]));
gate.push("08-io bootstrap: " + ioDirect.size + " top-level statement line(s) name another section; functions run at load: " + ([...ioCalled].sort().join(", ") || "none"));
if (process.argv.includes("--gate")) { console.log(gate.join("\n")); process.exit(0); }

console.log("=== 1. Top-level names per section");
for (const s of sections) console.log(short(s.file).padEnd(14), s.top.size, [...s.top].length <= 14 ? [...s.top].join(", ") : [...s.top].slice(0, 10).join(", ") + ", ...");

console.log("\n=== 2. LOAD-TIME references to a name owned by another section (from -> to : names [count])");
const g = new Map();
for (const r of loadRefs) { const k = short(r.from) + " -> " + short(r.to); const m = g.get(k) || g.set(k, new Map()).get(k); const nm = r.member ? r.name + "." + r.member : r.name; m.set(nm, (m.get(nm) || 0) + 1); }
for (const [k, m] of [...g].sort()) console.log(k.padEnd(34), [...m].map(([n, c]) => n + (c > 1 ? "x" + c : "")).join(", ").slice(0, 600));

console.log("\n=== 2b. LOAD-TIME references between APPLICATION sections only, with lines");
for (const r of loadRefs) if (!CORE.has(r.to)) console.log(short(r.from) + ":" + r.line, "->", r.name + (r.member ? "." + r.member : ""), "(" + short(r.to) + ")", r.via ? "via " + r.via : "");

console.log("\n=== 2c. LOAD-TIME references from CORE sections to anything outside the four core files");
for (const r of loadRefs) if (CORE.has(r.from) && !CORE.has(r.to)) console.log(short(r.from) + ":" + r.line, "->", r.name, "(" + short(r.to) + ")");
console.log("ANY-TIME references from CORE sections to non-core sections:");
const cm = new Map();
for (const r of anyRefs) if (CORE.has(r.from) && !CORE.has(r.to)) { const k = short(r.from) + " -> " + r.name + (r.member ? "." + r.member : ""); cm.set(k, (cm.get(k) || 0) + 1); }
for (const [k, c] of cm) console.log("  ", k, "x" + c);
if (!cm.size) console.log("   none");

console.log("\n=== 3. LOAD-TIME side effects per section (count by kind; first lines)");
const fx = new Map();
for (const e of sideFx) { const k = short(e.file) + " " + e.what; const a = fx.get(k) || fx.set(k, []).get(k); a.push(e.line + (e.via ? "(" + e.via + ")" : "")); }
for (const [k, a] of [...fx].sort()) console.log(k.padEnd(40), a.length, "lines:", a.slice(0, 8).join(", "));

console.log("\n=== 4. BACKWARD references: an earlier section uses a name owned by a later section (any time)");
const idx = new Map(sections.map((s) => [s.file, s.idx]));
const b = new Map();
for (const r of anyRefs) if (idx.get(r.from) < idx.get(r.to)) { const k = short(r.from) + " -> " + short(r.to); const m = b.get(k) || b.set(k, new Map()).get(k); const nm = r.member ? r.name + "." + r.member : r.name; m.set(nm, (m.get(nm) || 0) + 1); if (r.loadTime) console.log("  !! LOAD-TIME backward ref", short(r.from) + ":" + r.line, nm); }
for (const [k, m] of [...b].sort()) { let total = 0; for (const c of m.values()) total += c; console.log(k.padEnd(34), "members", m.size, "call sites", total, "::", [...m].map(([n, c]) => n + "x" + c).join(", ").slice(0, 700)); }

console.log("\n=== 5. FORWARD references between application sections (later uses earlier), member counts");
const f = new Map();
for (const r of anyRefs) if (idx.get(r.from) > idx.get(r.to) && !CORE.has(r.to)) { const k = short(r.from) + " -> " + short(r.to); const m = f.get(k) || f.set(k, new Map()).get(k); const nm = r.member ? r.name + "." + r.member : r.name; m.set(nm, (m.get(nm) || 0) + 1); }
for (const [k, m] of [...f].sort()) { let total = 0; for (const c of m.values()) total += c; console.log(k.padEnd(34), "members", m.size, "call sites", total); }

console.log("\n=== 6. Core: references among the four core files (from -> to, distinct names)");
const c2 = new Map();
for (const r of anyRefs) if (CORE.has(r.from) && CORE.has(r.to)) { const k = short(r.from) + " -> " + short(r.to); const m = c2.get(k) || c2.set(k, new Set()).get(k); m.add(r.name); }
for (const [k, m] of [...c2].sort()) console.log(k.padEnd(34), m.size, "names");
