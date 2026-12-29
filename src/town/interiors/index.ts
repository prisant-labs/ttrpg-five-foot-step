// The battle map of one building of a town: its own outline in squares of 5 feet, a room plan for its kind, all its floors, and its door on the side where
// the town draws it. A strip of ground lies round it, so that a party can stand at the door.
//
// The map is an ordinary map of the battle map editor (docs/SCHEMA.md). The same building always gives the same bytes, wherever it stands in the town:
// every choice comes from streams that begin with its kind and its id. Nothing here knows a page or a screen.
import { CATALOG_BY_ID, SCHEMA_VERSION, canonical, makeCell, makeEdge } from '../../core/model'
import { BUILDINGS } from '../core/kinds'
import { clamp, hash, stream } from '../core/geometry'
import { doorColumn } from './rooms'
import { KINDS, ROOM_NAMES } from './kinds'
import { centrepiece, fill, furnish } from './furnish'
import { OUTSIDE, SIDES, STEP, createPlan, deep, sizeOf, wide } from './plan'
import type { GridMap, Level } from '../../core/types'
import type { Building, DoorSide } from '../core'
import type { Stream } from '../core/geometry'
import type { KindSpec } from './kinds'
import type { Area, Box, Piece, Plan, Room, Side } from './plan'

/** Squares of ground round the house: in front, where the way past the door is, and on the other sides. */
export const FRONT = 4, AROUND = 2
/** Feet from one floor to the next, as in the sample maps and the editor's Add level. Bird's-eye stacks the floors by it. */
export const STOREY = 10
export { mapName } from './name'
export type Inside = Pick<Building, 'kind' | 'id' | 'length' | 'depth' | 'storeys' | 'door'> & Partial<Pick<Building, 'angle' | 'roof'>>
const squares = (feet: number) => clamp(Math.round(feet / 5), 2, 48)
/** Quarter turns clockwise that bring the front from the bottom of the map to where the town has it. */
const TURNS: Record<DoorSide, number> = { s: 0, w: 1, n: 2, e: 3 }
const turnsOf = (b: Inside) => (TURNS[b.door] + Math.round((b.angle ?? 0) / 90) % 4 + 4) % 4
/** The outline of a building in squares as it lies on its map, [across, down]. */
export function footprint(b: Inside): [number, number] { const l = squares(b.length), d = squares(b.depth); return Math.round((b.angle ?? 0) / 90) % 2 ? [d, l] : [l, d] }
/** How many floors the map has. A ruin has lost all but one, whatever the town says. */
export const floorsOf = (b: Pick<Inside, 'kind' | 'storeys'>) => b.kind === 'ruin' ? 1 : clamp(Math.round(b.storeys), 1, 6)

// ---- the ways up ---------------------------------------------------------------------------------------------------------
const PUBLIC = ['landing', 'gallery', 'common', 'bar', 'living', 'shop', 'hall', 'nave', 'forge', 'barn', 'millfloor', 'granary', 'guardroom', 'shed']
const FLIGHTS = { stairs: ['stairs_up', 'stairs_down'], spiral: ['spiral_stairs', 'spiral_stairs'], ladder: ['ladder', 'ladder'] }
interface Spot { x: number; y: number; rot: number; types: string[]; score: number }
/** The places for a stair between two floors, the best one first. It stands in rooms that everybody may enter, on both floors, and not where people would have to cross it to walk on.
 *  Then it is beside a wall, with a step free at both ends, above all at the top, where a landing is narrow. Where a floor has no such place for a stair, a ladder is better than a stair that comes up in a bedroom. */
