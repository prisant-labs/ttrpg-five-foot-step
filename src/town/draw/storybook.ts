// Storybook: an illustrated map. The ground is seen from above, but whatever stands on it is drawn leaning back, so that the fronts of the houses show, with
// timber, windows and doors. Warm flat colour inside a brown line.
// A point z feet above the ground is drawn LEAN x z feet further up the map. Things are drawn from the top of the map to the bottom, so the nearer one covers.
// Like painted.ts, paint() draws any part of the map in small steps, and what it draws at a place depends only on what stands near that place.
import { drain, stream, hull, lerp, clamp, rad, TAU, toWorld, toLocal, polyCentroid, growBox, cellHash, signedArea, smoothstep } from '../core/geometry'
import { CROPS } from '../core/kinds'
import { hex, mix, mul, rgb, disc, polyPath, lineOf } from './painted-kit'
import { makeCanvas, pour } from './canvas'
import { toWorldSpace, rectOf, inRectBox, ringsPath, ringsLine, linePath, addLine, cells, roadShape, jointTip, along, band } from './lay'
import { makeLayer, castAll, shadowMask } from './painted-shadow'
import { groundOf, layGround } from './ground'
import { stamp, put } from './stamp'
import { makePen } from './pen'
import { DRAW } from './objects'
import type { BuiltBuilding, FieldPart, FieldSpan, ObjectModel, Scene } from '../core/scene'
import { mitre } from '../core/straight'
import type { Crossing, RoadModel } from '../core/roads'
import type { Stream } from '../core/geometry'
import type { Box, BuildingUse, Crop, DoorSide, Point, RoadKind, Roof, Steps } from '../core/types'
import type { Crown, Ctx, DraftLook, DrawView, Layer, Lettering, Point3, PrismMore, Rgb, Standing, StylePen } from './types'
import type { ShadowLayers } from './painted-shadow'

export const LEAN = .5   // the map under the pointer uses it too, so that a click on a roof finds the house
const LINE = [74, 48, 30], line = (a = 1) => rgb(LINE, a), up = (x: number, y: number, z: number): Point => [x, y - z * LEAN], W = (view: DrawView, n: number, ft = 0) => Math.max(n / view.scale, ft)
const SAND = hex('#ecd9a2'), ROAD: Record<RoadKind, Rgb> = { path: hex('#d9c088'), lane: hex('#e4cc94'), street: hex('#eedfb4'), highway: hex('#e9d6a0') }, EDGE = [128, 84, 50], SEA = ([[0, '#4c8fae'], [3, '#5aa3bd'], [7, '#6bb3c8'], [13, '#7cc0d0']] as [number, string][]).map(([d, h]): [depth: number, col: Rgb] => [d, hex(h)]), STONE = hex('#c9beaa')

// ---- the land
const LAND = { a: 150, b: 46, c: 230, d: 18 }, land = (F: Record<'a' | 'b' | 'c' | 'd', number>) => { let q = mix(hex('#a8bf66'), hex('#cbd67f'), smoothstep(.25, .75, F.a * .5 + F.b * .35 + F.d * .15)); q = mix(q, hex('#dcd98a'), smoothstep(.58, .85, F.c) * .55); return q }
/** A crop with rows or plants. A square and a yard are not among them: they are drawn with the roads. */
type Growing = Exclude<Crop, 'square' | 'yard'>
/** A table of colours that is written as '#rrggbb' here, and turned into numbers on the next line. */
type Colours<K extends string> = Record<K, Rgb[]>
const TONES = { wheat: ['#ecca6a', '#d6ab48'], barley: ['#dcd07a', '#bdb050'], flax: ['#a9c4b0', '#86a894'], fallow: ['#b98f60', '#9a7246'], pasture: ['#b2cd6c', '#9dbb58'], meadow: ['#bcd276', '#a5c260'], beans: ['#8fb556', '#6f963f'], orchard: ['#a9c767', '#92b352'], veg: ['#a97f52', '#8d6640'], herbs: ['#b08a5e', '#94704a'] } as object as Colours<Growing>
for (const k of Object.keys(TONES) as Growing[]) TONES[k] = (TONES[k] as object as string[]).map(hex)
// from far off a bed is the colour of its leaves, and the soil comes through as the view comes nearer (as in painted.ts)
const LEAF = { veg: ['#97ae55', '#7f9a48', '#d08a4a'], herbs: ['#a0ad70', '#87985e', '#b094c0'] } as object as Partial<Colours<Crop>>, PLANTS = 1.1
for (const k of Object.keys(LEAF) as Crop[]) LEAF[k] = (LEAF[k] as object as string[]).map(hex)
const span = (f: FieldPart): FieldSpan => f.span ??= (() => { const [cx, cy] = polyCentroid(f.area), R = Math.max(...f.area.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) + 4; return { x: cx, y: cy, R, angle: f.rows } })()
function* paintField(c: Ctx, f: FieldPart, view: DrawView, rect: Box): Steps<void> {
  const s = view.scale, leaf = LEAF[f.crop], soil = smoothstep(PLANTS, 2.8, s), [a, b] = leaf ? TONES[f.crop as Growing].map((q, i) => mix(leaf[i], q, soil)) : TONES[f.crop as Growing], fr = span(f), r = fr.R; polyPath(c, f.area); c.fillStyle = rgb(a); c.fill(); c.save(); c.clip()
  const cs = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]].map((p) => toLocal(fr, ...p as Point)), v0 = Math.max(-r, Math.min(...cs.map((p) => p[1]))), v1 = Math.min(r, Math.max(...cs.map((p) => p[1]))), u0 = Math.max(-r, Math.min(...cs.map((p) => p[0]))), u1 = Math.min(r, Math.max(...cs.map((p) => p[0])))
  c.translate(fr.x, fr.y); c.rotate(rad(fr.angle))
  if (CROPS[f.crop].ground === 'grass') { const g = 8; for (let j = Math.floor(v0 / g); j <= v1 / g; j++) for (let i = Math.floor(u0 / g); i <= u1 / g; i++) { const h = cellHash(i, j, 61); if (h > .6) continue; const x = (i + cellHash(i, j, 62)) * g, y = (j + cellHash(i, j, 63)) * g; if (f.crop === 'meadow' && h < .3) { c.fillStyle = rgb([[250, 246, 230], [240, 150, 160], [250, 214, 110]][Math.floor(h * 9.9)]); disc(c, x, y, W(view, 1.3, .6)) } else { c.strokeStyle = rgb(mul(b, .82)); c.lineWidth = W(view, .9); c.beginPath(); for (const k of [-.6, 0, .6]) { c.moveTo(x + k, y); c.lineTo(x + k * 1.6, y - 2) } c.stroke() } } } else {
    const bed = f.crop === 'veg' || f.crop === 'herbs' || f.crop === 'beans', sp = Math.max(bed ? 3 : 4.4, 4.4 / s); c.fillStyle = rgb(b); for (let k = Math.floor(v0 / sp); k <= v1 / sp; k++) c.fillRect(-r, k * sp, r * 2, sp * .42)
    if (leaf && s <= PLANTS) { c.fillStyle = rgb(leaf[2], .5); for (let k = Math.floor(v0 / sp); k <= v1 / sp; k++) if (k % 2 === 0) c.fillRect(-r, (k + .5) * sp, r * 2, sp * .34) }
    if (s > PLANTS) { yield; const du = bed ? 2.7 : 3.2; for (let j = Math.floor(v0 / sp); j <= v1 / sp; j++) for (let i = Math.floor(u0 / du); i <= u1 / du; i++) { const h = cellHash(i, j, 64), x = (i + h * .5) * du, y = (j + .72) * sp; if (bed) { c.fillStyle = rgb(f.crop === 'herbs' && h < .4 ? [176, 140, 200] : f.crop === 'veg' && h < .3 ? [226, 122, 62] : [112, 158, 66]); disc(c, x, y, 1.05); if (s > 2) { c.fillStyle = 'rgba(255,255,220,.35)'; disc(c, x - .3, y - .3, .4) } } else if (f.crop !== 'fallow') { c.strokeStyle = rgb(mix(a, [255, 246, 200], .45)); c.lineWidth = W(view, .9); c.beginPath(); c.moveTo(x, y); c.lineTo(x + .7, y - 1.7); c.moveTo(x, y); c.lineTo(x - .7, y - 1.7); c.stroke() } } }
  }
  c.restore(); polyPath(c, f.area); c.lineJoin = 'round'; c.strokeStyle = line(.7); c.lineWidth = W(view, 1.3); c.stroke()
}
function paintTufts(c: Ctx, scene: Scene, view: DrawView, rect: Box) {
  const s = view.scale; if (s < .8) return
  cells(growBox(rect, 5), Math.max(12, 20 / s), 401, (x, y, h) => { if (h(0) > .55 || scene.roadDist(x, y) < 2.5 || scene.depth(x, y) > -7 || scene.builtAt(x, y, 2) || scene.paved(x, y)) return; if (h(0) < .07) { c.fillStyle = rgb([[250, 246, 226], [244, 160, 170], [250, 216, 110]][Math.floor(h(1) * 2.99)]); disc(c, x, y, W(view, 1.4, .5)); return } c.strokeStyle = 'rgba(104,140,60,.75)'; c.lineWidth = W(view, .9); c.lineCap = 'round'; c.beginPath(); for (const k of [-.7, 0, .7]) { c.moveTo(x + k, y); c.lineTo(x + k * 1.5, y - 1.9 - h(2)) } c.stroke() })
}

