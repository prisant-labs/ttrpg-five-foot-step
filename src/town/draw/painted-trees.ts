// Painted from the air: tree crowns. A crown looks the same wherever it stands, because the sun is fixed, so each kind and shade is painted once and stamped.
import { stream, hash, clamp, lerp, smoothstep, TAU } from '../core/geometry'
import { LIGHT, hex, mix, mul, rgb, disc, makeCanvas } from './painted-kit'
import type { Stream } from '../core/geometry'
import type { Tree } from '../core/scene'
import type { Box, Point } from '../core/types'
import type { Crown, Ctx, DrawView, Rgb } from './types'

const GREENS = [hex('#5f9a50'), hex('#6fa352'), hex('#4f8a50'), hex('#7ba654')]
const COOL = [60, 70, 120]
/** How a crown is drawn: alone, or in a wood. A pine or a fir that stands alone has a mode of its own. */
type Mode = 'solo' | 'lone' | 'wood-in' | 'wood-lit'
/** Height of a tree's crown centre above the ground, in feet: used for the shadow as well. */
export const crownHeight = (tr: Crown) => tr.kind === 'conifer' ? tr.r * 2.3 + 4 : tr.kind === 'willow' ? tr.r * .9 + 5 : tr.r * 1.15 + 5

/** The evergreens. Each look is one tree of its own: what it is, its colour, how many tiers of boughs it has and how full it is.
 *  A fir is broad and deep green, a spruce narrow and blue, a pine loose and olive, with its needles in tufts. A pine is kept darker than
 *  the grass on its sunny side too, or it would sink into the meadow it stands on. */
interface Evergreen { is: 'fir' | 'spruce' | 'pine'; col: Rgb; tiers: number; boughs: number }
const EVERGREENS: Evergreen[] = [
  { is: 'fir', col: hex('#3f7a4c'), tiers: 4, boughs: 14 }, { is: 'spruce', col: hex('#437a67'), tiers: 4, boughs: 13 }, { is: 'fir', col: hex('#4c834a'), tiers: 4, boughs: 12 },
  { is: 'pine', col: hex('#4b6c42'), tiers: 3, boughs: 10 }, { is: 'fir', col: hex('#376f4d'), tiers: 4, boughs: 15 }, { is: 'spruce', col: hex('#4a7d71'), tiers: 4, boughs: 13 },
  { is: 'fir', col: hex('#3d7557'), tiers: 4, boughs: 13 }, { is: 'pine', col: hex('#446846'), tiers: 3, boughs: 11 }, { is: 'fir', col: hex('#437c44'), tiers: 4, boughs: 13 },
]
/** The outline of one bough, seen from above: narrow at the trunk, widest past the middle, with a blunt drooping tip and `teeth` sprays of needles on each side. */
function bough(c: Ctx, a: number, to: number, w: number, teeth: number, bend: number) {
  const ca = Math.cos(a), sa = Math.sin(a), at = (d: number, o: number): Point => { const k = o + bend * d * d; return [ca * d * to - sa * k, sa * d * to + ca * k] }
  c.moveTo(0, 0)
  for (const side of [1, -1]) {
    const pts = []
    for (let i = 0; i <= teeth; i++) { const t = i / teeth, d = lerp(.16, .84, t), wide = w * Math.sin(Math.PI * (.2 + .66 * t)); pts.push([d + .06, side * wide]); if (i < teeth) pts.push([d + .07, side * wide * .58]) }
    if (side < 0) pts.reverse()
    for (const [d, o] of pts) c.lineTo(...at(d, o))
    if (side > 0) c.lineTo(...at(1, 0))
  }
  c.closePath()
}
/** A fir, spruce or pine from above: tiers of boughs around the trunk, each tier shorter and higher than the one below it. A bough takes its light from the
 *  way it points, so the tree has a sunny side and a shaded one, and each tier leaves a little shade on the tier under it. */
