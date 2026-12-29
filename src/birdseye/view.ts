// The editor's view that the lift starts from and ends at. No page and no WebGL, so tests/birdseye-light.test.ts can load it.
// Part of the Bird's-eye page (src/birdseye/).

/** The view as { ox, oy, zoom } when the lift can place a camera from it, else null, and then the overview opens (or the page hides) without a lift. The editor's own zoom lies between 5 and 128, so these wide limits never refuse
    a real view. Outside them the camera's distance or place overflows: a zoom of 1e-307 put it at an infinite height. */
export function usableView(v?: Loose) {
  if (!v) return null;
  const { ox, oy, zoom } = v;
  return [ox, oy, zoom].every(Number.isFinite) && zoom >= 0.01 && zoom <= 10000 && Math.abs(ox) <= 1e7 && Math.abs(oy) <= 1e7 ? { ox, oy, zoom } : null;
}
