// The town document: its shape, a new empty one, and reading and writing it as a JSON file.
// A document is never changed in place. store.js makes a new one for every step and shares what did not change.
import { ROADS, CROPS, FIELD_EDGES, BUILDINGS, WALLS, LISTS, LIST_WORD, STYLES } from './kinds'
import { OBJECTS } from './catalog'
import type { ListName, Point, TownDocument, TownEntry } from './types'

/** A part of a file that has not been checked yet. */
type Unchecked = Record<string, unknown>

export const FORMAT = 'five-foot-step-town', VERSION = 1
/** A counter of ids above this is damaged: no hand draws so many things. */
const MOST_IDS = 999_999
export const MIN_SIZE = 200, MAX_SIZE = 6000

/** An empty town. It opens in the Painted style. */
export function newTown({ name = 'New town', size = [1400, 1000] }: { name?: string; size?: Point } = {}): TownDocument {
  return { format: FORMAT, version: VERSION, name, style: 'painted', size: [...size], ...Object.fromEntries(LISTS.map((l) => [l, []])) } as TownDocument
}

/** The file's text. The lists are always in the same order and every entry sits on its own line, so two versions can be compared. */
export function saveTown(doc: TownDocument): string {
  const head = { format: FORMAT, version: VERSION, name: doc.name, style: doc.style, size: doc.size, ...(doc.setting === undefined ? {} : { setting: doc.setting }), ...(doc.nextId === undefined ? {} : { nextId: doc.nextId }) }
  const parts = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  for (const l of LISTS) parts.push(`  ${JSON.stringify(l)}: [${doc[l].length ? '\n' + (doc[l] as TownEntry[]).map((o) => '    ' + JSON.stringify(o)).join(',\n') + '\n  ' : ''}]`)
  return '{\n' + parts.join(',\n') + '\n}\n'
}

/** What is wrong with a file, in words the owner can read. */
export class TownFileError extends Error { constructor(message: string) { super(message); this.name = 'TownFileError' } }
const fail: (m: string) => never = (m) => { throw new TownFileError(m) }
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6
const point = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1])
const line = (l: unknown, min: number): l is Point[] => Array.isArray(l) && l.length >= min && l.length <= 5000 && l.every(point)
const has = (table: object, key: unknown): boolean => typeof key === 'string' && Object.hasOwn(table, key)
const within = (v: unknown, lo: number, hi: number): boolean => num(v) && v >= lo && v <= hi

// What the town's own name and size must be. store.set() asks the same, so the store takes no setting that a file would be refused for.
export const nameFits = (v: unknown): v is string => typeof v === 'string'
export const sizeFits = (v: unknown): v is Point => Array.isArray(v) && v.length === 2 && within(v[0], MIN_SIZE, MAX_SIZE) && within(v[1], MIN_SIZE, MAX_SIZE)

export const settingFits = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 40

export function shapeProblem(s: Unchecked | null | undefined): string | null {
  if (!s || typeof s !== 'object') return 'has no shape'
  if (s.type === 'rect') return num(s.x) && num(s.y) && within(s.length, 1, 1e4) && within(s.depth, 1, 1e4) && num(s.angle) ? null : 'has a damaged rectangle'
  if (s.type === 'circle') return num(s.x) && num(s.y) && within(s.radius, 1, 1e4) ? null : 'has a damaged circle'
  if (s.type === 'poly' || s.type === 'free') return line(s.points, 3) ? null : 'needs at least three good corners'
  if (s.type === 'brush') return line(s.line, 1) && within(s.width, 1, 1000) ? null : 'has a damaged brush stroke'
  return 'has a shape this version does not know'
}
/** No thing stands farther than this from the map's corner, ten times the largest map. A line that ran to 900,000 feet stopped the page from answering. */
const FAR_OUT = 10 * MAX_SIZE
const tooFar = (o: Unchecked) => { const s = (o.shape ?? o) as Unchecked, list = (o.line ?? s.points ?? s.line ?? [[s.x, s.y]]) as Point[]; return list.some((p) => Math.abs(p[0]) > FAR_OUT || Math.abs(p[1]) > FAR_OUT) }

