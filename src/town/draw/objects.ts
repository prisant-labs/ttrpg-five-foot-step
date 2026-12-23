// How each object is drawn: one small function each, written once for all three styles.
// A function describes the thing as simple solids in its own feet: u along its length, v along its depth (positive v is its front), z up from the ground.
// It gets a pen. Each style has a pen of its own that turns the solids into paint, ink or a storybook drawing, and a fourth pen casts the shadows.
//
//   k.box(u, v, length, depth, z0, z1, colour, angle)     k.drum(u, v, radius, z0, z1, colour)      k.cone(u, v, radius, z0, z1, colour)
//   k.gable(u, v, length, depth, z0, z1, colour, angle)   a ridge roof, the ridge along the length  k.pyramid(u, v, length, depth, z0, z1, colour)
//   k.pole([u, v, z], [u, v, z], width, colour)           k.sheet([[u, v, z], ...], colour)         a flat piece: cloth, a board, a sail
//   k.flat([[u, v], ...], colour, alpha)   k.disc(u, v, radius, colour, alpha)   on the ground, no shadow
//   k.ball(u, v, z, radius, colour)        k.glow(u, v, z, radius)               k.r()  the thing's own stream of random numbers
import { TAU } from '../core/geometry'
import type { DrawObject, ObjectPen, Point3, Rgb } from './types'
import type { Point } from '../core/types'

export const WOOD = [134, 100, 64], DARK = [92, 68, 46], PLANK = [158, 122, 80], STONE = [170, 162, 144], PALE = [196, 189, 170], IRON = [66, 64, 68], STRAW = [214, 182, 100], THATCH = [196, 164, 92]
const HEADSTONE = [224, 221, 210]
const EARTH = [140, 112, 76], WATER = [92, 134, 142], CREAM = [242, 231, 202], GREEN = [98, 132, 70], CLOTH = [[186, 62, 52], [62, 100, 150], [70, 130, 88], [206, 152, 54], [126, 72, 130]], RED = [160, 60, 48], SLATE = [98, 108, 124]
const tone = (c: Rgb, f: number) => c.map((v) => Math.max(0, Math.min(255, v * f)))
export const clothOf = (o: { colour?: number }) => CLOTH[(o.colour ?? 0) % CLOTH.length]

// ---- pieces that several things share
function awning(k: ObjectPen, L: number, D: number, z: number, col: Rgb) { const n = Math.max(5, Math.round(L / 1.4)), w = L / n; for (let i = 0; i < n; i++) { const u = -L / 2 + i * w; k.sheet([[u, -D / 2, z + 1.4], [u + w, -D / 2, z + 1.4], [u + w, D / 2, z], [u, D / 2, z]], i % 2 ? CREAM : col, i ? 0 : L) } }
function posts(k: ObjectPen, L: number, D: number, z: number, w = .5) { for (const u of [-1, 1]) for (const v of [-1, 1]) k.pole([u * (L / 2 - .4), v * (D / 2 - .4), 0], [u * (L / 2 - .4), v * (D / 2 - .4), z], w, DARK) }
function wheel(k: ObjectPen, u: number, v: number, r: number) { k.drumSide(u, v, r, .5, DARK) }
function railing(k: ObjectPen, L: number, D: number, z = 3.4, gap = 0) {
  const side = (a: Point, b: Point) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 5)); for (let i = 0; i <= n; i++) k.pole([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0], [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, z], .5, DARK); for (const h of [.45, .85]) k.pole([a[0], a[1], z * h], [b[0], b[1], z * h], .4, WOOD) }
  const x = L / 2, y = D / 2; side([-x, -y], [x, -y]); side([-x, -y], [-x, y]); side([x, -y], [x, y]); if (gap) { side([-x, y], [-gap / 2, y]); side([gap / 2, y], [x, y]) } else side([-x, y], [x, y])
}
function stones(k: ObjectPen, n: number, L: number, D: number, lo: number, hi: number, col = STONE) { for (let i = 0; i < n; i++) { const a = k.r() * TAU, d = Math.sqrt(k.r()), s = lo + k.r() * (hi - lo); k.rock(Math.cos(a) * d * L / 2, Math.sin(a) * d * D / 2, s, s * (.5 + k.r() * .5), tone(col, .82 + k.r() * .32)) } }
function barrel(k: ObjectPen, u: number, v: number, r = 1.2, h = 3) { k.drum(u, v, r, 0, h, [142, 104, 62], IRON) }
function crate(k: ObjectPen, u: number, v: number, s: number, z = 0, a = 0) { k.box(u, v, s, s, z, z + s * .9, PLANK, a, true) }
function sack(k: ObjectPen, u: number, v: number, r = 1.1, z = 0) { k.ball(u, v, z + r * .6, r, [200, 180, 140]) }
function plinth(k: ObjectPen, L: number, z = 1.2) { k.box(0, 0, L, L, 0, z * .5, tone(STONE, .92)); k.box(0, 0, L * .74, L * .74, z * .5, z, STONE) }
function hull3(k: ObjectPen, L: number, W: number, h: number, col: Rgb, inner: Rgb) {
  const n = 9, edge = (s: number, w: number, z: number) => Array.from({ length: n + 1 }, (_, i): Point3 => { const t = i / n, f = Math.sin(Math.PI * Math.min(1, .16 + t * .92)) ** .62; return [-L / 2 + L * t, s * W / 2 * w * f, z] })
  k.hull([...edge(-1, 1, h), ...edge(1, 1, h).reverse()], [...edge(-1, .72, 0), ...edge(1, .72, 0).reverse()], col); k.sheet([...edge(-1, .74, h * .98), ...edge(1, .74, h * .98).reverse()], inner)
}
const flowers = [[214, 92, 92], [236, 200, 88], [200, 140, 190], [240, 236, 220], [130, 140, 210]]

