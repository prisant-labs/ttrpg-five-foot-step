// The land that the town lives from: gardens behind the houses, furlongs of narrow strips along the lanes, pastures, orchards, and the woods that are left over.
import { sin, cos, atan2, hypot } from '../core/exact'
import { stream, noise2, lerp, tidyPoint, tidyAngle, simplify, signedArea, polyArea, evenly, rad, deg, toWorld, round1, clamp, rectsOverlap } from '../core/geometry'
import { makeGrid, contours, sample } from '../core/grid'
import type { RoadNet } from '../core/roads'
import type { Crop, Field, FieldEdge, Point, Wood } from '../core/types'
import type { Land } from './land'
import { ANY, BUILT, FIELD, KEPT, OPEN, ROAD, WALL, WATER, WOOD } from './ground'
import type { Ground } from './ground'
import type { Streets } from './streets'
import type { Built, Plots } from './plots'
import type { TownChoices } from './options'

export interface Farmland { fields: Omit<Field, 'id'>[]; gardens: { x: number; y: number; angle: number; length: number; depth: number }[]; orchards: Point[][]; pastures: Point[][] }

/** Gardens for these buildings. `out` holds the farmland so far. */
export function layGardens(seed: string, ground: Ground, plots: Plots, some: Built[], net: RoadNet, out: Farmland = { fields: [], gardens: [], orchards: [], pastures: [] }): Farmland {
  const q = stream(seed + '/gardens'), edge: FieldEdge = q.pick(['fence', 'fence', 'hedge'] as FieldEdge[])
  for (const o of some) {
    if (!['home', 'farmhouse', 'inn', 'tavern'].includes(o.purpose) || q() > .86) continue
    const { b, back } = o, gable = b.door === 'e', into = gable ? b.length : b.depth, wide = gable ? b.depth : b.length, angle = tidyAngle(gable ? b.angle - 90 : b.angle), a: Point = [cos(rad(angle)), sin(rad(angle))], first = q() < .5 ? 1 : -1, w = wide + q.range(-3, 4), long = q.range(26, 46)
    // behind the house, as deep as there is room for, and beside it if there is none
    const tries: [number, number, number][] = []; for (let l = long; l >= 13; l -= 6) tries.push([0, w, l]); for (const s of [first, -first]) for (const z of [22, 15]) tries.push([s, z, into + q.range(-4, 3)])
    for (const [s, wd, l] of tries) {
      const x = s ? b.x + a[0] * s * (wide / 2 + wd / 2 + 2) + back[0] * 2.5 : b.x + back[0] * (into / 2 + l / 2 + 2), y = s ? b.y + a[1] * s * (wide / 2 + wd / 2 + 2) + back[1] * 2.5 : b.y + back[1] * (into / 2 + l / 2 + 2)
      const r = { x: round1(x), y: round1(y), length: round1(wd), depth: round1(l), angle }, ring = ([[-wd / 2, -l / 2], [wd / 2, -l / 2], [wd / 2, l / 2], [-wd / 2, l / 2]] as Point[]).map(([u, v]) => toWorld(r, u, v))
      if (ground.hits(ring, ANY & ~(BUILT | FIELD)) || evenly(ring.concat([ring[0]]), 3).some((p) => net.grid !== null && sample(net.grid, ...p) < 1.5) || out.gardens.some((g) => Math.abs(g.x - x) < 70 && Math.abs(g.y - y) < 70 && rectsOverlap(g, r, 1.4)) || plots.built.some((h) => Math.abs(h.b.x - x) < 70 && Math.abs(h.b.y - y) < 70 && rectsOverlap(h.b, r, 1.4))) continue
      const z = q(), crop: Crop = z < .38 ? 'veg' : z < .56 ? 'herbs' : z < .68 ? 'beans' : z < .84 ? 'meadow' : z < .92 ? 'fallow' : 'orchard'
      out.fields.push({ shape: { type: 'rect', ...r }, crop: crop === 'orchard' && wd * l < 900 ? 'meadow' : crop, edge: q() < .8 ? edge : 'none', rows: q() < .5 ? angle : tidyAngle(angle + 90) }); out.gardens.push(r); ground.markArea(ring, FIELD); break
    }
  }
  return out
}

