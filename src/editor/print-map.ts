import { effSize } from "../core/model";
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
const PRINT_MAP_DPI = 300;
/** The paper in dots at 300 per inch: the same sheets as PAPERS in io.ts, so printPages sizes a page canvas to the paper. */
const PRINT_PAPER: Record<PrintPaper, { w: number; h: number }> = { letter: { w: 2550, h: 3300 }, a4: { w: 2480, h: 3508 } };
/** Nothing is drawn within this many dots of the paper's edge (0.3 inch): many printers cannot reach further out. The standee sheet keeps the same distance. */
const EDGE = 90;
/** The smallest margin, in inches: the unprintable edge and a tenth of an inch for the alignment ticks. A smaller request is raised to this. */
const PRINT_MIN_MARGIN = 0.4;
/** The bottom margin in dots is never under this (half an inch): the footer sits there, below the ticks. */
const FOOT_MARGIN = 150;
/** The largest margin and overlap the planner accepts, in inches. A larger request is lowered to these, and an overlap to at most half a sheet's printable width. */
const PRINT_MAX_MARGIN = 2, PRINT_MAX_OVERLAP = 2;

export type PrintPaper = "letter" | "a4";
export type PrintOrientation = "portrait" | "landscape";

/** What the planner needs to know. width and height are the level's size in squares. */
export interface PrintPlanInput {
  width: number; height: number;
  /** Squares the look draws beyond the level's edge on each side: 1 for Parchment and Inkwash, a little for walls in the others. See printExtra. The planner uses less where the whole band would cost a sheet. */
  extra: number;
  paper: PrintPaper; orientation: PrintOrientation;
  /** Inches. At least PRINT_MIN_MARGIN. */
  margin: number;
  /** Inches the pages share with their neighbours. */
  overlap: number;
}

/** A rectangle of the map area, in inches from its top left corner. The map area is the level and the band around it. */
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
  /** The values used after clamping and snapping to whole dots, in inches. marginBottom is the margin, or half an inch when that is more. */
  margin: number; marginBottom: number; overlap: number;
  /** The band around the level that prints, in inches: on the left and right, and at the top and bottom. */
  extraX: number; extraY: number;
  /** The map area in inches: the level and its band. */
  mapW: number; mapH: number;
  /** The part of one sheet the map can use (the paper less its margins), in inches. */
  printW: number; printH: number;
  /** The canvas size of one page, in dots. */
  canvasW: number; canvasH: number;
}

const DPI = PRINT_MAP_DPI;
const dots = (inches: number) => Math.round(inches * DPI);
const inch = (d: number) => d / DPI;
const clampNum = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The columns or rows of one axis, in dots. level: the length of the level's squares. extra: the band wanted on each side. printable: the length one sheet can show. overlap: the dots two neighbours share.
    The level alone sets the number of sheets. Where those sheets cannot also hold the whole band, the band gets narrower: no sheet prints only because of it.
    A map that fits is one page, centred. Otherwise page k starts at k * (printable - overlap) and the last page shows what is left. */
function splitAxis(level: number, extra: number, printable: number, overlap: number): { total: number; extra: number; parts: { from: number; to: number; at: number }[] } {
  const step = printable - overlap, n = level <= printable ? 1 : 1 + Math.ceil((level - printable) / step);
  const band = Math.min(extra, Math.floor((printable + (n - 1) * step - level) / 2)), total = level + 2 * band, parts = [];
  if (n === 1) parts.push({ from: 0, to: total, at: Math.floor((printable - total) / 2) });
  else for (let k = 0; k < n; k++) parts.push({ from: k * step, to: Math.min(total, k * step + printable), at: 0 });
  return { total, extra: band, parts };
}

