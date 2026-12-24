// The wall round a town, or the palisade round a smaller place. It runs from bank to bank where the town lies on a river or the sea, and round it otherwise.
import { hypot } from '../core/exact'
import { stream, noise2, pointAt, lineLength, evenly, tidyPoint, hull, polyCentroid, simplify, clamp } from '../core/geometry'
import { sample } from '../core/grid'
import type { RoadNet } from '../core/roads'
import type { Point, WallKind } from '../core/types'
import type { Land } from './land'
import { OPEN, WALL } from './ground'
import type { Ground } from './ground'
import type { Streets } from './streets'
import type { TownChoices } from './options'

export interface TownWall { kind: WallKind; line: Point[]; /** All that lies within it, with the bank as its last side. */ ring: Point[]; towers: Point[]; /** Where a road goes through: its middle, and the wall's own direction there. */ gates: { x: number; y: number; angle: number; half: number }[] }

export function makeWall(seed: string, c: TownChoices, land: Land, streets: Streets, net: RoadNet, ground: Ground): TownWall | null {
  if (c.walls === 'none') return null
  const q = stream(seed + '/wall'), C = land.centre, [W, H] = land.size, kind: WallKind = c.size === 'town' ? 'town' : c.size === 'village' && q() < .3 ? 'stone' : 'palisade', reach = streets.radius * .98
  const roadAt = (x: number, y: number) => net.grid ? sample(net.grid, x, y) : 1000, clearTo = (x: number, y: number) => { const n = Math.ceil(hypot(x - C[0], y - C[1]) / 9); for (let i = 1; i <= n; i++) { const px = C[0] + (x - C[0]) * i / n, py = C[1] + (y - C[1]) * i / n; if (land.barred(px, py) && !land.dry(px, py, 4)) return false } return true }
  // the wall holds the streets of the middle, and the houses that stand along them
  const held: Point[] = streets.middle ? streets.middle.ring.slice() : [C]
  for (const w of streets.ways) if (!['hill', 'mine', 'far', 'farm', 'bridge'].includes(w.role)) for (let i = 0; i < w.line.length; i += 5) { const [x, y] = w.line[i]; if (hypot(x - C[0], y - C[1]) < reach * (w.role === 'main' ? .72 : 1) && clearTo(x, y)) held.push([x, y]) }
  if (streets.quay) held.push(...streets.quay.out)
  const core = hull(held), n = noise2(seed + '/wall/shape', 70); if (core.length < 3) return null
  const mill = c.reason === 'mill' ? streets.mill : null; let best = null as { line: Point[]; ring: Point[]; v: number } | null
  for (const off of [44, 52, 38, 60, 68]) {
    // pushed out by the depth of a house and its yard, a little unevenly unless the town was laid out all at once
    const m = polyCentroid(core), wide = evenly(core.concat([core[0]]), 9).slice(0, -1), out = wide.map((p, i): Point => { const a = wide[(i + wide.length - 3) % wide.length], z = wide[(i + 3) % wide.length], l = hypot(z[0] - a[0], z[1] - a[1]) || 1; let nx = (z[1] - a[1]) / l, ny = -(z[0] - a[0]) / l; if (nx * (p[0] - m[0]) + ny * (p[1] - m[1]) < 0) { nx = -nx; ny = -ny } const d = off + (c.layout === 'planned' ? 0 : (n(p[0], p[1]) - .5) * 26); return [clamp(p[0] + nx * d, 22, W - 22), clamp(p[1] + ny * d, 22, H - 22)] })
    const whole = evenly(hull(out).concat([hull(out)[0]]), 6).slice(0, -1), wet = whole.map(([x, y]) => land.barred(x, y) && !land.dry(x, y, 3)), N = whole.length, ring = simplify(whole.concat([whole[0]]), 9).slice(0, -1)
    let line: Point[]
    if (wet.every((w) => !w)) { let from = 0, far = -1; whole.forEach((p, i) => { const d = Math.min(60, roadAt(...p)); if (d > far) { far = d; from = i } }); line = simplify(whole.slice(from).concat(whole.slice(0, from + 1)), 9) }
    else {
      // from bank to bank: the longest dry stretch, carried on into the water at both ends
      let top = 0, at = -1; for (let i = 0; i < N; i++) { if (wet[i] || !wet[(i + N - 1) % N]) continue; let k = 0; while (k < N && !wet[(i + k) % N]) k++; if (k > top) { top = k; at = i } }
      if (top < 20) continue
      // up to three steps out, until it stands in the water, but never over a narrow water and up on the other bank
      const out = (from: number, by: number) => { let k = 0; const at = (n: number) => (from + by * n + N * 2) % N; while (k < 3 && wet[at(k + 1)] && (k === 0 || land.water.depth(...whole[at(k)]) < 1)) k++; return k }, a = out(at, -1), z = out(at + top - 1, 1)
      line = simplify(Array.from({ length: top + a + z }, (_, k) => whole[(at + N - a + k) % N]), 9)
    }
    line = line.map(tidyPoint)
    // a wall that a road runs along would be one long gap, so of the sizes the one with the least of that is taken. Nor may it go
    // through the mill that the town lives from, because then the whole land would be given up
    let v = 0, run = 0; for (const [x, y] of evenly(line, 6)) { if (roadAt(x, y) < 9) { run++; if (run > 5) v += 2; v++ } else run = 0; if ((ground.at(x, y) & OPEN) !== 0 || (mill && hypot(x - mill.x, y - mill.y) < 38)) v += 50 }
    if (!best || v < best.v - 2) best = { line, ring, v }
  }
  if (!best) return null
  const { line, ring } = best, gates: TownWall['gates'] = [], long = lineLength(line); let a = -1
  for (let s = 0; s <= long; s += 2) { const p = pointAt(line, s), on = roadAt(p.x, p.y) < 0; if (on && a < 0) a = s; if (!on && a >= 0) { const m = pointAt(line, (a + s) / 2); if (land.dry(m.x, m.y, 3)) gates.push({ x: m.x, y: m.y, angle: m.angle, half: (s - a) / 2 }); a = -1 } }
  ground.markLine(line, kind === 'town' ? 11 : 7, WALL)
  return { kind, line, ring, towers: line.slice(1, -1).filter((p) => roadAt(...p) > 17 && land.dry(...p, 14)), gates }
}
