import { Render2D } from "./render2d";
import type { Level } from "../core/types";
import type { RenderMap } from "./types";

/* ======================================================================
   TRUE-SCALE PRINT (issue #33): the engine. One grid square prints as one inch, and a map larger than a sheet is split over pages that tape together.
   Two parts. planPages and its helpers are pure: numbers in, numbers out, no drawing and no document, so a test can sweep them in Node.
   drawPrintPage draws ONE page at 300 dots per inch, so a 40 by 40 level never needs one canvas of 12,000 pixels a side.
   The planner works in whole dots (1/300 inch) inside, so two pages that share a strip agree to the dot; its results are in inches.
   ====================================================================== */

/** Dots per inch of every page, the same as PRINT_DPI in io.ts. */
export const PRINT_MAP_DPI = 300;
/** The paper in dots at 300 per inch: the same sheets as PAPERS in io.ts, so printPages sizes a page canvas to the paper. */
export const PRINT_PAPER: Record<PrintPaper, { w: number; h: number }> = { letter: { w: 2550, h: 3300 }, a4: { w: 2480, h: 3508 } };
/** The smallest margin, in inches: the standee sheet keeps the same distance from a printer's own unprintable edge. A smaller request is raised to this. */
export const PRINT_MIN_MARGIN = 0.3;
/** The largest margin and overlap the planner accepts, in inches. A larger request is lowered to these, and an overlap to at most half a sheet's printable width. */
export const PRINT_MAX_MARGIN = 2, PRINT_MAX_OVERLAP = 2;

export type PrintPaper = "letter" | "a4";
export type PrintOrientation = "portrait" | "landscape";

/** What the planner needs to know. width and height are the level's size in squares. */
export interface PrintPlanInput {
  width: number; height: number;
  /** Squares the look draws beyond the level's edge on each side: 1 for Parchment (its frame), a little for walls in the others. See printExtra. */
  extra: number;
  paper: PrintPaper; orientation: PrintOrientation;
  /** Inches. At least PRINT_MIN_MARGIN. */
  margin: number;
  /** Inches the pages share with their neighbours. */
  overlap: number;
}

/** A rectangle of the map area, in inches from its top left corner. The map area is the level plus extra squares on every side. */
export interface PrintRect { x0: number; y0: number; x1: number; y1: number }

export interface PrintPage {
  /** Reading order from 0: across a row, then the next row. */
  index: number;
  /** Row letter and column number: A1, A2, B1. Past Z the letters go AA, AB. */
  label: string;
  col: number; row: number;
  /** The part of the map area this page shows. */
  map: PrintRect;
  /** Where that part's top left corner sits on the paper, in inches from the paper's top left corner. */
  paper: { x: number; y: number };
}

export interface PrintPlan {
  pages: PrintPage[]; cols: number; rows: number;
  /** The paper as it lies, in inches. */
  paperW: number; paperH: number;
  /** The values used after clamping and snapping to whole dots, in inches. */
  margin: number; overlap: number; extra: number;
  /** The map area in inches: the level plus extra on each side. */
  mapW: number; mapH: number;
  /** The printable part of one sheet (the paper less both margins), in inches. */
  printW: number; printH: number;
  /** The canvas size of one page, in dots. */
  canvasW: number; canvasH: number;
}

const DPI = PRINT_MAP_DPI;
const dots = (inches: number) => Math.round(inches * DPI);
const inch = (d: number) => d / DPI;
const clampNum = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The columns or rows of one axis, in dots. total: the map area's length. printable: one sheet's length less both margins. overlap: the dots two neighbours share.
    A map that fits is one page, centred. Otherwise page k starts at k * (printable - overlap) and the last page shows what is left, which makes the fewest pages that cover it. */
function splitAxis(total: number, printable: number, overlap: number): { from: number; to: number; at: number }[] {
  if (total <= printable) return [{ from: 0, to: total, at: Math.floor((printable - total) / 2) }];
  const step = printable - overlap, n = 1 + Math.ceil((total - printable) / step), out = [];
  for (let k = 0; k < n; k++) out.push({ from: k * step, to: Math.min(total, k * step + printable), at: 0 });
  return out;
}