export const DRAW: Record<string, DrawObject> = {
  // ---- market
  stall(k, o, L, D) { k.box(0, .4, L - 1.4, D - 2.6, 0, 3, WOOD); for (let i = 0; i < 5; i++) k.ball(-L / 2 + 1.6 + i * (L - 3.2) / 4, D / 2 - 1.3, 3.2, .7, flowers[(i + (o.colour ?? 0)) % 5]); posts(k, L, D, 6.6); awning(k, L, D * .82, 6.4, clothOf(o)) },
  'long-stall'(k, o, L, D) { DRAW.stall(k, o, L, D); k.pole([0, D / 2 - .5, 0], [0, D / 2 - .5, 6.6], .5, DARK) },
  tent(k, o, L) { const c = clothOf(o), R = L / 2, n = 12; k.cone(0, 0, R, 0, 1, tone(CREAM, .8)); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; k.sheet([[Math.cos(a) * R, Math.sin(a) * R, 3], [Math.cos(b) * R, Math.sin(b) * R, 3], [0, 0, 11]], i % 2 ? CREAM : c, i ? 0 : L) } k.pole([0, 0, 10.6], [0, 0, 13.4], .35, DARK); k.sheet([[0, 0, 13.4], [2.6, 0, 12.8], [0, 0, 12.1]], c) },
  'market-cross'(k, o, L) { for (const [f, z] of [[1, 1], [.74, 2], [.5, 3]]) k.box(0, 0, L * f, L * f, z - 1, z, tone(STONE, .88 + z * .06)); k.box(0, 0, 1.6, 1.6, 3, 13, PALE); k.box(0, 0, 4.6, 1.1, 11, 12.2, PALE); k.box(0, 0, 1.2, 1.2, 13, 15.6, PALE) },
  wagon(k, o, L, D) { for (const u of [-.3, .3]) for (const v of [-1, 1]) wheel(k, u * L * .8, v * (D / 2 - .4), 1.9); k.box(-.6, 0, L * .74, D - 2, 1.6, 3.6, WOOD); const n = 6, W = D - 1.6; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI; k.sheet([[-L * .4, -Math.cos(a) * W / 2, 3.4 + Math.sin(a) * 3], [L * .3, -Math.cos(a) * W / 2, 3.4 + Math.sin(a) * 3], [L * .3, -Math.cos(b) * W / 2, 3.4 + Math.sin(b) * 3], [-L * .4, -Math.cos(b) * W / 2, 3.4 + Math.sin(b) * 3]], tone(CREAM, .84 + i * .035), i ? 0 : L) } k.pole([L * .34, 0, 2], [L / 2 + 2.6, 0, 1], .5, DARK) },
  handcart(k, o, L, D) { for (const v of [-1, 1]) wheel(k, -.6, v * (D / 2 - .3), 1.5); k.box(-1, 0, L * .62, D - 1.4, 1.2, 2.7, PLANK, 0, true); for (const v of [-1, 1]) k.pole([1.6, v * (D * .3), 1.8], [L / 2 + .4, v * (D * .26), 1.4], .4, DARK); sack(k, -2.2, -.4, 1, 2); sack(k, -.4, .5, .9, 2) },
  crates(k) { crate(k, -1.3, -1, 2.8, 0, 8); crate(k, 1.7, -.9, 2.5, 0, -10); crate(k, .1, 1.7, 2.4, 0, 20); crate(k, -1, -1, 2.1, 2.5, -6) },
  barrels(k) { barrel(k, -1.6, -1.3); barrel(k, 1.3, -1.5); barrel(k, -.1, 1.2) },
  sacks(k) { sack(k, -1.4, .2, 1.2); sack(k, .8, .5, 1.2); sack(k, -.2, -1, 1.1); sack(k, -.3, .1, 1, 1.2) },
  stage(k, o, L, D) { k.box(0, 0, L, D, 0, 3, PLANK, 0, true); for (const u of [-1, 1]) k.pole([u * (L / 2 - .5), -D / 2 + .5, 3], [u * (L / 2 - .5), -D / 2 + .5, 11], .6, DARK); k.sheet([[-L / 2 + .5, -D / 2 + .5, 11], [L / 2 - .5, -D / 2 + .5, 11], [L / 2 - .5, -D / 2 + 1.6, 4], [-L / 2 + .5, -D / 2 + 1.6, 4]], RED, L); k.box(0, D / 2 + 1, 4, 2, 0, 1.4, WOOD) },
  // ---- street
  lamp(k) { k.box(0, 0, 1.4, 1.4, 0, .8, STONE); k.pole([0, 0, .6], [0, 0, 8.6], .55, IRON); k.box(0, 0, 1.6, 1.6, 8.4, 10, [250, 214, 130]); k.pyramid(0, 0, 2.2, 2.2, 10, 11, IRON); k.glow(0, 0, 9, 12) },
  signpost(k) { k.pole([0, 0, 0], [0, 0, 8], .6, DARK); k.board([.2, 0, 6.6], 4.4, 1.1, 14, PLANK); k.board([-.2, 0, 5.2], 4, 1.1, 168, PLANK) },
  'notice-board'(k, o, L) { for (const u of [-1, 1]) k.pole([u * (L / 2 - .5), 0, 0], [u * (L / 2 - .5), 0, 6.4], .6, DARK); k.box(0, 0, L - 1.2, .5, 2.4, 5.8, PLANK); for (const [u, z] of [[-1.7, 4.2], [.1, 3.6], [1.7, 4.4]]) k.sheet([[u - .6, .4, z - .8], [u + .6, .4, z - .8], [u + .6, .4, z + .8], [u - .6, .4, z + .8]], CREAM); k.gable(0, 0, L + .6, 2.4, 6, 7, DARK) },
  fountain(k, o, L) { const R = L / 2; k.drum(0, 0, R, 0, 2.4, STONE); k.water(0, 0, R - 1.2, 2.4); k.drum(0, 0, 1.4, 2, 5.4, PALE); k.drum(0, 0, 3.4, 5.2, 6, PALE); k.water(0, 0, 2.7, 6); k.drum(0, 0, .6, 6, 8, PALE); k.spray(0, 0, 8, 5) },
  bench(k, o, L, D) { for (const u of [-1, 1]) k.box(u * (L / 2 - .8), 0, .6, D * .8, 0, 1.5, STONE); k.box(0, 0, L, D, 1.5, 1.9, PLANK) },
  stocks(k, o, L, D) { k.box(0, 0, L, D, 0, .8, PLANK, 0, true); for (const u of [-1, 1]) k.box(u * (L / 2 - .6), -.4, .7, .8, .8, 5, DARK); k.box(0, -.4, L - 1.6, .6, 2.8, 4.8, WOOD); for (const u of [-1.3, 0, 1.3]) k.dot(u, -.05, 3.8, .36, [40, 28, 22]) },
  gallows(k, o, L, D) { k.box(0, 0, L, D, 0, 4, PLANK, 0, true); k.pole([-L / 2 + 1.4, 0, 4], [-L / 2 + 1.4, 0, 14], .9, DARK); k.pole([-L / 2 + 1.2, 0, 13.6], [L / 2 - 3, 0, 13.6], .8, DARK); k.pole([-L / 2 + 1.4, 0, 11], [-L / 2 + 3.8, 0, 13.6], .5, DARK); k.pole([L / 2 - 3.6, 0, 13.4], [L / 2 - 3.6, 0, 9.4], .25, [190, 164, 116]) },
  milestone(k) { k.box(0, 0, 1.8, 1.1, 0, 2.6, PALE); k.box(0, 0, 1.2, 1, 2.6, 3.1, PALE) },
  steps(k, o, L, D) { const n = 5; for (let i = 0; i < n; i++) k.box(-L / 2 + L / n * (i + .5), 0, L / n, D, 0, .5 + (n - i) * .45, tone(PALE, .86 + (i % 2) * .12)) },
  // ---- yard
  well(k, o, L) { const R = L / 2 - .3; k.drum(0, 0, R, 0, 2.8, STONE); k.water(0, 0, R * .62, 2.7, true); for (const u of [-1, 1]) k.pole([u * (R - .3), 0, 2.4], [u * (R - .3), 0, 6.4], .55, DARK); k.pole([-R, 0, 5.4], [R, 0, 5.4], .5, WOOD); k.gable(0, 0, L + .6, 3.6, 6, 7.6, [132, 92, 60]) },
  'washing-line'(k, o, L) { for (const u of [-1, 1]) k.pole([u * L / 2, 0, 0], [u * L / 2, 0, 6.4], .5, DARK); k.pole([-L / 2, 0, 6.2], [L / 2, 0, 6.2], .14, [220, 212, 190]); for (let i = 0; i < 5; i++) { const u = -L / 2 + 2 + i * (L - 4) / 4, w = 1 + k.r() * .4, h = 2.4 + k.r() * 1.6; k.sheet([[u - w, 0, 6.1], [u + w, 0, 6.1], [u + w, .5, 6.1 - h], [u - w, .5, 6.1 - h]], [CREAM, CLOTH[1], CREAM, CLOTH[3], [214, 206, 214]][i], 2) } },
  woodpile(k, o, L, D) { for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) k.log(-L / 2 + .4, L / 2 - .4, (i - (3 - row) / 2) * D / 4.4, .5 + row * .95, .55, tone(PLANK, .84 + k.r() * .3)) },
  'chopping-block'(k) { k.drum(-1, 0, 1.2, 0, 1.6, PLANK, DARK); k.pole([-.8, 0, 1.7], [1.2, .5, 3.2], .3, WOOD); k.box(-1, 0, .9, .5, 1.6, 2.2, IRON, 20); for (let i = 0; i < 4; i++) k.log(.6 + i * .3, 2 + i * .1, -1.2 + i * .7, .3, .32, tone(PLANK, .9 + k.r() * .2)) },
  anvil(k, o, L, D) { k.box(-L / 2 + 2, -.6, 3.6, D - 2, 0, 3, STONE); k.box(-L / 2 + 2, -.6, 2.4, D - 3.6, 3, 3.3, [232, 120, 48]); k.glow(-L / 2 + 2, -.6, 3.4, 8); k.drum(2.4, .8, 1, 0, 1.7, DARK); k.box(2.4, .8, 2.6, .9, 1.7, 2.7, IRON); barrel(k, 3.2, -2.2, .9, 2.4) },
  oven(k, o, L, D) { k.box(0, 0, L, D, 0, 2, STONE); k.dome(0, 0, L / 2 - .7, 2, 6.4, [188, 150, 114]); k.box(0, D / 2 - .8, 2, 1, 2, 3.8, [44, 30, 26]); k.drum(0, -1.6, .7, 5.4, 7.6, tone(STONE, .9)) },
  vat(k, o, L) { const c = [[94, 72, 44], [118, 90, 50], [102, 104, 62], [128, 62, 56], [70, 84, 116]][Math.floor(k.r() * 5)]; k.drum(0, 0, L / 2, 0, 1.7, WOOD, IRON); k.disc(0, 0, L / 2 - .7, c, 1, 1.7) },
  dovecote(k, o, L) { const R = L / 2 - .6; k.drum(0, 0, R, 0, 11, PALE); for (const z of [5, 8]) for (const u of [-1.5, 0, 1.5]) k.dot(u, R, z, .34, [60, 46, 40]); k.cone(0, 0, R + .8, 11, 16, [150, 88, 62]) },
  midden(k, o, L, D) { k.mound(0, 0, L / 2, D / 2, 2.6, [104, 82, 54]); for (let i = 0; i < 12; i++) k.dot((k.r() - .5) * L * .6, (k.r() - .5) * D * .6, 1.6, .3, STRAW) },
  // ---- farm
  haystack(k, o, L) { k.drum(0, 0, L / 2 - .4, 0, 4, STRAW); k.cone(0, 0, L / 2 + .2, 3.6, 10, [226, 196, 116]); k.pole([0, 0, 9.4], [0, 0, 11.4], .3, DARK) },
  trough(k, o, L, D) { k.box(0, 0, L, D, 0, 1.8, WOOD); k.flat([[-L / 2 + .5, -D / 2 + .5], [L / 2 - .5, -D / 2 + .5], [L / 2 - .5, D / 2 - .5], [-L / 2 + .5, D / 2 - .5]], WATER, 1, 1.8) },
  coop(k, o, L, D) { k.box(-.4, 0, L - 1.4, D - 1, 1, 4.2, PLANK, 0, true); k.box(-.4, D / 2 - .5, 1.4, .2, 1.4, 3, [50, 36, 28]); k.gable(-.4, 0, L - .4, D + .2, 4.2, 6.4, THATCH); for (let i = 0; i < 3; i++) { const u = L / 2 - .4 - i * 1.6, v = D / 2 + 1 + k.r(); k.ball(u, v, .7, .55, i === 1 ? [150, 80, 52] : CREAM); k.dot(u + .4, v, 1.3, .22, RED) } },
  pigsty(k, o, L, D) { k.flat([[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]], [120, 92, 62], .85); k.box(-L / 2 + 3.4, 0, 6.4, D - 2, 0, 3.6, WOOD); k.gable(-L / 2 + 3.4, 0, 7.2, D - .8, 3.6, 5.6, THATCH, 0); for (const [u, v] of [[2, -2], [5, 2.2]]) { k.ball(u, v, 1.1, 1.3, [222, 168, 152]); k.ball(u + 1.3, v, 1.2, .75, [214, 156, 142]) } railing(k, L, D, 3) },
  sheepfold(k, o, L, D) { k.flat([[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]], [152, 158, 96], .7); for (let i = 0; i < 6; i++) { const u = (k.r() - .5) * (L - 6), v = (k.r() - .5) * (D - 6); k.ball(u, v, 1.4, 1.25, [238, 232, 214]); k.ball(u + 1.2, v + .1, 1.6, .55, [70, 60, 56]) } railing(k, L, D, 3.4, 5) },
  scarecrow(k) { k.pole([0, 0, 0], [0, 0, 6], .45, DARK); k.pole([-2.4, 0, 4.6], [2.4, 0, 4.6], .4, DARK); k.sheet([[-2, .1, 4.9], [2, .1, 4.9], [1.1, .3, 2.2], [-1.1, .3, 2.2]], [142, 88, 58], 3); k.ball(0, 0, 5.9, .8, STRAW); k.cone(0, 0, 1.3, 6.3, 7.6, [110, 84, 54]) },
  plough(k, o, L) { k.pole([-L / 2, 0, 2.8], [1, 0, .6], .5, WOOD); k.pole([-L / 2, 1.2, 3], [-.4, 0, .8], .45, WOOD); k.pole([-1, 0, 1.4], [L / 2, 0, 1.6], .6, DARK); k.sheet([[-.4, 0, 0], [2, .3, .3], [.8, .8, 1.8], [-.8, .4, 1.5]], IRON); wheel(k, L / 2 - 1, .3, 1) },
  beehives(k, o, L) { k.box(0, 0, L, 2.4, 1, 1.5, PLANK); for (const u of [-1, 1]) k.box(u * (L / 2 - 1), 0, .6, 2, 0, 1, DARK); for (let i = 0; i < 4; i++) { const u = -L / 2 + 1.7 + i * (L - 3.4) / 3; k.dome(u, 0, 1.15, 1.5, 3.9, STRAW); k.dot(u, 1.05, 1.9, .24, [70, 46, 26]) } },
  // ---- waterside
  'rowing-boat'(k, o, L, D) { hull3(k, L, D, 1.6, WOOD, [104, 76, 50]); for (const u of [-.18, .16]) k.box(u * L, 0, .8, D * .66, 1.1, 1.5, PLANK); k.pole([-.5, -D * .3, 1.8], [L * .22, D * .34, 1.8], .28, CREAM) },
  'fishing-boat'(k, o, L, D) { hull3(k, L, D, 2.6, [120, 78, 54], [150, 112, 74]); k.box(-L * .24, 0, L * .2, D * .56, 2, 4.4, PLANK); k.pole([L * .08, 0, 2], [L * .08, 0, 15], .6, DARK); k.sheet([[L * .08, 0, 14], [L * .08, 0, 4.4], [-L * .3, D * .3, 5]], tone(CREAM, .96), L * .5); k.pole([L * .08, 0, 4.4], [-L * .3, D * .3, 5], .35, WOOD) },
  barge(k, o, L, D) { hull3(k, L, D, 2.8, [112, 82, 56], [146, 114, 78]); k.box(-L * .3, 0, L * .17, D * .64, 2.4, 6, WOOD); k.box(-L * .3, 0, L * .2, D * .74, 6, 6.5, RED); for (let i = 0; i < 6; i++) crate(k, -L * .1 + (i % 3) * 3.6, (i < 3 ? -1 : 1) * D * .18, 2.8, 2.4, k.r() * 14 - 7); barrel(k, L * .24, -1.4, 1.2, 4.6); barrel(k, L * .28, 1.4, 1.2, 4.6) },
  landing(k, o, L, D) { for (let u = -L / 2 + 1; u <= L / 2; u += 6) for (const v of [-1, 1]) k.pole([u, v * (D / 2 - .3), -1], [u, v * (D / 2 - .3), 4], .8, DARK); k.deck(0, 0, L, D, 2.4, PLANK) },
  crane(k, o, L) { k.drum(-L / 2 + 4, 0, 3.4, 0, 3, STONE); k.box(-L / 2 + 4, 0, 4, 4, 3, 9, WOOD); k.pyramid(-L / 2 + 4, 0, 5, 5, 9, 12, [120, 78, 54]); k.pole([-L / 2 + 5, 0, 7], [L / 2, 0, 21], 1, DARK); k.pole([-L / 2 + 2, 0, 9], [L / 2 - 2, 0, 20], .35, [200, 180, 140]); k.pole([L / 2, 0, 21], [L / 2, 0, 6], .25, [200, 180, 140]); crate(k, L / 2, 0, 2.6, 3.4) },
  mooring(k, o, L) { for (const u of [-1, 0, 1]) { k.pole([u * (L / 2 - .6), 0, -1], [u * (L / 2 - .6), 0, 3], 1.1, DARK); k.dot(u * (L / 2 - .6), 0, 3, .5, PLANK) } for (const u of [-1, 0]) k.pole([u * (L / 2 - .6), 0, 2.2], [(u + 1) * (L / 2 - .6), 0, 2.2], .2, [200, 180, 140]) },
  'fish-racks'(k, o, L, D) { for (const v of [-1, 1]) { for (const u of [-1, 1]) k.pole([u * (L / 2 - .4), v * (D / 2 - .4), 0], [u * (L / 2 - .4), v * (D / 2 - .4), 5.6], .4, DARK); k.pole([-L / 2, v * (D / 2 - .4), 5.4], [L / 2, v * (D / 2 - .4), 5.4], .35, WOOD); for (let i = 0; i < 8; i++) { const u = -L / 2 + 1 + i * (L - 2) / 7; k.sheet([[u - .35, v * (D / 2 - .4), 5.2], [u + .35, v * (D / 2 - .4), 5.2], [u, v * (D / 2 - .4) + .4, 3.2]], [176, 186, 188]) } } },
  weir(k, o, L) { k.box(0, 0, L, 2.6, 0, 1, STONE); for (let i = 0; i < L * 1.8; i++) k.foam((k.r() - .5) * L, 1.6 + k.r() * k.r() * 9, .4 + k.r() * .9) },
  'water-wheel'(k, o, L, D) { for (let i = 0; i < 8; i++) k.foam((k.r() < .5 ? -1 : 1) * (L / 2 - 1 + k.r() * 3), (k.r() - .5) * D, .6 + k.r()); k.wheelUp(0, 0, L / 2 - 1, D - 2, WOOD); k.pole([0, -D / 2 - .6, L / 2 - 1], [0, D / 2 + .6, L / 2 - 1], .9, IRON) },
  // ---- defence
  watchtower(k, o, L) { const s = L / 2 - 1; for (const u of [-1, 1]) for (const v of [-1, 1]) k.pole([u * s, v * s, 0], [u * s * .8, v * s * .8, 18], .9, DARK); for (const v of [-1, 1]) { k.pole([-s, v * s, 1], [s * .85, v * s * .85, 15], .45, WOOD); k.pole([s, v * s, 1], [-s * .85, v * s * .85, 15], .45, WOOD) } k.box(0, 0, L - 1, L - 1, 17, 18.4, PLANK, 0, true); k.box(0, L / 2 - .8, L - 1, .5, 18.4, 21, WOOD); k.pyramid(0, 0, L + .6, L + .6, 25, 30, THATCH) },
  gatehouse(k, o, L, D) { for (const u of [-1, 1]) { k.box(u * (L / 2 - 6), 0, 12, D, 0, 24, STONE); k.battlements(u * (L / 2 - 6), 0, 12, D, 24, STONE) } k.box(0, 0, L - 23, D - 5, 11, 20, tone(STONE, .94)); k.battlements(0, 0, L - 23, D - 5, 20, STONE); k.box(0, D / 2 - 2.4, L - 24, .5, 0, 11, [70, 50, 36]); k.arch(0, D / 2 - 2, L - 25, 10, [44, 34, 30]) },
  'wall-tower'(k, o, L) { k.drum(0, 0, L / 2 - 1, 0, 22, STONE); k.drum(0, 0, L / 2, 22, 25, tone(PALE, .98)); k.disc(0, 0, L / 2 - 2, [128, 118, 104], 1, 25); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.box(Math.cos(a) * (L / 2 - .9), Math.sin(a) * (L / 2 - .9), 1.7, 2.6, 25, 27.4, PALE, a * 360 / TAU) } },
  barricade(k, o, L) { for (let i = 0; i < 6; i++) { const u = -L / 2 + 1 + i * (L - 2) / 5; k.pole([u - 1.2, -1.5, 0], [u + 1, 1.8, 4.4], .5, i % 2 ? WOOD : DARK); k.pole([u + 1.2, -1.5, 0], [u - 1, 1.8, 4.2], .5, i % 2 ? DARK : WOOD) } k.pole([-L / 2, 0, 2.2], [L / 2, 0, 2.2], .7, WOOD) },
  ballista(k, o, L, D) { for (const v of [-1, 1]) k.pole([-L / 2 + 1, v * 2.6, 0], [1, 0, 3], .7, DARK); k.pole([L / 2 - 3, 0, 0], [L / 2 - 4, 0, 3], .7, DARK); k.box(0, 0, L, 1.2, 3, 4, WOOD); k.pole([L / 2 - 3, 0, 4.2], [L / 2 - 5, -D / 2, 4.6], .7, PLANK); k.pole([L / 2 - 3, 0, 4.2], [L / 2 - 5, D / 2, 4.6], .7, PLANK); k.pole([L / 2 - 5, -D / 2, 4.6], [-2.4, 0, 4.4], .18, CREAM); k.pole([L / 2 - 5, D / 2, 4.6], [-2.4, 0, 4.4], .18, CREAM); k.pole([-2.4, 0, 4.5], [L / 2 + .6, 0, 4.5], .3, IRON) },
  brazier(k) { for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.pole([Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0], [Math.cos(a) * .7, Math.sin(a) * .7, 2.4], .3, IRON) } k.drum(0, 0, 1.4, 2.2, 3.2, IRON); k.cone(0, 0, 1.1, 3.1, 5.2, [244, 150, 54]); k.glow(0, 0, 3.6, 13) },
  dummies(k, o, L) { for (const u of [-1, 0, 1]) { const x = u * (L / 2 - 1.6); k.pole([x, 0, 0], [x, 0, 5], .5, DARK); k.pole([x - 1.4, 0, 4], [x + 1.4, 0, 4], .4, DARK); k.box(x, 0, 1.3, 1, 2, 4.4, STRAW); k.ball(x, 0, 5.2, .7, STRAW) } },
  'sentry-box'(k, o, L, D) { k.box(0, 0, L - .8, D - .8, 0, 7, PLANK, 0, true); k.box(0, D / 2 - .4, 2, .3, 0, 5.8, [54, 40, 32]); k.pyramid(0, 0, L + .2, D + .2, 7, 9.6, SLATE) },
  // ---- holy and ruin
  'stone-circle'(k, o, L) { const R = L / 2 - 2; k.disc(0, 0, R - 1, [164, 158, 128], .55); const n = 12; for (let i = 0; i < n; i++) { const a = i / n * TAU + k.r() * .1; k.box(Math.cos(a) * R, Math.sin(a) * R, 1.8, 3, 0, 5 + k.r() * 2.4, tone(STONE, .86 + k.r() * .26), a * 360 / TAU) } k.box(0, 0, 3.4, 2.4, 0, 2.6, PALE); k.glow(0, 0, 3, 9) },
  'standing-stone'(k) { k.box(0, 0, 3.4, 2, 0, 8, tone(STONE, .94)); k.box(.3, 0, 2, 1.5, 8, 9.6, tone(STONE, .98)) },
  altar(k, o, L, D) { k.box(0, 0, L, D, 0, .7, STONE); k.box(0, 0, L - 2.4, D - 2, .7, 3.4, PALE); k.box(0, 0, L - 1.6, D - 1.4, 3.4, 4, PALE); k.sheet([[-1, -D / 2 + .7, 4.05], [1, -D / 2 + .7, 4.05], [1, D / 2 - .7, 4.05], [-1, D / 2 - .7, 4.05]], RED); for (const u of [-1, 1]) k.drum(u * (L / 2 - 1.8), 0, .3, 4, 5.2, CREAM) },
  shrine(k, o, L) { plinth(k, L); k.box(0, 0, 2, 2, 1.2, 6, PALE); k.box(0, 0, 2.6, 2.6, 6, 8, [250, 214, 130]); k.pyramid(0, 0, 4, 4, 8, 10.4, SLATE); k.glow(0, 0, 7, 10) },
  graves(k, o, L, D) { for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { if (k.r() < .14) continue; const u = -L / 2 + 2 + i * (L - 4) / 4 + (k.r() - .5) * .8, v = -D / 2 + 1.4 + j * (D - 3.6) / 2; k.flat([[u - 1, v + .4], [u + 1, v + .4], [u + 1, v + 3.4], [u - 1, v + 3.4]], [104, 88, 62], .82); if (k.r() < .3) { k.box(u, v, .6, .6, 0, 3.4, HEADSTONE); k.box(u, v, 2, .6, 2, 2.6, HEADSTONE) } else k.box(u, v, 1.9, .9, 0, 2.4 + k.r() * .6, tone(HEADSTONE, .93 + k.r() * .1)) } },
  statue(k, o, L) { plinth(k, L, 2); k.box(0, 0, 3, 3, 2, 5.4, PALE); k.drum(0, 0, 1.1, 5.4, 10, tone(PALE, .94)); k.ball(0, 0, 10.8, .9, PALE); k.pole([.8, .2, 9], [2.6, .4, 12.8], .5, PALE) },
  'ruined-wall'(k, o, L, D) { let u = -L / 2; while (u < L / 2 - 1) { const w = 2 + k.r() * 2.6, h = 2 + k.r() * 5.4; if (k.r() < .82) k.box(u + w / 2, 0, Math.min(w, L / 2 - u), 2.2, 0, h, tone(STONE, .86 + k.r() * .24)); u += w } for (let i = 0; i < 7; i++) k.rock((k.r() - .5) * L, (k.r() < .5 ? -1 : 1) * (1.4 + k.r() * (D / 2 - 1)), .5 + k.r() * .7, .7, tone(STONE, .9)) },
  rubble(k, o, L, D) { stones(k, 16, L, D, .5, 1.5) },
  // ---- trees that are not drawn as crowns
  flowers(k, o, L, D) { k.flat([[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]], EARTH, .9); for (let v = -D / 2 + .7; v < D / 2; v += 1.1) for (let u = -L / 2 + .7; u < L / 2; u += 1.1) { const x = u + (k.r() - .5) * .5, y = v + (k.r() - .5) * .5; k.ball(x, y, .5, .55, tone(GREEN, .9 + k.r() * .3)); if (k.r() < .7) k.dot(x, y, 1.1, .3, flowers[Math.floor(k.r() * 5)]) } },
  stump(k, o, L) { k.drum(0, 0, L / 2 - .6, 0, 1.4, DARK); k.disc(0, 0, L / 2 - .9, [198, 164, 112], 1, 1.4); k.ring(0, 0, L / 4 - .3, .14, [140, 104, 64], 1.4) },
  log(k, o, L, D) { k.log(-L / 2, L / 2, 0, D * .36, D * .36, WOOD); k.ball(-L * .2, -D * .2, D * .7, .7, GREEN); k.ball(L * .15, D * .1, D * .7, .5, GREEN) },
}
