// SPIKE ONLY. A small scope analyser for ES module source: top-level names, imported names, and free names.
// Used by check-imports.mjs (M2) and spike-make-modules.mjs. Parser: rolldown/parseAst (already installed with Vite).
import { parseAst } from "rolldown/parseAst";

export const JS_GLOBALS = new Set(
  ("Object Array String Number Boolean Symbol BigInt Math JSON Date RegExp Error TypeError RangeError SyntaxError EvalError ReferenceError URIError " +
    "Map Set WeakMap WeakSet WeakRef Promise Proxy Reflect Intl ArrayBuffer SharedArrayBuffer DataView Atomics " +
    "Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array " +
    "undefined NaN Infinity globalThis parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI escape unescape eval").split(" "),
);
// Browser globals the editor uses. History, Image, Event ... are here too: a name owned by a section is never accepted from this list.
export const BROWSER_GLOBALS = new Set(
  ("window document navigator location history localStorage sessionStorage console performance screen " +
    "setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame queueMicrotask structuredClone " +
    "alert confirm prompt fetch atob btoa URL URLSearchParams Blob File FileReader FormData Image ImageData Path2D Audio AudioContext " +
    "HTMLElement HTMLCanvasElement CanvasRenderingContext2D OffscreenCanvas Element Node Event KeyboardEvent MouseEvent PointerEvent WheelEvent " +
    "History Window Document Navigator Location Storage " +
    "ResizeObserver MutationObserver IntersectionObserver CustomEvent DOMParser XMLSerializer TextEncoder TextDecoder AbortController " +
    "crypto DOMMatrix addEventListener removeEventListener createImageBitmap matchMedia getComputedStyle devicePixelRatio innerWidth innerHeight showOpenFilePicker showSaveFilePicker").split(" "),
);

const parse = (code) => parseAst(code, { sourceType: "module" });

function patNames(p, out) {
  if (!p) return;
  switch (p.type) {
    case "Identifier": out.push(p.name); break;
    case "ObjectPattern": p.properties.forEach((q) => patNames(q.type === "RestElement" ? q.argument : q.value, out)); break;
    case "ArrayPattern": p.elements.forEach((e) => patNames(e, out)); break;
    case "AssignmentPattern": patNames(p.left, out); break;
    case "RestElement": patNames(p.argument, out); break;
  }
}