/** A row's letter: 0 is A, 25 is Z, 26 is AA. */
function rowLetters(row: number): string {
  let s = "";
  for (let n = row; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
}

/** Split a level over sheets. Nothing here draws. Every point of the map area is on at least one page; two neighbours share exactly the overlap; and the page count is the least that does it.
    Inputs outside their range are brought into it (margin 0.3 to 2 inches, overlap 0 to 2 inches and at most half the printable width or height); the plan reports the values it used. */
export function planPages(inp: PrintPlanInput): PrintPlan {
  const sheet = PRINT_PAPER[inp.paper] || PRINT_PAPER.letter, land = inp.orientation === "landscape";
  const pw = land ? sheet.h : sheet.w, ph = land ? sheet.w : sheet.h;
  const marginD = dots(clampNum(Number.isFinite(inp.margin) ? inp.margin : PRINT_MIN_MARGIN, PRINT_MIN_MARGIN, PRINT_MAX_MARGIN));
  const extraD = Math.max(0, dots(Number.isFinite(inp.extra) ? inp.extra : 0));
  const printW = pw - 2 * marginD, printH = ph - 2 * marginD;
  const overlapD = clampNum(dots(Number.isFinite(inp.overlap) ? inp.overlap : 0), 0, Math.min(dots(PRINT_MAX_OVERLAP), Math.floor(Math.min(printW, printH) / 2)));
  const mapW = Math.max(1, Math.floor(inp.width)) * DPI + 2 * extraD, mapH = Math.max(1, Math.floor(inp.height)) * DPI + 2 * extraD;
  const cols = splitAxis(mapW, printW, overlapD), rows = splitAxis(mapH, printH, overlapD), pages: PrintPage[] = [];
  rows.forEach((r, row) => cols.forEach((c, col) => {
    pages.push({
      index: row * cols.length + col, label: rowLetters(row) + (col + 1), col, row,
      map: { x0: inch(c.from), y0: inch(r.from), x1: inch(c.to), y1: inch(r.to) },
      paper: { x: inch(marginD + c.at), y: inch(marginD + r.at) },
    });
  }));
  return {
    pages, cols: cols.length, rows: rows.length, paperW: inch(pw), paperH: inch(ph), margin: inch(marginD), overlap: inch(overlapD), extra: inch(extraD),
    mapW: inch(mapW), mapH: inch(mapH), printW: inch(printW), printH: inch(printH), canvasW: pw, canvasH: ph,
  };
}

/** The orientation that needs fewer pages for this map and sheet. The planner never picks one by itself. A tie goes to the way the map is shaped: landscape when it is wider than tall. */
export function fewerPagesOrientation(inp: Omit<PrintPlanInput, "orientation">): PrintOrientation {
  const p = planPages({ ...inp, orientation: "portrait" }).pages.length, l = planPages({ ...inp, orientation: "landscape" }).pages.length;
  return l < p || (l === p && inp.width > inp.height) ? "landscape" : "portrait";
}

/** Squares a look draws beyond the level's edge: Parchment draws its frame and rough edge in the square around the level (the same margin renderToCanvas adds), and the other looks
    draw the outer wall's outer half and its halo, which are under a fifth of a square. */
export function printExtra(styleId: string): number { return styleId === "parchment" ? 1 : 0.15; }

/** What drawPrintPage needs beyond the plan. level is drawn as given: for a Player copy the caller passes playerView(level), so a hidden trap or secret door never reaches a page. */
export interface PrintPageOptions {
  map: RenderMap; level: Level; plan: PrintPlan; index: number;
  styleId: string; showGrid: boolean; showLight: boolean;
  /** Draw object labels (creature numbers and names on a Player copy that keeps creatures). */
  labels: boolean;
  /** True for a Player copy: the footer then carries no map or level name, whatever title says. */
  player?: boolean;
  /** The map's name, shown in the footer of a DM copy. */
  title?: string;
}

const MARK = "#8a8a8a", FOOT_PX = 26, TICK_GAP = 8, TICK_LEN = 30;

/** Draw one page: a canvas of the paper's size at 300 dots per inch. Only this page's rectangle of the map is drawn, by shifting the scene's origin and clipping, so memory is one sheet.
    Outside the map's rectangle there is paper, with only small grey marks: where the neighbouring pages line up, the page's label and number, and a one-inch ruler to check the printed size. */
export function drawPrintPage(o: PrintPageOptions): HTMLCanvasElement {
  const { plan } = o, page = plan.pages[o.index];
  if (!page) throw new Error("There is no page " + o.index + " in this plan.");
  const cv = document.createElement("canvas"); cv.width = plan.canvasW; cv.height = plan.canvasH;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, cv.width, cv.height);
  // The map's rectangle on the paper, and the scene's origin that puts the level's top left corner where the plan says (the extra squares come first).
  const cx = dots(page.paper.x), cy = dots(page.paper.y), cw = dots(page.map.x1 - page.map.x0), ch = dots(page.map.y1 - page.map.y0), extraD = dots(plan.extra);
  const scene = {
    map: o.map, level: o.level, pxPerCell: DPI, originX: cx + extraD - dots(page.map.x0), originY: cy + extraD - dots(page.map.y0),
    dpr: Math.max(1, DPI / 40), styleId: o.styleId, showGrid: o.showGrid, showLight: o.showLight, overlay: {}, bleed: plan.extra,
  };
  Render2D.drawTile(c, scene, { x: cx, y: cy, w: cw, h: ch }, o.labels);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.setLineDash([]);
  drawMarks(c, o, cx, cy, cw, ch);
  return cv;
}

