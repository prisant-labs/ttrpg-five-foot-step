import { Ink } from "./inkwash";
import type { Cell, CatalogEntry, CreatureLook, Edge, EdgeSide, Level, MapObject, ObjectProps, Terrain } from "../core/types";
import type { CreatureFigure, Dirty, IconFn, MapStyle, Painter, Palette, Render2DApi, RenderMap, RenderOptions, Scene, ShadingKit, ThumbEntry } from "./types";
import { isFence, isGate, isLow } from "../core/fences";
import { repaint, variantOf } from "../core/variants";
import { CATALOG, CATALOG_BY_ID, GROUND_PIECES, SETTINGS, TERRAINS, TERRAIN_BY_ID, castRay, clamp, effSize, findObject, getCell, getEdge, getSetting, isConnector, measureFeet, measureSquares, objectLayer, radiusCells } from "../core/model";

/* ======================================================================
   SECTION: RENDER2D
   Draws a level to a 2D canvas from the model plus a view. Style is a view
   setting and is never stored in cells:
     inkwash   - survey lines, pale washes and pen shadows on paper
     print     - white paper, flat tints, outlined symbols and black walls
     tactical  - flat colours, crisp grid, shaded icons, shadows, light pools
     parchment - paper texture, wobbly ink, cross-hatching outside the walls,
                 muted washes; the same icons drawn with a sketching pen
   All art is generated in code. The static part of a level is rendered once
   into an offscreen cache (createCache) and only the overlay is redrawn on
   hover, so richer drawing does not cost frame time.
   ====================================================================== */
type Ctx = CanvasRenderingContext2D;
// A material: three tones [light, base, shade].
type Mat = string[];
// Every name in MAT: thirteen in its literal and seven that Object.assign adds below.
type MatName = "wood" | "woodDk" | "stone" | "sand" | "metal" | "iron" | "gold" | "red" | "cloth" | "green" | "greenDk" | "greenLt" | "glow" | "ice" | "purple" | "bone" | "hay" | "dark" | "leaf" | "clay";
// A shape's path builder; the argument picks which of the two strokes a parchment outline draws.
type Build = (s: number) => void;

// A kit body's material: a MAT row, or the map painter's [0, colour] (only m[1], the base, is read).
type KitMat = Mat | [string | number, string];
type Side = "foe" | "ally" | "neutral";
// A creature body's measurements (hr, hy, sw, ...). Each shape keeps its own set, and its features add and change fields while they draw (d.pl, d.top, d.wfn, ...).
// A field with no "?" is always set before anything reads it: by the shape's literal, by a feature's phase -1, or by the shape's own drawing code (by, hx, hy, x0, ...).
interface HumanoidDims { b: number; hr: number; hy: number; sw: number; sy: number; ww: number; yh: number; ax: number; ay: number; aw: number; lw: number; lx: number; k: string; g: string; u: number }
interface BeastDims {
  b: number; bl: number; bh: number; ll: number; lw: number; hr: number; k: string; g: string; sn: number; sh: number; nk: number; ear: number; bc: string; nose: number; n: number;
  tl: ((P: Painter, d: BeastDims) => void) | null;
  skip?: number; m: string; by: number; hx: number; hy: number; x0: number; tx: number; ty: number;
}
interface SnakeDims { sc: number; hr: number; hx: number; nm: number; tg: number; eye: number; sn: number; wide: number; k: string; g: string; hy: number }
interface BlobDims { a: number; b: number; k: string; g: string; skip?: number }
interface FlyerDims {
  b: number; hr: number; bw: number; bl: number; wx: number; wy: number; top: number; wc: string; hc: string; bk: string; bc: string; lk: string; pl: number; dbl: number; k: string; g: string;
  nl: number | boolean; lion?: boolean; skip?: number; wfn: ((P: Painter, d: FlyerDims) => void) | null; hy: number; by: number;
}
interface DragonDims { b: number; bl: number; bh: number; ll: number; hr: number; wt: number; k: string; g: string; wc: string; nfl: number; nsn?: number; x0: number; x1: number; by: number; hx: number; hy: number; tx: number; ty: number }
type Shape = "humanoid" | "beast" | "snake" | "blob" | "flyer" | "dragon";
interface ShapeDims { humanoid: HumanoidDims; beast: BeastDims; snake: SnakeDims; blob: BlobDims; flyer: FlyerDims; dragon: DragonDims }
type FeatFn<D> = (P: Painter, d: D, front: number) => void;
type PatternFn = (c: Ctx, x: number, y: number, k: string, k2: string) => void;
type CreatureEntry = CatalogEntry & { creature: CreatureLook };
type EdgeAt = Pick<Edge, "x" | "y" | "side">;
// What an object is drawn from: a placed object, or the ghost the Object tool shows (no id or props).
type ObjectBox = Pick<MapObject, "typeId" | "x" | "y" | "w" | "h" | "rotation"> & { props?: Partial<ObjectProps> };
interface LabelBox { x: number; y: number; w: number; h: number }
/** What a label is weighed against: the box of one piece, or of n pieces that share it, and whether a creature stands in it. */
interface LabelSpot extends LabelBox { cr: boolean; n: number }
// What the level cache last drew: the whole level (with the order its floor types were filled in), or only the view.
type CacheInfo = { mode: "level"; base: string; z: number; order: string } | { mode: "view"; key: string; base: string; z: number };
interface Clip { x: number; y: number; w: number; h: number; pad?: number }
interface KitBuilt { cv: HTMLCanvasElement; tx: number; ty: number; k: number; r: number[] | null; n?: number; pass?: number }
interface KitNone { cv: null; n?: number; pass?: number }
type KitEntry = KitBuilt | KitNone;
interface KitIconOpts { w: number; h: number; rotation?: number; disc?: number; cap?: boolean; alpha?: number }

// The kit members only render2d.ts reads (the shared ShadingKit lists what other files read).
interface KitSelf extends ShadingKit {
  band(c: Ctx, build: Build, dx: number, dy: number, w: number, k: string, atop?: boolean): void;
  bands(c: Ctx, build: Build, list: [number, number, number, string][], atop?: boolean): void;
  cache: { icons(): string[]; stats(): { entries: number; pixels: number; built: number }; clear(): void; off(v?: boolean): void; probe(v?: boolean): void; edgeHits(): number };
  mapPainter(c: Ctx, s: number, cx: number, cy: number): Painter;
}
// A scene for one part of a larger picture (a page of a true-scale print, print-map.ts). bandX and bandY: the squares the picture shows beyond the level's edge, left and right, and top and bottom.
// The Print look's clip to the level's edge opens by them, so an outer wall keeps its thickness.
// whole: every object's label is placed as if the whole level were on screen, so two pages that share a strip place the same labels in it, and a label stays inside the level and its band, because paper ends there.
// wholeTokens: a picture file that ends where the level does (RenderOptions).
// bleed: whether the canvas has room past the level's edge for the ticks of a drop there (Print, open edges). Left out: yes, unless the scene names a band.
interface TileScene extends Scene { bandX?: number; bandY?: number; whole?: boolean; wholeTokens?: boolean; bleed?: boolean }
// The members only render2d.ts and the tests read, beside the shared Render2DApi.
interface Render2DSelf extends Render2DApi {
  drawBackground(c: Ctx, W: number, H: number, scene: Scene): void;
  renderLevel(c: Ctx, scene: Scene, clip: Clip): void;
  drawTile(c: Ctx, scene: TileScene, clip: Clip, labels: boolean): void;
  measureLabel(map: RenderMap, m: { x0: number; y0: number; x1: number; y1: number; radius?: boolean }): string;
  labelLooks(): number;
  terrainColor(id: string): string;
  hash(x: number, y: number, s: number): number;
  kit: KitSelf;
}

const Render2D: Render2DSelf = (() => {
  const SKETCH_FACE = "Georgia, serif"; // the lettering of Parchment's names and measuring label, upright
  const TAU = Math.PI * 2, WALL_T = 0.16, SIGNAL = "#43d9e8", ERASE = "#ff6b57", LIGHT_REACH = 13;
  const DARK_INK = "#15161a";
  // Pen state for the shape helpers below. Set by usePen() before any drawing.
  let IW = false, INK = DARK_INK, DETAIL = true, SKETCH = false, PAINT = false, PRINT = false, PAPER = [233, 223, 198], SEED = 0, TINT = 0.85; // TINT: how far Print fades a fill toward white

  /* ---- colour helpers ---- */
  const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const hexOf = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
  const mix = (a: string, b: string, t: number) => { const p = rgbOf(a), q = rgbOf(b); return hexOf(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); };
  const rgba = (hex: string, a: number) => { const p = rgbOf(hex); return "rgba(" + p[0] + "," + p[1] + "," + p[2] + "," + a + ")"; };
  const tones = (hex: string) => [mix(hex, "#ffffff", 0.3), hex, mix(hex, "#000000", 0.35)];
  const printFills = new Map<string, string>();
  function printFill(v: string): string {
    if (v === INK || v === "#ffffff") return v;
    if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) return "#f3f3f3";
    const key = v + TINT;
    if (!printFills.has(key)) printFills.set(key, mix(v, "#ffffff", TINT));
    return printFills.get(key)!;
  }
  const muted = new Map<string, string>();
  /** In parchment mode every solid colour is pulled toward grey and toward the paper. */
  function col(v: string): string {
    if (IW) return Ink.colour(v);
    if (PRINT) return printFill(v);
    if (!SKETCH || typeof v !== "string" || v[0] !== "#" || v.length !== 7 || v === INK) return v;
    const key = v + PAPER[0];
    let m = muted.get(key);
    if (!m) {
      const [r, g, b] = rgbOf(v), grey = 0.3 * r + 0.59 * g + 0.11 * b, d = 0.42, p = 0.3;
      m = hexOf((r + (grey - r) * d) * (1 - p) + PAPER[0] * p, (g + (grey - g) * d) * (1 - p) + PAPER[1] * p, (b + (grey - b) * d) * (1 - p) + PAPER[2] * p);
      muted.set(key, m);
    }
    return m;
  }
  const MAT = { // [light, base, shade], lit from the top left
    wood: ["#d6aa6e", "#a9773f", "#74491f"], woodDk: ["#93673a", "#6b4622", "#452b12"], stone: ["#c6cacf", "#9ea3aa", "#6d727a"],
    sand: ["#e6dfce", "#c9c2b2", "#9c9585"], metal: ["#c0c6ce", "#868d97", "#4c525b"], iron: ["#727983", "#474c55", "#25282e"],
    gold: ["#ffe391", "#e6b53c", "#a97a16"], red: ["#d9737a", "#a8424a", "#6f232b"], cloth: ["#fffaf0", "#ece5d3", "#c4baa2"],
    green: ["#77c283", "#3f8f4d", "#205c2c"], greenDk: ["#4f9a5c", "#2f7a3d", "#184a24"], greenLt: ["#96d49d", "#57ab63", "#2f7a3d"],
    glow: ["#fff6c9", "#ffd75e", "#e0a52e"],
  } as Record<MatName, Mat>;

  const STYLES: Record<string, MapStyle> = {
    tactical: {
      name: "Tactical", sketch: false,
      palette(s) {
        return { outside: s.canvas.outside, empty: s.canvas.empty, grid: s.canvas.grid, gridEmpty: "rgba(255,255,255,.05)", wall: s.wallPalette.wall,
          wallHalo: "rgba(255,255,255,.3)", door: s.wallPalette.door, border: "rgba(255,255,255,.22)", ink: DARK_INK, paper: "#e9dfc6" };
      },
    },
    parchment: {
      name: "Parchment", sketch: true,
      palette(s) {
        const p = s.parchment || { paper: "#e9dfc6", ink: "#33291f" };
        return { outside: p.paper, empty: p.paper, grid: rgba(p.ink, 0.22), wall: p.ink, door: mix(p.paper, "#ffffff", 0.5), border: p.ink, ink: p.ink, paper: p.paper };
      },
    },
  };
  // Painted: generated textures, blurred shadows and darkness that light sources cut through.
  STYLES.painted = {
    name: "Painted", sketch: false, paint: true,
    palette(s) { return { outside: "#0b0b0e", empty: "#17181d", grid: "rgba(10,8,6,.24)", gridEmpty: "rgba(255,255,255,.03)", wall: "#9a968c", wallHalo: "rgba(0,0,0,0)", door: s.wallPalette.door, border: "rgba(255,255,255,.14)", ink: "#1c120a", paper: "#e9dfc6" }; },
  };
  STYLES.print = {
    name: "Print", print: true,
    palette() { return { outside: "#ffffff", empty: "#ffffff", paper: "#ffffff", ink: "#686868", wall: "#000000", door: "#ffffff", grid: "#c4c6c6" }; },
  };
  STYLES.inkwash = Ink.style;
  const styleOf = (id?: string) => STYLES[id as string] || STYLES.tactical;
  function usePen(style: MapStyle, pal: Palette) { IW = style === Ink.style; PRINT = !!style.print; SKETCH = !!style.sketch; PAINT = !!style.paint; INK = PRINT || SKETCH ? pal.ink : PAINT ? "#1c120a" : DARK_INK; PAPER = rgbOf(pal.paper); }

  /* ---- shape helpers (cell units). In parchment mode paths wobble and outlines are stroked twice. ---- */
  function hash(x: number, y: number, s: number) {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((s | 0) + 1, 982451653);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  const jit = (a: number, b: number, s: number) => (hash(Math.round(a * 61) + SEED, Math.round(b * 53), s) - 0.5) * (IW ? 0.015 : 0.05);
  function pathPts(c: Ctx, pts: number[], close: boolean, s: number) {
    const n = pts.length / 2;
    c.beginPath();
    if (!SKETCH) { c.moveTo(pts[0], pts[1]); for (let i = 1; i < n; i++) c.lineTo(pts[i * 2], pts[i * 2 + 1]); if (close) c.closePath(); return; }
    const k0 = s * 7;
    c.moveTo(pts[0] + jit(pts[0], pts[1], k0), pts[1] + jit(pts[1], pts[0], k0 + 1));
    for (let i = 0, m = close ? n : n - 1; i < m; i++) {
      const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
      const k = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.45));
      for (let j = 1; j <= k; j++) { const x = ax + (bx - ax) * j / k, y = ay + (by - ay) * j / k; c.lineTo(x + jit(x, y, k0), y + jit(y, x, k0 + 1)); }
    }
    if (close) c.closePath();
  }
  function roundPath(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  function shape(c: Ctx, build: Build, fill?: string | null, stroke?: string | null) {
    if (IW) return Ink.shape(c, build, fill, stroke);
    if (PRINT) {
      build(0);
      if (fill) { c.fillStyle = printFill(fill); c.fill(); }
      if (fill || stroke) { c.strokeStyle = INK; c.stroke(); }
      return;
    }
    build(0);
    if (fill) { c.fillStyle = col(fill); c.fill(); }
    if (stroke) {
      c.strokeStyle = col(stroke); c.stroke();
      if (SKETCH && DETAIL) { const a = c.globalAlpha; build(1); c.globalAlpha = a * 0.45; c.stroke(); c.globalAlpha = a; }
    }
  }
  /** Path builders for a rectangle and a circle; in parchment mode they wobble, and s picks which of the two strokes. */
  function rectPath(c: Ctx, x: number, y: number, w: number, h: number, r: number | null | undefined, s: number) { if (SKETCH) pathPts(c, [x, y, x + w, y, x + w, y + h, x, y + h], true, s); else if (r) roundPath(c, x, y, w, h, r); else { c.beginPath(); c.rect(x, y, w, h); } }
  function circPath(c: Ctx, x: number, y: number, r: number, s: number) {
    c.beginPath();
    if (SKETCH) { const e = jit(r, x, s + 2) * 1.6; c.ellipse(x + jit(x, y, s) * 0.5, y + jit(y, x, s + 1) * 0.5, r * (1 + e), r * (1 - e), jit(x, r, s + 3) * 30, 0, TAU); } else c.arc(x, y, r, 0, TAU);
  }
  function rect(c: Ctx, x: number, y: number, w: number, h: number, fill?: string | null, stroke?: string | null, r?: number) { if (w > 0 && h > 0) shape(c, (s) => rectPath(c, x, y, w, h, r, s), fill, stroke); }
  function circ(c: Ctx, x: number, y: number, r: number, fill?: string | null, stroke?: string | null) { r = Math.max(0.001, r); shape(c, (s) => circPath(c, x, y, r, s), fill, stroke); }
  const line = (c: Ctx, pts: number[], stroke?: string | null) => shape(c, (s) => pathPts(c, pts, false, s), null, stroke);
  const poly = (c: Ctx, pts: number[], fill?: string | null, stroke?: string | null) => shape(c, (s) => pathPts(c, pts, true, s), fill, stroke);
  function wave(c: Ctx, x: number, y: number, len: number, stroke: string) {
    const n = Math.max(1, Math.round(len / 0.3)), step = len / n;
    c.beginPath(); c.moveTo(x, y);
    for (let i = 0; i < n; i++) c.quadraticCurveTo(x + step * (i + 0.5), y + (i % 2 ? 0.08 : -0.08), x + step * (i + 1), y);
    c.strokeStyle = col(stroke); c.stroke();
  }
  /** A solid body in a material: base tone, lit top-left edge, shaded bottom-right edge, ink outline. */
  function block(c: Ctx, x: number, y: number, w: number, h: number, m: Mat, r?: number | null) {
    if (w <= 0 || h <= 0) return;
    r = r == null ? 0.05 : r;
    if (PRINT) { rect(c, x, y, w, h, m[1], INK, r); return; }
    if (SKETCH) {
      rect(c, x, y, w, h, m[1], INK);
      if (DETAIL && w > 0.3 && h > 0.25) { const lw = c.lineWidth; c.lineWidth = lw * 0.5; for (let i = 1; i <= 3; i++) line(c, [x + w - 0.04 - i * 0.06, y + h - 0.03, x + w - 0.03, y + h - 0.04 - i * 0.06], INK); c.lineWidth = lw; }
      return;
    }
    if (PAINT) { const g = c.createLinearGradient(x, y, x + w, y + h), lw = c.lineWidth; g.addColorStop(0, m[0]); g.addColorStop(0.55, m[1]); g.addColorStop(1, m[2]); roundPath(c, x, y, w, h, r); c.fillStyle = g; c.fill(); c.strokeStyle = "rgba(24,14,6,.75)"; c.lineWidth = lw * 0.75; c.stroke(); c.lineWidth = lw; return; }
    roundPath(c, x, y, w, h, r); c.fillStyle = m[1]; c.fill();
    if (DETAIL) {
      const s = Math.min(0.07, w * 0.3, h * 0.3), t = Math.min(0.04, w * 0.2, h * 0.2);
      c.save(); c.clip();
      c.fillStyle = m[2]; c.fillRect(x, y + h - s, w, s); c.fillRect(x + w - s, y, s, h);
      c.fillStyle = m[0]; c.fillRect(x, y, w - s, t); c.fillRect(x, y, t, h - s);
      c.restore();
    }
    roundPath(c, x, y, w, h, r); c.strokeStyle = INK; c.stroke();
  }
  /** A round body in a material, shaded the same way. */
  function disc(c: Ctx, x: number, y: number, r: number, m: Mat) {
    if (PRINT) { circ(c, x, y, r, m[1], INK); return; }
    if (SKETCH) {
      circ(c, x, y, r, m[1], INK);
      if (DETAIL && r > 0.15) { const lw = c.lineWidth; c.lineWidth = lw * 0.5; c.beginPath(); c.arc(x, y, r * 0.72, 0.15, 1.3); c.strokeStyle = INK; c.stroke(); c.lineWidth = lw; }
      return;
    }
    if (PAINT) { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r), lw = c.lineWidth; g.addColorStop(0, m[0]); g.addColorStop(0.6, m[1]); g.addColorStop(1, m[2]); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = g; c.fill(); c.strokeStyle = "rgba(24,14,6,.75)"; c.lineWidth = lw * 0.75; c.stroke(); c.lineWidth = lw; return; }
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = DETAIL ? m[2] : m[1]; c.fill();
    if (DETAIL) {
      c.save(); c.clip();
      c.beginPath(); c.arc(x - r * 0.16, y - r * 0.16, r * 0.94, 0, TAU); c.fillStyle = m[1]; c.fill();
      c.globalAlpha *= 0.55; c.beginPath(); c.arc(x - r * 0.36, y - r * 0.36, r * 0.4, 0, TAU); c.fillStyle = m[0]; c.fill();
      c.restore();
    }
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.strokeStyle = INK; c.stroke();
  }
  /** A thick outlined stroke (logs, rails, yards). */
  function bar(c: Ctx, x1: number, y1: number, x2: number, y2: number, wd: number, m: Mat) {
    const lw = c.lineWidth;
    c.lineCap = "round";
    c.lineWidth = wd + lw * 1.6; line(c, [x1, y1, x2, y2], INK);
    c.lineWidth = wd; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col(m[1]); c.stroke();
    if (DETAIL && !SKETCH && !PRINT) { c.lineWidth = wd * 0.3; c.beginPath(); c.moveTo(x1 - wd * 0.2, y1 - wd * 0.2); c.lineTo(x2 - wd * 0.2, y2 - wd * 0.2); c.strokeStyle = m[0]; c.stroke(); }
    c.lineWidth = lw;
  }
  function ring(c: Ctx, x: number, y: number, r: number, wd: number, m: Mat) {
    const lw = c.lineWidth;
    c.lineWidth = wd + lw * 1.6; circ(c, x, y, r, null, INK);
    c.lineWidth = wd; c.beginPath(); c.arc(x, y, r, 0, TAU); c.strokeStyle = col(m[1]); c.stroke();
    if (DETAIL && !SKETCH && !PRINT) { c.lineWidth = wd * 0.35; c.beginPath(); c.arc(x, y, r, Math.PI, Math.PI * 1.5); c.strokeStyle = m[0]; c.stroke(); }
    c.lineWidth = lw;
  }
  const thin = (c: Ctx, k: number | undefined, fn: () => void) => { const lw = c.lineWidth; c.lineWidth = lw * (k || 0.55); fn(); c.lineWidth = lw; };

  /* ---- shading kit (#95): one ramp rule and one soft lamp from the top left, shared with the first-person sprites (Render2D.kit).
     A redraw swaps block, disc and poly for kBlock, kDisc and kPoly, keeping every coordinate; docs/FIRST-PERSON.md covers the sprite side. ---- */
  const ramps = new Map<string, string[]>();
  /** Five tones from one base colour: [highlight, lit, base, shade, deep]. Warm light, cool shadow; each step is darker in grey too. */
  function ramp(k: string): string[] { let r = ramps.get(k); if (!r) ramps.set(k, r = [mix(k, "#fff8e8", 0.6), mix(k, "#fff3d6", 0.3), k, mix(k, "#1d2238", 0.34), mix(k, "#121320", 0.58)]); return r; }
  let LX = 0.707, LY = 0.707; // the direction the map light travels; drawObject turns it into the object's own frame
  /** Bands inside the shape build() makes: for each [dx, dy, w, colour], the shape moved by (dx, dy), stroked w wide, clipped to the original. Moved by its own width, a band lies only on the edges facing away from the move.
      Source-atop (atop, for sprites) keeps the alpha the fill left, so a sprite's edge pixels and silhouette do not change; the map is opaque underneath, so it skips that. One clip serves all the bands. */
  function bands(c: Ctx, build: Build, list: [number, number, number, string][], atop?: boolean) {
    c.save(); build(0); c.clip(); if (atop) c.globalCompositeOperation = "source-atop";
    let px = 0, py = 0;
    for (const [dx, dy, w, k] of list) { c.translate(dx - px, dy - py); px = dx; py = dy; build(0); c.lineWidth = w; c.strokeStyle = k; c.stroke(); }
    c.restore();
  }
  const band = (c: Ctx, build: Build, dx: number, dy: number, w: number, k: string, atop?: boolean) => bands(c, build, [[dx, dy, w, k]], atop);
  function bbox(p: number[]): [number, number, number, number] { let x = 1e9, y = 1e9, X = -1e9, Y = -1e9; for (let i = 0; i < p.length; i += 2) { x = Math.min(x, p[i]); X = Math.max(X, p[i]); y = Math.min(y, p[i + 1]); Y = Math.max(Y, p[i + 1]); } return [x, y, X - x, Y - y]; }
  /** Fill with light along (lx, ly). Form f (the low two bits): 0 flat, 1 ball, 2 curved across its short side, 3 an upright cylinder (always across its width, however squat).
      Add 4 for a sunk part: the light is reversed. Any other bit is ignored here, so no flag can index past the tables. */
  function lightFill(c: Ctx, build: Build, f: number, x: number, y: number, w: number, h: number, k: string, lx: number, ly: number) {
    if (f & 4) { lx = -lx; ly = -ly; }
    f &= 3;
    const R = ramp(k), cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2, s = (Math.abs(lx) * w + Math.abs(ly) * h) / 2, sx = lx < 0 ? -w / 2 : w / 2, sy = ly < 0 ? -h / 2 : h / 2;
    const st = [[0, R[1], 0.5, k, 1, R[3]], [0, R[0], 0.4, R[1], 0.8, k, 1, R[3]], [0, k, 0.3, R[1], 0.62, k, 1, R[3]]][f === 3 ? 2 : f];
    const g = f === 1 ? c.createRadialGradient(cx - lx * r * 0.45, cy - ly * r * 0.45, r * 0.05, cx, cy, r) : f > 1 ? (f === 3 || w < h ? c.createLinearGradient(cx - sx, 0, cx + sx, 0) : c.createLinearGradient(0, cy - sy, 0, cy + sy)) : c.createLinearGradient(cx - lx * s, cy - ly * s, cx + lx * s, cy + ly * s);
    for (let i = 0; i < st.length; i += 2) g.addColorStop(st[i] as number, st[i + 1] as string);
    build(0); c.fillStyle = g; c.fill();
  }
  /** One shaded body: light fill, a soft shadow edge away from the light, a rim toward it, then an inner outline ow wide (0: none). u is 1 on the map, T on a sprite. */
  function body(c: Ctx, build: Build, f: number, x: number, y: number, w: number, h: number, k: string, lx: number, ly: number, u: number, ow: number, atop?: boolean) {
    if (f & 4) { lx = -lx; ly = -ly; }
    f &= 3;
    const R = ramp(k), m = Math.min(w, h), d = Math.min(u * 0.05, m * 0.18), e = Math.min(u * 0.03, m * 0.12);
    lightFill(c, build, f, x, y, w, h, k, lx, ly);
    const list: [number, number, number, string][] = [[-lx * d, -ly * d, d, rgba(R[4], 0.3)], [lx * e, ly * e, e, rgba(R[0], 0.6)]];
    if (ow) list.push([0, 0, ow * 2, R[3]]);
    bands(c, build, list, atop);
  }
  /** Sprite ground contact: darken the bottom of what is drawn so far (source-atop keeps the silhouette). Call it last. */
  function ground(c: Ctx, u: number) {
    const g = c.createLinearGradient(0, u * 0.86, 0, u);
    g.addColorStop(0, "rgba(14,12,22,0)"); g.addColorStop(1, "rgba(14,12,22,.4)");
    c.save(); c.globalCompositeOperation = "source-atop"; c.fillStyle = g; c.fillRect(0, 0, u, u); c.restore();
  }
  /** A kit body on the map; m is a MAT entry (only m[1], the base, is read). f: 0 flat, 1 ball, 2 curved, 3 upright cylinder; add 4 for a sunk shape (light reversed: a lid, a hollow),
      8 for a contact shadow on the part beneath, 16 for no ink outline (a part that had none before), 32 for the plain ink outline in Painted (what circ, rect and poly drew;
      without it Painted draws block and disc's softer one). Tactical and Painted shade it; Parchment keeps its muted flat wash with an ink wash on the shadow side. */
  function kShape(c: Ctx, build: Build, x: number, y: number, w: number, h: number, m: KitMat, f: number) {
    if (IW) return Ink.body(c, build, x, y, w, h, m[1], f, LX, LY, DETAIL);
    if (PRINT) { shape(c, build, m[1], INK); return; }
    const k = m[1], s = f & 4 ? -1 : 1, lx = LX * s, ly = LY * s;
    if (f & 8 && DETAIL && !SKETCH && !PRINT) { c.save(); c.translate(LX * 0.04, LY * 0.04); build(0); c.fillStyle = "rgba(0,0,0,.3)"; c.fill(); c.restore(); }
    if (SKETCH) { build(0); c.fillStyle = col(k); c.fill(); if (DETAIL) band(c, build, -lx * 0.07, -ly * 0.07, 0.07, rgba(INK, 0.2)); }
    else if (DETAIL) body(c, build, f & 3, x, y, w, h, k, lx, ly, 1, 0); else lightFill(c, build, f & 3, x, y, w, h, k, lx, ly);
    if (f & 16) return;
    if (PAINT && !(f & 32)) { const lw = c.lineWidth; c.lineWidth = lw * 0.75; shape(c, build, null, "rgba(24,14,6,.75)"); c.lineWidth = lw; } else shape(c, build, null, INK);
  }
  // The kit's block, disc and poly. Like block and circ, they skip an empty box and keep a radius above 0 (a negative one would throw).
  /** bar and ring for a part drawn beside kit-shaded parts: the same stroke, but the highlight sits on the side the kit's lamp lights, so it follows the turn of the object. At the default turn it draws exactly what bar and ring draw. */
  function kBar(c: Ctx, x1: number, y1: number, x2: number, y2: number, wd: number, m: Mat) {
    const lw = c.lineWidth, o = 0.2 * wd / 0.707;
    c.lineCap = "round";
    c.lineWidth = wd + lw * 1.6; line(c, [x1, y1, x2, y2], INK);
    c.lineWidth = wd; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col(m[1]); c.stroke();
    if (DETAIL && !SKETCH && !PRINT) { c.lineWidth = wd * 0.3; c.beginPath(); c.moveTo(x1 - LX * o, y1 - LY * o); c.lineTo(x2 - LX * o, y2 - LY * o); c.strokeStyle = m[0]; c.stroke(); }
    c.lineWidth = lw;
  }
  /** A material for kBar from one colour: its highlight, then the colour. The other kit parts work out their own light from the colour, so they take [0, colour]. */
  const barMat = (k: string): Mat => [ramp(k)[0], k];
  function kRing(c: Ctx, x: number, y: number, r: number, wd: number, m: Mat) {
    const lw = c.lineWidth;
    c.lineWidth = wd + lw * 1.6; circ(c, x, y, r, null, INK);
    c.lineWidth = wd; c.beginPath(); c.arc(x, y, r, 0, TAU); c.strokeStyle = col(m[1]); c.stroke();
    if (DETAIL && !SKETCH && !PRINT) { const a = Math.atan2(-LY, -LX); c.lineWidth = wd * 0.35; c.beginPath(); c.arc(x, y, r, a - Math.PI / 4, a + Math.PI / 4); c.strokeStyle = m[0]; c.stroke(); }
    c.lineWidth = lw;
  }
  const kBlock = (c: Ctx, x: number, y: number, w: number, h: number, m: KitMat, r?: number | null, f?: number) => { if (w > 0 && h > 0) kShape(c, (s) => rectPath(c, x, y, w, h, r == null ? 0.05 : r, s), x, y, w, h, m, f || 0); };
  const kDisc = (c: Ctx, x: number, y: number, r: number, m: KitMat, f?: number | null) => { r = Math.max(0.001, r); kShape(c, (s) => circPath(c, x, y, r, s), x - r, y - r, r * 2, r * 2, m, f == null ? 1 : f); };
  const kPoly = (c: Ctx, p: number[], m: KitMat, f?: number) => { const [x, y, w, h] = bbox(p); kShape(c, (s) => pathPts(c, p, true, s), x, y, w, h, m, (f || 0) | 32); };
  function flame(c: Ctx, x: number, y: number, r: number) {
    const tear = (px: number, py: number, pr: number) => { c.beginPath(); c.arc(px, py, pr, -Math.PI * 0.2, Math.PI * 1.2); c.lineTo(px, py - pr * 1.7); c.closePath(); };
    tear(x, y, r); c.fillStyle = col("#ff8a2a"); c.fill(); c.strokeStyle = INK; c.stroke();
    tear(x, y + r * 0.25, r * 0.5); c.fillStyle = col("#ffe07a"); c.fill();
  }
  function fireDisc(c: Ctx, x: number, y: number, r: number) {
    if (IW) { poly(c, starPts(x, y, 8, r * 1.2, r * 0.75, 0), "#ff8a2a", INK); circ(c, x, y, r * 0.52, "#ffe07a"); return; }
    if (PRINT || SKETCH) { circ(c, x, y, r, "#f0a040", INK); circ(c, x, y, r * 0.5, "#ffe07a"); return; }
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "#fff3b0"); g.addColorStop(0.45, "#ffc24a"); g.addColorStop(0.8, "#ff7a1e"); g.addColorStop(1, "#c93a12");
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = g; c.fill();
  }
  function stairs(c: Ctx, w: number, h: number, up: boolean) {
    const n = Math.max(3, Math.round(h * 4)), x = 0.1, y = 0.06, ww = w - 0.2, hh = h - 0.12;
    for (let i = 0; i < n; i++) { // far end of "up" is the lightest step; far end of "down" sinks into the dark
      const t = i / (n - 1);
      rect(c, x, y + hh * i / n, ww, hh / n + 0.005, up ? mix("#f1ebdb", "#b3ac9c", t) : mix("#b9b3a6", "#3c3d42", t));
    }
    thin(c, 0.6, () => { for (let i = 1; i < n; i++) line(c, [x, y + hh * i / n, x + ww, y + hh * i / n], INK); });
    rect(c, x, y, ww, hh, null, INK, 0.03);
    const ax = w / 2, colr = PRINT ? INK : up ? "#167a3c" : "#b3371f", y0 = up ? h * 0.76 : h * 0.24, y1 = up ? h * 0.3 : h * 0.7, s = up ? 1 : -1, lw = c.lineWidth;
    c.lineWidth = 0.09; line(c, [ax, y0, ax, y1], colr); c.lineWidth = lw;
    poly(c, [ax - 0.17, y1 + 0.06 * s, ax, y1 - 0.14 * s, ax + 0.17, y1 + 0.06 * s], colr);
  }

  /* #46 winter pack. Snow is white with a clear blue side, so that it shows on a white floor. */
  const SNOW = "#f8fbff", SNOW_BLUE = "#7195c8";
  /** A shape with its dark side away from the lamp, whichever way the piece is turned. Print draws the outline alone. */
  function lee(c: Ctx, p: number[], dark: string, lit: string, d: number) {
    if (PRINT) { poly(c, p, lit, INK); return; }
    poly(c, p, dark); c.save(); c.clip(); c.translate(-LX * d, -LY * d); poly(c, p, lit); c.restore();
    poly(c, p, null, INK);
  }
  /** One rope or runner: a single line wd wide with ink round it, so that no ink crosses it at its bends. */
  function cord(c: Ctx, pts: number[], wd: number, k: string) {
    const lw = c.lineWidth;
    c.lineCap = c.lineJoin = "round"; c.lineWidth = wd + lw * 1.6; line(c, pts, INK); c.lineWidth = wd; pathPts(c, pts, false, 0); c.strokeStyle = col(k); c.stroke(); c.lineWidth = lw;
  }

  /* ---- vector icons: fn(ctx, w, h) draws inside a w x h footprint. One grammar: one outline
     weight, three tones per material, light from the top left. Fine marks only when DETAIL. ---- */
  Object.assign(MAT, { ice: ["#eaf7ff", "#b5def0", "#7fb3cf"], purple: ["#c9a3ff", "#8b55d6", "#5a2fa8"], bone: ["#f6f1e2", "#ddd5bf", "#a9a08a"], hay: ["#f0dc8a", "#d4b85a", "#a08530"],
    dark: ["#5a5d66", "#34363d", "#1b1c21"], leaf: ["#d9a55a", "#b07a34", "#7a4f1c"], clay: ["#d99a6a", "#b0683c", "#7a4020"] });
  /** Points of an n-pointed star (or a 2n-gon when r1 is close to r2) round (cx, cy). */
  function starPts(cx: number, cy: number, n: number, r1: number, r2: number, a0?: number) { const p: number[] = []; for (let i = 0; i < n * 2; i++) { const a = (a0 || 0) + i * Math.PI / n, r = i % 2 ? r2 : r1; p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return p; }
  function spokes(c: Ctx, cx: number, cy: number, n: number, r0: number, r1: number, k: string, a0?: number) { for (let i = 0; i < n; i++) { const a = (a0 || 0) + i * TAU / n; line(c, [cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], k); } }
  const badge = (c: Ctx, w: number, h: number, k: string) => circ(c, w / 2, h / 2, 0.36, k, INK);
  const ICONS: Record<string, IconFn> = {
    pit(c, w, h) {
      block(c, 0.06, 0.06, w - 0.12, h - 0.12, MAT.stone, 0.12);
      rect(c, 0.17, 0.17, w - 0.34, h - 0.34, "#07070a", INK, 0.08);
      if (DETAIL && !SKETCH && !PRINT) { rect(c, w - 0.25, 0.2, 0.06, h - 0.4, "#2f3038"); rect(c, 0.2, h - 0.25, w - 0.4, 0.06, "#2f3038"); }
    },
    spike_trap(c, w, h) {
      block(c, 0.07, 0.07, w - 0.14, h - 0.14, MAT.sand, 0.05);
      thin(c, 0.6, () => { for (let y = 0.3; y < h - 0.15; y += 0.4) for (let x = 0.3; x < w - 0.15; x += 0.4) {
        poly(c, [x - 0.1, y + 0.1, x + 0.1, y + 0.1, x, y - 0.15], MAT.iron[1]);
        if (DETAIL) poly(c, [x - 0.1, y + 0.1, x, y + 0.1, x, y - 0.15], MAT.metal[0]);
        poly(c, [x - 0.1, y + 0.1, x + 0.1, y + 0.1, x, y - 0.15], null, INK);
      } });
    },
    pressure_plate(c, w, h) { block(c, 0.08, 0.08, w - 0.16, h - 0.16, MAT.sand, 0.04); thin(c, 0.6, () => { block(c, 0.21, 0.21, w - 0.42, h - 0.42, MAT.stone, 0.03); circ(c, w / 2, h / 2, 0.05, MAT.iron[1], INK); }); },
    lava(c, w, h) {
      const m = Math.min(w, h);
      rect(c, 0.04, 0.04, w - 0.08, h - 0.08, "#c93a12", "#5e1706", 0.2);
      circ(c, w * 0.34, h * 0.38, 0.13 * m, "#ff9a3c"); circ(c, w * 0.66, h * 0.62, 0.1 * m, "#ffd75e");
      if (DETAIL) { circ(c, w * 0.62, h * 0.27, 0.06 * m, "#ffb347"); circ(c, w * 0.3, h * 0.7, 0.05 * m, "#ffd75e"); circ(c, w * 0.34, h * 0.38, 0.06 * m, "#ffe9a0"); }
    },
    poison_gas(c, w, h) {
      const m = Math.min(w, h), a = c.globalAlpha;
      c.globalAlpha = a * 0.62;
      circ(c, w * 0.36, h * 0.46, 0.27 * m, "#7cc45a"); circ(c, w * 0.64, h * 0.4, 0.23 * m, "#a0d977"); circ(c, w * 0.52, h * 0.66, 0.24 * m, "#63ad47");
      c.globalAlpha = a;
      if (DETAIL) { circ(c, w * 0.4, h * 0.42, 0.035 * m, "#2c5a23"); circ(c, w * 0.6, h * 0.56, 0.03 * m, "#2c5a23"); circ(c, w * 0.52, h * 0.3, 0.025 * m, "#2c5a23"); }
    },
    collapsing_floor(c, w, h) {
      c.setLineDash([0.09, 0.07]); rect(c, 0.08, 0.08, w - 0.16, h - 0.16, "rgba(40,30,20,.2)", INK, 0.04); c.setLineDash([]);
      line(c, [w * 0.2, h * 0.25, w * 0.45, h * 0.42, w * 0.38, h * 0.6, w * 0.62, h * 0.78], INK);
      if (DETAIL) { line(c, [w * 0.45, h * 0.42, w * 0.74, h * 0.3], INK); line(c, [w * 0.38, h * 0.6, w * 0.2, h * 0.72], INK); }
    },
    deep_water(c, w, h) {
      rect(c, 0.03, 0.03, w - 0.06, h - 0.06, "#1f4f8a", "#12305a", 0.2);
      if (DETAIL) rect(c, 0.2, 0.2, w - 0.4, h - 0.4, "#173f72", null, 0.15);
      thin(c, 0.8, () => { for (let y = 0.32; y < h - 0.1; y += 0.36) wave(c, 0.18, y, w - 0.36, "#8fc0ee"); });
    },
    table(c, w, h) {
      kBlock(c, 0.07, 0.09, w - 0.14, h - 0.18, MAT.wood, 0.06);
      if (DETAIL) thin(c, 0.45, () => { const s = (h - 0.18) / 3; for (let i = 1; i < 3; i++) line(c, [0.14, 0.09 + s * i, w - 0.15, 0.09 + s * i], MAT.wood[2]); });
    },
    chair(c, w, h) { kBlock(c, 0.22, 0.3, w - 0.44, h - 0.5, MAT.wood, 0.05); kBlock(c, 0.19, 0.14, w - 0.38, 0.17, MAT.woodDk, 0.04); },
    bench(c, w, h) { kBlock(c, 0.05, h / 2 - 0.17, w - 0.1, 0.34, MAT.wood, 0.05); if (DETAIL) thin(c, 0.45, () => line(c, [0.12, h / 2, w - 0.13, h / 2], MAT.wood[2])); },
    bed(c, w, h) {
      kBlock(c, 0.09, 0.05, w - 0.18, h - 0.1, MAT.woodDk, 0.06);
      rect(c, 0.14, 0.1, w - 0.28, h - 0.2, MAT.cloth[1], null, 0.04);
      kBlock(c, 0.14, 0.5, w - 0.28, h - 0.6, MAT.red, 0.04);
      thin(c, 0.7, () => kBlock(c, 0.23, 0.15, w - 0.46, 0.25, MAT.cloth, 0.07));
    },
    chest(c, w, h) {
      kBlock(c, 0.13, 0.2, w - 0.26, h - 0.4, MAT.wood, 0.05);
      if (DETAIL) thin(c, 0.5, () => { kBlock(c, 0.23, 0.225, 0.07, h - 0.45, MAT.iron, 0, 16); kBlock(c, w - 0.3, 0.225, 0.07, h - 0.45, MAT.iron, 0, 16); line(c, [0.15, h / 2 - 0.03, w - 0.15, h / 2 - 0.03], MAT.wood[2]); });
      thin(c, 0.6, () => kBlock(c, w / 2 - 0.07, h / 2 - 0.11, 0.14, 0.17, MAT.gold, 0.02, 8));
    },
    barrel(c, w, h) {
      const r = Math.min(w, h) / 2 - 0.14;
      kDisc(c, w / 2, h / 2, r, MAT.wood);
      if (DETAIL) thin(c, 0.6, () => { kDisc(c, w / 2, h / 2, r * 0.66, MAT.wood, 4 | 16); circ(c, w / 2, h / 2, r * 0.66, null, MAT.wood[2]); circ(c, w / 2 + r * 0.25, h / 2 - r * 0.1, 0.035, MAT.woodDk[2]); });
    },
    crate(c, w, h) {
      kBlock(c, 0.13, 0.13, w - 0.26, h - 0.26, MAT.wood, 0.03);
      if (DETAIL) { thin(c, 0.8, () => { line(c, [0.2, 0.2, w - 0.2, h - 0.2], MAT.wood[2]); line(c, [w - 0.2, 0.2, 0.2, h - 0.2], MAT.wood[2]); rect(c, 0.2, 0.2, w - 0.4, h - 0.4, null, MAT.wood[2]); }); }
    },
    bookshelf(c, w, h) {
      kBlock(c, 0.05, 0.19, w - 0.1, h - 0.38, MAT.woodDk, 0.03);
      const cols = ["#a8424a", "#3f6fa8", "#3f8f4d", "#d7a544", "#7b4fa0"], step = DETAIL ? 0.13 : 0.3, bw = DETAIL ? 0.1 : 0.24; let i = 0;
      for (let x = 0.12; x < w - 0.12 - bw * 0.6; x += step) rect(c, x, 0.27, Math.min(bw, w - 0.11 - x), h - 0.54, cols[i++ % cols.length]);
    },
    altar(c, w, h) { kBlock(c, 0.07, 0.13, w - 0.14, h - 0.26, MAT.stone, 0.04); kBlock(c, w * 0.33, 0.155, w * 0.34, h - 0.31, MAT.red, 0, 16); thin(c, 0.7, () => kDisc(c, w / 2, h / 2, 0.1, MAT.gold, 9)); },
    throne(c, w, h) {
      kBlock(c, 0.19, 0.3, w - 0.38, h - 0.44, MAT.red, 0.05); kBlock(c, 0.13, 0.09, w - 0.26, 0.23, MAT.gold, 0.05);
      thin(c, 0.8, () => { kBlock(c, 0.09, 0.33, 0.13, h - 0.5, MAT.gold, 0.03); kBlock(c, w - 0.22, 0.33, 0.13, h - 0.5, MAT.gold, 0.03); });
    },
    counter(c, w, h) { kBlock(c, 0.04, h / 2 - 0.24, w - 0.08, 0.48, MAT.wood, 0.04); if (DETAIL) thin(c, 0.5, () => line(c, [0.1, h / 2 - 0.1, w - 0.12, h / 2 - 0.1], MAT.wood[0])); },
    market_stall(c, w, h) {
      rect(c, 0.08, 0.08, w - 0.16, h - 0.16, MAT.cloth[1], null, 0.05);
      for (let x = 0.08; x < w - 0.1; x += 0.36) rect(c, x, 0.08, Math.min(0.18, w - 0.08 - x), h - 0.44, MAT.red[1]);
      if (DETAIL && !SKETCH && !PRINT) rect(c, 0.08, h - 0.46, w - 0.16, 0.1, "rgba(0,0,0,.18)");
      rect(c, 0.08, 0.08, w - 0.16, h - 0.16, null, INK, 0.05);
      kBlock(c, 0.08, h - 0.36, w - 0.16, 0.28, MAT.wood, 0.03);
    },
    anvil(c, w, h) {
      const cx = w / 2, cy = h / 2, p = [cx - 0.3, cy - 0.16, cx + 0.18, cy - 0.16, cx + 0.38, cy, cx + 0.18, cy + 0.16, cx - 0.3, cy + 0.16];
      kPoly(c, p, MAT.iron); if (DETAIL) rect(c, cx - 0.24, cy - 0.1, 0.34, 0.12, MAT.metal[1]);
    },
    forge(c, w, h) {
      const m = Math.min(w, h);
      kBlock(c, 0.07, 0.07, w - 0.14, h - 0.14, MAT.stone, 0.06); rect(c, 0.23, 0.23, w - 0.46, h - 0.46, "#24140d", INK, 0.05); fireDisc(c, w / 2, h / 2, 0.2 * m);
    },
    tree(c, w, h) {
      if (IW) return Ink.crown(c, w, h, "tree", SEED);
      const m = Math.min(w, h), cx = w / 2, cy = h / 2;
      kDisc(c, cx - 0.15 * m, cy + 0.12 * m, 0.34 * m, MAT.greenDk); kDisc(c, cx + 0.17 * m, cy + 0.08 * m, 0.32 * m, MAT.green);
      kDisc(c, cx, cy - 0.17 * m, 0.33 * m, MAT.greenLt); if (DETAIL) circ(c, cx, cy, 0.06 * m, MAT.woodDk[2]);
    },
    rocks(c, w, h) {
      const a = [w * 0.14, h * 0.62, w * 0.28, h * 0.3, w * 0.52, h * 0.24, w * 0.62, h * 0.55, w * 0.42, h * 0.74], b = [w * 0.55, h * 0.7, w * 0.66, h * 0.46, w * 0.86, h * 0.52, w * 0.88, h * 0.76, w * 0.68, h * 0.84];
      if (PRINT || SKETCH) poly(c, a, MAT.stone[1]); else { const bb = bbox(a); lightFill(c, (s) => pathPts(c, a, true, s), 0, bb[0], bb[1], bb[2], bb[3], MAT.stone[1], LX, LY); }
      if (DETAIL && !SKETCH && !PRINT) { c.save(); pathPts(c, a, true, 0); c.clip(); kPoly(c, [w * 0.14, h * 0.62, w * 0.28, h * 0.3, w * 0.52, h * 0.24, w * 0.36, h * 0.5], [0, MAT.stone[-0.5 * LX - 0.85 * LY < 0 ? 0 : 2]], 16); kPoly(c, [w * 0.62, h * 0.55, w * 0.42, h * 0.74, w * 0.36, h * 0.5], [0, MAT.stone[0.4 * LX + 0.9 * LY < 0 ? 0 : 2]], 16); c.restore(); }
      poly(c, a, null, INK); kPoly(c, b, [0, MAT.stone[0]]);
    },
    cliff_edge(c, w, h) {
      rect(c, 0.02, h * 0.35, w - 0.04, h * 0.5, "rgba(0,0,0,.28)");
      thin(c, 0.75, () => { for (let x = 0.12; x < w - 0.03; x += 0.18) line(c, [x, h * 0.35, x - 0.06, h * 0.35 + 0.3], INK); });
      thin(c, 1.8, () => line(c, [0.02, h * 0.35, w - 0.02, h * 0.35], INK));
    },
    torch(c, w, h) { bar(c, w / 2, h / 2 + 0.04, w / 2, h / 2 + 0.3, 0.07, MAT.woodDk); flame(c, w / 2, h / 2 - 0.04, 0.16); },
    brazier(c, w, h) { kDisc(c, w / 2, h / 2, 0.31, MAT.iron); fireDisc(c, w / 2, h / 2, 0.2); },
    campfire(c, w, h) {
      const cx = w / 2, cy = h / 2;
      if (DETAIL) thin(c, 0.6, () => { for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + 0.3; circ(c, cx + Math.cos(a) * 0.36, cy + Math.sin(a) * 0.36, 0.055, MAT.stone[1], INK); } });
      bar(c, cx - 0.24, cy + 0.18, cx + 0.24, cy - 0.18, 0.09, MAT.woodDk); bar(c, cx - 0.24, cy - 0.18, cx + 0.24, cy + 0.18, 0.09, MAT.woodDk);
      flame(c, cx, cy + 0.03, 0.15);
    },
    lantern(c, w, h) {
      const cx = w / 2, cy = h / 2;
      thin(c, 0.8, () => { c.beginPath(); c.arc(cx, cy - 0.16, 0.09, Math.PI, 0); c.strokeStyle = INK; c.stroke(); });
      block(c, cx - 0.14, cy - 0.14, 0.28, 0.32, MAT.glow, 0.04); kBlock(c, cx - 0.1, cy - 0.2, 0.2, 0.07, MAT.iron, 0.02);
      if (DETAIL) thin(c, 0.6, () => { line(c, [cx, cy - 0.13, cx, cy + 0.17], INK); line(c, [cx - 0.13, cy + 0.02, cx + 0.13, cy + 0.02], INK); });
    },
    mast(c, w, h) { const m = Math.min(w, h), cx = w / 2, cy = h / 2; kBar(c, 0.07, cy, w - 0.07, cy, 0.08, MAT.woodDk); kDisc(c, cx, cy, 0.3 * m, MAT.wood, 0); kDisc(c, cx, cy, 0.14 * m, MAT.woodDk, 0); },
    wheel(c, w, h) {
      const m = Math.min(w, h), cx = w / 2, cy = h / 2, r = 0.29 * m;
      thin(c, 0.9, () => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(c, [cx, cy, cx + Math.cos(a) * (r + 0.11), cy + Math.sin(a) * (r + 0.11)], MAT.woodDk[2]); } });
      kRing(c, cx, cy, r, 0.075, MAT.wood); thin(c, 0.7, () => kDisc(c, cx, cy, 0.08, MAT.gold));
    },
    cannon(c, w, h) {
      const cx = w / 2, p = [cx - 0.14, h - 0.3, cx - 0.09, 0.16, cx + 0.09, 0.16, cx + 0.14, h - 0.3];
      thin(c, 0.8, () => { kBlock(c, cx - 0.32, h - 0.64, 0.12, 0.38, MAT.woodDk, 0.03); kBlock(c, cx + 0.2, h - 0.64, 0.12, 0.38, MAT.woodDk, 0.03); });
      kBlock(c, cx - 0.2, h - 0.72, 0.4, 0.54, MAT.wood, 0.04);
      kPoly(c, p, MAT.iron, 2);
      thin(c, 0.8, () => rect(c, cx - 0.12, 0.1, 0.24, 0.1, MAT.iron[2], INK, 0.02));
    },
    rigging(c, w, h) {
      thin(c, 0.7, () => { for (let x = 0.2; x < w - 0.1; x += 0.27) line(c, [x, 0.08, x, h - 0.08], "#d2c193"); for (let y = 0.2; y < h - 0.1; y += 0.27) line(c, [0.08, y, w - 0.08, y], "#d2c193"); });
      thin(c, 1.3, () => rect(c, 0.08, 0.08, w - 0.16, h - 0.16, null, "#8f7a4a", 0.04));
    },
    gangplank(c, w, h) { block(c, 0.17, 0.03, w - 0.34, h - 0.06, MAT.wood, 0.03); thin(c, 0.8, () => { for (let y = 0.25; y < h - 0.1; y += 0.3) line(c, [0.2, y, w - 0.2, y], MAT.woodDk[1]); }); },
    hatch(c, w, h) {
      block(c, 0.09, 0.09, w - 0.18, h - 0.18, MAT.woodDk, 0.04);
      const st = DETAIL ? 0.16 : 0.3;
      for (let x = 0.26; x < w - 0.15; x += st) line(c, [x, 0.15, x, h - 0.15], MAT.wood[0]);
      for (let y = 0.26; y < h - 0.15; y += st) line(c, [0.15, y, w - 0.15, y], MAT.wood[0]);
    },
    stairs_up(c, w, h) { stairs(c, w, h, true); },
    stairs_down(c, w, h) { stairs(c, w, h, false); },
    ladder(c, w, h) {
      for (let y = 0.22; y < h - 0.12; y += 0.19) bar(c, w * 0.3, y, w * 0.7, y, 0.045, MAT.wood);
      bar(c, w * 0.3, 0.09, w * 0.3, h - 0.09, 0.06, MAT.woodDk); bar(c, w * 0.7, 0.09, w * 0.7, h - 0.09, 0.06, MAT.woodDk);
    },
    trapdoor(c, w, h) {
      block(c, 0.11, 0.11, w - 0.22, h - 0.22, MAT.wood, 0.03);
      if (DETAIL) thin(c, 0.5, () => line(c, [w / 2, 0.14, w / 2, h - 0.15], MAT.wood[2]));
      thin(c, 0.7, () => { block(c, 0.2, 0.06, 0.15, 0.1, MAT.iron, 0.02); block(c, w - 0.35, 0.06, 0.15, 0.1, MAT.iron, 0.02); });
      ring(c, w / 2, h * 0.67, 0.075, 0.03, MAT.iron);
    },
    portal(c, w, h) {
      const m = Math.min(w, h), cx = w / 2, cy = h / 2, a = c.globalAlpha, lw = c.lineWidth;
      c.globalAlpha = a * 0.4; circ(c, cx, cy, 0.45 * m, "#8b55d6"); c.globalAlpha = a;
      c.lineWidth = 0.07; circ(c, cx, cy, 0.36 * m, null, "#b58cff");
      c.lineWidth = 0.04; circ(c, cx, cy, 0.23 * m, null, "#e0d0ff"); circ(c, cx, cy, 0.09 * m, "#f4eaff"); c.lineWidth = lw;
    },
    note_pin(c, w, h) { const cx = w / 2, cy = h / 2; poly(c, [cx - 0.15, cy - 0.02, cx + 0.15, cy - 0.02, cx, cy + 0.36], "#f2c94c", INK); circ(c, cx, cy - 0.1, 0.21, "#f2c94c", INK); circ(c, cx, cy - 0.1, 0.07, INK); },
    monster_spawn(c, w, h) {
      const cx = w / 2, cy = h / 2;
      if (PRINT) {
        // Print: a pink face with a heavy near-black outline and black eyes, so a monster spawn stands out on white paper.
        const lw = c.lineWidth, face = (build: () => void) => { build(); c.fillStyle = "#e6b0aa"; c.fill(); c.strokeStyle = "#161616"; c.stroke(); };
        c.lineWidth = lw * 1.8;
        face(() => pathPts(c, [cx - 0.32, cy - 0.36, cx - 0.1, cy - 0.2, cx - 0.27, cy - 0.04], true, 0));
        face(() => pathPts(c, [cx + 0.32, cy - 0.36, cx + 0.1, cy - 0.2, cx + 0.27, cy - 0.04], true, 0));
        face(() => circPath(c, cx, cy + 0.03, 0.28, 0));
        c.fillStyle = "#161616"; circPath(c, cx - 0.1, cy - 0.02, 0.055, 0); c.fill(); circPath(c, cx + 0.1, cy - 0.02, 0.055, 0); c.fill();
        c.lineWidth = lw; if (DETAIL) thin(c, 0.8, () => { pathPts(c, [cx - 0.13, cy + 0.15, cx - 0.045, cy + 0.11, cx + 0.045, cy + 0.15, cx + 0.13, cy + 0.11], false, 0); c.strokeStyle = "#161616"; c.stroke(); });
        return;
      }
      poly(c,[cx - 0.32, cy - 0.36, cx - 0.1, cy - 0.2, cx - 0.27, cy - 0.04], "#c0392b", INK); poly(c, [cx + 0.32, cy - 0.36, cx + 0.1, cy - 0.2, cx + 0.27, cy - 0.04], "#c0392b", INK);
      circ(c, cx, cy + 0.03, 0.28, "#c0392b", INK); circ(c, cx - 0.1, cy - 0.02, 0.055, "#f6f2e8"); circ(c, cx + 0.1, cy - 0.02, 0.055, "#f6f2e8");
      if (DETAIL) thin(c, 0.8, () => line(c, [cx - 0.13, cy + 0.15, cx - 0.045, cy + 0.11, cx + 0.045, cy + 0.15, cx + 0.13, cy + 0.11], "#f6f2e8"));
    },
    treasure(c, w, h) {
      const cx = w / 2, cy = h / 2;
      poly(c, [cx - 0.16, cy - 0.28, cx + 0.16, cy - 0.28, cx + 0.32, cy - 0.08, cx, cy + 0.32, cx - 0.32, cy - 0.08], "#f2c94c", INK);
      if (DETAIL) thin(c, 0.6, () => { line(c, [cx - 0.32, cy - 0.08, cx + 0.32, cy - 0.08], INK); line(c, [cx - 0.16, cy - 0.28, cx, cy + 0.32, cx + 0.16, cy - 0.28], INK); });
    },
    player_start(c, w, h) { const cx = w / 2, cy = h / 2; circ(c, cx, cy, 0.37, "#1f9d55", INK); poly(c, [cx, cy - 0.25, cx + 0.19, cy + 0.17, cx, cy + 0.07, cx - 0.19, cy + 0.17], "#f6f2e8", INK); },
    round_table(c, w, h) { const m = Math.min(w, h); kDisc(c, w / 2, h / 2, m / 2 - 0.16, MAT.wood, 0); if (DETAIL) thin(c, 0.5, () => circ(c, w / 2, h / 2, m / 2 - 0.36, null, MAT.wood[2])); },
    stool(c, w, h) { kDisc(c, w / 2, h / 2, 0.21, MAT.wood, 0); },
    desk(c, w, h) { kBlock(c, 0.06, 0.14, w - 0.12, h - 0.28, MAT.woodDk); rect(c, w * 0.18, 0.28, 0.36, h - 0.56, "#f3ecd6", INK); circ(c, w - 0.34, h / 2 - 0.06, 0.07, "#2a2a33", INK); if (DETAIL) thin(c, 0.5, () => { line(c, [w * 0.18 + 0.07, 0.4, w * 0.18 + 0.29, 0.4], INK); line(c, [w * 0.18 + 0.07, 0.5, w * 0.18 + 0.25, 0.5], INK); }); },
    wardrobe(c, w, h) { kBlock(c, 0.05, 0.16, w - 0.1, h - 0.32, MAT.woodDk); thin(c, 0.6, () => line(c, [w / 2, 0.16, w / 2, h - 0.16], INK)); circ(c, w / 2 - 0.1, h - 0.27, 0.035, MAT.gold[1]); circ(c, w / 2 + 0.1, h - 0.27, 0.035, MAT.gold[1]); },
    cupboard(c, w, h) { kBlock(c, 0.1, 0.12, w - 0.2, h - 0.24, MAT.wood); thin(c, 0.6, () => line(c, [0.1, h / 2, w - 0.1, h / 2], INK)); circ(c, 0.32, 0.31, 0.07, "#6fa8e0", INK); circ(c, 0.56, 0.31, 0.07, "#d06f6f", INK); circ(c, 0.44, 0.69, 0.08, "#8fd08a", INK); circ(c, 0.7, 0.69, 0.06, "#e6b53c", INK); },
    fireplace(c, w, h) { kBlock(c, 0.04, 0.05, w - 0.08, h - 0.32, MAT.stone); rect(c, 0.32, 0.18, w - 0.64, h - 0.45, "#2a1a12", INK); fireDisc(c, w / 2, h * 0.4, 0.17); rect(c, 0.2, h - 0.3, w - 0.4, 0.14, MAT.stone[2], INK, 0.03); },
    cauldron(c, w, h) { kDisc(c, w / 2, h / 2, 0.33, MAT.iron); kDisc(c, w / 2, h / 2, 0.23, [0, "#5fae5a"], 5 | 32); circ(c, w / 2 - 0.08, h / 2 - 0.05, 0.05, "#a8e08f"); circ(c, w / 2 + 0.09, h / 2 + 0.06, 0.035, "#a8e08f"); },
    keg_rack(c, w, h) { kBlock(c, 0.04, h / 2 + 0.1, w - 0.08, 0.2, MAT.woodDk); for (let i = 0; i < Math.round(w); i++) { const x = 0.5 + i; kDisc(c, x, h / 2 - 0.04, 0.3, MAT.wood); thin(c, 0.6, () => circ(c, x, h / 2 - 0.04, 0.19, null, INK)); circ(c, x, h / 2 + 0.08, 0.05, MAT.metal[1], INK); } },
    weapon_rack(c, w, h) { kBlock(c, 0.05, h / 2 - 0.1, w - 0.1, 0.2, MAT.woodDk); for (let i = 0; i < 4; i++) { const x = 0.3 + i * (w - 0.6) / 3; bar(c, x, 0.12, x, h - 0.2, 0.045, MAT.metal); line(c, [x - 0.08, h - 0.3, x + 0.08, h - 0.3], INK); circ(c, x, h - 0.16, 0.04, MAT.gold[1], INK); } },
    armor_stand(c, w, h) { kBlock(c, w / 2 - 0.32, h / 2 - 0.09, 0.64, 0.2, MAT.metal, 0.09); kDisc(c, w / 2, h / 2 + 0.02, 0.2, MAT.metal); circ(c, w / 2, h / 2 - 0.04, 0.1, MAT.iron[1], INK); },
    workbench(c, w, h) { kBlock(c, 0.05, 0.12, w - 0.1, h - 0.24, MAT.wood); bar(c, 0.32, 0.36, 0.62, 0.62, 0.05, MAT.woodDk); kBlock(c, 0.52, 0.52, 0.22, 0.14, MAT.metal, 0.02); bar(c, w - 0.8, 0.34, w - 0.3, 0.34, 0.04, MAT.metal); circ(c, w - 0.45, 0.62, 0.07, MAT.iron[1], INK); },
    bunk_bed(c, w, h) { kBlock(c, 0.08, 0.04, w - 0.16, h - 0.08, MAT.woodDk); rect(c, 0.16, 0.12, w - 0.32, 0.3, MAT.cloth[1], INK, 0.05); rect(c, 0.16, 0.5, w - 0.32, h - 0.64, "#5a7fa8", INK, 0.04); thin(c, 0.7, () => { for (let y = 0.7; y < h - 0.2; y += 0.22) line(c, [w - 0.16, y, w - 0.04, y], INK); }); },
    bedroll(c, w, h) { rect(c, 0.2, 0.12, w - 0.4, h - 0.24, "#8a6f4a", INK, 0.14); rect(c, 0.2, 0.12, w - 0.4, 0.34, MAT.cloth[1], INK, 0.12); thin(c, 0.6, () => line(c, [0.2, h - 0.4, w - 0.2, h - 0.4], INK)); },
    sacks(c, w, h) { kDisc(c, 0.36, 0.4, 0.22, MAT.sand); kDisc(c, 0.65, 0.5, 0.2, MAT.sand); kDisc(c, 0.45, 0.68, 0.19, MAT.sand); thin(c, 0.6, () => { line(c, [0.3, 0.36, 0.42, 0.44], INK); line(c, [0.6, 0.46, 0.7, 0.54], INK); }); },
    urn(c, w, h) { kDisc(c, w / 2, h / 2, 0.27, MAT.clay); circ(c, w / 2, h / 2, 0.13, "#2a1a12", INK); },
    coffin(c, w, h) { const p = [w * 0.32, 0.06, w * 0.68, 0.06, w * 0.84, h * 0.28, w * 0.68, h - 0.06, w * 0.32, h - 0.06, w * 0.16, h * 0.28]; kPoly(c, p, MAT.woodDk); if (DETAIL) thin(c, 0.7, () => { line(c, [w / 2, h * 0.2, w / 2, h * 0.62], MAT.woodDk[0]); line(c, [w * 0.36, h * 0.32, w * 0.64, h * 0.32], MAT.woodDk[0]); }); },
    sarcophagus(c, w, h) { kBlock(c, 0.12, 0.05, w - 0.24, h - 0.1, MAT.stone); kBlock(c, 0.22, 0.16, w - 0.44, h - 0.32, MAT.sand, 0.12, 2 | 8); circ(c, w / 2, 0.36, 0.11, MAT.sand[0], INK); },
    lectern(c, w, h) { kBlock(c, 0.2, 0.26, w - 0.4, h - 0.44, MAT.woodDk); rect(c, 0.24, 0.3, w - 0.48, 0.32, "#f3ecd6", INK); thin(c, 0.6, () => line(c, [w / 2, 0.3, w / 2, 0.62], INK)); },
    alchemy_table(c, w, h) { kBlock(c, 0.05, 0.14, w - 0.1, h - 0.28, MAT.woodDk); circ(c, 0.38, 0.5, 0.12, "#6fd08a", INK); circ(c, 0.74, 0.42, 0.09, "#d06fb8", INK); circ(c, w - 0.72, 0.56, 0.11, "#6fa8e0", INK); rect(c, w - 0.5, 0.3, 0.26, 0.34, "#f3ecd6", INK); },
    cage(c, w, h) { rect(c, 0.12, 0.12, w - 0.24, h - 0.24, "rgba(0,0,0,.3)", INK, 0.04); for (let i = 0; i < 4; i++) { const x = 0.24 + i * (w - 0.48) / 3; line(c, [x, 0.12, x, h - 0.12], MAT.metal[1]); } line(c, [0.12, h / 2, w - 0.12, h / 2], MAT.metal[1]); rect(c, 0.12, 0.12, w - 0.24, h - 0.24, null, INK, 0.04); },
    pedestal(c, w, h) { kBlock(c, 0.2, 0.2, w - 0.4, h - 0.4, MAT.stone); kBlock(c, 0.3, 0.3, w - 0.6, h - 0.6, MAT.sand, 0.05, 8); },
    lever(c, w, h) { kBlock(c, 0.3, 0.38, 0.4, 0.26, MAT.iron); kBar(c, 0.5, 0.5, 0.72, 0.28, 0.07, MAT.woodDk); kDisc(c, 0.72, 0.28, 0.08, MAT.red, 1 | 32); },
    shackles(c, w, h) { thin(c, 1.2, () => { line(c, [0.5, 0.08, 0.5, 0.42, 0.36, 0.52], MAT.iron[1]); line(c, [0.5, 0.42, 0.64, 0.52], MAT.iron[1]); }); ring(c, 0.33, 0.62, 0.1, 0.05, MAT.iron); ring(c, 0.67, 0.62, 0.1, 0.05, MAT.iron); },
    treasure_pile(c, w, h) { kDisc(c, w / 2, h / 2 + 0.04, 0.32, MAT.gold); circ(c, 0.36, 0.44, 0.06, MAT.gold[0], INK); circ(c, 0.6, 0.62, 0.06, MAT.gold[0], INK); circ(c, 0.62, 0.4, 0.05, MAT.gold[0], INK); poly(c, [0.44, 0.52, 0.52, 0.44, 0.6, 0.52, 0.52, 0.62], "#d9435a", INK); },
    rug(c, w, h) { rect(c, 0.12, 0.12, w - 0.24, h - 0.24, MAT.red[1], INK, 0.04); thin(c, 0.9, () => rect(c, 0.24, 0.24, w - 0.48, h - 0.48, null, MAT.gold[1])); poly(c, [w / 2, h / 2 - 0.34, w / 2 + 0.26, h / 2, w / 2, h / 2 + 0.34, w / 2 - 0.26, h / 2], MAT.gold[1]); },
    round_rug(c, w, h) { const m = Math.min(w, h); circ(c, w / 2, h / 2, m / 2 - 0.12, "#4f6fa0", INK); thin(c, 0.9, () => circ(c, w / 2, h / 2, m / 2 - 0.28, null, MAT.gold[1])); circ(c, w / 2, h / 2, 0.2, MAT.red[1]); },
    banner(c, w, h) { kBar(c, 0.18, 0.3, 0.82, 0.3, 0.06, MAT.woodDk); kPoly(c, [0.26, 0.3, 0.74, 0.3, 0.74, 0.8, 0.5, 0.66, 0.26, 0.8], MAT.red); kDisc(c, 0.5, 0.46, 0.08, MAT.gold, 16); },
    ritual_circle(c, w, h) { const m = Math.min(w, h), cx = w / 2, cy = h / 2, k = "#b05cff"; circ(c, cx, cy, m / 2 - 0.1, "rgba(150,80,255,.14)", k); circ(c, cx, cy, m / 2 - 0.22, null, k); thin(c, 0.8, () => poly(c, starPts(cx, cy, 5, m / 2 - 0.22, (m / 2 - 0.22) * 0.38, -Math.PI / 2), null, k)); circ(c, cx, cy, 0.06, "#e6ccff"); },
    bloodstain(c, w, h) { const k = "#7a1420"; circ(c, 0.5, 0.52, 0.2, k); circ(c, 0.32, 0.4, 0.1, k); circ(c, 0.68, 0.64, 0.09, k); circ(c, 0.7, 0.34, 0.05, k); circ(c, 0.28, 0.7, 0.04, k); },
    bones(c, w, h) { bar(c, 0.24, 0.3, 0.7, 0.6, 0.05, MAT.bone); bar(c, 0.28, 0.66, 0.66, 0.32, 0.05, MAT.bone); disc(c, 0.52, 0.74, 0.11, MAT.bone); circ(c, 0.48, 0.73, 0.025, INK); circ(c, 0.56, 0.73, 0.025, INK); },
    cobweb(c, w, h) { const k = "#dfe2ea"; thin(c, 0.6, () => { for (let i = 0; i <= 4; i++) { const a = i * Math.PI / 8; line(c, [0.08, 0.08, 0.08 + Math.cos(a) * 0.84, 0.08 + Math.sin(a) * 0.84], k); } for (const r of [0.28, 0.52, 0.76]) { const p = []; for (let i = 0; i <= 4; i++) { const a = i * Math.PI / 8; p.push(0.08 + Math.cos(a) * r, 0.08 + Math.sin(a) * r); } line(c, p, k); } }); },
    flowers(c, w, h) { const ks = ["#e86a8a", "#f2c94c", "#b98cf0", "#f6f2e8", "#e86a8a"], ps = [0.26, 0.3, 0.66, 0.24, 0.46, 0.52, 0.24, 0.72, 0.72, 0.68]; for (let i = 0; i < 5; i++) { circ(c, ps[i * 2] + 0.04, ps[i * 2 + 1] + 0.05, 0.05, MAT.green[1]); circ(c, ps[i * 2], ps[i * 2 + 1], 0.07, ks[i], INK); circ(c, ps[i * 2], ps[i * 2 + 1], 0.022, "#7a4f1c"); } },
    lily_pads(c, w, h) { for (const [x, y, r] of [[0.34, 0.36, 0.2], [0.66, 0.58, 0.17], [0.36, 0.72, 0.12]]) { circ(c, x, y, r, MAT.green[1], INK); thin(c, 0.6, () => line(c, [x, y, x + r, y - r * 0.3], INK)); } circ(c, 0.68, 0.3, 0.07, "#f5b6d0", INK); },
    rail_track(c, w, h) { for (let y = 0.1; y < h; y += 0.3) rect(c, 0.16, y, w - 0.32, 0.1, MAT.woodDk[1], INK); bar(c, 0.32, 0.02, 0.32, h - 0.02, 0.05, MAT.iron); bar(c, w - 0.32, 0.02, w - 0.32, h - 0.02, 0.05, MAT.iron); },
    tracks(c, w, h) { c.save(); c.globalAlpha *= 0.6; for (let i = 0; i < 4; i++) { const y = 0.25 + i * (h - 0.5) / 3, x = i % 2 ? 0.62 : 0.38; c.beginPath(); c.ellipse(x, y, 0.07, 0.12, 0, 0, TAU); c.fillStyle = col("#3a2c1c"); c.fill(); if (PRINT) { c.strokeStyle = INK; c.stroke(); } } c.restore(); },
    well(c, w, h) { kDisc(c, w / 2, h / 2, 0.38, MAT.stone); kDisc(c, w / 2, h / 2, 0.22, [0, "#2c5a80"], 5 | 32); bar(c, 0.12, h / 2, w - 0.12, h / 2, 0.05, MAT.woodDk); },
    fountain(c, w, h) { const m = Math.min(w, h); kDisc(c, w / 2, h / 2, m / 2 - 0.1, MAT.stone); kDisc(c, w / 2, h / 2, m / 2 - 0.28, [0, "#6fb4e0"], 5 | 32); if (DETAIL) thin(c, 0.6, () => circ(c, w / 2, h / 2, m / 2 - 0.5, null, "#d8f0ff")); kDisc(c, w / 2, h / 2, 0.2, MAT.stone); circ(c, w / 2, h / 2, 0.08, "#d8f0ff", INK); },
    statue(c, w, h) { kBlock(c, 0.16, 0.16, w - 0.32, h - 0.32, MAT.stone, 0.04); kDisc(c, w / 2, h / 2 + 0.03, 0.2, MAT.sand, 9); kDisc(c, w / 2, h / 2 - 0.03, 0.09, [0, MAT.sand[0]], 9 | 32); },
    pillar(c, w, h) { kBlock(c, 0.12, 0.12, w - 0.24, h - 0.24, MAT.stone, 0.04); kDisc(c, w / 2, h / 2, 0.28, MAT.stone); },
    obelisk(c, w, h) { const p = [w * 0.5, h * 0.1, w * 0.84, h * 0.46, w * 0.62, h * 0.9, w * 0.3, h * 0.84, w * 0.16, h * 0.42]; if (PRINT || SKETCH) poly(c, p, MAT.stone[1]); else { const bb = bbox(p); lightFill(c, (s) => pathPts(c, p, true, s), 0, bb[0], bb[1], bb[2], bb[3], MAT.stone[1], LX, LY); } if (DETAIL && !SKETCH && !PRINT) { c.save(); pathPts(c, p, true, 0); c.clip(); kPoly(c, [w * 0.5, h * 0.1, w * 0.5, h * 0.5, w * 0.16, h * 0.42], [0, MAT.stone[-0.6 * LX - 0.4 * LY < 0 ? 0 : 2]], 16); c.restore(); } poly(c, p, null, INK); thin(c, 0.6, () => { line(c, [w * 0.44, h * 0.56, w * 0.58, h * 0.56], INK); line(c, [w * 0.5, h * 0.5, w * 0.5, h * 0.68], INK); }); },
    gravestone(c, w, h) { rect(c, 0.3, 0.52, w - 0.6, h - 0.6, "#6a5a44", null, 0.1); kBlock(c, 0.26, 0.12, w - 0.52, 0.5, MAT.stone, 0.2); thin(c, 0.8, () => { line(c, [w / 2, 0.22, w / 2, 0.48], MAT.stone[2]); line(c, [w / 2 - 0.1, 0.31, w / 2 + 0.1, 0.31], MAT.stone[2]); }); },
    fence(c, w, h) { kBar(c, 0.08, h / 2 - 0.05, w - 0.08, h / 2 - 0.05, 0.05, MAT.wood); kBar(c, 0.08, h / 2 + 0.07, w - 0.08, h / 2 + 0.07, 0.05, MAT.wood); const n = Math.max(1, Math.round(w * 1.5)); for (let i = 0; i <= n; i++) { const x = 0.12 + i * (w - 0.24) / n; kBlock(c, x - 0.06, h / 2 - 0.13, 0.12, 0.28, MAT.woodDk, 0.03); } },
    hedge(c, w, h) { kBlock(c, 0.04, 0.2, w - 0.08, h - 0.4, MAT.greenDk, 0.2); let i = 0; for (let x = 0.3; x < w - 0.1; x += 0.36) circ(c, x, h / 2 + (i++ % 2 ? 0.06 : -0.06), 0.13, MAT.green[1]); },
    palisade(c, w, h) { const n = Math.round(w * 3); for (let i = 0; i < n; i++) kDisc(c, (i + 0.5) * w / n, h / 2, w / n / 2 + 0.01, MAT.woodDk); },
    bridge(c, w, h) { block(c, 0.08, 0.02, w - 0.16, h - 0.04, MAT.wood, 0.02); thin(c, 0.6, () => { for (let y = 0.22; y < h - 0.05; y += 0.2) line(c, [0.1, y, w - 0.1, y], INK); }); bar(c, 0.1, 0.05, 0.1, h - 0.05, 0.06, MAT.woodDk); bar(c, w - 0.1, 0.05, w - 0.1, h - 0.05, 0.06, MAT.woodDk); },
    signpost(c, w, h) { kPoly(c, [0.4, 0.36, 0.76, 0.36, 0.88, 0.48, 0.76, 0.6, 0.4, 0.6], MAT.wood); kDisc(c, 0.4, 0.48, 0.1, MAT.woodDk, 0); },
    tent(c, w, h) {
      const a = [0.1, 0.12, w - 0.1, 0.12, w - 0.1, h - 0.12, 0.1, h - 0.12], lit = LX > 0; // the slope that faces the lamp takes the lit tone
      kPoly(c, [0.1, 0.12, w / 2, 0.12, w / 2, h - 0.12, 0.1, h - 0.12], [0, MAT.sand[lit ? 1 : 2]]); kPoly(c, [w / 2, 0.12, w - 0.1, 0.12, w - 0.1, h - 0.12, w / 2, h - 0.12], [0, MAT.sand[lit ? 2 : 1]]);
      line(c, [w / 2, 0.12, w / 2, h - 0.12], INK); poly(c, [w / 2 - 0.2, h - 0.12, w / 2, h - 0.5, w / 2 + 0.2, h - 0.12], "#3a2c1c", INK);
    },
    cart(c, w, h) { kBar(c, w / 2 - 0.3, 0.7, w / 2 - 0.3, 0.08, 0.06, MAT.woodDk); kBar(c, w / 2 + 0.3, 0.7, w / 2 + 0.3, 0.08, 0.06, MAT.woodDk); for (const x of [0.14, w - 0.34]) for (const y of [0.9, h - 0.8]) kBlock(c, x, y, 0.2, 0.56, MAT.woodDk, 0.07); kBlock(c, 0.32, 0.6, w - 0.64, h - 0.76, MAT.wood); thin(c, 0.6, () => { for (let x = 0.6; x < w - 0.4; x += 0.28) line(c, [x, 0.6, x, h - 0.16], INK); }); },
    hay_bale(c, w, h) { kBlock(c, 0.12, 0.2, w - 0.24, h - 0.4, MAT.hay, 0.08, 2); thin(c, 0.8, () => { line(c, [0.36, 0.2, 0.36, h - 0.2], MAT.hay[2]); line(c, [0.64, 0.2, 0.64, h - 0.2], MAT.hay[2]); }); },
    trough(c, w, h) { kBlock(c, 0.06, 0.26, w - 0.12, h - 0.52, MAT.woodDk); kBlock(c, 0.15, 0.35, w - 0.3, h - 0.7, [0, "#5d9ad0"], 0, 4 | 32); },
    scarecrow(c, w, h) { kBar(c, 0.12, 0.5, 0.88, 0.5, 0.08, MAT.woodDk); kBlock(c, 0.34, 0.38, 0.32, 0.26, MAT.red, 0.05); kDisc(c, 0.5, 0.5, 0.17, MAT.hay); circ(c, 0.5, 0.5, 0.08, MAT.hay[2], INK); },
    hitching_post(c, w, h) { kBar(c, 0.2, h / 2, w - 0.2, h / 2, 0.07, MAT.wood); kDisc(c, 0.2, h / 2, 0.11, MAT.woodDk, 0); kDisc(c, w - 0.2, h / 2, 0.11, MAT.woodDk, 0); },
    archery_target(c, w, h) { kBar(c, 0.24, 0.84, 0.76, 0.84, 0.05, MAT.woodDk); kDisc(c, 0.5, 0.48, 0.32, [0, "#f3ecd6"], 32); circ(c, 0.5, 0.48, 0.22, MAT.red[1], INK); circ(c, 0.5, 0.48, 0.12, "#f3ecd6", INK); circ(c, 0.5, 0.48, 0.05, MAT.gold[1], INK); },
    training_dummy(c, w, h) { kBar(c, 0.16, 0.5, 0.84, 0.5, 0.09, MAT.wood); kDisc(c, 0.5, 0.5, 0.2, MAT.hay); circ(c, 0.5, 0.5, 0.07, MAT.red[1], INK); },
    ballista(c, w, h) { kBlock(c, w / 2 - 0.2, 0.4, 0.4, h - 0.6, MAT.wood); thin(c, 0.7, () => line(c, [0.2, 0.66, w / 2, h - 0.36, w - 0.2, 0.66], "#d2c193")); kBar(c, 0.2, 0.66, w / 2, 0.5, 0.09, MAT.woodDk); kBar(c, w - 0.2, 0.66, w / 2, 0.5, 0.09, MAT.woodDk); kBar(c, w / 2, 0.14, w / 2, h - 0.4, 0.05, MAT.metal); kPoly(c, [w / 2 - 0.1, 0.26, w / 2, 0.06, w / 2 + 0.1, 0.26], MAT.metal); },
    mine_cart(c, w, h) { kBlock(c, 0.16, 0.14, w - 0.32, h - 0.28, MAT.iron); kBlock(c, 0.25, 0.23, w - 0.5, h - 0.46, [0, "#6b5a48"], 0, 4 | 32); circ(c, 0.42, 0.42, 0.07, MAT.stone[1], INK); circ(c, 0.6, 0.56, 0.08, MAT.stone[1], INK); circ(c, 0.56, 0.36, 0.04, MAT.gold[1]); },
    ore_pile(c, w, h) { kPoly(c, [0.16, 0.7, 0.3, 0.36, 0.52, 0.26, 0.66, 0.56, 0.46, 0.8], MAT.dark); kPoly(c, [0.5, 0.78, 0.62, 0.48, 0.84, 0.54, 0.86, 0.78, 0.66, 0.86], [0, MAT.dark[0]]); circ(c, 0.36, 0.5, 0.045, MAT.gold[1]); circ(c, 0.5, 0.4, 0.035, MAT.gold[0]); circ(c, 0.72, 0.64, 0.045, MAT.gold[1]); },
    totem(c, w, h) { kBlock(c, 0.1, 0.4, 0.8, 0.2, MAT.wood, 0.05); kDisc(c, 0.5, 0.5, 0.26, MAT.woodDk); circ(c, 0.41, 0.46, 0.055, "#f6f2e8", INK); circ(c, 0.59, 0.46, 0.055, "#f6f2e8", INK); thin(c, 0.9, () => line(c, [0.4, 0.62, 0.6, 0.62], MAT.red[0])); },
    shrine(c, w, h) { kBlock(c, 0.2, 0.2, 0.6, 0.6, MAT.stone, 0.06); kPoly(c, [0.5, 0.26, 0.74, 0.5, 0.5, 0.74, 0.26, 0.5], MAT.sand); fireDisc(c, 0.5, 0.5, 0.09); },
    basin(c, w, h) { kDisc(c, w / 2, h / 2, 0.32, MAT.stone); kDisc(c, w / 2, h / 2, 0.21, [0, "#8fc8ea"], 5 | 32); },
    pine_tree(c, w, h) { if (IW) return Ink.crown(c, w, h, "pine", SEED); const m = Math.min(w, h), cx = w / 2, cy = h / 2; kPoly(c, starPts(cx, cy, 8, 0.47 * m, 0.3 * m, 0.2), [0, MAT.greenDk[2]], 1); kPoly(c, starPts(cx, cy, 8, 0.32 * m, 0.18 * m, 0.6), [0, MAT.greenDk[1]], 16); kPoly(c, starPts(cx, cy, 6, 0.17 * m, 0.09 * m, 0.1), [0, MAT.greenDk[0]], 16); },
    dead_tree(c, w, h) { const cx = w / 2, cy = h / 2; for (const [a, r] of [[0.3, 0.42], [1.5, 0.34], [2.6, 0.44], [3.9, 0.36], [5.1, 0.42]]) { kBar(c, cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.045, MAT.woodDk); kBar(c, cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, cx + Math.cos(a + 0.5) * r * 0.95, cy + Math.sin(a + 0.5) * r * 0.95, 0.03, MAT.woodDk); } kDisc(c, cx, cy, 0.11, MAT.woodDk); },
    palm_tree(c, w, h) { const cx = w / 2, cy = h / 2; for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + 0.3, r = 0.46, q = 0.24; kPoly(c, [cx, cy, cx + Math.cos(a - 0.32) * q, cy + Math.sin(a - 0.32) * q, cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a + 0.32) * q, cy + Math.sin(a + 0.32) * q], i % 2 ? MAT.green : MAT.greenLt); } kDisc(c, cx, cy, 0.08, MAT.woodDk); },
    bush(c, w, h) { if (IW) return Ink.crown(c, w, h, "bush", SEED); kDisc(c, 0.4, 0.44, 0.22, MAT.green); kDisc(c, 0.63, 0.54, 0.2, MAT.greenLt); kDisc(c, 0.46, 0.67, 0.16, MAT.greenDk); },
    stump(c, w, h) { kDisc(c, w / 2, h / 2, 0.27, MAT.wood, 0); thin(c, 0.6, () => { circ(c, w / 2, h / 2, 0.17, null, MAT.wood[2]); circ(c, w / 2, h / 2, 0.08, null, MAT.wood[2]); }); },
    log(c, w, h) { kBar(c, 0.22, h / 2, w - 0.22, h / 2, 0.3, MAT.woodDk); kDisc(c, 0.2, h / 2, 0.13, MAT.wood, 32); thin(c, 0.6, () => circ(c, 0.2, h / 2, 0.06, null, MAT.wood[2])); },
    boulder(c, w, h) { const p = [w * 0.1, h * 0.56, w * 0.2, h * 0.22, w * 0.5, h * 0.08, w * 0.82, h * 0.2, w * 0.92, h * 0.58, w * 0.72, h * 0.9, w * 0.3, h * 0.88]; if (PRINT || SKETCH) poly(c, p, MAT.stone[1]); else { const bb = bbox(p); lightFill(c, (s) => pathPts(c, p, true, s), 0, bb[0], bb[1], bb[2], bb[3], MAT.stone[1], LX, LY); } if (DETAIL && !SKETCH && !PRINT) { c.save(); pathPts(c, p, true, 0); c.clip(); kPoly(c, [w * 0.2, h * 0.22, w * 0.5, h * 0.08, w * 0.82, h * 0.2, w * 0.56, h * 0.42, w * 0.34, h * 0.4], [0, MAT.stone[LY > 0 ? 0 : 2]]); kPoly(c, [w * 0.92, h * 0.58, w * 0.72, h * 0.9, w * 0.3, h * 0.88, w * 0.5, h * 0.66], [0, MAT.stone[0.4 * LX + 0.92 * LY < 0 ? 0 : 2]]); c.restore(); } poly(c, p, null, INK); thin(c, 0.6, () => line(c, [w * 0.34, h * 0.4, w * 0.5, h * 0.66, w * 0.92, h * 0.58], INK)); },
    stalagmite(c, w, h) { kDisc(c, w / 2, h / 2, 0.32, MAT.stone); kDisc(c, w / 2 - 0.03, h / 2 - 0.03, 0.19, MAT.stone, 9); circ(c, w / 2 - 0.05, h / 2 - 0.05, 0.07, MAT.stone[0], INK); },
    crystal(c, w, h) { poly(c, [0.3, 0.3, 0.48, 0.14, 0.56, 0.5, 0.4, 0.66], MAT.ice[1], INK); poly(c, [0.56, 0.34, 0.8, 0.3, 0.74, 0.62, 0.56, 0.7], MAT.ice[2], INK); poly(c, [0.26, 0.62, 0.46, 0.56, 0.5, 0.82, 0.3, 0.86], MAT.ice[0], INK); thin(c, 0.6, () => { line(c, [0.4, 0.3, 0.46, 0.5], "#ffffff"); line(c, [0.66, 0.4, 0.66, 0.56], "#ffffff"); }); },
    mushrooms(c, w, h) { disc(c, 0.4, 0.42, 0.22, MAT.red); circ(c, 0.34, 0.36, 0.045, "#f6f2e8"); circ(c, 0.48, 0.46, 0.035, "#f6f2e8"); circ(c, 0.4, 0.52, 0.03, "#f6f2e8"); disc(c, 0.67, 0.6, 0.15, MAT.red); circ(c, 0.66, 0.58, 0.035, "#f6f2e8"); disc(c, 0.4, 0.76, 0.1, MAT.purple); },
    reeds(c, w, h) { for (const [x, y, d] of [[0.3, 0.6, -0.05], [0.42, 0.7, 0.03], [0.55, 0.58, -0.02], [0.66, 0.72, 0.06], [0.74, 0.56, 0.02], [0.36, 0.4, 0.04]]) { line(c, [x, y, x + d, y - 0.3], MAT.green[2]); circ(c, x + d, y - 0.3, 0.035, MAT.leaf[2]); } },
    cactus(c, w, h) { kDisc(c, 0.28, 0.42, 0.12, MAT.green); kDisc(c, 0.73, 0.58, 0.12, MAT.green); kDisc(c, 0.5, 0.5, 0.21, MAT.green); thin(c, 0.5, () => spokes(c, 0.5, 0.5, 8, 0.08, 0.17, MAT.green[2], 0.2)); circ(c, 0.5, 0.5, 0.05, "#f5a6c8", INK); },
    ice_block(c, w, h) { kPoly(c, starPts(w / 2, h / 2, 3, 0.4, 0.36, 0.5), MAT.ice); thin(c, 0.6, () => { line(c, [0.3, 0.36, 0.52, 0.5, 0.7, 0.36], "#ffffff"); line(c, [0.52, 0.5, 0.5, 0.78], MAT.ice[2]); }); },
    nest(c, w, h) { kRing(c, w / 2, h / 2, 0.27, 0.13, MAT.leaf); for (const [x, y] of [[0.43, 0.48], [0.57, 0.47], [0.5, 0.58]]) kDisc(c, x, y, 0.07, [0, MAT.bone[0]], 1 | 32); },
    chasm(c, w, h) { const p = [w * 0.42, 0.02, w * 0.72, h * 0.14, w * 0.6, h * 0.32, w * 0.84, h * 0.52, w * 0.62, h * 0.74, w * 0.66, h - 0.02, w * 0.36, h * 0.86, w * 0.22, h * 0.6, w * 0.4, h * 0.42, w * 0.2, h * 0.2]; poly(c, p, "#0c0c10", INK); thin(c, 0.6, () => line(c, [w * 0.46, h * 0.1, w * 0.5, h * 0.3, w * 0.58, h * 0.5, w * 0.48, h * 0.76], "#3a3c44")); },
    web(c, w, h) { const k = "#eef0f5", cx = w / 2, cy = h / 2; thin(c, 0.6, () => { spokes(c, cx, cy, 8, 0, 0.46, k, 0.2); for (const r of [0.16, 0.3, 0.42]) poly(c, starPts(cx, cy, 8, r, r * 0.88, 0.2), null, k); }); circ(c, cx + 0.08, cy - 0.06, 0.05, "#2a2a33", INK); },
    bear_trap(c, w, h) { ring(c, 0.5, 0.5, 0.28, 0.05, MAT.iron); thin(c, 0.8, () => spokes(c, 0.5, 0.5, 12, 0.18, 0.26, MAT.metal[0], 0.1)); circ(c, 0.5, 0.5, 0.1, MAT.metal[1], INK); },
    fire(c, w, h) { fireDisc(c, w / 2, h / 2, 0.36); flame(c, w / 2, h / 2 + 0.06, 0.16); },
    arrow_trap(c, w, h) { block(c, 0.06, 0.3, 0.2, 0.4, MAT.stone); for (const y of [0.38, 0.5, 0.62]) { line(c, [0.3, y, 0.84, y], MAT.woodDk[1]); poly(c, [0.82, y - 0.05, 0.94, y, 0.82, y + 0.05], MAT.metal[1], INK); circ(c, 0.16, y, 0.025, INK); } },
    acid_pool(c, w, h) { const k = "#9bd13a"; circ(c, 0.48, 0.52, 0.32, k, INK); circ(c, 0.7, 0.4, 0.16, k, INK); circ(c, 0.48, 0.52, 0.3, k); circ(c, 0.4, 0.46, 0.06, "#d9f58a", INK); circ(c, 0.58, 0.62, 0.04, "#d9f58a", INK); circ(c, 0.7, 0.4, 0.04, "#d9f58a"); },
    quicksand(c, w, h) { circ(c, 0.5, 0.5, 0.42, "#b99f66", "#7a6436"); thin(c, 0.7, () => { c.beginPath(); for (let a = 0; a < 15; a += 0.25) { const r = 0.02 + a * 0.024; c.lineTo(0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r); } c.strokeStyle = PRINT ? INK : col("#7a6436"); c.stroke(); }); },
    thin_ice(c, w, h) { rect(c, 0.06, 0.06, w - 0.12, h - 0.12, "rgba(214,239,250,.75)", "#5f9cc0", 0.1); thin(c, 0.7, () => { line(c, [0.5, 0.5, 0.2, 0.3, 0.12, 0.14], "#3f7ca0"); line(c, [0.5, 0.5, 0.78, 0.36, 0.9, 0.4], "#3f7ca0"); line(c, [0.5, 0.5, 0.56, 0.8, 0.44, 0.92], "#3f7ca0"); line(c, [0.2, 0.3, 0.14, 0.5], "#3f7ca0"); }); },
    glyph(c, w, h) { const k = "#ff5fd0"; circ(c, 0.5, 0.5, 0.38, "rgba(255,95,208,.16)", k); thin(c, 0.9, () => { poly(c, starPts(0.5, 0.5, 3, 0.3, 0.3, -Math.PI / 2), null, k); line(c, [0.5, 0.3, 0.5, 0.7], k); line(c, [0.38, 0.44, 0.62, 0.44], k); }); },
    geyser(c, w, h) { kDisc(c, 0.5, 0.5, 0.32, MAT.stone); kDisc(c, 0.5, 0.5, 0.17, [0, "#dff3ff"], 5 | 32); c.save(); c.globalAlpha *= 0.7; circ(c, 0.36, 0.3, 0.1, "#ffffff"); circ(c, 0.62, 0.24, 0.08, "#ffffff"); circ(c, 0.7, 0.44, 0.06, "#ffffff"); c.restore(); },
    falling_rocks(c, w, h) { c.save(); c.setLineDash([0.1, 0.07]); circ(c, 0.5, 0.5, 0.4, "rgba(179,55,31,.12)", "#b3371f"); c.restore(); poly(c, [0.3, 0.56, 0.4, 0.34, 0.56, 0.4, 0.5, 0.62], MAT.stone[1], INK); poly(c, [0.54, 0.7, 0.62, 0.52, 0.76, 0.6, 0.7, 0.74], MAT.stone[0], INK); },
    brambles(c, w, h) { const k = MAT.greenDk[2]; for (const p of [[0.1, 0.3, 0.4, 0.2, 0.6, 0.5, 0.9, 0.36], [0.14, 0.7, 0.36, 0.5, 0.64, 0.78, 0.88, 0.64], [0.3, 0.1, 0.44, 0.4, 0.3, 0.66, 0.5, 0.9], [0.72, 0.12, 0.6, 0.36, 0.76, 0.6, 0.66, 0.88]]) line(c, p, k); thin(c, 0.7, () => { for (const [x, y] of [[0.4, 0.2], [0.6, 0.5], [0.36, 0.5], [0.64, 0.78], [0.44, 0.4], [0.76, 0.6]]) line(c, [x - 0.05, y - 0.05, x + 0.05, y + 0.05], k); }); circ(c, 0.5, 0.56, 0.035, "#b03a5a"); circ(c, 0.26, 0.4, 0.03, "#b03a5a"); },
    candles(c, w, h) { kBlock(c, 0.28, 0.3, 0.44, 0.4, MAT.iron, 0.12); for (const [x, y] of [[0.38, 0.42], [0.62, 0.42], [0.5, 0.6]]) { kDisc(c, x, y, 0.07, [0, "#f3ecd6"], 32); fireDisc(c, x, y, 0.04); } },
    street_lamp(c, w, h) { thin(c, 1.3, () => { line(c, [0.24, 0.5, 0.76, 0.5], INK); line(c, [0.5, 0.24, 0.5, 0.76], INK); }); kDisc(c, 0.5, 0.5, 0.17, MAT.iron); fireDisc(c, 0.5, 0.5, 0.1); },
    bonfire(c, w, h) { const cx = w / 2, cy = h / 2; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; bar(c, cx + Math.cos(a) * 0.2, cy + Math.sin(a) * 0.2, cx + Math.cos(a) * 0.8, cy + Math.sin(a) * 0.8, 0.12, MAT.woodDk); } fireDisc(c, cx, cy, 0.52); flame(c, cx, cy + 0.08, 0.24); },
    chandelier(c, w, h) { const cx = w / 2, cy = h / 2; thin(c, 0.8, () => spokes(c, cx, cy, 4, 0, 0.5, MAT.gold[2], 0.785)); ring(c, cx, cy, 0.5, 0.06, MAT.gold); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; fireDisc(c, cx + Math.cos(a) * 0.5, cy + Math.sin(a) * 0.5, 0.07); } circ(c, cx, cy, 0.08, MAT.gold[1], INK); },
    rowboat(c, w, h) {
      kPoly(c, [w * 0.5, 0.05, w * 0.84, h * 0.22, w * 0.82, h * 0.86, w * 0.5, h - 0.05, w * 0.18, h * 0.86, w * 0.16, h * 0.22], MAT.wood, 2);
      kPoly(c, [w * 0.5, 0.24, w * 0.7, h * 0.26, w * 0.69, h * 0.82, w * 0.5, h - 0.2, w * 0.31, h * 0.82, w * 0.3, h * 0.26], MAT.woodDk, 4);
      rect(c, w * 0.22, h * 0.4, w * 0.56, 0.12, MAT.wood[0], INK); rect(c, w * 0.22, h * 0.62, w * 0.56, 0.12, MAT.wood[0], INK);
    },
    anchor(c, w, h) { ring(c, 0.5, 0.2, 0.08, 0.04, MAT.iron); bar(c, 0.5, 0.28, 0.5, 0.82, 0.06, MAT.iron); bar(c, 0.32, 0.4, 0.68, 0.4, 0.05, MAT.iron); thin(c, 1.6, () => line(c, [0.2, 0.58, 0.28, 0.76, 0.5, 0.84, 0.72, 0.76, 0.8, 0.58], MAT.iron[1])); },
    capstan(c, w, h) { thin(c, 1.6, () => spokes(c, 0.5, 0.5, 6, 0.1, 0.44, MAT.wood[1], 0.2)); kDisc(c, 0.5, 0.5, 0.26, MAT.wood, 0); kDisc(c, 0.5, 0.5, 0.11, MAT.woodDk, 0); },
    fishing_net(c, w, h) { const k = "#cdbb8a"; c.save(); c.beginPath(); c.rect(0.1, 0.1, w - 0.2, h - 0.2); c.clip(); thin(c, 0.6, () => { for (let i = -h; i < w + h; i += 0.26) { line(c, [i, 0, i + h, h], k); line(c, [i, h, i + h, 0], k); } }); c.restore(); for (const [x, y] of [[0.14, 0.14], [w - 0.14, 0.14], [0.14, h - 0.14], [w - 0.14, h - 0.14]]) circ(c, x, y, 0.07, MAT.clay[1], INK); },
    spiral_stairs(c, w, h) { kDisc(c, w / 2, h / 2, 0.44, MAT.stone, 0); thin(c, 0.6, () => spokes(c, w / 2, h / 2, 10, 0.1, 0.44, INK, 0)); circ(c, w / 2, h / 2, 0.1, "#3c3d42", INK); thin(c, 1.5, () => { c.beginPath(); c.arc(w / 2, h / 2, 0.27, -2.4, 0.6); c.strokeStyle = PRINT ? INK : col("#167a3c"); c.stroke(); }); poly(c, [w / 2 + 0.31, h / 2 + 0.1, w / 2 + 0.2, h / 2 + 0.24, w / 2 + 0.14, h / 2 + 0.08], "#167a3c"); },
    rope(c, w, h) { kRing(c, 0.5, 0.54, 0.25, 0.08, MAT.hay); kRing(c, 0.5, 0.54, 0.12, 0.06, MAT.hay); kDisc(c, 0.5, 0.2, 0.09, MAT.iron); thin(c, 1.2, () => line(c, [0.5, 0.26, 0.56, 0.34], MAT.hay[2])); },
    npc(c, w, h) { badge(c, w, h, "#3f86c6"); circ(c, w / 2, h / 2 - 0.1, 0.1, "#f6f2e8"); poly(c, [w / 2 - 0.19, h / 2 + 0.24, w / 2 - 0.12, h / 2 + 0.04, w / 2 + 0.12, h / 2 + 0.04, w / 2 + 0.19, h / 2 + 0.24], "#f6f2e8"); },
    boss(c, w, h) { badge(c, w, h, "#5a1620"); poly(c, [w / 2 - 0.22, h / 2 + 0.16, w / 2 - 0.24, h / 2 - 0.16, w / 2 - 0.1, h / 2, w / 2, h / 2 - 0.22, w / 2 + 0.1, h / 2, w / 2 + 0.24, h / 2 - 0.16, w / 2 + 0.22, h / 2 + 0.16], "#f2c94c", INK); },
    objective(c, w, h) { badge(c, w, h, "#2b2d38"); poly(c, starPts(w / 2, h / 2, 5, 0.27, 0.12, -Math.PI / 2), "#f2c94c", INK); },
    unknown(c, w, h) {
      const cx = w / 2, cy = h / 2, lw = c.lineWidth;
      rect(c, 0.1, 0.1, w - 0.2, h - 0.2, "#c44fb5", INK, 0.05);
      c.lineWidth = 0.07; c.beginPath(); c.arc(cx, cy - 0.1, 0.13, Math.PI, Math.PI * 0.5); c.lineTo(cx, cy + 0.1); c.strokeStyle = PRINT ? INK : "#f6f2e8"; c.stroke(); c.lineWidth = lw;
      circ(c, cx, cy + 0.24, 0.045, "#f6f2e8");
    },
    // Rows go directly above a lane's own end marker.
    // ---- #96 new settings: append above the end marker
    dragon_eggs(c, w, h) {
      c.save(); c.scale(w, h);
      kDisc(c, 0.5, 0.53, 0.44, MAT.woodDk, 4);
      for (const [x, y] of [[0.36, 0.58], [0.65, 0.4]]) {
        kDisc(c, x, y, 0.19, [0, "#83bab0"]);
        if (DETAIL) { circ(c, x - 0.05, y, 0.036, "#315851"); circ(c, x + 0.04, y + 0.06, 0.023, "#315851"); }
      }
      c.restore();
    },
    great_skull(c, w, h) {
      c.save(); c.scale(w, h);
      for (const flip of [false, true]) {
        c.save(); if (flip) { c.translate(1, 0); c.scale(-1, 1); }
        kPoly(c, [0.36,0.4, 0.16,0.29, 0.07,0.04, 0.08,0.35, 0.28,0.56], MAT.sand); c.restore();
      }
      kPoly(c, [0.2,0.39, 0.5,0.24, 0.8,0.39, 0.73,0.63, 0.61,0.67, 0.57,0.94, 0.42,0.94, 0.35,0.68, 0.24,0.61], MAT.cloth);
      poly(c, [0.26,0.43, 0.44,0.51, 0.36,0.61], "#3d302b"); poly(c, [0.74,0.43, 0.56,0.51, 0.64,0.61], "#3d302b");
      c.restore();
    },
    coin_scatter(c, w, h) {
      c.save(); c.scale(w, h);
      for (const [x,y,r] of [[0.42,0.5,0.23],[0.64,0.55,0.19],[0.38,0.64,0.18],[0.48,0.42,0.18],[0.78,0.29,0.11]]) circ(c, x, y, r, "#f4c956", "#875216");
      c.restore();
    },
    scorch_mark(c, w, h) {
      c.save(); c.scale(w, h);
      // A sooty centre and three trailing streaks show where the breath crossed the stone.
      c.translate(0.51, 0.51); c.rotate(-0.46); c.scale(1, 0.66);
      if (PRINT || IW) {
        // No gradient. A pale outlined soot patch, with the three streaks stroked in ink.
        circ(c, 0.02, 0, 0.3, "#302018", INK);
        for (const [x, y] of [[-0.52,-0.16],[-0.57,0.08],[-0.41,0.25]]) {
          poly(c, [x,y, 0.07,y - 0.07, 0.19,y, -0.04,y + 0.06], "#302018", INK);
        }
        c.restore(); return;
      }
      const soot = c.createRadialGradient(0.08, 0, 0.04, 0, 0, 0.47);
      soot.addColorStop(0, "rgba(31,21,19,.88)"); soot.addColorStop(0.58, "rgba(52,36,30,.6)"); soot.addColorStop(1, "rgba(67,46,35,0)");
      c.fillStyle = soot; c.fillRect(-0.48, -0.48, 0.96, 0.96);
      for (const [x, y] of [[-0.52,-0.16],[-0.57,0.08],[-0.41,0.25]]) {
        poly(c, [x,y, 0.07,y - 0.07, 0.19,y, -0.04,y + 0.06], "rgba(48,31,24,.46)");
      }
      c.restore();
    },
    portrait(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.06, 0.26, 0.88, 0.48, MAT.gold); kBlock(c, 0.15, 0.32, 0.70, 0.35, MAT.woodDk); kDisc(c, 0.5, 0.47, 0.12, MAT.cloth);
      c.restore();
    },
    dust_sheet(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.04,0.81, 0.13,0.27, 0.35,0.15, 0.64,0.24, 0.85,0.34, 0.97,0.83, 0.7,0.76, 0.47,0.86, 0.25,0.75], MAT.cloth);
      poly(c, [0.34,0.28, 0.29,0.74, 0.39,0.66], "#afa697");
      c.restore();
    },
    grand_stair(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.08,0.9, 0.24,0.10, 0.76,0.10, 0.92,0.9], MAT.woodDk);
      for (let i = 0; i < 4; i++) kBlock(c, 0.24 - i * 0.035, 0.16 + i * 0.18, 0.52 + i * 0.07, 0.14, MAT.wood);
      kBlock(c, 0.39, 0.13, 0.22, 0.72, MAT.red);
      c.restore();
    },
    tall_clock(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.24, 0.11, 0.52, 0.8, MAT.woodDk); kDisc(c, 0.5, 0.37, 0.23, MAT.cloth);
      poly(c, [0.46,0.21, 0.53,0.37, 0.61,0.42, 0.47,0.41], "#3d3228"); kDisc(c, 0.5, 0.72, 0.09, MAT.gold);
      c.restore();
    },
    harpsichord(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.08,0.19, 0.31,0.13, 0.49,0.32, 0.74,0.37, 0.92,0.49, 0.91,0.85, 0.09,0.85], MAT.woodDk);
      kBlock(c, 0.14, 0.62, 0.72, 0.18, MAT.cloth);
      c.fillStyle = "#45372c"; for (let i = 0; i < 5; i++) c.fillRect(0.2 + 0.14 * i, 0.62, 0.04, 0.09);
      c.restore();
    },
    candelabra(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.44, 0.39, 0.12, 0.49, MAT.gold); kBlock(c, 0.12, 0.43, 0.76, 0.13, MAT.gold);
      for (const x of [0.17,0.5,0.83]) kPoly(c, [x-0.1,0.39, x-0.07,0.26, x+0.02,0.10, x+0.1,0.32, x+0.07,0.42], MAT.gold);
      c.restore();
    },
    beached_hull(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.02,0.39, 0.23,0.15, 0.73,0.18, 0.98,0.48, 0.75,0.82, 0.24,0.77], MAT.woodDk);
      kPoly(c, [0.12,0.42, 0.29,0.27, 0.71,0.30, 0.86,0.48, 0.70,0.68, 0.27,0.62], MAT.wood);
      kPoly(c, [0.43,0.69, 0.50,0.72, 0.63,0.13, 0.58,0.06], MAT.cloth);
      c.restore();
    },
    contraband(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.08, 0.21, 0.66, 0.67, MAT.wood); kBlock(c, 0.47, 0.1, 0.44, 0.47, MAT.woodDk);
      kPoly(c, [0.07,0.21, 0.51,0.18, 0.75,0.53, 0.52,0.81, 0.16,0.64], [0,"#487a78"]);
      c.restore();
    },
    figurehead(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.21,0.87, 0.40,0.49, 0.24,0.3, 0.31,0.11, 0.57,0.09, 0.78,0.35, 0.61,0.34, 0.75,0.66, 0.61,0.9], MAT.wood);
      kPoly(c, [0.39,0.19, 0.58,0.17, 0.7,0.3, 0.47,0.32], MAT.gold);
      c.restore();
    },
    tide_pool(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.03,0.55, 0.20,0.20, 0.61,0.1, 0.92,0.34, 0.84,0.76, 0.44,0.88, 0.13,0.76], MAT.stone);
      poly(c, [0.14,0.55, 0.29,0.32, 0.61,0.22, 0.79,0.4, 0.73,0.66, 0.45,0.76, 0.23,0.66], "#478c9b");
      c.restore();
    },
    wind_bent_tree(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.11,0.88, 0.22,0.64, 0.55,0.29, 0.65,0.32, 0.41,0.65, 0.32,0.91], MAT.wood);
      kPoly(c, [0.16,0.53, 0.25,0.28, 0.55,0.1, 0.96,0.16, 0.78,0.28, 0.98,0.37, 0.68,0.41, 0.78,0.49, 0.41,0.61], MAT.greenDk);
      c.restore();
    },
    floating_rock(c, w, h) {
      c.save(); c.scale(w, h);
      circ(c, 0.48, 0.76, 0.19, "#596476"); kPoly(c, [0.1,0.36, 0.35,0.13, 0.72,0.13, 0.91,0.34, 0.61,0.59, 0.41,0.73, 0.25,0.54], MAT.stone);
      poly(c, [0.12,0.36, 0.44,0.43, 0.72,0.18, 0.35,0.16], "#c6d4db");
      c.restore();
    },
    mooring_post(c, w, h) {
      c.save(); c.scale(w, h);
      kDisc(c, 0.5, 0.51, 0.39, MAT.woodDk); kDisc(c, 0.5, 0.51, 0.29, MAT.sand); kDisc(c, 0.5, 0.51, 0.16, MAT.wood);
      c.restore();
    },
    rope_bridge(c, w, h) {
      c.save(); c.scale(w, h);
      for (const y of [0.08,0.32,0.56,0.8]) kBlock(c, 0.07, y, 0.86, 0.16, MAT.wood);
      for (const x of [0.14,0.8]) kBlock(c, x, 0.02, 0.06, 0.96, MAT.sand);
      c.restore();
    },
    giant_table(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.06, 0.14, 0.88, 0.74, MAT.woodDk);
      for (const y of [0.18, 0.4, 0.62]) kBlock(c, 0.04, y, 0.92, 0.20, MAT.wood, 0.03);
      for (const x of [0.13, 0.87]) kDisc(c, x, 0.5, 0.036, MAT.iron, 0);
      c.restore();
    },
    giant_chair(c, w, h) {
      c.save(); c.translate(w, h); c.scale(-w, -h);
      kBlock(c, 0.17, 0.23, 0.66, 0.63, MAT.wood);
      kBlock(c, 0.12, 0.10, 0.76, 0.22, MAT.woodDk);
      for (const x of [0.13, 0.74]) kBlock(c, x, 0.32, 0.13, 0.42, MAT.woodDk);
      c.restore();
    },
    giant_bed(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.11, 0.09, 0.78, 0.84, MAT.woodDk);
      kBlock(c, 0.16, 0.13, 0.68, 0.24, MAT.cloth);
      kPoly(c, [0.13,0.41, 0.33,0.33, 0.65,0.40, 0.86,0.32, 0.85,0.76, 0.93,0.89, 0.65,0.84, 0.52,0.94, 0.38,0.83, 0.13,0.9], MAT.sand);
      c.restore();
    },
    giant_tankard(c, w, h) {
      c.save(); c.scale(w, h);
      kRing(c, 0.70, 0.52, 0.20, 0.12, MAT.iron);
      kDisc(c, 0.42, 0.5, 0.34, MAT.wood, 0); kDisc(c, 0.42, 0.5, 0.24, MAT.gold, 4);
      c.restore();
    },
    giant_hearth(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.04, 0.09, 0.92, 0.81, MAT.stone);
      kBlock(c, 0.17, 0.32, 0.66, 0.51, MAT.iron, 0.1, 4);
      for (const x of [0.36, 0.54, 0.65]) fireDisc(c, x, 0.6, 0.13);
      c.restore();
    },
    moonbloom(c, w, h) {
      c.save(); c.scale(w, h);
      circ(c, 0.5, 0.5, 0.45, "rgba(187,157,255,.22)");
      for (const [x,y] of [[0.34,0.5],[0.57,0.34],[0.59,0.64]]) kDisc(c, x, y, 0.20, [0,"#ddd3ff"]);
      circ(c, 0.50, 0.50, 0.11, "#fce499");
      c.restore();
    },
    wisp_light(c, w, h) {
      c.save(); c.scale(w, h);
      circ(c, 0.5, 0.49, 0.42, "rgba(108,208,252,.28)");
      kPoly(c, [0.36,0.60, 0.43,0.40, 0.72,0.09, 0.64,0.45, 0.71,0.64, 0.53,0.77], [0,"#7bc9ed"]);
      circ(c, 0.49, 0.56, 0.19, "#e8feff");
      c.restore();
    },
    living_arch(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.05,0.77, 0.16,0.4, 0.48,0.24, 0.83,0.38, 0.96,0.78, 0.81,0.73, 0.73,0.51, 0.51,0.44, 0.26,0.53, 0.19,0.79], MAT.woodDk);
      for (const x of [0.24,0.49,0.74]) kDisc(c, x, 0.37, 0.16, MAT.green);
      c.restore();
    },
    briar_throne(c, w, h) {
      c.save(); c.scale(w, h);
      kPoly(c, [0.16,0.81, 0.21,0.52, 0.08,0.13, 0.34,0.32, 0.48,0.08, 0.62,0.32, 0.89,0.13, 0.78,0.58, 0.85,0.84], MAT.greenDk);
      kBlock(c, 0.27, 0.52, 0.46, 0.28, MAT.wood);
      kDisc(c, 0.35, 0.37, 0.11, MAT.red);
      c.restore();
    },
    toadstool_ring(c, w, h) {
      c.save(); c.scale(w, h);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, x = 0.5 + 0.34 * Math.cos(a), y = 0.5 + 0.34 * Math.sin(a);
        circ(c, x, y, 0.087, "#ae494e", "#643744"); circ(c, x-0.018, y-0.02, 0.026, "#fff0c8");
      }
      c.restore();
    },
    plank_cot(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.16, 0.07, 0.68, 0.86, MAT.woodDk);
      for (const x of [0.19,0.50]) kBlock(c, x, 0.13, 0.28, 0.73, MAT.wood);
      kBlock(c, 0.19, 0.13, 0.59, 0.17, MAT.sand);
      c.restore();
    },
    bucket(c, w, h) {
      c.save(); c.scale(w, h);
      kDisc(c, 0.50, 0.53, 0.35, MAT.wood, 0); kDisc(c, 0.50, 0.53, 0.25, MAT.woodDk, 4);
      kBar(c, 0.23, 0.50, 0.47, 0.15, 0.07, MAT.metal); kBar(c, 0.47, 0.15, 0.77, 0.50, 0.07, MAT.metal);
      c.restore();
    },
    key_rack(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.10, 0.10, 0.80, 0.37, MAT.woodDk);
      kRing(c, 0.45, 0.43, 0.19, 0.083, MAT.gold);
      kBar(c, 0.49, 0.59, 0.64, 0.89, 0.10, MAT.gold); kBar(c, 0.61, 0.81, 0.74, 0.75, 0.08, MAT.gold);
      c.restore();
    },
    stocks(c, w, h) {
      c.save(); c.scale(w, h);
      kBlock(c, 0.05, 0.23, 0.90, 0.55, MAT.wood);
      for (const [x,r] of [[0.21,0.095],[0.50,0.16],[0.79,0.095]]) circ(c, x, 0.5, r, "#302823");
      c.restore();
    },
    great_lamp(c, w, h) {
      const x = w / 2, y = h / 2, r = Math.min(x, y);
      kDisc(c, x, y, r * 0.9, MAT.iron, 0); kRing(c, x, y, r * 0.72, r * 0.20, MAT.gold);
      circ(c, x, y, r * 0.51, "#fff1a8"); circ(c, x, y, r * 0.27, "#fffde8");
      for (const sign of [-1, 1]) kBlock(c, x + sign * r * 0.58 - 0.06, y - r * 0.32, 0.12, r * 0.64, MAT.gold);
    },
    signal_bell(c) {
      kBar(c, 0.1, 0.19, 0.89, 0.19, 0.13, MAT.woodDk);
      kPoly(c, [0.43,0.22, 0.57,0.22, 0.65,0.35, 0.69,0.59, 0.84,0.74, 0.16,0.74, 0.31,0.59, 0.35,0.35], MAT.gold);
      kDisc(c, 0.5, 0.8, 0.09, MAT.iron);
    },
    lobster_pots(c) {
      for (const [x,y] of [[0.08,0.14],[0.36,0.52]]) {
        kBlock(c, x, y, 0.57, 0.36, MAT.wood, 0.12, 2);
        kDisc(c, x + 0.28, y + 0.18, 0.095, MAT.woodDk, 4);
        if (DETAIL) for (const dx of [0.1,0.46]) kBar(c, x+dx, y+0.035, x+dx, y+0.325, 0.035, MAT.hay);
      }
    },
    telescope(c) {
      kBar(c, 0.21, 0.85, 0.56, 0.49, 0.07, MAT.wood); kBar(c, 0.81, 0.79, 0.56, 0.49, 0.07, MAT.wood);
      kBar(c, 0.16, 0.73, 0.78, 0.24, 0.18, MAT.gold); kBar(c, 0.64, 0.35, 0.82, 0.2, 0.28, MAT.iron);
    },
    coral(c) {
      const m = barMat("#ee795f");
      for (const [x,y,u,v] of [[0.47,0.85,0.52,0.23],[0.48,0.67,0.17,0.44],[0.19,0.47,0.16,0.23],[0.51,0.54,0.8,0.37],[0.79,0.4,0.85,0.18]])
        kBar(c,x,y,u,v,0.14,m);
    },
    kelp(c) {
      for (const [x,y,bend] of [[0.12,0.19,-0.14],[0.48,0.07,0.17],[0.86,0.29,-0.14]])
        kPoly(c,[0.48,0.91, x+bend,0.6, x,y, x+0.10,0.39, 0.57,0.79], [0,"#376f47"]);
    },
    giant_clam(c) {
      kPoly(c,[0.09,0.48, 0.15,0.2, 0.34,0.12, 0.5,0.17, 0.7,0.1, 0.89,0.23, 0.93,0.49, 0.59,0.8, 0.4,0.83], [0,"#bd8f9e"]);
      for (const x of [0.22,0.49,0.77]) kBar(c,0.5,0.71,x,0.25,0.045,barMat("#efd3c1"));
      kDisc(c,0.50,0.62,0.16,[0,"#faf2dd"]); kBar(c,0.27,0.8,0.73,0.8,0.12,barMat("#986c87"));
    },
    fallen_column(c,w,h) {
      kBlock(c,0.09,0.18,w-0.18,h-0.36,MAT.stone,0.13,2);
      kBlock(c,0.08,0.11,0.25,h-0.22,MAT.stone,0.04); kBlock(c,w-0.33,0.11,0.25,h-0.22,MAT.stone,0.04);
      if (DETAIL) for (const y of [0.35,0.56]) line(c,[0.37,y,w-0.4,y],MAT.stone[2]);
    },
    // ---- end #96
    // ---- #46 objects for existing settings: append above the end marker
    sluice_wheel(c) {
      const red = ["#ff9476", "#dc503d"], cx = 0.5, cy = 0.4, R = 0.3;
      kBlock(c, 0.2, 0.62, 0.6, 0.28, MAT.iron, 0.06); kBlock(c, 0.36, 0.54, 0.28, 0.14, MAT.iron, 0.04);
      if (DETAIL) thin(c, 0.6, () => { for (const x of [0.27, 0.73]) kDisc(c, x, 0.76, 0.035, MAT.metal, 16); circ(c, 0.5, 0.79, 0.03, MAT.iron[2]); });
      for (let i = 0; i < 3; i++) { const a = 0.35 + i * Math.PI / 3, dx = Math.cos(a) * R, dy = Math.sin(a) * R; kBar(c, cx - dx, cy - dy, cx + dx, cy + dy, 0.05, red); }
      kRing(c, cx, cy, R, 0.085, red);
      if (DETAIL && !SKETCH) { c.save(); const a = Math.atan2(LY, LX); c.lineWidth = 0.03; c.beginPath(); c.arc(cx, cy, R + 0.02, a - 0.8, a + 0.8); c.strokeStyle = col(ramp(red[1])[3]); c.stroke(); c.restore(); }
      kDisc(c, cx, cy, 0.095, MAT.gold); circ(c, cx, cy, 0.04, MAT.gold[2]);
    },
    pump_cylinder(c, w, h) {
      const cx = 0.5, cy = 1.45, R = 0.39, vd = "#5a9c86";
      if (DETAIL) kBlock(c, 0.12, 1.07, 0.76, 0.76, MAT.metal, 0.07);
      if (DETAIL) thin(c, 0.6, () => { for (const [x, y] of [[0.17, 1.13], [0.83, 1.13], [0.17, 1.79], [0.83, 1.79]]) kDisc(c, x, y, 0.035, MAT.metal, 16); });
      kBar(c, 0.06, 1.42, 0.4, 1.42, 0.14, ["#8dc4ad", vd]);
      kDisc(c, cx, cy, R, [0, vd]);
      if (DETAIL && !SKETCH) {
        c.save(); const a = Math.atan2(-LY, -LX); c.lineWidth = 0.06; c.lineCap = "round"; c.globalAlpha *= 0.85; c.beginPath(); c.arc(cx, cy, R * 0.68, a - 0.7, a + 0.7); c.strokeStyle = "#d08a52"; c.stroke(); c.restore();
        for (const [x, y] of [[0.62, 1.6], [0.34, 1.62], [0.64, 1.3]]) circ(c, x, y, 0.035, "#8fc9b0");
      }
      if (DETAIL) { kRing(c, cx, cy, R - 0.02, 0.04, MAT.iron); thin(c, 0.6, () => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.4; circ(c, cx + Math.cos(a) * (R - 0.02), cy + Math.sin(a) * (R - 0.02), 0.022, MAT.metal[0]); } }); }
      if (DETAIL) kDisc(c, cx, cy, 0.1, MAT.iron);
      kBar(c, 0.8, 0.14, 0.4, 1.72, DETAIL ? 0.08 : 0.11, MAT.metal);
      kDisc(c, 0.47, cy, 0.075, MAT.gold); kDisc(c, 0.8, 0.14, 0.1, MAT.wood);
    },
    outfall_pipe(c, w, h) {
      const mx = 1.58, my = 0.5, ink = "#251c19";
      poly(c, [1.3, 0.8, 1.6, 0.84, 1.78, 1.02, 1.5, 1.03, 1.28, 0.95], "#5e8c34");
      poly(c, [1.7, 0.6, 1.98, 0.64, 2.14, 0.8, 1.9, 0.86, 1.68, 0.76], "#27414d");
      kBlock(c, 0.09, 0.2, 1.15, 0.6, MAT.clay, 0.1, 2);
      thin(c, 0.7, () => { for (const x of [0.5, 0.88]) kBlock(c, x, 0.16, 0.08, 0.68, MAT.clay, 0.02); });
      if (DETAIL) thin(c, 0.85, () => line(c, [0.64, 0.2, 0.76, 0.42, 0.68, 0.48, 0.86, 0.8], MAT.clay[2]));
      poly(c, [0.6, 0.2, 0.72, 0.2, 0.68, 0.3], "#2a1a12");
      kBlock(c, 1.14, 0.1, 0.18, 0.8, MAT.clay, 0.04);
      kDisc(c, mx, my, 0.34, MAT.clay, 0);
      circ(c, mx, my, 0.23, ink);
      if (DETAIL) thin(c, 0.6, () => { for (const y of [0.2, 0.5, 0.8]) kDisc(c, 1.23, y, 0.03, MAT.iron, 16); });
      circ(c, mx + LX * 0.05, my + LY * 0.05, 0.14, "#0d0908");
      if (DETAIL && !SKETCH) { c.save(); const a = Math.atan2(-LY, -LX); c.lineWidth = 0.035; c.beginPath(); c.arc(mx, my, 0.23, a - 0.9, a + 0.9); c.strokeStyle = col(ramp(MAT.clay[1])[0]); c.stroke(); c.restore(); }
    },
    silt_fan(c, w, h) {
      // A fan spreading from the pipe's mouth at the left edge: wet dark silt near the source, paler drying tips. Parchment inks the edge with a thin line; Tactical and Painted lay it in as solid tones with a brown edge.
      const k = SKETCH ? ["#876a3c", "#64462a", "#33240f"] : ["#ead7a6", "#cdac6e", "#9a7845"], fan = (r0: number, a0: number, a1: number, n: number) => { const p = [0, 0.5 - 0.1 * r0]; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, r = r0 * [1, 0.92, 0.98, 0.9][i % 4]; p.push(r * Math.cos(a), 0.5 + r * Math.sin(a)); } p.push(0, 0.5 + 0.1 * r0); return p; }, P = fan(1.8, -0.2, 1, 12);
      c.save(); if (!SKETCH) c.globalAlpha *= 0.65;
      thin(c, SKETCH ? 0.6 : 0.8, () => poly(c, P, k[0], SKETCH ? INK : "rgba(90,62,30,.8)")); poly(c, fan(1.2, -0.15, 0.95, 8), k[1]); poly(c, fan(0.62, -0.1, 0.9, 4), k[2]);
      if (DETAIL) {
        pathPts(c, P, true, 0); c.clip();
        thin(c, 0.7, () => { for (const r of [0.7, 1.0, 1.35, 1.65]) { c.beginPath(); c.arc(0, 0.5, r, -0.2, 1); c.strokeStyle = col(SKETCH ? INK : "#8a6c40"); c.stroke(); } });
        for (let i = 0; i < 7; i++) { const r = 0.95 + 0.7 * hash(i, 3, 17), a = 0.05 + 0.8 * hash(i, 5, 19); circ(c, r * Math.cos(a), 0.5 + r * Math.sin(a), 0.025 + 0.02 * hash(i, 7, 23), "#4a3820"); }
      }
      c.restore();
    },
    burial_niches(c, w, h) { // four openings in a wall, three of them filled
      kBlock(c, 0.04, 0.07, w - 0.08, h - 0.14, MAT.stone, 0.03);
      for (const [x, y, full] of [[0.13, 0.15, 1], [1.05, 0.15, 1], [0.13, 0.53, 0], [1.05, 0.53, 1]]) {
        rect(c, x, y, 0.82, 0.31, "#1f1c20", INK, 0.05);
        if (!full) continue;
        thin(c, 0.7, () => { kPoly(c, [x + 0.25, y + 0.07, x + 0.45, y + 0.05, x + 0.75, y + 0.11, x + 0.75, y + 0.22, x + 0.45, y + 0.27, x + 0.25, y + 0.25], MAT.cloth, 2); kDisc(c, x + 0.16, y + 0.16, 0.1, MAT.bone); line(c, [x + 0.48, y + 0.06, x + 0.48, y + 0.26], "#a8936a"); });
      }
    },
    ossuary_wall(c, w, h) { // skulls over a course of long bones, seen end on
      kBlock(c, 0.04, 0.08, w - 0.08, h - 0.16, MAT.stone, 0.03);
      rect(c, 0.11, 0.15, w - 0.22, h - 0.3, "#3a2f27", INK);
      thin(c, 0.7, () => {
        for (let i = 0; i < 8; i++) kDisc(c, 0.21 + i * 0.226, 0.74, 0.085, MAT.bone);
        for (let i = 0; i < 5; i++) { const x = 0.29 + i * 0.355; kDisc(c, x, 0.39, 0.175, MAT.bone); for (const s of [-1, 1]) circ(c, x + s * 0.07, 0.42, 0.047, "#241c18"); }
      });
    },
    open_sarcophagus(c, w, h) {
      kBlock(c, 0.1, 0.05, w - 0.2, h - 0.1, MAT.stone); rect(c, 0.21, 0.16, w - 0.42, h - 0.32, "#1c191d", INK, 0.05);
      thin(c, 0.7, () => { kDisc(c, 0.45, 0.38, 0.16, MAT.bone); for (const s of [-1, 1]) circ(c, 0.45 + s * 0.065, 0.41, 0.045, "#241c18"); });
      const lw = c.lineWidth; c.lineWidth = 0.055; line(c, [0.45, 0.54, 0.43, 1.1], MAT.bone[1]); for (const y of [0.65, 0.78]) line(c, [0.29, y, 0.6, y], MAT.bone[1]); c.lineWidth = lw;
      const turn = (p: number[]) => p.map((v, i) => i % 2 ? 1.38 + p[i - 1] * 0.47 + v * 0.883 : 0.54 + v * 0.883 - p[i + 1] * 0.47); // the lid, pushed round and half off
      kPoly(c, turn([-0.28, -0.5, 0.28, -0.5, 0.28, 0.5, -0.28, 0.5]), MAT.sand, 2 | 8);
      thin(c, 0.7, () => { line(c, turn([0, -0.36, 0, 0.36]), MAT.sand[2]); line(c, turn([-0.15, -0.18, 0.15, -0.18]), MAT.sand[2]); });
    },
    bier(c, w, h) { // a shrouded body on a pall, with the carrying poles showing at both ends
      for (const x of [0.2, w - 0.2]) kBar(c, x, 0.06, x, h - 0.06, 0.075, MAT.wood);
      kBlock(c, 0.12, 0.25, w - 0.24, h - 0.5, [0, "#7a3d62"], 0.03);
      kPoly(c, [0.36, 0.5, 0.64, 0.5, 0.74, 0.74, 0.67, 1.2, 0.6, 1.6, 0.4, 1.6, 0.33, 1.2, 0.26, 0.74], MAT.cloth, 2 | 8);
      kDisc(c, 0.5, 0.47, 0.145, MAT.cloth, 1);
      thin(c, 0.6, () => { for (const [y, r] of [[0.84, 0.23], [1.12, 0.19], [1.4, 0.15]]) kBlock(c, 0.5 - r, y, r * 2, 0.07, MAT.gold, 0, 16); });
    },
    censer(c) { // a gold bowl on three chains, smoking
      const smoke = (p: number[], k: string, wd: number) => { c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); c.strokeStyle = k; c.lineWidth = wd; c.stroke(); };
      const lw = c.lineWidth; c.lineCap = "round";
      for (const [p, wd] of [[[0.66, 0.5, 1.02, 0.42, 0.62, 0.24, 0.92, 0.08], 0.11], [[0.7, 0.36, 0.72, 0.26, 0.6, 0.2, 0.7, 0.06], 0.06]] as [number[], number][]) { if (SKETCH || PRINT) smoke(p, INK, wd + lw); smoke(p, col("#eceef2"), wd); }
      for (const x of [0.22, 0.68]) kBar(c, 0.45, 0.13, x, 0.6, 0.03, MAT.gold);
      kPoly(c, [0.37, 0.82, 0.53, 0.82, 0.64, 0.95, 0.26, 0.95], MAT.gold);
      kDisc(c, 0.45, 0.65, 0.25, MAT.gold); thin(c, 0.7, () => kBlock(c, 0.2, 0.66, 0.5, 0.075, [0, "#a97a16"], 0.02, 16));
      c.lineWidth = 0.045; for (const x of [0.33, 0.45, 0.57]) line(c, [x, 0.5, x, 0.59], "#5a2a08"); c.lineWidth = lw;
      kDisc(c, 0.45, 0.12, 0.075, MAT.gold);
    },
    sealed_slab(c) { // a stone door in its frame, chained across and closed with red wax
      kBlock(c, 0.03, 0.06, 0.94, 0.88, [0, "#5d616c"], 0.03); kPoly(c, [0.15, 0.93, 0.15, 0.3, 0.3, 0.16, 0.7, 0.16, 0.85, 0.3, 0.85, 0.93], [0, "#b4b3ad"]);
      for (const s of [-1, 1]) kBar(c, 0.5 - 0.4 * s, 0.26, 0.5 + 0.4 * s, 0.86, 0.07, MAT.iron);
      kDisc(c, 0.5, 0.55, 0.19, [0, "#c8323a"], 8); { const lw = c.lineWidth; c.lineWidth = 0.05; line(c, [0.5, 0.46, 0.5, 0.65], "#7d1820"); line(c, [0.42, 0.52, 0.58, 0.52], "#7d1820"); c.lineWidth = lw; }
    },
    grave_goods(c) { // a clay jar, a gold bowl and a blade
      kBar(c, 0.5, 0.17, 0.92, 0.38, 0.075, MAT.metal); kBar(c, 0.65, 0.12, 0.56, 0.31, 0.06, MAT.gold);
      kDisc(c, 0.7, 0.7, 0.22, MAT.gold, 0); kDisc(c, 0.7, 0.7, 0.14, [0, "#c08a1c"], 1 | 4);
      kDisc(c, 0.31, 0.64, 0.23, MAT.clay); kBlock(c, 0.22, 0.31, 0.18, 0.16, MAT.clay, 0.02); kBlock(c, 0.17, 0.26, 0.28, 0.08, MAT.clay, 0.02);
      if (DETAIL) thin(c, 0.8, () => line(c, [0.1, 0.62, 0.2, 0.67, 0.31, 0.62, 0.42, 0.67, 0.52, 0.62], MAT.clay[2]));
    },
    battlement(c) { // a parapet along the north side, with two merlons; the spacing carries on from piece to piece
      kBlock(c, 0, 0.14, 1, 0.34, [0, "#7b808a"], 0);
      for (const x of [0.07, 0.59]) { kBlock(c, x, 0.05, 0.34, 0.54, MAT.stone, 0.03, 8); rect(c, x + 0.14, 0.2, 0.06, 0.28, "#2a2c33"); }
    },
    battlement_corner(c) { // the same parapet turned round a corner, on the north and west sides
      kPoly(c, [0.14, 0.14, 1, 0.14, 1, 0.48, 0.48, 0.48, 0.48, 1, 0.14, 1], [0, "#7b808a"]);
      kBlock(c, 0.67, 0.05, 0.26, 0.54, MAT.stone, 0.03, 8); kBlock(c, 0.05, 0.67, 0.54, 0.26, MAT.stone, 0.03, 8);
      kBlock(c, 0.04, 0.04, 0.55, 0.55, MAT.stone, 0.05, 8); rect(c, 0.2, 0.2, 0.23, 0.23, "#7b808a", INK, 0.03);
    },
    banquet_table(c, w) { // a long board laid for a feast: a red runner, trenchers, a roast and two candlesticks
      kBlock(c, 0.05, 0.1, w - 0.1, 0.8, MAT.wood, 0.05);
      kBlock(c, 0.1, 0.36, w - 0.2, 0.28, MAT.red, 0.01, 16);
      for (let i = 0; i < 5; i++) { const x = 0.45 + i * (w - 0.9) / 4; for (const y of [0.23, 0.77]) { circ(c, x, y, 0.1, "#dfe3e8", INK); circ(c, x, y, 0.045, i % 2 ? "#d9a55a" : "#9a4a22"); } }
      kDisc(c, w / 2, 0.5, 0.24, MAT.metal, 0); kDisc(c, w / 2, 0.5, 0.16, [0, "#a9522a"]);
      for (const x of [0.62, w - 0.62]) { kDisc(c, x, 0.5, 0.11, MAT.gold, 0); fireDisc(c, x, 0.5, 0.07); }
      for (const x of [1.25, w - 1.25]) { kDisc(c, x, 0.46, 0.09, MAT.clay); kDisc(c, x + 0.19, 0.55, 0.055, MAT.gold, 0); }
    },
    gate_winch(c, w) { // a windlass wound with chain between two timber frames, a spoked handle at each end
      kBlock(c, 0.3, 0.29, w - 0.6, 0.42, MAT.wood, 0.08, 2);
      for (let x = 0.62; x < w - 0.62; x += 0.15) kBar(c, x, 0.29, x + 0.07, 0.71, 0.065, MAT.iron);
      for (const y of [0.2, 0.08]) kRing(c, w / 2, y, 0.055, 0.035, MAT.metal);
      for (const x of [0.22, w - 0.22]) {
        kBlock(c, x - 0.1, 0.13, 0.2, 0.74, MAT.woodDk, 0.03);
        for (const a of [0.55, -0.55]) kBar(c, x - Math.sin(a) * 0.34, 0.5 - Math.cos(a) * 0.4, x + Math.sin(a) * 0.34, 0.5 + Math.cos(a) * 0.4, 0.06, MAT.wood);
        kDisc(c, x, 0.5, 0.09, MAT.iron);
      }
    },
    murder_hole(c) { // a flagstone with a round drop through it and its wooden lid pushed aside
      rect(c, 0.09, 0.09, 0.82, 0.82, "#777c86", INK, 0.06); rect(c, 0.16, 0.16, 0.68, 0.68, "#a9adb4", INK, 0.04);
      circ(c, 0.47, 0.47, 0.27, "#5c606a", INK); circ(c, 0.47, 0.47, 0.21, "#08080b");
      if (PRINT) circ(c, 0.51, 0.51, 0.14, null, INK); // print pales the dark, so a second rim shows the depth
      for (const [x, y] of [[0.24, 0.24], [0.76, 0.24], [0.24, 0.76]]) circ(c, x, y, 0.035, "#3a3d45");
      circ(c, 0.72, 0.72, 0.19, "#8f6233", INK); if (DETAIL) thin(c, 0.7, () => { line(c, [0.59, 0.85, 0.85, 0.59], "#4f3416"); line(c, [0.65, 0.65, 0.79, 0.79], "#4f3416"); });
    },
    arrow_barrel(c) { // an open barrel of arrows seen from above: the fletchings are what shows
      kDisc(c, 0.5, 0.5, 0.41, MAT.wood, 0); kRing(c, 0.5, 0.5, 0.38, 0.04, MAT.iron); kDisc(c, 0.5, 0.5, 0.3, [0, "#4a3420"], 1 | 4);
      const lw = c.lineWidth; c.lineCap = "round";
      for (const [x, y, red] of [[0.38, 0.33, 1], [0.62, 0.36, 0], [0.49, 0.53, 1], [0.29, 0.56, 0], [0.7, 0.57, 1], [0.44, 0.73, 0], [0.63, 0.74, 1]]) {
        // print strokes everything in ink, so it gets one thin cross in place of an outlined coloured one
        for (const [col2, wd] of (PRINT ? [[INK, lw]] : [[INK, 0.1], [red ? "#d8404a" : "#f4efe2", 0.062]]) as [string, number][]) { c.lineWidth = wd; line(c, [x - 0.065, y - 0.065, x + 0.065, y + 0.065], col2); line(c, [x - 0.065, y + 0.065, x + 0.065, y - 0.065], col2); }
        circ(c, x, y, 0.028, "#6b4622");
      }
      c.lineWidth = lw;
    },
    catapult(c, w, h) { // four wheels, two beams, a twisted rope skein and an arm laid back with a stone in its cup
      for (const x of [0.18, w - 0.18]) for (const y of [0.45, h - 0.45]) { kBlock(c, x - 0.11, y - 0.27, 0.22, 0.54, MAT.woodDk, 0.08); circ(c, x, y, 0.055, "#868d97", INK); }
      for (const x of [0.34, w - 0.6]) kBlock(c, x, 0.1, 0.26, h - 0.2, MAT.wood, 0.04);
      for (const y of [0.17, h - 0.36]) kBlock(c, 0.34, y, w - 0.68, 0.19, MAT.wood, 0.03);
      kBar(c, 0.4, 0.92, w - 0.4, 0.92, 0.2, MAT.hay);
      if (DETAIL) thin(c, 0.7, () => { for (let x = 0.66; x < w - 0.6; x += 0.12) line(c, [x, 0.83, x + 0.06, 1.01], "#7d621c"); });
      kBlock(c, 0.3, 0.52, w - 0.6, 0.17, MAT.woodDk, 0.03); kBlock(c, 0.72, 0.5, 0.56, 0.21, MAT.red, 0.04);
      kBar(c, w / 2, 0.9, w / 2, 1.45, 0.19, MAT.woodDk);
      kDisc(c, w / 2, 1.5, 0.27, MAT.wood, 4 | 1); kDisc(c, w / 2, 1.49, 0.18, MAT.stone);
      for (const x of [0.47, w - 0.47]) kDisc(c, x, 0.92, 0.09, MAT.iron);
    },
    signal_fire(c) { // a square stone stand with an iron fire basket, heaped high
      kBlock(c, 0.07, 0.07, 0.86, 0.86, MAT.stone, 0.06); rect(c, 0.16, 0.16, 0.68, 0.68, "#6d727a", INK, 0.04);
      for (const [x, y] of [[0.22, 0.22], [0.78, 0.22]]) { kBar(c, x, y, 1 - x, 1 - y, 0.07, MAT.iron); }
      kRing(c, 0.5, 0.5, 0.27, 0.07, MAT.iron);
      fireDisc(c, 0.5, 0.5, 0.21); flame(c, 0.5, 0.53, 0.15);
    },
    orrery(c, w, h) {
      const cx = w / 2, cy = h / 2;
      kDisc(c, cx, cy, 0.34, MAT.woodDk, 0);
      kRing(c, cx, cy, 0.86, 0.06, MAT.gold); kRing(c, cx, cy, 0.55, 0.045, MAT.gold);
      for (const [a, r, s, k] of [[-0.6, 0.86, 0.17, "#3f6fa8"], [2.5, 0.86, 0.13, "#a8424a"], [1.15, 0.55, 0.12, "#e8dfc8"], [3.9, 0.55, 0.1, "#3f8f4d"]] as [number, number, number, string][]) { const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; kBar(c, cx, cy, x, y, 0.05, MAT.gold); kDisc(c, x, y, s, [0, k], 9); }
      kDisc(c, cx, cy, 0.2, [0, "#ffd75e"], 9);
    },
    star_map(c, w, h) {
      c.save(); c.scale(w / 4, h / 4);
      const oct = (r: number) => Array.from({ length: 16 }, (_, i) => { const a = Math.PI / 8 + (i >> 1) * Math.PI / 4; return 2 + (i % 2 ? Math.sin(a) : Math.cos(a)) * r; });
      poly(c, oct(2.1), "#1d2a52", INK); thin(c, 1.6, () => { poly(c, oct(1.95), null, MAT.gold[1]); });
      thin(c, 1, () => { for (const l of STAR_LINES) line(c, l, "#b9a24f"); });
      for (const l of STAR_LINES) for (let i = 0; i < l.length; i += 2) circ(c, l[i], l[i + 1], i % 4 ? 0.055 : 0.085, "#fff6d8");
      c.restore();
    },
    crystal_ball(c) {
      kBlock(c, 0.08, 0.08, 0.84, 0.84, [0, "#7b45b5"], 0.03);
      for (const x of [0.17, 0.83]) for (const y of [0.17, 0.83]) circ(c, x, y, 0.055, MAT.gold[1], INK);
      kDisc(c, 0.5, 0.5, 0.25, [0, "#d5e4ff"], 9); circ(c, 0.42, 0.42, 0.06, "#ffffff");
    },
    magic_mirror(c) {
      kBar(c, 0.24, 0.9, 0.76, 0.9, 0.09, MAT.woodDk);
      c.save(); c.translate(0.5, 0.46); c.scale(0.68, 1); kDisc(c, 0, 0, 0.43, MAT.gold, 0); kDisc(c, 0, 0, 0.32, [0, "#a9c9dd"], 0); c.restore();
      line(c, [0.4, 0.5, 0.56, 0.28], "#ffffff"); line(c, [0.45, 0.62, 0.62, 0.4], "#ffffff");
    },
    scroll_rack(c, w) { // rolls on gold rods, tied in red and blue
      kBlock(c, 0.05, 0.14, w - 0.1, 0.72, MAT.wood, 0.03);
      const s = (w - 0.2) / 3;
      for (const y of [0.19, 0.52]) {
        rect(c, 0.1, y, w - 0.2, 0.29, "#2a1a0c");
        for (let i = 0; i < 3; i++) { const x = 0.1 + i * s, m = y + 0.15; kBar(c, x + 0.05, m, x + s - 0.05, m, 0.07, MAT.gold); kBlock(c, x + 0.08, m - 0.105, s - 0.16, 0.21, MAT.cloth, 0.04, 2); rect(c, x + s / 2 - 0.05, m - 0.1, 0.1, 0.2, i % 2 ? "#3f6fa8" : "#a8424a"); }
      }
    },
    specimen_tank(c) {
      kBlock(c, 0.1, 0.1, 0.8, 0.8, MAT.gold, 0.12); kDisc(c, 0.5, 0.5, 0.33, [0, "#3fc4ab"], 5 | 32);
      const lw = c.lineWidth; c.lineCap = "round"; c.lineWidth = 0.075; for (const a of [0.5, 1.4, 2.3]) line(c, [0.5, 0.48, 0.5 + Math.cos(a) * 0.24, 0.48 + Math.sin(a) * 0.24], "#5a2347"); c.lineWidth = lw;
      circ(c, 0.5, 0.4, 0.13, "#5a2347"); circ(c, 0.38, 0.33, 0.045, "#e9fff8");
    },
    book_stacks(c) {
      for (const [x, y, a, k] of [[0.3, 0.32, 0.3, "#3f6fa8"], [0.68, 0.38, -0.25, "#a8424a"], [0.42, 0.72, -0.5, "#2f7a3d"]] as [number, number, number, string][]) {
        c.save(); c.translate(x, y); c.rotate(a); kBlock(c, -0.2, -0.16, 0.42, 0.34, MAT.cloth, 0, 8); kBlock(c, -0.23, -0.19, 0.42, 0.33, [0, k], 0.02); if (DETAIL) rect(c, -0.13, -0.1, 0.22, 0.05, MAT.gold[1]); c.restore();
      }
    },
    unfinished_golem(c, w) {
      const k: KitMat = [0, "#b08a68"];
      kBlock(c, 0.1, 0.1, w - 0.2, 1.8, MAT.wood, 0.04);
      if (DETAIL) thin(c, 0.5, () => { for (const x of [0.55, 1, 1.45]) line(c, [x, 0.12, x, 1.88], MAT.wood[2]); });
      kBlock(c, 0.67, 1.05, 0.28, 0.76, k, 0.12, 9); kBlock(c, 1.05, 1.05, 0.28, 0.76, k, 0.12, 9);
      kBlock(c, 0.3, 0.52, 0.25, 0.72, k, 0.12, 9); kBlock(c, 0.52, 0.46, 0.96, 0.72, k, 0.2, 9); kDisc(c, 1, 0.33, 0.2, k, 9);
      c.save(); c.translate(1.66, 1.35); c.rotate(0.25); kBlock(c, -0.13, -0.36, 0.26, 0.72, k, 0.12, 9); c.restore();
      circ(c, 1.44, 0.62, 0.08, "#4a3420", INK); circ(c, 0.93, 0.32, 0.035, "#7df0d8"); circ(c, 1.07, 0.32, 0.035, "#7df0d8");
      poly(c, [1, 0.62, 1.12, 0.8, 1, 0.98, 0.88, 0.8], "#7df0d8", INK);
    },
    rubble_scatter(c) { // the open corner at the top right makes each quarter turn look like another heap
      for (const [p, m] of [[[0.09, 0.66, 0.16, 0.43, 0.35, 0.36, 0.45, 0.55, 0.32, 0.72], MAT.stone], [[0.5, 0.78, 0.58, 0.6, 0.75, 0.62, 0.8, 0.79, 0.63, 0.88], MAT.sand], [[0.36, 0.26, 0.47, 0.14, 0.59, 0.24, 0.5, 0.35], MAT.sand], [[0.53, 0.5, 0.62, 0.41, 0.71, 0.48, 0.63, 0.55], MAT.stone], [[0.24, 0.87, 0.33, 0.79, 0.41, 0.88, 0.32, 0.94], MAT.stone]] as [number[], Mat][]) kPoly(c, p, m, 8);
      if (DETAIL) for (const [x, y, r] of [[0.21, 0.27, 0.035], [0.87, 0.61, 0.03], [0.47, 0.67, 0.03], [0.76, 0.33, 0.025]]) circ(c, x, y, r, MAT.stone[2]);
    },
    leaf_scatter(c) {
      for (const [x, y, a, s, k] of [[0.27, 0.3, 0.5, 0.15, "#c8641f"], [0.64, 0.2, 2.5, 0.12, "#dca436"], [0.52, 0.5, -0.4, 0.16, "#96401f"], [0.2, 0.67, 1.9, 0.13, "#dca436"], [0.79, 0.57, 1.1, 0.13, "#c8641f"], [0.47, 0.83, -0.2, 0.13, "#c8641f"]] as [number, number, number, number, string][]) {
        c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(-s * 0.1, -s, s, 0); c.quadraticCurveTo(-s * 0.1, s, -s, 0); c.fillStyle = col(k); c.fill();
        thin(c, 0.7, () => { c.strokeStyle = INK; c.stroke(); if (DETAIL) line(c, [-s * 1.4, 0, s * 0.6, 0], INK); }); c.restore();
      }
    },
    floor_grate(c) { // a stone frame, the black drop, and iron bars across it
      rect(c, 0.08, 0.08, 0.84, 0.84, "#b9bcc2", INK, 0.05); rect(c, 0.19, 0.19, 0.62, 0.62, "#08080b", INK);
      thin(c, 0.4, () => { for (const x of [0.265, 0.405, 0.545, 0.685]) rect(c, x, 0.17, 0.05, 0.66, "#8f969f", INK); rect(c, 0.17, 0.47, 0.66, 0.06, "#8f969f", INK); }); // a full outline is wider than a bar and would hide it
      for (const [x, y] of [[0.135, 0.135], [0.865, 0.135], [0.135, 0.865], [0.865, 0.865]]) circ(c, x, y, 0.03, "#474c55");
    },
    pipe_manifold(c, w) { // a header pipe along the back and three rusty pipes out of it, each with two iron collars and an open end
      const rust: KitMat = [0, "#b0602e"];
      for (const x of [0.4, 1, 1.6]) {
        kBlock(c, x - 0.14, 0.2, 0.28, 0.68, rust, 0.03, 2);
        for (const y of [0.36, 0.78]) kBlock(c, x - 0.21, y, 0.42, 0.09, MAT.iron, 0.02, 8);
        circ(c, x, 0.9, 0.13, "#b0602e", INK); circ(c, x, 0.9, 0.07, "#140c09");
      }
      kBlock(c, 0.05, 0.08, w - 0.1, 0.24, rust, 0.11, 2);
      thin(c, 0.8, () => { for (const x of [0.05, w - 0.17]) kBlock(c, x, 0.05, 0.12, 0.3, MAT.iron, 0.02); });
      if (DETAIL) { for (const [x, y, r] of [[0.35, 0.57, 0.04], [0.45, 0.66, 0.03], [1.64, 0.54, 0.045], [1.57, 0.69, 0.025], [0.7, 0.19, 0.04], [1.32, 0.2, 0.05]]) circ(c, x, y, r, "#e8a04c"); }
      kRing(c, 1, 0.59, 0.14, 0.06, ["#ff9476", "#dc503d"]); thin(c, 0.7, () => { line(c, [0.9, 0.59, 1.1, 0.59], "#dc503d"); line(c, [1, 0.49, 1, 0.69], "#dc503d"); }); kDisc(c, 1, 0.59, 0.045, MAT.gold);
    },
    refuse_heap(c) { // a mound of rags with a broken plate, a cracked pot and loose shards on it
      kPoly(c, [0.04, 0.66, 0.1, 0.34, 0.28, 0.12, 0.52, 0.14, 0.82, 0.06, 0.95, 0.38, 0.92, 0.74, 0.66, 0.95, 0.3, 0.92], [0, "#857052"]);
      thin(c, 0.7, () => { kPoly(c, [0.08, 0.5, 0.3, 0.34, 0.5, 0.5, 0.4, 0.66, 0.3, 0.58, 0.16, 0.74], [0, "#c2434c"], 8); kPoly(c, [0.5, 0.58, 0.76, 0.48, 0.92, 0.66, 0.78, 0.68, 0.72, 0.88, 0.56, 0.78], [0, "#56925c"], 8); });
      // a cracked pot behind, and in front of it half a large plate, broken along a jagged edge, with its blue ring: the one shape that reads at a small size
      kDisc(c, 0.76, 0.34, 0.15, MAT.clay, 9); circ(c, 0.76, 0.34, 0.08, "#24150e", INK);
      poly(c, [0.1, 0.5, 0.11, 0.33, 0.2, 0.18, 0.35, 0.09, 0.52, 0.09, 0.67, 0.19, 0.74, 0.34, 0.75, 0.5, 0.61, 0.46, 0.53, 0.63, 0.42, 0.49, 0.31, 0.61, 0.25, 0.47], "#fbf7ea", INK);
      thin(c, 1.3, () => line(c, [0.19, 0.46, 0.21, 0.33, 0.29, 0.23, 0.4, 0.18, 0.5, 0.18, 0.6, 0.25, 0.65, 0.36, 0.66, 0.44], "#2f62a8"));
      poly(c, [0.14, 0.8, 0.32, 0.7, 0.3, 0.88], "#fbf7ea", INK); poly(c, [0.62, 0.8, 0.72, 0.68, 0.82, 0.84], "#fbf7ea", INK);
    },
    drain_mouth(c) { // a brick tunnel seen from a little in front: the vault, a ring of stone round the mouth, and the bars across it
      const brick: KitMat = [0, "#8c4635"];
      kBlock(c, 0.08, 0.06, 0.84, 0.66, brick, 0.16, 2);
      if (DETAIL) thin(c, 0.5, () => { for (const [y, o] of [[0.19, 0], [0.33, 1], [0.47, 0]]) { line(c, [0.11, y, 0.89, y], "#d8b39a"); for (let x = 0.24 + o * 0.11; x < 0.85; x += 0.22) line(c, [x, y - 0.13, x, y], "#d8b39a"); } });
      const arch = (r: number, base: number) => { const p = [0.5 - r, base]; for (let i = 0; i <= 10; i++) { const a = Math.PI + i * Math.PI / 10; p.push(0.5 + Math.cos(a) * r, 0.62 + Math.sin(a) * r); } p.push(0.5 + r, base); return p; };
      kPoly(c, arch(0.39, 0.88), MAT.stone);
      if (DETAIL) thin(c, 0.6, () => { for (let i = 1; i < 6; i++) { const a = Math.PI + i * Math.PI / 6; line(c, [0.5 + Math.cos(a) * 0.29, 0.62 + Math.sin(a) * 0.29, 0.5 + Math.cos(a) * 0.39, 0.62 + Math.sin(a) * 0.39], INK); } });
      poly(c, arch(0.29, 0.88), "#0b0807", INK);
      thin(c, 0.4, () => { // a full outline is wider than a bar and would hide it
        for (const x of [0.32, 0.44, 0.56, 0.68]) rect(c, x - 0.026, x === 0.32 || x === 0.68 ? 0.47 : 0.36, 0.052, x === 0.32 || x === 0.68 ? 0.41 : 0.52, "#b3b9c2", INK);
        rect(c, 0.21, 0.59, 0.58, 0.05, "#b3b9c2", INK);
      });
      // water running out between the bars and spreading in front of the mouth
      poly(c, [0.36, 0.74, 0.64, 0.74, 0.68, 0.86, 0.86, 0.95, 0.66, 0.94, 0.54, 0.99, 0.4, 0.94, 0.14, 0.96, 0.32, 0.86], "#63b0a0", "#24524a");
      thin(c, 0.7, () => { line(c, [0.46, 0.77, 0.42, 0.93], "#d5f3e8"); line(c, [0.56, 0.8, 0.6, 0.91], "#d5f3e8"); });
    },
    channel_weir(c, w) { // a lip of stone blocks across the channel, smooth water behind it and white water rolling below
      thin(c, 0.8, () => { for (const [x, y] of [[0.2, 0.14], [0.85, 0.2], [1.45, 0.13]]) line(c, [x, y, x + 0.16, y - 0.04, x + 0.34, y], "#d8f0ff"); });
      const foam = [0.03, 0.44, w - 0.03, 0.44];
      for (let i = 48; i >= 0; i--) foam.push(0.03 + i * (w - 0.06) / 48, 0.67 + 0.15 * Math.abs(Math.sin(i * Math.PI / 8)));
      poly(c, foam, "#f2f9fd", "#4f86a6");
      thin(c, 0.7, () => { for (const x of [0.22, 0.52, 0.85, 1.16, 1.47, 1.78]) line(c, [x, 0.6, x + 0.03, 0.73], "#6fa8c8"); });
      for (let i = 0; i < 5; i++) rect(c, 0.02 + i * (w - 0.04) / 5, 0.28 + (i % 2) * 0.03, (w - 0.04) / 5, 0.3, i % 2 ? "#868b94" : "#b9bdc5", INK, 0.09);
      for (const [x, y, r] of [[0.14, 0.9, 0.05], [0.42, 0.93, 0.035], [0.74, 0.88, 0.03], [1.14, 0.93, 0.055], [1.5, 0.89, 0.03], [1.82, 0.92, 0.045]]) circ(c, x, y, r, "#f2f9fd", "#4f86a6");
    },
    scum_patch(c) { // a skin of muck with a ragged edge, and bubbles standing out of it
      const skin = (k: number, cx: number, cy: number) => { const p: number[] = []; for (let i = 0; i < 22; i++) { const a = i * Math.PI / 11, r = k * (0.4 + 0.07 * hash(i, 3, 41) - (i % 3 ? 0 : 0.06)); p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return p; };
      poly(c, skin(1, 0.5, 0.5), "#6f7a26", "#2f2c0e");
      if (!PRINT) { poly(c, skin(0.62, 0.45, 0.54), "#8a8f2e"); poly(c, skin(0.3, 0.66, 0.34), "#6b5524"); } // print inks every shape, and a patch inside a patch is only noise there
      for (const [x, y, r] of [[0.36, 0.38, 0.11], [0.63, 0.6, 0.085], [0.42, 0.7, 0.06], [0.7, 0.36, 0.05], [0.27, 0.56, 0.035]]) { circ(c, x, y, r, "#c3cc62", "#2f2c0e"); if (!PRINT) circ(c, x - r * 0.42 * LX, y - r * 0.42 * LY, r * 0.3, "#f6fbd0"); } // the light dot stays on the lamp's side when the object turns
    },
    flotsam(c) { // ripples, two planks and a broken one, and a wet rag
      thin(c, 0.9, () => { line(c, [0.04, 0.16, 0.18, 0.09, 0.34, 0.14], "#d8f0ff"); line(c, [0.6, 0.9, 0.76, 0.96, 0.95, 0.88], "#d8f0ff"); line(c, [0.02, 0.68, 0.1, 0.78, 0.2, 0.76], "#d8f0ff"); line(c, [0.78, 0.07, 0.9, 0.12, 0.98, 0.24], "#d8f0ff"); });
      const plank = (x: number, y: number, a: number, len: number, k: string) => { c.save(); c.translate(x, y); c.rotate(a); poly(c, [-len / 2, -0.095, len / 2 - 0.05, -0.095, len / 2, -0.03, len / 2 - 0.09, 0.01, len / 2, 0.095, -len / 2, 0.095], k, INK); if (DETAIL) thin(c, 0.6, () => line(c, [-len / 2 + 0.08, 0, len / 2 - 0.2, 0.012], "#5a3a1c")); circ(c, -len / 2 + 0.07, -0.035, 0.022, "#2a2a30"); c.restore(); };
      plank(0.47, 0.29, 0.34, 0.82, "#c08c50"); plank(0.53, 0.72, -0.24, 0.76, "#9a6c3c");
      poly(c, [0.05, 0.46, 0.27, 0.36, 0.42, 0.5, 0.34, 0.58, 0.4, 0.72, 0.21, 0.66, 0.08, 0.72], "#c2434c", INK);
      thin(c, 0.6, () => line(c, [0.14, 0.52, 0.24, 0.55, 0.3, 0.64], "#7a242c"));
      plank(0.72, 0.48, 1.2, 0.46, "#d6a868");
    },
    sludge_vat(c, w, h) { // a square tank of brick with a stone coping, full of bubbling muck, with a paddle left in it
      const brick: KitMat = [0, "#8c4635"];
      kBlock(c, 0.07, 0.07, w - 0.14, h - 0.14, brick, 0.04);
      if (DETAIL) thin(c, 0.55, () => { for (let i = 1; i < 6; i++) { const x = 0.07 + i * (w - 0.14) / 6; line(c, [x, 0.08, x, 0.25], "#d8b39a"); line(c, [x, h - 0.25, x, h - 0.08], "#d8b39a"); line(c, [0.08, x, 0.25, x], "#d8b39a"); line(c, [w - 0.25, x, w - 0.08, x], "#d8b39a"); } });
      kBlock(c, 0.25, 0.25, w - 0.5, h - 0.5, MAT.stone, 0.03);
      rect(c, 0.36, 0.36, w - 0.72, h - 0.72, "#5d6b22", INK);
      if (!PRINT) { poly(c, [0.45, 0.55, 0.8, 0.44, 1.02, 0.72, 0.84, 1.0, 0.5, 0.92], "#77802a"); poly(c, [1.02, 1.2, 1.4, 1.05, 1.56, 1.36, 1.3, 1.54, 1.0, 1.46], "#6b5524"); poly(c, [0.46, 1.3, 0.7, 1.18, 0.86, 1.42, 0.6, 1.56], "#77802a"); }
      for (const [x, y, r] of [[0.66, 0.72, 0.13], [1.34, 1.3, 0.11], [0.64, 1.36, 0.075], [1.02, 1.06, 0.06], [1.42, 0.62, 0.05], [0.92, 1.46, 0.045]]) { circ(c, x, y, r, "#c3cc62", "#2f2c0e"); if (!PRINT) circ(c, x - r * 0.42 * LX, y - r * 0.42 * LY, r * 0.3, "#f6fbd0"); }
      kBar(c, 1.14, 0.98, 1.86, 0.2, 0.1, MAT.wood); c.save(); c.translate(1.12, 1.0); c.rotate(-0.82); kBlock(c, -0.2, -0.11, 0.3, 0.22, MAT.woodDk, 0.04, 8); c.restore();
    },
    half_buried_wall(c) { // a ruined wall seen a little from in front: a top broken into big steps, two courses of blocks, a painted frieze, a fallen block, and a bank of sand over its far end
      const top: KitMat = [0, "#c89458"], face: KitMat = [0, "#99683a"];
      kBlock(c, 0.08, 0.44, 1.84, 0.4, face, 0.01);
      kPoly(c, [0.08, 0.3, 0.26, 0.3, 0.26, 0.2, 0.46, 0.2, 0.46, 0.04, 1.02, 0.04, 1.02, 0.18, 1.46, 0.18, 1.46, 0.3, 1.92, 0.3, 1.92, 0.46, 0.08, 0.46], top);
      thin(c, 0.8, () => { for (const [x, y] of [[0.46, 0.2], [0.74, 0.05], [1.02, 0.18], [1.46, 0.3]]) line(c, [x, y, x, 0.45], INK); });
      thin(c, 0.5, () => rect(c, 0.1, 0.5, 1.6, 0.16, "#2a9d94", INK));
      thin(c, 0.9, () => line(c, [0.14, 0.63, 0.27, 0.54, 0.4, 0.63, 0.53, 0.54, 0.66, 0.63, 0.79, 0.54, 0.92, 0.63, 1.05, 0.54, 1.18, 0.63], "#eafff6"));
      thin(c, 0.8, () => { for (const x of [0.36, 0.72, 1.08]) line(c, [x, 0.67, x, 0.83], INK); });
      kPoly(c, [0.98, 0.94, 1.14, 0.84, 1.3, 0.68, 1.44, 0.5, 1.58, 0.38, 1.72, 0.34, 1.84, 0.38, 1.93, 0.5, 1.97, 0.68, 1.94, 0.85, 1.8, 0.95, 1.5, 0.97, 1.2, 0.96], [0, "#eed99c"]);
      if (DETAIL) thin(c, 0.7, () => { line(c, [1.26, 0.84, 1.38, 0.8, 1.5, 0.84, 1.62, 0.8, 1.74, 0.84, 1.86, 0.8], "#a97f3c"); line(c, [1.46, 0.62, 1.56, 0.58, 1.66, 0.62, 1.76, 0.58, 1.86, 0.62], "#a97f3c"); });
      kPoly(c, [0.1, 0.83, 0.3, 0.8, 0.34, 0.96, 0.13, 0.98], top, 8);
    },
    broken_column(c) { // a slim fluted shaft snapped off on a slant, a lapis band low on it, and its fallen drum lying beside it
      const ivory: KitMat = [0, "#eee6ce"], core = "#8c795a";
      kBlock(c, 0.04, 0.76, 0.52, 0.2, [0, "#b08d5c"], 0.03);
      kPoly(c, [0.1, 0.84, 0.1, 0.04, 0.2, 0.13, 0.27, 0.1, 0.34, 0.22, 0.42, 0.2, 0.5, 0.34, 0.5, 0.84], ivory);
      poly(c, [0.1, 0.04, 0.2, 0.13, 0.27, 0.1, 0.34, 0.22, 0.42, 0.2, 0.5, 0.34, 0.4, 0.4, 0.28, 0.34, 0.18, 0.25, 0.1, 0.17], core, INK); // the broken face
      thin(c, 0.8, () => { line(c, [0.23, 0.36, 0.23, 0.68], core); line(c, [0.37, 0.44, 0.37, 0.68], core); });
      thin(c, 0.5, () => rect(c, 0.1, 0.69, 0.4, 0.11, "#2f5fb0", INK));
      c.save(); c.translate(0.66, 0.72); c.rotate(-0.3);
      kBlock(c, -0.24, -0.17, 0.42, 0.34, ivory, 0.06, 2);
      thin(c, 0.8, () => { line(c, [-0.21, -0.05, 0.11, -0.05], core); line(c, [-0.21, 0.07, 0.11, 0.07], core); });
      kDisc(c, 0.18, 0, 0.17, ivory, 0); if (!PRINT) circ(c, 0.18, 0, 0.065, core, INK); // in print a circle in a circle reads as an eye
      c.restore();
    },
    buried_head(c) { // a giant stone face lying back in the sand: a banded cap with a violet jewel, closed eyes, a long nose, and the chin under a drift
      const stone: KitMat = [0, "#a39c8c"], dark: KitMat = [0, "#6f6a62"], sand: KitMat = [0, "#ecd596"];
      kPoly(c, [0.04, 1.42, 0.26, 1.14, 0.46, 1.06, 1.0, 1.2, 1.56, 1.04, 1.8, 1.12, 1.96, 1.46, 1.8, 1.84, 1.2, 1.96, 0.52, 1.94, 0.12, 1.78], [0, "#bf9a58"]);
      for (const x of [0.38, 1.62]) kDisc(c, x, 0.96, 0.15, stone);
      kPoly(c, [0.42, 0.72, 0.52, 0.34, 0.8, 0.14, 1.2, 0.14, 1.48, 0.34, 1.58, 0.72, 1.54, 1.22, 1.34, 1.6, 1.12, 1.8, 0.88, 1.8, 0.66, 1.6, 0.46, 1.22], stone);
      kPoly(c, [0.42, 0.7, 0.52, 0.34, 0.8, 0.13, 1.2, 0.13, 1.48, 0.34, 1.58, 0.7, 1.3, 0.56, 0.7, 0.56], dark);
      thin(c, 0.6, () => { for (const x of [0.72, 0.9, 1.1, 1.28]) line(c, [x, 0.2, 1 + (x - 1) * 1.35, 0.52], INK); });
      poly(c, [1, 0.33, 1.12, 0.47, 1, 0.61, 0.88, 0.47], "#9458c8", INK);
      for (const s of [-1, 1]) { // the brows, and the closed eyes under them
        thin(c, 0.9, () => line(c, [1 + s * 0.09, 0.84, 1 + s * 0.27, 0.76, 1 + s * 0.47, 0.84], INK));
        poly(c, [1 + s * 0.14, 0.96, 1 + s * 0.28, 0.89, 1 + s * 0.44, 0.96, 1 + s * 0.28, 1.04], "#7c766a", INK);
      }
      kPoly(c, [0.94, 0.82, 1.06, 0.82, 1.17, 1.3, 1, 1.38, 0.83, 1.3], [0, "#c1bbaa"], 8);
      poly(c, [0.76, 1.53, 0.9, 1.46, 1, 1.5, 1.1, 1.46, 1.24, 1.53, 1.1, 1.65, 0.9, 1.65], "#857468", INK);
      thin(c, 0.7, () => line(c, [0.79, 1.53, 1, 1.56, 1.21, 1.53], INK));
      kPoly(c, [0.18, 1.86, 0.3, 1.6, 0.56, 1.5, 0.76, 1.74, 1.06, 1.72, 1.34, 1.64, 1.46, 1.34, 1.72, 1.24, 1.9, 1.5, 1.82, 1.9, 1.1, 1.97, 0.44, 1.95], sand);
      if (DETAIL) thin(c, 0.6, () => { line(c, [0.4, 1.8, 0.62, 1.68, 0.8, 1.86], "#a5803f"); line(c, [1.5, 1.64, 1.66, 1.46, 1.8, 1.54], "#a5803f"); line(c, [1.04, 1.86, 1.34, 1.8], "#a5803f"); });
    },
    sand_drift(c) { // a tongue of sand, broad at one end and thin at the other, with a dark lee edge and wavy wind ripples
      const top: number[] = [], low: number[] = [], N = 28;
      for (let i = 0; i <= N; i++) { // round at both ends, narrower toward the far one, with a slightly uneven edge
        const t = i / N, x = 0.04 + 1.92 * t, mid = 0.51 + 0.05 * Math.sin(t * Math.PI * 1.5), half = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.96)))) * (0.43 - 0.27 * t);
        top.push(x, mid - half * (1 + 0.09 * Math.sin(t * 17))); low.unshift(x, mid + half * (1 + 0.09 * Math.sin(t * 13 + 2)));
      }
      const p = top.concat(low);
      if (PRINT) poly(c, p, "#e9d49a", INK);
      else { // the dark side is the one away from the lamp, whichever way the drift is turned
        poly(c, p, "#a2722f"); c.save(); c.clip(); c.translate(-LX * 0.12, -LY * 0.12); poly(c, p, "#f3e1a8"); c.restore();
        thin(c, 0.8, () => poly(c, p, null, SKETCH ? INK : "#6e4a1e")); // Parchment mutes a colour, so its ink draws the outline there
      }
      for (const [x0, x1, y] of [[0.34, 1.02, 0.33], [0.17, 1.62, 0.52], [0.3, 1.14, 0.7]]) {
        const q: number[] = []; for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * i / 24; q.push(x, y + 0.045 * Math.sin((x - x0) * 11)); }
        if (!PRINT) thin(c, 1.2, () => line(c, q.map((v, i) => v - (i % 2 ? LY : LX) * 0.055), "#fffcec")); // the lit edge of each ripple, on the lamp's side
        thin(c, 1, () => line(c, q, "#94682c"));
      }
    },
    jackal_statue(c) { // a black jackal sitting on a pale plinth, seen a little from in front: tall narrow ears, a long muzzle, a gold collar and its tail curled beside it
      const coat: KitMat = [0, "#3a3742"];
      kBlock(c, 0.1, 0.76, 0.8, 0.2, [0, "#c4ac7a"], 0.03);
      const tail = [0.68, 0.58, 0.8, 0.57, 0.9, 0.63, 0.92, 0.73, 0.85, 0.81, 0.72, 0.82], lw = c.lineWidth; // one line, so that no ink crosses it
      c.lineCap = c.lineJoin = "round"; c.lineWidth = 0.08 + lw * 1.6; line(c, tail, INK); c.lineWidth = 0.08; pathPts(c, tail, false, 0); c.strokeStyle = col("#3a3742"); c.stroke(); c.lineWidth = lw;
      kPoly(c, [0.36, 0.46, 0.64, 0.46, 0.78, 0.82, 0.66, 0.86, 0.34, 0.86, 0.22, 0.82], coat);
      for (const x of [0.33, 0.57]) kBlock(c, x, 0.64, 0.1, 0.24, coat, 0.04);
      kPoly(c, [0.34, 0.34, 0.23, 0.02, 0.47, 0.22], coat); kPoly(c, [0.66, 0.34, 0.77, 0.02, 0.53, 0.22], coat);
      if (!PRINT) { poly(c, [0.34, 0.25, 0.28, 0.1, 0.4, 0.21], "#f2c044"); poly(c, [0.66, 0.25, 0.72, 0.1, 0.6, 0.21], "#f2c044"); }
      thin(c, 0.5, () => poly(c, [0.34, 0.47, 0.66, 0.47, 0.7, 0.55, 0.5, 0.74, 0.3, 0.55], "#f2c044", INK));
      kPoly(c, [0.32, 0.28, 0.42, 0.19, 0.58, 0.19, 0.68, 0.28, 0.6, 0.38, 0.56, 0.42, 0.44, 0.42, 0.4, 0.38], coat, 8);
      kPoly(c, [0.42, 0.34, 0.58, 0.34, 0.555, 0.64, 0.5, 0.69, 0.445, 0.64], [0, "#67616f"], 8);
      circ(c, 0.405, 0.3, 0.032, "#f2c044"); circ(c, 0.595, 0.3, 0.032, "#f2c044"); circ(c, 0.5, 0.645, 0.042, "#0c0a10");
    },
    stone_stele(c) { // a slab of rose granite with a rounded head, seen a little from in front, cut with marks that belong to no script
      const rose: KitMat = [0, "#b4634f"];
      kBlock(c, 0.12, 0.68, 0.76, 0.24, [0, "#8c6a4a"], 0.03);
      const arch = (x0: number, x1: number, y: number, low: number) => { const p = [x0, low], r = (x1 - x0) / 2; for (let i = 0; i <= 10; i++) { const a = Math.PI + i * Math.PI / 10; p.push(x0 + r + Math.cos(a) * r, y + Math.sin(a) * r); } p.push(x1, low); return p; };
      kPoly(c, arch(0.22, 0.78, 0.34, 0.8), rose);
      const cream = "#fbeccb";
      thin(c, 0.9, () => {
        circ(c, 0.5, 0.25, 0.085, null, cream); line(c, [0.415, 0.25, 0.32, 0.31], cream); line(c, [0.585, 0.25, 0.68, 0.31], cream);
        line(c, [0.31, 0.46, 0.4, 0.4, 0.49, 0.46, 0.58, 0.4, 0.68, 0.46], cream);
        line(c, [0.33, 0.55, 0.45, 0.55, 0.45, 0.65, 0.38, 0.65], cream);
        line(c, [0.68, 0.53, 0.56, 0.53, 0.56, 0.68, 0.68, 0.68], cream);
        line(c, [0.33, 0.72, 0.67, 0.72], cream);
      });
      circ(c, 0.5, 0.25, 0.03, cream); for (const x of [0.62, 0.34]) circ(c, x, x > 0.5 ? 0.6 : 0.63, 0.025, cream);
    },
    dig_hoist(c) { // a tripod over a square-cut pit: a pulley at its head, a rope down to a bucket, and the spoil heaped beside it
      kPoly(c, [1.34, 0.16, 1.62, 0.06, 1.88, 0.28, 1.94, 0.62, 1.74, 0.78, 1.42, 0.66, 1.3, 0.42], [0, "#c39a55"]);
      if (DETAIL) { thin(c, 0.7, () => { line(c, [1.42, 0.38, 1.56, 0.2, 1.66, 0.3], "#7d5a24"); line(c, [1.52, 0.6, 1.72, 0.42, 1.84, 0.52], "#7d5a24"); }); poly(c, [1.4, 0.52, 1.47, 0.46, 1.52, 0.55], "#8f6c36", INK); poly(c, [1.74, 0.64, 1.8, 0.58, 1.86, 0.66, 1.79, 0.7], "#8f6c36", INK); }
      kBlock(c, 0.4, 0.52, 1.2, 1.12, MAT.wood, 0.05);
      rect(c, 0.53, 0.65, 0.94, 0.86, "#140d08", INK);
      for (const [x, y] of [[1, 0.1], [0.14, 1.8], [1.86, 1.8]]) kBar(c, x, y, 1, 0.86, 0.13, MAT.woodDk);
      thin(c, 0.9, () => line(c, [1.07, 0.86, 1.07, 1.28], "#f3e2ac"));
      kDisc(c, 1.07, 1.31, 0.23, MAT.wood, 9); circ(c, 1.07, 1.31, 0.15, "#e3c57c", INK);
      thin(c, 0.7, () => line(c, [0.86, 1.31, 1.07, 1.1, 1.28, 1.31], "#f3e2ac"));
      kDisc(c, 1, 0.86, 0.14, MAT.gold, 0); circ(c, 1, 0.86, 0.045, "#2a1a0c");
      for (const [x, y] of [[1, 0.1], [0.14, 1.8], [1.86, 1.8]]) kDisc(c, x, y, 0.08, MAT.woodDk, 8);
    },
    pot_shards(c) { // the broken foot of a big red pot and the pieces of its wall, painted with a black zigzag
      const red = "#c4502c", edge = SKETCH ? INK : "#3a140c"; // Parchment mutes a colour, so its ink draws the outline there
      poly(c, [0.1, 0.46, 0.14, 0.24, 0.28, 0.1, 0.47, 0.07, 0.62, 0.14, 0.55, 0.25, 0.63, 0.33, 0.48, 0.4, 0.5, 0.53, 0.32, 0.47, 0.22, 0.56], red, edge);
      if (!PRINT) poly(c, [0.22, 0.38, 0.27, 0.23, 0.42, 0.17, 0.5, 0.21, 0.45, 0.31, 0.36, 0.34, 0.34, 0.39], "#7d2a18"); // the inside of the pot
      poly(c, [0.52, 0.62, 0.66, 0.42, 0.92, 0.46, 0.94, 0.68, 0.8, 0.84, 0.6, 0.8], red, edge);
      poly(c, [0.08, 0.7, 0.34, 0.62, 0.42, 0.82, 0.22, 0.94], red, edge);
      poly(c, [0.68, 0.1, 0.9, 0.18, 0.76, 0.34], red, edge); poly(c, [0.46, 0.86, 0.58, 0.88, 0.5, 0.96], red, edge);
      thin(c, 1, () => { line(c, [0.55, 0.66, 0.62, 0.56, 0.68, 0.68, 0.75, 0.57, 0.82, 0.69, 0.9, 0.59], "#140a08"); line(c, [0.13, 0.76, 0.19, 0.7, 0.24, 0.82, 0.31, 0.72, 0.36, 0.8], "#140a08"); line(c, [0.15, 0.36, 0.2, 0.22, 0.31, 0.14, 0.44, 0.11], "#140a08"); });
    },
    shelf_fungus(c) { // three rounded half discs, ringed like bracket fungus, that stick out west, east and south from under a knob of dark rock
      // a half disc grows from (cx, cy): `wide` to each side, `out` from there, turned by `a` from due south; k shrinks it toward that point
      const half = (cx: number, cy: number, wide: number, out: number, a: number, k: number) => { const p: number[] = [], ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i <= 24; i++) { const t = i * Math.PI / 24, m = k * (1 - 0.09 * (i % 24 ? 1 - Math.abs(Math.sin(t * 3)) : 0)), u = Math.cos(t) * wide * m, v = Math.sin(t) * out * m; p.push(cx + u * ca - v * sa, cy + u * sa + v * ca); } return p; };
      for (const [cx, cy, wide, out, a] of [[0.36, 0.31, 0.3, 0.36, 1.75], [0.65, 0.29, 0.27, 0.33, -1.7], [0.52, 0.47, 0.37, 0.49, -0.05]]) {
        kPoly(c, half(cx, cy, wide, out, a, 1), [0, "#e6f2a6"], 8);
        if (!PRINT) { poly(c, half(cx, cy, wide, out, a, 0.7), "#a9cb3c"); poly(c, half(cx, cy, wide, out, a, 0.38), "#6f8a22"); }
        thin(c, 0.6, () => { for (const k of [0.7, 0.38]) line(c, half(cx, cy, wide, out, a, k), PRINT || SKETCH ? INK : "#4f6414"); });
      }
      kPoly(c, [0.32, 0.26, 0.36, 0.11, 0.48, 0.04, 0.62, 0.08, 0.7, 0.22, 0.66, 0.39, 0.57, 0.5, 0.41, 0.49, 0.33, 0.4], [0, "#6b6259"]);
      thin(c, 0.7, () => line(c, [0.54, 0.08, 0.47, 0.19, 0.55, 0.29, 0.49, 0.4], PRINT || SKETCH ? INK : "#332e29"));
    },
    glow_lichen(c) { // rosettes of blue-green crust with round lobes, pale at their hearts, spread over two squares each way
      const rosette = (cx: number, cy: number, r: number, n: number, a0: number) => { const p: number[] = []; for (let i = 0; i < n * 6; i++) { const a = a0 + i * TAU / (n * 6), k = r * (0.74 + 0.26 * Math.sin((i % 6 + 0.5) * Math.PI / 6)); p.push(cx + Math.cos(a) * k, cy + Math.sin(a) * k); } return p; };
      for (const [cx, cy, r, n, a0] of [[0.55, 0.52, 0.48, 9, 0.2], [1.5, 0.42, 0.34, 7, 1.1], [1.36, 1.38, 0.49, 10, 0.5], [0.46, 1.5, 0.36, 7, 0.1], [1.0, 0.9, 0.1, 5, 0.6], [0.16, 1.02, 0.1, 5, 0], [1.82, 0.92, 0.11, 5, 0.4]]) {
        poly(c, rosette(cx, cy, r, n, a0), "#17a48c", SKETCH || PRINT ? INK : "#0b3f37");
        if (!PRINT && r > 0.2) poly(c, rosette(cx, cy, r * 0.56, n - 2, a0 + 0.3), "#55e6cb");
        if (r > 0.2) thin(c, 0.6, () => spokes(c, cx, cy, n, r * (PRINT ? 0.14 : 0.56), r * 0.72, PRINT || SKETCH ? INK : "#0b5c4f", a0 + 0.2));
      }
      if (!PRINT) for (const [x, y, r] of [[0.55, 0.52, 0.07], [0.33, 0.4, 0.035], [0.76, 0.66, 0.035], [1.5, 0.42, 0.055], [1.36, 1.38, 0.08], [1.12, 1.22, 0.04], [1.58, 1.58, 0.04], [0.46, 1.5, 0.06], [1.0, 0.99, 0.045], [0.9, 0.2, 0.03], [1.86, 1.72, 0.035], [0.14, 1.84, 0.035]]) circ(c, x, y, r, "#d4fff4");
    },
    puffballs(c) { // fat round globes, each torn open at its crown in a ragged dark mouth, and a cloud of brown dust from the biggest
      for (const [x, y, r] of [[0.77, 0.27, 0.15], [0.33, 0.45, 0.28], [0.69, 0.63, 0.25], [0.31, 0.8, 0.17]]) {
        kDisc(c, x, y, r, [0, "#cfccc4"]);
        poly(c, starPts(x + r * 0.04, y - r * 0.38, 5, r * 0.34, r * 0.13, 0.5 + x * 3), "#5a3d22", PRINT || SKETCH ? INK : "#3a2614");
        if (DETAIL && !PRINT) for (const [dx, dy] of [[-0.42, 0.18], [0.3, 0.36], [0.5, -0.04], [-0.1, 0.55]]) circ(c, x + dx * r, y + dy * r, 0.014, "#8f8a82");
      }
      thin(c, 0.45, () => { for (const [x, y, r] of [[0.3, 0.17, 0.085], [0.42, 0.11, 0.07], [0.2, 0.11, 0.055], [0.5, 0.2, 0.045], [0.33, 0.05, 0.04]]) circ(c, x, y, r, "#b0702c", INK); for (const [x, y, r] of [[0.56, 0.08, 0.026], [0.09, 0.2, 0.028], [0.62, 0.13, 0.018]]) circ(c, x, y, r, "#b0702c", INK); });
    },
    cave_column(c) { // rock from floor to roof, seen from above: a thick uneven stump of cream-grey stone, its foot spreading past the broken top, which cracks run out across
      const WOB = [1, 0.86, 0.96, 0.82, 1.02, 0.93, 0.84, 0.98, 0.83, 1, 0.91, 0.81, 0.97, 0.87, 1.01, 0.85, 0.95, 0.8];
      const stump = (cx: number, cy: number, r: number, turn: number) => { const p: number[] = []; for (let i = 0; i < 18; i++) { const a = i * TAU / 18, k = r * WOB[(i + turn) % 18]; p.push(cx + Math.cos(a) * k, cy + Math.sin(a) * k); } return p; };
      const tx = 0.5 - LX * 0.045, ty = 0.5 - LY * 0.045; // the top sits toward the lamp, so the foot shows as the dark side
      kPoly(c, stump(0.5, 0.5, 0.48, 0), [0, "#857966"]);
      kPoly(c, stump(tx, ty, 0.34, 5), [0, "#d3c8ae"], 8);
      const dark = PRINT || SKETCH ? INK : "#3d362c";
      thin(c, 0.8, () => {
        for (const p of [[0.03, -0.02, 0.09, -0.13, 0.2, -0.17, 0.3, -0.27], [-0.02, 0.01, -0.16, -0.02, -0.21, -0.12, -0.33, -0.14], [-0.01, 0.03, -0.07, 0.16, -0.02, 0.22, -0.11, 0.33], [0.03, 0.02, 0.17, 0.07, 0.31, 0.04]]) line(c, p.map((v, i) => (i % 2 ? ty : tx) + v), dark);
      });
      if (!PRINT) circ(c, tx, ty, 0.04, "#3d362c");
    },
    flowstone(c) { // a curtain of cream rock against a wall: a flat back to the north, and round folds of unlike lengths that hang toward the front, each with an amber stripe
      const folds: [number, number, number][] = [[0.05, 0.42, 0.62], [0.42, 0.68, 0.5], [0.68, 1.14, 0.74], [1.14, 1.38, 0.54], [1.38, 1.74, 0.68], [1.74, 1.95, 0.46]];
      const p = [0.05, 0.14, 1.95, 0.14];
      for (let f = folds.length - 1; f >= 0; f--) { const [x0, x1, y] = folds[f]; for (let i = 0; i <= 10; i++) p.push(x1 - (x1 - x0) * i / 10, y + 0.21 * Math.sqrt(Math.max(0, Math.sin(Math.PI * i / 10)))); }
      kPoly(c, p, [0, "#ecdab0"]);
      for (const [x0, x1, y] of folds) {
        const m = (x0 + x1) / 2, wd = x1 - x0;
        thin(c, 2.2, () => line(c, [m - wd * 0.04, 0.2, m + wd * 0.06, y * 0.6, m, y + 0.1], "#c4822c"));
        if (!PRINT) thin(c, 0.9, () => line(c, [m - wd * 0.3 * Math.sign(LX), 0.2, m - wd * 0.31 * Math.sign(LX), y + 0.05], "#fff8e2")); // on the lamp's side at every turn
      }
      thin(c, 0.8, () => { for (let f = 1; f < folds.length; f++) { const y = Math.min(folds[f][2], folds[f - 1][2]) + 0.01; line(c, [folds[f][0] - 0.03, 0.22, folds[f][0] + 0.02, y * 0.55, folds[f][0], y], PRINT || SKETCH ? INK : "#7a5a30"); } });
      kPoly(c, [0.03, 0.04, 0.3, 0.015, 0.52, 0.06, 0.84, 0.02, 1.1, 0.07, 1.42, 0.02, 1.7, 0.05, 1.97, 0.03, 1.97, 0.18, 1.62, 0.2, 1.3, 0.16, 0.96, 0.21, 0.66, 0.17, 0.34, 0.2, 0.03, 0.17], [0, "#8e7656"], 8);
    },
    rimstone_pool(c) { // four shallow basins, each inside its own crinkled rim of cream rock, the water paler from one step to the next, and a trickle over each lip
      const basin = (cx: number, cy: number, rx: number, ry: number, s: number) => { const p: number[] = []; for (let i = 0; i < 40; i++) { const a = i * TAU / 40, k = 0.93 + 0.045 * Math.sin(a * 7 + s) + 0.025 * Math.sin(a * 3 + s * 2); p.push(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); } return p; };
      for (const [cx, cy, rx, ry, s, water] of [[0.56, 0.53, 0.5, 0.49, 1, "#2b7488"], [1.54, 0.48, 0.42, 0.43, 2.5, "#3d93a5"], [1.45, 1.45, 0.51, 0.5, 4, "#5cafbd"], [0.47, 1.5, 0.43, 0.45, 5.5, "#85c9d0"]] as [number, number, number, number, number, string][]) {
        kPoly(c, basin(cx, cy, rx, ry, s), [0, "#ead8ac"]);
        if (!PRINT) thin(c, 0.6, () => poly(c, basin(cx + LX * 0.011, cy + LY * 0.011, rx - 0.065, ry - 0.065, s + 1), null, "#a98c58")); // the inner step of the rim
        poly(c, basin(cx + LX * 0.026, cy + LY * 0.026, rx - 0.14, ry - 0.14, s + 2), water, INK); // the water lies off centre, so the rim on the lamp's side shows its shadowed face
        if (!PRINT) thin(c, 0.8, () => line(c, [cx - rx * 0.42, cy - 0.02, cx - rx * 0.24, cy - 0.07, cx - rx * 0.06, cy - 0.02, cx + rx * 0.12, cy - 0.07], "#dff6f6"));
      }
      for (const [x0, y0, x1, y1] of [[0.96, 0.52, 1.22, 0.47], [0.86, 0.84, 1.14, 1.12], [1.04, 1.47, 0.78, 1.5]]) thin(c, 1.6, () => line(c, [x0, y0, (x0 + x1) / 2 + 0.02, (y0 + y1) / 2 + 0.03, x1, y1], PRINT || SKETCH ? INK : "#bfeef2"));
    },
    egg_sacs(c) { // three pointed white sacs, speckled violet, held by silk that runs out to the edges of the square
      const silk = PRINT || SKETCH ? INK : "#f4f2f8";
      thin(c, 0.55, () => {
        for (const p of [[0.3, 0.36, 0.03, 0.04], [0.3, 0.36, 0.52, 0.01], [0.7, 0.42, 0.97, 0.08], [0.7, 0.42, 0.99, 0.68], [0.46, 0.74, 0.03, 0.97], [0.46, 0.74, 0.92, 0.97], [0.3, 0.36, 0.01, 0.58]]) line(c, p, silk);
        line(c, [0.14, 0.17, 0.24, 0.04], silk); line(c, [0.85, 0.24, 0.99, 0.4], silk); line(c, [0.2, 0.87, 0.17, 0.99], silk);
      });
      const sac = (cx: number, cy: number, rx: number, ry: number, a: number) => { const p: number[] = [], ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i < 24; i++) { const t = i * TAU / 24, up = Math.max(0, -Math.sin(t)), x = Math.cos(t) * rx * (1 - 0.18 * up ** 3), y = Math.sin(t) * ry * (1 + 0.16 * up ** 5); p.push(cx + x * ca - y * sa, cy + x * sa + y * ca); } return p; };
      for (const [cx, cy, rx, ry, a] of [[0.3, 0.38, 0.2, 0.27, -0.45], [0.7, 0.43, 0.21, 0.29, 0.4], [0.48, 0.7, 0.2, 0.25, -0.05]]) {
        kPoly(c, sac(cx, cy, rx, ry, a), [0, "#ebe6f4"], 8);
        for (const [dx, dy, r] of [[-0.3, 0.05, 0.045], [0.36, 0.3, 0.036], [0.1, -0.3, 0.03], [-0.05, 0.52, 0.028]]) circ(c, cx + dx * rx, cy + dy * ry, PRINT ? r * 0.55 : r, PRINT ? INK : "#6d3f94"); // small solid specks in print: a ringed patch or a line reads as a face
      }
    },
    cocoon(c) { // a long bundle wound in silk, round at the top and drawn to a point below, with bands that cross it and a few strands that hold it
      const silk = PRINT || SKETCH ? INK : "#f4f2f8", body = [0.5, 0.02, 0.62, 0.04, 0.69, 0.11, 0.7, 0.2, 0.68, 0.29, 0.74, 0.37, 0.77, 0.48, 0.73, 0.64, 0.63, 0.81, 0.54, 0.93, 0.5, 0.99, 0.46, 0.93, 0.37, 0.81, 0.27, 0.64, 0.23, 0.48, 0.26, 0.37, 0.32, 0.29, 0.3, 0.2, 0.31, 0.11, 0.38, 0.04];
      thin(c, 0.55, () => { for (const p of [[0.33, 0.1, 0.01, 0.01], [0.67, 0.1, 0.99, 0.03], [0.34, 0.76, 0.04, 0.98], [0.45, 0.92, 0.26, 0.99], [0.66, 0.76, 0.96, 0.97], [0.55, 0.92, 0.76, 0.99]]) line(c, p, silk); });
      kPoly(c, body, [0, "#d9ccaa"]);
      c.save(); pathPts(c, body, true, 0); c.clip();
      for (const [y0, y1] of [[0.08, 0.2], [0.28, 0.16], [0.27, 0.45], [0.56, 0.37], [0.52, 0.72], [0.78, 0.63], [0.77, 0.92]]) {
        if (!PRINT) thin(c, 2.2, () => line(c, [0.15, y0 - 0.035 * Math.sign(LY), 0.85, y1 - 0.035 * Math.sign(LY)], "#fbf6e4")); // on the lamp's side at every turn
        thin(c, 1.1, () => line(c, [0.15, y0, 0.85, y1], PRINT || SKETCH ? INK : "#7a6c50"));
      }
      c.restore();
      poly(c, body, null, INK);
    },
    snow_house(c) { // a dome of cut blocks, seen a little from in front, with a low tunnel to its door, which a rolled hide hangs over
      const dome = [0.05, 1.3, 0.09, 0.93, 0.22, 0.6, 0.44, 0.33, 0.7, 0.16, 1, 0.09, 1.3, 0.16, 1.56, 0.33, 1.78, 0.6, 1.91, 0.93, 1.95, 1.3, 1.82, 1.52, 1.5, 1.66, 1, 1.72, 0.5, 1.66, 0.18, 1.52];
      lee(c, dome, SNOW_BLUE, SNOW, 0.2);
      const seam = PRINT || SKETCH ? INK : "#5b7ba8";
      thin(c, 0.85, () => {
        for (const p of [[0.11, 1.2, 0.5, 1.33, 1, 1.38, 1.5, 1.33, 1.89, 1.2], [0.19, 0.74, 0.55, 0.85, 1, 0.89, 1.45, 0.85, 1.81, 0.74], [0.46, 0.34, 0.72, 0.41, 1, 0.43, 1.28, 0.41, 1.54, 0.34]]) line(c, p, seam);
        for (const [x0, y0, x1, y1] of [[1, 0.1, 1, 0.43], [0.62, 0.4, 0.55, 0.85], [1.38, 0.4, 1.45, 0.85], [0.34, 0.8, 0.3, 1.28], [1, 0.89, 1, 1.2], [1.66, 0.8, 1.7, 1.28], [0.52, 1.34, 0.5, 1.65], [1.48, 1.34, 1.5, 1.65]]) line(c, [x0, y0, x1, y1], seam);
      });
      lee(c, [0.6, 1.95, 0.6, 1.42, 0.68, 1.24, 0.84, 1.14, 1, 1.12, 1.16, 1.14, 1.32, 1.24, 1.4, 1.42, 1.4, 1.95], SNOW_BLUE, SNOW, 0.12);
      poly(c, [0.74, 1.95, 0.74, 1.6, 0.8, 1.48, 0.9, 1.41, 1, 1.39, 1.1, 1.41, 1.2, 1.48, 1.26, 1.6, 1.26, 1.95], "#10182a", INK);
      kBar(c, 0.72, 1.43, 1.28, 1.43, 0.15, barMat("#8a4a26")); // the hide, rolled up over the door
      thin(c, 0.6, () => { for (const x of [0.86, 1.14]) line(c, [x, 1.35, x, 1.52], PRINT || SKETCH ? INK : "#e8cf9a"); });
    },
    snow_wall(c) { // a curved windbreak seen a little from above: the tops of big cut blocks of snow, two courses on its blue face, and a wooden snow shovel in its shelter
      const at = (r: number, deg: number, down: number) => [1 + Math.cos(deg * Math.PI / 180) * r, 1.6 + Math.sin(deg * Math.PI / 180) * r + down];
      const arc = (r: number, a0: number, a1: number, down: number) => [0, 1, 2, 3].flatMap((i) => at(r, a0 + (a1 - a0) * i / 3, down));
      const back = (r: number, a0: number, a1: number, down: number) => arc(r, a1, a0, down);
      // the face first, in two courses whose joints do not line up, then the tops over it
      poly(c, arc(1.14, 232, 308, 0).concat(back(1.14, 232, 308, 0.34)), SNOW_BLUE, INK);
      thin(c, 0.8, () => {
        line(c, arc(1.14, 232, 308, 0.17), INK);
        for (const a of [251, 270, 289]) line(c, [...at(1.14, a, 0), ...at(1.14, a, 0.17)], INK);
        for (const a of [241, 260.5, 279.5, 299]) line(c, [...at(1.14, a, 0.17), ...at(1.14, a, 0.34)], INK);
      });
      for (let i = 0; i < 4; i++) { const a = 232 + i * 19; kPoly(c, arc(1.52, a, a + 19, 0).concat(back(1.14, a, a + 19, 0)), [0, SNOW]); }
      kBar(c, 0.82, 0.93, 1.44, 0.89, 0.07, MAT.wood);
      kBlock(c, 0.6, 0.8, 0.26, 0.18, MAT.wood, 0.03);
      kBar(c, 1.44, 0.82, 1.44, 0.96, 0.06, MAT.wood);
    },
    snow_drift(c) { // a crescent of blown snow: a soft, lumpy windward side, a sharp crest, a blue lee side that curves in below it, two horns, and a dry twig that sticks out of it
      const top = [0.05, 0.92, 0.09, 0.66, 0.2, 0.55, 0.22, 0.4, 0.4, 0.33, 0.48, 0.19, 0.7, 0.18, 0.82, 0.08, 1.04, 0.11, 1.22, 0.06, 1.38, 0.17, 1.6, 0.2, 1.68, 0.36, 1.84, 0.44, 1.85, 0.62, 1.93, 0.72, 1.95, 0.92];
      const hollow = [1.68, 0.82, 1.42, 0.72, 1.14, 0.68, 0.86, 0.68, 0.58, 0.72, 0.32, 0.82];
      const crest = [0.05, 0.92, 0.26, 0.66, 0.52, 0.5, 0.82, 0.4, 1.14, 0.39, 1.44, 0.48, 1.72, 0.66, 1.95, 0.92];
      const edge = PRINT || SKETCH ? INK : "#34507f";
      poly(c, top.concat(hollow), SNOW, edge);
      poly(c, crest.concat(hollow), PRINT ? SNOW : "#6f94cc", edge);
      thin(c, 0.8, () => { line(c, [0.34, 0.5, 0.56, 0.36, 0.84, 0.28], PRINT || SKETCH ? INK : "#8fabd4"); line(c, [1.06, 0.26, 1.34, 0.3, 1.6, 0.46], PRINT || SKETCH ? INK : "#8fabd4"); });
      const twig = PRINT || SKETCH ? INK : "#6b4622";
      thin(c, 1.3, () => { line(c, [0.56, 0.36, 0.4, 0.07], twig); line(c, [0.56, 0.36, 0.56, 0.02], twig); line(c, [0.56, 0.36, 0.71, 0.1], twig); }); // a tuft of dry twigs from one root
    },
    ice_hole(c) { // a hole cut in the ice, dark water inside a rim of chipped ice, a fishing rod laid over it and a fish beside it
      const water = [0.19, 0.52, 0.26, 0.34, 0.45, 0.25, 0.66, 0.3, 0.76, 0.48, 0.73, 0.66, 0.58, 0.8, 0.37, 0.83, 0.22, 0.71];
      kPoly(c, [0.05, 0.56, 0.14, 0.3, 0.32, 0.2, 0.44, 0.08, 0.62, 0.17, 0.82, 0.22, 0.87, 0.44, 0.93, 0.62, 0.8, 0.7, 0.66, 0.8, 0.6, 0.94, 0.47, 0.9, 0.24, 0.93, 0.13, 0.76], [0, SNOW]); // in print this is its outline alone
      poly(c, water, "#17385c", INK);
      thin(c, 0.8, () => { line(c, [0.3, 0.64, 0.4, 0.6, 0.5, 0.65], PRINT || SKETCH ? INK : "#7fb4dc"); line(c, [0.5, 0.72, 0.58, 0.69, 0.66, 0.72], PRINT || SKETCH ? INK : "#7fb4dc"); });
      thin(c, 0.55, () => line(c, [0.45, 0.42, 0.42, 0.56], PRINT || SKETCH ? INK : "#f4fbff"));
      thin(c, 0.6, () => { kBar(c, 0.68, 0.13, 0.84, 0.31, 0.07, MAT.woodDk); kBar(c, 0.93, 0.08, 0.45, 0.42, 0.075, MAT.wood); });
      poly(c, [0.66, 0.91, 0.74, 0.84, 0.85, 0.82, 0.91, 0.77, 0.97, 0.75, 0.96, 0.96, 0.9, 0.91, 0.8, 0.97, 0.71, 0.96], "#41689a", INK); // the catch
    },
    sled(c) { // a wooden sled seen from above: two runners that stand clear of the load and curl to a point at the front, a rolled blanket, and a load roped down
      const wood = "#7a4a22";
      for (const s of [-1, 1]) cord(c, [0.5 + s * 0.36, 0.07, 0.5 + s * 0.37, 1.45, 0.5 + s * 0.33, 1.68, 0.5 + s * 0.22, 1.83, 0.5 + s * 0.05, 1.93], 0.1, wood);
      for (const y of [0.16, 0.52, 0.9, 1.28]) kBlock(c, 0.13, y, 0.74, 0.11, MAT.wood, 0.02);
      kBlock(c, 0.22, 1.58, 0.56, 0.1, MAT.wood, 0.02);
      kPoly(c, [0.36, 0.55, 0.43, 0.5, 0.57, 0.5, 0.64, 0.55, 0.69, 0.74, 0.67, 1.2, 0.6, 1.36, 0.5, 1.4, 0.4, 1.36, 0.33, 1.2, 0.31, 0.74], [0, "#c09455"]);
      kBlock(c, 0.27, 0.19, 0.46, 0.25, [0, "#8d3b30"], 0.11, 2);
      for (const y of [0.74, 1.12]) cord(c, [0.24, y, 0.5, y + 0.05, 0.76, y], 0.055, "#efdcae");
    },
    hide_rack(c) { // a pelt, four legs wide, laced into a frame of poles
      for (const x of [0.06, 1.8]) kBlock(c, x, 0.04, 0.14, 0.93, MAT.woodDk, 0.04);
      kBlock(c, 0.03, 0.07, 1.94, 0.1, MAT.wood, 0.04);
      kBlock(c, 0.06, 0.81, 1.88, 0.1, MAT.wood, 0.04);
      const lace = PRINT || SKETCH ? INK : "#5f3d1d";
      thin(c, 0.8, () => { for (const p of [[0.32, 0.23, 0.2, 0.14], [1.68, 0.23, 1.8, 0.14], [0.38, 0.75, 0.2, 0.85], [1.62, 0.75, 1.8, 0.85], [1, 0.22, 1, 0.14], [0.44, 0.46, 0.2, 0.47], [1.56, 0.46, 1.8, 0.47], [1, 0.8, 1, 0.84]]) line(c, p, lace); });
      kPoly(c, [0.3, 0.22, 0.5, 0.31, 0.68, 0.27, 0.87, 0.3, 0.93, 0.21, 1.07, 0.21, 1.13, 0.3, 1.32, 0.27, 1.5, 0.31, 1.7, 0.22, 1.62, 0.39, 1.5, 0.46, 1.54, 0.56, 1.66, 0.77, 1.46, 0.69, 1.24, 0.68, 1.06, 0.73, 1, 0.82, 0.94, 0.73, 0.76, 0.68, 0.54, 0.69, 0.34, 0.77, 0.46, 0.56, 0.5, 0.46, 0.38, 0.39], [0, "#a65f33"]);
      if (!PRINT) poly(c, [0.66, 0.46, 0.86, 0.41, 1.14, 0.42, 1.36, 0.47, 1.14, 0.55, 0.86, 0.55], "#70401f");
    },
    frozen_figure(c) { // a traveller sunk on their heels, the hood bowed over so that no face shows, the arms wrapped round, frost on hood and shoulders, a staff at their side
      kBar(c, 0.88, 0.07, 0.86, 0.96, 0.08, MAT.wood);
      lee(c, [0.36, 0.34, 0.23, 0.4, 0.13, 0.52, 0.2, 0.66, 0.17, 0.74, 0.07, 0.84, 0.09, 0.95, 0.46, 0.93, 0.84, 0.95, 0.86, 0.84, 0.74, 0.74, 0.72, 0.66, 0.81, 0.52, 0.71, 0.4, 0.58, 0.34], "#2c3b58", "#5872a0", 0.11);
      const fold = PRINT || SKETCH ? INK : "#1b2740";
      thin(c, 0.8, () => { line(c, [0.47, 0.72, 0.46, 0.92], fold); line(c, [0.2, 0.83, 0.28, 0.79, 0.37, 0.84], fold); line(c, [0.56, 0.84, 0.65, 0.79, 0.74, 0.83], fold); });
      cord(c, [0.22, 0.56, 0.38, 0.69, 0.66, 0.67], 0.1, "#6783b0"); // the arms, wrapped round, the hands tucked away
      lee(c, [0.29, 0.43, 0.28, 0.24, 0.37, 0.1, 0.5, 0.03, 0.62, 0.1, 0.69, 0.24, 0.68, 0.43, 0.59, 0.54, 0.48, 0.61, 0.38, 0.54], "#33456a", "#6783b0", 0.1);
      thin(c, 1.4, () => line(c, [0.37, 0.45, 0.48, 0.53, 0.6, 0.45], fold)); // under the low brim of the hood
      if (PRINT) return; // in print every shape is outlined, and a patch of rime inside the cloak reads as noise
      const rime = "#f7fbff";
      poly(c, [0.3, 0.24, 0.37, 0.11, 0.5, 0.04, 0.61, 0.1, 0.67, 0.23, 0.6, 0.2, 0.55, 0.28, 0.48, 0.18, 0.41, 0.29, 0.37, 0.21], rime, INK);
      poly(c, [0.13, 0.52, 0.2, 0.42, 0.29, 0.38, 0.29, 0.47, 0.23, 0.48, 0.2, 0.6], rime, INK);
      poly(c, [0.81, 0.52, 0.75, 0.43, 0.68, 0.4, 0.7, 0.48, 0.74, 0.49, 0.75, 0.6], rime, INK);
      poly(c, [0.08, 0.93, 0.14, 0.84, 0.23, 0.89, 0.3, 0.94], rime, INK);
      poly(c, [0.66, 0.94, 0.75, 0.83, 0.85, 0.93], rime, INK);
    },
    woodpile(c) { // split logs stacked with their pale ends to the front, under a lumpy cap of snow
      const bark = "#4c2f16", grain = PRINT || SKETCH ? INK : "#7a4c20";
      /** One log end: a ring of bark round pale wood, and the splits from its heart. A half log has its flat side down, where the axe went. */
      const end = (x: number, y: number, r: number, turn: number, half: boolean) => {
        const shape = (k: number) => { const p: number[] = []; for (let i = 0; i <= 14; i++) { const a = Math.PI + i * (half ? Math.PI : TAU) / 14; p.push(x + Math.cos(a) * r * k, y + (half ? r * 0.42 : 0) + Math.sin(a) * r * k); } return p; };
        poly(c, shape(1), bark, INK);
        if (!PRINT) kPoly(c, shape(0.74), [0, "#e8bd77"], 16);
        thin(c, 0.7, () => { const hy = half ? y + r * 0.3 : y; for (const a of half ? [-1.2, -2.2] : [turn, turn + 2.2, turn + 4.1]) line(c, [x, hy, x + Math.cos(a) * r * 0.6, hy + Math.sin(a) * r * 0.6], grain); });
      };
      kBlock(c, 0.08, 0.3, 1.84, 0.64, [0, bark], 0.14);
      for (const [x, turn, half] of [[0.43, 1.9, 1], [0.81, -0.4, 0], [1.19, 2.7, 1], [1.57, 0.6, 0]]) end(x, 0.5, 0.2, turn, !!half);
      for (const [x, turn, half] of [[0.24, 0.2, 0], [0.62, 2.3, 1], [1, -1.1, 0], [1.38, 1.4, 1], [1.76, 2.9, 0]]) end(x, 0.77, 0.2, turn, !!half);
      lee(c, [0.03, 0.34, 0.09, 0.16, 0.28, 0.05, 0.6, 0.1, 0.94, 0.03, 1.3, 0.09, 1.62, 0.04, 1.9, 0.15, 1.97, 0.34, 1.84, 0.42, 1.72, 0.33, 1.54, 0.42, 1.3, 0.33, 1.06, 0.41, 0.82, 0.33, 0.58, 0.42, 0.34, 0.33, 0.18, 0.44], SNOW_BLUE, SNOW, 0.09);
    },
    // ---- end #46
  };

  /* ---- creatures (#37): one drawing per body shape, on the 64-unit sprite grid (x from the centre line, y down, feet at 64).
     A shape draws only through a painter P, which the map token and the first-person sprite each supply:
     box(x, y, w, h, k, f), cyl(x, y, w, h, k), orb(x, y, r, k), pg(points, k, f), bar(x1, y1, x2, y2, w, k) and dot(x, y, r, k), where k is a hex colour.
     One drawing therefore serves both views. FEATS holds each shape's features; a shape calls its feature three times, with front -1 (before anything is
     drawn; it may reshape d), 0 (after the torso, before the arms and head) and 1 (after everything). -1 is truthy, so `if (!front)` means phase 0 alone. ---- */
  const hairCap = (P: Painter, d: { hr: number; hy: number }, c: string) => { const r = d.hr, y = d.hy; P.pg([-r * 0.98, y - r * 0.05, -r * 0.8, y - r * 0.8, 0, y - r * 1.1, r * 0.8, y - r * 0.8, r * 0.98, y - r * 0.05, r * 0.7, y - r * 0.42, 0, y - r * 0.52, -r * 0.7, y - r * 0.42], c, 2); }; // hair over the forehead
  /** A body of jelly standing on the ground: t is its outline from left to right, each point an x and a height. */
  const jelly = (P: Painter, k: string, t: number[]) => P.pg(t.map((v, i) => (i % 2 ? 63 - v : v)), k, 2);
  const FEATS: { [S in Shape]: Record<string, FeatFn<ShapeDims[S]>> } = { humanoid: {
    ears(P, d, front) { if (!front) for (const s of [-1, 1]) P.pg([s * d.hr * 0.72, d.hy - d.hr * 0.3, s * d.hr * 2.05, d.hy - d.hr * 0.72, s * d.hr * 0.78, d.hy + d.hr * 0.38], d.k, 0); },
    club(P, d, front) { const x = -d.ax; if (!front) P.pg([x - 1.4, d.ay - 5, x + 1.4, d.ay - 4, x - 3, 63.5, x - 14, 60], "#9a6b3c", 2); },
    horns(P, d, front) { if (front === 1) for (const s of [-1, 1]) P.pg([s * d.hr * 0.3, d.hy - d.hr * 0.9, s * d.hr * 0.85, d.hy - d.hr * 0.7, s * d.hr * 1.45, d.hy - d.hr * 1.9], "#ddd5bf", 0); },
    tusks(P, d, front) { if (front === 1) for (const s of [-1, 1]) P.pg([s * d.hr * 0.3, d.hy + d.hr * 0.58, s * d.hr * 0.6, d.hy + d.hr * 0.58, s * d.hr * 0.5, d.hy + d.hr * 0.12], "#f6f1e2", 0); },
    snout(P, d, front) {
      if (!front) for (const s of [-1, 1]) P.pg([s * d.hr * 0.4, d.hy - d.hr * 0.5, s * d.hr * 0.68, d.hy - d.hr * 1.55, s * d.hr * 0.98, d.hy - d.hr * 0.25], d.k, 0);
      if (front === 1) { P.cyl(-d.hr * 0.5, d.hy + d.hr * 0.18, d.hr, d.hr * 0.6, mix(d.k, "#000000", 0.12)); P.dot(0, d.hy + d.hr * 0.3, Math.max(1, d.hr * 0.13), "#1a1418"); }
    },
    hood(P, d, front) {
      if (!front) P.orb(0, d.hy + d.hr * 0.1, d.hr * 1.2, d.g);
      if (front === 1) P.pg([-d.hr * 0.98, d.hy - d.hr * 0.05, -d.hr * 0.8, d.hy - d.hr * 0.8, 0, d.hy - d.hr * 1.1, d.hr * 0.8, d.hy - d.hr * 0.8, d.hr * 0.98, d.hy - d.hr * 0.05, d.hr * 0.7, d.hy - d.hr * 0.42, 0, d.hy - d.hr * 0.52, -d.hr * 0.7, d.hy - d.hr * 0.42], d.g, 2);
    },
    robe(P, d, front) { if (!front) P.pg([-d.ww, d.yh, d.ww, d.yh, d.ww * 1.5, 64, -d.ww * 1.5, 64], d.g, 2); },
    sword(P, d, front) {
      const x = -d.ax, u = d.u, top = Math.max(2, d.ay - 30 * u);
      if (!front) { P.pg([x - 1.3 * u, d.ay - 4, x + 1.3 * u, d.ay - 4, x + 1.1 * u, top + 3, x, top, x - 1.1 * u, top + 3], "#c0c6ce", 0); P.box(x - 4 * u, d.ay - 5, 8 * u, 2.2, "#3a2a1c", 0); }
    },
    spear(P, d, front) { const x = -d.ax; if (!front) { P.box(x - 1, 6, 2, 58, "#9a6b3c", 0); P.pg([x - 2.4, 6, x + 2.4, 6, x, 0.5], "#c0c6ce", 0); } },
    bow(P, d, front) {
      const x = d.ax, y = d.ay, n = Math.min(20, 62 - y);
      if (!front) { P.pg([x + 0.5, y - n, x + 4.5, y - n * 0.6, x + 6, y, x + 4.5, y + n * 0.6, x + 0.5, y + n, x + 2.6, y + n * 0.55, x + 3.6, y, x + 2.6, y - n * 0.55], "#8a5a2c", 0); P.box(x + 0.2, y - n, 0.9, n * 2, "#e6dfce", 0); }
    },
    shield(P, d, front) { // a knight's long shield with a pale cross, on the side away from the number badge, which covers the token's lower right
      if (front === 1) { const x = 3 - d.ax, y = d.sy + 5, k = "#2f4a7a", w = "#ece6d2"; P.pg([x - 9, y + 1.5, x, y, x + 9, y + 1.5, x + 9, y + 13, x + 5, y + 20, x, y + 24, x - 5, y + 20, x - 9, y + 13], k, 2); P.box(x - 1.8, y + 2.5, 3.6, 18, w, 0); P.box(x - 7, y + 7, 14, 3.6, w, 0); }
    },
    staff(P, d, front) { const x = -d.ax; if (!front) { P.box(x - 1.1, 9, 2.2, 55, "#8a5a2c", 0); P.orb(x, 6, 4, "#a8d8f0"); } },
    claws(P, d, front) { if (front === 1) for (const s of [-1, 1]) for (const o of [-0.5, 0, 0.5]) { const x = s * d.ax + o * d.aw, y = d.ay + d.aw * 0.4; P.pg([x - 0.9, y, x + 0.9, y, x, y + 4.5 * d.u], "#2a2420", 0); } },
    bones(P, d, front) {
      if (front === 1) {
        for (let i = 0; i < 3; i++) P.box(-d.ww * 0.8, d.sy + 5 + i * 4.2, d.ww * 1.6, 1.5, "#3a342a", 0);
        P.box(-0.8, d.sy + 3, 1.6, d.yh - d.sy - 3, "#3a342a", 0);
        for (const s of [-1, 1]) P.dot(s * d.hr * 0.36, d.hy + d.hr * 0.08, Math.max(1.6, d.hr * 0.24), "#1a1418");
      }
    },
    cape(P, d, front) { if (front === -1) P.pg([-d.sw * 0.9, d.sy, d.sw * 0.9, d.sy, d.sw * 1.9, 62, -d.sw * 1.9, 62], mix(d.g, "#7a1c2e", 0.5), 2); },
    wraps(P, d, front) {
      if (front === 1) {
        const c = mix(d.g, "#ffffff", 0.4);
        for (let i = 0; i < 3; i++) { const y = d.sy + 7 + i * 6; P.pg([-d.ww, y + 2, d.ww, y - 2, d.ww, y + 0.4, -d.ww, y + 4.4], c, 0); }
        for (const [y, w] of [[-0.5, 0.86], [0.78, 0.62]]) P.pg([-d.hr * w, d.hy + d.hr * y + d.hr * 0.12, d.hr * w, d.hy + d.hr * y - d.hr * 0.12, d.hr * w, d.hy + d.hr * y + d.hr * 0.1, -d.hr * w, d.hy + d.hr * y + d.hr * 0.34], c, 0);
      }
    },
    reach(P, d, front) { if (front === 1) for (const s of [-1, 1]) { const x = s * d.sw * 0.62; P.cyl(x - d.aw / 2, d.sy + 4, d.aw, 12, d.k); P.orb(x, d.sy + 4, d.aw * 0.7, d.k); } },
    axe(P, d, front) {
      const x = -d.ax, u = d.u, top = Math.max(5, d.ay - 22 * u);
      if (!front) { P.box(x - 1.1 * u, top - 2, 2.2 * u, d.ay + 8 - top, "#8a5a2c", 0); P.pg([x - 1 * u, top, x - 5.5 * u, top - 1, x - 6 * u, top + 10 * u, x - 1 * u, top + 8 * u], "#aab2bc", 0); }
    },
    rock(P, d, front) { // held at the chest in both hands: overhead would draw above the top of the texture
      if (front === 1) { const y = d.sy + 10, r = 9.5; for (const s of [-1, 1]) P.bar(s * d.sw, d.sy + 3, s * (r - 1), y + 2, d.aw, d.k); P.orb(0, y, r, mix(d.g, "#9a9a9a", 0.4)); P.orb(-2.5, y - 2.5, 2.4, "#6a6a66"); for (const s of [-1, 1]) P.orb(s * (r - 1), y + 2, d.aw * 0.7, d.k); }
    },
  },
  /* The beast (profile, facing the viewer's left). Its shape builds d (bl body length, bh body height, ll leg length, lw leg width, hr head radius, sn snout length, nk neck rise,
     ear 0 pointed, 1 round, 2 big round, bc belly colour, tl a tail drawing or null, n copies, skip: the feature draws the whole animal) and a feature's phase -1 may reshape it. */
  beast: {
    rat(P, d, front) { // round ears, a long thin pink tail
      if (front === -1) { d.ear = 2; d.ll = 11; d.hr = 12; d.sn = 1; d.sh = 0.7; d.tl = (P: Painter, d: BeastDims) => { const t = "#d49a96", x = d.bl / 2 - 3, y = d.by + d.bh * 0.45, u = d.bl / 34; P.bar(x, y, x + 8 * u, y + 5 * u, 1.7, t); P.bar(x + 8 * u, y + 5 * u, x + 16 * u, y + 8 * u, 1.5, t); P.bar(x + 16 * u, y + 8 * u, x + 24 * u, y + 5 * u, 1.3, t); }; }
      if (front === 1) P.dot(d.x0 + 1, d.hy + d.hr * 0.4, Math.max(1.2, d.hr * 0.2), "#e0a0a0");
    },
    swarm(P, d, front) { FEATS.beast.rat(P, d, front); if (front === -1) d.n = 3; }, // the body three times over, small
    bear(P, d, front) { // a short snout, round ears, a stub of a tail, a hump at the shoulder
      if (front === -1) { d.sn = 0.55; d.ear = 1; d.tl = (P: Painter, d: BeastDims) => P.orb(d.bl / 2 - 1, d.by + d.bh * 0.3, d.bh * 0.15, d.k); }
      if (!front) P.orb(-d.bl / 2 + d.bh * 0.95, d.by + d.bh * 0.2, d.bh * 0.33, d.k);
    },
    polar(P, d, front) { // a polar bear: a small, long head on a long raised neck, a big black nose, no hump, and wide paws with black claws
      if (front === -1) { d.bl = 49; d.nk = 5; d.hr = 9.5; d.sn = 0.95; d.sh = 0.95; d.ear = 1; d.nose = 0; d.tl = (P: Painter, d: BeastDims) => P.orb(d.bl / 2 - 1, d.by + d.bh * 0.3, d.bh * 0.13, d.k); }
      if (front === 1) {
        const r = d.hr, y = d.hy;
        P.orb(d.x0 + r * 0.12, y + r * 0.35, r * 0.36, "#1a1418"); P.bar(d.x0 + r * 0.3, y + r * 0.92, d.hx - r * 0.35, y + r * 0.72, 0.9, "#1a1418");
        for (const x of [-d.bl / 2 + d.lw, d.bl / 2 - d.lw * 1.6]) { P.cyl(x - 4, 57.5, d.lw + 5, 6.5, d.k); if (!P.paper) for (const o of [0, 2.6, 5.2]) P.pg([x - 4.5 + o, 61, x - 2.7 + o, 61, x - 5 + o, 63.8], "#1a1418", 0); }
      }
    },
    frost(P, d, front) { // a winter wolf: a spiky ruff round the neck, shards of ice down the back, two sharp ears, a fang and a brush of a tail
      const x = d.hx, y = d.hy, r = d.hr, ice = "#7fb2d2";
      if (front === -1) { d.sn = 1.15; d.sh = 0.75; d.hr = 10; d.tl = (P: Painter, d: BeastDims) => { const x = d.bl / 2, y = d.by; P.pg([x - 3, y + 2, x + 7, y - 2, x + 17, y + 3, x + 24, y + 13, x + 14, y + 12, x + 12, y + 16, x + 6, y + 11, x - 3, y + 10], d.k, 2); }; }
      if (!front) {
        for (const [a, h] of [[-9, 13], [-1, 16], [8, 12], [16, 9], [23, 6]]) P.pg([a - 4, d.by + 2, a + 4, d.by + 2, a + 4.5, d.by - h], ice, 0);
        const q: number[] = [], cx = x + r * 0.9, cy = y + r * 0.4; for (let i = 0; i < 15; i++) { const a = -0.8 + i * 0.24, l = r * (i % 2 ? 1.35 : 2.05); q.push(cx + Math.cos(a) * l, cy + Math.sin(a) * l); }
        P.pg(q, mix(d.g, "#6f8ea2", 0.45), 2);
        P.pg([x + r * 0.45, y - r * 0.7, x + r * 1.2, y - r * 1.75, x + r * 1.3, y - r * 0.2], mix(d.k, "#000000", 0.2), 0);
      }
      if (front === 1) P.pg([d.x0 + r * 0.45, y + r * 0.72, d.x0 + r * 0.8, y + r * 0.72, d.x0 + r * 0.6, y + r * 1.25], "#f6f1e2", 0);
    },
    tusks(P, d, front) { // a pig's disc nose, two pale tusks, a bristly ridge down the back
      if (front === -1) d.sn = 0.8;
      if (!front) { const n = 7, w = (d.bl - d.bh * 0.6) / n; for (let i = 0; i < n; i++) { const x = -d.bl / 2 + d.bh * 0.5 + i * w; P.pg([x, d.by + 2, x + w * 0.5, d.by - 4, x + w, d.by + 2], d.g, 0); } }
      if (front === 1) { const x = d.x0, y = d.hy + d.hr * 0.55, r = d.hr; P.orb(x + r * 0.35, y, r * 0.45, mix(d.k, "#d8a090", 0.55)); for (const s of [0, 1]) P.pg([x + r * (0.5 + s * 0.5), y + r * 0.4, x + r * (0.9 + s * 0.5), y + r * 0.4, x + r * (0.55 + s * 0.5), y - r * 0.5], "#f6f1e2", 0); }
    },
    mane(P, d, front) { // a big ball of mane behind the head, round ears, a tuft on the tail
      if (front === -1) d.ear = 1;
      if (!front) { P.orb(d.tx, d.ty, d.hr * 0.3, d.g); P.orb(d.hx + d.hr * 0.9, d.hy + d.hr * 0.3, d.hr * 1.4, d.g); }
    },
    stripes(P, d, front) { // dark bars down the body, a cream belly, a few on the face
      if (front === -1) { d.bc = "#f1e6d0"; d.ear = 1; }
      if (!front) { const n = 6, w = (d.bl - d.bh) / (n - 1); for (let i = 0; i < n; i++) { const x = -d.bl / 2 + d.bh * 0.5 + i * w - w * 0.3; P.pg([x, d.by + 1.5, x + w * 0.45, d.by + 1.5, x + w * 0.2, d.by + d.bh * 0.62, x - w * 0.15, d.by + d.bh * 0.5], d.g, 0); } }
      if (front === 1) for (const o of [-0.1, 0.45]) P.box(d.hx + d.hr * 0.2, d.hy + d.hr * o, d.hr * 0.5, Math.max(1, d.hr * 0.14), d.g, 0);
    },
    hooves(P, d, front) { // a horse: longer legs, a raised neck, a long head, a mane, a flowing tail, hooves, and a saddle cloth in the garb colour
      if (front === -1) { d.ll = 22; d.bh = 22; d.lw = 6; d.nk = 7; d.hr = 8.5; d.sn = 1.25; d.bc = mix(d.k, "#ffffff", 0.12); const m = mix(d.k, "#000000", 0.5); d.m = m; d.tl = (P: Painter, d: BeastDims) => { const x = d.bl / 2, y = d.by; P.pg([x - 3, y + 1, x + 6, y + 5, x + 10, y + 24, x + 6, y + 25, x + 2, y + 11, x - 3, y + 9], m, 2); }; }
      if (!front) P.pg([-d.bl * 0.1 - 9, d.by - 0.5, -d.bl * 0.1 + 9, d.by - 0.5, -d.bl * 0.1 + 11, d.by + d.bh * 0.55, -d.bl * 0.1 - 11, d.by + d.bh * 0.55], d.g, 2);
      if (front === 1) {
        for (const x of [-d.bl / 2 + d.lw, d.bl / 2 - d.lw * 1.6]) for (const o of [0, 2]) P.box(x + o - 0.4, 60.5, d.lw + 0.8, 3.5, "#2a2018", 0);
        const hx = d.hx, hy = d.hy, r = d.hr, bx = -d.bl / 2 + d.bh * 0.85;
        P.pg([hx + r * 0.1, hy - r * 1.0, hx + r * 0.95, hy - r * 0.55, bx + 3, d.by + 2, bx - 3, d.by - 5], d.m, 2);
      }
    },
    barded(P, d, front) { // a warhorse (#177): a horse in a long cloth with a pale hem and a cross on the chest, and a high saddle. The marks sit at the front half, the part a map token shows
      const x = -d.bl / 2, y = d.by, pale = "#f3e6c4";
      if (front) FEATS.beast.hooves(P, d, front);
      else {
        P.pg([d.hx + d.hr * 0.45, d.hy + d.hr * 0.95, d.hx + d.hr * 1.05, d.hy - d.hr * 0.2, x + d.bh, y - 1, -x + 2, y - 1, -x + 3, 50, x + 13, 50, x - 3, 50, x - 4, y + 8], d.g, 2);
        P.box(x - 3, 46, d.bl + 6, 4.5, pale, 0);
        P.box(x + 7, y + 6, 3.6, 16, pale, 0); P.box(x + 2, y + 11, 13.6, 3.6, pale, 0);
        P.pg([-8, y - 9, -3, y - 3, 6, y - 3, 11, y - 9, 13, y + 8, -8, y + 8], "#4a2f1c", 2);
      }
    },
    beak(P, d, front) { // an owl's head on a bear: a ruff of feathers, a pale face, big round eyes, a hooked beak
      if (front === -1) { d.sn = 0.3; d.ear = 1; d.nose = 0; d.tl = (P: Painter, d: BeastDims) => P.orb(d.bl / 2 - 1, d.by + d.bh * 0.3, d.bh * 0.15, d.k); }
      if (!front) { P.orb(d.hx + d.hr * 0.3, d.hy + d.hr * 0.2, d.hr * 1.4, d.g); P.orb(-d.bl / 2 + d.bh * 0.95, d.by + d.bh * 0.2, d.bh * 0.33, d.k); }
      if (front === 1) {
        const x = d.hx, y = d.hy, r = d.hr;
        P.orb(x - r * 0.1, y - r * 0.05, r * 0.95, mix(d.g, "#ffffff", 0.45));
        for (const o of [-0.1, 0.55]) { P.orb(x - r * 0.45 + o * r * 0.7, y - r * 0.2, r * 0.36, "#f6f2e8"); P.dot(x - r * 0.5 + o * r * 0.7, y - r * 0.2, r * 0.17, "#1a1418"); }
        P.pg([x - r * 0.55, y - r * 0.05, x - r * 1.5, y + r * 0.35, x - r * 1.55, y + r * 1.1, x - r * 1.1, y + r * 0.7, x - r * 0.55, y + r * 0.7], "#e0b040", 2);
      }
    },
    spider(P, d, front) { // eight bent legs, a round abdomen with a red mark, a small head with a cluster of eyes; it draws the whole animal itself
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const u = d.bl / 52, cy = 64 - 26 * u, ox = -6 * u, k = d.k, ld = mix(k, "#ffffff", 0.1), w = 3 * u;
        const L = [[-12, -27, -17, -35], [-9, -17, -20, -20], [4, 16, -19, 22], [8, 28, -15, 37]];
        for (const o of [4, 0]) for (const [rx, kx, ky, fx] of L) { const a = ox + rx * u + o * u, y = cy + o * -0.4 * u, c = o ? mix(k, "#000000", 0.35) : ld; P.bar(a, y, ox + kx * u + o * u, cy + ky * u, w, c); P.bar(ox + kx * u + o * u, cy + ky * u, ox + fx * u + o * u, 63, w * 0.8, c); }
        P.orb(ox + 15 * u, cy + 2 * u, 13 * u, k); P.pg([ox + 15 * u, cy - 5 * u, ox + 19 * u, cy + 2 * u, ox + 15 * u, cy + 9 * u, ox + 11 * u, cy + 2 * u], d.g, 0);
        P.orb(ox - 8 * u, cy, 9 * u, k);
        for (const [x, y, r] of [[-14, -3, 1.6], [-14, 1, 1.3], [-10, -5, 1.2]]) P.dot(ox + x * u, cy + y * u, r * u, d.g);
      }
    },
    jaws(P, d, front) { // a crocodile: long, low, a thick tail, a ridge of scutes, a long snout with a line of teeth
      if (front === -1) { d.bl = Math.round(d.bl * 1.1); d.bh = Math.round(d.bh * 0.8); d.ll = 8; d.nk = 2; d.hr = Math.round(d.hr * 0.75); d.sn = 2.6; d.sh = 0.8; d.ear = -1; d.tl = (P: Painter, d: BeastDims) => { const x = d.bl / 2, y = d.by, h = d.bh; P.pg([x - 4, y + 1, x + 14, y + h * 0.3, x + 30, y + h * 0.78, x + 14, y + h * 0.78, x - 4, y + h], d.k, 2); }; }
      if (!front) for (let i = 0; i < 9; i++) { const x = -d.bl / 2 + d.bh * 0.5 + i * (d.bl + 14 - d.bh * 0.5) / 9; P.pg([x, d.by + 1, x + 3, d.by + 1, x + 1.5, d.by - 3], mix(d.k, "#000000", 0.35), 0); }
      if (front === 1) {
        const y = d.hy + d.hr * 0.5, w = d.hx - d.x0 - d.hr * 0.3;
        P.box(d.x0 + 1, y, w, 1.2, "#2a1a14", 0);
        for (let i = 0; i < 7; i++) { const x = d.x0 + 2 + i * (w - 4) / 6; P.pg([x, y + 1.2, x + 2, y + 1.2, x + 1, y + 4.2], "#f6f1e2", 0); P.pg([x + 1.6, y, x + 3.6, y, x + 2.6, y - 2.6], "#f6f1e2", 0); }
      }
    },
  },
  /* The snake (front on): three coils, a raised neck and a head. Its shape builds d (sc build scale, hr head radius, hx head x, nm neck width, tg tongue, eye eyes, sn snout, wide a broad head). */
  snake: {
    worm(P, d, front) { // a purple worm: a huge head that is nearly all round maw, ringed with teeth, with no eyes and no tongue
      // and no lip ring, whose outline beside the head's put the blitted-up token over 3 levels from the export (editor-kit-cache.cjs, 1d)
      if (front === -1) { d.hr *= 1.7; d.nm = 1.9; d.tg = d.eye = d.sn = 0; d.hx = 2; }
      if (front === 1) {
        const x = d.hx, y = d.hy, r = d.hr;
        P.dot(x, y, r * 0.7, "#2a0f20");
        for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2, s = 0.2, q = r * 0.72; P.pg([x + Math.cos(a - s) * q, y + Math.sin(a - s) * q, x + Math.cos(a + s) * q, y + Math.sin(a + s) * q, x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4], "#f1e6d0", 0); }
        P.dot(x, y, r * 0.28, "#12060e");
      }
    },
    naga(P, d, front) { // a cobra: a wide hood with a banded throat, a wedge of a head, slit eyes, fangs and a long forked tongue
      if (front === -1) { d.hr *= 1.1; d.tg = d.eye = d.sn = 0; d.hx = 0; }
      const y = d.hy, r = d.hr, dk = mix(d.k, "#000000", 0.45);
      if (!front) {
        P.pg([0, y - r * 0.9, -r * 1.1, y - r * 0.4, -r * 1.65, y + r * 0.2, -r * 1.85, y + r * 0.9, -r * 1.55, y + r * 1.8, -r * 0.6, y + r * 2.8, r * 0.6, y + r * 2.8, r * 1.55, y + r * 1.8, r * 1.85, y + r * 0.9, r * 1.65, y + r * 0.2, r * 1.1, y - r * 0.4], d.k, 2);
        P.pg([-r * 0.62, y + r * 0.6, r * 0.62, y + r * 0.6, r * 0.5, y + r * 2.8, -r * 0.5, y + r * 2.8], d.g, 0);
        for (let i = 0; i < 4; i++) P.box(-r * 0.55, y + r * (1.1 + i * 0.47), r * 1.1, r * 0.13, dk, 0);
      }
      if (front === 1) {
        P.pg([-r * 0.62, y - r * 0.85, r * 0.62, y - r * 0.85, r * 1.12, y - r * 0.1, r * 0.8, y + r * 0.62, r * 0.36, y + r * 1.1, -r * 0.36, y + r * 1.1, -r * 0.8, y + r * 0.62, -r * 1.12, y - r * 0.1], d.k, 2);
        P.pg([-r * 0.1, y + r * 1.05, r * 0.1, y + r * 1.05, r * 0.1, y + r * 1.75, r * 0.5, y + r * 2.3, 0, y + r * 1.95, -r * 0.5, y + r * 2.3, -r * 0.1, y + r * 1.75], "#c8372d", 0);
        for (const s of [-1, 1]) {
          P.pg([s * r * 0.24, y + r * 0.08, s * r * 0.4, y - r * 0.32, s * r * 0.92, y - r * 0.4, s * r * 0.72, y + r * 0.05], "#f4d03a", 0); P.pg([s * r * 0.5, y - r * 0.36, s * r * 0.64, y - r * 0.38, s * r * 0.56, y + r * 0.06], "#1a1418", 0);
          P.pg([s * r * 0.3, y + r * 0.86, s * r * 0.54, y + r * 0.78, s * r * 0.4, y + r * 1.5], "#f6f1e2", 0); P.dot(s * r * 0.18, y + r * 0.62, Math.max(0.8, r * 0.08), "#1a1418");
        }
      }
    },
  },
  /* The blob (front on): a dome of jelly with bubbles in it. Its shape builds d (a half width, b height of the dome, skip: the feature draws the whole animal). */
  blob: {
    arms(P, d, front) { // the ochre jelly: a mound that rears up in two thick, round-headed arms, one higher than the other
      if (front === -1) d.skip = 1;
      if (front === 1) {
        jelly(P, d.k, [-37, 0, -36, 10, -32, 17, -31, 28, -29, 36, -24, 41, -18, 42, -13, 39, -10, 32, -9, 25, -6, 21, -2, 22, 0, 30, 1, 44, 4, 53, 9, 57, 15, 57, 20, 53, 23, 45, 24, 32, 27, 23, 32, 17, 36, 9, 37, 0]);
        for (const [x, y, r] of [[-22, 30, 4.4], [11, 15, 4.6], [14, 31, 3], [-25, 49, 3], [-7, 52, 4], [18, 50, 4.8]]) P.orb(x, y, r, d.g);
      }
    },
    puddle(P, d, front) { // the gray ooze: a wide, low pool with one swell in it
      if (front === -1) d.skip = 1;
      if (front === 1) {
        jelly(P, d.k, [-39, 0, -38, 8, -33, 13, -27, 16, -22, 24, -17, 31, -10, 34, -3, 31, 2, 23, 7, 17, 12, 16, 17, 20, 22, 21, 27, 18, 32, 12, 38, 8, 39, 0]);
        for (const [x, y, r] of [[-11, 41, 5], [-27, 54, 3], [1, 53, 4], [20, 52, 3.4]]) P.orb(x, y, r, d.g);
      }
    },
    cube(P, d, front) { // a tall rounded block of jelly with a skull and a bone inside (lighter tones stand for see-through, since a sprite cannot be)
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const b = "#ece6d2";
        P.pg([-28, 14, 28, 14, 28, 57, 22, 63, -22, 63, -28, 57], d.k, 0); P.pg([-28, 14, -22, 7, 22, 7, 28, 14], mix(d.k, "#ffffff", 0.3), 0);
        for (const [x, y, r] of [[-19, 52, 3.4], [18, 24, 2.6], [20, 52, 3], [-3, 22, 2.2]]) P.orb(x, y, r, d.g);
        P.orb(-8, 35, 7.5, b); P.box(-12, 40, 8, 6, b, 0); for (const s of [-1, 1]) P.dot(-8 + s * 3, 35, 2, "#2a3a34");
        P.bar(8, 28, 17, 50, 3.2, b); for (const [x, y] of [[8, 28], [17, 50]]) P.orb(x, y, 3, b);
      }
    },
    vines(P, d, front) { // leafy clumps on the mound, and dark strands hanging over it
      if (front === 1) {
        for (const [x, y, r] of [[-14, 24, 6.5], [8, 19, 5.5], [20, 32, 6]]) P.orb(x, y, r, d.g);
        for (const [x, n, s] of [[-26, 22, -3], [-15, 30, 3], [-3, 24, -3], [9, 32, 3], [20, 26, -3], [30, 20, 3]]) { const y = 62 - d.b * Math.sqrt(1 - x * x / (d.a * d.a)) + 3, c = mix(d.k, "#000000", 0.45); P.bar(x, y, x + s, y + n / 2, 3.4, c); P.bar(x + s, y + n / 2, x, y + n, 3, c); }
      }
    },
    chest(P, d, front) { // a wooden chest with a toothed mouth and a tongue: the blob as a mimic
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const iron = "#4a4036";
        P.box(-30, 41, 60, 22, d.k, 0); P.pg([-30, 33, -28, 21, -18, 14, 18, 14, 28, 21, 30, 33], mix(d.k, "#ffffff", 0.12), 2); P.box(-30, 33, 60, 8, "#2a1218", 0);
        for (let i = 0; i < 7; i++) { const x = -29 + i * 8.4; P.pg([x, 33, x + 6, 33, x + 3, 40], d.g, 0); if (i < 6) P.pg([x + 4.2, 41, x + 10.2, 41, x + 7.2, 35], d.g, 0); }
        P.pg([-7, 41, 7, 41, 8, 50, 0, 55, -8, 50], "#b8404a", 0);
        for (const x of [-21, 15]) { P.box(x, 16, 6, 17, iron, 0); P.box(x, 41, 6, 22, iron, 0); }
      }
    },
  },
  /* The flyer (front on, wings raised in a V). Its shape builds d (hr head radius, top the gap above the head, bw body half width, bl body length, wx the wing reach, wy the height of the wing tips,
     wc wing colour, hc head colour, bk body colour, bc belly colour, lk leg colour, pl how far the wing's trailing edge scallops in, dbl 1 for twice the points on it (a feathered edge),
     wfn the wings drawn instead, nl 1 for no legs, skip: the feature draws the whole animal). */
  flyer: {
    bat(P, d, front) { // scalloped leathery wings, big ears, two small fangs
      if (front === -1) { d.pl = 0.34; d.top = 12; }
      if (!front) for (const s of [-1, 1]) { const r = d.hr, y = d.hy; P.pg([s * r * 0.25, y - r * 0.4, s * r * 0.7, y - r * 2, s * r * 1.25, y - r * 0.2], d.k, 0); P.pg([s * r * 0.5, y - r * 0.5, s * r * 0.7, y - r * 1.5, s * r * 0.95, y - r * 0.4], "#d89aa0", 0); }
      if (front === 1) for (const s of [-1, 1]) P.pg([s * d.hr * 0.18, d.hy + d.hr * 0.5, s * d.hr * 0.42, d.hy + d.hr * 0.5, s * d.hr * 0.3, d.hy + d.hr * 0.95], "#f6f1e2", 0);
    },
    beak(P, d, front) { // feathered wings in the body colour, a pale head and chest, a stern brow and a hooked yellow beak; a tawny body (red channel over 160) is a lion's, with thick paws and a tufted tail
      if (front === -1) { d.wc = d.k; d.hc = d.g; d.bc = d.g; d.dbl = 1; d.pl = 0.12; d.lk = "#c8a050"; d.nl = d.lion = parseInt(d.k.slice(1, 3), 16) > 160; }
      if (!front && d.lion) {
        const y = d.by + d.bl, x = d.bw * 0.55, t = mix(d.k, "#000000", 0.3);
        P.bar(d.bw * 0.8, y - 5, d.bw * 2, y + 7, 2.2, d.k); P.orb(d.bw * 2.1, y + 8, 3.4, t);
        for (const s of [-1, 1]) { P.cyl(s * x - 3.2, y - d.bl * 0.5, 6.4, d.bl * 0.5 + 14, d.k); P.orb(s * x, y + 13, 4, d.k); for (const o of [-1.8, 0, 1.8]) P.dot(s * x + o, y + 16.5, 0.9, "#f6f1e2"); }
      }
      if (front === 1) {
        const y = d.hy, r = d.hr;
        for (const s of [-1, 1]) P.pg([s * r * 0.08, y - r * 0.08, s * r * 0.8, y - r * 0.5, s * r * 0.8, y - r * 0.28, s * r * 0.08, y + r * 0.04], "#3a2a1c", 0);
        P.pg([-r * 0.5, y - r * 0.12, r * 0.5, y - r * 0.12, r * 0.34, y + r * 0.55, 0, y + r * 1.3, -r * 0.34, y + r * 0.55], "#e0b040", 2);
        for (const s of [-1, 1]) P.dot(s * r * 0.14, y + r * 0.2, Math.max(0.7, r * 0.07), "#3a2a1c");
      }
    },
    horns(P, d, front) { // small horns, a stern brow, two fangs and a thin tail with a spade tip: the gargoyle
      if (front === -1) { d.pl = 0.3; d.top = 11; }
      if (!front) { const x = d.bw * 0.3, y = d.by + d.bl - 2, ex = x + d.bw * 2.8, ey = y + 2; P.bar(x, y, x + d.bw * 1.6, y + 7, 1.8, d.k); P.bar(x + d.bw * 1.6, y + 7, ex, ey, 1.6, d.k); P.pg([ex - 1.5, ey - 3.5, ex + 4.5, ey + 0.5, ex - 0.5, ey + 3.5], d.k, 0); }
      if (front === 1) {
        const y = d.hy, r = d.hr;
        for (const s of [-1, 1]) {
          P.pg([s * r * 0.3, y - r * 0.85, s * r * 0.9, y - r * 0.65, s * r * 1.35, y - r * 1.8], "#ddd5bf", 0);
          P.pg([s * r * 0.1, y - r * 0.1, s * r * 0.75, y - r * 0.52, s * r * 0.75, y - r * 0.3, s * r * 0.1, y], mix(d.k, "#000000", 0.5), 0);
          P.pg([s * r * 0.2, y + r * 0.52, s * r * 0.45, y + r * 0.52, s * r * 0.32, y + r * 0.95], "#f6f1e2", 0);
        }
      }
    },
    nose(P, d, front) { // a stirge, side on: a swollen body on thin hooked legs, two narrow blades of wing swept back, and a long pale needle
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const w = mix(d.k, "#ffffff", 0.45), v = mix(d.g, "#000000", 0.3);
        P.pg([2, 24, -6, 8, -20, 1, -23, 6, -13, 18, -2, 28], mix(w, "#000000", 0.2), 0); P.bar(0, 25, -20, 3, 1.2, v);
        P.pg([6, 24, 14, 8, 36, 2, 46, 7, 34, 18, 14, 29], w, 0); P.bar(9, 25, 42, 7, 1.3, v); P.bar(10, 26, 32, 16, 1, v);
        for (const [x, u] of [[1, -7], [7, -1], [13, 6], [18, 13]]) { P.bar(x, 40, x + u * 0.8, 50, 1.6, d.g); P.bar(x + u * 0.8, 50, x + u * 0.8 - 3, 60, 1.4, d.g); }
        P.bar(-13, 23, -26, 47, 3.2, P.ink || "#f3dfcf");
        P.orb(9, 33, 12, d.k); P.orb(12, 36, 7, "#d8564a"); P.orb(-9, 21, 7.5, d.k); P.orb(-11.5, 19.5, 2.6, "#f4d03a"); P.dot(-12, 19.5, 1.2, "#1a1418");
      }
    },
    flit(P, d, front) { // a small bat: wide scalloped wings held level, a small furry body, and ears as tall as its head
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const v = mix(d.g, "#000000", 0.4), m = mix(d.k, "#ffffff", 0.25);
        for (const s of [-1, 1]) {
          P.pg([4, 24, 15, 9, 30, 8, 46, 20, 40, 34, 33, 28, 26, 39, 19, 32, 12, 41, 5, 38].map((v, i) => (i % 2 ? v : v * s)), P.ink || d.g, 2); // ink wings in Parchment and Print, so the outline of a bat stands out
          P.bar(s * 16, 11, s * 26, 37, 1.2, v);
          P.pg([s * 1, 19, s * 5, 1.5, s * 10, 7, s * 10.5, 22], d.k, 0); P.pg([s * 3.5, 17, s * 6, 6.5, s * 8, 17], "#d89aa0", 0);
          P.bar(s * 3, 42, s * 4, 49, 1.8, v);
        }
        P.cyl(-7, 26, 14, 20, d.k); P.orb(0, 24, 10.5, d.k); P.orb(0, 27, 3.6, m);
        for (const s of [-1, 1]) { P.dot(s * 3.8, 21.5, 1.5, "#1a1418"); P.pg([s * 0.8, 29.5, s * 2.6, 29.5, s * 1.7, 33], "#f6f1e2", 0); }
        P.dot(0, 25.4, 1.2, "#1a1418");
      }
    },
    imp(P, d, front) { // a little devil on two legs: long curled horns, wide ears, a grin, small ragged wings behind and a spade tail curling up
      if (front === -1) d.skip = 1;
      if (front === 1) {
        const b = P.ink || "#ece0c0", y = 21, face = P.ink ? mix(d.k, "#ffffff", 0.4) : d.k; // Parchment and Print pale every colour, so there the horns, the eyes and the grin are ink on a lighter face, and no wing crowds it
        if (!P.ink) for (const s of [-1, 1]) { P.pg([4, 36, 13, 24, 31, 18, 27, 27, 30, 35, 22, 34, 19, 42, 13, 38, 5, 43].map((v, i) => (i % 2 ? v : v * s)), d.g, 2); P.bar(s * 13, 25, s * 29, 19, 1.4, mix(d.g, "#000000", 0.35)); }
        P.bar(-2, 47, -13, 53, 2.4, d.k); P.bar(-13, 53, -21, 48, 2.2, d.k); P.bar(-21, 48, -20, 41, 2, d.k); P.pg([-25, 43, -20, 34, -15.5, 42, -20, 41], d.k, 0);
        for (const s of [-1, 1]) { P.bar(s * 3, 48, s * 5, 59, 3.4, d.k); P.pg([s * 2, 59, s * 11, 63, s * 2, 63], mix(d.k, "#000000", 0.3), 0); }
        P.cyl(-6.5, 30, 13, 20, d.k); P.cyl(-3.5, 34, 7, 13, mix(d.k, "#ffffff", 0.25));
        for (const s of [-1, 1]) {
          P.bar(s * 6, 34, s * 12, 41, 2.8, d.k); P.bar(s * 12, 41, s * 7, 46, 2.6, d.k);
          P.pg([s * 7, y - 2, s * 20, y - 7, s * 8, y + 5], face, 0);
          P.pg([s * 2, y - 8, s * 8, y - 5, s * 14, y - 11, s * 13, y - 20, s * 9, y - 13], b, 0);
        }
        P.orb(0, y, 10, face);
        for (const s of [-1, 1]) P.pg([s * 1.2, y + 0.5, s * 6.5, y - 4, s * 6.5, y + 1.2], P.ink || "#f4d03a", 0);
        P.pg([-6, y + 3.4, 6, y + 3.4, 3.4, y + 7.4, -3.4, y + 7.4], P.ink || "#f6f1e2", 0); if (!P.ink) P.box(-5, y + 4.9, 10, 0.8, "#3a1e1a", 0);
      }
    },
    fey(P, d, front) { // a tiny winged person: two pairs of dragonfly wings, a small pale face with pointed ears and a cap of hair, in a tunic
      if (front === -1) {
        d.hr = 8; d.bw = 5.5; d.bl = 14; d.top = 9; d.bk = d.g; d.bc = mix(d.g, "#ffffff", 0.3); d.lk = d.k;
        d.wfn = (P: Painter, d: FlyerDims) => {
          const w = mix(d.g, "#ffffff", 0.4), v = mix(d.g, "#000000", 0.35), y = d.by;
          for (const s of [-1, 1]) {
            P.pg([s * 3, y + 3, s * 14, d.wy + 5, s * 44, d.wy, s * 47, d.wy + 9, s * 30, y + 5], w, 0); P.bar(s * 4, y + 3, s * 43, d.wy + 4, 1, v);
            P.pg([s * 3, y + 6, s * 28, y + 5, s * 39, y + 19, s * 28, y + 25, s * 10, y + 15], w, 0); P.bar(s * 4, y + 7, s * 35, y + 19, 1, v);
          }
        };
      }
      if (!front) for (const s of [-1, 1]) {
        P.pg([s * d.hr * 0.8, d.hy - d.hr * 0.2, s * d.hr * 1.75, d.hy - d.hr * 0.95, s * d.hr * 0.9, d.hy + d.hr * 0.35], d.k, 0);
        P.bar(s * d.bw * 0.9, d.by + 4, s * d.bw * 1.9, d.by + d.bl * 0.6, 2.6, d.k); P.orb(s * d.bw * 1.9, d.by + d.bl * 0.6, 1.8, d.k);
      }
      if (front === 1) hairCap(P, d, "#c89a5a");
    },
    face(P, d, front) { // a woman's head with long hair on a feathered body: feathered wings, a feather skirt, bird legs
      if (front === -1) { d.wc = d.g; d.dbl = 1; d.pl = 0.12; d.top = 8; d.lk = "#c8a85a"; }
      const h = mix(d.g, "#000000", 0.25);
      if (!front) {
        const r = d.hr, y = d.hy, w = d.bw * 1.15, b = d.by + d.bl;
        P.orb(0, y + r * 0.2, r * 1.3, h); for (const s of [-1, 1]) P.cyl(s * r * 1.0 - r * 0.27, y, r * 0.55, d.bl * 0.95, h);
        P.pg([-w, d.by + d.bl * 0.5, w, d.by + d.bl * 0.5, w, b, w * 0.5, b + 5, 0, b, -w * 0.5, b + 5, -w, b], d.g, 2);
      }
      if (front === 1) { hairCap(P, d, h); P.box(-d.hr * 0.1, d.hy + d.hr * 0.12, d.hr * 0.2, d.hr * 0.22, mix(d.k, "#000000", 0.15), 0); }
    },
  },
  /* The dragon (profile, facing the viewer's left, wings raised behind). Its shape builds d (b build 0 to 3, bl body length, bh body height, ll leg length, hr head radius, wt the wing's top, nfl 1 for no front legs, nsn 1 for a feature that draws the snout, jaw and eye itself,
     x0 and x1 the body's ends, by its top, hx and hy the head, tx and ty the tail's tip, wc wing colour). */
  dragon: {
    horns(P, d, front) { // two swept-back horns
      if (front === 1) for (const s of [1, 0]) { const r = d.hr, x = d.hx + s * r * 0.5, y = d.hy; P.pg([x + r * 0.1, y - r * 0.7, x + r * 0.8, y - r * 0.55, x + r * 2.3, y - r * (1.15 - s * 0.3)], s ? "#a8a090" : "#ddd5bf", 0); }
    },
    crest(P, d, front) { // a smooth, broad crest behind the head
      if (!front) { const r = d.hr, x = d.hx, y = d.hy; P.pg([x - r * 0.3, y - r * 0.8, x + r * 0.4, y - r * 1.2, x + r * 1.5, y - r * 1.1, x + r * 2.4, y - r * 0.3, x + r * 1.7, y + r * 0.6, x + r * 0.4, y + r * 0.3], d.g, 2); }
    },
    frill(P, d, front) { // a nose horn and a frill of five points behind the head
      const r = d.hr, x = d.hx, y = d.hy;
      if (!front) P.pg([x, y - r * 0.7, x + r * 0.4, y - r * 1.2, x + r * 0.8, y - r * 0.8, x + r * 1.3, y - r * 1.25, x + r * 1.7, y - r * 0.5, x + r * 2.4, y - r * 0.8, x + r * 2.3, y + r * 0.4, x + r * 0.5, y + r * 0.5], d.g, 2);
      if (front === 1) P.pg([x - r * 1.45, y - r * 0.3, x - r * 1.0, y - r * 0.3, x - r * 1.5, y - r * 1.1], "#ddd5bf", 0);
    },
    spikes(P, d, front) { // a row of spines from the head down the neck and along the back
      if (front === 1) {
        const c = mix(d.g, "#000000", 0.3), a = [d.hx + d.hr * 0.8, d.hy - d.hr * 0.7], m = [d.x0 + d.bh * 0.9 + 3, d.by - 1], z = [d.x1 - 3, d.by - 1];
        for (let i = 0; i < 9; i++) { const t = i / 8, [p, q, u] = t < 0.5 ? [a, m, t * 2] : [m, z, t * 2 - 1], x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u; P.pg([x - 2.2, y + 1.5, x + 2.2, y + 1.5, x + 0.8, y - 5], c, 0); }
      }
    },
    maw(P, d, front) { // the black dragon: no horns, a small flat skull and a long mouth held wide open, with teeth above and below
      if (front === -1) { d.hr = 8; d.nsn = 1; }
      if (front === 1) {
        const x = d.hx, y = d.hy, r = d.hr, t = "#f6f1e2";
        P.pg([x - r * 0.2, y + r * 0.1, x - r * 1.7, y + r * 0.2, x - r * 1.5, y + r * 1.5, x, y + r * 1.0], "#7a2430", 0);
        P.pg([x + r * 0.4, y + r * 0.5, x - r * 0.5, y + r * 0.85, x - r * 1.8, y + r * 1.75, x - r * 1.95, y + r * 2.15, x - r * 1.4, y + r * 2.15, x - r * 0.2, y + r * 1.5, x + r * 0.6, y + r * 1.0], mix(d.k, "#ffffff", 0.1), 2);
        P.pg([x + r * 0.2, y - r * 0.85, x - r * 0.9, y - r * 0.75, x - r * 1.75, y - r * 0.8, x - r * 2.15, y - r * 0.55, x - r * 2.2, y - r * 0.05, x - r * 1.2, y + r * 0.1, x - r * 0.1, y + r * 0.35], mix(d.k, "#ffffff", 0.1), 2);
        for (const u of [0.75, 1.25, 1.8]) { P.pg([x - r * (u - 0.16), y + r * 0.08, x - r * (u + 0.16), y + r * 0.04, x - r * u, y + r * 0.62], t, 0); P.pg([x - r * (u - 0.25), y + r * (0.62 + u * 0.55), x - r * (u + 0.05), y + r * (0.72 + u * 0.55), x - r * (u - 0.02), y + r * (0.12 + u * 0.55)], t, 0); }
        P.dot(x - r * 0.35, y - r * 0.35, r * 0.24, "#f4d03a"); P.dot(x - r * 0.4, y - r * 0.35, r * 0.12, "#1a1418"); P.dot(x - r * 1.95, y - r * 0.5, r * 0.11, "#1a1418");
      }
    },
    sail(P, d, front) { // the green dragon: no horns, and a tall sail on ribs that runs from the brow down the neck to the back
      if (!front) {
        const x = d.hx, y = d.hy, r = d.hr, ex = d.x0 + d.bh * 0.95, T = [[x + r * 0.1, y - r * 1.4], [x + r * 1.15, y - r * 1.55], [x + r * 2.1, y - r * 1.15], [x + r * 2.8, y - r * 0.15]], B = [[x + r * 0.1, y - r * 0.5], [x + r * 0.7, y], [x + r * 1.3, y + r * 0.6], [x + r * 2, y + r * 1.2]], q: number[] = [];
        T.forEach((p, i) => { if (i) { const o = T[i - 1]; q.push((o[0] + p[0]) / 2 - r * 0.12, (o[1] + p[1]) / 2 + r * 0.4); } q.push(p[0], p[1]); });
        P.pg([B[0][0] - r * 0.5, B[0][1], ...q, ex, d.by + 2, B[2][0], B[2][1] + r * 0.4], d.g, 2);
        T.forEach((p, i) => P.bar(B[i][0], B[i][1], p[0], p[1], 1.4, mix(d.k, "#000000", 0.25)));
      }
    },
    antlers(P, d, front) { // the gold dragon: branched antlers, and long whiskers and a beard under the jaw
      const x = d.hx, y = d.hy, r = d.hr, a = "#efe4c8", b = "#b9a67e";
      if (front === 1) {
        for (const [o, c] of [[r * 0.45, b], [0, a]] as [number, string][]) {
          const px = x + r * 0.15 + o, py = y - r * 0.75;
          P.bar(px, py, px + r * 0.75, py - r * 0.42, 2.4, c); P.bar(px + r * 0.75, py - r * 0.42, px + r * 2.1, py - r * 0.6, 2.1, c);
          P.bar(px + r * 0.6, py - r * 0.35, px + r * 0.35, py - r * 0.8, 1.8, c); P.bar(px + r * 1.3, py - r * 0.5, px + r * 1.75, py + r * 0.1, 1.8, c);
        }
        P.pg([x - r * 0.75, y + r * 0.95, x + r * 0.1, y + r * 0.95, x - r * 0.05, y + r * 1.7, x - r * 0.3, y + r * 1.5, x - r * 0.5, y + r * 2.3, x - r * 0.65, y + r * 1.6], d.g, 2);
        P.bar(x - r * 1.6, y + r * 0.35, x - r * 1.75, y + r * 1.3, 1.3, a); P.bar(x - r * 1.75, y + r * 1.3, x - r * 1.35, y + r * 2.2, 1.2, a);
      }
    },
    stinger(P, d, front) { // the front legs are its wings; the tail ends in a barb
      if (front === -1) d.nfl = 1;
      if (front === 1) P.pg([d.tx - 6, d.ty - 2.2, d.tx - 1, d.ty - 4.6, d.tx + 3.6, d.ty - 0.4, d.tx - 1, d.ty + 3.6], "#d8d0b8", 0);
    },
  } };
  const FIGS = {
    /** Standing humanoid, front on. Tiny and Small are big-headed and short-legged, Medium is plain, Large and bigger are hulking, with a belly. */
    humanoid(P: Painter, cr: CreatureLook) {
      const b = clamp("TSMLHG".indexOf(cr.size) - 1, 0, 2), [hr, sw, ww, yh, lw, lx, aw] = [[10, 9.5, 8.5, 47, 5.5, 4.2, 4.6], [7, 10, 8.5, 37, 6, 4.2, 4.6], [6.5, 15, 14, 42, 9, 6.5, 7.5]][b];
      const hy = 2 + hr + (b > 1 ? 3 : 0), sy = hy + hr * (b > 1 ? 0.45 : 0.8), ax = sw + aw * 0.15, ay = yh + (b > 1 ? 1 : 4), k = cr.skin, g = cr.garb;
      const f = FEATS.humanoid[cr.feat] || (() => {}), d = { b, hr, hy, sw, sy, ww, yh, ax, ay, aw, lw, lx, k, g, u: aw / 4.6 } as HumanoidDims;
      f(P, d, -1);
      for (const s of [-1, 1]) P.cyl(s * d.lx - d.lw / 2, d.yh, d.lw, 64 - d.yh, mix(g, "#000000", 0.3));
      P.pg([-d.sw * 0.45, d.sy - 2, d.sw * 0.45, d.sy - 2, d.sw, d.sy + 4, d.ww, d.yh + 3, -d.ww, d.yh + 3, -d.sw, d.sy + 4], g, 2);
      if (b > 1) P.orb(0, d.yh - d.ww * 0.55, d.ww * 0.75, k);
      P.box(-d.ww - 0.5, d.yh - 1, d.ww * 2 + 1, 3, "#3a2a1c");
      f(P, d, 0);
      for (const s of [-1, 1]) { P.cyl(s * d.ax - d.aw / 2, d.sy + 1, d.aw, d.ay - d.sy - 1, k); P.orb(s * d.ax, d.ay, d.aw * 0.62, k); }
      P.orb(0, d.hy, d.hr, k);
      for (const s of [-1, 1]) P.dot(s * d.hr * 0.36, d.hy + d.hr * 0.08, Math.max(1, d.hr * 0.13), "#1a1418");
      P.box(-d.hr * 0.32, d.hy + d.hr * 0.48, d.hr * 0.64, Math.max(1, d.hr * 0.1), "#3a1e1a");
      f(P, d, 1);
    },
    /** Four-legged beast in profile, facing the viewer's left. Tiny and Small are low and short, Medium is plain, Large and bigger are heavy. A swarm draws its body three times, small. */
    beast(P: Painter, cr: CreatureLook) {
      const b = clamp("TSMLHG".indexOf(cr.size) - 1, 0, 2), [bl, bh, ll, lw, hr] = [[40, 18, 16, 4.5, 10], [44, 20, 20, 5.5, 9], [52, 28, 18, 9, 11]][b], k = cr.skin, g = cr.garb;
      const f = FEATS.beast[cr.feat] || (() => {}), d = { b, bl, bh, ll, lw, hr, k, g, sn: 1, sh: 0.9, nk: 0, ear: 0, bc: mix(g, k, 0.25), nose: 1, n: 1, tl: null } as BeastDims;
      f(P, d, -1);
      if (d.skip) return f(P, d, 1);
      const one = (P: Painter) => {
        const by = (d.by = 64 - d.ll - d.bh), hr = d.hr, hx = (d.hx = -d.bl / 2 - hr * 0.3 - d.nk * 0.5), hy = (d.hy = by + hr * 0.2 - d.nk), x0 = (d.x0 = hx - hr * (0.6 + d.sn)), ly = by + d.bh / 2, lx = [-d.bl / 2 + d.lw, d.bl / 2 - d.lw * 1.6];
        if (d.nk) P.pg([hx - hr * 0.4, hy + hr * 0.8, hx + hr * 0.8, hy - hr * 0.6, -d.bl / 2 + d.bh * 0.85, by - 1, -d.bl / 2 + d.bh * 0.2, by + d.bh * 0.6], k, 2);
        for (const [x, c] of [[lx[0] + d.lw * 1.1, 1], [lx[1] - d.lw * 1.1, 1], [lx[0]], [lx[1]]]) P.cyl(x, ly, d.lw, 64 - ly, c ? mix(k, "#000000", 0.25) : k); // the far legs first, darker
        if (d.tl) d.tl(P, d); else { const x = d.bl / 2, w = d.bl / 44; d.tx = x + 11 * w; d.ty = by + 11 * w; P.pg([x - 2, by + 1, x + 9 * w, by + 5 * w, x + 12 * w, by + 13 * w, x + 8 * w, by + 12 * w, x - 2, by + 8], k, 2); }
        P.cyl(-d.bl / 2, by, d.bl, d.bh, k);
        P.cyl(-d.bl / 2 + d.bh * 0.35, by + d.bh * 0.6, d.bl - d.bh * 0.7, d.bh * 0.4 - 1.5, d.bc);
        f(P, d, 0);
        if (d.ear < 0) { /* none */ } else if (d.ear < 1) P.pg([hx + hr * 0.1, hy - hr * 0.8, hx + hr * 0.5, hy - hr * 1.55, hx + hr * 0.95, hy - hr * 0.6], k, 0); else P.orb(hx + hr * 0.45, hy - hr * 0.75, hr * (d.ear > 1 ? 0.65 : 0.4), k);
        P.orb(hx, hy, hr, k);
        P.cyl(x0, hy + hr * 0.05, hx - x0 - hr * 0.3, hr * d.sh, mix(k, "#000000", 0.08));
        P.dot(hx - hr * 0.35, hy - hr * 0.1, Math.max(1, hr * 0.14), "#1a1418");
        if (d.nose) P.dot(x0 + 0.8, hy + hr * 0.35, Math.max(1.1, hr * 0.16), "#1a1418");
        f(P, d, 1);
      };
      if (d.n < 2) return one(P);
      for (const [ox, oy, s] of [[0, -14, 0.5], [-17, 0, 0.55], [16, 0, 0.55]]) { // the back one first
        const X = (x: number) => ox + x * s, Y = (y: number) => 64 + oy + (y - 64) * s;
        one({ box: (x, y, w, h, c, m) => P.box(X(x), Y(y), w * s, h * s, c, m), cyl: (x, y, w, h, c) => P.cyl(X(x), Y(y), w * s, h * s, c), orb: (x, y, r, c) => P.orb(X(x), Y(y), r * s, c), dot: (x, y, r, c) => P.dot(X(x), Y(y), r * s, c),
          pg: (q, c, m) => P.pg(q.map((v, i) => (i % 2 ? Y(v) : X(v))), c, m), bar: (x1, y1, x2, y2, w, c) => P.bar(X(x1), Y(y1), X(x2), Y(y2), w * s, c) });
      }
    },
    /** A coiled snake, front on, with a raised neck: thin when Tiny or Small, plain when Medium, thick when Large and bigger. */
    snake(P: Painter, cr: CreatureLook) {
      const sc = [0.8, 0.8, 1, 1.3, 1.3, 1.3]["TSMLHG".indexOf(cr.size)], k = cr.skin, g = cr.garb;
      const f = FEATS.snake[cr.feat] || (() => {}), d = { sc, hr: 7.5 * sc, hx: 4 * sc, nm: 1, tg: 1, eye: 1, sn: 1, wide: 0, k, g } as SnakeDims;
      f(P, d, -1);
      const h = 8 * sc, hy = (d.hy = 3 + d.hr), ys = [64 - h, 66 - h * 2, 68 - h * 3], yb = ys[2] + h / 2;
      [44, 34, 24].forEach((w, i) => { w *= sc; P.cyl(-w / 2, ys[i], w, h, k); P.cyl(-w * 0.36, ys[i] + h * 0.3, w * 0.72, h * 0.4, g); });
      const N = [0, 1, 2, 3, 4, 5].map((i) => { const t = i / 5; return [d.hx * (1 - t) - 4 * sc * Math.sin(t * Math.PI), hy + 2 + (yb - hy - 2) * t, (3.5 + 1.5 * t) * sc * d.nm]; }); // the neck, an S from the head down to the top coil
      P.pg(N.flatMap(([x, y, w]) => [x - w, y]).concat(N.map(([x, y, w]) => [x + w, y]).reverse().flat()), k, 2);
      f(P, d, 0);
      const x = d.hx, r = d.hr;
      if (d.wide) P.cyl(x - r * 1.15, hy - r * 0.85, r * 2.3, r * 1.7, k); else P.orb(x, hy, r, k);
      if (d.sn) { P.cyl(x - r * 0.6, hy + r * 0.2, r * 1.2, r * 0.75, mix(k, "#000000", 0.1)); for (const s of [-1, 1]) P.dot(x + s * r * 0.22, hy + r * 0.45, Math.max(0.6, r * 0.06), "#1a1418"); }
      if (d.eye) for (const s of [-1, 1]) P.dot(x + s * r * 0.45, hy - r * 0.2, Math.max(1, r * 0.15), "#1a1418");
      if (d.tg) P.pg([x - 0.6, hy + r * 0.85, x + 0.6, hy + r * 0.85, x + 0.6, hy + r * 1.45, x + 2.2, hy + r * 1.95, x + 0.2, hy + r * 1.65, x - 1.8, hy + r * 1.95, x - 0.6, hy + r * 1.45], "#c8372d", 0);
      f(P, d, 1);
    },
    /** A blob, front on: a dome of jelly with five bubbles. A feature may draw the whole body instead (the cube, the mimic). */
    blob(P: Painter, cr: CreatureLook) {
      const f = FEATS.blob[cr.feat] || (() => {}), d = { a: 38, b: 48, k: cr.skin, g: cr.garb } as BlobDims;
      f(P, d, -1);
      if (!d.skip) {
        const q = [-d.a - 2, 63];
        for (let i = 1; i < 20; i++) { const t = Math.PI * (1 + i / 20); q.push(d.a * Math.cos(t), 62 + d.b * Math.sin(t)); }
        P.pg(q.concat([d.a + 2, 63]), d.k, 2);
        for (const [x, y, r] of [[-18, 44, 4.2], [12, 36, 3], [22, 52, 4.6], [-6, 53, 3.2], [-9, 28, 2.4]]) P.orb(x, y, r, d.g);
      }
      f(P, d, 1);
    },
    /** A winged flyer, front on, its wings raised in a V: a head, a short body, thin legs, and wings that spread about as wide as the creature is tall. */
    flyer(P: Painter, cr: CreatureLook) {
      const b = clamp("TSMLHG".indexOf(cr.size) - 1, 0, 2), [hr, bw, bl, wx] = [[10, 7, 14, 46], [8, 8, 20, 46], [8, 11, 24, 48]][b], k = cr.skin, g = cr.garb;
      const f = FEATS.flyer[cr.feat] || (() => {}), d = { b, hr, bw, bl, wx, wy: 3, top: 6, wc: g, hc: k, bk: k, bc: mix(k, "#ffffff", 0.22), lk: mix(k, "#000000", 0.4), pl: 0, dbl: 0, nl: 0, wfn: null, k, g } as FlyerDims;
      f(P, d, -1);
      if (d.skip) return f(P, d, 1);
      const hy = (d.hy = d.top + d.hr), by = (d.by = hy + d.hr * 0.55), W = [d.wx * 0.52, d.wy + 8];
      if (d.wfn) d.wfn(P, d);
      else {
        const Q = [[d.wx, d.wy], [d.wx * 0.9, by + 2], [d.wx * 0.66, by + 12], [d.wx * 0.36, by + d.bl * 0.7]], tp: number[][] = [], rb = mix(d.wc, "#000000", 0.4);
        Q.forEach((p, i) => { tp.push(p); if (d.dbl && i < 3) tp.push([(p[0] + Q[i + 1][0]) / 2, (p[1] + Q[i + 1][1]) / 2]); });
        const edge = tp.flatMap((p, i) => { if (!i) return p; const m = [(tp[i - 1][0] + p[0]) / 2, (tp[i - 1][1] + p[1]) / 2]; return [m[0] + (W[0] - m[0]) * d.pl, m[1] + (W[1] - m[1]) * d.pl, ...p]; });
        for (const s of [-1, 1]) {
          P.pg([d.bw * 0.7, by + 3, ...W, ...edge, d.bw * 0.6, by + d.bl * 0.8].map((v, i) => (i % 2 ? v : v * s)), d.wc, 2);
          for (const [x, y] of tp.filter((_, i) => !d.dbl || !(i % 2)).slice(1)) P.bar(W[0] * s, W[1], x * s, y, 1.1, rb);
          P.bar(d.bw * 0.7 * s, by + 3, W[0] * s, W[1], 2.4, d.k); P.bar(W[0] * s, W[1], d.wx * s, d.wy, 1.8, d.k);
        }
      }
      if (!d.nl) for (const s of [-1, 1]) { const x = s * d.bw * 0.5, y = by + d.bl - 2; P.bar(x, y, x * 1.3, y + 11, 2.2, d.lk); P.pg([x * 1.3 - 3, y + 11, x * 1.3 + 3, y + 11, x * 1.3, y + 15], d.lk, 0); }
      P.cyl(-d.bw, by, d.bw * 2, d.bl, d.bk); P.cyl(-d.bw * 0.5, by + 3, d.bw, d.bl - 6, d.bc);
      f(P, d, 0);
      P.orb(0, hy, d.hr, d.hc);
      for (const s of [-1, 1]) P.dot(s * d.hr * 0.36, hy + d.hr * 0.08, Math.max(1, d.hr * 0.14), "#1a1418");
      P.box(-d.hr * 0.28, hy + d.hr * 0.5, d.hr * 0.56, Math.max(1, d.hr * 0.09), "#3a1e1a");
      f(P, d, 1);
    },
    /** A dragon in profile, facing the viewer's left, its wings raised: a wyrmling (Tiny to Medium) is short with a big head, a young one (Large) lean, an adult (Huge) and an ancient (Gargantuan) long in the neck and wing. */
    dragon(P: Painter, cr: CreatureLook) {
      const b = [0, 0, 0, 1, 2, 3]["TSMLHG".indexOf(cr.size)], [bl, bh, ll, hr, wt, nk] = [[38, 21, 8, 9.5, 14, 10], [44, 22, 9, 9, 7, 13], [48, 22, 10, 9.5, 3, 15], [50, 24, 10, 10, 3, 15]][b], k = cr.skin, g = cr.garb;
      const f = FEATS.dragon[cr.feat] || (() => {}), d = { b, bl, bh, ll, hr, wt, k, g, wc: mix(g, k, 0.3), nfl: 0 } as DragonDims;
      f(P, d, -1);
      const x0 = (d.x0 = 4 - bl / 2), x1 = (d.x1 = 4 + bl / 2), by = (d.by = 64 - ll - bh), hx = (d.hx = x0 - hr * 0.9 - 3), hy = (d.hy = by - nk), dk = mix(k, "#000000", 0.3), tx = (d.tx = 49), ty = (d.ty = by + bh * 0.3);
      const wing = (o: number, c: string, e: string, far?: number) => { // the arm up to the wrist, then fingers fanning back to the rump, with the membrane scalloped between them
        const sx = x0 + bh * 0.9 + o, sy = by + 2, wx = sx + 5, h = by - wt, w = 22 + b * 3, F = [[wx + w, wt + h * 0.22], [wx + w * 1.12, wt + h * 0.6], [x1 - 4 + o / 2, by + 1]], m = (p: number[], q: number[]) => [(p[0] + q[0]) / 2 + (wx - (p[0] + q[0]) / 2) * 0.22, (p[1] + q[1]) / 2 + (wt - (p[1] + q[1]) / 2) * 0.22];
        P.pg([sx, sy, wx, wt, ...F[0], ...m(F[0], F[1]), ...F[1], ...m(F[1], F[2]), ...F[2]], c, 2);
        P.bar(sx, sy, wx, wt, 2.6, e); if (!far) for (const p of F) P.bar(wx, wt, p[0], p[1], 1.3, e);
      };
      const leg = (x: number, w: number, c: string, far?: number) => { const y = by + bh * 0.4; if (far) return P.cyl(x - w / 2, y, w, 64 - y, c); if (w > 8) P.orb(x, by + bh * 0.6, bh * 0.3, c); P.cyl(x - w / 2, y, w, 64 - y, c); P.cyl(x - 9, 59, 11.5, 5, c); if (!P.paper) P.pg([x - 9.5, 60.5, x - 9.5, 63.8, x - 12.5, 63.8], "#2a2420", 0); }; // the claw would be a black mark on a standee's fold line
      wing(7, mix(d.wc, "#000000", 0.25), dk, 1);
      if (!d.nfl) leg(x0 + bh * 0.7 + 7, 7, dk, 1);
      leg(x1 - bh * 0.7 + 6, 9, dk, 1);
      const L = tx - x1 + 4, T = [[0, 0.5, 0.42], [0.3, 0.68, 0.3], [0.62, 0.72, 0.2], [0.8, 0.56, 0.1]].map(([u, v, w]) => [x1 - 4 + L * u, by + bh * v, bh * w]); // the tail, a band that droops and curls up
      P.pg(T.flatMap(([x, y, w]) => [x, y - w]).concat([tx, ty], T.slice().reverse().flatMap(([x, y, w]) => [x, y + w])), k, 2);
      P.cyl(x0, by, bl, bh, k); P.cyl(x0 + bh * 0.35, by + bh * 0.58, bl - bh * 0.7, bh * 0.42 - 1.5, g);
      if (!d.nfl) leg(x0 + bh * 0.7, 7, k);
      leg(x1 - bh * 0.7, 9, k);
      f(P, d, 0);
      wing(0, d.wc, k);
      P.pg([hx + hr * 0.3, hy - hr * 0.7, hx + hr * 0.9 + (x0 - hx) * 0.45, hy + (by - hy) * 0.45 - hr * 0.55, x0 + bh * 0.9, by + 1, x0 + bh * 0.3, by + bh * 0.5, hx + (x0 - hx) * 0.3, hy + (by - hy) * 0.5 + hr * 0.4, hx - hr * 0.1, hy + hr * 0.95], k, 2);
      if (!d.nsn) P.pg([hx - hr * 1.5, hy + hr * 0.45, hx + hr * 0.2, hy + hr * 0.7, hx + hr * 0.5, hy + hr * 1.0, hx - hr * 0.6, hy + hr * 1.0], mix(k, "#000000", 0.18), 2);
      P.orb(hx, hy, hr, k);
      if (!d.nsn) {
        P.pg([hx, hy - hr * 0.5, hx - hr * 1.9, hy + hr * 0.1, hx - hr * 1.85, hy + hr * 0.5, hx, hy + hr * 0.85], mix(k, "#000000", 0.06), 2);
        P.pg([hx - hr * 1.4, hy + hr * 0.5, hx - hr * 1.15, hy + hr * 0.5, hx - hr * 1.3, hy + hr * 0.85], "#f6f1e2", 0);
        P.dot(hx - hr * 0.3, hy - hr * 0.1, Math.max(1, hr * 0.2), "#f4d03a"); P.dot(hx - hr * 0.35, hy - hr * 0.1, Math.max(0.6, hr * 0.1), "#1a1418"); P.dot(hx - hr * 1.75, hy + hr * 0.12, Math.max(0.8, hr * 0.1), "#1a1418");
      }
      f(P, d, 1);
    },
  } satisfies Record<string, (P: Painter, cr: CreatureLook) => void> as unknown as Record<string, CreatureFigure>;
  /** What the map token shows of each shape: [k, cx, cy]. The disc's centre is drawing point (cx, cy), at k / 64 of the disc radius a unit, so the ring shows a window 128 / k units across. */
  FIGS.humanoid.crop = [2.8, 0, 21];
  FIGS.beast.crop = [2.3, -22, 27];
  FIGS.snake.crop = [2.6, 0, 27];
  FIGS.blob.crop = [1.65, 0, 37];
  FIGS.flyer.crop = [2.3, 0, 28];
  FIGS.dragon.crop = [1.85, -17, 24];
  // Three Tiny flyers show another part than their shape does, because a Tiny token is only about 20 px wide at 40 px a square: the stirge and the bat whole, the imp's face close up. Their ink is thinner too, or it would fill the picture.
  // The gray ooze's pool is raised to the middle of the disc, clear of the number badge.
  const FEAT_CROP: Record<string, [number, number, number]> = { nose: [1.8, 3, 27], flit: [1.65, 0, 25], imp: [3, 0, 19], puddle: [1.7, 0, 50] };
  // A token's ring colour by side, with a line pattern that says it again in Parchment and in a grey print: foe solid, ally doubled, neutral dashed.
  const SIDES = { foe: "#c8372d", ally: "#2f7fd0", neutral: "#d9a521" };
  // Print draws the token's outline, side ring and badge in near black and darker colours, so they read on paper: foe a solid dark red, ally a mid blue with a white line down it, neutral light amber dashes on black.
  // In a grey print the foe ring comes out about grey 74 and the ally ring about grey 108, so the two still differ where the ally's white line is too thin to print.
  // The figure inside keeps the Print pen's grey: a darker figure drifts past the kit cache's 3-level gate for the biggest creatures drawn from a smaller copy (e2e/editor-kit-cache.cjs).
  const PRINT_BOLD = "#161616", PRINT_SIDES = { foe: "#a8231a", ally: "#3576c4", neutral: "#f2b632" };
  const sideOf = (o: ObjectBox): Side => { const s = o && o.props && o.props.side; return s === "ally" || s === "neutral" ? s : "foe"; };
  const creatureR = (cr: CreatureLook, w: number, h: number) => (cr.size === "T" ? 0.27 : Math.min(w, h) / 2 - 0.07);
  /** The map painter: each call draws with the shading kit, in cell units, taking the figure's drawing units through the crop (cx, cy) at scale s. */
  function mapPainter(c: Ctx, s: number, cx: number, cy: number): Painter {
    const X = (x: number) => (x - cx) * s, Y = (y: number) => (y - cy) * s;
    return {
      ink: PRINT || SKETCH ? INK : undefined,
      box: (x, y, bw, bh, m, f) => kBlock(c, X(x), Y(y), bw * s, bh * s, [0, m], 0.01, f),
      cyl: (x, y, bw, bh, m) => kBlock(c, X(x), Y(y), bw * s, bh * s, [0, m], Math.min(bw, bh) * s / 2, 2),
      orb: (x, y, r, m) => kDisc(c, X(x), Y(y), r * s, [0, m]),
      pg: (q, m, f) => kPoly(c, q.map((v, i) => (i % 2 ? Y(v) : X(v))), [0, m], f),
      bar: (x1, y1, x2, y2, bw, m) => kBar(c, X(x1), Y(y1), X(x2), Y(y2), bw * s, [ramp(m)[0], m]),
      dot: (x, y, r, m) => circ(c, X(x), Y(y), r * s, m),
    };
  }
  /** A creature's figure, clipped to its disc and centred in a w x h box, drawn unguarded. Tests and the in-app self-check call it to find a row that throws. */
  function figure(c: Ctx, cr: CreatureLook, w: number, h: number) {
    const R = creatureR(cr, w, h), fig = FIGS[cr.shape], own = FEAT_CROP[cr.feat], [k, cx, cy] = own || fig.crop;
    c.save(); c.translate(w / 2, h / 2); c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip();
    try { thin(c, own && cr.size === "T" ? 0.25 : 0.45, () => fig(mapPainter(c, R * k / 64, cx, cy), cr)); } finally { c.restore(); }
  }
  /** Runs a drawing that may throw: one that does would stop the whole map repaint. A canvas cannot say how deep its save() stack is, so the state saved here carries a mark
      (a line dash offset no drawing uses), and after an error restore() pops until the mark shows: the drawing's own save() calls go too. False, and logged once per key, when it threw. */
  const logged = new Set<string>(), MARK = -7919;
  function guarded(c: Ctx, key: string, draw: () => void): boolean {
    const dash = c.lineDashOffset;
    c.lineDashOffset = MARK; c.save(); c.lineDashOffset = dash;
    let ok = true;
    try { draw(); c.restore(); }
    catch (err) {
      ok = false;
      for (let i = 0; i < 1e5 && c.lineDashOffset !== MARK; i++) c.restore(); // the limit only ends the loop for a context whose restore() never brings the mark back, as in a test
      if (!logged.has(key)) { logged.add(key); console.error(key, err); }
    }
    c.lineDashOffset = dash;
    return ok;
  }
  let figFails = 0, objFails = 0;
  /** A creature's figure in that guard: one that throws draws nothing, so the token keeps its disc and ring, and is counted. */
  function guardedFigure(c: Ctx, e: CreatureEntry, w: number, h: number) {
    if (!guarded(c, "creature figure failed: " + e.typeId, () => figure(c, e.creature, w, h))) figFails++;
  }
  /** The token's disc, with its shadow. (0, 0) is the box's centre. */
  function tokenDisc(c: Ctx, R: number, k: string) {
    const wd = Math.max(0.05, R * 0.13);
    if (PRINT || IW) { circ(c, 0, 0, R, "#ffffff"); return; }
    if (!SKETCH) circ(c, 0.03, 0.05, R + wd / 2, "rgba(0,0,0,.35)");
    circ(c, 0, 0, R, SKETCH ? mix(k, "#ffffff", 0.75) : mix(k, "#15161a", 0.78));
  }
  /** The side ring's width for a token of radius R, and the width of the dark line under it, for a pen lw wide. */
  const ringWidth = (R: number) => (IW ? Math.max(0.066, R * 0.205) : PRINT ? Math.max(0.06, R * 0.17) : Math.max(0.05, R * 0.13));
  const ringUnder = (R: number, lw: number) => ringWidth(R) + lw * (IW ? 0.81 : PRINT ? (R < 0.3 ? 0.9 : 1.9) : 1.6);
  /** The side ring and the badge with the label's closing number (one or two digits; a longer number shows only in the label box). */
  function tokenRing(c: Ctx, R: number, side: Side, label?: string) {
    const ink = INK; if (PRINT) INK = PRINT_BOLD;
    const k = SIDES[side], wd = ringWidth(R), lw = c.lineWidth, n = /(\d+)\s*$/.exec(label || "");
    c.lineWidth = ringUnder(R, lw);
    if (IW) { c.beginPath(); c.arc(0, 0, R, 0, TAU); c.strokeStyle = INK; c.stroke(); c.lineCap = "butt"; }
    else circ(c, 0, 0, R, null, INK);
    c.lineWidth = wd; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.strokeStyle = col(k);
    if (PRINT) c.strokeStyle = PRINT_SIDES[side];
    if (IW) c.strokeStyle = Ink.sides[side];
    if (side === "neutral") c.setLineDash([wd * 1.7, wd * 1.2]);
    c.stroke(); c.setLineDash([]);
    if (side === "ally") { c.lineWidth = wd * 0.32; c.strokeStyle = "#f6f2e8"; c.stroke(); }
    const r = clamp(R * 0.36, 0.15, 0.24), b = R * 0.74, m = c.getTransform(), z = Math.hypot(m.a, m.b), fs = n && n[1].length < 3 ? r * z * (n[1].length > 1 ? 1.05 : 1.3) : 0;
    if (fs >= 6) { // the number is drawn in screen pixels, so it stays sharp; too small to read, the badge is left out
      c.save(); c.lineWidth = lw; if (PRINT) c.lineWidth = lw * 1.6; circ(c, b, b, r, PRINT ? "#ffffff" : "#f6f2e8", INK); c.translate(b, b); c.scale(1 / z, 1 / z); c.font = "700 " + fs.toFixed(1) + "px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = INK; c.fillText(n![1], 0, fs * 0.06); c.restore();
    }
    c.lineWidth = lw; INK = ink;
  }
  /** A creature's token as a foe with no badge, drawn whole and straight (no cache): what the palette, the inspector and the self-check use. The map goes through drawCreature. */
  for (const e of CATALOG) if (e.creature) ICONS[e.icon2d] = (c, w, h) => {
    const R = creatureR(e.creature!, w, h);
    c.save(); c.translate(w / 2, h / 2); LX = LY = 0.707;
    tokenDisc(c, R, SIDES.foe); c.restore(); guardedFigure(c, e as CreatureEntry, w, h); c.save(); c.translate(w / 2, h / 2); tokenRing(c, R, "foe", ""); c.restore();
  };
  const typeSeed = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h); };
  /** The level of the picture file being drawn, when that picture ends where the level does; null on screen. */
  let FILE_LEVEL: Pick<Level, "width" | "height"> | null = null;
  const onOuterSquares = (level: Pick<Level, "width" | "height">, o: ObjectBox) => { const [w, h] = effSize(o); return o.x <= 0 || o.y <= 0 || o.x + w >= level.width || o.y + h >= level.height; };
  /** A creature on the map. It stands upright whatever its turn (an upside-down portrait reads as a mistake). Its figure is the part worth caching, and is the same for every creature
      of a type, so that is what goes through the kit cache, under a pen seed fixed by the type; the disc, the ring and the badge differ with the side and the label and are drawn straight.
      The copy holds only the disc the figure is clipped to (disc). On a live frame a figure too big for a copy is copied at a smaller scale and blitted up (cap, see kitCopy):
      drawn straight each frame, a Huge or 4 x 4 figure slowed a pan by several milliseconds. An export and other one-off renders stay sharp (kitSharp), and use the map's copy
      where that one is full size. */
  function drawCreature(c: Ctx, o: ObjectBox, e: CreatureEntry, alpha?: number | null) {
    const [ew, eh] = effSize(o), side = sideOf(o), R = creatureR(e.creature, ew, eh), pos = SEED;
    LX = LY = 0.707;
    c.save(); c.translate(o.x, o.y);
    c.lineWidth = DETAIL ? 0.045 : 0.075; c.lineJoin = "round"; c.lineCap = "round"; c.globalAlpha = alpha == null ? 1 : alpha;
    // In a picture file, a ring on an outer square must not reach past the level, where the picture ends: the whole token is drawn a little smaller.
    const reach = R + ringUnder(R, c.lineWidth) / 2, half = Math.min(ew, eh) / 2;
    if (FILE_LEVEL && reach > half && onOuterSquares(FILE_LEVEL, o)) { c.translate(ew / 2, eh / 2); c.scale(half / reach, half / reach); c.translate(-ew / 2, -eh / 2); }
    c.save(); c.translate(ew / 2, eh / 2); tokenDisc(c, R, SIDES[side]); c.restore();
    if ((c as Partial<Ctx>).getTransform) { // a ghost (alpha under 1) blits the same copy
      SEED = typeSeed(e.typeId);
      try { drawKitIcon(c, (g, w, h) => guardedFigure(g, e, w, h), "cr:" + e.typeId, { w: ew, h: eh, rotation: 0, disc: R, cap: true, alpha: alpha == null ? 1 : alpha }); } finally { SEED = pos; }
    } else guardedFigure(c, e, ew, eh);
    c.translate(ew / 2, eh / 2); tokenRing(c, R, side, o.props && o.props.label);
    c.restore();
  }
  // #46 star map: the constellations, x and y by turns, in cells of the 4 by 4 icon. src/birdseye/geometry.ts has the same list, because Bird's-eye imports nothing from the editor; tests/pack-wizards-tower.test.ts holds the two equal.
  const STAR_LINES = [[0.75, 1.5, 1.15, 0.95, 1.75, 1.1, 2.2, 0.7], [2.75, 0.85, 3.2, 1.35, 3.0, 1.95], [0.65, 2.2, 1.2, 2.7, 0.95, 3.2, 1.7, 3.3], [2.4, 3.35, 2.75, 2.8, 3.35, 2.6]];
  // Cast-shadow footprints for standing objects: [insetX, insetY] box, [insetX, -thickness] centred band, or a number = disc inset.
  const SHADOWS: Record<string, number | [number, number]> = { table: [0.07, 0.09], chair: [0.2, 0.14], bench: [0.05, -0.34], bed: [0.09, 0.05], chest: [0.13, 0.2], barrel: 0.14, crate: [0.13, 0.13], bookshelf: [0.05, 0.19],
    altar: [0.07, 0.13], throne: [0.1, 0.09], counter: [0.04, -0.48], market_stall: [0.08, 0.08], anvil: [0.2, 0.33], forge: [0.07, 0.07], tree: 0.04, rocks: [0.15, 0.25],
    brazier: 0.19, lantern: [0.34, 0.32], mast: 0.2, wheel: 0.16, cannon: [0.2, 0.1], stairs_up: [0.1, 0.06] };
  // #46 lane B: square stonework needs a square shadow, not the round one a standing piece gets by default
  // These are drawn for their usual size alone. One that is made smaller is pressed together, so that it stays inside its squares and hides nothing beside them (#46).
  for (const id of ["pipe_manifold", "channel_weir", "sludge_vat", "half_buried_wall", "buried_head", "sand_drift", "dig_hoist", "flowstone", "snow_house", "snow_wall", "sled", "hide_rack", "woodpile"]) {
    const icon = ICONS[id], [fw, fh] = CATALOG_BY_ID[id].footprint;
    ICONS[id] = (c, w, h) => { if (w < fw || h < fh) c.scale(Math.min(1, w / fw), Math.min(1, h / fh)); icon(c, Math.max(w, fw), Math.max(h, fh)); };
  }
  // The glowing lichen, the rimstone pools, the snow drift and the ice hole lie flat and fill whatever size they are given, as their models in Bird's-eye do (#46)
  for (const id of GROUND_PIECES) {
    const icon = ICONS[id], [fw, fh] = CATALOG_BY_ID[id].footprint;
    ICONS[id] = (c, w, h) => { c.scale(w / fw, h / fh); icon(c, fw, fh); };
  }
  Object.assign(SHADOWS, { battlement: [0.02, 0.2], battlement_corner: [0.06, 0.06], signal_fire: [0.09, 0.09], scroll_rack: [0.05, 0.16], unfinished_golem: [0.1, 0.1], specimen_tank: [0.1, 0.1], orrery: 0.14, crystal_ball: [0.08, 0.08], pipe_manifold: [0.07, 0.09], drain_mouth: [0.08, 0.08], sludge_vat: [0.07, 0.07], half_buried_wall: [0.08, 0.2], broken_column: [0.14, 0.14], buried_head: 0.22, jackal_statue: [0.11, 0.11], stone_stele: [0.18, 0.2], dig_hoist: 0.55 });
  // #46 cave pack. The column reaches the roof, so its shadow is the widest
  Object.assign(SHADOWS, { shelf_fungus: [0.1, 0.12], cave_column: 0.04, flowstone: [0.05, 0.08], cocoon: 0.2 });
  // #46 winter pack
  Object.assign(SHADOWS, { snow_house: 0.1, snow_wall: [0.1, 0.24], sled: [0.18, 0.14], hide_rack: [0.08, 0.3], frozen_figure: 0.17, woodpile: [0.06, 0.2] });

  /** Shadow footprint for an object: the table above, or a sensible default for anything that stands up and blocks the way. */
  function shadowOf(o: ObjectBox): number | [number, number] | null {
    const e = CATALOG_BY_ID[o.typeId];
    if (!e) return null;
    if (SHADOWS[o.typeId] != null) return SHADOWS[o.typeId];
    if (!e.blocksMovement || e.sprite3d.kind !== "billboard") return null;
    return o.w === 1 && o.h === 1 ? 0.17 : [0.12, 0.12];
  }

  /* ---- terrain ---- */
  const PATTERNS: Record<string, PatternFn> = {
    flag() { /* flat on purpose */ },
    cobble(c, x, y, k) { for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + 0.2 + hash(x, y, i) * 0.6, y + 0.2 + hash(x, y, i + 7) * 0.6, 0.1, 0, TAU); c.strokeStyle = k; c.stroke(); } },
    speck(c, x, y, k) { c.fillStyle = k; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + 0.15 + hash(x, y, i) * 0.7, y + 0.15 + hash(x, y, i + 5) * 0.7, 0.03, 0, TAU); c.fill(); } },
    tuft(c, x, y, k) { for (let i = 0; i < 2; i++) { const px = x + 0.2 + hash(x, y, i) * 0.6, py = y + 0.3 + hash(x, y, i + 3) * 0.5; c.beginPath(); c.moveTo(px - 0.06, py - 0.1); c.lineTo(px, py); c.lineTo(px + 0.06, py - 0.1); c.strokeStyle = k; c.stroke(); } },
    plank(c, x, y, k) {
      const j1 = x + 0.2 + hash(x, y, 1) * 0.6, j2 = x + 0.2 + hash(x, y, 2) * 0.6;
      c.beginPath(); c.moveTo(x, y + 0.5); c.lineTo(x + 1, y + 0.5); c.moveTo(j1, y); c.lineTo(j1, y + 0.5); c.moveTo(j2, y + 0.5); c.lineTo(j2, y + 1); c.strokeStyle = k; c.stroke();
    },
    wave(c, x, y, k, k2) { wave(c, x + 0.15, y + 0.36, 0.5, k2); wave(c, x + 0.4, y + 0.68, 0.45, k2); },
    blob(c, x, y, k) { c.fillStyle = k; c.beginPath(); c.arc(x + 0.3 + hash(x, y, 1) * 0.2, y + 0.35, 0.11, 0, TAU); c.fill(); c.beginPath(); c.arc(x + 0.62, y + 0.6 + hash(x, y, 2) * 0.15, 0.08, 0, TAU); c.fill(); },
    crack(c, x, y, k) { const a = hash(x, y, 1) * 0.2, b = hash(x, y, 2) * 0.2; c.beginPath(); c.moveTo(x + 0.14 + a, y + 0.2); c.lineTo(x + 0.44, y + 0.42 + b); c.lineTo(x + 0.38 + a, y + 0.76); c.moveTo(x + 0.44, y + 0.42 + b); c.lineTo(x + 0.82, y + 0.5 + a); c.strokeStyle = k; c.stroke(); },
    vein(c, x, y, k, k2) { c.beginPath(); if (x % 2 === 0) { c.moveTo(x, y); c.lineTo(x, y + 1); } if (y % 2 === 0) { c.moveTo(x, y); c.lineTo(x + 1, y); } c.strokeStyle = k; c.stroke(); c.beginPath(); c.moveTo(x + 0.1, y + 0.3 + hash(x, y, 1) * 0.4); c.quadraticCurveTo(x + 0.5, y + hash(x, y, 2), x + 0.9, y + 0.3 + hash(x, y, 3) * 0.4); c.strokeStyle = k2; c.stroke(); },
    check(c, x, y, k) { c.fillStyle = k; c.fillRect(x, y, 0.5, 0.5); c.fillRect(x + 0.5, y + 0.5, 0.5, 0.5); },
    weave(c, x, y, k, k2) { c.beginPath(); c.moveTo(x + 0.5, y + 0.28); c.lineTo(x + 0.72, y + 0.5); c.lineTo(x + 0.5, y + 0.72); c.lineTo(x + 0.28, y + 0.5); c.closePath(); c.strokeStyle = k2; c.stroke(); },
    brick(c, x, y, k) { c.beginPath(); c.moveTo(x, y + 0.5); c.lineTo(x + 1, y + 0.5); c.moveTo(x, y); c.lineTo(x + 1, y); c.moveTo(x + 0.5, y); c.lineTo(x + 0.5, y + 0.5); c.moveTo(x, y + 0.5); c.lineTo(x, y + 1); c.strokeStyle = k; c.stroke(); },
    gravel(c, x, y, k, k2) { for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? k2 : k; c.beginPath(); c.arc(x + 0.12 + hash(x, y, i) * 0.76, y + 0.12 + hash(x, y, i + 11) * 0.76, 0.035 + hash(x, y, i + 5) * 0.02, 0, TAU); c.fill(); } },
    reed(c, x, y, k) { c.beginPath(); for (let i = 0; i < 3; i++) { const px = x + 0.2 + hash(x, y, i) * 0.6, py = y + 0.4 + hash(x, y, i + 4) * 0.45; c.moveTo(px, py); c.lineTo(px + 0.03, py - 0.2); } c.strokeStyle = k; c.stroke(); c.fillStyle = k; c.beginPath(); c.arc(x + 0.3 + hash(x, y, 8) * 0.4, y + 0.3, 0.06, 0, TAU); c.fill(); },
    furrow(c, x, y, k) { c.beginPath(); for (const d of [0.2, 0.5, 0.8]) { c.moveTo(x, y + d); c.lineTo(x + 1, y + d); } c.strokeStyle = k; c.stroke(); },
    leaf(c, x, y, k, k2) { for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x + 0.2 + hash(x, y, i) * 0.6, y + 0.2 + hash(x, y, i + 6) * 0.6, 0.08, 0.04, hash(x, y, i + 3) * 3, 0, TAU); c.fillStyle = i % 2 ? k2 : k; c.fill(); } },
    straw(c, x, y, k, k2) { for (let i = 0; i < 4; i++) { const px = x + 0.15 + hash(x, y, i) * 0.7, py = y + 0.15 + hash(x, y, i + 4) * 0.7, a = hash(x, y, i + 8) * 3; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * 0.16, py + Math.sin(a) * 0.16); c.strokeStyle = i % 2 ? k2 : k; c.stroke(); } },
    rubble(c, x, y, k, k2) {
      for (let i = 0; i < 4; i++) {
        const px = x + 0.18 + hash(x, y, i) * 0.64, py = y + 0.18 + hash(x, y, i + 9) * 0.64, s = 0.07 + hash(x, y, i + 4) * 0.05;
        c.beginPath(); c.moveTo(px - s, py + s * 0.8); c.lineTo(px, py - s); c.lineTo(px + s, py + s * 0.6); c.closePath(); c.fillStyle = i % 2 ? k2 : k; c.fill();
      }
    },
  };
  // Paper keeps the hue of the floor under a thin white wash. Each reused terrain
  // pattern gets a different symbol here, so similar tints have a second cue.
  const printFloor: Record<string, string> = Object.assign(Object.create(null), Object.fromEntries(TERRAINS.map(t => [t.terrainId, mix(t.color, "#ffffff", 0.90)])));
  const printMarks: Record<string, number[][]> = {
    sand: [[.18,.61, .45,.43, .78,.62]], snow: [[.34,.50,.66,.50],[.50,.34,.50,.66]],
    basalt: [[.25,.63,.50,.34],[.48,.68,.73,.39]], ash: [[.22,.40,.43,.40],[.58,.65,.80,.65]],
    moss: [[.20,.62,.30,.49,.41,.60,.55,.46,.68,.59,.79,.53]], shallows: [[.18,.54,.36,.46,.56,.55,.78,.45]],
    cave: [[.21,.36,.34,.61,.72,.61]], tile: [[.34,.34,.66,.34,.66,.66,.34,.66,.34,.34]],
  };
  function printMark(c: Ctx, x: number, y: number, terrain: Terrain) {
    const ink = "#a3a5a5", paths = printMarks[terrain.terrainId];
    c.lineWidth = 0.045;
    if (paths) {
      c.strokeStyle = ink; c.beginPath();
      for (const p of paths) {
        c.moveTo(x + p[0], y + p[1]);
        for (let i = 2; i < p.length; i += 2) c.lineTo(x + p[i], y + p[i + 1]);
      }
      c.stroke();
    } else if (terrain.pattern === "wave") {
      c.strokeStyle = ink; c.beginPath();
      for (const dy of [.36,.65]) {
        c.moveTo(x + .15, y + dy); c.bezierCurveTo(x + .4, y + dy - .22, x + .6, y + dy + .22, x + .85, y + dy);
      }
      c.stroke();
    } else if (PATTERNS[terrain.pattern]) PATTERNS[terrain.pattern](c, x, y, ink, ink);
  }
  const terrainColor = (id: string) => (TERRAIN_BY_ID[id] ? TERRAIN_BY_ID[id].color : "#b04fb0");
  const WASH: Record<string, number> = Object.assign(Object.create(null), { stone: 0.08, cobblestone: 0.2, wood_planks: 0.4, marble: 0.06, tile: 0.3, snow: 0.05, ice: 0.3, cave: 0.25, gravel: 0.2 }); // how strongly a terrain tints the paper in parchment
  /** Apply fn inside the frame of one side of a cell edge: local x runs along the edge, local +y points into the cell. */
  function sideFrame(c: Ctx, x: number, y: number, side: EdgeSide, flip: boolean, fn: () => void) { c.save(); c.translate(x, y); if (side === "w") c.rotate(Math.PI / 2); if (flip) c.scale(1, -1); fn(); c.restore(); }

  /* ---- edges ---- */
  const isArch = (e: Edge) => e.type === "door" && e.variant === "archway"; // no door and no wall: nothing is inked across it
  const isWalled = (e: Edge) => !isArch(e) && !isLow(e); // a wall stands on this edge, also around a door or a window
  function edgeFrame(c: Ctx, e: EdgeAt) { c.translate(e.x, e.y); if (e.side === "w") c.rotate(Math.PI / 2); }
  /* Print walls are 0.20 of a square thick between two floor cells and PRINT_WALL_OUT thick on the outside, where floor meets empty space,
     so a cave's outline does not drown the map in black. Where a thin wall meets a thick one, each reaches past the corner by the other's
     half thickness, so the corner closes with no notch. PRINT_LV is the level being drawn, so a wall can ask what lies on either side of it. */
  const PRINT_WALL = 0.20, PRINT_WALL_OUT = 0.13;
  let PRINT_LV: Level | null = null;
  const printCell = (lv: Level, x: number, y: number) => x >= 0 && y >= 0 && x < lv.width && y < lv.height && !!lv.cells[y][x];
  /** How thick the wall on one cell edge is in Print: thick between two floor cells, thin when either side is empty space. */
  const printThick = (lv: Level, x: number, y: number, side: EdgeSide) => (printCell(lv, x, y) && (side === "n" ? printCell(lv, x, y - 1) : printCell(lv, x - 1, y)) ? PRINT_WALL : PRINT_WALL_OUT);
  /** The thickness of the wall inked on one cell edge in Print, or 0 where none is: open floor, an archway, a fence, or a drop. */
  function printInk(lv: Level, x: number, y: number, side: EdgeSide) {
    const e = getEdge(lv, x, y, side);
    if (e) return !isWalled(e) ? 0 : printThick(lv, x, y, side);
    return lv.lighting.openEdges !== true && printCell(lv, x, y) !== (side === "n" ? printCell(lv, x, y - 1) : printCell(lv, x - 1, y)) ? PRINT_WALL_OUT : 0; // with open drops no wall stands where nothing was drawn
  }
  /** How far the wall on cell edge (x, y, side) reaches past its end at vertex (vx, vy), in squares. Past the corner it covers
      the thickest wall that meets it there; with only a wall continuing in line it overlaps a hair; at a dead end it caps its own width. */
  function printReach(lv: Level, side: EdgeSide, vx: number, vy: number, atEnd: boolean, own: number) {
    const across = side === "n" ? Math.max(printInk(lv, vx, vy, "w"), printInk(lv, vx, vy - 1, "w")) : Math.max(printInk(lv, vx, vy, "n"), printInk(lv, vx - 1, vy, "n"));
    if (across) return across / 2;
    const along = side === "n" ? printInk(lv, atEnd ? vx : vx - 1, vy, "n") : printInk(lv, vx, atEnd ? vy : vy - 1, "w");
    return along ? 0.02 : own / 2;
  }
  /* ---- drops (#63): on a level with open edges, where the floor ends and nobody drew anything ---- */
  /** out: the side with no floor, -1 above or left of the line, 1 below or right. */
  type Drop = EdgeAt & { out: -1 | 1 };
  const isDrop = (lv: Level, x: number, y: number, side: EdgeSide) => lv.lighting.openEdges === true && printCell(lv, x, y) !== (side === "n" ? printCell(lv, x, y - 1) : printCell(lv, x - 1, y)) && !getEdge(lv, x, y, side);
  /** The drops of the floor squares in a rectangle, and of one square round it, whose marks can reach into it. */
  function dropsIn(lv: Level, x0: number, y0: number, x1: number, y1: number): Drop[] {
    const out: Drop[] = [], add = (x: number, y: number, side: EdgeSide, way: -1 | 1) => { if (isDrop(lv, x, y, side)) out.push({ x, y, side, out: way }); };
    for (let y = Math.max(0, y0 - 1); y < Math.min(lv.height, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x < Math.min(lv.width, x1 + 1); x++) {
      if (!lv.cells[y][x]) continue;
      add(x, y, "n", -1); add(x, y + 1, "n", 1); add(x, y, "w", -1); add(x + 1, y, "w", 1);
    }
    return out;
  }
  /* A drop in Print is the usual sign of a plan: a thin line where the floor ends, with short ticks that point to the empty side. In squares; a tick is measured from the grid line. */
  const DROP_LINE = 0.045, DROP_TICK = 0.15, DROP_TICK_W = 0.035;
  /** Print's drops, on whole device pixels as its walls are. bandX and bandY: the squares past the level's edge that the picture can use. Where that is less than a tick, a drop on the
      level's edge stands that much further in, or its ticks would be cut off. */
  function printDrops(c: Ctx, lv: Level, drops: Drop[], z: number, ox: number, oy: number, bandX: number, bandY: number) {
    const inX = Math.max(0, DROP_TICK - bandX), inY = Math.max(0, DROP_TICK - bandY);
    const lw = Math.max(1, Math.round(DROP_LINE * z)), tw = Math.max(1, Math.round(DROP_TICK_W * z)), reach = Math.max(3, Math.round(DROP_TICK * z)), ticks = z >= 16 ? 3 : 2;
    /** How far the line of an edge stands from its grid line, down or right. */
    const shift = (x: number, y: number, side: EdgeSide) => (side === "n" ? (y === 0 ? inY : y === lv.height ? -inY : 0) : x === 0 ? inX : x === lv.width ? -inX : 0);
    /** A black bar from along a to along b of the line at across, both in squares: level for side "n", upright for "w". w: its thickness in device pixels. */
    const bar = (side: EdgeSide, across: number, a: number, b: number, w: number) => {
      const north = side === "n", at = Math.round((north ? oy : ox) + across * z - w / 2), from = Math.round((north ? ox : oy) + a * z - lw / 2), to = Math.round((north ? ox : oy) + b * z + lw / 2);
      if (north) c.fillRect(from, at, to - from, w); else c.fillRect(at, from, w, to - from);
    };
    for (const e of drops) {
      const north = e.side === "n", across = (north ? e.y : e.x) + shift(e.x, e.y, e.side), cross: EdgeSide = north ? "w" : "n";
      // Each end of the line: at its corner of the squares, or where a drop that turns there stands.
      const [a, b] = [0, 1].map((end) => {
        const vx = north ? e.x + end : e.x, vy = north ? e.y : e.y + end, turns = isDrop(lv, vx, vy, cross) || isDrop(lv, north ? vx : vx - 1, north ? vy - 1 : vy, cross);
        // A drop that stands in steps out again to a wall that goes on in line.
        const beside = north ? e.x + (end ? 1 : -1) : e.x, below = north ? e.y : e.y + (end ? 1 : -1), off = shift(e.x, e.y, e.side);
        if (off && !turns && printInk(lv, beside, below, e.side)) bar(cross, north ? vx : vy, (north ? vy : vx) + Math.min(0, off), (north ? vy : vx) + Math.max(0, off), lw);
        return (north ? vx : vy) + (turns ? shift(vx, vy, cross) : 0);
      });
      bar(e.side, across, a, b, lw);
      for (let i = 0; i < ticks; i++) {
        // At a corner where both edges tick into one square, the two nearest ticks would close a little box, so the upright edge gives up its one.
        if (!north && (i === 0 || i === ticks - 1) && isDrop(lv, e.out > 0 ? e.x : e.x - 1, i ? e.y + 1 : e.y, "n")) continue;
        const u = (north ? e.x : e.y) + (i + 0.5) / ticks;
        if (u < a + 0.08 || u > b - 0.08) continue;
        const line = Math.round((north ? oy : ox) + across * z - lw / 2), at = Math.round((north ? ox : oy) + u * z - tw / 2), long = reach - Math.round(lw / 2), from = e.out > 0 ? line + lw : line - long;
        if (north) c.fillRect(at, from, tw, long); else c.fillRect(from, at, long, tw);
      }
    }
  }
  /** Parchment's drops, as a hand draws a cliff: the line where the floor ends, and strokes that run from it into the empty side, broad at the land and fine at the tip, long and
      short by turns and no two alike. strokes: false at small sizes, where only the line reads. */
  function hachureDrops(c: Ctx, lv: Level, drops: Drop[], ink: string, px1: number, strokes: boolean) {
    c.strokeStyle = ink; inkWalls(c, drops, Math.max(0.05, 1.2 * px1), 1); // the jitter of the drawn walls, so a wall and a drop meet
    if (!strokes) return;
    c.strokeStyle = rgba(ink, 0.82); c.lineCap = "round";
    // Each stroke in two parts, the one at the land broader, so that it tapers.
    for (const [width, from, to] of [[0.034, 0, 0.55], [0.018, 0.45, 1]]) {
      c.lineWidth = Math.max(width, 0.8 * px1); c.beginPath();
      for (const e of drops) {
        const dx = e.side === "n" ? 1 : 0, dy = 1 - dx, nx = dy * e.out, ny = dx * e.out, edgeOfMap = dx ? e.y === 0 || e.y === lv.height : e.x === 0 || e.x === lv.width;
        for (let i = 0; i < 6; i++) {
          const h = (k: number) => hash(e.x * 11 + i, e.y * 13 + dx * 5, 300 + k), t = (i + 0.3 + h(1) * 0.4) / 6, x = e.x + dx * t, y = e.y + dy * t;
          const len = Math.min(edgeOfMap ? 0.16 : 1, i % 2 ? 0.12 + h(2) * 0.06 : 0.23 + h(2) * 0.09), lean = (h(3) - 0.5) * 0.09;
          c.moveTo(x + nx * len * from + dx * lean * from, y + ny * len * from + dy * lean * from); c.lineTo(x + nx * len * to + dx * lean * to, y + ny * len * to + dy * lean * to);
        }
      }
      c.stroke();
    }
    c.lineCap = "butt";
  }
  /** Whether an empty square of a level with open edges is sky and not rock: a side of it that meets floor is a drop or has only a fence, a railing, a hedge or a gate, or it touches
      floor only at its corners and nothing taller than those is drawn there. Walk shows open sky beyond them all. */
  function skySquare(lv: Level, x: number, y: number): boolean {
    if (lv.lighting.openEdges !== true) return false;
    const tall = (ex: number, ey: number, side: EdgeSide) => { const e = getEdge(lv, ex, ey, side); return !!e && !isLow(e); };
    let walled = false;
    for (const [ex, ey, side, fx, fy] of [[x, y, "n", x, y - 1], [x, y + 1, "n", x, y + 1], [x, y, "w", x - 1, y], [x + 1, y, "w", x + 1, y]] as [number, number, EdgeSide, number, number][]) {
      if (!printCell(lv, fx, fy)) continue;
      if (!tall(ex, ey, side)) return true;
      walled = true;
    }
    return !walled && ![[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].some(([vx, vy]) => tall(vx - 1, vy, "n") || tall(vx, vy, "n") || tall(vx, vy - 1, "w") || tall(vx, vy, "w"));
  }
  /** How wide a fence's shadow is on the floor. */
  const fenceWide = (e: Edge) => (e.variant === "hedge" ? 0.26 : 0.09);
  /** Fences, railings and hedges (#55), all of the picture's at once, because what meets at a corner must join: first every dark line, then what lies on it, then the posts.
      None is as thick as a wall. A fence is a brown rail with square posts, a railing a thin pale one with round knobs, and a hedge a row of leaves.
      With lv, the level the list is from, a fence that runs into a wall or a door has no post there, because the post would show on the other side of the wall. */
  function drawFences(c: Ctx, list: Edge[], lv?: Level) {
    if (!list.length) return;
    const ink = INK, of = (kind: string) => list.filter((e) => e.variant === kind);
    if (PRINT) INK = PRINT_BOLD; // the grey ink of Print's objects is too pale for a line across the floor
    c.save(); SEED = 0; c.lineJoin = "round";
    const walled = (x: number, y: number) => !!lv && ([[x - 1, y, "n"], [x, y, "n"], [x, y - 1, "w"], [x, y, "w"]] as [number, number, EdgeSide][]).some(([ex, ey, side]) => { const o = getEdge(lv, ex, ey, side); return !!o && isWalled(o); });
    /** Calls fn with the place on the map a share a of the way along each edge of the list, but for an end at a wall. */
    const along = (kind: string, places: number[], fn: (x: number, y: number, i: number) => void) => { for (const e of of(kind)) places.forEach((a, i) => { const x = e.side === "n" ? e.x + a : e.x, y = e.side === "n" ? e.y : e.y + a; if (a % 1 || !walled(x, y)) fn(x, y, i); }); };
    const rail = (kind: string, width: number, color: string, shift = 0) => {
      c.lineWidth = width; c.lineCap = "round"; c.strokeStyle = color; c.beginPath();
      for (const e of of(kind)) { c.moveTo(e.x + shift, e.y + shift); c.lineTo(e.x + shift + (e.side === "n" ? 1 : 0), e.y + shift + (e.side === "w" ? 1 : 0)); }
      c.stroke(); c.lineCap = "butt";
    };
    const leaves = (more: number, color: string, shift = 0) => {
      c.fillStyle = color; c.beginPath();
      along("hedge", [0, 0.2, 0.4, 0.6, 0.8, 1], (x, y) => { const r = 0.115 + hash(Math.round(x * 10), Math.round(y * 10), 5) * 0.04 + more; c.moveTo(x + shift + r, y + shift); c.arc(x + shift, y + shift, r, 0, TAU); });
      c.fill();
    };
    leaves(0.03, INK); leaves(0, col(MAT.greenDk[1]));
    if (DETAIL) leaves(-0.055, col(MAT.greenLt[1]), PRINT ? 0 : -0.02);
    rail("fence", SKETCH ? 0.1 : 0.14, INK); rail("fence", SKETCH ? 0.05 : 0.08, col(MAT.wood[1]));
    if (DETAIL && !SKETCH && !PRINT) rail("fence", 0.025, MAT.wood[0], -0.015);
    rail("railing", 0.1, INK); rail("railing", 0.04, col(MAT.metal[0]));
    c.lineWidth = DETAIL ? 0.03 : 0.045;
    along("fence", [0.5, 0, 1], (x, y, i) => { const h = i ? 0.1 : 0.075; block(c, x - h, y - h, h * 2, h * 2, MAT.wood, 0.015); });
    along("railing", [0.25, 0.5, 0.75, 0, 1], (x, y, i) => circ(c, x, y, i > 2 ? 0.075 : 0.05, MAT.metal[0], INK));
    // Gates, each between two posts stouter than a fence's, so that it is told from the fence beside it. Open, the leaf stands across the line at its first end, with the dashed swing of every door.
    for (const e of list) if (isGate(e)) {
      const iron = e.variant === "iron_gate", m = iron ? MAT.metal : MAT.wood, open = e.state === "open";
      c.save(); edgeFrame(c, e); c.lineWidth = DETAIL ? 0.03 : 0.045;
      if (open) { c.save(); c.lineWidth = 0.02; c.setLineDash([0.05, 0.05]); c.strokeStyle = PRINT || SKETCH ? INK : "rgba(255,255,255,.55)"; c.beginPath(); c.arc(0.12, 0, 0.76, 0, Math.PI / 2); c.stroke(); c.restore(); c.translate(0.12, 0); c.rotate(Math.PI / 2); c.translate(-0.12, 0); }
      const h = iron ? 0.065 : 0.085; block(c, 0.12, -h, 0.76, h * 2, iron ? MAT.iron : m, 0.015);
      if (DETAIL) for (const x of iron ? [0.25, 0.375, 0.5, 0.625, 0.75] : [0.31, 0.5, 0.69]) line(c, [x, -h, x, h], iron && !PRINT && !SKETCH ? m[0] : INK);
      if (e.state === "locked") { circ(c, 0.5, 0, 0.1, MAT.gold[1], INK); rect(c, 0.48, -0.02, 0.04, 0.07, INK); }
      c.restore();
      c.lineWidth = DETAIL ? 0.03 : 0.045;
      for (const a of [0, 1]) { const x = e.x + (e.side === "n" ? a : 0), y = e.y + (e.side === "n" ? 0 : a); if (walled(x, y)) continue; if (iron) circ(c, x, y, 0.12, m[0], INK); else block(c, x - 0.13, y - 0.13, 0.26, 0.26, m, 0.02); }
    }
    c.restore(); INK = ink;
  }
  function drawEdge(c: Ctx, e: Edge, pal: Palette) {
    if (isLow(e)) { drawFences(c, [e]); return; }
    c.save(); edgeFrame(c, e);
    SEED = e.x * 31 + e.y * 17 + (e.side === "w" ? 7 : 0);
    const lv = PRINT ? PRINT_LV : null, T = lv ? printThick(lv, e.x, e.y, e.side) : PRINT ? PRINT_WALL : WALL_T, lw0 = DETAIL ? 0.03 : 0.05;
    // Y squeezes what sits inside the wall (door leaves, bars, a lock) in step with a thin Print wall: 1 at the 0.20 the art was drawn for, and everywhere outside Print.
    const Y = PRINT ? T / 0.20 : 1, A = lv ? printReach(lv, e.side, e.x, e.y, false, T) : T / 2, B = lv ? printReach(lv, e.side, e.x + (e.side === "n" ? 1 : 0), e.y + (e.side === "w" ? 1 : 0), true, T) : T / 2;
    const seg = (a: number, b: number) => {
      if (SKETCH && !IW) return;
      c.fillStyle = pal.wall;
      if (!PRINT) { c.fillRect(a, -T / 2, b - a, T); return; }
      // In Print each piece is cut on whole device pixels, as wall() cuts a plain wall, so a door or window leaves no half-covered pixel on either face. Never under one pixel thick.
      const M = c.getTransform(), p = [M.a * a - M.c * T / 2 + M.e, M.b * a - M.d * T / 2 + M.f], q = [M.a * b + M.c * T / 2 + M.e, M.b * b + M.d * T / 2 + M.f];
      const l = Math.round(Math.min(p[0], q[0])), t = Math.round(Math.min(p[1], q[1]));
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillRect(l, t, Math.max(1, Math.round(Math.max(p[0], q[0])) - l), Math.max(1, Math.round(Math.max(p[1], q[1])) - t));
      c.restore();
    };
    const ridge = (a: number, b: number) => { if (!SKETCH && !PRINT && DETAIL) { c.fillStyle = "rgba(255,255,255,.11)"; c.fillRect(a, -T * 0.17, b - a, T * 0.34); } };
    c.lineWidth = lw0; c.lineJoin = "round";
    if (e.type === "wall") { seg(-A, 1 + B); ridge(-A, 1 + B); } else if (e.type === "secret") {
      seg(-A, 1 + B); ridge(-A, 1 + B);
      circ(c, 0.5, 0, 0.15, SKETCH ? pal.door : "#7b3fa0", SKETCH ? INK : "#f6f2e8");
      c.save(); c.translate(0.5, 0); if (e.side === "w") c.rotate(-Math.PI / 2);
      c.lineWidth = 0.035; line(c, [0.055, -0.07, -0.055, -0.07, -0.055, 0, 0.055, 0, 0.055, 0.07, -0.055, 0.07], SKETCH ? INK : "#f6f2e8"); c.restore();
    } else if (e.type === "window") {
      const wv = e.variant;
      if (wv === "slit") { // an arrow slit: a narrow gap that splays wider on one face of a thick wall
        seg(-A, 0.38); seg(0.62, 1 + B); ridge(-A, 0.38); ridge(0.62, 1 + B);
        poly(c, [0.38, -T / 2, 0.62, -T / 2, 0.52, T / 2, 0.48, T / 2], SKETCH && !IW ? pal.door : "#bfe3f7", INK);
        line(c, [0.5, -T / 2, 0.5, T / 2], INK);
      } else if (wv === "stained") { // stained glass: coloured panes held by lead lines
        seg(-A, 0.2); seg(0.8, 1 + B); ridge(-A, 0.2); ridge(0.8, 1 + B);
        const panes = ["#c8453f", "#3f78c4", "#e0b43c"];
        for (let i = 0; i < 3; i++) rect(c, 0.2 + i * 0.2, -T * 0.32, 0.2, T * 0.64, SKETCH && !IW ? pal.door : panes[i], INK);
        if (DETAIL) line(c, [0.2, 0, 0.8, 0], INK);
      } else {
        seg(-A, 0.2); seg(0.8, 1 + B); ridge(-A, 0.2); ridge(0.8, 1 + B);
        rect(c, 0.2, -T * 0.32, 0.6, T * 0.64, SKETCH && !IW ? pal.door : "#bfe3f7", INK); line(c, [0.5, -T * 0.32, 0.5, T * 0.32], INK);
      }
    } else if (e.type === "door") {
      seg(-A, 0.12); seg(0.88, 1 + B); ridge(-A, 0.12); ridge(0.88, 1 + B);
      const v = e.variant || "wood", open = e.state === "open";
      const m = IW ? (v === "iron" ? MAT.metal : MAT.wood) : SKETCH ? [pal.door, pal.door, pal.door] : v === "iron" ? MAT.metal : tones(pal.door);
      c.lineWidth = DETAIL ? 0.035 : 0.05;
      if (v === "archway") { // no door at all: two stone piers and the arch's ribs seen from above
        const pm = SKETCH ? [pal.door, pal.door, pal.door] : MAT.stone;
        block(c, 0.1, -0.1 * Y, 0.12, 0.2 * Y, pm, 0.02); block(c, 0.78, -0.1 * Y, 0.12, 0.2 * Y, pm, 0.02);
        c.save(); c.lineWidth = 0.02; c.setLineDash([0.05, 0.05]); for (const y of [-0.06 * Y, 0.06 * Y]) line(c, [0.22, y, 0.78, y], PRINT || SKETCH ? INK : "rgba(255,255,255,.6)"); c.restore();
      } else if (v === "barred") { // iron bars: a grille of rails and uprights, see-through
        const bm = SKETCH ? [pal.door, pal.door, pal.door] : MAT.iron;
        if (open) {
          c.save(); c.lineWidth = 0.02; c.setLineDash([0.05, 0.05]); c.strokeStyle = PRINT || SKETCH ? INK : "rgba(255,255,255,.55)"; c.beginPath(); c.arc(0.12, 0, 0.76, 0, Math.PI / 2); c.stroke(); c.restore();
          block(c, 0.07, 0, 0.06, 0.76, bm, 0.015);
          for (const y of [0.1, 0.23, 0.36, 0.49, 0.62]) rect(c, 0.1, y, 0.07, 0.04, bm[1], INK);
        } else {
          rect(c, 0.12, -0.08 * Y, 0.76, 0.16 * Y, SKETCH ? null : "rgba(0,0,0,.3)", null);
          block(c, 0.12, -0.11 * Y, 0.76, 0.04, bm, 0.01); block(c, 0.12, 0.11 * Y - 0.04, 0.76, 0.04, bm, 0.01);
          for (let i = 0; i < 7; i++) rect(c, 0.17 + i * 0.1, -0.07 * Y, 0.04, 0.14 * Y, bm[1], INK);
        }
      } else if (v === "curtain") { // a hanging cloth: wavy folds on a rod; open, it is bunched to one side
        const cloth = IW ? col(MAT.red[1]) : PRINT || SKETCH ? pal.door : "#8a2f3d", fold = (x0: number, x1: number, n: number, amp: number, w: number) => {
          const step = (x1 - x0) / n, path = () => { c.beginPath(); c.moveTo(x0, 0); for (let i = 0; i < n; i++) c.quadraticCurveTo(x0 + step * (i + 0.5), i % 2 ? amp : -amp, x0 + step * (i + 1), 0); };
          c.lineCap = "round"; path(); c.lineWidth = w + 0.025; c.strokeStyle = INK; c.stroke();
          path(); c.lineWidth = w; c.strokeStyle = cloth; c.stroke();
          if (!SKETCH && !PRINT && DETAIL) { path(); c.lineWidth = w * 0.22; c.strokeStyle = "rgba(255,255,255,.28)"; c.stroke(); }
          c.lineCap = "butt";
        };
        c.save(); c.lineWidth = 0.02; line(c, [0.12, 0, 0.88, 0], INK); c.restore();
        if (open) fold(0.14, 0.32, 3, 0.07 * Y, 0.11 * Y); else fold(0.14, 0.86, 6, 0.06 * Y, 0.09 * Y);
        circ(c, 0.12, 0, 0.035, SKETCH ? pal.door : MAT.gold[1], INK); circ(c, 0.88, 0, 0.035, SKETCH ? pal.door : MAT.gold[1], INK);
      } else if (v === "portcullis" && SKETCH) { // Parchment (#191): a gap in the wall's ink with pointed bars across it. Closed, five bars on a crossbar; open, the points of the raised bars between the two at the sides
        c.fillStyle = pal.door; c.fillRect(0.1, -0.11, 0.8, 0.22);
        if (!open) rect(c, 0.1, -0.025, 0.8, 0.05, INK);
        for (const x of [0.14, 0.32, 0.5, 0.68, 0.86]) if (open && x > 0.2 && x < 0.8) circ(c, x, 0, 0.035, INK); else poly(c, [x - 0.045, -0.13, x, -0.19, x + 0.045, -0.13, x + 0.045, 0.13, x, 0.19, x - 0.045, 0.13], INK);
      } else if (v === "portcullis") {
        thin(c, 0.7, () => { c.setLineDash([0.04, 0.04]); line(c, [0.12, 0, 0.88, 0], "#f6f2e8"); c.setLineDash([]); });
        for (const x of open ? [0.16, 0.84] : [0.2, 0.35, 0.5, 0.65, 0.8]) rect(c, x - 0.05, -0.05, 0.1, 0.1, "#3d4148", "#f6f2e8");
      } else if (open) {
        c.save(); c.lineWidth = 0.02; c.setLineDash([0.05, 0.05]); c.strokeStyle = PRINT || SKETCH ? INK : "rgba(255,255,255,.55)";
        if (v === "double") { c.beginPath(); c.arc(0.12, 0, 0.38, 0, Math.PI / 2); c.stroke(); c.beginPath(); c.arc(0.88, 0, 0.38, Math.PI / 2, Math.PI); c.stroke(); } else { c.beginPath(); c.arc(0.12, 0, 0.76, 0, Math.PI / 2); c.stroke(); }
        c.restore();
        if (v === "double") { block(c, 0.07, 0, 0.1, 0.38, m, 0.02); block(c, 0.83, 0, 0.1, 0.38, m, 0.02); } else block(c, 0.07, 0, 0.1, 0.76, m, 0.02);
        if ((PRINT || IW) && v === "iron") for (const y of [0.20, 0.42, 0.64]) circ(c, 0.12, y, 0.025, INK);
      } else {
        const lf = Y < 1 ? (T - 0.035) / 0.22 : 1; // in a thin wall the leaf and its outline together are no thicker than the wall
        block(c, 0.12, -0.11 * lf, 0.76, 0.22 * lf, m, 0.03);
        if (v === "double") line(c, [0.5, -0.11 * lf, 0.5, 0.11 * lf], INK);
        if (v === "iron" && (PRINT || DETAIL)) for (const x of [0.25, 0.5, 0.75]) circ(c, x, 0, 0.03, MAT.iron[2]);
      }
      if (e.state === "locked") { c.lineWidth = 0.03; circ(c, 0.5, 0, 0.09 * Y, MAT.gold[1], INK); rect(c, 0.5 - 0.02 * Y, -0.02 * Y, 0.04 * Y, 0.07 * Y, INK); }
    }
    c.restore();
  }
  function strokeEdges(c: Ctx, edges: EdgeAt[], color: string, width: number) {
    c.strokeStyle = color; c.lineWidth = width; c.lineCap = "round";
    c.beginPath();
    for (const e of edges) { c.moveTo(e.x, e.y); if (e.side === "n") c.lineTo(e.x + 1, e.y); else c.lineTo(e.x, e.y + 1); }
    c.stroke(); c.lineCap = "butt";
  }
  /** Parchment walls: one wobbly ink path. Vertices share their jitter so runs join up. */
  function inkWalls(c: Ctx, segs: EdgeAt[], width: number, seed: number) {
    const J = (x: number, y: number, k: number) => (hash(x * 3 + 11, y * 3 + 5, seed + k) - 0.5) * 0.07;
    c.beginPath();
    for (const e of segs) {
      const dx = e.side === "n" ? 1 : 0, dy = 1 - dx;
      c.moveTo(e.x + J(e.x, e.y, 0), e.y + J(e.y, e.x, 1));
      for (let i = 1; i <= 3; i++) {
        const t = i / 3, x = e.x + dx * t, y = e.y + dy * t;
        if (i === 3) c.lineTo(x + J(x, y, 0), y + J(y, x, 1)); else c.lineTo(x + dy * (hash(e.x * 5 + i, e.y * 7, seed + (dx ? 2 : 3)) - 0.5) * 0.07, y + dx * (hash(e.x * 5 + i, e.y * 7, seed + (dx ? 2 : 3)) - 0.5) * 0.07);
      }
    }
    c.lineWidth = width; c.lineCap = "round"; c.lineJoin = "round"; c.stroke(); c.lineCap = "butt";
  }

  /* ---- objects ---- */
  function objectFrame(c: Ctx, o: ObjectBox) { const [ew, eh] = effSize(o); c.translate(o.x + ew / 2, o.y + eh / 2); c.rotate((o.rotation || 0) * Math.PI / 180); c.translate(-o.w / 2, -o.h / 2); }
  /* The kit's redrawn objects cost several clipped strokes each, so each look is drawn once into a small canvas and reused. Every draw of a look goes through that copy, the first one too:
     a look drawn into its own clear canvas and then blitted is not exactly the pixels of the same look drawn straight onto the map, because the browser blends each stroke with what is
     already under it and dithers gradients by position. Most pixels that differ do so by a grey level or two, and a few by far more. One look then has one set of pixels, wherever it
     stands and however often it is drawn.
     The copy is the object's own pixels (drawn at the same scale and turn, its origin on a whole device pixel) and is blitted at a whole pixel. In Parchment the pen wobble depends on where
     an object stands; here it takes one of eight settings, so a look is shared by the objects that share one. A turn that is not a quarter turn, or a look whose copy would be over KIT_BIG
     pixels, is drawn straight onto the map. The one exception is a creature's figure (kitCopy's cap): over KIT_BIG on a live frame, it is copied at a smaller scale and blitted up,
     at a fractional position; drawn straight, it is drawn only under KIT_KMIN or in an export. Which path a look gets depends only on the look and the render, never on what the cache holds.
     A copy whose painter threw is never kept, so the next draw tries again.
     The cache keeps at most KIT_CAP pixels of copies and KIT_MAX looks. Each renderLevel call is one pass. A look drawn in this pass is never dropped, and neither is one drawn in the pass
     before when that pass had the same style, scale, device pixel ratio and setting (the frame before in a pan, not a zoom). When a new copy does not fit, the oldest of the other looks are dropped to make
     room; if that is not enough, the copy serves its one draw and is not kept. So a pan zoomed far in, whose screen holds more looks than fit, keeps the ones that fit and builds the
     others each frame, once for every object that shows one, instead of emptying the cache and building every look again. */
  const KIT_ICONS = new Set(["barrel", "chest", "statue", "table", "bookshelf", "brazier", "altar", "tree", "boulder", "well",
    "chair", "bench", "bed", "bunk_bed", "round_table", "stool", "desk", "workbench", "lectern", "alchemy_table", "counter", "throne", "wardrobe", "cupboard", "keg_rack", "weapon_rack", "armor_stand", "market_stall", "coffin", "crate", "sacks", "urn", "cauldron", "treasure_pile", "hay_bale", "trough", "basin", "mine_cart", "ore_pile", "pillar", "obelisk", "gravestone", "fountain", "pedestal", "sarcophagus", "totem", "stalagmite", "rocks", "ice_block", "shrine", "fireplace", "forge",
    "pine_tree", "dead_tree", "palm_tree", "bush", "stump", "log", "cactus", "nest", "hedge", "fence", "palisade", "signpost", "tent", "cart", "scarecrow", "hitching_post", "archery_target", "training_dummy", "ballista", "anvil", "lever", "cannon", "capstan", "wheel", "mast", "rowboat", "spiral_stairs", "rope", "lantern", "candles", "street_lamp", "geyser", "banner"]);
  // One line per lane; a lane edits only its own.
  // #96 lane C (nine new settings)
  ["dragon_eggs", "great_skull", "portrait", "dust_sheet", "grand_stair", "tall_clock", "harpsichord", "candelabra", "beached_hull", "contraband", "figurehead", "wind_bent_tree", "floating_rock", "mooring_post", "giant_table", "giant_chair", "giant_bed", "giant_tankard", "giant_hearth", "moonbloom", "wisp_light", "living_arch", "briar_throne", "plank_cot", "bucket", "key_rack", "stocks", "great_lamp", "signal_bell", "lobster_pots", "telescope", "coral", "kelp", "giant_clam", "fallen_column"].forEach((id) => KIT_ICONS.add(id));
  // #46 lane B (objects for existing settings)
  ["sluice_wheel", "pump_cylinder", "outfall_pipe", "burial_niches", "ossuary_wall", "open_sarcophagus", "bier", "censer", "sealed_slab", "grave_goods", "battlement", "battlement_corner", "banquet_table", "gate_winch", "arrow_barrel", "catapult", "signal_fire", "orrery", "crystal_ball", "magic_mirror", "scroll_rack", "specimen_tank", "book_stacks", "unfinished_golem", "rubble_scatter", "pipe_manifold", "refuse_heap", "drain_mouth", "sludge_vat", "half_buried_wall", "broken_column", "buried_head", "jackal_statue", "stone_stele", "dig_hoist"].forEach((id) => KIT_ICONS.add(id));
  // #46 cave pack. The lichen and the pools lie flat, so they stay out
  ["shelf_fungus", "puffballs", "cave_column", "flowstone", "egg_sacs", "cocoon"].forEach((id) => KIT_ICONS.add(id));
  // #46 winter pack. The drift and the ice hole lie flat, so they stay out
  ["snow_house", "snow_wall", "sled", "hide_rack", "frozen_figure", "woodpile"].forEach((id) => KIT_ICONS.add(id));
  let kitCache = new Map<string, KitEntry>(), kitPx = 0, kitPass = 0, kitKeep = 0, kitSig = "", kitFull = -1, kitBuilt = 0, kitOff = false, kitDirect = false, kitSharp = false, kitProbe = false, kitEdge = 0;
  const KIT_PAD = 0.2; // cells of margin (and 2 more pixels) around the object's box in its copy. Measured for every kit icon, style, quarter turn and Parchment pen setting at 5 to 320 px a cell, at its own size and at 3x3: none draws more than 0.05 cell plus 2 pixels past its box (17 px at 320 px a cell; up to 18 px a cell, at most 2 px)
  const KIT_CAP = 12e6, KIT_MAX = 600, KIT_BIG = 160000; // pixels of copies kept (at most about 48 MB), looks kept, and the largest copy (so at least 75 of the largest fit). Measured with 88 kit objects (before the reeds, ladder and stairs_up left the set, which can only lower it), a 2880 x 1800 screen at 256 device px a cell over the forest sample in Parchment holds 8.4 million pixels of looks; at 128 px a cell and below, under 4 million
  /** Test hooks: icons (the kit's object ids), stats (entries, pixels, and built: copies drawn since clear, kept or not), clear, and off (true: build a fresh copy for every draw and keep none; probe(true) counts the copies built since then that have ink in their outermost pixel ring, which means the margin may have cropped the object; edgeHits() reads the count). */
  const kitCacheTools = { icons: () => [...KIT_ICONS], stats: () => ({ entries: kitCache.size, pixels: kitPx, built: kitBuilt }), clear() { kitCache = new Map(); kitPx = 0; kitBuilt = 0; kitFull = -1; }, off(v?: boolean) { kitOff = !!v; }, probe(v?: boolean) { kitProbe = !!v; kitEdge = 0; }, edgeHits: () => kitEdge };
  /** Room to keep one more look of n pixels? When the cache is full, drops the oldest looks drawn before pass kitKeep until it fits. */
  function kitRoom(n: number) {
    const fits = () => kitPx + n <= KIT_CAP && kitCache.size < KIT_MAX;
    if (fits()) return true;
    if (kitFull === kitPass) return false; // this pass already found nothing left to drop
    for (const [k, v] of kitCache) if (v.pass! < kitKeep) { kitCache.delete(k); kitPx -= v.n!; if (fits()) return true; }
    kitFull = kitPass; return false;
  }
  const KIT_KMIN = 0.35; // the smallest scale for a creature's figure; a 4 x 4 token at ZOOM_MAX (128 css px a cell) and device pixel ratio 2 needs 0.39
  /** Where a look's copy at scale k puts the drawing's origin, and its size: [tx, ty, W, H]. The box is the object's and KIT_PAD, or with disc, the circle of that radius at the box's centre. */
  function kitSize(w: number, h: number, a: number, b: number, cc: number, d: number, k: number, disc?: number): [number, number, number, number] {
    const pad = KIT_PAD, px = 2, xs = disc ? [w / 2 - disc, w / 2 + disc] : [-pad, w + pad], ys = disc ? [h / 2 - disc, h / 2 + disc] : [-pad, h + pad];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const x of xs) for (const y of ys) { const X = k * (a * x + cc * y), Y = k * (b * x + d * y); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    const tx = -Math.floor(x0 - px), ty = -Math.floor(y0 - px);
    return [tx, ty, Math.ceil(x1 + px) + tx + 1, Math.ceil(y1 + px) + ty + 1];
  }
  /** A look's copy at the map's scale and turn: the object's box and KIT_PAD, or with disc, the circle of that radius at the box's centre that the look is clipped to.
      Over KIT_BIG pixels it is null (drawn straight), except with cap (a creature's figure on a live frame): that is copied at the scale k under 1 that fits,
      and blitted up; under KIT_KMIN it is null too. */
  function kitCopy(icon: IconFn, w: number, h: number, a: number, b: number, cc: number, d: number, lw: number, disc?: number, cap?: boolean): KitBuilt | null {
    let k = 1, [tx, ty, W, H] = kitSize(w, h, a, b, cc, d, k, disc);
    if (W * H > KIT_BIG) {
      if (!cap) return null;
      k = Math.sqrt(KIT_BIG / (W * H)) * 0.97; if (k < KIT_KMIN) return null;
      [tx, ty, W, H] = kitSize(w, h, a, b, cc, d, k, disc);
      if (W * H > KIT_BIG) return null;
    }
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; kitBuilt++;
    const g = cv.getContext("2d")!; g.setTransform(a * k, b * k, cc * k, d * k, tx, ty);
    g.lineWidth = lw; g.lineJoin = "round"; g.lineCap = "round"; // what drawObject sets before it calls an icon
    icon(g, w, h);
    if (kitProbe) { // test hook: a copy whose outer pixel ring holds ink may have been cropped
      const e = g.getImageData(0, 0, W, H).data;
      for (let i = 0; i < W; i++) for (const j of [0, H - 1]) if (e[(j * W + i) * 4 + 3]) { kitEdge++; i = W; break; }
      for (let j = 1; j < H - 1; j++) for (const i of [0, W - 1]) if (e[(j * W + i) * 4 + 3]) { kitEdge++; j = H; break; }
    }
    let r = null; // blitted up, the copy's empty edges still cost; keep the box round its ink, and 2 clear pixels, to blit
    if (k < 1) {
      const e = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let j = 0; j < H; j++) for (let i = 0, o = j * W * 4 + 3; i < W; i++, o += 4) if (e[o]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; y1 = j; }
      r = x1 < 0 ? [0, 0, 0, 0] : [Math.max(0, x0 - 2), Math.max(0, y0 - 2), Math.min(W, x1 + 3), Math.min(H, y1 + 3)];
    }
    return { cv, tx, ty, k, r };
  }
  /** Draws a look from the cache (or straight). */
  function drawKitIcon(c: Ctx, icon: IconFn, name: string, o: KitIconOpts) {
    const M = c.getTransform(), a = M.a, b = M.b, cc = M.c, d = M.d, rel = 1e-6 * (Math.abs(a) + Math.abs(b) + Math.abs(cc) + Math.abs(d));
    if (kitDirect || !((Math.abs(b) < rel && Math.abs(cc) < rel) || (Math.abs(a) < rel && Math.abs(d) < rel))) { icon(c, o.w, o.h); return; }
    const e = Math.round(M.e), f = Math.round(M.f), w = o.w, h = o.h;
    if (SKETCH) SEED = Math.floor(Math.abs(SEED)) % 8;
    const cap = o.cap && !kitSharp; // an export keeps a creature's figure sharp:
    let sharp = false; // under its own key only where the map's copy is a smaller one; where the full copy fits, the two are one drawing
    if (o.cap && !cap) { const [, , W, H] = kitSize(w, h, a, b, cc, d, 1, o.disc); sharp = W * H > KIT_BIG; }
    const key = [sharp ? name + "!" : name, IW ? 4 : PRINT ? 3 : SKETCH ? 1 : PAINT ? 2 : 0, INK, PAPER[0], PAPER[1], PAPER[2], DETAIL ? 1 : 0, w, h, o.rotation || 0, Math.round(a * 1e3), Math.round(b * 1e3), Math.round(cc * 1e3), Math.round(d * 1e3), SKETCH ? SEED : 0].join("|");
    let ent: KitEntry | undefined = kitOff ? undefined : kitCache.get(key);
    if (!ent) {
      const fails = figFails; // a copy whose figure threw is blank or half drawn: it serves this one draw and is not kept (an object's icon that throws leaves no copy at all)
      ent = kitCopy(icon, w, h, a, b, cc, d, c.lineWidth, o.disc, cap) || { cv: null };
      ent.n = ent.cv ? ent.cv.width * ent.cv.height : 0;
      if (!kitOff && figFails === fails && kitRoom(ent.n)) { kitCache.set(key, ent); kitPx += ent.n; }
    }
    ent.pass = kitPass;
    if (!ent.cv) { c.setTransform(a, b, cc, d, e, f); icon(c, w, h); return; }
    const k = ent.k;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = o.alpha == null ? 1 : o.alpha;
    // default smoothing: imageSmoothingQuality "high" tripled the cost of a big blit on a software canvas
    const r = ent.r!;
    if (k >= 1) c.drawImage(ent.cv, e - ent.tx, f - ent.ty);
    else if (r[2] > r[0]) c.drawImage(ent.cv, r[0], r[1], r[2] - r[0], r[3] - r[1], e - (ent.tx - r[0]) / k, f - (ent.ty - r[1]) / k, (r[2] - r[0]) / k, (r[3] - r[1]) / k);
    c.restore();
  }
  function drawObject(c: Ctx, o: ObjectBox, alpha?: number | null) {
    const entry = CATALOG_BY_ID[o.typeId], a = (o.rotation || 0) * Math.PI / 180, name = entry ? entry.icon2d : "unknown";
    LX = 0.707 * (Math.cos(a) + Math.sin(a)); LY = 0.707 * (Math.cos(a) - Math.sin(a)); // the kit's light stays top left on screen when the object turns
    SEED = o.x * 13 + o.y * 29 + 3;
    // At overview scale the cost of making eight copies per turn of every tree
    // outweighs the shorelines. Keep two pen variations on natural ground.
    if (IW && !DETAIL && (name === "tree" || name === "dead_tree" || name === "bush")
        && Ink.loose.has(PRINT_LV?.cells[o.y]?.[o.x]?.terrainId ?? "")) SEED %= 2;
    if (entry && entry.creature) { drawCreature(c, o, entry as CreatureEntry, alpha); return; }
    c.save(); objectFrame(c, o);
    c.lineWidth = DETAIL ? 0.045 : 0.075; c.lineJoin = "round"; c.lineCap = "round"; c.globalAlpha = alpha == null ? 1 : alpha;
    const icon = ICONS[name] || ICONS.unknown, seed = SEED, v = variantOf(o);
    if (v) TINT = 0.55; // a colour the DM chose has to show on white paper too
    const drawn = guarded(c, "object drawing failed: " + o.typeId, () => repaint(MAT, v, tones, () => {
      if (KIT_ICONS.has(name) && ICONS[name] && (alpha == null || alpha === 1) && (c as Partial<Ctx>).getTransform) drawKitIcon(c, icon, v ? name + "~" + v.id : name, o); else icon(c, o.w, o.h); // each choice is a look of its own in the kit cache
    }, { woodD: "woodDk" }));
    TINT = 0.85;
    if (!drawn) { // the placeholder is drawn straight, so no copy of it is kept under this object's name
      objFails++; SEED = seed;
      guarded(c, "placeholder failed: " + o.typeId, () => ICONS.unknown(c, o.w, o.h));
    }
    c.restore();
  }
  // Soft shadows (tactical): the same shape drawn in a few growing, faint layers, so the edge fades out instead of stopping.
  // Where the layers overlap the core darkens to about the old hard shadow's strength.
  const FEATHER = 5;
  function featherFill(c: Ctx, alpha: number, spread: number, drawPath: (spread: number) => void) {
    for (let k = 0; k < FEATHER; k++) { c.beginPath(); drawPath(spread * (1 - k / FEATHER)); c.fillStyle = "rgba(0,0,0," + alpha + ")"; c.fill(); }
  }
  function drawShadow(c: Ctx, o: ObjectBox) {
    const entry = CATALOG_BY_ID[o.typeId], sh = shadowOf(o);
    if (sh == null) return;
    const ht = (entry.sprite3d && entry.sprite3d.height) || 0.4, off = 0.05 + 0.11 * ht, spread = 0.05 + 0.1 * ht;
    c.save(); c.translate(off * 0.85, off); objectFrame(c, o);
    featherFill(c, 0.05, spread, (e) => {
      if (typeof sh === "number") c.arc(o.w / 2, o.h / 2, Math.max(0, Math.min(o.w, o.h) / 2 - sh + e), 0, TAU); // made small enough, a piece has no shadow left
      else if (sh[1] < 0) c.rect(sh[0] - e, o.h / 2 + sh[1] / 2 - e, o.w - sh[0] * 2 + e * 2, -sh[1] + e * 2);
      else c.rect(sh[0] - e, sh[1] - e, o.w - sh[0] * 2 + e * 2, o.h - sh[1] * 2 + e * 2);
    });
    c.restore();
  }

  /* ---- light ---- */
  function lightPolygon(level: Level, x: number, y: number, r: number) {
    if (!getCell(level, Math.floor(x), Math.floor(y))) return null;
    const pts: number[] = [], N = 180;
    for (let i = 0; i < N; i++) { const a = i / N * TAU + 0.0123, dx = Math.cos(a), dy = Math.sin(a), d = castRay(level, x, y, dx, dy, r); pts.push(x + dx * d, y + dy * d); }
    return pts;
  }
  const lightCentre = (o: MapObject) => { const [ew, eh] = effSize(o); return [o.x + ew / 2 + 0.013, o.y + eh / 2 + 0.017]; };

  /* ---- paper texture for parchment (a seamless tile, built once per paper colour) ---- */
  const papers = new Map<string, HTMLCanvasElement>();
  function paperTile(hex: string) {
    let t = papers.get(hex);
    if (t) return t;
    const S = 256; t = document.createElement("canvas"); t.width = t.height = S;
    const c = t.getContext("2d")!, [pr, pg, pb] = rgbOf(hex);
    c.fillStyle = hex; c.fillRect(0, 0, S, S);
    let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const wrap = (fn: () => void) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.save(); c.translate(ox, oy); fn(); c.restore(); } };
    for (let i = 0; i < 26; i++) { // soft stains
      const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 60, dark = rnd() < 0.6, a = 0.03 + rnd() * 0.05;
      wrap(() => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, dark ? "rgba(120,90,50," + a + ")" : "rgba(255,250,235," + a * 1.4 + ")"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); });
    }
    c.lineWidth = 0.6;
    for (let i = 0; i < 260; i++) { // fibres
      const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 3 + rnd() * 9, al = 0.05 + rnd() * 0.09, light = rnd() < 0.4;
      wrap(() => { c.strokeStyle = light ? "rgba(255,252,240," + al + ")" : "rgba(90,70,40," + al + ")"; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); });
    }
    const img = c.getImageData(0, 0, S, S), d = img.data; // grain
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 14; d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n * 0.9, 0, 255); }
    c.putImageData(img, 0, 0);
    papers.set(hex, t); void pr; void pg; void pb;
    return t;
  }
  /** Fill the whole canvas behind the level. Parchment paper pans with the map. */
  function drawBackground(c: Ctx, W: number, H: number, scene: Scene) {
    const setting = getSetting(scene.map.settingId), style = styleOf(scene.styleId), pal = style.palette(setting);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    if (!style.sketch || style === Ink.style) { c.fillStyle = pal.outside; c.fillRect(0, 0, W, H); return; }
    const ox = ((Math.round(scene.originX) % 256) + 256) % 256, oy = ((Math.round(scene.originY) % 256) + 256) % 256;
    c.save(); c.translate(ox - 256, oy - 256); c.fillStyle = c.createPattern(paperTile(pal.paper), "repeat")!; c.fillRect(0, 0, W + 512, H + 512); c.restore();
  }

  /* ---- generated textures for the Painted style: a 256 px tile covers 4 cells and wraps seamlessly ---- */
  function vnoise(x: number, y: number, per: number, s: number) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = (a: number, b: number) => hash(((a % per) + per) % per, ((b % per) + per) % per, s); return (w(xi, yi) * (1 - u) + w(xi + 1, yi) * u) * (1 - v) + (w(xi, yi + 1) * (1 - u) + w(xi + 1, yi + 1) * u) * v; }
  function fbm(u: number, v: number, s: number, sx?: number, sy?: number) { let a = 0, amp = 0.5, f = 4; for (let k = 0; k < 4; k++) { a += vnoise(u * f * (sx || 1), v * f * (sy || 1), f * Math.max(sx || 1, sy || 1), s + k) * amp; amp *= 0.5; f *= 2; } return a / 0.9375; }
  const TEXNAME: Record<string, string> = Object.assign(Object.create(null), { stone: "stone", cobblestone: "cobble", dirt: "dirt", grass: "grass", wood_planks: "wood", water: "water", mud: "mud", rubble: "rubble", shallows: "shallows", swamp: "swamp",
    sand: "sand", snow: "snow", ice: "ice", marble: "marble", tile: "tile", carpet: "carpet", brick: "brick", gravel: "gravel", moss: "moss", basalt: "basalt", ash: "ash", farmland: "farmland", cave: "cave", leaves: "leaves", straw: "straw" }), paintTex: Record<string, HTMLCanvasElement> = {};
  // Simple painted floors: [base colour, noise strength, kind of marks]
  const PSPEC: Record<string, [string, number, string]> = { sand: ["#d6c08a", 0.22, "dots"], snow: ["#e6edf3", 0.12, "dots"], ice: ["#b5d9ea", 0.2, "cracks"], marble: ["#d6d2ca", 0.14, "veins"], tile: ["#b7a288", 0.2, "check"], carpet: ["#96383d", 0.26, "weave"],
    brick: ["#a06450", 0.26, "brick"], gravel: ["#a39d92", 0.3, "pebbles"], moss: ["#6c8c4e", 0.5, "blades"], basalt: ["#4d4a50", 0.4, "cracks"], ash: ["#8b8682", 0.3, "dots"], farmland: ["#86603c", 0.3, "furrow"],
    cave: ["#7b746c", 0.44, "pebbles"], leaves: ["#8a6a3a", 0.3, "leaf"], straw: ["#c9ab54", 0.3, "straw"] };
  function paintTexture(name: string) {
    if (paintTex[name]) return paintTex[name];
    const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S; const c = cv.getContext("2d", { willReadFrequently: true })!;
    let seed = name.length * 7 + 3; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const wrap = (fn: () => void) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.save(); c.translate(ox, oy); fn(); c.restore(); } };
    let amt = 0.3, sx = 1, sy = 1;
    if (name === "stone") {
      c.fillStyle = "#4b4e55"; c.fillRect(0, 0, S, S);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const k = mix("#8b9098", "#a3a59f", rnd()), halves = rnd() < 0.3, vert = rnd() < 0.5;
        const slab = (px: number, py: number, w: number, h: number) => { c.fillStyle = mix(k, "#000000", rnd() * 0.12); c.fillRect(px + 1.5, py + 1.5, w - 3, h - 3); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(px + 1.5, py + 1.5, w - 3, 1.5); c.fillStyle = "rgba(0,0,0,.16)"; c.fillRect(px + 1.5, py + h - 3, w - 3, 1.5); };
        if (!halves) slab(x * 64, y * 64, 64, 64); else if (vert) { slab(x * 64, y * 64, 32, 64); slab(x * 64 + 32, y * 64, 32, 64); } else { slab(x * 64, y * 64, 64, 32); slab(x * 64, y * 64 + 32, 64, 32); }
      }
      c.strokeStyle = "rgba(20,20,26,.4)"; c.lineWidth = 1;
      for (let i = 0; i < 7; i++) { let x = rnd() * S, y = rnd() * S; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 22; y += (rnd() - 0.5) * 22; c.lineTo(x, y); } c.stroke(); }
    } else if (name === "wood") {
      for (let i = 0; i < 16; i++) { c.fillStyle = mix("#a9773f", "#7f5529", rnd()); c.fillRect(0, i * 16, S, 16); c.fillStyle = "rgba(30,16,6,.55)"; c.fillRect(0, i * 16, S, 1.2); c.fillStyle = "rgba(255,225,170,.1)"; c.fillRect(0, i * 16 + 1.2, S, 1); for (let j = 0; j < 2; j++) { const x = rnd() * S; c.fillStyle = "rgba(30,16,6,.5)"; c.fillRect(x, i * 16, 1.2, 16); c.fillStyle = "rgba(20,12,6,.7)"; c.fillRect(x + 3, i * 16 + 4, 1.5, 1.5); c.fillRect(x + 3, i * 16 + 11, 1.5, 1.5); } }
      amt = 0.34; sx = 0.5; sy = 6;
    } else if (name === "cobble") {
      c.fillStyle = "#3f3b36"; c.fillRect(0, 0, S, S);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const px = x * 16 + 8 + (rnd() - 0.5) * 6, py = y * 16 + 8 + (rnd() - 0.5) * 6, rx = 6 + rnd() * 2.2, ry = 5.4 + rnd() * 2, a = rnd() * 3, k = mix("#8d877c", "#a9a294", rnd()); wrap(() => { const g = c.createRadialGradient(px - 2, py - 2, 1, px, py, rx + 1); g.addColorStop(0, mix(k, "#ffffff", 0.18)); g.addColorStop(1, mix(k, "#000000", 0.25)); c.fillStyle = g; c.beginPath(); c.ellipse(px, py, rx, ry, a, 0, TAU); c.fill(); }); }
      amt = 0.22;
    } else if (name === "dirt" || name === "rubble" || name === "mud") {
      c.fillStyle = name === "mud" ? "#57432f" : "#7d6146"; c.fillRect(0, 0, S, S);
      for (let i = 0; i < 90; i++) { const x = rnd() * S, y = rnd() * S, r = 0.8 + rnd() * 1.6; c.fillStyle = rnd() < 0.5 ? "rgba(40,26,14,.5)" : "rgba(190,165,130,.45)"; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
      if (name === "rubble") for (let i = 0; i < 80; i++) { const x = rnd() * S, y = rnd() * S, q = 3 + rnd() * 7, k = mix("#8b8d90", "#b3b1aa", rnd()); wrap(() => { c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.moveTo(x - q + 1.5, y + q * 0.7 + 1.5); c.lineTo(x + 1.5, y - q + 1.5); c.lineTo(x + q + 1.5, y + q * 0.5 + 1.5); c.fill(); c.fillStyle = k; c.beginPath(); c.moveTo(x - q, y + q * 0.7); c.lineTo(x, y - q); c.lineTo(x + q, y + q * 0.5); c.closePath(); c.fill(); }); }
      if (name === "mud") for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S, rx = 6 + rnd() * 14; wrap(() => { c.fillStyle = "rgba(25,16,8,.4)"; c.beginPath(); c.ellipse(x, y, rx, rx * 0.6, rnd() * 3, 0, TAU); c.fill(); c.fillStyle = "rgba(210,190,160,.16)"; c.beginPath(); c.ellipse(x - rx * 0.2, y - rx * 0.15, rx * 0.4, rx * 0.16, 0, 0, TAU); c.fill(); }); }
      amt = 0.42;
    } else if (name === "grass") {
      c.fillStyle = "#587f41"; c.fillRect(0, 0, S, S); c.lineWidth = 1; c.lineCap = "round";
      for (let i = 0; i < 900; i++) { const x = rnd() * S, y = rnd() * S, l = 2 + rnd() * 4; c.strokeStyle = rnd() < 0.5 ? "rgba(150,200,110,.5)" : "rgba(30,60,22,.5)"; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 2.5, y - l); c.stroke(); }
      amt = 0.5;
    } else if (name === "water" || name === "shallows" || name === "swamp") {
      const img = c.createImageData(S, S), d = img.data, q = { water: [22, 78, 118, 1], shallows: [74, 142, 168, 1.1], swamp: [44, 62, 40, 0.3] }[name];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = fbm(x / S, y / S, 5), m = fbm(x / S, y / S, 31), ca = Math.pow(1 - Math.min(1, Math.abs(n - 0.5) * 9), 3) * 0.55 * q[3], i = (y * S + x) * 4; d[i] = q[0] + m * 40 + ca * 150; d[i + 1] = q[1] + m * 60 + ca * 150; d[i + 2] = q[2] + m * 60 + ca * 120; d[i + 3] = 255; }
      c.putImageData(img, 0, 0); amt = 0;
    } else if (PSPEC[name]) {
      const [base, a, kind] = PSPEC[name], dk = mix(base, "#000000", 0.4), lt = mix(base, "#ffffff", 0.35);
      c.fillStyle = base; c.fillRect(0, 0, S, S); amt = a; c.lineCap = "round";
      if (kind === "dots") for (let i = 0; i < 160; i++) { c.fillStyle = rnd() < 0.5 ? rgba(dk, 0.35) : rgba(lt, 0.5); c.beginPath(); c.arc(rnd() * S, rnd() * S, 0.6 + rnd() * 1.3, 0, TAU); c.fill(); }
      else if (kind === "pebbles") for (let i = 0; i < 260; i++) { const x = rnd() * S, y = rnd() * S, r = 1.2 + rnd() * 2.6, k = mix(dk, lt, rnd()); wrap(() => { c.fillStyle = rgba("#000000", 0.25); c.beginPath(); c.ellipse(x + 0.8, y + 0.8, r, r * 0.8, 0, 0, TAU); c.fill(); c.fillStyle = k; c.beginPath(); c.ellipse(x, y, r, r * 0.8, rnd() * 3, 0, TAU); c.fill(); }); }
      else if (kind === "cracks") { c.lineWidth = 1; for (let i = 0; i < 16; i++) { let x = rnd() * S, y = rnd() * S; c.strokeStyle = i % 3 ? rgba(dk, 0.6) : rgba(lt, 0.7); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 34; y += (rnd() - 0.5) * 34; c.lineTo(x, y); } c.stroke(); } }
      else if (kind === "veins") { c.strokeStyle = rgba(dk, 0.5); c.lineWidth = 1.5; for (const v of [0, 128]) { c.beginPath(); c.moveTo(v + 0.5, 0); c.lineTo(v + 0.5, S); c.moveTo(0, v + 0.5); c.lineTo(S, v + 0.5); c.stroke(); } c.lineWidth = 1; for (let i = 0; i < 12; i++) { let x = rnd() * S, y = rnd() * S; c.strokeStyle = rgba(i % 2 ? "#8a8fa0" : "#ffffff", 0.55); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) { x += 10 + rnd() * 20; y += (rnd() - 0.5) * 26; c.lineTo(x, y); } c.stroke(); } }
      else if (kind === "check") { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = (x + y) % 2 ? mix(base, "#3a2a1c", 0.45) : mix(base, "#ffffff", 0.2 + rnd() * 0.1); c.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); } c.fillStyle = rgba("#000000", 0.35); for (let i = 0; i < 8; i++) { c.fillRect(i * 32, 0, 1, S); c.fillRect(0, i * 32, S, 1); } }
      else if (kind === "weave") { c.strokeStyle = rgba("#e6b53c", 0.35); c.lineWidth = 1.2; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const px = x * 32 + 16, py = y * 32 + 16; c.beginPath(); c.moveTo(px, py - 9); c.lineTo(px + 9, py); c.lineTo(px, py + 9); c.lineTo(px - 9, py); c.closePath(); c.stroke(); } c.fillStyle = rgba("#000000", 0.12); for (let y = 0; y < S; y += 3) c.fillRect(0, y, S, 1); }
      else if (kind === "brick") { c.fillStyle = mix(base, "#000000", 0.5); c.fillRect(0, 0, S, S); for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) { c.fillStyle = mix(base, rnd() < 0.5 ? "#000000" : "#ffffff", rnd() * 0.18); c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); } }
      else if (kind === "blades") { c.lineWidth = 1; for (let i = 0; i < 700; i++) { const x = rnd() * S, y = rnd() * S; c.strokeStyle = rnd() < 0.5 ? rgba(lt, 0.45) : rgba(dk, 0.45); c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 3, y - 2 - rnd() * 3); c.stroke(); } }
      else if (kind === "furrow") { for (let y = 0; y < S; y += 16) { c.fillStyle = rgba(dk, 0.55); c.fillRect(0, y, S, 5); c.fillStyle = rgba(lt, 0.25); c.fillRect(0, y + 8, S, 3); } for (let i = 0; i < 90; i++) { c.fillStyle = rgba(dk, 0.5); c.fillRect(rnd() * S, rnd() * S, 2, 1.5); } }
      else if (kind === "leaf") { const ks = ["#c9872e", "#a35a22", "#d9b24a", "#7a4a1e", "#b8442a"]; for (let i = 0; i < 520; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * 3, k = ks[(rnd() * 5) | 0]; wrap(() => { c.fillStyle = k; c.beginPath(); c.ellipse(x, y, 4.5, 2.2, a, 0, TAU); c.fill(); }); } }
      else if (kind === "straw") { c.lineWidth = 1.2; for (let i = 0; i < 800; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * 3.14, l = 4 + rnd() * 7; c.strokeStyle = rnd() < 0.5 ? rgba("#f2de8c", 0.7) : rgba("#8a6c24", 0.6); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); } }
    } else if (name === "rock") { c.fillStyle = "#17181d"; c.fillRect(0, 0, S, S); amt = 0.7; sy = 2; }
    else { c.fillStyle = "#aaa69c"; c.fillRect(0, 0, S, S); c.fillStyle = "rgba(0,0,0,.2)"; for (let i = 0; i < 16; i++) { c.fillRect(0, i * 16, S, 1); for (let j = 0; j < 8; j++) c.fillRect(((j * 32) + (i % 2) * 16) % S, i * 16, 1, 16); } amt = 0.26; }
    if (amt) { const img = c.getImageData(0, 0, S, S), d = img.data; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = 1 + (fbm(x / S, y / S, seed & 255, sx, sy) - 0.5) * amt * 2 + (hash(x, y, 9) - 0.5) * 0.06, i = (y * S + x) * 4; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } c.putImageData(img, 0, 0); }
    return (paintTex[name] = cv);
  }
  function paintPattern(c: Ctx, name: string) { const p = c.createPattern(paintTexture(name), "repeat")!; p.setTransform(new DOMMatrix([4 / 256, 0, 0, 4 / 256, 0, 0])); return p; }

  /* ---- the static level: everything except the background and the overlay ---- */
  function renderLevel(c: Ctx, scene: TileScene, clip: Clip) {
    const { map, level, pxPerCell: z, originX: ox, originY: oy } = scene, dpr = scene.dpr || 1;
    const sig = scene.styleId + "|" + z + "|" + dpr + "|" + map.settingId; // one pass of the kit icon cache; the last pass's looks stay safe when this one draws the same way
    kitPass++; kitKeep = sig === kitSig ? kitPass - 1 : kitPass; kitSig = sig;
    const setting = getSetting(map.settingId), style = styleOf(scene.styleId), pal = style.palette(setting), sk = !!style.sketch, pt = !!style.paint, WT = pt ? 0.2 : WALL_T;
    usePen(style, pal); DETAIL = z >= 18 * dpr; PRINT_LV = level;
    const sx = (x: number) => Math.round(ox + x * z), sy = (y: number) => Math.round(oy + y * z);
    const world = () => c.setTransform(z, 0, 0, z, ox, oy), device = () => c.setTransform(1, 0, 0, 1, 0, 0);
    const pad = clip.pad || 0; // cells drawn beyond the clip (a repaint): what a neighbouring cell draws or shares across the clip's edge, such as a grid line, must be drawn again
    const x0 = clamp(Math.floor((clip.x - ox) / z) - pad, 0, level.width), x1 = clamp(Math.ceil((clip.x + clip.w - ox) / z) + pad, 0, level.width);
    const y0 = clamp(Math.floor((clip.y - oy) / z) - pad, 0, level.height), y1 = clamp(Math.ceil((clip.y + clip.h - oy) / z) + pad, 0, level.height);
    const near = (ax0: number, ay0: number, ax1: number, ay1: number, pad: number) => ax1 + pad >= x0 && ax0 - pad <= x1 && ay1 + pad >= y0 && ay0 - pad <= y1;
    const cellAt = (x: number, y: number): Cell | null => (x >= 0 && y >= 0 && x < level.width && y < level.height ? level.cells[y][x] : null);
    const px1 = dpr / z;
    device(); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.setLineDash([]);
    // Print: the squares past the level's edge that the picture can use, left and right and top and bottom. With open edges a drop on the level's edge ticks outward: the editor and TV mode
    // name no band and have the room, a picture file (bleed false) is the level's own size and has none, and a page of a print says for itself.
    const bleed = PRINT && level.lighting.openEdges === true && (scene.bleed ?? scene.bandX === undefined) ? DROP_TICK : 0;
    const bandX = Math.max(scene.bandX || 0, bleed), bandY = Math.max(scene.bandY || 0, bleed);
    if (PRINT) {
      const bx = Math.round(bandX * z), by = Math.round(bandY * z);
      c.save(); c.beginPath(); c.rect(sx(0) - bx, sy(0) - by, sx(level.width) - sx(0) + 2 * bx, sy(level.height) - sy(0) + 2 * by); c.clip();
    }
    if (pt) { world(); c.fillStyle = paintPattern(c, "rock"); c.fillRect(0, 0, level.width, level.height); device(); }
    else if (!sk) { c.fillStyle = pal.empty; c.fillRect(sx(0), sy(0), sx(level.width) - sx(0), sy(level.height) - sy(0)); }

    // ghost of the level below, visible wherever this level has no floor
    const below = scene.below;
    if (below) {
      world();
      const tint = PRINT ? "rgba(60,80,100," : sk ? "rgba(60,80,120," : "rgba(130,175,255,";
      c.fillStyle = tint + (sk ? 0.1 : 0.09) + ")"; c.beginPath();
      for (let y = y0; y < Math.min(y1, below.height); y++) for (let x = x0; x < Math.min(x1, below.width); x++) if (below.cells[y][x] && !level.cells[y][x]) c.rect(x, y, 1, 1);
      c.fill();
      strokeEdges(c, below.edges.filter((e) => near(e.x, e.y, e.x + 1, e.y + 1, 1)), tint + "0.42)", Math.max(0.035, 1.2 * px1));
      const pd = DETAIL; DETAIL = false;
      for (const o of below.objects) if (isConnector(o) && !cellAt(o.x, o.y)) drawObject(c, o, 0.4);
      DETAIL = pd;
    }

    // 1. floor fills in device pixels (no seams)
    if (pt) { // one textured fill per terrain
      world(); const byT: Record<string, number[]> = Object.create(null);
      if (x0 > 0 || y0 > 0 || x1 < level.width || y1 < level.height) { // a repaint: fill the terrains in the order a whole-level draw does (their edges overlap by a hair, so the order shows)
        for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) { const cl = level.cells[y][x]; if (cl && !byT[cl.terrainId]) byT[cl.terrainId] = []; }
      }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const cl = level.cells[y][x]; if (cl) (byT[cl.terrainId] = byT[cl.terrainId] || []).push(x, y); }
      for (const t of Object.keys(byT)) { if (!byT[t].length) continue; c.beginPath(); for (let i = 0; i < byT[t].length; i += 2) c.rect(byT[t][i] - 0.004, byT[t][i + 1] - 0.004, 1.008, 1.008); c.fillStyle = TEXNAME[t] ? paintPattern(c, TEXNAME[t]) : terrainColor(t); c.fill(); }
    }
    device();
    for (let y = y0; y < (pt ? y0 : y1); y++) {
      const row = level.cells[y], py = sy(y), ph = sy(y + 1) - py;
      for (let x = x0; x < x1; x++) {
        const cell = row[x];
        if (!cell) continue;
        const px = sx(x), pw = sx(x + 1) - px;
        if (IW) { c.fillStyle = Ink.floor(cell.terrainId); c.fillRect(px, py, pw, ph); }
        else if (PRINT) { c.fillStyle = printFloor[cell.terrainId] || "#f4f4f4"; c.fillRect(px, py, pw, ph); }
        else if (sk) { c.fillStyle = "rgba(255,251,238,.5)"; c.fillRect(px, py, pw, ph); c.fillStyle = rgba(col(terrainColor(cell.terrainId)), WASH[cell.terrainId] == null ? 0.5 : WASH[cell.terrainId]); c.fillRect(px, py, pw, ph); } else { c.fillStyle = terrainColor(cell.terrainId); c.fillRect(px, py, pw, ph); }
      }
    }
    world();
    // 2. soft terrains bleed over their neighbours
    if (z >= 8 * dpr && !pt && !PRINT && !IW) {
      const grads: Record<string, CanvasGradient> = {};
      const bleed = (x: number, y: number, side: EdgeSide, flip: boolean, b: Cell, hx: number, hy: number) => {
        const hex = col(terrainColor(b.terrainId)), a = sk ? 0.4 : 0.85;
        const g = grads[hex] || (grads[hex] = (() => { const gr = c.createLinearGradient(0, 0, 0, 0.3); gr.addColorStop(0, rgba(hex, a)); gr.addColorStop(1, rgba(hex, 0)); return gr; })());
        sideFrame(c, x, y, side, flip, () => {
          c.beginPath(); c.rect(0, 0, 1, 0.5); c.clip();
          c.fillStyle = g; c.fillRect(0, 0, 1, 0.3);
          c.fillStyle = rgba(hex, a);
          for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0.12 + hash(hx, hy, i + 70) * 0.76, 0, 0.07 + hash(hx, hy, i + 80) * 0.1, 0, TAU); c.fill(); }
        });
      };
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const a = level.cells[y][x];
        if (!a) continue;
        const ra = (TERRAIN_BY_ID[a.terrainId] || {}).blend || 0;
        const test = (nx: number, ny: number, ex: number, ey: number, side: EdgeSide, flip: boolean, k: number) => {
          const b = cellAt(nx, ny), rb = b ? (TERRAIN_BY_ID[b.terrainId] || {}).blend || 0 : 0;
          if (b && rb > ra && b.terrainId !== a.terrainId && !getEdge(level, ex, ey, side)) bleed(ex, ey, side, flip, b, x * 4 + k, y);
        };
        test(x, y - 1, x, y, "n", false, 0); test(x, y + 1, x, y + 1, "n", true, 1); test(x - 1, y, x, y, "w", true, 2); test(x + 1, y, x + 1, y, "w", false, 3);
      }
    }
    // 3. terrain marks and cell flags
    const flags = (x: number, y: number, cell: Cell) => {
      if (!cell.passable) { c.lineWidth = 0.04; c.strokeStyle = sk ? rgba(pal.ink, 0.6) : "rgba(0,0,0,.5)"; c.beginPath(); c.moveTo(x + 0.15, y + 0.85); c.lineTo(x + 0.85, y + 0.15); c.moveTo(x + 0.15, y + 0.15); c.lineTo(x + 0.85, y + 0.85); c.stroke(); }
      else if (cell.difficult) { c.fillStyle = sk ? rgba(pal.ink, 0.6) : "rgba(15,16,20,.6)"; c.beginPath(); c.moveTo(x + 0.74, y + 0.24); c.lineTo(x + 0.92, y + 0.24); c.lineTo(x + 0.83, y + 0.08); c.closePath(); c.fill(); }
      if (cell.note) { c.lineWidth = 0.025; c.beginPath(); c.arc(x + 0.14, y + 0.14, 0.07, 0, TAU); c.fillStyle = PRINT ? "#ffffff" : "#ffd166"; c.fill(); c.strokeStyle = pal.ink; c.stroke(); }
    };
    if (z >= (PRINT ? 8 : 14) * dpr) {
      c.lineCap = "round";
      const k = sk ? rgba(pal.ink, 0.35) : "rgba(0,0,0,.2)", k2 = sk ? rgba(pal.ink, 0.3) : "rgba(255,255,255,.2)", kt = sk ? rgba(pal.ink, 0.4) : "rgba(20,60,20,.4)";
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const cell = level.cells[y][x];
        if (!cell) continue;
        const t = TERRAIN_BY_ID[cell.terrainId];
        c.lineWidth = 0.03;
        if (PRINT && t) printMark(c, x, y, t);
        else if (!pt && t && (!IW || !Ink.marks(c, level, x, y, t)) && PATTERNS[t.pattern]) PATTERNS[t.pattern](c, x, y, t.pattern === "tuft" ? kt : k, k2);
        if (!IW) flags(x, y, cell);
      }
      c.lineCap = "butt";
    }
    if (IW) {
      Ink.borders(c, level, x0, y0, x1, y1, z / dpr);
      // The note dot and the difficult ground triangle stand in a corner, so they go on top of a rounded bank.
      if (z >= 14 * dpr) {
        c.lineCap = "round";
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const cell = level.cells[y][x]; if (cell) flags(x, y, cell); }
        c.lineCap = "butt";
      }
    }
    // Walls and doors that meet at a corner overlap there, so the order they are drawn in shows. It is the order a saved map holds them in, whatever order edits left the list in: an Undo
    // puts an edge back at the end (issue 182).
    const edgesNear = level.edges.filter((e) => near(e.x, e.y, e.x + 1, e.y + 1, 1)).sort((a, b) => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : 1));
    // 4. tactical depth: darker floor along wall bases and at drops into empty space
    if (!sk && !PRINT) {
      const g = c.createLinearGradient(0, 0, 0, 0.3); g.addColorStop(0, "rgba(0,0,0," + (pt ? 0.5 : 0.3) + ")"); g.addColorStop(1, "rgba(0,0,0,0)");
      const strip = (x: number, y: number, side: EdgeSide, flip: boolean) => sideFrame(c, x, y, side, flip, () => { c.fillStyle = g; c.fillRect(0, 0, 1, 0.3); });
      for (const e of edgesNear) {
        if ((e.type === "door" && e.state === "open") || (isLow(e) && cellAt(e.x, e.y) && (e.side === "n" ? cellAt(e.x, e.y - 1) : cellAt(e.x - 1, e.y)))) continue; // a fence is no wall base, but it can stand at a drop
        if (e.side === "n") { if (cellAt(e.x, e.y)) strip(e.x, e.y, "n", false); if (cellAt(e.x, e.y - 1)) strip(e.x, e.y, "n", true); } else { if (cellAt(e.x - 1, e.y)) strip(e.x, e.y, "w", false); if (cellAt(e.x, e.y)) strip(e.x, e.y, "w", true); }
      }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (!level.cells[y][x]) continue;
        if (!cellAt(x, y - 1) && !getEdge(level, x, y, "n")) strip(x, y, "n", false);
        if (!cellAt(x, y + 1) && !getEdge(level, x, y + 1, "n")) strip(x, y + 1, "n", true);
        if (!cellAt(x - 1, y) && !getEdge(level, x, y, "w")) strip(x, y, "w", true);
        if (!cellAt(x + 1, y) && !getEdge(level, x + 1, y, "w")) strip(x + 1, y, "w", false);
      }
    }
    // 5. grid
    if (scene.showGrid !== false && z >= 5) {
      if (sk || PRINT) { // floor-only grid
        c.lineWidth = IW ? Math.max(0.016, 1.2 * px1) : Math.max(0.012, px1); c.strokeStyle = pal.grid; c.setLineDash(PRINT || IW ? [] : [0.08, 0.1]); c.beginPath();
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (!level.cells[y][x]) continue; if (cellAt(x + 1, y)) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + 1); } if (cellAt(x, y + 1)) { c.moveTo(x, y + 1); c.lineTo(x + 1, y + 1); } }
        c.stroke(); c.setLineDash([]);
      } else {
        device();
        const lw = Math.max(1, Math.round(dpr)), half = (lw % 2) / 2;
        c.lineWidth = lw; c.strokeStyle = pal.gridEmpty!; c.beginPath();
        for (let x = x0; x <= x1; x++) { c.moveTo(sx(x) + half, sy(y0)); c.lineTo(sx(x) + half, sy(y1)); }
        for (let y = y0; y <= y1; y++) { c.moveTo(sx(x0), sy(y) + half); c.lineTo(sx(x1), sy(y) + half); }
        c.stroke();
        c.strokeStyle = pal.grid; c.beginPath();
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          if (!level.cells[y][x]) continue;
          const px = sx(x) + half, py = sy(y) + half, qx = sx(x + 1) + half, qy = sy(y + 1) + half;
          c.moveTo(px, py); c.lineTo(qx, py); c.lineTo(qx, qy);
          if (x === 0 || !level.cells[y][x - 1]) { c.moveTo(px, py); c.lineTo(px, qy); }
          if (y === level.height - 1 || !level.cells[y + 1][x]) { c.moveTo(px, qy); c.lineTo(qx, qy); }
        }
        c.stroke();
        world();
      }
    }
    // 6. parchment: cross-hatching in the empty cells that touch floor, but not where the floor ends in a drop
    if (sk && !IW && z >= 7 * dpr) {
      const cellsH = [];
      for (let y = y0 - 1; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
        if (cellAt(x, y) || skySquare(level, x, y)) continue;
        let touch = false;
        for (let dy = -1; dy <= 1 && !touch; dy++) for (let dx = -1; dx <= 1; dx++) if (cellAt(x + dx, y + dy)) { touch = true; break; }
        if (touch) cellsH.push(x, y);
      }
      if (cellsH.length) {
        c.save(); c.beginPath(); for (let i = 0; i < cellsH.length; i += 2) c.rect(cellsH[i], cellsH[i + 1], 1, 1); c.clip();
        c.beginPath();
        for (let i = 0; i < cellsH.length; i += 2) {
          const x = cellsH[i], y = cellsH[i + 1];
          for (let gI = 0; gI < 3; gI++) {
            const a = Math.floor(hash(x, y, gI + 11) * 7) / 7 * Math.PI + 0.25, cx = x + 0.15 + hash(x, y, gI + 21) * 0.7, cy = y + 0.15 + hash(x, y, gI + 31) * 0.7;
            const dx = Math.cos(a), dy = Math.sin(a), n = 4 + Math.floor(hash(x, y, gI + 41) * 3), len = 0.2 + hash(x, y, gI + 51) * 0.16;
            for (let j = 0; j < n; j++) {
              const o = (j - (n - 1) / 2) * 0.1, w1 = (hash(x * 7 + j, y, gI + 61) - 0.5) * 0.1, w2 = (hash(x * 7 + j, y, gI + 71) - 0.5) * 0.05, pxx = cx - dy * o, pyy = cy + dx * o;
              c.moveTo(pxx - dx * (len + w1) - dy * w2, pyy - dy * (len + w1) + dx * w2); c.lineTo(pxx + dx * (len - w1) + dy * w2, pyy + dy * (len - w1) - dx * w2);
            }
          }
        }
        c.strokeStyle = rgba(pal.ink, 0.72); c.lineWidth = Math.max(0.028, px1); c.lineCap = "round"; c.stroke(); c.lineCap = "butt"; c.restore();
      }
    }
    // 7. wall shadows on the floor (tactical)
    if (IW) Ink.shadows(c, edgesNear.filter((e) => e.type === "wall" || e.type === "secret"), z / dpr);
    else if (pt) { // soft, blurred wall shadows
      c.save(); c.shadowColor = "rgba(0,0,0,.7)"; c.shadowBlur = z * 0.34; c.shadowOffsetX = z * 0.09; c.shadowOffsetY = z * 0.12; c.fillStyle = "#111"; c.beginPath();
      for (const e of edgesNear) { if (e.type === "door" && e.state === "open") continue; const t = isLow(e) ? fenceWide(e) : WT; if (e.side === "n") c.rect(e.x - t / 2, e.y - t / 2, 1 + t, t); else c.rect(e.x - t / 2, e.y - t / 2, t, 1 + t); }
      c.fill(); c.restore();
    } else if (!sk && !PRINT) {
      // Each rectangle edge snaps to a whole device pixel, so no edge is part-covered: part-covered edges came out one level
      // different from one draw to the next in the PNG export check.
      const nx = (x: number) => (Math.round(ox + x * z) - ox) / z, ny = (y: number) => (Math.round(oy + y * z) - oy) / z;
      const box = (l: number, t: number, w: number, h: number) => c.rect(nx(l), ny(t), nx(l + w) - nx(l), ny(t + h) - ny(t));
      featherFill(c, 0.06, 0.07, (g) => {
        for (const e of edgesNear) {
          if (e.type === "door" && e.state === "open") continue;
          const wd = isLow(e) ? fenceWide(e) : WALL_T, l = e.x - wd / 2 + 0.07 - g, t = e.y - wd / 2 + 0.08 - g;
          if (e.side === "n") box(l, t, 1 + wd + g * 2, wd + g * 2); else box(l, t, wd + g * 2, 1 + wd + g * 2);
        }
      });
    }
    // 8. objects on the floor, then light, then standing objects with their shadows
    const ov = scene.overlay || {}, byLayer: MapObject[][] = [[], [], []];
    for (const o of level.objects) { const [ew, eh] = effSize(o); if (near(o.x, o.y, o.x + ew, o.y + eh, 1)) byLayer[objectLayer(o)].push(o); }
    for (const o of byLayer[0]) drawObject(c, o, 1);
    // With open edges a light's rays cross the empty squares (castRay), but there is no floor there to light, so both light passes below are cut to the floor.
    // Only the floor squares within the light's reach go into the cut: a large map with many lights would be slow to draw with all of them in each.
    const floorOnly = level.lighting.openEdges === true ? (g: Ctx, lx: number, ly: number, r: number) => {
      g.beginPath();
      for (let y = Math.max(y0, Math.floor(ly - r)); y < Math.min(y1, Math.ceil(ly + r)); y++) for (let x = Math.max(x0, Math.floor(lx - r)); x < Math.min(x1, Math.ceil(lx + r)); x++) if (level.cells[y][x]) g.rect(x, y, 1, 1);
      g.clip();
    } : null;
    if (!PRINT && scene.showLight !== false) {
      const amb = level.lighting.ambient != null ? level.lighting.ambient : setting.lighting.ambient, dark = sk || pt ? 0 : clamp((0.75 - amb) * 0.45, 0, 0.22);
      if (dark > 0.01) { c.fillStyle = "rgba(4,6,14," + dark + ")"; c.beginPath(); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (level.cells[y][x]) c.rect(x, y, 1, 1); c.fill(); }
      for (const o of level.objects) {
        const li = (CATALOG_BY_ID[o.typeId] || {}).light;
        if (!li) continue;
        const [lx, ly] = lightCentre(o);
        if (!near(lx - li.radius, ly - li.radius, lx + li.radius, ly + li.radius, 0)) continue;
        const pts = lightPolygon(level, lx, ly, li.radius);
        if (!pts) continue;
        c.save(); floorOnly?.(c, lx, ly, li.radius); c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.clip();
        const g = c.createRadialGradient(lx, ly, 0, lx, ly, li.radius), k = IW ? 0.48 : sk ? 0.3 : pt ? 0.2 : 0.34, light = IW ? "#daa44c" : li.color;
        g.addColorStop(0, rgba(light, k)); g.addColorStop(0.5, rgba(light, k * 0.42)); g.addColorStop(1, rgba(light, 0));
        if (IW) c.globalCompositeOperation = "multiply";
        else if (!sk) c.globalCompositeOperation = "lighter";
        c.fillStyle = g; c.fillRect(lx - li.radius, ly - li.radius, li.radius * 2, li.radius * 2); c.restore();
      }
    }
    if (pt) { for (const o of byLayer[1]) { if (shadowOf(o) == null) continue; const [ew, eh] = effSize(o); c.save(); c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = z * 0.2; c.shadowOffsetX = z * 0.06; c.shadowOffsetY = z * 0.09; c.fillStyle = "rgba(0,0,0,.4)"; roundPath(c, o.x + 0.16, o.y + 0.16, ew - 0.32, eh - 0.32, 0.1); c.fill(); c.restore(); } }
    else if (!sk && !PRINT) for (const o of byLayer[1]) drawShadow(c, o);
    for (const o of byLayer[1]) drawObject(c, o, 1);
    // 9. the drops of a level with open edges, so that the post of a fence covers the end of one, then fences, so that a wall covers the end of one that runs into it, then walls and doors
    const open = level.lighting.openEdges === true;
    if (open && PRINT) { device(); c.fillStyle = "#000000"; printDrops(c, level, dropsIn(level, x0, y0, x1, y1), z, ox, oy, bandX, bandY); world(); }
    else if (open && sk) hachureDrops(c, level, dropsIn(level, x0, y0, x1, y1), pal.ink, px1, z >= 7 * dpr);
    drawFences(c, edgesNear.filter(isLow), level);
    if (PRINT) {
      // Snap both edges of the ink to device pixels, including where two walls meet. A wall is never less than one pixel thick.
      device(); c.fillStyle = "#000000";
      const wall = (x: number, y: number, west: boolean) => {
        const side = west ? "w" : "n", hw = printThick(level, x, y, side) / 2;
        const a = printReach(level, side, x, y, false, hw * 2), b = printReach(level, side, west ? x : x + 1, west ? y + 1 : y, true, hw * 2);
        if (west) { const l = sx(x - hw), t = sy(y - a); c.fillRect(l, t, Math.max(1, sx(x + hw) - l), sy(y + 1 + b) - t); }
        else { const l = sx(x - a), t = sy(y - hw); c.fillRect(l, t, sx(x + 1 + b) - l, Math.max(1, sy(y + hw) - t)); }
      };
      for (const e of edgesNear) if (e.type === "wall") wall(e.x, e.y, e.side === "w");
      if (!open) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (!cellAt(x, y)) continue;
        if (!cellAt(x, y - 1) && !getEdge(level, x, y, "n")) wall(x, y, false);
        if (!cellAt(x, y + 1) && !getEdge(level, x, y + 1, "n")) wall(x, y + 1, false);
        if (!cellAt(x - 1, y) && !getEdge(level, x, y, "w")) wall(x, y, true);
        if (!cellAt(x + 1, y) && !getEdge(level, x + 1, y, "w")) wall(x + 1, y, true);
      }
      world();
    } else if (sk) {
      const segs = edgesNear.filter(isWalled), thinSegs: EdgeAt[] = [];
      if (!open) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (!level.cells[y][x]) continue;
        if (!cellAt(x, y - 1) && !getEdge(level, x, y, "n")) thinSegs.push({ x, y, side: "n" });
        if (!cellAt(x, y + 1) && !getEdge(level, x, y + 1, "n")) thinSegs.push({ x, y: y + 1, side: "n" });
        if (!cellAt(x - 1, y) && !getEdge(level, x, y, "w")) thinSegs.push({ x, y, side: "w" });
        if (!cellAt(x + 1, y) && !getEdge(level, x + 1, y, "w")) thinSegs.push({ x: x + 1, y, side: "w" });
      }
      if (IW) {
        Ink.walls(c, thinSegs, Math.max(0.135, px1));
        Ink.walls(c, segs.filter((e) => e.type === "wall"), Math.max(0.16, px1));
      } else {
        c.strokeStyle = pal.ink;
        inkWalls(c, thinSegs, Math.max(0.045, 1.2 * px1), 5);
        inkWalls(c, segs, Math.max(0.11, 2 * px1), 1);
        c.globalAlpha = 0.45; inkWalls(c, segs, Math.max(0.04, px1), 9); c.globalAlpha = 1;
      }
    } else if (pt) { // textured wall tops with a dark outline and a lit top-left lip
      const ws = edgesNear.filter((e) => e.type === "wall" || e.type === "secret"), rects = (T: number, dx: number, dy: number) => { c.beginPath(); for (const e of ws) { if (e.side === "n") c.rect(e.x - T / 2 + dx, e.y - T / 2 + dy, 1 + T, T); else c.rect(e.x - T / 2 + dx, e.y - T / 2 + dy, T, 1 + T); } };
      c.strokeStyle = "rgba(15,12,10,.9)"; c.lineWidth = 0.035; rects(WT, 0, 0); c.stroke(); c.fillStyle = paintPattern(c, "walltop"); rects(WT - 0.035, 0, 0); c.fill();
      c.save(); rects(WT, 0, 0); c.clip(); c.fillStyle = "rgba(0,0,0,.22)"; rects(WT, 0, 0); c.fill(); c.fillStyle = paintPattern(c, "walltop"); rects(WT, -0.035, -0.04); c.fill(); c.restore();
    } else {
      const hpx = 1.5 * px1, hw = WALL_T + hpx * 2, hl = 1 + WALL_T + hpx * 2, ho = WALL_T / 2 + hpx;
      c.fillStyle = pal.wallHalo!; c.beginPath();
      for (const e of edgesNear) { if (!isWalled(e)) continue; if (e.side === "n") c.rect(e.x - ho, e.y - ho, hl, hw); else c.rect(e.x - ho, e.y - ho, hw, hl); }
      c.fill();
      for (const e of edgesNear) if (e.type === "wall") drawEdge(c, e, pal);
    }
    for (const e of edgesNear) if (e.type !== "wall" && !isLow(e)) drawEdge(c, e, pal);
    if (pt && scene.showLight !== false) { // darkness over everything but the markers; each light cuts a hole as far as walls let it
      const amb = level.lighting.ambient != null ? level.lighting.ambient : setting.lighting.ambient, pdark = clamp((0.8 - amb) * 1.25, 0, 0.62); // kept short of black so the DM can still read unlit rooms
      if (pdark > 0.05) {
        const m = document.createElement("canvas"); m.width = Math.max(1, Math.ceil(clip.w)); m.height = Math.max(1, Math.ceil(clip.h));
        const mc = m.getContext("2d")!; mc.setTransform(z, 0, 0, z, ox - clip.x, oy - clip.y);
        mc.fillStyle = "rgba(5,7,18," + pdark + ")"; mc.fillRect(0, 0, level.width, level.height); mc.globalCompositeOperation = "destination-out";
        for (const o of level.objects) {
          const li = (CATALOG_BY_ID[o.typeId] || {}).light; if (!li) continue;
          const [lx, ly] = lightCentre(o); if (!near(lx - li.radius, ly - li.radius, lx + li.radius, ly + li.radius, 0)) continue;
          const pts = lightPolygon(level, lx, ly, li.radius); if (!pts) continue;
          mc.save(); floorOnly?.(mc, lx, ly, li.radius); mc.beginPath(); mc.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) mc.lineTo(pts[i], pts[i + 1]); mc.closePath(); mc.clip();
          const g = mc.createRadialGradient(lx, ly, 0, lx, ly, li.radius); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.55, "rgba(0,0,0,.72)"); g.addColorStop(1, "rgba(0,0,0,0)");
          mc.fillStyle = g; mc.fillRect(lx - li.radius, ly - li.radius, li.radius * 2, li.radius * 2); mc.restore();
        }
        device(); c.drawImage(m, Math.floor(clip.x), Math.floor(clip.y)); world();
      }
    }
    for (const o of byLayer[2]) drawObject(c, o, 1);
    void ov;
    // 10. level frame
    if (IW) Ink.frame(c, level.width, level.height, z, z / dpr);
    else if (sk) { c.strokeStyle = pal.ink; SEED = 99; const f = (m: number, wd: number) => { c.lineWidth = Math.max(wd, px1); pathPts(c, [-m, -m, level.width + m, -m, level.width + m, level.height + m, -m, level.height + m], true, 3); c.stroke(); }; f(0.18, 0.05); f(0.3, 0.02); }
    else if (PRINT) c.restore();
    else { device(); c.lineWidth = Math.max(1, Math.round(dpr)); c.strokeStyle = pal.border!; c.strokeRect(sx(0) - 0.5, sy(0) - 0.5, sx(level.width) - sx(0) + 1, sy(level.height) - sy(0) + 1); }
    device();
  }

  /* ---- overlay: selection, hover, previews, handles, labels. Redrawn every frame. ---- */
  /** The Measure tool's label, such as "35 ft · 7 squares" (a radius starts with "Radius "). */
  function measureLabel(map: RenderMap, m: { x0: number; y0: number; x1: number; y1: number; radius?: boolean }) {
    const sq = measureSquares(m.x0, m.y0, m.x1, m.y1), ft = measureFeet(sq, map.gridFeetPerCell);
    return (m.radius ? "Radius " : "") + ft + " ft · " + sq + (sq === 1 ? " square" : " squares");
  }
  let labelLooks = 0; // how many boxes the last drawing's label placing weighed a label against (tests/label-placing.test.ts)
  // Above this many labels the pieces are grouped and sorted first. With fewer, that work costs more than it saves.
  const GROUP_ABOVE = 40;
  function drawOverlay(c: Ctx, W: number, H: number, scene: TileScene) {
    const { map, level, pxPerCell: z, originX: ox, originY: oy } = scene, dpr = scene.dpr || 1, ov = scene.overlay || {};
    const setting = getSetting(map.settingId), style = styleOf(scene.styleId), pal = style.palette(setting), sk = !!style.sketch;
    usePen(style, pal); DETAIL = z >= 18 * dpr; PRINT_LV = level;
    const eraseInk = PRINT || IW ? "#a03720" : ERASE;
    const sig = PRINT ? "#005b70" : sk ? "#0a7f96" : SIGNAL, px1 = dpr / z;
    c.setTransform(z, 0, 0, z, ox, oy); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.setLineDash([]);
    if (ov.rect) {
      const r = ov.rect, k = r.erase ? eraseInk : sig;
      c.globalAlpha = 0.18; c.fillStyle = k; c.fillRect(r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1); c.globalAlpha = 1;
      c.lineWidth = 2 * px1; c.strokeStyle = k; c.strokeRect(r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1);
    }
    if (ov.marquee) {
      const m = ov.marquee; c.globalAlpha = 0.12; c.fillStyle = sig; c.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0); c.globalAlpha = 1;
      c.lineWidth = px1; c.setLineDash([4 * px1, 3 * px1]); c.strokeStyle = sig; c.strokeRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0); c.setLineDash([]);
    }
    if (ov.squares) { c.globalAlpha = 0.16; c.fillStyle = ov.squares.erase ? eraseInk : sig; for (const q of ov.squares.cells) c.fillRect(q.x, q.y, 1, 1); c.globalAlpha = 1; }
    if (ov.brush) { const b = ov.brush; c.lineWidth = 2 * px1; c.strokeStyle = b.erase ? eraseInk : sig; c.strokeRect(b.x, b.y, b.n, b.n); }
    if (ov.edgeGhosts) { c.globalAlpha = 0.85; drawFences(c, ov.edgeGhosts.filter(isLow)); for (const e of ov.edgeGhosts) if (!isLow(e)) drawEdge(c, e, pal); if (sk && !IW) { c.strokeStyle = pal.ink; inkWalls(c, ov.edgeGhosts.filter((e) => !isLow(e)), 0.11, 1); } c.globalAlpha = 1; }
    if (ov.edges && ov.edges.length) strokeEdges(c, ov.edges, ov.erase ? eraseInk : sig, ov.edgeGhosts ? Math.max(0.03, 1.5 * px1) : Math.max(0.1, 4 * px1));
    if (ov.eraseObject) { const o = findObject(level, ov.eraseObject); if (o) { const [ew, eh] = effSize(o); c.globalAlpha = 0.3; c.fillStyle = eraseInk; c.fillRect(o.x, o.y, ew, eh); c.globalAlpha = 1; } }
    if (ov.eraseTargets) { // the Erase tool: what will go is tinted red; the dragged rectangle is only outlined, because in some modes most of it stays
      const t = ov.eraseTargets;
      if (t.rect) { const r = t.rect; c.lineWidth = 1.5 * px1; c.setLineDash([5 * px1, 4 * px1]); c.strokeStyle = eraseInk; c.strokeRect(r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1); c.setLineDash([]); }
      c.globalAlpha = 0.3; c.fillStyle = eraseInk;
      for (const q of t.cells) c.fillRect(q.x, q.y, 1, 1);
      for (const id of t.objects) { const o = findObject(level, id); if (o) { const [ew, eh] = effSize(o); c.fillRect(o.x, o.y, ew, eh); } }
      c.globalAlpha = 1; c.lineWidth = 2 * px1; c.strokeStyle = eraseInk;
      for (const id of t.objects) { const o = findObject(level, id); if (o) { const [ew, eh] = effSize(o); c.strokeRect(o.x + px1, o.y + px1, ew - 2 * px1, eh - 2 * px1); } }
      if (t.edges.length) strokeEdges(c, t.edges, eraseInk, Math.max(0.1, 4 * px1));
    }
    if (ov.prefab) { // a prebuilt about to be stamped
      const q = ov.prefab, m = q.margin;
      c.globalAlpha = 0.8; c.drawImage(q.img, q.x - m, q.y - m, q.w + m * 2, q.h + m * 2); c.globalAlpha = 1;
      c.lineWidth = 1.5 * px1; c.setLineDash([5 * px1, 4 * px1]); c.strokeStyle = sig; c.strokeRect(q.x, q.y, q.w, q.h); c.setLineDash([]);
    }
    if (ov.ghost) {
      const g = ov.ghost, [ew, eh] = effSize(g);
      drawObject(c, g, 0.75);
      c.lineWidth = 1.5 * px1; c.setLineDash([5 * px1, 4 * px1]); c.strokeStyle = sig; c.strokeRect(g.x, g.y, ew, eh); c.setLineDash([]);
    }
    if (ov.anchor) { c.lineWidth = 1.5 * px1; c.beginPath(); c.arc(ov.anchor.x + 0.5, ov.anchor.y + 0.5, 0.12, 0, TAU); c.strokeStyle = rgba(sig, 0.75); c.stroke(); }
    const hv = ov.hoverTarget;
    if (hv) {
      c.strokeStyle = rgba(sig, 0.7); c.lineWidth = 1.5 * px1;
      if (hv.kind === "object") { const o = findObject(level, hv.id); if (o) { const [ew, eh] = effSize(o); c.strokeRect(o.x, o.y, ew, eh); } } else if (hv.kind === "edge") strokeEdges(c, [hv], rgba(sig, 0.6), Math.max(0.1, 4 * px1));
    }
    const sel = ov.selection;
    if (sel) {
      c.strokeStyle = sig; c.lineWidth = 2 * px1;
      if (sel.kind === "object") {
        for (const id of sel.ids) { const o = findObject(level, id); if (!o) continue; const [ew, eh] = effSize(o), m = 3 * px1; c.setLineDash([6 * px1, 4 * px1]); c.strokeRect(o.x - m, o.y - m, ew + m * 2, eh + m * 2); c.setLineDash([]); }
      } else if (sel.kind === "edge") strokeEdges(c, [sel], sig, Math.max(0.12, 5 * px1));
      else if (sel.kind === "cell") c.strokeRect(sel.x + px1, sel.y + px1, 1 - 2 * px1, 1 - 2 * px1);
      else { // an area: a light tint, and a dashed line with an edge of the paper's or the night's colour, so it reads on any floor
        const w = sel.x1 - sel.x0 + 1, h = sel.y1 - sel.y0 + 1;
        c.globalAlpha = 0.14; c.fillStyle = sig; c.fillRect(sel.x0, sel.y0, w, h); c.globalAlpha = 1;
        c.lineWidth = 5 * px1; c.strokeStyle = sk || PRINT ? rgba(pal.paper, 0.75) : "rgba(10,13,16,.6)"; c.strokeRect(sel.x0, sel.y0, w, h);
        c.lineWidth = 2.5 * px1; c.setLineDash([9 * px1, 5 * px1]); c.strokeStyle = sig; c.strokeRect(sel.x0, sel.y0, w, h); c.setLineDash([]);
      }
    }
    if (ov.measure) { // the Measure tool: a dashed line from cell centre to cell centre, and for a radius the squares it covers
      const m = ov.measure, ex = m.x1 + 0.5, ey = m.y1 + 0.5;
      if (m.radius) {
        const r = measureSquares(m.x0, m.y0, m.x1, m.y1), cells = radiusCells(m.x0, m.y0, r, level.width, level.height);
        c.globalAlpha = 0.16; c.fillStyle = sig; for (const q of cells) c.fillRect(q.x, q.y, 1, 1);
        c.globalAlpha = 0.55; c.lineWidth = px1; c.strokeStyle = sig; for (const q of cells) c.strokeRect(q.x, q.y, 1, 1);
        c.globalAlpha = 1; c.lineWidth = 2 * px1; c.strokeRect(Math.max(0, m.x0 - r), Math.max(0, m.y0 - r), Math.min(level.width, m.x0 + r + 1) - Math.max(0, m.x0 - r), Math.min(level.height, m.y0 + r + 1) - Math.max(0, m.y0 - r));
      }
      c.lineWidth = 2.5 * px1; c.lineCap = "round"; c.strokeStyle = "rgba(10,13,16,.45)"; c.setLineDash([]); c.beginPath(); c.moveTo(m.x0 + 0.5, m.y0 + 0.5); c.lineTo(ex, ey); c.stroke(); // a dark edge keeps the line readable on any floor
      c.lineWidth = 2 * px1; c.strokeStyle = sig; c.setLineDash([7 * px1, 5 * px1]); c.beginPath(); c.moveTo(m.x0 + 0.5, m.y0 + 0.5); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]); c.lineCap = "butt";
      for (const [dx, dy] of [[m.x0 + 0.5, m.y0 + 0.5], [ex, ey]]) { c.beginPath(); c.arc(dx, dy, 4.5 * px1, 0, TAU); c.fillStyle = sig; c.fill(); c.lineWidth = px1; c.strokeStyle = "rgba(10,13,16,.7)"; c.stroke(); }
    }
    if (ov.linkLine) { const l = ov.linkLine; c.lineWidth = 2 * px1; c.setLineDash([3 * px1, 3 * px1]); c.strokeStyle = "#b58cff"; c.beginPath(); c.arc(l.x, l.y, 0.6, 0, TAU); c.stroke(); c.setLineDash([]); }

    c.setTransform(1, 0, 0, 1, 0, 0);
    if (ov.handles) { // resize and rotate grips for a single selected object, in device pixels
      const hd = ov.handles, s = 4.5 * dpr;
      c.lineWidth = 1.5 * dpr; c.strokeStyle = sig; c.beginPath(); c.moveTo(hd.stem.x, hd.stem.y); c.lineTo(hd.rotate.x, hd.rotate.y); c.stroke();
      c.fillStyle = "#0f1518"; c.beginPath(); c.arc(hd.rotate.x, hd.rotate.y, s * 1.15, 0, TAU); c.fill(); c.stroke();
      c.fillRect(hd.resize.x - s, hd.resize.y - s, s * 2, s * 2); c.strokeRect(hd.resize.x - s, hd.resize.y - s, s * 2, s * 2);
    }
    if (ov.badge) { // the rotate badge on the object just placed: a dark disc and a clockwise arrow in the selection colour, filled when hovered
      const b = ov.badge, r = b.r, ar = r * 0.5, a0 = -Math.PI * 0.55, a1 = Math.PI * 0.9, ex = b.x + Math.cos(a1) * ar, ey = b.y + Math.sin(a1) * ar;
      const tx = -Math.sin(a1), ty = Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1), hl = r * 0.42, hw = r * 0.32;
      c.lineWidth = 1.5 * dpr; c.strokeStyle = sig; c.fillStyle = b.hover ? sig : "#0f1518";
      c.beginPath(); c.arc(b.x, b.y, r, 0, TAU); c.fill(); c.stroke();
      const ink = b.hover ? "#0f1518" : sig; c.strokeStyle = ink; c.fillStyle = ink; c.lineCap = "round";
      c.beginPath(); c.arc(b.x, b.y, ar, a0, a1); c.stroke();
      c.beginPath(); c.moveTo(ex + tx * hl, ey + ty * hl); c.lineTo(ex + nx * hw, ey + ny * hw); c.lineTo(ex - nx * hw, ey - ny * hw); c.closePath(); c.fill();
      c.lineCap = "butt";
    }
    if (ov.measure) { // the distance label, sized in screen pixels so it reads at every zoom
      const m = ov.measure, text = measureLabel(map, m);
      const fs = 13 * dpr, padX = 8 * dpr, th = fs + 10 * dpr, ex = ox + (m.x1 + 0.5) * z, ey = oy + (m.y1 + 0.5) * z, off = 12 * dpr;
      c.font = "700 " + fs + "px " + (sk ? SKETCH_FACE : "system-ui, -apple-system, 'Segoe UI', sans-serif");
      c.textAlign = "center"; c.textBaseline = "middle";
      const tw = c.measureText(text).width + padX * 2;
      // up and to the right of the end dot; flip to stay on screen, and below the editor's bar on the map (scene.safeTop)
      const top = (scene.safeTop || 0) + 4 * dpr;
      let bx = ex + off, by = ey - th - off;
      if (bx + tw > W - 4 * dpr) bx = ex - off - tw;
      if (by < top) by = ey + off;
      bx = clamp(bx, 4 * dpr, Math.max(4 * dpr, W - tw - 4 * dpr)); by = clamp(by, top, Math.max(top, H - th - 4 * dpr));
      // the zoom buttons cover the lower right corner (scene.safeCorner): a label that would go under them sits just above them
      const corner = scene.safeCorner;
      if (corner && corner.w && bx + tw > W - corner.w - 4 * dpr && by + th > H - corner.h - 4 * dpr) by = Math.max(top, H - corner.h - 4 * dpr - th);
      roundPath(c, bx, by, tw, th, 5 * dpr);
      c.fillStyle = sk ? rgba(pal.paper, 0.94) : "rgba(10,13,16,.9)"; c.fill();
      c.lineWidth = 1.5 * dpr; c.strokeStyle = sig; c.stroke();
      c.fillStyle = sk ? pal.ink : "#fff8e6"; c.fillText(text, bx + tw / 2, by + th / 2 + dpr * 0.5);
    }
    // labels: try the spots in the order of cands and take the first with nothing in it. When none is free, take the one that harms least: a name must not lie on another creature, because it would then name the wrong one.
    labelLooks = 0;
    if (z >= 16 * dpr) {
      const fs = clamp(z * 0.26, 10 * dpr, 15 * dpr), pad = 3 * dpr, th = fs + pad * 1.4, g = 2 * dpr, placed: LabelBox[] = [];
      c.font = (IW ? "italic 700 " : "600 ") + fs + "px " + (sk ? SKETCH_FACE : "system-ui, -apple-system, 'Segoe UI', sans-serif");
      c.textAlign = "center"; c.textBaseline = "middle";
      // Every label is placed, also one off the screen, and in pixels from the level's corner. So a label keeps its place while the map is panned.
      const named = level.objects.some((o) => o.props && o.props.label); // without a label there is nothing to place, so no piece is measured
      const boxes = !named ? [] : level.objects.map((o) => { const [ew, eh] = effSize(o), e = CATALOG_BY_ID[o.typeId]; return { o, x: o.x * z, y: o.y * z, w: ew * z, h: eh * z, cr: !!(e && e.creature), n: 1 }; });
      const meet = (b: LabelBox, q: LabelBox) => b.x < q.x + q.w && b.x + b.w > q.x && b.y < q.y + q.h && b.y + b.h > q.y;
      const air = sk || PRINT ? fs * 0.3 : 0; // Parchment and Print draw a label with no box behind it, so two labels side by side need a clear space between them
      const bx = (scene.bandX || 0) * z, by = (scene.bandY || 0) * z, area = scene.whole ? { x0: -bx, y0: -by, x1: level.width * z + bx, y1: level.height * z + by } : null;
      const labelled = boxes.filter((q) => q.o.props && q.o.props.label).sort((a, b) => a.o.y - b.o.y || a.o.x - b.o.x);
      const file = scene.wholeTokens ? { x0: -ox, y0: -oy, x1: W - ox, y1: H - oy } : null; // a picture file: a label on an outer square stays inside it
      // A label weighs a piece only by its box and by whether a creature stands in it. So with many labels, pieces that share both, such as a pile of rugs, are one spot that
      // counts for their number, and the spots are sorted by their top edge, so a label looks only at the rows within its reach. With few labels, each label looks at every piece.
      // All of this is made anew for each drawing: a drag moves pieces in place.
      const grouped = labelled.length > GROUP_ABOVE, spots = new Map<string, LabelSpot>();
      const keyOf = (q: (typeof boxes)[number]) => q.o.x + "," + q.o.y + "," + q.w + "," + q.h + "," + q.cr;
      if (grouped) for (const q of boxes) { const key = keyOf(q), s = spots.get(key); if (s) s.n++; else spots.set(key, { x: q.x, y: q.y, w: q.w, h: q.h, cr: q.cr, n: 1 }); }
      const rows: LabelSpot[] = grouped ? [...spots.values()].sort((a, b) => a.y - b.y) : boxes, tall = grouped ? rows.reduce((t, q) => Math.max(t, q.h), 0) : 0;
      for (const me of labelled) {
        const o = me.o, inFile = file && onOuterSquares(level, o) ? file : null, within = area || inFile;
        const tw = c.measureText(o.props.label).width + pad * 2, mx = me.x + me.w / 2 - tw / 2, my = me.y + me.h / 2 - th / 2, up = me.y - th - g, dn = me.y + me.h + g;
        // below, above, one line further below and above, right, left, and last on the creature or object itself
        const cands = [{ x: mx, y: dn }, { x: mx, y: up }, { x: mx, y: dn + th + g }, { x: mx, y: up - th - g }, { x: me.x + me.w + g, y: my }, { x: me.x - tw - g, y: my }, { x: mx, y: me.y + me.h - th }, { x: mx, y: me.y }];
        if (within) for (const cd of cands) if (cd.x === mx) cd.x = clamp(cd.x, within.x0, Math.max(within.x0, within.x1 - tw)); else cd.y = clamp(cd.y, within.y0, Math.max(within.y0, within.y1 - th)); // a label slides along the edge
        const reach = { x: me.x - tw - g - air, y: me.y - 2 * (th + g), w: me.w + 2 * (tw + g + air), h: me.h + 4 * (th + g) }, things: LabelSpot[] = [], names = placed.filter((q) => meet(reach, q));
        const mine: LabelSpot = grouped ? spots.get(keyOf(me))! : me;
        let lo = 0, hi = rows.length; // the first spot low enough to reach up to this label (one pixel to spare: meet decides)
        while (grouped && lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].y < reach.y - tall - 1) lo = mid + 1; else hi = mid; }
        for (let i = lo; i < rows.length && (!grouped || rows[i].y < reach.y + reach.h); i++) { labelLooks++; const q = rows[i]; if ((q !== mine || q.n > 1) && meet(reach, q)) things.push(q); }
        let best: LabelBox = null!, bestScore = 1e9;
        cands.forEach((cd, i) => {
          if (!bestScore) return;
          const b = { x: cd.x, y: cd.y, w: tw, h: th }, wide = { x: b.x - air, y: b.y, w: b.w + air * 2, h: b.h }, px = b.x + tw / 2, py = b.y + th / 2;
          const far = i === 2 || i === 3, span = far ? { x: b.x, y: i === 2 ? dn : b.y, w: tw, h: th * 2 + g } : b; // a line further away, nothing may stand between the name and its creature
          let score = i > 5 ? 3 : 0; // on the creature itself the name hides part of it
          if (within && (b.x < within.x0 || b.y < within.y0 || b.x + b.w > within.x1 || b.y + b.h > within.y1)) score += 1000;
          else if (far && file && (b.y < file.y0 || b.y + b.h > file.y1)) score += 1000; // a picture file ends there, also for a creature one square in
          // every part of the score adds to it, so a spot that is already no better than the best is left at once
          for (const q of names) { if (score >= bestScore) return; labelLooks++; if (meet(wide, q)) score += 10; }
          for (const q of things) { if (score >= bestScore) return; labelLooks++; if (meet(span, q)) score += (q === mine ? q.n - 1 : q.n) * (!q.cr ? (far ? 10 : 1) : px > q.x && px < q.x + q.w && (far || (py > q.y && py < q.y + q.h)) ? 100 : 10); }
          if (score < bestScore) { best = b; bestScore = score; }
        });
        if (inFile) best = { x: clamp(best.x, inFile.x0, Math.max(inFile.x0, inFile.x1 - tw)), y: clamp(best.y, inFile.y0, Math.max(inFile.y0, inFile.y1 - th)), w: tw, h: th }; // for a level so small that no spot fits
        placed.push(best);
        if (!scene.whole && (ox + me.x + me.w < 0 || oy + me.y + me.h < 0 || ox + me.x > W || oy + me.y > H)) continue;
        best = { ...best, x: ox + best.x, y: oy + best.y };
        if (PRINT) { c.lineWidth = 4 * dpr; c.lineJoin = "round"; c.strokeStyle = "#ffffff"; c.strokeText(o.props.label, best.x + tw / 2, best.y + th / 2 + dpr * 0.5); c.fillStyle = "#0a0a0a"; }
        else if (sk) { c.lineWidth = 3 * dpr; c.lineJoin = "round"; c.strokeStyle = rgba(pal.paper, 0.85); c.strokeText(o.props.label, best.x + tw / 2, best.y + th / 2); c.fillStyle = pal.ink; }
        else { c.fillStyle = "rgba(10,13,16,.78)"; roundPath(c, best.x, best.y, tw, th, 4 * dpr); c.fill(); c.fillStyle = "#fff8e6"; }
        c.fillText(o.props.label, best.x + tw / 2, best.y + th / 2 + dpr * 0.5);
      }
    }
  }

  /** Direct, uncached draw of a whole scene (previews, export, tests). Drawn once, not every frame, so creature figures stay sharp (kitSharp). */
  function draw(c: Ctx, W: number, H: number, scene: Scene) {
    const was = kitSharp; kitSharp = true;
    try { drawBackground(c, W, H, scene); renderLevel(c, scene, { x: 0, y: 0, w: W, h: H }); drawOverlay(c, W, H, scene); } finally { kitSharp = was; }
  }

  /** Draw one rectangle (clip, in device pixels) of a scene whose origin is shifted: the background over the clip, the level inside it and, with labels, the object labels.
      A page of a true-scale print is one such rectangle. Drawn once, so creature figures stay sharp (kitSharp). The labels of the whole level are placed whatever the rectangle, so neighbouring pages agree. */
  function drawTile(c: Ctx, scene: TileScene, clip: Clip, labels: boolean) {
    const was = kitSharp; kitSharp = true;
    try {
      c.save(); c.beginPath(); c.rect(clip.x, clip.y, clip.w, clip.h); c.clip();
      drawBackground(c, clip.x + clip.w, clip.y + clip.h, scene); renderLevel(c, scene, clip);
      if (labels) drawOverlay(c, clip.x + clip.w, clip.y + clip.h, { ...scene, whole: true });
      c.restore();
    } finally { kitSharp = was; }
  }

  /** The floor types of a level in the order a whole-level draw fills them in Painted (first seen in reading order). */
  function terrainOrder(level: Level) {
    const seen: string[] = [];
    for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) { const cl = level.cells[y][x]; if (cl && seen.indexOf(cl.terrainId) < 0) seen.push(cl.terrainId); }
    return seen.join(",");
  }
  /** Whether two such orders put the floor types they share in a different order. A type only one of them has was painted or painted over entirely
      by the edits being repainted, so all its cells lie inside the repaint; only the shared types' order shows outside it. */
  function reordered(a: string | undefined, b: string) {
    const A = a ? a.split(",") : [], B = b ? b.split(",") : [];
    return A.filter((t) => B.includes(t)).join() !== B.filter((t) => A.includes(t)).join();
  }

  /** Offscreen cache of the static level. Level-sized while it fits; otherwise viewport-sized.
      dirty: null, "all", or a cell rectangle {x0,y0,x1,y1} to repaint.
      A creature's figure that threw leaves a hole in the kept picture, and an object's icon that threw leaves a placeholder, which no later frame would repaint. So the next two frames
      that happen anyway draw the whole level again, never only a rectangle, whose edge could leave half a drawing. One that always throws then costs two draws, not one for every frame. */
  function createCache() {
    const MAX = 3072, M = 1, RETRIES = 2;
    let holed = false, retries = 0; // whether the kept picture misses a drawing, and the whole draws made for that since the last picture with none missing
    /** Runs one draw of the kept picture and notes whether a drawing threw in it. A repaint that went well does not clear the note: the hole may lie outside its rectangle. */
    const keep = (whole: boolean, paint: () => void) => { const fails = figFails + objFails; paint(); if (figFails + objFails !== fails) holed = true; else if (whole) { holed = false; retries = 0; } };
    let cv: HTMLCanvasElement = null!, cc: CanvasRenderingContext2D = null!, info: CacheInfo | null = null;
    const ensure = (w: number, h: number) => { if (!cv) { cv = document.createElement("canvas"); cc = cv.getContext("2d")!; } if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; return true; } return false; };
    function present(c: Ctx, W: number, H: number, scene: Scene, dirty: Dirty, zooming: boolean) {
      const { level, map, pxPerCell: z } = scene;
      drawBackground(c, W, H, scene);
      const base = [map.id, level.id, level.width, level.height, scene.styleId, scene.showGrid, scene.showLight, map.settingId, scene.below ? scene.below.id : "-", scene.dpr].join("|");
      const blit = (s: number) => {
        const dx = scene.originX - M * z, dy = scene.originY - M * z;
        if (s === 1) c.drawImage(cv, Math.round(dx), Math.round(dy)); else { c.imageSmoothingEnabled = true; c.drawImage(cv, dx, dy, cv.width * s, cv.height * s); }
      };
      if (zooming && !dirty && info && info.mode === "level" && info.base === base) { blit(z / info.z); return; }
      const fits = (Math.max(level.width, level.height) + 2 * M) * z <= MAX, again = holed && retries < RETRIES;
      if (again) retries++;
      if (fits) {
        const sc2 = Object.assign({}, scene, { originX: Math.round(M * z), originY: Math.round(M * z) });
        const order = styleOf(scene.styleId).paint ? terrainOrder(level) : ""; // the fills of two floor types overlap by a hair, so a new order of the types already there needs the whole level drawn again
        const fresh = !info || info.mode !== "level" || info.base !== base || info.z !== z || reordered(info.order, order);
        const resized = ensure(Math.ceil((level.width + 2 * M) * z), Math.ceil((level.height + 2 * M) * z));
        if (fresh || resized || dirty === "all" || again) { cc.setTransform(1, 0, 0, 1, 0, 0); cc.clearRect(0, 0, cv.width, cv.height); keep(true, () => renderLevel(cc, sc2, { x: 0, y: 0, w: cv.width, h: cv.height })); }
        else if (dirty) { // the browser draws a stroke that crosses the clip a shade differently from the same stroke unclipped, so a repaint keeps faint scattered pixels (issue 127)
          const x = Math.floor(sc2.originX + (dirty.x0 - LIGHT_REACH) * z), y = Math.floor(sc2.originY + (dirty.y0 - LIGHT_REACH) * z);
          const w = Math.ceil((dirty.x1 - dirty.x0 + 1 + LIGHT_REACH * 2) * z), h = Math.ceil((dirty.y1 - dirty.y0 + 1 + LIGHT_REACH * 2) * z);
          cc.save(); cc.setTransform(1, 0, 0, 1, 0, 0); cc.beginPath(); cc.rect(x, y, w, h); cc.clip(); cc.clearRect(x, y, w, h);
          keep(false, () => renderLevel(cc, sc2, { x, y, w, h, pad: 1 })); cc.restore();
        }
        info = { mode: "level", base, z, order };
        const sx0 = scene.originX - sc2.originX, sy0 = scene.originY - sc2.originY;
        c.drawImage(cv, Math.round(sx0), Math.round(sy0));
      } else { // zoomed in past the cache budget: only a few cells are visible, render the viewport
        const key = base + "|" + z + "|" + scene.originX + "|" + scene.originY;
        const resized = ensure(W, H);
        if (resized || dirty || !info || info.mode !== "view" || info.key !== key || again) { cc.setTransform(1, 0, 0, 1, 0, 0); cc.clearRect(0, 0, W, H); keep(true, () => renderLevel(cc, scene, { x: 0, y: 0, w: W, h: H })); }
        info = { mode: "view", key, base, z };
        c.drawImage(cv, 0, 0);
      }
    }
    return { present, reset() { info = null; } };
  }

  /** Render one level to a new canvas at a chosen scale (PNG export, minimap). Drawn once, not every frame, so creature figures stay sharp (kitSharp). */
  function renderToCanvas(map: RenderMap, level: Level, pxPerCell: number, opts?: RenderOptions) {
    opts = opts || {};
    const style = styleOf(opts.styleId), m = style.sketch ? 1 : 0, cv = document.createElement("canvas");
    cv.width = Math.round((level.width + m * 2) * pxPerCell); cv.height = Math.round((level.height + m * 2) * pxPerCell);
    const scene = { map, level, pxPerCell, originX: m * pxPerCell, originY: m * pxPerCell, dpr: opts.dpr || 1, styleId: opts.styleId || "tactical", showGrid: opts.showGrid !== false, showLight: opts.showLight !== false, overlay: {}, wholeTokens: !!opts.wholeTokens, bleed: false };
    const c = cv.getContext("2d")!, was = kitSharp; kitSharp = true;
    FILE_LEVEL = opts.wholeTokens && !m ? level : null; // Paper styles have a square of margin, so their rings are whole as they are
    try {
      drawBackground(c, cv.width, cv.height, scene); renderLevel(c, scene, { x: 0, y: 0, w: cv.width, h: cv.height });
      if (opts.labels !== false) drawOverlay(c, cv.width, cv.height, scene);
    } finally { kitSharp = was; FILE_LEVEL = null; }
    return cv;
  }

  /** Draw one catalog entry into a small canvas for the palette (always tactical). */
  function thumb(canvas: HTMLCanvasElement, entry: ThumbEntry, settingId: string, props?: Partial<ObjectProps>) {
    const size = canvas.width, c = canvas.getContext("2d");
    if (!c) return;
    const pal = STYLES.tactical.palette(getSetting(settingId));
    usePen(STYLES.tactical, pal); DETAIL = true;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, size, size);
    if (entry.placement === "edge") {
      const s = size * 0.8; c.setTransform(s, 0, 0, s, size * 0.1, size * 0.5);
      c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(0, -0.5, 1, 1);
      drawEdge(c, Object.assign({ x: 0, y: 0, side: "n" as const }, entry.edge) as Edge, pal);
      return;
    }
    const [w, h] = entry.footprint, s = size / (Math.max(w, h) + 0.25);
    c.setTransform(s, 0, 0, s, (size - w * s) / 2, (size - h * s) / 2);
    const o = { typeId: entry.typeId, x: 0, y: 0, w, h, rotation: 0, props };
    kitDirect = true; // palette thumbnails are drawn once at their own sizes, so they must not fill the map's cache
    try { drawShadow(c, o); drawObject(c, o, 1); } finally { kitDirect = false; }
  }
  /** Draw an object top-down into any context (the raycaster uses it for floor decals). */
  function stamp(c: Ctx, o: MapObject) { usePen(STYLES.tactical, STYLES.tactical.palette(SETTINGS[0])); DETAIL = true; drawObject(c, o, 1); }

  return { draw, drawBackground, renderLevel, drawTile, drawOverlay, measureLabel, labelLooks: () => labelLooks, createCache, renderToCanvas, thumb, stamp, STYLES, ICONS, terrainColor, hash, mix, rgbOf,
    kit: { ramp, band, bands, bbox, body, ground, roundPath, cache: kitCacheTools, FIGS, FEATS, figure, mapPainter, figFails: () => figFails } };
})();

export { Render2D };
