import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { PRINT_MAP_DPI, PRINT_MIN_MARGIN, PRINT_PAPER, fewerPagesOrientation, planPages, printExtra, type PrintPlan, type PrintPlanInput } from "../src/editor/print-map";

/**
 * The page planner of the true-scale print (issue #33). Everything is checked in whole dots (1/300 inch): the planner works in them, so "exactly" means exactly.
 * Seeds: fixed in CI, new on each local run; FC_SEED=<seed> replays one.
 */
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261222 : Math.floor(Math.random() * 2 ** 31);
const D = PRINT_MAP_DPI, dots = (v: number) => Math.round(v * D);

async function run<T>(name: string, arb: fc.Arbitrary<T>, predicate: (v: T) => void, numRuns = 300) {
  try { await fc.assert(fc.property(arb, (v) => { predicate(v); }), { seed: SEED, numRuns }); } catch (e) { throw new Error(name + ": " + (e as Error).message + "\nReplay: FC_SEED=" + SEED + " npx vitest run tests/print-map.test.ts"); }
}

const inputs = fc.record({
  width: fc.integer({ min: 1, max: 100 }), height: fc.integer({ min: 1, max: 100 }),
  extra: fc.constantFrom(0, 0.15, 1),
  paper: fc.constantFrom("letter" as const, "a4" as const), orientation: fc.constantFrom("portrait" as const, "landscape" as const),
  margin: fc.double({ min: PRINT_MIN_MARGIN, max: 1.5, noNaN: true }), overlap: fc.double({ min: 0, max: 1.5, noNaN: true }),
});
/** The page rectangles in dots. */
const rect = (p: PrintPlan["pages"][number]) => ({ x0: dots(p.map.x0), y0: dots(p.map.y0), x1: dots(p.map.x1), y1: dots(p.map.y1) });

describe("planPages: one page", () => {
  it("gives one centred page to a map that fits", () => {
    const plan = planPages({ width: 6, height: 8, extra: 0, paper: "letter", orientation: "portrait", margin: 0.4, overlap: 0.5 });
    expect(plan.pages).toHaveLength(1);
    const p = plan.pages[0];
    expect(p.label).toBe("A1");
    expect(p.map).toEqual({ x0: 0, y0: 0, x1: 6, y1: 8 });
    // 7.7 by 10.1 inches printable (the bottom margin is at least half an inch, for the footer): 1.7 spare across and 2.1 down, so the map is centred.
    expect(p.paper.x).toBeCloseTo(0.4 + 0.85, 9);
    expect(p.paper.y).toBeCloseTo(0.4 + 1.05, 9);
  });
  it("keeps a map on one page exactly when it fits the printable area", () => {
    const fits = planPages({ width: 7, height: 10, extra: 0, paper: "letter", orientation: "portrait", margin: 0.5, overlap: 0.5 });
    expect(fits.pages).toHaveLength(1);
    const over = planPages({ width: 8, height: 10, extra: 0, paper: "letter", orientation: "portrait", margin: 0.5, overlap: 0.5 });
    expect(over.pages).toHaveLength(2);
  });
});

describe("planPages: the grid of pages", () => {
  it("labels pages A1, A2, B1 in reading order", () => {
    const plan = planPages({ width: 14, height: 19, extra: 0, paper: "letter", orientation: "portrait", margin: 0.4, overlap: 0.5 });
    expect([plan.cols, plan.rows]).toEqual([2, 2]);
    expect(plan.pages.map((p) => p.label)).toEqual(["A1", "A2", "B1", "B2"]);
    expect(plan.pages.map((p) => p.index)).toEqual([0, 1, 2, 3]);
  });
  it("runs the row letters past Z", () => {
    const plan = planPages({ width: 1, height: 130, extra: 0, paper: "letter", orientation: "landscape", margin: 2, overlap: 0 });
    const labels = plan.pages.map((p) => p.label);
    expect(labels.length).toBeGreaterThan(26);
    expect(labels[25]).toBe("Z1");
    expect(labels[26]).toBe("AA1");
    expect(new Set(labels).size).toBe(labels.length);
  });
  it("adds the extra squares to the map area on every side", () => {
    const plan = planPages({ width: 10, height: 12, extra: 1, paper: "a4", orientation: "portrait", margin: 0.4, overlap: 0.5 });
    expect(plan.mapW).toBe(12);
    expect(plan.mapH).toBe(14);
  });
  it("brings out-of-range margin and overlap into range and reports what it used", () => {
    const plan = planPages({ width: 20, height: 20, extra: 0, paper: "letter", orientation: "portrait", margin: 0.1, overlap: 99 });
    expect(plan.margin).toBe(PRINT_MIN_MARGIN);
    expect(plan.overlap).toBeLessThanOrEqual(2);
    expect(plan.overlap).toBeLessThanOrEqual(plan.printW / 2 + 1e-9);
    const odd = planPages({ width: 20, height: 20, extra: 0, paper: "letter", orientation: "portrait", margin: NaN, overlap: NaN });
    expect(odd.margin).toBe(PRINT_MIN_MARGIN);
    expect(odd.overlap).toBe(0);
  });
  it("sizes the canvas to the paper at 300 dots per inch", () => {
    for (const paper of ["letter", "a4"] as const) {
      const portrait = planPages({ width: 3, height: 3, extra: 0, paper, orientation: "portrait", margin: 0.4, overlap: 0 });
      expect([portrait.canvasW, portrait.canvasH]).toEqual([PRINT_PAPER[paper].w, PRINT_PAPER[paper].h]);
      const landscape = planPages({ width: 3, height: 3, extra: 0, paper, orientation: "landscape", margin: 0.4, overlap: 0 });
      expect([landscape.canvasW, landscape.canvasH]).toEqual([PRINT_PAPER[paper].h, PRINT_PAPER[paper].w]);
    }
  });
});

