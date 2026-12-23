// Pictures of single things, painted once for a zoom and then stamped into every part of the map they reach. A stamp sits on whole pixels of the map, so it
// looks the same whichever part of the map it is stamped into.
import { growBox } from '../core/geometry'
import { makeCanvas } from './canvas'
import type { Box, Point } from '../core/types'
import type { Ctx, DrawView } from './types'

/** One thing as a picture, with the pixel of the map that its corner stands on. */
export interface Stamp { cv: OffscreenCanvas; x: number; y: number; w: number; h: number }
/** The stamps of one zoom. */
interface Shelf { S: number; area: number; map: Map<string, Stamp> }
const books = new Map<string, Shelf[]>(), MOST = 1.2e7   // pixels kept for one style and zoom: 48 megabytes
/** book: the style's own set. box: the feet the drawing reaches. draw(c): paints in feet. */
export function stamp(book: string, key: string, box: Box, view: DrawView, draw: (g: Ctx) => void): Stamp {
  const S = view.scale * view.dpr; let shelf = books.get(book); if (!shelf) books.set(book, shelf = [])
  // the stamps of the last few zooms are kept, so that the small picture of the whole town and the squares on the screen do not push one another out
  let B = shelf.find((q) => q.S === S), p; if (!B || B.area > MOST) { B = { S, area: 0, map: new Map() }; if (!view.single) { shelf.splice(0, shelf.length, B, ...shelf.filter((q) => q.S !== S).slice(0, 2)) } }
  p = B.map.get(key); if (p) return p
  const b = growBox(box, 2 / view.scale), x = Math.floor(b[0] * S), y = Math.floor(b[1] * S), w = Math.ceil(b[2] * S) - x, h = Math.ceil(b[3] * S) - y, cv = makeCanvas(w, h), g = cv.getContext('2d')!
  g.setTransform(S, 0, 0, S, -x, -y); draw(g); B.area += w * h; p = { cv, x, y, w, h }; B.map.set(key, p); return p
}
export function put(c: Ctx, p: Stamp, view: DrawView) { const S = view.scale * view.dpr; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(p.cv, p.x - Math.round(view.originX * S), p.y - Math.round(view.originY * S)); c.restore() }
/** A pattern in pixels that stays with the map: neighbouring parts of the picture continue it. `size` is the side of its square. */
export function pixelPattern(c: Ctx, tile: OffscreenCanvas, size: number, view: DrawView) { const S = view.scale * view.dpr, m = (v: number) => -(((Math.round(v * S)) % size) + size) % size, p = c.createPattern(tile, 'repeat')!; p.setTransform(new DOMMatrix().translate(m(view.originX), m(view.originY))); return p }
/** Fills the whole part of the picture with a pattern of pixels, but only on the map itself. */
export function overlay(c: Ctx, pattern: CanvasPattern, view: DrawView, size: Point, alpha = 1, op: GlobalCompositeOperation = 'source-over') { c.save(); c.beginPath(); c.rect(0, 0, ...size); c.clip(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = pattern; c.globalAlpha = alpha; c.globalCompositeOperation = op; c.fillRect(0, 0, Math.ceil(view.width * view.dpr) + 1, Math.ceil(view.height * view.dpr) + 1); c.restore() }
