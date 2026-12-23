// Shared geometry and the seeded stream. Pure functions: no DOM, no drawing, nothing about looks.
// Everything is in feet, x east, y south. Angles are degrees; 0 points east and 90 points south (the screen's own sense).
import { sin, cos, atan2, hypot } from './exact'
import type { Box, Point, Steps } from './types'


export const TAU = Math.PI * 2
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const rad = (d: number) => d * Math.PI / 180
export const deg = (r: number) => r * 180 / Math.PI
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Smallest signed difference a-b of two angles in degrees, in -180..180. */
export const angleDiff = (a: number, b: number) => ((a - b + 540) % 360) - 180

// ---- the seeded stream -------------------------------------------------------------------------------------------
export const hash = (s: unknown) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0 }
/**
 * stream(seed) -> r. r() is a number in [0,1). The same seed always gives the same numbers.
 * r.range(a,b) a float, r.int(a,b) an integer a..b inclusive, r.pick(list), r.chance(p), r.gauss() roughly -1..1 bell.
 * Give every feature its own stream (for example stream('roof:' + building.id)) so that an edit in one place never changes another.
 */
export interface Stream {
  (): number
  range(lo: number, hi: number): number
  int(lo: number, hi: number): number
  pick<T>(list: readonly T[]): T
  chance(p: number): boolean
  gauss(): number
}
export function stream(seed: unknown): Stream {
  let a = hash(seed)
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  r.range = (lo: number, hi: number) => lo + (hi - lo) * r()
  r.int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
  r.pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]
  r.chance = (p: number) => r() < p
  r.gauss = () => (r() + r() + r() - 1.5) / 1.5
  return r
}
/** A smooth value-noise field of one seed: noise(x, y) in 0..1, features about `size` feet wide. Deterministic. */
export function noise2(seed: unknown, size = 40): (x: number, y: number) => number {
  const memo = new Map<number, number>(), base = hash(seed)
  const cell = (i: number, j: number) => { const k = i * 73856093 ^ j * 19349663; let v = memo.get(k); if (v === undefined) { let h = Math.imul(base ^ k, 2246822519); h ^= h >>> 15; h = Math.imul(h, 3266489917); h ^= h >>> 13; v = (h >>> 0) / 4294967296; memo.set(k, v) } return v }
  return (x: number, y: number) => {
    const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, s = fu * fu * (3 - 2 * fu), t = fv * fv * (3 - 2 * fv)
    return lerp(lerp(cell(i, j), cell(i + 1, j), s), lerp(cell(i, j + 1), cell(i + 1, j + 1), s), t)
  }
}

// ---- points, lines and polygons ----------------------------------------------------------------------------------
export const dist = (ax: number, ay: number, bx: number, by: number) => hypot(bx - ax, by - ay)
export const lineLength = (l: Point[]) => l.reduce((n, p, i) => i ? n + hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0, 0)

