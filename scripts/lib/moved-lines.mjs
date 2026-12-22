// The moved-lines proof of scripts/check-move.mjs (node scripts/check-move.mjs --moved ...). Check only: nothing here fixes or rewrites a file.
//
//   node scripts/check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--dedent-file <new file>=<n> ...] [--runs <n>] [--edits <json file>]
//
// What it proves: the new files hold lines that the old file lost, and nothing else. Each failure names the rule that failed. Every file is parsed (rolldown's TypeScript parser),
// so what counts as an import, an export, a comment or a string is decided by syntax, not by the look of a line. Where a statement shares its line with more text, that text
// is parsed on its own and must hold no statement: only whitespace and comments.
//   rule a  Each new file parses, has LF line endings and has a body. Its leading import block is a run of import declarations, each alone on its lines (comments may sit
//           between them), and its trailing export block is `export { names };` or `export type { names };` with no declaration, no source and no renaming, every name
//           declared in the body or imported. The body is every line between the two blocks. Every import in a new file imports names (never a bare side-effect import),
//           and each import must either import names that the old file imported at the baseline from the same module, under the same local names (a relative specifier is
//           resolved from each file's own folder; a value import needs a value import at the baseline), or import from another new file without renaming, or be listed in
//           the --edits file. A re-export with a source (`export ... from`) must name the module it named in the old file, or a new file.
//   rule b  With --dedent n (or --dedent-file <new file>=<n> for one file), each moved line is its source line with exactly n leading spaces removed. A non-blank source line
//           with fewer than n leading spaces fails, and so does a moved line inside a template literal or a string that spans lines whose leading spaces the dedent would
//           remove, because that would change the string. Without a dedent, lines match byte for byte.
//   rule c  An exact search decides whether the files can be made from the old file at the baseline by giving each of its lines one fate: kept (it is the next line of the
//           old file now), moved to one new file (it is, less that file's dedent, the next line of that file's body), or dropped. Only a blank line outside a string, or a
//           line of an import in the leading import block that imports names and holds no other code, may be dropped. Each new file receives its body lines in order (the
//           lines of two new files may alternate). Blank lines of a new file's body outside its strings need not come from the old file. The search is over (line of the old
//           file at the baseline, line of the old file now, line of each new body); among the ways that work it takes one with the fewest runs, and --runs n fails when that
//           number is not n. If the search would hold more states than its budget, the check says so and falls back to a line diff (Myers) whose deleted runs may slide
//           over equal lines; that method can reject a pure move, never pass a wrong one. When no way works, the line diff names the line that does not fit.
//   rule d  The only lines added to the old file are import declarations in its leading import block (each from one of the new files without renaming, or only repeating
//           names the old file imported from that module at the baseline), blank lines inside that block, and the edits listed in the --edits file. A side-effect import,
//           or an import line that also holds code, is never removed. Lines added to a new file outside its import and export blocks must be listed too.
//           The old file's value imports of modules other than the new files keep the order the baseline first imported those modules in, because a module runs where
//           it is first imported. Type-only imports, which the build erases, may move.
//
// What it does not prove: that the program behaves as before. The moved code now runs when its new module is first imported, not where it stood. It does not look at
// comment lines of a new file outside its body (before, between or after its imports and exports), at a missing last newline, at a line whose meaning changes because
// the line before it lost its semicolon (automatic semicolon insertion), or at a relative path in a moved import() or new URL(), which would now resolve from the new
// file's folder. The type check, check:imports, the tests and the browser checks cover those. Its property tests generate repeated lines, two new files and dedents,
// but no strings or comments; the example tests cover those.
//
// The --edits file is a JSON array. An entry for the old file is { "line": <line number at the baseline>, "now": <exact text>, "becomes": [<exact new lines>], "why": <reason> }.
// An entry for a new file is { "file": <path as given>, "added": [<exact lines>], "why": <reason>, "at": <optional line number in that new file of the first added line> }.
// An entry whose lines are exactly one import declaration of the new file's import block lists that import. Otherwise the added lines may sit anywhere in the body; without
// "at", they must occur in the body exactly as often as the entries that name them, or the entry fails as ambiguous.
// For tests: --old-at-baseline <file> reads the old file's baseline text from <file> instead of from git, and --budget <n> sets the exact search's budget of states.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseAst } from "rolldown/parseAst";

/** The most states the exact search may hold before the check falls back to the line diff. The catalog split (X1) needs 2,234. */
export const DEFAULT_BUDGET = 4_000_000;

/** Text to lines. One final newline does not make an extra empty line. */
export function toLines(text) {
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const isBlank = (l) => l.trim() === "";
const show = (s) => (s === undefined ? "(end of text)" : JSON.stringify(s.length > 110 ? s.slice(0, 110) + "..." : s));
const stripSpaces = (line, n) => (n > 0 ? line.replace(new RegExp("^ {0," + n + "}"), "") : line);

/** True when text holds nothing but whitespace and comments, as the parser reads it on its own: it must parse and give no statement and no hashbang. */
export function onlyComments(text) {
  if (text.trim() === "") return true;
  let ast;
  try { ast = parseAst(text, { lang: "ts", sourceType: "module" }); } catch { return false; }
  return ast.body.length === 0 && !ast.hashbang;
}

/** Parses a file's lines as a TypeScript module. Returns { ast, lines, lineOf, starts } or { error }. */
function parseLines(lines) {
  const text = lines.join("\n");
  let ast;
  try { ast = parseAst(text, { lang: "ts", sourceType: "module" }); } catch (e) { return { error: String(e && e.message ? e.message : e).split("\n").slice(0, 3).join(" ").trim() }; }
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  const lineOf = (off) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return lo; };
  return { ast, lines, starts, lineOf };
}

/** The line span of a node, and a problem text when anything but whitespace and comments shares its first or last line. */
function spanOf(p, n) {
  const sl = p.lineOf(n.start), el = p.lineOf(Math.max(n.start, n.end - 1));
  const before = p.lines[sl].slice(0, n.start - p.starts[sl]);
  const after = p.lines[el].slice(n.end - p.starts[el]);
  let problem = null;
  if (!onlyComments(before)) problem = `line ${sl + 1} holds code before it: ${show(p.lines[sl].trim())}`;
  else if (!onlyComments(after)) problem = `line ${el + 1} holds more code after it: ${show(p.lines[el].trim())}`;
  return { sl, el, problem };
}

