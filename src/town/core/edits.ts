// The things a hand does to a town, as functions that make new entries or change the store in one step.
import { BUILDINGS, WOODS } from './kinds'
import { OBJECTS } from './catalog'
import { roadWidth, roadFrom } from './roads'
import { waterFrom } from './water'
import { nearest, boundsOf, growBox, round1, tidyAngle, tidyLine, lineLength, deg, corners, rad } from './geometry'
import { moveShape, longSide } from './shapes'
import { drawnLine } from './straight'
import type { Sized } from './geometry'
import type { Store } from './store'
import type { Box, Building, BuildingKind, Crop, DoorSide, Field, FieldEdge, ListName, ObjectKind, Point, Rect, Road, Roof, Shape, TownDocument, TownEntry, TownLists, TownName, TownObject, Trace, Wall, WallKind, Wood, WoodMix } from './types'
type Placing = { x: number; y: number; angle: number; length: number; depth: number; door: DoorSide }

export interface NearRoad { id: string; x: number; y: number; d: number; angle: number }
const lines = new WeakMap<Road, { line: Point[]; box: Box; hw: number }>()
const lineFor = (r: Road) => { let l = lines.get(r); if (!l) { const line = drawnLine(r, 6); lines.set(r, l = { line, box: boundsOf(line), hw: roadWidth(r) / 2 }) } return l }
/** The nearest road to a point: { id, x, y, d } with d the feet to its edge, or null when none is within `reach`. */
export function nearestRoad(doc: TownDocument, x: number, y: number, reach = 110): NearRoad | null {
  let best = null as NearRoad | null
  for (const r of doc.roads) { const { line, box, hw } = lineFor(r), b = growBox(box, reach + hw); if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; const n = nearest(line, x, y), d = n.d - hw; if (d <= reach && (!best || d < best.d)) best = { id: r.id, x: n.x, y: n.y, d, angle: n.angle } }
  return best
}
const DOOR: Record<DoorSide, number> = { s: 90, n: -90, e: 0, w: 180 }
/** The angle that turns a building so that its door looks at the nearest road, or null when no road is near. */
export function facingAngle(doc: TownDocument, b: { x: number; y: number; door?: DoorSide }, reach = 110): number | null {
  const r = nearestRoad(doc, b.x, b.y, reach); if (!r) return null
  const [dx, dy] = [r.x - b.x, r.y - b.y], out = Math.hypot(dx, dy) < 1 ? r.angle + 90 : deg(Math.atan2(dy, dx)); return tidyAngle(Math.round(out - DOOR[b.door ?? 's']))
}
/** The building turned to its nearest road, and moved back when it would stand on it. The same building when no road is near. */
export function faceRoad<T extends Placing>(doc: TownDocument, b: T, { reach = 110, clear = true }: { reach?: number; clear?: boolean } = {}): T {
  const angle = facingAngle(doc, b, reach); if (angle === null) return b
  const o = { ...b, angle }; if (!clear) return o
  const r = nearestRoad(doc, b.x, b.y, reach)!, deep = (o.door === 'e' || o.door === 'w' ? o.length : o.depth) / 2, gap = r.d - deep; if (gap >= 3) return o
  const a = rad(angle + DOOR[o.door]), by = 4 - gap; return { ...o, x: round1(o.x - Math.cos(a) * by), y: round1(o.y - Math.sin(a) * by) }
}
/** A new building of a kind, ready to add. It faces the nearest road unless `free`. No id yet: give it one with e.newId(kind). */
export function newBuilding(doc: TownDocument, kind: BuildingKind, x: number, y: number, { free = false, angle = 0, roof, storeys }: { free?: boolean; angle?: number; roof?: Roof; storeys?: number } = {}): Omit<Building, 'id'> {
  const k = BUILDINGS[kind], b: Omit<Building, 'id'> = { kind, x: round1(x), y: round1(y), length: k.length, depth: k.depth, angle: tidyAngle(angle), roof: roof && k.roof !== 'none' ? roof : k.roof, storeys: storeys ?? k.storeys, door: 's' }
  return free ? b : faceRoad(doc, b)
}
export const newObject = (kind: ObjectKind, x: number, y: number, { angle = 0, scale = 1 }: { angle?: number; scale?: number } = {}): Omit<TownObject, 'id'> => { if (!OBJECTS[kind]) throw new Error('There is no object ' + kind); return { kind, x: round1(x), y: round1(y), angle: tidyAngle(angle), scale } }
export const newField = (shape: Shape, crop: Crop = 'wheat', edge: FieldEdge = 'none'): Omit<Field, 'id'> => ({ shape, crop, edge, rows: longSide(shape) })
export const newWood = (shape: Shape, mix: WoodMix = 'mixed', op: Wood['op'] = 'add'): Omit<Wood, 'id'> => ({ shape, op, conifer: WOODS[mix].conifer })
export function newWall(points: Point[], kind: WallKind): Omit<Wall, 'id'> | null { const line = tidyLine(points, 1, 5); return lineLength(line) < 8 ? null : { kind, line } }
export { roadFrom as newRoad, waterFrom as newWater }
/** A picture to trace, in the middle of (x, y), `length` feet wide. src is a data: address, so that the town stays one file. */
export const newTrace = (src: string, pixels: readonly number[], x: number, y: number, length: number, name = 'Picture'): Omit<Trace, 'id'> => ({ name, src, x: round1(x), y: round1(y), length: round1(length), depth: round1(length * pixels[1] / pixels[0]), angle: 0, opacity: .55 })
/** Sets the true size of a trace picture: the distance between two points on it (feet as it lies now) is really `feet`. The first point stays where it is. */
export function scaleTrace<T extends Rect>(t: T, a: Point, b: Point, feet: number): T { const now = Math.hypot(b[0] - a[0], b[1] - a[1]); if (now < .5 || !(feet > 0)) return t; const k = feet / now; return { ...t, x: round1(a[0] + (t.x - a[0]) * k), y: round1(a[1] + (t.y - a[1]) * k), length: round1(t.length * k), depth: round1(t.depth * k) } }

