// Painted from the air: cast shadows. Every standing thing adds the shadow of its solid (the convex hull of its corners moved along the light by their heights)
// to two layers, a long one and a half-length one, which together fade towards the tip. The layers are blurred and multiplied onto the picture in a cool violet.
import { hull, corners, toWorld, clamp, TAU, boxesTouch, growBox } from '../core/geometry'
import { SUN } from './painted-kit'
import { makeCanvas, free } from './canvas'
import { crownHeight } from './painted-trees'
import { makePen } from './pen'
import { DRAW } from './objects'
import type { BuiltBuilding, ObjectModel, Tree } from '../core/scene'
import type { Box, Point, Steps } from '../core/types'
import type { Ctx, DrawView, Layer, Path, Standing, StylePen } from './types'

const HALF = .5, SHADE = 'rgb(120,118,140)', MUL = [.36, .38], TINT = [.05, .06]
export const REACH = 64      // no shadow is longer than this many feet

/** One of the two layers that shadows are cast onto. */
interface ShadowLayer { cv: OffscreenCanvas; g: OffscreenCanvasRenderingContext2D }
/** The full shadow (a) and the half one inside it (b), with the box of feet that they cover. */
export interface ShadowLayers { a: ShadowLayer; b: ShadowLayer; pad: number; blur: number; rect: Box }