function drawEvergreen(c: Ctx, look: number, q: Stream, R: number, s: number) {
  const E = EVERGREENS[look], big = s > 3.2, pine = E.is === 'pine'
  const deep = mix(mul(E.col, .5), COOL, .22), shade = mix(mul(E.col, .7), COOL, .16), lit = pine ? mix(mul(E.col, 1.24), [226, 226, 140], .14) : mix(mul(E.col, 1.24), [244, 232, 142], .24)
  const tone = (a: number, up: number) => mix(shade, lit, clamp(.4 + (Math.cos(a) * LIGHT.x + Math.sin(a) * LIGHT.y) * .5 + up, 0, 1))
  const tiers = E.tiers, spin = q() * TAU
  c.lineJoin = c.lineCap = 'round'
  c.fillStyle = rgb(deep); disc(c, 0, 0, R * .79)   // the dark heart of the tree, which shows between the boughs
  for (let k = 0; k < tiers; k++) {
    const up = k / (tiers - 1), top = R * lerp(1.02, pine ? .46 : .3, up), n = Math.max(5, Math.round(E.boughs * lerp(1, .62, up))), list = []
    for (let i = 0; i < n; i++) list.push([spin + k * 2.4 + (i + (q() - .5) * .5) / n * TAU, top * (.83 + q() * .18), (q() - .5) * R * .12])
    const wide = (pine ? 2.6 : 2.3) * top / n, teeth = big ? 3 : 2
    c.save(); c.translate(LIGHT.x * R * .07 * up, LIGHT.y * R * .07 * up)
    if (k) { c.save(); c.translate(-LIGHT.x * R * .085, -LIGHT.y * R * .085); c.fillStyle = rgb(deep, .74); c.beginPath(); for (const [a, l, b] of list) bough(c, a, l, wide, teeth, b); c.fill(); c.restore() }
    for (const [a, l, b] of list) { c.fillStyle = rgb(mul(tone(a, up * .16 - .1), .94 + q() * .12)); c.beginPath(); bough(c, a, l, wide, teeth, b); c.fill() }
    for (const which of [0, 1, 2]) {   // along each bough: a dark line on the side away from the sun, and its own lit back
      c.beginPath()
      for (const [a, l, b] of list) {
        const ca = Math.cos(a), sa = Math.sin(a), side = -sa * LIGHT.x + ca * LIGHT.y > 0 ? 1 : -1, e = ca * LIGHT.x + sa * LIGHT.y
        const line = (d0: number, d1: number, o: number) => { const m = (d0 + d1) / 2, z = o * .5 + b * .8; c.moveTo(ca * l * d0 - sa * o * .4, sa * l * d0 + ca * o * .4); c.quadraticCurveTo(ca * l * m - sa * o, sa * l * m + ca * o, ca * l * d1 - sa * z, sa * l * d1 + ca * z) }
        if (which === 0) line(.3, .9, -side * wide * .62); else if (which === (e > -.2 ? 1 : 2)) line(.3, .86, side * wide * .3)
      }
      c.lineWidth = R * (which ? .05 : .035); c.strokeStyle = which ? rgb(mix(lit, [250, 244, 176], .3), which > 1 ? .14 : .34) : rgb(deep, .5); c.stroke()
    }
    c.restore()
  }
  // the leader: a small bright tuft at the very top
  const tx = LIGHT.x * R * .08, ty = LIGHT.y * R * .08
  c.fillStyle = rgb(deep, .5); disc(c, tx - LIGHT.x * R * .05, ty - LIGHT.y * R * .05, R * .1)
  c.fillStyle = rgb(mix(lit, [250, 244, 176], .2)); disc(c, tx, ty, R * .07)
  // one soft light over the whole tree, which binds the boughs into a cone
  c.save(); c.globalCompositeOperation = 'source-atop'
  const g = c.createLinearGradient(LIGHT.x * R, LIGHT.y * R, -LIGHT.x * R, -LIGHT.y * R); g.addColorStop(0, 'rgba(255,240,160,.2)'); g.addColorStop(.45, 'rgba(255,240,160,0)'); g.addColorStop(.55, 'rgba(24,34,72,0)'); g.addColorStop(1, 'rgba(24,34,72,.34)')
  c.fillStyle = g; c.fillRect(-R * 1.2, -R * 1.2, R * 2.4, R * 2.4); c.restore()
}
/** An evergreen is painted once for a range of zooms and then made smaller, carefully, for each zoom in it. Far away that also looks better than a tree drawn with
 *  fewer and thicker boughs, which would look like a star. Inside a wood the same tree stands in a deep green shade. A tree that stands alone on the grass is only
 *  a few pixels wide from far away, so there it gets a thin dark rim, heavier on the side away from the sun, which fades as the boughs come into sight. */
