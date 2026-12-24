// The buildings of a new town. The ones with a purpose take the places that suit them, then houses fill the frontages from the middle outwards:
// wall to wall at the centre, further apart and further back from the road towards the edge. Farms stand by themselves beyond.
import { sin, cos, atan2, hypot } from '../core/exact'
import { stream, nearest, rad, deg, tidyAngle, round1, corners, rectsOverlap, lerp, clamp, noise2, inPoly, evenly, signedArea, inRect, boundsOf } from '../core/geometry'
import { sample } from '../core/grid'
import type { Stream } from '../core/geometry'
import type { RoadNet } from '../core/roads'
import type { Building, BuildingKind, DoorSide, Point, Roof } from '../core/types'
import type { Land } from './land'
import { ANY, BUILT, FIELD, KEPT, OPEN, ROAD, WALL, WATER } from './ground'
import type { Ground } from './ground'
import type { Streets, Way } from './streets'
import type { TownChoices } from './options'

export type Purpose = 'home' | 'inn' | 'tavern' | 'temple' | 'hall' | 'smithy' | 'shop' | 'mill' | 'store' | 'warehouse' | 'farmhouse' | 'barn' | 'shed' | 'wing' | 'tower' | 'minehouse' | 'boathouse'
/** A building, with what the later steps need to know about it: which way its back lies, and how far from the middle it is (0 in the middle, 1 at the edge). */
export interface Built { b: Building; purpose: Purpose; back: Point; out: number }
/** A line that buildings can stand along. `nx`, `ny` point away from the road or the square, to where the building goes. */
interface Front { pts: Point[]; nx: number[]; ny: number[]; way: Way | null; square: boolean; quay: boolean }
export interface Farm { x: number; y: number; angle: number; yard: Point[] }
export interface Plots {
  built: Built[]
  farms: Farm[]
  /** The farmhouse of a hamlet without an inn where a party can sleep in the hay. */
  hayloft: Built | null
  /** The graveyard beside the temple. Nothing is given when there was no room for one. */
  graves: { x: number; y: number; length: number; depth: number; angle: number; /** It lies beside the temple and not behind it. */ side: boolean } | null
  /** The share of the homes that the wall holds, from 0 to 1. The farmhouses outside count as well. */
  held: number
  /** One farm more, for much farmland, on the roads as they are now. Nothing that stands already moves for it. */
  another(net: RoadNet): { built: Built[]; farm: Farm } | null
}

const STEP = 4, DOOR: Record<DoorSide, number> = { s: 90, n: -90, e: 0, w: 180 }

function makeFronts(streets: Streets, net: RoadNet): Front[] {
  const fronts: Front[] = []
  const add = (line: Point[], off: number, side: number, way: Way | null, square: boolean, closed = false, quay = false) => {
    const p = evenly(line, STEP), nx: number[] = [], ny: number[] = [], pts = p.map((z, i): Point => { const a = p[closed ? (i - 1 + p.length) % p.length : Math.max(0, i - 1)], b = p[closed ? (i + 1) % p.length : Math.min(p.length - 1, i + 1)], l = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) || 1; nx.push(-(b[1] - a[1]) / l * side); ny.push((b[0] - a[0]) / l * side); return [z[0] + nx[i] * off, z[1] + ny[i] * off] })
    fronts.push({ pts, nx, ny, way, square, quay })
  }
  for (const w of streets.ways) { const m = net.byId.get(w.road.id); if (m) for (const s of [1, -1]) add(m.line, w.hw, s, w, false) }
  for (const o of [streets.middle, streets.quay]) if (o && o.paved) { const ring = o.ring.concat([o.ring[0]]); add(ring, 0, signedArea(o.ring) > 0 ? -1 : 1, null, true, false, o === streets.quay) }
  return fronts
}

const PALETTE: [Roof, number][][] = [
  [['tile', 60], ['slate', 18], ['shingle', 22]], [['thatch', 50], ['shingle', 25], ['tile', 25]], [['slate', 62], ['shingle', 28], ['tile', 10]], [['shingle', 55], ['tile', 25], ['thatch', 20]],
]