/** The small grey marks, all outside the map's rectangle. */
function drawMarks(c: CanvasRenderingContext2D, o: PrintPageOptions, cx: number, cy: number, cw: number, ch: number) {
  const { plan } = o, page = plan.pages[o.index], W = plan.canvasW, H = plan.canvasH, marginD = dots(plan.margin), ovD = dots(plan.overlap);
  c.strokeStyle = MARK; c.fillStyle = MARK; c.lineWidth = 2; c.lineCap = "butt";
  // Ticks beside the map's edges: at its own corners, and where the neighbouring pages' edges lie on this page (the next page's left edge, the previous page's right edge).
  const xs = [cx, cx + cw], ys = [cy, cy + ch];
  if (page.col > 0) xs.push(cx + ovD);
  if (page.col < plan.cols - 1) xs.push(cx + cw - ovD);
  if (page.row > 0) ys.push(cy + ovD);
  if (page.row < plan.rows - 1) ys.push(cy + ch - ovD);
  c.beginPath();
  for (const x of xs) { c.moveTo(x, cy - TICK_GAP); c.lineTo(x, cy - TICK_GAP - TICK_LEN); c.moveTo(x, cy + ch + TICK_GAP); c.lineTo(x, cy + ch + TICK_GAP + TICK_LEN); }
  for (const y of ys) { c.moveTo(cx - TICK_GAP, y); c.lineTo(cx - TICK_GAP - TICK_LEN, y); c.moveTo(cx + cw + TICK_GAP, y); c.lineTo(cx + cw + TICK_GAP + TICK_LEN, y); }
  c.stroke();
  // The footer sits in the bottom margin, below any tick: on the left the page, on the right the size check.
  const base = H - marginD + 40 + FOOT_PX * 0.8, mid = base - FOOT_PX * 0.3;
  c.font = FOOT_PX + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; c.textBaseline = "alphabetic";
  const rulerX1 = W - marginD, rulerX0 = rulerX1 - DPI, note = "Print at 100% (actual size)";
  c.textAlign = "right"; c.fillText(note, rulerX0 - 16, base);
  c.beginPath(); c.moveTo(rulerX0, mid); c.lineTo(rulerX1, mid); c.moveTo(rulerX0, mid - 8); c.lineTo(rulerX0, mid + 8); c.moveTo(rulerX1, mid - 8); c.lineTo(rulerX1, mid + 8); c.stroke();
  let left = page.label + "  \u00b7  Page " + (page.index + 1) + " of " + plan.pages.length;
  if (!o.player && o.title) left += "  \u00b7  " + o.title;
  const room = rulerX0 - 16 - c.measureText(note).width - 40 - marginD;
  c.textAlign = "left";
  while (left.length > 1 && c.measureText(left).width > room) left = left.slice(0, -2) + "\u2026";
  c.fillText(left, marginD, base);
}
