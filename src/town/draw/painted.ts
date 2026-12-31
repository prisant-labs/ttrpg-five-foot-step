// Painted: the town from the air. Low sun from the upper left, soft violet shadows that show how tall things are, roofs of tile, slate, shingle and thatch,
// earth worn bare where people walk. The ground stays quieter than the roofs.
// paint() draws any part of the map, in small steps. What it draws at a place depends only on what stands near that place (see lay.ts).
import { drain, stream, clamp, lerp, rad, smoothstep, TAU, toLocal, polyCentroid, boundsOf, growBox, cellHash } from '../core/geometry'
import { CROPS } from '../core/kinds'
import { LIGHT, SUN, PAL, hex, mix, mul, rgb, frame, disc, polyPath, lineOf, grassTile, gritTile, grainTile, pavingPattern, worldPattern, makeCanvas } from './painted-kit'
import { drawRoof, drawDoor, drawGlow, rubble } from './painted-roofs'
import { paintTrees } from './painted-trees'
import { drawMarks } from './painted-marks'
import { makeLayer, castAll, applyShadows, shadowLayers, shadowOnRoof, REACH } from './painted-shadow'
import { toWorldSpace, rectOf, inRectBox, ringsPath, ringsLine, linePath, addLine, cells, roadShape, jointTip, along, band, sorted } from './lay'
import { contours } from '../core/grid'
import { makePen } from './pen'
import { DRAW } from './objects'
import { groundOf, layGround } from './ground'
import { stamp, put, pixelPattern, overlay } from './stamp'
import type { BuiltBuilding, FieldPart, ObjectModel, Scene } from '../core/scene'
import type { FieldSpan } from '../core/scene'
import type { Crossing, RoadNet } from '../core/roads'
import type { Box, Crop, Point, RoadKind, Steps } from '../core/types'
import type { CellNumbers, Ctx, DraftLook, DrawView, Layer, Lettering, LineRun, Path, Rgb, Standing, StylePen } from './types'

const WATERS: [depth: number, col: Rgb][] = ([[0, '#8fb0a0'], [1.6, '#84a89b'], [3.4, '#769d96'], [5.4, '#69918f'], [7.8, '#5e8689'], [10.5, '#547b84'], [13.5, '#4c717e'], [17, '#466879']]as [number, string][]).map(([d, h]) => [d, hex(h)])
const SAND = hex('#c4b283'), MUD = hex('#82724e'), VERGE = [166, 140, 86]
const BODY: Record<RoadKind, Rgb> = { path: hex('#c3a978'), lane: hex('#c2a673'), highway: hex('#cdbb94'), street: hex('#b8ad92') }, EDGE: Record<RoadKind, Rgb> = { path: [138, 128, 80], lane: [128, 104, 66], highway: [122, 102, 70], street: [104, 88, 66] }

// ---- the ground --------------------------------------------------------------------------------------------------------
const GRASS = { g1: 150, g2: 41, g3: 10, g4: 19, dry: 260, wet: 190, fresh: 27, clump: 13, ochre: 17 }
/** Grass in broad soft patches of green, olive and dry straw. */
function grass(F: Record<keyof typeof GRASS, number>): Rgb {
  const v = F.g1 * .42 + F.g2 * .3 + F.g3 * .15 + F.g4 * .13
  let col = mix(PAL.grassDeep, PAL.grass, smoothstep(.22, .55, v)); col = mix(col, PAL.grassLit, smoothstep(.52, .8, v) * .8); col = mix(col, PAL.dry, smoothstep(.55, .8, F.dry) * .55); col = mix(col, PAL.grassDeep, smoothstep(.6, .85, F.wet) * .35)
  col = mix(col, [158, 168, 86], smoothstep(.58, .86, F.fresh) * .5); col = mix(col, PAL.grassDeep, smoothstep(.62, .9, F.clump) * .42); return mix(col, [172, 150, 92], smoothstep(.66, .9, F.ochre) * .42)
}
/** A crop with rows or plants. A square and a yard are not among them: they are drawn with the roads. */
type Growing = Exclude<Crop, 'square' | 'yard'>
/** A table of colours that is written as '#rrggbb' here, and turned into numbers on the next line. */
type Colours<K extends string> = Record<K, Rgb[]>
const TONES = {
  wheat: ['#cdb870', '#b99f58', '#e8d38a'], barley: ['#b4b46e', '#9aa458', '#d2d08a'], flax: ['#8da58a', '#7a977f', '#a9b8d8'], fallow: ['#9a8058', '#846a46', '#b09a70'], pasture: ['#8fa65c', '#7c9650', '#a9ba6c'],
  meadow: ['#9aae62', '#88a058', '#e9e0b0'], beans: ['#6f8f4e', '#5c7c42', '#8aa860'], orchard: ['#86a05a', '#738f4e', '#9db566'], veg: ['#6c5236', '#58422c', '#92ac58'], herbs: ['#75603f', '#5f4d33', '#b2a8c8'],
} as object as Colours<Growing>
for (const k of Object.keys(TONES) as Growing[]) TONES[k] = (TONES[k] as object as string[]).map(hex)
// Vegetables and herbs are small plants on dark soil. From far off the leaves run together and hide the soil, so the bed is the colour of its leaves, and the
// soil comes through as the view comes nearer: leaves, the shade between the rows, and the colour that stands out.
const LEAF = { veg: ['#84975a', '#6d8249', '#8a5a50'], herbs: ['#7f8d6e', '#69785c', '#96809f'] } as object as Partial<Colours<Crop>>, PLANTS = .9
for (const k of Object.keys(LEAF) as Crop[]) LEAF[k] = (LEAF[k] as object as string[]).map(hex)
/** How big a field is and where its middle is, for the rows that run through it. */
const span = (f: FieldPart): FieldSpan => f.span ??= (() => { const [cx, cy] = polyCentroid(f.area), R = Math.max(...f.area.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) + 4; return { x: cx, y: cy, R, angle: f.rows } })()
function* paintField(c: Ctx, f: FieldPart, view: DrawView, rect: Box): Steps<void> {
  const s = view.scale, leaf = LEAF[f.crop], soil = smoothstep(PLANTS, 2.6, s), [a, b, mark] = leaf ? TONES[f.crop as Growing].map((q, i) => i < 2 ? mix(leaf[i], q, soil) : q) : TONES[f.crop as Growing], fr = span(f), small = f.box[2] - f.box[0] < 90 && f.box[3] - f.box[1] < 90, r = Math.max(fr.R, 1)
  polyPath(c, f.area); c.fillStyle = rgb(a, .95); c.fill(); c.save(); c.clip()
  // the rows that reach into the picture
  const cs = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]].map((p) => toLocal(fr, ...p as Point)), v0 = Math.max(-r, Math.min(...cs.map((p) => p[1]))), v1 = Math.min(r, Math.max(...cs.map((p) => p[1]))), u0 = Math.max(-r, Math.min(...cs.map((p) => p[0]))), u1 = Math.min(r, Math.max(...cs.map((p) => p[0])))
  c.translate(fr.x, fr.y); c.rotate(rad(fr.angle))
  const bed = f.crop === 'veg' || f.crop === 'herbs' || (small && (f.crop === 'beans' || f.crop === 'flax')), sp = bed && !(leaf && s <= PLANTS) ? 2.4 : Math.max(f.crop === 'fallow' ? 4.2 : 3.4, 4.6 / s), k0 = Math.floor(v0 / sp), k1 = Math.ceil(v1 / sp)
  if (CROPS[f.crop].ground === 'grass') {
    c.fillStyle = rgb(b, .32); for (let k = k0; k <= k1; k++) if (k % 3 === 0) c.fillRect(-r, k * sp, r * 2, sp * 1.4)
    const g = 5; for (let j = Math.floor(v0 / g); j <= v1 / g; j++) for (let i = Math.floor(u0 / g); i <= u1 / g; i++) { const h = cellHash(i, j, 71); if (h > .5) continue; const x = (i + cellHash(i, j, 72)) * g, y = (j + cellHash(i, j, 73)) * g; c.fillStyle = f.crop === 'meadow' && h < .16 ? rgb([[232, 216, 150], [214, 150, 170], [240, 236, 220]][Math.floor(h * 18.7)], .85) : rgb(mark, .5); disc(c, x, y, .45 + h * .7) }
  } else {
    c.fillStyle = rgb(b, .82); for (let k = k0; k <= k1; k++) c.fillRect(-r, k * sp, r * 2, sp * .46)
    if (!bed) { c.fillStyle = rgb(mark, .28); for (let k = k0; k <= k1; k++) c.fillRect(-r, (k + .6) * sp, r * 2, Math.max(.35, 1.1 / s)) }
    else if (leaf && s <= PLANTS) { c.fillStyle = rgb(leaf[2], .5); for (let k = k0; k <= k1; k++) if (k % 2 === 0) c.fillRect(-r, (k + .55) * sp, r * 2, sp * .3) }
    else if (s > PLANTS) {
      yield
      const du = f.crop === 'veg' ? 2 : f.crop === 'beans' ? 2.4 : 1.4
      for (let j = k0; j <= k1; j++) for (let i = Math.floor(u0 / du); i <= u1 / du; i++) {
        const h = cellHash(i, j, 81), x = (i + .5 + (h - .5) * .4) * du, y = (j + .72 + (cellHash(i, j, 82) - .5) * .2) * sp
        if (f.crop === 'veg') { c.fillStyle = h < .16 ? 'rgb(138,68,78)' : rgb([[132, 168, 92], [104, 144, 76], [158, 184, 110]][Math.floor(h * 2.99)]); disc(c, x, y, .85 + h * .3); if (s > 2) { c.fillStyle = 'rgba(255,255,220,.25)'; disc(c, x - .25, y - .25, .35) } } else if (f.crop === 'herbs') { c.fillStyle = rgb([[110, 140, 96], [138, 152, 104], [96, 124, 88], [150, 128, 168]][Math.floor(h * 3.99)]); disc(c, x, y, .6 + h * .45) } else if (f.crop === 'beans') { c.fillStyle = 'rgb(96,128,60)'; disc(c, x, y, 1.05); c.fillStyle = 'rgb(84,58,36)'; disc(c, x, y, .3) } else { c.fillStyle = 'rgb(112,150,124)'; disc(c, x, y, .62); if (h < .35) { c.fillStyle = 'rgb(154,176,224)'; disc(c, x, y, .28) } }
      }
    }
  }
  c.restore(); polyPath(c, f.area); c.lineJoin = 'round'; c.strokeStyle = bed ? 'rgba(66,48,30,.6)' : 'rgba(60,66,36,.34)'; c.lineWidth = Math.max(bed ? .7 : 1, 1.4 / s); c.stroke()
}

