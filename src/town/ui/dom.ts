// Small interface helpers: elements, icons, the passing message, menus and dialogs. Nothing here knows about a town.
/** An element of the page by its id. The page is written with every id that is asked for here, so a missing one is a fault in the page. */
export const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E
// A sentence keeps its last two words together, so that no line ends in one word, also in a browser that cannot see to that itself (Firefox).
// Only sentences of four words or more, and only when the two words are short enough to fit beside one another in the narrowest panel.
const SENTENCES = ['p', 'li', 'small', 'span']
const held = <V>(text: V): V | string => typeof text === 'string' ? text.replace(/(\S+ \S+ )(\S+) (\S+)$/, (all: string, start: string, a: string, b: string) => a.length + b.length < 22 ? `${start}${a}\u00a0${b}` : all) : text
/** What can stand inside an element. Nothing, false and the empty string are left out. */
export type Kid = Node | string | number | false | null | undefined | Kid[]
/** Attributes, plus `class`, `text`, `value`, `checked` and handlers such as `onclick`. */
export type Attrs = Record<string, unknown>
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag), say = SENTENCES.includes(tag) ? held : <V>(t: V) => t, box = el as HTMLElement as HTMLInputElement
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = String(v); else if (k === 'text') el.textContent = String(say(v))
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener); else if (k === 'value') box.value = String(v); else if (k === 'checked') box.checked = !!v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of flat(kids)) el.append(say(c))
  return el
}

/** The nodes and texts of a list of kids, with the lists inside it opened out. */
export const flat = (kids: Kid[]): (Node | string)[] => kids.flatMap((c) => Array.isArray(c) ? flat(c) : c === null || c === undefined || c === false || c === '' ? [] : [typeof c === 'number' ? String(c) : c])