/** Distance from a point to a segment. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = clamp(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l, 0, 1)
  return hypot(px - (ax + (bx - ax) * t), py - (ay + (by - ay) * t))
}
/** A line of one point gives `d: Infinity` and nothing else. */
export interface Nearest { d: number; x: number; y: number; angle: number; s: number; seg: number }
/** Nearest point on a polyline: { d, x, y, angle (the line's direction there), s (feet along the line), seg (segment index) }. */
export function nearest(line: Point[], x: number, y: number): Nearest {
  let best = { d: Infinity } as Nearest, run = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, len = Math.sqrt(l2)
    const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2, 0, 1), px = ax + (bx - ax) * t, py = ay + (by - ay) * t, d = hypot(x - px, y - py)
    if (d < best.d) best = { d, x: px, y: py, angle: deg(atan2(by - ay, bx - ax)), s: run + t * len, seg: i - 1 }
    run += len
  }
  return best
}
/** The point s feet along a polyline: { x, y, angle }. s is clamped to the line. */
export function pointAt(line: Point[], s: number): { x: number; y: number; angle: number } {
  let run = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], len = hypot(bx - ax, by - ay)
    if (run + len >= s || i === line.length - 1) { const t = len ? clamp((s - run) / len, 0, 1) : 0; return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, angle: deg(atan2(by - ay, bx - ax)) } }
    run += len
  }
  return { x: line[0][0], y: line[0][1], angle: 0 }
}
/** The same line with points about `spacing` feet apart (the first and last points are kept). */
export function resample(line: Point[], spacing: number): Point[] {
  const total = lineLength(line), n = Math.max(1, Math.round(total / spacing)), out: Point[] = []
  for (let i = 0; i <= n; i++) { const p = pointAt(line, total * i / n); out.push([p.x, p.y]) }
  return out
}
/** A smooth line through the control points (Catmull-Rom), resampled to `spacing` feet. Safe to draw with straight segments. */
export function smooth(pts: Point[], spacing = 12): Point[] {
  if (pts.length < 3) return resample(pts, spacing)
  const out: Point[] = [], p = (i: number) => pts[clamp(i, 0, pts.length - 1)]
  for (let i = 0; i < pts.length - 1; i++) {
    const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2), n = Math.max(2, Math.ceil(hypot(c[0] - b[0], c[1] - b[1]) / 4))
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = (u0: number, u1: number, u2: number, u3: number) => .5 * (2 * u1 + (-u0 + u2) * t + (2 * u0 - 5 * u1 + 4 * u2 - u3) * t2 + (-u0 + 3 * u1 - 3 * u2 + u3) * t3)
      out.push([f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])])
    }
  }
  out.push(pts.at(-1)!)
  return resample(out, spacing)
}
/** A line moved sideways by `d` feet (positive = to the right of its direction on screen, which is south when it runs east). Mitred at corners. */
export function offsetLine(line: Point[], d: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = hypot(tx, ty) || 1; tx /= l; ty /= l
    out.push([line[i][0] - ty * d, line[i][1] + tx * d])
  }
  return out
}
export function polyArea(p: Point[]) { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s) / 2 }
export const polyBounds = (p: Point[]): Box => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
export const polyCentroid = (p: Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]
export function inPoly(p: Point[], x: number, y: number) {
  let r = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r
  return r
}
/** Distance from a point to a polygon's outline. */
export function polyEdgeDist(p: Point[], x: number, y: number) { let d = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, segDist(x, y, p[j][0], p[j][1], p[i][0], p[i][1])); return d }
export function hull(pts: Point[]): Point[] {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (l: Point[]) => { const h: Point[] = []; for (const p of l) { while (h.length > 1 && cr(h.at(-2)!, h.at(-1)!, p) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  return half(pts).concat(half(pts.slice().reverse()))
}
/** Segment crossing test. */
export function segCross(a: Point, b: Point, c: Point, d: Point) {
  const o = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}

// ---- rectangles (a building is a rectangle: centre x, y, length along its angle, depth across it) ------------------
/** Anything with a middle that may be turned. */
export interface Placed { x: number; y: number; angle?: number }
/** A placed thing with a size. */
export interface Sized extends Placed { length: number; depth: number }
/** Local (u along length, v across depth) to world, for any rect-like { x, y, angle }. */
export const toWorld = (b: Placed, u: number, v: number): Point => { const a = rad(b.angle || 0), c = cos(a), s = sin(a); return [b.x + u * c - v * s, b.y + u * s + v * c] }
/** World to local (u, v). */
export const toLocal = (b: Placed, x: number, y: number): Point => { const a = rad(b.angle || 0), dx = x - b.x, dy = y - b.y; return [dx * cos(a) + dy * sin(a), dy * cos(a) - dx * sin(a)] }
/** The four corners, clockwise on screen starting at the corner of -length, -depth. `grow` pushes every side out by that many feet. */
export const corners = (b: Sized, grow = 0): Point[] => { const l = b.length / 2 + grow, d = b.depth / 2 + grow; return [[-l, -d], [l, -d], [l, d], [-l, d]].map(([u, v]) => toWorld(b, u, v)) }
/** Is the point inside the rect grown by `grow` feet? */
export function inRect(b: Sized, x: number, y: number, grow = 0) { const [u, v] = toLocal(b, x, y); return Math.abs(u) <= b.length / 2 + grow && Math.abs(v) <= b.depth / 2 + grow }
/** Do two rects overlap once each is grown by `gap / 2` feet? (gap 0 = they may touch.) Separating-axis test. */
export function rectsOverlap(a: Sized, b: Sized, gap = 0) {
  const A = corners(a, gap / 2), B = corners(b, gap / 2)
  for (const R of [a, b]) {
    const t = rad(R.angle || 0)
    for (const [ax, ay] of [[cos(t), sin(t)], [-sin(t), cos(t)]]) {
      const pa = A.map(([x, y]) => x * ax + y * ay), pb = B.map(([x, y]) => x * ax + y * ay)
      if (Math.max(...pa) <= Math.min(...pb) + 1e-9 || Math.max(...pb) <= Math.min(...pa) + 1e-9) return false
    }
  }
  return true
}
/** Does a thick line (a road or river: the polyline plus half its width) touch the rect grown by `grow`? */
export function rectHitsLine(b: Sized, line: Point[], halfWidth: number, grow = 0) {
  const C = corners(b, grow)
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i]
    // a segment is within halfWidth of the rect if an end or the centre-line point nearest any corner is, or it crosses the rect
    for (const [x, y] of C) if (segDist(x, y, ax, ay, bx, by) < halfWidth) return true
    const n = Math.ceil(hypot(bx - ax, by - ay) / 3)
    for (let k = 0; k <= n; k++) if (inRect(b, ax + (bx - ax) * k / n, ay + (by - ay) * k / n, grow + halfWidth)) return true
  }
  return false
}

// ---- added for the town editor -----------------------------------------------------------------------------------
/** Runs a job that works in small steps to its end, and gives its result. The renderer runs the same jobs a few milliseconds at a time. */
export function drain<T>(steps: Steps<T>): T { for (;;) { const s = steps.next(); if (s.done) return s.value } }
/** To a tenth. (The + 0 turns a minus zero into a plain one, as a saved file has it.) */
export const round1 = (v: number) => Math.round(v * 10) / 10 + 0
export const round2 = (v: number) => Math.round(v * 100) / 100
export const tidyPoint = (p: readonly number[]): Point => [round1(p[0]), round1(p[1])]
/** An angle in -180..180, to a tenth of a degree. */
export const tidyAngle = (a: number) => { const v = round1((((a + 180) % 360) + 360) % 360 - 180); return Object.is(v, -0) ? 0 : v === 180 ? -180 : v }
export const growBox = (b: Box, m: number): Box => [b[0] - m, b[1] - m, b[2] + m, b[3] + m]
export const boxesTouch = (a: Box, b: Box) => a[2] >= b[0] && a[0] <= b[2] && a[3] >= b[1] && a[1] <= b[3]
export const joinBox = (a: Box | null, b: Box): Box => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice() as Box
/** The box round a list of points, in one pass. */
export function boundsOf(pts: readonly Point[]): Box { let a = Infinity, b = Infinity, x = -Infinity, y = -Infinity; for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > x) x = p[0]; if (p[1] < b) b = p[1]; if (p[1] > y) y = p[1] } return [a, b, x, y] }
export function signedArea(p: Point[]) { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2 }

