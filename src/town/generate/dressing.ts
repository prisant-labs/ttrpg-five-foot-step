// The small things that make a town look lived in: stalls, wells, boats, hay, carts, gravestones and single trees. Each is an ordinary object of the catalogue.
import { sin, cos, atan2, hypot } from '../core/exact'
import { stream, noise2, nearest, rad, deg, round1, tidyAngle, tidyPoint, polyCentroid, polyBounds, inPoly, inRect, pointAt, lineLength, toWorld, clamp, rectsOverlap } from '../core/geometry'
import type { Sized } from '../core/geometry'
import { sample } from '../core/grid'
import { OBJECTS } from '../core/catalog'
import type { RoadNet } from '../core/roads'
import type { Field, Point, TownObject } from '../core/types'
import type { Land } from './land'
import { ANY, BUILT, FIELD, KEPT, OPEN, ROAD, WALL, WATER, WOOD } from './ground'
import type { Ground } from './ground'
import type { Streets } from './streets'
import type { Farmland } from './farmland'
import type { Farm, Plots } from './plots'
import type { TownWall } from './walls'
import type { TownChoices } from './options'

type Thing = Omit<TownObject, 'id'>
/** What stands where, and what of it has a name. */
export interface Dressing { objects: Thing[]; fields: Omit<Field, 'id'>[]; mineYard: Omit<Field, 'id'> | null; /** The second pit, where a mine has two. */ minePit: Omit<Field, 'id'> | null; hillMark: Thing | null }