function waysUp(low: Plan, high: Plan, way: KindSpec['way'], q: Stream): Spot[] {
  const found: Spot[] = [], open = [low, high].map((p) => p.rooms.some((r) => PUBLIC.includes(r.role))), wide1 = low.house.x1 - low.house.x0 + deep(low.house) > 5
  /** Whether what is left of the room still hangs together. In a large room it always does. */
  const passes = (p: Plan, room: Room, x: number, y: number, w: number, h: number) => { if (room.squares.length > 120) return true; const at: number[] = []; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) at.push(p.at(i, j)); for (const k of at) p.blocked[k] = 1; const yes = p.whole(room); for (const k of at) p.blocked[k] = 0; return yes }
  for (const kind of way === 'stairs' ? wide1 ? ['stairs', 'ladder'] as const : ['ladder'] as const : [way]) {
    const types = FLIGHTS[kind]
    for (const rot of kind === 'stairs' ? [0, 90, 180, 270] : [0]) for (const room of low.rooms) for (const [x, y] of room.id === OUTSIDE ? [] : room.squares) {
      const [w, h] = sizeOf(types[0], rot), over = high.roomAt(x, y); if (over <= OUTSIDE || !low.fits(room, x, y, w, h) || !high.fits(high.rooms[over], x, y, w, h)) continue
      const [dx, dy] = STEP[({ 0: 'n', 90: 'e', 180: 's', 270: 'w' } as Record<number, Side>)[rot]], beyond: [number, number] = [dx > 0 ? x + w : x + dx, dy > 0 ? y + h : y + dy], before: [number, number] = [dx > 0 ? x - 1 : dx < 0 ? x + w : x, dy > 0 ? y - 1 : dy < 0 ? y + h : y]
      const c = room.box; let score = q() + .4 * (Math.abs(x + (w - 1) / 2 - (c.x0 + c.x1) / 2) + Math.abs(y + (h - 1) / 2 - (c.y0 + c.y1) / 2))
      score += 80 * [room, high.rooms[over]].filter((r, i) => !open[i] || PUBLIC.includes(r.role)).length + (kind === 'ladder' && way === 'stairs' ? 0 : 40)
      if (passes(low, room, x, y, w, h) && passes(high, high.rooms[over], x, y, w, h)) score += 20
      for (const [p, id, n] of [[low, room.id, 1.2], [high, over, .6]] as [Plan, number, number][]) for (const s of SIDES) { const [ax, ay] = STEP[s], i = ax > 0 ? x + w : x + ax, j = ay > 0 ? y + h : y + ay; if (p.roomAt(i, j) !== id && (w > 1 || h > 1 ? (w > 1 ? !!ay : !!ax) : true)) score += n }
      if (w > 1 || h > 1) { if (low.roomAt(...before) === room.id && low.free(...before)) score += 3; if (high.roomAt(...beyond) === over && high.free(...beyond)) score += 6 }
      found.push({ x, y, rot, types, score })
    }
  }
  return found.sort((a, b) => b.score - a.score)
}
/** Makes the floor above and links it with a stair, in the same place on both. The stair comes before the doors of that floor, so that a short landing has room for both. */
function climb(low: Plan, raise: () => Plan, doors: (p: Plan) => void, way: KindSpec['way'], q: Stream): Plan {
  for (const s of waysUp(low, raise(), way, q).slice(0, 24)) {
    const high = raise(), b = high.addStair(s.types[1], s.x, s.y, s.rot); doors(high)
    if (high.rooms.some((r) => r.squares.some(([x, y]) => high.stair(x, y) && high.kept[high.at(x, y)]))) continue      // a door that found no other place opens onto the stair
    const a = low.addStair(s.types[0], s.x, s.y, s.rot); a.to = b; b.to = a
    // the squares round a stair stay clear, as those at a door do
    for (const p of [low, high]) for (const d of SIDES) { const x = STEP[d][0] > 0 ? s.x + a.w : s.x + STEP[d][0], y = STEP[d][1] > 0 ? s.y + a.h : s.y + STEP[d][1], along = a.w > 1 ? !!STEP[d][0] : !!STEP[d][1]; if (along && p.roomAt(x, y) === p.roomAt(s.x, s.y) && p.free(x, y)) p.keep(x, y) }
    return high
  }
  const alone = raise(); doors(alone); return alone
}

// ---- doors and windows ---------------------------------------------------------------------------------------------------
const OPEN = ['feed', 'granary', 'hayloft', 'grainloft', 'millfloor', 'stones', 'hoist']
/** A door from the first room to each room that touches it, from those to the next ones, and so on. A corridor that is found leads on before any other room does.
 *  Where something heavy stands along the whole wall between two rooms, such as an altar, another room gets the door. */
