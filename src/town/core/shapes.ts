// The shapes of fields and woods: a rectangle at any angle, a circle, a many-sided shape, a freehand outline, and (for woods) a brush stroke.
// Every function returns a new shape. Points are [x, y] in feet.
import { corners, toLocal, toWorld, rad, clamp, nearest, chaikinRing, tidyLine, tidyPoint, tidyAngle, round1, boundsOf, growBox, inPoly, polyArea, segDist, roundLine, deg } from './geometry'
import type { AreaShape, Box, BrushShape, CircleShape, FreeShape, Point, PolyShape, RectShape, Shape } from './types'

export const SHAPES: { id: AreaShape['type']; name: string }[] = [{ id: 'rect', name: 'Rectangle' }, { id: 'poly', name: 'Many sides' }, { id: 'circle', name: 'Circle' }, { id: 'free', name: 'Freehand' }]
const memo = new WeakMap<Shape, Record<string, unknown>>()
const once = <T>(s: Shape, key: string, f: () => T): T => { let m = memo.get(s); if (!m) memo.set(s, m = {}); return (m[key] ??= f()) as T }

// ---- making a shape -------------------------------------------------------------------------------------------------
/** A rectangle dragged from one corner to the opposite one, with its sides at `angle`. `square` keeps the sides equal. Null while it is too small to keep. */
export function rectFromDrag(x0: number, y0: number, x1: number, y1: number, { angle = 0, square = false }: { angle?: number; square?: boolean } = {}): RectShape | null {
  let [u, v] = toLocal({ x: x0, y: y0, angle }, x1, y1)
  if (square) { const m = Math.max(Math.abs(u), Math.abs(v)); u = Math.sign(u || 1) * m; v = Math.sign(v || 1) * m }
  if (Math.abs(u) < 4 || Math.abs(v) < 4) return null
  const [x, y] = toWorld({ x: x0, y: y0, angle }, u / 2, v / 2); return { type: 'rect', x: round1(x), y: round1(y), length: round1(Math.abs(u)), depth: round1(Math.abs(v)), angle: tidyAngle(angle) }
}
/** A circle dragged from its centre outwards. */
export function circleFromDrag(x0: number, y0: number, x1: number, y1: number): CircleShape | null { const r = Math.hypot(x1 - x0, y1 - y0); return r < 4 ? null : { type: 'circle', x: round1(x0), y: round1(y0), radius: round1(r) } }
/** A many-sided shape from the corners that were clicked, in order. Null with fewer than three corners. */
export function polyFromClicks(points: Point[]): PolyShape | null { const p = points.filter((q, i) => !i || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 1).map(tidyPoint); return p.length < 3 || polyArea(p) < 16 ? null : { type: 'poly', points: p } }
/** A freehand outline from a drag round an area. */
export function freeFromHand(points: Point[]): FreeShape | null { if (points.length < 3) return null; const p = tidyLine(points.concat([points[0]]), 2.5, 6).slice(0, -1); return p.length < 3 || polyArea(p) < 60 ? null : { type: 'free', points: p } }
/** A stroke of the woods brush. A single click is a stroke of one point. */
export const brushFromHand = (points: Point[], width: number): BrushShape => ({ type: 'brush', line: points.length < 2 ? [tidyPoint(points[0])] : tidyLine(points, 2, 6), width })

// ---- reading a shape ------------------------------------------------------------------------------------------------
/** A shape with an outline always gives a ring. */
interface OutlineOf { (s: AreaShape): Point[]; (s: Shape): Point[] | null }
/** The outline as a ring of points: the sharp corners of a rectangle or a many-sided shape, a round line for the others. A brush stroke has none (null). */
export const outlineOf = ((s: Shape) => once(s, 'ring', () => {
  if (s.type === 'rect') return corners(s)
  if (s.type === 'circle') { const n = clamp(Math.round(s.radius), 24, 96); return Array.from({ length: n }, (_, i): Point => [s.x + Math.cos(i / n * Math.PI * 2) * s.radius, s.y + Math.sin(i / n * Math.PI * 2) * s.radius]) }
  if (s.type === 'free') return chaikinRing(s.points, 2)
  return s.type === 'poly' ? s.points : null
})) as OutlineOf
export const brushLine = (s: BrushShape) => once(s, 'line', () => s.line.length < 2 ? s.line : roundLine(s.line, 5))
export const boxOf = (s: Shape): Box => once(s, 'box', () => s.type === 'brush' ? growBox(boundsOf(brushLine(s)), s.width / 2) : boundsOf(outlineOf(s)))
export function centreOf(s: Shape): Point { if (s.type === 'rect' || s.type === 'circle') return [s.x, s.y]; const b = boxOf(s); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] }
export function inShape(s: Shape, x: number, y: number) {
  const b = boxOf(s); if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false
  if (s.type === 'brush') return s.line.length < 2 ? Math.hypot(x - s.line[0][0], y - s.line[0][1]) < s.width / 2 : nearest(brushLine(s), x, y).d < s.width / 2
  return s.type === 'circle' ? Math.hypot(x - s.x, y - s.y) <= s.radius : inPoly(outlineOf(s), x, y)
}
/** The corners a hand can take hold of. A circle and a brush stroke have none. */
export const cornersOf = (s: Shape): Point[] => s.type === 'rect' ? corners(s) : s.type === 'poly' || s.type === 'free' ? s.points : []

