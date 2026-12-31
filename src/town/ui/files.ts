// Town files and pictures of the map: what goes out to the computer and what comes in from it.
import * as T from '../core'
import { h, toast, openModal, closeModal, called } from './dom'
import { store, larkweir } from './app'
import { button } from './card'
import { download, slug } from './save'
import { keeper, leave, showTown } from './towns'
import { drawTown } from '../draw'
import { townPlatform } from '../../platform/town'
import type { OpenedFile } from '../../platform/types'

export function savePicture(): void {
  toast('Making the picture…')
  setTimeout(() => {
    const doc = store.doc, [w, hh] = doc.size, scale = Math.min(2, 4096 / Math.max(w, hh)), cv = h('canvas', { width: Math.round(w * scale), height: Math.round(hh * scale) })
    drawTown(cv.getContext('2d')!, doc, { scale: 1, dpr: scale, originX: 0, originY: 0, width: w, height: hh }, doc.style, { names: true })
    cv.toBlob((b) => { if (!b) return toast('The browser could not make the picture.'); void b.arrayBuffer().then((bytes) => download({ suggestedName: slug(doc.name) + '.png', mime: 'image/png', data: new Uint8Array(bytes) })) }, 'image/png')
  }, 30)
}
/** The empty town of the New town window. */
export const newTown = () => leave(() => { showTown(T.newTown({ name: 'New town', size: [1400, 875] })); keeper.begin(); toast('A blank canvas. Draw a road or some water to begin.') })
export const openSample = () => leave(() => { showTown(larkweir()); keeper.begin() })
export async function pickFile(): Promise<void> { const file = await townPlatform.files.open(); if (file) openFile(file) }
export function openFile(file: OpenedFile): void {
  let doc: T.TownDocument
  // there is no limit on the size: whatever Save can write must open again, and a town with many trace pictures is large
  try { if ('failed' in file) throw new Error('not read'); doc = T.loadTown(file.text) }
  catch (e) { openModal('That file did not open', h('p', { text: e instanceof T.TownFileError ? e.message : 'The file could not be read. Nothing was changed.' }), h('div', { class: 'foot' }, button('Close', closeModal, { class: 'primary' }))); return }
  void leave(() => { showTown(doc); keeper.begin(); toast(`Opened ${called(doc.name)}.`) })
}

export function openKeys(): void {
  const rows = [['Select, Measure, Erase', 'V, T, X'], ['Road, Water, Building, Woods, Field', '1 to 5'], ['Objects, Trace', 'O, I'], ['Turn what is selected', 'R'], ['Undo, redo', 'Ctrl+Z, Ctrl+Y'], ['Copy, paste, duplicate', 'Ctrl+C, V, D'], ['Delete', 'Delete'], ['Move by 1 foot, or 10', 'Arrows, Shift+Arrows'], ['Grid', 'G'], ['Zoom, fit', '+, -, 0'], ['Finish a road or shape', 'Enter'], ['Curved or straight, for roads and water', 'C'], ['Step back', 'Escape'], ['Save to a file, open a file', 'Ctrl+S, Ctrl+O']]
  openModal('Keys', h('ul', {}, rows.map(([a, b]) => h('li', {}, a + ': ', h('strong', { text: b })))), h('div', { class: 'foot' }, button('Close', closeModal, { class: 'primary' })))
}
