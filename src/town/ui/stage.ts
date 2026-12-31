// The map under the hand: what the mouse does with each tool, and the marks drawn over the map (grid, outlines, handles, the stroke being drawn).
import * as T from '../core'
import { $, toast } from './dom'
import { S, store, A, select, selectHit, itemsOf, one, remove } from './app'
import { picked } from './trace'
import { fingers } from './fingers'
import type { Item, Pick } from './app'
import type { Draft, DrawView, Held } from '../draw'

/** A place on the canvas, in pixels. (The core's Point is a place on the map, in feet. Both are two numbers.) */
type Spot = T.Point
type Ctx = CanvasRenderingContext2D
type Frame = NonNullable<ReturnType<typeof T.frameOf>>
type Found = Pick & { body?: string[] }
/** What the hand does while a button is down. `pointer` is the mouse, pen or finger that does it. */
type Hand = { pointer?: number } & (
  | { kind: 'pan'; last: Spot; start: Spot; button?: number; clear?: boolean; locked?: boolean }
  | { kind: 'box'; a: Spot; b: Spot; add?: boolean; erase?: boolean }
  | { kind: 'move'; items: Item[]; start: Spot; grab: T.Point; by: T.Point; moved: boolean; now?: Item[]; hit?: Found; wasSelected?: boolean }
  | Handling
  | { kind: 'place'; alt: boolean }
  | { kind: 'name'; start: Spot }
  | { kind: 'point'; start: Spot; poly?: boolean }
  | { kind: 'stroke'; start: Spot; points: T.Point[]; free: boolean }
  | { kind: 'area'; shape: T.Shape['type']; start: Spot; points?: T.Point[]; a: T.Point; b: T.Point; shapeNow?: T.Shape | null; went?: boolean }
  | { kind: 'measure' }
  | { kind: 'trueline'; a: T.Point; b: T.Point })
/** A handle in the hand. A thing that turns about its middle has the angle it began with, and where the handle then stood. */
interface Handling { kind: 'handle'; list: T.ListName; item: T.TownEntry; next?: T.TownEntry; drag: T.Drag<T.TownEntry>; role: T.Handle['role']; start: Spot; turn?: { a0: number; r: number; base: number } }

const SIGNAL = '#43d9e8', DRAG_AFTER = 4
const SMALL = 24        // an object whose longer side is under this many pixels is marked with a ring, and is resized after zooming in
const small = (list: T.ListName, f: Frame) => list === 'objects' && Math.max(f.length, f.depth) * view().scale < SMALL
let D = null as Hand | null
const touch = fingers()
let before: { sel: Pick[]; measure: typeof S.measure } | null = null       // what was selected and measured when the first finger landed, to put back when a second one follows
let ghost: Item | null = null        // the building or object that would be placed where the pointer is
let cursor: Spot = [0, 0]     // where the pointer is, in canvas pixels
const view = () => A.town.view
const at = (e: MouseEvent): Spot => { const r = $('map').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
const feet = (p: Spot): T.Point => A.town.toMap(p[0], p[1])
const px = (x: number, y: number): Spot => A.town.toScreen(x, y)
const dist = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])
const tenth = (v: number) => Math.round(v * 10) / 10
const tenths = (p: T.Point): T.Point => [tenth(p[0]), tenth(p[1])]
const selects = () => ['select', 'places', 'setting'].includes(S.tool)
export const pointerAt = () => feet(cursor)

// ---- picking -----------------------------------------------------------------------------------------------------------
/** town.hit() looks at the picture on the screen, which is a moment behind the town just after an edit. A click must answer for the town as it is now,
 *  or a quick second click would miss the thing just placed and put another on top of it. */
function hitNow(x: number, y: number, margin = 4): Found | null {
  if (A.town.scene?.doc === store.doc) return A.town.hit(x, y, margin)
  const m = A.town.toMap(x, y); return T.hitAt(T.buildScene(store.doc), m[0], m[1], margin / view().scale, store.doc.style === 'storybook' ? .5 : 0)
}
/** A name that stands on its own, under a point of the canvas. The core gives names no hit test, so the page has its own. */
function freeNameAt(p: Spot): Found | null {
  for (let i = store.doc.names.length - 1; i >= 0; i--) { const n = store.doc.names[i]; if (n.of) continue; const [x, y] = px(n.x!, n.y!); if (Math.abs(p[0] - x) < n.text.length * 4.6 + 8 && Math.abs(p[1] - y) < 13) return { list: 'names', id: n.id } }
  return null
}
const pickAt = (p: Spot) => freeNameAt(p) ?? hitNow(p[0], p[1])

