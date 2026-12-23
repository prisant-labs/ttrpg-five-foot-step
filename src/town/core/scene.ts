// The scene: everything the styles and the pointer need that follows from the document. Joined water, roads and how they meet, bridges, the corners and
// doors of buildings, every tree of a wood, the footpaths. Worked out the same way every time from the document alone, so a scene made after a
// hundred edits equals one made from the saved file.
// Entries that did not change keep their derived object, which keeps a small edit cheap in a large town.
import { BUILDINGS, WALLS, CROPS } from './kinds'
import { OBJECTS } from './catalog'
import { drain, corners, toWorld, inRect, rad, deg, nearest, boundsOf, growBox, boxesTouch, stream, cellHash, evenly, hashNumbers, inPoly, polyCentroid } from './geometry'
import { waterSteps, buildWater } from './water'
import { roadSteps, buildCrossings } from './roads'
import { outlineOf, boxOf, inShape } from './shapes'
import { sample, FAR } from './grid'
import type { CatalogObject } from './catalog'
import type { Nearest } from './geometry'
import type { Crossing, RoadModel, RoadNet } from './roads'
import type { WaterModel } from './water'
import type { AreaShape, Box, Building, BuildingUse, Crop, DoorSide, Field, FieldEdge, ListName, Point, Roof, Steps, TownDocument, TownEntry, TownObject, Wall, WallKind, WaterStroke, Wood } from './types'

type TreeKind = 'broadleaf' | 'conifer' | 'fruit' | 'willow' | 'shrub'
export interface Tree { id: string; x: number; y: number; r: number; kind: TreeKind; v: number; wood: boolean; i?: number; j?: number; lit?: boolean; sig?: string; src?: TownObject; box?: Box; row?: undefined }
export interface ObjectModel { id: string; kind: string; x: number; y: number; angle: number; scale: number; length: number; depth: number; height: number; colour?: number; row: CatalogObject; src: TownObject; box: Box; sig: string }
export interface Door { x: number; y: number; angle: number; side: DoorSide; outX: number; outY: number }
export type BuiltBuilding = Omit<Building, 'door'> & { use: BuildingUse; temple: boolean; corners: Point[]; ridge: Point[]; door: Door; height: { eaves: number; ridge: number }; chimney: Point | null; src: Building; box: Box; sig: string }
/** How big a field is, where its middle is and which way its rows run. The drawing code works it out once and keeps it on the field. */
export interface FieldSpan { x: number; y: number; R: number; angle: number }
export interface FieldPart { id: string; crop: Crop; rows: number; edge: FieldEdge; area: Point[]; box: Box; smooth: boolean; src: Field; sig: string; rims?: Point[][]; span?: FieldSpan }
export interface Gate { x: number; y: number; angle: number }
export interface WallPart { id: string; kind: WallKind; width: number; height: number; runs: Point[][]; whole: boolean; gates: Gate[]; box: Box; sig: string; line: Point[]; roads: RoadNet; water: WaterModel }
export interface Footpath { id: string; b: BuiltBuilding; pts: Point[] | null; w: number; spot: { x: number; y: number; r: number; big: boolean }; box: Box; sig: string }
export interface Shrub { id: string; x: number; y: number; r: number; sig: string; box?: Box }
export interface Part { box: Box; tall: number; sig: string }
export interface Scene {
  loose?: boolean
  over: Map<string, { list: BuiltBuilding[]; key: string }>
  doc: TownDocument
  size: Point
  water: WaterModel
  roads: RoadNet
  crossings: Crossing[]
  buildings: BuiltBuilding[]
  fields: FieldPart[]
  squares: FieldPart[]
  walls: WallPart[]
  paths: Footpath[]
  trees: Tree[]
  objects: ObjectModel[]
  shrubs: Shrub[]
  roadDist(x: number, y: number): number
  depth(x: number, y: number): number
  builtAt(x: number, y: number, grow?: number, not?: string | null): BuiltBuilding | null
  paved(x: number, y: number): boolean
  onRoad(x: number, y: number): boolean
  parts?: Map<string, Part>
  order?: string[]
}
/** A scene of a few loose things, with no town behind it. */
export type LooseScene = Omit<Scene, 'doc' | 'builtAt' | 'paved' | 'onRoad' | 'roads'> & { roads: Omit<RoadNet, 'grid'> }
/** What a click found. */
export interface Hit { list: ListName; id: string; body?: string[]; crossing?: string }
type Measure = (x: number, y: number) => number
type CoarseRoad = { r: RoadModel; line: Point[] }

