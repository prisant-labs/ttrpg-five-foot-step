// The card for whatever is selected: its few common actions first, the rest behind "All details".
import * as T from '../core'
import { h, toast, tie } from './dom'
import { S, store, A, itemsOf, titleOf, kindOf, nameOf, remove, duplicate, setLocked, allLocked, change, rename, isWaterBody, mixOf } from './app'
import { thumb } from './thumbs'
import type { Attrs, Kid } from './dom'
import type { Item } from './app'

export const button = (label: string, onclick: (e: MouseEvent) => void, attrs: Attrs = {}) => h('button', { type: 'button', onclick, ...attrs, class: 'btn' + (attrs.class ? ' ' + attrs.class : '') }, label)
export const choices = <V extends string | number>(cls: string, list: [value: V, text: string, ...Kid[]][], current: V, onPick: (value: V) => void, label: string) => h('div', { class: 'choices ' + cls, role: 'group', 'aria-label': label }, list.map(([value, text, ...kids]) => h('button', { type: 'button', class: 'choice' + (value === current ? ' on' : ''), 'aria-pressed': value === current ? 'true' : 'false', 'data-value': value, onclick: () => onPick(value) }, ...kids, h('span', { text }))))
const row = (label: string, ...kids: Kid[]) => h('div', { class: 'row' }, h('span', { class: 'lab', text: label }), ...kids)

/** Curved or straight, for a road or water that is there. A curve is the town file's own way, so it is written as nothing at all. */
const lineChoice = (now: boolean, set: (straight: true | undefined) => void) => row('Line', choices('two', [['curved', 'Curved'], ['straight', 'Straight']], now ? 'straight' : 'curved', (v) => { if ((v === 'straight') !== now) set(v === 'straight' || undefined) }, 'Curved or straight'))

let held: { cancel(): void } | null = null     // the slider that the hand holds
export const sliderHeld = () => !!held
/** Escape while a slider is held: the old value comes back and nothing is changed. */
export const cancelSlider = () => held?.cancel()
/** A slider that shows the change while it moves and makes one undo step when the hand lets go. `preview` shows a value on the map, and `commit` keeps it. */
interface SliderSpec { min: number; max: number; step?: number; value: number; unit?: string; preview?: (v: number) => void; commit: (v: number) => void; name?: string }
export function slider(label: string, { min, max, step = 1, value, unit = '', preview, commit, name }: SliderSpec) {
  const was = Math.round(value * 100) / 100 + unit, out = h('output', { text: was }); let dropped = false
  const back = () => { input.value = String(value); out.textContent = was }
  function take() {
    dropped = false
    const mine = held = { cancel() { dropped = true; back(); if (preview) A.town.drop() } }
    const end = () => {
      for (const n of ['pointerup', 'pointercancel']) removeEventListener(n, end, true)
      // the browser tells of a change a moment after this, and not at all when the slider is back where it started; the preview must go in both cases
      setTimeout(() => { if (held === mine) held = null; dropped = false; if (preview) A.town.drop() }, 0)
    }
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, end, true)
  }
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label, 'data-slider': name ?? label, onpointerdown: take, oninput: () => { if (dropped) return back(); const v = +input.value; out.textContent = v + unit; preview?.(v) }, onchange: () => { if (dropped) return back(); commit(+input.value) } })
  return h('div', { class: 'row' }, h('span', { class: 'lab', text: label }), input, out)
}
/** A typed number. Outside its limits it is brought to the nearest one (`clamp`) or refused, and either way the page says so. The card is then built
 *  again, so that the box never shows a number that the town does not have. */
function numberRow(label: string, value: number, unit: string, commit: (v: number) => void, { min = -Infinity, max = Infinity }: { min?: number; max?: number } = {}, { words = '', clamp = false }: { words?: string; clamp?: boolean } = {}) {
  const change = () => {
    const v = +input.value
    if (input.value !== '' && Number.isFinite(v)) {
      const out = v < min || v > max
      if (out) toast(words)
      if (!out || clamp) commit(Math.min(max, Math.max(min, v)))
    }
    A.render()
  }
  const input = h('input', { type: 'number', value: Math.round(value), 'aria-label': label, min: Number.isFinite(min) ? min : null, max: Number.isFinite(max) ? max : null, onchange: change })
  return h('div', { class: 'row' }, h('span', { class: 'lab', text: label }), input, h('output', { text: unit }))
}
const typed = (e: Event) => (e.target as HTMLInputElement).value
const nameRow = (id: string) => h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Name' }), h('input', { type: 'text', value: nameOf(id), placeholder: 'No name', maxlength: 60, 'aria-label': 'Name', onchange: (e: Event) => rename(id, typed(e)) }))
// both start from the thing as it is now, and not as it was when the card was made
const live = <L extends T.ListName>(list: L, id: string, patch: Partial<T.TownLists[L]>) => { const q = store.find(id); if (q) A.town.drag([{ list, item: { ...q.item, ...patch } as T.TownEntry }]) }
const commitItem = <L extends T.ListName>(label: string, list: L, id: string, patch: Partial<T.TownLists[L]>) => { T.changeItem(store, list, id, patch, label); A.town.drop() }