/** Nothing is given when a town that lives from its mill has no room for the mill. That is known at once, before the other houses are built. */
export function buildPlots(seed: string, c: TownChoices, land: Land, ground: Ground, streets: Streets, roads: RoadNet, wall: Point[] | null): Plots | null {
  const q = stream(seed + '/plots'), { size, centre: C, water } = land, [W, H] = size, built: Built[] = [], radius = streets.radius, crowd = noise2(seed + '/crowd', 150)
  let net = roads, fronts = makeFronts(streets, net), taken = OPEN | WALL | KEPT, count = 0; const id = () => 'building-' + (++count).toString(36)
  const pick = <T>(a: T, b: T, d: T) => c.size === 'hamlet' ? a : c.size === 'village' ? b : d
  const roadAt = (x: number, y: number) => net.grid ? sample(net.grid, x, y) : 1000
  // the roofs of a place mostly look alike, because its people use what the land gives them
  const palette = c.reason === 'mine' ? PALETTE[2] : q.pick(c.size === 'town' ? PALETTE.filter((_, i) => i !== 1) : PALETTE)
  const roofFor = (poor: number): Roof => { let r = q() * 100; for (const [k, w] of palette) { r -= w; if (r < 0) return k !== 'thatch' && q() < poor * .4 ? 'thatch' : k } return palette[0][0] }

  const spaces = [streets.middle, streets.quay].filter((o) => o !== null).map((o) => ({ ring: o.ring, box: boundsOf(o.ring) }))
  if (streets.mine) { const [x, y] = streets.mine.at, ring = Array.from({ length: 16 }, (_, i): Point => [x + cos(i / 8 * Math.PI) * 52, y + sin(i / 8 * Math.PI) * 52]); spaces.push({ ring, box: boundsOf(ring) }) }
  let graves: Plots['graves'] = null
  /** The ground just outside a building's door. */
  const step = (b: Building): Point => { const a = rad(b.angle + DOOR[b.door]), d = (b.door === 'e' || b.door === 'w' ? b.length : b.depth) / 2 + 4; return [b.x + cos(a) * d, b.y + sin(a) * d] }
  /** Can a building stand here? Dry, on the map, off every road, square and wall, and `gap` feet from its neighbours. */
  const fits = (b: Building, gap: number, road = 2.2) => {
    const ring = corners(b, .5); if (ring.some(([x, y]) => x < 16 || y < 16 || x > W - 16 || y > H - 16)) return false
    const r = hypot(b.length, b.depth) / 2, door = step(b)
    // nobody builds across a neighbour's door
    if (water.depth(...door) > -1) return false
    for (const o of built) if (hypot(o.b.x - b.x, o.b.y - b.y) < r + hypot(o.b.length, o.b.depth) / 2 + 8 && (inRect(b, ...step(o.b), 1.2) || inRect(o.b, ...door, 1.2))) return false
    for (const o of built) if (hypot(o.b.x - b.x, o.b.y - b.y) < r + hypot(o.b.length, o.b.depth) / 2 + gap && rectsOverlap(b, o.b, gap)) return false
    const a = rad(b.angle), cs = cos(a), sn = sin(a), nu = Math.max(2, Math.ceil(b.length / 5)), nv = Math.max(2, Math.ceil(b.depth / 5))
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = (i / nu - .5) * (b.length + 1), v = (j / nv - .5) * (b.depth + 1), x = b.x + u * cs - v * sn, y = b.y + u * sn + v * cs; if (roadAt(x, y) < road || water.depth(x, y) > -1.5) return false; for (const s of spaces) if (x > s.box[0] && x < s.box[2] && y > s.box[1] && y < s.box[3] && (inPoly(s.ring, x, y) || nearest(s.ring, x, y).d < 1)) return false }
    // the sharp corner of a square can reach in between those spots
    for (const { ring: open, box } of spaces) if (b.x > box[0] - r && b.x < box[2] + r && b.y > box[1] - r && b.y < box[3] + r && open.some((p) => inRect(b, ...p, 1))) return false
    return !(graves && (rectsOverlap(b, graves, 1) || inRect(graves, ...door, 1))) && !ground.hits(ring, taken)
  }
  const put = (b: Building, purpose: Purpose, back: Point, out: number) => { const o = { b, purpose, back, out }; built.push(o); ground.markArea(corners(b, 2.5), BUILT); return o }
  /** A building of a size on a front, `s` steps along it. `gable`: its narrow end faces the road. */
  const onFront = (f: Front, i: number, kind: BuildingKind, long: number, deep: number, set: number, look: { roof: Roof; storeys: number; gable?: boolean }): { b: Building; back: Point } | null => {
    const wide = look.gable ? deep : long, into = look.gable ? long : deep, k = Math.max(1, Math.round(wide / 2 / STEP)), a = f.pts[i - k], z = f.pts[i + k]; if (!a || !z) return null
    const l = hypot(z[0] - a[0], z[1] - a[1]); if (l < wide * .55) return null
    let nx = -(z[1] - a[1]) / l, ny = (z[0] - a[0]) / l; if (nx * f.nx[i] + ny * f.ny[i] < 0) { nx = -nx; ny = -ny }
    const mx = (a[0] + z[0]) / 2, my = (a[1] + z[1]) / 2; let push = 0; for (let j = i - k; j <= i + k; j++) push = Math.max(push, (f.pts[j][0] - mx) * nx + (f.pts[j][1] - my) * ny)
    if (push > 14) return null
    const d = push + set + into / 2, face = deg(atan2(-ny, -nx)), door: DoorSide = look.gable ? 'e' : 's'
    return { b: { id: '', kind, x: round1(mx + nx * d), y: round1(my + ny * d), length: round1(long), depth: round1(deep), angle: tidyAngle(look.gable ? face : face - 90), roof: look.roof, storeys: look.storeys, door }, back: [nx, ny] }
  }
  const outOf = (x: number, y: number) => hypot(x - C[0], y - C[1]) / radius
  /** Tries the best places first for a building with a purpose: `want` gives a place its cost, or nothing when it will not do. */
  const settle = (purpose: Purpose, kind: BuildingKind, long: number, deep: number, look: { roof: Roof; storeys: number; gable?: boolean }, set: number, want: (x: number, y: number, f: Front) => number | null, gap = 2, also: (b: Building, back: Point) => boolean = () => true): Built | null => {
    const list: { f: Front; i: number; v: number }[] = []
    for (const f of fronts) for (let i = 2; i < f.pts.length - 2; i += 2) { const v = want(f.pts[i][0] + f.nx[i] * (set + deep / 2), f.pts[i][1] + f.ny[i] * (set + deep / 2), f); if (v !== null) list.push({ f, i, v: v + q() * 6 }) }
    list.sort((x, y) => x.v - y.v)
    for (const { f, i } of list) { const o = onFront(f, i, kind, long, deep, set, look); if (o && fits(o.b, gap) && also(o.b, o.back)) { o.b.id = id(); return put(o.b, purpose, o.back, outOf(o.b.x, o.b.y)) } }
    return null
  }
  const from = (p: Point, x: number, y: number) => hypot(x - p[0], y - p[1])
  const inside = (x: number, y: number) => !wall || inPoly(wall, x, y)

  // ---- the ones with a purpose ----------------------------------------------------------------------------------------
  const heart = streets.middle ? streets.middle.ring.reduce((p, z): Point => [p[0] + z[0] / streets.middle!.ring.length, p[1] + z[1] / streets.middle!.ring.length], [0, 0] as Point) : C
  if (streets.mill) { const m = streets.mill, face = deg(atan2(m.ny, m.nx)), b: Building = { id: id(), kind: 'mill', x: round1(m.x), y: round1(m.y), length: 40, depth: 24, angle: tidyAngle(face - 90), roof: roofFor(0), storeys: 2, door: 's' }; if (fits(b, 2)) { put(b, 'mill', [-m.nx, -m.ny], outOf(b.x, b.y)); const s = { ...b, id: '', kind: 'granary' as const, length: 24, depth: 17, storeys: 1 }; for (const e of [38, -38]) { const a = rad(b.angle), o = { ...s, x: round1(b.x + cos(a) * e + m.nx * 4), y: round1(b.y + sin(a) * e + m.ny * 4) }; if (fits(o, 3)) { o.id = id(); put(o, 'store', [-m.nx, -m.ny], outOf(o.x, o.y)); break } } } else if (c.reason === 'mill') return null; else count-- }
  const onMain = (f: Front) => f.way?.role === 'main', paved = !!streets.middle?.paved, atHeart = (f: Front, x: number, y: number) => paved ? (f.square ? 0 : 60) + from(heart, x, y) * .5 : from(heart, x, y)
  if (c.size === 'town' || (c.size === 'village' && q() < .6)) settle('hall', 'hall', pick(44, 48, 58), pick(26, 28, 32), { roof: palette[0][0] === 'thatch' ? 'shingle' : 'slate', storeys: 2 }, 5, (x, y, f) => inside(x, y) ? atHeart(f, x, y) : null, 5)
  if (streets.quay) { const mid = streets.quay.out[streets.quay.out.length >> 1]; for (let i = 0, n = pick(1, 2, 4); i < n; i++) settle('warehouse', 'granary', q.int(28, 36), q.int(20, 24), { roof: roofFor(0), storeys: 2, gable: q() < .5 }, 3, (x, y, f) => f.quay && from(mid, x, y) < 130 ? from(mid, x, y) : null, 3); settle('boathouse', 'shed', 24, 15, { roof: 'shingle', storeys: 1 }, 3, (x, y) => from(mid, x, y) < 190 ? Math.abs(from(mid, x, y) - 90) : null, 3) }
  // the graveyard lies behind the temple or beside it. It is set apart now, before the houses take the ground
  const yardBy = (b: Building, back: Point): Plots['graves'] => {
    const a: Point = [-back[1], back[0]]
    for (const [s, d] of [[0, b.depth / 2 + 27], [b.length / 2 + 26, 4], [-b.length / 2 - 26, 4]]) for (const [l, w] of [[52, 40], [42, 34]]) {
      const side = d < 10, r = { x: round1(b.x + a[0] * s + back[0] * d), y: round1(b.y + a[1] * s + back[1] * d), length: side ? w : l, depth: side ? l * .8 : w, angle: tidyAngle(b.angle), side }, ring = corners(r)
      if (ring.every(([x, y]) => x > 8 && y > 8 && x < W - 8 && y < H - 8 && inside(x, y)) && !ground.hits(ring, ANY) && evenly(ring.concat([ring[0]]), 4).every(([x, y]) => roadAt(x, y) > 1.5) && !built.some((o) => rectsOverlap(r, o.b, 1) || inRect(r, ...step(o.b), 1)) && !rectsOverlap(r, b, .5) && !inRect(r, ...step(b), 1)) return r
    }
    return null
  }
  if (c.size !== 'hamlet') {
    const look = { roof: 'slate' as const, storeys: 3 }, where = (x: number, y: number, f: Front) => inside(x, y) && !onMain(f) ? Math.abs(from(heart, x, y) - radius * .42) - land.height(x, y) * 60 : null, long = pick(40, 46, 60), deep = pick(22, 25, 30)
    if (settle('temple', 'temple', long, deep, look, 16, where, 10, (b, back) => (graves = yardBy(b, back)) !== null)) ground.markArea(corners(graves!), KEPT); else settle('temple', 'temple', long, deep, look, 16, where, 10)
  }
  // an inn stands wherever travellers come by. A hamlet round a mill or a mine may have no more than an alehouse
  if (c.size !== 'hamlet' || q() < .7 || (c.reason !== 'mill' && c.reason !== 'mine')) settle('inn', 'inn', pick(40, 46, 52), pick(24, 26, 28), { roof: roofFor(0) === 'thatch' ? 'tile' : palette[0][0], storeys: 2 }, 5, (x, y, f) => onMain(f) || f.square ? from(heart, x, y) * .7 + (f.square ? 20 : 0) : null, 4)
  for (let i = 0, n = pick(built.some((o) => o.purpose === 'inn') ? 0 : 1, 1, 2); i < n; i++) settle('tavern', 'tavern', 38, 24, { roof: roofFor(.2), storeys: 2 }, 4, (x, y, f) => (onMain(f) || f.square || f.way?.role === 'quay') ? Math.abs(from(heart, x, y) - radius * (.35 + i * .3)) : null, 3)
  settle('smithy', 'smithy', 30, 21, { roof: palette[0][0] === 'thatch' ? 'shingle' : 'slate', storeys: 1 }, 5, (x, y, f) => onMain(f) ? Math.abs(from(heart, x, y) - radius * .62) : null, 5)
  const trade = c.reason === 'market' ? 2 : 0; for (let i = 0, n = pick(0, 2, 6) + (c.size === 'hamlet' ? 0 : trade); i < n; i++) settle('shop', 'shop', q.int(24, 30), q.int(19, 23), { roof: roofFor(0), storeys: 2, gable: q() < .35 }, 3, (x, y, f) => inside(x, y) && (f.square || onMain(f) || f.way?.role === 'quay') && from(heart, x, y) < radius * .62 ? atHeart(f, x, y) : null, 1.2)
  if (streets.mine) { const p = streets.mine.at; for (const [k, l, d] of [['granary', 28, 20], ['shed', 20, 13], ['smithy', 28, 20], ['shed', 17, 12]] as [BuildingKind, number, number][]) settle('minehouse', k, l, d, { roof: 'shingle', storeys: k === 'granary' ? 2 : 1 }, 6, (x, y, f) => f.way?.role === 'mine' && from(p, x, y) > 66 && from(p, x, y) < 230 ? from(p, x, y) : null, 6) }
  if (streets.hill && q() < .55) { const p = streets.hill, ruin = q() < .6, b: Building = { id: '', kind: ruin ? 'ruin' : 'tower', x: round1(p[0]), y: round1(p[1]), length: 25, depth: 25, angle: tidyAngle(q.range(-40, 40)), roof: 'none', storeys: 3, door: 's' }; for (const by of [22, 30, 38]) { const n = nearest(streets.ways.find((w) => w.role === 'hill')!.line.slice(0, 6), ...p), a = rad(n.angle + 180), o = { ...b, x: round1(p[0] + cos(a) * by), y: round1(p[1] + sin(a) * by), angle: tidyAngle(n.angle - 90) }; if (fits(o, 4)) { o.id = id(); put(o, 'tower', [cos(a), sin(a)], 2); break } } }

  // ---- farms, by themselves on the lanes outside -------------------------------------------------------------------------
  const farms: Farm[] = []
  const farmstead = (q: Stream): boolean => {
    const long = q.int(28, 34), h = settle('farmhouse', 'house', long, q.int(18, 21), { roof: roofFor(.8), storeys: q() < .6 ? 2 : 1 }, q.int(14, 26), (x, y, f) => {
      const o = outOf(x, y); if (!f.way || f.way.role === 'hill' || o < pick(.75, 1.08, 1.12) || (wall && inside(x, y)) || x < 60 || y < 60 || x > W - 60 || y > H - 60) return null
      if (farms.some((z) => from([z.x, z.y], x, y) < 190)) return null
      // a farm lane was made for a farm, so one stands near the far end of it
      const end = f.way.role === 'farm' ? Math.min(from(f.way.line[0], x, y), 260) * .5 - 60 : f.way.role === 'main' ? 60 : 20
      return end + o * 24 + crowd(x, y) * 60
    }, 24)
    if (!h) return false
    // no two farms are laid out the same: each takes one of six plans. A piece stands `s` along the house and `d` behind its middle, turned or not
    const { b, back } = h, a: Point = [-back[1], back[0]], side = q() < .5 ? 1 : -1, base = tidyAngle(b.angle), at = (s: number, d: number): Point => [round1(b.x + a[0] * s * side + back[0] * d), round1(b.y + a[1] * s * side + back[1] * d)], w = b.length / 2, e = b.depth / 2
    const same = side > 0 === (a[0] * cos(rad(base)) + a[1] * sin(rad(base)) > 0), wood: Roof = q() < .5 ? 'thatch' : 'shingle', L = q.range(38, 50), D = q.range(21, 25), l = q.range(18, 26), d = q.range(11, 14)
    type Piece = [kind: 'barn' | 'shed' | 'granary', s: number, d: number, long: number, deep: number, door: 'in' | 'out' | 'front' | 'back']
    const plan = q.int(0, 5) , pieces: Piece[] = [
      // a barn down one side, a shed across the back
      [['barn', w + D / 2 + 9, 12 + q() * 12, L, D, 'in'], ['shed', q.range(-w, w * .4), e + 26 + q() * 9, l, d, 'front']],
      // four sides of a court
      [['barn', q.range(-5, 5), e + 36 + D / 2, L, D, 'front'], ['shed', w + 8 + d / 2, e + 16, l + 4, d, 'in'], ['shed', -w - 8 - d / 2, e + 18, l, d, 'out']],
      // a long house with the barn at the end of it, in one line
      [['barn', w + L / 2 + 1.5, (D - b.depth) / 2, L, D, 'back'], ['shed', -w * .3, e + 24 + q() * 8, l, d, 'front']],
      // two barns that face one another
      [['barn', w + D / 2 + 7, e + 14, L, D, 'in'], ['barn', -w - D / 2 - 7, e + 20, L * .72, D * .85, 'out']],
      // a smallholding
      [['shed', w + 6 + d / 2, e + 4 + q() * 6, l, d, 'in']],
      // the barn stands well back, with a corn store beside it
      [['barn', w * q.range(-.4, .8), e + 40 + D / 2, L, D, 'front'], ['granary', w + 14, e + 22, 20, 16, 'in']],
    ][plan] as Piece[]
    const kept: Building[] = []
    for (const [kind, s, back2, long2, deep2, door] of pieces) {
      const turned = door === 'in' || door === 'out', [x, y] = at(s, back2), one: Building = { id: '', kind, x, y, length: round1(long2), depth: round1(deep2), angle: tidyAngle(base + (turned ? 90 : 0) + (kind === 'shed' ? q.range(-6, 6) : 0)), roof: kind === 'barn' ? wood : 'shingle', storeys: 1, door: turned ? ((door === 'in') === same ? 's' : 'n') : door === 'front' ? 's' : 'n' }
      if (hypot(s, back2) < 68 && fits(one, 1) && !kept.some((k) => rectsOverlap(k, one, 3))) kept.push(one)
    }
    for (const k of kept) { k.id = id(); put(k, k.kind === 'barn' ? 'barn' : 'shed', back, h.out) }
    // the trodden ground between them
    const [s0, s1, d0, d1] = [[-w, w + 6, e + 3, e + 18], [-w - 4, w + 4, e + 3, e + 33], [w * .2, w + L - 4, D - e + 3, D - e + 20], [-w - 4, w + 4, e + 3, e + 26], [-w * .5, w + 3, e + 3, e + 14], [-w, w + 3, e + 3, e + 36]][plan], j = () => q.range(-2.5, 2.5)
    farms.push({ x: b.x, y: b.y, angle: base, yard: ([[s0, d0], [(s0 + s1) / 2, d0], [s1, d0], [s1, (d0 + d1) / 2], [s1, d1], [(s0 + s1) / 2, d1], [s0, d1], [s0, (d0 + d1) / 2]] as Point[]).map(([u, v], k) => k === 1 || k === 0 || k === 2 ? at(u, v) : at(u + j(), v + j())) })
    return true
  }
  for (let i = 0, n = pick(3, 4, 5); i < n && farmstead(q); i++);

  // ---- houses, from the middle outwards ----------------------------------------------------------------------------------
  const want = pick(q.int(9, 14), q.int(34, 46), q.int(92, 118)), pull: [Point, number][] = [[C, 0]]
  if (streets.mill && c.reason === 'mill') pull.push([[streets.mill.x, streets.mill.y], .3]); if (streets.quay) pull.push([streets.quay.out[streets.quay.out.length >> 1], .1])
  if (streets.mine) pull.push([streets.mine.at, .85])
  const far = (x: number, y: number) => { let v = Infinity; for (const [p, more] of pull) v = Math.min(v, from(p, x, y) / radius + more); return v + (inside(x, y) ? 0 : .55) }
  const cost = (f: Front, i: number) => { const [x, y] = f.pts[i], w = f.way; return far(x, y) + (crowd(x, y) - .5) * (planned() ? .12 : .42) + (f.square ? -.25 : !w ? 0 : w.role === 'main' ? -.14 : w.role === 'hill' ? 9 : w.role === 'farm' || w.role === 'far' || w.role === 'mill' ? .16 : 0) }
  function planned() { return c.layout === 'planned' }
  interface Row { f: Front; i: number; by: number; v: number; last?: Building }
  const rows: Row[] = []
  for (const f of fronts) { let best = 0, bv = Infinity; for (let i = 0; i < f.pts.length; i += 3) { const v = cost(f, i); if (v < bv) { bv = v; best = i } } rows.push({ f, i: best, by: 1, v: bv }, { f, i: best, by: -1, v: bv }) }
  for (let homes = 0, guard = 0; homes < want && guard < 9000; guard++) {
    let r = rows[0]; for (const o of rows) if (o.v < r.v) r = o
    if (!(r.v < pick(2.4, 2.1, 1.75))) break
    const { f } = r, [x, y] = f.pts[r.i], t = clamp(far(x, y), 0, 1.6), next = (feet: number) => { r.i += r.by * Math.max(1, Math.round(feet / STEP)); r.v = r.i < 0 || r.i >= f.pts.length ? Infinity : cost(f, r.i) }
    if (x < 20 || y < 20 || x > W - 20 || y > H - 20) { next(8); continue }
    const rich = clamp(1.05 - t + (q() - .5) * .5, 0, 1), gable = t < .7 && q() < (c.size === 'town' ? .34 : .16), small = q() < lerp(.15, .72, clamp(t, 0, 1)), kind: BuildingKind = small ? 'cottage' : 'house'
    const long = gable ? q.range(23, 32) : small ? q.range(18, 26) : q.range(22, 33), deep = gable ? q.range(16, 20) : small ? q.range(14.5, 17.5) : q.range(17, 22), wide = gable ? deep : long
    const o = onFront(f, r.i + r.by * Math.round(wide / 2 / STEP), kind, long, deep, lerp(2.6, 11, clamp(t, 0, 1)) * q.range(.85, planned() ? 1.05 : 1.45) + (q() < .06 + t * .1 ? 8 : 0), { roof: roofFor(small ? .35 + t * .4 : 0), storeys: small ? 1 : rich > .8 && q() < .4 ? 3 : 2, gable })
    if (!o || !fits(o.b, t < .72 ? .5 : 3)) { next(4); continue }
    // near the middle a house is moved up until it all but touches the one before it, except where an alley goes through
    const alley = q() < .13, close = t < (c.size === 'town' ? .72 : .5) && !alley, was = r.last
    if (close && was && hypot(was.x - o.b.x, was.y - o.b.y) < 60) {
      const tx = o.back[1], ty = -o.back[0], to = (was.x - o.b.x) * tx + (was.y - o.b.y) * ty > 0 ? 1 : -1
      for (let k = 0; k < 14; k++) { const near = { ...o.b, x: round1(o.b.x + tx * to), y: round1(o.b.y + ty * to) }; if (!fits(near, .5)) break; o.b = near }
    }
    o.b.id = id(); put(o.b, 'home', o.back, t); homes++; r.last = o.b
    // the gap to the next house: an alley at the most in the middle, a garden or an empty plot outside
    next(wide + (close ? .8 : t < .72 ? q.range(6, 12) : lerp(3, 24, clamp((t - .4) / .9, 0, 1)) * q.range(.5, 1.7) + (q() < t * .22 ? 34 : 0)))
  }
  backs(q, built, fits, put, id, roofFor)
  const standing = reached(built)
  // where a hamlet has no inn, a traveller sleeps in the hay of a farm. Without a farm that has a barn, the alehouse is an inn after all
  const barns = standing.filter((o) => o.purpose === 'barn'), hayloft = c.size !== 'hamlet' || standing.some((o) => o.purpose === 'inn') ? null : standing.filter((o) => o.purpose === 'farmhouse' && barns.some((z) => from([z.b.x, z.b.y], o.b.x, o.b.y) < 68)).sort((x, y) => x.out - y.out)[0] ?? null
  if (c.size === 'hamlet' && !hayloft) for (const o of standing) if (o.purpose === 'tavern') { o.purpose = 'inn'; o.b.kind = 'inn' }
  return {
    built: standing, farms, hayloft, graves, held: held(standing),
    another(now) {
      net = now; fronts = makeFronts(streets, net); taken |= FIELD; const had = built.length; if (!farmstead(stream(seed + '/another farm'))) return null
      const all = standing.concat(built.slice(had)); if (reached(all).length < all.length) return null
      standing.push(...built.slice(had)); return { built: built.slice(had), farm: farms[farms.length - 1] }
    },
  }

  /** Every square of a grid that can be walked to from these squares, over squares that are not shut. */
  function flood(w: number, h: number, from: number[], shut: (k: number, i: number, j: number) => boolean): Uint8Array {
    const seen = new Uint8Array(w * h), todo: number[] = [], look = (i: number, j: number) => { if (i < 0 || j < 0 || i >= w || j >= h) return; const k = j * w + i; if (!seen[k] && !shut(k, i, j)) { seen[k] = 1; todo.push(k) } }
    for (const k of from) look(k % w, Math.floor(k / w))
    while (todo.length) { const k = todo.pop()!, i = k % w, j = (k - i) / w; look(i + 1, j); look(i - 1, j); look(i, j + 1); look(i, j - 1) }
    return seen
  }
  /** The buildings whose doors can be walked to from the main road, through no gap that is less than 3 feet wide. A house walled in by its neighbours is left out. */
  function reached(all: Built[]): Built[] {
    const S = 2, w = Math.ceil(W / S), h = Math.ceil(H / S), shut = new Uint8Array(w * h), start = net.roads[0].line.find(([x, y]) => x > 8 && y > 8 && x < W - 8 && y < H - 8)!
    for (const { b } of all) { const r = hypot(b.length, b.depth) / 2 + 2; for (let j = Math.max(0, Math.floor((b.y - r) / S)); j <= Math.min(h - 1, Math.floor((b.y + r) / S)); j++) for (let i = Math.max(0, Math.floor((b.x - r) / S)); i <= Math.min(w - 1, Math.floor((b.x + r) / S)); i++) if (inRect(b, (i + .5) * S, (j + .5) * S, 1.5)) shut[j * w + i] = 1 }
    const seen = flood(w, h, [Math.floor(start[1] / S) * w + Math.floor(start[0] / S)], (k, i, j) => { if (shut[k]) return true; const x = (i + .5) * S, y = (j + .5) * S, use = ground.at(x, y); if ((use & (WATER | WALL)) === 0) return false      // WATER is marked up to 7 feet from the bank, so most of the ground needs no closer look
      return !((water.depth(x, y) < 0 && (use & WALL) === 0) || roadAt(x, y) < 0) })
    return all.filter(({ b }) => { const [x, y] = step(b), i = Math.floor(x / S), j = Math.floor(y / S); return [0, -1, 1].some((v) => [0, -1, 1].some((u) => i + u >= 0 && i + u < w && seen[(j + v) * w + i + u] === 1)) })
  }
  /** The share of the homes that nobody gets to from the edge of the map without a gate, a bridge or a boat. */
  function held(all: Built[]): number {
    if (!wall) return 1
    const S = 4, w = Math.ceil(W / S), h = Math.ceil(H / S), rim: number[] = []; for (let i = 0; i < w; i++) rim.push(i, (h - 1) * w + i); for (let j = 0; j < h; j++) rim.push(j * w, j * w + w - 1)
    const outside = flood(w, h, rim, (_, i, j) => { const x = (i + .5) * S, y = (j + .5) * S; return (ground.at(x, y) & WALL) !== 0 || water.depth(x, y) > 0 }), homes = all.filter((o) => HOMES.includes(o.purpose) || o.purpose === 'farmhouse' || o.b.kind === 'cottage')
    return homes.filter(({ b }) => !outside[Math.floor(b.y / S) * w + Math.floor(b.x / S)]).length / Math.max(1, homes.length)
  }
}
/** What people live in, the farms apart. */
export const HOMES: Purpose[] = ['home', 'shop', 'inn', 'tavern']
/** Behind the houses: a wing on a larger house, a shed at the end of a yard. */
function backs(q: Stream, built: Built[], fits: (b: Building, gap: number, road?: number) => boolean, put: (b: Building, p: Purpose, back: Point, out: number) => Built, id: () => string, roofFor: (poor: number) => Roof) {
  for (const o of built.slice()) {
    if (!['home', 'inn', 'tavern', 'shop'].includes(o.purpose)) continue
    const { b, back } = o, a: Point = [-back[1], back[0]], gable = b.door === 'e', into = gable ? b.length : b.depth, wide = gable ? b.depth : b.length, side = q() < .5 ? 1 : -1, base = gable ? b.angle - 90 : b.angle
    const set = (kind: BuildingKind, long: number, deep: number, s: number, d: number, turn: number, roof: Roof, storeys: number, gap: number, purpose: Purpose) => { const e: Building = { id: '', kind, x: round1(b.x + a[0] * s + back[0] * d), y: round1(b.y + a[1] * s + back[1] * d), length: round1(long), depth: round1(deep), angle: tidyAngle(base + turn), roof, storeys, door: turn ? (side > 0 === (a[0] * cos(rad(base)) + a[1] * sin(rad(base)) > 0) ? 's' : 'n') : 's' }; if (!fits(e, gap)) return false; e.id = id(); put(e, purpose, back, o.out); return true }
    if (o.purpose !== 'home' || (b.storeys > 1 && q() < .3)) { const l = o.purpose === 'home' ? q.range(12, 17) : q.range(18, 26), d = Math.min(wide * .5, q.range(11, 15)); if (set(b.kind === 'house' || b.kind === 'cottage' ? 'cottage' : 'shed', l, d, side * (wide - d) / 2, into / 2 + l / 2 + .4, 90, b.roof, 1, .2, 'wing')) continue }
    if (q() < .2) set('shed', q.range(10, 15), q.range(8, 10), side * q.range(0, wide * .4), into / 2 + q.range(12, 26), 0, roofFor(.5), 1, 2.5, 'shed')
  }
}
