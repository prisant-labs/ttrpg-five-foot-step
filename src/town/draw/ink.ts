// Ink and wash: a surveyor's plan on old paper. Colour is rationed - rose for roofs, green for what grows, ochre for corn and straw, blue for water - and
// everything else is pen: a roof's material is told by how its courses are drawn, and shade is hatched, never tinted.
// Like painted.ts, paint() draws any part of the map in small steps, and what it draws at a place depends only on what stands near that place.
import { drain, stream, hull, lerp, clamp, rad, TAU, toWorld, toLocal, polyCentroid, boundsOf, growBox, cellHash } from '../core/geometry'
import { CROPS } from '../core/kinds'
import { PAPER, INK, PIG, rgb, washed, mixc, INKA, LIGHT, SHADOW, h2, nz, trace, poly, ribbon, grainTile, handSide } from './ink-pen'
import { makeCanvas, pour } from './canvas'
import { toWorldSpace, rectOf, inRectBox, ringsPath, ringsLine, linePath, addLine, cells, roadShape, along, band, sorted } from './lay'
import { makeLayer, castAll, shadowMask } from './painted-shadow'
import { groundOf, layGround } from './ground'
import { stamp, put, pixelPattern, overlay } from './stamp'
import { makePen } from './pen'
import { DRAW } from './objects'
import type { BuiltBuilding, FieldPart, FieldSpan, ObjectModel, Scene, Tree } from '../core/scene'
import { mitre } from '../core/straight'
import type { Crossing, RoadModel } from '../core/roads'
import type { Box, Crop, Point, Roof, Steps } from '../core/types'
import type { Crown, Ctx, DraftLook, DrawView, Layer, Lettering, LineRun, Path, Rgb, Standing, StylePen } from './types'
import type { PenWidth } from './ink-pen'
import type { ShadowLayers } from './painted-shadow'

const ROSE = [204, 82, 66], CLEAR = [244, 236, 211], STONE = [214, 205, 188], SEA = [118, 170, 200], WET = washed(PAPER, SEA, .62), SHALLOW = washed(PAPER, SEA, .4), PAVED = [232, 224, 200]
const P = (view: DrawView, n: number) => n / view.scale

// ---- hatching for every shadow at once: a tile of slanting strokes, a little uneven, that repeats every 128 pixels
let hatch: OffscreenCanvas | null = null
function hatchTile() {
  if (hatch) return hatch
  const N = 128, cv = makeCanvas(N, N), g = cv.getContext('2d')!, r = stream('ink:hatch'); g.lineCap = 'round'
  for (let k = 0; k < 34; k++) { const x = k * N / 34 + (r() - .5) * 1.4; let y = -20 + r() * 20; while (y < N + 20) { const l = 22 + r() * 40; g.strokeStyle = INKA(k % 2 ? .62 : .5); g.lineWidth = k % 2 ? 1.05 : .75; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { g.beginPath(); g.moveTo(x + ox - y * .5 + 0, y + oy); g.lineTo(x + ox - (y + l) * .5, y + l + oy); g.stroke() } y += l + 2 + r() * 5 } }
  return hatch = cv
}
function hatched(sh: ShadowLayers, view: DrawView) { const m = shadowMask(sh, view, 'b'), g = m.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = pixelPattern(g, hatchTile(), 128, view); g.fillRect(0, 0, m.width, m.height); return m }

// ---- the land
/** A crop with rows or plants. A square and a yard are not among them: they are drawn with the roads. */
type Growing = Exclude<Crop, 'square' | 'yard'>
const SPOT: Record<Growing, [colour: Rgb, much: number]> = { wheat: [PIG.ochre, .42], barley: [PIG.ochre, .32], flax: [mixc(PIG.green, PIG.blue, .35), .34], fallow: [[176, 142, 104], .36], pasture: [PIG.green, .22], meadow: [PIG.green, .26], beans: [PIG.green, .48], orchard: [PIG.green, .3], veg: [PIG.green, .46], herbs: [mixc(PIG.green, PIG.ochre, .35), .42] }
const span = (f: FieldPart): FieldSpan => f.span ??= (() => { const [cx, cy] = polyCentroid(f.area), R = Math.max(...f.area.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) + 4; return { x: cx, y: cy, R, angle: f.rows } })()
function* paintField(c: Ctx, f: FieldPart, view: DrawView, rect: Box): Steps<void> {
  const s = view.scale, [pig, a] = SPOT[f.crop as Growing], fr = span(f), r = fr.R, small = f.box[2] - f.box[0] < 90 && f.box[3] - f.box[1] < 90
  poly(c, f.area); c.fillStyle = rgb(washed(PAPER, pig, a)); c.globalAlpha = .9; c.fill(); c.globalAlpha = 1; c.save(); c.clip()
  c.lineWidth = P(view, 5); c.strokeStyle = rgb(pig, a * .4); c.stroke()
  const cs = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]].map((p) => toLocal(fr, ...p as Point)), v0 = Math.max(-r, Math.min(...cs.map((p) => p[1]))), v1 = Math.min(r, Math.max(...cs.map((p) => p[1]))), u0 = Math.max(-r, Math.min(...cs.map((p) => p[0]))), u1 = Math.min(r, Math.max(...cs.map((p) => p[0])))
  c.translate(fr.x, fr.y); c.rotate(rad(fr.angle)); c.lineCap = 'round'
  if (CROPS[f.crop].ground === 'grass') { const g = Math.max(7, 15 / s); c.beginPath(); for (let j = Math.floor(v0 / g); j <= v1 / g; j++) for (let i = Math.floor(u0 / g); i <= u1 / g; i++) { if (cellHash(i, j, 61) > .55) continue; const x = (i + cellHash(i, j, 62)) * g, y = (j + cellHash(i, j, 63)) * g, h = P(view, 3.4); for (const k of [-.5, 0, .5]) { c.moveTo(x + k * h, y); c.lineTo(x + k * h * 1.6, y - h) } } c.lineWidth = P(view, .7); c.strokeStyle = INKA(.4); c.stroke() } else {
    const bed = small || f.crop === 'veg' || f.crop === 'herbs', sp = Math.max(bed ? 2.6 : 4, 4.6 / s); c.beginPath(); for (let k = Math.floor(v0 / sp); k <= v1 / sp; k++) { const j = (h2(k, 2, 5) - .5) * sp * .25; c.moveTo(-r, k * sp + j); c.lineTo(r, k * sp - j) } c.lineWidth = P(view, f.crop === 'fallow' ? .9 : .65); c.strokeStyle = INKA(f.crop === 'fallow' ? .5 : .34); c.stroke()
    if (bed && s >= 1.8) { yield; const du = f.crop === 'veg' ? 2.2 : 1.8; c.beginPath(); for (let j = Math.floor(v0 / sp); j <= v1 / sp; j++) for (let i = Math.floor(u0 / du); i <= u1 / du; i++) { const x = (i + cellHash(i, j, 64) * .5) * du, y = (j + .5) * sp, q = P(view, 1.3 + cellHash(i, j, 65)); if (f.crop === 'veg') { c.moveTo(x + q, y); c.arc(x, y, q, 0, TAU) } else { c.moveTo(x, y); c.lineTo(x - q, y - q * 1.7); c.moveTo(x, y); c.lineTo(x + q, y - q * 1.6) } } c.lineWidth = P(view, .8); c.strokeStyle = INKA(.6); c.stroke() }
  }
  c.restore(); poly(c, f.area); c.lineJoin = 'round'; c.lineWidth = P(view, 1.1); c.strokeStyle = INKA(.7); c.stroke()
}
function paintTufts(c: Ctx, scene: Scene, view: DrawView, rect: Box) {   // the ground between things: short tufts, here and there
  const s = view.scale; if (s < .9) return
  c.beginPath(); cells(growBox(rect, 6), Math.max(13, 24 / s), 301, (x, y, h) => { if (h(0) > .5 || scene.roadDist(x, y) < 3 || scene.depth(x, y) > -5 || scene.builtAt(x, y, 3) || scene.paved(x, y)) return; const q = P(view, 3.2 + h(1) * 1.4); for (const k of [-.5, 0, .5]) { c.moveTo(x + k * q, y); c.lineTo(x + k * q * 1.7, y - q * (k ? .85 : 1.15)) } })
  c.lineWidth = P(view, .7); c.lineCap = 'round'; c.strokeStyle = INKA(.42); c.stroke()
}

