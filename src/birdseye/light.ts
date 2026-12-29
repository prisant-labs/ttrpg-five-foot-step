// How torch light spreads over a level's cells: the pure part of the baked light (effects.ts draws it). No page and no WebGL, so tests/birdseye-light.test.ts can load it.
// Part of the Bird's-eye page (src/birdseye/).
import { isGate } from "../core/fences.js";
import { cellOf } from "./worldstate.js";

/** edgeBlocksSight in src/core/model.ts: a grille or a portcullis lets light through closed, and a curtain stops it. An archway has no leaf here and the walker passes it (build.ts), so light does too, also when a hand-edited file marks it closed. */
export const seesThrough = (e?: Loose) => !(e && (e.type === "wall" || e.type === "secret" || (e.type === "door" && e.state !== "open" && e.variant !== "portcullis" && e.variant !== "barred" && e.variant !== "archway" && !isGate(e))));

/** The level as castLight reads it: which cells have floor, and which edges stop light. Asking the edge map by a written key for every step of every ray took most of the baked light's own time. */
export function lightGrid(L?: Loose, edges?: Loose) {
  const w = L.width, h = L.height, floor = new Uint8Array(w * h), stopN = new Uint8Array(w * (h + 1)), stopW = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cellOf(L, x, y)) floor[y * w + x] = 1;
  for (const e of edges.values()) if (!seesThrough(e)) {
    if (e.side === "n") { if (e.x >= 0 && e.x < w) stopN[e.y * w + e.x] = 1; } else if (e.x >= 0 && e.x <= w) stopW[e.y * (w + 1) + e.x] = 1;
  }
  return { w, h, floor, stopN, stopW, over: !!L.lighting && L.lighting.openEdges === true }; // over: open edges, so light passes over empty squares
}
/** castRay in src/core/model.ts, over a light grid (which also holds the implicit walls where floor meets empty space; the cell test already stops a ray there). On a level with open edges only the border of the map
    stops it besides the drawn edges, as in castRay; past it the tables would answer for a square of another row. */
export function castLight(G?: Loose, ox?: Loose, oy?: Loose, dx?: Loose, dy?: Loose, maxDist?: Loose) {
  const { w, h, floor, stopN, stopW, over } = G, on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && floor[y * w + x] === 1;
  let cx = Math.floor(ox), cy = Math.floor(oy);
  if (!on(cx, cy)) return 0;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? cx + 1 - ox : ox - cx) * tdx : Infinity, ty = dy !== 0 ? (dy > 0 ? cy + 1 - oy : oy - cy) * tdy : Infinity;
  for (let i = 0; i < 80; i++) {
    if (tx < ty) { if (tx >= maxDist) return maxDist; if (stopW[cy * (w + 1) + (sx > 0 ? cx + 1 : cx)] || (over ? cx + sx < 0 || cx + sx >= w : !on(cx + sx, cy))) return tx; cx += sx; tx += tdx; }
    else { if (ty >= maxDist) return maxDist; if (stopN[(sy > 0 ? cy + 1 : cy) * w + cx] || (over ? cy + sy < 0 || cy + sy >= h : !on(cx, cy + sy))) return ty; cy += sy; ty += tdy; }
  }
  return maxDist;
}
