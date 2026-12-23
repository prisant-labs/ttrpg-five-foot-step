// Names on the map. They are laid out once for a town, a style and a zoom, in screen pixels, so that a name has the same size at every zoom. Each becomes a small
// picture with a place on the map, and drawing them all in a frame costs next to nothing.
import { lineLength, pointAt, evenly, boundsOf, clamp, rad, toWorld } from '../core/geometry'
import { centreOfItem } from '../core/scene'
import { makeCanvas } from './canvas'
import type { BuiltBuilding, Scene } from '../core/scene'
import type { Box, BuildingKind, ListName, Point, TownLists, TownName, WaterStroke } from '../core/types'
import type { Ctx, Lettering, NamePicture } from './types'

const NEAR = [.5, .3, .7, .15, .85], FURTHER = [.4, .6, .22, .78, .08, .92, .02, .98]     // where along a line a name is tried
const hit = (a: Box, b: Box, g = 0) => a[0] - g < b[2] && b[0] - g < a[2] && a[1] - g < b[3] && b[1] - g < a[3]
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]))     // the ground between two boxes
const BIG: Partial<Record<BuildingKind, number>> = { inn: 9, tavern: 8, hall: 9, temple: 9, mill: 7, smithy: 6, shop: 5, tower: 7 }
let ruler: OffscreenCanvasRenderingContext2D | null = null
/** A thing that can have a name, with the list that it is in. */
type Named = { [L in Exclude<ListName, 'names' | 'traces'>]: [list: L, o: TownLists[L]] }[Exclude<ListName, 'names' | 'traces'>]
/** The names of a town at a scale: [{ id, of, x, y, dx, dy, w, h, cv }] with x, y in feet, dx, dy the pixels from there to the picture's corner. */
export function layoutNames(scene: Scene, scale: number, dpr: number, T: Lettering): NamePicture[] {
  const { doc } = scene; if (!doc.names.length) return []
  ruler ??= makeCanvas(4, 4).getContext('2d')!; let built: Box[] | null = null; const c = ruler, out: NamePicture[] = [], used: Box[] = [], size = clamp(13 + scale * 1.4, 13.5, 18)
  const wide = (font: string, text: string, track = 0) => { c.font = font; return c.measureText(text).width + track * text.length }
  const kinds = new Map<string, Named>(); for (const l of ['roads', 'waters', 'buildings', 'fields', 'woods', 'walls', 'objects'] as const) for (const o of doc[l]) kinds.set(o.id, [l, o] as Named)
  const list = doc.names.map((n, i) => { const k = n.of ? kinds.get(n.of) : null; return { n, i, list: k?.[0] ?? 'free', o: k?.[1], rank: !k ? 10 : k[0] === 'waters' ? 12 : k[0] === 'fields' ? (k[1].crop === 'square' ? 11 : 4) : k[0] === 'buildings' ? BIG[k[1].kind] ?? 3 : k[0] === 'roads' ? 1 + { path: 0, lane: .2, street: .6, highway: .8 }[k[1].kind] : 5 } }).filter((q) => !q.n.of || q.o).sort((a, b) => b.rank - a.rank || a.i - b.i)
  for (const q of list) {
    const text = q.n.text; if (!text) continue
    if (q.list === 'roads' || (q.list === 'waters' && !(q.o as WaterStroke).closed)) {
      const water = q.list === 'waters', px = water ? size * 1.25 : size * .76, font = `italic 600 ${px}px ${T.font}`, track = water ? px * .28 : .8, str = water ? text.toUpperCase() : text
      const line = (water ? scene.water.strokes.find((s) => s.id === q.o!.id)?.line : scene.roads.byId.get(q.o!.id)?.line); if (!line) continue
      const inside = line.filter(([x, y]) => x > 0 && y > 0 && x < scene.size[0] && y < scene.size[1]); if (inside.length < 2) continue
      const scr = evenly(inside, Math.max(6, 6 / scale)).map(([x, y]): Point => [x * scale, y * scale]), len = lineLength(scr), w = wide(font, str, track); if (len < w + 16) continue
      // the river's name is first tried clear of every bridge and ford; a short river that has no such stretch keeps its name all the same
      const decks = water ? scene.crossings.map((x) => x.box.map((v) => v * scale) as Box) : []
      for (const [f, clear] of [...(decks.length ? NEAR.concat(FURTHER).map((f) => [f, true]) : []), ...(water ? NEAR : NEAR.concat(FURTHER)).map((f) => [f, false])] as [number, boolean][]) {
        const mid = pointAt(scr, (len - w) * f + w / 2), back = Math.cos(mid.angle * Math.PI / 180) < -.02, L = back ? scr.slice().reverse() : scr; let s = back ? (len - w) * (1 - f) : (len - w) * f
        const a0 = pointAt(L, s).angle, a1 = pointAt(L, s + w).angle; if (Math.abs(((a0 - a1 + 540) % 360) - 180) > 70) continue
        const g: { ch: string; x: number; y: number; a: number }[] = []; for (const ch of str) { const cw = wide(font, ch) + track, p = pointAt(L, s + cw / 2); g.push({ ch, x: p.x, y: p.y, a: p.angle }); s += cw }
        if (clear && g.some((p) => decks.some((d) => hit(d, [p.x - px / 2, p.y - px / 2, p.x + px / 2, p.y + px / 2])))) continue
        const b = boundsOf(g.map((p): Point => [p.x, p.y])), box: Box = [b[0] - px * .7, b[1] - px * .7, b[2] + px * .7, b[3] + px * .7]; if (used.some((u) => hit(u, box, 3))) continue
        used.push(box); out.push(picture(q.n, box, scale, dpr, (k) => { k.font = font; k.textAlign = 'center'; k.textBaseline = 'middle'; k.lineJoin = 'round'; for (const pass of [0, 1]) for (const p of g) { k.save(); k.translate(p.x, p.y); k.rotate(p.a * Math.PI / 180); if (pass) { k.fillStyle = water ? T.water : T.road; k.fillText(p.ch, 0, 0) } else { k.strokeStyle = water ? T.waterHalo : T.roadHalo; k.lineWidth = water ? 3.4 : 3; k.strokeText(p.ch, 0, 0) } k.restore() } })); break
      }
      continue
    }
    const at = q.n.of ? centreOfItem(scene, q.n.of) : [q.n.x!, q.n.y!] as Point; if (!at) continue
    const px = q.list === 'free' ? size * 1.12 : q.rank >= 8 ? size : size * .92, font = `${T.weight} ${px}px ${T.font}`, w = wide(font, text) + 10, h = px * 1.45, x = at[0] * scale, y = at[1] * scale
    const house = q.list === 'buildings' ? scene.buildings.find((z) => z.id === q.o!.id) : null
    const b = house ? standing(house, T.lean) : q.list === 'objects' ? scene.objects.find((z) => z.id === q.o!.id)?.box : null, up = b ? (at[1] - b[1]) * scale : 0, dn = b ? (b[3] - at[1]) * scale : 0, sd = b ? (b[2] - b[0]) / 2 * scale : 0
    let spots: Point[] = b ? [[0, dn + h * .55], [0, -up - h * .55], [sd + w / 2 + 2, 0], [-sd - w / 2 - 2, 0], [sd * .6 + w / 2, dn + h * .5], [-sd * .6 - w / 2, dn + h * .5]] : [[0, 0], [0, h], [0, -h]]
    const around = ([dx, dy]: Point): Box => [x + dx - w / 2, y + dy - h / 2, x + dx + w / 2, y + dy + h / 2], free = (p: Point) => !used.some((u) => hit(u, around(p), 2)), within = (r: Box) => r[0] >= 0 && r[1] >= 0 && r[2] <= scene.size[0] * scale && r[3] <= scene.size[1] * scale
    let spot: Point | undefined
    if (house) {
      // A name lies on no building. The door's side is left for another side only when that place is clear; next comes the ground beyond the door and its lamp.
      built ??= scene.buildings.map((z) => standing(z, T.lean).map((v) => v * scale) as Box)
      const a = rad(house.door.angle), out_ = [Math.cos(a), Math.sin(a)], toward = ([x, y]: Point) => (x * out_[0] + y * out_[1]) / (Math.hypot(x, y) || 1) > .6
      const front = spots.filter(toward), past = front.map(([dx, dy]): Point => [dx + out_[0] * 7 * scale, dy + out_[1] * 7 * scale])
      const places = spots.filter((p) => !toward(p)).concat(past, front).filter((p) => free(p) && within(around(p)) && !built!.some((o) => hit(o, around(p), -2)))
      // of the clear places, one that is plainly nearer its own building than any other is taken first, so that a name is not read as the neighbour's
      const mine = standing(house, T.lean).map((v) => v * scale) as Box
      spot = places.find((p) => { const r = around(p), own = gap(r, mine); return scene.buildings.every((z, i) => z.id === house.id || gap(r, built![i]) > own + 6) }) ?? places[0]
      // In a crowded place with no clear ground, the name stays off its own door and covers as little of the roofs round it as it can
      const covered = (p: Point) => built!.reduce((sum, o) => { const r = around(p); return sum + Math.max(0, Math.min(r[2], o[2]) - Math.max(r[0], o[0])) * Math.max(0, Math.min(r[3], o[3]) - Math.max(r[1], o[1])) }, 0)
      spot ??= spots.filter((p) => !toward(p)).concat(past).filter((p) => free(p) && within(around(p))).map((p): [area: number, p: Point] => [covered(p), p]).sort((x, y) => x[0] - y[0])[0]?.[1]
    }
    // every other name, and a building's name with no other place left, takes the first place that is free of other names
    spot ??= spots.find(free)
    if (spot) { const [dx, dy] = spot, box = around(spot); used.push(box); out.push(picture(q.n, box, scale, dpr, (k) => { k.font = font; k.textAlign = 'center'; k.textBaseline = 'middle'; k.lineJoin = 'round'; k.strokeStyle = T.halo; k.lineWidth = Math.max(4, px * .3); k.strokeText(text, x + dx, y + dy); k.fillStyle = T.ink; k.fillText(text, x + dx, y + dy) }, at)) }
  }
  return out
}
/** The box of a building as it is drawn. A style that draws houses standing up (`lean`) shows the walls, the roof and the chimney above the footprint:
 *  the highest point is a back corner at the eaves, an end of the ridge, or the top of the chimney. */
