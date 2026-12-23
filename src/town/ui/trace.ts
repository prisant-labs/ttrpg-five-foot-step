// The Trace panel: pictures laid over the map to draw by. They live in the town's own data and in this browser. Nothing is sent anywhere.
import * as T from '../core'
import { h, icon, toast } from './dom'
import { townPlatform } from '../../platform/town'
import type { Attrs, IconName, Kid } from './dom'
import type { PictureFile } from '../../platform/types'
import { S, store, A, select } from './app'
import { button, slider } from './card'

const traceById = (id: string) => store.doc.traces.find((t) => t.id === id)
/** The one trace picture that is selected. */
export const picked = (): T.Trace | null => S.sel.length === 1 && S.sel[0].list === 'traces' ? traceById(S.sel[0].id) ?? null : null

/** Lays a picture in the middle of what is on the screen, on top of the others. */
function addPicture({ src, name, pixels }: { src: string; name: string; pixels: [number, number] }) {
  const v = A.town.view, [x, y] = A.town.toMap(v.width / 2, v.height / 2), aspect = pixels[0] / pixels[1], wide = Math.min(v.width / v.scale * .55, v.height / v.scale * .7 * aspect)
  const step = store.doc.traces.length * 24; let id = ''
  store.edit('Add a trace picture', (e) => { id = e.newId('trace'); e.add('traces', { id, ...T.newTrace(src, pixels, x + step, y + step, Math.max(40 * Math.min(1, aspect), wide), name.slice(0, 60)) }) })
  select([{ list: 'traces', id }])
}
/** From this many letters of pictures on, the page says that the town has become large. */
export const LARGE = 40e6
/** How much the trace pictures add to the town file, in letters (which are bytes in a file). */
export const picturesWeigh = () => store.doc.traces.reduce((n, t) => n + t.src.length, 0)
/** The canvas as text, kept small: WebP where the browser can write it (Safari gives a PNG back), or else JPEG. Only a see-through picture is then kept as a PNG. */
function compact(cv: HTMLCanvasElement, c: CanvasRenderingContext2D) {
  const webp = cv.toDataURL('image/webp', .86); if (webp.startsWith('data:image/webp')) return webp
  const d = c.getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return cv.toDataURL('image/png')
  return cv.toDataURL('image/jpeg', .88)
}
const STRIP = 40      // a picture whose long side is more than this many times its short side is not a map to draw by
/** Reads a picture from the computer. Very large ones are made smaller, so that the page stays quick. */
export async function addFile(file: PictureFile): Promise<void> {
  if ('failed' in file) return toast(`${file.name} could not be read as a picture.`)
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.mime)) return toast(`${file.name} is not a picture this can read. Use a PNG, JPEG, WebP or GIF file.`)
  try {
    const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mime })), img = new Image(); img.src = url
    try { await img.decode() } finally { URL.revokeObjectURL(url) }
    const long = Math.max(img.naturalWidth, img.naturalHeight), short = Math.min(img.naturalWidth, img.naturalHeight)
    if (long > STRIP * short) return toast(`${file.name} is too long and thin to trace. Its long side is over ${STRIP} times its short\u00a0side.`)
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), ht = Math.max(1, Math.round(img.naturalHeight * k))
    const cv = document.createElement('canvas'); cv.width = w; cv.height = ht; const c = cv.getContext('2d')!; c.drawImage(img, 0, 0, w, ht)
    addPicture({ src: compact(cv, c), name: file.name.replace(/\.[^.]+$/, ''), pixels: [w, ht] })
  } catch { toast(`${file.name} could not be read as a picture.`) }
}
function patch(t: T.Trace, label: string, change: Partial<T.Trace>) { T.changeItem(store, 'traces', t.id, change, label) }
/** The fewest and the most feet that the line from a to b may be given: the picture's sides must stay between 1 and 100,000 feet, which a town file holds. */
function sizeRange(t: T.Trace, a: T.Point, b: T.Point) {
  const line = Math.hypot(b[0] - a[0], b[1] - a[1])
  return [Math.max(1, Math.ceil(line / Math.min(t.length, t.depth))), Math.max(1, Math.floor(line * 1e5 / Math.max(t.length, t.depth)))]
}
function reorder(id: string, by: number) {
  const i = store.doc.traces.findIndex((t) => t.id === id), j = i + by
  if (j < 0 || j >= store.doc.traces.length) return
  store.edit('Reorder the pictures', (e) => { const t = e.get('traces', id)!; e.remove('traces', id); e.add('traces', t, j) })
}
const tool = (ic: IconName, label: string, onclick: () => void, attrs: Attrs = {}) => h('button', { type: 'button', title: label, 'aria-label': label, onclick, ...attrs }, icon(ic))