const TREE_KIND: Record<string, TreeKind> = { oak: 'broadleaf', pine: 'conifer', apple: 'fruit', willow: 'willow', bush: 'shrub' }
export const WOOD_CELL = 13
const DOOR: Record<DoorSide, number> = { s: 90, n: -90, e: 0, w: 180 }

/** How tall a building stands, in feet: to the eaves and to the ridge. */
export function heightOf(b: { roof: Roof; depth: number; length: number; storeys: number }, use: BuildingUse) {
  const eaves = ({ shed: 8, barn: 14, ruin: 7, mill: 22, granary: 20, smithy: 13, tower: 14 + b.storeys * 8 } as Partial<Record<BuildingUse, number>>)[use] ?? b.storeys * 9 + 3
  return { eaves, ridge: eaves + (b.roof === 'none' ? 0 : Math.min(b.depth, b.length) * .35) }
}
const builtOf = new WeakMap<Building, BuiltBuilding>()
function deriveBuilding(b: Building): BuiltBuilding {
  let d = builtOf.get(b); if (d) return d
  const kind = BUILDINGS[b.kind], use = kind.use, h = ({ s: [0, b.depth / 2], n: [0, -b.depth / 2], e: [b.length / 2, 0], w: [-b.length / 2, 0] } as Record<DoorSide, Point>)[b.door], angle = b.angle + DOOR[b.door], [x, y] = toWorld(b, ...h), a = rad(angle), q = stream('chimney:' + b.id)
  const smokes = b.roof !== 'none' && !['barn', 'shed', 'granary'].includes(use) && !(b.kind === 'temple')
  d = { ...b, use, temple: b.kind === 'temple', corners: corners(b), ridge: [toWorld(b, -b.length / 2, 0), toWorld(b, b.length / 2, 0)], door: { x, y, angle, side: b.door, outX: x + Math.cos(a) * 4, outY: y + Math.sin(a) * 4 }, height: heightOf(b, use), chimney: smokes ? [Math.round((q() - .5) * b.length * .55 * 10) / 10, Math.round((q() < .5 ? -1 : 1) * b.depth * (.08 + q() * .16) * 10) / 10] : null, src: b } as object as BuiltBuilding
  d.box = boundsOf(d.corners); d.sig = [b.id, b.kind, b.x, b.y, b.length, b.depth, b.angle, b.roof, b.storeys, b.door].join(',')
  builtOf.set(b, d); return d
}
/** Buildings by the 64-foot square they stand in, for "is there a building here". */
function indexBuildings(list: BuiltBuilding[]) {
  const S = 64, map = new Map<number, BuiltBuilding[]>()
  for (const b of list) for (let i = Math.floor((b.box[0] - 6) / S); i <= Math.floor((b.box[2] + 6) / S); i++) for (let j = Math.floor((b.box[1] - 6) / S); j <= Math.floor((b.box[3] + 6) / S); j++) { const k = i * 65537 + j; if (!map.has(k)) map.set(k, []); map.get(k)!.push(b) }
  return (x: number, y: number, grow = 0, not: string | null = null) => { for (const b of map.get(Math.floor(x / S) * 65537 + Math.floor(y / S)) || []) if (b.id !== not && inRect(b, x, y, grow)) return b; return null }
}

