// The New town window: pictures to choose from on the left, and on the right a grid of towns that fit. A click on a town opens it.
//
// The towns are made in a worker (maker.ts, town-maker.ts) and drawn here in steps of a few milliseconds, so the page answers all the time. Every town has
// a seed: the typed word and its place in the grid. Without a word, a chance one stands in. Neither the word nor the choices go into the town's file.
// What was chosen and made stays until the page is closed: whoever opens a town and does not like it finds the same grid again.
// Whoever works the window with the keyboard keeps their place: when the towns change, the first of the new ones has the keyboard as soon as it is there.
import * as T from '../core'
import { h, openModal, closeModal, whenGone, tie } from './dom'
import { S, store } from './app'
import { button } from './card'
import { createMaker } from './maker'
import { drawPicture, around } from './picture'
import { GROUPS, noWishes, wish, clash, about, farmWords, tidyWord, seedFor } from './wishes'
import { keeper, leave, showTown } from './towns'
import { newTown as emptyTown } from './files'
import type { Made } from './town-maker'
import type { Group, Wishes } from './wishes'
import type { Point, TownDocument } from '../core'

/** How many towns come at a time. */
const SOME = 12
const WIDE = 360, HIGH = 240
interface One { made: Made; picture: HTMLCanvasElement | null }
const chance = () => 'chance ' + [...crypto.getRandomValues(new Uint32Array(2))].map((n) => n.toString(36)).join('')
/** The towns for one word and one set of choices: the first `most`, or as many of them as are made by now. null is a seed that no town came of. */
interface List { key: string; seed: string; wishes: Wishes; most: number; towns: (One | null)[] }
/** What this page remembers of the window. The word and the choices may be ahead of the list for a moment, while somebody types or picks. */
const mem = { wishes: noWishes(), farm: 50, word: '', chance: chance(), list: { key: '', seed: '', wishes: noWishes(), most: SOME, towns: [] } as List }

