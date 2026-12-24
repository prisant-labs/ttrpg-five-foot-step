// The roads of a new town. First the road that the town's reason needs, then the green or the square, then the lanes to the places round about,
// and last the lanes and streets that cut the ground near the middle into blocks that houses can stand round.
import { sin, cos, hypot } from '../core/exact'
import { stream, nearest, pointAt, lineLength, boundsOf, roundLine, evenly, tidyPoint, rad, clamp, noise2, polyCentroid, polyArea as areaOf, simplify, inPoly } from '../core/geometry'
import type { Stream } from '../core/geometry'
import type { CrossingChoice, Point, Road, RoadKind, Shape } from '../core/types'
import { toEdge } from './land'
import type { Land } from './land'
import { ease, indexed, joinTo, makeRouter, nearestIn } from './route'
import type { Indexed } from './route'
import { BUILT, FIELD, KEPT, OPEN, ROAD, WALL } from './ground'
import type { Ground } from './ground'
import type { TownChoices } from './options'

type Role = 'main' | 'street' | 'lane' | 'green' | 'quay' | 'farm' | 'mill' | 'mine' | 'hill' | 'bridge' | 'far'
/** `late`: laid for more farmland, when the rest of the town stood already. */
export interface Way { road: Road; role: Role; line: Point[]; hw: number; index: Indexed; late?: boolean }
interface Place { x: number; y: number; angle: number; nx: number; ny: number }
/** An open space that houses face: a square or a green. */
interface OpenSpace { shape: Shape; ring: Point[]; paved: boolean }
export interface Streets {
  ways: Way[]
  middle: OpenSpace | null
  quay: (OpenSpace & { bank: Point[]; out: Point[] }) | null
  /** How far the crowded part of the town reaches. */
  radius: number
  mill: (Place & { wheel: boolean; on: number }) | null
  /** `plan`: a round pit, a long cutting, or two pits side by side. `lie` is the way that the long side runs. */
  mine: { at: Point; plan: 'round' | 'long' | 'two'; lie: number } | null
  hill: Point | null
  /** Where the main road leaves the map, for signposts. */
  gates: Point[]
  /** Lays up to `count` farm lanes more, over ground that nothing uses yet. Nothing that is there already moves for them. */
  spread(count: number): void
}

const RADIUS = { hamlet: 135, village: 215, town: 300 }
const turnBy = ([x, y]: Point, a: number): Point => [x * cos(rad(a)) - y * sin(rad(a)), x * sin(rad(a)) + y * cos(rad(a))]
const go = (p: Point, d: Point, s: number): Point => [p[0] + d[0] * s, p[1] + d[1] * s]
const gapTo = (a: Point, b: Point) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)

