// The panel beside the rail: one for each item. The card for the selection is added by render(): under the heading for Select, and in a strip above the panel for
// the other tools, where it stays in sight while the panel scrolls.
import * as T from '../core'
import { $, h, flat, icon } from './dom'
import { keepFocus } from './focus'
import { S, store, A, goTo, nameOf, roofNow, settingNow } from './app'
import type { Options, SettingId, ToolId } from './app'
import type { Kid } from './dom'
import { thumb, sample } from './thumbs'
import { buildingPicture, roofPicture, settingPicture } from './scenes'
import { card, button, choices, slider } from './card'
import { cards, fillObjects, fillPlaces, foldAll, how, kindFilter, objectShelves, pick, placeShelves, sec, takeFound } from './shelves'
import type { CardRow } from './shelves'
import { tracePanel } from './trace'

export const TOOLS: Record<ToolId, { name: string; key: string }> = {
  select: { name: 'Select', key: 'V' }, road: { name: 'Road', key: '1' }, water: { name: 'Water', key: '2' }, building: { name: 'Building', key: '3' }, woods: { name: 'Woods', key: '4' }, field: { name: 'Field', key: '5' },
  objects: { name: 'Objects', key: 'O' }, trace: { name: 'Trace', key: 'I' }, places: { name: 'Places', key: '' }, setting: { name: 'Setting', key: '' }, measure: { name: 'Measure', key: 'T' }, erase: { name: 'Erase', key: 'X' },
}
const title = (tool: ToolId) => h('h2', {}, icon(tool), TOOLS[tool].name)
const hint = (text: string) => h('p', { class: 'hint', text })

const SETTINGS: Record<SettingId, { name: string; note: string }> = { town: { name: 'Common town', note: 'Offers the well, the haystack and the washing\u00a0line.' }, village: { name: 'Merchant village', note: 'Offers stalls, wagons and sacks.' }, city: { name: 'City', note: 'Offers lamps, statues and a fountain. New buildings get slate\u00a0roofs.' } }

/** The inn that "Show me the inn" goes to: the first one that has a name, or else the first one. Undefined when the town has none. */
const anInn = () => { const l = store.doc.buildings.filter((b) => b.kind === 'inn'); return l.find((b) => nameOf(b.id)) ?? l[0] }

const wideCards = <K extends string>(entries: [kind: K, name: string, feet: string, picture: Kid, note: string][], current: string, onPick: (kind: K) => void) => h('div', { class: 'wide' }, entries.map(([id, name, feet, pic, note]) => h('button', { type: 'button', class: 'wcard' + (id === current ? ' on' : ''), 'aria-pressed': id === current ? 'true' : 'false', 'data-kind': id, onclick: () => onPick(id) }, pic, h('b', {}, name, h('small', { text: feet })), h('span', { text: note }))))
const widthRow = (kind: T.RoadKind) => slider('Width', { min: T.ROADS[kind].min, max: T.ROADS[kind].max, value: S.opts.roadWidth[kind] ?? T.ROADS[kind].width, unit: ' ft', name: 'width', commit: (v) => { S.opts.roadWidth[kind] = v; A.render() } })

/** Curved or straight, for the next line of this tool. The key stands beside it, because a switch that is used in the middle of a road is worth a key. */
const lineRow = (tool: 'road' | 'water') => h('div', { class: 'lines' }, choices('two', [['curved', 'Curved', icon('curved')], ['straight', 'Straight', icon('straight')]], S.opts.straight[tool] ? 'straight' : 'curved', (v) => A.setStraight(v === 'straight'), 'Curved or straight'), h('kbd', { text: 'C', title: 'Press C to switch between curved and straight' }))
const HOW_STRAIGHT = 'Drag for one straight stretch. For corners, click point by point and press Enter.'

