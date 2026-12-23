// Drawing helpers that all three styles share. Everything here draws a part of the map the same way whichever part of it is asked for, so that a picture
// made in pieces equals a picture made in one go: random choices belong to a thing or to a square of the map, never to a view.
import { TAU, clipRing, runsIn, cellHash, growBox, boxesTouch, offsetLine } from '../core/geometry'
import type { RoadModel } from '../core/roads'
import type { Scene } from '../core/scene'
import type { Box, Point } from '../core/types'
import type { CellNumbers, Ctx, DrawView, LineRun } from './types'

export const toWorldSpace = (c: Ctx, view: DrawView) => { const s = view.scale * view.dpr; c.setTransform(s, 0, 0, s, -view.originX * s, -view.originY * s) }
export const rectOf = (view: DrawView, grow = 0): Box => [view.originX - grow, view.originY - grow, view.originX + view.width / view.scale + grow, view.originY + view.height / view.scale + grow]
export const inRectBox = (box: Box, rect: Box) => box[2] >= rect[0] && box[0] <= rect[2] && box[3] >= rect[1] && box[1] <= rect[3]
/** Rings as one path, cut to a box, ready for fill('evenodd'). */
export function ringsPath(c: Ctx, rings: Point[][], rect: Box) { const box = growBox(rect, 20); c.beginPath(); for (const r of rings) { const q = clipRing(r, box); q.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (q.length) c.closePath() } }
/** The outlines themselves, without the edges of the box. */
export function ringsLine(c: Ctx, rings: Point[][], rect: Box) { const box = growBox(rect, 20); c.beginPath(); for (const r of rings) for (const [a, b] of runsIn(r, box, true)) { for (let i = a; i <= b; i++) { const [x, y] = r[i % r.length]; i > a ? c.lineTo(x, y) : c.moveTo(x, y) } } }
export function linePath(c: Ctx, line: Point[], rect: Box) { c.beginPath(); addLine(c, line, rect) }
export function addLine(c: Ctx, line: Point[], rect: Box | null) { for (const [a, b] of rect ? runsIn(line, growBox(rect, 20)) : [[0, line.length - 1]]) for (let i = a; i <= b; i++) i > a ? c.lineTo(line[i][0], line[i][1]) : c.moveTo(line[i][0], line[i][1]) }
/** One value per square of the map: fn(x, y, hash) for each square that reaches into the box, at a point shaken about inside it. */
export function cells(rect: Box, size: number, seed: number, fn: (x: number, y: number, h: CellNumbers, i: number, j: number) => void) {
  for (let j = Math.floor(rect[1] / size); j <= Math.floor(rect[3] / size); j++) for (let i = Math.floor(rect[0] / size); i <= Math.floor(rect[2] / size); i++) fn((i + .12 + .76 * cellHash(i, j, seed)) * size, (j + .12 + .76 * cellHash(i, j, seed + 1)) * size, (n) => cellHash(i, j, seed + 2 + n), i, j)
}
/** The surface of a road, `extra` feet wider (or narrower) than it is. */
export function roadShape(c: Ctx, r: RoadModel, extra: number, rect: Box) {
  const box = growBox(rect, r.hw + 24), n = r.line.length
  for (const [a, b] of runsIn(r.line, box)) {
    let i = a
    while (i < b) {
      if (Math.abs(r.half[i] - r.hw) < 1e-6 && Math.abs(r.half[i + 1] - r.hw) < 1e-6) { let j = i + 1; while (j < b && Math.abs(r.half[j + 1] - r.hw) < 1e-6) j++; c.lineWidth = r.hw * 2 + extra; c.beginPath(); for (let k = i; k <= j; k++) k > i ? c.lineTo(...r.line[k]) : c.moveTo(...r.line[k]); c.stroke(); i = j } else {
        c.beginPath(); let j = i
        for (; j <= b; j++) { const w = r.half[j] + extra / 2, [x, y] = r.line[j]; c.moveTo(x + w, y); c.arc(x, y, w, 0, TAU); if (j > i) { const [px, py] = r.line[j - 1], l = Math.hypot(x - px, y - py) || 1, nx = -(y - py) / l, ny = (x - px) / l, v = r.half[j - 1] + extra / 2; c.moveTo(px + nx * v, py + ny * v); c.lineTo(px - nx * v, py - ny * v); c.lineTo(x - nx * w, y - ny * w); c.lineTo(x + nx * w, y + ny * w); c.closePath() } if (j > i && j < n && Math.abs(r.half[j] - r.hw) < 1e-6) break }
        const f = c.fillStyle; c.fillStyle = c.strokeStyle; c.fill('nonzero'); c.fillStyle = f; i = Math.min(j, b)
      }
    }
  }
}
/** Points every few feet along the runs of a line beside a road: fn(x, y, angle, number). A run of a road says how far along the road it starts (`s`), and
 *  its points and their numbers are counted from the road's start: a side road far back then moves no mark, and one stretch can be redrawn by itself.
 *  Other lines count from the start of each run. Neither depends on the view. */
export function along(runs: LineRun[], every: number, rect: Box, fn: (x: number, y: number, angle: number, number: number) => void) {
  const box = growBox(rect, 6)
  runs.forEach((run, q) => { const from = run.s ?? 0; let k = Math.max(0, Math.ceil((from - every / 2) / every)), s = every / 2 + k * every - from, at = 0; const first = run.s === undefined ? q * 997 : 0; for (let i = 1; i < run.line.length; i++) { const p = run.line[i - 1], n = run.line[i], l = Math.hypot(n[0] - p[0], n[1] - p[1]); while (s <= at + l) { const t = (s - at) / l, x = p[0] + (n[0] - p[0]) * t, y = p[1] + (n[1] - p[1]) * t; if (x > box[0] && x < box[2] && y > box[1] && y < box[3]) fn(x, y, Math.atan2(n[1] - p[1], n[0] - p[0]), k + first); k++; s += every } at += l } })
}
/** A band along a line with a half width for each point, as a ring. */
export function band(line: Point[], half: number[], extra = 0) { const L: Point[] = [], R: Point[] = []; line.forEach((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = half[i] + extra; L.push([p[0] + nx * w, p[1] + ny * w]); R.push([p[0] - nx * w, p[1] - ny * w]) }); return { left: L, right: R, ring: L.concat(R.slice().reverse()) } }
export const sorted = <T extends { y: number; id: string }>(list: T[]) => list.slice().sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1))
export const reaches = (scene: Scene, box: Box, tall: number, rect: Box) => inRectBox(growBox(box, tall), rect)
export { offsetLine, boxesTouch }
