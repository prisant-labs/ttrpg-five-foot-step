// What the ground is used for, in squares of 4 feet, so that a field, a garden or a tree can ask whether a place is free.
import type { Point } from '../core/types'
import { segDist } from '../core/geometry'

export const WATER = 1, ROAD = 2, BUILT = 4, OPEN = 8, FIELD = 16, WOOD = 32, WALL = 64, KEPT = 128, ANY = 255
const CELL = 4

export interface Ground {
  size: Point
  /** What a spot is used for. Off the map every use is set. */
  at(x: number, y: number): number
  markArea(area: Point[], use: number): void
  markLine(line: Point[], half: number, use: number): void
  markSpot(x: number, y: number, radius: number, use: number): void
  /** Is any of an area used in one of these ways? */
  hits(area: Point[], uses: number): boolean
  free(x: number, y: number, radius: number, uses: number): boolean
}

export function makeGround(size: Point): Ground {
  const w = Math.ceil(size[0] / CELL), h = Math.ceil(size[1] / CELL), bits = new Uint8Array(w * h)
  const at = (x: number, y: number) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return i < 0 || j < 0 || i >= w || j >= h ? ANY : bits[j * w + i] }
  /** Runs `f` for every square inside an area. Stops when it gives true. */
  const each = (area: Point[], f: (i: number, j: number) => boolean | void): boolean => {
    let lo = Infinity, hi = -Infinity; for (const p of area) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1] }
    for (let j = Math.floor(lo / CELL); j <= Math.floor(hi / CELL); j++) {
      const y = (j + .5) * CELL, cuts: number[] = []
      for (let i = 0, k = area.length - 1; i < area.length; k = i++) { const a = area[k], b = area[i]; if ((a[1] <= y) !== (b[1] <= y)) cuts.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) }
      cuts.sort((a, b) => a - b)
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.round(cuts[k] / CELL); i < Math.max(Math.round(cuts[k] / CELL) + 1, Math.round(cuts[k + 1] / CELL)); i++) if (f(i, j)) return true
    }
    return false
  }
  const near = (x: number, y: number, r: number, f: (k: number) => boolean | void): boolean => {
    for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      const dx = (i + .5) * CELL - x, dy = (j + .5) * CELL - y; if (dx * dx + dy * dy > (r + 2) * (r + 2)) continue
      if (f(i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i)) return true
    }
    return false
  }
  return {
    size, at,
    markArea(area, use) { each(area, (i, j) => { if (i >= 0 && j >= 0 && i < w && j < h) bits[j * w + i] |= use }) },
    markLine(line, half, use) {
      for (let s = 1; s < line.length; s++) {
        const [ax, ay] = line[s - 1], [bx, by] = line[s]
        for (let j = Math.max(0, Math.floor((Math.min(ay, by) - half) / CELL)); j <= Math.min(h - 1, Math.floor((Math.max(ay, by) + half) / CELL)); j++)
          for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - half) / CELL)); i <= Math.min(w - 1, Math.floor((Math.max(ax, bx) + half) / CELL)); i++)
            if (!(bits[j * w + i] & use) && segDist((i + .5) * CELL, (j + .5) * CELL, ax, ay, bx, by) <= half) bits[j * w + i] |= use
      }
    },
    markSpot(x, y, radius, use) { near(x, y, radius, (k) => { if (k >= 0) bits[k] |= use }) },
    hits(area, uses) { return area.some(([x, y]) => (at(x, y) & uses) !== 0) || each(area, (i, j) => i < 0 || j < 0 || i >= w || j >= h || (bits[j * w + i] & uses) !== 0) },
    free(x, y, radius, uses) { return !near(x, y, radius, (k) => k < 0 || (bits[k] & uses) !== 0) },
  }
}