/** Fields along the lanes, nearest the town first, until the share of the land that was asked for is under the plough. */
export function layFields(seed: string, c: TownChoices, land: Land, ground: Ground, streets: Streets, net: RoadNet, out: Farmland) {
  const q = stream(seed + '/fields'), [W, H] = land.size, C = land.centre, share = lerp(.008, .31, c.farmland / 100), goal = W * H * share, stony = c.reason === 'mine' || q() < .22, hedge: FieldEdge = stony ? 'wall' : q() < .75 ? 'hedge' : 'fence'
  interface Side { pts: Point[]; n: Point[]; v: number; depth: number }
  const sides: Side[] = []; let laid = 0
  // The land is worked in three great fields that take turns: one in winter wheat, one in barley and beans, one resting. So most strips near one another
  // hold the same crop, with a few of something else among them.
  const start = q() * 360, great = (x: number, y: number) => (Math.floor((((deg(atan2(y - C[1], x - C[0])) - start) % 360 + 360) % 360) / 120)), GREAT: [Crop, Crop][] = [['wheat', 'barley'], ['barley', 'beans'], ['fallow', 'fallow']], ODD: Crop[] = ['wheat', 'barley', 'beans', 'fallow', 'flax', 'veg']
  const wander = noise2(seed + '/fields/where', 260), grass = noise2(seed + '/fields/grass', 210), blocked = ANY, inMap = (p: Point) => p[0] > 9 && p[1] > 9 && p[0] < W - 9 && p[1] < H - 9
  // first the broad furlongs, and when more land is wanted than they can take, smaller pieces between them, as often as it takes to find most of what is left
  for (const size of [0, 1, 1, 2, 2]) {
    if (laid >= goal) break
    sides.length = 0; const small = size > 0, least = [66, 38, 30][size], plot = [4600, 2300, 1500][size]
    for (const w of streets.ways) {
      if (w.role === 'hill') continue
      const m = net.byId.get(w.road.id); if (!m) continue
      const line = evenly(m.line, 10)
      for (const side of [1, -1]) for (let i = 0; i + 6 < line.length;) {
        const n = small ? q.int(6, 10) : q.int(9, 17), part = line.slice(i, i + n + 1); i += n; if (part.length < 6) continue
        const pts: Point[] = [], ns: Point[] = []; part.forEach((p, k) => { const a = part[Math.max(0, k - 2)], b = part[Math.min(part.length - 1, k + 2)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * side, ny = (b[0] - a[0]) / l * side; ns.push([nx, ny]); pts.push([p[0] + nx * (w.hw + 7), p[1] + ny * (w.hw + 7)]) })
        const mid = pts[pts.length >> 1], d = hypot(mid[0] - C[0], mid[1] - C[1]) / streets.radius; sides.push({ pts, n: ns, v: d + wander(...mid) * 1.1, depth: 0 })
      }
    }
    till(least, plot)
  }
  function till(least: number, plot: number) { for (let guard = 0; laid < goal && sides.length && guard < 700; guard++) {
    let k = 0; sides.forEach((s, i) => { if (s.v < sides[k].v) k = i }); const s = sides.splice(k, 1)[0]
    // one direction for the whole block, so that its strips lie side by side, and its front follows the road
    const m = s.n.length >> 1, dir: Point = [(s.n[0][0] + s.n[m][0] * 2 + s.n[s.n.length - 1][0]) / 4, (s.n[0][1] + s.n[m][1] * 2 + s.n[s.n.length - 1][1]) / 4], dl = hypot(...dir) || 1, d: Point = [dir[0] / dl, dir[1] / dl]
    const lean = s.depth ? 0 : q.range(-5, 5), v: Point = [d[0] * cos(rad(lean)) - d[1] * sin(rad(lean)), d[0] * sin(rad(lean)) + d[1] * cos(rad(lean))]
    // the longest run of the front that is open, at the greatest depth that is open too
    let pts = s.pts; while (pts.length > 4 && !clearAt(pts[0], v, least - 6)) pts = pts.slice(1); while (pts.length > 4 && !clearAt(pts[pts.length - 1], v, least - 6)) pts = pts.slice(0, -1)
    if (pts.length < (least < 50 ? 6 : 7)) continue
    let deep = q.range(125, 200); const back = (z: Point, by: number): Point => [z[0] + v[0] * by, z[1] + v[1] * by], ringOf = (by: number) => pts.concat(pts.slice().reverse().map((z) => back(z, by)))
    while (deep > least && (ground.hits(ringOf(deep), blocked) || !pts.every((z) => inMap(back(z, deep))))) deep -= 9
    if (deep <= least) { if (pts.length > 13) { const half = pts.length >> 1; for (const part of [pts.slice(0, half), pts.slice(half)]) sides.push({ pts: part, n: part.map(() => d), v: s.v + .05, depth: s.depth }) } continue }
    const area = polyArea(ringOf(deep)); if (area < plot) continue
    const z = grass(...pts[pts.length >> 1]) + q.range(-.13, .13), use: 'strips' | 'pasture' | 'orchard' | 'meadow' = z < .52 ? 'strips' : z < .66 ? 'pasture' : z < .72 && s.v < 2 ? 'orchard' : z < .86 ? 'pasture' : 'meadow', [lead, second] = GREAT[great(...back(pts[pts.length >> 1], deep / 2))], rows = tidyAngle(deg(atan2(v[1], v[0])))
    if (use === 'strips') {
      // each strip is a share of the front: one household's piece of the great field
      const n = Math.max(1, Math.round((pts.length - 1) / q.range(2.3, 3.1))), theme = q() < .78 ? lead : second; let from = 0
      for (let i = 0; i < n; i++) {
        const to = i === n - 1 ? pts.length - 1 : Math.round((pts.length - 1) * (i + 1) / n); if (to <= from) continue
        const f = pts.slice(from, to + 1), uneven = q.range(-7, 0), l = hypot(f[f.length - 1][0] - f[0][0], f[f.length - 1][1] - f[0][1]) || 1, t: Point = [(f[f.length - 1][0] - f[0][0]) / l * .8, (f[f.length - 1][1] - f[0][1]) / l * .8]
        const inner = f.map((p, j): Point => j === 0 ? [p[0] + t[0], p[1] + t[1]] : j === f.length - 1 ? [p[0] - t[0], p[1] - t[1]] : p), poly = simplify(inner, 1).concat(simplify(inner, 1).reverse().map((p) => back(p, deep + uneven))).map(tidyPoint)
        if (!clearOfRoads(poly)) { from = to; continue }
        out.fields.push({ shape: { type: 'poly', points: poly }, crop: q() < .82 ? theme : q() < .6 ? second : q.pick(ODD), edge: 'none', rows }); from = to
      }
    } else {
      const poly = simplify(pts, 2).concat(simplify(pts, 2).reverse().map((p) => back(p, deep))).map(tidyPoint); if (!clearOfRoads(poly)) continue
      out.fields.push({ shape: { type: 'poly', points: poly }, crop: use, edge: use === 'meadow' && q() < .5 ? 'none' : hedge, rows }); if (use === 'orchard') out.orchards.push(poly); else if (use === 'pasture') out.pastures.push(poly)
    }
    ground.markArea(ringOf(deep), FIELD); laid += area
    // the next furlong begins where this one ends, past a strip of grass for turning the plough
    if (s.depth < (plot < 4600 ? 8 : 5)) { const f = pts.map((p) => back(p, deep + 9)); sides.push({ pts: f, n: f.map(() => v), v: s.v + .16 + q() * .22, depth: s.depth + 1 }) }
  }
  }
  /** The smoothed outline can cut the inside of a bend, so it is measured again against the edge of the road itself. */
  function clearOfRoads(poly: Point[]) { return evenly(poly.concat([poly[0]]), 3).every((p) => net.grid === null || sample(net.grid, ...p) > .5) }
  function clearAt(p: Point, v: Point, by: number) { for (let s = 0; s <= by; s += 8) if (ground.at(p[0] + v[0] * s, p[1] + v[1] * s) & blocked) return false; return true }
}

/** The woods are what nobody has cleared: the far corners and the high ground. Their edge follows the fields and the roads. */
export function layWoods(seed: string, c: TownChoices, land: Land, ground: Ground, streets: Streets): Omit<Wood, 'id'>[] {
  const q = stream(seed + '/woods'), [W, H] = land.size, C = land.centre, cell = 14, g = makeGrid([-42, -42, W + 42, H + 42], 9, cell), broad = noise2(seed + '/woods/broad', 230), fine = noise2(seed + '/woods/fine', 70), open: number[] = []
  const uses = WATER | ROAD | BUILT | OPEN | FIELD | WALL | KEPT, conifer = Math.round(clamp((c.reason === 'mine' ? .55 : .25) + q.range(-.2, .3), 0, 1) * 20) / 20, share = lerp(.3, .13, c.farmland / 100) * q.range(.75, 1.2)
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const x = clamp(g.x0 + i * cell, 6, W - 6), y = clamp(g.y0 + j * cell, 6, H - 6), k = j * g.w + i; if (!ground.free(x, y, 13, uses) && !(x <= 20 || y <= 20 || x >= W - 20 || y >= H - 20) || (ground.at(x, y) & uses)) continue
    const rim = Math.min(x, y, W - x, H - y), near = hypot(x - C[0], y - C[1]) / streets.radius
    const v = -(broad(x, y) + fine(x, y) * .22 + land.height(x, y) * .45 + (rim < 130 ? (1 - rim / 130) * .28 : 0) - (near < 1.35 ? (1.35 - near) * 1.6 : 0)); g.v[k] = v; open.push(v)
  }
  if (!open.length) return []
  open.sort((a, b) => a - b); const level = open[Math.min(open.length - 1, Math.floor(share * g.w * g.h))], rings = contours(g, level), out: Omit<Wood, 'id'>[] = []
  const tidy = (r: Point[]) => simplify(r.concat([r[0]]), 7).slice(0, -1).map(tidyPoint)
  for (const r of rings) if (signedArea(r) > 4200) { const p = tidy(r); if (p.length > 3) { out.push({ shape: { type: 'free', points: p }, op: 'add', conifer }); ground.markArea(p, WOOD) } }
  // a glade or a field inside a wood stays open
  if (out.length) for (const r of rings) if (signedArea(r) < -900) { const p = tidy(r); if (p.length > 3) out.push({ shape: { type: 'free', points: p }, op: 'erase', conifer: 0 }) }
  return out
}
