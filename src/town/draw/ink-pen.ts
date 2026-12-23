// Ink and wash: the pen kit. Small drawing tools every other ink-*.js file uses. Nothing here knows about a town.
// All drawing is in feet (after enterWorld) unless a function says "screen". Widths come in screen pixels and are turned into feet with K.P().
import { clamp, lerp, noise2, stream } from '../core/geometry'
import { makeCanvas } from './canvas'
import type { Ctx, Path, Rgb } from './types'
import type { Box, Point } from '../core/types'

// ---- colour -------------------------------------------------------------------------------------------------------
export const PAPER = [236, 223, 190]
export const INK = '#2a2019'
export const PIG = { green: [118, 152, 78], ochre: [218, 164, 76], red: [200, 92, 58], blue: [96, 144, 170], stone: [150, 142, 128] }
export const rgb = (c: Rgb, a?: number) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
/** What a transparent wash of pigment p at strength a looks like on a base colour (the same result multiply gives). */
export const washed = (base: Rgb, p: Rgb, a: number) => base.map((v, i) => v * (1 - a + a * p[i] / 255))
export const mixc = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t)
export const INKA = (a: number) => `rgba(42,32,25,${a})`
/** Light comes from the north-west: LIGHT points at the lamp, SHADOW points the way shadows fall. */
export const LIGHT = [-0.62, -0.78]
export const SHADOW = [0.62, 0.78]

// ---- numbers ------------------------------------------------------------------------------------------------------
export function h2(i: number, j: number, s = 0) { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
/** How many feet one pixel of the pen is at a zoom: P(1.2) is a line of 1.2 CSS pixels. */
export interface InkScale { P(px: number): number }
/** The width of a stroke in feet at point i, where (nx, ny) is the unit normal on the right of travel and t runs from 0 to 1 along the line. */
export type PenWidth = (i: number, nx: number, ny: number, t: number) => number
const noises = new Map<string, (x: number, y: number) => number>()
export function nz(seed: string, size: number) { const k = seed + '|' + size; let f = noises.get(k); if (!f) { f = noise2(seed, size); noises.set(k, f) } return f }

// ---- paths --------------------------------------------------------------------------------------------------------
export function trace(c: Ctx, pts: Path, close?: boolean) { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); if (close) c.closePath() }
export function poly(c: Ctx, pts: Path) { c.beginPath(); trace(c, pts, true) }
/** The line moved sideways by a slow, small, repeatable wobble (amp in feet): what a hand does to a straight edge. */
export function wobble(pts: Point[], amp: number, size: number, seed: string) {
  const n1 = nz(seed, size), n2 = nz(seed + 'b', size * .38)
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l
    const o = ((n1(p[0], p[1]) - .5) * 1.5 + (n2(p[0], p[1]) - .5) * .6) * amp * 2
    return [p[0] - ty * o, p[1] + tx * o]
  })
}
/** A closed shape's outline with each corner kept and each side wobbled: a line the pen wandered along. */
export function wobbleRing(pts: Point[], amp: number, size: number, seed: string, step = 6) {
  const out: Point[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])
  }
  return wobble(out.concat([out[0]]), amp, size, seed).slice(0, -1)
}
/**
 * A pen stroke along pts with a width that changes along it: adds one closed shape to the current path (fill it).
 * w(i, nx, ny, t) gives the width in feet at point i, where (nx, ny) is the unit normal on the right of travel and t is 0..1 along the line.
 */
export function ribbon(c: Ctx, pts: Point[], w: PenWidth) {
  const n = pts.length; if (n < 2) return
  const L = [], R = []
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l
    const nx = -ty, ny = tx, hw = w(i, nx, ny, i / (n - 1)) / 2
    L.push([pts[i][0] + nx * hw, pts[i][1] + ny * hw]); R.push([pts[i][0] - nx * hw, pts[i][1] - ny * hw])
  }
  c.moveTo(L[0][0], L[0][1]); for (let i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1])
  for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1])
  c.closePath()
}
/** The pen's rule: a stroke is heavier on the side away from the lamp and lighter on the side toward it. out = +1 when the outward side of the shape is the right of travel. */
export const facing = (nx: number, ny: number, out = 1) => { const d = (nx * LIGHT[0] + ny * LIGHT[1]) * out; return clamp(.5 - .5 * d, 0, 1) }
/** A pen width function: base px (in feet) * a slow wander * the facing weight. */
export function penW(K: InkScale, px: number, seed: string, out = 1, swell = 0) {
  const f = nz(seed, 30), base = K.P(px)
  return (i: number, nx: number, ny: number, t: number) => base * (.72 + .5 * f(i * 7.3, 0)) * (.7 + .75 * facing(nx, ny, out)) * (1 + swell * Math.pow(Math.abs(t - .5) * 2, 3))
}