/** The leading run of import declarations of a parsed file, each with its line span. */
function importBlock(p) {
  const nodes = [];
  const body = p.ast.body;
  let k = 0;
  while (k < body.length && body[k].type === "ImportDeclaration") { nodes.push({ node: body[k], ...spanOf(p, body[k]) }); k++; }
  return { nodes, k };
}

const patternNames = (pat, out) => {
  if (!pat) return;
  if (pat.type === "Identifier") out.push(pat.name);
  else if (pat.type === "ObjectPattern") pat.properties.forEach((q) => patternNames(q.type === "RestElement" ? q.argument : q.value, out));
  else if (pat.type === "ArrayPattern") pat.elements.forEach((q) => patternNames(q, out));
  else if (pat.type === "AssignmentPattern") patternNames(pat.left, out);
  else if (pat.type === "RestElement") patternNames(pat.argument, out);
};
/** The names a top-level statement declares. */
function declaredNames(node, out) {
  const d = node.type === "ExportNamedDeclaration" && node.declaration ? node.declaration : node;
  if (d.type === "VariableDeclaration") d.declarations.forEach((x) => patternNames(x.id, out));
  else if (["FunctionDeclaration", "ClassDeclaration", "TSDeclareFunction", "TSTypeAliasDeclaration", "TSInterfaceDeclaration", "TSEnumDeclaration", "TSModuleDeclaration"].includes(d.type) && d.id) out.push(d.id.name ?? d.id.value);
}
const isPlainExport = (n) => n.type === "ExportNamedDeclaration" && !n.declaration && !n.source;
const nameOf = (x) => x.name ?? x.value;

/** Line indices (0-based) that are continuation lines of a template literal or a string that spans lines. */
function multilineStringLines(p) {
  const set = new Set();
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n.type === "string") {
      if ((n.type === "TemplateLiteral" || n.type === "TSTemplateLiteralType" || (n.type === "Literal" && typeof n.value === "string")) && typeof n.start === "number") {
        const sl = p.lineOf(n.start), el = p.lineOf(Math.max(n.start, n.end - 1));
        for (let i = sl + 1; i <= el; i++) set.add(i);
      }
    }
    for (const key of Object.keys(n)) if (key !== "parent") walk(n[key]);
  };
  walk(p.ast.body);
  return set;
}

// ---- imports: what each one brings in, and from which module
const noExt = (p) => p.replace(/\.(ts|tsx|js|mjs|cjs)$/, "");
/** A module specifier as a key: a relative one resolved from the folder of the file that holds it, without its extension; a bare one as written. */
const resolveSpec = (fromFile, spec) => (spec.startsWith(".") ? noExt(path.resolve(path.dirname(fromFile), spec)) : spec);
/** Each name an import brings in: { imported, local, type }. A default import is "default", a namespace import "*". */
const importFacts = (node) => node.specifiers.map((s) => ({
  imported: s.type === "ImportDefaultSpecifier" ? "default" : s.type === "ImportNamespaceSpecifier" ? "*" : nameOf(s.imported),
  local: s.local.name,
  type: node.importKind === "type" || s.importKind === "type",
}));
const renames = (node) => node.specifiers.some((s) => s.type === "ImportSpecifier" && nameOf(s.imported) !== s.local.name);
/** The names the old file imported at the baseline: "module \0 imported \0 local" -> true when one of them is a value import. */
function baselineImports(p, fromFile) {
  const map = new Map();
  for (const n of p.ast.body) {
    if (n.type !== "ImportDeclaration") continue;
    const mod = resolveSpec(fromFile, n.source.value);
    for (const f of importFacts(n)) { const key = mod + "\0" + f.imported + "\0" + f.local; map.set(key, map.get(key) === true || !f.type); }
  }
  return map;
}
/** True when an import (held by fromFile) only repeats names the old file imported at the baseline from the same module, under the same local names. */
const repeatsBaseline = (known, fromFile, node) => node.specifiers.length > 0 && importFacts(node).every((f) => {
  const key = resolveSpec(fromFile, node.source.value) + "\0" + f.imported + "\0" + f.local;
  return known.has(key) && (f.type || known.get(key) === true);
});

/** What a dedent of d does to a moved line: null when nothing is wrong, or the problem. */
function dedentProblem(line, inString, d) {
  if (d === 0) return null;
  if (inString) return stripSpaces(line, d) === line ? null : `sits inside a template literal or a string that spans lines, and removing ${d} leading spaces would change the string`;
  if (!isBlank(line) && !line.startsWith(" ".repeat(d))) return `has fewer than ${d} leading spaces to remove`;
  return null;
}

/** A line diff by Myers' algorithm. Returns the indices of a that are deleted and of b that are inserted, both ascending. */
export function diffLines(a, b) {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf), B = b.slice(pre, b.length - suf);
  const n = A.length, m = B.length, max = n + m, off = max + 1;
  const del = [], ins = [];
  if (max > 0) {
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    let done = false;
    for (let d = 0; d <= max && !done; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[k - 1 + off] < v[k + 1 + off])) ? v[k + 1 + off] : v[k - 1 + off] + 1;
        let y = x - k;
        while (x < n && y < m && A[x] === B[y]) { x++; y++; }
        v[k + off] = x;
        if (x >= n && y >= m) { done = true; break; }
      }
    }
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d];
      const k = x - y;
      const prevK = (k === -d || (k !== d && vv[k - 1 + off] < vv[k + 1 + off])) ? k + 1 : k - 1;
      const prevX = vv[prevK + off], prevY = prevX - prevK;
      while (x > prevX && y > prevY) { x--; y--; }
      if (d > 0) { if (x === prevX) ins.push(prevY + pre); else del.push(prevX + pre); }
      x = prevX; y = prevY;
    }
    del.reverse(); ins.reverse();
  }
  return { del, ins };
}

