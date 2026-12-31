// The town being edited and its history. Every edit is one step, and undo and redo put back exactly what was there, the order of the lists included.
//
//   const store = createStore(doc)
//   store.edit('Move the inn', (e) => e.put('buildings', { ...inn, x: 40 }))   one step, however many changes it makes
//   store.undo(); store.redo()
//
// A document is never changed in place: store.doc is a new object after every step, and lists and entries that did not change are the same objects
// as before. The drawing code relies on this to know what it can keep.
import { LISTS } from './kinds'
import { entryProblem, nameFits, newTown, settingFits, sizeFits } from './document'
import type { ListName, TownDocument, TownEntry, TownLists, TownName, TownSettings } from './types'

/** One change of a step. before null = added at index `at`; after null = removed from it. With `key` it is the town's name, style or size, or its counter of ids. */
export type Change =
  | { list: ListName; at: number; before: TownEntry | null; after: TownEntry | null; key?: undefined }
  | { key: keyof TownSettings | 'nextId'; before: unknown; after: unknown; list?: undefined }
export interface Step { label: string; changes: Change[] }
/** What the function given to store.edit() is handed. */
export interface TownEdit {
  readonly doc: TownDocument
  get<L extends ListName>(list: L, id: string): TownLists[L] | undefined
  newId(word: string): string
  add<L extends ListName>(list: L, o: TownLists[L], index?: number): TownLists[L]
  put<L extends ListName>(list: L, o: TownLists[L]): TownLists[L]
  remove(list: ListName, id: string): boolean
  set<K extends keyof TownSettings>(key: K, value: TownSettings[K]): void
}
export interface StoreEvent { why: 'edit' | 'undo' | 'redo' | 'replace'; label: string; doc: TownDocument; step: Step | null }
export interface Store {
  readonly doc: TownDocument
  edit(label: string, fn: (e: TownEdit) => void, how?: { join?: boolean }): TownDocument
  newId(word: string): string
  undo(): string | null
  redo(): string | null
  readonly canUndo: string | null
  readonly canRedo: string | null
  readonly trimmed: boolean
  replace(next: TownDocument): void
  listen(f: (event: StoreEvent) => void): () => void
  find(id: string): { list: ListName; item: TownEntry } | null
}

const freeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v) } return o }

/** Two steps as one, when both only change things that stay in their places in the lists. Null when either adds or removes something, or changes the town itself.
 *  What ends as it began is left out, so that there and back again is no step. The counter of ids may be part of the first one, and stays with it. */
function joined(first: Change[], then: Change[]): Change[] | null {
  const by = new Map<string, Change & { list: ListName }>(), counter = first.filter((ch) => ch.key === 'nextId')
  for (const ch of [...first.filter((q) => q.key !== 'nextId'), ...then]) { if (!ch.list || !ch.before || !ch.after) return null; const key = ch.list + ch.at, was = by.get(key); by.set(key, was ? { ...was, after: ch.after } : ch) }
  return [...[...by.values()].filter((ch) => JSON.stringify(ch.before) !== JSON.stringify(ch.after)), ...counter]
}

/** The number that a town's next id gets. It is never lower than the highest number that its ids end in, also when the town has no counter or one that is too low, so that the id of a thing that is deleted later
 *  is not given again. An id that a person wrote, such as east-road, can end in a word. A word of up to three letters counts as a number, which only leaves some out. */
function firstFree(d: TownDocument): number {
  let most = (d.nextId ?? 1) - 1
  for (const l of LISTS) for (const { id } of d[l]) { const end = /-([0-9a-z]{1,3})$/.exec(id); if (end) most = Math.max(most, parseInt(end[1], 36)) }
  return most + 1
}