/** The parts of the rings that show in a broken line: a piece of shore is drawn or left out by the 11-foot square of the map that its middle is in. */
function broken(c: Ctx, rings: Point[][], rect: Box, share: number, seed: number) {
  const box = growBox(rect, 6)
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], x = (ax + bx) / 2, y = (ay + by) / 2
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3] || cellHash(Math.floor(x / 11), Math.floor(y / 11), Math.round(seed * 10)) > share) continue
    c.moveTo(ax, ay); c.lineTo(bx, by)
  }
}

// ---- water: one wash with a pen line round it, and lines that follow the shore as an engraver draws them
function* paintWater(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const W = scene.water, s = view.scale; if (W.empty) return
  c.fillStyle = INKA(.5); cells(growBox(rect, 6), Math.max(2.6, 6 / s), 311, (x, y, h) => { const d = W.depth(x, y); if (d > -.8 || d < -9 || h(0) > .75 + d * .07 || scene.roadDist(x, y) < 1) return; const q = P(view, 1 + h(1) * .7); c.fillRect(x, y, q, q) }); yield
  ringsPath(c, W.rings, rect); c.fillStyle = rgb(SHALLOW); c.fill('evenodd'); ringsPath(c, W.ringsAt(4), rect); c.fillStyle = rgb(WET); c.fill('evenodd'); yield
  c.lineJoin = c.lineCap = 'round'
  for (const [d, a, share] of [[2.2, .75, null], [5.5, .5, .76], [10, .34, .52], [15.5, .24, .36]] as [number, number, number | null][]) { if (d > 5 && s < .6) continue; const L = W.ringsAt(d); c.strokeStyle = `rgba(52,92,118,${a})`; c.lineWidth = P(view, 1); if (share) { c.beginPath(); broken(c, L, rect, share, d); c.stroke() } else { ringsLine(c, L, rect); c.stroke() } yield }
  c.beginPath(); cells(growBox(rect, 12), 17, 321, (x, y, h) => { if (h(0) > .6 || W.depth(x, y) < 4) return; const f = W.flow(x, y), a = f ?? 0, l = 4 + h(1) * 8, dx = Math.cos(a) * l / 2, dy = Math.sin(a) * l / 2; if (W.depth(x + dx, y + dy) < 3 || W.depth(x - dx, y - dy) < 3) return; c.moveTo(x - dx, y - dy); c.quadraticCurveTo(x + dy * .12, y - dx * .12, x + dx, y + dy) }); c.strokeStyle = 'rgba(44,84,112,.5)'; c.lineWidth = P(view, .9); c.stroke(); yield
  ringsLine(c, W.rings, rect); c.strokeStyle = INK; c.lineWidth = P(view, 2.2); c.stroke(); yield
  c.save(); c.translate(SHADOW[0] * P(view, 1.1), SHADOW[1] * P(view, 1.1)); ringsPath(c, W.rings, rect); c.restore(); c.save(); c.clip('evenodd'); ringsLine(c, W.rings, rect); c.lineWidth = P(view, 1.6); c.stroke(); c.restore()
}