// ---- handles -----------------------------------------------------------------------------------------------------------
/** The one thing that shows handles, as it is at this moment (a drag included). */
function handled(): { list: T.ListName; item: T.TownEntry } | null {
  if (S.tool === 'measure' || S.tool === 'erase') return null
  if (D?.kind === 'handle') return { list: D.list, item: D.next ?? D.item }
  if (D?.kind === 'move') return null
  if (S.tool === 'trace') { const t = picked(); return t && !t.hidden ? { list: 'traces', item: t } : null }
  const q = one(); return q && q.list !== 'traces' && q.list !== 'names' ? q : null
}
const frameCorners = (f: Frame): Spot[] => { const a = f.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = u * f.length / 2, y = v * f.depth / 2; return px(f.x + x * c - y * s, f.y + x * s + y * c) }) }
/** The core's handles, with the round turn handle always put straight above the thing (below it when the top of the screen is in the way). */
function handles(): T.Handle[] {
  const q = handled(); if (!q) return []
  const f = T.frameOf(q.list, q.item), all = T.handlesFor(q.list, q.item, view()), list = f && small(q.list, f) && !(D?.kind === 'handle' && D.role === 'corner') ? all.filter((h) => h.role !== 'corner') : all, turn = list.find((h) => h.role === 'turn')
  if (turn && f) {
    const [cx, cy] = px(f.x, f.y), ys = frameCorners(f).map((p) => p[1])
    let lean = 0; if (q.list === 'buildings' && store.doc.style === 'storybook') { const b = q.item as T.Building; lean = T.heightOf(b, T.BUILDINGS[b.kind].use).ridge * .5 * view().scale }
    let top = Math.min(...ys, cy - 8) - lean, y = top - 34
    if (y < 14) { top = Math.max(...ys, cy + 8); y = top + 34 }
    turn.x = cx; turn.y = y
    // the stem starts where a line straight up (or down) from the middle leaves the thing, so that it never hangs in the air beside a turned one
    const a0 = f.angle * Math.PI / 180, out = Math.min(Math.max(f.length / 2 * view().scale, 1) / Math.max(1e-6, Math.abs(Math.sin(a0))), Math.max(f.depth / 2 * view().scale, 1) / Math.max(1e-6, Math.abs(Math.cos(a0))))
    turn.stem = [cx, cy + (y < cy ? -1 : 1) * Math.min(out, Math.abs(y - cy) - 10)]
    if (D?.kind === 'handle' && D.turn) { const a = (D.turn.base + angleOf(D.next ?? D.item) - D.turn.a0) * Math.PI / 180; turn.x = cx + Math.cos(a) * D.turn.r; turn.y = cy + Math.sin(a) * D.turn.r; turn.stem = [cx, cy] }
  }
  return list
}
/** How far a thing is turned. What has no angle of its own counts as not turned. */
const angleOf = (o: T.TownEntry): number => 'angle' in o ? o.angle : 'shape' in o && o.shape.type === 'rect' ? o.shape.angle : 0
/** Takes hold of the turn handle at a spot. Nothing for a thing without a frame, such as a road. */
function turnFrom(list: T.ListName, o: T.TownEntry, spot: Spot): Handling['turn'] {
  const f = T.frameOf(list, o); if (!f) return undefined
  const c = px(f.x, f.y); return { a0: angleOf(o), r: dist(c, spot), base: Math.atan2(spot[1] - c[1], spot[0] - c[0]) * 180 / Math.PI }
}
function takeHandle(hd: T.Handle, p: Spot) {
  const q = handled(); if (!q) return
  D = { kind: 'handle', list: q.list, item: q.item, drag: T.startHandle(q.list, q.item, hd, view(), p[0], p[1]), role: hd.role, start: p, turn: hd.role === 'turn' ? turnFrom(q.list, q.item, [hd.x, hd.y]) : undefined }
}

// ---- strokes and shapes ------------------------------------------------------------------------------------------------
const waterWidth = () => S.opts.waterWidth ?? T.WATERS[S.opts.water].width
const roadWidth = () => S.opts.roadWidth[S.opts.road] ?? T.ROADS[S.opts.road].width
/** Is the line in the hand a straight one? */
const straight = () => (S.tool === 'road' || S.tool === 'water') && S.opts.straight[S.tool]
/** The switch between curved and straight. A line that is being clicked point by point stays in the hand and shows its new look at once. */
export function setStraight(on = !straight()) { if (S.tool !== 'road' && S.tool !== 'water') return; S.opts.straight = { ...S.opts.straight, [S.tool]: on }; if (S.stroke) showStroke(); A.render() }
function draftFor(points: T.Point[]): Draft | null {
  const o = S.opts, look = straight() ? { straight: true } : {}
  const clicked = !!S.stroke     // clicked points get the line they will have when it is finished; a drag is tidied at the end
  if (S.tool === 'road') return { kind: 'road', road: o.road, width: roadWidth(), points, clicked, ...look }
  if (S.tool === 'water') return { kind: 'water', op: o.waterOp, width: waterWidth(), points, clicked, ...look }
  return null
}
function shapeDraft(shape: T.Shape | null) { if (!shape) return A.town.draft(null); A.town.draft(S.tool === 'field' ? { kind: 'field', shape, crop: S.opts.crop } : { kind: 'wood', shape, op: S.opts.woodOp }) }
function showStroke() {
  const s = S.stroke; if (!s) return
  const pts = s.hover ? s.points.concat([s.hover]) : s.points
  if (s.poly) { if (pts.length >= 3) shapeDraft({ type: 'poly', points: pts }); else A.town.draft(null) } else if (pts.length >= 2) A.town.draft(draftFor(pts)); else A.town.draft(null)
  A.redraw()
}
/** Puts back what the hand holds, without an edit. A road or a shape that is being clicked point by point stays as it is. */
function letGo() {
  D = null; ghost = null
  if (!A.town) return
  if (S.stroke) showStroke(); else A.town.draft(null)
  A.town.drop(); A.redraw()
}
export function cancelStroke() {
  const had = S.stroke; S.stroke = null
  if (D?.kind === 'pan') { const pan = D; letGo(); D = pan } else letGo()
  if (had) A.strokeChanged()
}
const addThing = <L extends T.ListName>(label: string, list: L, word: string, entry: Omit<T.TownLists[NoInfer<L>], 'id'>, choose?: boolean) => { let id = ''; const { id: _, ...rest } = entry as { id?: string }; void _; store.edit(label, (e) => { id = e.newId(word); e.add(list, { id, ...rest } as unknown as T.TownLists[L]) }); if (choose) select([{ list, id }], { fresh: true }) }
function commitLine(points: T.Point[], clicked: boolean) {
  A.town.draft(null)
  if (points.length < 2) return
  if (S.tool === 'road') {
    const entry = T.newRoad(points, S.opts.road, store.doc.roads, { width: S.opts.roadWidth[S.opts.road], reach: 10, clicked, straight: straight() })
    if (!entry) return toast('That road is too short to keep.')
    addThing('Draw a ' + T.ROADS[S.opts.road].name.toLowerCase(), 'roads', 'road', entry)
  } else {
    const entry = T.newWater(points, waterWidth(), S.opts.waterOp, { clicked, straight: straight() })
    if (!entry) return toast('That stroke is too short to keep.')
    addThing(S.opts.waterOp === 'add' ? 'Draw water' : 'Take water away', 'waters', 'water', entry)
  }
}
function commitShape(shape: T.Shape | null) {
  A.town.draft(null)
  if (!shape) return toast(S.tool === 'field' ? 'That field is too small. Draw a larger one.' : 'That wood is too small. Draw a larger one.')
  const o = S.opts
  if (S.tool === 'field') addThing('Draw a field', 'fields', 'field', T.newField(shape as T.AreaShape, o.crop, o.edge), true)
  else addThing(o.woodOp === 'add' ? 'Plant trees' : 'Clear trees', 'woods', 'wood', T.newWood(shape, o.woods, o.woodOp), shape.type !== 'brush' && o.woodOp === 'add')
}
export function finishStroke() {
  const s = S.stroke; if (!s) return
  S.stroke = null
  if (s.poly) commitShape(T.polyFromClicks(s.points)); else commitLine(s.points, true)
  A.strokeChanged(); A.redraw()
}
/** Takes back the last point that was clicked, and puts it down again. */
export function popStroke() { const s = S.stroke; if (!s) return; s.gone.push(s.points.pop()!); if (!s.points.length) return cancelStroke(); showStroke(); A.strokeChanged() }
export function unpopStroke() { const s = S.stroke; if (!s?.gone.length) return; s.points.push(s.gone.pop()!); showStroke(); A.strokeChanged() }
function clickPoint(p: Spot, poly: boolean) {
  const pt = tenths(feet(p))
  const s = S.stroke
  if (!s) { S.stroke = { points: [pt], poly, hover: null, gone: [] }; showStroke(); return A.strokeChanged() }
  if (poly && s.points.length >= 3 && dist(p, px(...s.points[0])) < 12) return finishStroke()
  if (dist(p, px(...s.points.at(-1)!)) < 6) return finishStroke()      // clicking the last point again ends it
  s.points.push(pt); s.gone = []; s.hover = null; showStroke(); A.strokeChanged()
}