/** Yards and graveyards. They are laid before the fields and the woods, so that those keep off them. */
export function layYards(seed: string, c: TownChoices, land: Land, ground: Ground, streets: Streets, plots: Plots): Dressing {
  const q = stream(seed + '/yards'), out: Dressing = { objects: [], fields: [], mineYard: null, minePit: null, hillMark: null }
  const put = placer(ground, out)
  const room = (x: number, y: number, r: number, but = 0) => ground.free(x, y, r, ANY & ~but)
  const [W, H] = land.size, inMap = ([x, y]: Point) => x > 8 && y > 8 && x < W - 8 && y < H - 8, offRoad = (x: number, y: number) => streets.ways.every((o) => nearest(o.line, x, y).d > o.hw + 1.8)

  const church = plots.built.find((o) => o.purpose === 'temple')
  if (church) {
    const { b, back } = church, a: Point = [-back[1], back[0]], at = (s: number, d: number): Point => [b.x + a[0] * s + back[0] * d, b.y + a[1] * s + back[1] * d]
    {
      // the graveyard, behind its own low wall
      yard: for (const [s, d] of [[0, b.depth / 2 + 27], [b.length / 2 + 26, 4], [-b.length / 2 - 26, 4]]) for (const [l, w] of [[52, 40], [42, 34]]) {
        const [x, y] = at(s, d), side = d < 10, r = { x: round1(x), y: round1(y), length: side ? w : l, depth: side ? l * .8 : w, angle: tidyAngle(b.angle) }, ring = ([[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] as Point[]).map(([u, v]) => toWorld(r, u * r.length, v * r.depth)); if (!ring.every(inMap) || ground.hits(ring, ANY)) continue
        out.fields.push({ shape: { type: 'rect', ...r }, crop: 'meadow', edge: 'wall', rows: r.angle }); const cut = side ? [[0, -9], [0, 9]] : [[-12, 0], [12, 0]]; for (const [u, v] of cut) put('graves', ...toWorld(r, u, v), r.angle, .85); ground.markArea(ring, KEPT); break yard
      }
    }
  }
  for (const o of plots.built) {
    const { b, back } = o, a: Point = [-back[1], back[0]], at = (s: number, d: number): Point => [b.x + a[0] * s + back[0] * d, b.y + a[1] * s + back[1] * d], near = (kind: string, tries: [number, number][], angle: number, grow = 1) => { const k = OBJECTS[kind], r = Math.max(k.length, k.depth) / 2 + grow; for (const [s, d] of tries) { const [x, y] = at(s, d); if (room(x, y, r)) return put(kind, x, y, angle) } return null }
    const L = (b.door === 'e' ? b.depth : b.length) / 2, D = (b.door === 'e' ? b.length : b.depth) / 2, sides: [number, number][] = q() < .5 ? [[L + 9, 0], [-L - 9, 0], [0, D + 9]] : [[-L - 9, 2], [L + 9, 2], [0, D + 9]]
    if (o.purpose === 'smithy') { near('anvil', sides, b.angle); near('woodpile', [[0, D + 7], ...sides], b.angle) }
    else if (o.purpose === 'inn') { near('trough', sides, b.angle); near('barrels', [[L * .5, D + 6], ...sides], b.angle); if (q() < .6) near('wagon', sides, b.angle + 90) }
    else if (o.purpose === 'tavern') near('barrels', [...sides, [L * .4, D + 6]], b.angle)
    else if (o.purpose === 'hall') { if (q() < .5) near('notice-board', [[L + 8, -D + 2], [-L - 8, -D + 2]], b.angle) }
    else if (o.purpose === 'store' || o.purpose === 'warehouse') near(q() < .5 ? 'crates' : 'sacks', sides, b.angle)
    else if (o.purpose === 'home') { const z = q(); if (z < .1) near('woodpile', [[0, D + 5], [L + 7, 3]], b.angle); else if (z < .16) near('washing-line', [[0, D + 13], [0, D + 20]], b.angle + q.range(-8, 8)); else if (z < .19) near('oven', [[L * .4, D + 9]], b.angle); else if (z < .23) near('coop', [[0, D + 9]], b.angle) }
  }
  if (streets.mine) {
    // a file has no pit head of its own, so the mine is a yard of broken ground with a hoist and heaps of stone. It has one of three plans
    const { at: [x, y], plan, lie } = streets.mine, q = stream(seed + '/mine/things'), n = noise2(seed + '/mine', 1), at = (u: number, v: number): Point => toWorld({ x, y, angle: lie }, u, v)
    const pit = (u: number, v: number, long: number, wide: number, salt: number): Omit<Field, 'id'> => { const pts: Point[] = []; for (let i = 0; i < 10; i++) { const t = i / 10 * Math.PI * 2, r = .82 + n(i, salt) * .34; pts.push(tidyPoint(at(u + cos(t) * long * r, v + sin(t) * wide * r))) } ground.markArea(pts, OPEN); return { shape: { type: 'free', points: pts }, crop: 'yard', edge: 'none', rows: 0 } }
    if (plan === 'two') { out.mineYard = pit(-26, 0, 23, 27, 1); out.minePit = pit(28, 4, 19, 21, 3) } else out.mineYard = plan === 'long' ? pit(0, 0, 47, 23, 1) : pit(0, 0, 40, 40, 1)
    if (plan === 'long') {
      // a cutting with the hoist at one end and the stone tipped in a bank along one side
      put('crane', ...at(-26, 0), lie, .9); const side = q() < .5 ? 1 : -1; for (let i = 0; i < 6; i++) { const p = at(-40 + i * 17 + q.range(-3, 3), side * q.range(29, 35)); if (room(...p, 9, OPEN)) put('rubble', ...p, q.range(0, 180), round1(q.range(1.1, 1.7))) }
      for (const [kind, u] of [['handcart', 4], ['crates', 20], ['woodpile', 34]] as [string, number][]) { const p = at(u, -side * q.range(8, 14)); if (room(...p, 5, OPEN)) put(kind, ...p, lie + q.range(-20, 20)) }
    } else if (plan === 'two') {
      put('crane', ...at(-26, 0), q.range(0, 180), .9); put('crane', ...at(28, 4), q.range(0, 180), .75); const heaps: Point[] = [[1, -20], [2, 22], [-32, 38], [-24, -38], [33, -26], [36, 34], [-52, 14]]
      heaps.forEach(([u, v], i) => { const p = at(u + q.range(-3, 3), v + q.range(-3, 3)); if (room(...p, 8, OPEN)) put(i % 4 === 1 ? q.pick(['handcart', 'crates', 'brazier']) : 'rubble', ...p, q.range(0, 180), i % 4 === 1 ? 1 : round1(q.range(.9, 1.5))) })
    } else put('crane', x, y, q.range(0, 180), .9)
    if (plan === 'round') for (let i = 0, t = q() * 6; i < 9; i++) { t += Math.PI * 2 / 9; const r = q.range(24, 50), px = x + cos(t) * r, py = y + sin(t) * r; if (room(px, py, 8, OPEN)) put(i % 3 === 2 ? q.pick(['crates', 'handcart', 'woodpile', 'brazier']) : 'rubble', px, py, q.range(0, 180), i % 3 === 2 ? 1 : round1(q.range(.9, 1.6))) }
  }
  plots.farms.forEach((f, i) => layFarmyard(seed, land, ground, plots, f, i + 1, out))
  if (streets.hill && !plots.built.some((o) => o.purpose === 'tower')) { const [x, y] = streets.hill, w = streets.ways.find((o) => o.role === 'hill')!, n = nearest(w.line.slice(0, 6), x, y), kind = q.pick(['stone-circle', 'stone-circle', 'watchtower', 'shrine']), half = OBJECTS[kind].length / 2, by = half + 9, t = rad(n.angle + 180), px = x + cos(t) * by, py = y + sin(t) * by; if (inMap([px, py]) && room(px, py, half)) out.hillMark = put(kind, px, py, n.angle - 90); else for (const [d, r] of [[5, 3], [5, 1.5], [9, 1.5], [14, 1.5]]) if (ground.free(x + cos(t) * d, y + sin(t) * d, r, BUILT | WATER | OPEN | WALL) && inMap([x + cos(t) * d, y + sin(t) * d]) && offRoad(x + cos(t) * d, y + sin(t) * d)) { put('standing-stone', x + cos(t) * d, y + sin(t) * d, n.angle); break } }
  if (streets.mill) {
    const m = streets.mill, b = plots.built.find((o) => o.purpose === 'mill')
    if (b && m.wheel) { const by = -(12 + 3.4), a = rad(m.angle); put('water-wheel', m.x + m.nx * by, m.y + m.ny * by, m.angle); if (land.river || m.on > 0) { const wide = m.on * 2 + 5, s = clamp(round1(wide / 40), .3, 2), up = 24, r = (land.river ?? land.brook)!, p = nearest(r.line, m.x - cos(a) * up, m.y - sin(a) * up); if (streets.ways.every((w) => nearest(w.line, p.x, p.y).d > w.hw + 14)) put('weir', p.x, p.y, p.angle + 90, s) } }
  }
  if (streets.quay) {
    const { bank, out: rear } = streets.quay, n = bank.length, w = land.water, seaside = !land.river, moor = (kind: string, x: number, y: number, angle: number) => { const k = OBJECTS[kind], own = { x, y, angle, length: k.length, depth: k.depth }; if (!afloat.some((o) => rectsOverlap(o, own, 1))) { put(kind, x, y, angle); afloat.push(own) } }, afloat: Sized[] = [], face = (nx: number, ny: number) => deg(atan2(ny, nx))
    for (let i = 2, k = 0; i < n - 2; i += 3, k++) {
      const [x, y] = bank[i], [ox, oy] = rear[Math.min(i, rear.length - 1)], l = hypot(ox - x, oy - y) || 1, nx = (x - ox) / l, ny = (y - oy) / l, facing = face(nx, ny)
      if (w.depth(x - nx * 9, y - ny * 9) > -3 || plots.built.some((o) => hypot(o.b.x - x, o.b.y - y) < 26)) continue
      if (k % 2 === 0 && (seaside || land.river!.hw > 17)) { put('landing', x + nx * 12, y + ny * 12, facing); const s = q() < .5 ? 1 : -1, kind = seaside ? q.pick(['fishing-boat', 'fishing-boat', 'rowing-boat']) : q.pick(['rowing-boat', 'fishing-boat']), bx = x + nx * 15 - ny * 10 * s, by = y + ny * 15 + nx * 10 * s; if (w.depth(bx + nx * 8, by + ny * 8) > 3) moor(kind, bx, by, facing) }
      else { const kind = k % 4 === 1 && k < 6 ? 'crane' : q.pick(['crates', 'barrels', 'mooring', 'sacks']), into = 9; if (w.depth(x - nx * into, y - ny * into) > -4 || !offRoad(x - nx * into, y - ny * into)) continue; put(kind, x - nx * into, y - ny * into, kind === 'crane' ? facing : facing + 90) }
    }
    // on a narrow river there is no room for a landing stage, so the boats lie along the bank
    if (!out.objects.some((o) => o.kind === 'landing')) for (let i = 1, k = 0; i < n - 1 && k < 3; i++) {
      const [x, y] = bank[i], [ox, oy] = rear[Math.min(i, rear.length - 1)], l = hypot(ox - x, oy - y) || 1, nx = (x - ox) / l, ny = (y - oy) / l, by = [9, 7, 5.5, 4].find((v) => w.depth(x + nx * v, y + ny * v) > 2.5 && w.depth(x + nx * (v + 3), y + ny * (v + 3)) > 1)
      if (by === undefined || x < 20 || y < 20 || x > W - 20 || y > H - 20) continue
      moor('rowing-boat', x + nx * by, y + ny * by, face(nx, ny) + 90); k++; i += 3
    }
    if (seaside && land.sea) for (let i = 0; i < 4; i++) { const [x, y] = bank[q.int(0, n - 1)], px = x - land.inland[0] * q.range(50, 110) + q.range(-50, 50), py = y - land.inland[1] * q.range(50, 110) + q.range(-50, 50); if (px > 20 && py > 20 && px < W - 20 && py < H - 20 && w.depth(px, py) > 14) moor(q.pick(['fishing-boat', 'rowing-boat']), px, py, q.range(0, 360)) }
    const [x, y] = rear[rear.length - 1], [sx, sy] = rear[0]; for (const [px, py] of [[x, y], [sx, sy]]) for (let t = 0; t < 10; t++) { const zx = px + q.range(-34, 34), zy = py + q.range(-34, 34); if (room(zx, zy, 8)) { put('fish-racks', zx, zy, q.range(0, 180)); break } }
  }
  return out
}

/** Puts things down, and marks the ground under them. */
const placer = (ground: Ground, out: Dressing) => (kind: string, x: number, y: number, angle = 0, scale = 1, colour?: number): Thing => { const t: Thing = { kind, x: round1(x), y: round1(y), angle: tidyAngle(angle), scale, ...(colour === undefined ? {} : { colour }) }; out.objects.push(t); const k = OBJECTS[kind]; ground.markSpot(x, y, Math.max(k.length, k.depth) * scale / 2, KEPT); return t }

/** The yard of farm number `n`, with a stream of its own, so that one farm more changes nothing at the others. */
export function layFarmyard(seed: string, land: Land, ground: Ground, plots: Plots, f: Farm, n: number, out: Dressing): void {
  const q = stream(`${seed}/farmyard/${n}`), [W, H] = land.size, inMap = ([x, y]: Point) => x > 8 && y > 8 && x < W - 8 && y < H - 8, room = (x: number, y: number, r: number) => ground.free(x, y, r, ANY), put = placer(ground, out)
  // a trodden yard between the house and the barns, with the hay and the muck round it
  const m = polyCentroid(f.yard); if (f.yard.every(inMap) && !ground.hits(f.yard, ANY & ~BUILT) && plots.built.every((o) => hypot(o.b.x - m[0], o.b.y - m[1]) > 90 || !touches(o.b, f.yard))) { out.fields.push({ shape: { type: 'poly', points: f.yard.map(tidyPoint) }, crop: 'yard', edge: 'none', rows: 0 }); ground.markArea(f.yard, OPEN) }
  for (const [kind, n, r] of [['haystack', q.int(1, 3), 6.5], ['midden', 1, 5.5], ['trough', 1, 5], [q.pick(['pigsty', 'coop', 'sheepfold', 'dovecote']), 1, 0], [q.pick(['handcart', 'plough', 'wagon']), 1, 0]] as [string, number, number][]) { const k = OBJECTS[kind], R = r || Math.max(k.length, k.depth) / 2 + 1; for (let i = 0; i < n; i++) for (let t = 0; t < 14; t++) { const w = q() * Math.PI * 2, d = q.range(24, 64), x = m[0] + cos(w) * d, y = m[1] + sin(w) * d; if (room(x, y, R)) { put(kind, x, y, f.angle + q.pick([0, 90]) + q.range(-9, 9)); break } } }
}

/** Does any of a building lie in an area? */
const touches = (b: Sized, area: Point[]) => { if (area.some(([x, y]) => inRect(b, x, y, 1))) return true; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) if (inPoly(area, ...toWorld(b, (i / 8 - .5) * (b.length + 1), (j / 6 - .5) * (b.depth + 1)))) return true; return false }