/** The kind that the library draws for a thing, or null when it draws none. */
function pictureOf(q: Item): { list: Parameters<typeof thumb>[0]; kind: string } | null {
  switch (q.list) {
    case 'buildings': case 'objects': case 'roads': case 'walls': return { list: q.list, kind: q.item.kind }
    case 'fields': return { list: q.list, kind: q.item.crop }
    case 'woods': return { list: q.list, kind: mixOf(q.item) }
    case 'waters': return { list: q.list, kind: 'river' }
    default: return null
  }
}
function head(q: Item, title: string, small: string) {
  const look = pictureOf(q), pic = look && thumb(look.list, look.kind, 112)
  return h('div', { class: 'head' }, pic, h('div', {}, h('strong', { text: tie(title) }), h('small', { text: small })))
}
const more = () => h('button', { type: 'button', class: 'more', 'data-do': 'more', 'aria-expanded': S.details ? 'true' : 'false', onclick: () => { S.details = !S.details; A.render() } }, S.details ? 'Fewer details' : 'All details')

/** The kind of thing, in the words of the small line under its name. */
const GROUP: Record<T.ListName, string> = { buildings: 'Building', objects: 'Object', roads: 'Road', fields: 'Field', woods: 'Woods', walls: 'Wall or hedge', waters: 'Water', traces: 'Trace picture', names: 'A name on the map' }