// ---- the exact search (rule c)
const KEEP = 1, DROP = 2, ADD = 3, MOVE = 16, SKIP = 1024;
/**
 * Decides whether the old file now and the new bodies can be made from the baseline lines: each baseline line i is kept (nowIds[k] equals it), moved to body j
 * (bodyIds[j][p] equals trIds[j][i], and moveOk[j][i]), or dropped (dropKind[i] 1: a blank line, 2: an import line). A line of the old file now with addOk[k] may be
 * added, and a body line with skipOk[j][p] skipped, without a baseline line. A line with cont[i] (a continuation line of a string that spans lines) must have the fate
 * of the line before it, so a string is never split. The state is (i, k, p for each body, whether the last baseline line not kept was part of a run, and the fate of
 * line i - 1 when line i is a continuation line); the search goes one baseline line at a time and keeps, for each state, the fewest runs that reach it. A run is a
 * stretch of baseline lines that are moved or dropped as blank, with at least one moved. Returns { ok: true, fate, runs, states }, { ok: false, reach, states } or
 * { over: true, states }. fate[i] is -1 for kept, -2 for dropped, or the body index j.
 */
export function exactSearch({ baseIds, nowIds, bodyIds, trIds, moveOk, dropKind, addOk, skipOk, cont, budget = DEFAULT_BUDGET }) {
  const B = baseIds.length, N = nowIds.length, J = bodyIds.length;
  const lens = bodyIds.map((b) => b.length);
  const G = J + 3; // the fate of the line before a continuation line: 0 none, 1 kept, 2 dropped, 3 + j moved to j
  let space = (N + 1) * 2 * G;
  for (const l of lens) space *= l + 1;
  const numeric = space < 2 ** 52;
  const SK = [], SF = [], SG = [], SR = [], SPar = [], SOp = [], SP = lens.map(() => []);
  const keyOf = (k, p, f, g) => {
    if (!numeric) return k + "," + p.join(",") + "," + f + "," + g;
    let key = k;
    for (let j = 0; j < J; j++) key = key * (lens[j] + 1) + p[j];
    return (key * 2 + f) * G + g;
  };
  const pOf = (s) => SP.map((a) => a[s]);
  let made = 0;
  // Adds a state to a layer, or lowers the runs of one already there. Returns its index, -1 when nothing changed, or -2 when the budget is spent.
  const put = (layer, k, p, f, g, runs, parent, op) => {
    const key = keyOf(k, p, f, g);
    const at = layer.get(key);
    if (at !== undefined) {
      if (SR[at] <= runs) return -1;
      SR[at] = runs; SPar[at] = parent; SOp[at] = op;
      return at;
    }
    if (++made > budget) return -2;
    const id = SK.length;
    SK.push(k); SF.push(f); SG.push(g); SR.push(runs); SPar.push(parent); SOp.push(op);
    for (let j = 0; j < J; j++) SP[j].push(p[j]);
    layer.set(key, id);
    return id;
  };
  const OVER = { over: true };
  let layer = new Map();
  put(layer, 0, lens.map(() => 0), 0, 0, 0, -1, 0);
  for (let i = 0; ; i++) {
    // Lines added to the old file and blank body lines skipped: they use no baseline line, so they stay in this layer.
    const work = [...layer.values()];
    while (work.length) {
      const s = work.pop();
      const k = SK[s], f = SF[s], g = SG[s], r = SR[s];
      if (k < N && addOk[k]) {
        const id = put(layer, k + 1, pOf(s), f, g, r, s, ADD);
        if (id === -2) return { ...OVER, states: made };
        if (id >= 0) work.push(id);
      }
      for (let j = 0; j < J; j++) {
        const pj = SP[j][s];
        if (pj < lens[j] && skipOk[j][pj]) {
          const p = pOf(s);
          p[j]++;
          const id = put(layer, k, p, f, g, r, s, SKIP + j);
          if (id === -2) return { ...OVER, states: made };
          if (id >= 0) work.push(id);
        }
      }
    }
    if (i === B) break;
    const next = new Map();
    const line = baseIds[i];
    const tie = cont[i]; // this line must have the fate of the line before it
    const remember = i + 1 < B && cont[i + 1]; // the next line will need this line's fate
    for (const s of layer.values()) {
      const k = SK[s], f = SF[s], g = SG[s], r = SR[s];
      if (k < N && nowIds[k] === line && (!tie || g === 1) && put(next, k + 1, pOf(s), 0, remember ? 1 : 0, r, s, KEEP) === -2) return { ...OVER, states: made };
      for (let j = 0; j < J; j++) {
        const pj = SP[j][s];
        if (pj < lens[j] && moveOk[j][i] && bodyIds[j][pj] === trIds[j][i] && (!tie || g === 3 + j)) {
          const p = pOf(s);
          p[j]++;
          if (put(next, k, p, 1, remember ? 3 + j : 0, f ? r : r + 1, s, MOVE + j) === -2) return { ...OVER, states: made };
        }
      }
      if (dropKind[i] && (!tie || g === 2) && put(next, k, pOf(s), dropKind[i] === 1 ? f : 0, remember ? 2 : 0, r, s, DROP) === -2) return { ...OVER, states: made };
    }
    if (next.size === 0) return { ok: false, reach: i, states: made };
    layer = next;
  }
  let best = -1;
  for (const s of layer.values()) if (SK[s] === N && SP.every((a, j) => a[s] === lens[j]) && (best < 0 || SR[s] < SR[best])) best = s;
  if (best < 0) return { ok: false, reach: B, states: made };
  const ops = [];
  for (let s = best; SPar[s] >= 0; s = SPar[s]) ops.push(SOp[s]);
  ops.reverse();
  const fate = new Array(B).fill(-1);
  let i = 0;
  for (const op of ops) {
    if (op === KEEP) fate[i++] = -1;
    else if (op === DROP) fate[i++] = -2;
    else if (op >= MOVE && op < SKIP) fate[i++] = op - MOVE;
  }
  return { ok: true, fate, runs: SR[best], states: made };
}

/**
 * The whole proof, on text. oldBase and oldNow are the old file's lines at the baseline and now; news is [{ name, lines }].
 * dedent is the default for every new file, dedentFiles { <new file name>: n } overrides it per file, and expectRuns (optional) is the number of deleted runs required.
 * budget caps the exact search. Returns { failures, notes, warnings, runs, method }; the proof passed when failures is empty.
 */