// ---- placing -----------------------------------------------------------------------------------------------------------
const places = () => S.tool === 'building' || S.tool === 'objects'
/** Is there something in the hand to place? Not when a search under Objects found nothing. */
const placing = () => S.tool === 'building' || S.tool === 'objects' && !!S.opts.object
const onMap = ([x, y]: T.Point): T.Point => { const [w, h] = store.doc.size; return [Math.min(w, Math.max(0, x)), Math.min(h, Math.max(0, y))] }
/** The thing that a click at this spot would place. */
function entryAt(p: Spot, alt: boolean): Item {
  // beside the map it goes to the nearest place on it, and the picture under the pointer shows that
  const [x, y] = onMap(feet(p)), id = 'ghost'
  if (S.tool === 'building') return { list: 'buildings', id, item: { id, ...T.newBuilding(store.doc, S.opts.building, x, y, { free: alt, roof: S.opts.roof || undefined }) } }
  return { list: 'objects', id, item: { id, ...T.newObject(S.opts.object!, x, y, { angle: S.opts.objectAngle ?? 0 }) } }
}
function showGhost(p: Spot, alt = false) { ghost = entryAt(p, alt); A.town.drag([held(ghost)]) }
export function hideGhost() { if (!ghost) return; ghost = null; A.town.drop(); A.redraw() }
export function refreshGhost() { if (!ghost) return; if (placing()) showGhost(cursor); else hideGhost() }
/** A building or an object that is already there, under the pointer: the placing tools select it instead of placing on top of it. */
function standing(p: Spot, find: (x: number, y: number) => Found | null = hitNow) { const hit = find(p[0], p[1]); return hit && (hit.list === 'buildings' || hit.list === 'objects') ? hit : null }

// ---- moving ------------------------------------------------------------------------------------------------------------
/** An item as the drawing code takes it. */
const held = ({ list, item }: { list: T.ListName; item: T.TownEntry }) => ({ list, item }) as Held
function startMove(p: Spot, extra: { hit?: Found; wasSelected?: boolean } = {}) { D = { kind: 'move', items: itemsOf().filter((q) => !q.item.locked), start: p, grab: feet(p), by: [0, 0], moved: false, ...extra } }
/** Measured on the map and not on the screen, so that the thing stays under the pointer when the wheel zooms while it is held. */
function movedItems(d: Hand & { kind: 'move' }, p: Spot): Item[] { const m = feet(p); d.by = T.moveOnMap(store.doc.size, d.items.map((q) => q.item), m[0] - d.grab[0], m[1] - d.grab[1]); return d.items.filter((q) => store.find(q.id)).map((q) => ({ ...q, item: T.moved<T.TownEntry>(q.item, ...d.by) }) as Item) }

