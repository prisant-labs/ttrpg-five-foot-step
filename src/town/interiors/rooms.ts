// How a floor is divided into rooms. Each function takes the outline of the building and gives rooms that fill it, the main one first.
// Numbers are squares of 5 feet. The front door is in the middle of the bottom side.
import { clamp } from '../core/geometry'
import type { Stream } from '../core/geometry'
import { deep, wide } from './plan'
import type { Area, Box } from './plan'

/** The square of the front door, counted from the left. */
export const doorColumn = (b: Box) => b.x0 + Math.floor((wide(b) - 1) / 2)
/** The corridors of a very large building. */
const PASSAGE = 'passage'
const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0, y0, x1, y1 })
const real = (b: Box) => b.x1 >= b.x0 && b.y1 >= b.y0
/** n lengths that add up to `all`, as equal as they can be. */
function split(all: number, n: number, q: Stream): number[] {
  const out = new Array<number>(n).fill(Math.floor(all / n)), more = all - out[0] * n, from = q.int(0, n - 1)
  for (let i = 0; i < more; i++) out[(from + i) % n]++
  return out
}
/** Lengths of about `want` that add up to `all`, none shorter than 2. */
const parts = (all: number, want: number, q: Stream) => split(all, Math.max(1, Math.min(Math.floor(all / 2), Math.round(all / want))), q)
/** Cuts a rectangle until no side is longer than `most`. Nothing narrower than 2 comes of it when the rectangle was wide enough. */
function chop(b: Box, most: number, q: Stream): Box[] {
  const w = wide(b), d = deep(b); if (w <= most && d <= most) return [b]
  if (w >= d) { const c = b.x0 + clamp(Math.round(w * q.range(.42, .58)), 2, w - 2); return [...chop(box(b.x0, b.y0, c - 1, b.y1), most, q), ...chop(box(c, b.y0, b.x1, b.y1), most, q)] }
  const c = b.y0 + clamp(Math.round(d * q.range(.42, .58)), 2, d - 2); return [...chop(box(b.x0, b.y0, b.x1, c - 1), most, q), ...chop(box(b.x0, c, b.x1, b.y1), most, q)]
}
/** Corridors with rooms along both sides, for a part of a building so large that its rooms would otherwise open only into one another. The corridors run from side to side.
 *  `spine` is the column of one that runs to the front and joins them. Without it there is one corridor, which reaches the rooms to the left and right. */
function wing(b: Box, want: number, spine: number | null, q: Stream): { halls: Box[]; rooms: Box[] } {
  const c = Math.min(wide(b), deep(b)) >= 16 ? 2 : 1, n = Math.max(1, Math.round(deep(b) / (2 * want + c))), rows = split(deep(b) - n * c, 2 * n, q), halls: Box[] = [], rooms: Box[] = []
  let s0 = clamp(spine ?? b.x0, b.x0, b.x1 - c + 1); if (s0 - b.x0 === 1) s0 = b.x0; if (b.x1 - (s0 + c - 1) === 1) s0 = b.x1 - c + 1
  const row = (y: number, d: number, x0: number, x1: number) => { let x = x0; if (x1 >= x0) for (const w of parts(x1 - x0 + 1, want, q)) { rooms.push(box(x, y, x + w - 1, y + d - 1)); x += w } }
  let y = b.y0, top = 0
  for (let k = 0; k < n; k++) for (const half of [0, 1]) {
    const d = rows[2 * k + half]
    if (spine === null || (!k && !half)) row(y, d, b.x0, b.x1); else { row(y, d, b.x0, s0 - 1); row(y, d, s0 + c, b.x1) }
    y += d; if (!half) { if (!k) top = y; halls.push(box(b.x0, y, b.x1, y + c - 1)); y += c }
  }
  if (spine !== null) halls.push(box(s0, top, s0 + c - 1, b.y1))
  return { halls, rooms }
}
/** What the i-th room is. After the list comes `more`, over and over, or else the last two of the list. */
const roleOf = (roles: string[], i: number, more?: string[]) => i < roles.length ? roles[i] : more ? more[(i - roles.length) % more.length] : roles[roles.length - 1 - (i - roles.length) % Math.min(2, roles.length)]
const size = (b: Box) => wide(b) * deep(b)

export interface MainSpec { /** The room behind the front door. */ main: string; /** What it is called when it is the only room. */ alone?: string; /** The other rooms, the largest first. The last two come again when there are more, or the ones in `more`, over and over. */ others: string[]; more?: string[]
  /** The part of the floor that the main room takes, and the most it can measure. */ share?: number; most?: [number, number]; /** A floor of fewer squares is one room. */ small?: number; /** The longest side of the other rooms. */ room?: number }