/** Nothing is given when the lie of the land leaves no room for the roads that the town cannot do without. The caller then tries other land. */
export function layStreets(seed: string, c: TownChoices, land: Land, ground: Ground): Streets | null {
  const { size, centre: C } = land, [W, H] = size, q = stream(seed + '/roads'), planned = c.layout === 'planned', router = makeRouter(land, seed, planned ? .25 : 1.15), radius = RADIUS[c.size]
  const ways: Way[] = [], gates: Point[] = [], pick = <T>(byHamlet: T, byVillage: T, byTown: T) => c.size === 'hamlet' ? byHamlet : c.size === 'village' ? byVillage : byTown
  const lay = (role: Role, kind: RoadKind, width: number, by: Point[], crossing?: CrossingChoice, hold?: Point): Way | null => {
    const own = role === 'main' || role === 'green' ? by : unstack(by, width / 2, hold); if (!own) return null
    const tidy = own.map(tidyPoint).filter((p, i, l) => !i || gapTo(p, l[i - 1]) > 1); if (tidy.length < 2 || lineLength(tidy) < 14) return null
    const line = roundLine(tidy, 4)
    // a road meets water at a bridge or a ford that goes from bank to bank, or not at all
    let start = -1; for (let i = 0; i <= line.length; i++) {
      const wet = i < line.length && !land.dry(...line[i], width / 2 + 1); if (wet && start < 0) start = i; if (wet || start < 0) continue
      const [x, y] = line[(start + i - 1) >> 1]; if (start === 0 || i === line.length || (!crossing && !(land.brook && nearest(land.brook.line, x, y).d < land.brook.hw + 3))) return null; start = -1
    }
    // nor does it only clip the tip of a brook, where there is nothing to bridge
    if (land.brook) { let run = 0; for (const [x, y] of evenly(line, 2).concat([line[0]])) { if (land.water.depth(x, y) > 0) { run++; continue } if (run > 0 && run < 4) return null; run = 0 } }
    const way: Way = { road: { id: '', kind, line: tidy, width, ...(crossing ? { crossing } : {}) }, role, line, hw: width / 2, index: indexed(line) }; ways.push(way); router.add(way.line, way.hw); ground.markLine(way.line, way.hw + 3, ROAD); return way
  }
  /** A new road that runs along inside an older one, or half over its edge, is cut there, and ends on it. Of the two ends that are left the one with `hold` in it stays, or the longer one.
   *  Otherwise the game master who deletes the one road would find the other lying under it. */
  const unstack = (by: Point[], half: number, hold?: Point): Point[] | null => {
    let own = by
    for (let pass = 0; pass < 5; pass++) {
      const l = roundLine(own, 4), box = boundsOf(l); let worst = null as { w: Way; from: number; to: number } | null
      for (const w of ways) {
        const b = boundsOf(w.line), by = w.hw + half; if (b[0] > box[2] + by || b[2] < box[0] - by || b[1] > box[3] + by || b[3] < box[1] - by) continue
        let from = -1; for (let i = 0; i <= l.length; i++) { const on = i < l.length && nearestIn(w.index, l[i][0], l[i][1], w.hw + half * .75) !== null; if (on && from < 0) from = i; if (on || from < 0) continue; if (i - from > (worst ? worst.to - worst.from : 0)) worst = { w, from, to: i - 1 }; from = -1 }
      }
      if (!worst || lineLength(l.slice(worst.from, worst.to + 1)) < 36) return own
      const { w, from, to } = worst, head = lineLength(l.slice(0, from + 1)), tail = lineLength(l.slice(to)), first = hold && Math.max(head, tail) > 24 ? (nearest(l, ...hold).s <= head && head > 24) || tail <= 24 : head >= tail; if ((first ? head : tail) <= 24) return null
      // the end runs on a little way as it goes over to the middle of the other road, as a real turning does
      const ahead = first ? 1 : -1, last = first ? from : to, on = nearest(w.line, ...l[last]), further = nearest(w.line, ...l[clamp(last + ahead * 3, 0, l.length - 1)]).s, to2 = pointAt(w.line, clamp(on.s + Math.sign(further - on.s) * w.hw * .7, 0, lineLength(w.line))), end: Point = [to2.x, to2.y], cut = first ? head : head + lineLength(l.slice(from, to + 1))
      const kept = own.filter((p) => { const s = nearest(l, ...p).s; return first ? s < cut - 14 : s > cut + 14 }), near = pointAt(l, first ? Math.max(0, cut - 12) : cut + 12); if (first) kept.push([near.x, near.y], end); else kept.unshift(end, [near.x, near.y])
      own = kept
    }
    return null
  }
  const onWays = (p: Point, not?: Way) => { let best = null as { w: Way; d: number; x: number; y: number; s: number } | null; for (const w of ways) if (w !== not) { const n = nearestIn(w.index, p[0], p[1], best ? best.d : Infinity); if (n) best = { w, d: n.d, x: n.x, y: n.y, s: n.s } } return best! }
  /** The edge of the map in a direction from a place, on dry ground, turning a little at a time until there is some. */
  const dryBeyond = (e: Point, v: Point) => { for (const w of [land.river, land.brook]) if (w) for (let k = 0; k <= 100; k += 10) if (nearest(w.line, ...go(e, v, k)).d < w.hw + 14) return false; return true }
  interface Gate { at: Point; out: Point }
  const gateAt = (from: Point, v: Point): Gate | null => { const e = toEdge(size, from, ...v); return land.dry(clamp(e[0], 4, W - 4), clamp(e[1], 4, H - 4), 21) && !land.barred(...e) && dryBeyond(e, v) ? { at: e, out: v } : null }
  const gateFrom = (from: Point, d: Point, spread: number): Gate | null => {
    for (let i = 0; i < 24; i++) { const g = gateAt(from, turnBy(d, q.range(-1, 1) * Math.min(80, spread + i * 4))); if (g) return g }
    return null
  }
  /** The way of the main road from a place in the town to the edge of the map. Where a bend of the river lies across it, the road turns inland, a little more each time, until it gets by. */
  const wayOut = (from: Point, d: Point, spread: number, other?: Gate | null): { gate: Gate; path: Point[] } | null => {
    const first = gateFrom(from, d, spread), path = first && router.find(from, first.at); if (path) return { gate: first, path }
    const side = d[0] * land.inland[1] - d[1] * land.inland[0] >= 0 ? 1 : -1
    for (let turn = 10; turn <= 100; turn += 10) { const gate = gateAt(from, turnBy(d, turn * side)); if (!gate || (other && gapTo(gate.at, other.at) < 260)) continue; const path = router.find(from, gate.at); if (path) return { gate, path } }
    return null
  }
  const beyond = (g: { at: Point; out: Point }) => go(g.at, g.out, 95)
  /** The straight piece over the river at a place on its line, from bank to bank, starting on the town's side. */
  const over = (s: number, from: Point): Point[] => { const r = land.river!, m = pointAt(r.line, s), a = rad(m.angle), n: Point = [-sin(a), cos(a)], side = (from[0] - m.x) * n[0] + (from[1] - m.y) * n[1] >= 0 ? 1 : -1, by = r.hw + 26; return [by, by * .5, 0, -by * .5, -by].map((d) => go([m.x, m.y], n, d * side)) }

  // ---- the main road ------------------------------------------------------------------------------------------------
  const { inland } = land, bridged = !!land.river && (c.reason === 'crossing' || planned || q() < .7), along: Point = [-inland[1], inland[0]]
  const axis: Point = bridged ? inland : land.river || land.sea || land.pond ? along : turnBy(along, q.range(-12, 12)), straight = planned ? radius * .95 : pick(40, 55, 70)
  const near = nearest(land.river?.line ?? [C, C], ...C)
  const hold = (sign: number, far: number) => { let s = far; while (s > 20) { const p = go(C, axis, s * sign); if (p[0] > 50 && p[1] > 50 && p[0] < W - 50 && p[1] < H - 50 && !land.barred(...p) && land.dry(...p, 20)) return p; s -= 15 } return C }
  const A = hold(1, straight), outA = wayOut(A, axis, 32)
  let main: Point[] = outA ? [beyond(outA.gate), ...outA.path.reverse()] : [A]
  if (outA) gates.push(outA.gate.at)
  if (planned) for (let s = 1; s < 4; s++) main.push(go(A, [C[0] - A[0], C[1] - A[1]], s / 4))
  main.push(C)
  if (bridged) {
    const deck = over(near.s, C), end = deck[4], outB = wayOut(end, [-axis[0], -axis[1]], 34, outA?.gate)
    main.push(...deck); if (outB) { main.push(...outB.path.slice(1), beyond(outB.gate)); gates.push(outB.gate.at) } else main.push(go(end, axis, -30))
  } else {
    const B = hold(-1, straight), outB = wayOut(B, [-axis[0], -axis[1]], 32, outA?.gate)
    if (planned) for (let s = 1; s < 4; s++) main.push(go(C, [B[0] - C[0], B[1] - C[1]], s / 4))
    main.push(B); if (outB) { main.push(...outB.path.slice(1), beyond(outB.gate)); gates.push(outB.gate.at) }
  }
  main = ease(main, planned ? 3 : 7, planned ? .8 : 1.6)
  const mainRound = roundLine(main, 4), atC = nearest(mainRound, ...C), core = radius * .92
  const mainWidth = pick(13, 20, 22), inner = pick(13, 14, 16)
  if (c.size === 'hamlet') lay('main', 'lane', mainWidth, main, bridged ? 'bridge' : undefined)
  else {
    // the road is cobbled where the houses stand close, and gravel beyond
    const cut = (from: number, by: number) => { let s = from; while (s > 0 && s < lineLength(mainRound) && gapTo(C, [pointAt(mainRound, s).x, pointAt(mainRound, s).y]) < core) s += by; return s }, long = lineLength(mainRound); let s0 = cut(atC.s, -8), s1 = cut(atC.s, 8)
    // never on a bridge
    const wet = (s: number) => { const p = pointAt(mainRound, s); return !land.dry(p.x, p.y, 21) }; while (s0 > 0 && wet(s0)) s0 -= 8; while (s1 < long && wet(s1)) s1 += 8
    const part = (a: number, b: number) => { const out: Point[] = [[pointAt(mainRound, a).x, pointAt(mainRound, a).y]]; for (const p of main) { const s = nearest(mainRound, ...p).s; if (s > a + 12 && s < b - 12) out.push(p) } out.push([pointAt(mainRound, b).x, pointAt(mainRound, b).y]); return out }
    lay('main', 'street', inner, part(Math.max(0, s0), Math.min(long, s1)), bridged ? 'bridge' : undefined)
    if (s0 > 60) lay('main', 'highway', mainWidth, part(0, s0), 'bridge'); if (long - s1 > 60) lay('main', 'highway', mainWidth, part(s1, long), 'bridge')
  }

  if (!ways.length || ways[0].role !== 'main' || (c.size !== 'hamlet' && ways[0].road.kind !== 'street')) return null
  // nor is land any good where a brook or the shore stops the main road before the edge of the map
  if (ways.flatMap((w) => [w.line[0], w.line[w.line.length - 1]]).filter(([x, y]) => x <= 0 || y <= 0 || x >= W || y >= H).length < 2) return null

  // ---- the green or the square ----------------------------------------------------------------------------------------
  let middle: OpenSpace | null = null
  const tangent = rad(atC.angle), a: Point = [cos(tangent), sin(tangent)]
  const wantSquare = c.reason === 'market' || c.size === 'town' || (c.size === 'village' && q() < (planned ? .55 : .3) && !land.pond), away: Point = land.pond && !wantSquare && c.reason !== 'harbour' ? [land.pond.x - C[0], land.pond.y - C[1]] : bridged ? (q() < .5 ? a : [-a[0], -a[1]]) : inland
  const u: Point = (() => { const n: Point = [-a[1], a[0]], s = bridged ? (q() < .5 ? 1 : -1) : away[0] * n[0] + away[1] * n[1] >= 0 ? 1 : -1; return [n[0] * s, n[1] * s] })()
  const world = (s: number, t: number): Point => [C[0] + a[0] * s + u[0] * t, C[1] + a[1] * s + u[1] * t]
  if (wantSquare) {
    const big = c.reason === 'market' ? 1.18 : 1, L = pick(38, 52, 74) * big * q.range(.9, 1.12), D = pick(28, 36, 50) * big * q.range(.9, 1.1), shift = planned ? 0 : q.range(-.12, .3) * D, n = noise2(seed + '/square', 1), pts: Point[] = []
    if (planned) pts.push(world(-L, -D), world(L, -D), world(L, D), world(-L, D))
    // an old market place is where the road grew wide: broad at one end and narrow at the other
    else for (let i = 0, wedge = q.range(-.3, .3); i < 11; i++) { const t = i / 11 * Math.PI * 2, r = .88 + n(i, 0) * .24, x = cos(t); pts.push(world(x * L * r, shift + sin(t) * D * r * (1 + x * wedge))) }
    const shape: Shape = { type: planned ? 'poly' : 'free', points: pts.map(tidyPoint) }
    if (pts.every((p) => land.dry(...p, 12) && land.dry((p[0] + C[0]) / 2, (p[1] + C[1]) / 2, 12))) middle = { shape, ring: ringOf(shape), paved: true }
  } else if (c.size !== 'hamlet' || q() < .75 || land.pond) {
    // a lane leaves the main road, runs round the green, and comes back to it
    const pond = land.pond && c.reason !== 'harbour' ? land.pond : null, r = pond ? pond.r * 1.18 + 24 : pick(30, 42, 46) * q.range(.9, 1.15), G: Point = pond ? [pond.x, pond.y] : world(0, r + 6), stretch = pond ? 1 : q.range(1, 1.45)
    const arc: Point[] = []; if (planned && !pond) arc.push(world(-r * stretch, 0), world(-r * stretch, r * .5), world(-r * stretch, r * 1.75), world(-r * stretch * .8, r * 1.9), world(r * stretch * .8, r * 1.9), world(r * stretch, r * 1.75), world(r * stretch, r * .5), world(r * stretch, 0))
    else { arc.push(world(-r * stretch - 40, 0)); for (let t = -72; t <= 72; t += 36) arc.push([G[0] + (a[0] * sin(rad(t)) * stretch + u[0] * cos(rad(t))) * r, G[1] + (a[1] * sin(rad(t)) * stretch + u[1] * cos(rad(t))) * r]); arc.push(world(r * stretch + 40, 0)) }
    const m = ways[0].line, e0 = nearest(m, ...arc[0]), e1 = nearest(m, ...arc[arc.length - 1]), line: Point[] = [[e0.x, e0.y], ...arc.slice(1, -1), [e1.x, e1.y]]
    if (e0.d < 40 && e1.d < 40 && line.slice(1, -1).every(([x, y]) => land.dry(x, y, 9) && x > 30 && y > 30 && x < W - 30 && y < H - 30) && lineLength(line) > 60) {
      const loop = lay('green', 'lane', pick(8, 9, 10), line); if (loop) {
      const s0 = Math.min(e0.s, e1.s), s1 = Math.max(e0.s, e1.s), edge = m.filter((_, i) => i * 4 > s0 && i * 4 < s1); if (e0.s < e1.s) edge.reverse()
      const all = loop.line.concat(edge), mid = polyCentroid(all), rays: Point[] = []
      // the grass reaches from its middle to the verge of the roads on every side
      for (let t = 0; t < 360; t += 9) { const d = turnBy([1, 0], t); let far = 0; for (let z = 4; z < 170; z += 3) { const p = go(mid, d, z), n = onWays(p); if (n.d < n.w.hw + 4 || !inPoly(all, ...p)) break; far = z } rays.push(go(mid, d, far)) }
      const pull = simplify(rays.concat([rays[0]]), 2.4).slice(0, -1).map(tidyPoint)
      if (pull.length > 4 && areaOf(pull) > 700) { const shape: Shape = { type: 'poly', points: pull }; middle = { shape, ring: pull, paved: false } }
    } }
  }
  if (middle) { ground.markArea(middle.ring, OPEN); if (!middle.paved) router.close((x, y) => (ground.at(x, y) & OPEN) !== 0) }

  // ---- the quay ---------------------------------------------------------------------------------------------------------
  let quay: Streets['quay'] = null
  if (c.reason === 'harbour') {
    let ring: Point[] = [], at = -1, bd = Infinity
    const shift = go(C, along, bridged ? radius * .42 * (q() < .5 ? 1 : -1) : 0)
    // boats need the sea, the lake or the river, and not the brook that runs into it
    const shallow = (p: Point) => land.brook !== null && nearest(land.brook.line, ...p).d < land.brook.hw + 14
    for (const r of land.water.rings) r.forEach((p, i) => { const d = gapTo(p, shift); if (d < bd && !shallow(p) && p[0] > 60 && p[1] > 60 && p[0] < W - 60 && p[1] < H - 60) { bd = d; ring = r; at = i } })
    if (at >= 0) {
      const half = pick(38, 58, 88), n = ring.length, bank: Point[] = [ring[at]]
      for (const by of [1, -1]) { let s = 0; for (let i = at; s < half; i += by) { const p = ring[(i + n * 4) % n], z = ring[(i + by + n * 4) % n]; s += gapTo(p, z); if (z[0] < 24 || z[1] < 24 || z[0] > W - 24 || z[1] > H - 24 || shallow(z)) break; if (by > 0) bank.push(z); else bank.unshift(z) } }
      const line = ease(bank, 10, 1), smooth = evenly(line, 8), out: Point[] = [], deep = pick(20, 26, 32)
      smooth.forEach((p, i) => { const s = smooth[Math.max(0, i - 2)], e = smooth[Math.min(smooth.length - 1, i + 2)], l = gapTo(s, e) || 1; let n: Point = [-(e[1] - s[1]) / l, (e[0] - s[0]) / l]; if (land.water.depth(p[0] + n[0] * 10, p[1] + n[1] * 10) > 0) n = [-n[0], -n[1]]; out.push(go(p, n, deep)); smooth[i] = go(p, n, -2) })
      const pts = simplify(smooth, 1).concat(simplify(out, 1.6).reverse()).map(tidyPoint)
      if (pts.length > 3 && !out.some((p) => !land.dry(...p, 6))) {
        const shape: Shape = { type: 'poly', points: pts }; quay = { shape, ring: pts, paved: true, bank: smooth, out }
        const m = out[out.length >> 1], o = smooth[out.length >> 1], l = gapTo(m, o), back = go(m, [(m[0] - o[0]) / l, (m[1] - o[1]) / l], 14)
        const path = router.find(back, C, { join: true }); if (path) { const e = ease([go(m, [(o[0] - m[0]) / l, (o[1] - m[1]) / l], 12), ...path], 4), n2 = onWays(e[e.length - 1]); if (n2.d > 14 || lineLength(e) > 24) lay('quay', pick('lane', 'street', 'street'), pick(9, 11, 13), joinTo(e, n2.w.line), undefined, e[0]) }
        ground.markArea(quay.ring, OPEN)
      }
    }
  }

  // ---- the places round about that need a road ---------------------------------------------------------------------------
  const reach = (role: Role, kind: RoadKind, width: number, from: Point, lead: Point[] = [], more: { crossing?: CrossingChoice; hold?: Point; fits?: (line: Point[]) => boolean } = {}): Way | null => {
    const path = router.find(from, C, { join: true }); if (!path) return null
    const line = ease([...lead, ...path], planned ? 5 : 6), end = onWays(line[line.length - 1]); if (end.d > 40) return null
    const whole = joinTo(line, end.w.line); if (more.fits && !more.fits(whole)) return null
    return lay(role, kind, width, whole, more.crossing, more.hold ?? line[0])
  }
  const siteFree = (x: number, y: number) => { const n = onWays([x, y]); if (n.d < n.w.hw + 27) return false; for (let i = -24; i <= 24; i += 8) for (let j = -24; j <= 24; j += 8) if (ground.at(x + i, y + j) & OPEN) return false; return true }
  let mill = millSite(q, c, land, radius, siteFree); let hill: Point | null = null, mine: Streets['mine'] = null
  if (mill) { const front: Point = [mill.x + mill.nx * 27, mill.y + mill.ny * 27], end = onWays(front); if (end.d > 20 && !reach('mill', 'lane', 8, front, [go(front, [mill.nx, mill.ny], 0)])) mill = null }
  if (c.reason === 'mill' && !mill) return null
  // the streets that come later go round the mill
  const pastMill = (x: number, y: number, by = 30) => !mill || hypot(x - mill.x, y - mill.y) > by; if (mill) router.close((x, y) => !pastMill(x, y, 26))
  const high = (lo: number, hi: number, avoid: Point[]) => { let best = null as Point | null, bv = -1; for (let k = 0; k < 160; k++) { const x = q.range(90, W - 90), y = q.range(90, H - 90), d = gapTo([x, y], C); if (d < lo || d > hi || !land.dry(x, y, 21) || land.barred(x, y) || avoid.some((p) => gapTo(p, [x, y]) < 190) || onWays([x, y]).d < 60) continue; const v = land.height(x, y); if (v > bv) { bv = v; best = [x, y] } } return best }
  if (c.reason === 'mine') { const at = high(radius + 70, radius + 330, []), way = at && reach('mine', 'lane', 11, at); if (!at || !way) return null; const plan = q.pick(['round', 'long', 'two'] as const), roomy = Array.from({ length: 12 }, (_, i) => go(at, turnBy([1, 0], i * 30), 56)).every((p) => land.dry(...p, 6)); mine = { at, plan: roomy ? plan : 'round', lie: pointAt(way.line, 30).angle + 90 } }

  // a second way over the river, for the fields on the other bank
  const far: Point = [-inland[0], -inland[1]]
  if (land.river && (!bridged || (c.size === 'town' && q() < .75))) {
    const r = land.river, long = lineLength(r.line), s = clamp(near.s + (bridged ? q.range(230, 330) : q.range(0, 90)) * (q() < .5 ? 1 : -1), 90, long - 90), p = pointAt(r.line, s), first = pointAt(r.line, near.s)
    // never two bridges side by side
    if (p.x > 90 && p.y > 90 && p.x < W - 90 && p.y < H - 90 && (!bridged || gapTo([p.x, p.y], [first.x, first.y]) > 200)) {
      // on the far bank it runs to the edge of the map, or to the first road that it comes to
      const deck = over(s, C), g = gateFrom(deck[4], far, 40), out = g && router.find(deck[4], g.at, { join: true })
      if (out) { const e = out[out.length - 1], met = gapTo(e, g!.at) > 1 && onWays(e), w = reach('bridge', 'lane', 10, deck[0], [...(met ? joinTo(out, met.w.line) : [...out, beyond(g!)]).slice(1).reverse(), ...deck.slice(1).reverse()], { crossing: r.hw < 19 && q() < .45 ? 'ford' : 'bridge', hold: [p.x, p.y] }); if (w && !met) gates.push(g!.at) }
    }
  }
  // roads and farm lanes into the widest open gaps between the ways that leave the town
  const outward = (i: number): boolean => {
    const R = radius + 90, hit: number[] = []; for (let t = 0; t < 360; t += 6) { const p = go(C, turnBy([1, 0], t), R); if (p[0] < 20 || p[1] < 20 || p[0] > W - 20 || p[1] > H - 20 || !land.dry(...p, 20) || onWays(p).d < 26) hit.push(t) }
    let best = -1, wide = 0; if (!hit.length) { best = q() * 360; wide = 360 } hit.forEach((t, k) => { const next = k + 1 < hit.length ? hit[k + 1] : hit[0] + 360, g = next - t; if (g > wide) { wide = g; best = t + g * q.range(.36, .64) } })
    if (wide < 34) return false
    const d = turnBy([1, 0], best), through = i === 0 && c.size === 'town' || q() < .3
    if (through) { const g = gateFrom(go(C, d, 60), d, 12); if (g) { const w = reach('far', i === 0 && c.size === 'town' ? 'highway' : 'lane', i === 0 && c.size === 'town' ? 20 : 10, g.at, [beyond(g)], { crossing: 'bridge', hold: g.at }); if (w) { gates.push(g.at); return true } } }
    let end: Point | null = null; for (let s = radius + q.range(120, 260); s > radius * .7 && !end; s -= 24) { const p = go(C, d, s); if (p[0] > 60 && p[1] > 60 && p[0] < W - 60 && p[1] < H - 60 && land.dry(...p, 21) && !land.barred(...p) && onWays(p).d > 55) end = p }
    if (end) reach('farm', 'lane', 8, end)
    return true
  }
  for (let i = 0; i < pick(2, 4, 6) && outward(i); i++);
  // a footpath to the high ground comes after them, so that no lane ends on it
  if (q() < pick(.35, .55, .75)) { hill = high(radius + 60, radius + 420, mine ? [mine.at] : []); if (hill && !reach('hill', 'path', 5, hill)) hill = null }

  // ---- blocks near the middle ---------------------------------------------------------------------------------------------
  if (planned) grid()
  blocks()
  return { ways, middle, quay, radius, mill, mine, hill, gates, spread }

  /** The farm lanes that much farmland needs. The town stands by now, so they keep to open ground, and each has a stream of its own: more farmland adds lanes and changes none. */
  function spread(count: number) {
    if (count <= 0) return
    const taken = BUILT | KEPT | WALL | OPEN | FIELD; router.close((x, y) => !ground.free(x, y, 10, taken))
    const ends = ways.flatMap((w) => [w.line[0], w.line[w.line.length - 1]])
    // it joins a road along its side. At the very end of one the two would be rounded into one line, and that would move the older road
    const fits = (line: Point[]) => { const e = line[line.length - 1]; return onWays(e).w.role !== 'hill' && ends.every((z) => gapTo(z, e) > 40) && evenly(line, 5).every((p) => ground.free(...p, 6, BUILT | KEPT | WALL | FIELD)) }
    for (let i = 0; i < count; i++) {
      // each goes to the emptiest ground there is: the spot that lies farthest from every road
      const p = stream(`${seed}/more lanes/${i}`), spots: { at: Point; d: number }[] = []
      for (let k = 0; k < 160; k++) { const at: Point = [p.range(70, W - 70), p.range(70, H - 70)]; if (land.dry(...at, 21) && !land.barred(...at) && ground.free(...at, 16, taken | ROAD)) spots.push({ at, d: Math.min(onWays(at).d, 300) }) }
      spots.sort((a, b) => b.d - a.d || a.at[0] - b.at[0]); for (const { at, d } of spots.slice(0, 12)) if (d > 95) { const w = reach('farm', 'lane', 8, at, [], { fits }); if (w) { w.late = true; break } }
    }
  }

  /** Straight streets beside and across the main road. */
  function grid() {
    const du = pick(104, 122, 138) * q.range(.94, 1.08), dv = pick(86, 96, 104) * q.range(.95, 1.1), nu = pick(1, 1, 2), nv = pick(1, 1, 2), n: Point = [-axis[1], axis[0]], at = (i: number, j: number): Point => [C[0] + axis[0] * i * du + n[0] * j * dv, C[1] + axis[1] * i * du + n[1] * j * dv]
    const ok = (p: Point, z: Point) => evenly([p, z], 10).every(([x, y]) => pastMill(x, y) && land.dry(x, y, 20) && !land.barred(x, y) && x > 45 && y > 45 && x < W - 45 && y < H - 45 && (ground.at(x, y) & OPEN) === 0) && gapTo(C, p) < radius * 1.12 && gapTo(C, z) < radius * 1.12
    // the streets that run beside the main road
    const runs: [number, number, number][] = []
    for (let j = -nv; j <= nv; j++) { if (!j) continue; let lo = 0, hi = 0; while (lo > -nu && ok(at(lo, j), at(lo - 1, j))) lo--; while (hi < nu && ok(at(hi, j), at(hi + 1, j))) hi++; if (hi > lo) runs.push([j, lo, hi]) }
    const has = (i: number, j: number) => runs.some(([k, lo, hi]) => k === j && i >= lo && i <= hi)
    const corners = (p: Point, z: Point): Point[] => { const l = gapTo(p, z), d: Point = [(z[0] - p[0]) / l, (z[1] - p[1]) / l]; return [p, go(p, d, 13), go(p, d, l / 2), go(z, d, -13), z] }
    for (let i = -nu; i <= nu; i++) for (const s of [-1, 1]) {
      let j = 0; while (Math.abs(j) < nv && has(i, j + s) && okFrom(at(i, j), at(i, j + s), j === 0)) j += s
      if (!j) continue
      const m = nearest(ways[0].line, ...at(i, 0)); if (m.d > 16) continue
      lay('street', c.size === 'town' && i === 0 ? 'street' : 'lane', c.size === 'town' ? (i === 0 ? 12 : 11) : 9, corners([m.x, m.y], at(i, j)))
    }
    for (const [j, lo, hi] of runs) lay('street', 'lane', c.size === 'town' ? 11 : 9, corners(at(lo, j), at(hi, j)))
    function okFrom(p: Point, z: Point, fromMain: boolean) { return evenly([p, z], 10).every(([x, y], k) => (pastMill(x, y) && land.dry(x, y, 20) && !land.barred(x, y) && x > 45 && y > 45 && x < W - 45 && y < H - 45 && (middle?.paved || (ground.at(x, y) & OPEN) === 0)) || (fromMain && k === 0)) }
  }

  /** Lanes through the widest ground that no road reaches yet, each from one road to another, so that there are ways round and not only ways out. */
  function blocks() {
    const step = 13, spots: { p: Point; d: number }[] = [], want = pick(74, 66, 54), most = pick(1, 5, 14), wobble = planned ? .03 : .16
    for (let x = C[0] - radius; x <= C[0] + radius; x += step) for (let y = C[1] - radius; y <= C[1] + radius; y += step) { const p: Point = [x + q.range(-4, 4), y + q.range(-4, 4)]; if (gapTo(p, C) > radius || p[0] < 60 || p[1] < 60 || p[0] > W - 60 || p[1] > H - 60 || !land.dry(...p, 21) || land.barred(...p) || (ground.at(...p) & OPEN)) continue; spots.push({ p, d: onWays(p).d }) }
    let ends = 0
    for (let k = 0; k < most * 5 && ways.length < 60; k++) {
      let best = -1, bv = want; spots.forEach((s, i) => { const v = Math.min(s.d, 95) - gapTo(s.p, C) / radius * 16; if (s.d > want * .72 && v > bv - 14) { bv = v + 14; best = i } })
      if (best < 0 || !(best in spots)) break
      const { p } = spots[best]; spots[best].d = 0
      const tries: { at: Point; w: Way; d: number }[] = []; for (const w of ways) { if (w.role === 'hill') continue; for (let i = 0; i < w.line.length; i += 3) { const z = w.line[i], d = gapTo(z, p); if (d > 215 || !land.dry(...z, 21) || z[0] < 30 || z[1] < 30 || z[0] > W - 30 || z[1] > H - 30) continue; const busy = ways.reduce((n, o) => n + (gapTo(o.line[0], z) < 34 || gapTo(o.line[o.line.length - 1], z) < 34 ? 46 : 0), 0); tries.push({ at: z, w, d: d + busy }) } }
      tries.sort((x, y) => x.d - y.d || x.at[0] - y.at[0] || x.at[1] - y.at[1])
      const clear = (from: Point, to: Point, w: Way) => { const l = evenly([from, to], 7); return l.every((r, i) => pastMill(...r) && (land.dry(...r, 18) && !land.barred(...r) || i > l.length - 3) && (i > l.length - 2 || (ground.at(...r) & OPEN) === 0) && (gapTo(r, to) < 22 || onWays(r).d > 17)) && square(from, to, w) }
      const square = (from: Point, to: Point, w: Way) => { const t = rad(nearest(w.line, ...to).angle), l = gapTo(from, to) || 1; return Math.abs((to[0] - from[0]) / l * -sin(t) + (to[1] - from[1]) / l * cos(t)) > .62 }
      const one = tries.find((t) => clear(p, t.at, t.w)); if (!one) continue
      const v: Point = [p[0] - one.at[0], p[1] - one.at[1]], vl = gapTo(p, one.at) || 1
      const two = tries.find((t) => { const l = gapTo(t.at, p) || 1; return ((t.at[0] - p[0]) * v[0] + (t.at[1] - p[1]) * v[1]) / l / vl > .35 && gapTo(t.at, one.at) > 60 && clear(p, t.at, t.w) })
      if (!two && (ends >= pick(1, 2, 3) || vl < 50)) continue
      const bend = (from: Point, to: Point): Point => { const l = gapTo(from, to), s = q.range(-wobble, wobble) * l; return [(from[0] + to[0]) / 2 - (to[1] - from[1]) / l * s, (from[1] + to[1]) / 2 + (to[0] - from[0]) / l * s] }
      const line = two ? [one.at, bend(one.at, p), p, bend(p, two.at), two.at] : [go(p, v, 26 / vl), p, bend(p, one.at), one.at]; if (!two) ends++
      const w = lay('street', 'lane', c.size === 'town' ? q.int(8, 11) : 8, two ? soften(line) : line); if (w) for (const s of spots) s.d = Math.min(s.d, nearest(w.line, ...s.p).d)
      if (ways.filter((z) => z.role === 'street').length >= most + (planned ? 8 : 0)) break
    }
  }
}
/** The green once more, when every road lies where it will be drawn. A lane that came later, or the rounding of a join, may have taken a corner of it. So its grass
 *  is drawn in to the verge again, or given up when too little is left. `lines` are the roads as they will be drawn, each with half its width. */
