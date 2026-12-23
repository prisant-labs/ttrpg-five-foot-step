// The map on the screen. It keeps the finished picture in squares of 512 pixels that belong to the map and not to the window, so that moving the view only
// moves them, and an edit repaints only the squares it can have changed. All painting is done a few milliseconds at a time between frames.
//
//   const town = createTownView(canvas, { doc, style: 'painted' })
//   town.show(doc)               after every change of the store
//   town.panBy(dx, dy)           town.zoomAt(factor, x, y)      town.fit()
//   town.drag([{ list, item }])  while the hand moves things     town.drop() when it lets go
//   town.draft({ ... })          a stroke or a shape being drawn  town.draft(null) when it is done
//   town.onDraw = (c, view) => {}   the interface draws its handles and outlines here, in CSS pixels, in the same frame
import { sceneSteps, changedBoxes, looseScene, heightOf, hitAt } from '../core/scene'
import { makeCanvas, free } from './canvas'
import { drawLayers } from './painted-shadow'
import { newTown } from '../core/document'
import { newBuilding, newObject, newField, newWood, newWall, newRoad, newWater } from '../core/edits'
import { BUILDINGS, CROPS, ROADS, WATERS, WALLS } from '../core/kinds'
import { layoutNames } from './labels'
import { drawDraft } from './draft'
import { STYLE } from './styles'
import { drain } from '../core/geometry'
import type { Hit, ObjectModel, Scene } from '../core/scene'
import type { Box, BuildingKind, Crop, ListName, ObjectKind, Point, RoadKind, Steps, StyleId, TownDocument, TownEntry, TownLists, Trace, WallKind, WaterKind, WoodMix } from '../core/types'
import type { Ctx, Draft, DrawView, Layer, NamePicture } from './types'

export const TILE = 512
const QUIET = 130          // milliseconds without a movement before the picture settles
const MOVING = 4, STILL = 11   // milliseconds of painting in a frame, while the hand moves and while it rests
const FAR_SCALE = .75      // the small picture of the whole town that shows where no square is ready yet
const KEEP = 110           // squares kept of one zoom

/** A finished square of the map. */
type Kept = (ImageBitmap | OffscreenCanvas) & { close?(): void }
/** One square: the picture on the screen, the one that will take its place, and whether the first still shows the town as it is. */
interface Tile { i: number; j: number; cv: Kept | null; next: Kept | null; fresh: boolean; used: number }
/** All squares of one zoom. S is the pixels of a square that one foot takes. */
interface Level { scale: number; dpr: number; S: number; tiles: Map<string, Tile> }
/** The square to paint next. The one with the least d comes first. */
interface Square { L: Level; i: number; j: number; d: number }
/** A thing as it is in the hand. */
export interface Held { list: ListName; item: TownEntry }
type Of<L extends ListName> = { [K in L]: { list: K; item: TownLists[K] } }[L]
/** What is painted whole while it is held, and what is only sketched. */
type Lifted = Of<'buildings' | 'objects'>
type Drawn = Of<'roads' | 'waters' | 'fields' | 'woods' | 'walls'>
/** The kinds that drawThumb() can draw, by list. */
export interface Kinds { buildings: BuildingKind; objects: ObjectKind; roads: RoadKind; waters: WaterKind; fields: Crop; woods: WoodMix; walls: WallKind }
export interface TownViewStats { draw: number; paint: number; tiles: number; scene?: Scene; frame?: number }
/** What createTownView() gives. Each part is explained where it is written, further down. */
export interface TownView {
  onDraw: ((c: CanvasRenderingContext2D, view: DrawView) => void) | null
  onSettle: (() => void) | null
  onError: ((fault: unknown) => void) | null
  readonly view: DrawView
  readonly stats: TownViewStats
  readonly scene: Scene | null
  readonly doc: TownDocument | undefined
  readonly style: StyleId
  readonly settledNow: boolean
  show(doc: TownDocument): void
  setStyle(id: StyleId): void
  resize(width: number, height: number, dpr?: number): void
  panBy(dx: number, dy: number): void
  zoomAt(factor: number, x?: number, y?: number): void
  setScale(scale: number, x?: number, y?: number): void
  centreOn(x: number, y: number, scale?: number): void
  fit(margin?: number): void
  toMap(x: number, y: number): Point
  toScreen(x: number, y: number): Point
  hit(x: number, y: number, margin?: number): Hit | null
  drag(items: Held[]): void
  drop(): void
  draft(d: Draft | null): void
  showNames(on: boolean): void
  redraw(): void
  settled(): Promise<void>
  destroy(): void
}
type Hooks = Pick<TownView, 'onDraw' | 'onSettle' | 'onError'>