/** A row's letter: 0 is A, 25 is Z, 26 is AA. */
function rowLetters(row: number): string {
  let s = "";
  for (let n = row; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
}

/** Split a level over sheets. Nothing here draws. Every point of the map area is on at least one page; two neighbours share exactly the overlap; and the page count is the least that shows every square of the level.
    Inputs outside their range are brought into it (margin 0.4 to 2 inches, overlap 0 to 2 inches and at most half the printable width or height); the plan reports the values it used. */
function planPages(inp: PrintPlanInput): PrintPlan {
  const sheet = PRINT_PAPER[inp.paper] || PRINT_PAPER.letter, land = inp.orientation === "landscape";
  const pw = land ? sheet.h : sheet.w, ph = land ? sheet.w : sheet.h;
  const marginD = dots(clampNum(Number.isFinite(inp.margin) ? inp.margin : PRINT_MIN_MARGIN, PRINT_MIN_MARGIN, PRINT_MAX_MARGIN));
  const extraD = Math.max(0, dots(Number.isFinite(inp.extra) ? inp.extra : 0));
  const bottomD = Math.max(marginD, FOOT_MARGIN), printW = pw - 2 * marginD, printH = ph - marginD - bottomD;
  const overlapD = clampNum(dots(Number.isFinite(inp.overlap) ? inp.overlap : 0), 0, Math.min(dots(PRINT_MAX_OVERLAP), Math.floor(Math.min(printW, printH) / 2)));
  const across = splitAxis(Math.max(1, Math.floor(inp.width)) * DPI, extraD, printW, overlapD), down = splitAxis(Math.max(1, Math.floor(inp.height)) * DPI, extraD, printH, overlapD);
  const cols = across.parts, rows = down.parts, pages: PrintPage[] = [];
  rows.forEach((r, row) => cols.forEach((c, col) => {
    pages.push({
      index: row * cols.length + col, label: rowLetters(row) + (col + 1), col, row,
      map: { x0: inch(c.from), y0: inch(r.from), x1: inch(c.to), y1: inch(r.to) },
      paper: { x: inch(marginD + c.at), y: inch(marginD + r.at) },
    });
  }));
  return {
    pages, cols: cols.length, rows: rows.length, paperW: inch(pw), paperH: inch(ph), margin: inch(marginD), marginBottom: inch(bottomD), overlap: inch(overlapD),
    extraX: inch(across.extra), extraY: inch(down.extra), mapW: inch(across.total), mapH: inch(down.total), printW: inch(printW), printH: inch(printH), canvasW: pw, canvasH: ph,
  };
}

/** The orientation that needs fewer pages for this map and sheet. The planner never picks one by itself. A tie goes to the way the map is shaped: landscape when it is wider than tall. */
function fewerPagesOrientation(inp: Omit<PrintPlanInput, "orientation">): PrintOrientation {
  const p = planPages({ ...inp, orientation: "portrait" }).pages.length, l = planPages({ ...inp, orientation: "landscape" }).pages.length;
  return l < p || (l === p && inp.width > inp.height) ? "landscape" : "portrait";
}

/** Squares a look draws beyond the level's edge: Parchment and Inkwash draw their frames in the square around the level (the same margin renderToCanvas adds), and the other looks
    draw the outer wall's outer half and its halo, which are under a fifth of a square. */
function printExtra(styleId: string): number { return Render2D.STYLES[styleId]?.sketch ? 1 : 0.15; }

/** How far ink reaches past the square it belongs to: a wall's outer half and its halo, or the ring of a creature, which grows with it. */
const REACH = 0.15, RING = 0.05;
/** How far an open door swings into the square beside it. */
const SWING = 0.76;
/** Everything the level shows, each thing as a rectangle of the map area, in inches. Parchment's hatching beside the walls does not count, and neither does the glow of a light. */
function thingsOn(level: Level, plan: PrintPlan, labels: PrintRect[]): PrintRect[] {
  const out = labels.slice(), add = (x0: number, y0: number, x1: number, y1: number, by: number) => { out.push({ x0: x0 + plan.extraX - by, y0: y0 + plan.extraY - by, x1: x1 + plan.extraX + by, y1: y1 + plan.extraY + by }); };
  for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) if (level.cells[y][x]) add(x, y, x + 1, y + 1, REACH);
  for (const o of level.objects) { const [w, h] = effSize(o); add(o.x, o.y, o.x + w, o.y + h, Math.max(REACH, RING * Math.min(w, h))); }
  for (const e of level.edges) {
    const north = e.side === "n", swing = e.state === "open" ? SWING : 0; // a door on a north edge opens downward, one on a west edge to the left
    if (north) add(e.x, e.y, e.x + 1, e.y + swing, REACH); else add(e.x - swing, e.y, e.x, e.y + 1, REACH);
  }
  return out;
}
/** The sheets worth printing. A sheet is left out when it is empty, or when one printed neighbour or another shows as much as it does of each thing on it: then it would only repeat the
    strips they share. So whatever a sheet shows of a square, a wall or a label, some printed sheet shows at least that much of it. The last sheets are looked at first, so of two that
    show the same strip the earlier one prints. */