// ---- water -------------------------------------------------------------------------------------------------------------
function* paintBanks(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const W = scene.water; if (W.empty) return
  for (const [d, col] of [[-8, rgb(SAND, .3)], [-6.2, rgb(SAND, .42)], [-4.4, rgb(SAND, .85)], [-1.7, rgb(MUD)]] as [number, string][]) { ringsPath(c, W.ringsAt(d), rect); c.fillStyle = col; c.fill('evenodd'); yield }
  cells(growBox(rect, 10), 8, 101, (x, y, h) => {   // shingle and reeds along the bank
    const d = W.depth(x, y); if (d > -.6 || d < -5.5 || scene.roadDist(x, y) < 3 || h(0) > .62) return
    if (h(0) < .3) { c.fillStyle = rgb(mix(SAND, [236, 224, 180], h(1) * .6), .85); c.beginPath(); c.ellipse(x, y, 2 + h(2) * 3, 1.1 + h(3) * 1.2, h(4) * 3, 0, TAU); c.fill(); return }
    c.strokeStyle = rgb([[84, 110, 60], [108, 128, 70], [66, 92, 56]][Math.floor(h(1) * 2.99)], .9); c.lineWidth = Math.max(.3, .9 / view.scale); c.lineCap = 'round'; c.beginPath()
    for (let i = 0; i < 8; i++) { const a = h(5 + i) * TAU, q = h(15 + i) * 2.2, bx = x + Math.cos(a) * q, by = y + Math.sin(a) * q; c.moveTo(bx, by); c.lineTo(bx + (h(25 + i) - .5) * 2, by - 2 - h(35 + i) * 2.2) } c.stroke()
  })
}
function* paintWater(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const W = scene.water, s = view.scale; if (W.empty) return
  for (const [d, col] of WATERS) { ringsPath(c, W.ringsAt(d), rect); c.fillStyle = rgb(col); c.fill('evenodd'); yield }
  // the edge: a bright line where the bank catches the sun, a soft dark one under it
  c.lineJoin = 'round'; ringsLine(c, W.ringsAt(2.2), rect); c.strokeStyle = 'rgba(30,70,84,.16)'; c.lineWidth = 2; c.stroke(); ringsLine(c, W.ringsAt(.5), rect); c.strokeStyle = 'rgba(232,246,226,.4)'; c.lineWidth = Math.max(.45, 1 / s); c.stroke(); yield
  // the current: short strokes that follow it, and sparks of sun. In a still lake they lie level
  c.lineCap = 'round'; let n = 0
  const marks: [x: number, y: number, h: CellNumbers][] = []; cells(growBox(rect, 14), 11, 201, (x, y, h) => { if (h(0) < .8) marks.push([x, y, h]) })
  for (const [x, y, h] of marks) {
    const d = W.depth(x, y); if (d < 2.6) continue
    const f = W.flow(x, y), a = f ?? 0, l = (f === null ? 2.5 : 4) + h(1) * (f === null ? 3 : 8), ca = Math.cos(a), sa = Math.sin(a), bright = h(2) < .5
    if (W.depth(x + ca * l / 2, y + sa * l / 2) > 2 && W.depth(x - ca * l / 2, y - sa * l / 2) > 2) { c.strokeStyle = bright ? 'rgba(214,234,222,.26)' : 'rgba(38,70,92,.2)'; c.lineWidth = Math.max(.5, .9 + h(3) * .8); c.beginPath(); c.moveTo(x - ca * l / 2, y - sa * l / 2); c.lineTo(x + ca * l / 2, y + sa * l / 2); c.stroke() }
    if (h(4) < .5) { const u = x + (h(5) - .5) * 6, v = y + (h(6) - .5) * 6; if (W.depth(u, v) > 1.5) { c.strokeStyle = `rgba(255,250,226,${(.35 + h(7) * .4).toFixed(2)})`; c.lineWidth = Math.max(.4, .9 / s); c.beginPath(); c.moveTo(u, v); c.lineTo(u + ca * (1.2 + h(8) * 2), v + sa * (1.2 + h(8) * 2)); c.stroke() } }
    if (++n % 60 === 0) yield
  }
}

