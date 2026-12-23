// The Objects search also knows what the other tools make. A game master who types "barn" or "hedge" is told where it is, with its picture.
import * as T from '../core'
import { S, A } from './app'
import type { Options, ToolId } from './app'

type Drawable = Exclude<T.ListName, 'names' | 'traces'>
/** A thing that another tool makes: where its picture comes from, the words that find it, and what a click does. */
export interface Other { id: string; list: Drawable; kind: string; name: string; tool: string; words: string[]; says: string; go: () => void }

const go = (tool: ToolId, opts: Partial<Options>) => () => { Object.assign(S.opts, opts); A.cancelStroke(); A.setTool(tool) }
const under = (name: string, tool: string) => `${name} is under ${tool}.`
const row = (tool: ToolId, toolName: string, list: Drawable, kind: string, name: string, words: string, opts: Partial<Options>, says?: string): Other => ({ id: list + ':' + kind, list, kind, name, tool: toolName, words: (name + ' ' + words).toLowerCase().split(' ').filter(Boolean), says: says ?? under(name, toolName), go: go(tool, opts) })

const BUILDING_WORDS: Partial<Record<T.BuildingKind, string>> = { cottage: 'home hut building', house: 'home building', shop: 'store building', inn: 'hostel building', tavern: 'pub alehouse building', hall: 'building', temple: 'church chapel building', smithy: 'blacksmith forge building', mill: 'building', barn: 'stable building', granary: 'storehouse building', shed: 'building', tower: 'building', ruin: 'ruins building' }
const CROP_WORDS: Partial<Record<T.Crop, string>> = { pasture: 'field grass', meadow: 'field grass', orchard: 'field fruit', square: 'plaza market quay', yard: 'field courtyard', veg: 'field garden', herbs: 'field garden', fallow: 'field plough' }
let rows: Other[] | null = null
const all = () => rows ??= [
  ...T.BUILDING_ORDER.map((k) => row('building', 'Building', 'buildings', k, T.BUILDINGS[k].name, BUILDING_WORDS[k] ?? '', { building: k })),
  ...T.CROP_ORDER.map((k) => row('field', 'Field', 'fields', k, T.CROPS[k].name, CROP_WORDS[k] ?? 'field farm crop', { crop: k })),
  row('field', 'Field', 'walls', 'hedge', 'Hedge', 'hedgerow', { edge: 'hedge' }, 'A hedge goes round a field. Pick it under Field.'),
  row('field', 'Field', 'walls', 'fence', 'Fence', 'fencing', { edge: 'fence' }, 'A fence goes round a field. Pick it under Field.'),
  row('field', 'Field', 'walls', 'stone', 'Stone wall', 'wall', { edge: 'wall' }, 'A stone wall goes round a field. Pick it under Field.'),
  ...T.ROAD_ORDER.map((k) => row('road', 'Road', 'roads', k, T.ROADS[k].name, 'road track', { road: k })),
  row('road', 'Road', 'roads', 'lane', 'Bridge', '', { road: 'lane' }, 'A road makes its own bridge where it crosses water.'),
  ...T.WATER_ORDER.map((k) => row('water', 'Water', 'waters', k, T.WATERS[k].name, 'water', { water: k, waterOp: 'add', waterWidth: undefined })),
  row('water', 'Water', 'waters', 'stream', 'Lake or pond', 'water', { water: 'stream', waterOp: 'add', waterWidth: undefined }, 'A water stroke that closes on itself makes a lake.'),
  row('woods', 'Woods', 'woods', 'mixed', 'Woods', 'wood forest trees', { woods: 'mixed', woodOp: 'add' }),
]
/** What the other tools have for these words: each word typed must start a word of the thing. Short words find nothing, or half the town would answer. */
export function elsewhere(text: string): Other[] {
  const asked = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (asked.join('').length < 3) return []
  const found = all().filter((q) => asked.every((a) => q.words.some((w) => w.startsWith(a))))
  // a thing whose own name was typed comes first
  const named = (q: Other) => asked.every((a) => q.name.toLowerCase().split(' ').some((w) => w.startsWith(a))) ? 0 : 1
  return inOne(found.sort((a, b) => named(a) - named(b)), named).slice(0, 6)
}
/** A word such as "field" or "road" fits every kind that one tool makes. Three or more kinds that were not named become one card for the tool, so that one
 *  sentence is not said six times and no kind looks left out. A thing that was named keeps its own card. */
const MANY: Record<string, [string, string]> = { Building: ['Buildings', 'Buildings are under Building.'], Field: ['Fields', 'Fields are under Field.'], Road: ['Roads', 'Roads are under Road.'], Water: ['All\u00a0water', 'Brooks, streams and rivers are under Water.'] }
function inOne(found: Other[], named: (q: Other) => number): Other[] {
  const loose = (tool: string) => found.filter((q) => q.tool === tool && named(q))
  return found.flatMap((q) => {
    const same = named(q) && MANY[q.tool] ? loose(q.tool) : []
    if (same.length < 3) return [q]
    if (same[0] !== q) return []
    const [name, says] = MANY[q.tool]
    return [{ ...q, id: q.tool.toLowerCase() + ':all', name, says, go: go(q.tool.toLowerCase() as ToolId, {}) }]
  })
}