export function checkMoved({ oldName, oldBase, oldNow, news, dedent = 0, dedentFiles = {}, edits = [], expectRuns = null, budget = DEFAULT_BUDGET }) {
  const failures = [];
  const notes = [];
  const warnings = [];
  const fail = (rule, msg) => failures.push(`rule ${rule}: ${msg}`);
  const done = (extra = {}) => ({ failures, notes, warnings, runs: null, method: null, ...extra });

  // ---- line endings: the check compares bytes, so a CR changes every line
  for (const [name, lines] of [[oldName + " at the baseline", oldBase], [oldName, oldNow], ...news.map((f) => [f.name, f.lines])]) {
    if (lines.some((l) => l.includes("\r"))) fail("a", `${name} has CRLF line endings (a carriage return ends its lines); the check compares lines byte for byte and needs LF, as .gitattributes says`);
  }
  if (failures.length) return done();
  const dedentOf = (f) => (Object.prototype.hasOwnProperty.call(dedentFiles, f.name) ? dedentFiles[f.name] : dedent);
  const newTargets = news.map((f) => noExt(path.resolve(f.name)));
  const isNewFile = (fromFile, spec) => typeof spec === "string" && spec.startsWith(".") && newTargets.includes(resolveSpec(fromFile, spec));

  // ---- the edits file
  const oldEdits = [], newEdits = [];
  edits.forEach((e, i) => {
    const n = i + 1;
    if (!e || typeof e !== "object" || typeof e.why !== "string" || !e.why.trim()) { fail("d", `edit entry ${n} has no "why"`); return; }
    if (typeof e.file === "string") {
      if (!Array.isArray(e.added) || e.added.length === 0 || !news.some((f) => f.name === e.file)) { fail("d", `edit entry ${n} names ${JSON.stringify(e.file)}, which is not one of the new files, or has no "added" array`); return; }
      newEdits.push({ ...e, n });
    } else {
      if (!Number.isInteger(e.line) || typeof e.now !== "string" || !Array.isArray(e.becomes)) { fail("d", `edit entry ${n} needs "line", "now" and "becomes" (or "file" and "added")`); return; }
      oldEdits.push({ ...e, n });
    }
  });

  // ---- the old file at the baseline, with the listed edits applied to it; orig maps each line to its line number in the real baseline
  const base = oldBase.slice();
  const orig = oldBase.map((_, i) => i + 1);
  for (const e of [...oldEdits].sort((x, y) => y.line - x.line)) {
    if (base[e.line - 1] !== e.now) { fail("d", `edit entry ${e.n}: line ${e.line} of ${oldName} at the baseline is ${show(base[e.line - 1])}, not ${show(e.now)}`); continue; }
    base.splice(e.line - 1, 1, ...e.becomes);
    orig.splice(e.line - 1, 1, ...e.becomes.map(() => e.line));
  }

  // ---- the old file at the baseline and now, parsed
  const pBase = parseLines(base);
  const pNow = parseLines(oldNow);
  if (pBase.error) fail("d", `${oldName} at the baseline (with the listed edits applied) does not parse: ${pBase.error}`);
  if (pNow.error) fail("d", `${oldName} does not parse: ${pNow.error}`);
  const known = pBase.error ? new Map() : baselineImports(pBase, oldName);

  // ---- rule a: each new file's import block, export block and body
  const bodies = [];
  for (const f of news) {
    const p = parseLines(f.lines);
    const b = { name: f.name, file: f.lines, lines: [], lineNos: [], dedent: dedentOf(f), strings: new Set(), lead: [], others: [] };
    bodies.push(b);
    if (p.error) { fail("a", `${f.name} does not parse: ${p.error}`); continue; }
    const { nodes, k } = importBlock(p);
    for (const n of nodes) if (n.problem) fail("a", `${f.name}: an import statement in the leading import block shares its line with other code (${n.problem})`);
    const bodyStart = nodes.length ? nodes[nodes.length - 1].el + 1 : 0;
    const prog = p.ast.body;
    let e = prog.length;
    while (e > k && isPlainExport(prog[e - 1])) e--;
    const exportNodes = prog.slice(e);
    const declared = new Set();
    nodes.forEach((n) => n.node.specifiers.forEach((s) => declared.add(s.local.name)));
    const names = [];
    prog.slice(k, e).forEach((n) => declaredNames(n, names));
    names.forEach((x) => declared.add(x));
    for (const n of exportNodes) {
      const sp = spanOf(p, n);
      if (sp.problem) fail("a", `${f.name}: an export statement shares its line with other code (${sp.problem})`);
      for (const s of n.specifiers) {
        const local = nameOf(s.local), exported = nameOf(s.exported);
        if (!declared.has(local)) fail("a", `${f.name} exports ${JSON.stringify(local)}, which its body does not declare and its import block does not import`);
        if (exported !== local) fail("a", `${f.name} exports ${JSON.stringify(local)} as ${JSON.stringify(exported)}; the export block may not rename`);
      }
    }
    const bodyEnd = exportNodes.length ? p.lineOf(exportNodes[0].start) : f.lines.length;
    for (let i = bodyStart; i < bodyEnd; i++) { b.lines.push(f.lines[i]); b.lineNos.push(i); }
    if (b.lines.every(isBlank)) fail("a", `${f.name} has no body after its import block and export lines`);
    b.strings = multilineStringLines(p);
    b.lead = nodes;
    for (const n of prog.slice(k)) {
      if (n.type === "ImportDeclaration") b.others.push({ node: n, sl: p.lineOf(n.start), el: p.lineOf(Math.max(n.start, n.end - 1)) });
      else if ((n.type === "ExportNamedDeclaration" || n.type === "ExportAllDeclaration") && n.source) {
        const spec = n.source.value;
        if (resolveSpec(f.name, spec) !== resolveSpec(oldName, spec) && !isNewFile(f.name, spec)) fail("a", `${f.name} line ${p.lineOf(n.start) + 1} re-exports from ${JSON.stringify(spec)}, which names another module from this file's folder than it did from ${oldName}`);
      }
    }
  }

  // ---- the edits for new files: an entry that is exactly one import of the import block lists that import; the others name lines of the body
  const listedImports = new Set();
  const bodyEdits = [];
  for (const e of newEdits) {
    const b = bodies.find((x) => x.name === e.file);
    const text = e.added.join("\n");
    const hits = b.lead.filter((n) => !listedImports.has(n) && b.file.slice(n.sl, n.el + 1).join("\n") === text && (!Number.isInteger(e.at) || n.sl + 1 === e.at));
    if (hits.length) listedImports.add(hits[0]);
    else bodyEdits.push(e);
  }
  const claims = new Map(); // body index -> [{ at, len, n }]
  const groups = new Map(); // "file|text" -> entries with no "at"
  for (const e of bodyEdits) {
    const bi = bodies.findIndex((b) => b.name === e.file);
    const b = bodies[bi];
    const occurrences = [];
    for (let s = 0; s + e.added.length <= b.lines.length; s++) if (e.added.every((l, i) => b.lines[s + i] === l)) occurrences.push(s);
    if (Number.isInteger(e.at)) {
      const s = b.lineNos.indexOf(e.at - 1);
      if (s < 0 || !occurrences.includes(s)) { fail("d", `edit entry ${e.n}: the lines it says were added to ${e.file} are not in its body at line ${e.at}`); continue; }
      (claims.get(bi) || claims.set(bi, []).get(bi)).push({ at: s, len: e.added.length, n: e.n });
    } else {
      const key = bi + "|" + e.added.join("\n");
      (groups.get(key) || groups.set(key, { bi, occurrences, entries: [] }).get(key)).entries.push(e);
    }
  }
  for (const g of groups.values()) {
    const { bi, occurrences, entries } = g;
    if (occurrences.length === 0) { fail("d", `edit entry ${entries[0].n}: the lines it says were added to ${bodies[bi].name} are not in its body`); continue; }
    if (occurrences.length !== entries.length) { fail("d", `edit entry ${entries[0].n}: its lines occur ${occurrences.length} time(s) in the body of ${bodies[bi].name} and ${entries.length} entry(ies) name them; add "at" (the line number in that file) to say which`); continue; }
    entries.forEach((e, i) => (claims.get(bi) || claims.set(bi, []).get(bi)).push({ at: occurrences[i], len: e.added.length, n: e.n }));
  }
  const claimedLines = bodies.map(() => new Set()); // file line indices taken out of each body as listed additions
  for (const [bi, list] of claims) {
    const sorted = list.slice().sort((x, y) => x.at - y.at);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].at < sorted[i - 1].at + sorted[i - 1].len) fail("d", `edit entries ${sorted[i - 1].n} and ${sorted[i].n} claim the same lines of ${bodies[bi].name}`);
    const drop = new Set();
    for (const c of sorted) for (let i = 0; i < c.len; i++) drop.add(c.at + i);
    const b = bodies[bi];
    for (const i of drop) claimedLines[bi].add(b.lineNos[i]);
    b.lines = b.lines.filter((_, i) => !drop.has(i));
    b.lineNos = b.lineNos.filter((_, i) => !drop.has(i));
  }

  // ---- rule a: every import of a new file imports names the baseline imported from that module, or imports another new file, or is listed
  bodies.forEach((b, bi) => {
    const all = [...b.lead.map((n) => ({ ...n, listed: listedImports.has(n) })), ...b.others.map((n) => {
      let listed = true;
      for (let i = n.sl; i <= n.el; i++) if (!claimedLines[bi].has(i)) listed = false;
      return { ...n, listed };
    })];
    for (const n of all) {
      const spec = n.node.source.value;
      const where = `${b.name} line ${n.sl + 1}`;
      if (n.node.specifiers.length === 0) { fail("a", `${where} is a side-effect import of ${JSON.stringify(spec)} (it imports no names); a new file may not hold one`); continue; }
      if (n.listed) continue;
      if (isNewFile(b.name, spec) && !renames(n.node)) continue;
      if (repeatsBaseline(known, b.name, n.node)) continue;
      const names = importFacts(n.node).map((x) => (x.imported === x.local ? x.local : `${x.imported} as ${x.local}`)).join(", ");
      fail("a", `${where} imports ${names} from ${JSON.stringify(spec)}, but ${oldName} did not import ${n.node.specifiers.length > 1 ? "them" : "it"} from that module at the baseline (resolved from each file's own folder, with the same local names and a value import for a value import), it is not another new file imported without renaming, and it is not listed in the edits file`);
    }
  });

  if (pBase.error || pNow.error) return done();
  const impBase = importBlock(pBase), impNow = importBlock(pNow);
  const baseStr = multilineStringLines(pBase), nowStr = multilineStringLines(pNow);

  // ---- rule d: the old file's import block now. Each import is one it had at the baseline, one from a new file without renaming, or one that only repeats baseline names.
  const baseImportTexts = new Set(pBase.ast.body.filter((n) => n.type === "ImportDeclaration").map((n) => { const s = spanOf(pBase, n); return base.slice(s.sl, s.el + 1).join("\n"); }));
  const nowOk = new Map();
  for (const n of impNow.nodes) {
    const spec = n.node.source.value;
    let ok = false;
    if (n.problem) fail("d", `${oldName}: an import statement in its leading import block shares its line with other code (${n.problem})`);
    else if (baseImportTexts.has(oldNow.slice(n.sl, n.el + 1).join("\n"))) ok = true;
    else if (isNewFile(oldName, spec)) {
      if (renames(n.node)) fail("d", `${oldName} line ${n.sl + 1} imports from the new file ${JSON.stringify(spec)} under another local name; an import from a new file may not rename`);
      else ok = true;
    } else if (repeatsBaseline(known, oldName, n.node)) ok = true;
    else fail("d", `${oldName} gained import line(s) at line ${n.sl + 1} from ${JSON.stringify(spec)}, which is not one of the new files, does not only repeat names it imported from that module at the baseline, and is not listed in the edits file`);
    nowOk.set(n, ok);
  }

  // ---- rule d, order: a module runs where it is first imported, so the old file's value imports of modules other than the new files keep the baseline's
  // order (R1.9 X1, third review: a value import dropped and re-added after a side-effect import passed). Type-only imports are erased by the build and may move.
  const valueImport = (n) => n.node.importKind !== "type";
  const baseRank = new Map();
  for (const n of impBase.nodes.filter(valueImport)) {
    const key = resolveSpec(oldName, n.node.source.value);
    if (!baseRank.has(key)) baseRank.set(key, baseRank.size);
  }
  let lastRank = -1, lastSpec = null;
  for (const n of impNow.nodes.filter(valueImport)) {
    const spec = n.node.source.value, key = resolveSpec(oldName, spec);
    if (isNewFile(oldName, spec) || !baseRank.has(key)) continue;
    const rank = baseRank.get(key);
    if (rank < lastRank) fail("d", `${oldName} line ${n.sl + 1} imports from ${JSON.stringify(spec)} after an import from ${JSON.stringify(lastSpec)}, but the baseline imported ${JSON.stringify(spec)} first; the old file's value imports keep the baseline's order, because a module runs where it is first imported`);
    else { lastRank = rank; lastSpec = spec; }
  }

  // ---- the fates the search may give: which baseline lines may be dropped, which lines of the old file now may be added, which body lines may be skipped
  const dropKind = base.map((l, i) => {
    const hit = impBase.nodes.find((n) => i >= n.sl && i <= n.el);
    if (hit && hit.node.specifiers.length > 0 && !hit.problem) return 2;
    return isBlank(l) && !baseStr.has(i) && !hit ? 1 : 0;
  });
  const nowFirst = impNow.nodes.length ? impNow.nodes[0].sl : 0, nowLast = impNow.nodes.length ? impNow.nodes[impNow.nodes.length - 1].el : -1;
  const addOk = oldNow.map((l, i) => {
    const hit = impNow.nodes.find((n) => i >= n.sl && i <= n.el);
    if (hit) return nowOk.get(hit) === true;
    return isBlank(l) && !nowStr.has(i) && impNow.nodes.length > 0 && i >= nowFirst && i <= nowLast + 1;
  });
  const skipOk = bodies.map((b) => b.lines.map((l, q) => isBlank(l) && !b.strings.has(b.lineNos[q])));
  const ctx = { oldName, base, orig, oldNow, bodies, impBase, impNow, dropKind, addOk, skipOk, baseStr };

  // ---- rules b and c: the exact search, with the dedent rule; then without it, to tell a dedent problem from a line that does not fit
  const ids = new Map();
  const idOf = (s) => { let v = ids.get(s); if (v === undefined) { v = ids.size; ids.set(s, v); } return v; };
  const input = {
    baseIds: base.map(idOf),
    nowIds: oldNow.map(idOf),
    bodyIds: bodies.map((b) => b.lines.map(idOf)),
    trIds: bodies.map((b) => base.map((l) => idOf(stripSpaces(l, b.dedent)))),
    dropKind, addOk, skipOk, budget,
    cont: base.map((_, i) => baseStr.has(i)),
  };
  const strictOk = bodies.map((b) => base.map((l, i) => dedentProblem(l, baseStr.has(i), b.dedent) === null));
  const looseOk = bodies.map(() => base.map(() => true));
  const fallback = (why) => {
    warnings.push(`the exact search stopped at its budget of ${budget} states while ${why}, so this result comes from the older method: a line diff (Myers) whose deleted runs may slide over equal lines. That method can reject a pure move, but it does not pass a wrong one`);
    return diffEngine(ctx, fail);
  };
  let result = null, method = "exact search", states = 0;
  const strict = exactSearch({ ...input, moveOk: strictOk });
  if (strict.over) { result = fallback("it looked for a way the lines fit"); method = "line diff"; }
  else if (strict.ok) { result = fromFates(ctx, strict.fate); states = strict.states; }
  else {
    const loose = exactSearch({ ...input, moveOk: looseOk });
    if (loose.over) { result = fallback("it looked for the line that does not fit"); method = "line diff"; }
    else if (loose.ok) {
      result = fromFates(ctx, loose.fate);
      loose.fate.forEach((j, i) => {
        if (j < 0) return;
        const problem = dedentProblem(base[i], baseStr.has(i), bodies[j].dedent);
        if (problem) fail("b", `${oldName} line ${orig[i]} (at the baseline), ${show(base[i])}, ${problem}`);
      });
    } else {
      diffEngine(ctx, fail);
      if (failures.length === 0) {
        const at = strict.reach;
        if (at < base.length) fail("c", `${oldName} lost line ${orig[at]} (at the baseline), ${show(base[at])}, or kept it out of place: no way of keeping it, moving it to a new file or dropping it fits the rest of the files`);
        else fail("c", `the lines ${oldName} kept and the new bodies cannot both be matched to the end; a line was added to ${oldName} or to a new file`);
      }
    }
  }
  if (result && expectRuns !== null && result.runs !== expectRuns) fail("c", `${oldName} lost ${result.runs} run(s) of lines, not the ${expectRuns} that --runs says`);

  if (failures.length === 0 && result) {
    notes.push(`${result.moved} lines moved out of ${oldName} in ${result.runs} run(s) into ${news.length} file(s), found by the ${method}${method === "exact search" ? ` (${states} states)` : ""}; ${result.added} line(s) added to the old file's import block; ${oldEdits.length} old-file edit(s) and ${newEdits.length} new-file addition(s) listed`);
    for (const r of result.report) notes.push("  " + r);
  }
  return done({ runs: result ? result.runs : null, method: result ? method : null, states });
}