// ---- roads: one pen line round all of them together, so that nothing crosses a join; what is inside the line tells the kind
function scribble(c: Ctx, scene: Scene, view: DrawView, rect: Box, seed: number, where: (x: number, y: number) => boolean, dense = 1) { const s = view.scale; c.beginPath(); cells(growBox(rect, 6), Math.max(3.2, 8 / s) / dense, seed, (x, y, h) => { if (h(0) > .7 || !where(x, y)) return; const q = P(view, 2.4 + h(1) * 2), a = h(2) * TAU; c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); c.arc(x, y, q, a, a + 1.6 + h(3) * 1.6) }); c.lineWidth = P(view, .7); c.strokeStyle = INKA(.36); c.stroke() }
function* paintRoads(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const R = scene.roads.order.filter((r) => inRectBox(growBox(r.box, r.hw + 12), rect)); if (!R.length) return; const s = view.scale
  c.lineJoin = c.lineCap = 'round'
  const big = R.filter((r) => r.kind !== 'path'); yield
  c.strokeStyle = INK; for (const r of big) roadShape(c, r, P(view, 3.4), rect); yield
  c.strokeStyle = rgb(mixc(PAPER, CLEAR, .72)); for (const r of R) if (r.kind === 'path') roadShape(c, r, 0, rect)
  for (const r of big) { c.strokeStyle = rgb(CLEAR); roadShape(c, r, 0, rect) } yield
  for (const r of R) if (r.kind === 'path') { c.lineWidth = P(view, 1); c.strokeStyle = INKA(.72); c.setLineDash([P(view, 7), P(view, 4)]); for (const g of [-1, 1]) for (const run of r.side(g * r.hw, true)) { c.lineDashOffset = run.s; c.beginPath(); trace(c, run.line); c.stroke() } c.setLineDash([]); c.lineDashOffset = 0 }
  for (const r of big) {
    c.lineCap = 'round'
    if (r.kind === 'lane') { c.lineWidth = P(view, .7); c.strokeStyle = INKA(.4); c.setLineDash([P(view, 16), P(view, 9), P(view, 6), P(view, 8)]); for (const g of [-1, 1]) for (const run of r.side(g * r.width * .2, true)) { c.lineDashOffset = run.s; c.beginPath(); trace(c, run.line); c.stroke() } c.setLineDash([]); c.lineDashOffset = 0 }
    if (r.kind === 'highway') { for (const g of [-1, 1]) { c.lineWidth = P(view, 1.2); c.strokeStyle = INKA(.85); for (const run of r.side(g * (r.hw - Math.max(1.6, P(view, 4))), true)) { linePath(c, run.line, rect); c.stroke() } c.beginPath(); along(r.side(g * r.width * .16, true), 9, rect, (x, y, a) => { c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5) }); c.lineWidth = P(view, .7); c.strokeStyle = INKA(.42); c.stroke() } if (s > 1.2) { c.beginPath(); for (const g of [-1, 1]) along(r.side(g * (r.hw - Math.max(.8, P(view, 2))), true), 4, rect, (x, y, a) => { const q = Math.max(.8, P(view, 2)); c.moveTo(x - Math.sin(a) * q, y + Math.cos(a) * q); c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q) }); c.lineWidth = P(view, .8); c.strokeStyle = INKA(.7); c.stroke() } }
    if (r.kind === 'street') { if (s > .8) scribbleRoad(c, r, scene, view, rect); c.lineWidth = P(view, .8); c.strokeStyle = INKA(.55); for (const g of [-1, 1]) for (const run of r.side(g * (r.hw - Math.max(1.1, P(view, 2.6))), true)) { linePath(c, run.line, rect); c.stroke() } }
    yield
  }
}
function scribbleRoad(c: Ctx, r: RoadModel, scene: Scene, view: DrawView, rect: Box) { c.beginPath(); const s = view.scale; for (const [k, o] of [[0, -.7], [1, -.42], [2, -.14], [3, .14], [4, .42], [5, .7]]) along(r.side(o * r.hw * .55, false).length ? [{ line: mitre(r.line.map((p, i): Point => { const a = r.line[Math.max(0, i - 1)], b = r.line[Math.min(r.line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * o * r.half[i], p[1] + (b[0] - a[0]) / l * o * r.half[i]] }), r.line, (i) => o * r.half[i], r.corners) }] : [], Math.max(3.4, 8 / s), rect, (x, y, a, n) => { if (cellHash(n, k, 41) > .62 || r.hidden(x, y, true)) return; const q = Math.max(.7, P(view, 2.2)), t = cellHash(n, k, 42) * TAU; c.moveTo(x + Math.cos(t) * q, y + Math.sin(t) * q); c.arc(x, y, q, t, t + 2.4) }); c.lineWidth = P(view, .7); c.strokeStyle = INKA(.4); c.stroke() }
function paintPaths(c: Ctx, scene: Scene, view: DrawView, rect: Box) { if (view.scale < 1.1) return; c.lineCap = 'round'; c.lineWidth = P(view, .8); c.strokeStyle = INKA(.5); c.setLineDash([P(view, 5), P(view, 3.4)]); for (const p of scene.paths) { if (!p.pts || !inRectBox(p.box, rect)) continue; const B = band(p.pts, p.pts.map(() => p.w * .5)); for (const l of [B.left, B.right]) { c.beginPath(); trace(c, l); c.stroke() } } c.setLineDash([]) }
function* paintSquares(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  for (const q of scene.squares) {
    if (!inRectBox(growBox(q.box, 4), rect)) continue
    c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (const run of q.rims!) addLine(c, run, rect); c.strokeStyle = INK; c.lineWidth = P(view, 3.8); c.stroke()
    poly(c, q.area); c.fillStyle = rgb(q.crop === 'square' ? PAVED : CLEAR); c.fill(); c.save(); c.clip(); const b: Box = [Math.max(q.box[0], rect[0] - 8), Math.max(q.box[1], rect[1] - 8), Math.min(q.box[2], rect[2] + 8), Math.min(q.box[3], rect[3] + 8)]
    if (q.crop === 'square') scribble(c, scene, view, b, 331, () => true, 1.15); else { c.fillStyle = INKA(.4); cells(b, Math.max(4, 9 / view.scale), 341, (x, y, h) => { const k = P(view, 1.2); if (h(0) < .6) c.fillRect(x, y, k, k) }) }
    c.beginPath(); for (const run of q.rims!) addLine(c, run, rect); c.strokeStyle = INKA(.5); c.lineWidth = P(view, 9); c.stroke(); c.strokeStyle = rgb(q.crop === 'square' ? PAVED : CLEAR); c.lineWidth = P(view, 7); c.stroke(); c.restore(); yield
  }
}
function paintCrossing(c: Ctx, x: Crossing, scene: Scene, view: DrawView, rect: Box) {
  const B = band(x.line, x.half, x.kind === 'stone' ? .8 : .2, x.corners), n = x.line.length, r = stream('ink:x:' + x.id); c.lineJoin = 'round'; c.lineCap = 'round'
  if (x.kind === 'ford') {   // the road goes on under the water: its edges dotted, stones beside it
    c.save(); ringsPath(c, scene.water.ringsAt(P(view, 1.4)), rect); c.clip('evenodd'); poly(c, B.ring); c.fillStyle = rgb(CLEAR, .5); c.fill(); c.setLineDash([P(view, 2), P(view, 4)]); c.lineWidth = P(view, 1.3); c.strokeStyle = INK; for (const l of [B.left, B.right]) { c.beginPath(); trace(c, l); c.stroke() } c.setLineDash([])
    c.beginPath(); for (let i = 1; i < n; i += 2) { const [px, py] = B.left[i], q = .8 + r() * .5; c.moveTo(px + q, py); c.ellipse(px, py, q, q * .7, r() * 3, 0, TAU) } c.fillStyle = rgb(STONE); c.fill(); c.lineWidth = P(view, 1); c.stroke()
    c.beginPath(); for (let i = 0; i < x.length * .8; i++) { const p = x.line[Math.floor(r() * n)], o = (r() - .5) * x.hw * 1.6, a = x.flow; c.moveTo(p[0] - Math.sin(a) * o, p[1] + Math.cos(a) * o); c.lineTo(p[0] - Math.sin(a) * o + Math.cos(a) * 2.4, p[1] + Math.cos(a) * o + Math.sin(a) * 2.4) } c.lineWidth = P(view, .8); c.strokeStyle = 'rgba(44,84,112,.6)'; c.stroke(); c.restore(); return
  }
  if (x.kind === 'stone') { const pad = (x.length - x.water) / 2, na = Math.max(1, Math.round(x.water / 15)); for (let i = 1; i < na; i++) { const k = clamp(Math.round((pad + x.water * i / na) / x.length * (n - 1)), 0, n - 1); for (const [q, w] of [[B.left[k], B.right[k]], [B.right[k], B.left[k]]]) { const l = Math.hypot(q[0] - w[0], q[1] - w[1]) || 1, nx = (q[0] - w[0]) / l, ny = (q[1] - w[1]) / l; poly(c, [[q[0] - ny * 2.2, q[1] + nx * 2.2], [q[0] + ny * 2.2, q[1] - nx * 2.2], [q[0] + nx * 3.4, q[1] + ny * 3.4]]); c.fillStyle = rgb(STONE); c.fill(); c.lineWidth = P(view, 1.2); c.strokeStyle = INK; c.stroke() } } }
  poly(c, B.ring); c.fillStyle = rgb(x.kind === 'stone' ? STONE : washed(PAPER, PIG.ochre, .5)); c.fill()
  c.beginPath(); for (let i = 1; i < n; i += x.kind === 'stone' ? 2 : 1) { c.moveTo(...B.left[i]); c.lineTo(...B.right[i]) } c.lineWidth = P(view, x.kind === 'stone' ? .6 : .8); c.strokeStyle = INKA(x.kind === 'stone' ? .35 : .6); c.stroke()
  for (const l of [B.left, B.right]) { c.beginPath(); trace(c, l); c.lineWidth = P(view, 2.6); c.strokeStyle = INK; c.stroke() } const I = band(x.line, x.half, -Math.max(.7, P(view, 3)), x.corners); c.lineWidth = P(view, .8); c.strokeStyle = INKA(.8); for (const l of [I.left, I.right]) { c.beginPath(); trace(c, l); c.stroke() }
}
function* paintWalls(c: Ctx, scene: Standing, view: DrawView, rect: Box): Steps<void> {
  for (const w of scene.walls) {
    if (!inRectBox(growBox(w.box, 4), rect)) continue
    const runs: LineRun[] = w.runs.map((line) => ({ line })), path = () => { c.beginPath(); for (const run of w.runs) addLine(c, run, rect) }; c.lineJoin = 'round'; c.lineCap = 'butt'
    if (w.kind === 'hedge') { const pts: [x: number, y: number, R: number][] = []; along(runs, Math.max(2.2, P(view, 5)), growBox(rect, 6), (x, y, a, k) => pts.push([x, y, Math.max(1.3, P(view, 2.6)) * (.85 + .4 * cellHash(k, 5, 51))])); for (const [col, m] of [[INK, P(view, 1)], [rgb(washed(PAPER, PIG.green, .62)), 0]] as [string, number][]) { c.fillStyle = col; c.beginPath(); for (const [x, y, q] of pts) { c.moveTo(x + q + m, y); c.arc(x, y, q + m, 0, TAU) } c.fill() } } else if (w.kind === 'fence') { path(); c.lineWidth = P(view, 1.1); c.strokeStyle = INKA(.85); c.stroke(); c.beginPath(); along(runs, Math.max(4, P(view, 9)), rect, (x, y, a) => { const q = P(view, 2); c.moveTo(x - Math.sin(a) * q, y + Math.cos(a) * q); c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q) }); c.lineWidth = P(view, 1.2); c.stroke() } else {
      const wd = Math.max(w.width, P(view, 3)); path(); c.lineWidth = wd + P(view, 2.6); c.strokeStyle = INK; c.stroke(); path(); c.lineWidth = wd; c.strokeStyle = rgb(w.kind === 'palisade' ? washed(PAPER, PIG.ochre, .5) : STONE); c.stroke()
      c.beginPath(); along(runs, w.kind === 'town' ? 4 : Math.max(1.6, P(view, 3.6)), rect, (x, y, a, k) => { const q = wd / 2 * (w.kind === 'stone' && k % 2 ? .2 : 1); c.moveTo(x - Math.sin(a) * q, y + Math.cos(a) * q); c.lineTo(x + Math.sin(a) * wd / 2 * (w.kind === 'town' ? -.45 : 1), y - Math.cos(a) * wd / 2 * (w.kind === 'town' ? -.45 : 1)); if (w.kind === 'town') { c.moveTo(x + Math.sin(a) * wd * .5, y - Math.cos(a) * wd * .5); c.lineTo(x + Math.sin(a) * wd * .28, y - Math.cos(a) * wd * .28) } }); c.lineWidth = P(view, .9); c.strokeStyle = INKA(.75); c.stroke()
      if (w.kind === 'town') for (const g of [-1, 1]) { c.beginPath(); for (const run of w.runs) { const B = band(run, run.map(() => wd * .27)); addLine(c, g < 0 ? B.left : B.right, rect) } c.lineWidth = P(view, .9); c.strokeStyle = INKA(.8); c.stroke() }
    }
    for (const g of w.gates) { const R = w.kind === 'town' ? 6.4 : 1.9; c.beginPath(); c.arc(g.x, g.y, R, 0, TAU); c.fillStyle = rgb(STONE); c.fill(); c.lineWidth = P(view, 2.2); c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(g.x, g.y, R * .62, 0, TAU); c.lineWidth = P(view, .8); c.stroke() }
    yield
  }
}

