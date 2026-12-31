// The pictures in the panels that show more than one thing: a building with what tells it apart, a roof close by, the three settings, and a named place as it
// lies on the map. Each is a very small town that the map's own pens draw. They are drawn for the size they have on the screen, two pixels to one, because the
// fine pen lines that tell the roofs apart in Ink and wash are lost when a larger picture is made small.
import * as T from '../core'
import { drawTown } from '../draw'
import { store } from './app'
import type { Item, SettingId } from './app'
import { lazy } from './thumbs'

const M = 300
/** What stands in a picture: kind, x and y in feet, and then the angle and which of its colours. */
type Thing = [kind: T.ObjectKind, x: number, y: number, angle?: number, colour?: number]
type Block = [kind: T.BuildingKind, x: number, y: number, angle?: number, roof?: T.Roof]
interface Parts { buildings?: Block[]; objects?: Thing[]; roads?: [T.RoadKind, T.Point[], number?][]; water?: [T.Point[], number][]; fields?: [T.Crop, x: number, y: number, w: number, d: number][]; walls?: [T.WallKind, T.Point[]][] }
/** A town of a few things round the point (300, 300). Every x and y is measured from there. */
function little(p: Parts): T.TownDocument {
  const at = (l: T.Point[]): T.Point[] => l.map(([x, y]) => [M + x, M + y]), empty = T.newTown({ size: [2 * M, 2 * M] })
  return { ...empty,
    buildings: (p.buildings ?? []).map(([kind, x, y, angle = 0, roof], i) => ({ id: 'b' + i, ...T.newBuilding(empty, kind, M + x, M + y, { free: true, angle, roof }) })),
    objects: (p.objects ?? []).map(([kind, x, y, angle = 0, colour], i) => ({ id: 'o' + i, ...T.newObject(kind, M + x, M + y, { angle }), ...(colour === undefined ? {} : { colour }) })),
    roads: (p.roads ?? []).map(([kind, line, width], i) => ({ id: 'r' + i, kind, line: at(line), ...(width ? { width } : {}) })),
    waters: (p.water ?? []).map(([line, width], i) => ({ id: 'w' + i, op: 'add' as const, line: at(line), width })),
    fields: (p.fields ?? []).map(([crop, x, y, w, d], i) => ({ id: 'f' + i, ...T.newField({ type: 'rect', x: M + x, y: M + y, length: w, depth: d, angle: 0 }, crop) })),
    walls: (p.walls ?? []).map(([kind, line], i) => ({ id: 'v' + i, kind, line: at(line) })) }
}
interface Look { doc: T.TownDocument; cx: number; cy: number }
/** Draws `wide` feet of a town round (cx, cy) on the whole canvas. A pen is as thin at every scale, so `dpr` 2 suits a picture that is shown at half its size, and a
 *  higher one looks through a magnifying glass: every pen line is thicker, and further from the next. */
function onto(cv: HTMLCanvasElement, wide: number, style: T.StyleId, { doc, cx, cy }: Look, dpr = 2) {
  const width = cv.width / dpr, height = cv.height / dpr, scale = width / wide
  drawTown(cv.getContext('2d')!, doc, { scale, dpr, single: true, originX: cx - wide / 2, originY: cy - height / scale / 2, width, height }, style)
}
const picture = (key: string, w: number, h: number, wide: number, style: T.StyleId, make: () => Look, sig?: string) => lazy(w * 2, h * 2, `${style}|${key}`, (cv) => onto(cv, wide, style, make()), sig)
/** Storybook draws a building with its height, so it reaches further up the picture there. */
const lift = (style: T.StyleId, feet: number) => style === 'storybook' ? feet : 0