// ---- changing a shape -----------------------------------------------------------------------------------------------
export function moveShape(s: Shape, dx: number, dy: number): Shape {
  if (s.type === 'rect' || s.type === 'circle') return { ...s, x: round1(s.x + dx), y: round1(s.y + dy) }
  const m = (p: Point): Point => [round1(p[0] + dx), round1(p[1] + dy)]; return s.type === 'brush' ? { ...s, line: s.line.map(m) } : { ...s, points: s.points.map(m) }
}
/** Turned by `by` degrees about its middle. A circle stays as it is. */
export function turnShape(s: Shape, by: number): Shape {
  if (s.type === 'circle') return s
  if (s.type === 'rect') return { ...s, angle: tidyAngle(s.angle + by) }
  const [cx, cy] = centreOf(s), a = rad(by), c = Math.cos(a), n = Math.sin(a), m = ([x, y]: Point): Point => [round1(cx + (x - cx) * c - (y - cy) * n), round1(cy + (x - cx) * n + (y - cy) * c)]
  return s.type === 'brush' ? { ...s, line: s.line.map(m) } : { ...s, points: s.points.map(m) }
}
/** The same outline as a shape with free corners. A circle becomes twelve corners with a round line through them. */
export function toCorners(s: Shape): PolyShape | FreeShape | BrushShape {
  if (s.type === 'rect') return { type: 'poly', points: corners(s).map(tidyPoint) }
  if (s.type === 'circle') return { type: 'free', points: Array.from({ length: 12 }, (_, i) => tidyPoint([s.x + Math.cos(i / 12 * Math.PI * 2) * s.radius * 1.03, s.y + Math.sin(i / 12 * Math.PI * 2) * s.radius * 1.03])) }
  return s
}
/** Corner `i` moved to a new place. A rectangle stays a rectangle: the opposite corner keeps its place and the sides keep their angle.
 *  With `freely` it becomes a many-sided shape and only that corner moves. */
export function moveCorner(s: Shape, i: number, x: number, y: number, freely = false): Shape {
  if (s.type === 'rect' && !freely) {
    const [fx, fy] = corners(s)[(i + 2) % 4], [u, v] = toLocal({ x: fx, y: fy, angle: s.angle }, x, y), su = i === 0 || i === 3 ? -1 : 1, sv = i < 2 ? -1 : 1, L = Math.max(4, u * su), D = Math.max(4, v * sv)
    const [cx, cy] = toWorld({ x: fx, y: fy, angle: s.angle }, su * L / 2, sv * D / 2); return { ...s, x: round1(cx), y: round1(cy), length: round1(L), depth: round1(D) }
  }
  const t = toCorners(s) as PolyShape | FreeShape; return { ...t, points: t.points.map((p, k) => k === i ? tidyPoint([x, y]) : p) }
}
/** Where a click on the outline would add a corner: { after, x, y, d } with d the distance in feet. */
export function edgeAt(s: Shape, x: number, y: number): { after: number; x: number; y: number; d: number } {
  const p = (toCorners(s) as PolyShape | FreeShape).points; let best = null as { after: number; x: number; y: number; d: number } | null
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], d = segDist(x, y, a[0], a[1], b[0], b[1]); if (!best || d < best.d) best = { after: i, x, y, d } }); return best!
}
/** A corner added after corner `after`. The shape becomes one with free corners. */
export function addCorner(s: Shape, after: number, x: number, y: number): Shape { const t = toCorners(s) as PolyShape | FreeShape, points = t.points.slice(); points.splice(after + 1, 0, tidyPoint([x, y])); return { ...t, points } }
/** A corner taken away. The last three stay (null means it cannot be done). */
export function removeCorner(s: Shape, i: number): Shape | null { const t = toCorners(s) as PolyShape | FreeShape; return t.points.length < 4 ? null : { ...t, points: t.points.filter((_, k) => k !== i) } }
/** The direction of the longest side, in degrees: which way furrows run unless the owner turns them. */
export function longSide(s: Shape) { const p = s.type === 'circle' ? null : (toCorners(s) as PolyShape | FreeShape).points; if (!p) return 0; let best = [0, 0]; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best[0]) best = [l, deg(Math.atan2(b[1] - a[1], b[0] - a[0]))] }); return tidyAngle(best[1]) }
