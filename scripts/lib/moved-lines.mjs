// The moved-lines proof of scripts/check-move.mjs (node scripts/check-move.mjs --moved ...). Check only: nothing here fixes or rewrites a file.
//
//   node scripts/check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--edits <json file>]
//
// What it proves: the new files hold lines that the old file lost, and nothing else. Each failure names the rule that failed.
//   rule a  Each new file has a body. The body is every line except a leading block of import statements (blank lines among them) and the trailing export statements.
//   rule b  With --dedent n, each moved line is its source line with exactly n leading spaces removed. A non-blank source line with fewer than n leading spaces fails,
//           and so does a moved block that holds a template literal spanning lines, because removing spaces would change the string. Without --dedent lines match byte for byte.
//   rule c  A real line diff (Myers) of the old file at the baseline against the old file now: the deleted lines, in order, are exactly the moved lines of all the new files,
//           each new file's lines in their own order (the lines of two new files may alternate). Left behind, dropped, duplicated, edited and reordered lines all fail here.
//   rule d  The only lines added to the old file are import statements in its leading import block, plus the edits listed in the --edits file. Lines added to a new file
//           outside its import and export blocks must be listed there too.
//
// The --edits file is a JSON array. An entry for the old file is { "line": <line number at the baseline>, "now": <exact text>, "becomes": [<exact new lines>], "why": <reason> }.
// An entry for a new file is { "file": <path as given>, "added": [<exact lines>], "why": <reason>, "at": <optional line number in that new file of the first added line> }.
// Without "at" the first run of those lines in the body is taken as the added lines.
// For tests: --old-at-baseline <file> reads the old file's baseline text from <file> instead of from git.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const isImportStart = (line) => /^import[\s{*"']/.test(line);
const isExportStart = (line) => /^export\s/.test(line);
const endsStatement = (line) => /;\s*$/.test(line);

/** Text to lines. One final newline does not make an extra empty line. */
export function toLines(text) {
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** The leading import block (a header comment ahead of it only when skipComments is set): end is the index after the block (blank lines after the last import included); mask marks the lines that belong to an import statement. */
export function leadingImportBlock(lines, skipComments = false) {
  const mask = new Array(lines.length).fill(false);
  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim() === "") { i++; continue; }
    if (skipComments && /^\s*(\/\/|\/\*)/.test(lines[i])) { // a comment ahead of or among the imports (the old file's header); a new file gets no such allowance
      while (i < lines.length && /^\s*\/\*/.test(lines[i]) && !/\*\/\s*$/.test(lines[i])) { i++; while (i < lines.length && !/\*\/\s*$/.test(lines[i])) i++; }
      i++;
      continue;
    }
    if (!isImportStart(lines[i])) break;
    const start = i;
    while (i < lines.length && !endsStatement(lines[i])) i++;
    if (i >= lines.length) return { end: start, mask };
    for (let j = start; j <= i; j++) mask[j] = true;
    i++;
  }
  return { end: i, mask };
}

/** The body of a new file as a range [bodyStart, bodyEnd) of line indices. Blank lines next to the import and export blocks belong to those blocks. */
export function bodyRange(lines) {
  const bodyStart = leadingImportBlock(lines).end;
  let bodyEnd = lines.length;
  for (;;) {
    let e = bodyEnd;
    while (e > bodyStart && lines[e - 1].trim() === "") e--;
    bodyEnd = e;
    if (e <= bodyStart || !endsStatement(lines[e - 1])) break;
    let s = e - 1;
    while (s > bodyStart && !isExportStart(lines[s]) && !endsStatement(lines[s - 1])) s--;
    if (!isExportStart(lines[s])) break;
    bodyEnd = s;
  }
  return { bodyStart, bodyEnd };
}

/** True when a template literal in the text spans lines (a small scanner: strings, comments and ${} nesting are understood; regex literals are not). */
export function hasMultilineTemplate(text) {
  const stack = [];
  let i = 0;
  let inTemplate = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inTemplate) {
      if (c === "\\") { i += 2; continue; }
      if (c === "\n") return true;
      if (c === "`") { inTemplate = false; i++; continue; }
      if (c === "$" && n === "{") { stack.push(0); inTemplate = false; i += 2; continue; }
      i++;
      continue;
    }
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 2; continue; }
    if (c === "'" || c === '"') {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== "\n") i += text[i] === "\\" ? 2 : 1;
      i++;
      continue;
    }
    if (c === "`") { inTemplate = true; i++; continue; }
    if (c === "{" && stack.length) stack[stack.length - 1]++;
    else if (c === "}" && stack.length) { if (stack[stack.length - 1] === 0) { stack.pop(); inTemplate = true; } else stack[stack.length - 1]--; }
    i++;
  }
  return false;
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

