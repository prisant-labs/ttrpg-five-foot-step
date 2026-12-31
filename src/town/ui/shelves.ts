// The two long lists of the panels, Objects and Places, as shelves that fold: a mark, a name and a count, as in the battle map's Objects panel.
import * as T from '../core'
import { h, flat, icon, tie, $ } from './dom'
import { elsewhere } from './elsewhere'
import { keepFocus } from './focus'
import { S, store, A, select, goTo, kindOf, settingNow } from './app'
import type { Item, Options, SettingId } from './app'
import type { IconName, Kid } from './dom'
import { thumb } from './thumbs'
import { placePicture } from './scenes'

export const sec = (...kids: Kid[]) => h('section', {}, ...kids)
export const how = (text: string) => h('p', { class: 'how', text })
/** A choice in a panel changes what the next stroke or click makes. It drops what was selected, so that the choice is not read as a change to it. */
export function pick(patch: Partial<Options>) { Object.assign(S.opts, patch); A.cancelStroke(); if (S.sel.length) select([]); else A.render() }

/** Does what a press on a button does, and keeps that button under the pointer. A selected thing has its card above the panel, so the list moves down when a
 *  card comes and up when it goes; without this, a second click would land on another row. */
function steady(e: Event, act: () => void) {
  const b = e.currentTarget as HTMLElement, main = $('panelMain'), mark = b.dataset.id ? `[data-id="${CSS.escape(b.dataset.id)}"]` : `[data-kind="${b.dataset.kind}"]`
  const n = [...main.querySelectorAll(mark)].indexOf(b), y = b.getBoundingClientRect().top; act()
  const now = main.querySelectorAll(mark)[n]; if (now) main.scrollTop += now.getBoundingClientRect().top - y
}
/** One card of a grid: its kind, name and picture, the words of its tooltip, and a small line under the name. */
export type CardRow<K extends string> = [kind: K, name: string, picture: Kid, tip?: string, small?: string]
export const cards = <K extends string>(entries: CardRow<K>[], current: string | null, onPick: (kind: K) => void) => h('div', { class: 'cards' }, entries.map(([id, name, pic, tip, small]) => h('button', { type: 'button', class: 'card' + (id === current ? ' on' : ''), 'aria-pressed': id === current ? 'true' : 'false', 'data-kind': id, onclick: (e: Event) => steady(e, () => onPick(id)), title: tip }, pic, h('span', { text: name }), small ? h('small', { text: small }) : null)))

// ---- folding -----------------------------------------------------------------------------------------------------------
/** The heading of a shelf, or of a kind inside one (`inner`). What is open stays open while the page is there. */
function head(id: string, name: string, count: number, mark: IconName, refill: () => void, inner = false) {
  const open = S.open.has(id)
  return h('button', { type: 'button', class: (inner ? 'fold' : 'fold shelf') + (open ? ' open' : ''), 'aria-expanded': open ? 'true' : 'false', 'data-group': id, onclick: () => { if (open) S.open.delete(id); else S.open.add(id); refill() } }, icon(mark), h('b', { text: tie(name) }), h('small', { text: count }))
}
/** Open all and Close all, for one of the two lists. */
export const foldAll = (ids: () => string[], refill: () => void) => h('span', { class: 'foldall' }, h('button', { type: 'button', class: 'more', 'data-do': 'open-all', onclick: () => { for (const id of ids()) S.open.add(id); refill() } }, 'Open\u00a0all'), h('button', { type: 'button', class: 'more', 'data-do': 'close-all', onclick: () => { for (const id of ids()) S.open.delete(id); refill() } }, 'Close\u00a0all'))

