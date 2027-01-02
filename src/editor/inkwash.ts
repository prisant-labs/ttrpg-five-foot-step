import { getEdge } from "../core/model";
import type { Edge, Level, Terrain } from "../core/types";
import type { MapStyle } from "./types";

/* Inkwash. The town's Ink and wash palette, in squares. All marks are local to a square,
   an edge or an icon, so a clipped repaint and a whole sheet use the same strokes. */
type Ctx = CanvasRenderingContext2D;
type Build = (s: number) => void;
type RGB = [number, number, number];
const TAU = Math.PI * 2, INK = "#2a2019", PAPER = "#ecdfbe", CLEAR: RGB = [244, 236, 211];
const ROSE: RGB = [204, 82, 66], GREEN: RGB = [118, 152, 78], OCHRE: RGB = [218, 164, 76], WATER: RGB = [84, 150, 190];
const ink = (a: number) => "rgba(42,32,25," + a + ")";
const rgb = (v: number[]) => "rgb(" + v.map(Math.round).join(",") + ")";
// A transparent pigment multiplied into the paper.
const wash = (pig: RGB, a: number, base = CLEAR) => rgb(base.map((v, i) => v * (1 - a + a * pig[i] / 255)));
const style: MapStyle = {
  name: "Inkwash", sketch: true,
  palette() { return { outside: PAPER, empty: PAPER, paper: PAPER, ink: INK, wall: INK, door: "#f4ecd3", grid: ink(0.43), border: INK }; },
};
// Use full-strength pigments on the rings. The ally's inner line and the neutral's gaps survive without colour.
const sides = { foe: "#b22e22", ally: "#125eaa", neutral: "#f4b72d" };
function h2(x: number, y: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fills = new Map<string, string>([
  [INK, INK], ["#167a3c", "#266335"], ["#b3371f", "#a22f1e"], ["#ff8a2a", wash(ROSE, 0.7)],
  ["#ffe07a", wash(OCHRE, 0.85)], ["#e2c283", "#efd6a4"], ["#84592f", "#b08751"],
]);
/** Reduce the icon colours to washes, keeping the different woods and metals distinct. */
function colour(v: string) {
  const hit = fills.get(v);
  if (hit) return hit;
  if (!/^#[0-9a-f]{6}$/i.test(v)) return v;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 510;
  const hue = !d ? 0 : hi === r ? ((g - b) / d * 60 + 360) % 360 : hi === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
  const depth = Math.min(1, Math.max(0.15, 1.25 - l * 1.3));
  let out: string;
  if (l < 0.245) out = l < 0.15 ? "#45352b" : "#675645";
  else if (d < 33) out = l > 0.8 ? "#f4ecd3" : wash([150, 142, 128], 0.14 + depth * 0.42);
  else if (hue < 16 || hue > 325) out = wash(ROSE, 0.36 + depth * 0.36);
  else if (hue < 68) out = d > 140 && l > 0.5 ? wash(OCHRE, 0.85) : wash([188, 156, 108], 0.12 + depth * 0.62);
  else if (hue < 172) out = wash(GREEN, 0.38 + depth * 0.52);
  else if (hue < 262) out = wash(WATER, 0.27 + depth * 0.54);
  else out = wash([150, 96, 130], 0.5);
  fills.set(v, out); return out;
}

function shape(c: Ctx, build: Build, fill?: string | null, stroke?: string | null) {
  build(0);
  if (fill) { c.fillStyle = colour(fill); c.fill(); }
  if (stroke) {
    const lw = c.lineWidth;
    c.lineWidth = lw * 0.68; c.strokeStyle = stroke === INK ? INK : ink(0.72); c.stroke(); c.lineWidth = lw;
  }
}

/** Parallel strokes on the side away from the lamp. The icon cache can turn or shrink
    the drawing, so use the lamp in the object's frame and space strokes in squares. */
function body(c: Ctx, build: Build, x: number, y: number, w: number, h: number, base: string, f: number, lx: number, ly: number, detail: boolean) {
  const lw = c.lineWidth;
  build(0); c.fillStyle = colour(base); c.fill();
  if (!(f & 16)) { c.lineWidth = lw * 0.68; c.strokeStyle = INK; c.stroke(); c.lineWidth = lw; }
  if (!detail || Math.min(w, h) < 0.23 || lw < 0.025) return;
  const r = (Math.abs(lx) * w + Math.abs(ly) * h) / 2;
  if (f & 4) { lx = -lx; ly = -ly; }
  c.save(); c.clip(); c.beginPath();
  for (let i = 0; i < 24; i++) {
    const d = r - (i + 0.7 + 0.22 * h2(i, 2, 5)) * 0.068;
    if (d < r * 0.17) break;
    const u = x + w / 2 + lx * d, v = y + h / 2 + ly * d;
    c.moveTo(u - ly * r, v + lx * r); c.lineTo(u + ly * r, v - lx * r);
  }
  c.lineWidth = 0.016; c.strokeStyle = ink(0.46); c.stroke(); c.restore();
}

/** The town's scalloped crowns with a heavier outline and a deeper green for the small bush. */
function crown(c: Ctx, w: number, h: number, kind: "tree" | "pine" | "bush", seed: number) {
  const bush = kind === "bush", pine = kind === "pine", n = bush ? 7 : pine ? 12 : 10;
  const r = Math.min(w, h) * (pine ? 0.37 : 0.4), lw = c.lineWidth;
  c.save(); c.translate(w / 2, h / 2);
  const loops = (scale: number) => {
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i + seed * 0.23) * TAU / n, b = a + TAU / n, m = (a + b) / 2;
      const tip = r * scale * ((pine ? 1.74 : 1.42) + 0.2 * h2(seed, i, 4)), end = r * scale * (pine ? 0.61 : 0.78);
      if (!i) c.moveTo(Math.cos(a) * end, Math.sin(a) * end);
      c.quadraticCurveTo(Math.cos(m) * tip, Math.sin(m) * tip, Math.cos(b) * end, Math.sin(b) * end);
    }
    c.closePath();
  };
  loops(1); c.fillStyle = wash(pine ? [92, 132, 84] : GREEN, bush ? 0.88 : pine ? 0.55 : 0.38);
  c.fill(); c.lineWidth = lw * (bush ? 1 : 0.65); c.strokeStyle = bush ? INK : ink(0.78); c.stroke();
  c.save(); c.clip(); c.beginPath();
  for (let i = 1; i < 10; i++) {
    const d = r * i / 10, a = r * (0.72 + h2(seed, i, 8) * 0.23);
    c.moveTo(d * 0.62 - a * 0.78, d * 0.78 + a * 0.62); c.lineTo(d * 0.62 + a * 0.78, d * 0.78 - a * 0.62);
  }
  c.lineWidth = r * 0.031; c.strokeStyle = ink(0.59); c.stroke(); c.restore();
  loops(0.56); c.lineWidth = lw * 0.5; c.strokeStyle = ink(0.64); c.stroke(); c.restore();
}

