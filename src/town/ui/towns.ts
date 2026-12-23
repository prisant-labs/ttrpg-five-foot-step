// Your towns: the page's side of keeping towns in this browser. The rules are in ../keep/keeper.ts. Here are the words on the screen, the list with its
// pictures, and the one question that is asked: when a town that is kept nowhere is about to be left.
import { $, h, toast, openModal, closeModal } from './dom'
import { S, store, A, select } from './app'
import { button } from './card'
import { save } from './save'
import { drawTown } from '../draw'
import { createKeeper } from '../keep/keeper'
import { townPlatform } from '../../platform/town'
import type { KeepState } from '../keep/keeper'
import type { TownDocument } from '../core'
import type { KeptTownInfo } from '../../platform/types'

/** What stands in the place of a trace picture that is gone. */
function emptyFrame(): string {
  const cv = h('canvas', { width: 160, height: 120 }), c = cv.getContext('2d')!
  c.strokeStyle = '#8a8172'; c.lineWidth = 3; c.setLineDash([10, 7]); c.strokeRect(3, 3, 154, 114)
  c.fillStyle = '#8a8172'; c.font = '600 15px sans-serif'; c.textAlign = 'center'; c.fillText('Picture is gone', 80, 65)
  return cv.toDataURL('image/png')
}
const TROUBLE: Partial<Record<KeepState, { short: string; long: string }>> = {
  full: { short: 'Not kept: storage is full', long: 'This browser has no room left for towns. Remove towns you no longer need under Your towns, or save this one to a file.' },
  refused: { short: 'Not kept: storage is blocked', long: 'This browser does not let the page keep anything. That is usual in a private window. Save your town to a file, or it is gone when you close the page.' },
  silent: { short: 'Not kept yet: no answer', long: 'This browser does not answer when the page asks it to keep your town. It may only be slow. To be sure, save the town to a file.' },
}
let told = false      // one notice for each time that keeping goes wrong; the line at the bottom of the page stays as long as it is wrong
function showState(state: KeepState) {
  const bad = TROUBLE[state], el = $('stKept')
  el.replaceChildren(bad ? h('button', { type: 'button', id: 'keptWhy', onclick: explain }, bad.short) : state === 'kept' ? 'Kept in this browser' : state === 'keeping' ? 'Keeping…' : '')
  if (!bad) { if (state === 'kept') told = false } else if (!told && !keeper.safe) { told = true; toast(bad.long) }
  showDot()
}
/** The dot on Save: this town has changes that are neither in this browser nor in a file. */
export const showDot = () => { $('btnSave').classList.toggle('dirty', S.dirty && !!TROUBLE[keeper.state]) }
function explain() {
  const bad = TROUBLE[keeper.state]; if (!bad) return
  openModal('Your town is not kept', h('p', { text: bad.long }), h('div', { class: 'foot' }, button('Close', closeModal), button('Save to a file', () => { closeModal(); void save() }, { class: 'primary' })))
}

export const keeper = createKeeper({
  towns: townPlatform.towns, leftovers: townPlatform.leftovers, openTown: townPlatform.openTown, emptyFrame: emptyFrame(),
  now: () => Date.now(), newId: () => 'town_' + crypto.getRandomValues(new Uint32Array(3)).join('_'), wait: (ms) => new Promise((r) => { setTimeout(r, ms) }),
}, { state: showState, copied: () => toast('Another tab changed this town too, so both versions are kept. Both are under File, Your\u00a0towns.') })

/** Says that trace pictures are missing. The town opens all the same, with an empty frame for each. */
export function sayLost(lost: number): void { if (lost) toast(lost === 1 ? 'One trace picture of this town is gone. An empty frame shows where it lay.' : `${lost} trace pictures of this town are gone. Empty frames show where they lay.`) }
export function showTown(doc: TownDocument): void { A.cancelStroke(); S.dirty = false; store.replace(doc); select([]); A.town.fit(); A.redraw() }