function pagesToPrint(level: Level, plan: PrintPlan, labels: PrintRect[]): PrintPage[] {
  const things = thingsOn(level, plan, labels), kept = new Set(plan.pages), hair = 0.5 / DPI; // half a dot is nothing
  for (const page of plan.pages.slice().reverse()) {
    const m = page.map, near = [...kept].filter((q) => q !== page && Math.abs(q.col - page.col) <= 1 && Math.abs(q.row - page.row) <= 1).map((q) => q.map); // only neighbours share a strip
    const needed = things.some((t) => {
      const x0 = Math.max(t.x0, m.x0), y0 = Math.max(t.y0, m.y0), x1 = Math.min(t.x1, m.x1), y1 = Math.min(t.y1, m.y1);
      return x1 - x0 > hair && y1 - y0 > hair && !near.some((q) => q.x0 <= x0 + hair && q.y0 <= y0 + hair && q.x1 >= x1 - hair && q.y1 >= y1 - hair);
    });
    if (!needed) kept.delete(page);
  }
  return plan.pages.filter((page) => kept.has(page));
}

/** Where each object's label prints, as rectangles of the map area. The look places its own labels (Render2D), so they are asked for, on a canvas of one dot, and not worked out here again. */
function labelBoxes(map: RenderMap, level: Level, plan: PrintPlan, styleId: string): PrintRect[] {
  const c = document.createElement("canvas").getContext("2d")!, boxes: PrintRect[] = [];
  c.fillText = (text, x, y) => { const w = c.measureText(text).width / 2 + LABEL_PAD; boxes.push({ x0: inch(x - w), y0: inch(y - LABEL_HALF), x1: inch(x + w), y1: inch(y + LABEL_HALF) }); };
  const scene = { map, level, pxPerCell: DPI, originX: dots(plan.extraX), originY: dots(plan.extraY), dpr: DPI / 40, styleId, showGrid: false, overlay: {}, bandX: plan.extraX, bandY: plan.extraY, whole: true };
  Render2D.drawOverlay(c, dots(plan.mapW), dots(plan.mapH), scene);
  return boxes;
}
/** A label's box in dots, as the looks draw it at 300 dots a square: this much beside its text, and this much above and below the text's middle. */
const LABEL_PAD = 24, LABEL_HALF = 57;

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
  /** Which of the sheets being printed this is, from 1, and how many there are. Left out, the footer counts every page of the plan. */
  sheet?: { number: number; of: number };
}

const MARK = "#8a8a8a", FOOT_PX = 26, TICK_GAP = 6, TICK_LEN = 24;

/** Draw one page: a canvas of the paper's size at 300 dots per inch. Only this page's rectangle of the map is drawn, by shifting the scene's origin and clipping, so memory is one sheet.
    Outside the map's rectangle there is paper, with only small grey marks: where the neighbouring pages line up, the page's label and number, and a one-inch ruler to check the printed size. */
