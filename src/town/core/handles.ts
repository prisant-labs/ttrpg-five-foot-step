// Handles: the small marks round a selected thing that a hand can drag. Where they sit on the screen at any zoom, which one is under the pointer, and
// what a drag does. Pure functions of (item, view): the interface draws them and passes the pointer on.
//
//   view = { scale, originX, originY, width, height }   CSS pixels per foot, the feet at the top-left corner, the size in CSS pixels
//   const hs = handlesFor('buildings', inn, view)        [{ role, i, x, y, turn, stem }] in CSS pixels
//   const h = handleAt(hs, px, py)
//   const drag = startHandle('buildings', inn, h, view, px, py)
//   const next = drag(px, py, { shift, alt })            the changed item, ready for e.put(); nothing is stored until the interface does that
import { rad, deg, toLocal, toWorld, tidyAngle, round1, clamp, tidyPoint, segDist, nearest } from './geometry'
import { cornersOf, centreOf, boxOf, outlineOf, turnShape, moveCorner, addCorner, edgeAt } from './shapes'
import { OBJECTS } from './catalog'
import { BUILDING_MIN, BUILDING_MAX } from './kinds'
import type { Building, CircleShape, Drag, DragKeys, Field, FreeShape, Handle, ListName, Point, PolyShape, Rect, RectShape, Road, TownEntry, TownObject, Trace, View, Wall, WaterStroke, Wood } from './types'

export const TURN_OUT = 34      // the turn handle stands this many pixels outside the edge
export const OUT = 7            // the corner handles sit this many pixels outside the corner
export const SMALLEST = 15      // and never closer to the middle than this, so a shed far away can still be turned
export const REACH = 12         // how near the pointer must be
export const SNAP = 15          // degrees, while Shift is held

const toScreen = (v: View, x: number, y: number): Point => [(x - v.originX) * v.scale, (y - v.originY) * v.scale]
const toFeet = (v: View, sx: number, sy: number): Point => [sx / v.scale + v.originX, sy / v.scale + v.originY]

export interface Frame extends Rect { round?: boolean }
// `list` says what `o` is, which the compiler cannot follow from one to the other. So this file says it where it reads a field.
/** The rectangle a thing is turned and sized by, in feet: { x, y, length, depth, angle }, or null for a thing made of points. */
export function frameOf(list: ListName, o: TownEntry): Frame | null {
  if (list === 'buildings' || list === 'traces') return o as Building | Trace
  if (list === 'objects') { const k = OBJECTS[(o as TownObject).kind]; return { x: (o as TownObject).x, y: (o as TownObject).y, angle: (o as TownObject).angle, length: k.length * (o as TownObject).scale, depth: k.depth * (o as TownObject).scale } }
  if ((list === 'fields' || list === 'woods') && (o as Shaped).shape.type === 'rect') return (o as Shaped).shape as RectShape
  if ((list === 'fields' || list === 'woods') && (o as Shaped).shape.type === 'circle') return { x: ((o as Shaped).shape as CircleShape).x, y: ((o as Shaped).shape as CircleShape).y, angle: 0, length: ((o as Shaped).shape as CircleShape).radius * 2, depth: ((o as Shaped).shape as CircleShape).radius * 2, round: true }
  return null
}
type Lined = Road | Wall | WaterStroke
type Shaped = Field | Wood
const LINES = new Set(['roads', 'walls', 'waters'])
const SIGNS = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

/** Every handle of a thing, in CSS pixels. A locked thing has none.
 *  role 'turn'   a round handle on a short stem ([x, y] of `stem` is where it leaves the edge); one for everything that can be turned
 *  role 'corner' resizes from corner i, clockwise from the corner of -length, -depth; `turn` is the angle to draw it and its cursor at
 *  role 'point'  moves point i of a road, a wall, a river, a many-sided or a freehand shape; `end` marks the two ends of a line
 *  role 'add'    a fainter mark in the middle of a side: dragging it adds a point after point i */
