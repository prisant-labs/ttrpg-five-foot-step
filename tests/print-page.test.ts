import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCell, makeLevel } from "../src/core";
import { drawPrintPage, planPages, type PrintPageOptions, type PrintPlan, type PrintPlanInput } from "../src/editor/print-map";
import { Render2D } from "../src/editor/render2d";

/**
 * What drawPrintPage puts on a sheet (issue #33), read from a canvas that writes down its calls. No picture is made here: e2e/editor-print.cjs checks the pixels of real pages.
 * Every number is in dots, 300 to the inch.
 */
interface Line { x0: number; y0: number; x1: number; y1: number }
interface Text { text: string; x: number; y: number; align: string }
const EDGE = 90; // 0.3 inch: many printers cannot reach further out
/** How far a letter of the footer's 26-dot type reaches above and below its baseline (a capital, and the tail of a g). */
const UP = 19, DOWN = 7, WIDE = 13;

let made: { width: number; height: number; lines: Line[]; texts: Text[]; fills: number[][] }[] = [];
function recorder() {
  const lines: Line[] = [], texts: Text[] = [], fills: number[][] = [];
  let open: Line[] = [], at = [0, 0];
  const ctx = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", font: "", textAlign: "left", textBaseline: "", globalAlpha: 1, globalCompositeOperation: "",
    save() {}, restore() {}, clip() {}, rect() {}, setTransform() {}, setLineDash() {},
    fillRect: (...a: number[]) => { fills.push(a); },
    beginPath() { open = []; }, moveTo(x: number, y: number) { at = [x, y]; }, lineTo(x: number, y: number) { open.push({ x0: at[0], y0: at[1], x1: x, y1: y }); at = [x, y]; },
    stroke() { lines.push(...open); },
    measureText: (t: string) => ({ width: t.length * WIDE }),
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y, align: ctx.textAlign }); },
  };
  const cv = { width: 0, height: 0, lines, texts, fills, getContext: () => ctx };
  made.push(cv);
  return cv;
}

const level = makeLevel({ name: "The Ambush", width: 18, height: 22 });
for (let y = 0; y < 22; y++) for (let x = 0; x < 18; x++) level.cells[y][x] = makeCell("stone");
const nine: PrintPlanInput = { width: 18, height: 22, extra: 0.15, paper: "letter", orientation: "portrait", margin: 0.4, overlap: 0.5 };
const page = (plan: PrintPlan, index: number, more: Partial<PrintPageOptions> = {}) => {
  made = [];
  drawPrintPage({ map: { settingId: "dungeon", gridFeetPerCell: 5, levels: [level] }, level, plan, index, styleId: "print", showGrid: true, showLight: true, labels: true, ...more });
  return made[0];
};
const tile = vi.spyOn(Render2D, "drawTile");
beforeEach(() => { tile.mockReset(); tile.mockImplementation(() => {}); vi.stubGlobal("document", { createElement: recorder }); });
afterEach(() => { vi.unstubAllGlobals(); });
const upright = (l: Line) => l.x0 === l.x1, ruler = (cv: { lines: Line[] }) => cv.lines.filter((l) => !upright(l) && l.x1 - l.x0 > 100);