// ---- the mouse ---------------------------------------------------------------------------------------------------------
function down(e: PointerEvent) {
  const p = at(e); cursor = p; $('map').focus({ preventScroll: true }); $('map').setPointerCapture(e.pointerId)
  if (e.button === 1 || e.button === 2 || S.space) { e.preventDefault(); D = { kind: 'pan', last: p, start: p, button: e.button }; return }
  if (e.button !== 0) return
  if (S.trueSize && !S.trueSize.b) { D = { kind: 'trueline', a: feet(p), b: feet(p) }; return }
  const hd = S.stroke ? null : T.handleAt(handles(), p[0], p[1])
  if (hd) { hideGhost(); return takeHandle(hd, p) }

  if (S.naming) { D = { kind: 'name', start: p }; return }
  if (selects()) {
    const hit = pickAt(p)
    if (!hit) { D = { kind: 'box', a: p, b: p, add: e.shiftKey }; return }
    const isSelected = S.sel.some((q) => q.id === hit.id)
    if (e.shiftKey) { selectHit(hit, true); return }
    if (!isSelected) selectHit(hit)
    startMove(p, { hit, wasSelected: isSelected })
    return
  }
  if (S.tool === 'trace') {
    const id = T.traceAt(store.doc, ...feet(p))
    if (id) { if (!S.sel.some((q) => q.id === id)) select([{ list: 'traces', id }]); startMove(p) }
    else { const under = T.traceAt(store.doc, ...feet(p), true), locked = store.doc.traces.some((t) => t.id === under && t.locked && !t.hidden); D = { kind: 'pan', last: p, start: p, clear: true, locked } }
    return
  }
  if (places()) {
    const hit = standing(p)
    if (hit) { hideGhost(); if (!S.sel.some((q) => q.id === hit.id)) selectHit(hit); startMove(p, { hit, wasSelected: true }); return }
    if (!placing()) return toast('Nothing was found, so there is nothing to place. Change the search first.')
    D = { kind: 'place', alt: e.altKey }; showGhost(p, e.altKey); return
  }
  if (S.tool === 'road' || S.tool === 'water') {
    if (S.stroke) { D = { kind: 'point', start: p }; return }
    D = { kind: 'stroke', start: p, points: [tenths(feet(p))], free: false }; return
  }
  if (S.tool === 'field' || S.tool === 'woods') {
    const shape = S.tool === 'field' ? S.opts.fieldShape : S.opts.woodShape
    if (shape === 'poly') { D = { kind: 'point', start: p, poly: true }; return }
    if (shape === 'brush' || shape === 'free') { D = { kind: 'area', shape, start: p, points: [tenths(feet(p))], a: feet(p), b: feet(p) }; if (shape === 'brush') shapeDraft(T.brushFromHand([tenths(feet(p))], S.opts.brush)); return }
    D = { kind: 'area', shape, start: p, a: feet(p), b: feet(p) }; return
  }
  if (S.tool === 'measure') { S.measure = { a: feet(p), b: feet(p), radius: e.shiftKey }; D = { kind: 'measure' }; A.redraw(); return }
  if (S.tool === 'erase') D = { kind: 'box', a: p, b: p, erase: true }
}

function move(e: PointerEvent) {
  const p = at(e), v = view(); cursor = p
  const [fx, fy] = feet(p); S.hover = [fx, fy]; coords()
  if (!D) {
    if (S.stroke) { S.stroke.hover = [tenth(fx), tenth(fy)]; showStroke() }
    else if (placing()) { const over = T.handleAt(handles(), p[0], p[1]) || standing(p, seen); if (over || S.space) hideGhost(); else showGhost(p, e.altKey) }
    else if (S.tool === 'road') A.redraw()
    hoverCursor(p); return
  }
  follow(p, e)
}
/** What is in the hand goes to where the pointer is. Also called when the view changed under a pointer that stands still. */
function follow(p: Spot, e: MouseEvent) {
  if (!D) return
  switch (D.kind) {
    case 'pan':
      if (D.locked && dist(p, D.start) >= DRAG_AFTER) { D.locked = false; toast('This picture is locked, so the map moves instead. Unlock it to move\u00a0it.') }
      A.town.panBy(p[0] - D.last[0], p[1] - D.last[1]); D.last = p; break
    case 'handle': {
      if (!D.next && dist(p, D.start) < 2) return
      D.next = D.drag(p[0], p[1], { shift: e.shiftKey, alt: e.altKey }); A.town.drag([held({ list: D.list, item: D.next })]); break
    }
    case 'move': {
      if (!D.moved && dist(p, D.start) < DRAG_AFTER) return
      D.moved = true; D.now = movedItems(D, p); A.town.drag(D.now.filter((q) => q.list !== 'names').map(held)); A.redraw(); break
    }
    case 'box': D.b = p; A.redraw(); break
    case 'place': showGhost(p, e.altKey); break
    case 'stroke': {
      if (!D.free && dist(p, D.start) < 6) return
      D.free = true; const q = tenths(feet(p)); if (straight()) D.points = [D.points[0], q]; else if (dist(px(...D.points.at(-1)!), p) >= 3) D.points.push(q); if (D.points.length > 1) A.town.draft(draftFor(D.points)); A.redraw(); break
    }
    case 'area': {
      // a freehand loop may end where it began: what makes it a drag and not a click is how far it went
      if (dist(p, D.start) >= DRAG_AFTER) D.went = true
      if (D.points) { if (dist(px(...D.points.at(-1)!), p) >= 3) D.points.push(tenths(feet(p))); D.shapeNow = D.shape === 'brush' ? T.brushFromHand(D.points, S.opts.brush) : T.freeFromHand(D.points) }
      else { D.b = feet(p); D.shapeNow = D.shape === 'rect' ? T.rectFromDrag(...D.a, ...D.b, { square: e.shiftKey }) : T.circleFromDrag(...D.a, ...D.b) }
      shapeDraft(D.shapeNow); A.redraw(); break
    }
    case 'measure': if (S.measure) { S.measure.b = feet(p); S.measure.radius = e.shiftKey || S.measure.radius } A.redraw(); break
    case 'trueline': D.b = feet(p); A.redraw(); break
  }
}