const memoWoods = new WeakMap<Wood[], { key: string; list: Tree[] }>()
/** Every tree of the woods, before anything is kept clear. A tree belongs to a 13-foot square of the map, so two woods that overlap have the same trees where they do. */
function woodTrees(woods: Wood[], size: Point): Tree[] {
  const key = size.join('x'), old = memoWoods.get(woods); if (old?.key === key) return old.list
  const cells = new Map<number, Tree>(), C = WOOD_CELL
  for (const w of woods) {
    const b = boxOf(w.shape)
    for (let i = Math.max(-1, Math.floor(b[0] / C)); i <= Math.min(Math.ceil(size[0] / C), Math.floor(b[2] / C)); i++) for (let j = Math.max(-1, Math.floor(b[1] / C)); j <= Math.min(Math.ceil(size[1] / C), Math.floor(b[3] / C)); j++) {
      const x = (i + .5 + (cellHash(i, j, 21) - .5) * .8) * C, y = (j + .5 + (cellHash(i, j, 22) - .5) * .8) * C; if (!inShape(w.shape, x, y)) continue
      const k = i * 65537 + j; if (w.op === 'erase') { cells.delete(k); continue }
      const kind = cellHash(i, j, 23) < w.conifer ? 'conifer' : 'broadleaf', r = Math.round((6.6 + cellHash(i, j, 24) * 3.6) * 10) / 10
      cells.set(k, { id: `t${i}:${j}`, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r, kind, v: Math.floor(cellHash(i, j, 25) * 16), wood: true, i, j })
    }
  }
  const list = [...cells.values()]; memoWoods.set(woods, { key, list }); return list
}
const memoOrchard = new WeakMap<Field, Tree[]>()
function orchardTrees(f: Field): Tree[] {
  let l = memoOrchard.get(f); if (l) return l
  l = []; const b = boxOf(f.shape), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], R = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2, n = Math.ceil(R / 21), q = stream('orchard:' + f.id)
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const [x, y] = toWorld({ x: c[0], y: c[1], angle: f.rows }, i * 21 + (q() - .5) * 3, j * 21 + (q() - .5) * 3), r = 5 + q() * 1.6, v = q() * 16 | 0; if ([[5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dy]) => inShape(f.shape, x + dx, y + dy))) l.push({ id: `${f.id}:${i}:${j}`, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: Math.round(r * 10) / 10, kind: 'fruit', v, wood: false }) }
  memoOrchard.set(f, l); return l
}

