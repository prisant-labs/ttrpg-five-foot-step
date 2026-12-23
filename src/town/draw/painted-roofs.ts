// Painted from the air: buildings. A roof is painted slope by slope, each in a frame of its own with the ridge at the top and the eave at the bottom, so that every
// material can be laid the way it really lies: pantiles in ribs that run down, slates in fine rows, shakes in ragged courses, thatch combed from the ridge.
// What a roof is made of shows in the direction and the rhythm of its marks, so it can be told apart before a single tile can be seen.
// Every choice comes from the building's id. A choice of where something is (a mended patch, moss) is made in feet before the zoom is looked at.
import { stream, hull, clamp, lerp, rad, smoothstep, TAU } from '../core/geometry'
import { SUN, LIGHT, hex, mix, mul, rgb, frame } from './painted-kit'
import type { Stream } from '../core/geometry'
import type { BuiltBuilding } from '../core/scene'
import type { Box, BuildingUse, Point, Roof } from '../core/types'
import type { Ctx, DrawView, Path, Rgb } from './types'

const WARM = [255, 232, 176], COOL = [84, 88, 140], INK = [38, 24, 26]
/** An odd colour among the tiles, and the share of them that have it. */
type Mark = [tone: Rgb, share: number]
/** What a roof is covered with. A roof of an unknown kind is drawn as shingle. */
type Cover = Exclude<Roof, 'none'>
/** A place in one slope that was mended with new tiles: its corner and its size in feet. */
type Mend = [u: number, w: number, wide: number, long: number]
/** tones: the colours a roof of this material can have; old: what the weather turns it into; marks: single tiles that differ, as [colour, share]. */
interface RoofLook { tones: Rgb[]; old: Rgb; hips: number; marks: Mark[] }
const ROOFS: Record<Cover, RoofLook> = {
  tile: { tones: ['#c4663c', '#b55535', '#cd7b48', '#a94e38', '#c06446'].map(hex), old: hex('#8f6650'), hips: .4, marks: [[hex('#dc9562'), .13], [hex('#7e3a30'), .13], [hex('#c98a78'), .07], [hex('#a5623c'), .08]] },
  slate: { tones: ['#647287', '#5b6878', '#6d7684', '#5d7079', '#6b6b80'].map(hex), old: hex('#7a7f78'), hips: .5, marks: [[hex('#94a2b0'), .13], [hex('#3c465a'), .15], [hex('#6f6883'), .07], [hex('#687d7c'), .07]] },
  shingle: { tones: ['#8d6a48', '#7d6048', '#977350', '#80705c', '#866044'].map(hex), old: hex('#8c806c'), hips: .2, marks: [[hex('#b59b78'), .17], [hex('#54402f'), .17], [hex('#a99a80'), .13], [hex('#7a5236'), .09]] },
  thatch: { tones: ['#cba85c', '#bd9d5c', '#d3b467', '#b39257', '#c2a264'].map(hex), old: hex('#92815c'), hips: 1, marks: [] },
}
const STONE = hex('#a89f8c')

/** The colour of a roof plane that faces the sun by `e` (-1 away .. 1 towards). */
function planeColour(base: Rgb, e: number, mat: Cover) {
  const t = smoothstep(-.7, .7, e), wood = mat === 'shingle'   // wood stays brown in the shade: with as much blue in it as the others it would look like slate
  return mix(wood ? mix(mul(base, .66), [92, 72, 84], .14) : mix(mul(base, .64), COOL, .2), mix(mul(base, 1.1), WARM, .17), t)
}
/** How much a roof plane on the -v side of a building at `angle` faces the sun. */
export function sideLight(angleDeg: number) { const a = rad(angleDeg); return Math.sin(a) * LIGHT.x - Math.cos(a) * LIGHT.y }

const trace = (c: Ctx, pts: Path) => { pts.forEach(([u, v], i) => i ? c.lineTo(u, v) : c.moveTo(u, v)) }
const wob = (q: Stream, a: number) => (q() - .5) * 2 * a

/** One edge of the roof, `len` feet long, as points [along, outward]: it wanders a little, because no old roof is ruled. */
function edgeOf(q: Stream, len: number, step: number, amp: number) {
  const n = Math.max(2, Math.round(len / step)), pts = []; let o = wob(q, amp)
  for (let i = 0; i <= n; i++) { o = o * .45 + wob(q, amp) * .75; pts.push([-len / 2 + len * (i + (i && i < n ? wob(q, .18) : 0)) / n, o]) }
  return pts
}
/** The outline of the roof as its four sides, in order. Thatch has round corners, and shakes end in small steps. */
function outline(q: Stream, L: number, D: number, mat: Cover) {
  const thatch = mat === 'thatch', cut = thatch ? Math.min(2.6, L * .14, D * .16) : 0, amp = thatch ? .34 : mat === 'shingle' ? .24 : .17, step = thatch ? 2.6 : mat === 'shingle' ? 2.1 : 3.4
  const sides = [[L, D, 1], [D, L, .55], [L, D, 1], [D, L, .55]].map(([len, across, k]) => edgeOf(q, len - cut * 2, step, amp * k).map(([t, o]) => [t, -across / 2 - o] as Point))
  const turned = sides.map((pts, k) => pts.map(([t, o]): Point => k === 0 ? [t, o] : k === 1 ? [-o, t] : k === 2 ? [-t, -o] : [o, -t]))
  if (cut) turned.forEach((pts, k) => { const p = pts.at(-1)!, n = turned[(k + 1) % 4][0], x = [[L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2], [-L / 2, -D / 2]][k]; for (const t of [.25, .5, .75]) pts.push([0, 1].map((i) => (1 - t) ** 2 * p[i] + 2 * t * (1 - t) * lerp(x[i], (p[i] + n[i]) / 2, .1) + t * t * n[i]) as Point) })
  else turned.forEach((pts, k) => { const n = turned[(k + 1) % 4]; if (k < 3) n[0] = pts[pts.length - 1] = k % 2 ? [pts.at(-1)![0], n[0][1]] : [n[0][0], pts.at(-1)![1]]; else n[0] = pts[pts.length - 1] = [pts.at(-1)![0], n[0][1]] })
  return turned
}