/** The entry moved by (dx, dy) feet. Works for every list. A name that belongs to something moves with it and has no place of its own. */
export function moved<T extends object>(o: T, dx: number, dy: number): T {
  if ((o as Partial<Field>).shape) return { ...o, shape: moveShape((o as object as Field).shape, dx, dy) }
  if ((o as Partial<Road>).line) return { ...o, line: (o as object as Road).line.map((p) => [round1(p[0] + dx), round1(p[1] + dy)]) }
  return 'x' in o ? { ...o, x: round1((o as object as Building).x + dx), y: round1((o as object as Building).y + dy) } : o
}
const each = (doc: TownDocument, ids: readonly string[], fn: (list: ListName, o: TownEntry) => void) => { for (const list of ['roads', 'waters', 'buildings', 'woods', 'fields', 'walls', 'objects', 'names', 'traces'] as ListName[]) for (const o of doc[list]) if (ids.includes(o.id)) fn(list, o) }
/** The move that is as near to (dx, dy) as it can be while the middle of every building, object and name stays on the map: off the map nothing is drawn, so it would be lost.
 *  Together the things keep their places to one another. A road, a river, a field and a trace picture may go over the edge. */
export function moveOnMap([w, h]: Point, items: readonly TownEntry[], dx: number, dy: number): Point {
  const at = items.flatMap((o): Point[] => 'x' in o && !('src' in o) && o.x !== undefined && o.y !== undefined ? [[o.x, o.y]] : [])
  const held = (d: number, i: 0 | 1, size: number) => { const v = at.map((p) => p[i]), lo = -Math.min(...v), hi = size - Math.max(...v); return lo > hi ? d : Math.min(hi, Math.max(lo, d)) }
  return at.length ? [held(dx, 0, w), held(dy, 1, h)] : [dx, dy]
}
/** Moves things, in one step. Locked things stay. */
export const moveItems = (store: Store, ids: readonly string[], dx: number, dy: number) => store.edit(ids.length > 1 ? `Move ${ids.length} things` : 'Move', (e) => each(store.doc, ids, (list, o) => { if (!o.locked) e.put(list, moved(o, dx, dy)) }))
/** Removes things and the names that belong to them, in one step. Locked things stay unless `force`. */
export const removeItems = (store: Store, ids: readonly string[], { force = false }: { force?: boolean } = {}) => store.edit(ids.length > 1 ? `Delete ${ids.length} things` : 'Delete', (e) => each(store.doc, ids, (list, o) => { if ((force || !o.locked) && e.get(list, o.id)) e.remove(list, o.id) }))
/** Copies things, (dx, dy) feet away, in one step. Returns the new ids. The name of a place is not copied, because there is only one of it. */
export function copyItems(store: Store, ids: readonly string[], dx = 14, dy = 14): string[] { const out: string[] = []; store.edit(ids.length > 1 ? `Copy ${ids.length} things` : 'Copy', (e) => each(store.doc, ids, (list, o) => { if (list === 'names' && (o as TownName).of) return; const { locked, ...rest } = o; void locked; const c = { ...moved(rest, dx, dy), id: e.newId((o as Road).kind ?? list.slice(0, -1)) }; e.add(list, c as TownEntry); out.push(c.id) })); return out }
/** Changes one thing, in one step. */
export const changeItem = <L extends ListName>(store: Store, list: L, id: string, change: Partial<TownLists[L]>, label = 'Change') => store.edit(label, (e) => { const o = e.get(list, id); if (o) { const next = { ...o, ...change }; for (const k of Object.keys(change)) if (change[k as keyof typeof change] === undefined) delete (next as Record<string, unknown>)[k]; e.put(list, next) } })
/** Writes, changes or (with no text) removes the name of a thing. */
export const nameItem = (store: Store, id: string, text: string) => store.edit(text ? 'Name' : 'Remove the name', (e) => { const n = e.doc.names.find((q) => q.of === id); if (!text) { if (n) e.remove('names', n.id) } else if (n) e.put('names', { ...n, text }); else e.add('names', { id: e.newId('name'), text, of: id }) })
/** The boxes that two buildings share, for a warning: ids of the buildings that `b` would overlap. */
export function overlaps(doc: TownDocument, b: Sized & { id?: string }): string[] { const A = corners(b); return doc.buildings.filter((o) => o.id !== b.id && Math.hypot(o.x - b.x, o.y - b.y) < (Math.hypot(o.length, o.depth) + Math.hypot(b.length, b.depth)) / 2 && hit(A, corners(o))).map((o) => o.id) }
function hit(A: Point[], B: Point[]) { for (const P of [A, B]) for (let i = 0; i < 2; i++) { const nx = P[i + 1][1] - P[i][1], ny = P[i][0] - P[i + 1][0], a = A.map(([x, y]) => x * nx + y * ny), b = B.map(([x, y]) => x * nx + y * ny); if (Math.max(...a) <= Math.min(...b) + 1e-6 || Math.max(...b) <= Math.min(...a) + 1e-6) return false } return true }