// ---- roads -------------------------------------------------------------------------------------------------------------
const gravel = (c: Ctx) => worldPattern(c, gritTile('gravel', hex('#f0e8cc'), hex('#7b6b50'), 4200)), earth = (c: Ctx) => worldPattern(c, gritTile('road', hex('#e9dcb4'), hex('#6f5a38')))
const surface = (c: Ctx, kind: RoadKind, view: DrawView) => kind === 'street' ? pavingPattern(c, view, hex('#c6b99a'), 'street') : kind === 'highway' ? gravel(c) : earth(c)
/** Wear: bare earth under the eaves, trodden ground at the doors, footpaths to the nearest road. */
function* paintWorn(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  c.lineCap = c.lineJoin = 'round'; let n = 0
  for (const p of scene.paths) {
    if (!inRectBox(p.box, rect)) continue
    for (const [g, a] of [[3.4, .1], [2.2, .13], [1.2, .17]]) { polyPath(c, p.b.corners); c.lineWidth = g * 2; c.strokeStyle = `rgba(172,142,92,${a})`; c.stroke() }
    const t = p.spot, R = t.r * (t.big ? 2 : 1.4), g = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, R); g.addColorStop(0, 'rgba(184,154,98,.8)'); g.addColorStop(.6, 'rgba(184,154,98,.45)'); g.addColorStop(1, 'rgba(176,148,96,0)'); c.fillStyle = g; disc(c, t.x, t.y, R)
    if (p.pts) for (const [col, w] of [['rgba(160,132,86,.24)', p.w + 3.2], ['rgba(190,162,108,.78)', p.w], ['rgba(214,194,140,.32)', p.w * .45]] as [string, number][]) { lineOf(c, p.pts); c.strokeStyle = col; c.lineWidth = w; c.stroke() }
    if (++n % 20 === 0) yield
  }
}
/** The roads, layer by layer over all of them at once: every verge, then every edge, then the surfaces from the least road to the greatest. A join therefore has no line across it. */
function* paintRoads(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  const s = view.scale, R = scene.roads, list = R.order.filter((r) => inRectBox(growBox(r.box, r.hw + 12), rect)); if (!list.length) return
  R.verge ??= new Map()
  for (const [d, a] of [[5.5, .12], [3.2, .17], [1.6, .28]]) { if (!R.verge.has(d)) { R.verge.set(d, vergeOf(R, d)); yield } ringsPath(c, R.verge.get(d)!, rect); c.fillStyle = `rgba(${VERGE},${a})`; c.fill('nonzero') }
  yield
  c.lineCap = c.lineJoin = 'round'
  for (const r of list) { c.strokeStyle = rgb(EDGE[r.kind], r.kind === 'path' ? .35 : 1); roadShape(c, r, r.kind === 'path' ? 1.2 : 1.8, rect) }
  yield
  for (const r of list) {
    c.strokeStyle = rgb(BODY[r.kind]); roadShape(c, r, 0, rect); c.strokeStyle = surface(c, r.kind, view); roadShape(c, r, 0, rect)
    // where one kind runs on into another, the two surfaces fade into one another
    for (const e of ['start', 'end'] as const) { const o = r.ends[e]; if (!o || o.kind === r.kind) continue; const q = R.byId.get(o.with)!; if (q.level > r.level) continue; const L = e === 'end' ? r.line : r.line.slice().reverse(), H = e === 'end' ? r.half : r.half.slice().reverse(), n = L.length, K = Math.min(12, n - 1); c.lineCap = 'butt'; for (let i = 0; i < K; i++) { const p = L[n - 2 - i], w = L[n - 1 - i]; if (!inRectBox([Math.min(p[0], w[0]) - 20, Math.min(p[1], w[1]) - 20, Math.max(p[0], w[0]) + 20, Math.max(p[1], w[1]) + 20], rect)) continue; c.globalAlpha = 1 - smoothstep(0, 1, (i + .5) / K); c.lineWidth = H[n - 1 - i] * 2; c.beginPath(); c.moveTo(...p); c.lineTo(...w); c.strokeStyle = rgb(BODY[q.kind]); c.stroke(); c.strokeStyle = surface(c, q.kind, view); c.stroke() } c.globalAlpha = 1
      // the rounded end of this road lies on the other one: lay that one's surface over it again
      const back = q.ends.start?.with !== r.id, J = Math.ceil(r.hw / 2) + 3, M = (back ? q.line.slice().reverse() : q.line).slice(0, J), Q = (back ? q.half.slice().reverse() : q.half).slice(0, J)
      if (inRectBox(growBox(boundsOf(M), 24), rect)) { polyPath(c, band(M, Q, .9).ring); c.fillStyle = rgb(EDGE[q.kind]); c.fill(); polyPath(c, band(M, Q).ring); c.fillStyle = rgb(BODY[q.kind]); c.fill(); c.fillStyle = surface(c, q.kind, view); c.fill(); const tip = jointTip(r, e); if (tip) { polyPath(c, tip); c.fillStyle = rgb(BODY[q.kind]); c.fill(); c.fillStyle = surface(c, q.kind, view); c.fill() } }
      c.lineCap = 'round' }
    yield
  }
  for (const r of list) {
    const lines = (off: number, col: string, w: number, mouths = false, dash: number[] | null = null) => { c.strokeStyle = col; c.lineWidth = w; if (dash) c.setLineDash(dash); for (const run of r.side(off, mouths)) { if (dash) { c.beginPath(); run.line.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineDashOffset = run.s } else linePath(c, run.line, rect); c.stroke() } if (dash) { c.setLineDash([]); c.lineDashOffset = 0 } }
    c.lineCap = 'round'
    if (r.kind === 'street') { for (const g of [-1, 1]) { lines(g * (r.hw - .1), 'rgba(84,68,50,.55)', .5, true); lines(g * (r.hw - .75), 'rgb(214,205,180)', 1.05, true) } if (s > 2.4) for (const g of [-1, 1]) { c.strokeStyle = 'rgba(90,76,60,.5)'; c.lineWidth = .22; c.beginPath(); along(r.side(g * (r.hw - .75), true), 3, rect, (x, y, a) => { c.moveTo(x - Math.sin(a) * .5, y + Math.cos(a) * .5); c.lineTo(x + Math.sin(a) * .5, y - Math.cos(a) * .5) }); c.stroke() } }
    if (r.kind === 'lane') { for (const g of [-1, 1]) lines(g * r.width * .22, 'rgba(110,84,50,.38)', 1.4); lines(0, 'rgba(124,142,74,.42)', 1.3, false, [7, 5, 3, 6, 11, 4]) }
    if (r.kind === 'highway') {
      for (const g of [-1, 1]) for (const o of [.13, .33]) lines(g * r.width * o, 'rgba(120,98,66,.26)', 1.7)
      lines(0, 'rgba(250,242,216,.2)', r.width * .1)
      for (const g of [-1, 1]) along(r.side(g * (r.hw - .3), true), 3.4, rect, (x, y, a, k) => { const h = cellHash(k, r.n, 5), w = .95 + h * .5; c.fillStyle = 'rgba(70,56,44,.5)'; c.beginPath(); c.ellipse(x + .3, y + .35, w + .15, .85, a, 0, TAU); c.fill(); c.fillStyle = rgb(mul([198, 190, 170], .88 + h * .2)); c.beginPath(); c.ellipse(x, y, w, .75, a, 0, TAU); c.fill(); if (s > 2) { c.fillStyle = 'rgba(255,248,224,.4)'; c.beginPath(); c.ellipse(x - .2, y - .22, w * .5, .3, a, 0, TAU); c.fill() } })
    }
    yield
  }
}
const vergeOf = (R: RoadNet, d: number) => contours(R.grid!, d)
function* paintSquares(c: Ctx, scene: Scene, view: DrawView, rect: Box): Steps<void> {
  for (const q of scene.squares) {
    if (!inRectBox(growBox(q.box, 10), rect)) continue
    const paved = q.crop === 'square'; c.lineJoin = c.lineCap = 'round'
    for (const [col, w] of [[`rgba(${VERGE},.2)`, 11], [`rgba(${VERGE},.3)`, 6], [paved ? rgb(EDGE.street) : 'rgba(120,96,60,.6)', paved ? 2 : 1.6]] as [string, number][]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (const run of q.rims!) addLine(c, run, rect); c.stroke() }
    polyPath(c, q.area); c.fillStyle = paved ? rgb(hex('#c6b998')) : rgb(hex('#bfa273')); c.fill(); c.fillStyle = paved ? pavingPattern(c, view, hex('#d0c19c'), 'plaza') : earth(c); c.fill()
    if (paved) { c.save(); polyPath(c, q.area); c.clip(); c.beginPath(); for (const run of q.rims!) addLine(c, run, rect); c.strokeStyle = 'rgba(100,84,62,.4)'; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = 'rgb(214,205,180)'; c.lineWidth = 2.5; c.stroke(); c.restore() }
    yield
  }
}

