// Water: many strokes in the file, one body of water on the map.
//
// WHY THE SHAPES ARE JOINED AS GEOMETRY, AND NOT ONLY WHILE DRAWING. Drawing every bank first and every water second hides a seam, but the town would
// still not know where its water is. Bridges, fords, trees, names, clicks, the ink outline and the islands all need the true edge. So the strokes are
// joined here, once per change to the water, and all three styles and every tool read the same outline.
// The strokes are joined on a distance grid (grid.js) and not by cutting polygons against each other: hand-drawn strokes cross themselves and touch
// along their edges, which is what breaks polygon cutting, and a grid cannot fail in that way.
//
// The steps: (1) keep the smallest distance to any stroke; (2) close gaps narrower than 10 feet between strokes, which removes slivers and rounds the
// corner where a stream joins a river; (3) take out what was erased, in the order it was drawn; (4) trace the outline, dropping scraps of land that
// nobody asked for: small ones, and long thin ones that are narrower than the water beside them; (5) measure every spot's true distance to that outline, which gives smooth depth with no lines inside.
import { hypot } from './exact'
import { makeGrid, copyGrid, stampLine, stampFill, contours, sample, blocks, FAR } from './grid'
import { drain, boundsOf, evenly, signedArea, inPoly, crossAt, polyArea, lineLength, nearest, tidyLine, clickedLine, boxesTouch, growBox } from './geometry'
import { cornerLine, cornersIn, drawnLine, nooksOf, tipsOf } from './straight'
import type { Grid, GridBlock } from './grid'
import type { Box, Point, Steps, WaterStroke } from './types'

export const CLOSE = 5          // gaps up to twice this many feet close up
export const DEEPEST = 22       // depth is measured to this many feet from the bank
const BANK = 12                 // and the land beside the water to this many
const SCRAP = 420               // a piece of land smaller than this many square feet, that nobody made by erasing, is filled
export const THIN = [14, 24]    // an island narrower than the water beside it is filled too; never one wider than the second number, always one narrower than the first
const MARGIN = 70               // the grid goes this far past the edge of the map, so a river runs off it cleanly

/** The line of a stroke as it is drawn: rounded, or straight from corner to corner, with points about 4 feet apart. */
export const strokeLine = (w: { line: Point[]; straight?: boolean }): Point[] => w.line.length < 2 ? w.line : drawnLine(w, 4)

/** Does a stroke close on itself? Looks for the place where the hand came back to where it had been. Returns the loop's points, or null. The loop of a straight stroke keeps its corners. */
export function loopOf(line: Point[], width: number, straight = false): Point[] | null {
  if (line.length < 4) return null
  const p = straight ? cornerLine(line, 6) : evenly(line, 6), n = p.length, total = lineLength(line), near = Math.max(14, width * .75, Math.min(60, total * .05))
  let best = null as [number, number] | null
  // a crossing: the outermost loop, from its first pass to its last
  for (let i = 0; i + 2 < n && !best; i++) for (let j = n - 2; j > i + 2; j--) if (crossAt(p[i], p[i + 1], p[j], p[j + 1])) { best = [i, j + 1]; break }
  if (!best) {   // no crossing: the end came back close to the start
    let d = near, at = null as [number, number] | null
    for (let i = 0; i < n * .35; i++) for (let j = n - 1; j > n * .65; j--) { const q = hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) + (i + n - 1 - j) * .4; if (q < d) { d = q; at = [i, j] } }
    best = at
  }
  if (!best) return null
  const loop = p.slice(best[0], best[1] + 1), round = lineLength(loop), area = polyArea(loop)
  // a loop worth filling holds more ground than the stroke itself covers, and is most of what was drawn
  return round > total * .5 && area > 150 && area > round * round * .03 ? loop : null
}

