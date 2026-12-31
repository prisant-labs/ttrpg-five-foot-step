// The panel beside the rail: one for each item. The card for the selection is added by render(): at the top for Select, at the foot for the other tools.
import * as T from '../core'
import { $, h, flat, icon, tie } from './dom'
import { elsewhere } from './elsewhere'
import { keepFocus } from './focus'
import { S, store, A, select, goTo, kindOf, nameOf } from './app'
import type { Item, Options, SettingId, ToolId } from './app'
import type { Kid } from './dom'
import { thumb, sample, crop } from './thumbs'
import { card, button, choices, slider } from './card'
import { tracePanel } from './trace'

export const TOOLS: Record<ToolId, { name: string; key: string }> = {
  select: { name: 'Select', key: 'V' }, road: { name: 'Road', key: '1' }, water: { name: 'Water', key: '2' }, building: { name: 'Building', key: '3' }, woods: { name: 'Woods', key: '4' }, field: { name: 'Field', key: '5' },
  objects: { name: 'Objects', key: 'O' }, trace: { name: 'Trace', key: 'I' }, places: { name: 'Places', key: '' }, setting: { name: 'Setting', key: '' }, measure: { name: 'Measure', key: 'T' }, erase: { name: 'Erase', key: 'X' },
}
const title = (tool: ToolId) => h('h2', {}, icon(tool), TOOLS[tool].name)
const sec = (...kids: Kid[]) => h('section', {}, ...kids)
const how = (text: string) => h('p', { class: 'how', text })
const hint = (text: string) => h('p', { class: 'hint', text })
/** A choice in a panel changes what the next stroke or click makes. It drops what was selected, so that the choice is not read as a change to it. */
function pick(patch: Partial<Options>) { Object.assign(S.opts, patch); A.cancelStroke(); if (S.sel.length) select([]); else A.render() }

const PICKS: Record<SettingId, string[]> = {
  town: ['well', 'signpost', 'bench', 'washing-line', 'woodpile', 'haystack', 'handcart', 'barrels'],
  village: ['stall', 'long-stall', 'wagon', 'crates', 'sacks', 'market-cross', 'trough', 'coop'],
  city: ['lamp', 'fountain', 'statue', 'notice-board', 'stocks', 'tent', 'stage', 'sentry-box'],
}
const SETTINGS: Record<SettingId, { name: string; note: string; picture: T.BuildingKind; roof: Options['roof'] }> = { town: { name: 'Common town', note: 'Homes, yards and a few trades.', picture: 'cottage', roof: '' }, village: { name: 'Merchant village', note: 'Stalls, wagons and storehouses.', picture: 'shop', roof: '' }, city: { name: 'City', note: 'Lamps, statues and slate roofs.', picture: 'hall', roof: 'slate' } }

/** The inn that "Show me the inn" goes to: the first one that has a name, or else the first one. Undefined when the town has none. */
const anInn = () => { const l = store.doc.buildings.filter((b) => b.kind === 'inn'); return l.find((b) => nameOf(b.id)) ?? l[0] }

const cards = <K extends string>(entries: [kind: K, name: string, picture: Kid, tip?: string][], current: string | null, onPick: (kind: K) => void) => h('div', { class: 'cards' }, entries.map(([id, name, pic, extra]) => h('button', { type: 'button', class: 'card' + (id === current ? ' on' : ''), 'aria-pressed': id === current ? 'true' : 'false', 'data-kind': id, onclick: () => onPick(id), title: extra }, pic, h('span', { text: name }))))
const wideCards = <K extends string>(entries: [kind: K, name: string, feet: string, picture: Kid, note: string][], current: string, onPick: (kind: K) => void) => h('div', { class: 'wide' }, entries.map(([id, name, feet, pic, note]) => h('button', { type: 'button', class: 'wcard' + (id === current ? ' on' : ''), 'aria-pressed': id === current ? 'true' : 'false', 'data-kind': id, onclick: () => onPick(id) }, pic, h('b', {}, name, h('small', { text: feet })), h('span', { text: note }))))
const widthRow = (kind: T.RoadKind) => slider('Width', { min: T.ROADS[kind].min, max: T.ROADS[kind].max, value: S.opts.roadWidth[kind] ?? T.ROADS[kind].width, unit: ' ft', name: 'width', commit: (v) => { S.opts.roadWidth[kind] = v; A.render() } })