export function drawRoof(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const s = view.scale, L = b.length, D = b.depth, mat: Cover = ROOFS[b.roof as Cover] ? b.roof as Cover : 'shingle', spec = ROOFS[mat], id = b.id, thatch = mat === 'thatch'
  const r = stream('roof:' + id), age = r()
  const base = mul(mix(mix(r.pick(spec.tones), r.pick(spec.tones), r() * .5), spec.old, age * age * .5), .92 + r() * .16)
  // the sun reaches the two slopes unequally; when the ridge runs nearly along the light they still differ by about a quarter of the full step
  const dotA = sideLight(b.angle), mag = .24 + .76 * Math.abs(dotA), eA = (dotA < 0 ? -1 : 1) * mag, litSide = eA > 0 ? -1 : 1, ang = rad(b.angle), ca = Math.cos(ang), sa = Math.sin(ang)
  const facing = (nu: number, nv: number) => (nu * ca - nv * sa) * LIGHT.x + (nu * sa + nv * ca) * LIGHT.y, edgeLit = (nu: number, nv: number) => smoothstep(-.15, .6, facing(nu, nv))
  // the ends: a plain gable, or a small hip that leans back from it. Thatch is always hipped, as it is laid around the corner
  const homely = ['house', 'shop', 'inn', 'tavern', 'smithy'].includes(b.use), hipped = !b.temple && (thatch || homely) && r() < spec.hips, hip = hipped ? Math.min((thatch ? .24 : .2 + r() * .14) * D, L * .2) : 0, half = D / 2 * (thatch ? .8 : r() < .5 ? .62 : 1)
  const rl = L / 2 - hip, bow = wob(r, .4), ridge = [-1, -.5, 0, .5, 1].map((t): Point => [t * rl, bow * (1 - t * t) + (Math.abs(t) < 1 ? wob(r, .1) : 0)])
  const sides = outline(stream('roof-eave:' + id), L, D, mat), ring = sides.flat()
  frame(c, b.x, b.y, b.angle, () => {
    c.lineJoin = c.lineCap = 'round'
    c.save(); c.beginPath(); trace(c, ring); c.closePath(); c.fillStyle = rgb(mul(base, .4)); c.fill(); c.clip()
    const slope = (poly: Path, x: number, y: number, turn: number, e: number, W: number, H: number, tag: string) => { c.save(); c.beginPath(); trace(c, poly); c.closePath(); c.clip(); c.translate(x, y); c.rotate(turn); paintSlope(c, mat, id + tag, base, e, W, H, s, age); c.restore() }
    slope([[-L / 2 - 1, -D / 2 - 1], [L / 2 + 1, -D / 2 - 1], [L / 2 + 1, 0], ...ridge.slice().reverse(), [-L / 2 - 1, 0]], 0, 0, Math.PI, eA, L, D / 2, 'a')
    slope([[-L / 2 - 1, D / 2 + 1], [L / 2 + 1, D / 2 + 1], [L / 2 + 1, 0], ...ridge.slice().reverse(), [-L / 2 - 1, 0]], 0, 0, 0, -eA, L, D / 2, 'b')
    const k = half * (1 + 1 / Math.max(hip, 1)), ends: [sg: number, v: number, turn: number, tag: string][] = hip ? [[1, ridge[4][1], -Math.PI / 2, 'r'], [-1, ridge[0][1], Math.PI / 2, 'l']] : []
    for (const [sg, v, turn, tag] of ends) slope([[sg * rl, v], [sg * (L / 2 + 1), -k], [sg * (L / 2 + 1), k]], sg * rl, v, turn, clamp(facing(sg, 0) * 1.05, -1, 1), half * 2, hip, tag)
    // where a hip meets the slopes: a thin raised line, bright towards the sun
    if (hip) for (const [sg, v] of ends) for (const w of [-1, 1]) {
      const e = edgeLit(0, w) * .5 + edgeLit(sg, 0) * .5; c.beginPath(); c.moveTo(sg * rl, v); c.lineTo(sg * L / 2, w * half)
      c.strokeStyle = rgb(mix(mul(base, .62), COOL, .15), thatch ? .3 : .65); c.lineWidth = Math.max(thatch ? .8 : .7, 1.3 / s); c.stroke(); c.strokeStyle = rgb(mix(mul(base, 1.15), WARM, .3), (thatch ? .22 : .3) + .4 * e); c.lineWidth = Math.max(.32, .65 / s); c.stroke()
    }
    c.restore()
    paintRidge(c, stream('roof-ridge:' + id), mat, ridge, base, s, mag, litSide)
    // the rim: a soft brown line in the sun with a thread of light inside it, a darker and wider one in the shade
    const lits = [edgeLit(0, -1), edgeLit(1, 0), edgeLit(0, 1), edgeLit(-1, 0)], lw = Math.max(thatch ? .42 : .32, .95 / s), inward = [[0, 1], [-1, 0], [0, -1], [1, 0]]
    if (thatch) thatchRim(c, sides, base, lits, lw, s); else sides.forEach((pts, i) => {
      const lit = lits[i], next = sides[(i + 1) % 4][0], [du, dv] = inward[i]
      if (s >= 1.1) { const d = Math.max(.42, .95 / s); c.save(); c.translate(du * d, dv * d); c.beginPath(); trace(c, pts); c.strokeStyle = lit > .25 ? rgb(mix(mul(base, 1.2), WARM, .5), .6 * lit) : rgb(INK, .2); c.lineWidth = Math.max(.32, .8 / s); c.stroke(); c.restore() }
      c.beginPath(); trace(c, pts); c.lineTo(...next); c.strokeStyle = `rgba(${lerp(34, 96, lit) | 0},${lerp(22, 62, lit) | 0},${lerp(24, 42, lit) | 0},${lerp(.8, .42, lit).toFixed(3)})`; c.lineWidth = lw * lerp(1.2, .85, lit); c.stroke()
    })
    if (b.chimney) drawChimney(c, b, base, s, ca, sa)
  })
}

