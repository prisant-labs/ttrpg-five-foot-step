// A town as the browser keeps it: the text of a town file, in which each trace picture is only named, and the pictures beside it.
// Moving a barrel then writes a small text again, and not the megabytes of every picture.
import { loadTown, saveTown } from '../core'
import type { TownDocument, Trace } from '../core'

export interface Packed { text: string; pictures: Record<string, string> }

/** A name for a picture that follows from what is in it: its length and a 53-bit checksum. The same picture gets the same name in every town. */
export function checksum(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return s.length.toString(36) + '-' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
const keys = new WeakMap<Trace, string>()
const keyOf = (t: Trace): string => { let k = keys.get(t); if (!k) keys.set(t, k = checksum(t.src)); return k }

export function pack(doc: TownDocument): Packed {
  const pictures: Record<string, string> = {}
  const traces = doc.traces.map((t) => { const key = keyOf(t); pictures[key] = t.src; return { ...t, src: 'picture:' + key } })
  return { text: saveTown({ ...doc, traces }), pictures }
}
/** The kept text with its pictures put back: the text of a town file. It does not have to be a town that this version can open.
 *  (The text is searched and not parsed: inside a name every quotation mark has a backslash before it, so this pattern stands only where a picture is named.
 *  A picture that another program wrote may hold a line break or a quotation mark, so it goes in as JSON writes it.) */
export function asFile(text: string, pictures: Record<string, string>, emptyFrame: string, lose = () => {}): string {
  return text.replace(/"src":"picture:([0-9a-z]+-[0-9a-z]+)"/g, (_, key: string) => { const src = Object.hasOwn(pictures, key) ? pictures[key] : null; if (src === null) lose(); return '"src":' + JSON.stringify(src ?? emptyFrame) })
}
/** The town again. A picture that is not there becomes the empty frame, so that a lost picture never keeps a town from opening. `lost` counts them. */
export function unpack(text: string, pictures: Record<string, string>, emptyFrame: string): { doc: TownDocument; lost: number } {
  let lost = 0
  return { doc: loadTown(asFile(text, pictures, emptyFrame, () => { lost++ })), lost }
}
