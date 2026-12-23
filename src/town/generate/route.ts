// Finding the way for a road: the cheapest line over the land. Water that needs a bridge is closed, slopes and wet banks cost more, and a road that is
// already there costs less, so that lanes join one another as real ones do.
import { hypot } from '../core/exact'
import { noise2, evenly, simplify, tidyPoint, clamp, nearest, boundsOf, lineLength } from '../core/geometry'
import type { Nearest } from '../core/geometry'
import type { Box, Point } from '../core/types'
import type { Land } from './land'

const CELL = 10
const MOVES: [number, number, number][] = []
for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if ((i || j) && !(i % 2 === 0 && j % 2 === 0)) MOVES.push([i, j, Math.sqrt(i * i + j * j) * CELL])

export interface Router {
  /** The way between two places, or null when water closes it. With `join` it ends where it first meets a road that is already there. */
  find(from: Point, to: Point, more?: { join?: boolean; shy?: boolean }): Point[] | null
  /** Tells the router that a road lies here now. Where the road is a bridge, later roads can use it too. */
  add(line: Point[], half: number): void
  /** Closes a piece of ground to every later road. */
  close(where: (x: number, y: number) => boolean): void
}
/** A line of many small steps made into a line for a road: smooth, and of few points. The two ends stay where they are. */
export function ease(line: Point[], passes = 6, tol = 1.6): Point[] {
  let p = evenly(line, 12)
  for (let k = 0; k < passes; k++) p = p.map((q, i): Point => i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q)
  return simplify(p, tol).map(tidyPoint)
}

