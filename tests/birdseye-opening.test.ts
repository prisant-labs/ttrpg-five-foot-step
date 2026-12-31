import { describe, expect, it } from "vitest";
import { fitOpening, type Orbit } from "../src/birdseye/view";

// The overview's opening view, fitted to the floor on a window narrower than it is high (a phone held upright). Which windows is for frame.ts; e2e/birdseye-smoke.cjs checks that.
const FOV = 70, FRAME = { left: -0.92, right: 0.92, bottom: -0.82, top: 0.82 };
/** The four corners of a floor from (x0, z0) to (x1, z1). */
const floor = (x0: number, z0: number, x1: number, z1: number) => [[x0, 0, z0], [x1, 0, z0], [x0, 0, z1], [x1, 0, z1]];
/** The view that the page opens a map of this size with (loadMap in src/birdseye/build.ts). */
const opening = (width: number, height: number): Orbit => ({ x: width / 2, y: 0, z: height / 2, dist: Math.max(width, height) * 1.15, yaw: -0.7, pitch: 0.9 });
/** Where a point shows, from -1 to 1 across and from bottom to top, as three.js draws it with lookAt. */
function shown([px, py, pz]: number[], o: Orbit, aspect: number) {
  const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), v = [px - o.x - o.dist * cp * cy, py - o.y - o.dist * sp, pz - o.z - o.dist * cp * sy];
  const along = (a: number[]) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], deep = along([-cp * cy, -sp, -cp * sy]), tan = Math.tan(FOV * Math.PI / 360);
  return [along([sy, 0, -cy]) / deep / (tan * aspect), along([-sp * cy, cp, -sp * sy]) / deep / tan];
}
const reach = (points: number[][], o: Orbit, aspect: number) => Math.max(...points.flatMap((p) => shown(p, o, aspect).map(Math.abs)));

describe("the overview's opening view on a tall window", () => {
  const corner = floor(1, 1, 9, 8), from = opening(30, 30);

  it("shows a room near a corner of the grid whole, which the plain view does not", () => {
    for (const aspect of [0.3, 0.41, 0.6]) {
      expect(reach(corner, from, aspect)).toBeGreaterThan(1);
      const fit = fitOpening(corner, from, aspect, FOV, FRAME)!, to = { ...from, ...fit };
      for (const p of corner) {
        const [x, y] = shown(p, to, aspect);
        expect(Math.abs(x)).toBeLessThanOrEqual(0.9201);
        expect(Math.abs(y)).toBeLessThanOrEqual(0.8201);
      }
      // and close enough that only a small margin is left
      expect(Math.max(...corner.map((p) => Math.abs(shown(p, to, aspect)[0])))).toBeCloseTo(0.92, 2);
    }
  });

  it("moves back as far as a floor that fills the grid needs, and puts it in the middle", () => {
    const all = floor(0, 0, 40, 30), start = opening(40, 30), fit = fitOpening(all, start, 0.41, FOV, FRAME)!;
    const xs = all.map((p) => shown(p, { ...start, ...fit }, 0.41)[0]);
    expect(Math.min(...xs)).toBeCloseTo(-0.92, 2);
    expect(Math.max(...xs)).toBeCloseTo(0.92, 2);
  });

  it("does not come closer than 8 to a floor of one square", () => {
    const one = floor(0, 0, 1, 1);
    expect(fitOpening(one, from, 0.41, FOV, FRAME)!.dist).toBe(8);
  });

  it("fits a frame that is wider than it is high too, which a tall window can hold", () => {
    const to = { ...from, ...fitOpening(corner, from, 1.4, FOV, FRAME)! };
    expect(reach(corner, to, 1.4)).toBeLessThanOrEqual(0.9201);
  });

  it("leaves a view alone that shows all of the floor already", () => {
    expect(fitOpening(floor(13, 13, 17, 17), from, 0.41, FOV, FRAME)).toBeNull();
    expect(fitOpening([], from, 0.41, FOV, FRAME)).toBeNull();
  });
});
