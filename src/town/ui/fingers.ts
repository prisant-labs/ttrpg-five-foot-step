// Fingers on a surface. One finger is the hand; two fingers look around and never edit. The map uses this.
type Spot = [number, number]
type Finger = Pick<PointerEvent, 'pointerType' | 'pointerId'>
interface Pinch { d: number; m: Spot }
export function fingers() {
  const on = new Map<number, Spot>(); let last: Pinch | null = null      // `last` is where the two fingers were; it is kept until every finger is off, so that a leftover finger does nothing
  const two = (): Pinch => { const [a, b] = [...on.values()]; return { d: Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } }
  return {
    get pinching() { return !!last },
    get count() { return on.size },
    /** A finger lands. True when it makes two, and the surface must drop what the first one was doing. */
    down(e: Finger, p: Spot): boolean { if (e.pointerType !== 'touch') return false; on.set(e.pointerId, p); if (on.size < 2) return !!last; last = two(); return true },
    /** A finger moves. True while two fingers rule; look(times, middle, dx, dy) then says how the view changes. */
    move(e: Finger, p: Spot, look: (times: number, middle: Spot, dx: number, dy: number) => void): boolean { if (!on.has(e.pointerId)) return false; on.set(e.pointerId, p); if (!last) return false; if (on.size > 1) { const t = two(); look(t.d / last.d, t.m, t.m[0] - last.m[0], t.m[1] - last.m[1]); last = t } return true },
    /** A finger lifts. True when it belonged to a pinch. */
    up(e: Finger): boolean { if (!on.delete(e.pointerId)) return false; const was = !!last; if (!on.size) last = null; else if (was && on.size > 1) last = two(); return was },
  }
}