type ObjectPart = Tree | ObjectModel
const memoObject = new WeakMap<TownObject, ObjectPart>()
/** An object as the styles draw it: a tree becomes a crown, everything else keeps its row of the catalogue. */
function objectPart(o: TownObject): ObjectPart {
  let p = memoObject.get(o); if (p) return p
  const row = OBJECTS[o.kind], kind = TREE_KIND[o.kind]
  if (kind) p = { id: o.id, x: o.x, y: o.y, r: Math.round(row.length / 2 * o.scale * 10) / 10, kind, v: Math.floor(stream('tree:' + o.id)() * 16), wood: false, src: o, sig: [o.id, o.x, o.y, o.scale, kind].join() }
  else { const length = row.length * o.scale, depth = row.depth * o.scale, r = Math.hypot(length, depth) / 2 + 2 * o.scale; p = { id: o.id, kind: o.kind, x: o.x, y: o.y, angle: o.angle, scale: o.scale, length, depth, height: row.height * o.scale, colour: o.colour, row, src: o, box: [o.x - r, o.y - r, o.x + r, o.y + r], sig: [o.id, o.kind, o.x, o.y, o.angle, o.scale, o.colour ?? ''].join() } }
  memoObject.set(o, p); return p
}
const SUNWARD: Point = [-.7986, -.6018]
const memoScene = new WeakMap<TownDocument, Scene>(), memoPath = new WeakMap<BuiltBuilding, { roads: RoadNet; water: WaterModel; d: Footpath }>(), memoShrub = new WeakMap<BuiltBuilding, Shrub[]>(), memoWall = new WeakMap<Wall | Field, WallPart>()
export const buildScene = (doc: TownDocument): Scene => drain(sceneSteps(doc))
/** The same, as a job of small steps: the renderer runs it a few milliseconds at a time. */
export function* sceneSteps(doc: TownDocument): Steps<Scene> {
  if (memoScene.has(doc)) return memoScene.get(doc)!
  const s = yield* build(doc); memoScene.set(doc, s); return s
}
function* build(doc: TownDocument): Steps<Scene> {
  const { size } = doc, water = yield* waterSteps(doc.waters, size), roads = yield* roadSteps(doc.roads, size), crossings = buildCrossings(roads, water); yield
  const buildings = doc.buildings.map(deriveBuilding), builtAt = indexBuildings(buildings)
  const roadDist: Measure = roads.grid ? (x, y) => sample(roads.grid!, x, y) : () => FAR, depth = water.depth
  const fields: FieldPart[] = [], squares: FieldPart[] = []
  for (const f of doc.fields) {
    const paved = CROPS[f.crop].ground === 'paved', area = outlineOf(f.shape as AreaShape), d: FieldPart = { id: f.id, crop: f.crop, rows: f.rows, edge: f.edge, area, box: boxOf(f.shape), smooth: f.shape.type === 'circle' || f.shape.type === 'free', src: f, sig: `${f.id},${f.crop},${f.rows},${f.shape.type},${hashNumbers(area)}` }
    ;(paved ? squares : fields).push(d)
  }
  // the rim of a square, open where a road comes in
  for (const q of squares) { const pts = evenly(q.area.concat([q.area[0]]), 2); q.rims = []; let cur: Point[] = []; for (const p of pts) { if (roadDist(p[0], p[1]) < 1.2) { if (cur.length > 1) q.rims!.push(cur); cur = [] } else cur.push(p) } if (cur.length > 1) q.rims.push(cur) }
  const paved = (x: number, y: number) => squares.some((q) => x > q.box[0] && x < q.box[2] && y > q.box[1] && y < q.box[3] && inPoly(q.area, x, y))

  // walls and hedges, and the edges of fields, each cut open where a road goes through and where there is water
  const walls: WallPart[] = [], ctx = { roads, water }
  const addWall = (id: string, kind: WallKind, line: Point[], closed: boolean, key: Wall | Field) => {
    let w = memoWall.get(key)
    if (!w || w.roads !== roads || w.water !== water || w.kind !== kind) { w = { ...wallRuns(id, kind, line, closed, roadDist, depth), ...ctx }; memoWall.set(key, w) }
    walls.push(w)
  }
  for (const w of doc.walls) addWall(w.id, w.kind, w.line, false, w)
  for (const f of doc.fields) if (f.edge !== 'none') addWall(f.id + ':edge', f.edge === 'wall' ? 'stone' : f.edge, outlineOf(f.shape as AreaShape), true, f)

  yield
  // footpaths: from each door to the nearest road
  const paths: Footpath[] = [], coarse = roads.roads.map((r) => ({ r, line: r.line.filter((_, i) => i % 4 === 0 || i === r.line.length - 1) }))
  for (const b of buildings) {
    if (b.use === 'tower' || b.use === 'ruin') continue
    let p = memoPath.get(b); if (!p || p.roads !== roads || p.water !== water) { p = { roads, water, d: footpath(b, coarse, water) }; memoPath.set(b, p) }
    paths.push(p.d)
  }

  yield
  // trees: those of the woods and orchards keep off roads, roofs, squares and water; one that was placed by hand stays where it was put
  const trees: Tree[] = [], grown = woodTrees(doc.woods, size).concat(doc.fields.flatMap((f) => f.crop === 'orchard' ? orchardTrees(f) : []))
  const kept = new Map<number, Tree>()
  for (const t of grown) { if (roadDist(t.x, t.y) < t.r * .6 || depth(t.x, t.y) > -4 || builtAt(t.x, t.y, t.r * .6) || (squares.length && paved(t.x, t.y))) continue; trees.push(t); if (t.wood) kept.set(t.i! * 65537 + t.j!, t) }
  yield
  // a tree of a wood keeps its highlight only where no other tree stands between it and the sun, so that the wood reads as one mass
  for (const t of trees) {
    if (!t.wood) { t.sig ??= `${t.id},${t.r},${t.kind}`; continue }
    let shaded = false
    for (let i = t.i! - 2; i <= t.i! + 1 && !shaded; i++) for (let j = t.j! - 2; j <= t.j! + 1; j++) { const o = kept.get(i * 65537 + j); if (!o || o === t) continue; const dx = o.x - t.x, dy = o.y - t.y, d = Math.hypot(dx, dy); if (d < t.r * 2.4 && (dx * SUNWARD[0] + dy * SUNWARD[1]) / d > .5) { shaded = true; break } }
    t.lit = !shaded; t.sig = `${t.id},${t.r},${t.kind},${t.lit}`
  }
  yield
  const objects: ObjectModel[] = []
  for (const o of doc.objects) {
    const p = objectPart(o); ((p.row ? objects : trees) as ObjectPart[]).push(p)
  }
  // a shrub or two at the corners of some houses
  const shrubs: Shrub[] = []
  for (const b of buildings) {
    if (!['house', 'barn', 'shed', 'granary'].includes(b.use)) continue
    let l = memoShrub.get(b); if (!l) memoShrub.set(b, l = shrubsBy(b))
    for (const t of l) if (roadDist(t.x, t.y) > t.r + 2 && depth(t.x, t.y) < -3 && !builtAt(t.x, t.y, t.r + 1, b.id) && !(squares.length && paved(t.x, t.y))) shrubs.push(t)
  }
  // which taller neighbours can throw a shadow on a roof
  const over = new Map<string, { list: BuiltBuilding[]; key: string }>()
  for (const b of buildings) { const z = (b.height.eaves + b.height.ridge) / 2, l = buildings.filter((a) => a !== b && a.height.ridge > z + .8 && Math.hypot(a.x - b.x, a.y - b.y) < (a.length + b.length + a.depth + b.depth) / 2 + a.height.ridge - z && (a.x - b.x) * SUNWARD[0] + (a.y - b.y) * SUNWARD[1] > -(a.length + b.length) / 2); if (l.length) over.set(b.id, { list: l, key: l.map((a) => a.sig).join('|') }) }
  return { over, doc, size, water, roads, crossings, buildings, fields, squares, walls, paths, trees, objects, shrubs, roadDist, depth, builtAt, paved, onRoad: (x, y) => roadDist(x, y) < 0 || (squares.length > 0 && paved(x, y)) }
}
function shrubsBy(b: BuiltBuilding): Shrub[] {
  const q = stream('shrubs:' + b.id), out: Shrub[] = []; if (q() > .5) return out
  for (let i = 0, n = 1 + (q() * 2 | 0); i < n; i++) {
    const su = q() < .5 ? -1 : 1, sv = q() < .5 ? -1 : 1, g = 1.8 + q() * 1.5, r = Math.round((1.4 + q() * 1.2) * 10) / 10, [x, y] = toWorld(b, su * (b.length / 2 + g) * (.75 + q() * .25), sv * (b.depth / 2 + g + r * .4))
    if (Math.hypot(x - b.door.outX, y - b.door.outY) > 6) out.push({ id: `${b.id}:s${i}`, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r, sig: `${x.toFixed(1)},${y.toFixed(1)},${r}` })
  }
  return out
}
function footpath(b: BuiltBuilding, coarse: CoarseRoad[], water: WaterModel): Footpath {
  const d = b.door, q = stream('path:' + b.id); let best = null as { edge: number; n: Nearest } | null
  for (const { r, line } of coarse) { if (d.outX < r.box[0] - 90 || d.outX > r.box[2] + 90 || d.outY < r.box[1] - 90 || d.outY > r.box[3] + 90) continue; const n = nearest(line, d.outX, d.outY), edge = n.d - r.hw; if (!best || edge < best.edge) best = { edge, n } }
  let pts = null as Point[] | null
  if (best && best.edge > 2 && best.edge < 80) {
    const { n } = best, fx = Math.cos(rad(d.angle)), fy = Math.sin(rad(d.angle)), k = Math.min(10, best.edge * .5), p0: Point = [d.x, d.y], p1: Point = [d.outX + fx * k, d.outY + fy * k], p2: Point = [n.x, n.y]
    pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12, a = (1 - u) ** 2, w = 2 * u * (1 - u), z = u * u; pts.push([a * p0[0] + w * p1[0] + z * p2[0] + (q() - .5) * .5, a * p0[1] + w * p1[1] + z * p2[1] + (q() - .5) * .5]) }
    if (pts.some(([x, y]) => water.depth(x, y) > -2)) pts = null
  }
  const box = growBox(pts ? boundsOf([...b.corners, ...pts]) : b.box, 12)
  return { id: b.id + ':path', b, pts, w: b.use === 'house' ? 2.2 : 3.2, spot: { x: d.outX, y: d.outY, r: 3.5 + q() * 2.5, big: ['inn', 'tavern', 'shop', 'smithy', 'hall', 'barn'].includes(b.use) }, box, sig: b.sig + (pts ? hashNumbers(pts) : '') }
}
function wallRuns(id: string, kind: WallKind, line: Point[], closed: boolean, roadDist: Measure, depth: Measure): Omit<WallPart, 'roads' | 'water'> {
  const k = WALLS[kind], ring = closed ? line.concat([line[0]]) : line, pts: Point[] = []
  // the corners stay corners: each side is cut up on its own
  for (let i = 1; i < ring.length; i++) { const side = evenly([ring[i - 1], ring[i]], 3); for (let j = i > 1 ? 1 : 0; j < side.length; j++) pts.push(side[j]) }   // one by one: a very long side is too many points to spread
  const open = pts.map(([x, y]) => roadDist(x, y) < k.width / 2 + (kind === 'town' ? 2 : .8) || depth(x, y) > 1), runs: Point[][] = []; let cur: Point[] = []
  pts.forEach((p, i) => { if (open[i]) { if (cur.length > 1) runs.push(cur); cur = [] } else cur.push(p) }); if (cur.length > 1) runs.push(cur)
  const whole = closed && runs.length === 1 && runs[0].length === pts.length
  const gates: Gate[] = []; if (kind === 'town' || kind === 'palisade') for (const r of runs) for (const [e, o] of [[r[0], r[1]], [r.at(-1), r.at(-2)]] as [Point, Point][]) if (Math.hypot(e[0] - pts[0][0], e[1] - pts[0][1]) > 2 && Math.hypot(e[0] - pts.at(-1)![0], e[1] - pts.at(-1)![1]) > 2) gates.push({ x: e[0], y: e[1], angle: deg(Math.atan2(e[1] - o[1], e[0] - o[0])) })
  return { id, kind, width: k.width, height: k.height, runs, whole, gates, box: growBox(boundsOf(ring), k.width), sig: `${id},${kind},${hashNumbers(runs)}`, line }
}