// ---- objects -----------------------------------------------------------------------------------------------------------
export const PICKS: Record<SettingId, string[]> = {
  town: ['well', 'signpost', 'bench', 'washing-line', 'woodpile', 'haystack', 'handcart', 'barrels'],
  village: ['stall', 'long-stall', 'wagon', 'crates', 'sacks', 'market-cross', 'trough', 'coop'],
  city: ['lamp', 'fountain', 'statue', 'notice-board', 'stocks', 'tent', 'stage', 'sentry-box'],
}
const PLACE: Record<SettingId, string> = { town: 'town', village: 'village', city: 'city' }, OF: Record<SettingId, string> = { town: 'In a common town', village: 'In a merchant village', city: 'In a city' }
const GROUP_MARK: Record<string, IconName> = { market: 'market', street: 'lamp', yard: 'well', farm: 'wheat', waterside: 'boat', defence: 'shield', holy: 'stones', trees: 'woods' }
export const objectShelves = () => ['here', 'picks', 'other', 'all', ...T.OBJECT_GROUPS.map((g) => g.id)]
// two names that would break into two lines of one word each on a card; the full name is in the tooltip and on the selection card
const SHORT: Record<string, string> = { dummies: 'Dummies', 'chopping-block': 'Wood block' }
function objectCards(ids: string[], counts?: Map<string, number>) { return cards(ids.map((id): CardRow<string> => [id, SHORT[id] ?? T.OBJECTS[id].name, thumb('objects', id), counts ? `${counts.get(id)} on the map` : T.OBJECTS[id].name]), S.tool === 'objects' ? S.opts.object : null, (id) => pick({ object: id })) }
/** What a search finds is what the hand holds: the thing whose name is closest to the words, or nothing when nothing was found. It never leaves the object of
 *  before in the hand, because the list no longer shows it. (The search box must not be made again here, or the typing would stop.) */
export function takeFound() {
  const q = S.search.trim().toLowerCase(), near = (o: T.CatalogObject) => { const n = o.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : n.split(' ').some((w) => w.startsWith(q)) ? 2 : n.includes(q) ? 3 : 4 }
  if (S.opts.object) S.lastObject = S.opts.object
  S.opts.object = q ? T.findObjects(q).flatMap((g) => g.items).reduce<T.CatalogObject | null>((a, b) => a && near(a) <= near(b) ? a : b, null)?.id ?? null : S.opts.object ?? S.lastObject ?? null
  if (S.sel.length) { S.sel = []; S.fresh = null; $('panelCard').replaceChildren(); A.redraw() }
  A.refreshGhost()
}
export function fillObjects(el: HTMLElement) {
  const kids: Kid[] = [], refocus = keepFocus([el]), again = () => fillObjects(el)
  if (S.search.trim()) {
    const groups = T.findObjects(S.search), other = elsewhere(S.search)
    if (other.length) kids.push(sec(h('h3', { text: 'Under another tool' }), h('div', { class: 'cards' }, other.map((q) => h('button', { type: 'button', class: 'card', 'data-other': q.id, onclick: q.go }, thumb(q.list, q.kind), h('span', { text: q.name }), h('small', { text: q.tool })))),
      other.map((q) => q.says).filter((t, i, l) => l.indexOf(t) === i).map((t) => h('p', { class: 'hint', text: t }))))
    if (!groups.length) kids.push(sec(how(other.length ? 'No object goes by that name.' : `Nothing is called "${S.search.trim()}". Try a simpler word, such as boat or\u00a0well.`)))
    for (const g of groups) kids.push(sec(h('h3', {}, icon(GROUP_MARK[g.id]), g.name), objectCards(g.items.map((o) => o.id))))
  } else {
    const counts = new Map<string, number>(); for (const o of store.doc.objects) counts.set(o.kind, (counts.get(o.kind) ?? 0) + 1)
    const here = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!), now = settingNow(), others = (Object.keys(PICKS) as SettingId[]).filter((k) => k !== now)
    const shelf = (id: string, name: string, count: number, mark: IconName, inside: () => Kid) => kids.push(h('section', { class: 'shelf' }, head(id, name, count, mark, again), S.open.has(id) ? h('div', { class: 'inside' }, inside()) : null))
    if (here.length) shelf('here', 'Already on this map', here.length, 'places', () => [objectCards(S.allOnMap ? here : here.slice(0, 6), counts),
      here.length > 6 ? h('button', { type: 'button', class: 'more', id: 'allOnMap', onclick: () => { S.allOnMap = !S.allOnMap; again() } }, S.allOnMap ? 'Show fewer' : `Show all ${here.length} kinds`) : ''])
    shelf('picks', `Picks for this ${PLACE[now]}`, PICKS[now].length, 'star', () => objectCards(PICKS[now]))
    shelf('other', 'Usually in other settings', others.reduce((n, k) => n + PICKS[k].length, 0), 'other', () => [h('p', { class: 'hint', text: 'You can use every object in every setting.' }), others.map((k) => [h('h3', { text: OF[k] }), objectCards(PICKS[k])])])
    shelf('all', 'All objects', Object.keys(T.OBJECTS).length, 'prefab', () => T.OBJECT_GROUPS.map((g) => [head(g.id, g.name, g.items.length, GROUP_MARK[g.id], again, true), S.open.has(g.id) ? objectCards(g.items.map((o) => o.id)) : null]))
  }
  el.replaceChildren(...flat(kids))
  refocus()
}