function up(e: PointerEvent) {
  const d = D; if (!d) return
  D = null
  // whatever happens, the hand is empty afterwards: a thing that was left in it would stay painted on the map
  try { done(d, at(e), e) } finally { if (['move', 'handle', 'place'].includes(d.kind)) { ghost = null; A.town.drop(); A.redraw() } }
}
function done(d: Hand, p: Spot, e: PointerEvent) {
  switch (d.kind) {
    case 'pan': if (dist(p, d.start) >= DRAG_AFTER) break; if (d.clear) select([]); else if (d.button === 2) rightClick(p); break
    case 'handle': {
      // (when the thing was changed or removed while it was held, there is nothing left to turn or resize)
      const next = d.next; if (next && store.find(d.item.id)?.item === d.item) { const label = d.role === 'turn' ? 'Turn' : d.role === 'corner' ? 'Resize' : d.role === 'add' ? 'Add a corner' : 'Reshape'; store.edit(label, (ed) => ed.put(d.list, next)) }
      A.render(); break
    }
    case 'move': {
      if (d.moved) {
        const items = d.items.filter((q) => store.find(q.id))
        if (items.length) store.edit(items.length > 1 ? `Move ${items.length} things` : 'Move', (ed) => items.forEach((q) => { const now = ed.get(q.list, q.id); if (now) ed.put(q.list, T.moved<T.TownEntry>(now, ...d.by)) }))
      } else if (d.wasSelected && d.hit && S.sel.length > 1) selectHit(d.hit)
      if (d.moved === false && d.items.length === 0 && dist(p, d.start) > DRAG_AFTER) toast('It is locked. Unlock it first, then move it.')
      break
    }
    case 'box': {
      const drag = dist(d.a, d.b) >= DRAG_AFTER
      let found: Pick[] = []
      if (drag) {
        const a = feet([Math.min(d.a[0], d.b[0]), Math.min(d.a[1], d.b[1])]), b = feet([Math.max(d.a[0], d.b[0]), Math.max(d.a[1], d.b[1])]), box: T.Box = [...a, ...b]
        found = T.inBox(store.doc, box).concat(store.doc.names.filter((n) => !n.of && n.x! >= box[0] && n.x! <= box[2] && n.y! >= box[1] && n.y! <= box[3]).map((n) => ({ list: 'names' as const, id: n.id })))
      }
      if (d.erase) {
        if (!drag) { const hit = pickAt(d.a); if (hit) found = hit.body ? hit.body.map((id) => ({ list: hit.list, id })) : [hit] }
        if (found.length) { const ids = found.map((q) => q.id), free = found.filter((q) => !store.find(q.id)?.item.locked); if (!free.length) toast('It is locked, so it was left alone.'); else T.removeItems(store, ids) }
        else toast(drag ? 'Nothing was wholly inside that box.' : 'There is nothing there to erase.')
      } else if (drag) select(d.add ? S.sel.concat(found.filter((q) => !S.sel.some((s) => s.id === q.id))) : found)
      else if (!d.add) select([])
      A.redraw(); break
    }
    case 'place': {
      const q = entryAt(p, e.altKey)
      if (q.list === 'buildings') addThing('Place a ' + T.BUILDINGS[q.item.kind].name.toLowerCase(), 'buildings', q.item.kind, q.item, true)
      else if (q.list === 'objects') addThing('Place ' + T.OBJECTS[q.item.kind].name.toLowerCase(), 'objects', q.item.kind, q.item, true)
      break
    }
    case 'name': {
      if (dist(p, d.start) > 8) break
      let id = ''; const [x, y] = tenths(onMap(feet(p)))
      store.edit('Add a name', (ed) => { id = ed.newId('name'); ed.add('names', { id, text: 'New place', x, y }) })
      S.naming = false; select([{ list: 'names', id }])
      setTimeout(() => { const i = document.querySelector<HTMLInputElement>('#card input[aria-label="Name"]'); i?.focus(); i?.select() }, 0); break
    }
    case 'stroke': if (d.free) commitLine(d.points, straight()); else clickPoint(d.start, false); break
    case 'point': if (dist(p, d.start) < 8) clickPoint(p, !!d.poly); break
    case 'area': {
      const still = d.shape === 'free' ? !d.went : dist(p, d.start) < DRAG_AFTER
      if (d.shape === 'brush') { commitShape(T.brushFromHand(d.points!, S.opts.brush)); break }
      if (still) { A.town.draft(null); const hit = hitNow(p[0], p[1]), want = S.tool === 'field' ? 'fields' : 'woods'; selectHit(hit?.list === want ? hit : null); break }
      commitShape(d.shape === 'free' ? T.freeFromHand(d.points!) : d.shapeNow ?? null); break
    }
    case 'measure': if (S.measure && dist(px(...S.measure.a), px(...S.measure.b)) < DRAG_AFTER) S.measure = null; A.render(); A.redraw(); break
    case 'trueline': {
      if (dist(px(...d.a), px(...d.b)) < 10) toast('Drag a longer line, from one end of the distance to the other.')
      else if (S.trueSize) { S.trueSize = { id: S.trueSize.id, a: d.a, b: d.b }; A.render() }
      A.redraw(); break
    }
  }
}

function dbl(e: MouseEvent) {
  const p = at(e)
  if (S.stroke) return finishStroke()
  if (!selects()) return
  const q = one(); if (!q || !('line' in q.item || 'shape' in q.item) || q.item.locked) return
  if (T.handleAt(handles(), p[0], p[1])?.role === 'point') return
  const next = T.withPointAt<T.TownEntry>(q.list, q.item, ...feet(p), Math.max(8, 10 / view().scale)); if (next) store.edit('Add a point', (ed) => ed.put(q.list, next))
}
/** A right click that did not drag the map takes away the point under it. (It waits for the button to come up, and not for the browser's own word for a
 *  right click: some browsers give that one when the button goes down, before anybody can know whether it is a drag.) */
