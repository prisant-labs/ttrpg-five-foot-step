// Property tests of the moved-lines proof (scripts/lib/moved-lines.mjs, run as node scripts/check-move.mjs --moved). tests/proof-tool-move-moved.test.ts checks chosen
// examples through the command line; here fast-check generates the splits and the check is called directly, so thousands of cases run in a few seconds.
//
// (a) Every generated pure move passes. The baseline is a leading import block and a run of small statements built from a few lines that repeat ("}", "},", "{", "",
//     "  x", "x"), with some unique lines ("v3") among them, and optionally a block whose statements are indented by two spaces. One or two new files each receive
//     whole statements of the baseline, in order, so the files parse; a file may take the indented statements with a dedent of 2. The kept lines form the old file,
//     which imports each new file, and each new file may import names the old file imported.
// (b) Every single mutation of such a move fails. Each mutation is one that no pure move can explain:
//     - char: a character is put into a moved line, and no baseline line holds that character;
//     - swap: two unique moved lines of one new file trade places, so they are out of the order they had;
//     - drop: a non-blank moved line is left out of its new file, so a line is lost;
//     - dupOld: a moved non-blank line is copied into the old file as well;
//     - addOld and addNew: a statement line that is no import is added to the old file or to a new file;
//     - relocate: a unique moved line is moved past another unique line of its new file;
//     - keptOut: a unique kept line leaves the old file and goes into a new file on the wrong side of a unique moved line.
//     Each of drop, dupOld, addOld and addNew changes the count of non-blank lines that are not imports, which a pure move keeps; char makes a line no baseline line
//     matches; swap, relocate and keptOut break the order of two lines that occur once.
//
// The seed is fixed (FIXED_SEED), so a run in CI and a run on a laptop check the same cases. FC_SEED=<seed> npx vitest run tests/proof-tool-move-moved-props.test.ts
// tries another seed; a failure prints the seed and the shrunk case.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import os from "node:os";
import path from "node:path";
// @ts-expect-error TS7016: no declaration file for the .mjs script, by design.
import { checkMoved } from "../scripts/lib/moved-lines.mjs";

const FIXED_SEED = 20261221;
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : FIXED_SEED;
const RUNS = 2000;

// No file is written: the check works on text, and these names only fix the folder that relative imports resolve from.
const DIR = path.join(os.tmpdir(), "ffs-moved-props");
const OLD = path.join(DIR, "old.ts");
const NEWS = [path.join(DIR, "new0.ts"), path.join(DIR, "new1.ts")];

// The statements a baseline is built from. "U" becomes a unique line, v0, v1 and so on.
const SHAPES: string[][] = [
  ["{", "  x", "}"],
  ["f({", "  x", "},", "{", "},", ")"],
  [""],
  ["x"],
  ["{", "}"],
  ["[", "  x", "]"],
  ["U"],
  ["U"],
  ["{", "  U", "}"],
];
const IMPORTS = ['import { a } from "./a";', 'import type { T } from "./t";', 'import { b, c } from "./b";'];

interface Line { text: string; dest: number; unique: boolean }
interface Move { base: string[]; now: string[]; heads: string[][]; bodies: Line[][]; tails: string[][]; dedents: number[]; runs: number; files: number }

const unitArb = fc.record({ shape: fc.nat(SHAPES.length - 1), dest: fc.nat(5) });
const caseArb = fc.record({
  top: fc.array(unitArb, { minLength: 1, maxLength: 9 }),
  inner: fc.array(unitArb, { maxLength: 7 }),
  two: fc.boolean(),
  dedent: fc.array(fc.boolean(), { minLength: 2, maxLength: 2 }),
  dropImport: fc.boolean(),
  heads: fc.array(fc.nat(7), { minLength: 2, maxLength: 2 }),
});