/** The runs, the report and the count of moved lines from the fates of the exact search. */
function fromFates(ctx, fate) {
  const { oldName, orig, oldNow, bodies, dropKind } = ctx;
  const runs = [];
  let open = null;
  fate.forEach((j, i) => {
    if (j >= 0) { if (!open) { open = []; runs.push(open); } open.push({ i, j }); }
    else if (j === -1 || dropKind[i] === 2) open = null;
  });
  const report = runs.map((run, n) => {
    const per = new Map();
    for (const t of run) per.set(t.j, (per.get(t.j) || 0) + 1);
    const lo = Math.min(...run.map((t) => orig[t.i])), hi = Math.max(...run.map((t) => orig[t.i]));
    return `run ${n + 1}: ${oldName} lines ${lo}-${hi} (${run.length} lines) -> ${[...per].map(([j, c]) => (per.size > 1 ? `${bodies[j].name} (${c} lines)` : bodies[j].name)).join(", ")}`;
  });
  return { runs: runs.length, report, moved: fate.filter((j) => j >= 0).length, added: oldNow.length - fate.filter((j) => j === -1).length };
}

/**
 * The older method, kept as the fallback when the exact search runs over its budget and to name the line that does not fit when no way works: a Myers diff of the
 * baseline against the old file now, each deleted run tried at every position it slides to over equal lines, matched against the new bodies in order.
 */