/** The browser only notes down what is drawn and does it later. Reading one pixel makes it do the work now, so that the time is counted where it is spent.
 *  It must happen before every pause: whatever is still waiting at the end of a frame the browser does then, and where it cuts the work in two can change a
 *  soft edge by a shade or two. Then the picture would depend on the clock. */
function* inSteps(steps: Steps<void>, g: Ctx): Steps<void> { for (const _ of steps) { g.getImageData(0, 0, 1, 1); yield _ } g.getImageData(0, 0, 1, 1); yield }

export function createTownView(canvas: HTMLCanvasElement, { doc, style = 'painted', dpr = globalThis.devicePixelRatio || 1 }: { doc?: TownDocument; style?: StyleId; dpr?: number } = {}): TownView {
  const c = canvas.getContext('2d', { alpha: false })!, view: DrawView = { scale: 1, originX: 0, originY: 0, width: 100, height: 100, dpr }
  let base = doc!, held: Set<string> | null = null, target: TownDocument | null = null, scene: Scene | null = null, job: Steps<Scene> | null = null, far: Level | null = null, main: Level | null = null, old: Level | null = null, work: (Square & { steps: Steps<Kept> }) | null = null, live: Held[] | null = null, lingering = false, sketch: Draft | null = null, sketchGone = false
  let names: { scale: number; list: NamePicture[] } | null = null, showNames = true, moved = -1e9, asked = 0, need = true, dead = false, waiting: { ok: () => void; fail: (fault: unknown) => void }[] = [], last = 0, st = STYLE[style], clock = 0
  const pictures = new Map<string, { img: HTMLImageElement | null }>(), stats: TownViewStats = { draw: 0, paint: 0, tiles: 0 }, api = { onDraw: null, onSettle: null, onError: null } as Hooks as TownView
  const now = () => performance.now()

  // ---- squares
  const level = (scale: number, d: number): Level => ({ scale, dpr: d, S: scale * d, tiles: new Map() })
  const tileView = (L: Level, i: number, j: number): DrawView => ({ scale: L.scale, dpr: L.dpr, originX: i * TILE / L.S, originY: j * TILE / L.S, width: TILE / L.dpr, height: TILE / L.dpr })
  const boxOf = (L: Level, i: number, j: number): Box => [i * TILE / L.S, j * TILE / L.S, (i + 1) * TILE / L.S, (j + 1) * TILE / L.S]
  const drop = (t: Tile) => { t.cv?.close?.(); t.next?.close?.(); t.cv = t.next = null }
  const clear = (L: Level | null) => { if (!L) return; for (const t of L.tiles.values()) drop(t); L.tiles.clear() }
  function span(L: Level, x0: number, y0: number, x1: number, y1: number) { const [W, H] = scene!.size; return [Math.max(0, Math.floor(x0 * L.S / TILE)), Math.max(0, Math.floor(y0 * L.S / TILE)), Math.min(Math.ceil(W * L.S / TILE) - 1, Math.floor((x1 * L.S - 1) / TILE)), Math.min(Math.ceil(H * L.S / TILE) - 1, Math.floor((y1 * L.S - 1) / TILE))] }
  const seen = (m = 0): Box => [view.originX - m, view.originY - m, view.originX + view.width / view.scale + m, view.originY + view.height / view.scale + m]
  function each(L: Level, box: Box, fn: (i: number, j: number, t: Tile | undefined) => void) { const [a, b, x, y] = span(L, ...box); for (let j = b; j <= y; j++) for (let i = a; i <= x; i++) fn(i, j, L.tiles.get(i + ':' + j)) }

  /** The next square to paint: what is on the screen first, from the middle outwards, then the small picture, then a ring round the screen. */
  function next(): Square | null {
    if (!scene) return null
    let best: Square | null = null as Square | null; const mx = view.originX + view.width / view.scale / 2, my = view.originY + view.height / view.scale / 2
    const look = (L: Level, box: Box, first: number) => each(L, box, (i, j, t) => { if (t && ((t.fresh && t.cv) || t.next)) return; const b = boxOf(L, i, j), d = first + Math.hypot((b[0] + b[2]) / 2 - mx, (b[1] + b[3]) / 2 - my) * (t?.cv ? 1 : .6); if (!best || d < best.d) best = { L, i, j, d } })
    const whole: Box = [0, 0, ...scene.size]
    if (![...far!.tiles.values()].length) { look(far!, whole, 0); return best }
    if (main && !zooming()) look(main, seen(), 0)
    if (!best) look(far!, whole, 0)
    if (!best && main && !zooming() && !hand()) look(main, seen(TILE * .75 / main.S), 0)
    return best
  }
  const zooming = () => !main || main.S !== view.scale * view.dpr
  const hand = () => now() - moved < QUIET || (live && !lingering) || (sketch && !sketchGone)

  function* paintSquare(L: Level, i: number, j: number): Steps<Kept> {
    const cv = makeCanvas(TILE, TILE), g = cv.getContext('2d')!; g.fillStyle = st.PAPER; g.fillRect(0, 0, TILE, TILE)
    yield* inSteps(st.paint(g, scene!, tileView(L, i, j)), g)
    return cv.transferToImageBitmap ? cv.transferToImageBitmap() : cv
  }
  function finish(L: Level, i: number, j: number, cv: Kept) {
    const key = i + ':' + j; let t = L.tiles.get(key); if (!t) L.tiles.set(key, t = { i, j, cv: null, next: null, fresh: false, used: 0 })
    t.used = ++clock; stats.tiles++
    if (t.cv) t.next = cv; else { t.cv = cv; t.fresh = true }
    settleSwap(L); need = true
    if (L === main && L.tiles.size > KEEP) { const v = seen(TILE / L.S); for (const [k, q] of [...L.tiles].sort((a, b) => a[1].used - b[1].used)) { if (L.tiles.size <= KEEP) break; const b = boxOf(L, q.i, q.j); if (b[2] < v[0] || b[0] > v[2] || b[3] < v[1] || b[1] > v[3]) { drop(q); L.tiles.delete(k) } } }
  }
  /** Squares that an edit changed are swapped all in one frame, so that a road never shows half old and half new. */
  function settleSwap(L: Level) {
    let ready = true; each(L, L === far ? [0, 0, ...scene!.size] : seen(), (i, j, t) => { if (t?.cv && !t.fresh && !t.next) ready = false }); if (!ready) return
    for (const t of L.tiles.values()) if (t.next) { t.cv!.close?.(); t.cv = t.next; t.next = null; t.fresh = true; need = true }
  }
  function spoil(boxes: { box: Box; tall: number }[]) {
    if (!boxes.length) return
    for (const L of [far, main, old]) if (L) for (const t of L.tiles.values()) {
      const b = boxOf(L, t.i, t.j), m = 5 + 9 / L.scale; if (!boxes.some(({ box, tall }) => { const g = tall * 1.3 + m; return box[0] - g < b[2] && box[2] + g > b[0] && box[1] - g < b[3] && box[3] + g > b[1] })) continue
      t.fresh = false; if (t.next) { t.next.close?.(); t.next = null }
      if (work && work.L === L && work.i === t.i && work.j === t.j) work = null
    }
    if (work && !work.L.tiles.has(work.i + ':' + work.j)) work = null
  }

  // ---- the town
  const without = (d: TownDocument, ids: Set<string>): TownDocument => ({ ...d, buildings: d.buildings.filter((b) => !ids.has(b.id)), objects: d.objects.filter((o) => !ids.has(o.id)) })
  function aim() { const t = held ? without(base, held) : base; if (t === target) return; target = t; job = sceneSteps(t); wake() }
  function arrive(s: Scene) {
    job = null; const was = scene; scene = s; stats.scene = s
    if (!was || was.size[0] !== s.size[0] || was.size[1] !== s.size[1]) { clear(far); clear(main); clear(old); far = level(Math.min(FAR_SCALE, 1600 / Math.max(...s.size)), 1); main = old = null; work = null } else spoil(changedBoxes(was, s))
    if (!held) names = null
    need = true
  }
  const fresh = () => { if (job || !scene || zooming()) return false; let ok = true; each(main!, seen(), (i, j, t) => { if (!t?.cv || !t.fresh) ok = false }); return ok }
  const allFresh = () => { if (!fresh() || work) return false; let ok = true; each(far!, [0, 0, ...scene!.size], (i, j, t) => { if (!t?.cv || !t.fresh) ok = false }); return ok }

  /** Works until the time is up. Returns whether anything is left to do. */
  function toil(ms: number) {
    const end = now() + ms
    while (now() < end) {
      if (job) { const r = job.next(); if (r.done) arrive(r.value); continue }
      if (!work) { const n = next(); if (!n) return false; work = { ...n, steps: paintSquare(n.L, n.i, n.j) } }
      const r = work.steps.next(); if (r.done) { const w = work; work = null; finish(w.L, w.i, w.j, r.value) }
    }
    return true
  }

  // ---- a frame
  const snap = () => { const S = view.scale * view.dpr; view.originX = Math.round(view.originX * S) / S; view.originY = Math.round(view.originY * S) / S }
  function paintLevel(L: Level, box: Box) {
    const S = view.scale * view.dpr, k = S / L.S, px = view.originX * S, py = view.originY * S, same = Math.abs(k - 1) < 1e-9; c.imageSmoothingEnabled = !same; c.imageSmoothingQuality = 'low'
    each(L, box, (i, j, t) => { if (!t?.cv) return; t.used = ++clock; const x0 = Math.round(i * TILE * k - px), y0 = Math.round(j * TILE * k - py); if (same) c.drawImage(t.cv, x0, y0); else c.drawImage(t.cv, x0, y0, Math.round((i + 1) * TILE * k - px) - x0, Math.round((j + 1) * TILE * k - py) - y0) })
  }
  function covered(L: Level | null) { if (!L) return false; let ok = true; each(L, seen(), (i, j, t) => { if (!t?.cv) ok = false }); return ok }
  function draw() {
    const { dpr: d } = view; if (!zooming()) snap()
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = st.PAPER; c.fillRect(0, 0, canvas.width, canvas.height)
    if (scene) {
      const v = seen(), full = !zooming() && covered(main); if (!full) { paintLevel(far!, v); if (old) paintLevel(old, v) } if (main) paintLevel(main, v)
      if (full && old) { clear(old); old = null }
      if (live) drawLive(); if (sketch) drawDraft(c, sketch, scene, view, st)
      c.setTransform(d, 0, 0, d, 0, 0); c.save(); for (const t of base.traces) if (!t.hidden) drawTrace(t); c.restore()
      if (showNames) drawNames()
    }
    c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1; api.onDraw?.(c, view)
  }
  function drawTrace(t0: Trace) {
    const t = live?.find?.((q) => q.item.id === t0.id)?.item as Trace | undefined ?? t0; let p = pictures.get(t.src); if (!p) { p = { img: null }; pictures.set(t.src, p); const img = new Image(); img.onload = () => { p!.img = img; need = true; wake() }; img.src = t.src } if (!p.img) return
    const s = view.scale; c.save(); c.translate((t.x - view.originX) * s, (t.y - view.originY) * s); c.rotate(t.angle * Math.PI / 180); c.globalAlpha = t.opacity; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'medium'; c.drawImage(p.img, -t.length / 2 * s, -t.depth / 2 * s, t.length * s, t.depth * s); c.restore()
  }
  function drawNames() {
    if (!names || (names.scale !== view.scale && !zooming())) { if (names && hand()) { /* keep the old ones while the hand moves */ } else names = { scale: view.scale, list: layoutNames(scene!, view.scale, view.dpr, st.TYPE) } }
    const s = view.scale; for (const n of names!.list) { if (live && !lingering && live.some((q) => q.item.id === n.of)) continue; const x = Math.round((n.x - view.originX) * s + n.dx), y = Math.round((n.y - view.originY) * s + n.dy); if (x > view.width || y > view.height || x + n.w < 0 || y + n.h < 0) continue; c.drawImage(n.cv, x, y, n.cv.width / view.dpr, n.cv.height / view.dpr) }
  }
  // what the hand holds: painted once for a shape and an angle, then only moved
  let lift: { key: string; x: number; y: number; x0: number; y0: number; list: Layer[] } | null = null
  function drawLive() {
    const up = live!.filter((q): q is Lifted => q.list === 'buildings' || q.list === 'objects'), S = view.scale * view.dpr
    for (const q of live!) if (!up.includes(q as Lifted) && q.list !== 'traces') drawDraft(c, draftOf(q as Drawn), scene!, view, st)
    if (!up.length) return
    const o = up[0].item, key = S + st.id + JSON.stringify(up.map(({ item }) => ({ ...item, x: Math.round((item.x - o.x) * 20), y: Math.round((item.y - o.y) * 20) })))
    if (lift?.key !== key) {
      const part = looseScene(scene!.size, up); let b = null as Box | null; for (const p of [...part.buildings, ...part.objects]) b = b ? [Math.min(b[0], p.box[0]), Math.min(b[1], p.box[1]), Math.max(b[2], p.box[2]), Math.max(b[3], p.box[3])] : p.box.slice() as Box; for (const t of part.trees) b = b ? [Math.min(b[0], t.x - t.r), Math.min(b[1], t.y - t.r), Math.max(b[2], t.x + t.r), Math.max(b[3], t.y + t.r)] : [t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r]
      const tall = Math.max(8, ...part.buildings.map((p) => p.height.ridge + 18), ...part.objects.map((p) => p.height + 4), ...part.trees.map((t) => t.r * 2.6 + 6)), m = tall * 1.2 + 8, v = seen(80), x0 = Math.floor(Math.max(b![0] - m, v[0]) * S / 2) * 2, y0 = Math.floor(Math.max(b![1] - m, v[1]) * S / 2) * 2, w = Math.ceil((Math.min(b![2] + m, v[2]) * S - x0) / 2) * 2, h = Math.ceil((Math.min(b![3] + m, v[3]) * S - y0) / 2) * 2
      if (w < 2 || h < 2) { lift = null; return }
      lift = { key, x: o.x, y: o.y, x0, y0, list: st.layers(part, { scale: view.scale, dpr: view.dpr, originX: x0 / S, originY: y0 / S, width: w / view.dpr, height: h / view.dpr }) }
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); drawLayers(c, lift!.list, lift!.x0 + Math.round((o.x - lift!.x) * S) - Math.round(view.originX * S), lift!.y0 + Math.round((o.y - lift!.y) * S) - Math.round(view.originY * S)); c.restore()
  }
  const draftOf = ({ list, item }: Drawn): Draft => list === 'roads' ? { kind: 'road', road: item.kind, width: item.width, points: item.line, done: true } : list === 'waters' ? { kind: 'water', op: item.op, width: item.width, points: item.line, closed: item.closed, done: true } : list === 'walls' ? { kind: 'wall', wall: item.kind, points: item.line, done: true } : list === 'woods' ? { kind: 'wood', shape: item.shape, op: item.op } : { kind: 'field', shape: item.shape, crop: item.crop }

  function wake() { if (!asked && !dead) asked = requestAnimationFrame(tick) }
  function tick() {
    asked = 0; if (dead) return
    // a fault in the drawing must be heard and must not leave anybody waiting; the next edit or movement tries again
    try { step() } catch (e) { work = job = null; for (const f of waiting.splice(0)) f.fail(e); if (api.onError) api.onError(e); else console.error(e) }
  }
  function step() {
    const t0 = now(), z = !main || zooming()
    if (z && scene && (!main || now() - moved > QUIET)) { clear(old); old = main; main = level(view.scale, view.dpr); snap(); need = true; if (old && !old.tiles.size) old = null }
    if (need || live || sketch) { need = false; draw() }
    stats.draw = now() - t0
    const busy = hand(), more = toil(Math.max(1.5, (busy ? MOVING : STILL) - stats.draw)); stats.paint = now() - t0 - stats.draw; last = now() - t0; stats.frame = last
    if (fresh()) { if (live && lingering) { live = null; lingering = false; lift = null; need = true } if (sketch && sketchGone) { sketch = null; sketchGone = false; need = true } }
    if (names && !busy && names.scale !== view.scale && !zooming()) need = true
    if (need || more || busy || zooming()) { wake(); return }
    if (allFresh()) { for (const f of waiting.splice(0)) f.ok(); api.onSettle?.() }
  }

  // (Object.assign would copy the value of a getter once and for all)
  Object.defineProperties(api, Object.getOwnPropertyDescriptors<Omit<TownView, keyof Hooks>>({
    view, stats,
    /** The scene on the screen. It is a moment behind the document after an edit of roads or water; buildScene(doc) gives the exact one at once. */
    get scene() { return scene }, get doc() { return base }, get style() { return st.id }, get settledNow() { return !need && !live && !sketch && allFresh() },
    /** Shows a town. Only what differs from the town before is painted again. */
    show(d) { if (d === base && target) return; base = d; names = null; aim(); need = true; wake() },
    setStyle(id) { if (st.id === id) return; if (!STYLE[id]) throw new Error('There is no style ' + id); st = STYLE[id]; clear(main); clear(old); clear(far); main = old = null; work = null; names = null; lift = null; need = true; wake() },
    /** The size of the canvas in CSS pixels. The middle of the view stays where it is. */
    resize(w, h, d = globalThis.devicePixelRatio || 1) { const mx = view.originX + view.width / view.scale / 2, my = view.originY + view.height / view.scale / 2; view.width = w; view.height = h; view.dpr = d; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; view.originX = mx - w / view.scale / 2; view.originY = my - h / view.scale / 2; need = true; wake() },
    panBy(dx, dy) { view.originX -= dx / view.scale; view.originY -= dy / view.scale; bound(); touch() },
    /** Zooms by a factor with the point (x, y) of the canvas staying under the pointer. */
    zoomAt(f, x = view.width / 2, y = view.height / 2) { api.setScale(view.scale * f, x, y) },
    setScale(s, x = view.width / 2, y = view.height / 2) { s = even(Math.min(12, Math.max(smallest(), s))); const wx = view.originX + x / view.scale, wy = view.originY + y / view.scale; view.scale = s; view.originX = wx - x / s; view.originY = wy - y / s; bound(); touch() },
    centreOn(x, y, s = view.scale) { s = even(s); view.scale = s; view.originX = x - view.width / s / 2; view.originY = y - view.height / s / 2; touch() },
    fit(margin = 24) { const [w, h] = base.size, s = Math.min((view.width - margin * 2) / w, (view.height - margin * 2) / h); api.centreOn(w / 2, h / 2, s); moved = -1e9 },
    toMap: (x, y) => [view.originX + x / view.scale, view.originY + y / view.scale], toScreen: (x, y) => [(x - view.originX) * view.scale, (y - view.originY) * view.scale],
    /** What is under a point of the canvas, as hitAt() in scene.ts, but for the style on the screen: in Storybook a click on a roof finds the house. `margin` is in CSS pixels. */
    hit(x, y, margin = 4) { if (!scene) return null; const m = api.toMap(x, y); return hitAt(scene, m[0], m[1], margin / view.scale, st.LEAN ?? 0) },
    /** What the hand holds: [{ list, item }] as they would be now. Buildings and objects are lifted out of the picture and drawn whole; the rest are sketched. Call it on every move. */
    drag(items) { live = items; lingering = false; const up = items.filter((q) => q.list === 'buildings' || q.list === 'objects').map((q) => q.item.id); if (up.length && (!held || held.size !== up.length || up.some((i) => !held!.has(i)))) { held = new Set(up.filter((i) => base.buildings.some((b) => b.id === i) || base.objects.some((o) => o.id === i))); if (!held.size) held = null; aim() } need = true; wake() },
    /** The hand let go. Call it after show() with the changed town, or on its own to put everything back. The held things stay in sight until the picture under them is ready. */
    drop() { if (!live && !held) return; held = null; lingering = true; aim(); need = true; wake() },
    /** A stroke or a shape while it is drawn: { kind: 'road', road, points } | { kind: 'water', op, width, points } | { kind: 'wall', wall, points } | { kind: 'field', shape, crop } | { kind: 'wood', shape, op }. null when it is finished; it stays in sight until the picture is ready. */
    draft(d) { if (d) { sketch = d; sketchGone = false } else if (sketch) sketchGone = true; need = true; wake() },
    showNames(on) { showNames = on; need = true; wake() },
    /** Draws the next frame again, for when only the interface's own marks changed. */
    redraw() { need = true; wake() },
    settled: () => new Promise((ok, fail) => { waiting.push({ ok, fail }); need = true; wake() }),
    destroy() { dead = true; cancelAnimationFrame(asked); clear(main); clear(old); clear(far) },
  }))
  const even = (s: number) => Math.round(s * 1e4) / 1e4   // zooming in and out again comes back to the very same scale, and so to the same picture
  const smallest = () => Math.min(.35, Math.min(view.width / base.size[0], view.height / base.size[1]) * .8)
  function bound() { const [w, h] = base.size, vw = view.width / view.scale, vh = view.height / view.scale; view.originX = Math.min(w - vw * .25, Math.max(-vw * .75, view.originX)); view.originY = Math.min(h - vh * .25, Math.max(-vh * .75, view.originY)) }
  function touch() { moved = now(); need = true; wake() }
  api.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height, dpr); if (doc) { aim(); api.fit() }
  return api
}