// ---- water
function* paintBanks(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> { const w = scene.water; if (w.empty) return; for (const [d, col] of [[-6, rgb(SAND, .55)], [-4.6, rgb(SAND)], [-1.1, rgb(EDGE)]] as [number, string][]) { ringsPath(c, w.ringsAt(d), rect); c.fillStyle = col; c.fill('evenodd'); yield } }
function* paintWater(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const w = scene.water, s = view.scale; if (w.empty) return
  for (const [d, col] of SEA) { ringsPath(c, w.ringsAt(d), rect); c.fillStyle = rgb(col); c.fill('evenodd'); yield }
  c.lineCap = c.lineJoin = 'round'; ringsLine(c, w.rings, rect); c.strokeStyle = 'rgba(40,66,84,.75)'; c.lineWidth = W(view, 1.4, .5); c.stroke()
  cells(growBox(rect, 14), 16, 411, (x, y, h) => { if (h(0) > .5 || w.depth(x, y) < 3) return; const f = w.flow(x, y), a = f ?? 0, l = 3 + h(1) * 6, dx = Math.cos(a) * l / 2, dy = Math.sin(a) * l / 2; if (w.depth(x + dx, y + dy) < 2 || w.depth(x - dx, y - dy) < 2) return; const k = (h(2) - .5) * .5; c.strokeStyle = h(3) < .6 ? 'rgba(236,250,250,.8)' : 'rgba(52,110,140,.55)'; c.lineWidth = W(view, 1.3, .55); c.beginPath(); c.moveTo(x - dx, y - dy); c.quadraticCurveTo(x - dy * k, y + dx * k, x + dx, y + dy); c.stroke() }); yield
  cells(growBox(rect, 8), 15, 421, (x, y, h) => {   // reeds and rushes
    const d = w.depth(x, y); if (d > .8 || d < -3 || h(0) > .5 || scene.roadDist(x, y) < 3) return; c.strokeStyle = 'rgb(92,132,62)'; c.lineWidth = W(view, 1.2, .4); c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(x + i * .5, y); c.lineTo(x + i * 1.1, y - 4 - h(4 + i) * 2) } c.stroke(); if (s > 1.2) { c.strokeStyle = 'rgb(128,78,44)'; c.lineWidth = .8; c.beginPath(); for (const i of [-1, 1]) { c.moveTo(x + i * 1, y - 4.2); c.lineTo(x + i * 1.2, y - 6) } c.stroke() } })
}

