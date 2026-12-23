// The ground of a whole map as one small picture, one point for every 3 feet, stretched smoothly over the map. It depends on the size of the map only.
import { stream, lerp, cellHash } from '../core/geometry'
import { makeCanvas } from './canvas'
import type { Ctx, Rgb } from './types'
import type { Point, Steps } from '../core/types'

const STEP = 3
/** Value noise on a whole grid at once: each row is blended along the lattice, which is about thirty times faster than asking point by point. */
function field(w: number, h: number, step: number, size: number, seed: string, x0: number, y0: number) {
  const out = new Float32Array(w * h), s0 = Math.floor(stream(seed)() * 1e6), ease = (t: number) => t * t * (3 - 2 * t)
  for (let j = 0; j < h; j++) {
    const v = (y0 + j * step) / size, jy = Math.floor(v), fy = ease(v - jy); let li = NaN, a = 0, b = 0
    for (let i = 0; i < w; i++) { const u = (x0 + i * step) / size, ix = Math.floor(u); if (ix !== li) { li = ix; a = lerp(cellHash(ix, jy, s0), cellHash(ix, jy + 1, s0), fy); b = lerp(cellHash(ix + 1, jy, s0), cellHash(ix + 1, jy + 1, s0), fy) } out[j * w + i] = a + (b - a) * ease(u - ix) }
  }
  return out
}
/** The ground as a picture, with the place and the size in feet that it covers. */
interface Ground { cv: OffscreenCanvas; x: number; y: number; w: number; h: number }
const grounds = new Map<string, Ground>()
/** noises: { name: size in feet }. colour(v) gets { name: 0..1 } and returns [r, g, b]. Made once for each style and size, in small steps. */
export function* groundOf<K extends string>(style: string, size: Point, noises: Record<K, number>, colour: (v: Record<K, number>) => Rgb): Steps<Ground> {
  const key = style + size.join('x'); if (grounds.has(key)) return grounds.get(key)!
  const M = 12, w = Math.ceil((size[0] + M * 2) / STEP) + 1, h = Math.ceil((size[1] + M * 2) / STEP) + 1, F: Float32Array[] = [], names = Object.keys(noises) as K[], v = {} as Record<K, number>
  for (const n of names) { F.push(field(w, h, STEP, noises[n], style + ':' + n, -M, -M)); yield }
  const cv = makeCanvas(w, h), g = cv.getContext('2d')!, img = g.createImageData(w, h)
  for (let j = 0; j < h; j++) { for (let i = 0; i < w; i++) { const q = j * w + i; for (let k = 0; k < names.length; k++) v[names[k]] = F[k][q]; const col = colour(v), z = q * 4; img.data[z] = col[0]; img.data[z + 1] = col[1]; img.data[z + 2] = col[2]; img.data[z + 3] = 255 } if (j % 16 === 0) yield }
  g.putImageData(img, 0, 0); if (grounds.size > 8) grounds.clear(); const out = { cv, x: -M - STEP / 2, y: -M - STEP / 2, w: w * STEP, h: h * STEP }; grounds.set(key, out); return out
}
export function layGround(c: Ctx, g: Ground) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'; c.drawImage(g.cv, g.x, g.y, g.w, g.h) }
