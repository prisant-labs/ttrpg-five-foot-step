// What stands in a room. Most rooms are a short recipe, read from left to right: a step that finds no place is passed over, so one recipe serves a small room and a large one.
// Plan.put refuses whatever would close a door, cover a stair or cut a room in two.
//
//   thing                 against a wall, wherever there is room
//   mid                   free of the walls, with a square to walk on all round it (against a wall when the room is too small)
//   corner, far, near     in a corner, away from the doors, close to a door
//   by:thing              next to something that stands there already
//   n:2, per:12, max:4    two of them, or one for every 12 squares, and never more than four
//   min:20                only in a room of 20 squares or more
//   odds:0.5              only in some rooms
//   seat:stool:3          with three stools round it
//   front                 on the side of the front door (for the yard)
//   loose                 anywhere that is free, away from the walls of the house (for the yard)
//   floor                 lies flat in the middle, under everything else
//   label:Two_words, locked
import { hypot } from '../core/exact'
import { doorColumn } from './rooms'
import { BACK_TO, OUTSIDE, SIDES, STEP, deep, sizeOf, solid, wide } from './plan'
import type { Piece, Plan, Putting, Room, Side } from './plan'
import type { Stream } from '../core/geometry'

const RECIPES: Record<string, string> = {
  // ---- where people live
  cottage: 'fireplace; bed corner far; bed corner far min:26; table mid seat:stool:2; chest by:bed; cupboard by:fireplace; sacks min:14; round_rug floor min:20; bookshelf min:30; spare',
  living: 'rug floor min:16; fireplace; table mid seat:chair:4; cupboard; bookshelf min:20; desk seat:chair:1 min:30; tall_clock min:24; bench min:18; round_table mid seat:chair:4 min:50; candles; spare',
  parlour: 'rug floor; fireplace; round_table mid seat:chair:3 min:16; bookshelf; bench; portrait; harpsichord min:24; candelabra; spare',
  bedroom: 'rug floor min:9; bed corner far; bed far min:18; chest by:bed; wardrobe min:8; desk seat:chair:1 min:14; candles; spare',
  children: 'round_rug floor min:9; bed corner far; bed far; chest by:bed; stool; candles',
  chamber: 'rug floor min:12; bed corner far; bed far min:16; chest by:bed; wardrobe min:9; table seat:stool:2 min:14; candles; spare',
  study: 'round_rug floor min:9; bookshelf; bookshelf; desk seat:chair:1; lectern min:12; chest locked label:Strongbox; candles',
  passage: 'candles per:16 max:10; bench per:24 max:8; portrait per:20 max:8; urn odds:0.5; crate odds:0.5',
  landing: 'portrait odds:0.6; candles; spare min:14', gallery: 'banner per:14 max:6; portrait per:16 max:6; bench per:9 max:8; candelabra per:18 max:6',
  // ---- inns
  common: 'bar:Innkeeper; fireplace; round_table mid seat:stool:3 per:15 max:8; table seat:bench:1 per:26 max:4; barrel by:keg_rack; chandelier floor min:30; candles; lantern min:40',
  bar: 'bar:Barkeep; fireplace; table mid seat:stool:3 per:13 max:9; round_table mid seat:stool:3 min:30; barrel by:keg_rack; barrel; chandelier floor min:30; lantern',
  private: 'rug floor; round_table mid seat:chair:4; fireplace min:16; portrait; cupboard min:12; candelabra',
  guest: 'rug floor min:12; bed corner far; bed far min:9; chest by:bed; stool; wardrobe min:14; candles', dormitory: 'bunk_bed far per:6 max:12; chest per:12 max:6; table mid seat:stool:2 min:20; candles',
  // ---- kitchens and stores
  kitchen: 'fireplace; cauldron by:fireplace; table mid seat:stool:1; cupboard; barrel; sacks; cupboard min:14; crate min:12; bucket; npc label:Cook min:9; table min:30; candles',
  pantry: 'sacks; barrel; crate; cupboard; barrel min:8; urn; sacks min:10; crate min:14; barrel min:16; spare', store: 'crate far; barrel far; crate far; crate mid min:20; barrel mid min:24; sacks; barrel min:8; crate min:10; sacks min:12; lantern; spare',
  // ---- shops and trades
  shop: 'bar:Shopkeeper; cupboard; table mid min:16 per:22 max:6 label:Goods; crate per:30 max:4; barrel per:30 max:4; sacks; urn min:16; bookshelf min:24; cupboard min:26; lantern',
  backroom: 'workbench seat:stool:1; chest far locked label:Strongbox; crate; crate; barrel; sacks min:10; desk seat:chair:1 min:14; lantern', workroom: 'workbench seat:stool:1; workbench min:12; crate; barrel; cupboard; stool; lantern',
  forge: 'forge corner far; anvil by:forge; trough by:anvil label:Quenching_trough; ore_pile by:forge label:Coal; workbench; weapon_rack; armor_stand min:16; npc label:Smith; barrel; crate; ore_pile by:forge min:20; workbench min:28; weapon_rack min:28; lantern',
  // ---- halls and temples
  vestry: 'wardrobe; desk seat:chair:1; chest far locked label:Offerings; candles; bookshelf min:12; bench min:12', cell: 'plank_cot corner far; chest; candles; lectern min:8',
  council: 'rug floor; table mid seat:chair:6 label:Map_table; bookshelf; banner; banner; fireplace min:16; candelabra', solar: 'rug floor; bed corner far; chest by:bed locked; wardrobe; fireplace min:12; desk seat:chair:1; portrait; candelabra',
  belfry: 'signal_bell mid label:Bell; crate; cobweb odds:0.7; lantern; bench min:12', ringing: 'bench; crate; signal_bell mid label:Bell_ropes; candles; bookshelf min:14',
  // ---- towers
  guardroom: 'table mid seat:stool:3; weapon_rack; barrel; brazier min:12; crate; npc label:Guard; bunk_bed min:20; armor_stand min:16; torch',
  barracks: 'bunk_bed far per:8 max:10; chest per:12 max:6; weapon_rack; table mid seat:stool:2 min:20; armor_stand min:16; torch', armoury: 'weapon_rack; armor_stand; weapon_rack; crate; workbench; armor_stand min:16; chest locked; table mid min:20 label:Whetstone; weapon_rack min:24; torch',
  captain: 'rug floor; desk seat:chair:1; bed corner far; chest by:bed locked; bookshelf; weapon_rack min:18; candles', lookout: 'ballista mid min:16; brazier; barrel; crate label:Bolts; signal_bell; stool',
  // ---- farms and mills
  barn: 'stalls; cart mid min:40; hay_bale corner; hay_bale by:hay_bale per:12 max:14; sacks; barrel; workbench min:30; bucket; crate; lantern', tack: 'workbench; hay_bale; hay_bale by:hay_bale; sacks; barrel; bucket; lantern', feed: 'hay_bale corner; hay_bale by:hay_bale per:4 max:12; sacks by:hay_bale; sacks; barrel',
  hayloft: 'hay_bale corner; hay_bale by:hay_bale per:4 max:26; sacks; bedroll far; lantern', granary: 'sacks corner; sacks by:sacks per:5 max:20; barrel; barrel by:barrel; table label:Scales; crate; hay_bale min:20; bucket; lantern', grainloft: 'sacks corner; sacks by:sacks per:4 max:24; crate mid; crate; crate by:crate; barrel; cobweb odds:0.6; lantern',
  millfloor: 'capstan mid label:Drive_shaft; sacks corner; sacks by:sacks per:7 max:16; barrel; crate; crate by:crate min:16; npc label:Miller; table seat:stool:1 min:20; cart min:44; lantern',
  stones: 'round_table mid label:Millstones; sacks corner; sacks by:sacks per:8 max:12; crate; bucket; lantern', hoist: 'sacks corner; sacks by:sacks per:5 max:16; crate label:Grain_hopper; capstan mid label:Sack_hoist; lantern',
  shed: 'workbench; crate; barrel; sacks; bucket; hay_bale min:8; crate by:crate min:10; table min:18; barrel by:barrel min:14; crate per:12 max:8; lantern', loft: 'crate corner; crate by:crate; urn; sacks; chest; dust_sheet min:12; crate per:9 max:10; cobweb; lantern',
}
/** What stands along the walls of a large room once its recipe is done, so that no wall is long and bare. */
const SPARE = ['bench', 'cupboard', 'urn', 'stool', 'portrait', 'crate', 'candles']
const FULL = .5      // the part of a room that things may block