// ---- the pictures on the choices ---------------------------------------------------------------------------------------
type Spot = 'whole' | 'middle' | 'bridge' | 'quay' | 'mine' | 'square' | 'mill'
const plain: Wishes = { size: 'village', reason: 'crossing', water: 'river', walls: 'none', layout: 'winding', farmland: 40 }
/** The towns that the choices are shown with, and which part of each. They are made and drawn like every other town, once for each visit to the page. */
const EXAMPLES: { seed: string; wishes: Partial<Wishes>; shows: [picture: string, spot: Spot][] }[] = [
  { seed: 'fern', wishes: { size: 'hamlet' }, shows: [['size-hamlet', 'whole']] }, { seed: 'fern', wishes: {}, shows: [['size-village', 'whole']] }, { seed: 'fern', wishes: { size: 'town' }, shows: [['size-town', 'whole']] },
  { seed: 'bramble', wishes: {}, shows: [['reason-crossing', 'bridge'], ['water-river', 'whole']] },
  { seed: 'anchor', wishes: { reason: 'harbour', water: 'coast' }, shows: [['reason-harbour', 'quay'], ['water-coast', 'whole']] },
  { seed: 'plover', wishes: { reason: 'mine', water: 'dry' }, shows: [['reason-mine', 'mine']] },
  { seed: 'acorn', wishes: { reason: 'market', water: 'dry' }, shows: [['reason-market', 'square'], ['water-dry', 'whole']] },
  { seed: 'feather', wishes: { reason: 'mill' }, shows: [['reason-mill', 'mill']] },
  { seed: 'mitten', wishes: { reason: 'mill', water: 'pond' }, shows: [['water-pond', 'whole']] },
  { seed: 'lantern', wishes: { size: 'town', water: 'dry' }, shows: [['walls-none', 'middle'], ['layout-winding', 'middle']] },
  { seed: 'lantern', wishes: { size: 'town', water: 'dry', walls: 'walls' }, shows: [['walls-walls', 'middle']] },
  { seed: 'lantern', wishes: { size: 'town', water: 'dry', layout: 'planned' }, shows: [['layout-planned', 'middle']] },
]
const TILE = [176, 110] as const, tiles = new Map<string, HTMLCanvasElement>()
function placeOf(doc: TownDocument, spot: Spot): Point {
  const middle: Point = [doc.size[0] / 2, doc.size[1] / 2], field = (ok: (f: T.Field, name: string) => boolean) => { const f = doc.fields.find((q) => ok(q, doc.names.find((n) => n.of === q.id)?.text ?? '')); return f ? T.centreOf(f.shape) : middle }
  if (spot === 'mill') { const b = doc.buildings.find((q) => q.kind === 'mill'); return b ? [b.x, b.y] : middle }
  if (spot === 'quay') return field((_, name) => /Quay$/.test(name)); if (spot === 'mine') return field((_, name) => /Mine$/.test(name)); if (spot === 'square') return field((f) => f.crop === 'square')
  if (spot !== 'bridge') return middle
  // where the main road comes nearest to the middle of the river
  const river = T.roundLine(doc.waters[0].line, 8), far = ([x, y]: Point) => Math.min(...river.map((p) => Math.hypot(p[0] - x, p[1] - y)))
  return T.roundLine(doc.roads[0].line, 8).map((p) => ({ p, d: far(p) })).reduce((a, b) => b.d < a.d ? b : a).p
}
const partOf = (doc: TownDocument, spot: Spot) => around(doc, placeOf(doc, spot), spot === 'whole' ? Infinity : spot === 'middle' ? 940 : 190, TILE[0] / TILE[1])
/** Fills in the pictures that are there. The picture on "Surprise me" is put together from the others of its group. */
function paintTiles(box: HTMLElement) {
  for (const { what, rows } of GROUPS) {
    const some = rows.slice(0, 4), [w, ht] = TILE, two = some.length < 4
    for (const cv of box.querySelectorAll<HTMLCanvasElement>(`canvas[data-tile^="${what}-"]`)) {
      const c = cv.getContext('2d')!, pic = tiles.get(cv.dataset.tile!); if (pic) c.drawImage(pic, 0, 0)
      if (cv.dataset.tile === what + '-surprise') some.forEach((r, i) => {
        const from = tiles.get(`${what}-${r.id}`); if (!from) return
        if (two) { const each = w / some.length; c.drawImage(from, (w - each) / 2, 0, each, ht, i * each, 0, each, ht) } else c.drawImage(from, (i % 2) * w / 2, (i >> 1) * ht / 2, w / 2, ht / 2)
      })
    }
  }
}

