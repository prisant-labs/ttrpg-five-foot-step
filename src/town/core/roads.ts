// Roads: four kinds, how they meet, and how they cross water. Pure functions on data.
//
// A road is kept as a few points. buildRoads() works out everything the styles need: the smooth line, the width along it, which surface lies on top where
// two roads meet, and the stretches where a line drawn along the road (a kerb, a rut) must stop because another road's surface is there.
import { hypot } from './exact'
import { ROADS } from './kinds'
import { drain, roundLine, evenly, tidyLine, clickedLine, tidyPoint, nearest, lineLength, boundsOf, growBox, joinBox, boxesTouch, smoothstep, lerp, hashNumbers } from './geometry'
import { makeGrid, stampLine, FAR } from './grid'
import { cornerBetween, cornersIn, drawnLine, inTip, mitre, tipsOf } from './straight'
import type { Grid } from './grid'
import type { Corner } from './straight'
import type { WaterModel } from './water'
import type { Box, Point, Road, RoadKind, Steps } from './types'

export const STEP = 2, TAPER = 30
export const roadWidth = (r: { kind: RoadKind; width?: number }) => r.width ?? ROADS[r.kind].width

/** Where a new road would join: the road, which part of it, the point, and how near it was. */
export interface Snap { road: string; at: 'start' | 'end' | 'side'; x: number; y: number; d: number }
/** Where a road that is being drawn would join another: near an end it takes that end, otherwise the nearest point of the middle line. Null when nothing is near.
 *  `reach` is how far past the other road's edge the join still takes hold. */
export function snapToRoad(roads: Road[], x: number, y: number, reach = 10, skip: string | null = null): Snap | null {
  let best = null as Snap | null
  for (const r of roads) {
    if (r.id === skip) continue
    const line = drawnLine(r, 4), hw = roadWidth(r) / 2, b = growBox(boundsOf(line), hw + reach); if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue
    for (const [at, e] of [['start', line[0]], ['end', line.at(-1)]] as [Snap['at'], Point][]) { const d = hypot(e[0] - x, e[1] - y); if (d < hw + reach && (!best || d - 6 < best.d)) best = { road: r.id, at, x: e[0], y: e[1], d: d - 6 } }
    const n = nearest(line, x, y); if (n.d < hw + reach && (!best || n.d < best.d)) best = { road: r.id, at: 'side', x: n.x, y: n.y, d: n.d }
  }
  return best
}
/** The entry for a finished stroke of the hand: tidied, with both ends joined to a road that is near. `clicked` says that the points were clicked one by
 *  one; then none of them moves, except an end that joins a road. `straight` keeps the line straight between them. */
export function roadFrom(points: Point[], kind: RoadKind, roads: Road[] = [], { width, reach = 10, clicked = false, straight = false }: { width?: number; reach?: number; clicked?: boolean; straight?: boolean } = {}): Omit<Road, 'id'> | null {
  let line = clicked ? clickedLine(points) : tidyLine(points, 1.2, 5)
  if (line.length < 2) return null
  const a = snapToRoad(roads, ...line[0], reach), b = snapToRoad(roads, ...line.at(-1)!, reach)
  // points of the stroke that lie on the other road's surface, just before the join, are dropped, so the join does not hook
  const drop = (s: Snap | null, fromStart: boolean) => { if (!s) return; const o = roads.find((r) => r.id === s.road)!, hw = roadWidth(o) / 2 + 4; if (clicked) { line[fromStart ? 0 : line.length - 1] = [s.x, s.y]; return } while (line.length > 2) { const p = fromStart ? line[0] : line.at(-1)!; if (hypot(p[0] - s.x, p[1] - s.y) > hw) break; if (fromStart) line.shift(); else line.pop() } if (fromStart) line.unshift([s.x, s.y]); else line.push([s.x, s.y]) }
  drop(a, true); drop(b, false)
  line = clicked ? clickedLine(line) : line.map(tidyPoint); return line.length < 2 || lineLength(line) < 8 ? null : { kind, line, ...(straight ? { straight } : {}), ...(width && width !== ROADS[kind].width ? { width } : {}) }
}

