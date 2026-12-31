// The state of the page and the actions on a town. Everything that changes the town goes through the store, so each change is one undo step.
import * as T from '../core'
import sample from '../sample/larkweir.json'
import { toast } from './dom'
import type { TownView } from '../draw'

export const larkweir = (): T.TownDocument => T.loadTown(JSON.stringify(sample))

export type ToolId = 'select' | 'road' | 'water' | 'building' | 'woods' | 'field' | 'objects' | 'trace' | 'places' | 'setting' | 'measure' | 'erase'
export type SettingId = 'town' | 'village' | 'city'
/** One selected thing. */
export interface Pick { list: T.ListName; id: string }
/** A selected thing with its entry in the town as it is now. */
export type Item = { [L in T.ListName]: { list: L; id: string; item: T.TownLists[L] } }[T.ListName]
/** What the next stroke or click makes. */
export interface Options {
  /** Does the next road, and the next stroke of water, run straight from point to point? Each has its own switch: a town with straight streets still has winding brooks. */
  straight: { road: boolean; water: boolean }
  road: T.RoadKind; roadWidth: Partial<Record<T.RoadKind, number>>; water: T.WaterKind; waterOp: 'add' | 'erase'; waterWidth?: number
  building: T.BuildingKind; roof: Exclude<T.Roof, 'none'> | ''; woods: T.WoodMix; woodShape: T.Shape['type']; woodOp: 'add' | 'erase'; brush: number
  fieldShape: T.AreaShape['type']; crop: T.Crop; edge: T.FieldEdge
  /** null when a search under Objects found nothing: then nothing is in the hand. */
  object: string | null; objectAngle?: number
}
interface State {
  tool: ToolId; sel: Pick[]; opts: Options
  grid: boolean; details: boolean; search: string; open: Set<string>; allOnMap: boolean; placeSearch: string
  /** Places shows only this kind of thing (empty: every kind), and as pictures or as a list. */
  placeKind: string; placePictures: boolean
  /** The object in the hand before a search that found nothing. */
  lastObject?: string
  /** A road, water or shape while it is laid point by point. */
  stroke: { points: T.Point[]; poly: boolean; hover: T.Point | null; gone: T.Point[] } | null
  measure: { a: T.Point; b: T.Point; radius: boolean } | null
  /** The trace picture that is being given its true size, and the line drawn along it. */
  trueSize: { id: string; a?: T.Point; b?: T.Point } | null
  /** The next click on the map puts a name there. */
  naming: boolean
  /** The id of the thing just placed. */
  fresh: string | null
  /** The town has changed since it was opened or saved to a file. */
  dirty: boolean
  /** Where the pointer is on the map, in feet. */
  hover: T.Point | null
  /** The space bar is held, so a drag looks around. */
  space: boolean
}
export const S: State = {
  tool: 'select', sel: [],
  opts: { straight: { road: false, water: false }, road: 'lane', roadWidth: {}, water: 'stream', waterOp: 'add', building: 'cottage', roof: '', woods: 'mixed', woodShape: 'brush', woodOp: 'add', brush: 40, fieldShape: 'rect', crop: 'wheat', edge: 'none', object: 'stall' },
  grid: false, details: false, search: '', open: new Set(['here', 'picks', 'all', 'p-places', 'p-roads', 'p-water', 'p-land', 'p-names']), allOnMap: false, placeSearch: '', placeKind: '', placePictures: false,
  stroke: null, measure: null, trueSize: null, naming: false, fresh: null, dirty: false, hover: null, space: false,
}
/** The store refuses an edit that a town file could not hold, such as a field two miles long. Nothing has changed then, and the page says so. */
function forgiving(raw: T.Store): T.Store {
  const edit: T.Store['edit'] = (label, fn, how) => { try { return raw.edit(label, fn, how) } catch (e) { console.error(e); toast('That is too large or too far away for a town, so nothing was\u00a0changed.'); return raw.doc } }
  return Object.create(raw, { edit: { value: edit } }) as T.Store
}
export const store = forgiving(T.createStore(larkweir()))
/** What the modules ask of one another without importing one another. main.ts fills it in when the page starts. */
interface Actions { town: TownView; setTool(id: ToolId): void; render(): void; redraw(): void; strokeChanged(): void; refreshGhost(): void; /** Sets whether the next line of the Road or Water tool is straight, or turns it over. */ setStraight(on?: boolean): void; cancelStroke(): void; measureText(): string; /** Takes over what is half done: a road that is being laid point by point, and what stands in a box that is being typed in. */ finish(): void; /** Makes the battle map of a building and says where it is. */ battleMap(b: T.Building): void }
const nothing = () => {}
export const A: Actions = { town: null as unknown as TownView, setTool: nothing, render: nothing, redraw: nothing, strokeChanged: nothing, refreshGhost: nothing, setStraight: nothing, cancelStroke: nothing, measureText: () => '', finish: nothing, battleMap: nothing }