const PATHS = {
  select: 'M4 1.8l8.2 7.4-4 .4 2.2 4.2-2 1-2.1-4.3L4 13z',
  road: 'M4.5 14.5L6.8 1.5M11.5 14.5L9.2 1.5M8 3v1.6M8 7v2M8 11.5v2',
  water: 'M1.5 5.5c2-2 4.4-2 6.5 0s4.5 2 6.5 0M1.5 10.5c2-2 4.4-2 6.5 0s4.5 2 6.5 0',
  building: 'M1.8 8L8 2.5 14.2 8M3.5 6.8V14h9V6.8M6.6 14v-4h2.8v4',
  woods: 'M8 15v-4.5M8 1.5a3.8 3.8 0 0 1 3.1 6A3.1 3.1 0 0 1 8 11a3.1 3.1 0 0 1-3.1-3.5A3.8 3.8 0 0 1 8 1.5z',
  field: 'M2 4l12-1.8V12L2 13.8zM6 3.5v9.7M10 2.9v9.6',
  objects: 'M2.5 5.5L8 2.5l5.5 3v5.8L8 14.5l-5.5-3.2zM2.5 5.5L8 8.5l5.5-3M8 8.5v6',
  trace: 'M2 3h12v10H2zM2 11l3.5-3.5 2.6 2.2 2.9-3.4 3 3.2M5.4 5.6h.1',
  places: 'M8 14.6S3.2 9.8 3.2 6.2a4.8 4.8 0 0 1 9.6 0C12.8 9.8 8 14.6 8 14.6zM8 7.9a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z',
  setting: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM1.6 8h12.8M8 1.5c2 2 2.7 4.2 2.7 6.5S10 12.5 8 14.5C6 12.500 5.3 10.300 5.3 8S6 3.5 8 1.5z',
  measure: 'M1.8 10.8L10.8 1.8l3.4 3.4-9 9zM4.6 8l1.6 1.6M6.8 5.8l1.6 1.6M9 3.6l1.6 1.6',
  erase: 'M6 13.5L1.8 9.3l7-7 5.4 5.4-6 5.8zM4.5 6.6l5 5M7.800 13.500h6.4',
  brush: 'M9.500 2l4.500 4.500-6 6-4.500-4.500zM3.500 8L2 14l6-1.500', room: 'M2.500 3.500h11v9h-11zM6.500 12.500v-1.500', wall: 'M2 4h12M2 8h12M2 12h12M6 4v4M10 8v4',
  door: 'M4 14.500v-13h8v13M9.800 8h.1', prefab: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z', levels: 'M8 2l6 3-6 3-6-3zM2 8.500l6 3 6-3M2 11.500l6 3 6-3', map: 'M2 3.500l4-1.500 4 1.500 4-1.500v10.500l-4 1.500-4-1.500-4 1.500zM6 2v10.500M10 3.500V14',
  undo: 'M5.500 3L2 6.500 5.500 10M2 6.500h7.500a4 4 0 0 1 0 8H7', redo: 'M10.500 3L14 6.500 10.500 10M14 6.500H6.500a4 4 0 0 0 0 8H9',
  eye: 'M1.500 8S4 3.500 8 3.500 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', eyeoff: 'M2 2l12 12M3.500 5C2.200 6.400 1.500 8 1.500 8S4 12.500 8 12.500c1 0 1.900-.3 2.700-.7M6.200 3.700C6.800 3.600 7.400 3.500 8 3.500c4 0 6.500 4.500 6.500 4.500s-.6 1.100-1.700 2.200',
  lock: 'M3.500 7.500h9v6.500h-9zM5 7.500V5a3 3 0 0 1 6 0v2.500', unlock: 'M3.500 7.500h9v6.500h-9zM5 7.500V5a3 3 0 0 1 5.900-.8',
  up: 'M8 13V3M4 7l4-4 4 4', down: 'M8 3v10M4 9l4 4 4-4', bin: 'M3 4.500h10M6 4.500V3h4v1.500M4.500 4.500l.6 9.500h5.800l.6-9.500',
  rect: 'M2 3.500h12v9H2z', poly: 'M2 6l5-4 7 3.500-2 8.500-8-1.500z', circle: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z', free: 'M3 9C1 5 5 1.500 8 3s6 0 6.500 3.500-2 7-5.500 7S4.500 12 3 9z', brushstroke: 'M2 12c2-6 4 2 6-3s3-3 6-5',
  market: 'M2 6l1.500-3.500h9L14 6M2 6a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0M3.500 8.500V14h9V8.500', lamp: 'M8 14.500V7M5.500 14.500h5M6 7l-.8-3.500h5.600L10 7zM6.500 3.500L8 1.500l1.500 2', well: 'M3 9.500h10V14H3zM4.200 9.500V5M11.800 9.500V5M2 5.500L8 2l6 3.500M8 4.500v3',
  wheat: 'M8 14.500V5M8 5C6.500 4 6.500 2.500 8 1.500 9.500 2.500 9.500 4 8 5zM8 8.500C6 8.500 5 7.500 4.800 5.800M8 8.500c2 0 3-1 3.200-2.700M8 12c-2 0-3-1-3.200-2.700M8 12c2 0 3-1 3.200-2.700', boat: 'M2 10h12l-2 3.500H4zM8 10V2l4.500 6H8', shield: 'M8 1.800l5 1.700v4c0 3.300-2.200 5.600-5 6.800-2.800-1.200-5-3.500-5-6.800v-4z',
  stones: 'M3.500 14V5.500M6 14V5.500M10 14V5.500M12.500 14V5.500M2 3h12v2.500H2zM1.500 14h13', star: 'M8 1.800l1.900 4 4.300.5-3.200 3 .9 4.300L8 11.500l-3.900 2.100.9-4.300-3.200-3 4.300-.5z', other: 'M2 8h8.500M7.500 5l3 3-3 3M13.500 3v10', list: 'M5.500 4H14M5.500 8H14M5.500 12H14M2.300 4h.1M2.300 8h.1M2.300 12h.1',
  curved: 'M2 13C2 5.500 14 10.500 14 3', straight: 'M2 13L5.500 4l4 6L14 3',
}
export type IconName = keyof typeof PATHS
export function icon(name: IconName): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', PATHS[name]); s.append(p); return s
}

let toastTimer = 0
/** The last two words of a name stay together, so that a name never leaves one word alone on a line. Long pairs are left to break, or they would not fit. */
export const tie = (text: string): string => { const m = /^(.*\S)\s+(\S+)\s+(\S+)$/.exec(text) ?? /^()(\S+)\s+(\S+)$/.exec(text); return m && m[2].length + m[3].length < 18 ? (m[1] ? m[1] + ' ' : '') + m[2] + '\u00a0' + m[3] : text }

/** A town's name, as a sentence or a dialog says it. A file may hold a name of any length, or none. */
export const called = (name: string, most = 60): string => { const t = name.trim(); return !t ? 'Unnamed town' : t.length > most ? t.slice(0, most - 1).trimEnd() + '…' : t }
/** The passing message. It stays as long as it takes to read, and never longer than ten seconds. */
export function toast(text: string, least = 2600): void { const t = $('toast'); t.textContent = text = text.replace('….', '…'); t.hidden = false; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { t.hidden = true }, Math.min(10000, Math.max(least, text.length * 55))) }
/** Takes a message away before its time, unless another one stands there already. */
export function untoast(text: string): void { const t = $('toast'); if (t.textContent === text) t.hidden = true }