function rightClick(p: Spot) {
  const hd = T.handleAt(handles(), p[0], p[1]), q = handled(); if (hd?.role !== 'point' || !q) return
  const next = T.withoutPoint(q.list, q.item, hd.i!)
  if (next) store.edit('Remove a point', (ed) => ed.put(q.list, next)); else toast('It needs the points it has left.')
}
/** What is on the screen at a spot. It may be a moment behind the town, which is good enough for the look of the pointer. */
const seen = (x: number, y: number) => A.town.hit(x, y)
function hoverCursor(p: Spot) {
  const c = $('map'), hd = T.handleAt(handles(), p[0], p[1])
  let cur = 'default'
  if (S.space) cur = 'grab'
  else if (hd) cur = hd.role === 'turn' ? 'grab' : hd.role === 'corner' ? (Math.round(((hd.turn + [225, 315, 45, 135][hd.i]) % 180 + 180) % 180 / 45) % 4 === 1 ? 'nwse-resize' : Math.round(((hd.turn + [225, 315, 45, 135][hd.i]) % 180 + 180) % 180 / 45) % 4 === 3 ? 'nesw-resize' : 'move') : 'move'
  else if (S.trueSize && !S.trueSize.b) cur = 'crosshair'
  else if (S.naming || ['road', 'water', 'woods', 'field', 'measure', 'erase'].includes(S.tool)) cur = 'crosshair'
  else if (S.tool === 'trace') cur = T.traceAt(store.doc, ...feet(p)) ? 'move' : 'default'
  else if (selects()) cur = (freeNameAt(p) ?? A.town.hit(p[0], p[1])) ? 'pointer' : 'default'
  else cur = standing(p, seen) ? 'pointer' : placing() ? 'copy' : 'default'
  c.style.cursor = cur
}

// ---- the way to a battle map, under the selected building ----------------------------------------------------------------
function placeInside() {
  const btn = $('btnInside'), q = !D && selects() ? one() : null
  if (q?.list !== 'buildings') { btn.hidden = true; return }
  btn.onclick = () => A.battleMap(q.item)
  // below the building's name, and below the turn handle when that one had to go underneath
  const f = T.frameOf(q.list, q.item)!, pts = frameCorners(f), turn = handles().find((h) => h.role === 'turn'), v = view()
  const x = px(f.x, f.y)[0], y = Math.max(...pts.map((p) => p[1]), (turn?.y ?? 0) - 8) + 28
  btn.hidden = x < 0 || y < 0 || x > v.width || y > v.height - 40
  if (!btn.hidden) { const half = btn.offsetWidth / 2 + 6; btn.style.left = Math.min(v.width - half, Math.max(half, x)) + 'px'; btn.style.top = y + 'px' }
}