// ---- buildings and roofs -----------------------------------------------------------------------------------------------
/** What stands beside each building, so that its picture shows what goes on there. x is feet from its middle, y is feet from its front wall. */
const BESIDE: Record<T.BuildingKind, Thing[]> = {
  cottage: [['washing-line', -7, 11], ['flowers', 10, 3]],
  house: [['flowers', -10, 3], ['flowers', 10, 3], ['apple', 17, 11]],
  shop: [['stall', -9, 9, 0, 0], ['crates', 6, 7], ['sacks', 14, 6]],
  inn: [['wagon', -13, 11, 4], ['trough', 9, 5], ['barrels', 20, 6]],
  tavern: [['barrels', -14, 6], ['bench', 1, 5], ['bench', 1, 11], ['bench', 12, 5], ['bench', 12, 11]],
  hall: [['notice-board', -17, 7], ['lamp', -8, 9], ['lamp', 8, 9], ['statue', 20, 11]],
  temple: [['graves', -17, 14], ['graves', 17, 14]],
  smithy: [['anvil', -7, 9], ['woodpile', 9, 6], ['handcart', 9, 13]],
  mill: [['water-wheel', 25, -12, 90], ['sacks', -12, 5], ['sacks', -6, 7], ['handcart', 5, 9]],
  barn: [['haystack', -13, 13], ['plough', 5, 9], ['trough', 17, 6]],
  granary: [['sacks', -9, 5], ['sacks', -4, 8], ['handcart', 8, 8]],
  shed: [['woodpile', -5, 6], ['chopping-block', 6, 8]],
  tower: [['sentry-box', -9, 7], ['brazier', 0, 9], ['barricade', 12, 11]],
  ruin: [['rubble', -10, 9], ['bush', 9, 6], ['rubble', 13, 13]],
}
/** The pen lines of a roof in Ink and wash, through a magnifying glass. There the lines are all that tells one roof from another, and on a small picture nobody
 *  can see them. It is nothing but the lit side of a large roof. */
const penLines = (cv: HTMLCanvasElement, roof: T.Roof) => onto(cv, 11 * cv.width / 96, 'ink', { cx: M - 11, cy: M + 6.5, doc: little({ buildings: [['barn', 0, 0, 0, roof]] }) }, 6.4)
/** One building with a roof (without one: its usual roof). A larger building is drawn larger, but a shed can still be seen. */
export function buildingPicture(kind: T.BuildingKind, roof?: T.Roof, style = store.doc.style) {
  const k = T.BUILDINGS[kind], own = k.roof === 'none' ? 'none' : roof ?? k.roof, tall = lift(style, T.heightOf({ ...k, roof: own }, k.use).ridge * .5), wide = Math.max(30 + .75 * Math.max(k.length, k.depth), k.depth + tall + 22)
  return lazy(156, 156, `${style}|building|${kind}|${own}`, (cv) => {
    onto(cv, wide, style, { cx: M + (kind === 'mill' ? 4 : 0), cy: M + 7 - tall * .5,
      doc: little({ buildings: [[kind, 0, 0, 0, own]], objects: BESIDE[kind].map(([o, x, y, a, c]): Thing => [o, x, y + k.depth / 2, a, c]), water: kind === 'mill' ? [[[[25, -80], [26, 0], [25, 80]], 9]] : [] }) })
    if (style !== 'ink' || own === 'none') return
    const c = cv.getContext('2d')!, r = 27, x = kind === 'mill' ? r + 5 : 156 - r - 5, y = r + 5, glass = document.createElement('canvas'); glass.width = glass.height = 2 * r; penLines(glass, own)
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(glass, x - r, y - r); c.restore()
    c.beginPath(); c.arc(x, y, r, 0, 7); c.lineWidth = 3; c.strokeStyle = '#2b1f18'; c.stroke()
  })
}
/** A roof close by. "As usual" shows three of the roofs that the kinds of building have of their own, or slate alone in a city. */
export function roofPicture(roof: T.Roof | '', city: boolean, style = store.doc.style) {
  const own = roof || (city ? 'slate' : ''), house = (r: T.Roof, x: number): Block => ['shed', x, 0, 90, r]
  if (own && style === 'ink') return lazy(96, 80, `ink|roof|${own}`, (cv) => penLines(cv, own))
  return own ? picture(`roof|${own}`, 48, 40, 18, style, () => ({ cx: M + 3, cy: M + 3 - lift(style, 8), doc: little({ buildings: [['cottage', 0, 0, 0, own]] }) }))
    : picture('roof|', 48, 40, 46, style, () => ({ cx: M, cy: M - lift(style, 6), doc: little({ buildings: [house('thatch', -15), house('tile', 0), house('slate', 15)] }) }))
}