/** The rim of a thatched roof. Its corners are round, so its width and its colour go over from one side into the next along the curve, and no line starts at a corner. */
function thatchRim(c: Ctx, sides: Point[][], base: Rgb, lits: number[], lw: number, s: number) {
  const wideAt = (lit: number) => lw * lerp(1.15, .85, lit), line = sides.flatMap((pts, i) => pts.map((p, k) => { const t = Math.max(0, k - pts.length + 4) / 4; return [...p, lerp(wideAt(lits[i]), wideAt(lits[(i + 1) % 4]), t)] })), n = line.length
  // a point of the rim moved outward by `o` feet, square to the line there
  const moved = (o: (w: number) => number) => line.map(([u, v, w], i) => { const a = line[(i + n - 1) % n], z = line[(i + 1) % n], du = z[0] - a[0], dv = z[1] - a[1], l = Math.hypot(du, dv) || 1, k = o(w) / l; return [u + dv * k, v - du * k] })
  // round the middle of the roof: one colour along each side, and a change of colour only between the two ends of a corner
  const around = (colour: (lit: number) => string) => { const g = c.createConicGradient(-Math.PI / 2, 0, 0), at = ([u, v]: Point) => ((Math.atan2(v, u) + Math.PI / 2) / TAU + 1) % 1; g.addColorStop(0, colour(lits[0])); sides.forEach((pts, i) => { g.addColorStop(at(pts.at(-4)!), colour(lits[i])); g.addColorStop(at(sides[(i + 1) % 4][0]), colour(lits[(i + 1) % 4])) }); g.addColorStop(1, colour(lits[0])); return g }
  if (s >= 1.1) { const d = Math.max(.42, .95 / s), sun = mix(mul(base, 1.2), WARM, .5); c.beginPath(); trace(c, moved(() => -d)); c.closePath(); c.strokeStyle = around((lit) => { const t = smoothstep(.1, .45, lit); return rgb(mix(INK, sun, t), lerp(.2, .6 * lit, t)) }); c.lineWidth = Math.max(.32, .8 / s); c.stroke() }
  c.beginPath(); trace(c, moved((w) => w / 2)); c.closePath(); trace(c, moved((w) => -w / 2)); c.closePath()
  c.fillStyle = around((lit) => `rgba(${lerp(52, 96, lit) | 0},${lerp(34, 62, lit) | 0},${lerp(26, 42, lit) | 0},${lerp(.7, .42, lit).toFixed(3)})`); c.fill('evenodd')
}