export function handlesFor(list: ListName, o: TownEntry, view: View): Handle[] {
  if (o.locked || list === 'names') return []
  const f = frameOf(list, o), out: Handle[] = []
  if (f) {
    const hu = Math.max(f.length / 2 * view.scale, SMALLEST), hv = Math.max(f.depth / 2 * view.scale, SMALLEST), [cx, cy] = toScreen(view, f.x, f.y), a = rad(f.angle), c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): Point => [cx + u * c - v * s, cy + u * s + v * c]
    if (!f.round) {
      // on the side away from the door; on the other side when that would be off the screen
      let sg = -1, p = at(0, sg * (hv + TURN_OUT)); const off = ([x, y]: Point) => x < 12 || y < 12 || x > view.width - 12 || y > view.height - 12
      if (off(p)) { const q = at(0, hv + TURN_OUT); if (!off(q)) { p = q; sg = 1 } }
      out.push({ role: 'turn', i: 0, x: p[0], y: p[1], turn: f.angle, stem: at(0, sg * hv) })
    }
    SIGNS.forEach(([su, sv], i) => { const k = f.round ? Math.SQRT1_2 : 1, p = at(su * (hu * k + OUT), sv * (hv * k + OUT)); out.push({ role: 'corner', i, x: p[0], y: p[1], turn: f.angle }) })
    if (list === 'fields' && !f.round) midpoints(cornersOf((o as Field).shape), true)
    return out
  }
  const pts = LINES.has(list) ? (o as Lined).line : (o as Shaped).shape.type === 'brush' ? [] : ((o as Shaped).shape as PolyShape | FreeShape).points, closed = !LINES.has(list)
  if (!LINES.has(list)) {
    const b = boxOf((o as Shaped).shape), [cx] = toScreen(view, (b[0] + b[2]) / 2, 0), [, top] = toScreen(view, 0, b[1]), [, low] = toScreen(view, 0, b[3]), up = top - TURN_OUT > 12
    out.push({ role: 'turn', i: 0, x: cx, y: up ? top - TURN_OUT : low + TURN_OUT, turn: 0, stem: [cx, up ? top : low] })
  }
  pts.forEach((p, i) => { const [x, y] = toScreen(view, ...p); out.push({ role: 'point', i, x, y, turn: 0, ...(!closed && (i === 0 || i === pts.length - 1) ? { end: true } : {}) }) })
  midpoints(pts, closed)
  if ((o as Partial<Shaped>).shape?.type === 'free') { const ring = outlineOf((o as Shaped).shape as FreeShape), line = ring.concat([ring[0]]); for (const h of out) if (h.role !== 'turn') { const [wx, wy] = toFeet(view, h.x, h.y), at = nearest(line, wx, wy), [x, y] = toScreen(view, at.x, at.y); h.off = [h.x - x, h.y - y]; h.x = x; h.y = y } }
  return out
  function midpoints(p: Point[], ring: boolean) {
    for (let i = 0; i + (ring ? 0 : 1) < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], [x0, y0] = toScreen(view, ...a), [x1, y1] = toScreen(view, ...b); if (Math.hypot(x1 - x0, y1 - y0) > 46) out.push({ role: 'add', i, x: (x0 + x1) / 2, y: (y0 + y1) / 2, turn: deg(Math.atan2(y1 - y0, x1 - x0)) }) }
  }
}
const FIRST: Record<Handle['role'], number> = { turn: 0, corner: 1, point: 1, add: 2 }
/** The handle under the pointer, or null. The nearest wins; where two are equally near, turning wins over sizing and sizing over adding. */
export function handleAt(handles: Handle[], sx: number, sy: number, reach = REACH): Handle | null { let best = null as { h: Handle; d: number } | null; for (const h of handles) { const d = Math.hypot(h.x - sx, h.y - sy) + FIRST[h.role] * 2; if (d <= reach + FIRST[h.role] * 2 && (!best || d < best.d)) best = { h, d } } return best?.h ?? null }

/** Turns a thing about its middle to `angle` degrees. For a shape made of points, by the difference. */
export function turnedTo<T extends TownEntry>(list: ListName, o: T, angle: number): T {
  if ('angle' in o) return { ...o, angle: tidyAngle(angle) }
  if ((o as Shaped).shape) { const by = (o as Shaped).shape.type === 'rect' ? angle - ((o as Shaped).shape as RectShape).angle : angle; return { ...(o as T), shape: turnShape((o as Shaped).shape, by), ...(list === 'fields' ? { rows: tidyAngle((o as Field).rows + by) } : {}) } }
  return o
}
/** Takes hold of a handle at screen point (sx, sy). Returns drag(sx, sy, { shift, alt }), which gives the item as it would be now.
 *  Turning: the thing follows the pointer round its middle and never jumps when it is picked up. Shift snaps to every 15 degrees.
 *  Corner:  the opposite corner stays where it is; Alt keeps the middle there instead (on a rectangular field or wood, Alt frees that corner); Shift keeps the proportions. A trace picture always keeps its
 *           proportions unless Shift is held, an object always keeps them, and a circle grows from its middle.
 *  Point:   moves that corner of a shape or that point of a line. Alt on a corner of a rectangular field lets that one corner go free. */