/** Names the module declares at its top level (var, let, const, function, class), and the names it imports. */
export function moduleNames(code) {
  const ast = parse(code);
  const declared = [], imported = [];
  const declOf = (n) => {
    if (n.type === "VariableDeclaration") n.declarations.forEach((d) => patNames(d.id, declared));
    else if ((n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") && n.id) declared.push(n.id.name);
  };
  for (const n of ast.body) {
    if (n.type === "ImportDeclaration") n.specifiers.forEach((s) => imported.push(s.local.name));
    else if ((n.type === "ExportNamedDeclaration") && n.declaration) declOf(n.declaration);
    else declOf(n);
  }
  return { declared, imported };
}

/** Every identifier a module reads or writes that no scope in the module declares. */
export function freeNames(code) {
  const ast = parse(code);
  const free = new Set();
  const scopes = [];
  const declared = (name) => scopes.some((s) => s.has(name));
  const use = (name) => { if (!declared(name)) free.add(name); };

  // Hoist declarations of one scope: var and function declarations anywhere below it (not in nested functions), let/const/class at this block level.
  function hoistVars(node, set) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach((c) => hoistVars(c, set)); return; }
    switch (node.type) {
      case "VariableDeclaration": if (node.kind === "var") { const o = []; node.declarations.forEach((d) => patNames(d.id, o)); o.forEach((x) => set.add(x)); } break;
      case "FunctionDeclaration": case "FunctionExpression": case "ArrowFunctionExpression": case "ClassDeclaration": case "ClassExpression": return;
    }
    for (const k of Object.keys(node)) if (k !== "type" && k !== "start" && k !== "end") { const v = node[k]; if (v && typeof v === "object") hoistVars(v, set); }
  }
  function blockDecls(body, set) {
    for (const s of body) {
      const n = s.type === "ExportNamedDeclaration" && s.declaration ? s.declaration : s;
      if (n.type === "VariableDeclaration" && n.kind !== "var") { const o = []; n.declarations.forEach((d) => patNames(d.id, o)); o.forEach((x) => set.add(x)); }
      else if (n.type === "FunctionDeclaration" && n.id) set.add(n.id.name);
      else if (n.type === "ClassDeclaration" && n.id) set.add(n.id.name);
      else if (n.type === "ImportDeclaration") n.specifiers.forEach((sp) => set.add(sp.local.name));
    }
  }
  const withScope = (set, fn) => { scopes.push(set); fn(); scopes.pop(); };

  function fn(node) {
    const set = new Set();
    if (node.type === "FunctionExpression" && node.id) set.add(node.id.name);
    const ps = []; node.params.forEach((p) => patNames(p, ps)); ps.forEach((x) => set.add(x));
    set.add("arguments");
    if (node.body.type === "BlockStatement") { hoistVars(node.body.body, set); blockDecls(node.body.body, set); }
    withScope(set, () => {
      node.params.forEach(walkPatternDefaults);
      if (node.body.type === "BlockStatement") node.body.body.forEach(walk); else walk(node.body);
    });
  }
  function walkPatternDefaults(p) {
    if (!p) return;
    switch (p.type) {
      case "AssignmentPattern": walkPatternDefaults(p.left); walk(p.right); break;
      case "ObjectPattern": p.properties.forEach((q) => { if (q.type === "RestElement") walkPatternDefaults(q.argument); else { if (q.computed) walk(q.key); walkPatternDefaults(q.value); } }); break;
      case "ArrayPattern": p.elements.forEach(walkPatternDefaults); break;
      case "RestElement": walkPatternDefaults(p.argument); break;
      case "MemberExpression": walk(p); break;
    }
  }
  function walk(n) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    switch (n.type) {
      case "Identifier": use(n.name); return;
      case "FunctionDeclaration": case "FunctionExpression": case "ArrowFunctionExpression": fn(n); return;
      case "ClassDeclaration": case "ClassExpression": {
        const set = new Set(); if (n.type === "ClassExpression" && n.id) set.add(n.id.name);
        withScope(set, () => { walk(n.superClass); walk(n.body); }); return;
      }
      case "MethodDefinition": case "PropertyDefinition": if (n.computed) walk(n.key); walk(n.value); return;
      case "BlockStatement": case "StaticBlock": { const set = new Set(); blockDecls(n.body, set); withScope(set, () => n.body.forEach(walk)); return; }
      case "ForStatement": case "ForInStatement": case "ForOfStatement": {
        const set = new Set(); const init = n.init || n.left;
        if (init && init.type === "VariableDeclaration" && init.kind !== "var") { const o = []; init.declarations.forEach((d) => patNames(d.id, o)); o.forEach((x) => set.add(x)); }
        withScope(set, () => { for (const k of ["init", "test", "update", "left", "right", "body"]) walkTarget(n[k]); }); return;
      }
      case "SwitchStatement": { walk(n.discriminant); const set = new Set(); n.cases.forEach((c) => blockDecls(c.consequent, set)); withScope(set, () => n.cases.forEach((c) => { walk(c.test); c.consequent.forEach(walk); })); return; }
      case "CatchClause": { const set = new Set(); patNames(n.param, set2arr(set)); withScope(set, () => { walkPatternDefaults(n.param); walk(n.body); }); return; }
      case "VariableDeclaration": n.declarations.forEach((d) => { walkPatternDefaults(d.id); walk(d.init); }); return;
      case "MemberExpression": walk(n.object); if (n.computed) walk(n.property); return;
      case "Property": if (n.computed) walk(n.key); walk(n.value); return; // shorthand: value is the Identifier
      case "LabeledStatement": walk(n.body); return;
      case "BreakStatement": case "ContinueStatement": return;
      case "MetaProperty": return;
      case "ImportDeclaration": case "ExportAllDeclaration": return;
      case "ExportNamedDeclaration": if (n.declaration) walk(n.declaration); else if (!n.source) n.specifiers.forEach((s) => use(s.local.name)); return;
      case "ExportDefaultDeclaration": walk(n.declaration); return;
    }
    for (const k of Object.keys(n)) if (k !== "type" && k !== "start" && k !== "end") walk(n[k]);
  }
  const set2arr = (set) => ({ push: (x) => set.add(x) });
  function walkTarget(x) { if (x && x.type === "VariableDeclaration") walk(x); else walk(x); }

  const top = new Set();
  hoistVars(ast.body, top); blockDecls(ast.body, top);
  withScope(top, () => ast.body.forEach(walk));
  return free;
}