function drawPrintPage(o: PrintPageOptions): HTMLCanvasElement {
  const { plan } = o, page = plan.pages[o.index];
  if (!page) throw new Error("There is no page " + o.index + " in this plan.");
  const cv = document.createElement("canvas"); cv.width = plan.canvasW; cv.height = plan.canvasH;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, cv.width, cv.height);
  // The map's rectangle on the paper, and the scene's origin that puts the level's top left corner where the plan says (the extra squares come first).
  const cx = dots(page.paper.x), cy = dots(page.paper.y), cw = dots(page.map.x1 - page.map.x0), ch = dots(page.map.y1 - page.map.y0);
  const scene = {
    map: o.map, level: o.level, pxPerCell: DPI, originX: cx + dots(plan.extraX) - dots(page.map.x0), originY: cy + dots(plan.extraY) - dots(page.map.y0),
    dpr: Math.max(1, DPI / 40), styleId: o.styleId, showGrid: o.showGrid, showLight: o.showLight, overlay: {}, bandX: plan.extraX, bandY: plan.extraY,
  };
  // With open edges a drop on the level's edge ticks outward in Print. Where the planner made the band narrower than the look asks for, the drawing takes the difference from the paper's
  // margin at the map's own edges. Without it the drop would stand further in than a wall on the same edge.
  const drops = o.styleId === "print" && o.level.lighting.openEdges === true, short = (band: number) => (drops ? Math.max(0, dots(printExtra(o.styleId)) - dots(band)) : 0);
  const left = page.col === 0 ? short(plan.extraX) : 0, right = page.col === plan.cols - 1 ? short(plan.extraX) : 0, top = page.row === 0 ? short(plan.extraY) : 0;
  const bottom = page.row === plan.rows - 1 ? Math.min(short(plan.extraY), FOOT_MARGIN - EDGE - 7 - FOOT_PX) : 0; // no further than the footer's letters begin
  Render2D.drawTile(c, { ...scene, bleed: drops }, { x: cx - left, y: cy - top, w: cw + left + right, h: ch + top + bottom }, o.labels);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.setLineDash([]);
  drawMarks(c, o, cx, cy, cw, ch);
  return cv;
}

/** The small grey marks: all outside the map's rectangle, and none in the paper's outer 0.3 inch. */
function drawMarks(c: CanvasRenderingContext2D, o: PrintPageOptions, cx: number, cy: number, cw: number, ch: number) {
  const { plan } = o, page = plan.pages[o.index], W = plan.canvasW, H = plan.canvasH, marginD = dots(plan.margin), ovD = dots(plan.overlap);
  c.save(); c.beginPath(); c.rect(EDGE, EDGE, W - 2 * EDGE, H - 2 * EDGE); c.clip(); // an accent or a tail in a map's name may be taller than the footer's line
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
  const base = H - dots(plan.marginBottom) + FOOT_MARGIN - EDGE - 7, mid = base - 8;
  c.font = FOOT_PX + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; c.textBaseline = "alphabetic";
  const rulerX1 = W - marginD, rulerX0 = rulerX1 - DPI, note = "Print at 100% (actual size)";
  c.textAlign = "right"; c.fillText(note, rulerX0 - 16, base);
  c.beginPath(); c.moveTo(rulerX0, mid); c.lineTo(rulerX1, mid); c.moveTo(rulerX0, mid - 8); c.lineTo(rulerX0, mid + 8); c.moveTo(rulerX1, mid - 8); c.lineTo(rulerX1, mid + 8); c.stroke();
  let left = page.label + "  \u00b7  Page " + (o.sheet ? o.sheet.number : page.index + 1) + " of " + (o.sheet ? o.sheet.of : plan.pages.length);
  if (!o.player && o.title) left += "  \u00b7  " + o.title;
  const room = rulerX0 - 16 - c.measureText(note).width - 40 - marginD;
  c.textAlign = "left";
  while (left.length > 1 && c.measureText(left).width > room) left = left.slice(0, -2) + "\u2026";
  c.fillText(left, marginD, base);
  c.restore();
}

export { PRINT_MAP_DPI, PRINT_PAPER, PRINT_MIN_MARGIN, PRINT_MAX_MARGIN, PRINT_MAX_OVERLAP, planPages, fewerPagesOrientation, printExtra, labelBoxes, pagesToPrint, drawPrintPage };