/** A lane goes somewhere. Where one ends at no house, no field and no other road, it gets what people go there for: cut wood at the edge of a wood, and hay, hives, a fold or a shrine elsewhere. */
function laneEnds(seed: string, land: Land, ground: Ground, streets: Streets, net: RoadNet, plots: Plots, farmland: Farmland, out: Dressing, put: (kind: string, x: number, y: number, angle?: number, scale?: number) => void) {
  const [W, H] = land.size, lines = streets.ways.map((w) => ({ w, line: net.byId.get(w.road.id)!.line })), fields = farmland.fields.flatMap((f) => f.shape.type === 'poly' ? [f.shape.points.concat([f.shape.points[0]])] : []), squares = [streets.middle, streets.quay].filter((o) => o !== null)
  for (const { w, line } of lines) if (w.role === 'farm' || w.role === 'street' || w.role === 'mill') for (const run of [line, line.slice().reverse()]) {
    const [x, y] = run[0], back = pointAt(run, 12); if (x < 14 || y < 14 || x > W - 14 || y > H - 14) continue
    if (lines.some((o) => o.w !== w && nearest(o.line, x, y).d < o.w.hw + 4) || squares.some((s) => inPoly(s.ring, x, y) || nearest(s.ring, x, y).d < 12) || plots.built.some((o) => hypot(o.b.x - x, o.b.y - y) < 45 + o.b.length / 2) || fields.some((f) => inPoly(f, x, y) || nearest(f, x, y).d < 25)) continue
    const q = stream(`${seed}/lane end/${w.road.id}`), l = hypot(x - back.x, y - back.y) || 1, a: Point = [(x - back.x) / l, (y - back.y) / l], angle = deg(atan2(a[1], a[0])), at = (s: number, t: number): Point => [x + a[0] * s - a[1] * t, y + a[1] * s + a[0] * t]
    const wooded = [[24, 0], [38, 0], [20, 22], [20, -22], [0, 30], [0, -30]].some(([s, t]) => (ground.at(...at(s, t)) & WOOD) !== 0)
    const things: string[] = wooded ? ['woodpile', 'log', 'chopping-block', 'stump', 'stump'] : q.pick([['haystack', 'haystack', 'handcart'], ['beehives', 'beehives', 'bench'], ['sheepfold', 'trough'], ['shrine', 'bench']])
    for (const kind of things) { const k = OBJECTS[kind], r = Math.max(k.length, k.depth) / 2; for (let i = 0; i < 24; i++) { const [px, py] = at(q.range(-6, r + 14), q.range(-1, 1) * (r + 12)); if (px > 10 && py > 10 && px < W - 10 && py < H - 10 && ground.free(px, py, r + .5, ANY & ~(ROAD | WOOD)) && land.dry(px, py, 8) && sample(net.grid!, px, py) > r * .8 + 1) { put(kind, px, py, angle + 90 + q.range(-12, 12)); break } } }
  }
}