/** What the marks of one slope are drawn with: its size, the zoom, how lit it is, how near the eye is, and its colours. */
interface Slope { c: Ctx; W: number; H: number; s: number; e: number; lit: boolean; near: number; x0: number; col: Rgb; light: (a: number) => string; dark: (a: number) => string }
/** One slope, in its own frame: u runs along the eave, w runs from the ridge (0) down to the eave (H). `e` is how much it faces the sun. */
function paintSlope(c: Ctx, mat: Cover, tag: string, base: Rgb, e: number, W: number, H: number, s: number, age: number) {
  const col = planeColour(base, e, mat), lit = e > 0, x0 = -W / 2, at = (key: string) => stream('roof-' + key + ':' + tag)
  const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, rgb(mix(mul(col, 1.09), WARM, lit ? .16 : .05))); gr.addColorStop(.5, rgb(col)); gr.addColorStop(1, rgb(mix(mul(col, .8), COOL, .1)))
  c.fillStyle = gr; c.fillRect(x0 - 1.5, -1.5, W + 3, H + 3)
  // broad strokes of the brush, a shade warmer or cooler than the slope: down it for ribs and straw, along it for rows
  const q = at('wash'), along = mat === 'slate', n = clamp(Math.round(W * H / 42), 2, 8); c.lineCap = 'round'
  for (const [rgbOf, a] of [['255,232,178', lit ? .13 : .07], ['46,30,66', .1]]) {
    c.beginPath(); for (let i = 0; i < n; i++) { const u = x0 + q() * W, w = q() * H; if (along) { c.moveTo(u - 2 - q() * 5, w); c.lineTo(u + 2 + q() * 5, w + wob(q, .3)) } else { c.moveTo(u, w * .5); c.lineTo(u + wob(q, .5), w * .5 + H * (.25 + q() * .35)) } }
    c.strokeStyle = `rgba(${rgbOf},${a})`; c.lineWidth = Math.min(1.7, H * .3); c.stroke()
  }
  const lay = { c, W, H, s, e, lit, x0, col, near: smoothstep(2, 3, s), light: (a: number) => `rgba(255,236,186,${(a * (lit ? 1 : .5)).toFixed(3)})`, dark: (a: number) => `rgba(${INK},${(a * (lit ? .85 : 1)).toFixed(3)})` }
  // a mended patch: newer and brighter than what is around it. Few houses have one, and it has the size of a few hands' work. On small thatched roofs it is rare
  const m = at('mend'), mend: Mend | null = m() < (mat === 'thatch' && W * H < 420 ? .1 : .3) && W > 14 && H > 5 ? [x0 + W * (.12 + m() * .6), H * (.15 + m() * .4), 3 + m() * 3.5, 2.2 + m() * 1.8] : null
  if (mat === 'thatch') thatchOn(lay, at, mend); else (mat === 'tile' ? tilesOn : mat === 'slate' ? slatesOn : shakesOn)(lay, at, mend)
  // moss: small dabs that gather low on the slope, more of them in the shade and on an old roof
  const g = at('moss'), beds = g() < (lit ? .1 : .5) + age * .3 ? 1 + (g() * 2.4 | 0) : 0
  if (beds && s >= 1.1) {
    const spots = Array.from({ length: beds }, () => [x0 + g() * W, H * (.66 + g() * .3), 1.6 + g() * 2.6]), green = lit ? '128,126,72' : '74,88,58'
    for (const k of [1, .75, .5]) { c.beginPath(); for (const [u, w, wide] of spots) { c.moveTo(u + wide * k, w); c.ellipse(u, w, wide * k, Math.min(1.5, H * .2) * k, 0, 0, TAU) } c.fillStyle = `rgba(${green},${mat === 'thatch' ? .07 : .13})`; c.fill() }
    c.beginPath(); for (const [u0, w0, wide] of spots) for (let k = 0; k < 9; k++) { const u = u0 + wob(g, wide), w = w0 + wob(g, Math.min(1.6, H * .2)), rr = .25 + g() * .4; c.moveTo(u + rr, w); c.ellipse(u, w, rr, rr * .6, 0, 0, TAU) }
    c.fillStyle = `rgba(${green},${mat === 'thatch' ? .22 : .34})`; c.fill()
  }
}
/** Fills the boxes of single tiles, one path for each colour, which is far cheaper than one for each tile. */
function fillMarks(c: Ctx, marks: [tone: Rgb, share?: number][], boxes: Box[][], col: Rgb, k: number) { marks.forEach(([tone], i) => { if (!boxes[i].length) return; c.beginPath(); for (const [x, y, w, h] of boxes[i]) c.rect(x, y, w, h); c.fillStyle = rgb(mix(col, tone, .75), k); c.fill() }) }
const pickMark = (marks: Mark[], v: number) => { for (let i = 0; i < marks.length; i++) { if (v < marks[i][1]) return i; v -= marks[i][1] } return -1 }
const inMend = (mend: Mend | null, u: number, w: number) => mend && u > mend[0] && u < mend[0] + mend[2] && w > mend[1] && w < mend[1] + mend[3]

// The single tiles, slates and boards lie on a grid that is fixed in feet, and which of them are odd is chosen there. So the same ones are odd at every zoom, and
// zooming only makes them stronger, little by little (`near` runs from 0 to 1 between the zooms 2 and 3). From far away only every second or third line of the
// grid is drawn, because lines closer than a few pixels would be a grey haze.
const every = (size: number, want: number) => Math.max(1, Math.round(want / size))
const seen = (s: number, from: number, to: number) => smoothstep(from, to, s)