const apart = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => { const dx = Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)), dy = Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)); return hypot(dx, dy) }
interface Against { corner?: boolean; far?: boolean; near?: boolean; by?: string; side?: Side; /** Outside: on the side of the front door. */ front?: boolean }

/** The squares beside doors and stairs, which stay clear: what "far" and "near" are measured from. */
const clearOf = (p: Plan, room: Room) => room.squares.filter(([x, y]) => p.kept[p.at(x, y)])
/** Puts a thing with its back to a wall of the room, at the place that suits it best. */
function against(p: Plan, room: Room, typeId: string, q: Stream, how: Against & Putting = {}): Piece | null {
  const doors = clearOf(p, room), mates = how.by ? p.pieces.filter((o) => o.typeId === how.by && p.roomAt(o.x, o.y) === room.id) : [], found: { x: number; y: number; rot: number; score: number }[] = []
  if (how.by && !mates.length) return null
  for (const side of how.side ? [how.side] : SIDES) {
    const rot = BACK_TO[side], [w, h] = sizeOf(typeId, rot), [dx, dy] = STEP[side]
    for (const [x, y] of room.squares) {
      if (how.front && y <= p.house.y1 || !p.fits(room, x, y, w, h)) continue
      const wall = (i: number, j: number) => { const o = p.roomAt(i, j); return room.id === OUTSIDE ? o > OUTSIDE : o !== room.id }      // outside, only the walls of the house count
      let back = true; for (let k = 0; k < (dx ? h : w) && back; k++) back = dx ? wall(side === 'e' ? x + w : x - 1, y + k) : wall(x + k, side === 's' ? y + h : y - 1)
      if (!back) continue
      const ends = dx ? [wall(x, y - 1), wall(x, y + h)] : [wall(x - 1, y), wall(x + w, y)], me = { x, y, w, h }
      let score = q() * 1.6 + (ends[0] || ends[1] ? how.corner ? 6 : .5 : 0)
      if ((how.far || how.near) && doors.length) score += (how.near ? -1 : .6) * Math.min(...doors.map(([a, b]) => apart(me, { x: a, y: b, w: 1, h: 1 })))
      if (mates.length) score -= 3 * Math.min(...mates.map((o) => apart(me, o)))
      found.push({ x, y, rot, score })
    }
  }
  found.sort((a, b) => b.score - a.score)
  for (const f of found.slice(0, 40)) { const o = p.put(room, typeId, f.x, f.y, f.rot, how); if (o) return o }
  return null
}
/** Puts a thing free of the walls, as far as it can be from others of its kind, with a clear square all round it for people and seats. */
function amid(p: Plan, room: Room, typeId: string, q: Stream, how: Putting, tight = false): Piece | null {
  const mates = p.pieces.filter((o) => o.typeId === typeId && p.roomAt(o.x, o.y) === room.id), { x0, y0, x1, y1 } = room.box, found: { x: number; y: number; rot: number; score: number }[] = []
  for (const rot of sizeOf(typeId, 0)[0] === sizeOf(typeId, 0)[1] ? [0] : [0, 90]) {
    const [w, h] = sizeOf(typeId, rot)
    for (const [x, y] of room.squares) {
      if (!p.fits(room, x, y, w, h)) continue
      let clear = true; if (!tight) for (let j = y - 1; j <= y + h && clear; j++) for (let i = x - 1; i <= x + w && clear; i++) if (p.roomAt(i, j) !== room.id || p.blocked[p.at(i, j)]) clear = false
      if (!clear) continue
      const cx = x + (w - 1) / 2 - (x0 + x1) / 2, cy = y + (h - 1) / 2 - (y0 + y1) / 2
      found.push({ x, y, rot, score: q() * .8 - (mates.length ? .05 : .5) * hypot(cx, cy) + (mates.length ? Math.min(4, Math.min(...mates.map((o) => apart({ x, y, w, h }, o)))) : 0) })
    }
  }
  found.sort((a, b) => b.score - a.score)
  for (const f of found.slice(0, 20)) { const o = p.put(room, typeId, f.x, f.y, f.rot, how); if (o) return o }
  return null
}
/** Puts a thing anywhere outside where it is not against the house: trees, bushes, a cart. */
function loose(p: Plan, room: Room, typeId: string, q: Stream, how: Against & Putting): Piece | null {
  const found = room.squares.filter(([, y]) => !how.front || y > p.house.y1).map(([x, y]) => ({ x, y, score: q() + (SIDES.some((s) => p.roomAt(x + STEP[s][0], y + STEP[s][1]) > OUTSIDE) ? 1 : 0) })).sort((a, b) => a.score - b.score)
  for (const f of found.slice(0, 40)) { const o = p.put(room, typeId, f.x, f.y, 90 * q.int(0, 3), how); if (o) return o }
  return null
}
/** Seats round a table, each with its back away from it. */
function seats(p: Plan, room: Room, table: Piece, typeId: string, n: number, q: Stream) {
  const [long] = sizeOf(typeId, 0), spots: [number, number, Side, number][] = []
  for (const side of SIDES) { const flat = side === 'n' || side === 's', len = flat ? table.w : table.h; for (let k = 0; k + long <= len; k++) spots.push([flat ? table.x + k : side === 'w' ? table.x - 1 : table.x + table.w, flat ? side === 'n' ? table.y - 1 : table.y + table.h : table.y + k, side, q()]) }
  spots.sort((a, b) => a[3] - b[3])
  for (const [x, y, side] of spots) { if (n <= 0) return; if (p.put(room, typeId, x, y, BACK_TO[side])) n-- }
}
/** Something flat in the middle of the room, or as near to it as it fits. */
function onFloor(p: Plan, room: Room, typeId: string) {
  const [w0, h0] = sizeOf(typeId, 0), rot = wide(room.box) >= deep(room.box) && h0 > w0 ? 90 : 0, [w, h] = sizeOf(typeId, rot), cx = (room.box.x0 + room.box.x1 + 1 - w) / 2, cy = (room.box.y0 + room.box.y1 + 1 - h) / 2
  const best = room.squares.filter(([x, y]) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (p.roomAt(i, j) !== room.id || p.stair(i, j)) return false; return true }).sort((a, b) => hypot(a[0] - cx, a[1] - cy) - hypot(b[0] - cx, b[1] - cy))[0]
  if (best) p.put(room, typeId, best[0], best[1], rot, { under: true })
}