const CHECK: Record<ListName, (o: Unchecked) => string | null> = {
  roads: (o) => !has(ROADS, o.kind) ? 'is a kind this version does not know' : !line(o.line, 2) ? 'has a damaged line' : o.width !== undefined && !within(o.width, 1, 200) ? 'has a width that is not usable' : o.crossing !== undefined && !['bridge', 'ford'].includes(o.crossing as string) ? 'has a crossing this version does not know' : null,
  waters: (o) => !['add', 'erase'].includes(o.op as string) ? 'does not say whether it adds or erases water' : !line(o.line, 1) ? 'has a damaged line' : !within(o.width, 1, 1000) ? 'has a width that is not usable' : null,
  buildings: (o) => !has(BUILDINGS, o.kind) ? 'is a kind this version does not know' : !(num(o.x) && num(o.y) && num(o.angle)) ? 'has no usable place' : !(within(o.length, 1, 1000) && within(o.depth, 1, 1000)) ? 'has a size that is not usable' : !within(o.storeys, 1, 6) ? 'has a number of floors that is not usable' : !['tile', 'slate', 'shingle', 'thatch', 'none'].includes(o.roof as string) ? 'has a roof this version does not know' : !['n', 'e', 's', 'w'].includes(o.door as string) ? 'has no usable door' : null,
  woods: (o) => shapeProblem(o.shape as Unchecked) || (!['add', 'erase'].includes(o.op as string) ? 'does not say whether it plants or clears' : !within(o.conifer, 0, 1) ? 'has a mix of trees that is not usable' : null),
  fields: (o) => !has(CROPS, o.crop) ? 'has a crop this version does not know' : shapeProblem(o.shape as Unchecked) || ((o.shape as Unchecked).type === 'brush' ? 'has a shape that only a wood can have' : !has(FIELD_EDGES, o.edge) ? 'has an edge this version does not know' : !num(o.rows) ? 'has rows that point nowhere' : null),
  walls: (o) => !has(WALLS, o.kind) ? 'is a kind this version does not know' : !line(o.line, 2) ? 'has a damaged line' : null,
  objects: (o) => !has(OBJECTS, o.kind) ? 'is a kind this version does not know' : !(num(o.x) && num(o.y) && num(o.angle)) ? 'has no usable place' : !within(o.scale, .2, 5) ? 'has a size that is not usable' : o.colour !== undefined && !(Number.isInteger(o.colour) && within(o.colour, 0, 99)) ? 'has a colour that is not usable' : null,
  names: (o) => typeof o.text !== 'string' || o.text.length > 200 ? 'has no usable text' : o.of !== undefined ? (typeof o.of !== 'string' ? 'belongs to nothing' : null) : !(num(o.x) && num(o.y)) ? 'has no usable place' : null,
  traces: (o) => typeof o.src !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,/.test(o.src) ? 'has no picture in it' : !(num(o.x) && num(o.y) && num(o.angle) && within(o.length, 1, 1e5) && within(o.depth, 1, 1e5)) ? 'has no usable place' : !within(o.opacity, 0, 1) ? 'has a strength that is not usable' : null,
}

/** A switch that is neither on nor off, such as the text "no", is off, and a trace picture's name that is no text is no name. Nobody loses a town over one. */
function tidied(list: ListName, o: Unchecked): Unchecked {
  const odd = ['locked', 'closed', 'hidden', 'straight'].filter((k) => Object.hasOwn(o, k) && typeof o[k] !== 'boolean')
  if (list === 'traces' && Object.hasOwn(o, 'name') && typeof o.name !== 'string') odd.push('name')
  return odd.length ? Object.fromEntries(Object.entries(o).filter(([k]) => !odd.includes(k))) : o
}

/** Reads a town from the text of a file. Throws a TownFileError with a plain message when the file cannot be used; nothing is half read. */
export function loadTown(text: string): TownDocument {
  let d: Unchecked
  try { d = JSON.parse(text) } catch { fail('This file is damaged or is not a town file. Its text could not be read. Nothing was changed.') }
  if (d && typeof d === 'object' && d.format === undefined && Array.isArray(d.levels)) fail('This is a battle map and not a town. Open it in the battle map editor. Nothing was changed.')
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.format !== FORMAT) fail('This is not a town file from Five Foot Step. Nothing was changed.')
  if (!Number.isInteger(d.version) || (d.version as number) < 1) fail('This town file does not say which version it is, so it cannot be read safely. Nothing was changed.')
  if ((d.version as number) > VERSION) fail('This town was saved by a newer version of Five Foot Step. Update the app and open it again. Nothing was changed.')
  if (!nameFits(d.name)) fail('This town file has no name in it, so part of it is missing. Nothing was changed.')
  if (!sizeFits(d.size)) fail('This town file does not give a usable size for the map. Nothing was changed.')
  const out = { format: FORMAT, version: VERSION, name: d.name, style: STYLES.some((s) => s.id === d.style) ? d.style : 'painted', size: [...d.size], ...(settingFits(d.setting) ? { setting: d.setting } : {}), ...(Number.isInteger(d.nextId) && within(d.nextId, 1, MOST_IDS) ? { nextId: d.nextId } : {}) } as TownDocument
  const seen = new Set<string>()
  for (const l of LISTS) {
    if (!Array.isArray(d[l])) fail(`This town file is missing its list of ${l === 'traces' ? 'trace pictures' : l}, so part of it is lost. Nothing was changed.`)
    ;(d[l] as Unchecked[]).forEach((o, i) => {
      const what = `${LIST_WORD[l]} number ${i + 1}${o && typeof o.name === 'string' && o.name ? ` (${o.name.slice(0, 40)})` : ''}`
      if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.id !== 'string' || !o.id) fail(`This town file is damaged: ${what} cannot be read. Nothing was changed.`)
      if (seen.has(o.id as string)) fail(`This town file is damaged: ${what} is in it twice. Nothing was changed.`)
      seen.add(o.id as string)
      const bad = entryProblem(l, o as object as TownEntry); if (bad) fail(`This town file is damaged: ${what} ${bad}. Nothing was changed.`)
    })
    ;(out as object as Unchecked)[l] = (d[l] as Unchecked[]).map((o) => tidied(l, o))
  }
  for (const n of out.names) if (n.of !== undefined && !seen.has(n.of!)) fail(`This town file is damaged: the name "${n.text.slice(0, 40)}" belongs to something that is not in the file. Nothing was changed.`)
  return out
}
/** The first thing wrong with one entry of a list, or null. The store uses it so that a bad entry can never get in. */
export const entryProblem = (list: ListName, o: TownEntry) => CHECK[list](o as object as Unchecked) ?? (list !== 'traces' && tooFar(o as object as Unchecked) ? 'lies much too far outside the map' : null)
