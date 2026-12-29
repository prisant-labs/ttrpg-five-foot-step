// The editor's view that the lift starts from and ends at, and the overview's opening view, which frame.ts fits to the floor on a tall window. No page and no WebGL, so the tests can load it.
// Part of the Bird's-eye page (src/birdseye/).

/** The view as { ox, oy, zoom } when the lift can place a camera from it, else null, and then the overview opens (or the page hides) without a lift. The editor's own zoom lies between 5 and 128, so these wide limits never refuse
    a real view. Outside them the camera's distance or place overflows: a zoom of 1e-307 put it at an infinite height. */
export function usableView(v?: Loose) {
  if (!v) return null;
  const { ox, oy, zoom } = v;
  return [ox, oy, zoom].every(Number.isFinite) && zoom >= 0.01 && zoom <= 10000 && Math.abs(ox) <= 1e7 && Math.abs(oy) <= 1e7 ? { ox, oy, zoom } : null;
}

/** The overview's view: it looks at (x, y, z) from `dist` away, turned by yaw and tilted down by pitch. */
export interface Orbit { x: number; y: number; z: number; dist: number; yaw: number; pitch: number }
/** The part of the picture that the floor has to fit, from -1 to 1 across and from bottom to top. */
interface Frame { left: number; right: number; bottom: number; top: number }
const CLOSEST = 8; // of the opening view; the wheel goes closer
/** Where to look from so that every point is in a picture of this shape (`aspect` is width over height). Null when the view already shows them all: then
    nothing changes. Which windows it is used on is for frame.ts to say. The turn and tilt stay. The camera looks at the middle of the
    points from just far enough to hold them in `frame`, but not from closer than CLOSEST, so that a floor of one square does not fill the screen. `fov` is the camera's up-and-down angle in degrees. */
export function fitOpening(points: number[][], from: Orbit, aspect: number, fov: number, frame: Frame) {
  if (!(aspect > 0) || !points.length) return null;
  const { yaw, pitch } = from, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), tanV = Math.tan(fov * Math.PI / 360), tanH = tanV * aspect;
  let { x: tx, z: tz } = from;
  /** A point as [to the right, up, further than the point looked at]. */
  const seen = () => points.map(([px, py, pz]) => { const x = px - tx, y = py - from.y, z = pz - tz; return [x * sy - z * cy, -x * sp * cy + y * cp - z * sp * sy, -x * cp * cy - y * sp - z * cp * sy]; });
  if (seen().every(([r, u, f]) => from.dist + f > 0 && Math.abs(r) <= (from.dist + f) * tanH && Math.abs(u) <= (from.dist + f) * tanV)) return null;
  const { left, right, bottom, top } = frame;
  let dist = from.dist;
  for (let i = 0; i < 40; i++) {
    const at = seen();
    dist = Math.max(CLOSEST, ...at.map(([r, u, f]) => Math.max(r / (right * tanH), r / (left * tanH), u / (top * tanV), u / (bottom * tanV)) - f));
    const across = at.map(([r, , f]) => r / ((dist + f) * tanH)), up = at.map(([, u, f]) => u / ((dist + f) * tanV));
    const a = (Math.min(...across) + Math.max(...across) - left - right) / 2 * dist * tanH, b = (Math.min(...up) + Math.max(...up) - bottom - top) / 2 * dist * tanV / sp;
    tx += sy * a - cy * b; tz += -cy * a - sy * b;
  }
  dist = Math.max(CLOSEST, ...seen().map(([r, u, f]) => Math.max(r / (right * tanH), r / (left * tanH), u / (top * tanV), u / (bottom * tanV)) - f));
  return { x: tx, z: tz, dist };
}