const floors: Record<string, string> = Object.assign(Object.create(null), {
  stone: wash([150, 142, 128], 0.32), cobblestone: "#f6edd3", grass: wash(GREEN, 0.07, [236, 223, 190]),
  dirt: wash(OCHRE, 0.22), wood_planks: wash(ROSE, 0.2), water: wash(WATER, 0.42, [232, 230, 214]),
  mud: "#c3a582", rubble: "#cfc3af", sand: wash(OCHRE, 0.42), snow: "#faf7e9", ice: "#c8dce0",
  marble: "#eee6d5", tile: "#f1dfbf", carpet: wash(ROSE, 0.5), brick: wash(ROSE, 0.36), gravel: "#dcd1bb",
  moss: wash(GREEN, 0.48), swamp: "#b1bd8f", shallows: wash(WATER, 0.25), basalt: "#ada499", ash: "#c6bdb4",
  farmland: wash(OCHRE, 0.52), cave: "#c5b39b", leaves: "#d6b579", straw: "#e6c579",
});
const floor = (id: string) => floors[id] || "#e2bad4";

// Only shorelines and roads carry ink. The other loose floors meet in colour alone.
const loose = new Set(["water", "shallows", "swamp", "mud", "dirt", "sand", "cobblestone", "gravel",
  "grass", "moss", "snow", "ice", "leaves", "straw", "ash", "farmland", "cave", "rubble", "basalt"]);
const wet = (id: string) => id === "water" || id === "shallows";
// Solid colours: the pieces of a path line overlap where they meet, and a see-through ink printed a dark dot there.
const PATH_INK = { cobbles: wash([42, 32, 25], 0.85), dirt: wash([42, 32, 25], 0.58) };
const rank = (id: string) => wet(id) ? 3 : id === "cobblestone" ? 2 : id === "dirt" ? 1 : 0;
const dx = [0, 1, 0, -1], dy = [-1, 0, 1, 0];