export interface Run { line: Point[]; s: number }
export interface RoadPart { id: string; box: Box; sig: string }
export interface RoadEnd { with: string; width: number; kind: RoadKind }
/** One road as it is drawn. */
export interface RoadModel {
  id: string
  kind: RoadKind
  src: Road
  n: number
  width: number
  hw: number
  rank: number
  line: Point[]
  ends: { start: RoadEnd | null; end: RoadEnd | null }
  length: number
  box: Box
  /** Half the width at each point of the line. */
  half: number[]
  /** Which surface lies on top: the higher covers the lower. */
  level: number
  hidden(x: number, y: number, mouths: boolean): boolean
  side(off: number, mouths: boolean): Run[]
  sides?: Map<string, Run[]>
  /** The sharp corners of a straight road, also the one with a road that its end meets. A road of curves has none. */
  corners?: Corner[]
  tips?: [Point, Point][]
  parts: RoadPart[]
}
export interface RoadNet {
  roads: RoadModel[]
  order: RoadModel[]
  grid: Grid | null
  byId: Map<string, RoadModel>
  /** The outline of all roads together at so many feet from their edges. The drawing code works it out once and keeps it here. */
  verge?: Map<number, Point[][]>
}
const memo = new WeakMap<Road[], Map<string, RoadNet>>()
export const buildRoads = (list: Road[], size: Point): RoadNet => drain(roadSteps(list, size))
export function* roadSteps(list: Road[], size: Point): Steps<RoadNet> { const key = size.join('x'); let per = memo.get(list); if (!per) memo.set(list, per = new Map()); if (!per.has(key)) per.set(key, yield* build(list, size)); return per.get(key)! }