// ---- buildings
const edgePen = (view: DrawView, key: number, base: number): PenWidth => { const f = nz('edge', 9); return (i, nx, ny, t) => P(view, base) * (.78 + .5 * f(i * 3.1 + key, 0)) * (.56 + (.5 - (nx * LIGHT[0] + ny * LIGHT[1]) * -.5)) * (1 + .5 * Math.pow(Math.abs(t - .5) * 2, 2.4)) }
function outline(c: Ctx, view: DrawView, pts: Point[], key: number, base: number) {   // four strokes that wander a little, run past the corners and rest there
  const amp = Math.min(.5, P(view, 1.3)), over = Math.min(2.2, P(view, 3.4)), [cx, cy] = polyCentroid(pts); c.fillStyle = INK; c.beginPath()
  pts.forEach((a, i) => { const L = handSide(a, pts[(i + 1) % pts.length], amp, over * (.55 + .9 * h2(i, key, 5)), 'hand', 6); ribbon(c, L, edgePen(view, key + i * 7, base)) }); c.fill(); c.beginPath()
  for (const [x, y] of pts) { const l = Math.hypot(x - cx, y - cy) || 1, sh = ((x - cx) * SHADOW[0] + (y - cy) * SHADOW[1]) / l; if (sh > .25) { const q = P(view, base * (.5 + .5 * sh)); c.moveTo(x + q, y); c.arc(x, y, q, 0, TAU) } } c.fill()
}
const KEY = new Set(['inn', 'tavern', 'hall', 'mill', 'smithy'])
function drawBuilding(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const s = view.scale, px = (n: number) => P(view, n), key = Math.floor(stream('ink:' + b.id)() * 9999), main = KEY.has(b.use), [c0, c1, c2, c3] = b.corners, [m0, m1] = b.ridge, a = rad(b.angle)
  poly(c, b.corners); c.fillStyle = rgb(CLEAR); c.fill()
  if (b.use === 'ruin' || b.use === 'tower') {
    const f = b.use === 'ruin' ? .16 : .26, [cx, cy] = polyCentroid(b.corners), inner = b.corners.map(([x, y]) => [cx + (x - cx) * (1 - f), cy + (y - cy) * (1 - f)]); c.fillStyle = rgb(STONE); poly(c, b.corners); c.fill(); poly(c, inner); c.fillStyle = rgb(b.use === 'ruin' ? washed(PAPER, PIG.green, .25) : washed(PAPER, PIG.ochre, .4)); c.fill(); c.lineJoin = 'miter'
    if (b.use === 'ruin') { const L = b.length; c.setLineDash([L * .34, L * .08, L * .16, L * .05, L * .26, L * .1]); poly(c, b.corners); c.lineWidth = px(2.4); c.strokeStyle = INK; c.stroke(); poly(c, inner); c.lineWidth = px(1); c.stroke(); c.setLineDash([]); const r = stream('ink:ruin:' + b.id); c.beginPath(); for (let i = 0; i < 12; i++) { const [x, y] = toWorld(b, (r() - .5) * b.length * .8, (r() - .5) * b.depth * .8), q = .5 + r() * .8; c.moveTo(x + q, y); c.arc(x, y, q, 0, TAU) } c.fillStyle = rgb(STONE); c.fill(); c.lineWidth = px(.8); c.stroke(); return }
    poly(c, inner); c.lineWidth = px(1.2); c.strokeStyle = INK; c.stroke(); c.beginPath(); b.corners.forEach((p, i) => { const q = b.corners[(i + 1) % 4], u = inner[i], v = inner[(i + 1) % 4], n = 7; for (let k = 1; k < n; k++) { c.moveTo(lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)); c.lineTo(lerp(u[0], v[0], k / n), lerp(u[1], v[1], k / n)) } }); c.lineWidth = px(1); c.stroke(); outline(c, view, b.corners, key, 2.9); return
  }
  const [n0, n1] = [Math.sin(a), -Math.cos(a)], litA = n0 * LIGHT[0] + n1 * LIGHT[1] > 0, strength = main ? .36 : .13
  poly(c, b.corners); c.fillStyle = rgb(washed(CLEAR, ROSE, strength)); c.fill(); c.save(); c.clip(); c.lineWidth = px(3.2); c.strokeStyle = rgb(ROSE, strength * .35); c.stroke(); c.restore()
  // courses along the ridge, close together on the slope away from the light; how they are broken tells the material
  const sp = px(clamp(2.9 + s * .12, 2.9, 5)), half = b.depth / 2, dash = ({ slate: [px(7), px(1.7)], shingle: [px(3.4), px(1.5)], thatch: [px(4.6), px(1.1), px(1.8), px(1.5)], tile: [] } as Partial<Record<Roof, number[]>>)[b.roof] || [], sS = litA ? 1 : -1
  const lines = (g: number, step: number, from: number) => { c.beginPath(); for (let v = from, k = 0; v < half - step * .3; v += step, k++) { const j = (h2(k, key, 3) - .5) * .3 * step, e0 = h2(k, key, 9) * .05 * b.length, e1 = h2(k, key, 11) * .05 * b.length; c.moveTo(...toWorld(b, -b.length / 2 + e0, (v + j) * g)); c.lineTo(...toWorld(b, b.length / 2 - e1, (v + j) * g)) } }
  c.lineCap = 'round'; lines(sS, sp, sp * .6); c.lineWidth = px(.72); c.strokeStyle = INKA(.54); c.setLineDash(dash); c.stroke(); if (b.roof === 'slate' || b.roof === 'shingle') { lines(sS, sp, sp * 1.1); c.lineWidth = px(.5); c.strokeStyle = INKA(.3); c.setLineDash([px(3), px(2.6)]); c.stroke() } c.setLineDash([]); lines(-sS, sp * 2.3, sp * 1.4); c.lineWidth = px(.5); c.strokeStyle = INKA(.15); c.stroke()
  c.beginPath(); trace(c, handSide(m0, m1, Math.min(.25, px(.8)), 0, 'ridge', 5)); c.lineWidth = px(main ? 2.1 : 1.6); c.strokeStyle = INK; c.stroke()
  if (main) { c.beginPath(); for (const [m, e1, e2] of [[m0, c0, c3], [m1, c1, c2]]) for (const e of [e1, e2]) { c.moveTo(...m); c.lineTo(lerp(m[0], e[0], .3), lerp(m[1], e[1], .3)) } c.lineWidth = px(.7); c.strokeStyle = INKA(.45); c.stroke() }
  outline(c, view, b.corners, key, main ? 2.9 : 2.2)
  if (b.temple) { const q = b.depth * .26, at = (u: number, v: number) => toWorld(b, -b.length / 2 + b.depth * .3 + u, v), sq = [at(-q, -q), at(q, -q), at(q, q), at(-q, q)]; poly(c, sq); c.fillStyle = rgb(washed(CLEAR, ROSE, .5)); c.fill(); c.lineWidth = px(1.8); c.stroke(); c.beginPath(); c.moveTo(...sq[0]); c.lineTo(...sq[2]); c.moveTo(...sq[1]); c.lineTo(...sq[3]); c.lineWidth = px(1); c.stroke() }
  if (b.chimney) { const [x, y] = toWorld(b, ...b.chimney), q = Math.max(1.1, px(1.4)), sq = [[-q, -q], [q, -q], [q, q], [-q, q]].map(([u, v]) => toWorld({ x, y, angle: b.angle }, u, v)); poly(c, hull(sq.concat(sq.map(([u, v]) => [u + SHADOW[0] * q * 3, v + SHADOW[1] * q * 3])))); c.fillStyle = INKA(.45); c.fill(); poly(c, sq); c.fillStyle = rgb(STONE); c.fill(); c.lineWidth = px(1); c.strokeStyle = INK; c.stroke() }
  const d = b.door, wx = Math.cos(rad(d.angle + 90)), wy = Math.sin(rad(d.angle + 90)), hw = Math.max(1.5, px(2.6)), ox = Math.cos(rad(d.angle)) * px(2.2), oy = Math.sin(rad(d.angle)) * px(2.2)
  c.beginPath(); c.moveTo(d.x - wx * hw, d.y - wy * hw); c.lineTo(d.x + wx * hw, d.y + wy * hw); c.lineWidth = px(2.8); c.strokeStyle = rgb(CLEAR); c.lineCap = 'butt'; c.stroke(); c.beginPath(); for (const k of [-1, 1]) { c.moveTo(d.x + wx * hw * k, d.y + wy * hw * k); c.lineTo(d.x + wx * hw * k + ox, d.y + wy * hw * k + oy) } c.lineWidth = px(1); c.strokeStyle = INK; c.stroke()
}