// ---- roads
const oval = (c: Ctx, x: number, y: number, a: number, l: number, w: number, col: string) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, l, w, a, 0, TAU); c.fill() }
function* paintRoads(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const R = scene.roads.order.filter((r) => inRectBox(growBox(r.box, r.hw + 8), rect)); if (!R.length) return; c.lineCap = c.lineJoin = 'round'; const s = view.scale, big = R.filter((r) => r.kind !== 'path')
  // every edge first, then every surface, so that no edge is left lying across a join
  const paths = R.filter((r) => r.kind === 'path'); c.strokeStyle = rgb(mix(EDGE, ROAD.path, .45)); for (const r of paths) roadShape(c, r, 1.2, rect); c.strokeStyle = rgb(EDGE); for (const r of big) roadShape(c, r, W(view, 3, 2.4), rect); yield
  c.strokeStyle = rgb(ROAD.path); for (const r of paths) roadShape(c, r, 0, rect)
  for (const r of big) { c.strokeStyle = rgb(ROAD[r.kind]); roadShape(c, r, 0, rect); for (const e of ['start', 'end'] as const) { const o = r.ends[e], q = o && scene.roads.byId.get(o.with); if (!o || o.kind === r.kind || !q || (q.kind !== 'path' && q.level > r.level)) continue; const L = e === 'end' ? r.line.slice().reverse() : r.line, H = e === 'end' ? r.half.slice().reverse() : r.half, K = Math.min(12, L.length - 1); c.lineCap = 'butt'; c.strokeStyle = rgb(ROAD[q.kind]); { const far = q.ends.start?.with === r.id && Math.hypot(q.line[0][0] - L[0][0], q.line[0][1] - L[0][1]) < 6, M = far ? q.line : q.line.slice().reverse(), N = far ? q.half : q.half.slice().reverse(); for (let i = 0, d = 0; i < M.length - 1 && d < H[0] + 2; i++) { d += Math.hypot(M[i + 1][0] - M[i][0], M[i + 1][1] - M[i][1]); c.lineWidth = N[i] * 2; c.beginPath(); c.moveTo(...M[i]); c.lineTo(...M[i + 1]); c.stroke() } } for (let i = 0; i < K; i++) { c.globalAlpha = 1 - smoothstep(0, 1, (i + .5) / K); c.lineWidth = H[i] * 2; c.strokeStyle = rgb(ROAD[q.kind]); c.beginPath(); c.moveTo(...L[i]); c.lineTo(...L[i + 1]); c.stroke() } c.globalAlpha = 1; c.lineCap = 'round'; const tip = jointTip(r, e); if (tip) { polyPath(c, tip); c.fillStyle = rgb(ROAD[q.kind]); c.fill() } } yield }
  for (const r of big) {
    if (r.kind === 'lane') for (const g of [-1, 1]) { c.strokeStyle = 'rgba(170,132,80,.5)'; c.lineWidth = W(view, 1, .8); for (const run of r.side(g * r.width * .2, false)) { linePath(c, run.line, rect); c.stroke() } }
    if (r.kind === 'highway') { for (const g of [-1, 1]) { c.strokeStyle = 'rgba(170,132,80,.45)'; c.lineWidth = W(view, 1.2, 1.3); for (const run of r.side(g * r.width * .17, false)) { linePath(c, run.line, rect); c.stroke() } along(r.side(g * (r.hw - 1.2), true), 4.6, rect, (x, y, a, k) => { const h = cellHash(k, r.n, 5); oval(c, x, y, a, 1.7 + h * .5, 1.15, line(.75)); oval(c, x, y, a, 1.3 + h * .5, .8, rgb(mul(STONE, .96 + h * .12))) }) } }
    if (r.kind === 'street' && s > .7) for (const [k, o] of [[0, -.72], [1, -.36], [2, 0], [3, .36], [4, .72]]) along([{ line: inset(r, o) }], 3.1, rect, (x, y, a, n) => { if (cellHash(n, k, 41) < .12 || r.hidden(x, y, false)) return; const h = cellHash(n, k, 42); oval(c, x, y, a, 1.25 + h * .35, 1 + h * .2, `rgba(${h < .5 ? '196,172,128' : '178,158,122'},.75)`) })
    yield
  }
}
const insets = new WeakMap<RoadModel, Map<number, Point[]>>()
function inset(r: RoadModel, o: number) { let m = insets.get(r); if (!m) insets.set(r, m = new Map()); if (!m.has(o)) m.set(o, mitre(r.line.map((p, i): Point => { const a = r.line[Math.max(0, i - 1)], b = r.line[Math.min(r.line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = o * (r.half[i] - .8); return [p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w] }), r.line, (i) => o * (r.half[i] - .8), r.corners)); return m.get(o)! }
function paintPaths(c: Ctx, scene: Scene, rect: Box) { c.lineCap = c.lineJoin = 'round'; for (const p of scene.paths) { if (!inRectBox(p.box, rect)) continue; if (p.pts) { lineOf(c, p.pts); c.strokeStyle = 'rgba(206,176,112,.85)'; c.lineWidth = p.w; c.stroke() } c.fillStyle = 'rgba(206,176,112,.6)'; disc(c, p.spot.x, p.spot.y, p.spot.r * .8) } }
function* paintSquares(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  for (const q of scene.squares) {
    if (!inRectBox(growBox(q.box, 5), rect)) continue
    const paved = q.crop === 'square'; c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (const run of q.rims!) addLine(c, run, rect); c.strokeStyle = rgb(paved ? [112, 100, 88] : EDGE); c.lineWidth = W(view, 5, 4); c.stroke()
    polyPath(c, q.area); c.fillStyle = rgb(paved ? hex('#d9c69a') : hex('#d8bb80')); c.fill(); c.save(); c.clip()
    const b = [Math.max(q.box[0], rect[0] - 8), Math.max(q.box[1], rect[1] - 8), Math.min(q.box[2], rect[2] + 8), Math.min(q.box[3], rect[3] + 8)]
    if (paved && view.scale > .7) { const h = 4, w = 6.4; for (let j = Math.floor(b[1] / h); j <= b[3] / h; j++) for (let i = Math.floor(b[0] / w) - 1; i <= b[2] / w; i++) { const t = cellHash(i, j, 431), x = (i + (j % 2 ? .5 : 0)) * w; c.fillStyle = rgb(mix(hex('#d9c69a'), t < .5 ? hex('#c9b284') : hex('#e6d7ae'), Math.abs(t - .5) * 1.5)); c.beginPath(); c.roundRect(x + .25, j * h + .25, w - .5, h - .5, .7); c.fill() } c.strokeStyle = 'rgba(150,120,78,.45)'; c.lineWidth = W(view, .7, .22); c.beginPath(); for (let j = Math.floor(b[1] / h); j <= b[3] / h; j++) { c.moveTo(b[0], j * h); c.lineTo(b[2], j * h); for (let i = Math.floor(b[0] / w) - 1; i <= b[2] / w; i++) { const x = (i + (j % 2 ? .5 : 0)) * w; c.moveTo(x, j * h); c.lineTo(x, j * h + h) } } c.stroke() }
    c.restore(); yield
  }
}

// ---- bridges and fords
function paintFord(c: Ctx, x: Crossing, scene: Scene, view: DrawView, rect: Box) {
  const n = x.line.length, r = stream('sb:' + x.id), B = band(x.line, x.half, 1, x.corners); c.save(); ringsPath(c, scene.water.ringsAt(.4), rect); c.clip('evenodd'); c.lineCap = 'butt'; c.lineJoin = x.corners ? 'miter' : 'round'; lineOf(c, x.line); c.strokeStyle = 'rgba(206,232,224,.5)'; c.lineWidth = x.hw * 2 + 4; c.stroke(); c.strokeStyle = 'rgba(236,216,160,.55)'; c.lineWidth = x.hw * 2 - 1; c.stroke()
  for (let i = 0; i < x.length * .5; i++) { const p = x.line[Math.floor(r() * n)], o = (r() - .5) * x.hw * 1.5; oval(c, p[0] + o * .4, p[1] + o, r() * 3, .9 + r() * .8, .6 + r() * .4, 'rgba(170,150,112,.8)') }
  for (let i = 1; i < n; i += 3) { const [px, py] = B.left[i], w = 1.4 + r() * .5; oval(c, px, py + .3, 0, w + .35, w * .75 + .35, line(.8)); oval(c, px, py, 0, w, w * .72, rgb(STONE)) } c.restore()
}
function paintBridge(c: Ctx, x: Crossing, view: DrawView) {
  const h = x.kind === 'stone' ? 6 : 3.6, B = band(x.line, x.half, .6, x.corners), n = x.line.length, low = B.left[n >> 1][1] > B.right[n >> 1][1] ? B.left : B.right, far = low === B.left ? B.right : B.left, pad = (x.length - x.water) / 2, H = h * LEAN, lw = W(view, 1.5, .5)
  c.lineJoin = 'round'; c.lineCap = 'butt'; const lift = (l: Point[], z: number) => l.map(([u, v]): Point => [u, v - z]), face = lift(low, 0).concat(low.slice().reverse().map(([u, v]): Point => [u, v + H + 1.6]))
  if (x.kind === 'stone') { polyPath(c, face); c.fillStyle = rgb(mul(STONE, .78)); c.fill(); c.strokeStyle = line(); c.lineWidth = lw; c.stroke(); const na = Math.max(1, Math.round(x.water / 15)); for (let i = 0; i < na; i++) { const at = (f: number) => low[clamp(Math.round((pad + x.water * (i + f) / na) / x.length * (n - 1)), 0, n - 1)], a = at(.14), b = at(.86), m = at(.5); c.beginPath(); c.moveTo(a[0], a[1] + H + 2.4); c.quadraticCurveTo(m[0], m[1] - .8, b[0], b[1] + H + 2.4); c.closePath(); c.fillStyle = 'rgb(38,72,92)'; c.fill(); c.lineWidth = lw * .8; c.stroke() } } else for (let u = pad; u <= x.length - pad; u += 6) { const p = low[clamp(Math.round(u / x.length * (n - 1)), 0, n - 1)]; c.fillStyle = line(); c.fillRect(p[0] - .7, p[1], 1.4, H + 3); c.fillStyle = 'rgb(118,78,48)'; c.fillRect(p[0] - .4, p[1], .8, H + 2.7) }
  polyPath(c, B.ring); c.fillStyle = rgb(x.kind === 'stone' ? hex('#ddd3bd') : hex('#b98750')); c.fill()
  c.beginPath(); for (let i = 1; i < n; i += x.kind === 'stone' ? 2 : 1) { const a = B.left[i], b = B.right[i]; if (x.kind !== 'stone') { c.moveTo(...a); c.lineTo(...b); continue } for (let k = 0; k < 4; k++) { const t0 = k / 4 + (i % 4 < 2 ? 0 : .12); c.moveTo(lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)); c.lineTo(lerp(a[0], b[0], Math.min(1, t0 + .2)), lerp(a[1], b[1], Math.min(1, t0 + .2))) } } c.strokeStyle = line(x.kind === 'stone' ? .3 : .55); c.lineWidth = W(view, .9, .25); c.stroke()
  for (const e of [far, low]) { const t = lift(e, x.kind === 'stone' ? 1.6 : 2); if (x.kind === 'stone') { polyPath(c, e.concat(t.slice().reverse())); c.fillStyle = rgb(mul(STONE, .9)); c.fill(); c.strokeStyle = line(); c.lineWidth = lw * .8; c.stroke(); lineOf(c, t); c.lineWidth = 1.9 + lw; c.stroke(); c.strokeStyle = rgb(mul(STONE, 1.1)); c.lineWidth = 1.9; c.stroke() } else { c.strokeStyle = line(); c.lineWidth = lw; for (let i = 0; i < n; i += 3) { c.beginPath(); c.moveTo(...e[i]); c.lineTo(...t[i]); c.stroke() } lineOf(c, t); c.lineWidth = .8 + lw; c.stroke(); c.strokeStyle = 'rgb(150,102,62)'; c.lineWidth = .8; c.stroke() } }
}

// ---- solids: the pen for objects, and for walls, towers and ruins as well
/** This pen draws nothing at once: it collects the parts of a thing, and done() draws them with the far ones first. */
interface CollectingPen extends StylePen { done(): void }
export function pen(c: Ctx, view: DrawView): CollectingPen {
  const lw = clamp(1.2 / view.scale, .28, .7), list: { y: number; z: number; draw: () => void; n: number }[] = [], add = (y: number, z: number, draw: () => void) => list.push({ y, z, draw, n: list.length }), stroke = (a = 1, w = lw) => { c.lineJoin = c.lineCap = 'round'; c.lineWidth = w; c.strokeStyle = line(a); c.stroke() }
  const mid = (ring: Point[]) => { let y = -1e9, s = 0; for (const p of ring) { s += p[1]; y = Math.max(y, p[1]) } return (s / ring.length + y) / 2 }, shade = (col: Rgb, nx: number) => rgb(mix(mul(col, .84 - nx * .13), [120, 80, 90], .06))
  const solid = (base: Point[], z0: number, z1: number, col: Rgb, { top, round, planks, band: hoop }: PrismMore) => {
    const T = top ?? base, n = base.length, lo = base.map(([x, y]) => up(x, y, z0)), hi = T.map(([x, y]) => up(x, y, z1)), at = (i: number) => T.length === n ? hi[i] : T.length === 1 ? hi[0] : hi[T.reduce((b, p, k) => Math.hypot(p[0] - base[i][0], p[1] - base[i][1]) < Math.hypot(T[b][0] - base[i][0], T[b][1] - base[i][1]) ? k : b, 0)]
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = [lo[i], lo[j], at(j), at(i)]; if (signedArea(q) < 1e-4) continue; const l = Math.hypot(base[j][0] - base[i][0], base[j][1] - base[i][1]) || 1, nx = (base[j][1] - base[i][1]) / l; polyPath(c, q); c.fillStyle = T.length < n ? rgb(mul(col, 1.02 - nx * .16)) : shade(col, nx); c.fill(); if (round) { c.strokeStyle = c.fillStyle; c.lineWidth = lw * .4; c.stroke() } else stroke(); if (planks && view.scale > 1.6 && T.length === n) { const m = Math.max(1, Math.round((z1 - z0) / 1.2)); c.beginPath(); for (let k = 1; k < m; k++) { const t = k / m; c.moveTo(lerp(q[0][0], q[3][0], t), lerp(q[0][1], q[3][1], t)); c.lineTo(lerp(q[1][0], q[2][0], t), lerp(q[1][1], q[2][1], t)) } stroke(.45, lw * .6) } }
    if (T.length > 2) { polyPath(c, hi); c.fillStyle = rgb(mul(col, 1.1)); c.fill(); if (planks && view.scale > 1.6) { const [a, b, , d] = hi, L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.round(L / 1.6); c.beginPath(); for (let i = 1; i < m; i++) { const x = lerp(a[0], b[0], i / m), y = lerp(a[1], b[1], i / m); c.moveTo(x, y); c.lineTo(x + d[0] - a[0], y + d[1] - a[1]) } stroke(.4, lw * .6) } polyPath(c, hi); stroke() }
    if (round) { polyPath(c, hull(lo.concat(hi))); stroke(); if (hoop && view.scale > 1.4) { const H = (z1 - z0) * LEAN; c.beginPath(); for (const f of [.3, .75]) { const row = lo.map(([x, y], i): Point => [lerp(x, hi[i]?.[0] ?? x, f), y - H * f]); let on = false; for (let i = 0; i <= n; i++) { const a = base[i % n], b = base[(i + 1) % n]; if (b[0] < a[0]) { if (!on) c.moveTo(...row[i % n]); c.lineTo(...row[(i + 1) % n]); on = true } else on = false } } stroke(.7, lw * .8) } }
  }
  return {
    prism(base, z0, z1, col, more = {}) { if (more.open) { const rim = more.top!.map(([x, y]) => up(x, y, z1)), keel = base.map(([x, y]) => up(x, y, z0)); add(mid(base), 0, () => { polyPath(c, hull(keel.concat(rim))); c.fillStyle = rgb(mul(col, .82)); c.fill(); stroke(); polyPath(c, rim); c.fillStyle = rgb(col); c.fill(); stroke() }); return } if (signedArea(base) < 0) base = base.slice().reverse(); add(mid(base), z0, () => solid(base, z0, z1, col, more)) },
    pole(p, q, w, col) { add((p[1] + q[1]) / 2 + .1, Math.min(p[2], q[2]), () => { c.lineCap = 'round'; c.beginPath(); c.moveTo(...up(...p)); c.lineTo(...up(...q)); c.lineWidth = w + lw * (w < .3 ? .6 : 1.6); c.strokeStyle = line(w < .3 ? .7 : 1); c.stroke(); if (w >= .3) { c.lineWidth = w; c.strokeStyle = rgb(mul(col, 1.06)); c.stroke() } }) },
    piece(pts, col) { add(Math.max(...pts.map((p) => p[1])) - .2, Math.min(...pts.map((p) => p[2])), () => { polyPath(c, pts.map((p) => up(...p))); c.fillStyle = rgb(mul(col, 1.03)); c.fill(); stroke(.8, lw * .7) }) },
    ball(x, y, z, r, col) { add(y, z - r, () => { const [u, v] = up(x, y, z); c.fillStyle = rgb(col); disc(c, u, v, r); c.fillStyle = rgb(mix(col, [255, 252, 230], .4)); disc(c, u - r * .28, v - r * .3, r * .42); c.beginPath(); c.arc(u, v, r, 0, TAU); stroke() }) },
    dot(x, y, z, r, col) { add(y + .4, z + .3, () => { c.fillStyle = rgb(col); disc(c, ...up(x, y, z), Math.max(r, .5 / view.scale)) }) },
    ground(ring, col, alpha, z) { add(z ? mid(ring) : -1e8, z, () => { polyPath(c, ring.map(([x, y]) => up(x, y, z))); c.fillStyle = rgb(col, alpha); c.fill(); if (alpha >= 1) stroke(.7, lw * .7) }) },
    loop(ring, w, col, z) { add(mid(ring) + .1, z, () => { polyPath(c, ring.map(([x, y]) => up(x, y, z))); c.strokeStyle = rgb(col); c.lineWidth = w; c.stroke() }) },
    water(ring, z, deep) { add(mid(ring) + .05, z, () => { polyPath(c, ring.map(([x, y]) => up(x, y, z))); c.fillStyle = deep ? 'rgb(48,92,116)' : 'rgb(116,186,204)'; c.fill(); stroke(.8, lw * .8) }) },
    foam(x, y, r) { add(-1e7, 0, () => { c.fillStyle = 'rgba(246,252,252,.92)'; disc(c, x, y, r) }) },
    wheel([x, y], [ca, sa], R, w, col, high) {
      add(y + .2, 0, () => { const rim = (f: number, s: number) => Array.from({ length: 20 }, (_, i) => { const a = i / 20 * TAU, u = Math.cos(a) * R * f; return up(x + ca * u - sa * s * w / 2, y + sa * u + ca * s * w / 2, R + Math.sin(a) * R * f) }), a = rim(1, -1), b = rim(1, 1); polyPath(c, hull(a.concat(b))); c.fillStyle = rgb(mul(col, .7)); c.fill(); stroke(); if (high) { c.beginPath(); for (let i = 0; i < 20; i++) { c.moveTo(...a[i]); c.lineTo(...b[i]) } stroke(.6, lw * .7) } polyPath(c, b); c.fillStyle = rgb(mul(col, 1.05)); c.fill(); stroke(); const e = rim(.72, 1); polyPath(c, e); c.fillStyle = rgb(mul(col, .55)); c.fill(); stroke(.8, lw * .7); c.beginPath(); for (let i = 0; i < 20; i += high ? 2.5 : 5) { const k = Math.floor(i); c.moveTo(...up(x, y, R)); c.lineTo(...e[k]) } stroke(1, lw * 1.3) }) },
    glow(x, y, z, r) { add(1e8, z, () => { const [u, v] = up(x, y, z), g = c.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, 'rgba(255,226,120,.6)'); g.addColorStop(1, 'rgba(255,210,100,0)'); c.fillStyle = g; disc(c, u, v, r) }) },
    /** Draws what was collected, the far things first. */
    done() { for (const p of list.sort((a, b) => (a.y + a.z * .55) - (b.y + b.z * .55) || a.n - b.n)) p.draw() },
  }
}
export function drawObject(c: Ctx, o: ObjectModel, view: DrawView) { if (!DRAW[o.kind]) return; const k = pen(c, view); DRAW[o.kind](makePen(o, k), o, o.row.length, o.row.depth); k.done() }