// ---- the settings ------------------------------------------------------------------------------------------------------
const SCENE: Record<SettingId, Parts> = {
  town: { roads: [['lane', [[-160, 14], [-40, 11], [30, 15], [160, 9]]]], fields: [['veg', -44, 28, 36, 14]],
    buildings: [['cottage', -40, -7, 3, 'thatch'], ['cottage', 6, -10, -5, 'thatch'], ['cottage', 49, -8, 4, 'thatch']], objects: [['well', -17, 1], ['washing-line', 25, -2, 8], ['haystack', 12, 27], ['woodpile', -60, 1, 80], ['coop', 30, 26], ['apple', 52, 27]] },
  village: { roads: [['street', [[-160, 6], [-60, 6]]], ['street', [[60, 6], [160, 6]]]], fields: [['square', 0, 11, 128, 46]],
    buildings: [['shop', -44, -24, 0, 'tile'], ['inn', 4, -25, 0, 'tile'], ['shop', 52, -24, 0, 'tile']], objects: [['stall', -52, 4, 0, 0], ['stall', -37, 4, 0, 1], ['stall', -22, 4, 0, 3], ['long-stall', -44, 19, 0, 2], ['market-cross', 0, 11], ['stall', 22, 4, 0, 4], ['stall', 37, 4, 0, 0], ['stall', 52, 4, 0, 2], ['wagon', 30, 20, 6], ['crates', 48, 18], ['sacks', -24, 20], ['barrels', 15, 22]] },
  city: { roads: [['street', [[-160, 25], [160, 25]], 20]], fields: [['square', 32, 0, 64, 32]],
    buildings: [['hall', -36, -4, 0, 'slate'], ['house', 16, -28, 0, 'slate'], ['house', 50, -28, 0, 'slate'], ['house', 84, -28, 0, 'slate']],
    objects: [['fountain', 22, 1], ['statue', 48, 1], ['lamp', -61, 17], ['lamp', -43, 17], ['lamp', -29, 17], ['lamp', -11, 17], ['lamp', 6, 11], ['lamp', 34, 11], ['lamp', 60, 11], ['notice-board', -52, 15], ['wagon', -30, 25]] },
}
export const settingPicture = (id: SettingId, style = store.doc.style) => picture('setting|' + id, 244, 100, 132, style, () => ({ cx: M, cy: M + 5 - lift(style, 4), doc: little(SCENE[id]) }))

// ---- a named place -----------------------------------------------------------------------------------------------------
/** How many feet of the map the picture of a thing shows. */
function span(q?: Item): number {
  if (!q || q.list === 'names' || q.list === 'traces') return 260
  if (q.list === 'buildings') return Math.max(q.item.length, q.item.depth) * 1.9
  if (q.list === 'objects') return Math.max(40, T.OBJECTS[q.item.kind].length * q.item.scale * 2.4)
  if (q.list === 'fields' || q.list === 'woods') { const b = T.boxOf(q.item.shape); return Math.min(320, Math.max(60, (b[2] - b[0]) * 1.2, (b[3] - b[1]) * 1.9)) }
  return q.list === 'roads' ? 130 : 220
}
/** The place as it lies on the map now. Only the things near it are drawn, so that sixty places cost little, and a picture is made again only when one of
 *  those things has changed. */
export function placePicture(id: string, q?: Item) {
  const doc = store.doc, wide = span(q), W = 118, H = 74, name = doc.names.find((n) => n.id === id), at = q ? T.centreOfItem(T.buildScene(doc), id) : name && !name.of ? [name.x!, name.y!] : null
  const [cx, cy] = at ?? [doc.size[0] / 2, doc.size[1] / 2], r = wide * .5 + 70, near = (b: readonly number[]) => b[2] > cx - r && b[0] < cx + r && b[3] > cy - r && b[1] < cy + r
  const line = (l: T.Point[]) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of l) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y) } return [a - 80, b - 80, c + 80, d + 80] }, spot = (o: { x: number; y: number }) => near([o.x, o.y, o.x, o.y])
  const part: T.TownDocument = { ...doc, names: [], traces: [], buildings: doc.buildings.filter(spot), objects: doc.objects.filter(spot), roads: doc.roads.filter((o) => near(line(o.line))), waters: doc.waters.filter((o) => near(line(o.line))), walls: doc.walls.filter((o) => near(line(o.line))), fields: doc.fields.filter((o) => near(T.boxOf(o.shape))), woods: doc.woods.filter((o) => near(T.boxOf(o.shape))) }
  return picture('place|' + id, W, H, wide, doc.style, () => ({ cx, cy, doc: part }), JSON.stringify([cx, cy, T.LISTS.map((l) => part[l])]))
}