// ---- trees: a scalloped line round a green wash, heavier away from the light
function crown(c: Ctx, t: Crown, view: DrawView, mode: 'in' | 'out') {
  const px = (n: number) => P(view, n), R = t.r, q = stream(`ink:tree:${t.kind}:${t.v}`), con = t.kind === 'conifer', n = con ? 11 : t.kind === 'willow' ? 13 : 8 + (t.v % 3), rot = q() * TAU, pig = con ? mixc(PIG.green, [70, 110, 96], .5) : t.kind === 'fruit' ? mixc(PIG.green, PIG.ochre, .35) : PIG.green
  const ring: Point[] = []; for (let i = 0; i < n * 6; i++) { const a = i / (n * 6) * TAU, u = (i % 6) / 6, bump = con ? 1 - Math.abs(u - .5) * .36 : .86 + .15 * Math.sin(u * Math.PI); ring.push([t.x + Math.cos(a + rot) * R * bump, t.y + Math.sin(a + rot) * R * bump]) }
  poly(c, ring); c.fillStyle = rgb(washed(PAPER, pig, con ? .72 : .56)); c.fill(); c.save(); c.clip(); c.beginPath(); c.arc(t.x + SHADOW[0] * R * .42, t.y + SHADOW[1] * R * .42, R * .86, 0, TAU); c.fillStyle = rgb(mixc(pig, [60, 80, 60], .4), .28); c.fill(); c.restore()
  if (mode === 'in') { c.lineWidth = px(.7); c.strokeStyle = INKA(.5); poly(c, ring); c.stroke(); return }
  c.beginPath(); ribbon(c, ring.concat([ring[0]]), (i, nx, ny) => px(1.1) * (.5 + 1.5 * clamp(.5 + .5 * (nx * LIGHT[0] + ny * LIGHT[1]), 0, 1))); c.fillStyle = INK; c.fill()
  c.beginPath(); if (con) for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU + rot; c.moveTo(t.x + Math.cos(a) * R * .2, t.y + Math.sin(a) * R * .2); c.lineTo(t.x + Math.cos(a) * R * .72, t.y + Math.sin(a) * R * .72) } else for (let i = 0; i < 5; i++) { const a = .9 + (q() - .5) * 1.7, d = R * (.2 + q() * .45), x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d, w = R * (.16 + q() * .12); c.moveTo(x + w, y); c.arc(x, y, w, 0, 2.6) } c.lineWidth = px(.8); c.strokeStyle = INKA(.6); c.stroke()
  if (t.kind === 'fruit') { c.fillStyle = rgb(ROSE, .85); c.beginPath(); for (let i = 0; i < 5; i++) { const x = t.x + (q() - .5) * R, y = t.y + (q() - .5) * R, w = Math.max(.35, px(1)); c.moveTo(x + w, y); c.arc(x, y, w, 0, TAU) } c.fill() }
}
function drawTree(c: Ctx, t: Tree, view: DrawView) {   // the same crown is stamped wherever its kind, size and shape come up again
  const S = view.scale * view.dpr, mode = t.wood && !t.lit ? 'in' : 'out', r = Math.round(t.r * 2) / 2, p = stamp('ink-trees', `${t.kind}${t.v % 6}${r}${mode}`, [-r - 1, -r - 1, r + 1, r + 1], view, (g) => crown(g, { kind: t.kind, v: t.v % 6, r, x: 0, y: 0 }, view, mode))
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(p.cv, p.x + Math.round(t.x * S) - Math.round(view.originX * S), p.y + Math.round(t.y * S) - Math.round(view.originY * S)); c.restore()
}

