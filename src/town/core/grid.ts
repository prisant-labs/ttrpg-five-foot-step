// A distance grid: for every 2 feet of the town, how far that spot is from the edge of something (the water, or the roads). Less than 0 is inside.
// Shapes are joined by keeping the smaller distance, so any number of overlapping strokes gives one outline and nothing inside it.
// Pure functions on typed arrays: no DOM, no drawing.
import { hypot } from './exact'
import { lerp } from './geometry'
import type { Box, Point } from './types'

export const CELL = 2, FAR = 1000
export interface Grid { x0: number; y0: number; w: number; h: number; cell: number; v: Float32Array }
export interface GridBlock { i: number; j: number; box: Box; sig: string }
/** An empty grid over a box of feet [x0, y0, x1, y1]. */
export function makeGrid(box: Box, value = FAR, cell = CELL): Grid {
  const x0 = Math.floor(box[0] / cell) * cell, y0 = Math.floor(box[1] / cell) * cell, w = Math.ceil((box[2] - x0) / cell) + 1, h = Math.ceil((box[3] - y0) / cell) + 1
  return { x0, y0, w, h, cell, v: new Float32Array(w * h).fill(value) }
}
export const copyGrid = (g: Grid): Grid => ({ ...g, v: g.v.slice() })
/** The distance at any point, smoothly between the grid's own points. Outside the grid it is FAR. */
export function sample(g: Grid, x: number, y: number) {
  const u = (x - g.x0) / g.cell, w = (y - g.y0) / g.cell, i = Math.floor(u), j = Math.floor(w)
  if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) return FAR
  const k = j * g.w + i, fu = u - i, fw = w - j, v = g.v
  return lerp(lerp(v[k], v[k + 1], fu), lerp(v[k + g.w], v[k + g.w + 1], fu), fw)
}
/** The way downhill at a point (towards the inside), as a unit vector. */
export function slope(g: Grid, x: number, y: number): Point { const e = g.cell, dx = sample(g, x + e, y) - sample(g, x - e, y), dy = sample(g, x, y + e) - sample(g, x, y - e), l = hypot(dx, dy) || 1; return [-dx / l, -dy / l] }

/** Stamp a thick line into a grid: each cell within `reach` feet of the line's edge keeps the smaller of what it had and (distance to the line - half). `half` may be a number or one number per point. */
export function stampLine(g: Grid, line: Point[], half: number | number[], reach: number) {
  const { x0, y0, w, h, cell, v } = g, many = typeof half !== 'number'
  if (line.length === 1) line = [line[0], line[0]]
  for (let s = 1; s < line.length; s++) {
    const [ax, ay] = line[s - 1], [bx, by] = line[s], ha = many ? half[s - 1] : half, hb = many ? half[s] : half, R = Math.max(ha, hb) + reach
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R - x0) / cell)), i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx) + R - x0) / cell))
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - R - y0) / cell)), j1 = Math.min(h - 1, Math.floor((Math.max(ay, by) + R - y0) / cell))
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, R2 = R * R
    for (let j = j0; j <= j1; j++) {
      const py = y0 + j * cell - ay; let k = j * w + i0
      for (let i = i0; i <= i1; i++, k++) {
        const px = x0 + i * cell - ax; let t = (px * dx + py * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t
        const ex = px - dx * t, ey = py - dy * t, d2 = ex * ex + ey * ey; if (d2 > R2) continue
        const d = Math.sqrt(d2) - (ha === hb ? ha : ha + (hb - ha) * t); if (d < v[k]) v[k] = d
      }
    }
  }
}
/** Stamp a filled outline: every cell inside it (by the nonzero rule, so a stroke that laps over itself is still filled) gets the distance to the outline, below 0. */
export function stampFill(g: Grid, ring: Point[], reach: number) {
  const { x0, y0, w, h, cell, v } = g, n = ring.length
  let lo = Infinity, hi = -Infinity; for (const p of ring) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1] }
  const own = makeGrid([x0, y0, x0 + (w - 1) * cell, y0 + (h - 1) * cell], FAR, cell); stampLine(own, ring.concat([ring[0]]), 0, reach)
  for (let j = Math.max(0, Math.ceil((lo - y0) / cell)); j <= Math.min(h - 1, Math.floor((hi - y0) / cell)); j++) {
    const y = y0 + j * cell, hits: [number, number][] = []
    for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; if ((a[1] <= y) !== (b[1] <= y)) hits.push([a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), a[1] <= y ? 1 : -1]) }
    hits.sort((p, q) => p[0] - q[0]); let wind = 0
    for (let q = 0; q + 1 < hits.length; q++) {
      wind += hits[q][1]; if (!wind) continue
      for (let i = Math.max(0, Math.ceil((hits[q][0] - x0) / cell)); i <= Math.min(w - 1, Math.floor((hits[q + 1][0] - x0) / cell)); i++) { const k = j * w + i, d = -Math.min(own.v[k], reach); if (d < v[k]) v[k] = d }
    }
  }
}