// ---- the second click of a double click ----------------------------------------------------------------------------------
// The first click on a town closes the window, and the second one would then land on what lay behind it: with the Erase tool it would delete a part of the
// town. So a press is dropped when it follows a click that opened or closed a dialog, or closed a menu, at once and in the same spot. A click in another
// place always counts. Each dropped press begins the time anew, for a hand that clicks five times.
const AT_ONCE = 700, SPOT = 24, FINGER = 40      // milliseconds since the last click, and pixels from it
/** Counts the dialogs that opened or closed and the menus that closed. */
let turns = 0, dropping = false, last = { at: -Infinity, x: 0, y: 0, turns: 0 }
const drop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation() }
// (the time is the browser's own for the event, because the page may stand still between the two clicks while a large town opens)
addEventListener('pointerdown', (e) => {
  dropping = (dropping || last.turns !== turns) && e.timeStamp - last.at < AT_ONCE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < (e.pointerType === 'mouse' ? SPOT : FINGER)
  last = { at: e.timeStamp, x: e.clientX, y: e.clientY, turns }; if (dropping) drop(e)
}, true)
addEventListener('pointerup', (e) => { last.at = e.timeStamp }, true)
addEventListener('keydown', () => { last.at = -Infinity }, true)      // a key in between: the next click is meant
// what the browser makes of a dropped press is dropped with it. A click with the count 0 came from the keyboard or from the page itself.
for (const n of ['mousedown', 'click', 'dblclick'] as const) addEventListener(n, (e) => { if (dropping && e.detail) drop(e) }, true)

// ---- one menu at a time ------------------------------------------------------------------------------------------------
let menu: HTMLElement | null = null, menuOwner: HTMLElement | null = null
export const menuOpen = () => !!menu
/** The keyboard goes back to the button that opened the menu, unless it has already gone somewhere else. */
export function closeMenu({ back: home = true }: { back?: boolean } = {}): boolean {
  if (!menu) return false
  // (Safari takes the keyboard away from the menu when the mouse clicks in it, and gives it to nothing)
  const at = document.activeElement, had = home && (!at || at === document.body || menu.contains(at)), owner = menuOwner
  menu.remove(); menu = null; turns++; owner?.setAttribute('aria-expanded', 'false'); menuOwner = null
  if (had) owner?.focus({ preventScroll: true })
  return true
}
export function openMenu(owner: HTMLElement, ...kids: Kid[]): void {
  const same = menuOwner === owner; closeMenu(); if (same) return owner.focus({ preventScroll: true })
  menu = h('div', { class: 'menu', role: 'menu' }, ...kids); document.body.append(menu); menuOwner = owner; owner.setAttribute('aria-expanded', 'true')
  const r = owner.getBoundingClientRect(), w = menu.offsetWidth; menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 8)) + 'px'
  ;(menu.querySelector<HTMLElement>('button.on') ?? menu.querySelector('button'))?.focus({ preventScroll: true })
}
addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target as Node) && !menuOwner?.contains(e.target as Node)) closeMenu({ back: false }) }, true)
// in an open menu the arrows move between its choices; Tab leaves it and goes on from the button that opened it
addEventListener('keydown', (e) => {
  if (!menu || !menu.contains(document.activeElement)) return
  if (e.key === 'Tab') return void closeMenu()
  const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement as HTMLButtonElement), to = ({ ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key]
  if (to === undefined) return
  e.preventDefault(); e.stopPropagation(); items[(to + items.length) % items.length].focus()
}, true)

// ---- one dialog at a time ----------------------------------------------------------------------------------------------
let back: HTMLElement | null = null, atEnd: (() => void) | null = null
/** What there is to stop when the dialog that has just been opened is gone, however it goes: closed, or another one in its place. */
export function whenGone(fn: () => void): void { atEnd = fn }
function gone() { const fn = atEnd; atEnd = null; fn?.() }
export const modalOpen = () => !$('modalRoot').hidden
export function closeModal(): boolean { const root = $('modalRoot'); if (root.hidden) return false; turns++; gone(); $('app').inert = false; root.hidden = true; root.replaceChildren(); back?.focus?.({ preventScroll: true }); back = null; return true }
export function openModal(title: string, ...kids: Kid[]): HTMLElement {
  closeMenu(); turns++; gone(); const root = $('modalRoot'); if (root.hidden) back = document.activeElement as HTMLElement | null
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h1', { text: title }), ...kids)
  root.replaceChildren(box); root.hidden = false; $('app').inert = true;   // the page behind takes no keys and no clicks while the dialog is open
  (box.querySelector<HTMLElement>('.first, .foot .primary, button') ?? box).focus({ preventScroll: true }); return box
}