function joinRooms(p: Plan, q: Stream) {
  const inside = p.rooms.slice(1), todo = inside.slice(0, 1); let left = inside.slice(1)
  for (let r = todo.shift(); r; r = todo.shift()) {
    const from = r, near = left.filter((o) => p.shares(from, o)), link = (rooms: Room[]) => rooms.filter((o) => p.join(from, o, { type: 'door', variant: OPEN.includes(from.role) && OPEN.includes(o.role) ? 'archway' : 'wood', state: 'closed' }, q))
    const halls = from === inside[0] ? [] : link(near.filter((o) => o.role === 'passage')), done = halls.length ? halls : link(near)
    left = left.filter((o) => !done.includes(o)); if (halls.length) todo.unshift(...halls, from); else todo.push(...done)
  }
}
/** Things that are too tall to have a window behind them. */
const TALL = ['bookshelf', 'wardrobe', 'fireplace', 'cupboard', 'keg_rack', 'forge', 'weapon_rack', 'tall_clock', 'altar', 'stairs_up', 'stairs_down', 'portrait', 'banner', 'throne', 'statue']
/** Windows in the outer walls of each room, about one for every `every` squares, where nothing tall stands. */
function windows(p: Plan, spec: KindSpec, q: Stream) {
  const b = p.house
  for (const room of p.rooms.slice(1)) for (const s of SIDES) {
    const [dx, dy] = STEP[s], wall = room.squares.filter(([x, y]) => (dx < 0 ? x === b.x0 : dx > 0 ? x === b.x1 : dy < 0 ? y === b.y0 : y === b.y1)); if (!wall.length) continue
    const n = Math.max(wall.length >= 2 ? 1 : 0, Math.floor(wall.length / spec.every)), taken: number[] = []
    for (let k = 0; k < n; k++) {
      const want = (k + .5) * wall.length / n - .5 + (q() - .5) * .8
      const best = wall.map(([x, y], i) => ({ x, y, i })).filter(({ x, y, i }) => !p.line(x, y, s) && !taken.some((t) => Math.abs(t - i) < 2) && !p.pieces.some((o) => TALL.includes(o.typeId) && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)).sort((a, c) => Math.abs(a.i - want) - Math.abs(c.i - want))[0]
      if (best) { p.setLine(best.x, best.y, s, { type: 'window', variant: spec.window ?? undefined }); taken.push(best.i) }
    }
  }
}

// ---- the ground floor's door and yard, and the ruin ------------------------------------------------------------------------
function yard(p: Plan, spec: KindSpec, q: Stream) {
  const out = p.rooms[OUTSIDE], b = p.house, x = doorColumn(b)
  p.put(out, 'player_start', x, b.y1 + 3)
  for (const [i, j] of out.squares) if (j > b.y1 + 2 || (i === x && j > b.y1)) { p.ground[p.at(i, j)] = spec.yard.way; if (j > b.y1 + 2) p.hold(i, j); else p.keep(i, j) }
  fill(p, out, spec.yard.things, q)
}
/** A second door at the back or the side, from the room that a cook or a carter would use. */
function backDoor(p: Plan, roles: string[], q: Stream) {
  const b = p.house, room = p.rooms.find((r) => roles.includes(r.role)); if (!room) return
  const spots = room.squares.flatMap(([x, y]) => (['n', 'w', 'e'] as Side[]).filter((s) => p.roomAt(x + STEP[s][0], y + STEP[s][1]) === OUTSIDE && !p.kept[p.at(x, y)]).map((s) => ({ x, y, s, score: q() + (s === 'n' ? 1 : 0) }))).sort((a, c) => c.score - a.score)[0]
  if (spots && wide(b) * deep(b) >= 30) p.door(spots.x, spots.y, spots.s, { type: 'door', variant: 'wood', state: 'closed' })
}
/** A ruin: runs of broken wall, grass coming through the floor, and somebody's camp. */
function ruin(p: Plan, q: Stream) {
  const b = p.house, room = p.rooms[1], W = wide(b), D = deep(b), door = doorColumn(b)
  const around: [number, number, Side][] = []; for (let x = b.x0; x <= b.x1; x++) around.push([x, b.y0, 'n']); for (let y = b.y0; y <= b.y1; y++) around.push([b.x1, y, 'e']); for (let x = b.x1; x >= b.x0; x--) around.push([x, b.y1, 's']); for (let y = b.y1; y >= b.y0; y--) around.push([b.x0, y, 'w'])
  let left = 0, gap = false, fallen = 0
  for (const [x, y, s] of around) {
    if (left-- <= 0) { gap = !gap && fallen < around.length * .28; left = gap ? q.int(1, 2) : q.int(2, 5) }
    const corner = (x === b.x0 || x === b.x1) && (y === b.y0 || y === b.y1), atDoor = s === 's' && Math.abs(x - door) <= 1
    if (gap && !corner && !atDoor) { fallen++; p.hole(x, y, s); if (q.chance(.6)) p.ground[p.at(x, y)] = 'rubble'; const o = p.at(x + STEP[s][0], y + STEP[s][1]); if (o >= 0 && q.chance(.5)) p.ground[o] = 'rubble' }
  }
  for (const [x, y] of room.squares) { const r = q(), i = p.at(x, y); if (p.ground[i] === 'stone') p.ground[i] = r < .16 ? 'rubble' : r < .34 ? 'moss' : r < .42 ? 'grass' : 'stone' }
  // what is left of a wall inside
  if (W >= 6 && D >= 4) { const c = clamp(door + (q.chance(.5) ? 2 : -1), b.x0 + 2, b.x1 - 1), n = clamp(Math.round(D * .5), 1, D - 2); for (let k = 0; k < n; k++) p.setLine(c, b.y0 + k, 'w', { type: 'wall' }) }
  fill(p, room, 'campfire mid; bedroll by:campfire; fallen_column min:16; rocks; rocks corner; bones; chest far locked; brambles; cobweb corner; table min:20; rocks per:14 max:10; urn; fallen_column min:36; bush; bones min:24; barrel min:20; log by:campfire min:20', q)
}