// ---- marks over the map ------------------------------------------------------------------------------------------------
export const measureText = () => { const m = S.measure; if (!m) return ''; const d = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]); return m.radius ? `${Math.round(d)} ft radius · ${Math.round(d / 5)} squares` : `${Math.round(d)} ft · ${Math.round(d / 5)} squares` }
function pill(c: Ctx, text: string, x: number, y: number) {
  c.font = '600 12px system-ui, "Segoe UI", sans-serif'; const w = c.measureText(text).width + 14
  c.fillStyle = 'rgba(16,21,24,.9)'; c.beginPath(); c.roundRect(x - w / 2, y - 11, w, 22, 6); c.fill(); c.fillStyle = '#ebe5d5'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + .5)
}
function path(c: Ctx, pts: Spot[], close: boolean) { c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); if (close) c.closePath() }
/** Cyan with a dark line under it, so that it is seen on pale paper and dark water alike. */
function trace2(c: Ctx, dash?: number[]) { c.setLineDash(dash ?? []); c.strokeStyle = 'rgba(10,20,26,.65)'; c.lineWidth = 4; c.stroke(); c.strokeStyle = SIGNAL; c.lineWidth = 2; c.stroke(); c.setLineDash([]) }
function outline(c: Ctx, { list, item: o }: Item, dash?: number[]) {
  if (list === 'names') { if (o.of) return; const [x, y] = px(o.x!, o.y!), w = o.text.length * 9 + 18; c.beginPath(); c.roundRect(x - w / 2, y - 13, w, 26, 5); return trace2(c, dash) }
  const f = T.frameOf(list, o)
  if (f && small(list, f)) { const [x, y] = px(f.x, f.y); c.beginPath(); c.arc(x, y, Math.max(11, Math.hypot(f.length, f.depth) / 2 * view().scale + 4), 0, Math.PI * 2); return trace2(c, dash) }
  if (f) { if (f.round) { const [x, y] = px(f.x, f.y); c.beginPath(); c.arc(x, y, f.length / 2 * view().scale, 0, Math.PI * 2) } else path(c, frameCorners(f), true); return trace2(c, dash) }
  if ('line' in o) { const made = list === 'roads' && D === null ? A.town.scene?.roads.byId.get(o.id)?.line : null; path(c, (made ?? o.line).map((q) => px(...q)), false); return trace2(c, dash ?? (list === 'waters' ? [9, 5] : undefined)) }
  if (!('shape' in o)) return
  const s = o.shape
  if (s.type === 'brush') { path(c, s.line.map((q) => px(...q)), false); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = 'rgba(67,217,232,.3)'; c.lineWidth = s.width * view().scale; c.stroke(); c.lineCap = 'butt'; return }
  path(c, T.outlineOf(s).map((q) => px(...q)), true); trace2(c, dash)
}
function drawHandle(c: Ctx, h: T.Handle) {
  c.save(); c.translate(h.x, h.y)
  if (h.role === 'turn') {
    c.fillStyle = '#101518'; c.strokeStyle = SIGNAL; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 10, 0, Math.PI * 2); c.fill(); c.stroke()
    c.lineWidth = 1.7; c.strokeStyle = '#ebe5d5'; c.beginPath(); c.arc(0, 0, 4.6, -.3, Math.PI * 1.55); c.stroke(); c.fillStyle = '#ebe5d5'; c.beginPath(); c.moveTo(1, -7.4); c.lineTo(5.6, -4.4); c.lineTo(.8, -2); c.closePath(); c.fill()
  } else if (h.role === 'corner') { c.rotate((h.turn ?? 0) * Math.PI / 180); c.fillStyle = '#fff'; c.strokeStyle = '#0d3b42'; c.lineWidth = 1.5; c.beginPath(); c.rect(-5, -5, 10, 10); c.fill(); c.stroke() }
  else { c.beginPath(); c.arc(0, 0, h.role === 'add' ? 3.6 : h.end ? 6.5 : 5.5, 0, Math.PI * 2); c.fillStyle = h.role === 'add' ? 'rgba(67,217,232,.75)' : '#fff'; c.strokeStyle = '#0d3b42'; c.lineWidth = 1.5; c.fill(); c.stroke() }
  c.restore()
}
function gridLines(c: Ctx, v: DrawView) {
  const step = [5, 10, 25, 50, 100, 200, 500].find((s) => s * v.scale >= 16) ?? 500, [W, H] = store.doc.size, [x0, y0] = px(0, 0), [x1, y1] = px(W, H)
  c.beginPath()
  for (let x = Math.max(0, Math.ceil(v.originX / step) * step); x <= W && px(x, 0)[0] <= v.width; x += step) { const sx = Math.round(px(x, 0)[0]) + .5; c.moveTo(sx, Math.max(0, y0)); c.lineTo(sx, Math.min(v.height, y1)) }
  for (let y = Math.max(0, Math.ceil(v.originY / step) * step); y <= H && px(0, y)[1] <= v.height; y += step) { const sy = Math.round(px(0, y)[1]) + .5; c.moveTo(Math.max(0, x0), sy); c.lineTo(Math.min(v.width, x1), sy) }
  c.strokeStyle = 'rgba(30,22,12,.3)'; c.lineWidth = 1; c.stroke()
  pill(c, `1 square = ${step} ft`, 76, v.height - 22)
}
export function drawOver(c: Ctx, v: DrawView): void {
  c.save()
  if (S.grid) gridLines(c, v)
  { const [W, H] = store.doc.size; c.strokeStyle = 'rgba(235,229,213,.35)'; c.lineWidth = 1; const [x0, y0] = px(0, 0), [x1, y1] = px(W, H); c.strokeRect(x0 - .5, y0 - .5, x1 - x0 + 1, y1 - y0 + 1) }
  const pictures = S.tool === 'trace' ? store.doc.traces.filter((t) => !t.hidden) : []
  for (const t of pictures) {
    if (S.sel.some((q) => q.id === t.id)) continue
    path(c, frameCorners(t), true); c.setLineDash(t.locked ? [2, 4] : [7, 5]); c.strokeStyle = 'rgba(20,30,34,.75)'; c.lineWidth = 1.5; c.stroke(); c.setLineDash([])
  }
  if (ghost) outline(c, ghost, [6, 4])
  const moving = D?.kind === 'move' && D.moved ? D.now : D?.kind === 'handle' && D.next ? [{ list: D.list, id: D.item.id, item: D.next } as Item] : null
  for (const q of moving ?? itemsOf()) if (!(q.list === 'traces' && q.item.hidden)) outline(c, q, q.item.locked ? [4, 4] : undefined)
  // every locked picture says so, also the selected one; the word stays on the screen while any of the picture is
  for (const t of pictures) if (t.locked) {
    const q = frameCorners(t), xs = q.map((z) => z[0]), ys = q.map((z) => z[1])
    if (Math.max(...xs) < 0 || Math.min(...xs) > v.width || Math.max(...ys) < 0 || Math.min(...ys) > v.height) continue
    pill(c, 'Locked', Math.min(v.width - 34, Math.max(34, q[0][0] + 34)), Math.min(v.height - 16, Math.max(16, q[0][1] + 16)))
  }
  if (moving) for (const q of moving) if (q.list === 'names' && !q.item.of) { const [x, y] = px(q.item.x!, q.item.y!); pill(c, q.item.text, x, y) }
  const hs = handles()
  for (const h of hs) if (h.stem) { c.beginPath(); c.moveTo(...h.stem); c.lineTo(h.x, h.y); trace2(c) }
  for (const h of hs.filter((q) => q.role === 'add').concat(hs.filter((q) => q.role !== 'add'))) drawHandle(c, h)
  if (D?.kind === 'handle' && D.turn) {
    const turn = hs.find((h) => h.role === 'turn'), o = D.next ?? D.item, deg = Math.round((angleOf(o) % 360 + 360) % 360)
    if (turn) pill(c, deg + '°', turn.x + 34, turn.y)
  }
  const line = S.stroke ? (S.stroke.hover ? S.stroke.points.concat([S.stroke.hover]) : S.stroke.points) : D?.kind === 'stroke' && D.free ? D.points : null
  if (S.stroke) {
    path(c, (S.stroke.poly || line!.length < 3 || straight() ? line! : T.roundLine(line!, 4)).map((q) => px(...q)), false); trace2(c, [5, 5])
    for (const [i, q] of S.stroke.points.entries()) { const [x, y] = px(...q); c.beginPath(); c.arc(x, y, S.stroke.poly && i === 0 && S.stroke.points.length > 2 ? 8 : 4.5, 0, Math.PI * 2); c.fillStyle = '#fff'; c.strokeStyle = '#0d3b42'; c.lineWidth = 1.5; c.fill(); c.stroke() }
  }
  if (S.tool === 'road') {
    // a ring where an end will join a road that is already there
    const ends = line && line.length ? [line[0], line.at(-1)!] : S.hover ? [S.hover] : []
    for (const q of ends) { const j = T.snapToRoad(store.doc.roads, q[0], q[1], 10); if (!j) continue; const [x, y] = px(j.x, j.y); c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); trace2(c) }
  }
  if (D?.kind === 'box' && dist(D.a, D.b) >= DRAG_AFTER) { c.beginPath(); c.rect(D.a[0], D.a[1], D.b[0] - D.a[0], D.b[1] - D.a[1]); c.fillStyle = D.erase ? 'rgba(239,122,98,.2)' : 'rgba(67,217,232,.14)'; c.fill(); trace2(c, [6, 4]) }
  if (D?.kind === 'area' && D.shapeNow) {
    const s = D.shapeNow, text = s.type === 'rect' ? `${Math.round(s.length)} by ${Math.round(s.depth)} ft` : s.type === 'circle' ? `${Math.round(s.radius * 2)} ft across` : ''
    if (text) pill(c, text, cursor[0] + 60, cursor[1] + 24)
  }
  if (S.measure) {
    const a = px(...S.measure.a), b = px(...S.measure.b)
    c.beginPath(); c.moveTo(...a); c.lineTo(...b); trace2(c)
    if (S.measure.radius) { c.beginPath(); c.arc(a[0], a[1], dist(a, b), 0, Math.PI * 2); trace2(c, [7, 5]) }
    for (const q of [a, b]) { c.beginPath(); c.arc(q[0], q[1], 4, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill() }
    pill(c, measureText(), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 18)
  }
  const t = D?.kind === 'trueline' ? D : S.trueSize
  if (t?.a && t.b) { const a = px(...t.a), b = px(...t.b); c.beginPath(); c.moveTo(...a); c.lineTo(...b); trace2(c); for (const q of [a, b]) { c.beginPath(); c.arc(q[0], q[1], 5, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#0d3b42'; c.stroke() } }
  c.restore()
  placeInside()
}

export function coords() { const el = $('stSpot'); el.textContent = S.hover ? `${Math.round(S.hover[0])}, ${Math.round(S.hover[1])} ft` : '' }
export const busy = () => !!D || !!S.stroke
/** Is something held at this moment, by the mouse or by fingers? Then the keys must not edit. */
export const holding = () => !!D || touch.pinching

// ---- which pointer ------------------------------------------------------------------------------------------------------
function onDown(e: PointerEvent) {
  if (e.pointerType === 'touch') {
    $('map').setPointerCapture(e.pointerId)
    if (!touch.count) before = { sel: S.sel, measure: S.measure }
    if (touch.down(e, at(e))) {
      // two fingers look around: what the first one had begun is dropped, and what it had selected is selected no longer
      if (D) { letGo(); S.measure = before?.measure ?? null }
      if (before && JSON.stringify(S.sel) !== JSON.stringify(before.sel)) select(before.sel)
      return
    }
  }
  if (D) { if (D.pointer !== e.pointerId) return; letGo() }      // one hand at a time; the same pointer again means that its release was never told
  down(e); const now = D as Hand | null; if (now) now.pointer = e.pointerId
}
function onMove(e: PointerEvent) {
  if (touch.move(e, at(e), (times, m, dx, dy) => { A.town.panBy(dx, dy); A.town.zoomAt(times, m[0], m[1]) })) return
  if (!D || D.pointer === e.pointerId) move(e)
}
function onUp(e: PointerEvent) { if (touch.up(e)) return; if (D && D.pointer === e.pointerId) up(e) }
function onCancel(e: PointerEvent) { touch.up(e); if (D && D.pointer === e.pointerId) letGo() }
function wheel(e: WheelEvent) {
  e.preventDefault(); if (touch.pinching) return
  const p = at(e), corner = D?.kind === 'box' ? feet(D.a) : null
  A.town.zoomAt(Math.exp(-e.deltaY * .0015), p[0], p[1]); if (!D) return
  if (corner && D.kind === 'box') D.a = px(...corner)
  if (D.kind === 'handle' && D.role === 'turn') {
    // a turn is measured round the middle of the thing on the screen, and the middle has just moved: take hold again from here
    const o = D.next ?? D.item; D.drag = T.startHandle(D.list, o, { role: 'turn', x: p[0], y: p[1] } as T.Handle, view(), p[0], p[1]); D.turn = turnFrom(D.list, o, p)
  }
  follow(p, e)
}
export function wireStage() {
  const c = $('map')
  c.addEventListener('pointerdown', onDown); c.addEventListener('pointermove', onMove); c.addEventListener('pointerup', onUp); c.addEventListener('pointercancel', onCancel)
  c.addEventListener('pointerleave', () => { if (!D) { hideGhost(); S.hover = null; if (S.stroke?.hover) { S.stroke.hover = null; showStroke() } coords(); A.redraw() } })
  c.addEventListener('dblclick', dbl); c.addEventListener('contextmenu', (e) => e.preventDefault())
  c.addEventListener('wheel', wheel, { passive: false })
  c.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault() })
}
