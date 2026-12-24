// One floor of a building while it is laid out: which room each square belongs to, what stands where, and what is on the lines between squares.
// Everything here is in squares of 5 feet. The front of the building is always at the bottom; index.ts turns the finished map to where the town has the door.
import { CATALOG_BY_ID } from '../../core/model'
import type { DoorState, EdgeSide, EdgeType } from '../../core/types'
import type { Stream } from '../core/geometry'

export type Side = 'n' | 'e' | 's' | 'w'
/** A rectangle of squares, with both ends inside it. */
export interface Box { x0: number; y0: number; x1: number; y1: number }
export const wide = (b: Box) => b.x1 - b.x0 + 1, deep = (b: Box) => b.y1 - b.y0 + 1
type Square = [x: number, y: number]
/** A room before it is on a floor. One with two boxes is a corridor with a landing. */
export interface Area { role: string; boxes: Box[]; floor?: string }
export interface Room { id: number; role: string; box: Box; squares: Square[] }
/** Something that stands on a floor. w and h are the squares it covers, after turning. */
export interface Piece { typeId: string; x: number; y: number; rot: number; w: number; h: number; label: string; locked: boolean; /** The piece on another floor that a stair leads to. */ to?: Piece; floor: Plan }
export interface Line { type: EdgeType; variant?: string; state?: DoorState }
export interface Putting { label?: string; locked?: boolean; /** Lies flat, under whatever else stands there. */ under?: boolean }

export const STEP: Record<Side, Square> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }, SIDES: Side[] = ['n', 'e', 's', 'w']
/** The turn that puts the back of a thing against a wall on this side. */
export const BACK_TO: Record<Side, number> = { n: 0, e: 90, s: 180, w: 270 }
/** The squares that a thing covers when it is turned. */
export const sizeOf = (typeId: string, rot: number): [number, number] => { const [w, h] = CATALOG_BY_ID[typeId].footprint; return rot % 180 ? [h, w] : [w, h] }
export const solid = (typeId: string) => CATALOG_BY_ID[typeId].blocksMovement
/** The outside is a room as well, so that the same rules keep it open. */
export const OUTSIDE = 0