/** Clay pantiles: ribs that run from the ridge to the eave, crossed by scalloped courses. */
function tilesOn({ c, W, H, s, lit, near, x0, col, light, dark }: Slope, at: (key: string) => Stream, mend: Mend | null) {
  const cols = Math.max(3, Math.round(W / 1.3)), cw = W / cols, rows = Math.max(2, Math.round(H / 1.75)), ch = H / rows, q = at('tiles'), g = at('ribs'), marks = ROOFS.tile.marks, odd = lerp(.3, .55, near) * seen(s, .9, 1.3)
  if (odd > .02) {
    const boxes: Box[][] = marks.map(() => []), fresh: Box[] = []
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const u = x0 + i * cw, w = j * ch, k = pickMark(marks, q()); if (inMend(mend, u + cw / 2, w + ch / 2)) fresh.push([u, w, cw, ch]); else if (k >= 0) boxes[k].push([u, w, cw, ch]) }
    fillMarks(c, marks, boxes, col, odd); if (fresh.length) fillMarks(c, [[hex('#dd8350')]], [fresh], col, (lit ? .6 : .4) * seen(s, .9, 1.3))
  }
  const line = Math.max(.16, .75 / s), k = s < 1.1 ? .5 : lerp(.82, 1, near), di = every(cw, 3.3 / s), dj = every(ch, 4.6 / s), rib = cw * di
  c.beginPath(); for (let i = 0; i <= cols; i += di) { const u = x0 + i * cw; c.moveTo(u, 0); c.lineTo(u + wob(g, .08), H + .4) } c.strokeStyle = dark(.3 * k); c.lineWidth = line; c.stroke()
  c.beginPath(); for (let i = 0; i < cols; i += di) { const u = x0 + i * cw + rib * .45; c.moveTo(u, 0); c.lineTo(u + wob(g, .08), H) } c.strokeStyle = light(lerp(.24, .3, near) * k); c.lineWidth = Math.max(rib * .24, .6 / s); c.stroke()
  if (s < 1.1) return
  const scallop = near > .3; c.beginPath()
  for (let j = dj; j <= rows; j += dj) { const w = j * ch + wob(g, .06) - (j === rows ? .25 : 0); if (!scallop) { for (let u = x0 + g() * 3; u < W / 2; u += 5 + g() * 4) { c.moveTo(u, w); c.lineTo(Math.min(W / 2, u + 3 + g() * 4), w + wob(g, .1)) } continue } c.moveTo(x0, w); for (let i = 0; i < cols; i++) c.quadraticCurveTo(x0 + (i + .5) * cw, w + ch * .34, x0 + (i + 1) * cw, w + wob(g, .05)) }
  c.strokeStyle = dark(lerp(.24, .42, near)); c.lineWidth = line * 1.15; c.stroke()
}
/** Slates: fine, even rows with staggered joints. Single slates are bluer, greener or more violet than the rest, and now and then one has slipped. */
function slatesOn({ c, W, H, s, lit, near, x0, col, light, dark }: Slope, at: (key: string) => Stream, mend: Mend | null) {
  const rows = Math.max(3, Math.round(H / 1.2)), ch = H / rows, cw = 1.55, cols = Math.ceil(W / cw) + 1, q = at('tiles'), g = at('rows'), marks = ROOFS.slate.marks, line = Math.max(.12, .62 / s), dj = every(ch, 2.9 / s), odd = lerp(.4, .52, near) * seen(s, .7, 1.3)
  const boxes: Box[][] = marks.map(() => []), fresh: Box[] = [], joints: Point[] = []
  if (odd > .02) {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const u = x0 + (i - (j % 2) / 2) * cw + wob(q, .1), w = j * ch, k = pickMark(marks, q()); if (near) joints.push([u, w]); if (inMend(mend, u + cw / 2, w + ch / 2)) fresh.push([u, w, cw, ch]); else if (k >= 0) boxes[k].push([u, w, cw, ch]) }
    fillMarks(c, marks, boxes, col, odd); if (fresh.length) fillMarks(c, [[hex('#8296ad')]], [fresh], col, .5 * seen(s, .7, 1.3))
  }
  c.beginPath(); for (let j = dj; j < rows; j += dj) { c.moveTo(x0, j * ch + wob(g, .07)); for (let u = x0 + 5; u < W / 2 + 5; u += 5) c.lineTo(u, j * ch + wob(g, .08)) } c.strokeStyle = dark(s < 1.1 ? .16 : lerp(.34, .46, near)); c.lineWidth = line; c.stroke()
  if (near) { c.beginPath(); for (const [u, w] of joints) { c.moveTo(u, w); c.lineTo(u, w + ch) } c.strokeStyle = dark(.3 * near); c.lineWidth = line * .8; c.stroke() }
  if (s >= 1.1) { c.beginPath(); for (let j = dj; j < rows; j += dj) { c.moveTo(x0, j * ch - line * 1.1); c.lineTo(W / 2, j * ch - line * 1.1) } c.strokeStyle = light(lerp(.17, .26, near)); c.lineWidth = line * .8; c.stroke() }
  const p = at('slip'); if (near && p() < .4) { const u = x0 + W * (.15 + p() * .7), w = Math.floor(1 + p() * (rows - 2)) * ch; c.save(); c.globalAlpha *= near; c.fillStyle = dark(.6); c.fillRect(u, w, cw * .8, ch * .8); c.translate(u + .1, w + ch * .72); c.rotate(.12); c.fillStyle = rgb(mix(mul(col, 1.12), WARM, .08)); c.fillRect(0, 0, cw * .85, ch); c.restore() }
}
/** Split shakes: courses of narrow boards, each much longer than it is wide, unequal in width and length, a little silvered or dark, with the grain running down. */
function shakesOn({ c, W, H, s, e, lit, near, x0, col, light, dark }: Slope, at: (key: string) => Stream, mend: Mend | null) {
  const rows = Math.max(2, Math.round(H / 2.1)), ch = H / rows, q = at('tiles'), line = Math.max(.13, .62 / s), odd = lerp(.24, .36, near) * seen(s, .8, 1.3), dj = every(ch, 4 / s), dg = Math.max(1, Math.ceil(1.9 / (.68 * s)))
  const marks = ROOFS.shingle.marks.map(([tone, share]): Mark => [planeColour(tone, e, 'shingle'), share]), boxes: Box[][] = marks.map(() => []), fresh: Box[] = [], butt: [u: number, w: number, wide: number, first: boolean][] = [], gaps: [u: number, from: number, to: number][] = []
  if (odd <= .02) {   // from far away the boards are under a pixel, so only the uneven ends of a few courses are drawn
    const g = at('courses'); for (let j = dj; j <= rows; j += dj) for (let u = x0; u < W / 2; u += 2.6) butt.push([u, j * ch - g() * ch * .2, 2.6, u === x0])
  } else for (let j = 0; j < rows; j++) {
    let u = x0 - q() * .6, n = 0; const course = (j + 1) % dj === 0
    while (u < W / 2) { const w = .45 + q() * .45, low = (j + 1) * ch - q() * ch * .2, k = pickMark(marks, q()), a = low - ch * (.62 + q() * .36), box: Box = [u, low - ch, w, ch]; if (inMend(mend, u + w / 2, low - ch / 2)) fresh.push(box); else if (k >= 0) boxes[k].push(box); if (course) butt.push([u, low, w, !n]); if (n++ % dg === 0 && (course || s >= 1.8)) gaps.push([u, a, low]); u += w }
  }
  if (odd > .02) { fillMarks(c, marks, boxes, col, odd); if (fresh.length) fillMarks(c, [[planeColour(hex('#b98d5a'), e, 'shingle')]], [fresh], col, .5 * seen(s, .8, 1.3)) }
  c.beginPath(); for (const [u, w, wd, first] of butt) { if (first) c.moveTo(u, w); else c.lineTo(u, w); c.lineTo(u + wd, w) } c.strokeStyle = dark(s < 1.1 ? .17 : lerp(.34, .5, near)); c.lineWidth = line * 1.15; c.stroke()
  if (s >= 1.1) { c.beginPath(); for (const [u, a, z] of gaps) { c.moveTo(u, a); c.lineTo(u, z) } c.strokeStyle = dark(lerp(.18, .34, near)); c.lineWidth = line * .85; c.stroke() }
  if (near) for (const [key, style] of [['grain', light(.32 * near)], ['grain-dark', dark(.24 * near)]]) { const g = at(key); c.beginPath(); for (let i = clamp(Math.round(W * H * .45), 20, 150); i > 0; i--) { const u = x0 + g() * W, w = g() * H; c.moveTo(u, w); c.lineTo(u + wob(g, .05), w + .8 + g() * 1.2) } c.strokeStyle = style; c.lineWidth = Math.max(.1, .5 / s); c.stroke() }
}
/** Thatch: straw combed down from the ridge in soft locks, a few swags where one layer ends over the next, and a thick shorn edge. No lines and no rows. */
function thatchOn({ c, W, H, s, lit, x0, col, light, dark }: Slope, at: (key: string) => Stream, mend: Mend | null) {
  let q = at('straw'); const lean = q() * TAU, near = s >= 2.4, amount = clamp(W * H * (near ? 2 : s < 1.1 ? .4 : 1), 24, near ? 560 : 240) | 0
  const swag = [.4 + q() * .1, .74 + q() * .08].map((t) => { const p = q() * TAU; return Array.from({ length: Math.ceil(W / 2.2) + 1 }, (_, i) => [x0 + i * 2.2, H * t + Math.sin(i * 1.15 + p) * .4 + wob(q, .16)]) })
  if (H > 4) for (const pts of swag) { c.beginPath(); trace(c, pts); c.strokeStyle = dark(s < 1.1 ? .1 : .17); c.lineWidth = Math.max(.75, 1.4 / s); c.stroke() }
  const tones: [tone: Rgb, a: number][] = [[mix(mul(col, 1.24), WARM, .3), .5], [mix(mul(col, .66), [92, 58, 30], .25), .42], [mix(col, [214, 160, 70], .4), .5], [mix(mul(col, .84), [110, 112, 84], .35), .42]]
  tones.forEach(([tone, a], k) => {
    q = at('straw-' + k); c.beginPath(); for (let i = amount >> 2; i > 0; i--) { const u = x0 + q() * W, w = q() * H, l = (1 + q() * 2.4) * (near ? 1 : 1.25), d = Math.sin(u * .33 + lean) * .16 + wob(q, .07); c.moveTo(u, w); c.lineTo(u + d * l, w + l) }
    c.strokeStyle = rgb(tone, a * (s < 1.1 ? .6 : 1)); c.lineWidth = Math.max(k < 2 ? .17 : .24, (near ? .75 : .9) / s); c.stroke()
  })
  // a mended patch is two or three bundles of new straw, laid side by side down the slope. They end raggedly, so there is no outline to see
  if (mend && s >= 1.1) {
    const g = at('mend-straw'), [u, w, a, z] = mend, bundles = Array.from({ length: 2 + (g() * 2 | 0) }, () => [u + g() * a, w + wob(g, 1.4), .9 + g() * 1.3, z * (.7 + g() * .8)])
    for (const [tone, al] of [['255,232,168', lit ? .5 : .13], ['226,190,112', lit ? .42 : .12]] as [string, number][]) {
      c.beginPath(); for (const [bu, bw, wide, long] of bundles) for (let i = 0; i < 10; i++) { const o = wob(g, 1) * wide, top = bw + g() * long * .55, l = long * (.3 + g() * .5), d = Math.sin((bu + o) * .33 + lean) * .16; c.moveTo(bu + o, top); c.lineTo(bu + o + d * l, top + l) }
      c.strokeStyle = `rgba(${tone},${(al * lerp(.45, 1, seen(s, 1.1, 3))).toFixed(3)})`; c.lineWidth = Math.max(.2, .8 / s); c.stroke()
    }
  }
  // the shorn edge: a dark lip, then the pale ends of the straw
  c.fillStyle = dark(.3); c.fillRect(x0 - 1, H - .75, W + 2, 1.6)
  if (s >= 1.1) { c.beginPath(); for (let u = x0; u < W / 2; u += Math.max(.42, 1.5 / s)) { c.moveTo(u, H - .85); c.lineTo(u + wob(q, .12), H - .1 + q() * .3) } c.strokeStyle = light(.4); c.lineWidth = Math.max(.15, .6 / s); c.stroke() }
}