/** Each grid vertex owns the four half edges up to the next midpoints. No tracing
    beyond the clip, and no dash phase inherited from a distant part of a path.
    The kept picture already repaints 13 cells around an edit. We need just one. */
function borders(c: Ctx, level: Level, x0: number, y0: number, x1: number, y1: number, px: number) {
  const at = (x: number, y: number) => level.cells[y]?.[x]?.terrainId || "";
  c.save(); c.lineCap = "round";
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    // Clockwise from north. Each square is on the right of its ray.
    const t = [at(x, y - 1), at(x, y), at(x - 1, y), at(x - 1, y - 1)];
    if (t[0] === t[1] && t[1] === t[2] && t[2] === t[3]) continue;
    const open = t.map((a, i) => {
      const b = t[(i + 3) % 4];
      return a !== b && loose.has(a) && loose.has(b)
        && !getEdge(level, i === 3 ? x - 1 : x, i === 0 ? y - 1 : y, i % 2 ? "n" : "w");
    });

    function draw(i: number, turn: boolean) {
      const j = (i + 1) % 4, a = t[i], b = t[(i + 3) % 4];
      const bank = wet(a) !== wet(b), pen = bank ? 3 : Math.max(rank(a), rank(b));
      const r = bank ? 0.49 : 0.41;
      // Offset each end toward the water. The control point follows both offsets
      // so the ripples bend inward around a pond and outward around an island.
      function trace(d: number) {
        c.beginPath();
        c.moveTo(x + dx[i] * 0.5 + dx[j] * d, y + dy[i] * 0.5 + dy[j] * d);
        if (!turn) { c.lineTo(x + dx[j] * d, y + dy[j] * d); return; }
        c.lineTo(x + dx[i] * r + dx[j] * d, y + dy[i] * r + dy[j] * d);
        c.quadraticCurveTo(x + (dx[i] + dx[j]) * d, y + (dy[i] + dy[j]) * d,
          x + dx[j] * r + dx[i] * d, y + dy[j] * r + dy[i] * d);
        c.lineTo(x + dx[j] * 0.5 + dx[i] * d, y + dy[j] * 0.5 + dy[i] * d);
      }
      if (turn) {
        trace(0); c.lineTo(x, y); c.fillStyle = floor(b); c.fill();
      }
      if (!pen || (wet(a) && wet(b))) return;
      const seed = h2(x, y, i + 40);
      if (bank && px >= 14) {
        for (const d of [0.12, 0.25]) {
          trace(wet(a) ? d : -d);
          c.setLineDash([0.25 + seed * 0.38, d * 1.2]); c.lineDashOffset = seed + d;
          c.strokeStyle = d < 0.2 ? "rgba(40,84,116,.68)" : "rgba(40,84,116,.42)";
          c.lineWidth = d < 0.2 ? 0.032 : 0.022; c.stroke();
        }
      }
      trace(0);
      c.setLineDash(pen === 1 ? [0.17, 0.09, 0.05, 0.09] : []); c.lineDashOffset = seed;
      c.strokeStyle = bank ? INK : pen === 2 ? PATH_INK.cobbles : PATH_INK.dirt;
      c.lineWidth = bank ? 0.072 + seed * 0.021 : pen === 2 ? 0.046 : 0.032;
      c.stroke();
    }

    // Round a lone corner, including a bite out of a larger area. At a diagonal
    // contact take the two water corners first so the ponds stay separate.
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, opposite = t[(i + 2) % 4];
      if (!open[i] || !open[j]) continue;
      const prev = t[(i + 3) % 4];
      // At a junction (such as dirt and grass beside a pond), follow the
      // higher-priority outline through the change of ground.
      if (prev !== t[j] && rank(t[i]) <= Math.max(rank(prev), rank(t[j]))) continue;
      if (rank(opposite) > rank(t[i]) && rank(opposite) > rank(t[j])) continue;
      if (opposite === t[i] && (rank(t[i]) < rank(t[j]) || (rank(t[i]) === rank(t[j]) && i % 2))) continue;
      draw(i, true); open[i] = open[j] = false;
    }
    for (let i = 0; i < 4; i++) if (open[i]) draw(i, false);
  }
  c.restore();
}