export function card(): HTMLElement | null {
  if (S.tool === 'trace') return null
  const items = itemsOf(); if (!items.length) return null
  const body = h('section', { id: 'card' })
  const common = (...kids: Kid[]) => h('div', { class: 'acts' }, ...kids)
  const lockedNote = () => [h('p', { class: 'warn', text: 'Locked. It cannot be moved, turned or deleted until you unlock it.' })]
  const del = () => button('Delete', remove, { class: 'danger', title: 'Delete (Delete key)', 'data-do': 'delete' }), dup = () => button('Duplicate', duplicate, { title: 'Duplicate (Ctrl+D)', 'data-do': 'duplicate' })
  const lockBtn = () => button(allLocked() ? 'Unlock' : 'Lock', () => setLocked(!allLocked()), { 'data-do': 'lock' })

  if (isWaterBody()) {
    const locked = allLocked(), named = items.find((q) => nameOf(q.id))
    body.append(head(items[0], named ? nameOf(named.id) : 'Water', items.length === 1 ? 'One body of water' : `One body of water, ${items.length} strokes`))
    if (locked) body.append(...lockedNote())
    body.append(nameRow((named ?? items[0]).id), common(locked && lockBtn(), !locked && dup(), !locked && del()), more())
    if (S.details) {
      const strokes = () => itemsOf().flatMap((q) => q.list === 'waters' ? [q.item] : []), widest = Math.max(...strokes().map((w) => w.width))
      const scaled = (v: number) => strokes().map((w) => ({ list: 'waters' as const, item: { ...w, width: Math.max(2, Math.round(w.width * v / widest)) } }))
      body.append(locked ? '' : lineChoice(strokes().every((w) => w.straight), (on) => store.edit(on ? 'Make the water straight' : 'Make the water curved', (e) => strokes().forEach(({ straight, ...w }) => { void straight; e.put('waters', on ? { ...w, straight: on } : w) }))), locked ? '' : slider('Width', { min: 4, max: 160, value: widest, unit: ' ft', preview: (v) => A.town.drag(scaled(v)), commit: (v) => { store.edit('Change the width of the water', (e) => scaled(v).forEach((q) => e.put('waters', q.item))); A.town.drop() } }), locked ? '' : common(lockBtn()))
    }
    return body
  }
  if (items.length > 1) {
    const locked = allLocked()
    body.append(h('div', { class: 'head' }, h('div', {}, h('strong', { text: `${items.length} things selected` }), h('small', { text: 'Drag any of them to move them all.' }))))
    if (locked) body.append(...lockedNote())
    body.append(common(!locked && dup(), lockBtn(), !locked && del()))
    return body
  }

  const q = items[0], { list, item: o, id } = q, title = titleOf(q), kind = kindOf(q), named = !!nameOf(id)
  const just = S.fresh === id ? 'Just placed: ' : ''
  body.append(head(q, title, just + (named ? kind : GROUP[list])))
  if (o.locked) body.append(...lockedNote())
  const unlock = o.locked && button('Unlock', () => setLocked(false), { 'data-do': 'lock' })

  if (list === 'names') {
    body.append(h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Name' }), h('input', { type: 'text', value: o.text, maxlength: 60, 'aria-label': 'Name', onchange: (e: Event) => typed(e).trim() ? change('Rename', { text: typed(e).trim() }) : remove() })), common(unlock, !o.locked && del()))
    return body
  }
  body.append(nameRow(id))
  if (list === 'buildings') {
    const inside = button('Make a battle map', () => A.battleMap(o), { class: 'primary block', id: 'cardInside' })
    body.append(common(inside, unlock, !o.locked && button('Turn to the road', () => { const now = store.find(id)?.item as T.Building | undefined; if (!now) return
      const next = T.faceRoad(store.doc, now, { clear: false }); if (next === now) return toast('There is no road near enough to face.'); store.edit('Turn to the road', (e) => e.put('buildings', next)) }, { 'data-do': 'face' }), !o.locked && dup(), !o.locked && del()))
    body.append(h('p', { class: 'hint', text: `The map has the size, the ${o.kind === 'ruin' ? '' : 'floors, the '}door and the name of this building, with rooms that suit its\u00a0kind.` }))
    if (T.overlaps(store.doc, o).length) body.append(h('p', { class: 'warn', text: 'It overlaps another building.' }))
    body.append(more())
    if (S.details) body.append(
      o.locked ? '' : h('div', {},
        row('Kind', h('select', { 'aria-label': 'Kind', onchange: (e: Event) => { const k = T.BUILDINGS[typed(e) as T.BuildingKind]; change('Change the kind', { kind: typed(e), roof: k.roof === 'none' ? 'none' : o.roof === 'none' ? k.roof : o.roof }) } }, T.BUILDING_ORDER.map((k) => h('option', { value: k, text: T.BUILDINGS[k].name, selected: k === o.kind })))),
        row('Roof', h('select', { 'aria-label': 'Roof', onchange: (e: Event) => change('Change the roof', { roof: typed(e) }) }, [...Object.entries(T.ROOFS).map(([k, v]) => [k, v.name]), ['none', 'No roof']].map(([k, v]) => h('option', { value: k, text: v, selected: k === o.roof })))),
        numberRow('Floors', o.storeys, '', (v) => change('Change the floors', { storeys: Math.round(v) }), { min: 1, max: 6 }, { words: 'A building can have 1 to 6\u00a0floors.', clamp: true }),
        row('Door on', h('select', { 'aria-label': 'Door side', onchange: (e: Event) => change('Move the door', { door: typed(e) }) }, [['s', 'The front'], ['n', 'The back'], ['w', 'The left end'], ['e', 'The right end']].map(([k, v]) => h('option', { value: k, text: v, selected: k === o.door })))),
        numberRow('Length', o.length, 'ft', (v) => change('Resize', { length: v }), { min: 8, max: 240 }, { words: 'The length can be from 8 to 240\u00a0feet.', clamp: true }),
        numberRow('Depth', o.depth, 'ft', (v) => change('Resize', { depth: v }), { min: 8, max: 240 }, { words: 'The depth can be from 8 to 240\u00a0feet.', clamp: true }),
        numberRow('Turned', o.angle, '°', (v) => store.edit('Turn', (e) => e.put('buildings', T.turnedTo('buildings', o, v))))),
      o.locked ? '' : common(lockBtn()))
    return body
  }
  if (list === 'objects') {
    const spec = T.OBJECTS[o.kind]
    body.append(common(unlock, !o.locked && button('Turn', () => store.edit('Turn', (e) => { const now = e.get('objects', id)!; e.put('objects', T.turnedTo('objects', now, now.angle + 45)) }), { title: 'Turn by 45 degrees', 'data-do': 'turn' }), !o.locked && dup(), !o.locked && del()), more())
    if (S.details) body.append(o.locked ? '' : h('div', {},
      spec.colours ? row('Colour', choices('five', Array.from({ length: spec.colours }, (_, i): [number, string] => [i, String(i + 1)]), o.colour ?? -1, (c) => change('Change the colour', { colour: c }), 'Colour')) : '',
      slider('Size', { min: .5, max: 3, step: .1, value: o.scale, unit: '×', preview: (v) => live('objects', id, { scale: v }), commit: (v) => commitItem('Resize', 'objects', id, { scale: v }) }),
      numberRow('Turned', o.angle, '°', (v) => store.edit('Turn', (e) => e.put('objects', T.turnedTo('objects', o, v))))), o.locked ? '' : common(lockBtn()))
    return body
  }
  if (list === 'roads') {
    if (!o.locked) body.append(row('Kind', choices('two', T.ROAD_ORDER.map((k): [T.RoadKind, string] => [k, T.ROADS[k].name]), o.kind, (k) => store.edit('Change the kind of road', (e) => { const n: T.Road = { ...e.get('roads', id)!, kind: k }; delete n.width; e.put('roads', n) }), 'Kind of road')))
    const crossing = T.buildScene(store.doc).crossings.find((c) => c.road === id)
    if (crossing && !o.locked) { const now: T.CrossingChoice = o.crossing ?? (crossing.kind === 'ford' ? 'ford' : 'bridge'); body.append(row('At water', choices('two', [['bridge', 'Bridge'], ['ford', 'Ford']], now, (v) => change('Change the crossing', { crossing: v }), 'Crossing'))) }
    if (!o.locked) body.append(lineChoice(!!o.straight, (straight) => change(straight ? 'Make the road straight' : 'Make the road curved', { straight })))
    body.append(common(unlock, !o.locked && dup(), !o.locked && del()), more())
    if (S.details) {
      const spec = T.ROADS[o.kind], w = o.width ?? spec.width
      body.append(o.locked ? '' : slider('Width', { min: spec.min, max: spec.max, value: w, unit: ' ft', preview: (v) => live('roads', id, { width: v }), commit: (v) => commitItem('Change the width', 'roads', id, { width: v }) }), o.locked ? '' : h('p', { class: 'hint', text: 'Drag a point to reshape the road. Double-click the road to add a point. Right-click a point to remove it.' }), o.locked ? '' : common(lockBtn()))
    }
    return body
  }
  if (list === 'fields') {
    if (!o.locked) body.append(row('Grows', h('select', { 'aria-label': 'What grows there', onchange: (e: Event) => change('Change the crop', { crop: typed(e) }) }, T.CROP_ORDER.map((k) => h('option', { value: k, text: T.CROPS[k].name, selected: k === o.crop })))),
      row('Edge', choices('two', Object.entries(T.FIELD_EDGES).map(([k, v]): [T.FieldEdge, string] => [k as T.FieldEdge, v.name]), o.edge, (v) => change('Change the edge', { edge: v }), 'Edge')))
    body.append(common(unlock, !o.locked && dup(), !o.locked && del()), more())
    if (S.details) body.append(o.locked ? '' : numberRow('Rows run', o.rows, '°', (v) => change('Turn the rows', { rows: v }), { min: -360, max: 360 }, { words: 'Type an angle from -360 to 360\u00a0degrees.' }), h('p', { class: 'hint', text: o.shape.type === 'circle' ? 'Drag a corner handle to make the circle larger or smaller.' : o.shape.type === 'rect' ? 'Drag a corner to resize. Hold Alt to pull one corner free.' : 'Drag a corner to move it. Drag a mark on a side to add a corner.' }), o.locked ? '' : common(lockBtn()))
    return body
  }
  if (list === 'woods') {
    if (!o.locked) body.append(row('Trees', choices('two', T.WOOD_ORDER.map((k): [T.WoodMix, string] => [k, T.WOODS[k].name]), mixOf(o), (k) => change('Change the trees', { conifer: T.WOODS[k].conifer }), 'Kind of trees')))
    body.append(common(unlock, !o.locked && dup(), !o.locked && del()), more())
    if (S.details) body.append(o.locked ? '' : common(lockBtn()))
    return body
  }
  if (list !== 'walls') return body
  if (!o.locked) body.append(row('Kind', h('select', { 'aria-label': 'Kind of wall', onchange: (e: Event) => change('Change the wall', { kind: typed(e) }) }, T.WALL_ORDER.map((k) => h('option', { value: k, text: T.WALLS[k].name, selected: k === o.kind })))))
  body.append(common(unlock, !o.locked && dup(), !o.locked && del()), more())
  if (S.details) body.append(o.locked ? '' : common(lockBtn()))
  return body
}