// ---- bridges and fords ---------------------------------------------------------------------------------------------------
function paintFord(c: Ctx, x: Crossing, scene: Scene, view: DrawView, rect: Box) {
  const s = view.scale, r = stream('ford:' + x.id)
  c.save(); ringsPath(c, scene.water.ringsAt(.3), rect); c.clip('evenodd'); c.lineCap = 'butt'; c.lineJoin = 'round'
  for (const [col, w] of [['rgba(190,226,214,.3)', 9], [rgb([176, 160, 118], .8), 0], ['rgba(206,192,146,.6)', -2.6], ['rgba(140,204,192,.4)', 3]] as [string, number][]) { lineOf(c, x.line); c.strokeStyle = col; c.lineWidth = x.hw * 2 + w; c.stroke() }
  const B = band(x.line, x.half, 0, x.corners), n = x.line.length
  for (let i = 0; i < x.length * x.hw * .3; i++) { const k = Math.floor(r() * n), t = r(), [ax, ay] = B.left[k], [bx, by] = B.right[k]; c.fillStyle = rgb(mul([160, 150, 128], .7 + r() * .5), .8); c.beginPath(); c.ellipse(lerp(ax, bx, t), lerp(ay, by, t), .5 + r() * .9, .4 + r() * .5, r() * 3, 0, TAU); c.fill() }
  const up = band(x.line, x.half, 1.4, x.corners), side = Math.sin(x.flow) * (up.left[n >> 1][1] - x.y) + Math.cos(x.flow) * (up.left[n >> 1][0] - x.x) < 0 ? up.left : up.right
  c.strokeStyle = 'rgba(244,252,246,.6)'; c.lineWidth = Math.max(.35, .8 / s); c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 12; i++) { const p = (side === up.left ? up.right : up.left)[Math.floor(r() * n)], l = 2 + r() * 4; c.moveTo(p[0], p[1]); c.lineTo(p[0] + Math.cos(x.flow) * l, p[1] + Math.sin(x.flow) * l) } c.stroke()
  for (let i = 1; i < n; i += 3) { const [px, py] = side[i], w = 1.1 + r() * .5; c.fillStyle = 'rgba(30,50,60,.35)'; c.beginPath(); c.ellipse(px + .4, py + .5, w, w * .75, 0, 0, TAU); c.fill(); c.fillStyle = rgb([146, 142, 130]); c.beginPath(); c.ellipse(px, py, w, w * .75, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,248,226,.5)'; c.beginPath(); c.ellipse(px - .3, py - .3, w * .5, w * .3, 0, 0, TAU); c.fill() }
  c.restore()
}
function paintBridge(c: Ctx, x: Crossing, scene: Scene, view: DrawView) {
  const s = view.scale, r = stream('bridge:' + x.id), B = band(x.line, x.half, x.kind === 'stone' ? .9 : .3, x.corners), n = x.line.length, at = (u: number) => { const k = clamp(Math.round(u / x.length * (n - 1)), 0, n - 1); return { p: x.line[k], l: B.left[k], r: B.right[k] } }
  const dn = (e: { p: Point; l: Point }) => (e.l[0] - e.p[0]) * Math.cos(x.flow) + (e.l[1] - e.p[1]) * Math.sin(x.flow) > 0, foam = (px: number, py: number, k: number) => { for (let i = 0; i < k; i++) { c.fillStyle = `rgba(252,253,248,${(.4 + r() * .45).toFixed(2)})`; const d = r() * 8, o = (r() - .5) * 4; disc(c, px + Math.cos(x.flow) * d - Math.sin(x.flow) * o, py + Math.sin(x.flow) * d + Math.cos(x.flow) * o, .3 + r() * .6) } }
  c.lineJoin = 'round'; c.lineCap = 'butt'; const pad = (x.length - x.water) / 2
  if (x.kind === 'stone') {
    const na = Math.max(1, Math.round(x.water / 15))
    for (let i = 1; i < na; i++) { const e = at(pad + x.water * i / na), t = [e.l[0] - e.r[0], e.l[1] - e.r[1]], l = Math.hypot(...t) || 1, nx = t[0] / l, ny = t[1] / l; for (const [q, g] of [[e.l, 1], [e.r, -1]] as [Point, number][]) { c.fillStyle = rgb([158, 151, 134]); c.beginPath(); c.moveTo(q[0] - ny * 2.2, q[1] + nx * 2.2); c.lineTo(q[0] + ny * 2.2, q[1] - nx * 2.2); c.lineTo(q[0] + nx * g * 3.6, q[1] + ny * g * 3.6); c.closePath(); c.fill(); c.strokeStyle = 'rgba(30,24,20,.5)'; c.lineWidth = Math.max(.3, .8 / s); c.stroke() } const d = dn(e) ? e.l : e.r; foam(d[0], d[1], 12) }
    for (let i = 0; i < na; i++) { const e = at(pad + x.water * (i + .5) / na), q = dn(e) ? e.l : e.r; c.fillStyle = 'rgba(10,30,42,.5)'; c.beginPath(); c.ellipse(q[0], q[1], x.water / na * .36, 2.4, Math.atan2(e.l[0] - e.r[0], -(e.l[1] - e.r[1])), 0, TAU); c.fill() }
    polyPath(c, B.ring); c.fillStyle = rgb([164, 156, 138]); c.fill(); c.strokeStyle = 'rgba(30,24,20,.65)'; c.lineWidth = Math.max(.5, 1 / s); c.stroke()
    lineOf(c, x.line); c.lineWidth = x.hw * 2 - 1.2; c.strokeStyle = rgb(BODY.street); c.stroke(); c.strokeStyle = pavingPattern(c, view, hex('#bdb297'), 'bridge'); c.stroke()
    const P = band(x.line, x.half, -.1, x.corners); for (const e of [P.left, P.right]) { lineOf(c, e); c.strokeStyle = 'rgba(40,32,28,.55)'; c.lineWidth = 2.1; c.stroke(); c.strokeStyle = rgb([190, 182, 162]); c.lineWidth = 1.5; c.stroke(); c.save(); c.translate(LIGHT.x * .35, LIGHT.y * .35); c.strokeStyle = 'rgba(255,248,222,.55)'; c.lineWidth = .4; c.stroke(); c.restore(); if (s > 2) { c.strokeStyle = 'rgba(40,30,26,.5)'; c.lineWidth = .25; c.beginPath(); for (let i = 1; i < e.length - 1; i += 2) { const [ax, ay] = e[i], a = Math.atan2(e[i + 1][1] - ay, e[i + 1][0] - ax); c.moveTo(ax - Math.sin(a) * .7, ay + Math.cos(a) * .7); c.lineTo(ax + Math.sin(a) * .7, ay - Math.cos(a) * .7) } c.stroke() } }
    for (const q of [B.left[0], B.right[0], B.left.at(-1)!, B.right.at(-1)!]) { c.fillStyle = 'rgba(40,32,28,.5)'; disc(c, q[0] + .3, q[1] + .4, 1.6); c.fillStyle = rgb([198, 190, 170]); disc(c, q[0], q[1], 1.4) }
    return
  }
  // timber: piles, planks laid across, rails with posts
  for (let u = pad; u <= x.length - pad; u += 7) { const e = at(u); for (const q of [e.l, e.r]) { c.fillStyle = rgb([66, 50, 36]); disc(c, q[0], q[1], 1) } }
  polyPath(c, B.ring); c.fillStyle = rgb([104, 78, 52]); c.fill(); c.strokeStyle = 'rgba(30,22,16,.6)'; c.lineWidth = Math.max(.4, .9 / s); c.stroke()
  c.save(); polyPath(c, B.ring); c.clip()
  for (let i = 1; i < n; i++) for (const t of [.25, .75]) { const a = [lerp(B.left[i - 1][0], B.left[i][0], t), lerp(B.left[i - 1][1], B.left[i][1], t)] as Point, b = [lerp(B.right[i - 1][0], B.right[i][0], t), lerp(B.right[i - 1][1], B.right[i][1], t)] as Point; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = rgb(mul([148, 112, 74], .82 + r() * .3)); c.lineWidth = .86 * x.length / (n - 1) / 2 * 1.02; c.stroke() }
  c.restore()
  for (const e of [B.left, B.right]) { lineOf(c, e); c.strokeStyle = rgb([84, 62, 42]); c.lineWidth = .8; c.stroke(); for (let i = 0; i < n; i += 3) { c.fillStyle = rgb([58, 42, 30]); disc(c, e[i][0], e[i][1], .62); c.fillStyle = 'rgba(255,240,200,.4)'; disc(c, e[i][0] - .15, e[i][1] - .15, .28) } }
}