/** Makes the entry for a finished stroke of the hand: tidied, and marked as a lake when it closes on itself. With `clicked`, every point stays where it was clicked. */
export function waterFrom(points: Point[], width: number, op: WaterStroke['op'] = 'add', { clicked = false, straight = false }: { clicked?: boolean; straight?: boolean } = {}): Omit<WaterStroke, 'id'> {
  const line = clicked ? clickedLine(points) : tidyLine(points, Math.min(2, width * .06), 4), closed = op === 'add' && !!loopOf(points, width, straight), a = line[0], z = line.at(-1)!
  // a straight lake that all but closes gets its last corner where it began, so that this corner is as sharp as the others
  if (straight && closed && line.length > 3 && hypot(a[0] - z[0], a[1] - z[1]) < Math.max(8, width / 2)) line[line.length - 1] = [...a]
  return { op, line, ...(straight ? { straight } : {}), width, ...(closed ? { closed: true } : {}) }
}

/** A stroke as it is joined: its rounded line, half its width, the box it can change, and the ring of a lake. */
export interface Stroke { id: string; op: WaterStroke['op']; hw: number; line: Point[]; box: Box; loop: Point[] | null; /** The sharp corners of a straight stroke: their tips, and the bank inside them. */ tips?: [Point, Point][]; nooks?: ReturnType<typeof nooksOf> }
/** One body of water: its outer ring, the islands in it, and the ids of the strokes that made it. */
export interface WaterBody { id: string; outer: Point[]; islands: Point[][]; box: Box; area: number; strokes: string[] }
export interface WaterModel {
  empty: boolean
  bodies: WaterBody[]
  rings: Point[][]
  /** The strokes that add water. */
  strokes: Stroke[]
  /** The strokes that take water away. */
  cut?: Stroke[]
  grid: Grid | null
  blocks: GridBlock[]
  depth(x: number, y: number): number
  flow(x: number, y: number): number | null
  ringsAt(depth: number): Point[][]
}
const memo = new WeakMap<WaterStroke[], Map<string, WaterModel>>()
/** The water of a town, worked out once for each version of its list of strokes. */
export const buildWater = (waters: WaterStroke[], size: Point): WaterModel => drain(waterSteps(waters, size))
/** The same, as a job of small steps. */
export function* waterSteps(waters: WaterStroke[], size: Point): Steps<WaterModel> {
  const key = size.join('x'); let per = memo.get(waters); if (!per) memo.set(waters, per = new Map())
  if (!per.has(key)) per.set(key, yield* build(waters, size)); return per.get(key)!
}
const EMPTY: WaterModel = { empty: true, bodies: [], rings: [], strokes: [], blocks: [], depth: () => -FAR, flow: () => null, ringsAt: () => [], grid: null }