// ---- objects
/** The object pen of this style: pale washes inside a pen line. */
export function pen(c: Ctx, view: DrawView): StylePen {
  const px = (n: number) => P(view, n), tint = (col: Rgb) => { const m = (col[0] + col[1] + col[2]) / 3, sat = Math.max(...col) - Math.min(...col); return mixc(mixc(CLEAR, col, clamp(sat / 150, .16, .62)), [120, 104, 84], clamp((150 - m) / 260, 0, .45)) }, line = (w = 1, a = 1) => { c.lineJoin = 'round'; c.lineWidth = px(w); c.strokeStyle = INKA(a); c.stroke() }
  return {
    prism(base, z0, z1, col, { top, round, planks, band: hoop, open }) {
      if (open) { poly(c, top!); c.fillStyle = rgb(tint(col)); c.fill(); line(1.7); return }
      poly(c, base); c.fillStyle = rgb(tint(col)); c.fill(); line(base.length > 7 ? 1.1 : 1.2)
      if (top && top.length < base.length) { c.beginPath(); const n = base.length, step = n > 6 ? 2 : 1; for (let i = 0; i < n; i += step) { const p = base[i], q = top.length === 1 ? top[0] : top.reduce((a, b) => Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? b : a); c.moveTo(...p); c.lineTo(...q) } if (top.length === 2) { c.moveTo(...top[0]); c.lineTo(...top[1]) } line(.8, .75) } else if (top) { poly(c, top); line(.8, .7) } else if (planks && view.scale > 1.4) { const [a, b, , d] = base, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / Math.max(1.2, px(3))); c.beginPath(); for (let i = 1; i < n; i++) { const x = lerp(a[0], b[0], i / n), y = lerp(a[1], b[1], i / n); c.moveTo(x, y); c.lineTo(x + d[0] - a[0], y + d[1] - a[1]) } line(.6, .5) }
      if (hoop || (round && !top && base.length > 9)) { const b = boundsOf(base), R = (b[2] - b[0]) / 2; c.beginPath(); c.arc((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, R * .74, 0, TAU); line(.7, .7) }
    },
    pole(p, q, w, col, log) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < w * .4) { c.beginPath(); c.arc(p[0], p[1], Math.max(w * .5, px(1.2)), 0, TAU); c.fillStyle = INK; c.fill(); return } c.lineCap = log ? 'butt' : 'round'; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); if (w > px(3)) { c.lineWidth = w + px(1.6); c.strokeStyle = INK; c.stroke(); c.lineWidth = w; c.strokeStyle = rgb(tint(col)); c.stroke() } else { c.lineWidth = Math.max(px(1.1), Math.min(w, px(2.4))); c.strokeStyle = INKA(w < .3 ? .7 : 1); c.stroke() } },
    piece(pts, col) { poly(c, pts); c.fillStyle = rgb(tint(col)); c.fill(); line(.6, .6) },
    ball(x, y, z, r, col) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = rgb(tint(col)); c.fill(); line(.9, .9) },
    dot(x, y, z, r, col) { c.beginPath(); c.arc(x, y, Math.max(r, px(.7)), 0, TAU); c.fillStyle = (col[0] + col[1] + col[2]) / 3 < 110 ? INK : rgb(tint(col)); c.fill() },
    ground(ring, col, alpha) { poly(c, ring); c.fillStyle = rgb(tint(col), alpha * .8); c.fill(); if (alpha >= 1) line(.7, .6) },
    loop(ring) { poly(c, ring); line(.7, .7) },
    water(ring, z, deep) { poly(c, ring); c.fillStyle = rgb(deep ? washed(PAPER, PIG.blue, .95) : WET); c.fill(); line(1) },
    foam(x, y, r) { c.beginPath(); c.arc(x, y, r, .4, 3.6); c.lineWidth = px(.8); c.strokeStyle = 'rgba(44,84,112,.7)'; c.stroke() },
    wheel([x, y], [ca, sa], R, w, col, up) { c.save(); c.transform(ca, sa, -sa, ca, x, y); c.beginPath(); c.rect(-R, -w / 2, R * 2, w); c.fillStyle = rgb(tint(col)); c.fill(); line(1.1); if (up) { c.beginPath(); for (let i = 1; i < 9; i++) { const u = -Math.cos(i / 9 * Math.PI) * R; c.moveTo(u, -w / 2); c.lineTo(u, w / 2) } line(.8, .8) } c.restore() },
    glow(x, y, z, r) { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.moveTo(x + Math.cos(a) * r * .22, y + Math.sin(a) * r * .22); c.lineTo(x + Math.cos(a) * r * .36, y + Math.sin(a) * r * .36) } line(.7, .55) },
  }
}
export function drawObject(c: Ctx, o: ObjectModel, view: DrawView) { DRAW[o.kind]?.(makePen(o, pen(c, view)), o, o.row.length, o.row.depth) }