// ---- walls, fences and hedges -----------------------------------------------------------------------------------------------
function* paintWalls(c: Ctx, scene: Standing, view: DrawView, rect: Box, hedges: boolean): Steps<void> {
  const s = view.scale
  for (const w of scene.walls) {
    if ((w.kind === 'hedge') !== hedges || !inRectBox(growBox(w.box, 4), rect)) continue
    const path = () => { c.beginPath(); for (const run of w.runs) addLine(c, run, rect) }, line = (col: string, lw: number, dx = 0) => { path(); c.save(); c.translate(dx * SUN.dx, dx * SUN.dy); c.strokeStyle = col; c.lineWidth = lw; c.stroke(); c.restore() }
    c.lineCap = w.kind === 'town' ? 'butt' : 'round'; c.lineJoin = 'round'; const runs: LineRun[] = w.runs.map((l) => ({ line: l }))
    if (w.kind === 'hedge') {
      const pts: [x: number, y: number, R: number][] = []; along(runs, 2, growBox(rect, 4), (x, y, a, k) => pts.push([x + (cellHash(k, 1, 31) - .5) * .8, y + (cellHash(k, 2, 31) - .5) * .8, 1.45 + cellHash(k, 3, 31) * .9]))
      for (const [col, d, f] of [[rgb(mix(mul([66, 104, 52], .6), [60, 70, 120], .15)), 0, 1], [rgb([84, 124, 58]), .35, .78], ['rgba(128,158,80,.75)', .7, .38]] as [string, number, number][]) { c.fillStyle = col; for (const [x, y, R] of pts) disc(c, x + LIGHT.x * d, y + LIGHT.y * d, R * f) }
    } else if (w.kind === 'fence') { line('rgba(36,26,20,.35)', Math.max(.7, 1.2 / s), .4); line(rgb([118, 88, 58]), Math.max(.5, 1 / s)); line('rgba(255,236,190,.35)', Math.max(.2, .4 / s)); c.fillStyle = rgb([70, 50, 34]); along(runs, 4, rect, (x, y) => disc(c, x, y, Math.max(.4, .7 / s))) } else if (w.kind === 'stone') { line('rgba(30,24,20,.5)', 3, .7); line(rgb([176, 168, 148]), 2.4); line('rgba(255,246,214,.5)', .6, -.8); c.strokeStyle = 'rgba(40,32,26,.4)'; c.lineWidth = .22; c.beginPath(); along(runs, 1.8, rect, (x, y, a, k) => { const o = k % 2 ? .4 : 1.1; c.moveTo(x - Math.sin(a) * 1.1, y + Math.cos(a) * 1.1); c.lineTo(x + Math.sin(a) * o, y - Math.cos(a) * o) }); c.stroke() } else if (w.kind === 'palisade') { line('rgba(30,22,18,.5)', 2.4, .5); along(runs, 1.3, rect, (x, y, a, k) => { const h = cellHash(k, 7, 33); c.fillStyle = rgb(mul([128, 96, 62], .8 + h * .4)); disc(c, x, y, .92); c.fillStyle = 'rgba(255,236,190,.4)'; disc(c, x + LIGHT.x * .3, y + LIGHT.y * .3, .34) }) } else {
      line('rgba(28,22,20,.75)', 9.6); line(rgb([150, 142, 124]), 9); line(rgb([188, 178, 154]), 5.4); line('rgba(110,98,80,.35)', 5.4); line(rgb([196, 187, 163]), 4.8)
      for (const g of [-1, 1]) for (const run of runs) { const off = shift(run.line, g * 3.6); along([{ line: off }], 3, rect, (x, y, a, k) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = 'rgba(40,32,30,.45)'; c.fillRect(-.7, -.7, 1.9, 1.9); c.fillStyle = rgb(mul([206, 198, 176], .94 + cellHash(k, g + 2, 35) * .1)); c.fillRect(-.95, -.95, 1.8, 1.8); c.restore() }) }
      c.strokeStyle = 'rgba(80,68,56,.3)'; c.lineWidth = .25; c.beginPath(); along(runs, 2.6, rect, (x, y, a, k) => { const o = cellHash(k, 9, 35) * 2; c.moveTo(x - Math.sin(a) * 2.4, y + Math.cos(a) * 2.4); c.lineTo(x - Math.sin(a) * (2.4 - 2 - o), y + Math.cos(a) * (2.4 - 2 - o)) }); c.stroke()
    }
    for (const g of w.gates) { const R = w.kind === 'town' ? 6.4 : 1.9; c.fillStyle = 'rgba(28,22,20,.7)'; disc(c, g.x, g.y, R + .4); c.fillStyle = rgb(w.kind === 'town' ? [176, 167, 146] : [112, 82, 54]); disc(c, g.x, g.y, R); c.fillStyle = rgb(w.kind === 'town' ? [204, 195, 172] : [150, 114, 76]); disc(c, g.x + LIGHT.x * R * .12, g.y + LIGHT.y * R * .12, R * .7) }
    yield
  }
}
const shifted = new WeakMap<Point[], Map<number, Point[]>>()
function shift(line: Point[], d: number) { let m = shifted.get(line); if (!m) shifted.set(line, m = new Map()); if (!m.has(d)) m.set(d, line.map((p, i): Point => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * d, p[1] + (b[0] - a[0]) / l * d] })); return m.get(d)! }