/** Curved or straight, for the next line of this tool. The key stands beside it, because a switch that is used in the middle of a road is worth a key. */
const lineRow = (tool: 'road' | 'water') => h('div', { class: 'lines' }, choices('two', [['curved', 'Curved', icon('curved')], ['straight', 'Straight', icon('straight')]], S.opts.straight[tool] ? 'straight' : 'curved', (v) => A.setStraight(v === 'straight'), 'Curved or straight'), h('kbd', { text: 'C', title: 'Press C to switch between curved and straight' }))
const HOW_STRAIGHT = 'Drag for one straight stretch. For corners, click point by point and press Enter.'

const ROAD_WORDS = { path: 'Trodden earth, wide enough for one person on foot.', lane: 'Packed earth with wheel ruts, wide enough for one cart.', street: 'Cobbles between two stone kerbs, for the middle of a town.', highway: 'A broad gravel road where two wagons can pass each other.' }
const WATER_WORDS = { brook: 'A thin run of water that a child could jump.', stream: 'Knee deep, with room for a plank bridge.', river: 'A river that needs a bridge or a ford.', wide: 'A great river that boats work on.' }

const panel: Record<ToolId, () => Kid[]> = {
  select: () => { const inn = anInn(); return [sec(title('select'), how('Click a thing to select it. Drag it to move it. Drag open ground to draw a box round several things.'), hint('Look around with the right mouse button, or hold Space and drag. The wheel zooms.')),
    S.sel.length || !inn ? null : sec(h('h3', { text: 'Try this' }), how('Every building opens a battle map. Start with the inn.'), h('div', { class: 'acts' }, button('Show me the inn', () => goTo(inn.id), { id: 'showInn' })))] },

  road: () => {
    const o = S.opts
    return [sec(title('road'), how(o.straight.road ? HOW_STRAIGHT : 'Drag to draw a road. You can also click point by point and press Enter.'), lineRow('road')),
      sec(wideCards(T.ROAD_ORDER.map((k): [T.RoadKind, string, string, Kid, string] => [k, T.ROADS[k].name, `${T.ROADS[k].width} ft wide`, sample('roads', k), ROAD_WORDS[k]]), o.road, (k) => pick({ road: k }))),
      sec(widthRow(o.road), hint('An end that comes close to another road joins it. A ring marks the join while you draw.'))]
  },
  water: () => {
    const o = S.opts
    return [sec(title('water'), how(o.waterOp === 'erase' ? 'Drag across water to turn it back into land.' : o.straight.water ? HOW_STRAIGHT : 'Drag to draw water. You can also click point by point and press Enter.'), h('div', { style: 'margin-top:8px' }, choices('two', [['add', 'Add water'], ['erase', 'Take water away']], o.waterOp, (v) => pick({ waterOp: v }), 'Add or take away')), lineRow('water')),
      sec(wideCards(T.WATER_ORDER.map((k): [T.WaterKind, string, string, Kid, string] => [k, T.WATERS[k].name, `${T.WATERS[k].width} ft wide`, sample('waters', k), WATER_WORDS[k]]), o.water, (k) => pick({ water: k }))),
      sec(slider('Width', { min: 4, max: 160, value: o.waterWidth ?? T.WATERS[o.water].width, unit: ' ft', name: 'width', commit: (v) => { o.waterWidth = v; A.render() } }), hint('Strokes that touch become one body of water. A stroke that closes on itself makes a lake.'))]
  },
  building: () => {
    const o = S.opts
    return [sec(title('building'), how('Click to place it. Its door turns to the nearest road.'), hint('Hold Alt to place it just as it is. Click a building that is there to change it.')),
      sec(cards(T.BUILDING_ORDER.map((k): [T.BuildingKind, string, Kid] => [k, T.BUILDINGS[k].name, thumb('buildings', k)]), o.building, (k) => pick({ building: k }))),
      sec(h('h3', { text: 'Roof' }), choices('three', [['', 'As usual'], ...Object.entries(T.ROOFS).map(([k, v]): [Options['roof'], string] => [k as Options['roof'], v.name])], o.roof, (v) => pick({ roof: v }), 'Roof'))]
  },
  woods: () => {
    const o = S.opts, words: Record<T.Shape['type'], string> = { brush: 'Drag to paint trees.', rect: 'Drag from one corner to the other.', poly: 'Click each corner. Click the first corner again, or press Enter, to finish.', circle: 'Drag from the middle outwards.', free: 'Drag round the area.' }
    return [sec(title('woods'), how(words[o.woodShape]), h('div', { style: 'margin-top:8px' }, choices('two', [['add', 'Plant trees'], ['erase', 'Clear trees']], o.woodOp, (v) => pick({ woodOp: v }), 'Plant or clear'))),
      sec(h('h3', { text: 'Trees' }), cards(T.WOOD_ORDER.map((k): [T.WoodMix, string, Kid] => [k, T.WOODS[k].name, thumb('woods', k)]), o.woods, (k) => pick({ woods: k }))),
      sec(h('h3', { text: 'How to draw' }), choices('five', [['brush', 'Brush', icon('brushstroke')], ['rect', 'Box', icon('rect')], ['poly', 'Corners', icon('poly')], ['circle', 'Circle', icon('circle')], ['free', 'Free', icon('free')]], o.woodShape, (v) => pick({ woodShape: v }), 'Shape'),
        o.woodShape === 'brush' ? slider('Brush', { min: 12, max: 160, value: o.brush, unit: ' ft', commit: (v) => { o.brush = v; A.render() } }) : '', hint('Trees keep off roads, roofs and water on their own.'))]
  },
  field: () => {
    const o = S.opts, words: Record<T.AreaShape['type'], string> = { rect: 'Drag from one corner to the other. Hold Shift for a square.', poly: 'Click each corner. Click the first corner again, or press Enter, to finish.', circle: 'Drag from the middle outwards.', free: 'Drag round the area.' }
    return [sec(title('field'), how(words[o.fieldShape]), hint('Click a field that is there to select it and see its corners.')),
      sec(h('h3', { text: '1. Shape' }), choices('', [['rect', 'Rectangle', icon('rect')], ['poly', 'Corners', icon('poly')], ['circle', 'Circle', icon('circle')], ['free', 'Freehand', icon('free')]], o.fieldShape, (v) => pick({ fieldShape: v }), 'Shape')),
      sec(h('h3', { text: '2. What grows there' }), cards(T.CROP_ORDER.map((k): [T.Crop, string, Kid] => [k, T.CROPS[k].name, thumb('fields', k)]), o.crop, (k) => pick({ crop: k }))),
      sec(h('h3', { text: '3. Round the edge' }), choices('two', Object.entries(T.FIELD_EDGES).map(([k, v]): [T.FieldEdge, string] => [k as T.FieldEdge, v.name]), o.edge, (v) => pick({ edge: v }), 'Edge'))]
  },
  objects: () => {
    const results = h('div', { id: 'objResults' })
    const search: HTMLInputElement = h('input', { type: 'search', id: 'objSearch', value: S.search, placeholder: `Search ${Object.keys(T.OBJECTS).length} objects`, 'aria-label': 'Search objects', autocomplete: 'off', oninput: () => { S.search = search.value; takeFound(); fillObjects(results) }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && S.opts.object) { e.preventDefault(); $('map').focus({ preventScroll: true }) } } })
    fillObjects(results)
    return [sec(title('objects'), how('Search or pick one, then click the map. R turns what you just placed.'), h('div', { style: 'margin-top:8px' }, search)), results]
  },
  trace: () => tracePanel(),
  places: () => {
    const results = h('div', { id: 'placeResults' })
    const search: HTMLInputElement = h('input', { type: 'search', id: 'placeSearch', value: S.placeSearch, placeholder: 'Search the names', 'aria-label': 'Search the names', autocomplete: 'off', oninput: () => { S.placeSearch = search.value; fillPlaces(results) } })
    fillPlaces(results)
    return [sec(title('places'), how('Click a name to find it on the map.'), h('div', { style: 'margin-top:8px' }, search),
      h('div', { class: 'acts' }, button(S.naming ? 'Now click the map' : 'Add a name to the map', () => { S.naming = !S.naming; A.render() }, { id: 'addName', class: S.naming ? 'on' : '' })),
      hint('A name that stands on its own can be dragged to a new spot.')), results]
  },
  setting: () => {
    const doc = store.doc, sizes: T.Point[] = [[1000, 700], [1400, 875], [2000, 1400], [3000, 2000]]
    if (!sizes.some((s) => s[0] === doc.size[0] && s[1] === doc.size[1])) sizes.unshift(doc.size)
    return [sec(title('setting'), how('What sort of place this is, and how big its map is.')),
      sec(h('h3', { text: 'Setting' }), h('div', { class: 'wide' }, (Object.keys(SETTINGS) as SettingId[]).map((k) => [k, SETTINGS[k]] as const).map(([k, s]) => h('button', { type: 'button', class: 'wcard setcard' + (k === S.setting ? ' on' : ''), 'data-kind': k, 'aria-pressed': k === S.setting ? 'true' : 'false', onclick: () => { S.setting = k; S.opts.roof = s.roof; A.render() } },
        thumb('buildings', s.picture, 120), h('b', { text: s.name }), h('span', { text: s.note })))), hint('The setting changes the picks under Objects. City also gives new buildings slate\u00a0roofs. It is not saved with the town.')),
      sec(h('div', { class: 'row', style: 'margin-top:0' }, h('span', { class: 'lab', text: 'Town name' }), h('input', { type: 'text', id: 'townName', value: doc.name, maxlength: 40, 'aria-label': 'Town name', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) store.edit('Rename the town', (ed) => ed.set('name', v)) } })),
        h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Map size' }), h('select', { 'aria-label': 'Map size', id: 'mapSize', onchange: (e: Event) => { const [w, ht] = (e.target as HTMLSelectElement).value.split('x').map(Number); store.edit('Change the size of the map', (ed) => ed.set('size', [w, ht])); A.town.fit() } }, sizes.map((s) => h('option', { value: s.join('x'), text: `${s[0]} by ${s[1]} ft`, selected: s[0] === doc.size[0] && s[1] === doc.size[1] })))),
        hint('Things that stand outside a smaller map are kept. They are only out of sight.'))]
  },
  measure: () => [sec(title('measure'), how('Drag to measure a distance. Hold Shift to measure a radius.'), S.measure ? h('p', { class: 'how', style: 'margin-top:8px', id: 'measureOut' }, h('strong', { text: A.measureText() })) : '', hint('One square on a battle map is 5 feet. Escape clears the line.'))],
  erase: () => [sec(title('erase'), how('Click a thing to remove it. Drag a box to remove everything inside it.'), hint('Locked things are left alone. Undo brings anything back. To turn part of a river back into land, use Water.'))],
}