export function startHandle<T extends TownEntry>(list: ListName, o: T, h: Handle, view: View, sx: number, sy: number): Drag<T> {
  const f = frameOf(list, o), grab = [h.x - sx + (h.off?.[0] ?? 0), h.y - sy + (h.off?.[1] ?? 0)]     // the pointer rarely lands on the exact middle of a handle
  if (h.role === 'turn') {
    const [cx, cy] = toScreen(view, ...(f ? [f.x, f.y] as Point : centreOf((o as Shaped).shape))), from = deg(Math.atan2(sy - cy, sx - cx)), a0 = f ? f.angle : 0
    return (x: number, y: number, { shift }: DragKeys = {}) => { let a = a0 + deg(Math.atan2(y - cy, x - cx)) - from; if (shift) a = Math.round(a / SNAP) * SNAP; return turnedTo(list, o, a) }
  }
  if (h.role === 'corner') {
    const [su, sv] = SIGNS[h.i], k = f!.round ? Math.SQRT1_2 : 1
    // where the corner itself is, as against its handle: the handle sits a little outside, and further out on a small thing
    const [hx, hy] = toScreen(view, ...toWorld(f!, su * f!.length / 2 * k, sv * f!.depth / 2 * k)), off = [hx - h.x, hy - h.y], min = list === 'buildings' ? BUILDING_MIN : 4, max = list === 'buildings' ? BUILDING_MAX : 1e4
    return (x: number, y: number, { shift, alt }: DragKeys = {}) => {
      const [wx, wy] = toFeet(view, x + grab[0] + off[0], y + grab[1] + off[1])
      if (f!.round) return { ...o, shape: { ...(o as Shaped).shape, radius: round1(Math.max(4, Math.hypot(wx - f!.x, wy - f!.y))) } }
      // Alt on the corner of a rectangular field or wood lets that one corner go free, and the shape becomes many-sided
      if (alt && (o as Partial<Shaped>).shape?.type === 'rect') return { ...o, shape: moveCorner((o as Shaped).shape, h.i, wx, wy, true) }
      const anchor = alt ? [f!.x, f!.y] : toWorld(f!, -su * f!.length / 2, -sv * f!.depth / 2), [u, v] = toLocal({ x: anchor[0], y: anchor[1], angle: f!.angle }, wx, wy), t = alt ? 2 : 1
      let L = u * su * t, D = v * sv * t
      const keep = list === 'objects' || (list === 'traces' ? !shift : shift)
      if (keep) { const q = clamp((L * f!.length + D * f!.depth) / (f!.length ** 2 + f!.depth ** 2), Math.max(min / f!.length, min / f!.depth), Math.min(max / f!.length, max / f!.depth)); L = f!.length * q; D = f!.depth * q }
      if (list === 'objects') { const scale = clamp(Math.round((o as TownObject).scale * L / f!.length * 20) / 20, .5, 3), q = scale / (o as TownObject).scale, [ox, oy] = alt ? [(o as TownObject).x, (o as TownObject).y] : toWorld({ x: anchor[0], y: anchor[1], angle: f!.angle }, su * f!.length * q / 2, sv * f!.depth * q / 2); return { ...o, x: round1(ox), y: round1(oy), scale } }
      if (!keep) { L = Math.round(L); D = Math.round(D) }
      L = round1(clamp(L, min, max)); D = round1(clamp(D, min, max))
      const [nx, ny] = alt ? anchor : toWorld({ x: anchor[0], y: anchor[1], angle: f!.angle }, su * L / 2, sv * D / 2), size = { x: round1(nx), y: round1(ny), length: L, depth: D }
      return (o as Partial<Shaped>).shape ? { ...o, shape: { ...(o as Shaped).shape, ...size } } : { ...o, ...size }
    }
  }
  const at = (x: number, y: number) => toFeet(view, x + grab[0], y + grab[1])
  if (LINES.has(list)) return (x: number, y: number) => { const p = tidyPoint(at(x, y)), line = (o as Lined).line.slice(); if (h.role === 'add') line.splice(h.i + 1, 0, p); else line[h.i] = p; return { ...o, line } }
  if (h.role === 'add') return (x: number, y: number) => ({ ...o, shape: addCorner((o as Shaped).shape, h.i, ...at(x, y)) })
  return (x: number, y: number, { alt }: DragKeys = {}) => ({ ...o, shape: moveCorner((o as Shaped).shape, h.i, ...at(x, y), alt) })
}
/** Removes point i of a line or a shape. Null when too few would be left. */
export function withoutPoint<T extends TownEntry>(list: ListName, o: T, i: number): T | null {
  if (LINES.has(list)) return (o as Lined).line.length < 3 ? null : { ...o, line: (o as Lined).line.filter((_, k) => k !== i) }
  const p = ((o as Shaped).shape as PolyShape | FreeShape).points; return !p || p.length < 4 ? null : { ...o, shape: { ...(o as Shaped).shape, points: p.filter((_, k) => k !== i) } }
}
/** Adds a point to a line or a shape where it was double-clicked (feet). Null when the click is further than `reach` feet from it. */
export function withPointAt<T extends TownEntry>(list: ListName, o: T, x: number, y: number, reach = 8): T | null {
  if (LINES.has(list)) { let b = null as { d: number; i: number } | null; for (let i = 0; i + 1 < (o as Lined).line.length; i++) { const d = segDist(x, y, ...(o as Lined).line[i], ...(o as Lined).line[i + 1]); if (!b || d < b.d) b = { d, i } } if (!b || b.d > reach) return null; const line = (o as Lined).line.slice(); line.splice(b.i + 1, 0, tidyPoint([x, y])); return { ...o, line } }
  if (!(o as Partial<Shaped>).shape || (o as Shaped).shape.type === 'brush') return null
  const e = edgeAt((o as Shaped).shape, x, y); return e.d > reach ? null : { ...o, shape: addCorner((o as Shaped).shape, e.after, x, y) }
}