// ---- buildings -----------------------------------------------------------------------------------------------------------
const STONE = hex('#a89f8c')
function drawTower(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const s = view.scale, r = stream('tower:' + b.id), L = b.length, D = b.depth, T = Math.min(3.4, Math.min(L, D) * .16)
  frame(c, b.x, b.y, b.angle, () => {
    c.fillStyle = rgb(mul(STONE, .5)); c.fillRect(-L / 2 - .4, -D / 2 - .4, L + .8, D + .8); c.fillStyle = rgb([150, 122, 84]); c.fillRect(-L / 2 + T, -D / 2 + T, L - T * 2, D - T * 2)
    c.fillStyle = 'rgba(40,26,20,.35)'; for (let u = -L / 2 + T; u < L / 2 - T; u += 1.6) c.fillRect(u, -D / 2 + T, .22, D - T * 2)
    c.fillStyle = 'rgba(30,20,40,.35)'; const a = rad(b.angle), lx = SUN.dx * Math.cos(a) + SUN.dy * Math.sin(a), ly = -SUN.dx * Math.sin(a) + SUN.dy * Math.cos(a); if (lx > 0) c.fillRect(-L / 2 + T, -D / 2 + T, 2.4 * lx, D - T * 2); else c.fillRect(L / 2 - T + 2.4 * lx, -D / 2 + T, -2.4 * lx, D - T * 2); if (ly > 0) c.fillRect(-L / 2 + T, -D / 2 + T, L - T * 2, 2.4 * ly); else c.fillRect(-L / 2 + T, D / 2 - T + 2.4 * ly, L - T * 2, -2.4 * ly)
    const block = (x: number, y: number, w: number, h: number, i: number) => { const up = i % 2 === 0, tone = mul(STONE, .9 + r() * .18); c.fillStyle = rgb(up ? mix(mul(tone, 1.16), [255, 232, 176], .4) : mix(mul(tone, .92), [255, 232, 176], .1)); c.fillRect(x, y, w + .05, h + .05) }
    const nu = Math.max(3, Math.round(L / 2.6) | 1), nv = Math.max(3, Math.round(D / 2.6) | 1)
    for (let i = 0; i < nu; i++) { block(-L / 2 + L * i / nu, -D / 2, L / nu, T, i); block(-L / 2 + L * i / nu, D / 2 - T, L / nu, T, i) } for (let i = 0; i < nv; i++) { block(-L / 2, -D / 2 + D * i / nv, T, D / nv, i); block(L / 2 - T, -D / 2 + D * i / nv, T, D / nv, i) }
    c.strokeStyle = 'rgba(26,20,22,.7)'; c.lineWidth = Math.max(.5, 1.2 / s); c.strokeRect(-L / 2, -D / 2, L, D); c.lineWidth = Math.max(.25, .7 / s); c.strokeRect(-L / 2 + T, -D / 2 + T, L - T * 2, D - T * 2)
    c.fillStyle = rgb([70, 52, 36]); c.fillRect(L * .12, D * .1, 3, 3); c.fillStyle = rgb([120, 90, 58]); c.fillRect(L * .12 + .3, D * .1 + .3, 2.4, 1.1)
  })
}
function drawRuin(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const s = view.scale, r = stream('ruin:' + b.id), L = b.length, D = b.depth, T = 2.2
  frame(c, b.x, b.y, b.angle, () => {
    c.fillStyle = 'rgba(120,104,78,.55)'; c.fillRect(-L / 2, -D / 2, L, D); c.fillStyle = 'rgba(92,112,62,.4)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse((r() - .5) * L * .8, (r() - .5) * D * .8, 2 + r() * 3, 1.4 + r() * 2, r() * 3, 0, TAU); c.fill() }
    for (const [x0, y0, dx, dy, len, miss] of [[-L / 2, -D / 2, 1, 0, L, .12], [-L / 2, -D / 2, 0, 1, D, .2], [L / 2 - T, -D / 2, 0, 1, D, .5], [-L / 2, D / 2 - T, 1, 0, L, .42]]) {
      const n = Math.max(3, Math.round(len / 2.6)); let gap = false
      for (let i = 0; i < n; i++) { if (r() < .4) gap = i > 0 && i < n - 1 && r() < miss * 1.7; const x = x0 + dx * len * i / n, y = y0 + dy * len * i / n; if (gap) { if (r() < .5) rubble(c, r, x + r() * 2, y + r() * 2, .8 + r() * .8); continue } const w = dx ? len / n : T, h = dy ? len / n : T; c.fillStyle = 'rgba(30,24,30,.4)'; c.fillRect(x + .3, y + .3, w + .2, h + .2); c.fillStyle = rgb(mix(mul(STONE, .9 + r() * .25), [255, 232, 176], .2)); c.fillRect(x, y, w + .05, h); c.fillStyle = 'rgba(255,248,220,.35)'; c.fillRect(x, y, w, .4); c.strokeStyle = 'rgba(40,30,26,.45)'; c.lineWidth = Math.max(.2, .6 / s); c.strokeRect(x, y, w, h) }
    }
    for (let i = 0; i < 12; i++) rubble(c, r, (r() - .5) * L * .9, (r() - .5) * D * .9, .6 + r() * 1.1)
  })
}
function drawBuilding(c: Ctx, b: BuiltBuilding, over: BuiltBuilding[] | null | undefined, view: DrawView) {
  if (b.use === 'tower') { drawTower(c, b, view); return } if (b.use === 'ruin') { drawRuin(c, b, view); return }
  drawRoof(c, b, view); shadowOnRoof(c, b, over, view); drawDoor(c, b, view); drawMarks(c, b, view)
  if (b.temple) { const q = b.depth * .3; frame(c, b.x, b.y, b.angle, () => { const x = -b.length / 2 + q, h = q * .85; c.fillStyle = 'rgba(28,20,30,.6)'; c.fillRect(x - h - .5, -h - .5, h * 2 + 1.2, h * 2 + 1.2); const P = [[-h, -h], [h, -h], [h, h], [-h, h]], a = rad(b.angle); P.forEach((p, i) => { const n = P[(i + 1) % 4], mx = (p[0] + n[0]) / 2, my = (p[1] + n[1]) / 2, lit = ((mx * Math.cos(a) - my * Math.sin(a)) * LIGHT.x + (mx * Math.sin(a) + my * Math.cos(a)) * LIGHT.y) / h; c.beginPath(); c.moveTo(x + p[0], p[1]); c.lineTo(x + n[0], n[1]); c.lineTo(x, 0); c.closePath(); c.fillStyle = rgb(mix(mix(mul([93, 107, 128], .62), [84, 88, 140], .2), mix([128, 142, 160], [255, 232, 176], .25), smoothstep(-.9, .9, lit))); c.fill() }); c.fillStyle = rgb([226, 196, 110]); disc(c, x, 0, .8) }) }
}
// ---- objects ---------------------------------------------------------------------------------------------------------------
/** The object pen of this style: things seen from above, lit from the upper left. */
export function pen(c: Ctx, view: DrawView): StylePen {
  const s = view.scale, lw = Math.max(.16, .6 / s), lit = (nx: number, ny: number) => clamp((nx * LIGHT.x + ny * LIGHT.y) * .9, -1, 1), path = (ring: Path) => polyPath(c, ring)
  const side = (col: Rgb, e: number) => rgb(mix(mix(mul(col, .6), [84, 88, 140], .16), mix(mul(col, 1.12), [255, 232, 176], .16), (e + 1) / 2))
  return {
    prism(base, z0, z1, col, { top, round, planks, band: hoop, open }) {
      if (open) { path(top!); c.fillStyle = 'rgba(28,22,30,.5)'; c.save(); c.translate(.35, .4); c.fill(); c.restore(); path(top!); c.fillStyle = rgb(col); c.fill(); c.strokeStyle = 'rgba(36,24,18,.75)'; c.lineWidth = lw; c.stroke(); return }
      if (z0 < 1.2) { path(base); c.save(); c.translate(.3, .35); c.fillStyle = 'rgba(28,22,30,.42)'; c.fill(); c.restore() }
      if (top && top.length < base.length) {   // a roof: each face takes the light by the way it looks
        const n = base.length; for (let i = 0; i < n; i++) { const p = base[i], q = base[(i + 1) % n], a = top.length === 1 ? top[0] : near(top, p), b = top.length === 1 ? top[0] : near(top, q), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.lineTo(...b); if (a !== b) c.lineTo(...a); c.closePath(); c.fillStyle = side(col, lit((q[1] - p[1]) / l, -(q[0] - p[0]) / l)); c.fill() }
        path(base); c.strokeStyle = 'rgba(36,24,20,.6)'; c.lineWidth = lw; c.stroke(); return
      }
      if (top) { const n = base.length; for (let i = 0; i < n; i++) { const p = base[i], q = base[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.lineTo(...top[(i + 1) % n]); c.lineTo(...top[i]); c.closePath(); c.fillStyle = side(col, lit((q[1] - p[1]) / l, -(q[0] - p[0]) / l)); c.fill() } path(top); c.fillStyle = rgb(mix(mul(col, 1.06), [255, 232, 176], .12)); c.fill(); path(base); c.strokeStyle = 'rgba(36,24,20,.5)'; c.lineWidth = lw; c.stroke(); return }
      path(base); c.fillStyle = rgb(mix(mul(col, 1.03), [255, 232, 176], .08)); c.fill()
      if (planks && s > 1.6) { const [a, b, , d] = base, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 1.1); c.strokeStyle = 'rgba(50,32,20,.4)'; c.lineWidth = Math.max(.1, .4 / s); c.beginPath(); for (let i = 1; i < n; i++) { const x = lerp(a[0], b[0], i / n), y = lerp(a[1], b[1], i / n); c.moveTo(x, y); c.lineTo(x + d[0] - a[0], y + d[1] - a[1]) } c.stroke() }
      if (hoop) { const b = boundsOf(base), x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, R = (b[2] - b[0]) / 2; c.strokeStyle = rgb(hoop, .8); c.lineWidth = Math.max(.14, .5 / s); c.beginPath(); c.arc(x, y, R * .74, 0, TAU); c.stroke() }
      // the rim: light on the sunny edges, dark on the others
      const n = base.length; for (let i = 0; i < n; i++) { const p = base[i], q = base[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l, e = lit(nx, ny), w = Math.max(.18, .7 / s); c.beginPath(); c.moveTo(p[0] - nx * w * .8, p[1] - ny * w * .8); c.lineTo(q[0] - nx * w * .8, q[1] - ny * w * .8); c.strokeStyle = e > 0 ? `rgba(255,246,214,${(.5 * e).toFixed(2)})` : `rgba(40,28,40,${(-.34 * e).toFixed(2)})`; c.lineWidth = w; c.stroke() }
      path(base); c.lineJoin = 'round'; c.strokeStyle = 'rgba(36,24,20,.62)'; c.lineWidth = round ? lw : lw; c.stroke()
    },
    pole(p, q, w, col, log) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < w * .4) { c.fillStyle = 'rgba(30,22,18,.7)'; disc(c, p[0], p[1], Math.max(w * .62, .5 / s)); c.fillStyle = rgb(mix(col, [255, 236, 190], .25)); disc(c, p[0], p[1], Math.max(w * .42, .3 / s)); return } c.lineCap = log ? 'butt' : 'round'; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.strokeStyle = 'rgba(34,24,18,.7)'; c.lineWidth = Math.max(w + .28, 1 / s); c.stroke(); c.strokeStyle = rgb(mix(col, [255, 236, 190], .12)); c.lineWidth = Math.max(w, .6 / s); c.stroke(); if (w > .5) { c.save(); c.translate(LIGHT.x * w * .2, LIGHT.y * w * .2); c.strokeStyle = 'rgba(255,240,200,.35)'; c.lineWidth = w * .3; c.stroke(); c.restore() } },
    piece(pts, col) { const n = normal(pts), e = clamp(n[0] * LIGHT.x + n[1] * LIGHT.y + n[2] * .25, -1, 1); path(pts); c.fillStyle = side(col, e * .8 + .3); c.fill(); c.strokeStyle = rgb(mul(col, .55), .45); c.lineWidth = Math.max(.1, .35 / s); c.stroke() },
    ball(x, y, z, r, col) { c.fillStyle = rgb(mix(mul(col, .62), [84, 88, 140], .14)); disc(c, x, y, r); c.fillStyle = rgb(col); disc(c, x + LIGHT.x * r * .16, y + LIGHT.y * r * .16, r * .8); c.fillStyle = rgb(mix(col, [255, 246, 214], .5), .8); disc(c, x + LIGHT.x * r * .36, y + LIGHT.y * r * .36, r * .34) },
    dot(x, y, z, r, col) { c.fillStyle = rgb(col); disc(c, x, y, Math.max(r, .4 / s)) },
    ground(ring, col, alpha) { path(ring); c.fillStyle = rgb(col, alpha); c.fill() },
    loop(ring, w, col) { path(ring); c.strokeStyle = rgb(col); c.lineWidth = Math.max(w, .4 / s); c.stroke() },
    water(ring, z, deep) { path(ring); c.fillStyle = deep ? 'rgb(34,54,66)' : 'rgb(96,140,148)'; c.fill(); c.strokeStyle = 'rgba(20,30,40,.5)'; c.lineWidth = lw; c.stroke(); const b = boundsOf(ring), x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, R = (b[2] - b[0]) / 2; c.fillStyle = 'rgba(206,232,232,.45)'; c.beginPath(); c.ellipse(x - R * .3, y - R * .3, R * .4, R * .16, -.7, 0, TAU); c.fill() },
    foam(x, y, r) { c.fillStyle = 'rgba(252,253,248,.72)'; disc(c, x, y, r) },
    wheel([x, y], [ca, sa], R, w, col, up) { c.save(); c.transform(ca, sa, -sa, ca, x, y); c.fillStyle = 'rgba(28,20,16,.8)'; c.fillRect(-R - .2, -w / 2 - .2, R * 2 + .4, w + .4); c.fillStyle = rgb(col); c.fillRect(-R, -w / 2, R * 2, w); if (up) { c.strokeStyle = 'rgba(30,20,14,.7)'; c.lineWidth = Math.max(.3, .8 / s); c.beginPath(); for (let i = 1; i < 9; i++) { const u = -Math.cos(i / 9 * Math.PI) * R; c.moveTo(u, -w / 2); c.lineTo(u, w / 2) } c.stroke() } c.fillStyle = 'rgba(255,230,180,.3)'; c.fillRect(-R, -w / 2, R * 2, Math.min(w * .3, .5)); c.restore() },
    glow(x, y, z, r) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,214,120,.5)'); g.addColorStop(.35, 'rgba(255,190,90,.2)'); g.addColorStop(1, 'rgba(255,170,70,0)'); c.fillStyle = g; disc(c, x, y, r) },
  }
}
const near = (list: Point[], p: Point) => list.reduce((a, b) => (b[0] - p[0]) ** 2 + (b[1] - p[1]) ** 2 < (a[0] - p[0]) ** 2 + (a[1] - p[1]) ** 2 ? b : a)
function normal(p: Path) { const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p.at(-1)![0] - p[0][0], p.at(-1)![1] - p[0][1], p.at(-1)![2] - p[0][2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) * (n[2] < 0 ? -1 : 1) || 1; return n.map((q) => q / l) }
export function drawObject(c: Ctx, o: ObjectModel, view: DrawView) { DRAW[o.kind]?.(makePen(o, pen(c, view)), o, o.row.length, o.row.depth) }

