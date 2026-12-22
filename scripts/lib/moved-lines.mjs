// The moved-lines proof of scripts/check-move.mjs (node scripts/check-move.mjs --moved ...). Check only: nothing here fixes or rewrites a file.
//
//   node scripts/check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--dedent-file <new file>=<n> ...] [--runs <n>] [--edits <json file>]
//
// What it proves: the new files hold lines that the old file lost, and nothing else. Each failure names the rule that failed. Every file is parsed (rolldown's TypeScript parser),
// so what counts as an import or an export is decided by syntax, not by the look of a line.
//   rule a  Each new file parses, has LF line endings and has a body. Its leading import block is a run of import declarations, each alone on its lines (comments may sit between them),
//           and its trailing export block is `export { names };` or `export type { names };` with no declaration and no source, every name declared in the body or imported.
//           The body is every line between the two blocks.
//   rule b  With --dedent n (or --dedent-file <new file>=<n> for one file), each moved line is its source line with exactly n leading spaces removed. A non-blank source line
//           with fewer than n leading spaces fails, and so does a moved line that sits inside a template literal or a string that spans lines, because removing spaces would
//           change the string. Without a dedent, lines match byte for byte.
//   rule c  A real line diff (Myers) of the old file at the baseline against the old file now: the deleted lines, in order, are exactly the moved lines of all the new files,
//           each new file's lines in their own order (the lines of two new files may alternate). A diff may place a deleted run on either of two equal-looking lines (a run
//           whose last line equals the kept line before it), so each run is tried at every position it can slide to over equal lines. Blank lines at the edges of a run, and
//           blank lines between runs in a new file, need not be moved. Left behind, dropped, duplicated, edited and reordered lines all fail here. --runs n also fails when
//           the number of deleted runs is not n.
//   rule d  The only lines added to the old file are import declarations in its leading import block from one of the new files (the specifier may name the file with or
//           without its extension), blank lines inside that block, and the edits listed in the --edits file. A line removed from the old file's import block must belong to an
//           import with specifiers (a bare side-effect import is never removed). Lines added to a new file outside its import and export blocks must be listed too.
//
// The --edits file is a JSON array. An entry for the old file is { "line": <line number at the baseline>, "now": <exact text>, "becomes": [<exact new lines>], "why": <reason> }.
// An entry for a new file is { "file": <path as given>, "added": [<exact lines>], "why": <reason>, "at": <optional line number in that new file of the first added line> }.
// The added lines may sit anywhere in the body. Without "at", the lines must occur in the body exactly as often as the entries that name them; otherwise the entry fails as ambiguous.
// For tests: --old-at-baseline <file> reads the old file's baseline text from <file> instead of from git.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseAst } from "rolldown/parseAst";