/** The ridge, along a line that sags a little: round cap tiles, a pale roll of stone, two boards, or a saddle of straw held down with spars. */
function paintRidge(c: Ctx, q: Stream, mat: Cover, line: Point[], base: Rgb, s: number, mag: number, litSide: number) {
  const at = (off: number) => line.map(([u, v]) => [u, v + off * litSide]), draw = (pts: Path, style: string, w: number) => { c.beginPath(); trace(c, pts); c.strokeStyle = style; c.lineWidth = w; c.stroke() }
  const a = line[0][0], z = line[4][0], bright = rgb(mix(mul(base, 1.22), WARM, .42), .55 + .4 * mag), dim = rgb(mix(mul(base, .5), COOL, .16), .6 + .3 * mag), vAt = (u: number) => { const t = clamp((u - a) / (z - a || 1), 0, .999) * 4, i = t | 0; return lerp(line[i][1], line[i + 1][1], t - i) }
  if (mat === 'thatch') {
    const half = Math.max(1.35, 1.7 / s), n = Math.max(3, Math.round((z - a) / 2.1)), edge: Point[][] = []; c.lineCap = 'round'
    for (const sg of [-1, 1]) { const row: Point[] = []; for (let i = 0; i <= n * 2; i++) { const u = lerp(a - .3, z + .3, i / n / 2); row.push([u, vAt(u) + sg * half * (i % 2 ? 1.18 : .86)]) } edge.push(row) }
    const ring = [...edge[0], ...edge[1].slice().reverse()]
    if (s >= 1.1) { c.save(); c.translate(-LIGHT.x * .12, .32); c.beginPath(); trace(c, ring); c.closePath(); c.fillStyle = 'rgba(50,32,22,.34)'; c.fill(); c.restore() }
    c.beginPath(); trace(c, ring); c.closePath(); c.fillStyle = rgb(mix(mul(base, .98), WARM, .12)); c.fill()
    const shadeRow = edge[litSide < 0 ? 1 : 0]; c.beginPath(); trace(c, line); trace2(c, shadeRow); c.closePath(); c.fillStyle = rgb(mix(mul(base, .58), COOL, .16), .35 + .35 * mag); c.fill()
    c.strokeStyle = 'rgba(74,48,22,.5)'; c.lineWidth = Math.max(.15, .65 / s); for (const row of edge) { c.beginPath(); trace(c, row); c.stroke() }
    if (s >= 2.2) { c.beginPath(); for (let i = 0; i < n; i++) { const u0 = lerp(a, z, i / n), u1 = lerp(a, z, (i + 1) / n), h = half * .72; c.moveTo(u0, vAt(u0) - h); c.lineTo(u1, vAt(u1) + h); c.moveTo(u0, vAt(u0) + h); c.lineTo(u1, vAt(u1) - h) } c.strokeStyle = 'rgba(82,54,24,.55)'; c.stroke() }
    draw(at(.12), rgb(mix(mul(base, 1.25), WARM, .45), .55), Math.max(.28, .8 / s)); return
  }
  const w = Math.max(({ tile: 1.15, slate: .8, shingle: .75 } as Record<Cover, number>)[mat], 1.7 / s); c.lineCap = 'butt'
  draw(at(-w * .42), rgb(INK, .34), w * 1.1); draw(line, dim, w); draw(at(w * .24), mat === 'slate' ? rgb(mix(mul(base, 1.3), [226, 226, 214], .4), .6 + .35 * mag) : bright, w * .56)
  if (s >= 2 && mat !== 'slate') { const step = mat === 'tile' ? 1.7 : 4.6; c.beginPath(); for (let u = a + step * (.4 + q() * .5); u < z; u += step) { const v = vAt(u); c.moveTo(u, v - w / 2); c.lineTo(u + wob(q, .08), v + w / 2) } c.strokeStyle = rgb(INK, .5); c.lineWidth = Math.max(.14, .6 / s); c.stroke() }
  c.lineCap = 'round'
}
const trace2 = (c: Ctx, pts: Point[]) => { for (let i = pts.length - 1; i >= 0; i--) c.lineTo(...pts[i]) }