/** Two empty layers at half size, a little larger than the picture, so that the blur has something to work with past the edge. */
export function makeLayer(view: DrawView, soft: number | null = null): ShadowLayers {
  const S = view.scale * view.dpr, blur = soft ?? clamp(view.scale * .75, .7, 5.5) * HALF * view.dpr, pad = Math.ceil(blur * 3 + 2), W = Math.round(view.width * view.dpr), H = Math.round(view.height * view.dpr)
  const w = Math.ceil(W * HALF) + pad * 2, h = Math.ceil(H * HALF) + pad * 2, sc = S * HALF
  const mk = () => { const cv = makeCanvas(w, h), g = cv.getContext('2d')!; g.setTransform(sc, 0, 0, sc, pad - view.originX * sc, pad - view.originY * sc); g.fillStyle = g.strokeStyle = SHADE; g.lineCap = g.lineJoin = 'round'; return { cv, g } }
  const m = pad / sc; return { a: mk(), b: mk(), pad, blur, rect: [view.originX - m, view.originY - m, view.originX + view.width / view.scale + m, view.originY + view.height / view.scale + m] }
}
/** The shadow of a solid given as points [x, y, z]. */
export function solid(sh: ShadowLayers, pts: Path) {
  for (const [L, k] of [[sh.a, 1], [sh.b, .5]] as [ShadowLayer, number][]) { const h = hull(pts.map(([x, y, z]): Point => [x + SUN.dx * SUN.len * z * k, y + SUN.dy * SUN.len * z * k])), g = L.g; if (h.length < 2) continue; g.beginPath(); h.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill() }
}
const lift = (ring: Path, z: number) => ring.map(([x, y]) => [x, y, z])
export function solidOf(b: BuiltBuilding): Path {
  const e = b.height.eaves
  if (b.roof === 'none') return [...lift(b.corners, 0), ...lift(b.corners, e)]
  return [...lift(b.corners, 0), ...lift(b.corners, e), ...lift(b.ridge, b.height.ridge)]
}
export function castBuilding(sh: ShadowLayers, b: BuiltBuilding) {
  if (b.use === 'ruin') { b.corners.forEach((p, i) => { const q = b.corners[(i + 1) % 4], h = [6, 3, 2, 5][i]; solid(sh, [[...p, 0], [...q, 0], [...p, h], [...q, h * .6]]) }); return }
  solid(sh, solidOf(b))
  if (b.chimney) { const [x, y] = toWorld(b, ...b.chimney), z = b.height.ridge, c4 = corners({ x, y, length: 2.4, depth: 2.4, angle: b.angle }); solid(sh, [...lift(c4, z - 1), ...lift(c4, z + 4)]) }
  if (b.temple) { const s = b.depth * .3, [x, y] = toWorld(b, -b.length / 2 + s, 0), c4 = corners({ x, y, length: s * 1.7, depth: s * 1.7, angle: b.angle }); solid(sh, [...lift(c4, 0), ...lift(c4, b.height.ridge + 5), [x, y, b.height.ridge + 17]]) }
}
function castTree(sh: ShadowLayers, t: Tree) {
  const H = crownHeight(t)
  for (const [L, k] of [[sh.a, 1], [sh.b, .5]] as [ShadowLayer, number][]) {
    const g = L.g, ox = SUN.dx * SUN.len * H * k, oy = SUN.dy * SUN.len * H * k
    if (t.kind === 'conifer') { const nx = -SUN.dy * t.r * .72, ny = SUN.dx * t.r * .72; g.beginPath(); g.moveTo(t.x + nx, t.y + ny); g.lineTo(t.x + ox * 1.35, t.y + oy * 1.35); g.lineTo(t.x - nx, t.y - ny); g.closePath(); g.fill(); g.beginPath(); g.arc(t.x, t.y, t.r * .72, 0, TAU); g.fill() } else { g.beginPath(); g.arc(t.x + ox, t.y + oy, t.r * .98, 0, TAU); g.fill(); g.lineWidth = Math.max(1, t.r * .55); g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x + ox, t.y + oy); g.stroke() }
  }
}
/** The object pen that casts shadows. */
const castPen = (sh: ShadowLayers): StylePen => ({
  prism: (base, z0, z1, col, { top }) => solid(sh, [...lift(base, z0), ...lift(top ?? base, z1)]),
  pole(p, q, w) { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), h = w / 2, n = l > .3 ? [-dy / l * h, dx / l * h] : [-SUN.dy * h, SUN.dx * h]; solid(sh, [[p[0] + n[0], p[1] + n[1], p[2]], [p[0] - n[0], p[1] - n[1], p[2]], [q[0] + n[0], q[1] + n[1], q[2]], [q[0] - n[0], q[1] - n[1], q[2]]]) },
  piece: (pts, col, casts) => { if (casts !== 0 || pts.length > 2) solid(sh, pts) }, ball: (x, y, z, r) => solid(sh, Array.from({ length: 8 }, (_, i) => [x + Math.cos(i / 8 * TAU) * r, y + Math.sin(i / 8 * TAU) * r, z])),
  wheel([x, y], [ca, sa], R, w, col, up) { const z = up ? R : R, pts: number[][] = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, u = Math.cos(a) * R, h = z + Math.sin(a) * R; for (const s of [-1, 1]) pts.push([x + ca * u - sa * s * w / 2, y + sa * u + ca * s * w / 2, h]) } solid(sh, pts) },
  dot() {}, ground() {}, loop() {}, water() {}, foam() {}, glow() {},
})
const near = (sh: ShadowLayers, box: Box) => boxesTouch(growBox(box, REACH), sh.rect)
/** Casts every shadow onto the layers of `sh`, in small steps. Nothing is left waiting at a pause; inSteps() in renderer.ts says why. */
export function* castAll(sh: ShadowLayers, scene: Standing, view: DrawView): Steps<void> { const done = () => { for (const l of [sh.a, sh.b]) l.cv.getContext('2d')!.getImageData(0, 0, 1, 1) }; for (const _ of casting(sh, scene, view)) { done(); yield _ } done() }
function* casting(sh: ShadowLayers, scene: Standing, view: DrawView): Steps<void> {
  let n = 0
  for (const b of scene.buildings) { if (!near(sh, b.box)) continue; castBuilding(sh, b); if (++n % 20 === 0) yield }
  for (const t of scene.trees) if (t.x > sh.rect[0] - 40 && t.x < sh.rect[2] + 14 && t.y > sh.rect[1] - 40 && t.y < sh.rect[3] + 14) { castTree(sh, t); if (++n % 80 === 0) yield }
  for (const w of scene.walls) { if (!near(sh, w.box)) continue; for (const run of w.runs) for (let i = 1; i < run.length; i++) { const p = run[i - 1], q = run[i]; if (p[0] < sh.rect[0] - 30 || p[0] > sh.rect[2] + 10 || p[1] < sh.rect[1] - 30 || p[1] > sh.rect[3] + 10) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, h = w.width / 2 * .9, nx = -(q[1] - p[1]) / l * h, ny = (q[0] - p[0]) / l * h, z = w.kind === 'fence' ? 2.6 : w.height; solid(sh, [[p[0] + nx, p[1] + ny, 0], [p[0] - nx, p[1] - ny, 0], [q[0] + nx, q[1] + ny, 0], [q[0] - nx, q[1] - ny, 0], [p[0] + nx, p[1] + ny, z], [p[0] - nx, p[1] - ny, z], [q[0] + nx, q[1] + ny, z], [q[0] - nx, q[1] - ny, z]]) } }
  yield
  for (const x of scene.crossings) { if (x.kind === 'ford' || !near(sh, x.box)) continue; const z = x.kind === 'stone' ? 6 : 3.4; for (let i = 1; i < x.line.length; i++) { const p = x.line[i - 1], q = x.line[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, h = x.half[i], nx = -(q[1] - p[1]) / l * h, ny = (q[0] - p[0]) / l * h; solid(sh, [[p[0] + nx, p[1] + ny, 2], [p[0] - nx, p[1] - ny, 2], [q[0] + nx, q[1] + ny, 2], [q[0] - nx, q[1] - ny, 2], [p[0] + nx, p[1] + ny, z], [p[0] - nx, p[1] - ny, z], [q[0] + nx, q[1] + ny, z], [q[0] - nx, q[1] - ny, z]]) } }
  const pen = castPen(sh); for (const o of scene.objects) if (near(sh, o.box) && DRAW[o.kind]) { DRAW[o.kind](makePen(o, pen), o, o.row.length, o.row.depth); if (++n % 8 === 0) yield }
  void view
}
/** The blurred shadow as layers to draw in turn: first they darken, then they tint. `size` is how many pixels of the picture one of theirs covers. */
export function shadowLayers(sh: ShadowLayers): Layer[] {
  const soft = [sh.a, sh.b].map((L) => { const cv = makeCanvas(L.cv.width, L.cv.height), g = cv.getContext('2d')!; g.filter = `blur(${sh.blur.toFixed(2)}px)`; g.drawImage(L.cv, 0, 0); free(L.cv); return cv }), more = { pad: sh.pad, size: 1 / HALF }
  return [0, 1].map((i): Layer => ({ cv: soft[i], op: 'multiply', alpha: MUL[i], ...more })).concat([0, 1].map((i): Layer => ({ cv: soft[i], op: 'source-over', alpha: TINT[i], ...more })))
}
export function applyShadows(c: Ctx, view: DrawView, sh: ShadowLayers) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); const l = shadowLayers(sh); drawLayers(c, l, 0, 0); free(l[0].cv, l[1].cv); c.restore() }
/** One of the two layers as a picture of its own at full size: the shape of every shadow, for a style that fills it in its own way. The layers are used up. */
export function shadowMask(sh: ShadowLayers, view: DrawView, which: 'a' | 'b') { const w = Math.round(view.width * view.dpr), h = Math.round(view.height * view.dpr), cv = makeCanvas(w, h), g = cv.getContext('2d')!; let from = sh[which].cv
  // softened while it still has its margin: a blur on the picture itself would fade at its edge, and that shows as a line between two squares
  if (sh.blur) { from = makeCanvas(from.width, from.height); const q = from.getContext('2d')!; q.filter = `blur(${sh.blur.toFixed(2)}px)`; q.drawImage(sh[which].cv, 0, 0) }
  g.imageSmoothingEnabled = true; g.drawImage(from, -sh.pad / HALF, -sh.pad / HALF, sh.a.cv.width / HALF, sh.a.cv.height / HALF); free(sh.a.cv, sh.b.cv, from); return cv
}
/** Lays layers on a picture with their top-left corner at pixel (x, y). */
export function drawLayers(c: Ctx, list: Layer[], x: number, y: number) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'; for (const L of list) { c.globalCompositeOperation = L.op; c.globalAlpha = L.alpha; c.drawImage(L.cv, x - L.pad * L.size, y - L.pad * L.size, L.cv.width * L.size, L.cv.height * L.size) } c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1 }
/** The shadows that taller neighbours throw onto a roof, which is taken as a level plane half way up its slope. `over` is the list from the scene. */
export function shadowOnRoof(c: Ctx, b: BuiltBuilding, over: BuiltBuilding[] | null | undefined, view: DrawView) {
  if (!over || b.use === 'ruin') return
  const zB = (b.height.eaves + b.height.ridge) / 2, hits: Point[][][] = []
  for (const a of over) { const pts = solidOf(a), sets = [1, .5].map((k) => hull(pts.map(([x, y, z]): Point => z > zB ? [x + SUN.dx * SUN.len * (z - zB) * k, y + SUN.dy * SUN.len * (z - zB) * k] : [x, y]))); const xs = sets[0].map((p) => p[0]), ys = sets[0].map((p) => p[1]); if (boxesTouch([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], b.box)) hits.push(sets) }
  if (!hits.length) return
  c.save(); c.beginPath(); b.corners.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.clip()
  if (view.scale >= 2.2) c.filter = `blur(${clamp(view.scale * .45, .5, 2.4).toFixed(2)}px)`
  for (let layer = 0; layer < 2; layer++) for (const [op, al] of [['multiply', MUL[layer] * 1.25], ['source-over', TINT[layer]]] as [GlobalCompositeOperation, number][]) { c.globalCompositeOperation = op; c.globalAlpha = al; c.fillStyle = SHADE; for (const s of hits) { c.beginPath(); s[layer].forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill() } }
  c.restore()
}
