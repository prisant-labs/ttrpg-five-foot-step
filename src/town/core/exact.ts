// Sines, angles and lengths that come out the same, to the last digit, in every browser.
//
// JavaScript lets each browser work out Math.sin, Math.cos, Math.atan2 and Math.hypot its own way, and they do differ in the last digit. For drawing that is
// nothing. But the town generator decides thousands of times whether something fits, and one such digit can move a house. Then the same seed would give one
// town in Chrome and another in Safari. Adding, multiplying, dividing and Math.sqrt are the same everywhere by the rules of the language, so these use only those.
// They are used by the town generator and by the parts of the core that it builds on. They agree with the built-in ones to about fifteen digits.

const HALF = Math.PI / 2
/** The rest of pi/2 that does not fit in one number, so that a turn or two loses nothing. */
const HALF_REST = 6.123233995736766e-17

/** The sine of an angle of at most pi/4 (its series, until the terms are too small to count). */
const small = (r: number) => { const z = r * r; return r * (1 - z / 6 * (1 - z / 20 * (1 - z / 42 * (1 - z / 72 * (1 - z / 110 * (1 - z / 156 * (1 - z / 210 * (1 - z / 272)))))))) }
/** The cosine of the same. */
const large = (r: number) => { const z = r * r; return 1 - z / 2 * (1 - z / 12 * (1 - z / 30 * (1 - z / 56 * (1 - z / 90 * (1 - z / 132 * (1 - z / 182 * (1 - z / 240 * (1 - z / 306)))))))) }
function turn(a: number, ahead: number): number {
  const k = Math.round(a / HALF), r = (a - k * HALF) - k * HALF_REST, q = (((k + ahead) % 4) + 4) % 4
  return q === 0 ? small(r) : q === 1 ? large(r) : q === 2 ? -small(r) : -large(r)
}
export const sin = (a: number) => turn(a, 0)
export const cos = (a: number) => turn(a, 1)

/** The angle whose tangent is t, for t from 0 to 1: the angle is halved twice, and then its series is short. */
function arc(t: number): number {
  const a = t / (1 + Math.sqrt(1 + t * t)), b = a / (1 + Math.sqrt(1 + a * a)), z = b * b
  let sum = 0; for (let n = 23; n >= 1; n -= 2) sum = 1 / n - z * sum
  return 4 * b * sum
}
export function atan2(y: number, x: number): number {
  const u = Math.abs(x), v = Math.abs(y); if (!u && !v) return 0
  const first = v <= u ? arc(v / u) : HALF - arc(u / v), a = x < 0 ? Math.PI - first : first
  return y < 0 ? -a : a
}
/** The length of a step of x and y. These are the very steps that Chrome and Node take, with each number as a share of the greater one. So the pinned looks
 *  of saved towns stay as they were, and other browsers now agree with them. */
export function hypot(x: number, y: number): number {
  const u = Math.abs(x), v = Math.abs(y), most = u > v ? u : v; if (!most) return most
  const a = u / most, b = v / most
  return Math.sqrt(a * a + b * b) * most
}