function evergreenSprite(g: Ctx, look: number, ppf: number, mode: Mode, S: number) {
  let fine = FINE; while (fine < ppf) fine *= 2
  if (fine === ppf && mode !== 'wood-in') { g.setTransform(ppf, 0, 0, ppf, S / 2, S / 2); drawEvergreen(g, look, stream('crown:evergreen:' + look), REF, ppf); return }
  const from = crownSprite('conifer', look, 0, fine, 'solo'), k = from.width / fine * ppf
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
  const rim = mode === 'lone' ? 1 - smoothstep(1, 1.9, ppf) : 0
  if (rim) {
    const w = k * 1.03, o = (S - w) / 2, d = REF * ppf * .05; g.drawImage(from, o - LIGHT.x * d, o - LIGHT.y * d, w, w); g.drawImage(from, o, o, w, w)
    g.globalCompositeOperation = 'source-in'; g.fillStyle = rgb(mix(mul(EVERGREENS[look].col, .34), COOL, .12), rim); g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-over'
  }
  const kk = k * (1 - .07 * rim); g.drawImage(from, (S - kk) / 2, (S - kk) / 2, kk, kk)
  if (mode === 'wood-in') { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(14,42,28,.24)'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-over' }
}
/** Which evergreen a tree is, and how much of its place it fills. Both come from its id, so a tree stays itself while it is moved. */
function evergreenOf(t: { id?: string }) { const h = hash(t.id ?? ''), is = (h >>> 7) % EVERGREENS.length; return [is, 1.11 + ((h >>> 13) % 100) / 100 * .11] }

/** One crown drawn at the origin with radius R (feet). `q` is a seeded stream, so each variant of a kind looks a little different.
 *  `mode`: 'solo' for a tree that stands alone, 'wood-in' inside a wood (dark, little contrast: the wood reads as one mass), 'wood-lit' on its sunny edge. */
