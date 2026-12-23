// Painted from the air: the shared kit. Colours, the sun, small drawing helpers and the baked textures.
// Nothing here knows about a particular building or road. Every texture is drawn once, from a seeded stream, and reused.
import { makeCanvas } from './canvas'
import { stream, noise2, clamp, lerp, rad, TAU } from '../core/geometry'
import type { Ctx, DrawView, Path, Rgb } from './types'
import type { Stream } from '../core/geometry'
import type { Box, Point } from '../core/types'

// ---- the sun: low, from the upper left. Shadows fall to the lower right, `len` feet of shadow per foot of height.
export const SUN = { dx: Math.cos(rad(37)), dy: Math.sin(rad(37)), len: 0.95 }
export const LIGHT = { x: -SUN.dx, y: -SUN.dy }   // the direction towards the sun

// ---- colour: [r,g,b] arrays, strings only at the last moment
export const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
export const mix = (a: Rgb, b: Rgb, t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const mul = (c: Rgb, f: number) => [clamp(c[0] * f, 0, 255), clamp(c[1] * f, 0, 255), clamp(c[2] * f, 0, 255)]
export const rgb = (c: Rgb, a = 1) => a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${+a.toFixed(3)})`
const WARM = [255, 233, 178], COOL = [86, 90, 142]
/** The colour in sunlight (t 0..1 = how much) and in shade. */
export const sunlit = (c: Rgb, t = .35) => mix(mul(c, 1.06), WARM, t * .5)
export const shaded = (c: Rgb, t = .35) => mix(mul(c, .72), COOL, t)

export const PAL = {
  grass: hex('#8e9a5c'), grassLit: hex('#a8ad68'), grassDeep: hex('#6f8350'), dry: hex('#b2a468'), soil: hex('#8c6e4a'),
  roadEarth: hex('#c8b184'), roadCobble: hex('#b3a98d'), roadEdge: hex('#8f7d57'),
  ink: hex('#2b1d12'), cream: hex('#f6ecd2'),
}

// ---- small helpers
export function polyPath(c: Ctx, pts: Path, close = true) { c.beginPath(); for (let i = 0; i < pts.length; i++) i ? c.lineTo(pts[i][0], pts[i][1]) : c.moveTo(pts[i][0], pts[i][1]); if (close) c.closePath() }
export function frame(c: Ctx, x: number, y: number, angleDeg: number, fn: () => void) { c.save(); c.translate(x, y); c.rotate(rad(angleDeg)); fn(); c.restore() }
export function disc(c: Ctx, x: number, y: number, r: number) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }
export function lineOf(c: Ctx, line: Path) { c.beginPath(); for (let i = 0; i < line.length; i++) i ? c.lineTo(line[i][0], line[i][1]) : c.moveTo(line[i][0], line[i][1]) }
export function boxOverlaps(box: Box, r: Box) { return box[2] >= r[0] && box[0] <= r[2] && box[3] >= r[1] && box[1] <= r[3] }
export const bounds = (pts: Path) => { let a = 1e9, b = 1e9, x = -1e9, y = -1e9; for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > x) x = p[0]; if (p[1] < b) b = p[1]; if (p[1] > y) y = p[1] } return [a, b, x, y] }
/** A jittered closed outline of a rough circle or ellipse, for rocks and puddles. */
export function blob(r: Stream, n: number, cx: number, cy: number, rx: number, ry: number, wobble = .18) { const out = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, k = 1 + (r() - .5) * 2 * wobble; out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]) } return out }

// ---- baked textures: made once, from fixed seeds, reused by every view
const made = new Map<string, OffscreenCanvas>()
export { makeCanvas } from './canvas'
function bake(key: string, w: number, h: number, draw: (g: Ctx, w: number, h: number) => void) { if (!made.has(key)) { const cv = makeCanvas(w, h), g = cv.getContext('2d')!; draw(g, w, h); made.set(key, cv) } return made.get(key)! }
const wrap = (g: Ctx, w: number, h: number, x: number, y: number, fn: (x: number, y: number) => void) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) if (x + ox > -40 && x + ox < w + 40 && y + oy > -40 && y + oy < h + 40) fn(x + ox, y + oy) }

/** Cobbles that tile, for close views: `ppf` pixels per foot, the tile is 24 feet square. Stones differ in size and direction, rows wander,
 *  and the joints are only a little darker than the stones, so the paving reads as one worn surface and not as a hexagon tile. */
export function cobbleTile(tone: Rgb, key: string) {
  const ppf = 8, S = 24 * ppf
  return bake('cobble:' + key, S, S, (g) => {
    const r = stream('painted:cobble:' + key)
    g.fillStyle = rgb(mul(tone, .8)); g.fillRect(0, 0, S, S)
    // rows of unequal height, each cut into stones of unequal width; both are scaled so that the tile wraps exactly
    const heights = []; let sum = 0; while (sum < S) { const h = (1.0 + r() * .75) * ppf; heights.push(h); sum += h }
    const hk = S / sum, quar = noise2('painted:cobble-dir:' + key, 9)
    let y = 0
    for (const h0 of heights) {
      const h = h0 * hk, widths = []; let ws = 0; while (ws < S) { const w = (1.0 + r() * 1.1) * ppf; widths.push(w); ws += w }
      const wk = S / ws; let x = 0
      for (const w0 of widths) {
        const w = w0 * wk, cx = x + w / 2 + (r() - .5) * 2, cy = y + h / 2 + (r() - .5) * 2, k = .86 + r() * .12
        const turn = (quar(cx / ppf, cy / ppf) - .5) * 1.5 + (r() - .5) * .4          // neighbouring stones lean the same way
        const col = mul(mix(tone, [172, 164, 148], r() * .3), .94 + r() * .15)
        wrap(g, S, S, cx, cy, (xx, yy) => {
          g.save(); g.translate(xx, yy); g.rotate(turn)
          g.fillStyle = rgb(col); g.beginPath(); g.ellipse(0, 0, w * .5 * k, h * .5 * k * .96, 0, 0, TAU); g.fill()
          g.fillStyle = 'rgba(255,244,214,.12)'; g.beginPath(); g.ellipse(-w * .1, -h * .12, w * .27 * k, h * .17 * k, -.4, 0, TAU); g.fill()
          g.fillStyle = 'rgba(40,30,40,.08)'; g.beginPath(); g.ellipse(w * .12, h * .16, w * .3 * k, h * .16 * k, -.3, 0, TAU); g.fill()
          g.restore()
        })
        x += w
      }
      y += h
    }
    // broad worn patches over the stones: lighter where feet go, darker in the hollows
    for (let i = 0; i < 70; i++) {
      const x = r() * S, yy = r() * S, R = (3 + r() * 7) * ppf, light = r() < .55, a = .05 + r() * .07
      wrap(g, S, S, x, yy, (xx, y2) => { const gr = g.createRadialGradient(xx, y2, 0, xx, y2, R); gr.addColorStop(0, light ? `rgba(255,246,222,${a})` : `rgba(110,92,72,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(xx - R, y2 - R, R * 2, R * 2) })
    }
  })
}
/** Paving for wide views: broad worn patches and a few clusters of stones, no single stone. 96 feet square at 2 pixels per foot. */
export function cobbleSoftTile(tone: Rgb, key: string) {
  const ppf = 2, S = 96 * ppf
  return bake('cobble-soft:' + key, S, S, (g) => {
    const r = stream('painted:cobble-soft:' + key)
    g.fillStyle = rgb(mul(tone, .97)); g.fillRect(0, 0, S, S)
    for (let i = 0; i < 110; i++) {
      const x = r() * S, y = r() * S, R = (4 + r() * 14) * ppf, light = r() < .55, a = .08 + r() * .12
      wrap(g, S, S, x, y, (xx, yy) => { const gr = g.createRadialGradient(xx, yy, 0, xx, yy, R); gr.addColorStop(0, light ? `rgba(252,244,218,${a})` : `rgba(128,106,78,${a * .8})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(xx - R, yy - R, R * 2, R * 2) })
    }
    for (let k = 0; k < 80; k++) {   // a cluster: a handful of stones with a soft shadow each, laid close together
      const cx = r() * S, cy = r() * S, n = 4 + (r() * 7 | 0), R = (1.2 + r() * 2.4) * ppf, ang = r() * 3
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * .8, w = (.9 + r() * .8) * ppf, col = mul(mix(tone, [176, 168, 150], r() * .3), .94 + r() * .14)
        wrap(g, S, S, x, y, (xx, yy) => { g.fillStyle = 'rgba(70,58,56,.18)'; g.beginPath(); g.ellipse(xx + .5, yy + .6, w * .52, w * .4, ang, 0, TAU); g.fill(); g.fillStyle = rgb(col, .78); g.beginPath(); g.ellipse(xx, yy, w * .5, w * .38, ang, 0, TAU); g.fill() })
      }
    }
  })
}
/** The same stones at half the detail, for views in between: the close tile made small once, and carefully, instead of badly on every use. */
export function cobbleMidTile(tone: Rgb, key: string) { const S = 96; return bake('cobble-mid:' + key, S, S, (g) => { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cobbleTile(tone, key), 0, 0, S, S) }) }
/** The paving of a view: single stones when they are big enough to read, broad worn patches when they are not. */
export function pavingPattern(c: Ctx, view: DrawView, tone: Rgb, key: string) {
  return view.scale >= 2.6 ? worldPattern(c, cobbleTile(tone, key), 8) : view.scale >= 1.15 ? worldPattern(c, cobbleMidTile(tone, key), 4) : worldPattern(c, cobbleSoftTile(tone, key), 2)
}
/** Grit and speckle on transparent, 24 feet square, for packed earth. */
export function gritTile(key: string, light: Rgb, dark: Rgb, n = 2600) {
  const ppf = 8, S = 24 * ppf
  return bake('grit:' + key, S, S, (g) => {
    const r = stream('painted:grit:' + key)
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, big = r() < .12, d = big ? 1.5 + r() * 2.2 : .7 + r() * 1.3
      g.fillStyle = r() < .5 ? rgb(light, .35 + r() * .35) : rgb(dark, .22 + r() * .3)
      wrap(g, S, S, x, y, (xx, yy) => { g.beginPath(); g.ellipse(xx, yy, d, d * .75, r() * 3, 0, TAU); g.fill() })
    }
  })
}
/** Grass blades, a few clumps of darker tufts and a few flowers on transparent, 32 feet square so that it does not repeat in a close view. */
export function grassTile(key: string, greens: Rgb[], flowers: Rgb[], low = false) {
  const ppf = low ? 3 : 8, S = (low ? 64 : 32) * ppf, K = low ? .6 : 1   // `low`: a view where a blade is under a pixel, so a coarser and sparser tile does
  return bake('grass:' + key + low, S, S, (g) => {
    const r = stream('painted:grass:' + key)
    g.lineCap = 'round'
    for (let i = 0; i < 6400 * K; i++) {
      const x = r() * S, y = r() * S, a = -1.57 + (r() - .5) * 1.1, l = (3 + r() * 6) * ppf / 8
      g.strokeStyle = rgb(r.pick(greens), .26 + r() * .36); g.lineWidth = (.9 + r() * .8) * Math.max(.8, ppf / 8 * 1.6)
      wrap(g, S, S, x, y, (xx, yy) => { g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + Math.cos(a) * l, yy + Math.sin(a) * l); g.stroke() })
    }
    for (let k = 0; k < (low ? 0 : 14); k++) {   // clumps: a few short blades from a few points, uneven in number and place
      const cx = r() * S, cy = r() * S, n = 2 + (r() * 4 | 0), dark = r() < .6
      for (let i = 0; i < n; i++) {
        const x = cx + (r() - .5) * 26, y = cy + (r() - .5) * 20
        wrap(g, S, S, x, y, (xx, yy) => { g.strokeStyle = dark ? 'rgba(62,92,44,.42)' : 'rgba(196,196,110,.4)'; g.lineWidth = 1.3; g.beginPath(); for (let j = 0; j < 5; j++) { const a = -1.57 + (j - 2) * .34 + (r() - .5) * .2; g.moveTo(xx, yy); g.lineTo(xx + Math.cos(a) * (3 + r() * 4), yy + Math.sin(a) * (3 + r() * 4)) } g.stroke() })
      }
    }
    for (let i = 0; i < (flowers ? 40 * K : 0); i++) {
      const x = r() * S, y = r() * S; g.fillStyle = rgb(r.pick(flowers), .8)
      wrap(g, S, S, x, y, (xx, yy) => { g.beginPath(); g.arc(xx, yy, 1.2, 0, TAU); g.fill() })
    }
  })
}
/** Paper grain, in screen pixels, 128 square. Used at the very end. */
export function grainTile() {
  return bake('grain', 128, 128, (g) => {
    const r = stream('painted:grain'), img = g.createImageData(128, 128)
    for (let i = 0; i < 128 * 128; i++) { const v = r() < .5 ? 0 : 255, a = r() * 26 | 0; img.data[i * 4] = v; img.data[i * 4 + 1] = v - 6; img.data[i * 4 + 2] = v - 18; img.data[i * 4 + 3] = a }
    g.putImageData(img, 0, 0)
  })
}
/** Turns a baked tile into a pattern whose pixels are `1/ppf` feet, so it can be filled in world units. */
export function worldPattern(c: Ctx, tile: OffscreenCanvas, ppf = 8) { const p = c.createPattern(tile, 'repeat')!; p.setTransform(new DOMMatrix().scale(1 / ppf)); return p }