// ---- the setting ---------------------------------------------------------------------------------------------------------
const SETTING_IDS: SettingId[] = ['town', 'village', 'city']
/** What sort of place the town is. */
export const settingNow = (): SettingId => SETTING_IDS.find((k) => k === store.doc.setting) ?? 'town'
/** The roof that a new building gets: the one that was picked, or else the usual one, which is slate in a city. Undefined leaves each kind its own. */
export const roofNow = (): T.Roof | undefined => S.opts.roof || (settingNow() === 'city' ? 'slate' : undefined)

// ---- selection ---------------------------------------------------------------------------------------------------------
export const itemsOf = (sel: Pick[] = S.sel): Item[] => sel.flatMap(({ list, id }) => { const item = (store.doc[list] as T.TownEntry[]).find((o) => o.id === id); return item ? [{ list, id, item } as Item] : [] })
export const one = (): Item | null => { const l = itemsOf(); return l.length === 1 ? l[0] : null }
/** A river of several strokes is one thing to the hand. */
export const isWaterBody = () => S.sel.length > 0 && S.sel.every((q) => q.list === 'waters')
export function select(sel: Pick[], { fresh = false }: { fresh?: boolean } = {}): void {
  const same = JSON.stringify(sel) === JSON.stringify(S.sel)
  S.sel = sel; if (!same) { S.details = false; S.trueSize = null }
  S.fresh = fresh && sel.length === 1 ? sel[0].id : null
  A.render(); A.redraw()
}
export function selectHit(hit: { list: T.ListName; id: string; body?: string[] } | null, add = false): void {
  if (!hit) { if (!add) select([]); return }
  const set: Pick[] = hit.list === 'waters' && hit.body ? hit.body.map((id) => ({ list: 'waters', id })) : [{ list: hit.list, id: hit.id }]
  if (!add) return select(set)
  const has = S.sel.some((q) => q.id === set[0].id)
  select(has ? S.sel.filter((q) => !set.some((s) => s.id === q.id)) : S.sel.concat(set))
}

// ---- names -------------------------------------------------------------------------------------------------------------
export const nameOf = (id: string): string => store.doc.names.find((n) => n.of === id)?.text ?? ''
export function titleOf(q: Item): string { return q.list === 'names' ? q.item.text : nameOf(q.id) || kindOf(q) }
/** Which of the three mixes of trees a wood is nearest to. */
export const mixOf = (o: T.Wood): T.WoodMix => T.WOOD_ORDER.reduce((a, b) => Math.abs(T.WOODS[b].conifer - o.conifer) < Math.abs(T.WOODS[a].conifer - o.conifer) ? b : a)
export function kindOf(q: Item): string {
  switch (q.list) {
    case 'buildings': return T.BUILDINGS[q.item.kind].name
    case 'objects': return T.OBJECTS[q.item.kind].name
    case 'roads': return T.ROADS[q.item.kind].name
    case 'walls': return T.WALLS[q.item.kind].name
    case 'fields': return T.CROPS[q.item.crop].name
    case 'woods': return T.WOODS[mixOf(q.item)].name + ' wood'
    case 'waters': return 'Water'
    case 'traces': return 'Trace picture'
    default: return 'Name'
  }
}