export type Plan = ReturnType<typeof createPlan>
/** house: the squares inside the outer walls. */
export function createPlan(w: number, h: number, house: Box) {
  const of = new Int16Array(w * h).fill(-1), used = new Uint8Array(w * h), blocked = new Uint8Array(w * h), kept = new Uint8Array(w * h)
  const ground: (string | null)[] = new Array(w * h).fill(null), notes = new Map<number, string>(), lines = new Map<string, Line>(), rooms: Room[] = [], pieces: Piece[] = []
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x
  const roomAt = (x: number, y: number) => { const i = at(x, y); return i < 0 ? -1 : of[i] }
  const key = (x: number, y: number, side: Side): string => side === 'n' ? `${x},${y},n` : side === 's' ? `${x},${y + 1},n` : side === 'w' ? `${x},${y},w` : `${x + 1},${y},w`
  const line = (x: number, y: number, side: Side) => lines.get(key(x, y, side))
  const setLine = (x: number, y: number, side: Side, l: Line | null) => { if (l) lines.set(key(x, y, side), l); else lines.delete(key(x, y, side)) }
  function addRoom(area: Area, floor: string): Room {
    const id = rooms.length, squares: Square[] = []
    for (const b of area.boxes) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = at(x, y); if (of[i] !== -1) continue; of[i] = id; ground[i] = area.floor ?? floor; squares.push([x, y]) }
    const box = { x0: Math.min(...area.boxes.map((b) => b.x0)), y0: Math.min(...area.boxes.map((b) => b.y0)), x1: Math.max(...area.boxes.map((b) => b.x1)), y1: Math.max(...area.boxes.map((b) => b.y1)) }
    const room = { id, role: area.role, box, squares }; rooms.push(room); return room
  }
  /** Whether a person can still walk from any free square of a room to every other one. */
  function whole(room: Room): boolean {
    const free = room.squares.filter(([x, y]) => !blocked[at(x, y)]); if (!free.length) return false
    const seen = new Uint8Array(w * h), todo = [free[0]]; seen[at(...free[0])] = 1; let n = 1
    for (let p = todo.pop(); p; p = todo.pop()) for (const s of SIDES) {
      const x = p[0] + STEP[s][0], y = p[1] + STEP[s][1], i = at(x, y)
      if (i < 0 || of[i] !== room.id || seen[i] || blocked[i] || line(p[0], p[1], s)) continue
      seen[i] = 1; n++; todo.push([x, y])
    }
    return n === free.length
  }
  const fits = (room: Room, x: number, y: number, ew: number, eh: number) => { for (let j = y; j < y + eh; j++) for (let i = x; i < x + ew; i++) { const k = at(i, j); if (k < 0 || of[k] !== room.id || used[k] || kept[k]) return false; if ((i > x && line(i, j, 'w')) || (j > y && line(i, j, 'n'))) return false } return true }
  const mark = (list: Uint8Array, x: number, y: number, ew: number, eh: number, v: 0 | 1) => { for (let j = y; j < y + eh; j++) for (let i = x; i < x + ew; i++) list[at(i, j)] = v }
  /** Puts a thing down, or gives null when it does not fit there or would cut off a part of the room. */
  function put(room: Room, typeId: string, x: number, y: number, rot = 0, how: Putting = {}): Piece | null {
    const [ew, eh] = sizeOf(typeId, rot), piece: Piece = { typeId, x, y, rot, w: ew, h: eh, label: how.label ?? '', locked: !!how.locked, floor: plan }
    if (how.under) { for (let j = y; j < y + eh; j++) for (let i = x; i < x + ew; i++) if (roomAt(i, j) !== room.id) return null; pieces.unshift(piece); return piece }
    if (!fits(room, x, y, ew, eh)) return null
    if (solid(typeId)) { mark(blocked, x, y, ew, eh, 1); if (!whole(room)) { mark(blocked, x, y, ew, eh, 0); return null } }
    mark(used, x, y, ew, eh, 1); pieces.push(piece); return piece
  }
  /** A door between two rooms, near the middle of the wall that they share. False when they share none. */
  function join(a: Room, b: Room, l: Line, q: Stream): boolean {
    const spots: [number, number, Side][] = []
    for (const [x, y] of b.squares) for (const s of SIDES) { const [dx, dy] = STEP[s]; if (roomAt(x + dx, y + dy) === a.id) spots.push([x, y, s]) }
    if (!spots.length) return false
    const both = (list: Uint8Array) => ([x, y, s]: [number, number, Side]) => !list[at(x, y)] && !list[at(x + STEP[s][0], y + STEP[s][1])], open = spots.filter(both(blocked)), good = open.filter(both(kept)).filter(both(used)), from = good.length ? good : open; if (!from.length) return false
    door(...from[Math.min(from.length - 1, Math.floor(from.length * (.3 + q() * .4)))], l); return true
  }
  /** A door on one side of a square. The squares on both sides of it stay clear: a chair of the high table that stood there already is taken away. */
  function door(x: number, y: number, side: Side, l: Line) {
    setLine(x, y, side, l)
    for (const [dx, dy] of [[0, 0], STEP[side]]) {
      const i = at(x + dx, y + dy); if (i < 0) continue
      kept[i] = 1; const n = pieces.findIndex((o) => !stairs.has(i) && x + dx >= o.x && x + dx < o.x + o.w && y + dy >= o.y && y + dy < o.y + o.h)
      if (n >= 0) pieces.splice(n, 1)
    }
  }
  const shares = (a: Room, b: Room) => b.squares.some(([x, y]) => SIDES.some((s) => roomAt(x + STEP[s][0], y + STEP[s][1]) === a.id))
  /** A wall on every line between two rooms, and between a room and the outside, where there is nothing yet. A gallery has no wall at the drop: the map draws that edge itself. */
  function walls() {
    const box = house
    for (const r of rooms) for (const [x, y] of r.squares) for (const s of SIDES) {
      const other = roomAt(x + STEP[s][0], y + STEP[s][1]), nx = x + STEP[s][0], ny = y + STEP[s][1], drop = r.role === 'gallery' && other === -1 && nx >= box.x0 && nx <= box.x1 && ny >= box.y0 && ny <= box.y1
      if (r.id === OUTSIDE && other <= OUTSIDE) continue
      if (other !== r.id && !drop && !line(x, y, s) && !holes.has(key(x, y, s))) setLine(x, y, s, { type: 'wall' })
    }
  }
  const stairs = new Set<number>(), holes = new Set<string>()
  const plan = { w, h, house, of, used, blocked, kept, ground, notes, lines, rooms, pieces, at, roomAt, line, setLine, addRoom, whole, fits, put, join, door, shares, walls,
    /** Keeps a square clear for walking, without making it a doorway. */
    hold(x: number, y: number) { const i = at(x, y); if (i >= 0) used[i] = 1 },
    keep(x: number, y: number) { const i = at(x, y); if (i >= 0) kept[i] = 1 }, stair: (x: number, y: number) => stairs.has(at(x, y)),
    /** A place where the wall has fallen. */
    hole: (x: number, y: number, side: Side) => { holes.add(key(x, y, side)) },
    /** Puts down one end of a stair or a ladder. */
    addStair(typeId: string, x: number, y: number, rot: number): Piece { const [ew, eh] = sizeOf(typeId, rot), o: Piece = { typeId, x, y, rot, w: ew, h: eh, label: '', locked: false, floor: plan }; mark(used, x, y, ew, eh, 1); for (let j = y; j < y + eh; j++) for (let i = x; i < x + ew; i++) stairs.add(at(i, j)); pieces.push(o); return o },
    free: (x: number, y: number) => { const i = at(x, y); return i >= 0 && !used[i] && !kept[i] } }
  return plan
}