export function makeRouter(land: Land, seed: string, wander: number): Router {
  const [W, H] = land.size, w = Math.ceil(W / CELL), h = Math.ceil(H / CELL), base = new Float64Array(w * h), road = new Uint8Array(w * h), n = noise2(seed + '/way', 120), m = noise2(seed + '/way/fine', 46)
  const high = Float64Array.from({ length: w * h }, (_, k) => land.height((k % w + .5) * CELL, (Math.floor(k / w) + .5) * CELL)), highAt = (i: number, j: number) => high[clamp(j, 0, h - 1) * w + clamp(i, 0, w - 1)]
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + .5) * CELL, y = (j + .5) * CELL, slope = Math.sqrt((highAt(i + 1, j) - highAt(i - 1, j)) ** 2 + (highAt(i, j + 1) - highAt(i, j - 1)) ** 2) * 1.4
    base[j * w + i] = land.barred(x, y) ? Infinity : 1 + wander * ((n(x, y) * 1.5 + m(x, y) * .9)) + slope * 5 + (land.dry(x, y, 3) ? land.dry(x, y, 20) ? 0 : 1.1 : 7) + 2.6 * Math.max(0, 1 - Math.min(x, y, W - x, H - y) / 95)
  }
  const cellOf = ([x, y]: Point) => clamp(Math.floor(y / CELL), 0, h - 1) * w + clamp(Math.floor(x / CELL), 0, w - 1), mid = (k: number): Point => [(k % w + .5) * CELL, (Math.floor(k / w) + .5) * CELL]
  /** The nearest open square, for an end that lies a little too near the water. */
  const openNear = (k: number) => { if (base[k] < Infinity) return k; const x = k % w, y = Math.floor(k / w); let best = -1, bd = 40; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; const d = i * i + j * j; if (d < bd && base[b * w + a] < Infinity) { bd = d; best = b * w + a } } return best }

  function find(from: Point, to: Point, { join = false, shy = false }: { join?: boolean; shy?: boolean } = {}): Point[] | null {
    const s = openNear(cellOf(from)), t = openNear(cellOf(to)); if (s < 0 || t < 0) return null
    const cost = (k: number) => road[k] === 2 ? (shy ? 3.4 : .45) : road[k] === 1 ? base[k] + (shy ? 1.6 : .9) : base[k]
    const g = new Float64Array(w * h).fill(Infinity), back = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h), [tx, ty] = mid(t), low = shy ? 1 : .45
    // a small binary heap of [estimate, square]; equal estimates go by the square's number, so the way found never depends on luck
    const he: number[] = [], hk: number[] = [], less = (a: number, b: number) => he[a] < he[b] || (he[a] === he[b] && hk[a] < hk[b]), swap = (a: number, b: number) => { const e = he[a], k = hk[a]; he[a] = he[b]; hk[a] = hk[b]; he[b] = e; hk[b] = k }
    const push = (e: number, k: number) => { he.push(e); hk.push(k); let i = he.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p } }
    const pop = () => { const k = hk[0], e = he.pop()!, l = hk.pop()!; if (he.length) { he[0] = e; hk[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= he.length) break; if (c + 1 < he.length && less(c + 1, c)) c++; if (!less(c, i)) break; swap(i, c); i = c } } return k }
    g[s] = 0; push(0, s)
    while (he.length) {
      const k = pop(); if (done[k]) continue; done[k] = 1; if (k === t) break
      const x = k % w, y = Math.floor(k / w), ck = cost(k)
      for (const [i, j, len] of MOVES) {
        const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= w || b >= h) continue
        const z = b * w + a; if (done[z] || base[z] === Infinity) continue
        let c = (ck + cost(z)) / 2
        if (i * i + j * j > 2) { const m1 = (y + Math.trunc(j / 2)) * w + x + Math.trunc(i / 2), m2 = (y + j - Math.trunc(j / 2)) * w + x + i - Math.trunc(i / 2); if (base[m1] === Infinity || base[m2] === Infinity) continue; c = (ck + cost(z) + cost(m1) + cost(m2)) / 4 }
        const d = g[k] + c * len; if (d < g[z]) { g[z] = d; back[z] = k; const [zx, zy] = mid(z); push(d + Math.sqrt((zx - tx) ** 2 + (zy - ty) ** 2) * low, z) }
      }
    }
    if (g[t] === Infinity) return null
    const cells: number[] = []; for (let k = t; k >= 0; k = back[k]) cells.push(k); cells.reverse()
    if (join) { const i = cells.findIndex((k) => road[k] === 2); if (i >= 0) cells.length = i + 1 }
    if (join && cells.length < 2) return null      // it stands on a road already
    const out = cells.map(mid); out[0] = from; if (!join || road[cells[cells.length - 1]] !== 2) out[out.length - 1] = to
    return out.length < 2 ? [from, to] : out
  }
  return {
    find,
    add(line, half) {
      const p = evenly(line, 5); for (const [x, y] of p) { const r = Math.ceil((half + 42) / CELL), i0 = Math.floor(x / CELL), j0 = Math.floor(y / CELL); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = i0 + i, b = j0 + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; const d = Math.sqrt(((a + .5) * CELL - x) ** 2 + ((b + .5) * CELL - y) ** 2), k = b * w + a; if (d < Math.max(half, 6)) { road[k] = 2; if (base[k] === Infinity) base[k] = 1 } else if (d < half + 36 && !road[k]) road[k] = 1 } }
    },
    close(where) { for (let k = 0; k < w * h; k++) if (road[k] !== 2 && where(...mid(k))) base[k] = Infinity },
  }
}
/** A long line in short pieces, each with its box, so that the nearest point of it is found without walking all of it. */
export interface Indexed { line: Point[]; parts: { part: Point[]; from: number; box: Box }[] }
export function indexed(line: Point[]): Indexed { const parts: Indexed['parts'] = []; let from = 0; for (let i = 0; i < line.length - 1; i += 12) { const part = line.slice(i, i + 13); parts.push({ part, from, box: boundsOf(part) }); from += lineLength(part) } return { line, parts } }
/** nearest() for a line in pieces. Nothing is given when the line is not nearer than `than`. `s` counts from the start of the whole line. */
export function nearestIn(l: Indexed, x: number, y: number, than = Infinity): Nearest | null {
  let best = null as Nearest | null, d = than
  for (const { part, from, box } of l.parts) { const dx = Math.max(0, box[0] - x, x - box[2]), dy = Math.max(0, box[1] - y, y - box[3]); if (dx * dx + dy * dy >= d * d) continue; const n = nearest(part, x, y); if (n.d < d) { d = n.d; best = { ...n, s: n.s + from } } }
  return best
}
/** A lane's last stretch laid exactly onto the road that it joins. */
export function joinTo(line: Point[], other: Point[]): Point[] { const e = line[line.length - 1], n = nearest(other, e[0], e[1]), out = line.slice(0, -1); while (out.length > 1 && hypot(out[out.length - 1][0] - n.x, out[out.length - 1][1] - n.y) < 16) out.pop(); out.push([n.x, n.y]); return out }