// ---- actions -----------------------------------------------------------------------------------------------------------
const locked = () => itemsOf().some((q) => q.item.locked)
export function remove(): void {
  const items = itemsOf(); if (!items.length) return
  const free = items.filter((q) => !q.item.locked); if (!free.length) return toast('It is locked. Unlock it first, then delete it.')
  T.removeItems(store, free.map((q) => q.id)); if (free.length < items.length) toast('Locked things were left where they are.')
}
export function duplicate(): void {
  const items = itemsOf(); if (!items.length) return
  const d = items.some((q) => q.list === 'buildings') ? 26 : 14, ids = T.copyItems(store, items.map((q) => q.id), ...T.moveOnMap(store.doc.size, items.map((q) => q.item), d, d))
  if (ids.length) select(ids.map((id) => ({ list: store.find(id)!.list, id })))
}
let clip: Item[] | null = null
export function copy(): boolean { const items = itemsOf(); if (!items.length) return false; clip = items; toast(items.length === 1 ? 'Copied. Ctrl+V pastes at the pointer.' : `Copied ${items.length} things. Ctrl+V pastes at the pointer.`); return true }
export function cut(): void { if (copy()) remove() }
export function paste(at: T.Point | null): void {
  if (!clip) return
  const held = clip, boxes = held.map(boxOfItem).filter((b) => b !== null)
  if (!boxes.length) return      // only the name of a thing was copied, and there is only one of it
  const cx = (Math.min(...boxes.map((b) => b[0])) + Math.max(...boxes.map((b) => b[2]))) / 2, cy = (Math.min(...boxes.map((b) => b[1])) + Math.max(...boxes.map((b) => b[3]))) / 2
  const [dx, dy] = T.moveOnMap(store.doc.size, held.map((q) => q.item), ...(at ? [at[0] - cx, at[1] - cy] : [20, 20]) as T.Point), out: Pick[] = []
  store.edit(held.length > 1 ? `Paste ${held.length} things` : 'Paste', (e) => {
    for (const { list, item } of held) {
      if ('of' in item && item.of) continue
      const { locked, ...rest } = item as T.TownEntry & { kind?: string }, c = { ...T.moved(rest, dx, dy), id: e.newId(rest.kind ?? list.slice(0, -1)) } as T.TownEntry; void locked
      e.add(list, c); out.push({ list, id: c.id })
    }
  })
  select(out)
}
function boxOfItem({ list, item: o }: Item): T.Box | null {
  if (list === 'names') return o.of ? null : [o.x!, o.y!, o.x!, o.y!]
  if ('shape' in o) return T.boxOf(o.shape)
  if ('line' in o) { const xs = o.line.map((p) => p[0]), ys = o.line.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  const f = T.frameOf(list, o); if (!f) return null
  const a = f.angle * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = (f.length * c + f.depth * s) / 2, ht = (f.length * s + f.depth * c) / 2
  return [f.x - w, f.y - ht, f.x + w, f.y + ht]
}
export function setLocked(on: boolean): void {
  store.edit(on ? 'Lock' : 'Unlock', (e) => { for (const { list, item } of itemsOf()) { const next: T.TownEntry = { ...item }; if (on) next.locked = true; else delete next.locked; e.put(list, next) } })
}
export const allLocked = (): boolean => { const l = itemsOf(); return l.length > 0 && l.every((q) => q.item.locked) }
/** R in today's app turns the thing in hand. Here it turns what is selected by 15 degrees. */
export function turnBy(deg: number): void {
  const items = itemsOf().filter((q) => !q.item.locked && (q.list !== 'names'))
  if (!items.length) { if (locked()) toast('It is locked. Unlock it first, then turn it.'); return }
  store.edit('Turn', (e) => { for (const { list, item } of items) { if ('angle' in item) e.put(list, T.turnedTo<T.TownEntry>(list, item, item.angle + deg)); else if ('shape' in item) e.put(list, T.turnedTo<T.TownEntry>(list, item, item.shape.type === 'rect' ? item.shape.angle + deg : deg)) } })
}
/** The last move by an arrow key: the town after it, what was moved and when. */
let nudged: { doc: T.TownDocument; ids: string; at: number } | null = null
const TOGETHER = 500      // milliseconds between two presses that still belong together
/** Moves what is selected by an arrow key. While the key is held, or pressed again soon, it all stays one step for undo. */
export function nudge(dx: number, dy: number, held = false): void {
  const items = itemsOf(); if (!items.length) return
  const ids = items.map((q) => q.id).join(), now = performance.now(), join = nudged?.doc === store.doc && nudged.ids === ids && (held || now - nudged.at < TOGETHER)
  const free = items.filter((q) => !q.item.locked), by = T.moveOnMap(store.doc.size, free.map((q) => q.item), dx, dy)
  store.edit(items.length > 1 ? `Move ${items.length} things` : 'Move', (e) => { for (const { list, item } of free) e.put(list, T.moved<T.TownEntry>(item, ...by)) }, { join })
  nudged = { doc: store.doc, ids, at: now }
}
export function change(label: string, patch: Record<string, unknown>): void { const q = one(); if (q) T.changeItem(store, q.list, q.id, patch as Partial<T.TownEntry>, label) }
export function rename(id: string, text: string): void { if (text.trim() !== nameOf(id)) T.nameItem(store, id, text.trim()) }
/** Selects a thing by its id and moves the view to it. */
export function goTo(id: string): void {
  const found = store.find(id); if (!found) return
  const town = A.town, scene = T.buildScene(store.doc)
  const name = found.list === 'names' ? found.item as T.TownName : null
  const at = name && !name.of ? [name.x!, name.y!] : T.centreOfItem(scene, name?.of ?? id)
  if (at) town.centreOn(at[0], at[1], Math.max(town.view.scale, 2.2))
  if (found.list === 'waters') { const body = scene.water.bodies.find((b) => b.strokes.includes(id)); select((body?.strokes ?? [id]).map((s) => ({ list: 'waters' as const, id: s }))) } else select([{ list: found.list, id }])
}
