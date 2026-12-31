// What is being drawn at this moment, in a light version of the style's own colours: cheap enough for every frame, close enough that letting go is no surprise.
import { roundLine, evenly } from '../core/geometry'
import { ROADS, WALLS } from '../core/kinds'
import { outlineOf, brushLine } from '../core/shapes'
import { loopOf } from '../core/water'
import { toWorldSpace, rectOf, ringsPath } from './lay'
import type { Scene } from '../core/scene'
import type { Point } from '../core/types'
import type { Ctx, Draft, DrawView, Style } from './types'

const path = (c: Ctx, l: Point[], close?: boolean) => { c.beginPath(); l.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (l.length === 1) c.lineTo(l[0][0] + .01, l[0][1]); if (close) c.closePath() }
const thin = (p: Point[], d: number) => { const out = [p[0]]; for (const q of p) if (Math.hypot(q[0] - out.at(-1)![0], q[1] - out.at(-1)![1]) >= d) out.push(q); if (out.at(-1) !== p.at(-1)) out.push(p.at(-1)!); return out }
export function drawDraft(c: Ctx, d: Draft, scene: Scene, view: DrawView, st: Style) {
  const K = st.DRAFT, rect = rectOf(view, 30); c.save(); toWorldSpace(c, view); c.lineCap = c.lineJoin = 'round'
  if (d.points && d.straight) { c.lineJoin = 'miter'; c.miterLimit = 2.1 }
  const line = d.points ? (d.points.length < 2 || d.straight ? d.points : d.done || d.clicked ? roundLine(d.points, 4) : evenly(thin(d.points, 3), 4)) : null
  if (d.kind === 'road' && line) {
    const w = d.width ?? ROADS[d.road].width; path(c, line); c.strokeStyle = K.edge(d.road); c.lineWidth = w + 2; c.stroke(); c.strokeStyle = K.body(d.road); c.lineWidth = w; c.stroke(); const p = K.pattern?.(c, d.road, view); if (p) { c.strokeStyle = p; c.stroke() }
  } else if (d.kind === 'water' && line) {
    const w = d.width, wet = !scene.water.empty
    if (d.op === 'erase') { c.globalAlpha = .82; path(c, line); c.strokeStyle = K.land; c.lineWidth = w; c.stroke() } else {
      // no bank is drawn where there is water already, so the new water runs into the old from the first moment
      const loop = d.closed || !d.done ? loopOf(d.points, w, d.straight) : null, out = (deep: number) => { if (!wet) return; c.beginPath(); c.save(); ringsPath(c, scene.water.ringsAt(deep), rect); c.rect(rect[0] - 40, rect[1] - 40, rect[2] - rect[0] + 80, rect[3] - rect[1] + 80); c.restore(); c.clip('evenodd') }
      c.save(); out(0); for (const [col, m] of [[K.sand, 9], [K.bank, 3.4]] as [string, number][]) { path(c, line); c.strokeStyle = col; c.lineWidth = w + m; c.stroke(); if (loop) { path(c, loop, true); c.stroke() } } c.restore()
      c.save(); out(3.4); path(c, line); c.strokeStyle = c.fillStyle = K.water; c.lineWidth = w; c.stroke(); if (loop) { path(c, loop, true); c.fill() } c.restore()
    }
  } else if (d.kind === 'wall' && line) { path(c, d.points); c.strokeStyle = 'rgba(40,30,26,.6)'; c.lineWidth = WALLS[d.wall].width + 1; c.stroke(); c.strokeStyle = K.wall(d.wall); c.lineWidth = Math.max(WALLS[d.wall].width, 1 / view.scale); c.stroke() } else if ((d.kind === 'field' || d.kind === 'wood') && d.shape) {
    const s = d.shape; c.fillStyle = c.strokeStyle = d.kind === 'field' ? K.field(d.crop) : d.op === 'erase' ? 'rgba(150,170,100,.55)' : K.wood
    if (s.type === 'brush') { path(c, s.line.length < 2 ? s.line : brushLine(s)); c.lineWidth = s.width; c.stroke() } else { path(c, outlineOf(s), true); c.fill(); c.strokeStyle = 'rgba(60,48,30,.7)'; c.lineWidth = 1.6 / view.scale; c.stroke() }
  }
  c.restore()
}