function* build(list: Road[], size: Point): Steps<RoadNet> {
  const roads = list.map((r, n) => { const width = roadWidth(r), line = drawnLine(r, STEP); return { id: r.id, kind: r.kind, src: r, n, width, hw: width / 2, rank: ROADS[r.kind].rank, line, ends: { start: null, end: null } } as object as RoadModel })
  const used = new Set<string>(), met: { A: RoadModel; ea: 'start' | 'end'; B: RoadModel; eb: 'start' | 'end' }[] = []
  // two roads that run on into one another at their ends are rounded as one line, so the join does not kink, and their widths run into one another
  for (let i = 0; i < roads.length; i++) for (let j = i + 1; j < roads.length; j++) for (const ea of ['start', 'end'] as const) for (const eb of ['start', 'end'] as const) {
    const A = roads[i], B = roads[j], pa = ea === 'end' ? A.src.line.at(-1)! : A.src.line[0], pb = eb === 'end' ? B.src.line.at(-1)! : B.src.line[0]
    if (used.has(A.id + ea) || used.has(B.id + eb) || hypot(pa[0] - pb[0], pa[1] - pb[1]) > 3) continue
    used.add(A.id + ea); used.add(B.id + eb)
    const mean = (A.width + B.width) / 2; A.ends[ea] = { with: B.id, width: mean, kind: B.kind }; B.ends[eb] = { with: A.id, width: mean, kind: A.kind }
    // a straight road keeps its line, and so does whatever it meets there: the two make a corner
    if (A.src.straight || B.src.straight) { if (hypot(pa[0] - pb[0], pa[1] - pb[1]) < .5) met.push({ A, ea, B, eb }); continue }
    const first = ea === 'end' ? A.src.line : A.src.line.slice().reverse(), second = eb === 'start' ? B.src.line : B.src.line.slice().reverse()
    const k = 3, tailA = first.slice(-k - 1), headB = second.slice(0, k + 1), joint = roundLine(tailA.concat(headB.slice(1)), STEP), at = first.at(-1)!
    let m = 0, bd = Infinity; joint.forEach((p, q) => { const d = hypot(p[0] - at[0], p[1] - at[1]); if (d < bd) { bd = d; m = q } })
    // only the last stretch of each line is replaced by the shared curve
    const blend = (R: RoadModel, end: 'start' | 'end', part: Point[]) => { const L = end === 'end' ? R.line : R.line.slice().reverse(), q = part[0]; let c = 0, cd = Infinity; L.forEach((p, z) => { const d = hypot(p[0] - q[0], p[1] - q[1]); if (d < cd) { cd = d; c = z } }); const out = evenly(L.slice(0, c).concat(part), STEP); R.line = end === 'end' ? out : out.reverse() }
    blend(A, ea, joint.slice(0, m + 1)); blend(B, eb, joint.slice(m).reverse())
  }
  for (const r of roads) if (r.src.straight) r.corners = cornersIn(r.line)
  for (const { A, ea, B, eb } of met) { const c = cornerBetween(A.line, ea === 'end', B.line, eb === 'end'); if (c) for (const [R, own] of [[A, c.mine], [B, c.other]] as [RoadModel, Corner][]) { R.corners ??= []; if (own.i) R.corners.push(own); else R.corners.unshift(own) } }
  yield
  for (const r of roads) {
    const n = r.line.length, K = Math.min(Math.round(TAPER / STEP), n - 1)
    r.length = lineLength(r.line); r.box = boundsOf(r.line)
    r.half = new Array<number>(n).fill(r.hw)
    for (let i = 0; i <= K; i++) { if (r.ends.start) r.half[i] = Math.min(9e9, lerp(r.ends.start.width / 2, r.half[i], smoothstep(0, 1, i / K))); if (r.ends.end) r.half[n - 1 - i] = lerp(r.ends.end.width / 2, r.half[n - 1 - i], smoothstep(0, 1, i / K)) }
    if (!r.corners?.length) { delete r.corners; continue }
    r.tips = tipsOf(r.line, (i) => r.half[i], r.corners); r.box = joinBox(r.box, tipBox(r.tips, r.hw))
  }
  // which surface lies on top: a road that ends on another goes under it; where both run on, the greater kind covers the lesser
  const under = roads.map(() => new Set<number>()), near = roads.map((): RoadModel[] => [])
  for (const a of roads) for (const b of roads) {
    if (a === b || !boxesTouch(growBox(a.box, a.hw + 4), growBox(b.box, b.hw + 4))) continue
    near[a.n].push(b)
    // (a broad road that ends on a much narrower one stays on top, or its rounded end would stick out behind)
    for (const e of ['start', 'end'] as const) { if (a.ends[e]) continue; const p = e === 'end' ? a.line.at(-1)! : a.line[0], q = nearest(b.line, p[0], p[1]); if (q.d < b.hw + 1 && !(b.ends.start?.with === a.id || b.ends.end?.with === a.id)) { if (a.hw < b.hw * 1.3) under[a.n].add(b.n); else under[b.n].add(a.n) } }
  }
  const order: RoadModel[] = [], left = new Set(roads.map((r) => r.n))
  while (left.size) {
    const free = [...left].filter((n) => ![...left].some((m) => m !== n && under[m].has(n)))      // nothing still waiting must lie under it
    const pick = (free.length ? free : [...left]).sort((a, b) => roads[a].rank - roads[b].rank || a - b)[0]
    left.delete(pick); order.push(roads[pick])
  }
  order.forEach((r, i) => { r.level = i })
  // the stretches where a line along the road shows: `over` leaves out what another road's surface covers, `kerb` also what lies in the mouth of a side road
  for (const r of roads) {
    const others = near[r.n]
    r.hidden = (x, y, mouths) => { for (const o of others) { if ((!mouths && o.level < r.level) || r.ends.start?.with === o.id || r.ends.end?.with === o.id) continue; if (x < o.box[0] - o.hw || x > o.box[2] + o.hw || y < o.box[1] - o.hw || y > o.box[3] + o.hw) continue; if (nearest(o.line, x, y).d < o.hw - (mouths ? .4 : 0) || o.tips && inTip(o.tips, o.hw, x, y)) return true } return false }
    r.side = (off, mouths) => { const key = off + (mouths ? 'm' : ''); r.sides ??= new Map(); if (!r.sides.has(key)) r.sides.set(key, openRuns(mitre(beside(r, off), r.line, (i) => asideBy(r, off, i), r.corners), r, mouths, near[r.n].length > 0)); return r.sides.get(key)! }
    // the road in stretches of about 60 feet, each with a fingerprint of all that its picture depends on, so that an edit redraws one stretch and not the whole road
    r.parts = []
    for (let i = 0, k = 0; i < r.line.length - 1; i += 30, k++) {
      const line = r.line.slice(i, i + 31), tips = r.tips?.filter((_, q) => r.corners![q].i >= i && r.corners![q].i <= i + 30), box = growBox(tips?.length ? joinBox(boundsOf(line), tipBox(tips, r.hw)) : boundsOf(line), r.hw + 2), met = others.filter((o) => boxesTouch(box, growBox(o.box, o.hw + 2)))
      const by = met.map((o) => o.id + (o.level < r.level ? '<' : '>') + o.width + hashNumbers(o.line.filter((p) => Math.abs(p[0] - (box[0] + box[2]) / 2) < 90 + o.hw && Math.abs(p[1] - (box[1] + box[3]) / 2) < 90 + o.hw)) + (o.tips ? 'c' + hashNumbers(o.tips) : ''))
      // (the set stones of a highway are also picked by the road's place in the list, which changes when an earlier road is deleted)
      r.parts.push({ id: r.id + '/' + k, box, sig: [r.kind, r.width, hashNumbers([line, r.half.slice(i, i + 31)]), i === 0 ? r.ends.start?.kind + 's' : '', i + 31 >= r.line.length ? r.ends.end?.kind + 'e' : '', r.kind === 'highway' ? 'n' + r.n : '', ...(r.corners ? ['c' + hashNumbers(r.corners.filter((c) => c.i >= i && c.i <= i + 30).map((c) => [c.a, c.b]))] : []), ...by].join(',') })
    }
    yield
  }
  // how far every spot is from the nearest road's edge, for trees, stones and tufts that keep off the roads
  let grid = null as Grid | null
  if (roads.length) { grid = makeGrid([-40, -40, size[0] + 40, size[1] + 40]); for (const r of roads) { stampLine(grid, r.line, r.half, 26); r.tips?.forEach((t, k) => stampLine(grid!, t, [r.half[r.corners![k].i], 0], 26)); yield } }
  return { roads, order, grid, byId: new Map(roads.map((r) => [r.id, r])) }
}
/** A line along a road: a kerb keeps its distance from the edge where the road narrows, a rut keeps its share of the width. */
const asideBy = (r: RoadModel, off: number, i: number) => Math.abs(off) > r.hw * .6 ? Math.sign(off) * (r.half[i] - (r.hw - Math.abs(off))) : off * r.half[i] / r.hw
/** The box that takes in the tips of corners once it is grown by half the width of the road. */
const tipBox = (tips: [Point, Point][], hw: number): Box => boundsOf(tips.map(([v, t]): Point => { const l = hypot(t[0] - v[0], t[1] - v[1]) || 1, q = Math.max(0, l - hw) / l; return [v[0] + (t[0] - v[0]) * q, v[1] + (t[1] - v[1]) * q] }))
function beside(r: RoadModel, off: number): Point[] {
  return r.line.map((p, i): Point => { const a = r.line[Math.max(0, i - 1)], b = r.line[Math.min(r.line.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, w = asideBy(r, off, i); return [p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w] })
}
/** Cuts a line into the runs that show: [{ line, s }] with `s` the feet along the road where the run starts, so that a dashed line keeps its rhythm. */
function openRuns(line: Point[], r: RoadModel, mouths: boolean, busy: boolean): Run[] {
  if (!busy) return [{ line, s: 0 }]
  const out: Run[] = []; let cur = null as Run | null, s = 0
  for (let i = 0; i < line.length; i++) {
    if (i) s += hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
    if (r.hidden(line[i][0], line[i][1], mouths)) { if (cur?.line.length! > 1) out.push(cur!); cur = null } else { cur ??= { line: [], s }; cur.line.push(line[i]) }
  }
  if (cur?.line.length! > 1) out.push(cur!)
  return out
}

export interface Crossing { id: string; road: string; kind: 'stone' | 'timber' | 'ford' | 'landing'; line: Point[]; half: number[]; hw: number; length: number; water: number; x: number; y: number; flow: number; box: Box; sig: string; /** The sharp corners that lie on it, numbered from its own first point. */ corners?: Corner[] }
/** Where roads meet water. Each is { id, road, kind: 'stone' | 'timber' | 'ford' | 'landing', line, half, length, water } with `line` the middle of the deck, from bank to bank and a little on to the land. */
export function buildCrossings(roads: RoadNet, water: WaterModel): Crossing[] {
  if (water.empty) return []
  const out: Crossing[] = []
  for (const r of roads.order) {
    const wet = r.line.map(([x, y]) => water.depth(x, y) > 0), n = wet.length, runs: [number, number][] = []; let a = -1
    for (let i = 0; i <= n; i++) { if (i < n && wet[i]) { if (a < 0) a = i } else if (a >= 0) { runs.push([a, i - 1]); a = -1 } }
    const joined: [number, number][] = []; for (const run of runs) { const last = joined.at(-1); if (last && (run[0] - last[1]) * STEP < 14) last[1] = run[1]; else joined.push(run) }
    joined.forEach(([i0, i1], k) => {
      const feet = (i1 - i0) * STEP; if (feet < 3) return
      const ends = i0 <= 1 || i1 >= n - 2, open = r.src.crossing
      const kind: Crossing['kind'] = ends ? 'landing' : open === 'ford' ? 'ford' : open === 'bridge' ? (r.kind === 'street' || r.kind === 'highway' ? 'stone' : 'timber') : r.kind === 'street' || r.kind === 'highway' ? 'stone' : feet < (r.kind === 'path' ? 26 : 14) ? 'ford' : 'timber'
      // on to the land as far as the deck needs for its corners to clear a slanting bank
      const on = (kind === 'ford' ? 1 : 3) + r.hw * .5; let p = i0, q = i1; const pad = Math.ceil(on / STEP), dry = (i: number) => { const t = r.line[Math.min(n - 1, i + 1)], b = r.line[Math.max(0, i - 1)], l = hypot(t[0] - b[0], t[1] - b[1]) || 1, nx = -(t[1] - b[1]) / l * r.hw, ny = (t[0] - b[0]) / l * r.hw, [x, y] = r.line[i]; return water.depth(x + nx, y + ny) < -1.5 && water.depth(x - nx, y - ny) < -1.5 }
      for (let z = 0; z < 14 && p > 0 && !dry(p); z++) p--; for (let z = 0; z < 14 && q < n - 1 && !dry(q); z++) q++
      p = Math.max(0, p - pad); q = Math.min(n - 1, q + pad)
      const line = r.line.slice(p, q + 1); if (line.length < 2) return
      const mid = r.line[(i0 + i1) >> 1], own = r.corners?.filter((c) => c.i > p && c.i < q).map((c) => ({ ...c, i: c.i - p }))
      out.push({ id: `${r.id}:x${k}`, road: r.id, kind, line, half: r.half.slice(p, q + 1), hw: r.hw, length: lineLength(line), water: feet, x: mid[0], y: mid[1], flow: water.flow(mid[0], mid[1]) ?? 0, box: growBox(boundsOf(line), r.hw * (own?.length ? 2.1 : 1) + 6), ...(own?.length ? { corners: own } : {}), sig: `${kind}${hashNumbers([line, r.half.slice(p, q + 1)])}${(water.flow(mid[0], mid[1]) ?? 0).toFixed(3)}` })
    })
  }
  return out
}
export { FAR }