/** A stone chimney, with the shadow it throws along the sun's direction and the soot it leaves on the roof. */
function drawChimney(c: Ctx, b: BuiltBuilding, base: Rgb, s: number, ca: number, sa: number) {
  const [cu, cv] = b.chimney!, cs = Math.max(2.3, 3.4 / s), sx = SUN.dx * ca + SUN.dy * sa, sy = -SUN.dx * sa + SUN.dy * ca, len = 4.2 * SUN.len, h = cs / 2
  const sq = (x: number, y: number): Point[] => [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]]
  c.fillStyle = 'rgba(34,24,44,.34)'; c.beginPath(); trace(c, hull([...sq(cu, cv), ...sq(cu + sx * len, cv + sy * len)])); c.closePath(); c.fill()
  c.fillStyle = 'rgba(46,34,32,.85)'; c.fillRect(cu - h - .18, cv - h - .18, cs + .36, cs + .36)
  c.fillStyle = rgb(mix(STONE, WARM, .24)); c.fillRect(cu - h, cv - h, cs, cs)
  c.fillStyle = 'rgba(44,32,44,.42)'; const t = cs * .22; if (sx > 0) c.fillRect(cu + h - t, cv - h, t, cs); else c.fillRect(cu - h, cv - h, t, cs); if (sy > 0) c.fillRect(cu - h, cv + h - t, cs, t); else c.fillRect(cu - h, cv - h, cs, t)
  if (s >= 2.4) { c.strokeStyle = 'rgba(60,46,42,.4)'; c.lineWidth = .14; c.beginPath(); for (const k of [-.18, .18]) { c.moveTo(cu + cs * k, cv - h); c.lineTo(cu + cs * k, cv - h * .56); c.moveTo(cu - cs * k, cv + h * .56); c.lineTo(cu - cs * k, cv + h); c.moveTo(cu - h, cv + cs * k); c.lineTo(cu - h * .56, cv + cs * k); c.moveTo(cu + h * .56, cv - cs * k); c.lineTo(cu + h, cv - cs * k) } c.stroke() }
  c.fillStyle = '#2a2220'; c.fillRect(cu - cs * .25, cv - cs * .25, cs * .5, cs * .5)
}

