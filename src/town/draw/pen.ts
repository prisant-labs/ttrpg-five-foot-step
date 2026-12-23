// The part of the object pen that all styles share: it turns every solid into a prism, a ball or a flat piece, and leaves the drawing of those to the style.
// A style gives: prism(base, z0, z1, colour, { top, round, planks, band }), where base is a ring of [x, y] in feet of the map and top a smaller ring (or one
// point) for a roof; piece(points, colour, { first }), pole(p, q, width, colour), ball(x, y, z, r, colour), ground(ring, colour, alpha, z), glow(x, y, z, r).
import { TAU, rad, stream } from '../core/geometry'
import type { Point } from '../core/types'
import type { ObjectPen, Point3, PrismMore, Rgb, StylePen } from './types'

export function makePen(o: { id: string; x: number; y: number; angle: number; scale?: number }, style: StylePen): ObjectPen {
  const a = rad(o.angle), ca = Math.cos(a), sa = Math.sin(a), S = o.scale ?? 1, r = stream('object:' + o.id)
  const W = (u: number, v: number): Point => [o.x + (u * ca - v * sa) * S, o.y + (u * sa + v * ca) * S], W3 = ([u, v, z]: Point3): Point3 => { const p = W(u, v); return [p[0], p[1], z * S] }
  const ringOf = (u: number, v: number, ru: number, rv: number, n: number) => Array.from({ length: n }, (_, i) => { const t = i / n * TAU; return W(u + Math.cos(t) * ru, v + Math.sin(t) * rv) })
  const rectOf = (u: number, v: number, l: number, d: number, ang = 0) => { const t = rad(ang), c = Math.cos(t), s = Math.sin(t); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => W(u + i * l / 2 * c - j * d / 2 * s, v + i * l / 2 * s + j * d / 2 * c)) }
  const shade = (c: Rgb, f: number) => c.map((q) => Math.min(255, q * f)), P = (base: Point[], z0: number, z1: number, col: Rgb, more: PrismMore = {}) => style.prism(base, z0 * S, z1 * S, col, more), N = (rr: number) => Math.max(8, Math.min(20, Math.round(7 + rr * 1.3)))
  const k: ObjectPen = {
    r, W,
    box: (u, v, l, d, z0, z1, col, ang = 0, planks = false) => P(rectOf(u, v, l, d, ang), z0, z1, col, { planks }),
    drum: (u, v, R, z0, z1, col, band = null) => P(ringOf(u, v, R, R, N(R)), z0, z1, col, { round: true, band }),
    cone: (u, v, R, z0, z1, col) => P(ringOf(u, v, R, R, N(R)), z0, z1, col, { round: true, top: [W(u, v)] }),
    pyramid: (u, v, l, d, z0, z1, col) => P(rectOf(u, v, l, d), z0, z1, col, { top: [W(u, v)] }),
    gable: (u, v, l, d, z0, z1, col, ang = 0) => { const t = rad(ang), h = l / 2 - .1; P(rectOf(u, v, l, d, ang), z0, z1, col, { top: [W(u - h * Math.cos(t), v - h * Math.sin(t)), W(u + h * Math.cos(t), v + h * Math.sin(t))] }) },
    dome: (u, v, R, z0, z1, col) => { P(ringOf(u, v, R, R, N(R)), z0, z0 + (z1 - z0) * .55, col, { round: true, top: ringOf(u, v, R * .84, R * .84, N(R)) }); P(ringOf(u, v, R * .84, R * .84, N(R)), z0 + (z1 - z0) * .55, z1, shade(col, 1.06), { round: true, top: ringOf(u, v, R * .3, R * .3, N(R)) }) },
    mound: (u, v, ru, rv, h, col) => P(ringOf(u, v, ru, rv, 14).map(([x, y]): Point => [x + (r() - .5) * S, y + (r() - .5) * S]), 0, h, col, { round: true, top: ringOf(u, v, ru * .35, rv * .35, 14) }),
    rock: (u, v, s, h, col) => { const n = 6, t = r() * TAU; const at = (f: number) => Array.from({ length: n }, (_, i) => { const q = t + i / n * TAU; return W(u + Math.cos(q) * s * f, v + Math.sin(q) * s * f * .85) }); P(at(1), 0, h, col, { top: at(.6) }) },
    hull: (rim, keel, col) => { style.prism(keel.map(([u, v]) => W(u, v)), 0, rim[0][2] * S, col, { top: rim.map(([u, v]) => W(u, v)), open: true }) },
    pole: (p, q, w, col) => style.pole(W3(p), W3(q), w * S, col),
    log: (u0, u1, v, z, R, col) => style.pole(W3([u0, v, z]), W3([u1, v, z]), R * 2 * S, col, true),
    sheet: (pts, col, casts = 0) => style.piece(pts.map(W3), col, casts),
    board: ([u, v, z], l, h, ang, col) => { const t = rad(ang), c = Math.cos(t), s = Math.sin(t); style.prism([W(u - s * .15, v + c * .15), W(u + c * l - s * .15, v + s * l + c * .15), W(u + c * l + s * .15, v + s * l - c * .15), W(u + s * .15, v - c * .15)], z * S, (z + h) * S, col, {}) },
    ball: (u, v, z, R, col) => { const [x, y] = W(u, v); style.ball(x, y, z * S, R * S, col) },
    dot: (u, v, z, R, col) => { const [x, y] = W(u, v); style.dot(x, y, z * S, R * S, col) },
    flat: (pts, col, alpha = 1, z = 0) => style.ground(pts.map(([u, v]) => W(u, v)), col, alpha, z * S),
    disc: (u, v, R, col, alpha = 1, z = 0) => style.ground(ringOf(u, v, R, R, 20), col, alpha, z * S),
    ring: (u, v, R, w, col, z = 0) => style.loop(ringOf(u, v, R, R, 18), w * S, col, z * S),
    water: (u, v, R, z, deep = false) => style.water(ringOf(u, v, R, R, 20), z * S, deep),
    foam: (u, v, R) => { const [x, y] = W(u, v); style.foam(x, y, R * S) },
    spray: (u, v, z, R) => { for (let i = 0; i < 9; i++) { const t = i / 9 * TAU; style.dot(...W(u + Math.cos(t) * R * .5, v + Math.sin(t) * R * .5), (z - 1 - (i % 3) * .8) * S, .3 * S, [244, 250, 250]) } },
    glow: (u, v, z, R) => { const [x, y] = W(u, v); style.glow(x, y, z * S, R * S) },
    deck: (u, v, l, d, z, col) => P(rectOf(u, v, l, d), z - .6, z, col, { planks: true }),
    battlements: (u, v, l, d, z, col) => { const step = 3; for (let t = -l / 2 + .8; t <= l / 2 - .7; t += step) for (const s of [-1, 1]) k.box(u + t, v + s * (d / 2 - .6), 1.6, 1.2, z, z + 2, shade(col, 1.08)); for (let t = -d / 2 + 3.6; t <= d / 2 - 3; t += step) for (const s of [-1, 1]) k.box(u + s * (l / 2 - .6), v + t, 1.2, 1.6, z, z + 2, shade(col, 1.08)) },
    arch: (u, v, w, h, col) => { const pts: Point3[] = [[u - w / 2, v, 0], [u - w / 2, v, h * .6]]; for (let i = 1; i < 6; i++) { const t = Math.PI * (1 - i / 6); pts.push([u + Math.cos(t) * w / 2, v, h * .6 + Math.sin(t) * h * .4]) } pts.push([u + w / 2, v, h * .6], [u + w / 2, v, 0]); style.piece(pts.map(W3), col, 0) },
    drumSide: (u, v, R, w, col) => style.wheel(W(u, v), [ca, sa], R * S, w * S, col, 0),
    wheelUp: (u, v, R, w, col) => style.wheel(W(u, v), [ca, sa], R * S, w * S, col, 1),
  }
  return k
}