/** The outlines at a level: a list of closed rings of points where the grid passes through `level`. Inside (lower) is always on the same hand, so
 *  an outer ring has a positive signedArea() and a hole a negative one. The rim of the grid counts as outside, so every ring closes. */
export function contours(g: Grid, level = 0): Point[][] {
  const { x0, y0, w, h, cell, v } = g, at = (i: number, j: number) => i < 0 || j < 0 || i >= w || j >= h ? FAR : v[j * w + i], W = w + 2
  // every grid edge that the outline crosses has a number; each square joins the edges it touches, going one way round
  const next = new Map<number, number>(), pt = new Map<number, Point>()
  const cross = (i: number, j: number, down: boolean) => {   // the edge from (i,j) to its right neighbour, or to the one below
    const id = ((j + 1) * W + i + 1) * 2 + (down ? 1 : 0)
    if (!pt.has(id)) { const a = at(i, j) - level, b = (down ? at(i, j + 1) : at(i + 1, j)) - level, t = a / (a - b); pt.set(id, down ? [x0 + i * cell, y0 + (j + t) * cell] : [x0 + (i + t) * cell, y0 + j * cell]) }
    return id
  }
  for (let j = -1; j < h; j++) for (let i = -1; i < w; i++) {
    let a, b, c, d
    if (i >= 0 && j >= 0 && i < w - 1 && j < h - 1) { const k = j * w + i; a = v[k] < level; b = v[k + 1] < level; c = v[k + w + 1] < level; d = v[k + w] < level } else { a = at(i, j) < level; b = at(i + 1, j) < level; c = at(i + 1, j + 1) < level; d = at(i, j + 1) < level }
    const m = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0); if (m === 0 || m === 15) continue
    const T = () => cross(i, j, false), R = () => cross(i + 1, j, true), B = () => cross(i, j + 1, false), L = () => cross(i, j, true)
    const go = (p: number, q: number) => next.set(q, p)   // written below with the inside on the left; stored the other way round
    switch (m) {
      case 8: go(L(), T()); break; case 4: go(T(), R()); break; case 2: go(R(), B()); break; case 1: go(B(), L()); break
      case 12: go(L(), R()); break; case 6: go(T(), B()); break; case 3: go(R(), L()); break; case 9: go(B(), T()); break
      case 14: go(L(), B()); break; case 13: go(B(), R()); break; case 11: go(R(), T()); break; case 7: go(T(), L()); break
      case 10: if ((at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4 < level) { go(L(), B()); go(R(), T()) } else { go(L(), T()); go(R(), B()) } break
      case 5: if ((at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4 < level) { go(T(), L()); go(B(), R()) } else { go(T(), R()); go(B(), L()) } break
      default: break
    }
  }
  const rings: Point[][] = []
  for (const start of next.keys()) {
    if (!next.has(start)) continue
    const ring: Point[] = []; let id = start
    while (next.has(id)) { ring.push(pt.get(id)!); const n = next.get(id)!; next.delete(id); id = n }
    if (ring.length > 2) rings.push(ring)
  }
  return rings
}
/** Fingerprints of a grid in blocks, for telling which parts of the picture an edit can have changed: [{ i, j, box, sig }] for blocks where anything is below `under`. */
export function blocks(g: Grid, size: number, under: number): GridBlock[] {
  const out: GridBlock[] = [], n = Math.round(size / g.cell)
  for (let bj = 0; bj * n < g.h; bj++) for (let bi = 0; bi * n < g.w; bi++) {
    let h = 2166136261, any = false
    for (let j = bj * n; j <= Math.min(g.h - 1, (bj + 1) * n); j++) for (let i = bi * n, k = j * g.w + i; i <= Math.min(g.w - 1, (bi + 1) * n); i++, k++) { const v = g.v[k]; if (v < under) { any = true; h = Math.imul(h ^ (v * 256 | 0), 16777619); h ^= h >>> 15 } else h = Math.imul(h ^ 7, 16777619) }
    if (any) out.push({ i: bi, j: bj, box: [g.x0 + bi * size, g.y0 + bj * size, g.x0 + (bi + 1) * size, g.y0 + (bj + 1) * size], sig: String(h >>> 0) })
  }
  return out
}