/** A pure move from a generated case, or null when a new file would get no statement. */
interface Case { top: { shape: number; dest: number }[]; inner: { shape: number; dest: number }[]; two: boolean; dedent: boolean[]; dropImport: boolean; heads: number[] }
function build(c: Case): Move | null {
  const files = c.two ? 2 : 1;
  const dedents = [0, 1].map((j) => (j < files && c.inner.length && c.dedent[j] ? 2 : 0));
  let u = 0;
  // dest: 0-2 keep, 3 the first file, 4 and 5 the second (or the first when there is one).
  const destOf = (d: number, indented: boolean) => {
    const j = d < 3 ? -1 : d === 3 ? 0 : files - 1;
    return j >= 0 && dedents[j] === 2 && !indented ? -1 : j;
  };
  const units: { lines: Line[]; dest: number; blank: boolean; indented: boolean }[] = [];
  const unitOf = (x: { shape: number; dest: number }, indented: boolean) => {
    const lines = SHAPES[x.shape].map((t) => {
      const unique = t.includes("U");
      const text = unique ? t.replace("U", "v" + u++) : t;
      return { text: indented && text !== "" ? "  " + text : text, dest: -1, unique };
    });
    units.push({ lines, dest: destOf(x.dest, indented), blank: SHAPES[x.shape].every((t) => t === ""), indented });
  };
  c.top.forEach((x) => unitOf(x, false));
  const innerStart = units.length;
  c.inner.forEach((x) => unitOf(x, true));
  // Each new file gets at least one statement that is not blank.
  for (let j = 0; j < files; j++) {
    if (units.some((x) => x.dest === j && !x.blank)) continue;
    const pick = units.find((x) => x.dest === -1 && !x.blank && (dedents[j] === 0 || x.indented));
    if (!pick) return null;
    pick.dest = j;
  }
  units.forEach((x) => x.lines.forEach((l) => (l.dest = x.dest)));
  const all: Line[] = [];
  units.forEach((x, n) => {
    if (n === innerStart && c.inner.length) all.push({ text: "{", dest: -1, unique: false });
    all.push(...x.lines);
  });
  if (c.inner.length) all.push({ text: "}", dest: -1, unique: false });
  const base = [...IMPORTS, "", ...all.map((l) => l.text)];
  const keptImports = c.dropImport ? IMPORTS.slice(0, 2) : IMPORTS;
  const added = Array.from({ length: files }, (_, j) => `import { n${j} } from "./new${j}";`);
  const now = [...keptImports, ...added, "", ...all.filter((l) => l.dest === -1).map((l) => l.text)];
  const heads: string[][] = [], tails: string[][] = [], bodies: Line[][] = [];
  for (let j = 0; j < files; j++) {
    const bits = c.heads[j];
    const head: string[] = [];
    if (bits & 1) head.push(IMPORTS[0]);
    if (bits & 2) head.push(IMPORTS[1]);
    if (bits & 4 && files === 2 && j === 0) head.push('import { n1 } from "./new1";');
    heads.push(head.length ? [...head, ""] : []);
    tails.push(bits & 1 ? ["", "export { a };"] : []);
    bodies.push(all.filter((l) => l.dest === j).map((l) => ({ ...l, text: l.text.replace(new RegExp("^ {0," + dedents[j] + "}"), "") })));
  }
  let runs = 0;
  all.forEach((l, i) => { if (l.dest >= 0 && (i === 0 || all[i - 1].dest < 0)) runs++; });
  return { base, now, heads, bodies, tails, dedents, runs, files };
}

function check(m: Move) {
  const news = m.bodies.map((b, j) => ({ name: NEWS[j], lines: [...m.heads[j], ...b.map((l) => l.text), ...m.tails[j]] }));
  const dedentFiles: Record<string, number> = {};
  news.forEach((f, j) => (dedentFiles[f.name] = m.dedents[j]));
  return checkMoved({ oldName: OLD, oldBase: m.base, oldNow: m.now, news, dedentFiles }) as { failures: string[]; runs: number | null; method: string | null };
}

const moveArb = caseArb.map(build).filter((m): m is Move => m !== null);

const KINDS = ["char", "swap", "drop", "dupOld", "addOld", "addNew", "relocate", "keptOut"] as const;
type Kind = (typeof KINDS)[number];
const isBlank = (t: string) => t.trim() === "";