/** Corner cutting: `n` rounds. The two ends stay where they are. */
export function chaikin(line: Point[], n: number): Point[] {
  let p = line
  for (let k = 0; k < n; k++) {
    const out: Point[] = [p[0]]
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) }
    out.push(p.at(-1)!); p = out
  }
  return p
}
export function chaikinRing(ring: Point[], n: number): Point[] {
  let p = ring
  for (let k = 0; k < n; k++) { const out: Point[] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } p = out }
  return p
}
/** The same line in evenly spaced points, in one pass (resample() in the older half of this file searches from the start for every point). */
export function evenly(line: Point[], spacing: number): Point[] {
  const total = lineLength(line); if (!(total > 0)) return [line[0].slice() as Point, line.at(-1)!.slice() as Point]
  const n = Math.max(1, Math.round(total / spacing)), step = total / n, out = [line[0].slice() as Point]
  let run = 0, next = step
  for (let i = 1; i < line.length && out.length < n; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], len = hypot(bx - ax, by - ay); if (!len) continue
    while (next <= run + len + 1e-9 && out.length < n) { const t = (next - run) / len; out.push([ax + (bx - ax) * t, ay + (by - ay) * t]); next += step }
    run += len
  }
  out.push(line.at(-1)!.slice() as Point); return out
}
/** Douglas-Peucker: drops the points that lie within `tol` feet of the line without them. */
export function simplify(line: Point[], tol: number): Point[] {
  if (line.length < 3) return line.slice()
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1
  const stack: [number, number][] = [[0, line.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!; let best = -1, bd = tol
    for (let i = a + 1; i < b; i++) { const d = segDist(line[i][0], line[i][1], line[a][0], line[a][1], line[b][0], line[b][1]); if (d > bd) { bd = d; best = i } }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]) }
  }
  return line.filter((_, i) => keep[i])
}
/** What a hand drew, made into a line worth keeping: shakes removed, few points, tenths of a foot. */
export function tidyLine(points: Point[], tol = 1.2, gap = 5): Point[] {
  const thin = [points[0]]
  for (const p of points) if (hypot(p[0] - thin.at(-1)![0], p[1] - thin.at(-1)![1]) >= gap) thin.push(p)
  const last = points.at(-1)!; if (hypot(last[0] - thin.at(-1)![0], last[1] - thin.at(-1)![1]) > .5) thin.push(last)
  let q = thin
  for (let k = 0; k < 2 && q.length > 2; k++) q = q.map((p, i): Point => i && i < q.length - 1 ? [(q[i - 1][0] + p[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + p[1] * 2 + q[i + 1][1]) / 4] : p)
  return simplify(q, tol).map(tidyPoint)
}
/** Points that were clicked one by one, made into a line: every one stays exactly where it was clicked, because each was put there on purpose. Only a second
 *  click on the same spot goes. */
export const clickedLine = (points: Point[]) => points.map(tidyPoint).filter((p, i, l) => !i || hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > .5)
/** The parts of a ring (a closed list of points) that lie in a box, as one ring with straight edges along the box. Fill it, do not stroke it. */
export function clipRing(ring: Point[], box: Box): Point[] {
  const [x0, y0, x1, y1] = box; let src = ring
  for (let side = 0; side < 4; side++) {
    const out: Point[] = [], ax = side < 2 ? 0 : 1, lim = side === 0 ? x0 : side === 1 ? x1 : side === 2 ? y0 : y1, sg = side % 2 ? -1 : 1
    let p = src.at(-1)!, ip = (p ? (p[ax] - lim) * sg >= 0 : false), any = false
    for (const q of src) {
      const iq = (q[ax] - lim) * sg >= 0
      if (ip !== iq) { const t = (lim - p[ax]) / (q[ax] - p[ax]); out.push(ax ? [p[0] + (q[0] - p[0]) * t, lim] : [lim, p[1] + (q[1] - p[1]) * t]); any = true }
      if (iq) out.push(q); else any = true
      p = q; ip = iq
    }
    if (!any && out.length === src.length) continue
    src = out; if (src.length < 3) return []
  }
  return src
}
/** The stretches of a line whose points come within a box: [[from, to], ...] as index pairs, one point longer at each end. */
export function runsIn(line: Point[], box: Box, closed = false): [number, number][] {
  const n = line.length, out: [number, number][] = []; let a = -1
  const seg = (i: number) => { const p = line[i], q = line[(i + 1) % n]; return Math.max(p[0], q[0]) >= box[0] && Math.min(p[0], q[0]) <= box[2] && Math.max(p[1], q[1]) >= box[1] && Math.min(p[1], q[1]) <= box[3] }
  const m = closed ? n : n - 1
  for (let i = 0; i < m; i++) { if (seg(i)) { if (a < 0) a = i } else if (a >= 0) { out.push([a, i]); a = -1 } }
  if (a >= 0) out.push([a, m])
  return out
}
/** Where two segments cross, as [t, u] along each, or null. */
export function crossAt(a: Point, b: Point, c: Point, d: Point): [number, number] | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-9) return null
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null
}
/** Is the ring free of crossings with itself? */
export function ringIsSimple(r: Point[]) {
  const n = r.length
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (crossAt(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return false }
  return true
}
/** A repeatable number 0..1 from three whole numbers: what makes a tuft or a pebble the same in every tile that shows it. */
export function cellHash(i: number, j: number, k = 0) { let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(k + 1 | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** Numbers, or lists of them to any depth. */
export type Numbers = readonly (number | Numbers)[]
/** A short fingerprint of a list of numbers or points, to a hundredth of a foot. */
export function hashNumbers(list: Numbers, h = 2166136261): number { for (const v of list) { if (typeof v === 'number') { h = Math.imul(h ^ Math.round(v * 100), 16777619); h ^= h >>> 13 } else h = hashNumbers(v, h) } return h >>> 0 }
/** A smooth line that passes through every point it is given (centripetal Catmull-Rom, which never loops back on itself), in points about `spacing` feet apart.
 *  This is how a kept road or river line becomes the line on the map, so a point that was snapped to something stays exactly there. */
export function roundLine(line: Point[], spacing = 4): Point[] {
  const p = line.filter((q, i) => !i || hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) > .05)
  if (p.length < 3) return p.length < 2 ? [line[0], line.at(-1)!] : evenly(p, spacing)
  const out: Point[] = [], P = (i: number): Point => i < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : i >= p.length ? [2 * p.at(-1)![0] - p.at(-2)![0], 2 * p.at(-1)![1] - p.at(-2)![1]] : p[i]
  for (let i = 0; i < p.length - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), t1 = Math.sqrt(dist(...a, ...b)) || 1e-3, t2 = t1 + (Math.sqrt(dist(...b, ...c)) || 1e-3), t3 = t2 + (Math.sqrt(dist(...c, ...d)) || 1e-3), n = Math.max(1, Math.ceil(dist(...b, ...c) / 3))
    for (let k = 0; k < n; k++) {
      const t = t1 + (t2 - t1) * k / n, L = (u: Point, v: Point, ta: number, tb: number): Point => [(u[0] * (tb - t) + v[0] * (t - ta)) / (tb - ta), (u[1] * (tb - t) + v[1] * (t - ta)) / (tb - ta)]
      const A1 = L(a, b, 0, t1), A2 = L(b, c, t1, t2), A3 = L(c, d, t2, t3), B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3); out.push(L(B1, B2, t1, t2))
    }
  }
  out.push(p.at(-1)!.slice() as Point); return evenly(out, spacing)
}
