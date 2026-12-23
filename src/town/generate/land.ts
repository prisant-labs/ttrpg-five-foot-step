// The land under a new town: its water, how high the ground lies, and the spot that the town grows from.
// A town file has no heights. The hills here only decide where the water runs from, where the mine is dug, where woods stand and how the roads bend.
import { sin, cos, hypot } from '../core/exact'
import { stream, noise2, nearest, pointAt, lineLength, clamp, smoothstep, tidyPoint, lerp, rad } from '../core/geometry'
import { buildWater, strokeLine } from '../core/water'
import { makeGrid, sample, stampLine } from '../core/grid'
import type { WaterModel } from '../core/water'
import type { Point, WaterStroke } from '../core/types'
import type { TownChoices } from './options'

interface Course { id: string; line: Point[]; hw: number }
export interface Land {
  size: Point
  centre: Point
  waters: WaterStroke[]
  water: WaterModel
  river: Course | null
  brook: Course | null
  /** A pond or a lake. */
  pond: { id: string; x: number; y: number; r: number } | null
  /** The sea: a place for its name, and the way inland. */
  sea: { name: Point } | null
  /** Points from the nearest water to the town's middle. */
  inland: Point
  /** 0 is a valley floor and 1 is a hilltop. */
  height(x: number, y: number): number
  /** Too near a water that only a bridge can cross. A brook does not count. */
  barred(x: number, y: number): boolean
  /** Dry, with `margin` feet to the bank. */
  dry(x: number, y: number, margin?: number): boolean
}

const SIZE: Record<TownChoices['size'], Point> = { hamlet: [900, 620], village: [1200, 800], town: [1600, 1060] }

/** A line from one place to another that wanders like water. Its two ends stay where they are. */
function meander(seed: string, from: Point, to: Point, amount: number, step: number): Point[] {
  const long = hypot(to[0] - from[0], to[1] - from[1]), n = Math.max(2, Math.round(long / step)), ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long
  const broad = noise2(seed + '/broad', step * 3.1), fine = noise2(seed + '/fine', step * 1.3), out: Point[] = []
  for (let i = 0; i <= n; i++) {
    const s = long * i / n, hold = smoothstep(0, .16, i / n) * smoothstep(0, .16, 1 - i / n), side = ((broad(s, 0) - .5) * 2.2 + (fine(s, 0) - .5) * .7) * amount * hold
    out.push(tidyPoint([from[0] + ux * s - uy * side, from[1] + uy * s + ux * side]))
  }
  return out
}
/** The part of a line that a map needs: everything within `far` feet of it. */
const onMap = (line: Point[], size: Point, far: number) => {
  const near = line.map(([x, y]) => x > -far && y > -far && x < size[0] + far && y < size[1] + far), a = near.indexOf(true), b = near.lastIndexOf(true)
  return a < 0 ? line : line.slice(Math.max(0, a - 1), b + 2)
}
/** Where a ray from a place inside the map meets the map's edge. */
export function toEdge(size: Point, [x, y]: Point, dx: number, dy: number): Point {
  const t = Math.min(dx > 1e-9 ? (size[0] - x) / dx : dx < -1e-9 ? -x / dx : Infinity, dy > 1e-9 ? (size[1] - y) / dy : dy < -1e-9 ? -y / dy : Infinity); return [x + dx * t, y + dy * t]
}