// ---- places ------------------------------------------------------------------------------------------------------------
const PLACE_SHELVES: { id: string; name: string; mark: IconName }[] = [
  { id: 'p-places', name: 'Buildings and squares', mark: 'building' }, { id: 'p-roads', name: 'Streets and roads', mark: 'road' }, { id: 'p-water', name: 'Water', mark: 'water' },
  { id: 'p-land', name: 'Fields, woods and walls', mark: 'field' }, { id: 'p-names', name: 'Names on their own', mark: 'places' },
]
export const placeShelves = () => PLACE_SHELVES.map((g) => g.id)
/** A name with the thing it belongs to, the shelf it lies on and the word for its kind. */
interface Place { name: T.TownName; item?: Item; shelf: number; kind: string }
function places(): Place[] {
  const doc = store.doc, where = new Map<string, Item>(); for (const l of T.LISTS) for (const o of doc[l]) where.set(o.id, { list: l, id: o.id, item: o } as Item)
  return doc.names.map((n) => {
    const k = n.of ? where.get(n.of) : undefined, list = k?.list
    return { name: n, item: k, kind: k ? kindOf(k) : 'Name on its own', shelf: !n.of ? 4 : list === 'roads' ? 1 : list === 'waters' ? 2 : list === 'buildings' || list === 'objects' || (k?.list === 'fields' && k.item.crop === 'square') ? 0 : 3 }
  }).sort((a, b) => a.name.text.localeCompare(b.name.text))
}
/** The kinds that have a name on this map, to show only one of them. A kind that is gone, as after opening another town, counts as no choice. */
export function kindFilter(refill: () => void) {
  const all = places(), count = new Map<string, { shelf: number; n: number }>(); for (const p of all) { const c = count.get(p.kind); if (c) c.n++; else count.set(p.kind, { shelf: p.shelf, n: 1 }) }
  if (!count.has(S.placeKind)) S.placeKind = ''
  const el: HTMLSelectElement = h('select', { id: 'placeKind', 'aria-label': 'Show only one kind', onchange: () => { S.placeKind = el.value; refill() } }, h('option', { value: '', text: `Every kind (${all.length})` }),
    PLACE_SHELVES.map((g, i) => { const own = [...count].filter(([, c]) => c.shelf === i).sort((a, b) => a[0].localeCompare(b[0])); return own.length ? h('optgroup', { label: g.name }, own.map(([k, c]) => h('option', { value: k, text: `${k} (${c.n})`, selected: k === S.placeKind }))) : null }))
  return el
}
export function fillPlaces(el: HTMLElement) {
  const q = S.placeSearch.trim().toLowerCase(), refocus = keepFocus([el]), found = places().filter((p) => (!q || p.name.text.toLowerCase().includes(q)) && (!S.placeKind || p.kind === S.placeKind)), narrow = !!q || !!S.placeKind
  const row = ({ name: n, item, kind }: Place) => {
    const target = n.of ?? n.id, on = S.sel.some((s) => s.id === target), say = item ? kind : ''
    const own = { type: 'button', 'data-id': target, 'aria-pressed': on ? 'true' : 'false', onclick: (e: Event) => steady(e, () => goTo(target)) }
    return S.placePictures ? h('button', { ...own, class: 'card' + (on ? ' on' : '') }, placePicture(target, item), h('span', { text: tie(n.text) }), h('small', { text: say })) : h('button', { ...own, class: on ? 'on' : '' }, h('span', { text: tie(n.text) }), h('small', { text: say }))
  }
  const kids: Kid[] = PLACE_SHELVES.map((g, i) => {
    const own = found.filter((p) => p.shelf === i); if (!own.length) return null
    const open = narrow || S.open.has(g.id), rows = open ? h('div', { class: S.placePictures ? 'cards pair' : 'plist' }, own.map(row)) : null
    // what a search or a filter found is always shown, so its heading does not fold
    return h('section', { class: 'shelf' }, narrow ? h('h3', {}, icon(g.mark), g.name, h('small', { text: own.length })) : head(g.id, g.name, own.length, g.mark, () => fillPlaces(el)), rows && h('div', { class: 'inside' }, rows))
  })
  if (!found.length) kids.push(sec(how(q ? `No name has "${S.placeSearch.trim()}" in\u00a0it.` : 'There are no names on this map yet.')))
  el.replaceChildren(...flat(kids)); refocus()
}