/** Everything that stands up, from the ground upwards. */
function* standing(c: Ctx, scene: Standing, view: DrawView, rect: Box, direct: boolean): Steps<void> {
  const far = growBox(rect, REACH); let n = 0
  yield* paintWalls(c, scene, view, rect, false)
  c.fillStyle = 'rgba(54,46,88,.26)'; const shrubs = scene.shrubs.filter((t) => t.x > rect[0] - 8 && t.x < rect[2] + 8 && t.y > rect[1] - 8 && t.y < rect[3] + 8); for (const t of shrubs) { c.beginPath(); c.ellipse(t.x + SUN.dx * t.r * .9, t.y + SUN.dy * t.r * .9, t.r * 1.05, t.r * .8, rad(37), 0, TAU); c.fill() } paintTrees(c, shrubs.map((t, i) => ({ ...t, kind: 'shrub' as const, v: Math.floor(cellHash(Math.round(t.x * 10), Math.round(t.y * 10), 3) * 16), i })), view, rect)
  for (const o of scene.objects) { if (!inRectBox(growBox(o.box, 14), rect)) continue; drawObject(c, o, view); if (++n % 4 === 0) yield }
  yield
  for (const b of sorted(scene.buildings)) {
    if (!inRectBox(growBox(b.box, 7), rect)) continue
    if (direct) { drawBuilding(c, b, null, view); continue }
    const over = scene.over.get(b.id); put(c, stamp('painted', b.sig + '#' + (over?.key ?? ''), growBox(b.box, 6), view, (g) => drawBuilding(g, b, over?.list, view)), view); yield
  }
  yield* paintWalls(c, scene, view, rect, true)
  const trees = sorted(scene.trees.filter((t) => t.x > far[0] && t.x < far[2] && t.y > far[1] && t.y < far[3])); for (let i = 0; i < trees.length; i += 120) { paintTrees(c, trees.slice(i, i + 120), view, rect); yield }
  for (const b of scene.buildings) if (inRectBox(growBox(b.box, 24), rect)) drawGlow(c, b, view)
}