describe("planPages: properties", () => {
  const covers = (plan: PrintPlan) => {
    const W = dots(plan.mapW), H = dots(plan.mapH), rects = plan.pages.map(rect);
    // Along each axis the page rectangles of one row (or column) must run from 0 to the end with no gap.
    const rowOf = (r: number) => plan.pages.filter((p) => p.row === r).map(rect).sort((a, b) => a.x0 - b.x0);
    const colOf = (c: number) => plan.pages.filter((p) => p.col === c).map(rect).sort((a, b) => a.y0 - b.y0);
    for (let r = 0; r < plan.rows; r++) { const xs = rowOf(r); expect(xs[0].x0).toBe(0); expect(xs[xs.length - 1].x1).toBe(W); for (let i = 1; i < xs.length; i++) expect(xs[i].x0).toBeLessThanOrEqual(xs[i - 1].x1); }
    for (let c = 0; c < plan.cols; c++) { const ys = colOf(c); expect(ys[0].y0).toBe(0); expect(ys[ys.length - 1].y1).toBe(H); for (let i = 1; i < ys.length; i++) expect(ys[i].y0).toBeLessThanOrEqual(ys[i - 1].y1); }
    expect(rects.length).toBe(plan.cols * plan.rows);
  };

  it("covers every point of the map area", async () => { await run("coverage", inputs, (i) => covers(planPages(i))); });

  it("covers every point, checked on sampled points of the map area", async () => {
    await run("sampled coverage", fc.tuple(inputs, fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true })), { minLength: 5, maxLength: 20 })), ([i, pts]) => {
      const plan = planPages(i), W = plan.mapW, H = plan.mapH;
      for (const [u, v] of [...pts, [0, 0], [1, 1], [0, 1], [1, 0]]) {
        const x = u * W, y = v * H;
        expect(plan.pages.some((p) => p.map.x0 - 1e-9 <= x && x <= p.map.x1 + 1e-9 && p.map.y0 - 1e-9 <= y && y <= p.map.y1 + 1e-9), `(${x}, ${y})`).toBe(true);
      }
    });
  });

  it("shares exactly the overlap between neighbours, and nothing between pages two apart", async () => {
    await run("overlap", inputs, (i) => {
      const plan = planPages(i), ov = dots(plan.overlap), at = (r: number, c: number) => rect(plan.pages[r * plan.cols + c]);
      for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) {
        const a = at(r, c);
        if (c + 1 < plan.cols) { const b = at(r, c + 1); expect(a.x1 - b.x0).toBe(ov); }
        if (r + 1 < plan.rows) { const b = at(r + 1, c); expect(a.y1 - b.y0).toBe(ov); }
        if (c + 2 < plan.cols) expect(at(r, c + 2).x0).toBeGreaterThanOrEqual(a.x1);
        if (r + 2 < plan.rows) expect(at(r + 2, c).y0).toBeGreaterThanOrEqual(a.y1);
      }
    });
  });

  it("makes every page except the last of a row or column a full printable sheet", async () => {
    await run("full sheets", inputs, (i) => {
      const plan = planPages(i), pw = dots(plan.printW), ph = dots(plan.printH);
      for (const p of plan.pages) {
        const r = rect(p);
        if (p.col < plan.cols - 1) expect(r.x1 - r.x0).toBe(pw);
        if (p.row < plan.rows - 1) expect(r.y1 - r.y0).toBe(ph);
        expect(r.x1 - r.x0).toBeLessThanOrEqual(pw);
        expect(r.y1 - r.y0).toBeLessThanOrEqual(ph);
      }
    });
  });

  it("never makes a needless page: one fewer column or row could not cover the map", async () => {
    await run("no needless page", inputs, (i) => {
      const plan = planPages(i), pw = dots(plan.printW), ph = dots(plan.printH), ov = dots(plan.overlap);
      // n sheets reach pw + (n - 1) * (pw - ov); with one fewer sheet the squares of the level must not be reached. The band around the level is no reason for a sheet.
      if (plan.cols > 1) expect(pw + (plan.cols - 2) * (pw - ov)).toBeLessThan(i.width * D);
      if (plan.rows > 1) expect(ph + (plan.rows - 2) * (ph - ov)).toBeLessThan(i.height * D);
      if (plan.cols === 1) expect(dots(plan.mapW)).toBeLessThanOrEqual(pw);
      if (plan.rows === 1) expect(dots(plan.mapH)).toBeLessThanOrEqual(ph);
      // And the last page of a row or column always shows something no earlier page shows.
      for (const p of plan.pages) {
        if (p.col > 0) { const prev = plan.pages[p.index - 1]; expect(dots(p.map.x1)).toBeGreaterThan(dots(prev.map.x1)); }
        if (p.row > 0) { const prev = plan.pages[p.index - plan.cols]; expect(dots(p.map.y1)).toBeGreaterThan(dots(prev.map.y1)); }
      }
    });
  });

  it("keeps every drawn rectangle inside the margins of the sheet", async () => {
    await run("inside margins", inputs, (i) => {
      const plan = planPages(i), m = dots(plan.margin), low = dots(plan.marginBottom);
      expect(plan.margin).toBeGreaterThanOrEqual(PRINT_MIN_MARGIN);
      for (const p of plan.pages) {
        const x = dots(p.paper.x), y = dots(p.paper.y), w = dots(p.map.x1 - p.map.x0), h = dots(p.map.y1 - p.map.y0);
        expect(x).toBeGreaterThanOrEqual(m); expect(y).toBeGreaterThanOrEqual(m);
        expect(x + w).toBeLessThanOrEqual(plan.canvasW - m); expect(y + h).toBeLessThanOrEqual(plan.canvasH - low);
      }
    });
  });

  it("puts a page's map and paper position on whole dots", async () => {
    await run("whole dots", inputs, (i) => {
      for (const p of planPages(i).pages) for (const v of [p.map.x0, p.map.y0, p.map.x1, p.map.y1, p.paper.x, p.paper.y]) expect(Math.abs(v * D - Math.round(v * D))).toBeLessThan(1e-6);
    });
  });

  it("covers levels from 1 by 1 to 100 by 100 on both papers and both orientations at the corners of every range", () => {
    for (const [width, height] of [[1, 1], [1, 100], [100, 1], [100, 100], [40, 40], [7, 10], [8, 11]]) for (const paper of ["letter", "a4"] as const) for (const orientation of ["portrait", "landscape"] as const)
      for (const margin of [PRINT_MIN_MARGIN, 1.5]) for (const overlap of [0, 1.5]) for (const extra of [0, 1]) covers(planPages({ width, height, extra, paper, orientation, margin, overlap }));
  });

  it("matches a hand count for a 40 by 40 level on Letter", () => {
    // 7.7 by 10.1 inches printable at a 0.4 margin and 0.5 overlap: columns 40 -> 1 + ceil(32.3 / 7.2) = 6, rows 40 -> 1 + ceil(29.9 / 9.6) = 5.
    const plan = planPages({ width: 40, height: 40, extra: 0, paper: "letter", orientation: "portrait", margin: 0.4, overlap: 0.5 });
    expect([plan.cols, plan.rows, plan.pages.length]).toEqual([6, 5, 30]);
  });
});