// ---- buildings
/** What a roof is covered with. A roof of an unknown kind is drawn as shingle. */
type Cover = Exclude<Roof, 'none'>
const ROOF = { tile: ['#d0583c', '#b94a34'], slate: ['#6d86a6', '#5b7392'], shingle: ['#a8743f', '#8f6034'], thatch: ['#dcb95c', '#c39d44'] } as object as Colours<Cover>; for (const k of Object.keys(ROOF) as Cover[]) ROOF[k] = (ROOF[k] as object as string[]).map(hex)
const FRONT: Partial<Record<BuildingUse, 'timber' | 'stone' | 'boards'>> = { house: 'timber', shop: 'timber', inn: 'timber', tavern: 'timber', hall: 'stone', mill: 'stone', smithy: 'stone', granary: 'boards', barn: 'boards', shed: 'boards' }, PLASTER = hex('#f3e4c0'), BOARDS = hex('#b88a56'), GLASS = 'rgb(112,164,184)'
function wall(c: Ctx, b: BuiltBuilding, view: DrawView, p: Point, q: Point, z: number, q0: Stream, doorAt: number | null, gable: number) {   // one wall, drawn flat in its own feet (u along it, z up) and then leaned
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, kind = FRONT[b.use], lw = W(view, 1.2, .28), s = view.scale; if (uy * 0 + Math.abs(ux) < .02) return
  c.save(); c.transform(ux, uy, 0, -LEAN, p[0], p[1]); const shape = () => { c.beginPath(); c.moveTo(0, 0); c.lineTo(L, 0); c.lineTo(L, z); if (gable) c.lineTo(L / 2, gable); c.lineTo(0, z); c.closePath() }
  const base = kind === 'timber' ? PLASTER : kind === 'stone' ? hex('#d8cdb6') : BOARDS; shape(); c.fillStyle = rgb(mul(base, 1 - (uy > 0 ? .1 : 0) - (Math.abs(ux) < .7 ? .06 : 0))); c.fill(); c.save(); c.clip(); c.strokeStyle = line(); const fl = b.storeys, fh = z / fl
  if (kind === 'boards') { c.lineWidth = lw * .55; c.strokeStyle = line(.5); c.beginPath(); for (let u = 1.6; u < L; u += 1.6) { c.moveTo(u, 0); c.lineTo(u, gable || z) } c.stroke() } else if (kind === 'stone') { if (s > 1.4) { c.lineWidth = lw * .5; c.strokeStyle = line(.32); c.beginPath(); for (let v = 2, k = 0; v < (gable || z); v += 2, k++) { c.moveTo(0, v); c.lineTo(L, v); for (let u = (k % 2) * 1.8 + 1; u < L; u += 3.6) { c.moveTo(u, v); c.lineTo(u, v + 2) } } c.stroke() } } else {
    c.strokeStyle = rgb([122, 78, 46]); c.lineWidth = Math.max(.75, lw); c.beginPath(); for (let k = 0; k <= fl; k++) { c.moveTo(0, k * fh); c.lineTo(L, k * fh) } const n = Math.max(1, Math.round(L / 8)); for (let i = 0; i <= n; i++) { c.moveTo(L * i / n, 0); c.lineTo(L * i / n, z) } if (gable) { c.moveTo(L / 2, z); c.lineTo(L / 2, gable); c.moveTo(L * .25, z); c.lineTo(L / 2, z + (gable - z) * .6); c.lineTo(L * .75, z) } for (const i of [0, n - 1]) { c.moveTo(L * i / n, z - fh); c.lineTo(L * (i + 1) / n, z) } c.stroke(); c.fillStyle = rgb(hex('#bdb19b')); c.fillRect(0, 0, L, 1.4) }
  c.restore()
  const pane = (u: number, v: number, w: number, h: number, col = GLASS) => { c.fillStyle = col; c.beginPath(); c.rect(u - w / 2, v, w, h); c.fill(); c.strokeStyle = line(); c.lineWidth = lw * .9; c.stroke(); if (s > 2) { c.beginPath(); c.moveTo(u, v); c.lineTo(u, v + h); c.moveTo(u - w / 2, v + h / 2); c.lineTo(u + w / 2, v + h / 2); c.lineWidth = lw * .5; c.stroke() } }
  if (kind !== 'boards' && s > .75) { const n = Math.max(1, Math.round(L / 8)); for (let k = 0; k < fl; k++) for (let i = 0; i < n; i++) { const u = L * (i + .5) / n; if (k === 0 && doorAt !== null && Math.abs(u - doorAt) < 4.4) continue; if (b.temple) { if (k === 0) pane(u, 5, 2.2, z - 9, 'rgb(150,120,190)'); continue } pane(u, k * fh + fh * .34, 2.7, fh * .4, (b.use === 'inn' || b.use === 'tavern') && q0() < .7 ? 'rgb(252,214,112)' : GLASS) } if (gable && gable - z > 5) pane(L / 2, z + 1, 2, 2.6) } else if (gable && kind === 'boards') pane(L / 2, z + .6, 2.2, 2.4, 'rgb(84,54,36)')
  if (doorAt !== null) { const big = ['barn', 'granary', 'smithy'].includes(b.use), w = big ? 7.5 : ['inn', 'hall', 'tavern', 'mill'].includes(b.use) ? 4.8 : 3.6, h = Math.min(z - 1, big ? 9.5 : 7.6); c.beginPath(); c.moveTo(doorAt - w / 2, 0); c.lineTo(doorAt - w / 2, h * .74); if (big) c.lineTo(doorAt - w / 2, h), c.lineTo(doorAt + w / 2, h); else c.quadraticCurveTo(doorAt, h * 1.24, doorAt + w / 2, h * .74); c.lineTo(doorAt + w / 2, 0); c.closePath(); c.fillStyle = b.use === 'smithy' ? 'rgb(92,46,30)' : rgb([140, 86, 48]); c.fill(); c.strokeStyle = line(); c.lineWidth = lw * 1.2; c.stroke(); if (big) { c.beginPath(); c.moveTo(doorAt, 0); c.lineTo(doorAt, h); c.moveTo(doorAt - w / 2, 0); c.lineTo(doorAt, h); c.lineTo(doorAt + w / 2, 0); c.lineWidth = lw * .7; c.stroke() } else { c.fillStyle = 'rgb(244,206,110)'; c.fillRect(doorAt + w * .22, h * .4, .6, .7) } }
  shape(); c.strokeStyle = line(); c.lineWidth = lw * 1.2; c.lineJoin = 'round'; c.stroke(); c.restore()
}
function slope(c: Ctx, b: BuiltBuilding, view: DrawView, e0: Point, e1: Point, r1: Point, r0: Point, col: Rgb, lit: boolean, q: Stream) {   // one side of the roof: eave from e0 to e1, ridge from r0 to r1
  const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]), ux = (e1[0] - e0[0]) / L, uy = (e1[1] - e0[1]) / L, vx = r0[0] - e0[0], vy = r0[1] - e0[1], H = Math.max(1, Math.hypot(b.depth / 2, b.height.ridge - b.height.eaves)), lw = W(view, 1.2, .28), s = view.scale
  if (Math.abs(ux * vy - uy * vx) < .3) return
  c.save(); c.transform(ux, uy, vx / H, vy / H, e0[0], e0[1]); c.beginPath(); c.rect(0, 0, L, H); c.fillStyle = rgb(mul(col, lit ? 1.08 : .9)); c.fill(); c.save(); c.clip()
  const row = Math.max(b.roof === 'thatch' ? 3.2 : 2.1, 3.4 / s), n = Math.ceil(H / row), tw = b.roof === 'shingle' ? 2.4 : 2
  if (b.roof === 'thatch') { c.strokeStyle = 'rgba(128,88,30,.45)'; c.lineWidth = lw * .6; c.beginPath(); for (let i = 0; i < L * H / 7; i++) { const u = q() * L, v = q() * H; c.moveTo(u, v); c.lineTo(u + (q() - .5) * .4, v + 1.8) } c.stroke() } else for (let i = 0; i < n; i++) for (let k = -1; k < L / tw; k++) { const t = q(); if (t > .34) continue; c.fillStyle = t < .17 ? 'rgba(255,226,190,.24)' : 'rgba(80,30,40,.16)'; c.fillRect((k + (i % 2) / 2) * tw, i * row, tw, row) }
  c.strokeStyle = line(b.roof === 'thatch' ? .35 : .5); c.lineWidth = lw * .6; c.beginPath(); for (let i = 1; i < n; i++) { c.moveTo(0, i * row); c.lineTo(L, i * row) } if (s > 1.7 && b.roof !== 'thatch') for (let i = 0; i < n; i++) for (let k = 0; k < L / tw; k++) { const u = (k + (i % 2) / 2) * tw; c.moveTo(u, i * row); c.lineTo(u, (i + 1) * row) } c.stroke(); c.restore()
  c.beginPath(); c.rect(0, 0, L, H); c.strokeStyle = line(); c.lineWidth = lw * 1.3; c.lineJoin = 'round'; c.stroke(); c.restore()
}
function drawBuilding(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const q = stream('sb:' + b.id), [c0, c1, c2, c3] = b.corners, e = b.height.eaves, r = b.height.ridge, a = rad(b.angle), lw = W(view, 1.2, .28)
  if (b.use === 'tower') { const k = pen(c, view), p = makePen({ ...b, scale: 1 }, k), z = e + 2; p.box(0, 0, b.length, b.depth, 0, z, STONE); k.done(); const m = pen(c, view), p2 = makePen({ ...b, scale: 1 }, m); p2.flat([[-b.length / 2 + 2, -b.depth / 2 + 2], [b.length / 2 - 2, -b.depth / 2 + 2], [b.length / 2 - 2, b.depth / 2 - 2], [-b.length / 2 + 2, b.depth / 2 - 2]], [150, 122, 86], 1, z); p2.battlements(0, 0, b.length, b.depth, z, STONE); m.done(); return }
  if (b.use === 'ruin') { const k = pen(c, view), p = makePen({ ...b, scale: 1 }, k), L = b.length, D = b.depth; p.flat([[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]], [178, 168, 110], .8); for (const [x0, y0, dx, dy, len] of [[-L / 2, -D / 2, 1, 0, L], [-L / 2, D / 2, 1, 0, L], [-L / 2, -D / 2, 0, 1, D], [L / 2, -D / 2, 0, 1, D]]) { const n = Math.max(2, Math.round(len / 4)); for (let i = 0; i < n; i++) { const h = 1 + q() * q() * 10; if (q() < .2) continue; p.box(x0 + dx * len * (i + .5) / n, y0 + dy * len * (i + .5) / n, dx ? len / n : 2, dy ? len / n : 2, 0, h, mul(STONE, .92 + q() * .14)) } } for (let i = 0; i < 6; i++) p.rock((q() - .5) * L * .7, (q() - .5) * D * .7, .6 + q(), .8, STONE); k.done(); return }
  const dv = ({ s: [c2, c3], n: [c0, c1], e: [c1, c2], w: [c3, c0] } as Record<DoorSide, [Point, Point]>)[b.door.side]
  for (const [p, n, gable] of [[c0, c1], [c1, c2, 1], [c2, c3], [c3, c0, 1]] as [Point, Point, number?][]) { if (n[0] - p[0] > -.4) continue; wall(c, b, view, n, p, e, q, dv[0] === p ? Math.hypot(n[0] - p[0], n[1] - p[1]) / 2 : null, gable ? r : 0) }
  const [ca, cb] = ROOF[b.roof as Cover] ?? ROOF.shingle, col = mix(ca, cb, q()), o = 1.1, g = .9, at = (u: number, v: number, z: number) => up(...toWorld(b, u, v), z), drop = (r - e) / (b.depth / 2) * o, hl = b.length / 2 + g, hd = b.depth / 2 + o
  const A = [at(-hl, -hd, e - drop), at(hl, -hd, e - drop)], B = [at(hl, hd, e - drop), at(-hl, hd, e - drop)], R = [at(-hl, 0, r), at(hl, 0, r)], nA = [Math.sin(a), -Math.cos(a)], litA = nA[0] * -.6 + nA[1] * -.8 > 0
  const S = ([[() => slope(c, b, view, A[0], A[1], R[1], R[0], col, litA, stream('sb:a' + b.id)), nA[1]], [() => slope(c, b, view, B[0], B[1], R[0], R[1], col, !litA, stream('sb:b' + b.id)), -nA[1]]] as [() => void, number][]).sort((x, y) => x[1] - y[1]); for (const [draw] of S) draw()
  c.beginPath(); c.moveTo(...R[0]); c.lineTo(...R[1]); c.lineCap = 'round'; c.strokeStyle = line(); c.lineWidth = lw * 1.4 + .9; c.stroke(); c.strokeStyle = rgb(mul(col, 1.16)); c.lineWidth = .9; c.stroke()
  if (b.temple) { const k = pen(c, view), p = makePen({ ...b, scale: 1 }, k), w = b.depth * .5, x = -b.length / 2 + b.depth * .3; p.box(x, 0, w, w, e - 2, r + 5, hex('#d8cdb6')); p.pyramid(x, 0, w + 1.6, w + 1.6, r + 5, r + 17, hex('#6d86a6')); k.done() }
  if (b.chimney) { const [u, v] = b.chimney, z = r - Math.abs(v) / (b.depth / 2) * (r - e), k = pen(c, view), p = makePen({ ...b, scale: 1 }, k); p.box(u, v, 2.6, 2.6, z - 1.4, z + 5, [176, 112, 82]); p.box(u, v, 3.3, 3.3, z + 5, z + 5.8, [150, 90, 66]); k.done(); if (b.use === 'inn' || b.use === 'smithy' || q() < .3) { const [x, y] = at(u, v, z + 6); c.fillStyle = 'rgba(255,255,250,.62)'; for (let i = 0; i < 5; i++) disc(c, x + Math.sin(i * 1.3 + q() * .6) * 1.1 + i * .35, y - i * 2, .9 + i * .34) } }
  const sign = ({ inn: [186, 60, 48], tavern: [70, 124, 80], shop: [64, 100, 160], smithy: [70, 66, 72] } as Partial<Record<BuildingUse, Rgb>>)[b.use]
  if (sign && Math.sin(rad(b.door.angle)) > .2) { const f = Math.hypot(dv[0][0] - dv[1][0], dv[0][1] - dv[1][1]) / 2 - 1.6, mx = (dv[0][0] + dv[1][0]) / 2, my = (dv[0][1] + dv[1][1]) / 2, ux = (dv[0][0] - dv[1][0]) / (f * 2 + 3.2), uy = (dv[0][1] - dv[1][1]) / (f * 2 + 3.2), [x, y] = up(mx + ux * Math.min(f, 5.6), my + uy * Math.min(f, 5.6) + 1, 9); c.fillStyle = rgb(sign); c.beginPath(); c.roundRect(x - 1.5, y, 3, 2.7, .5); c.fill(); c.strokeStyle = line(); c.lineWidth = lw; c.stroke(); c.fillStyle = 'rgba(255,246,214,.9)'; disc(c, x, y + 1.35, .7) }

}