const show = (s) => (s === undefined ? "(end of text)" : JSON.stringify(s.length > 110 ? s.slice(0, 110) + "..." : s));

/**
 * The whole proof, on text. oldBase and oldNow are the old file's lines at the baseline and now; news is [{ name, lines }].
 * Returns { failures, notes }; the proof passed when failures is empty.
 */
export function checkMoved({ oldName, oldBase, oldNow, news, dedent = 0, edits = [] }) {
  const failures = [];
  const notes = [];
  const fail = (rule, msg) => failures.push(`rule ${rule}: ${msg}`);

  // ---- the edits file
  const oldEdits = [], newEdits = [];
  edits.forEach((e, i) => {
    const n = i + 1;
    if (!e || typeof e !== "object" || typeof e.why !== "string" || !e.why.trim()) { fail("d", `edit entry ${n} has no "why"`); return; }
    if (typeof e.file === "string") {
      if (!Array.isArray(e.added) || !news.some((f) => f.name === e.file)) { fail("d", `edit entry ${n} names ${JSON.stringify(e.file)}, which is not one of the new files, or has no "added" array`); return; }
      newEdits.push({ ...e, n });
    } else {
      if (!Number.isInteger(e.line) || typeof e.now !== "string" || !Array.isArray(e.becomes)) { fail("d", `edit entry ${n} needs "line", "now" and "becomes" (or "file" and "added")`); return; }
      oldEdits.push({ ...e, n });
    }
  });

  // ---- the old file at the baseline, with the listed edits applied to it
  const base = oldBase.slice();
  for (const e of [...oldEdits].sort((x, y) => y.line - x.line)) {
    if (base[e.line - 1] !== e.now) { fail("d", `edit entry ${e.n}: line ${e.line} of ${oldName} at the baseline is ${show(base[e.line - 1])}, not ${show(e.now)}`); continue; }
    base.splice(e.line - 1, 1, ...e.becomes);
  }

  // ---- rule a, and the body of each new file (less the lines its edits say were added)
  const bodies = [];
  for (const f of news) {
    const { bodyStart, bodyEnd } = bodyRange(f.lines);
    let body = f.lines.slice(bodyStart, bodyEnd);
    if (body.length === 0) fail("a", `${f.name} has no body after its import block and export lines`);
    for (const e of newEdits.filter((x) => x.file === f.name)) {
      const run = e.added;
      let at = -1;
      if (Number.isInteger(e.at)) {
        const s = e.at - 1 - bodyStart;
        if (s >= 0 && s + run.length <= body.length && run.every((l, i) => body[s + i] === l)) at = s;
      } else for (let s = 0; s + run.length <= body.length; s++) if (run.every((l, i) => body[s + i] === l)) { at = s; break; }
      if (at < 0 || run.length === 0) { fail("d", `edit entry ${e.n}: the lines it says were added to ${f.name} are not in its body${Number.isInteger(e.at) ? ` at line ${e.at}` : ""}`); continue; }
      body = body.slice(0, at).concat(body.slice(at + run.length));
    }
    bodies.push({ name: f.name, lines: body, firstLine: bodyStart + 1 });
  }

  // ---- rule d: what the old file gained
  const { del, ins } = diffLines(base, oldNow);
  const imp = leadingImportBlock(oldNow, true); // the old file may have a header comment ahead of its imports
  const stray = ins.filter((i) => !(i < imp.end && imp.mask[i]));
  for (const i of stray) fail("d", `${oldName} gained line ${i + 1}, ${show(oldNow[i])}, which is not an import statement in its leading import block and is not listed in the edits file`);

  // ---- rule b: dedent
  const deleted = del.map((i) => base[i]);
  const moved = [];
  deleted.forEach((line, k) => {
    if (dedent === 0) { moved.push(line); return; }
    if (line.trim() !== "" && !line.startsWith(" ".repeat(dedent))) fail("b", `${oldName} line ${del[k] + 1} (at the baseline) is ${show(line)}, which has fewer than ${dedent} leading spaces to remove`);
    moved.push(line.replace(new RegExp("^ {0," + dedent + "}"), ""));
  });
  if (dedent > 0) for (const b of bodies) if (hasMultilineTemplate(b.lines.join("\n"))) fail("b", `${b.name} holds a template literal that spans lines, and removing ${dedent} leading spaces from its lines would change the string`);

  // ---- rule c: the deleted lines are the moved lines, in order, each file's lines in its own order
  const total = bodies.reduce((s, b) => s + b.lines.length, 0);
  let states = new Map([[bodies.map(() => 0).join(","), bodies.map(() => 0)]]);
  let broken = false;
  for (let p = 0; p < moved.length && !broken; p++) {
    const next = new Map();
    for (const st of states.values()) {
      bodies.forEach((b, j) => {
        if (st[j] < b.lines.length && b.lines[st[j]] === moved[p]) {
          const ns = st.slice();
          ns[j]++;
          next.set(ns.join(","), ns);
        }
      });
    }
    if (next.size === 0) {
      const st = states.values().next().value;
      const heads = bodies.map((b, j) => `${b.name} body line ${st[j] + 1}: ${show(b.lines[st[j]])}`).join("; ");
      // The same text further on in a new file: either the lines before it were left behind in the old file, or the order changed.
      let skipped = null;
      bodies.forEach((bd, j) => { const k = bd.lines.slice(st[j] + 1).indexOf(moved[p]); if (k >= 0 && !skipped) skipped = bd.lines.slice(st[j], st[j] + 1 + k); });
      let why = "no new file holds it at this point (the line was edited or dropped)";
      if (skipped) why = skipped.every((l) => oldNow.includes(l)) ? "the moved line(s) before it in the new file were not deleted from the old file (left behind in the old file)" : "a moved line is out of order (the same text comes later in a new file)";
      fail("c", `${oldName} lost line ${del[p] + 1} (at the baseline), ${show(deleted[p])}, but ${why}. Next unmatched moved lines: ${heads}`);
      broken = true;
    }
    states = next;
  }
  if (!broken && moved.length !== total) {
    if (moved.length < total) {
      const st = states.values().next().value;
      const j = bodies.findIndex((b, k) => st[k] < b.lines.length);
      fail("c", `${total - moved.length} moved line(s) were not deleted from ${oldName}; the first is ${bodies[j].name} body line ${st[j] + 1}, ${show(bodies[j].lines[st[j]])} (left behind in the old file, or duplicated in a new file)`);
    } else fail("c", `${oldName} lost ${moved.length - total} more line(s) than the new files hold (a dropped line)`);
  }

  if (failures.length === 0) notes.push(`${deleted.length} lines moved out of ${oldName} into ${news.length} file(s); ${ins.length} import line(s) added to the old file; ${oldEdits.length} old-file edit(s) and ${newEdits.length} new-file addition(s) listed`);
  return { failures, notes };
}