// ---- hatching -----------------------------------------------------------------------------------------------------
/** Parallel lines across a convex polygon, on a grid that belongs to the map (so neighbouring shadows line up). Adds to the current path. */
export function hatchConvex(c: Ctx, pts: Path, ang: number, sp: number) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx
  let lo = Infinity, hi = -Infinity
  for (const p of pts) { const v = p[0] * nx + p[1] * ny; if (v < lo) lo = v; if (v > hi) hi = v }
  for (let k = Math.ceil(lo / sp); k * sp <= hi; k++) {
    const cc = k * sp; let tmin = Infinity, tmax = -Infinity
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const da = pts[j][0] * nx + pts[j][1] * ny - cc, db = pts[i][0] * nx + pts[i][1] * ny - cc
      if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) { const u = da / (da - db), x = pts[j][0] + (pts[i][0] - pts[j][0]) * u, y = pts[j][1] + (pts[i][1] - pts[j][1]) * u, v = x * dx + y * dy; if (v < tmin) tmin = v; if (v > tmax) tmax = v }
    }
    if (tmax > tmin) c.moveTo(cc * nx + tmin * dx, cc * ny + tmin * dy), c.lineTo(cc * nx + tmax * dx, cc * ny + tmax * dy)
  }
}
/** Parallel lines across a box [x0,y0,x1,y1] (clip the context to the shape first). */
export function hatchBox(c: Ctx, box: Box, ang: number, sp: number) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx
  const cs = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]]
  let lo = Infinity, hi = -Infinity, ulo = Infinity, uhi = -Infinity
  for (const p of cs) { const v = p[0] * nx + p[1] * ny, u = p[0] * dx + p[1] * dy; lo = Math.min(lo, v); hi = Math.max(hi, v); ulo = Math.min(ulo, u); uhi = Math.max(uhi, u) }
  for (let k = Math.ceil(lo / sp); k * sp <= hi; k++) { const cc = k * sp; c.moveTo(cc * nx + ulo * dx, cc * ny + ulo * dy); c.lineTo(cc * nx + uhi * dx, cc * ny + uhi * dy) }
}
// ---- paper --------------------------------------------------------------------------------------------------------
let tile: OffscreenCanvas | null = null
/** A 256 px square of paper grain that repeats without a seam. Built once. */
export function grainTile() {
  if (tile) return tile
  const N = 256, cv = makeCanvas(N, N), g = cv.getContext('2d')!, img = g.createImageData(N, N), r = stream('ink:grain')
  const grid = (n: number) => Float32Array.from({ length: n * n }, () => r())
  const grids: [number, Float32Array, number][] = [[64, grid(64), .075], [16, grid(16), .06], [4, grid(4), .05]]
  const sample = (n: number, a: Float32Array, u: number, v: number) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), at = (p: number, q: number) => a[((q % n + n) % n) * n + ((p % n + n) % n)]; return lerp(lerp(at(i, j), at(i + 1, j), sx), lerp(at(i, j + 1), at(i + 1, j + 1), sx), sy) }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 1; for (const [n, a, k] of grids) v -= sample(n, a, x / N, y / N) * k
    v -= (r() - .5) * .05
    const o = (y * N + x) * 4, q = Math.round(255 * clamp(v, 0, 1)); img.data[o] = q; img.data[o + 1] = q - 2; img.data[o + 2] = q - 5; img.data[o + 3] = 255
  }
  g.putImageData(img, 0, 0)
  // a few fibres, drawn twice (shifted a tile across) so they wrap
  g.strokeStyle = 'rgba(120,90,50,.16)'; g.lineWidth = .6
  for (let i = 0; i < 70; i++) { const x = r() * N, y = r() * N, a = r() * 6.28, l = 3 + r() * 9; for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l / 2 + 1, y + oy + Math.sin(a) * l / 2 - 1, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke() } }
  tile = cv; return tile
}

// ---- the hand: ragged hatching, wobbly sides, loops -------------------------------------------------------------------
/**
 * Hatch lines across a convex polygon as an array of segments [x0, y0, x1, y1, k]. Unlike hatchConvex the lines are not machine-spaced:
 * each line is nudged sideways, each end is cut short by its own amount, and a few lines are left out. The nudges belong to the line's index on a map-wide
 * grid, so two shadows that meet carry on in the same rhythm. trim = the most a line may lose at one end (0..1), skip = the share left out, jit = sideways nudge in spacings.
 */
export function raggedHatch(pts: Path, ang: number, sp: number, seed: number, trim = .3, skip = .1, jit = .34) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, out: [x0: number, y0: number, x1: number, y1: number, k: number][] = []
  let lo = Infinity, hi = -Infinity
  for (const p of pts) { const v = p[0] * nx + p[1] * ny; if (v < lo) lo = v; if (v > hi) hi = v }
  for (let k = Math.floor(lo / sp) - 1; k * sp <= hi + sp; k++) {
    if (h2(k, 3, seed) < skip) continue
    const cc = (k + (h2(k, 1, seed) - .5) * jit * 2) * sp; if (cc < lo || cc > hi) continue
    let tmin = Infinity, tmax = -Infinity
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const da = pts[j][0] * nx + pts[j][1] * ny - cc, db = pts[i][0] * nx + pts[i][1] * ny - cc
      if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) { const u = da / (da - db), x = pts[j][0] + (pts[i][0] - pts[j][0]) * u, y = pts[j][1] + (pts[i][1] - pts[j][1]) * u, v = x * dx + y * dy; if (v < tmin) tmin = v; if (v > tmax) tmax = v }
    }
    if (!(tmax > tmin)) continue
    const len = tmax - tmin, a = tmin + len * trim * h2(k, 2, seed), b = tmax - len * trim * h2(k, 4, seed)
    if (b - a < sp * .7) continue
    out.push([cc * nx + a * dx, cc * ny + a * dy, cc * nx + b * dx, cc * ny + b * dy, k])
  }
  return out
}
/** A side from a to b drawn by hand: n points along it, each pushed sideways by a slow wobble (amp feet) and the two ends run past the corners by `over` feet. */
export function handSide(a: Point, b: Point, amp: number, over: number, seed: string, n = 6) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, f = nz(seed, 11), out: Point[] = []
  for (let k = 0; k <= n; k++) {
    const t = k / n, o = (f(a[0] + dx * t, a[1] + dy * t) - .5) * 2 * amp * Math.sin(Math.PI * Math.min(1, t * 1.15 + .04)) ** .5, e = (t * 2 - 1) * over
    out.push([a[0] + dx * t + ux * e - uy * o, a[1] + dy * t + uy * e + ux * o])
  }
  return out
}
