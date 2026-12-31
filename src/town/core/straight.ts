// Straight roads and water. A road or a stroke of water with `straight: true` runs in straight stretches from point to point, and its corners are sharp.
// Everything here is about those corners: where they are, how a line beside the road turns with them, and how far their tip reaches. A road or a stroke
// without the mark never comes through here, so it keeps the curve that it always had.
import { hypot } from './exact'
import { evenly, nearest, roundLine } from './geometry'
import type { Point } from './types'

/** How far out the tip of a corner reaches, in halves of the width: to where the two edges meet. Where a road all but turns back on itself, that would be a long
 *  spike, so the corner is blunt there. */
const reach = (long: number) => long > 2.1 ? 1.4 / long : 1
/** Less of a turn than about one degree is no corner. */
const TURN = .02

/** One corner of a line: the number of its point, and the way the line runs before and after it, as unit vectors. */
export interface Corner { i: number; a: Point; b: Point }

const way = (p: Point, q: Point): Point => { const l = hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }
const turns = (a: Point, b: Point) => Math.abs(a[0] * b[1] - a[1] * b[0]) > TURN || a[0] * b[0] + a[1] * b[1] < 0

/** The same line in points about `spacing` feet apart. Unlike evenly(), it keeps every point it is given, so no corner is cut. */
export function cornerLine(line: Point[], spacing: number): Point[] {
  const p = line.filter((q, i) => !i || hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) > .05)
  if (p.length < 2) return [line[0], line.at(-1)!]
  const out: Point[] = []; for (let i = 1; i < p.length; i++) out.push(...evenly([p[i - 1], p[i]], spacing).slice(0, -1))
  out.push([...p.at(-1)!]); return out
}
/** The line of a road or a stroke of water as it is drawn: a curve through its points, or straight from one to the next. */
export const drawnLine = (o: { line: Point[]; straight?: boolean }, spacing: number): Point[] => o.straight ? cornerLine(o.line, spacing) : roundLine(o.line, spacing)

/** The corners of a line made by cornerLine(). With `ring`, also the one where a closed line comes back to its first point. */
export function cornersIn(line: Point[], ring = false): Corner[] {
  const out: Corner[] = [], n = line.length
  for (let i = 1; i < n - 1; i++) { const a = way(line[i - 1], line[i]), b = way(line[i], line[i + 1]); if (turns(a, b)) out.push({ i, a, b }) }
  if (ring && n > 3 && hypot(line[0][0] - line[n - 1][0], line[0][1] - line[n - 1][1]) < .5) { const a = way(line[n - 2], line[n - 1]), b = way(line[0], line[1]); if (turns(a, b)) out.push({ i: n - 1, a, b }) }
  return out
}
/** The corner that two roads make where their ends meet, as each of them sees it. Null when the one simply runs on into the other. */
export function cornerBetween(A: Point[], atEnd: boolean, B: Point[], atEndB: boolean): { mine: Corner; other: Corner } | null {
  // the way from the meeting point into each road
  const into = (l: Point[], end: boolean) => end ? way(l.at(-1)!, l.at(-2)!) : way(l[0], l[1]), back = ([x, y]: Point): Point => [-x, -y], a = into(A, atEnd), b = into(B, atEndB)
  if (!turns(back(a), b)) return null
  const seen = (l: Point[], end: boolean, own: Point, its: Point): Corner => end ? { i: l.length - 1, a: back(own), b: its } : { i: 0, a: back(its), b: own }
  return { mine: seen(A, atEnd, a, b), other: seen(B, atEndB, b, a) }
}

/** The way from a corner to its tip, for a line `w` feet to the side: to the right for w above 0. Null where the line turns right back. */
function mitreOf({ a, b }: Corner): { x: number; y: number; long: number; tan: number; right: boolean } | null {
  const dot = a[0] * b[0] + a[1] * b[1], cross = a[0] * b[1] - a[1] * b[0]; if (1 + dot < .02) return null
  const x = -(a[1] + b[1]) / (1 + dot), y = (a[0] + b[0]) / (1 + dot); return { x, y, long: hypot(x, y), tan: Math.abs(cross) / (1 + dot), right: cross > 0 }
}
/** Takes a line that was moved sideways point by point, `wide(i)` feet to the right, and makes its corners sharp. On the outer side the corner goes out to the
 *  tip. On the inner side it comes in, and the points that would lie past it are laid on it, so that the line has as many points as before and no loop.
 *  Without corners it gives back the line as it is. */
export function mitre(out: Point[], line: Point[], wide: (i: number) => number, corners?: Corner[]): Point[] {
  if (!corners?.length) return out
  const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const last = line.length - 1
  corners.forEach((c, k) => {
    const w = wide(c.i), [x, y] = line[c.i], m = mitreOf(c)
    if (!m) { out[c.i] = [x - c.a[1] * w, y + c.a[0] * w]; return }
    if (w > 0 !== m.right) { const q = reach(m.long) * w; out[c.i] = [x + m.x * q, y + m.y * q]; return }
    const want = Math.abs(w) * m.tan, before = c.i ? at[c.i] - (k ? at[corners[k - 1].i] : 0) : Infinity, after = c.i < last ? (k + 1 < corners.length ? at[corners[k + 1].i] : at[last]) - at[c.i] : Infinity
    const t = Math.min(want, before, after), q = want ? t / want * w : 0, tip: Point = [x + m.x * q, y + m.y * q]
    out[c.i] = tip
    for (let j = c.i - 1; j >= 0 && at[c.i] - at[j] < t; j--) out[j] = tip
    for (let j = c.i + 1; j <= last && at[j] - at[c.i] < t; j++) out[j] = tip
  })
  return out
}
/** The tip of each corner of a band `hw` feet to both sides: from the corner itself to the end of the tip. The tip is the ground under circles along that
 *  line whose radius shrinks evenly from hw to 0, which is how the distance grids are given it. */
export function tipsOf(line: Point[], hw: number | ((i: number) => number), corners: Corner[]): [Point, Point][] {
  return corners.flatMap((c): [Point, Point][] => {
    const m = mitreOf(c), [x, y] = line[c.i]; if (!m) return [[[x, y], [x, y]]]      // (one for each corner, so that the two lists can be read side by side)
    const q = reach(m.long) * (typeof hw === 'number' ? hw : hw(c.i)) * (m.right ? -1 : 1); return [[[x, y], [x + m.x * q, y + m.y * q]]]
  })
}
/** The inner side of each corner: the point where the two edges meet, and how sharply they do (the tangent of half the turn). */
export const nooksOf = (line: Point[], hw: number, corners: Corner[]): { x: number; y: number; tan: number }[] => corners.flatMap((c) => { const m = mitreOf(c); if (!m) return []; const q = hw * (m.right ? 1 : -1), [x, y] = line[c.i]; return [{ x: x + m.x * q, y: y + m.y * q, tan: m.tan }] })
/** Is a spot in the tip of a corner? */
export const inTip = (tips: [Point, Point][], hw: number, x: number, y: number): boolean => tips.some((t) => { const n = nearest(t, x, y), long = hypot(t[1][0] - t[0][0], t[1][1] - t[0][1]) || 1; return n.d < hw * (1 - n.s / long) })