// ---- rooms with an order of their own ------------------------------------------------------------------------------------
/** A counter with a walk behind it, somebody there to serve, and goods or kegs on the wall. */
function counter(p: Plan, room: Room, label: string, q: Stream) {
  const b = room.box, inn = room.role !== 'shop', found: { x: number; y: number; side: Side; n: number; score: number }[] = []
  for (const side of SIDES) {
    if (side === 's') continue      // the front: people come in there
    const flat = side === 'n', len = flat ? wide(b) : deep(b), across = flat ? deep(b) : wide(b); if (len < 4 || across < 4) continue
    const n = len >= 11 ? 2 : 1
    for (let k = 0; k + 3 * n <= len; k++) found.push({ side, n, x: flat ? b.x0 + k : side === 'w' ? b.x0 + 1 : b.x1 - 1, y: flat ? b.y0 + 1 : b.y0 + k, score: q() + (k === 0 || k + 3 * n === len ? 1.5 : 0) + (side === 'n' ? .7 : 0) })
  }
  found.sort((a, c) => c.score - a.score)
  for (const f of found) {
    const flat = f.side === 'n', rot = BACK_TO[f.side], [dx, dy] = STEP[f.side]
    let clear = true; for (let k = 0; k < 3 * f.n && clear; k++) { const x = f.x + (flat ? k : 0), y = f.y + (flat ? 0 : k); clear = p.free(x, y) && p.free(x + dx, y + dy) }
    if (!clear) continue
    const done: Piece[] = []; for (let k = 0; k < f.n; k++) { const o = p.put(room, 'counter', f.x + (flat ? 3 * k : 0), f.y + (flat ? 0 : 3 * k), rot); if (o) done.push(o) }
    if (!done.length) continue
    p.put(room, 'npc', done[0].x + dx + (flat ? 1 : 0), done[0].y + dy + (flat ? 0 : 1), 0, { label })
    for (const t of inn ? ['keg_rack', 'keg_rack'] : ['cupboard', 'cupboard']) against(p, room, t, q, { side: f.side, by: 'counter' })
    if (inn) for (const o of done) for (let k = 0; k < 3; k++) if (q.chance(.55)) p.put(room, 'stool', flat ? o.x + k : o.x - dx, flat ? o.y - dy : o.y + k)
    return
  }
  // no room for a walk behind it
  against(p, room, 'counter', q, { far: true }); against(p, room, 'npc', q, { by: 'counter', label }); against(p, room, inn ? 'keg_rack' : 'cupboard', q)
}
/** A nave and a great hall run from one end, where the altar or the high table is, along the longer side of the room. `u` counts squares from that end and `v` across. */
function lengthwise(p: Plan, room: Room) {
  const b = room.box, across = wide(b) > deep(b) * 1.15, end: Side = !across ? 'n' : doorColumn(p.house) - b.x0 > b.x1 - doorColumn(p.house) ? 'w' : 'e', S = across ? deep(b) : wide(b), L = across ? wide(b) : deep(b)
  const spot = (u: number, v: number, du = 1): [number, number] => end === 'n' ? [b.x0 + v, b.y0 + u] : end === 'w' ? [b.x0 + u, b.y0 + v] : [b.x1 - u - du + 1, b.y0 + v]
  /** turn 0 has the back of the thing to that end. */
  const set = (typeId: string, u: number, v: number, turn = 0, how: Putting = {}) => { const [w, h] = sizeOf(typeId, turn); return u < 0 || v < 0 || u + h > L || v + w > S ? null : p.put(room, typeId, ...spot(u, v, h), (BACK_TO[end] + turn) % 360, how) }
  return { L, S, end, set, spot, mid: Math.floor((S - 1) / 2), twin: S % 2 || S < 6 ? 0 : 1, carpet(u: number, v: number) { const i = p.at(...spot(u, v)); if (p.of[i] === room.id) p.ground[i] = 'carpet' } }
}
/** What a nave or a hall is built round. It goes in before the stairs, so that they find a place beside it. */
export function centrepiece(p: Plan, room: Room) {
  if (room.role !== 'nave' && room.role !== 'hall') return
  if (Math.min(wide(room.box), deep(room.box)) < 3) return      // an altar would close off the end of so narrow a room
  const { L, S, set, spot, mid, twin, carpet } = lengthwise(p, room)
  if (room.role === 'nave') {
    set('altar', 0, mid); set('npc', 1, mid, 0, { label: 'Priest' })
    for (let u = 1; u < L; u++) for (let v = mid; v <= mid + twin; v++) { carpet(u, v); p.hold(...spot(u, v)) }
    const [x, y] = spot(0, mid + twin), door = doorColumn(p.house); if (wide(room.box) !== S) for (let j = y; j <= room.box.y1; j++) if (door !== x) p.hold(door, j)      // from a door in the long side to the aisle
  } else if (S >= 4 && L >= 4) {
    const from = S >= 6 ? mid - 1 : mid, n = S >= 6 ? 4 : 2
    for (let v = from; v < from + n; v++) for (const u of [0, 1]) carpet(u, v)
    for (let v = from; v < from + n; v++) set(v === mid ? 'throne' : 'chair', 0, v)
    for (let v = from; v < from + n; v += 2) set('table', 1, v)
  }
}
/** The nave of a temple: benches on both sides of the aisle, light and statues round the altar. */
function nave(p: Plan, room: Room, q: Stream) {
  const { L, S, set, mid, twin } = lengthwise(p, room); if (S < 3) against(p, room, 'altar', q, { far: true })
  const side = S >= 7 ? 1 : 0
  for (const v of [mid - 1, mid + 2]) set(S >= 5 ? 'brazier' : 'candles', 0, v)
  for (const v of [0, S - 1]) set('statue', 0, v)
  if (S >= 7 && L >= 7) for (let u = 2; u < L - 1; u += 3) for (const v of [1, S - 2]) set('pillar', u, v)
  for (let u = L >= 5 ? 2 : 1; u < L - 1; u += L >= 14 ? 2 : 1) for (let k = 0; k < (S >= 14 ? 3 : 2); k++) { const l = mid - 2 - 2 * k, r = mid + twin + 1 + 2 * k; if (l >= side) set('bench', u, l); if (r + 1 < S - side) set('bench', u, r) }
  against(p, room, 'basin', q, { near: true }); for (let k = 0; k < Math.max(2, Math.round(room.squares.length / 24)) && k < 8; k++) against(p, room, k % 2 ? 'banner' : 'candelabra', q)
}
/** A great hall: long tables with benches below the high table, a hearth, and pillars when it is wide. */
function hall(p: Plan, room: Room, q: Stream) {
  const { L, S, set, mid, twin } = lengthwise(p, room)
  if (S < 4 || L < 4) { fill(p, room, 'table mid seat:chair:4; fireplace; banner; bench; barrel; candles; npc label:Steward', q); return }
  against(p, room, 'fireplace', q)
  if (S >= 9) for (let u = 3; u < L - 1; u += 3) for (const v of [1, S - 2]) set('pillar', u, v)
  const rows = S < 8 ? [mid] : [mid - 2, mid + twin + 2, mid - 6, mid + twin + 6]
  for (const v of rows) for (let u = 3; u + 1 < L - 1; u += 2) if (v >= 1 && v + 1 < S && set('table', u, v, 90)) { set('bench', u, v - 1, 90); set('bench', u, v + 1, 90) }
  fill(p, room, 'banner per:16 max:6; barrel; brazier per:36 max:4; bench; npc label:Steward; candelabra', q)
}
/** Stalls for animals along the back wall, two squares wide, each with its trough. */
function stalls(p: Plan, room: Room) {
  const b = room.box, n = Math.min(6, Math.floor(wide(b) * .62 / 2)); if (n < 1 || deep(b) < 4) return
  const left = doorColumn(p.house) - b.x0 > b.x1 - doorColumn(p.house), x0 = left ? b.x0 : b.x1 - 2 * n + 1
  for (let k = 0; k < n; k++) {
    const x = x0 + 2 * k; if (![0, 1].every((i) => [0, 1].every((j) => p.free(x + i, b.y0 + j)))) continue
    for (const y of [b.y0, b.y0 + 1]) { if (x > b.x0) p.setLine(x, y, 'w', { type: 'wall' }); if (x + 2 <= b.x1) p.setLine(x + 1, y, 'e', { type: 'wall' }) }
    p.put(room, 'trough', x, b.y0); p.hold(x, b.y0 + 1); p.hold(x + 1, b.y0 + 1)
  }
}

