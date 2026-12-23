// Canvases that are never on the screen themselves: parts of the map, stamps, textures. They are asked for as canvases of the processor and not of the
// graphics card, so that drawing into them costs the same on every machine and can be cut into small steps that really are small.
import type { Ctx } from './types'
export function makeCanvas(w: number, h: number): OffscreenCanvas {
  w = Math.max(1, w); h = Math.max(1, h)
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }) as object as OffscreenCanvas
  cv.getContext('2d', { willReadFrequently: true }); return cv
}
/** Gives the memory of canvases back at once. The browser would keep them for a long time, because to it a canvas looks like a very small object. */
export function free(...list: OffscreenCanvas[]) { for (const cv of list) cv.width = cv.height = 1 }
/** Lays `from` on a picture at (0, 0) and gives its memory back. */
export function pour(c: Ctx, from: OffscreenCanvas) { c.drawImage(from, 0, 0); free(from) }