function line(t: T.Trace, i: number, n: number) {
  const on = picked()?.id === t.id, row = h('div', { class: 'trace' + (on ? ' on' : ''), 'data-trace': t.id })
  const state = [t.hidden ? 'Hidden' : 'Showing', t.locked ? 'locked' : null].filter(Boolean).join(', ')
  row.append(h('div', { class: 'top' }, h('img', { src: t.src, alt: '' }), h('button', { type: 'button', class: 'name', onclick: () => select([{ list: 'traces', id: t.id }]) }, h('span', { text: t.name }), h('small', { text: state }))),
    h('div', { class: 'tools' },
      tool(t.hidden ? 'eyeoff' : 'eye', t.hidden ? 'Show' : 'Hide', () => patch(t, t.hidden ? 'Show a picture' : 'Hide a picture', { hidden: t.hidden ? undefined : true }), { 'data-do': 'hide', 'aria-pressed': t.hidden ? 'true' : 'false', class: t.hidden ? 'on' : '' }),
      tool(t.locked ? 'lock' : 'unlock', t.locked ? 'Unlock' : 'Lock in place', () => patch(t, t.locked ? 'Unlock a picture' : 'Lock a picture', { locked: t.locked ? undefined : true }), { 'data-do': 'lock', 'aria-pressed': t.locked ? 'true' : 'false', class: t.locked ? 'on' : '' }),
      tool('up', 'Move above the next picture', () => reorder(t.id, 1), { 'data-do': 'up', disabled: i === n - 1 }),
      tool('down', 'Move below the next picture', () => reorder(t.id, -1), { 'data-do': 'down', disabled: i === 0 }),
      tool('bin', 'Remove', () => store.edit('Remove a picture', (e) => e.remove('traces', t.id)), { 'data-do': 'remove' })),
    slider('Shows', { min: 5, max: 100, step: 5, value: Math.round(t.opacity * 100), unit: '%', name: 'opacity-' + t.id, preview: (v) => { const now = traceById(t.id); if (now) A.town.drag([{ list: 'traces', item: { ...now, opacity: v / 100 } }]) }, commit: (v) => { patch(t, 'Change how strongly a picture shows', { opacity: v / 100 }); A.town.drop() } }))
  if (on && t.locked) row.append(h('p', { class: 'hint', text: 'Locked. The mouse passes through it to the map.' }))
  if (on && !t.locked) {
    const setting = S.trueSize?.id === t.id
    row.append(h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Turned' }), h('input', { type: 'number', value: Math.round(t.angle), 'aria-label': 'Turned', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; if (v !== '') store.edit('Turn a picture', (ed) => ed.put('traces', T.turnedTo('traces', t, +v))) } }), h('output', { text: '°' })),
      h('div', { class: 'row' }, h('span', { class: 'lab', text: 'Size' }), h('span', { class: 'hint', style: 'margin:0', text: `${Math.round(t.length)} by ${Math.round(t.depth)} ft` })))
    if (!setting) row.append(h('div', { class: 'acts' }, button('Set true size', () => { if (t.hidden) return toast('Show the picture first.'); S.trueSize = { id: t.id }; A.render(); A.redraw() }, { id: 'trueSize' })))
    else if (!S.trueSize?.b) row.append(h('p', { class: 'warn', text: 'Drag along a distance you know on the picture.' }), h('div', { class: 'acts' }, button('Cancel', () => { S.trueSize = null; A.render(); A.redraw() })))
    else {
      const input = h('input', { type: 'number', id: 'trueFeet', min: 1, placeholder: 'feet', 'aria-label': 'How many feet is that line', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') apply() } })
      const apply = () => { const feet = +input.value; if (!(feet > 0)) return toast('Type how many feet the line is.'); const now = traceById(t.id), a = S.trueSize?.a, b = S.trueSize?.b; if (!now || !a || !b) return
        const [lo, hi] = sizeRange(now, a, b)
        if (feet < lo || feet > hi) return toast(`For that line, type a number of feet from ${lo.toLocaleString('en-US')} to ${hi.toLocaleString('en-US')}.`)
        const next = T.scaleTrace(now, a, b, feet); S.trueSize = null; store.edit('Set the true size of a picture', (e) => e.put('traces', next)); A.render(); A.redraw(); toast(`Done. That line is now ${feet} feet on the map.`) }
      row.append(h('p', { class: 'warn', text: 'How many feet is the line you drew?' }), h('div', { class: 'row' }, input, button('Set', apply, { class: 'primary', id: 'trueApply' }), button('Cancel', () => { S.trueSize = null; A.render(); A.redraw() })))
      setTimeout(() => input.focus({ preventScroll: true }), 0)
    }
  }
  return row
}

async function choosePictures() { for (const f of await townPlatform.files.pickPictures()) await addFile(f) }

export function tracePanel(): Kid[] {
  const list = store.doc.traces, n = list.length
  return [
    h('section', {}, h('h2', {}, icon('trace'), 'Trace'), h('p', { class: 'how', text: 'Lay pictures over the map and draw by them. Drag a picture to move it. Use its handles to resize and turn it.' }),
      h('div', { class: 'acts' }, button('Add a picture from this computer', () => void choosePictures(), { id: 'addPicture', class: 'block primary' })),
      h('p', { class: 'hint', text: 'Your pictures stay in this browser and in the town files you save. They are never sent anywhere.' })),
    h('section', {}, h('h3', { text: n ? `Pictures on the trace layer (${n})` : 'No pictures yet' }), list.map((t, i) => line(t, i, n)).reverse(), n > 1 ? h('p', { class: 'hint', text: 'The picture at the top of this list lies on top of the others.' }) : ''),
  ]
}