export function trimGreen(streets: Streets, lines: { line: Point[]; hw: number }[]): void {
  const { middle, quay } = streets; if (!middle || middle.paved) return
  const mid = polyCentroid(middle.ring), near = lines.map((l) => ({ at: indexed(l.line), hw: l.hw })), free = (p: Point) => near.every((l) => { const n = nearestIn(l.at, p[0], p[1], l.hw + 3); return !n || n.d > l.hw + 2 }) && !(quay && inPoly(quay.ring, ...p)), whole = (r: Point[]) => evenly(r.concat([r[0]]), 3).every(free)
  if (whole(middle.ring)) return
  let pull = middle.ring; for (let k = 0; k < 24 && !whole(pull); k++) pull = pull.map((p, i): Point => { const a = pull[(i + pull.length - 1) % pull.length], z = pull[(i + 1) % pull.length]; return evenly([a, p, z], 3).every(free) ? p : go(mid, [p[0] - mid[0], p[1] - mid[1]], .93) })
  pull = pull.map(tidyPoint); streets.middle = whole(pull) && areaOf(pull) > 500 ? { shape: { type: 'poly', points: pull }, ring: pull, paved: false } : null
}
/** The same line with its inner corners rounded, and its ends where they were. */
const soften = (l: Point[]) => ease(l, 5, 1.2)
/** A shape's outline with a point about every 4 feet. */
function ringOf(s: Shape): Point[] {
  if (s.type !== 'poly' && s.type !== 'free') return []
  let p = s.points; if (s.type === 'free') for (let k = 0; k < 2; k++) { const o: Point[] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } p = o }
  return p
}
/** Where a mill stands: at the water, a short walk from the middle. Without running water it stands on open ground and has no wheel. */
function millSite(q: Stream, c: TownChoices, land: Land, radius: number, free: (x: number, y: number) => boolean): Streets['mill'] {
  const must = c.reason === 'mill', on = land.river ?? land.brook, [W, H] = land.size; if (!must && (!on || q() > .7)) return null
  if (on) {
    const m = nearest(on.line, ...land.centre), long = lineLength(on.line)
    for (let k = 0; k < 40; k++) {
      const s = m.s + (q() < .5 ? -1 : 1) * q.range(must ? 90 : 130, must ? 210 : 260) * (radius / 260 + .25), p = pointAt(on.line, clamp(s, 20, long - 20)), a = rad(p.angle); let n: Point = [-sin(a), cos(a)]; if ((land.centre[0] - p.x) * n[0] + (land.centre[1] - p.y) * n[1] < 0) n = [-n[0], -n[1]]
      if (p.x < 110 || p.y < 110 || p.x > W - 110 || p.y > H - 110) continue
      for (let out = on.hw + 14; out < on.hw + 26; out += 1) { const x = p.x + n[0] * out, y = p.y + n[1] * out; let ok = true; for (let i = -20; i <= 20 && ok; i += 5) for (const d of [-13, 13]) if (land.water.depth(x + cos(a) * i + n[0] * d, y + sin(a) * i + n[1] * d) > -1.6) ok = false; if (ok && !land.barred(x + n[0] * 27, y + n[1] * 27) && free(x, y)) return { x, y, angle: p.angle, nx: n[0], ny: n[1], wheel: out < on.hw + 21, on: on.hw } }
    }
  }
  if (!must) return null
  for (let k = 0; k < 160; k++) { const t = q() * Math.PI * 2, d = q.range(120, 200) * (radius / 260 + .3), x = land.centre[0] + cos(t) * d, y = land.centre[1] + sin(t) * d; if (x > 80 && y > 80 && x < W - 80 && y < H - 80 && land.dry(x, y, 21) && !land.barred(x, y) && free(x, y)) { const n: Point = [-cos(t), -sin(t)]; return { x, y, angle: t * 180 / Math.PI + 90, nx: n[0], ny: n[1], wheel: false, on: 0 } } }
  return null
}