// two names that would break into two lines of one word each on a card; the full name is in the tooltip and on the selection card
const SHORT: Record<string, string> = { dummies: 'Dummies', 'chopping-block': 'Wood block' }
function objectCards(ids: string[], counts?: Map<string, number>) { return cards(ids.map((id): [string, string, Kid, string] => [id, SHORT[id] ?? T.OBJECTS[id].name, thumb('objects', id), counts ? `${counts.get(id)} on the map` : T.OBJECTS[id].name]), S.tool === 'objects' ? S.opts.object : null, (id) => pick({ object: id })) }
/** What a search finds is what the hand holds: the thing whose name is closest to the words, or nothing when nothing was found. It never leaves the object of
 *  before in the hand, because the list no longer shows it. (The search box must not be made again here, or the typing would stop.) */
function takeFound() {
  const q = S.search.trim().toLowerCase(), near = (o: T.CatalogObject) => { const n = o.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : n.split(' ').some((w) => w.startsWith(q)) ? 2 : n.includes(q) ? 3 : 4 }
  if (S.opts.object) S.lastObject = S.opts.object
  S.opts.object = q ? T.findObjects(q).flatMap((g) => g.items).reduce<T.CatalogObject | null>((a, b) => a && near(a) <= near(b) ? a : b, null)?.id ?? null : S.opts.object ?? S.lastObject ?? null
  if (S.sel.length) { S.sel = []; S.fresh = null; $('panelFoot').replaceChildren(); A.redraw() }
  A.refreshGhost()
}
function fillObjects(el: HTMLElement) {
  const kids: Kid[] = [], refocus = keepFocus([el])
  if (S.search.trim()) {
    const groups = T.findObjects(S.search), other = elsewhere(S.search)
    if (other.length) kids.push(sec(h('h3', { text: 'Under another tool' }), h('div', { class: 'cards' }, other.map((q) => h('button', { type: 'button', class: 'card', 'data-other': q.id, onclick: q.go }, thumb(q.list, q.kind), h('span', { text: q.name }), h('small', { text: q.tool })))),
      other.map((q) => q.says).filter((t, i, l) => l.indexOf(t) === i).map((t) => h('p', { class: 'hint', text: t }))))
    if (!groups.length) kids.push(sec(how(other.length ? 'No object goes by that name.' : `Nothing is called "${S.search.trim()}". Try a simpler word, such as boat or\u00a0well.`)))
    for (const g of groups) kids.push(sec(h('h3', { text: g.name }), objectCards(g.items.map((o) => o.id))))
  } else {
    const counts = new Map<string, number>(); for (const o of store.doc.objects) counts.set(o.kind, (counts.get(o.kind) ?? 0) + 1)
    const here = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
    if (here.length) kids.push(sec(h('h3', { text: 'Already on this map' }), objectCards(S.allOnMap ? here : here.slice(0, 6), counts),
      here.length > 6 ? h('button', { type: 'button', class: 'more', id: 'allOnMap', onclick: () => { S.allOnMap = !S.allOnMap; fillObjects(el) } }, S.allOnMap ? 'Show fewer' : `Show all ${here.length} kinds`) : ''))
    kids.push(sec(h('h3', { text: `Picks for this ${S.setting === 'city' ? 'city' : S.setting === 'village' ? 'village' : 'town'}` }), objectCards(PICKS[S.setting])))
    kids.push(sec(h('h3', { text: 'All objects' }), T.OBJECT_GROUPS.map((g) => {
      const open = S.open.has(g.id)
      return [h('button', { type: 'button', class: 'fold' + (open ? ' open' : ''), 'aria-expanded': open ? 'true' : 'false', 'data-group': g.id, onclick: () => { if (open) S.open.delete(g.id); else S.open.add(g.id); fillObjects(el) } }, g.name, h('small', { text: g.items.length })), open ? objectCards(g.items.map((o) => o.id)) : null]
    })))
  }
  el.replaceChildren(...flat(kids))
  refocus()
}
function fillPlaces(el: HTMLElement) {
  const doc = store.doc, q = S.placeSearch.trim().toLowerCase(), where = new Map<string, Item>()
  for (const l of T.LISTS) for (const o of doc[l]) where.set(o.id, { list: l, id: o.id, item: o } as Item)
  const groups: [string, [T.TownName, Item | undefined][]][] = [['Places', []], ['Streets and roads', []], ['Water', []], ['Fields, woods and walls', []], ['Names on their own', []]]
  for (const n of doc.names) {
    if (q && !n.text.toLowerCase().includes(q)) continue
    const k = n.of ? where.get(n.of) : undefined, list = k?.list
    groups[!n.of ? 4 : list === 'roads' ? 1 : list === 'waters' ? 2 : list === 'buildings' || list === 'objects' || (k?.list === 'fields' && k.item.crop === 'square') ? 0 : 3][1].push([n, k])
  }
  const kids: Kid[] = groups.filter((g) => g[1].length).map(([name, list]) => sec(h('h3', { text: name }), h('div', { class: 'plist' }, list.sort((a, b) => a[0].text.localeCompare(b[0].text)).map(([n, k]) => {
    const target = n.of ?? n.id, on = S.sel.some((s) => s.id === target)
    return h('button', { type: 'button', class: on ? 'on' : '', 'data-id': target, onclick: () => goTo(target) }, h('span', { text: tie(n.text) }), h('small', { text: k ? kindOf(k) : '' }))
  }))))
  if (!kids.length) kids.push(sec(how(q ? `No name has "${S.placeSearch.trim()}" in it.` : 'There are no names on this map yet.')))
  el.replaceChildren(...flat(kids))
}

let lastTool: ToolId | null = null
export function render(): void {
  const main = $('panelMain'), foot = $('panelFoot'), same = S.tool === lastTool, top = same ? main.scrollTop : 0, footTop = foot.scrollTop
  // the keyboard stays on the same button, or goes to the map when that button is gone
  const refocus = keepFocus([main, foot], () => $('map'))
  const selection = card(), body = panel[S.tool]()
  if (S.tool === 'select' && selection) body.splice(1, 0, selection)
  main.replaceChildren(...flat(body))
  foot.replaceChildren(...(S.tool !== 'select' && selection ? [selection] : []))
  main.scrollTop = top; foot.scrollTop = same ? footTop : 0; lastTool = S.tool
  refocus()
}