/** Follows a recipe. */
export function fill(p: Plan, room: Room, recipe: string, q: Stream) {
  const area = room.squares.length, blocked = () => room.squares.filter(([x, y]) => p.blocked[p.at(x, y)]).length
  for (const step of recipe.split(';')) {
    const [typeId, ...words] = step.trim().split(' '), o: Record<string, string> = Object.fromEntries(words.map((w) => { const i = w.indexOf(':'); return i < 0 ? [w, 'yes'] : [w.slice(0, i), w.slice(i + 1)] }))
    if (o.min && area < +o.min) continue
    if (o.odds && !q.chance(+o.odds)) continue
    if (typeId.startsWith('bar:')) { counter(p, room, typeId.slice(4), q); continue }
    if (typeId === 'stalls') { stalls(p, room); continue }
    if (typeId === 'spare') { for (let k = Math.min(10, Math.floor((area - 18) / 9)); k > 0; k--) if (blocked() < area * FULL) against(p, room, q.pick(SPARE), q); continue }
    if (o.floor) { onFloor(p, room, typeId); continue }
    const n = Math.min(+(o.max ?? 99), o.per ? Math.max(1, Math.round(area / +o.per)) : +(o.n ?? 1)), how: Against & Putting = { label: (o.label ?? '').replace(/_/g, ' '), locked: !!o.locked, corner: !!o.corner, far: !!o.far, near: !!o.near, front: !!o.front, by: o.by }
    for (let k = 0; k < n; k++) {
      const [w, h] = sizeOf(typeId, 0); if (solid(typeId) && area > 6 && blocked() + w * h > area * FULL) break
      const piece = o.loose ? loose(p, room, typeId, q, how) : o.mid ? amid(p, room, typeId, q, how) ?? (k ? null : against(p, room, typeId, q, how) ?? amid(p, room, typeId, q, how, true)) : against(p, room, typeId, q, how) ?? (o.by ? against(p, room, typeId, q, { ...how, by: undefined }) : null)
      if (!piece) break
      if (o.seat) { const [seat, count] = o.seat.split(':'); seats(p, room, piece, seat, +count, q) }
    }
  }
}
/** Furnishes a room by its role. */
export function furnish(p: Plan, room: Room, q: Stream) { if (room.role === 'nave') nave(p, room, q); else if (room.role === 'hall') hall(p, room, q); else fill(p, room, RECIPES[room.role], q) }