// ---- the window --------------------------------------------------------------------------------------------------------
export function openNewTown(): void {
  let run = 0, timer = 0, open = true, turn: Promise<unknown> = Promise.resolve()
  const maker = createMaker(() => new Worker(new URL('./town-maker.ts', import.meta.url), { type: 'module' })), here = () => open
  /** One picture is drawn at a time, and only while its place is on the screen. (A picture does not end with the run that made its town: more towns may be asked for meanwhile.) */
  const inTurn = (draw: () => Promise<unknown>) => { turn = turn.then(draw).catch((e) => console.error(e)) }

  // ---- the choices
  const changed = (wait: number) => { clearTimeout(timer); sayAll(); timer = window.setTimeout(follow, wait) }
  /** The towns follow the word and the choices, unless they have already. */
  const follow = () => { clearTimeout(timer); if (timer) { timer = 0; void show() } }
  const tile = (what: Group, id: string, name: string, note: string) => h('label', { class: 'pick', title: note },
    h('input', { type: 'radio', name: 'new-' + what, value: id, checked: mem.wishes[what] === id, class: what === 'size' && mem.wishes[what] === id ? 'first' : '', onchange: () => { mem.wishes = wish(mem.wishes, what, id); changed(150) } }),
    h('canvas', { width: TILE[0], height: TILE[1], 'aria-hidden': 'true', 'data-tile': `${what}-${id}` }), h('span', { text: tie(name) }))
  const dry = h('p', { class: 'hint', text: 'A harbour needs water, so these towns pick a river, a coast or a lake for themselves.' })
  const groups = GROUPS.map(({ what, title, rows }) => h('fieldset', {}, h('legend', { text: title }), h('div', { class: 'picks' + (rows.length === 3 ? ' four' : '') }, tile(what, 'surprise', 'Surprise me', 'The town picks this for itself.'), rows.map((r) => tile(what, r.id, r.name, r.note))), what === 'water' ? dry : null))
  const amount = h('output', {}), any = h('input', { type: 'checkbox', id: 'farmAny', checked: mem.wishes.farmland === 'surprise', onchange: () => { mem.wishes = { ...mem.wishes, farmland: any.checked ? 'surprise' : mem.farm }; changed(0) } })
  const farm = h('input', { type: 'range', id: 'farm', min: 0, max: 100, value: mem.farm, 'aria-label': 'Farmland', oninput: () => { mem.farm = +farm.value; mem.wishes = { ...mem.wishes, farmland: mem.farm }; any.checked = false; changed(250) } })
  const wishes = h('div', { class: 'wishes' }, groups, h('fieldset', {}, h('legend', {}, 'Farmland', amount), farm, h('label', { class: 'tick' }, any, 'Surprise me'), h('p', { class: 'hint', text: 'More farmland adds fields and lanes. The town itself stays as it is.' })))
  const word = h('input', { type: 'text', id: 'newWord', value: mem.word, maxlength: 60, autocomplete: 'off', spellcheck: 'false', placeholder: 'Any word', oninput: () => { mem.word = word.value; changed(400) },
    // whoever leaves the box goes to the towns of this word, and never to one of the word before
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Tab' || e.key === 'Enter') follow() } })
  // Safari does not count an arrow key in a row of choices as the keyboard (:focus-visible), so the window remembers it
  wishes.addEventListener('keydown', () => wishes.classList.add('keys')); wishes.addEventListener('pointerdown', () => wishes.classList.remove('keys'))
  function sayAll() { dry.hidden = !clash(mem.wishes); amount.textContent = farmWords(mem.wishes.farmland); farm.setAttribute('aria-valuetext', farmWords(mem.wishes.farmland)); farm.classList.toggle('open', mem.wishes.farmland === 'surprise') }

  // ---- the towns
  /** The place of the first town that the worker did not bring, or null when nothing went wrong. */
  let missing: number | null = null
  const grid = h('div', { class: 'made', id: 'made', role: 'group', 'aria-label': 'Towns to choose from' }), state = h('p', { id: 'madeState', role: 'status' }), more = button(`Show ${SOME} more`, (e) => { if (more.dataset.busy) return; const { list } = mem, from = missing ?? list.most; if (missing === null) list.most += SOME; void fill(from, e.detail === 0) }, { id: 'madeMore', class: 'block' })
  const spots = (n: number) => Array.from({ length: n }, () => h('div', { class: 'newtown wait', 'aria-hidden': 'true' }))
  /** Shows the towns for the word and the choices as they are now. */
  function show(): Promise<void> {
    const seed = tidyWord(mem.word) || mem.chance, { wishes } = mem, key = JSON.stringify([seed, wishes]); if (key !== mem.list.key) mem.list = { key, seed, wishes, most: SOME, towns: [] }
    const here = grid.contains(document.activeElement); grid.replaceChildren(more); grid.scrollTop = 0; grid.tabIndex = 0; if (here) grid.focus({ preventScroll: true })
    return fill(0)
  }
  /** Makes the towns of the list from this place on. It asks for the word and the choices that the list began with, so one grid never holds the towns of two words.
   *  `keys`: somebody asked for more with the keyboard, and it goes on to the first of them. While there is no town yet, the grid itself holds the keyboard. */
  async function fill(from: number, keys = false): Promise<void> {
    const mine = ++run, wanted = () => open && mine === run, { seed, wishes, towns, most } = mem.list, places = spots(most - from); missing = null; let first = true
    /** The keyboard goes to the first thing that comes, if it was waiting for that. (Safari gives the grid the keyboard for a click with the mouse on a button in it, so the grid alone does not say that somebody waits.) */
    const arrived = (el: HTMLElement) => {
      if (!first) return; first = false
      const at = document.activeElement, waits = at === grid && grid.tabIndex === 0 || keys && at === more; grid.tabIndex = -1
      if (waits) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }) }
    }
    more.before(...places); state.textContent = 'Making towns…'; more.dataset.busy = '1'; more.hidden = !from && document.activeElement !== more; more.textContent = 'Making more towns…'
    for (let i = from; i < most; i++) {
      if (towns[i] === undefined) {
        const got = await maker.ask(seedFor(seed, i), wishes, wanted); if (got === 'dropped' || !wanted()) return
        if (got === 'broken') { trouble(places.slice(i - from), i); return arrived(more) }
        towns[i] = got === 'none' ? null : { made: got, picture: null }
      }
      const one = towns[i], spot = places[i - from]; if (!one) { spot.remove(); continue }
      const el = townTile(one); spot.replaceWith(el); arrived(el)
    }
    state.textContent = 'Click a town to open it.'; delete more.dataset.busy; more.hidden = false; more.textContent = `Show ${SOME} more`; arrived(more)
  }
  /** The worker did not load, or it died. What is there stays, and the rest can be asked for again, here or when the window opens the next time. */
  function trouble(left: HTMLElement[], from: number) {
    for (const el of left) el.remove()
    state.textContent = 'The towns could not be made. Check that you are online.'; delete more.dataset.busy; more.hidden = false; more.textContent = 'Try again'; missing = from
  }
  function townTile(one: One) {
    const { made } = one, cv = h('canvas', { width: WIDE, height: HIGH, 'aria-hidden': 'true' }), wanted = () => open && cv.isConnected
    const el = h('button', { type: 'button', class: 'newtown', onclick: () => take(made) }, cv, h('strong', { text: made.name }), h('small', { text: about(made.choices) }))
    if (one.picture) cv.getContext('2d')!.drawImage(one.picture, 0, 0)
    else inTurn(async () => { if (!wanted()) return; const doc = T.loadTown(made.text); if (await drawPicture(cv, doc, around(doc, [doc.size[0] / 2, doc.size[1] / 2], Infinity, WIDE / HIGH), wanted)) { one.picture = cv; cv.dataset.drawn = '1' } })
    return el
  }
  /** The town goes on the page, by the same way as every other: the one that is open is kept first. It is kept from now on itself. */
  function take({ text }: Made) { closeModal(); void leave(() => { showTown(T.loadTown(text)); S.dirty = true; keeper.made(store.doc) }) }

  async function example({ seed, wishes, shows }: typeof EXAMPLES[number], box: HTMLElement) {
    if (shows.every(([id]) => tiles.has(id))) return
    const got = await maker.ask(seed, { ...plain, ...wishes }, here); if (typeof got === 'string') return
    inTurn(async () => { const doc = T.loadTown(got.text); for (const [id, spot] of shows) { if (!open) return; const cv = h('canvas', { width: TILE[0], height: TILE[1] }); if (await drawPicture(cv, doc, partOf(doc, spot), here)) { tiles.set(id, cv); paintTiles(box) } } })
  }

  sayAll()
  openModal('New town', h('p', { text: 'Pick what you know about the town and leave the rest open. You can change every house, road and name afterwards.' }),
    h('div', { class: 'newbody' }, wishes, h('div', { class: 'results' }, h('div', { class: 'wordrow' }, h('label', { for: 'newWord' }, 'A word to start from'), word, h('small', { text: 'The same word and choices always give the same towns.' })), grid)),
    h('div', { class: 'foot' }, button('Start with an empty town', () => { closeModal(); void emptyTown() }, { id: 'newEmpty' }), state, button('Close', closeModal))).classList.add('new-box')
  whenGone(() => { open = false; clearTimeout(timer); maker.stop() })
  paintTiles(wishes); void show()
  // the pictures on the choices come in between the first towns: the worker takes its questions in turn
  void (async () => { for (const e of EXAMPLES) await example(e, wishes) })()
}
