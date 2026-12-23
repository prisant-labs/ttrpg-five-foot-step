// The wall round a town, or the palisade round a smaller place. It runs from bank to bank where the town lies on a river or the sea, and round it otherwise.
import { stream, noise2, pointAt, lineLength, evenly, tidyPoint, inPoly } from '../core/geometry'
import { sample } from '../core/grid'
import type { RoadNet } from '../core/roads'
import type { Point, WallKind } from '../core/types'
import type { Land } from './land'
import { WALL } from './ground'
import type { Ground } from './ground'
import type { Streets } from './streets'
import type { TownChoices } from './options'

export interface TownWall { kind: WallKind; line: Point[]; /** All that lies within it, with the bank as its last side. */ ring: Point[]; towers: Point[]; /** Where a road goes through: its middle, and the wall's own direction there. */ gates: { x: number; y: number; angle: number; half: number }[] }

export function makeWall(seed: string, c: TownChoices, land: Land, streets: Streets, net: RoadNet, ground: Ground): TownWall | null {
  if (c.walls === 'none') return null
  const q = stream(seed + '/wall'), C = land.centre, [W, H] = land.size, n = noise2(seed + '/wall/shape', 1), N = c.size === 'town' ? 15 : 13, kind: WallKind = c.size === 'town' ? 'town' : c.size === 'village' && q() < .3 ? 'stone' : 'palisade', turn = q() * Math.PI * 2 / N
  const roadAt = (x: number, y: number) => net.grid ? sample(net.grid, x, y) : 1000
  let best = null as { line: Point[]; ring: Point[]; v: number } | null
  for (const size of [.98, .92, 1.04, .86, 1.1]) {
    const R = streets.radius * size * (c.size === 'hamlet' ? 1.12 : 1), spots: { p: Point; open: boolean }[] = []
    for (let i = 0; i < N; i++) {
      const t = turn + i / N * Math.PI * 2, r = R * (.9 + n(i, 5) * .2), dx = Math.cos(t), dy = Math.sin(t); let s = r, open = false
      for (let k = 40; k <= r + 8; k += 4) { const x = C[0] + dx * k, y = C[1] + dy * k; if (x < 24 || y < 24 || x > W - 24 || y > H - 24) { s = k - 8; break } if (land.barred(x, y) && !land.dry(x, y, 9)) { s = k; open = true; break } }
      spots.push({ p: tidyPoint([C[0] + dx * s, C[1] + dy * s]), open })
    }
    // the wall itself: from the last bank, round the land side, to the next bank
    let line: Point[]; const first = spots.findIndex((o, i) => !o.open && spots[(i + N - 1) % N].open), ring = spots.map((o) => o.p)
    if (first < 0) { if (spots[0].open) continue; let from = 0, far = -1; spots.forEach((o, i) => { const d = roadAt(...o.p); if (Math.min(d, 60) > far) { far = Math.min(d, 60); from = i } }); line = ring.slice(from).concat(ring.slice(0, from + 1)) }
    else { line = []; for (let i = first - 1; i < first + N; i++) { const o = spots[(i + N) % N]; if (o.open && line.length > 1) { line.push(into(o.p)); break } line.push(o.open ? into(o.p) : o.p) } if (line.length < 4) continue }
    // a wall that a road runs along would be one long gap, so of the sizes the one with the least of that is taken
    const walk = evenly(line, 6); let v = 0; for (const [x, y] of walk) { const d = roadAt(x, y); if (d < 9) v++; if ((ground.at(x, y) & 8) !== 0) v += 50 }
    if (!best || v < best.v - 3) best = { line, ring, v }
  }
  if (!best) return null
  const { line, ring } = best, gates: TownWall['gates'] = [], long = lineLength(line); let a = -1
  for (let s = 0; s <= long; s += 2) { const p = pointAt(line, s), on = roadAt(p.x, p.y) < 0; if (on && a < 0) a = s; if (!on && a >= 0) { const m = pointAt(line, (a + s) / 2); if (land.dry(m.x, m.y, 3)) gates.push({ x: m.x, y: m.y, angle: m.angle, half: (s - a) / 2 }); a = -1 } }
  ground.markLine(line, kind === 'town' ? 11 : 7, WALL)
  return { kind, line, ring, towers: line.slice(1, -1).filter((p) => roadAt(...p) > 17 && land.dry(...p, 14)), gates }

  /** A little further out, so that the wall ends in the water and not beside it. */
  function into(p: Point): Point { const l = Math.sqrt((p[0] - C[0]) ** 2 + (p[1] - C[1]) ** 2); return tidyPoint([p[0] + (p[0] - C[0]) / l * 10, p[1] + (p[1] - C[1]) / l * 10]) }
}
export const within = (w: TownWall | null, x: number, y: number) => !w || inPoly(w.ring, x, y)
