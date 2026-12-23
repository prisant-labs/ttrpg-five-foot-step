// A town as a small picture, drawn a few milliseconds at a time with the page free in between: a town of 300 houses takes two seconds.
import { drawTownSteps } from '../draw'
import type { Box, TownDocument } from '../core'
import { h } from './dom'

/** Lets the page do whatever waits: a click, a key, a frame. (A timer of zero is made to wait longer each time, and a picture takes some hundred of these.) */
const line = new MessageChannel(), waiting: (() => void)[] = []
line.port1.onmessage = () => waiting.shift()?.()
const rest = () => new Promise<void>((go) => { waiting.push(go); line.port2.postMessage(0) })

/** Draws the part `look` of a town, in feet, as large as fits in the canvas. False when `wanted` said no meanwhile; then the canvas was not touched. */
export async function drawPicture(cv: HTMLCanvasElement, doc: TownDocument, [x0, y0, x1, y1]: Box, wanted: () => boolean): Promise<boolean> {
  const { width, height } = cv, scale = Math.min(width / (x1 - x0), height / (y1 - y0)), pic = h('canvas', { width, height })
  const steps = drawTownSteps(pic.getContext('2d')!, { ...doc, traces: [] }, { scale, dpr: 1, originX: (x0 + x1 - width / scale) / 2, originY: (y0 + y1 - height / scale) / 2, width, height }, doc.style)
  for (let done = false; !done;) { for (const end = performance.now() + 10; !done && performance.now() < end;) done = !!steps.next().done; if (!done) await rest(); if (!wanted()) return false }
  cv.getContext('2d')!.drawImage(pic, 0, 0)
  return true
}
export const whole = ({ size: [w, h] }: TownDocument): Box => [0, 0, w, h]
/** The largest part of a town with these proportions that lies round a point and inside the map. `wide` is its width in feet, at most the whole map. */
export function around({ size: [w, h] }: TownDocument, [x, y]: readonly number[], wide: number, proportions: number): Box {
  const across = Math.min(wide, w, h * proportions), down = across / proportions, left = Math.max(0, Math.min(w - across, x - across / 2)), top = Math.max(0, Math.min(h - down, y - down / 2))
  return [left, top, left + across, top + down]
}
