// Painted: one mark for each trade that shows from above, so that a shop, an inn and a house with the same roof are told apart.
// Drawn over the roof and the door, in feet, inside the small margin that a building's picture has. Ruins and towers look like nothing else already.
import { TAU } from '../core/geometry'
import { frame } from './painted-kit'
import type { BuiltBuilding } from '../core/scene'
import type { BuildingUse } from '../core/types'
import type { Ctx, DrawView } from './types'

const INK = 'rgba(36,24,20,.85)', SHADE = 'rgba(30,20,34,.38)'
const box = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h) }
const dot = (c: Ctx, x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }

const MARKS: Partial<Record<BuildingUse, (c: Ctx, b: BuiltBuilding, view: DrawView) => void>> = {
  // a striped awning over the door
  shop(c, b) {
    const d = b.door, wide = Math.min(13, (d.side === 'e' || d.side === 'w' ? b.depth : b.length) * .45)
    frame(c, d.x, d.y, d.angle, () => {
      box(c, .8, -wide / 2 + .8, 4.4, wide, SHADE)
      for (let i = 0, n = 7; i < n; i++) box(c, -.4, -wide / 2 + i * wide / n, 4.4, wide / n, i % 2 ? 'rgb(236,228,204)' : 'rgb(58,96,150)')
      box(c, 3.6, -wide / 2, .4, wide, 'rgba(30,30,50,.45)')
    })
  },
  // a hanging sign, large enough to see, at the corner of the door wall
  inn(c, b) { sign(c, b, 'rgb(172,52,40)') },
  tavern(c, b) {
    sign(c, b, 'rgb(58,112,70)')
    frame(c, b.door.x, b.door.y, b.door.angle, () => { for (const y of [-6.4, -9.2]) { dot(c, 2.3, y + .4, 1.45, SHADE); dot(c, 1.8, y, 1.45, 'rgb(138,98,62)'); c.strokeStyle = INK; c.lineWidth = .3; c.stroke(); dot(c, 1.8, y, .6, 'rgb(98,68,44)') } })
  },
  // the forge's broad black chimney, with embers in its mouth (kept small, or the roof would seem to be on fire)
  smithy(c, b) {
    frame(c, b.x, b.y, b.angle, () => {
      const q = Math.min(8, b.depth * .34), x = b.length / 2 - q * 1.5
      box(c, x - q / 2 + 1, -q / 2 + 1, q, q, SHADE); box(c, x - q / 2, -q / 2, q, q, 'rgb(52,46,48)')
      box(c, x - q * .3, -q * .3, q * .6, q * .6, 'rgb(20,16,18)'); box(c, x - q * .22, -q * .22, q * .44, q * .44, 'rgb(255,140,50)'); dot(c, x, 0, q * .1, 'rgb(255,226,140)')
      c.strokeStyle = 'rgb(128,116,112)'; c.lineWidth = .5; c.strokeRect(x - q / 2, -q / 2, q, q)
    })
  },
  // a water wheel against the end wall
  mill(c, b) {
    frame(c, b.x, b.y, b.angle, () => {
      const R = Math.min(9, b.depth * .42), x = -b.length / 2 - 4.6
      box(c, x + 1.4, -R + 1.2, 3.8, R * 2, SHADE); box(c, x, -R, 3.8, R * 2, 'rgb(122,88,56)')
      c.strokeStyle = INK; c.lineWidth = .7; c.strokeRect(x, -R, 3.8, R * 2)
      for (let i = 1; i < 7; i++) box(c, x - .5, -R + i * R * 2 / 7 - .4, 4.8, .8, 'rgb(72,50,34)')
      box(c, x + 3.6, -.8, 1.4, 1.6, 'rgb(58,52,50)')
    })
  },
  // a row of raised vents along the ridge
  granary(c, b) {
    frame(c, b.x, b.y, b.angle, () => {
      const q = Math.min(4.2, b.depth * .22)
      for (const t of [-.3, 0, .3]) { const x = t * b.length; box(c, x - q / 2 + .9, -q / 2 + .9, q, q, SHADE); box(c, x - q / 2, -q / 2, q, q, 'rgb(206,172,112)'); box(c, x - q / 2, -.35, q, .7, 'rgb(122,88,56)'); c.strokeStyle = INK; c.lineWidth = .35; c.strokeRect(x - q / 2, -q / 2, q, q) }
    })
  },
  // a bell turret in the middle of the ridge (the temple has a tower of its own)
  hall(c, b) {
    if (b.temple) return
    frame(c, b.x, b.y, b.angle, () => {
      const h = Math.min(5, b.depth * .17)
      box(c, -h + 1.6, -h + 1.6, h * 2, h * 2, SHADE); box(c, -h, -h, h * 2, h * 2, 'rgb(214,202,172)')
      c.fillStyle = 'rgb(96,132,120)'; c.beginPath(); c.moveTo(-h * .72, -h * .72); c.lineTo(h * .72, -h * .72); c.lineTo(0, 0); c.fill()
      c.fillStyle = 'rgb(132,168,150)'; c.beginPath(); c.moveTo(-h * .72, -h * .72); c.lineTo(-h * .72, h * .72); c.lineTo(0, 0); c.fill()
      c.fillStyle = 'rgb(62,96,90)'; c.beginPath(); c.moveTo(h * .72, -h * .72); c.lineTo(h * .72, h * .72); c.lineTo(-h * .72, h * .72); c.lineTo(0, 0); c.fill()
      dot(c, 0, 0, h * .24, 'rgb(236,196,84)'); c.strokeStyle = INK; c.lineWidth = .35; c.strokeRect(-h, -h, h * 2, h * 2)
    })
  },
}
function sign(c: Ctx, b: BuiltBuilding, col: string) {
  // far enough along the wall that the lamp's warm light does not wash out its colour
  frame(c, b.door.x, b.door.y, b.door.angle, () => {
    c.strokeStyle = INK; c.lineWidth = .7; c.beginPath(); c.moveTo(0, 14); c.lineTo(3, 14); c.stroke()
    box(c, 3.2, 11.4, 4.2, 7, SHADE); box(c, 2, 10.5, 4.2, 7, col); c.strokeStyle = 'rgb(244,226,170)'; c.lineWidth = .7; c.strokeRect(2.4, 10.9, 3.4, 6.2); dot(c, 4.1, 14, 1.15, 'rgb(244,226,170)')
  })
}
export function drawMarks(c: Ctx, b: BuiltBuilding, view: DrawView) { MARKS[b.use]?.(c, b, view) }