function standing(b: BuiltBuilding, lean = 0): Box {
  if (!lean) return b.box
  const { eaves, ridge } = b.height, tops = b.corners.map((p) => p[1] - eaves * lean).concat(b.ridge.map((p) => p[1] - ridge * lean))
  if (b.chimney) { const [u, v] = b.chimney, z = ridge - Math.abs(v) / (b.depth / 2) * (ridge - eaves); tops.push(toWorld(b, u, v)[1] - (z + 6) * lean) }
  return [b.box[0], Math.min(...tops), b.box[2], b.box[3]]
}
function picture(n: TownName, box: Box, scale: number, dpr: number, draw: (k: Ctx) => void, at?: Point): NamePicture {
  const x0 = Math.floor(box[0]) - 3, y0 = Math.floor(box[1]) - 3, w = Math.ceil(box[2]) + 3 - x0, h = Math.ceil(box[3]) + 3 - y0, cv = makeCanvas(Math.ceil(w * dpr), Math.ceil(h * dpr)), k = cv.getContext('2d')!; k.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr); draw(k)
  const [ax, ay] = at ?? [(x0 + w / 2) / scale, (y0 + h / 2) / scale]; return { id: n.id, of: n.of, text: n.text, x: ax, y: ay, dx: x0 - ax * scale, dy: y0 - ay * scale, w, h, cv }
}