export function createStore(start: TownDocument = newTown(), { limit = 300 }: { limit?: number } = {}): Store {
  let doc = freeze({ ...start }), past: Step[] = [], future: Step[] = [], count = firstFree(doc) - 1, behind = false, trimmed = false
  const listeners = new Set<(event: StoreEvent) => void>()
  const tell = (why: StoreEvent['why'], label: string, step: Step | null) => { for (const f of listeners) f({ why, label, doc, step }) }

  // a step is a list of changes: { list, at, before, after }. before null = added at index `at`; after null = removed from it; both = replaced there.
  // { key, before, after } is a change to the town's own name, style or size, or to its counter of ids, which a town may be without.
  function apply(d: TownDocument, changes: Change[], back: boolean): TownDocument {
    const out = { ...d }, copied = new Set<ListName>(), seq = back ? changes.slice().reverse() : changes
    for (const ch of seq) {
      const from = back ? ch.after : ch.before, to = back ? ch.before : ch.after
      if (ch.key) { if (to === undefined) delete (out as object as Record<string, unknown>)[ch.key]; else (out as object as Record<string, unknown>)[ch.key] = to; continue }
      if (!copied.has(ch.list)) { (out as object as Record<string, unknown>)[ch.list] = out[ch.list].slice(); copied.add(ch.list) }
      const L = out[ch.list] as TownEntry[]
      if (from === null) L.splice(ch.at, 0, to as TownEntry)
      else if (to === null) L.splice(ch.at, 1)
      else L[ch.at] = to as TownEntry
    }
    for (const l of copied) Object.freeze(out[l])
    return Object.freeze(out)
  }

  /** An id that no entry has now, nor in any step that can still be undone or redone. The same id is never given twice, also after the town was saved and
   *  opened again: the counter is saved with it (nextId). While a town is open, an undo does not lower the counter. */
  function newId(word: string): string {
    const used = new Set<string>(); for (const l of LISTS) for (const o of doc[l]) used.add(o.id)
    for (const st of [...past, ...future]) for (const ch of st.changes) { if ((ch.before as TownEntry | null)?.id) used.add((ch.before as TownEntry).id); if ((ch.after as TownEntry | null)?.id) used.add((ch.after as TownEntry).id) }
    let id: string; do id = `${word}-${(++count).toString(36)}`; while (used.has(id))
    return id
  }

  /** One edit. `fn` gets { doc, add, put, remove, set, get, newId } and may call them any number of times; they all become one step.
   *  The store refuses what the file would be refused for, so that a town it made can always be opened again.
   *  When fn throws or the step is refused, nothing changes. When nothing changed in the end, no step is made. Returns the new document.
   *  `join` makes one step of this edit and the last one, where that can be done, so that a key that is held is undone at once. */
  function edit(label: string, fn: (e: TownEdit) => void, { join = false }: { join?: boolean } = {}): TownDocument {
    const changes: Change[] = [], fresh: string[] = []
    let cur = doc
    const run = (ch: Change) => { cur = apply(cur, [ch], false); changes.push(ch) }
    const check = (list: ListName, o: TownEntry) => { const bad = entryProblem(list, o); if (bad) throw new Error(`${label}: ${list} entry ${o?.id} ${bad}`) }
    const at = (list: ListName, id: string) => (cur[list] as TownEntry[]).findIndex((o) => o.id === id)
    // removing a thing removes its names, and a name removes the names that a file may have given to it
    const drop = (list: ListName, id: string): boolean => { const i = at(list, id); if (i < 0) return false; run({ list, at: i, before: cur[list][i], after: null }); for (const n of cur.names.filter((q) => q.of === id)) drop('names', n.id); return true }
    fn({
      get doc() { return cur },
      get: <L extends ListName>(list: L, id: string) => (cur[list] as TownLists[L][]).find((o) => o.id === id),
      newId: (word: string) => { let id: string; do id = newId(word); while (fresh.includes(id)); fresh.push(id); return id },
      add<L extends ListName>(list: L, o: TownLists[L], index?: number) {
        if (typeof o?.id !== 'string' || !o.id) throw new Error(`${label}: an entry of ${list} needs an id`)
        check(list, o); if (LISTS.some((l) => at(l, o.id) >= 0)) throw new Error(`${label}: the id ${o.id} is taken`)
        // the place where Array.splice would put it. The step records that place, so that undo takes out this entry and no other.
        const n = cur[list].length, i = index === undefined ? n : Math.trunc(index) || 0
        run({ list, at: i < 0 ? Math.max(n + i, 0) : Math.min(i, n), before: null, after: freeze(o) }); return o
      },
      put<L extends ListName>(list: L, o: TownLists[L]) { const i = at(list, o.id); if (i < 0) throw new Error(`${label}: there is no ${o.id} in ${list}`); check(list, o); const before = cur[list][i] as TownLists[L]; if (before === o || JSON.stringify(before) === JSON.stringify(o)) return before; run({ list, at: i, before, after: freeze(o) }); return o },
      remove: drop,
      set(key: keyof TownSettings, value: unknown) { if (!['name', 'style', 'size', 'setting'].includes(key)) throw new Error('A town has no ' + key); if ((key === 'name' && !nameFits(value)) || (key === 'size' && !sizeFits(value)) || (key === 'setting' && !settingFits(value))) throw new Error(`${label}: the town's ${key} is not usable`); if (JSON.stringify(cur[key]) !== JSON.stringify(value)) run({ key, before: cur[key], after: freeze(value) }) },
    })
    // a name that this step adds, or gives to another thing, must belong to a thing that is there. A name does not count as a thing.
    for (const ch of changes) {
      if (ch.list !== 'names' || !ch.after || (ch.before as TownName | null)?.of === (ch.after as TownName).of) continue
      const name = cur.names.find((q) => q.id === ch.after!.id)
      if (name?.of !== undefined && !LISTS.some((l) => l !== 'names' && at(l, name.of!) >= 0)) throw new Error(`${label}: the name "${name.text.slice(0, 40)}" has nothing to belong to`)
    }
    if (!changes.length) return doc
    // the counter is part of the step, so that undo gives back exactly the town before. After an undo that lowered it, the next step of any kind writes the higher number again.
    if (cur.nextId !== count + 1 && (behind || changes.some((ch) => ch.list && (!ch.before || !ch.after)))) run({ key: 'nextId', before: cur.nextId, after: count + 1 })
    const both = join && past.length && !future.length ? joined(past.at(-1)!.changes, changes) : null, step = { label, changes: both ?? changes }
    if (both) past.pop()
    if (step.changes.length) past.push(step)
    if (past.length > limit) { past.shift(); trimmed = true }
    future = []; behind = false; doc = cur; tell('edit', label, step); return doc
  }

  return {
    get doc() { return doc },
    edit, newId,
    undo() { const st = past.pop(); if (!st) return null; future.push(st); doc = apply(doc, st.changes, true); behind ||= st.changes.some((ch) => ch.key === 'nextId'); tell('undo', st.label, st); return st.label },
    redo() { const st = future.pop(); if (!st) return null; past.push(st); doc = apply(doc, st.changes, false); tell('redo', st.label, st); return st.label },
    /** What the two buttons would do: a label, or null when there is nothing. */
    get canUndo() { return past.at(-1)?.label ?? null },
    get canRedo() { return future.at(-1)?.label ?? null },
    /** Have the oldest steps been given up, because there were more than the limit? Then undoing everything does not come back to the start. */
    get trimmed() { return trimmed },
    /** Puts another town in place, for "open" and "new". The history starts again. */
    replace(next) { doc = freeze({ ...next }); count = firstFree(doc) - 1; behind = false; past = []; future = []; trimmed = false; tell('replace', 'Open', null) },
    /** f({ why, label, doc, step }) runs after every change. Returns a function that stops it. */
    listen(f) { listeners.add(f); return () => listeners.delete(f) },
    find(id) { for (const l of LISTS) { const o = (doc[l] as TownEntry[]).find((q) => q.id === id); if (o) return { list: l, item: o } } return null },
  }
}