/** Door step, door-side lamp or sign. World feet. */
export function drawDoor(c: Ctx, b: BuiltBuilding, view: DrawView) {
  const d = b.door, s = view.scale, big = ['inn', 'tavern', 'hall', 'mill', 'barn'].includes(b.use)
  frame(c, d.x, d.y, d.angle, () => {
    const w = big ? 4.4 : 3.4
    c.fillStyle = 'rgba(40,28,24,.32)'; c.fillRect(.2, -w / 2 + .4, 2.8, w)
    c.fillStyle = rgb([176, 158, 128]); c.fillRect(0, -w / 2, 2.6, w)
    c.fillStyle = 'rgba(255,244,214,.45)'; c.fillRect(0, -w / 2, 2.6, Math.max(.3, .6 / s))
    c.fillStyle = 'rgba(58,38,24,.85)'; c.fillRect(-.35, -w / 2 + .35, .7, w - .7)
  })
  const sign = ({ inn: [160, 52, 44], tavern: [64, 110, 70], shop: [58, 86, 140], smithy: [48, 42, 46], hall: [150, 120, 40] } as Partial<Record<BuildingUse, Rgb>>)[b.use]
  if (sign) {   // a sign on a bracket at the corner of the door wall, hanging out over the street
    frame(c, d.x, d.y, d.angle, () => {
      const off = (b.use === 'inn' || b.use === 'tavern' ? 6 : 5)
      c.strokeStyle = 'rgba(40,26,18,.9)'; c.lineWidth = Math.max(.3, .9 / s); c.beginPath(); c.moveTo(0, off); c.lineTo(3.4, off); c.stroke()
      c.fillStyle = 'rgba(36,24,24,.3)'; c.fillRect(1.6, off - .1, .6, 2.6)
      c.fillStyle = rgb(sign); c.fillRect(1.4, off - .4, .6, 2.6)
    })
  }
}
/** A warm glow at the lamp of an inn or tavern: drawn after the shadows so that it stays bright. */
export function drawGlow(c: Ctx, b: BuiltBuilding, view: DrawView) {
  if (!['inn', 'tavern'].includes(b.use)) return
  const d = b.door, x = d.x + Math.cos(rad(d.angle)) * 5, y = d.y + Math.sin(rad(d.angle)) * 5, R = 13, g = c.createRadialGradient(x, y, 0, x, y, R)
  g.addColorStop(0, 'rgba(255,214,120,.55)'); g.addColorStop(.35, 'rgba(255,190,90,.25)'); g.addColorStop(1, 'rgba(255,170,70,0)')
  c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill()
  c.fillStyle = 'rgba(255,236,170,.95)'; c.beginPath(); c.arc(x, y, Math.max(.7, 1.2 / view.scale * 1.4), 0, TAU); c.fill()
}

export function rubble(c: Ctx, r: Stream, x: number, y: number, k: number) {
  const n = 5; c.fillStyle = rgb(mul(STONE, .7 + r() * .4)); c.beginPath()
  for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * .5, d = k * (.7 + r() * .5); i ? c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) : c.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d) }
  c.closePath(); c.fill(); c.fillStyle = 'rgba(255,240,200,.3)'; c.beginPath(); c.arc(x - k * .25, y - k * .25, k * .35, 0, TAU); c.fill()
}