/** Return false for a floor that uses the editor's usual pen marks. */
function marks(c: Ctx, level: Level, x: number, y: number, t: Terrain) {
  const a = h2(x, y, 1), b = h2(x, y, 2);
  c.lineWidth = 0.021; c.strokeStyle = ink(0.34); c.beginPath();
  switch (t.terrainId) {
    case "stone": {
      const u = x + 0.35 + a * 0.3, v = y + 0.35 + b * 0.3;
      if (h2(x, y, 3) < 0.6) { c.moveTo(x, v); c.lineTo(x + 1, v + 0.03); c.moveTo(u, y); c.lineTo(u, v); }
      else { c.moveTo(u, y); c.lineTo(u + 0.03, y + 1); c.moveTo(u, v); c.lineTo(x + 1, v); }
      break;
    }
    case "wood_planks":
      for (let j = 1; j <= 2; j++) {
        const v = y + j / 3, u = x + 0.1 + 0.8 * h2(x, y, j + 7);
        c.moveTo(x, v); c.lineTo(x + 0.5, v + (a - 0.5) * 0.02); c.lineTo(x + 1, v);
        if (h2(x, y, j + 3) < 0.43) { c.moveTo(u, v); c.lineTo(u, v + 1 / 3); }
      }
      break;
    case "grass":
      if (a > 0.46) return true;
      for (let i = 0; i < 1 + Math.floor(b * 3); i++) {
        const u = x + 0.18 + 0.64 * h2(x, y, 11 + i), v = y + 0.33 + 0.53 * h2(x, y, 18 + i);
        for (let j = -1; j <= 1; j++) { c.moveTo(u + j * 0.07, v); c.lineTo(u + j * 0.04, v - (j ? 0.12 : 0.16)); }
      }
      c.strokeStyle = ink(0.56); break;
    case "cobblestone":
      for (let i = 0; i < 13; i++) {
        const u = x + 0.08 + 0.84 * h2(x, y, i + 4), v = y + 0.08 + 0.84 * h2(x, y, i + 18), angle = h2(x, y, i + 33) * TAU;
        c.moveTo(u + Math.cos(angle) * 0.07, v + Math.sin(angle) * 0.07); c.arc(u, v, 0.07, angle, angle + 2.4);
      }
      break;
    case "water": case "shallows": {
      // borders() inks the bank beside other loose ground. Built floors, the map boundary and empty space keep these straight marks.
      const bank = (dx: number, dy: number) => {
        if (loose.has(level.cells[y + dy]?.[x + dx]?.terrainId || "")) return;
        for (const d of [0.04, 0.13, 0.24]) {
          const u = x + 0.5 + dx * (0.5 - d), v = y + 0.5 + dy * (0.5 - d), length = d < 0.1 ? 0.48 : 0.43 - d * b;
          c.moveTo(u - dy * length, v - dx * length); c.quadraticCurveTo(u + dx * (a - 0.5) * 0.09, v + dy * (a - 0.5) * 0.09, u + dy * length, v + dx * length);
        }
      };
      bank(-1, 0); bank(1, 0); bank(0, -1); bank(0, 1);
      c.moveTo(x + 0.2 + a * 0.25, y + 0.4 + b * 0.2); c.lineTo(x + 0.65 + a * 0.17, y + 0.4 + b * 0.2);
      c.strokeStyle = "rgba(40,84,116,.62)"; break;
    }
    case "tile":
      // Leave a gutter so the small chequers cannot read as four play squares.
      c.fillStyle = ink(0.14);
      c.fillRect(x + 0.08, y + 0.08, 0.42, 0.42); c.fillRect(x + 0.5, y + 0.5, 0.42, 0.42);
      return true;
    case "snow":
      c.moveTo(x + 0.4, y + 0.5); c.lineTo(x + 0.6, y + 0.5); c.moveTo(x + 0.5, y + 0.4); c.lineTo(x + 0.5, y + 0.6); break;
    default: return false;
  }
  c.stroke(); return true;
}

type Segment = Pick<Edge, "x" | "y" | "side">;

/** Cast to the south and east. Even the longest hatch stops within the first third
    of a square. Leave openings and the last sliver by each grid crossing clear. */