// ---- the map ---------------------------------------------------------------------------------------------------------------
const ORDINAL = ['Ground', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'], LOFT: Record<string, string> = { barn: 'Hayloft', granary: 'Grain loft', shed: 'Loft', smithy: 'Loft', cottage: 'Loft' }
function floorName(b: Inside, i: number, top: number, role: string): string {
  if (role === 'lookout') return 'Tower top'; if (role === 'belfry') return 'Bell tower'; if (role === 'gallery') return 'Gallery'
  return i && i === top && LOFT[b.kind] ? LOFT[b.kind] : ORDINAL[i] + ' floor'
}
/** The battle map of a building. `name` is what the town calls it. */
export function buildingMap(b: Inside, name = ''): GridMap {
  const spec = KINDS[b.kind], turns = turnsOf(b), side = b.door === 'e' || b.door === 'w', W = squares(side ? b.depth : b.length), D = squares(side ? b.length : b.depth), top = floorsOf(b) - 1
  const seed = `${b.kind}:${b.id}`, q = (what: string) => stream(`inside:${what}:${seed}`), w = W + 2 * AROUND, h = D + AROUND + FRONT, house: Box = { x0: AROUND, y0: AROUND, x1: AROUND + W - 1, y1: AROUND + D - 1 }
  const strip: Area = { role: 'yard', boxes: [{ x0: 0, y0: 0, x1: w - 1, y1: AROUND - 1 }, { x0: 0, y0: house.y1 + 1, x1: w - 1, y1: h - 1 }, { x0: 0, y0: AROUND, x1: AROUND - 1, y1: house.y1 }, { x0: house.x1 + 1, y0: AROUND, x1: w - 1, y1: house.y1 }] }
  const ground = spec.ground(house, q('rooms')), plans: Plan[] = [], open = (b.roof ?? BUILDINGS[b.kind].roof) === 'none'
  const raise = (i: number) => {
    const p = createPlan(w, h, house), areas = i ? spec.above(house, ground, i, top, q('rooms' + i)) : ground
    if (b.kind === 'tower' && i === top && top >= 2 && open) areas.splice(0, areas.length, { role: 'lookout', boxes: [house] })
    p.addRoom(i ? { role: 'yard', boxes: [] } : strip, spec.yard.base); for (const a of areas) p.addRoom(a, i ? spec.upper : a.role === 'kitchen' ? 'tile' : spec.floor)
    if (!i) p.door(doorColumn(house), house.y1, 's', { type: 'door', variant: spec.door, state: spec.door === 'archway' ? 'open' : 'closed' })
    for (const r of p.rooms.slice(1)) centrepiece(p, r); return p
  }, doors = (i: number) => (p: Plan) => joinRooms(p, q('doors' + i))
  plans.push(raise(0)); doors(0)(plans[0])
  backDoor(plans[0], ['kitchen', 'feed', 'store', 'backroom', 'vestry'], q('back'))
  for (let i = 1; i <= top; i++) plans.push(climb(plans[i - 1], () => raise(i), doors(i), spec.way, q('stairs' + (i - 1))))
  plans.forEach((p, i) => {
    if (b.kind === 'ruin') ruin(p, q('ruin')); else p.rooms.slice(1).forEach((r, k) => furnish(p, r, q(`things${i}:${k}`)))
    if (!i) yard(p, spec, q('yard'))
    if (b.kind !== 'ruin' && p.rooms[1].role !== 'lookout') windows(p, spec, q('windows' + i))
    p.walls(); const many = p.rooms.filter((r) => r.role === 'guest').length > 1; let n = 0
    for (const r of p.rooms.slice(1)) { const at = r.squares.find(([x, y]) => p.free(x, y)) ?? r.squares[0]; p.notes.set(p.at(...at), r.role === 'guest' && many ? `${ROOM_NAMES.guest} ${++n}` : ROOM_NAMES[r.role]) }
  })
  return canonical(turned(plans.map((p, i) => ({ p, name: floorName(b, i, top, p.rooms[1].role), i, sky: !i || p.rooms[1].role === 'lookout' })), turns, hash(seed).toString(36), name || BUILDINGS[b.kind].name, spec.setting))
}
/** Writes the floors down as a map, turned clockwise by quarter turns. */
function turned(floors: { p: Plan; name: string; i: number; sky: boolean }[], turns: number, tag: string, name: string, settingId: string): GridMap {
  const ids = new Map<Piece, string>(); for (const { p } of floors) for (const o of p.pieces) ids.set(o, `obj_${tag}_${ids.size.toString(36)}`)
  const levelId = (p: Plan) => `lvl_${tag}_${floors.findIndex((f) => f.p === p)}`
  const levels = floors.map(({ p, name: called, i, sky }): Level => {
    let w = p.w, h = p.h, cells = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => { const t = p.ground[p.at(x, y)]; return t === null ? null : makeCell(t, p.notes.get(p.at(x, y))) }))
    let edges = [...p.lines].map(([k, l]) => { const [x, y, s] = k.split(','); return { x: +x, y: +y, side: s as 'n' | 'w', l } }), objects = p.pieces.map((o) => ({ o, x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot }))
    for (let t = 0; t < turns; t++) {
      const was = cells, H = h
      cells = Array.from({ length: w }, (_, y) => Array.from({ length: H }, (_, x) => was[H - 1 - x][y]))
      edges = edges.map((e) => e.side === 'n' ? { ...e, x: H - e.y, y: e.x, side: 'w' } : { ...e, x: H - e.y - 1, y: e.x, side: 'n' })
      objects = objects.map((o) => ({ o: o.o, x: H - o.y - o.h, y: o.x, w: o.h, h: o.w, rot: (o.rot + 90) % 360 })); [w, h] = [h, w]
    }
    return { id: levelId(p), name: called, elevation: i * STOREY, width: w, height: h, cells, edges: edges.map((e) => makeEdge(e.x, e.y, e.side, e.l.type, e.l.state, e.l.variant)), lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: sky },
      objects: objects.map(({ o, x, y, rot }) => { const [fw, fh] = CATALOG_BY_ID[o.typeId].footprint; return { id: ids.get(o)!, typeId: o.typeId, x, y, rotation: rot, w: fw, h: fh, props: { locked: o.locked, trapDC: null, label: o.label, linkedLevelId: o.to ? levelId(o.to.floor) : null, linkedObjectId: o.to ? ids.get(o.to)! : null } } }) }
  })
  return { schemaVersion: SCHEMA_VERSION, id: `map_${tag}`, name, settingId, gridFeetPerCell: 5, seed: null, levels }
}