// ---- what is under the pointer ----------------------------------------------------------------------------------------
/** The thing at a point of the map, topmost first: { list, id } with, for water, `body` (every stroke of that river) and, for a road on a bridge, `crossing`.
 *  `reach` is a margin in feet; pass a few pixels divided by the scale. `locked` things are found too. Null for open ground.
 *  lean: in a style where things lean up the map, how far up a point one foot above the ground is drawn. The nearest thing whose drawn body covers the point wins. */
export function hitAt(scene: Scene, x: number, y: number, reach = 2, lean = 0): Hit | null {
  const { doc } = scene, last = <T>(l: T[], f: (item: T) => unknown): T | null => { for (let i = l.length - 1; i >= 0; i--) if (f(l[i])) return l[i]; return null }
  if (lean) {
    let best = null as { y: number; list: ListName; id: string } | null; const look = (list: ListName, q: { id: string; y: number; box: Box }, tall: number, on: (v: number) => boolean) => { if (y > q.box[3] + reach || y < q.box[1] - tall * lean - reach || x < q.box[0] - reach || x > q.box[2] + reach || (best && best.y >= q.y)) return; for (let z = 0; z <= tall; z += 1.5) if (on(y + z * lean)) { best = { y: q.y, list, id: q.id }; return } }
    for (const q of scene.buildings) look('buildings', q, q.height.ridge * .8, (v) => inRect(q, x, v, reach))
    for (const q of scene.objects) look('objects', q, q.height, (v) => inRect({ x: q.x, y: q.y, angle: q.angle, length: q.length, depth: q.depth }, x, v, reach))
    for (const t of scene.trees) if (t.src) look('objects', { id: t.id, y: t.y, box: [t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r] }, t.r * 3, (v) => Math.hypot(t.x - x, t.y - v) < t.r * .8 + reach)
    if (best) return { list: best.list, id: best.id }
  }
  const tr = last(scene.trees, (t) => t.src && Math.hypot(t.x - x, t.y - y) < t.r + reach); if (tr) return { list: 'objects', id: tr.id }
  const o = last(scene.objects, (q) => inRect({ x: q.x, y: q.y, angle: q.angle, length: q.length, depth: q.depth }, x, y, reach)); if (o) return { list: 'objects', id: o.id }
  const b = last(scene.buildings, (q) => inRect(q, x, y, reach)); if (b) return { list: 'buildings', id: b.id }
  const w = last(doc.walls, (q) => nearest(q.line, x, y).d < WALLS[q.kind].width / 2 + reach); if (w) return { list: 'walls', id: w.id }
  const sq = last(doc.fields, (q) => CROPS[q.crop].ground === 'paved' && inShape(q.shape, x, y)); if (sq) return { list: 'fields', id: sq.id }   // a square lies on top of the roads that run into it
  const r = last(scene.roads.order, (q) => x > q.box[0] - q.hw - reach && x < q.box[2] + q.hw + reach && y > q.box[1] - q.hw - reach && y < q.box[3] + q.hw + reach && nearest(q.line, x, y).d < q.hw + reach)
  if (r) { const c = scene.crossings.find((q) => q.road === r.id && nearest(q.line, x, y).d < q.hw + reach); if (c || scene.depth(x, y) < 0) return { list: 'roads', id: r.id, ...(c ? { crossing: c.id } : {}) } }
  if (scene.depth(x, y) > -reach && !scene.water.empty) {
    const body = scene.water.bodies.find((q) => inPoly(q.outer, x, y) && !q.islands.some((h) => inPoly(h, x, y))) ?? scene.water.bodies.find((q) => boxesTouch(growBox(q.box, reach), [x, y, x, y]))
    if (body?.strokes.length) { let best = null as { d: number; id: string } | null; for (const s of scene.water.strokes) if (body.strokes.includes(s.id)) { const d = s.loop && inPoly(s.loop, x, y) ? 0 : nearest(s.line, x, y).d - s.hw; if (!best || d < best.d) best = { d, id: s.id } } return { list: 'waters', id: best!.id, body: body.strokes } }
  }
  const f = last(doc.fields, (q) => inShape(q.shape, x, y)); if (f) return { list: 'fields', id: f.id }
  const t = last(doc.woods, (q) => q.op === 'add' && inShape(q.shape, x, y)); if (t) return { list: 'woods', id: t.id }
  return null
}
/** The trace picture at a point, topmost first. Locked and hidden pictures are passed over unless `all`. */
export function traceAt(doc: TownDocument, x: number, y: number, all = false): string | null { for (let i = doc.traces.length - 1; i >= 0; i--) { const t = doc.traces[i]; if ((all || (!t.locked && !t.hidden)) && inRect(t, x, y)) return t.id } return null }
/** Every thing that lies wholly in a box of feet, for selecting with a drag: [{ list, id }]. */
export function inBox(doc: TownDocument, box: Box): { list: ListName; id: string }[] {
  const out: { list: ListName; id: string }[] = [], put = (list: ListName, o: { id: string }, b: Box) => { if (b[0] >= box[0] && b[1] >= box[1] && b[2] <= box[2] && b[3] <= box[3]) out.push({ list, id: o.id }) }
  for (const o of doc.buildings) put('buildings', o, boundsOf(corners(o)))
  for (const o of doc.objects) { const k = OBJECTS[o.kind]; put('objects', o, boundsOf(corners({ ...o, length: k.length * o.scale, depth: k.depth * o.scale }))) }
  for (const l of ['roads', 'walls', 'waters'] as const) for (const o of doc[l]) if ((o as WaterStroke).op !== 'erase') put(l, o, boundsOf(o.line))
  for (const l of ['fields', 'woods'] as const) for (const o of doc[l]) put(l, o, boxOf(o.shape))
  return out
}
/** The middle of a thing, in feet, for a name or for moving the view to it. */
export function centreOfItem(scene: Scene, id: string): Point | null {
  const b = scene.buildings.find((q) => q.id === id) ?? scene.objects.find((q) => q.id === id) ?? scene.trees.find((q) => q.id === id); if (b) return [b.x, b.y]
  const r = scene.roads.byId.get(id); if (r) return r.line[r.line.length >> 1]
  const s = scene.water.strokes.find((q) => q.id === id); if (s) return s.loop ? polyCentroid(s.loop) : s.line[s.line.length >> 1]
  for (const l of ['fields', 'woods'] as const) { const o = (scene.doc[l] as (Field | Wood)[]).find((q) => q.id === id); if (o) { const bx = boxOf(o.shape); return [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2] } }
  const w = scene.doc.walls.find((q) => q.id === id); return w ? w.line[w.line.length >> 1] : null
}