describe("planPages: the band around the level", () => {
  const best = (width: number, height: number, look: string, paper: "letter" | "a4", bare = false) => {
    const input = { width, height, extra: bare ? 0 : printExtra(look), paper, margin: 0.4, overlap: 0.5 };
    return planPages({ ...input, orientation: fewerPagesOrientation(input) });
  };
  it("does not cost a level that fits one sheet a second one", () => {
    // Letter upright prints 10.1 inches: 10 squares and 0.05 on each side. Letter prints 7.7 across and A4 7.47: 6 squares and what is left of Parchment's frame.
    for (const look of ["tactical", "painted", "print"]) for (const [w, h] of [[7, 10], [10, 7]]) expect(best(w, h, look, "letter").pages, `${look} ${w}x${h}`).toHaveLength(1);
    for (const paper of ["letter", "a4"] as const) expect(best(6, 8, "parchment", paper).pages, paper).toHaveLength(1);
    expect(best(10, 10, "print", "letter").pages).toHaveLength(2);
    const p = best(7, 10, "print", "letter");
    expect([p.extraX, p.extraY]).toEqual([0.15, 0.05]);
  });
  it("never adds a sheet to what the level alone needs, for every square level on both papers", () => {
    for (let n = 1; n <= 100; n++) for (const look of ["print", "parchment"]) for (const paper of ["letter", "a4"] as const) expect(best(n, n, look, paper).pages.length, `${n} ${look} ${paper}`).toBe(best(n, n, look, paper, true).pages.length);
  });
  it("shows every square whole, and squares no earlier sheet shows on the last sheet of each row and column", async () => {
    await run("squares", inputs, (i) => {
      const plan = planPages(i), ex = dots(plan.extraX), ey = dots(plan.extraY), row = plan.pages.filter((p) => p.row === 0).map(rect), col = plan.pages.filter((p) => p.col === 0).map(rect);
      const covered = (parts: { a: number; b: number }[], from: number, to: number) => { let at = from; for (const q of parts) if (q.a <= at && q.b > at) at = q.b; return at >= to; };
      for (let x = 0; x < i.width; x++) expect(covered(row.map((r) => ({ a: r.x0, b: r.x1 })), ex + x * D, ex + (x + 1) * D), `column ${x}`).toBe(true);
      for (let y = 0; y < i.height; y++) expect(covered(col.map((r) => ({ a: r.y0, b: r.y1 })), ey + y * D, ey + (y + 1) * D), `row ${y}`).toBe(true);
      if (row.length > 1) expect(row[row.length - 2].x1).toBeLessThan(ex + i.width * D);
      if (col.length > 1) expect(col[col.length - 2].y1).toBeLessThan(ey + i.height * D);
    });
  });
  it("keeps the whole band unless one more dot on each side would need another sheet", async () => {
    await run("band", inputs, (i) => {
      const plan = planPages(i), pw = dots(plan.printW), ph = dots(plan.printH), ov = dots(plan.overlap), asked = dots(i.extra);
      expect(dots(plan.mapW)).toBe(i.width * D + 2 * dots(plan.extraX)); expect(dots(plan.mapH)).toBe(i.height * D + 2 * dots(plan.extraY));
      for (const [got, len, n, print] of [[dots(plan.extraX), i.width, plan.cols, pw], [dots(plan.extraY), i.height, plan.rows, ph]]) {
        expect(got).toBeLessThanOrEqual(asked);
        if (got < asked) expect(len * D + 2 * (got + 1)).toBeGreaterThan(print + (n - 1) * (print - ov));
      }
    });
  });
});