/** Draws a part of a town in one go on any canvas, for a picture to save or print. view = { scale, dpr, originX, originY, width, height }. It is painted in
 *  the same squares as the view on the screen, so it is the same picture to the last pixel. Trace pictures are not in it. */
export const drawTown = (c: Ctx, doc: TownDocument, view: DrawView, style: StyleId = 'painted', how: { names?: boolean; whole?: boolean } = {}): void => drain(drawTownSteps(c, doc, view, style, how))
/** The same picture in small steps, so that whoever asks for it can leave the page free in between. */
export function* drawTownSteps(c: Ctx, doc: TownDocument, view: DrawView, style: StyleId = 'painted', { names = false, whole = false }: { names?: boolean; whole?: boolean } = {}): Steps<void> {
  const st = STYLE[style], scene = yield* sceneSteps(doc); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = st.PAPER; c.fillRect(0, 0, view.width * view.dpr, view.height * view.dpr); c.restore()
  const S = view.scale * view.dpr, px = Math.round(view.originX * S), py = Math.round(view.originY * S), W = Math.round(view.width * view.dpr), H = Math.round(view.height * view.dpr)
  if (whole || view.single) yield* st.paint(c, scene, view); else for (let j = Math.max(0, Math.floor(py / TILE)); j * TILE < Math.min(py + H, doc.size[1] * S); j++) for (let i = Math.max(0, Math.floor(px / TILE)); i * TILE < Math.min(px + W, doc.size[0] * S); i++) {
    const t = makeCanvas(TILE, TILE), g = t.getContext('2d')!; g.fillStyle = st.PAPER; g.fillRect(0, 0, TILE, TILE); yield* inSteps(st.paint(g, scene, { scale: view.scale, dpr: view.dpr, originX: i * TILE / S, originY: j * TILE / S, width: TILE / view.dpr, height: TILE / view.dpr }), g); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(t, i * TILE - px, j * TILE - py); c.restore(); free(t)
  }
  if (names) { c.save(); c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0); for (const n of layoutNames(scene, view.scale, view.dpr, st.TYPE)) c.drawImage(n.cv, Math.round((n.x - view.originX) * view.scale + n.dx), Math.round((n.y - view.originY) * view.scale + n.dy), n.cv.width / view.dpr, n.cv.height / view.dpr); c.restore() }
}