/** The middle of the town, the roadside, and the single trees. */
export function dress(seed: string, c: TownChoices, land: Land, ground: Ground, streets: Streets, net: RoadNet, plots: Plots, farmland: Farmland, wall: TownWall | null, out: Dressing) {
  // each part has a stream of its own, so that more fields and more lanes leave the middle of the town as it was
  let q = stream(seed + '/dressing'); const [W, H] = land.size, C = land.centre, pick = <T>(a: T, b: T, d: T) => c.size === 'hamlet' ? a : c.size === 'village' ? b : d, roadAt = (x: number, y: number) => net.grid ? sample(net.grid, x, y) : 1000
  const put = (kind: string, x: number, y: number, angle = 0, scale = 1, colour?: number, keep = true) => { out.objects.push({ kind, x: round1(x), y: round1(y), angle: tidyAngle(angle), scale, ...(colour === undefined ? {} : { colour }) }); const k = OBJECTS[kind]; if (keep) ground.markSpot(x, y, Math.max(k.length, k.depth) * scale / 2, KEPT) }
  const free = (x: number, y: number, r: number, but = 0) => ground.free(x, y, r, ANY & ~but), main = net.byId.get(streets.ways[0].road.id)!
  const m = streets.middle
  if (m && m.paved) {
    const [mx, my] = polyCentroid(m.ring), n = nearest(main.line, mx, my), t = rad(n.angle), a: Point = [cos(t), sin(t)], u: Point = [-a[1], a[0]], half = (kind: string) => Math.max(OBJECTS[kind].length, OBJECTS[kind].depth) / 2, big = c.reason === 'market' ? 1 : .72
    const well = (x: number, y: number, r: number) => inPoly(m.ring, x, y) && Array.from({ length: 8 }, (_, i) => i / 8 * Math.PI * 2).every((w) => inPoly(m.ring, x + cos(w) * (r + 3), y + sin(w) * (r + 3))) && ground.free(x, y, r, KEPT | BUILT) && roadAt(x, y) > 3
    const way = nearest(main.line, mx, my), clearWay = streets.ways[0].hw + 1, centre = q.pick(c.size === 'town' ? ['fountain', 'market-cross', 'statue'] : ['market-cross', 'well'])
    for (const d of [0, 20, -20, 26, -26, 32, -32]) { const x = way.x + u[0] * d + a[0] * 4, y = way.y + u[1] * d + a[1] * 4; if (Math.abs(d) >= clearWay + half(centre) - 2 && well(x, y, half(centre))) { put(centre, x, y, n.angle); break } }
    // stalls stand in rows on both sides of the way through
    const colours = [q.int(0, 4), q.int(0, 4), q.int(0, 4)]; for (const row of [-1, 1, -2, 2, -3, 3]) for (let s = -120; s <= 120; s += 15.5) { const d = (clearWay + 9 + (Math.abs(row) - 1) * 17) * Math.sign(row), x = mx + a[0] * (s + (row % 2) * 3) + u[0] * d, y = my + a[1] * (s + (row % 2) * 3) + u[1] * d; const p = nearest(main.line, x, y); if (p.d < clearWay + 6 || !well(x, y, 6) || q() > big * (Math.abs(row) > 1 ? .75 : 1)) continue; const goods = q() < .12; put(goods ? q.pick(['crates', 'barrels', 'sacks', 'handcart']) : 'stall', x + q.range(-1, 1), y + q.range(-1, 1), n.angle + (row > 0 ? 180 : 0) + q.range(-5, 5), 1, goods ? undefined : q.pick(colours)) }
    // a small market still has its few stalls, wherever there is room for them
    if (c.reason === 'market') for (let i = 0, k = out.objects.filter((o) => o.kind === 'stall').length; i < 300 && k < 3; i++) { const x = mx + q.range(-60, 60), y = my + q.range(-60, 60); if (inPoly(m.ring, x, y) && nearest(m.ring, x, y).d > 5 && nearest(main.line, x, y).d > clearWay + 4 && roadAt(x, y) > 3 && ground.free(x, y, 4.5, KEPT | BUILT)) { put('stall', x, y, n.angle + q.range(-8, 8), 1, q.pick(colours)); k++ } }
    if (q() < .5) for (let i = 0; i < 20; i++) { const [x, y] = q.pick(m.ring), px = x + (mx - x) * .14, py = y + (my - y) * .14; if (well(px, py, 4) && roadAt(px, py) > 5) { put(q.pick(['notice-board', 'stocks', 'well']), px, py, n.angle); break } }
  } else if (m) {
    const [mx, my] = polyCentroid(m.ring), box = polyBounds(m.ring), spot = (r: number): Point | null => { for (let i = 0; i < 40; i++) { const x = q.range(box[0], box[2]), y = q.range(box[1], box[3]); if (inPoly(m.ring, x, y) && land.dry(x, y, r + 2) && ground.free(x, y, r, KEPT | ROAD | BUILT)) return [x, y] } return null }
    for (const [kind, r, chance] of [['well', 4, land.pond ? .4 : 1], ['bench', 4, .7], ['notice-board', 4, .5], ['stocks', 4, .25], ['bench', 4, .4]] as [string, number, number][]) if (q() < chance) { const p = spot(r); if (p) put(kind, ...p, q.range(-90, 90)) }
    for (let i = 0, n = pick(2, 4, 5); i < n; i++) { const p = spot(8); if (p) put(land.pond && land.pond.r < 90 && hypot(p[0] - land.pond.x, p[1] - land.pond.y) < land.pond.r * 1.5 ? 'willow' : 'oak', ...p, 0, round1(q.range(.7, 1.15))) }
  } else for (let i = 0; i < 60; i++) { const x = C[0] + q.range(-60, 60), y = C[1] + q.range(-60, 60); if (free(x, y, 5)) { put('well', x, y); break } }

  // nobody lives far from water that is fit to drink. Where the middle got no well and no fountain, a well stands at the nearest free spot
  if (!out.objects.some((o) => o.kind === 'well' || o.kind === 'fountain')) {
    const p = stream(seed + '/dressing/well'), [hx, hy] = m ? polyCentroid(m.ring) : C, turn = p() * 6
    dig: for (let r = 0; r < streets.radius; r += 5) for (let k = 0, n = 1 + Math.floor(r / 3); k < n; k++) { const t = turn + k / n * Math.PI * 2, x = hx + cos(t) * r, y = hy + sin(t) * r; if (free(x, y, 5, OPEN) && roadAt(x, y) > 5 && land.dry(x, y, 12)) { put('well', x, y); break dig } }
  }
  laneEnds(seed, land, ground, streets, net, plots, farmland, out, put)

  q = stream(seed + '/dressing/roads'); const early = streets.ways.filter((w) => !w.late)
  // beside the roads: lamps where the houses stand close, a signpost where a road leaves, a stone to count the miles by
  const beside = (line: Point[], s: number, off: number) => { const p = pointAt(line, s), a = rad(p.angle); return { x: p.x - sin(a) * off, y: p.y + cos(a) * off, angle: p.angle } }
  for (const w of streets.ways) {
    const line = net.byId.get(w.road.id)!.line, long = lineLength(line)
    if (c.size !== 'hamlet' && (w.road.kind === 'street')) for (let s = 30, k = 0; s < long - 20; s += 74, k++) { const p = beside(line, s, (w.hw + 1.9) * (k % 2 ? 1 : -1)); if (roadAt(p.x, p.y) > 1.2 && land.dry(p.x, p.y, 16) && ground.free(p.x, p.y, 1.6, BUILT | KEPT | WALL | WATER)) put('lamp', p.x, p.y, 0, 1) }
    if (w.role === 'main' && w.road.kind !== 'street' && long > 160 && q() < .7) { const p = beside(line, long * q.range(.35, .65), w.hw + 5); if (free(p.x, p.y, 2, ROAD | FIELD) && roadAt(p.x, p.y) > 1.8) put('milestone', p.x, p.y, p.angle) }
  }
  const joints = streets.ways.filter((w) => w.role === 'farm' || w.role === 'far' || w.role === 'mine' || w.role === 'bridge'); for (const w of joints.slice(0, pick(1, 2, 3))) { const line = net.byId.get(w.road.id)!.line; for (const [off, back] of [[w.hw + 5, 22], [-w.hw - 5, 22], [w.hw + 5, 34], [-w.hw - 5, 34]]) { const p = beside(line, lineLength(line) - back, off); if (free(p.x, p.y, 2, ROAD) && roadAt(p.x, p.y) > 1.8) { put('signpost', p.x, p.y, p.angle); break } } }
  for (let i = 0, n = pick(1, 2, 4); i < n; i++) { const w = q.pick(early.filter((o) => o.role !== 'hill' && o.role !== 'green')), line = net.byId.get(w.road.id)!.line, p = beside(line, q.range(.1, .9) * lineLength(line), (w.hw > 6 ? w.hw - 4.5 : 0) * (q() < .5 ? 1 : -1)); if (p.x > 30 && p.y > 30 && p.x < W - 30 && p.y < H - 30 && land.dry(p.x, p.y, 21) && ground.free(p.x, p.y, 6, KEPT | BUILT | WALL)) put(q.pick(['wagon', 'handcart', 'wagon']), p.x, p.y, p.angle + (q() < .5 ? 180 : 0)) }
  q = stream(seed + '/dressing/land')
  if (wall) {
    for (const t of wall.towers) if (wall.kind === 'town' && ground.free(t[0], t[1], 7, BUILT) && !wall.gates.some((g) => hypot(g.x - t[0], g.y - t[1]) < g.half + 38)) put('wall-tower', t[0], t[1], 0, .85, undefined, true)
    for (const g of wall.gates) { const a = rad(g.angle), by = g.half + (wall.kind === 'town' ? 11 : 8); if (g.half > 14) continue; for (const s of [1, -1]) { const x = g.x + cos(a) * by * s, y = g.y + sin(a) * by * s; if (roadAt(x, y) < (wall.kind === 'town' ? 5 : 3) || !land.dry(x, y, 6) || !ground.free(x, y, wall.kind === 'town' ? 8 : 3, BUILT)) continue; if (wall.kind === 'town') put('wall-tower', x, y, 0, .8); else if (s === 1) { const n: Point = [x - C[0], y - C[1]], l = hypot(...n), sx = x - n[0] / l * 6, sy = y - n[1] / l * 6; if (roadAt(sx, sy) > 3 && ground.free(sx, sy, 3, BUILT)) put('sentry-box', sx, sy, g.angle) } } }
  }
  for (const r of farmland.pastures) if (q() < .55) {
    // near a hedge or a corner, where it is out of the way of the plough and out of the wind
    const kind = q.pick(['trough', 'sheepfold', 'haystack', 'trough']), by = Math.max(OBJECTS[kind].length, OBJECTS[kind].depth) / 2 + 5, ring = r.concat([r[0]]), box = polyBounds(r)
    for (let i = 0; i < 40; i++) { const x = q.range(box[0], box[2]), y = q.range(box[1], box[3]), d = inPoly(r, x, y) ? nearest(ring, x, y).d : 0; if (d > by && d < by + 9) { put(kind, x, y, nearest(ring, x, y).angle); break } }
  }

  // trees: fruit trees in the gardens, willows along the water, a row beside a road, thick hedges with a tree here and there, and small groves.
  // Few stand quite alone, because a tree seeds others beside it and people leave trees where they cannot plough.
  q = stream(seed + '/dressing/trees')
  const pines = c.reason === 'mine' ? .55 : .2, land2 = W * H, solid = WATER | BUILT | OPEN | FIELD | WOOD | KEPT | WALL, broad = (r: number) => round1(q.range(.62, 1.2) * r)
  const plant = (kind: string, x: number, y: number, scale: number, room = 8, uses = solid) => { if (x < 6 || y < 6 || x > W - 6 || y > H - 6 || !ground.free(x, y, room, uses) || roadAt(x, y) < 7 * scale || land.water.depth(x, y) > -5) return false; put(kind, x, y, 0, scale, undefined, false); ground.markSpot(x, y, 5, KEPT); return true }
  for (const g of farmland.gardens) if (q() < .3) { const [x, y] = toWorld(g, (q() < .5 ? -1 : 1) * (g.length / 2 - 5), (q() < .5 ? -1 : 1) * (g.depth / 2 - 5)); if (ground.free(x, y, 5, BUILT | KEPT | ROAD)) put('apple', x, y, 0, round1(q.range(.6, .9))) }
  for (const w of [land.river, land.brook]) if (w) for (let s = q.range(0, 90), long = lineLength(w.line); s < long; s += q() < .55 ? q.range(16, 30) : q.range(80, 230)) { const side = q() < .5 ? 1 : -1, p = beside(w.line, s, side * (w.hw + q.range(10, 17))); plant(q() < .8 ? 'willow' : 'oak', p.x, p.y, round1(q.range(.55, .95)), 7) }
  // one stretch or two of a road out of town has trees planted along it
  const outer = early.filter((w) => w.role === 'main' || w.role === 'far'); for (let i = 0, k = pick(1, 1, 2); i < k; i++) { const w = q.pick(outer), line = net.byId.get(w.road.id)!.line, long = lineLength(line), from = long * q.range(.1, .5), both = q() < .5, gap = q.range(30, 40), kind = q() < pines * .5 ? 'pine' : 'oak', size = q.range(.7, .95); for (let s = from; s < Math.min(long, from + q.range(190, 330)); s += gap) for (const side of both ? [1, -1] : [1]) { const p = beside(line, s, side * (w.hw + 10)); if (hypot(p.x - C[0], p.y - C[1]) > streets.radius * .8) plant(kind, p.x, p.y, round1(size * q.range(.9, 1.1)), 5, solid & ~FIELD) } }
  q = stream(seed + '/dressing/groves')
  // trees in the hedges of the pastures and orchards
  for (const r of [...farmland.pastures, ...farmland.orchards]) { const ring = r.concat([r[0]]), long = lineLength(ring); for (let s = q.range(0, 60); s < long; s += q.range(26, 110)) { const p = pointAt(ring, s); if (q() < .62) plant(q() < pines ? 'pine' : 'oak', p.x, p.y, broad(.85), 3, solid & ~FIELD) } }
  // groves: one kind of tree leads in each, thick in the middle and thin at the rim
  const loose = noise2(seed + '/trees', 260); for (let i = 0, made = 0, groves = Math.round(land2 / 62000); i < groves * 30 && made < groves; i++) {
    const x = q.range(10, W - 10), y = q.range(10, H - 10); if (loose(x, y) < .42 && q() < .8) continue
    if (!ground.free(x, y, 24, solid) || hypot(x - C[0], y - C[1]) < streets.radius * .75) continue
    const lead = q() < pines ? 'pine' : 'oak', count = q.int(3, 11), wide = 9 + count * 3.1, long = q.range(1, 1.9), lie = q() * Math.PI; made++
    for (let k = 0; k < count * 3 && count; k++) { const d = Math.sqrt(q()) * (.4 + q() * .6), t = q() * Math.PI * 2, u = cos(t) * d * wide * long, v = sin(t) * d * wide; plant(q() < .86 ? lead : lead === 'oak' ? 'pine' : 'oak', x + u * cos(lie) - v * sin(lie), y + u * sin(lie) + v * cos(lie), broad(1), 6.5) }
    for (let k = 0; k < 3; k++) { const t = q() * Math.PI * 2, bx = x + cos(t) * (wide * long + 8), by = y + sin(t) * (wide + 8); if (ground.free(bx, by, 3.5, ANY)) put('bush', bx, by, 0, round1(q.range(.7, 1.3)), undefined, false) }
  }
  for (let i = 0, k = Math.round(land2 / 48000); i < k; i++) plant(q() < pines ? 'pine' : 'oak', q.range(10, W - 10), q.range(10, H - 10), broad(1.1), 14)
}