/** What the picked roof does, in one line. In Ink and wash a roof is told by its pen lines alone, so there the line says which ones. */
const PEN: Record<T.Roof, string> = { tile: 'whole lines', slate: 'long dashes', shingle: 'short dashes', thatch: 'uneven dashes', none: '' }
const ROOF_WORDS = (roof: Options['roof'], setting: SettingId, style: T.StyleId) => (roof ? `New buildings get ${{ tile: 'red tiles', slate: 'slate', shingle: 'shingles', thatch: 'thatch' }[roof]}.` : setting === 'city' ? 'New buildings get slate, because the setting is City.' : 'Each kind of building gets its own roof.') + (style === 'ink' && roofNow() ? ` Ink and wash draws it with ${PEN[roofNow()!]}.` : ' A tower and a ruin have none.')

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
    const o = S.opts, roof = roofNow(), size = (k: T.BuildingKind) => `${T.BUILDINGS[k].length} × ${T.BUILDINGS[k].depth}\u00a0ft`
    const roofs: [Options['roof'], string][] = [['', 'As usual'], ...Object.entries(T.ROOFS).map(([k, v]): [Options['roof'], string] => [k as Options['roof'], v.name])]
    return [sec(title('building'), how('Click to place it. Its door turns to the nearest road.'), hint('Hold Alt to place it just as it is. Click a building that is there to change it.')),
      // the roof comes first, so that its effect on the pictures below it is on the screen in a low window too
      sec(h('h3', { text: 'Roof' }), h('div', { class: 'roofs' }, choices('five', roofs.map(([k, name]) => [k, name, roofPicture(k, settingNow() === 'city')]), o.roof, (v) => pick({ roof: v }), 'Roof')), hint(ROOF_WORDS(o.roof, settingNow(), store.doc.style))),
      sec(h('h3', { text: 'Building' }), cards(T.BUILDING_ORDER.map((k): CardRow<T.BuildingKind> => [k, T.BUILDINGS[k].name, buildingPicture(k, roof), `${T.BUILDINGS[k].name}, ${T.BUILDINGS[k].length} by ${T.BUILDINGS[k].depth} feet`, size(k)]), o.building, (k) => pick({ building: k })), hint((store.doc.style === 'ink' ? 'The round glass shows the lines of the roof larger than they are. ' : '') + 'The things beside a building only show what it is for. They are not placed with it.'))]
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
    const results = h('div', { id: 'objResults' }), folds = foldAll(objectShelves, () => fillObjects(results))
    const search: HTMLInputElement = h('input', { type: 'search', id: 'objSearch', value: S.search, placeholder: `Search ${Object.keys(T.OBJECTS).length} objects`, 'aria-label': 'Search objects', autocomplete: 'off', oninput: () => { S.search = search.value; folds.hidden = !!S.search.trim(); takeFound(); fillObjects(results) }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && S.opts.object) { e.preventDefault(); $('map').focus({ preventScroll: true }) } } })
    folds.hidden = !!S.search.trim(); fillObjects(results)
    return [sec(title('objects'), how('Search or pick one, then click the map. R turns what you just placed.'), h('div', { class: 'find' }, search, folds)), results]
  },
  trace: () => tracePanel(),
  places: () => {
    const results = h('div', { id: 'placeResults' }), again = () => { folds.hidden = !!S.placeSearch.trim() || !!S.placeKind; fillPlaces(results) }, folds = foldAll(placeShelves, again)
    const search: HTMLInputElement = h('input', { type: 'search', id: 'placeSearch', value: S.placeSearch, placeholder: 'Search the names', 'aria-label': 'Search the names', autocomplete: 'off', oninput: () => { S.placeSearch = search.value; again() } }), kinds = kindFilter(again)
    again()
    return [sec(title('places'), how('Click a name to find it on the map.'), h('div', { class: 'find' }, search, folds),
      h('div', { class: 'find' }, kinds, choices('two marks', [['list', 'List', icon('list')], ['pictures', 'Pictures', icon('prefab')]], S.placePictures ? 'pictures' : 'list', (v) => { S.placePictures = v === 'pictures'; A.render() }, 'List or pictures')),
      h('div', { class: 'acts' }, button(S.naming ? 'Now click the map' : 'Add a name to the map', () => { S.naming = !S.naming; A.render() }, { id: 'addName', class: S.naming ? 'on' : '' })),
      hint('A name that stands on its own can be dragged to a new spot.')), results]
  },
  setting: () => {
    const doc = store.doc, sizes: T.Point[] = [[1000, 700], [1400, 875], [2000, 1400], [3000, 2000]]
    if (!sizes.some((s) => s[0] === doc.size[0] && s[1] === doc.size[1])) sizes.unshift(doc.size)
    return [sec(title('setting'), how('It changes the picks under Objects, and a City gives new buildings slate roofs. Nothing that is on the map\u00a0changes.')),
      sec(h('h3', { text: 'Setting' }), h('div', { class: 'wide' }, (Object.keys(SETTINGS) as SettingId[]).map((k) => h('button', { type: 'button', class: 'wcard' + (k === settingNow() ? ' on' : ''), 'data-kind': k, 'aria-pressed': k === settingNow() ? 'true' : 'false', onclick: () => { if (k !== settingNow()) store.edit('Change the setting to ' + SETTINGS[k].name, (ed) => ed.set('setting', k)) } },
        settingPicture(k), h('b', { text: SETTINGS[k].name }), h('span', { text: SETTINGS[k].note })))), hint('The setting is saved with the town. You can use every object in every\u00a0setting.')),
      sec(h('div', { class: 'row', style: 'margin-top:0' }, h('span', { class: 'lab', text: 'Town name' }), h('input', { type: 'text', id: 'townName', value: doc.name, maxlength: 40, 'aria-label': 'Town name', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) store.edit('Rename the town', (ed) => ed.set('name', v)) } })),
        h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Map size' }), h('select', { 'aria-label': 'Map size', id: 'mapSize', onchange: (e: Event) => { const [w, ht] = (e.target as HTMLSelectElement).value.split('x').map(Number); store.edit('Change the size of the map', (ed) => ed.set('size', [w, ht])); A.town.fit() } }, sizes.map((s) => h('option', { value: s.join('x'), text: `${s[0]} by ${s[1]} ft`, selected: s[0] === doc.size[0] && s[1] === doc.size[1] })))),
        hint('Things that stand outside a smaller map are kept. They are only out of sight.'))]
  },
  measure: () => [sec(title('measure'), how('Drag to measure a distance. Hold Shift to measure a radius.'), S.measure ? h('p', { class: 'how', style: 'margin-top:8px', id: 'measureOut' }, h('strong', { text: A.measureText() })) : '', hint('One square on a battle map is 5 feet. Escape clears the line.'))],
  erase: () => [sec(title('erase'), how('Click a thing to remove it. Drag a box to remove everything inside it.'), hint('Locked things are left alone. Undo brings anything back. To turn part of a river back into land, use Water.'))],
}

let lastTool: ToolId | null = null
export function render(): void {
  const main = $('panelMain'), strip = $('panelCard'), same = S.tool === lastTool, top = same ? main.scrollTop : 0, stripTop = strip.scrollTop
  // the keyboard stays on the same button, or goes to the map when that button is gone
  const refocus = keepFocus([strip, main], () => $('map'))
  const selection = card(), body = panel[S.tool]()
  if (S.tool === 'select' && selection) body.splice(1, 0, selection)
  main.replaceChildren(...flat(body))
  strip.replaceChildren(...(S.tool !== 'select' && selection ? [selection] : []))
  main.scrollTop = top; strip.scrollTop = same ? stripTop : 0; lastTool = S.tool
  refocus()
}