describe("fewerPagesOrientation", () => {
  const base = (width: number, height: number): Omit<PrintPlanInput, "orientation"> => ({ width, height, extra: 0, paper: "letter", margin: 0.4, overlap: 0.5 });
  it("picks landscape for a wide map and portrait for a tall one", () => {
    expect(fewerPagesOrientation(base(10, 7))).toBe("landscape");
    expect(fewerPagesOrientation(base(7, 10))).toBe("portrait");
  });
  it("returns the orientation with the fewer pages, and leaves a tie to the map's shape", async () => {
    await run("fewer pages", inputs, (i) => {
      const { orientation: _unused, ...rest } = i; void _unused;
      const pick = fewerPagesOrientation(rest), other = pick === "portrait" ? "landscape" : "portrait";
      const a = planPages({ ...rest, orientation: pick }).pages.length, b = planPages({ ...rest, orientation: other }).pages.length;
      expect(a).toBeLessThanOrEqual(b);
      if (a === b) expect(pick).toBe(rest.width > rest.height ? "landscape" : "portrait");
    });
  });
});

describe("printExtra", () => {
  it("gives Parchment its whole frame square and the other looks a sliver for the outer wall", () => {
    expect(printExtra("parchment")).toBe(1);
    for (const id of ["tactical", "painted", "print"]) { expect(printExtra(id)).toBeGreaterThan(0.1); expect(printExtra(id)).toBeLessThan(0.5); }
  });
});