export function makeLand(seed: string, c: TownChoices): Land {
  const size = SIZE[c.size], [W, H] = size, q = stream(seed + '/land'), least = Math.min(W, H), k = { hamlet: .8, village: .92, town: 1 }[c.size]
  const waters: WaterStroke[] = []; let river: Course | null = null, brook: Course | null = null, pond: Land['pond'] = null, sea: Land['sea'] = null
  // most places lie near the middle of their map, and one in three well to one side of it. A lake needs the room itself
  const p = stream(seed + '/place'), aside = p() < .34 && !(c.water === 'pond' && c.reason === 'harbour'), shift = (near: number, far: number) => (aside ? p.range(near, far) : p.range(0, near)) * (p() < .5 ? -1 : 1)
  let centre: Point = [W * (.5 + shift(.05, .17)), H * (.5 + shift(.05, .13))], inland: Point
  const course = (id: string, line: Point[], width: number): Course => { const s: WaterStroke = { id, op: 'add', line, width }; waters.push(s); return { id, line: strokeLine(s), hw: width / 2 } }
  const withBrook = q() < (c.reason === 'mill' ? 1 : .6), turn = q() * 360, way: Point = [cos(rad(turn)), sin(rad(turn))]

  if (c.water === 'river') {
    const width = Math.round(q.range(30, 50) * k), n: Point = [-way[1], way[0]], off = (aside ? p.range(.16, .24) : q.range(.05, .13)) * least * (q() < .5 ? -1 : 1), P: Point = [W / 2 + n[0] * off, H / 2 + n[1] * off], far = hypot(W, H) / 2 + 160
    const line = onMap(meander(seed + '/river', [P[0] - way[0] * far, P[1] - way[1] * far], [P[0] + way[0] * far, P[1] + way[1] * far], q.range(60, 115) * k, 120), size, 60)
    river = course('river-1', line, width)
    // the town stands on the side with more room
    const x = nearest(river.line, W / 2, H / 2), a = rad(x.angle), m: Point = [-sin(a), cos(a)], side = (W / 2 - x.x) * m[0] + (H / 2 - x.y) * m[1] >= 0 ? 1 : -1, gap = width / 2 + (c.reason === 'crossing' || c.reason === 'harbour' ? q.range(78, 100) : q.range(105, 145)) * (.55 + .45 * k)
    inland = [m[0] * side, m[1] * side]; centre = [x.x + inland[0] * gap, x.y + inland[1] * gap]
    if (withBrook) {
      // a brook comes down from the edge of the map and joins the river, well away from the middle of the town
      const long = lineLength(river.line), up = q() < .5 ? -1 : 1, at = pointAt(river.line, clamp(x.s + up * q.range(.2, .3) * W, 60, long - 60)), bank = q() < .5 ? 1 : -1
      const lean = q.range(-25, 25), d: Point = [m[0] * bank * cos(rad(lean)) + cos(a) * up * .75, m[1] * bank * cos(rad(lean)) + sin(a) * up * .75], l = hypot(...d), end = toEdge(size, [clamp(at.x, 1, W - 1), clamp(at.y, 1, H - 1)], d[0] / l, d[1] / l)
      if (hypot(end[0] - at.x, end[1] - at.y) > 150) brook = course('brook-1', meander(seed + '/brook', [end[0] + d[0] / l * 90, end[1] + d[1] / l * 90], [at.x, at.y], 34, 62), Math.round(q.range(8, 12)))
    }
  } else if (c.water === 'coast') {
    const side = q.int(0, 3), wide = side === 0 || side === 2, A = wide ? W : H, D = wide ? H : W, share = q.range(.2, .27) * (wide ? 1.12 : .95), slope = q.range(-.16, .16), mid = A * (.5 + shift(.08, .2))
    const broad = noise2(seed + '/shore', 240), fine = noise2(seed + '/shore/fine', 80), deep = (a: number) => clamp(D * (share + slope * (a / A - .5)) + (broad(a, 0) - .5) * 110 + (fine(a, 0) - .5) * 34 + 42 * (1 - smoothstep(30, 190, Math.abs(a - mid))), 50, D * .42)
    const put = (a: number, d: number): Point => tidyPoint(side === 0 ? [a, d] : side === 2 ? [a, H - d] : side === 3 ? [d, a] : [W - d, a]), line: Point[] = []
    for (let a = -110; a <= A + 110; a += 34) line.push(put(a, deep(a)))
    const last = line.length * 34 - 144; for (let a = last; a > -110; a -= 170) line.push(put(a, -110)); line.push(put(-110, -110), line[0])
    waters.push({ id: 'sea-1', op: 'add', line, width: 10, closed: true })
    const o = put(0, 0), i = put(0, 1); inland = [i[0] - o[0], i[1] - o[1]]; centre = put(mid, deep(mid) + q.range(120, 165) * k); sea = { name: put(mid + A * q.range(.16, .26) * (q() < .5 ? -1 : 1), D * share * .42) }
    if (withBrook) { const a = clamp(mid + A * q.range(.2, .3) * (mid > A / 2 ? -1 : 1), 90, A - 90), b = clamp(a + q.range(-.15, .15) * A, 60, A - 60); brook = course('brook-1', meander(seed + '/brook', put(b, D + 90), put(a, deep(a) - 26), 40, 64), Math.round(q.range(8, 13))) }
  } else if (c.water === 'pond') {
    const lake = c.reason === 'harbour', r = lake ? q.range(.27, .34) * least : q.range(30, 44) * (.7 + .3 * k), n: Point = [-way[1], way[0]]
    if (lake) centre = [centre[0] + n[0] * .1 * least, centre[1] + n[1] * .1 * least]
    const far = r + (lake ? q.range(110, 140) * k : c.reason === 'market' || c.size === 'town' ? 150 * k : 30), x = centre[0] - n[0] * far, y = centre[1] - n[1] * far, wobble = noise2(seed + '/pond', .95), ring: Point[] = [], N = lake ? 16 : 11, long = q.range(1.05, 1.3), lie = rad(turn)
    for (let i = 0; i <= N; i++) { const a = (i % N) / N * Math.PI * 2, s = r * (.8 + wobble(5 + cos(a), 5 + sin(a)) * .42), u = cos(a) * s * long, v = sin(a) * s; ring.push(tidyPoint([x + u * cos(lie) - v * sin(lie), y + u * sin(lie) + v * cos(lie)])) }
    waters.push({ id: 'pond-1', op: 'add', line: ring, width: 8, closed: true }); pond = { id: 'pond-1', x, y, r }; inland = n
    if (withBrook) { const lean = rad(q.range(-40, 40)), d: Point = [-n[0] * cos(lean) + n[1] * sin(lean), -n[1] * cos(lean) - n[0] * sin(lean)], e = toEdge(size, [clamp(x, 1, W - 1), clamp(y, 1, H - 1)], ...d); if (hypot(e[0] - x, e[1] - y) > r + 90) brook = course('brook-1', meander(seed + '/brook', [e[0] + d[0] * 90, e[1] + d[1] * 90], [x + d[0] * r * .7, y + d[1] * r * .7], 34, 58), Math.round(q.range(7, 10))) }
  } else inland = [-way[1], way[0]]
  centre = tidyPoint([clamp(centre[0], W * .26, W * .74), clamp(centre[1], H * .28, H * .72)])

  const water = buildWater(waters, size), hills = noise2(seed + '/hills', 430), knolls = noise2(seed + '/knolls', 170), tilt = q() * Math.PI * 2, tx = cos(tilt) / W, ty = sin(tilt) / H
  // how far a place is from the river and from the brook, in coarse squares
  const awayFrom = (line: Point[], cell: number, reach: number) => { const g = makeGrid([-40, -40, W + 40, H + 40], reach, cell); stampLine(g, line, 0, reach); return (x: number, y: number) => Math.min(reach, sample(g, x, y)) }
  const valley = river ? awayFrom(river.line.filter((_, i) => i % 8 === 0), 24, 320) : null, toRiver = river ? awayFrom(river.line, 4, 60) : null, toBrook = brook ? awayFrom(brook.line, 4, 40) : null
  const height = (x: number, y: number) => {
    let h = hills(x, y) * .6 + knolls(x, y) * .22 + (.5 + (x - W / 2) * tx + (y - H / 2) * ty) * .3
    if (valley) h *= lerp(.35, 1, smoothstep(30, 300, valley(x, y))); else if (pond) h *= lerp(.35, 1, smoothstep(pond.r, pond.r + 220, hypot(x - pond.x, y - pond.y))); else if (sea) h *= lerp(.3, 1, smoothstep(0, 1, ((x - centre[0]) * inland[0] + (y - centre[1]) * inland[1] + 150) / 500))
    return clamp(h, 0, 1)
  }
  const barred = (x: number, y: number) => {
    if (river && toRiver!(x, y) < river.hw + 16) return true
    if (water.depth(x, y) < -16) return false
    return !(brook && toBrook!(x, y) < brook.hw + 18 && !(pond && hypot(x - pond.x, y - pond.y) < pond.r * 1.35 + 14) && !(sea && water.depth(x, y) > brook.hw + 3))
  }
  return { size, centre, waters, water, river, brook, pond, sea, inland, height, barred, dry: (x, y, margin = 8) => water.depth(x, y) < -Math.min(margin, 21) }
}
