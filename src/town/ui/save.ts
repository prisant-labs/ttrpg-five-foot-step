// Saving a town to a file, and giving any file to the browser.
import * as T from '../core'
import { $, h, toast, openModal, closeModal } from './dom'
import { S, store } from './app'
import { button } from './card'
import { townPlatform } from '../../platform/town'
import type { SaveRequest } from '../../platform/types'

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '') || 'town'
/** Gives a file to the browser and says how it went. Resolves true when it is on its way to the downloads. */
export async function download(request: SaveRequest): Promise<boolean> {
  const got = await townPlatform.files.save(request)
  if (got.status === 'unavailable') openModal('The file was not saved', h('p', { text: 'This browser refused the download. Allow downloads for this page and try again. Your town is still open.' }), h('div', { class: 'foot' }, button('Close', closeModal, { class: 'primary' })))
  if (got.status === 'saved') toast(`Saved ${request.suggestedName} to your downloads.`)
  return got.status === 'saved'
}
export async function save(): Promise<boolean> {
  const doc = store.doc; let text = ''
  try { text = T.saveTown(doc) } catch { toast('This town is too large to save. Remove some trace pictures and save again.'); return false }
  const done = await download({ suggestedName: slug(doc.name) + '.town.json', mime: 'application/json', data: text })
  if (done && store.doc === doc) { S.dirty = false; $('btnSave').classList.remove('dirty') }
  return done
}