/** The mutations that apply to a move, each as a function of a few numbers that pick lines and places. */
function mutations(m: Move): Partial<Record<Kind, (r: number[]) => Move>> {
  const copy = (): Move => ({ ...m, now: m.now.slice(), bodies: m.bodies.map((b) => b.map((l) => ({ ...l }))) });
  const nonBlank: [number, number][] = [];
  m.bodies.forEach((b, j) => b.forEach((l, q) => { if (!isBlank(l.text)) nonBlank.push([j, q]); }));
  const uniques = m.bodies.map((b) => b.map((l, q) => (l.unique ? q : -1)).filter((q) => q >= 0));
  const withTwo = uniques.map((u, j) => (u.length >= 2 ? j : -1)).filter((j) => j >= 0);
  const withOne = uniques.map((u, j) => (u.length >= 1 ? j : -1)).filter((j) => j >= 0);
  const firstKept = m.now.findIndex((t) => !t.startsWith("import") && t !== "");
  const keptUnique = m.now.map((t, k) => (k >= firstKept && /^ *v\d+$/.test(t) ? k : -1)).filter((k) => k >= 0);
  const out: Partial<Record<Kind, (r: number[]) => Move>> = {};
  if (nonBlank.length) {
    out.char = (r) => {
      const x = copy();
      const [j, q] = nonBlank[r[0] % nonBlank.length];
      const t = x.bodies[j][q].text;
      const at = r[1] % (t.length + 1);
      x.bodies[j][q].text = t.slice(0, at) + "Q" + t.slice(at);
      return x;
    };
    out.drop = (r) => {
      const x = copy();
      const [j, q] = nonBlank[r[0] % nonBlank.length];
      x.bodies[j].splice(q, 1);
      return x;
    };
    out.dupOld = (r) => {
      const x = copy();
      const [j, q] = nonBlank[r[0] % nonBlank.length];
      const source = m.base.find((t) => t.replace(new RegExp("^ {0," + m.dedents[j] + "}"), "") === m.bodies[j][q].text)!;
      x.now.splice(r[1] % (x.now.length + 1), 0, source);
      return x;
    };
  }
  out.addOld = (r) => {
    const x = copy();
    x.now.splice(r[0] % (x.now.length + 1), 0, "evil();");
    return x;
  };
  out.addNew = (r) => {
    const x = copy();
    const j = r[0] % m.files;
    x.bodies[j].splice(r[1] % (x.bodies[j].length + 1), 0, { text: "evil();", dest: j, unique: false });
    return x;
  };
  if (withTwo.length) {
    const pair = (r: number[]) => {
      const j = withTwo[r[0] % withTwo.length];
      const u = uniques[j];
      const a = r[1] % u.length;
      let b = r[2] % (u.length - 1);
      if (b >= a) b++;
      return { j, lo: u[Math.min(a, b)], hi: u[Math.max(a, b)] };
    };
    out.swap = (r) => {
      const x = copy();
      const { j, lo, hi } = pair(r);
      [x.bodies[j][lo], x.bodies[j][hi]] = [x.bodies[j][hi], x.bodies[j][lo]];
      return x;
    };
    out.relocate = (r) => {
      // The earlier of the two unique lines goes right after the later one (or the later right before the earlier).
      const x = copy();
      const { j, lo, hi } = pair(r);
      if (r[3] % 2) { const [l] = x.bodies[j].splice(lo, 1); x.bodies[j].splice(hi, 0, l); }
      else { const [l] = x.bodies[j].splice(hi, 1); x.bodies[j].splice(lo, 0, l); }
      return x;
    };
  }
  if (keptUnique.length && withOne.length) {
    out.keptOut = (r) => {
      // A unique kept line goes into a new file on the wrong side of a unique moved line: after it when it came before it in the baseline, else before it.
      const x = copy();
      const k = keptUnique[r[0] % keptUnique.length];
      const j = withOne[r[1] % withOne.length];
      const q = uniques[j][r[2] % uniques[j].length];
      const kept = m.now[k];
      const keptAt = m.base.indexOf(kept);
      const movedAt = m.base.findIndex((t) => t.replace(new RegExp("^ {0," + m.dedents[j] + "}"), "") === m.bodies[j][q].text);
      x.now.splice(k, 1);
      const text = kept.replace(new RegExp("^ {0," + m.dedents[j] + "}"), "");
      x.bodies[j].splice(keptAt < movedAt ? q + 1 : q, 0, { text, dest: j, unique: true });
      return x;
    };
  }
  return out;
}

describe("check:move --moved, property tests", { timeout: 60_000 }, () => {
  it(`passes every generated pure move (${RUNS} cases, seed ${SEED})`, async () => {
    let two = 0, dedented = 0;
    await fc.assert(fc.property(moveArb, (m) => {
      const r = check(m);
      expect(r.failures).toEqual([]);
      expect(r.method).toBe("exact search");
      expect(r.runs).toBeGreaterThanOrEqual(1);
      expect(r.runs).toBeLessThanOrEqual(m.runs);
      if (m.files === 2) two++;
      if (m.dedents.some((d) => d > 0)) dedented++;
    }), { seed: SEED, numRuns: RUNS });
    // The generator reaches the shapes it is meant to: two new files, and a dedent.
    expect(two).toBeGreaterThan(RUNS / 5);
    expect(dedented).toBeGreaterThan(RUNS / 10);
  });

  it(`fails every single mutation of a generated pure move (${RUNS} cases, seed ${SEED})`, async () => {
    const seen: Record<string, number> = {};
    await fc.assert(fc.property(moveArb, fc.nat(), fc.array(fc.nat(), { minLength: 4, maxLength: 4 }), (m, pick, r) => {
      const all = mutations(m);
      const kinds = KINDS.filter((k) => all[k]);
      const kind = kinds[pick % kinds.length];
      const x = all[kind]!(r);
      const res = check(x);
      seen[kind] = (seen[kind] || 0) + 1;
      expect(res.failures.length, `${kind} should fail`).toBeGreaterThan(0);
    }), { seed: SEED, numRuns: RUNS });
    // Every kind of mutation ran often enough to mean something.
    for (const k of KINDS) expect(seen[k] ?? 0, k).toBeGreaterThan(25);
  });
});