function drawCrown(c: Ctx, kind: Tree['kind'], v: number, q: Stream, R: number, s: number, mode = 'solo') {
  const inner = mode === 'wood-in', calm = mode !== 'solo'
  if (kind === 'willow') {
    const g = [134, 158, 84]
    c.fillStyle = rgb(mix(mul(g, .66), COOL, .14)); disc(c, 0, 0, R)
    c.fillStyle = rgb(mul(g, .92)); disc(c, LIGHT.x * R * .12, LIGHT.y * R * .12, R * .84)
    c.fillStyle = rgb(mix(mul(g, 1.12), [236, 230, 150], .2)); disc(c, LIGHT.x * R * .3, LIGHT.y * R * .3, R * .5)
    c.strokeStyle = 'rgba(96,128,60,.5)'; c.lineWidth = Math.max(.25, .9 / s); c.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; c.moveTo(Math.cos(a) * R * .55, Math.sin(a) * R * .55); c.lineTo(Math.cos(a) * R * 1.05, Math.sin(a) * R * 1.05) } c.stroke()
  } else if (kind === 'shrub') {
    const g = [96, 130, 70], rot = q() * TAU
    c.fillStyle = rgb(mix(mul(g, .6), COOL, .15)); disc(c, 0, 0, R)
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + rot, dx = Math.cos(a), dy = Math.sin(a), lit = clamp(dx * LIGHT.x + dy * LIGHT.y, -1, 1); c.fillStyle = rgb(mix(mul(g, .8), mix(mul(g, 1.2), [226, 226, 130], .2), (lit + 1) / 2)); disc(c, dx * R * .42, dy * R * .42, R * .58) }
    c.fillStyle = 'rgba(244,240,160,.35)'; disc(c, LIGHT.x * R * .28, LIGHT.y * R * .28, R * .25)
  } else {
    const g = kind === 'fruit' ? mix(GREENS[v & 3], [150, 180, 90], .25) : GREENS[v & 3], rot = q() * TAU, shade = inner ? .74 : 1
    c.fillStyle = rgb(mix(mul(g, .56 * shade), COOL, .2)); disc(c, 0, 0, R)
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + rot, dx = Math.cos(a), dy = Math.sin(a), lit = clamp(dx * LIGHT.x + dy * LIGHT.y, -1, 1)
      c.fillStyle = rgb(mix(mix(mul(g, .66 * shade), COOL, .1), mix(mul(g, (calm ? 1 : 1.12) * shade), [226, 226, 130], .2), (lit + 1) / 2)); disc(c, dx * R * .52, dy * R * .52, R * .55)
    }
    if (!inner) { c.fillStyle = rgb(mix(mul(g, calm ? 1.12 : 1.22), [236, 232, 150], .22)); disc(c, LIGHT.x * R * .3, LIGHT.y * R * .3, R * .38) }
    if (!calm) { c.fillStyle = 'rgba(255,248,200,.3)'; disc(c, LIGHT.x * R * .38, LIGHT.y * R * .38, R * .14) }
    for (let i = 0; i < (inner ? 8 : 14); i++) { const a = q() * TAU, d = Math.sqrt(q()) * R * .88, lx = Math.cos(a) * d, ly = Math.sin(a) * d, lit = lx * LIGHT.x + ly * LIGHT.y > 0; c.fillStyle = lit && !inner ? 'rgba(232,236,150,.22)' : 'rgba(30,50,60,.2)'; disc(c, lx, ly, R * (.05 + q() * .07)) }
    if (kind === 'fruit') for (let i = 0; i < 6; i++) { c.fillStyle = q() < .6 ? 'rgba(220,80,70,.9)' : 'rgba(250,236,230,.9)'; disc(c, (q() - .5) * R * 1.3, (q() - .5) * R * 1.3, R * .09) }
  }
}
// A crown looks the same wherever it stands (the sun is fixed), so each kind and shade is painted once into a small picture, a few
// variants of it, and then stamped for every tree. A thousand trees cost a thousand stamps, not twenty thousand fills.
const sprites = new Map<string, OffscreenCanvas>(), REF = 12, VARIANTS = 3, FINE = 3.5, MOST = 1.2e7
let area = 0   // pixels in the sprites kept; every zoom needs its own, so without a limit they would pile up
function crownSprite(kind: Tree['kind'], v: number, variant: number, ppf: number, mode: Mode) {
  const key = kind + ':' + v + ':' + variant + ':' + ppf + ':' + mode
  if (!sprites.has(key)) {
    const S = Math.ceil(REF * 2.3 * ppf); if (area + S * S > MOST) { sprites.clear(); area = 0 } area += S * S; const cv = makeCanvas(S, S), g = cv.getContext('2d')!
    if (kind === 'conifer') { evergreenSprite(g, v, ppf, mode, S); sprites.set(key, cv); return cv }
    g.setTransform(ppf, 0, 0, ppf, S / 2, S / 2); drawCrown(g, kind, v, stream('crown:' + kind + ':' + v + ':' + variant), REF, ppf, mode); sprites.set(key, cv)
  }
  return sprites.get(key)!
}

/** Stamps the trees that reach into a box of feet, in the order they are given. */
export function paintTrees(c: Ctx, trees: Crown[], view: DrawView, rect: Box) {
  const S = view.scale * view.dpr, ppf = Math.max(1, Math.round(S * 1.2 * 4) / 4)
  c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'
  for (const t of trees) {
    const far = t.r * 1.15 * 1.22 + 2; if (t.x < rect[0] - far || t.x > rect[2] + far || t.y < rect[1] - far || t.y > rect[3] + far) continue
    const mode = t.wood ? (t.lit ? 'wood-lit' : 'wood-in') : 'solo'
    if (t.kind === 'conifer') { const [is, full] = evergreenOf(t), half = t.r * 1.15 * full; c.drawImage(crownSprite('conifer', is, 0, ppf, mode === 'wood-in' ? mode : t.wood ? 'solo' : 'lone'), t.x - half, t.y - half, half * 2, half * 2); continue }
    const half = t.r * 1.15; c.drawImage(crownSprite(t.kind, t.v & 3, (t.v >> 2) % VARIANTS, ppf, mode), t.x - half, t.y - half, half * 2, half * 2)
  }
  c.restore()
}