function* standing(c: Ctx, scene: Standing, view: DrawView, rect: Box, direct: boolean): Steps<void> {
  let n = 0; yield* paintWalls(c, scene, view, rect)
  for (const o of scene.objects) { if (!inRectBox(growBox(o.box, 4), rect)) continue; drawObject(c, o, view); if (++n % 6 === 0) yield }
  for (const b of sorted(scene.buildings)) { if (!inRectBox(growBox(b.box, 4), rect)) continue; if (direct) drawBuilding(c, b, view); else { put(c, stamp('ink', b.sig, growBox(b.box, 3), view, (g) => drawBuilding(g, b, view)), view); yield } }
  for (const t of sorted(scene.trees.concat(scene.shrubs.map((q) => ({ ...q, kind: 'shrub', v: 1 }) as Tree)))) { if (t.x < rect[0] - t.r - 3 || t.x > rect[2] + t.r + 3 || t.y < rect[1] - t.r - 3 || t.y > rect[3] + t.r + 3) continue; drawTree(c, t, view); if (++n % 60 === 0) yield }
}
const AGE = { a: 170, b: 60, c: 22, d: 240 }, aged = (F: Record<'a' | 'b' | 'c' | 'd', number>) => { const v = F.a * .5 + F.b * .3 + F.c * .2; let q = mixc([228, 212, 174], [240, 229, 199], clamp((v - .25) * 2, 0, 1)); q = mixc(q, [212, 190, 146], clamp((F.d - .62) * 2.2, 0, 1) * .5); return q }
export function* paint(c: Ctx, scene: Scene, view: DrawView): Steps<void> {
  const rect = rectOf(view), wide = growBox(rect, 24), g = yield* groundOf('ink', scene.size, AGE, aged)
  c.save(); toWorldSpace(c, view); c.beginPath(); c.rect(0, 0, ...scene.size); c.clip(); layGround(c, g); yield
  for (const f of scene.fields) if (inRectBox(growBox(f.box, 3), rect)) { yield* paintField(c, f, view, rect); yield }
  const wood = scene.trees.filter((t) => t.wood && t.x > wide[0] - 8 && t.x < wide[2] + 8 && t.y > wide[1] - 8 && t.y < wide[3] + 8); if (wood.length) { c.fillStyle = rgb(washed(PAPER, mixc(PIG.green, [80, 100, 70], .4), .6)); c.beginPath(); for (const t of wood) { c.moveTo(t.x + t.r + 1, t.y); c.arc(t.x, t.y, t.r + 1, 0, TAU) } c.fill('nonzero'); yield }
  paintTufts(c, scene, view, rect); yield; paintPaths(c, scene, view, rect); yield* paintRoads(c, scene, view, rect); yield* paintWater(c, scene, view, rect); yield* paintSquares(c, scene, view, rect)
  const sh = makeLayer(view, 0); yield* castAll(sh, scene, view); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); pour(c, hatched(sh, view)); c.restore(); yield
  for (const x of scene.crossings) if (inRectBox(growBox(x.box, 6), rect)) { paintCrossing(c, x, scene, view, rect); yield }
  yield* standing(c, scene, view, rect, false); overlay(c, pixelPattern(c, grainTile(), 256, view), view, scene.size, 1, 'multiply'); c.restore()
}
export function layers(scene: Standing, view: DrawView): Layer[] {
  const sh = makeLayer(view, 0); drain(castAll(sh, scene, view)); const cv = makeCanvas(Math.round(view.width * view.dpr), Math.round(view.height * view.dpr)), g = cv.getContext('2d')!; pour(g, hatched(sh, view))
  toWorldSpace(g, view); drain(standing(g, scene, view, rectOf(view), true)); return [{ cv, op: 'source-over', alpha: 1, pad: 0, size: 1 }]
}
export const DRAFT: DraftLook = { bank: INK, sand: 'rgba(0,0,0,0)', water: rgb(WET), land: rgb(PAPER), edge: () => INK, body: () => rgb(CLEAR), field: (crop) => CROPS[crop].ground === 'paved' ? rgb(PAVED) : rgb(washed(PAPER, ...SPOT[crop as Growing]), .85), wood: rgb(washed(PAPER, PIG.green, .6), .8), wall: (k) => k === 'hedge' ? rgb(washed(PAPER, PIG.green, .62)) : rgb(STONE) }
export const TYPE: Lettering = { ink: 'rgb(38,28,20)', halo: 'rgba(240,229,199,.94)', water: 'rgb(34,64,92)', waterHalo: 'rgba(196,212,206,.8)', road: 'rgb(58,42,30)', roadHalo: 'rgba(244,236,211,.9)', font: 'Georgia, "Times New Roman", serif', weight: 'italic 700' }
const ROUND = '#5a4c38'   // what lies outside the map
export { ROUND as PAPER }