/** A main room behind the front door, with the other rooms behind it or beside it. */
export function withMain(b: Box, s: MainSpec, q: Stream): Area[] {
  const W = wide(b), D = deep(b), [mostW, mostD] = s.most ?? [12, 9], share = s.share ?? .62
  const one: Area[] = [{ role: s.alone ?? s.main, boxes: [b] }]
  if (size(b) < (s.small ?? 18) || (W < 5 && D < 5)) return one
  const behind = D >= 5 && D >= W * .75
  let w = behind ? Math.min(W, mostW) : clamp(Math.round(W * share), Math.floor(W / 2) + 1, W - 2), d = behind ? clamp(Math.round(D * share), 2, D - 2) : D
  w = Math.min(w, mostW); d = Math.min(d, mostD)
  if (W - w === 1) w = W; if (D - d === 1) d = D
  let x0 = b.x0
  if (w < W) {
    if (w > W / 2) x0 = q.chance(.5) ? b.x1 - w + 1 : b.x0
    else { x0 = clamp(doorColumn(b) - Math.floor(w / 2), b.x0, b.x1 - w + 1); if (x0 - b.x0 === 1) x0--; if (b.x1 - (x0 + w - 1) === 1) x0++ }
  }
  const y0 = b.y1 - d + 1, main = box(x0, y0, x0 + w - 1, b.y1), most = s.room ?? 6
  // a wide part beside the main room that has a corridor takes the corner behind it as well, because the rooms of a shallow row at the back are reached from the main room
  const reach = (n: number) => n > most && y0 - b.y0 <= most, l = reach(x0 - b.x0), r = reach(b.x1 - x0 - w + 1)
  const rest = [box(l ? x0 : b.x0, b.y0, r ? x0 + w - 1 : b.x1, y0 - 1), box(b.x0, l ? b.y0 : y0, x0 - 1, b.y1), box(x0 + w, r ? b.y0 : y0, b.x1, b.y1)].filter(real)
  const halls: Box[][] = []
  const other = rest.flatMap((r) => { if (Math.min(wide(r), deep(r)) <= most) return chop(r, most, q); const g = wing(r, most * .8, r.y1 < y0 || deep(r) > most * 2.5 ? doorColumn(b) : null, q); halls.push(g.halls); return g.rooms }).sort((a, c) => size(c) - size(a) || a.y0 - c.y0 || a.x0 - c.x0)
  return [{ role: s.main, boxes: [main] }, ...halls.map((boxes) => ({ role: PASSAGE, boxes })), ...other.map((o, i) => ({ role: roleOf(s.others, i, s.more), boxes: [o] }))]
}

export interface HallwaySpec { /** The hallway. */ hall: string; /** The rooms along it. The last two come again, or the ones in `more`. */ rooms: string[]; more?: string[]; /** How long a room is along the hallway. */ want: number; /** What a floor too small for a hallway is. */ alone: string }
/** A hallway with rooms on one side or both, for the floors where people sleep. `below` is the main room of the ground floor: the landing with the stairs comes above it. */
export function alongHallway(b: Box, s: HallwaySpec, below: Box, q: Stream): Area[] {
  const W = wide(b), D = deep(b), flat = W >= D, L = flat ? W : D, S = flat ? D : W
  if (L < 5 || S < 3) return [{ role: s.alone, boxes: [b] }]
  if (S >= 17) { const g = wing(b, 4.8, doorColumn(b), q); return [{ role: s.hall, boxes: g.halls }, ...g.rooms.map((r, i) => ({ role: roleOf(s.rooms, i, s.more), boxes: [r] }))] }
  // u runs along the hallway and v across it. Across the building, u starts at the end where the main room is; from front to back, it starts at the front.
  const turned = flat && below.x0 > b.x0
  const place = (u0: number, v0: number, u1: number, v1: number): Box => flat ? (turned ? box(b.x1 - u1, b.y0 + v0, b.x1 - u0, b.y0 + v1) : box(b.x0 + u0, b.y0 + v0, b.x0 + u1, b.y0 + v1)) : box(b.x0 + v0, b.y1 - u1, b.x0 + v1, b.y1 - u0)
  const rooms: Box[] = []
  const row = (from: number, v0: number, v1: number) => { let u = from; for (const n of parts(L - from, s.want, q)) { rooms.push(...chop(place(u, v0, u + n - 1, v1), 7, q)); u += n } }
  if (S < 5) { row(0, 1, S - 1); return [{ role: s.hall, boxes: [place(0, 0, L - 1, 0)] }, ...rooms.map((r, i) => ({ role: roleOf(s.rooms, i, s.more), boxes: [r] }))] }
  const across = S >= 14 ? 2 : 1, back = Math.ceil((S - across) / 2), front = back + across
  row(0, 0, back - 1); row(2, front, S - 1)
  return [{ role: s.hall, boxes: [place(0, back, L - 1, front - 1), place(0, front, 1, S - 1)] }, ...rooms.map((r, i) => ({ role: roleOf(s.rooms, i, s.more), boxes: [r] }))]
}

/** A gallery round the main room, open in the middle, with rooms above the other rooms of the ground floor. Null when the main room is too small for one. */
export function gallery(ground: Area[], role: string, others: string[], more?: string[]): Area[] | null {
  const m = ground[0].boxes[0], n = Math.min(wide(m), deep(m)) >= 11 ? 2 : 1
  if (Math.min(wide(m), deep(m)) < 5) return null
  const ring = [box(m.x0, m.y0, m.x1, m.y0 + n - 1), box(m.x0, m.y1 - n + 1, m.x1, m.y1), box(m.x0, m.y0 + n, m.x0 + n - 1, m.y1 - n), box(m.x1 - n + 1, m.y0 + n, m.x1, m.y1 - n)]
  const halls = ground.filter((a) => a.role === PASSAGE), rooms = ground.slice(1 + halls.length)
  return [{ role, boxes: ring }, ...halls, ...rooms.map((a, i) => ({ role: roleOf(others, i, more), boxes: a.boxes }))]
}
/** One small room over the front door: the turret of a temple. */
export function turret(b: Box, role: string): Area[] {
  const w = Math.min(wide(b), 5), d = Math.min(deep(b), 4), x0 = clamp(doorColumn(b) - Math.floor((w - 1) / 2), b.x0, b.x1 - w + 1)
  return [{ role, boxes: [box(x0, b.y1 - d + 1, x0 + w - 1, b.y1)] }]
}