/** Goes on to another town. It asks only when this one has changes that are kept nowhere. */
export async function leave(then: () => void): Promise<void> {
  if (!S.dirty || await keeper.settled()) return then()
  openModal('Leave this town?', h('p', { text: `The changes in ${store.doc.name} are not kept in this browser and not saved to a file. They will be lost.` }),
    h('div', { class: 'foot' }, button('Cancel', closeModal), button('Go on without them', () => { closeModal(); then() }, { class: 'danger', id: 'leaveAnyway' }), button('Save to a file first', () => { closeModal(); void save().then((ok) => { if (ok) then() }) }, { class: 'primary', id: 'leaveSave' })))
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function ago(then: number, now: number): string {
  const min = Math.floor((now - then) / 60000), hours = Math.floor(min / 60), days = Math.floor(hours / 24), some = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`
  if (min < 1) return 'just now'
  if (hours < 1) return some(min, 'minute')
  if (days < 1) return some(hours, 'hour')
  if (days < 14) return some(days, 'day')
  const d = new Date(then); return `on ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
const WIDE = 360, HIGH = 225
function drawCard(cv: HTMLCanvasElement, doc: TownDocument) {
  const [w, ht] = doc.size, scale = Math.min(WIDE / w, HIGH / ht); cv.width = WIDE; cv.height = HIGH
  drawTown(cv.getContext('2d')!, { ...doc, traces: [] }, { scale, dpr: 1, originX: (w - WIDE / scale) / 2, originY: (ht - HIGH / scale) / 2, width: WIDE, height: HIGH }, doc.style)
}

/** The other two ways to another town, which the list offers as well. They are handed in, because the module that has them stands on this one. */
interface Other { newTown(): void; pickFile(): void }
/** The list of the towns in this browser. Pictures are drawn one at a time and only for the cards in view, so that a long list opens at once. */
export function openTowns(other: Other, at = 0): void {
  const grid = h('div', { class: 'towns' }, h('p', { class: 'hint', text: 'Looking for your towns…' })), waiting = new Map<HTMLElement, () => Promise<void>>(); let drawing = false
  async function drawNext() {
    if (drawing || !grid.isConnected) return
    const box = grid.getBoundingClientRect(), next = [...waiting.keys()].find((el) => { const r = el.getBoundingClientRect(); return r.bottom > box.top - 200 && r.top < box.bottom + 200 }); if (!next) return
    drawing = true; const draw = waiting.get(next)!; waiting.delete(next)
    await draw(); drawing = false; setTimeout(() => void drawNext(), 0)      // a click or a scroll gets its turn between two pictures
  }
  grid.addEventListener('scroll', () => void drawNext(), { passive: true })
  const nothing = (text: string) => grid.replaceChildren(h('p', { class: 'hint', text }))
  function card(t: KeptTownInfo, i: number) {
    const now = t.id === keeper.openId, cv = h('canvas', { width: WIDE, height: HIGH, 'aria-hidden': 'true' }), small = h('small', { text: 'Changed ' + ago(t.changedAt, Date.now()) })
    const el = h('div', { class: 'town' + (now ? ' on' : ''), 'data-town': t.id },
      h('button', { type: 'button', class: 'town-open', title: now ? 'This is the town you have open' : 'Open ' + t.name, onclick: () => { closeModal(); if (!now) void leave(() => void open(t)) } }, cv, h('strong', { text: t.name }), small),
      now ? h('span', { class: 'town-now', text: 'Open now' }) : button('Remove…', () => remove(t, i, other), { class: 'danger', 'aria-label': 'Remove ' + t.name }))
    waiting.set(el, async () => { try { const doc = await keeper.look(t.id); if (doc && grid.isConnected) drawCard(cv, doc) } catch { small.textContent = 'This version cannot open it' } })
    return el
  }
  openModal('Your towns', h('p', { text: 'This browser keeps every town you change. Click one to open it. To use a town on another computer, save it to a\u00a0file.' }), grid,
    h('div', { class: 'foot' }, button('New town', () => { closeModal(); other.newTown() }, { id: 'listNew' }), button('Open a town file…', () => { closeModal(); other.pickFile() }, { id: 'listFile' }), h('span', { class: 'grow' }), button('Close', closeModal))).classList.add('wide-box')
  keeper.list().then((towns) => {
    if (!grid.isConnected) return
    if (!towns.length) return nothing('There are no towns here yet. A town is kept from the first change you make to it.')
    grid.replaceChildren(...towns.map(card)); const first = grid.querySelectorAll<HTMLElement>('.town-open')[Math.min(at, towns.length - 1)]; first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'nearest' }); void drawNext()
  }, () => { if (grid.isConnected) nothing('This browser does not let the page keep towns, so there is nothing to show. Save your town to a file.') })
}
async function open(t: KeptTownInfo) {
  try {
    const got = await keeper.openKept(t.id); if (!got) return toast(`${t.name} is no longer in this browser. Another tab removed it.`)
    showTown(got.doc); sayLost(got.lost)
  } catch { toast(`${t.name} could not be opened. It is still in this browser.`) }
}
function remove(t: KeptTownInfo, i: number, other: Other) {
  const back = () => openTowns(other, i)
  openModal(`Remove ${t.name}?`, h('p', { text: 'This deletes the town from this browser, and it cannot be brought back. A file you saved it to is not touched.' }),
    h('div', { class: 'foot' }, button('Cancel', back), button('Remove', () => { keeper.remove(t.id).then(() => toast(`Removed ${t.name}.`), () => toast(`This browser could not remove ${t.name}. Try again.`)).finally(back) }, { class: 'danger', id: 'removeYes' })))
}