function* build(waters: WaterStroke[], size: Point): Steps<WaterModel> {
  if (!waters.some((w) => w.op === 'add')) return EMPTY
  const box: Box = [-MARGIN, -MARGIN, size[0] + MARGIN, size[1] + MARGIN]
  const strokes: Stroke[] = waters.map((w) => { const line = strokeLine(w), hw = w.width / 2, bends = w.straight ? cornersIn(line, w.closed) : []; return { id: w.id, op: w.op, hw, line, box: growBox(boundsOf(line), hw * (bends.length ? 2.1 : 1) + CLOSE + BANK), loop: w.closed ? loopOf(line, w.width, w.straight) || line : null, ...(bends.length ? { tips: tipsOf(line, hw, bends), nooks: nooksOf(line, hw, bends) } : {}) } })
  const add = strokes.filter((s) => s.op === 'add'), cut = strokes.filter((s) => s.op === 'erase'), reach = CLOSE + 5
  const band = (g: Grid, s: Stroke, far: number) => { stampLine(g, s.line, s.hw, far); s.tips?.forEach((t) => stampLine(g, t, [s.hw, 0], far)) }
  const put = (g: Grid, s: Stroke, far = reach) => { band(g, s, far); if (s.loop) stampFill(g, s.loop, far) }

  // (1) everything added, without the erasing
  const all = makeGrid(box); for (const s of add) { put(all, s, THIN[1] / 2 + 1); yield }   // (far enough out to measure how wide an island is)
  // (2) grow by CLOSE, trace, and measure back in: what is more than CLOSE inside the grown outline is water or a gap to close
  const grown = contours(all, CLOSE), rim = makeGrid(box); yield
  for (const r of grown) for (let i = 0; i < r.length; i += 400) { stampLine(rim, i + 401 >= r.length ? r.slice(i).concat([r[0]]) : r.slice(i, i + 401), 0, CLOSE + 4); yield }
  const u = copyGrid(all); for (let k = 0; k < u.v.length; k++) if (all.v[k] < CLOSE) { const d = CLOSE - rim.v[k]; if (d < u.v[k]) u.v[k] = d }
  for (const s of add) if (s.nooks) sharpNooks(u, all, s, add)
  yield
  // (3) the erasing, in order: water drawn after it comes back
  if (cut.length) {
    const seq = makeGrid(box), gone = makeGrid(box)
    for (const s of strokes) {
      yield
      if (s.op === 'add') { put(seq, s); continue }
      const e = makeGrid(box); band(e, s, reach); band(gone, s, reach)
      for (let k = 0; k < e.v.length; k++) if (e.v[k] < reach && -e.v[k] > seq.v[k]) seq.v[k] = -e.v[k]
    }
    for (let k = 0; k < u.v.length; k++) if (gone.v[k] < reach) u.v[k] = Math.min(seq.v[k], Math.max(u.v[k], -gone.v[k]))
    yield
  }
  // (4) the outline; scraps of land go unless an erasing stroke made them, and so do scraps of water
  const wasCut = (ring: Point[]) => { const c = growBox(boundsOf(ring), 2); return cut.some((s) => boxesTouch(c, s.box) && ring.some((p) => Math.abs(nearest(s.line, p[0], p[1]).d - s.hw) < 3)) }
  const found = contours(u, 0), ponds = found.filter((r) => signedArea(r) > 30)
  // how wide an island must be to stay: as wide as the narrowest water along its shore, within the two limits of THIN
  const least = (ring: Point[]) => { const c = growBox(boundsOf(ring), 2); let w = Infinity; for (const s of add) if (s.hw * 2 < w && boxesTouch(c, s.box) && ring.some((p) => nearest(s.line, p[0], p[1]).d < s.hw + 3)) w = s.hw * 2; return Math.min(THIN[1], Math.max(THIN[0], w)) }
  const sliver = (ring: Point[], area: number) => {
    if (area > THIN[1] / 2 * lineLength(ring)) return false     // so much land for so short a shore is wide somewhere, without measuring
    const half = widest(u, ring); return half * 2 < THIN[1] && half * 2 < least(ring) && !ponds.some((p) => inPoly(ring, p[0][0], p[0][1]))
  }
  const rings = found.filter((r) => { const a = signedArea(r); return a > 0 ? a > 30 : -a > 25 && wasCut(r) ? true : -a > SCRAP && !sliver(r, -a) })
  if (!rings.length) return EMPTY
  yield
  // (5) true distances to that outline: below 0 in the water
  const dist = makeGrid(box); for (const r of rings) for (let i = 0; i < r.length; i += 150) { stampLine(dist, i + 151 >= r.length ? r.slice(i).concat([r[0]]) : r.slice(i, i + 151), 0, DEEPEST + 2); yield }
  const inside = insideGrid(rings, dist), v = dist.v
  for (let k = 0; k < v.length; k++) { const d = Math.min(v[k], DEEPEST + 2); v[k] = inside[k] ? -d : v[k] >= FAR ? FAR : d }
  yield

  const outer = rings.filter((r) => signedArea(r) > 0), holes = rings.filter((r) => signedArea(r) < 0)
  const bodies = outer.map((r) => ({ outer: r, islands: holes.filter((h) => inPoly(r, h[0][0], h[0][1])), box: boundsOf(r), area: polyArea(r), strokes: [] as string[] }) as WaterBody)
    .sort((a, b) => a.area - b.area)   // the smallest first, so a pond on an island is found before the lake around it
  for (const s of add) for (const b of bodies) { if (!boxesTouch(b.box, s.box)) continue; if (s.line.some(([x, y]) => inPoly(b.outer, x, y) && !b.islands.some((h) => inPoly(h, x, y)))) b.strokes.push(s.id) }
  for (const b of bodies) b.id = 'water:' + (b.strokes[0] ?? Math.round(b.outer[0][0]))
  yield
  const levels = new Map<number, Point[][]>([[0, rings]]), squares = blocks(dist, 64, 11); yield
  return {
    empty: false, bodies, rings, strokes: add, cut, grid: dist,
    /** Feet from the bank: above 0 in the water, below 0 on land. */
    depth: (x: number, y: number) => -sample(dist, x, y),
    /** The way the water runs at a point, in radians: along the nearest stroke. Null in the middle of a lake, where it is still. */
    flow(x: number, y: number) { let b = null as { d: number; a: number } | null; for (const s of add) { if (x < s.box[0] || x > s.box[2] || y < s.box[1] || y > s.box[3]) continue; const n = nearest(s.line, x, y), d = n.d / s.hw; if (n.angle !== undefined && d < 1.6 && (!b || d < b.d)) b = { d, a: n.angle } } return b ? b.a * Math.PI / 180 : null },
    /** The outlines at a depth in feet (below 0: that far out on the bank). */
    ringsAt(depth: number) { if (!levels.has(depth)) levels.set(depth, contours(dist, -depth)); return levels.get(depth)! },
    blocks: squares.map((b) => { let h = ''; for (const s of add) if (boxesTouch(b.box, s.box)) h += '|' + s.id + s.hw; return { ...b, sig: b.sig + h } }),
  }
}
/** Closing the gaps also rounds the bank inside a corner. A straight stroke gets that corner back, unless other water is so near that the gap should close. */
function sharpNooks(u: Grid, all: Grid, s: Stroke, add: Stroke[]) {
  const { x0, y0, w, h, cell } = u
  for (const { x, y, tan } of s.nooks!) {
    const far = Math.min(40, CLOSE * tan + 3); if (add.some((o) => o !== s && nearest(o.line, x, y).d - o.hw < CLOSE * 2 + far)) continue
    for (let j = Math.max(0, Math.ceil((y - far - y0) / cell)); j <= Math.min(h - 1, Math.floor((y + far - y0) / cell)); j++) for (let i = Math.max(0, Math.ceil((x - far - x0) / cell)); i <= Math.min(w - 1, Math.floor((x + far - x0) / cell)); i++) if (hypot(x0 + i * cell - x, y0 + j * cell - y) < far) u.v[j * w + i] = all.v[j * w + i]
  }
}
/** Half the width of a piece of land at its widest: the greatest distance to the water that any spot inside the ring has. */
function widest(g: Grid, ring: Point[]) {
  const { x0, y0, w, h, cell, v } = g, b = boundsOf(ring); let most = 0
  for (let j = Math.max(0, Math.ceil((b[1] - y0) / cell)); j <= Math.min(h - 1, Math.floor((b[3] - y0) / cell)); j++) {
    const y = y0 + j * cell, hits: number[] = []; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; if ((p[1] <= y) !== (q[1] <= y)) hits.push(p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])) }
    hits.sort((p, q) => p - q); for (let k = 0; k + 1 < hits.length; k += 2) for (let i = Math.max(0, Math.ceil((hits[k] - x0) / cell)); i <= Math.min(w - 1, Math.floor((hits[k + 1] - x0) / cell)); i++) { const d = v[j * w + i]; if (d > most) most = d }
  }
  return most
}
function insideGrid(rings: Point[][], g: Grid) {
  const { x0, y0, w, h, cell } = g, out = new Uint8Array(w * h), rows = Array.from({ length: h }, (): number[] => [])
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1])
    for (let j = Math.max(0, Math.ceil((lo - y0) / cell - 1e-9)); j < h; j++) { const y = y0 + j * cell; if (y > hi) break; if ((a[1] <= y) !== (b[1] <= y)) rows[j].push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) }
  }
  for (let j = 0; j < h; j++) { const q = rows[j].sort((a, b) => a - b); for (let k = 0; k + 1 < q.length; k += 2) for (let i = Math.max(0, Math.ceil((q[k] - x0) / cell)); i <= Math.min(w - 1, Math.floor((q[k + 1] - x0) / cell)); i++) out[j * w + i] = 1 }
  return out
}