/** The command line: argv is what follows "--moved". Prints and returns the exit code. */
export function runMoved(argv, { repo, here }) {
  const opts = { baseline: null, dedent: 0, edits: null, oldAtBaseline: null };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--baseline") opts.baseline = argv[++i];
    else if (a === "--dedent") opts.dedent = Number(argv[++i]);
    else if (a === "--edits") opts.edits = argv[++i];
    else if (a === "--old-at-baseline") opts.oldAtBaseline = argv[++i];
    else if (a.startsWith("--")) { console.error("check-move --moved: unknown option " + a); return 2; }
    else files.push(a);
  }
  if (files.length < 2 || !Number.isInteger(opts.dedent) || opts.dedent < 0) {
    console.error("usage: check-move.mjs --moved <old file> <new file> [<new file> ...] [--baseline <ref>] [--dedent <n>] [--edits <json file>]");
    return 2;
  }
  const [oldFile, ...newFiles] = files;
  const die = (msg) => { console.log("check:move --moved FAILED: " + msg); return 2; };
  for (const f of files) if (!fs.existsSync(f)) return die(`${f} does not exist`);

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
    edits,
  });
  if (failures.length) {
    console.log(`check:move --moved FAILED (${oldFile} at ${refLabel}):`);
    for (const f of failures) console.log("  " + f);
    return 1;
  }
  for (const n of notes) console.log(n);
  console.log(`check:move --moved passed: the lines ${oldFile} lost at ${refLabel} are the lines of ${newFiles.join(", ")}, unchanged${opts.dedent ? ` but for ${opts.dedent} leading spaces` : ""}`);
  return 0;
}