/** Text to lines. One final newline does not make an extra empty line. */
export function toLines(text) {
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const isBlank = (l) => l.trim() === "";
const show = (s) => (s === undefined ? "(end of text)" : JSON.stringify(s.length > 110 ? s.slice(0, 110) + "..." : s));
const stripSpaces = (line, n) => (n > 0 ? line.replace(new RegExp("^ {0," + n + "}"), "") : line);
const REST_OK = /^\s*(\/\/.*|\/\*.*\*\/\s*)?$/; // what may follow a statement on its last line: a comment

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

/** The line span of a node, and a problem text when other code shares its first or last line. */
function spanOf(p, n) {
  const sl = p.lineOf(n.start), el = p.lineOf(Math.max(n.start, n.end - 1));
  const before = p.lines[sl].slice(0, n.start - p.starts[sl]);
  const after = p.lines[el].slice(n.end - p.starts[el]);
  let problem = null;
  if (before.trim() !== "") problem = `line ${sl + 1} holds code before it: ${show(p.lines[sl].trim())}`;
  else if (!REST_OK.test(after)) problem = `line ${el + 1} holds more code after it: ${show(p.lines[el].trim())}`;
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

const noExt = (p) => p.replace(/\.(ts|tsx|js|mjs|cjs)$/, "");
/** True when an import specifier of the old file names one of the new files. */
const importsNewFile = (oldName, spec, news) => {
  if (typeof spec !== "string" || !spec.startsWith(".")) return false;
  const target = noExt(path.resolve(path.dirname(oldName), spec));
  return news.some((f) => noExt(path.resolve(f.name)) === target);
};

/**
 * The whole proof, on text. oldBase and oldNow are the old file's lines at the baseline and now; news is [{ name, lines }].
 * dedent is the default for every new file, dedentFiles { <new file name>: n } overrides it per file, and expectRuns (optional) is the number of deleted runs required.
 * Returns { failures, notes }; the proof passed when failures is empty.
 */
export function checkMoved({ oldName, oldBase, oldNow, news, dedent = 0, dedentFiles = {}, edits = [], expectRuns = null }) {
  const failures = [];
  const notes = [];
  const fail = (rule, msg) => failures.push(`rule ${rule}: ${msg}`);

  // ---- line endings: the check compares bytes, so a CR changes every line
  for (const [name, lines] of [[oldName + " at the baseline", oldBase], [oldName, oldNow], ...news.map((f) => [f.name, f.lines])]) {
    if (lines.some((l) => l.includes("\r"))) fail("a", `${name} has CRLF line endings (a carriage return ends its lines); the check compares lines byte for byte and needs LF, as .gitattributes says`);
  }
  if (failures.length) return { failures, notes };
  const dedentOf = (f) => (Object.prototype.hasOwnProperty.call(dedentFiles, f.name) ? dedentFiles[f.name] : dedent);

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

  // ---- rule a: each new file's import block, export block and body
  const bodies = [];
  for (const f of news) {
    const p = parseLines(f.lines);
    if (p.error) { fail("a", `${f.name} does not parse: ${p.error}`); bodies.push({ name: f.name, lines: [], firstLine: 1, dedent: dedentOf(f) }); continue; }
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
        const local = s.local.name ?? s.local.value;
        if (!declared.has(local)) fail("a", `${f.name} exports ${JSON.stringify(local)}, which its body does not declare and its import block does not import`);
      }
    }
    const bodyEnd = exportNodes.length ? p.lineOf(exportNodes[0].start) : f.lines.length;
    let body = f.lines.slice(bodyStart, bodyEnd);
    if (body.every(isBlank)) fail("a", `${f.name} has no body after its import block and export lines`);
    bodies.push({ name: f.name, lines: body, firstLine: bodyStart + 1, dedent: dedentOf(f) });
  }

  // ---- the lines each new-file edit says were added: found in the body, each entry exactly once, then taken out of the body
  const claims = new Map(); // body index -> [{ at, len }]
  const groups = new Map(); // "file|text" -> entries with no "at"
  for (const e of newEdits) {
    const bi = bodies.findIndex((b) => b.name === e.file);
    const b = bodies[bi];
    const occurrences = [];
    for (let s = 0; s + e.added.length <= b.lines.length; s++) if (e.added.every((l, i) => b.lines[s + i] === l)) occurrences.push(s);
    if (Number.isInteger(e.at)) {
      const s = e.at - b.firstLine;
      if (!occurrences.includes(s)) { fail("d", `edit entry ${e.n}: the lines it says were added to ${e.file} are not in its body at line ${e.at}`); continue; }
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
  for (const [bi, list] of claims) {
    const sorted = list.slice().sort((x, y) => x.at - y.at);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].at < sorted[i - 1].at + sorted[i - 1].len) fail("d", `edit entries ${sorted[i - 1].n} and ${sorted[i].n} claim the same lines of ${bodies[bi].name}`);
    const drop = new Set();
    for (const c of sorted) for (let i = 0; i < c.len; i++) drop.add(c.at + i);
    bodies[bi].lines = bodies[bi].lines.filter((_, i) => !drop.has(i));
  }

  // ---- the old file at the baseline and now, parsed
  const pBase = parseLines(base);
  const pNow = parseLines(oldNow);
  if (pBase.error) fail("d", `${oldName} at the baseline (with the listed edits applied) does not parse: ${pBase.error}`);
  if (pNow.error) fail("d", `${oldName} does not parse: ${pNow.error}`);
  if (pBase.error || pNow.error) return { failures, notes };
  const impBase = importBlock(pBase), impNow = importBlock(pNow);
  for (const n of impNow.nodes) if (n.problem) fail("d", `${oldName}: an import statement in its leading import block shares its line with other code (${n.problem})`);

  // ---- rule d: what the old file gained
  const { del, ins } = diffLines(base, oldNow);
  const touched = new Set();
  const nowFirst = impNow.nodes.length ? impNow.nodes[0].sl : 0, nowLast = impNow.nodes.length ? impNow.nodes[impNow.nodes.length - 1].el : -1;
  for (const i of ins) {
    const hit = impNow.nodes.find((n) => i >= n.sl && i <= n.el);
    if (hit) { touched.add(hit); continue; }
    if (isBlank(oldNow[i]) && impNow.nodes.length && i >= nowFirst && i <= nowLast + 1) continue;
    fail("d", `${oldName} gained line ${i + 1}, ${show(oldNow[i])}, which is not an import declaration in its leading import block and is not listed in the edits file`);
  }
  for (const n of touched) {
    const spec = n.node.source.value;
    if (!importsNewFile(oldName, spec, news)) fail("d", `${oldName} gained import line(s) at line ${n.sl + 1} from ${JSON.stringify(spec)}, which is not one of the new files and is not listed in the edits file`);
  }

  // ---- the deleted lines: lines of removed imports are not moved lines; the rest form runs
  const baseFirst = impBase.nodes.length ? impBase.nodes[0].sl : 0, baseLast = impBase.nodes.length ? impBase.nodes[impBase.nodes.length - 1].el : -1;
  const isDel = new Array(base.length).fill(false);
  const moveIdx = [];
  for (const i of del) {
    isDel[i] = true;
    const hit = impBase.nodes.find((n) => i >= n.sl && i <= n.el);
    if (hit) {
      if (hit.node.specifiers.length === 0) fail("d", `${oldName} lost line ${orig[i]} at the baseline, ${show(base[i])}, a side-effect import (it has no specifiers); only an import with specifiers may be removed`);
      continue;
    }
    if (isBlank(base[i]) && impBase.nodes.length && i >= baseFirst && i <= baseLast + 1) continue;
    moveIdx.push(i);
  }
  const runs = [];
  for (const i of moveIdx) {
    const last = runs[runs.length - 1];
    if (last && last.e === i - 1) last.e = i; else runs.push({ s: i, e: i });
  }
  // Each run can sit at any position it slides to over equal lines (its first position is the diff's own), and loses the blank lines at its edges.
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
      while (s <= e && isBlank(base[s])) s++;
      while (e >= s && isBlank(base[e])) e--;
      const idx = [];
      for (let i = s; i <= e; i++) idx.push(i);
      r.variants.push(idx);
    }
  }
  const realRuns = runs.filter((r) => r.variants[0].length > 0);

  // ---- rules b and c: the deleted lines are the moved lines, in order, each file's lines in its own order
  const skipBlanks = (states) => {
    const out = new Map();
    for (const st of states.values()) {
      let pos = st.pos;
      bodies.forEach((b, j) => { let q = pos[j]; while (q < b.lines.length && isBlank(b.lines[q])) q++; if (q !== pos[j]) { if (pos === st.pos) pos = pos.slice(); pos[j] = q; } });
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
              if (!next.has(key)) next.set(key, { pos, trail: { j, idx: idx[q], run: ri, prev: st.trail } });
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
    for (const st of states.values()) if (bodies.every((b, j) => b.lines.slice(st.pos[j]).every(isBlank))) { finalState = st; break; }
    if (!finalState) {
      const st = states.values().next().value;
      const left = bodies.reduce((s, b, j) => s + b.lines.slice(st.pos[j]).filter((l) => !isBlank(l)).length, 0);
      const j = bodies.findIndex((b, k) => b.lines.slice(st.pos[k]).some((l) => !isBlank(l)));
      const at = bodies[j].lines.findIndex((l, i) => i >= st.pos[j] && !isBlank(l));
      fail("c", `${left} moved line(s) were not deleted from ${oldName}; the first is ${bodies[j].name} body line ${at + 1}, ${show(bodies[j].lines[at])} (left behind in the old file, or duplicated in a new file)`);
    }
  }

  // ---- rule b on the matched lines, and the report of the runs
  const report = [];
  if (finalState) {
    const trail = [];
    for (let t = finalState.trail; t; t = t.prev) trail.push(t);
    trail.reverse();
    const strings = bodies.some((b) => b.dedent > 0) ? multilineStringLines(pBase) : null;
    for (const t of trail) {
      const b = bodies[t.j];
      const line = base[t.idx];
      if (b.dedent > 0 && !isBlank(line) && !line.startsWith(" ".repeat(b.dedent))) fail("b", `${oldName} line ${orig[t.idx]} (at the baseline) is ${show(line)}, which has fewer than ${b.dedent} leading spaces to remove`);
      if (b.dedent > 0 && strings.has(t.idx)) fail("b", `${oldName} line ${orig[t.idx]} (at the baseline), ${show(line)}, sits inside a template literal or a string that spans lines, and removing ${b.dedent} leading spaces would change the string`);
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
  if (expectRuns !== null && realRuns.length !== expectRuns) fail("c", `${oldName} lost ${realRuns.length} run(s) of lines, not the ${expectRuns} that --runs says`);

  if (failures.length === 0) {
    notes.push(`${moveIdx.length} lines moved out of ${oldName} in ${realRuns.length} run(s) into ${news.length} file(s); ${ins.length} line(s) added to the old file's import block; ${oldEdits.length} old-file edit(s) and ${newEdits.length} new-file addition(s) listed`);
    for (const r of report) notes.push("  " + r);
  }
  return { failures, notes };
}

/** The command line: argv is what follows "--moved". Prints and returns the exit code. */
export function runMoved(argv, { repo, here }) {
  const opts = { baseline: null, dedent: 0, dedentFiles: [], edits: null, oldAtBaseline: null, runs: null };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--baseline") opts.baseline = argv[++i];
    else if (a === "--dedent") opts.dedent = Number(argv[++i]);
    else if (a === "--dedent-file") opts.dedentFiles.push(argv[++i] || "");
    else if (a === "--runs") opts.runs = Number(argv[++i]);
    else if (a === "--edits") opts.edits = argv[++i];
    else if (a === "--old-at-baseline") opts.oldAtBaseline = argv[++i];
    else if (a.startsWith("--")) { console.error("check-move --moved: unknown option " + a); return 2; }
    else files.push(a);
  }
  const usage = () => { console.error("usage: check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--dedent-file <new file>=<n> ...] [--runs <n>] [--edits <json file>]"); return 2; };
  if (files.length < 2 || !Number.isInteger(opts.dedent) || opts.dedent < 0) return usage();
  if (opts.runs !== null && (!Number.isInteger(opts.runs) || opts.runs < 0)) return usage();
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
  const { failures, notes } = checkMoved({
    oldName: oldFile,
    oldBase: toLines(baseText),
    oldNow: toLines(fs.readFileSync(oldFile, "utf8")),
    news: newFiles.map((f) => ({ name: f, lines: toLines(fs.readFileSync(f, "utf8")) })),
    dedent: opts.dedent,
    dedentFiles,
    edits,
    expectRuns: opts.runs,
  });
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