function diffEngine(ctx, fail) {
  const { oldName, base, orig, oldNow, bodies, impBase, impNow, dropKind, addOk, skipOk, baseStr } = ctx;
  const { del, ins } = diffLines(base, oldNow);
  for (const i of ins) {
    if (addOk[i]) continue;
    if (impNow.nodes.some((n) => i >= n.sl && i <= n.el)) continue; // an import the old file may not gain is reported on its own
    fail("d", `${oldName} gained line ${i + 1}, ${show(oldNow[i])}, which is not an import declaration in its leading import block and is not listed in the edits file`);
  }
  const isDel = new Array(base.length).fill(false);
  const moveIdx = [];
  for (const i of del) {
    isDel[i] = true;
    if (dropKind[i] === 2) continue;
    const hit = impBase.nodes.find((n) => i >= n.sl && i <= n.el);
    if (hit) {
      if (hit.node.specifiers.length === 0) fail("d", `${oldName} lost line ${orig[i]} at the baseline, ${show(base[i])}, a side-effect import (it has no specifiers); only an import with specifiers may be removed`);
      else fail("d", `${oldName} lost line ${orig[i]} at the baseline, ${show(base[i])}, an import line that also holds code (${hit.problem}); only an import and comments may be removed`);
      continue;
    }
    moveIdx.push(i);
  }
  const runs = [];
  for (const i of moveIdx) {
    const last = runs[runs.length - 1];
    if (last && last.e === i - 1) last.e = i; else runs.push({ s: i, e: i });
  }
  // Each run can sit at any position it slides to over equal lines (its first position is the diff's own), and loses the blank lines at its edges that are outside strings.
  for (const r of runs) {
    let up = 0, down = 0;
    while (r.s - 1 - up >= 0 && !isDel[r.s - 1 - up] && base[r.s - 1 - up] === base[r.e - up]) up++;
    while (r.e + 1 + down < base.length && !isDel[r.e + 1 + down] && base[r.s + down] === base[r.e + 1 + down]) down++;
    r.variants = [];
    const ks = [0];
    for (let k = 1; k <= down; k++) ks.push(k);
    for (let k = 1; k <= up; k++) ks.push(-k);
    for (const k of ks) {
      let s = r.s + k, e = r.e + k;
      while (s <= e && dropKind[s] === 1) s++;
      while (e >= s && dropKind[e] === 1) e--;
      const idx = [];
      for (let i = s; i <= e; i++) idx.push(i);
      r.variants.push(idx);
    }
  }
  const realRuns = runs.filter((r) => r.variants[0].length > 0);

  const skipBlanks = (states) => {
    const out = new Map();
    for (const st of states.values()) {
      let pos = st.pos;
      bodies.forEach((b, j) => { let q = pos[j]; while (q < b.lines.length && skipOk[j][q]) q++; if (q !== pos[j]) { if (pos === st.pos) pos = pos.slice(); pos[j] = q; } });
      const key = pos.join(",");
      if (!out.has(key)) out.set(key, pos === st.pos ? st : { pos, trail: st.trail });
    }
    return out;
  };
  let states = new Map([[bodies.map(() => 0).join(","), { pos: bodies.map(() => 0), trail: null }]]);
  let broken = false;
  for (let ri = 0; ri < realRuns.length && !broken; ri++) {
    const run = realRuns[ri];
    const results = new Map();
    let firstFail = null;
    for (const idx of run.variants) {
      if (idx.length === 0) continue;
      let cur = skipBlanks(states);
      let ok = true;
      for (let q = 0; q < idx.length; q++) {
        const line = base[idx[q]];
        const next = new Map();
        for (const st of cur.values()) {
          bodies.forEach((b, j) => {
            if (st.pos[j] < b.lines.length && b.lines[st.pos[j]] === stripSpaces(line, b.dedent)) {
              const pos = st.pos.slice();
              pos[j]++;
              const key = pos.join(",");
              if (!next.has(key)) next.set(key, { pos, trail: { j, idx: idx[q], at: st.pos[j], run: ri, prev: st.trail } });
            }
          });
        }
        if (next.size === 0) { if (!firstFail) firstFail = { idx: idx[q], cur }; ok = false; break; }
        cur = next;
      }
      if (ok) for (const [key, st] of cur) if (!results.has(key)) results.set(key, st);
    }
    if (results.size === 0) {
      const { idx, cur } = firstFail;
      const st = cur.values().next().value;
      const line = base[idx];
      const heads = bodies.map((b, j) => `${b.name} body line ${st.pos[j] + 1}: ${show(b.lines[st.pos[j]])}`).join("; ");
      let skipped = null;
      bodies.forEach((bd, j) => { const k = bd.lines.slice(st.pos[j] + 1).indexOf(stripSpaces(line, bd.dedent)); if (k >= 0 && !skipped) skipped = bd.lines.slice(st.pos[j], st.pos[j] + 1 + k); });
      let why = "no new file holds it at this point (the line was edited or dropped)";
      if (skipped) why = skipped.every((l) => oldNow.includes(l)) ? "the moved line(s) before it in the new file were not deleted from the old file (left behind in the old file)" : "a moved line is out of order (the same text comes later in a new file)";
      fail("c", `${oldName} lost line ${orig[idx]} (at the baseline), ${show(line)}, but ${why}. Next unmatched moved lines: ${heads}`);
      broken = true;
    } else states = skipBlanks(results);
  }
  let finalState = null;
  if (!broken) {
    for (const st of states.values()) if (bodies.every((b, j) => b.lines.slice(st.pos[j]).every((_, q) => skipOk[j][st.pos[j] + q]))) { finalState = st; break; }
    if (!finalState) {
      const st = states.values().next().value;
      const left = bodies.reduce((s, b, j) => s + b.lines.slice(st.pos[j]).filter((_, q) => !skipOk[j][st.pos[j] + q]).length, 0);
      const j = bodies.findIndex((b, k) => b.lines.slice(st.pos[k]).some((_, q) => !skipOk[k][st.pos[k] + q]));
      const at = bodies[j].lines.findIndex((_, i) => i >= st.pos[j] && !skipOk[j][i]);
      fail("c", `${left} moved line(s) were not deleted from ${oldName}; the first is ${bodies[j].name} body line ${at + 1}, ${show(bodies[j].lines[at])} (left behind in the old file, or duplicated in a new file)`);
    }
  }

  // ---- rule b on the matched lines, and the report of the runs
  const report = [];
  if (finalState) {
    const trail = [];
    for (let t = finalState.trail; t; t = t.prev) trail.push(t);
    trail.reverse();
    for (const t of trail) {
      const problem = dedentProblem(base[t.idx], baseStr.has(t.idx), bodies[t.j].dedent);
      if (problem) fail("b", `${oldName} line ${orig[t.idx]} (at the baseline), ${show(base[t.idx])}, ${problem}`);
    }
    // A string that spans lines goes whole: each continuation line has the fate of the line before it, and moved lines stay next to each other.
    const where = new Map(trail.map((t) => [t.idx, t]));
    const fateOf = (i) => (where.has(i) ? "moved to " + where.get(i).j : isDel[i] ? "dropped" : "kept");
    for (const i of [...baseStr].sort((x, y) => x - y)) {
      if (i < 1 || i >= base.length) continue;
      const a = where.get(i - 1), b = where.get(i);
      if (fateOf(i) !== fateOf(i - 1) || (a && b && b.at !== a.at + 1)) fail("c", `${oldName} line ${orig[i]} (at the baseline), ${show(base[i])}, sits inside a template literal or a string that spans lines and does not go where the line before it goes, so the string would change`);
    }
    for (let ri = 0; ri < realRuns.length; ri++) {
      const mine = trail.filter((t) => t.run === ri);
      if (!mine.length) continue;
      const per = new Map();
      for (const t of mine) per.set(t.j, (per.get(t.j) || 0) + 1);
      const lo = Math.min(...mine.map((t) => orig[t.idx])), hi = Math.max(...mine.map((t) => orig[t.idx]));
      report.push(`run ${report.length + 1}: ${oldName} lines ${lo}-${hi} (${mine.length} lines) -> ${[...per].map(([j, c]) => (per.size > 1 ? `${bodies[j].name} (${c} lines)` : bodies[j].name)).join(", ")}`);
    }
  }
  return { runs: realRuns.length, report, moved: moveIdx.length, added: ins.length };
}