// ---- trees and walls
function crown(c: Ctx, t: Pick<Crown, 'kind' | 'v' | 'r'>, view: DrawView) {
  const R = t.r, q = stream(`sb:tree:${t.kind}:${t.v}`), lw = W(view, 1.3, .32); c.lineJoin = c.lineCap = 'round'
  if (t.kind === 'conifer') { const H = R * 2.5; c.fillStyle = 'rgb(120,78,46)'; c.fillRect(-R * .12, -R * .3, R * .24, R * .4); c.strokeStyle = line(); c.lineWidth = lw; c.strokeRect(-R * .12, -R * .3, R * .24, R * .4); const g = [[62, 122, 86], [72, 134, 92], [56, 112, 82]][t.v % 3]; for (let i = 0; i < 3; i++) { const y0 = -R * .15 - H * .27 * i, w = R * (.92 - i * .22), h = H * .48; c.beginPath(); c.moveTo(-w, y0); for (let k = 1; k <= 6; k++) c.quadraticCurveTo(-w + w * 2 * (k - .5) / 6, y0 + R * .14, -w + w * 2 * k / 6, y0); c.lineTo(0, y0 - h); c.closePath(); c.fillStyle = rgb(mul(g, 1 + i * .08)); c.fill(); c.strokeStyle = 'rgb(34,66,50)'; c.stroke(); c.fillStyle = 'rgba(255,255,210,.2)'; c.beginPath(); c.moveTo(-w * .55, y0 - R * .1); c.lineTo(-w * .05, y0 - h * .85); c.lineTo(-w * .1, y0 - R * .1); c.fill() } return }
  const bush = t.kind === 'shrub', y = bush ? -R * .45 : -R * .85, g = ({ fruit: [136, 178, 78], willow: [158, 186, 96], shrub: [122, 172, 74] } as Partial<Record<Crown['kind'], Rgb>>)[t.kind] ?? [[112, 164, 82], [98, 152, 80], [126, 174, 84]][t.v % 3], n = t.kind === 'willow' ? 11 : 8, rot = q() * TAU
  if (!bush) { c.fillStyle = 'rgb(130,86,52)'; c.beginPath(); c.moveTo(-R * .14, y + R * .4); c.lineTo(-R * .2, R * .12); c.lineTo(R * .2, R * .12); c.lineTo(R * .14, y + R * .4); c.closePath(); c.fill(); c.strokeStyle = line(); c.lineWidth = lw; c.stroke() }
  const path = (k: number, ox: number, oy: number) => { c.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * TAU + rot, x = ox + Math.cos(a) * R * k, z = oy + Math.sin(a) * R * k * .92; if (!i) c.moveTo(x, z); else { const m = (i - .5) / n * TAU + rot; c.quadraticCurveTo(ox + Math.cos(m) * R * k * 1.2, oy + Math.sin(m) * R * k * 1.12, x, z) } } c.closePath() }
  path(.88, 0, y); c.fillStyle = rgb(mul(g, .8)); c.fill(); c.save(); c.clip(); path(.8, -R * .14, y - R * .14); c.fillStyle = rgb(g); c.fill(); path(.46, -R * .24, y - R * .28); c.fillStyle = rgb(mix(g, [244, 244, 160], .3)); c.fill(); if (t.kind === 'willow') { c.strokeStyle = 'rgba(96,124,52,.5)'; c.lineWidth = lw * .7; c.beginPath(); for (let i = -4; i <= 4; i++) { c.moveTo(i * R * .18, y - R * .3); c.quadraticCurveTo(i * R * .24, y, i * R * .22, y + R) } c.stroke() } c.restore(); path(.88, 0, y); c.strokeStyle = 'rgb(58,86,44)'; c.lineWidth = lw; c.stroke()
  if (t.kind === 'fruit') for (let i = 0; i < 6; i++) { c.fillStyle = 'rgb(218,66,52)'; disc(c, (q() - .5) * R * 1.2, y + (q() - .5) * R * 1.1, Math.max(.6, 1.3 / view.scale)) }
}
function drawTree(c: Ctx, t: Crown, view: DrawView) { const S = view.scale * view.dpr, r = Math.round(t.r * 2) / 2, p = stamp('sb-trees', `${t.kind}${t.v % 6}${r}`, [-r * 1.2, -r * 2.8, r * 1.2, r * .6], view, (g) => crown(g, { kind: t.kind, v: t.v % 6, r }, view)); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(p.cv, p.x + Math.round(t.x * S) - Math.round(view.originX * S), p.y + Math.round(t.y * S) - Math.round(view.originY * S)); c.restore() }
/** A stretch of a wall, or a gate, as one of the things that are drawn from the top of the map to the bottom. */
interface WallPiece { y: number; id: string; draw: (c: Ctx, k: StylePen) => void }
function wallPieces(scene: Standing, view: DrawView, rect: Box): WallPiece[] {
  const out: WallPiece[] = [], box = growBox(rect, 24), put = (x: number, y: number, id: string, draw: WallPiece['draw']) => { if (x > box[0] && x < box[2] && y > box[1] && y < box[3]) out.push({ y, id, draw }) }
  for (const w of scene.walls) {
    if (!inRectBox(growBox(w.box, 24), rect)) continue
    w.runs.forEach((run, z) => {
      const every = w.kind === 'town' ? 3 : w.kind === 'stone' || w.kind === 'fence' ? 2 : 1
      for (let i = 0; i < run.length - 1; i += every) {
        const p = run[i], q = run[Math.min(run.length - 1, i + every)], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, id = `w${w.id}${z}:${i}`, L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, a = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI, h = cellHash(i, z, 77)
        if (w.kind === 'hedge') put(mx, my, id, (c, k) => k.ball(mx, my, 2, 2.2 + cellHash(i, 3, 78) * .5, mul([112, 160, 70], .94 + h * .12))); else if (w.kind === 'fence') put(mx, my, id, (c, k) => { k.pole([...p, 0], [...p, 3.6], .7, [160, 112, 68]); for (const e of [1.5, 2.9]) k.pole([...p, e], [...q, e], .45, [176, 126, 78]) }); else if (w.kind === 'palisade') put(mx, my, id, (c, k) => { for (const t of [.2, .7]) { const x = lerp(p[0], q[0], t), y = lerp(p[1], q[1], t), e = 8 + cellHash(i, t * 9, 79) * 1.6; k.pole([x, y, 0], [x, y, e], 1.3, mul([160, 112, 68], .92 + h * .14)) } }); else put(mx, my, id, (c, k) => { const m = makePen({ id, x: mx, y: my, angle: a, scale: 1 }, k), col = mul(STONE, .93 + h * .12), H = w.kind === 'town' ? 16 : 4; m.box(0, 0, L + .3, w.kind === 'town' ? 9 : 2.6, 0, H, col); if (w.kind === 'town') for (const s of [-1, 1]) m.box(0, s * 3.8, L * .5, 1.4, H, H + 2.4, mul(STONE, 1.05)) })
      }
    })
    for (const [i, g] of w.gates.entries()) put(g.x, g.y, `g${w.id}${i}`, (c, k) => { const m = makePen({ id: 'gate', x: g.x, y: g.y, angle: 0, scale: 1 }, k); if (w.kind === 'town') { m.drum(0, 0, 6.6, 0, 22, STONE); m.cone(0, 0, 7.8, 22, 32, [184, 84, 60]) } else m.box(0, 0, 2.4, 2.4, 0, 12, [150, 102, 62]) })
  }
  return out
}
/** Everything that stands up, from the top of the map to the bottom. */
function* standing(c: Ctx, scene: Standing, view: DrawView, rect: Box, direct: boolean): Steps<void> {
  const list = wallPieces(scene, view, rect).map((w) => ({ y: w.y, id: w.id, draw: () => { const k = pen(c, view); w.draw(c, k); k.done() } })), low = growBox(rect, 6), reach = (box: Box, tall: number) => box[0] < low[2] && box[2] > low[0] && box[1] - tall * LEAN < low[3] && box[3] > low[1]
  for (const o of scene.objects) if (reach(o.box, o.height + 8)) list.push({ y: o.row.id === 'landing' || o.row.id === 'weir' ? -1e6 : o.y, id: o.id, draw: () => drawObject(c, o, view) })
  for (const b of scene.buildings) if (reach(growBox(b.box, 3), b.height.ridge + 26)) list.push({ y: b.y, id: b.id, draw: () => direct ? drawBuilding(c, b, view) : put(c, stamp('storybook', b.sig, [b.box[0] - 4, b.box[1] - (b.height.ridge + 26) * LEAN - 3, b.box[2] + 6, b.box[3] + 4], view, (g) => drawBuilding(g, b, view)), view) })
  for (const t of scene.trees) if (reach([t.x - t.r - 2, t.y - t.r, t.x + t.r + 2, t.y + t.r], t.r * 5)) list.push({ y: t.y, id: t.id, draw: () => drawTree(c, t, view) })
  for (const t of scene.shrubs) if (reach([t.x - t.r - 2, t.y - t.r, t.x + t.r + 2, t.y + t.r], 6)) list.push({ y: t.y, id: t.id, draw: () => drawTree(c, { ...t, kind: 'shrub', v: 0 }, view) })
  list.sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1)); let n = 0; for (const t of list) { t.draw(); if (++n % 6 === 0) yield }
}
function shade(sh: ShadowLayers, view: DrawView) { const m = shadowMask(sh, view, 'b'), g = m.getContext('2d')!; g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgb(86,74,40)'; g.fillRect(0, 0, m.width, m.height); return m }
export function* paint(c: Ctx, scene: Scene, view: DrawView): Steps<void> {
  const rect = rectOf(view), wide = growBox(rect, 24), g = yield* groundOf('storybook', scene.size, LAND, land)
  c.save(); toWorldSpace(c, view); c.beginPath(); c.rect(0, 0, ...scene.size); c.clip(); layGround(c, g); yield; paintTufts(c, scene, view, rect); yield
  for (const f of scene.fields) if (inRectBox(growBox(f.box, 3), rect)) { yield* paintField(c, f, view, rect); yield }
  const wood = scene.trees.filter((t) => t.wood && t.x > wide[0] - 8 && t.x < wide[2] + 8 && t.y > wide[1] - 8 && t.y < wide[3] + 8); if (wood.length) { c.fillStyle = 'rgb(112,144,74)'; c.beginPath(); for (const t of wood) { c.moveTo(t.x + t.r + 2, t.y); c.arc(t.x, t.y, t.r + 2, 0, TAU) } c.fill('nonzero'); yield }
  yield* paintBanks(c, scene, view, rect); paintPaths(c, scene, rect); yield* paintRoads(c, scene, view, rect); yield* paintWater(c, scene, view, rect); yield* paintSquares(c, scene, view, rect)
  for (const x of scene.crossings) if (x.kind === 'ford' && inRectBox(growBox(x.box, 8), rect)) paintFord(c, x, scene, view, rect); yield
  const sh = makeLayer(view, .5); yield* castAll(sh, scene, view); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = .34; pour(c, shade(sh, view)); c.restore(); yield
  for (const x of scene.crossings) if (x.kind !== 'ford' && inRectBox(growBox(x.box, 8), rect)) { paintBridge(c, x, view); yield }
  yield* standing(c, scene, view, rect, false); c.restore()
}
export function layers(scene: Standing, view: DrawView): Layer[] {
  const sh = makeLayer(view, .5); drain(castAll(sh, scene, view)); const cv = makeCanvas(Math.round(view.width * view.dpr), Math.round(view.height * view.dpr)), g = cv.getContext('2d')!; g.globalAlpha = .34; pour(g, shade(sh, view)); g.globalAlpha = 1
  toWorldSpace(g, view); drain(standing(g, scene, view, rectOf(view), true)); return [{ cv, op: 'source-over', alpha: 1, pad: 0, size: 1 }]
}
export const DRAFT: DraftLook = { bank: rgb(EDGE), sand: rgb(SAND), water: rgb(SEA[2][1]), land: rgb(hex('#bccb72')), edge: (k) => k === 'path' ? 'rgb(170,136,84)' : rgb(EDGE), body: (k) => rgb(ROAD[k]), field: (crop) => crop === 'square' ? '#d9c69a' : crop === 'yard' ? '#d8bb80' : rgb((LEAF[crop] ?? TONES[crop])[0], .85), wood: 'rgba(98,140,70,.7)', wall: (k) => k === 'hedge' ? 'rgb(112,160,70)' : k === 'fence' || k === 'palisade' ? 'rgb(160,112,68)' : rgb(STONE) }
export const TYPE: Lettering = { ink: 'rgb(58,34,20)', halo: 'rgba(252,242,210,.96)', water: 'rgb(28,84,116)', waterHalo: 'rgba(214,240,244,.75)', road: 'rgb(92,58,32)', roadHalo: 'rgba(250,238,200,.85)', lean: LEAN, font: 'Georgia, "Times New Roman", serif', weight: 700 }
export const PAPER = '#6d7a45'

