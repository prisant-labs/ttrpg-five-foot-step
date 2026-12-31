// The library pictures. Each is drawn once for each style, a few at a time, so that opening a long list never stops the page.
import * as T from '../core'
import { h } from './dom'
import { store } from './app'
import { drawThumb, drawTown } from '../draw'
import type { Kinds } from '../draw'

type Draw = (canvas: HTMLCanvasElement) => void
const cache = new Map<string, { src: HTMLCanvasElement; sig: string }>(), queue: { el: HTMLCanvasElement; key: string; draw: Draw; sig: string }[] = []
let busy = false
function paint(el: HTMLCanvasElement, key: string, draw: Draw, sig: string) {
  const had = cache.get(key); let src = had?.src
  if (!src || had!.sig !== sig) { src = document.createElement('canvas'); src.width = el.width; src.height = el.height; draw(src); cache.set(key, { src, sig }) }
  el.getContext('2d')!.drawImage(src, 0, 0, el.width, el.height); el.dataset.drawn = '1'
}
function work() {
  const end = performance.now() + 10
  while (queue.length && performance.now() < end) { const q = queue.shift()!; if (q.el.isConnected) paint(q.el, q.key, q.draw, q.sig) }
  if (queue.length) setTimeout(work, 0); else busy = false
}
/** A picture that is drawn when there is time. `sig` stands for what is in it, when that can change: a new one takes the place of the old picture. */
export function lazy(w: number, hh: number, key: string, draw: Draw, sig = '') {
  const el = h('canvas', { width: w, height: hh })
  if (cache.get(key)?.sig === sig) paint(el, key, draw, sig); else { queue.push({ el, key, draw, sig }); if (!busy) { busy = true; setTimeout(work, 0) } }
  return el
}
export const thumb = (list: keyof Kinds, kind: string, size = 156, style: T.StyleId = store.doc.style) => lazy(size, size, `${style}|${list}|${kind}|${size}`, (c) => { drawThumb(c, list, kind as Kinds[typeof list], style) })

// Roads and waters are all drawn at the same scale, so that the difference in size is what the eye sees first. A wagon or a boat stands on each as a ruler.
export function sample(list: 'roads' | 'waters', kind: string, style: T.StyleId = store.doc.style) {
  const W = 488, H = list === 'roads' ? 144 : 190
  return lazy(W, H, `${style}|sample|${list}|${kind}`, (cv) => {
    const feet = list === 'roads' ? 36 : 104, scale = H / feet, wide = W / scale, mid = 300
    const town = T.newTown({ size: [600, 600] }), line: T.Point[] = [[mid - wide, mid], [mid + wide, mid]]
    if (list === 'roads') {
      town.roads.push({ id: 'r', kind: kind as T.RoadKind, line })
      if (kind !== 'path') town.objects.push({ id: 'w', kind: 'wagon', x: mid + 18, y: mid + (kind === 'highway' ? -6 : kind === 'street' ? -3.5 : 0), angle: 0, scale: 1 })
    } else {
      town.waters.push({ id: 'r', op: 'add', line, width: T.WATERS[kind as T.WaterKind].width })
      town.objects.push({ id: 'w', kind: 'rowing-boat', x: mid + 24, y: mid, angle: 6, scale: 1 })
    }
    drawTown(cv.getContext('2d')!, town, { scale, dpr: 1, single: true, originX: mid - wide / 2, originY: mid - feet / 2, width: W, height: H }, style)
  })
}
/** A small piece of the sample town itself, for the style menu and the setting cards. */
export function crop(key: string, doc: T.TownDocument, style: T.StyleId, cx: number, cy: number, wide: number, w = 192, hh = 128) {
  return lazy(w, hh, `${style}|crop|${key}`, (cv) => { const scale = w / wide; drawTown(cv.getContext('2d')!, doc, { scale, dpr: 1, single: true, originX: cx - wide / 2, originY: cy - hh / scale / 2, width: w, height: hh }, style) })
}