// ---- what an edit changed ----------------------------------------------------------------------------------------------
/** Every part of the picture with the box it stands in, how tall it is, and a fingerprint of all that its drawing depends on. */
export function partsOf(scene: Scene): Map<string, Part> {
  if (scene.parts) return scene.parts
  const m = new Map<string, Part>(), put = (k: string, id: string, box: Box, tall: number, sig: string) => m.set(k + id, { box, tall, sig })
  put('size', '', [0, 0, ...scene.size], 0, scene.size.join('x'))
  for (const b of scene.water.blocks) put('w', b.i + ':' + b.j, b.box, 10, b.sig)
  for (const r of scene.roads.roads) for (const p of r.parts) put('r', p.id, p.box, 0, p.sig)
  for (const x of scene.crossings) put('x', x.id, x.box, 8, x.sig)
  for (const f of scene.fields) put('f', f.id, f.box, 0, f.sig)
  // a square is drawn over the roads, so a road that enters it changes its rim
  for (const f of scene.squares) put('q', f.id, growBox(f.box, 4), 0, f.sig + scene.roads.roads.filter((r) => boxesTouch(growBox(r.box, r.hw + 4), f.box)).map((r) => r.id + r.width + hashNumbers(r.line)).join(','))
  for (const w of scene.walls) put('l', w.id, w.box, w.height, w.sig)
  for (const p of scene.paths) put('p', p.id, p.box, 0, p.sig)
  for (const b of scene.buildings) put('b', b.id, b.box, b.height.ridge + 8, b.sig)
  for (const o of scene.objects) put('o', o.id, o.box, o.height, o.sig)
  for (const t of scene.trees) put('t', t.id, t.box ??= [t.x - t.r - 1, t.y - t.r - 1, t.x + t.r + 1, t.y + t.r + 1], t.r * 2.5 + 5, t.sig!)
  for (const t of scene.shrubs) put('s', t.id, t.box ??= [t.x - t.r - 1, t.y - t.r - 1, t.x + t.r + 1, t.y + t.r + 1], t.r * 2, t.sig)
  // where one thing lies over another of the same list, the order counts as well
  scene.order = [scene.fields, scene.squares, scene.objects].map((l: { id: string }[]) => l.map((o) => o.id).join())
  return scene.parts = m
}
/** The boxes of feet in which the picture of `b` can differ from the picture of `a`: [{ box, tall }]. */
export function changedBoxes(a: Scene, b: Scene): { box: Box; tall: number }[] {
  const A = partsOf(a), B = partsOf(b), out: { box: Box; tall: number }[] = []
  for (const [k, p] of A) { const q = B.get(k); if (q === p) continue; if (!q || q.sig !== p.sig) { out.push(p); if (q) out.push(q) } }
  for (const [k, q] of B) if (!A.has(k)) out.push(q)
  // the same things in another order: only undoing a deletion can do this, and only things that overlap show it; redraw them all
  a.order!.forEach((o, i) => { if (o !== b.order![i]) { const list = [b.fields, b.squares, b.objects][i], x = o.split(','), y = new Set(b.order![i].split(',')), z = new Set(x), l1 = x.filter((id) => y.has(id)).join(), l2 = b.order![i].split(',').filter((id) => z.has(id)).join(); if (l1 !== l2) for (const f of list) out.push({ box: f.box, tall: (f as ObjectModel).height ?? 0 }) } })
  return out
}
/** A scene that holds only a few things, for drawing what the hand is moving over a picture that is already there. items: [{ list, item }] of buildings and objects. */
export function looseScene(size: Point, items: { list: ListName; item: TownEntry }[]): LooseScene {
  const objects: ObjectModel[] = [], trees: Tree[] = [], buildings: BuiltBuilding[] = []
  for (const { list, item } of items) { if (list === 'buildings') buildings.push(deriveBuilding(item as Building)); if (list === 'objects') { const t = objectPart(item as TownObject); ((t.row ? objects : trees) as ObjectPart[]).push(t) } }
  return { loose: true, size, buildings, objects, trees, shrubs: [], walls: [], paths: [], fields: [], squares: [], crossings: [], roads: { order: [], roads: [], byId: new Map() }, over: new Map(), water: buildWater([], size), roadDist: () => FAR, depth: () => -FAR }
}