/** The command line: argv is what follows "--moved". Prints and returns the exit code. */
export function runMoved(argv, { repo, here }) {
  const opts = { baseline: null, dedent: 0, dedentFiles: [], edits: null, oldAtBaseline: null, runs: null, budget: DEFAULT_BUDGET };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--baseline") opts.baseline = argv[++i];
    else if (a === "--dedent") opts.dedent = Number(argv[++i]);
    else if (a === "--dedent-file") opts.dedentFiles.push(argv[++i] || "");
    else if (a === "--runs") opts.runs = Number(argv[++i]);
    else if (a === "--edits") opts.edits = argv[++i];
    else if (a === "--old-at-baseline") opts.oldAtBaseline = argv[++i];
    else if (a === "--budget") opts.budget = Number(argv[++i]);
    else if (a.startsWith("--")) { console.error("check-move --moved: unknown option " + a); return 2; }
    else files.push(a);
  }
  const usage = () => { console.error("usage: check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--dedent-file <new file>=<n> ...] [--runs <n>] [--edits <json file>]"); return 2; };
  if (files.length < 2 || !Number.isInteger(opts.dedent) || opts.dedent < 0) return usage();
  if (opts.runs !== null && (!Number.isInteger(opts.runs) || opts.runs < 0)) return usage();
  if (!Number.isInteger(opts.budget) || opts.budget < 1) return usage();
  const [oldFile, ...newFiles] = files;
  const die = (msg) => { console.log("check:move --moved FAILED: " + msg); return 2; };
  for (const f of files) if (!fs.existsSync(f)) return die(`${f} does not exist`);
  const dedentFiles = {};
  for (const spec of opts.dedentFiles) {
    const eq = spec.lastIndexOf("=");
    const n = Number(spec.slice(eq + 1));
    const name = eq > 0 ? newFiles.find((f) => path.resolve(f) === path.resolve(spec.slice(0, eq))) : undefined;
    if (!name || !Number.isInteger(n) || n < 0) return die(`--dedent-file ${JSON.stringify(spec)} must be <one of the new files>=<a whole number>`);
    dedentFiles[name] = n;
  }

  let baseText, refLabel;
  if (opts.oldAtBaseline) {
    baseText = fs.readFileSync(opts.oldAtBaseline, "utf8");
    refLabel = opts.oldAtBaseline;
  } else {
    let ref = opts.baseline || fs.readFileSync(path.join(here, "fp-ab.baseline"), "utf8").trim();
    if (ref === "main") ref = "origin/main";
    refLabel = ref;
    const rel = path.relative(repo, path.resolve(oldFile)).split(path.sep).join("/");
    const r = spawnSync("git", ["show", `${ref}:${rel}`], { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) return die(`git cannot read ${rel} at ${ref}: ${(r.stderr || "").trim()}`);
    baseText = r.stdout;
  }
  let edits = [];
  if (opts.edits) {
    try { edits = JSON.parse(fs.readFileSync(opts.edits, "utf8")); } catch (e) { return die(`cannot read the edits file ${opts.edits}: ${e.message}`); }
    if (!Array.isArray(edits)) return die("the edits file must hold a JSON array");
  }
  const { failures, notes, warnings } = checkMoved({
    oldName: oldFile,
    oldBase: toLines(baseText),
    oldNow: toLines(fs.readFileSync(oldFile, "utf8")),
    news: newFiles.map((f) => ({ name: f, lines: toLines(fs.readFileSync(f, "utf8")) })),
    dedent: opts.dedent,
    dedentFiles,
    edits,
    expectRuns: opts.runs,
    budget: opts.budget,
  });
  for (const w of warnings) console.log("check:move --moved warning: " + w);
  if (failures.length) {
    console.log(`check:move --moved FAILED (${oldFile} at ${refLabel}):`);
    for (const f of failures) console.log("  " + f);
    return 1;
  }
  for (const n of notes) console.log(n);
  const dd = [opts.dedent ? `${opts.dedent} leading spaces` : null, ...Object.entries(dedentFiles).map(([f, n]) => `${n} in ${f}`)].filter(Boolean).join(", ");
  console.log(`check:move --moved passed: the lines ${oldFile} lost at ${refLabel} are the lines of ${newFiles.join(", ")}, unchanged${dd ? ` but for ${dd}` : ""}`);
  return 0;
}