// ---- a part of the map -----------------------------------------------------------------------------------------------------
export function* paint(c: Ctx, scene: Scene, view: DrawView): Steps<void> {
  const rect = rectOf(view), wide = growBox(rect, 24), s = view.scale
  const g = yield* groundOf('painted', scene.size, GRASS, grass)
  c.save(); toWorldSpace(c, view); c.beginPath(); c.rect(0, 0, ...scene.size); c.clip()
  layGround(c, g); yield
  { const low = s < 2.4, tile = grassTile('ground', [hex('#5f7a3c'), hex('#7f9650'), hex('#a3a865'), hex('#c2c27a')], [hex('#f3e8c0'), hex('#e6c94d'), hex('#d8b6d0')], low); yield; c.fillStyle = worldPattern(c, tile, low ? 3 : 8); c.globalAlpha = .85; c.fillRect(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]); c.globalAlpha = 1; yield }
  for (const f of scene.fields) if (inRectBox(growBox(f.box, 3), rect)) { yield* paintField(c, f, view, rect); yield }
  // the floor of a wood: dark, with a soft edge, wherever its trees stand. Under an evergreen the darkest part is smaller than the crown, because grass shows between the boughs
  const wood = scene.trees.filter((t) => t.wood && t.x > wide[0] - 8 && t.x < wide[2] + 8 && t.y > wide[1] - 8 && t.y < wide[3] + 8); if (wood.length) for (const [d, col] of [[7, 'rgba(54,74,44,.32)'], [3.6, 'rgba(54,74,44,.42)'], [.6, 'rgb(58,78,48)']] as [number, string][]) { c.fillStyle = col; c.beginPath(); for (const t of wood) { const R = t.r * (d < 1 && t.kind === 'conifer' ? .85 : 1) + d; c.moveTo(t.x + R, t.y); c.arc(t.x, t.y, R, 0, TAU) } c.fill('nonzero'); yield }
  yield* paintBanks(c, scene, view, rect); yield* paintWorn(c, scene, view, rect); yield* paintRoads(c, scene, view, rect); yield* paintWater(c, scene, view, rect); yield* paintSquares(c, scene, view, rect)
  for (const x of scene.crossings) if (x.kind === 'ford' && inRectBox(growBox(x.box, 6), rect)) { paintFord(c, x, scene, view, rect); yield }
  const sh = makeLayer(view); yield* castAll(sh, scene, view); yield; applyShadows(c, view, sh); yield
  for (const x of scene.crossings) if (x.kind !== 'ford' && inRectBox(growBox(x.box, 6), rect)) { paintBridge(c, x, scene, view); yield }
  yield* standing(c, scene, view, rect, false)
  // the light over it all, and the grain of the paper
  c.fillStyle = 'rgba(255,226,160,.035)'; c.fillRect(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1])
  overlay(c, pixelPattern(c, grainTile(), 128, view), view, scene.size, .55)
  c.restore()
}
/** A few things on their own, as layers to lay over a picture that is already there: what the hand is moving. Each is { cv, op, alpha }, drawn at the size of the view. */
export function layers(scene: Standing, view: DrawView): Layer[] {
  const sh = makeLayer(view); drain(castAll(sh, scene, view)); const body = makeCanvas(Math.round(view.width * view.dpr), Math.round(view.height * view.dpr)), g = body.getContext('2d')!
  toWorldSpace(g, view); drain(standing(g, scene, view, rectOf(view), true)); return [...shadowLayers(sh), { cv: body, op: 'source-over', alpha: 1, pad: 0, size: 1 }]
}
/** The look of a stroke while it is drawn. */
export const DRAFT: DraftLook = { bank: rgb(MUD), sand: rgb(SAND, .6), water: rgb(WATERS[2][1]), land: rgb(PAL.grass), edge: (k) => rgb(EDGE[k]), body: (k) => rgb(BODY[k]), pattern: (c, k, view) => surface(c, k, view), field: (crop) => rgb(crop === 'square' ? hex('#c6b998') : crop === 'yard' ? hex('#bfa273') : (LEAF[crop] ?? TONES[crop])[0], .8), wood: 'rgba(58,84,48,.6)', wall: (k) => k === 'hedge' ? 'rgb(84,124,58)' : k === 'fence' || k === 'palisade' ? 'rgb(118,88,58)' : 'rgb(176,168,148)' }
export const REACHES = 60
export const TYPE: Lettering = { ink: 'rgb(40,26,16)', halo: 'rgba(248,240,214,.92)', water: 'rgba(22,64,96,.95)', waterHalo: 'rgba(214,236,236,.6)', road: 'rgba(70,46,24,.92)', roadHalo: 'rgba(244,234,206,.7)', font: 'Georgia, "Times New Roman", serif', weight: 700 }
export const PAPER = '#3c4431'