describe("drawPrintPage", () => {
  it("makes one white canvas of the whole sheet", () => {
    for (const orientation of ["portrait", "landscape"] as const) {
      const cv = page(planPages({ ...nine, orientation }), 0);
      expect([cv.width, cv.height]).toEqual(orientation === "portrait" ? [2550, 3300] : [3300, 2550]);
      expect(cv.fills[0]).toEqual([0, 0, cv.width, cv.height]);
      expect(made).toHaveLength(1);
    }
  });

  it("draws the level at 300 dots a square, moved so that each sheet shows its own part", () => {
    const plan = planPages(nine);
    expect([plan.cols, plan.rows]).toEqual([3, 3]);
    for (const p of plan.pages) {
      tile.mockClear(); page(plan, p.index);
      const [, scene, clip, labels] = tile.mock.calls[0];
      expect(scene.pxPerCell).toBe(300);
      expect(labels).toBe(true);
      expect(clip).toEqual({ x: 120, y: 120, w: Math.min(2310, 5490 - p.col * 2160), h: Math.min(3030, 6690 - p.row * 2880) });
      // The sheet starts 7.2 squares further right for each column and 9.6 further down for each row, less the 0.15 band.
      expect([scene.originX, scene.originY]).toEqual([120 + 45 - p.col * 2160, 120 + 45 - p.row * 2880]);
    }
  });

  it("keeps every mark out of the outer 0.3 inch and off the map, whatever the paper, margin and overlap", () => {
    for (const paper of ["letter", "a4"] as const) for (const orientation of ["portrait", "landscape"] as const) for (const margin of [0, 0.4, 0.45, 0.6, 2]) for (const overlap of [0, 0.5, 2]) {
      const plan = planPages({ ...nine, paper, orientation, margin, overlap });
      for (const index of [0, Math.floor(plan.pages.length / 2), plan.pages.length - 1]) {
        const cv = page(plan, index, { title: "Hidden Vault \u00b7 The Ambush" }), clip = tile.mock.calls[tile.mock.calls.length - 1][2], name = JSON.stringify({ paper, orientation, margin, overlap, index });
        expect(cv.lines.length, name).toBeGreaterThanOrEqual(8);
        const lowest = Math.max(...cv.lines.filter(upright).filter((l) => l.y0 >= clip.y + clip.h && l.y1 - l.y0 > 16).map((l) => l.y1));
        for (const l of cv.lines) {
          const [x0, x1, y0, y1] = [Math.min(l.x0, l.x1), Math.max(l.x0, l.x1), Math.min(l.y0, l.y1), Math.max(l.y0, l.y1)];
          expect(x0 >= EDGE && y0 >= EDGE && x1 <= cv.width - EDGE && y1 <= cv.height - EDGE, name + JSON.stringify(l)).toBe(true);
          expect(x1 <= clip.x || x0 >= clip.x + clip.w || y1 <= clip.y || y0 >= clip.y + clip.h, name + " on the map " + JSON.stringify(l)).toBe(true);
        }
        for (const t of cv.texts) {
          expect(t.y + DOWN, name + t.text).toBeLessThanOrEqual(cv.height - EDGE);
          expect(t.y - UP, name + t.text).toBeGreaterThan(lowest);
          const w = t.text.length * WIDE, x0 = t.align === "right" ? t.x - w : t.x;
          expect(x0 >= EDGE && x0 + w <= cv.width - EDGE, name + t.text).toBe(true);
        }
      }
    }
  });

  it("ticks the map's corners and the neighbours' edges on all four sides of a middle sheet", () => {
    const cv = page(planPages(nine), 4), ticks = cv.lines.filter((l) => l !== ruler(cv)[0]);
    const across = ticks.filter((l) => upright(l) && l.y0 < 120).map((l) => l.x0), below = ticks.filter((l) => upright(l) && l.y0 > 3150 && Math.abs(l.y1 - l.y0) > 16).map((l) => l.x0);
    const leftSide = ticks.filter((l) => !upright(l) && l.x0 < 120).map((l) => l.y0), rightSide = ticks.filter((l) => !upright(l) && l.x0 > 2430).map((l) => l.y0);
    const order = (v: number[]) => [...v].sort((a, b) => a - b);
    for (const got of [across, below]) expect(order(got)).toEqual([120, 270, 2280, 2430]);
    for (const got of [leftSide, rightSide]) expect(order(got)).toEqual([120, 270, 3000, 3150]);
  });

  it("draws a ruler of exactly one inch and says to print at 100%", () => {
    const cv = page(planPages(nine), 4), found = ruler(cv);
    expect(found).toHaveLength(1);
    expect(found[0].x1 - found[0].x0).toBe(300);
    expect(cv.texts.map((t) => t.text)).toContain("Print at 100% (actual size)");
  });

  it("names the sheet, and the map only on a DM copy", () => {
    const words = (more: Partial<PrintPageOptions>) => page(planPages(nine), 4, { title: "Hidden Vault", ...more }).texts.map((t) => t.text).join(" | ");
    expect(words({})).toContain("B2  \u00b7  Page 5 of 9  \u00b7  Hidden Vault");
    expect(words({ player: true })).toContain("B2  \u00b7  Page 5 of 9");
    expect(words({ player: true })).not.toContain("Vault");
  });

  it("counts only the sheets that print when some are left out", () => {
    const words = page(planPages(nine), 4, { sheet: { number: 3, of: 6 } }).texts.map((t) => t.text).join(" | ");
    expect(words).toContain("B2  \u00b7  Page 3 of 6");
  });
});