/** A small picture of one kind of thing on its own ground, for the library. `canvas` keeps its size in pixels.
 *  list and kind: 'buildings' + a BUILDINGS key, 'objects' + an OBJECTS key, 'roads' + a ROADS key, 'waters' + a WATERS key, 'fields' + a CROPS key,
 *  'woods' + a WOODS key, 'walls' + a WALLS key. angle turns a building or an object. */
export function drawThumb<L extends keyof Kinds, C extends HTMLCanvasElement | OffscreenCanvas>(canvas: C, list: L, kind: Kinds[L], style: StyleId = 'painted', { angle = list === 'buildings' ? -14 : 0 }: { angle?: number } = {}): C {
  const town = newTown({ size: [600, 600] }), M = 300, w = canvas.width, h = canvas.height, line = (l: number): Point[] => [[M - l, M + l * .22], [M - l * .3, M - l * .1], [M + l * .3, M + l * .1], [M + l, M - l * .22]]
  let feet = 60, item: ReturnType<typeof newBuilding | typeof newObject | typeof newRoad | typeof newWater | typeof newField | typeof newWood | typeof newWall> | null | undefined, up = 0
  if (list === 'buildings') { item = newBuilding(town, kind as BuildingKind, M, M, { free: true, angle }); feet = Math.max(item.length, item.depth) * 1.35; if (style === 'storybook') { const z = heightOf(item, BUILDINGS[kind as BuildingKind].use).ridge * .5; feet = Math.max(feet, item.depth * 1.3 + z + 8); up = z * .5 } }
  if (list === 'objects') { item = newObject(kind as ObjectKind, M, M, { angle }); const s = looseScene([600, 600], [{ list, item } as Held]), p = (s.objects[0] as ObjectModel | undefined) ?? s.trees[0]; feet = Math.max(9, (p.row ? Math.max(p.row.length, p.row.depth) : p.r * 2) * 1.4); if (style === 'storybook') { const z = p.row ? p.height : p.r * 1.9; feet += z * .5; up = z * .25 } }
  if (list === 'roads') { feet = ROADS[kind as RoadKind].width * 2 + 34; item = newRoad(line(feet), kind as RoadKind) }
  if (list === 'waters') { feet = WATERS[kind as WaterKind].width * 1.9 + 16; item = newWater(line(feet), WATERS[kind as WaterKind].width) }
  if (list === 'fields') { feet = 64; const s = CROPS[kind as Crop].ground === 'paved' ? 23 : 25; item = newField({ type: 'poly', points: [[M - s, M - s * .8], [M + s * .9, M - s], [M + s, M + s * .7], [M - s * .8, M + s]] }, kind as Crop) }
  if (list === 'woods') { feet = 84; item = newWood({ type: 'circle', x: M, y: M, radius: 30 }, kind as WoodMix) }
  if (list === 'walls') { feet = Math.max(34, WALLS[kind as WallKind].width * 6); item = newWall(line(feet), kind as WallKind) }
  if (!item) throw new Error('There is no picture of ' + list + ' ' + kind)
  const scale = Math.min(w, h) / feet, c = canvas.getContext('2d') as Ctx; drawTown(c, { ...town, [list]: [{ id: 'thumb:' + kind, ...item }] }, { scale, dpr: 1, single: true, originX: Math.round((M - w / scale / 2) * scale) / scale, originY: Math.round((M - up - h / scale / 2) * scale) / scale, width: w, height: h }, style); return canvas
}