function shadows(c: Ctx, walls: Segment[], px: number) {
  if (px < 11) return;
  const n = Math.min(18, Math.max(4, Math.round(6 * Math.sqrt(px / 32))));
  c.beginPath();
  for (const { x, y, side } of walls) {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.35 + 0.3 * h2(x, y, i)) / n, d = 0.12 + 0.12 * h2(x, y, i + 20);
      if (side === "n") { c.moveTo(x + t, y + 0.055); c.lineTo(x + Math.max(0.03, t - d * 0.78), y + 0.055 + Math.min(d, t)); }
      else { c.moveTo(x + 0.055, y + t); c.lineTo(x + 0.055 + Math.min(d, t * 0.78), y + Math.max(0.03, t - d * 1.25)); }
    }
  }
  c.strokeStyle = ink(0.49); c.lineWidth = Math.max(0.013, 0.8 / px); c.stroke();
}

/** Overlapping square ends close corners. A small change of pressure on each side
    of the stroke keeps a long line from looking machine ruled. */
function walls(c: Ctx, segs: Segment[], width: number) {
  const r = width / 2;
  c.fillStyle = INK; c.beginPath();
  for (const { x, y, side } of segs) {
    const dx = side === "n" ? 1 : 0, dy = 1 - dx;
    c.moveTo(x - r, y + (dy ? r : -r));
    for (let i = 0; i <= 3; i++) {
      const u = (1 + width) * i / 3 - r, v = (dy - dx) * r * (0.88 + 0.24 * h2(x, y, i));
      c.lineTo(x + dx * u + dy * v, y + dy * u + dx * v);
    }
    for (let i = 3; i >= 0; i--) {
      const u = (1 + width) * i / 3 - r, v = (dx - dy) * r * (0.88 + 0.24 * h2(x, y, i + 4));
      c.lineTo(x + dx * u + dy * v, y + dy * u + dx * v);
    }
    c.closePath();
  }
  c.fill();
}

// The town's three scales of paper grain. An alpha tile works both over a finished
// canvas and in the transparent copy the editor keeps. Its origin is the map corner.
let grain: HTMLCanvasElement | undefined;
function grainTile() {
  if (grain) return grain;
  const size = 256, cv = document.createElement("canvas"); cv.width = cv.height = size;
  const g = cv.getContext("2d")!, img = g.createImageData(size, size);
  const sample = (x: number, y: number, step: number) => {
    const n = size / step, i = Math.floor(x / step), j = Math.floor(y / step);
    const smooth = (u: number) => u * u * (3 - 2 * u), sx = smooth(x / step - i), sy = smooth(y / step - j);
    const row = (v: number) => h2(i, v, n) * (1 - sx) + h2((i + 1) % n, v, n) * sx;
    return row(j) * (1 - sy) + row((j + 1) % n) * sy;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = sample(x, y, 4) * 0.075 + sample(x, y, 16) * 0.06 + sample(x, y, 64) * 0.05 + (h2(x, y, 7) - 0.5) * 0.05;
    const i = (y * size + x) * 4;
    img.data[i] = 42; img.data[i + 1] = 32; img.data[i + 2] = 25; img.data[i + 3] = 255 * a;
  }
  g.putImageData(img, 0, 0); grain = cv; return cv;
}

/** The survey rule, with a bar for every other square. Draw straight lines as
    rectangles so clipping a repaint does not change the weight along a whole row. */
function frame(c: Ctx, w: number, h: number, z: number, px: number) {
  c.save(); c.scale(1 / z, 1 / z);
  c.fillStyle = c.createPattern(grainTile(), "repeat")!; c.fillRect(-z, -z, (w + 2) * z, (h + 2) * z);
  c.restore();
  c.fillStyle = INK;
  const p = Math.min(0.046, 1 / (36 * Math.pow(px / 32, 0.45)));
  const rule = (m: number, t: number) => {
    const a = m + t / 2;
    for (const y of [-a, h + a - t]) c.fillRect(-a, y, w + 2 * a, t);
    for (const x of [-a, w + a - t]) c.fillRect(x, -a, t, h + 2 * a);
  };
  rule(14 * p, 2.3 * p);
  if (px < 12) return;
  rule(6 * p, p); rule(10 * p, p);
  for (let x = 0; x < w; x += 2) for (const y of [-10 * p, h + 6 * p]) c.fillRect(x, y, 1, 4 * p);
  for (let y = 0; y < h; y += 2) for (const x of [-10 * p, w + 6 * p]) c.fillRect(x, y, 4 * p, 1);
}

const Ink = { style, sides, colour, shape, body, crown, floor, loose, borders, marks, shadows, walls, frame };
export { Ink };
