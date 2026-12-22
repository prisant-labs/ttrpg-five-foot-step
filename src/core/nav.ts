// Walkability on the grid, shared by any first-person view. Ported from the phase 1 raycaster to strict TypeScript.
import { CATALOG_BY_ID, effSize } from "./model";
import type { Level } from "./types";

export interface Nav { w: number; h: number; floor: Uint8Array; solid: Uint8Array; bn: Uint8Array; bw: Uint8Array }
export const PLAYER_RADIUS = 0.22;

/** Flatten one level into typed arrays: floor cells, cells blocked by objects, and blocking edges (north and west). */
export function buildNav(L: Level): Nav {
  const w = L.width, h = L.height;
  const nav: Nav = { w, h, floor: new Uint8Array(w * h), solid: new Uint8Array(w * h), bn: new Uint8Array(w * (h + 1)), bw: new Uint8Array((w + 1) * h) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (L.cells[y][x]) nav.floor[y * w + x] = 1;
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && nav.floor[y * w + x] === 1;
  for (const e of L.edges) {
    if (e.type === "door" && e.state === "open") continue;
    if (e.side === "n") nav.bn[e.y * w + e.x] = 1; else nav.bw[e.y * (w + 1) + e.x] = 1;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // floor that meets empty space is walled
    if (!isFloor(x, y)) continue;
    if (!isFloor(x, y - 1)) nav.bn[y * w + x] = 1;
    if (!isFloor(x, y + 1)) nav.bn[(y + 1) * w + x] = 1;
    if (!isFloor(x - 1, y)) nav.bw[y * (w + 1) + x] = 1;
    if (!isFloor(x + 1, y)) nav.bw[y * (w + 1) + x + 1] = 1;
  }
  for (const o of L.objects) {
    if (!CATALOG_BY_ID[o.typeId]?.blocksMovement) continue;
    const [ew, eh] = effSize(o);
    for (let y = o.y; y < o.y + eh; y++) for (let x = o.x; x < o.x + ew; x++) if (isFloor(x, y)) nav.solid[y * w + x] = 1;
  }
  return nav;
}

/** Can a player of PLAYER_RADIUS stand at (x, y)? Checks the cell, its four edges and the four wall ends at its corners. */
export function canStand(nav: Nav, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y), w = nav.w, r = PLAYER_RADIUS;
  const ok = (a: number, b: number) => a >= 0 && b >= 0 && a < w && b < nav.h && nav.floor[b * w + a] === 1 && nav.solid[b * w + a] === 0;
  if (!ok(cx, cy)) return false;
  const fx = x - cx, fy = y - cy, left = fx < r, right = fx > 1 - r, up = fy < r, down = fy > 1 - r;
  if (left && (nav.bw[cy * (w + 1) + cx] || !ok(cx - 1, cy))) return false;
  if (right && (nav.bw[cy * (w + 1) + cx + 1] || !ok(cx + 1, cy))) return false;
  if (up && (nav.bn[cy * w + cx] || !ok(cx, cy - 1))) return false;
  if (down && (nav.bn[(cy + 1) * w + cx] || !ok(cx, cy + 1))) return false;
  const corner = (sx: number, sy: number, dx: number, dy: number) => {
    const nx = cx + sx, ny = cy + sy, vx = sx < 0 ? cx : cx + 1, vy = sy < 0 ? cy : cy + 1;
    const a = ny >= 0 && ny < nav.h ? nav.bw[ny * (w + 1) + vx] : 1, b = nx >= 0 && nx < w ? nav.bn[vy * w + nx] : 1;
    return (a === 1 || b === 1 || !ok(nx, ny)) && Math.hypot(dx, dy) < r;
  };
  return !((left && up && corner(-1, -1, fx, fy)) || (right && up && corner(1, -1, 1 - fx, fy)) || (left && down && corner(-1, 1, fx, 1 - fy)) || (right && down && corner(1, 1, 1 - fx, 1 - fy)));
}
