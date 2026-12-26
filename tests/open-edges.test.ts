import { describe, expect, it } from "vitest";
import { Generators, buildNav, canonical, castRay, clone, migrate, setEdge } from "../src/core";
import { castLight, lightGrid } from "../src/birdseye/light";
import type { Level } from "../src/core/types";

// Open edges (issue #63): the level setting that leaves out the wall where floor meets empty space.
const opened = (L: Level): Level => { const c = clone(L); c.lighting.openEdges = true; return c; };
const grid = (L: Level) => lightGrid(L, new Map(L.edges.map((e) => [e.x + "," + e.y + "," + e.side, e])));

/** Two pieces of land with a gap of three squares between them, on a level of 9 by 3 squares. */
function gap(): Level {
  const L = clone(Generators.sample("dungeon").levels[0]);
  Object.assign(L, { width: 9, height: 3, edges: [], objects: [], cells: Array.from({ length: 3 }, () => Array.from({ length: 9 }, (_, x) => (x < 3 || x > 5 ? { terrainId: "stone", note: "" } : null))) });
  return L;
}

describe("open edges", () => {
  it("let light cross a gap, and a drawn wall on either side still stops it", () => {
    const L = gap(); expect(castRay(L, 1.5, 1.5, 1, 0, 7)).toBe(1.5);
    const o = opened(L); expect(castRay(o, 1.5, 1.5, 1, 0, 7)).toBe(7);
    setEdge(o, 6, 1, "w", { type: "wall" }); expect(castRay(o, 1.5, 1.5, 1, 0, 7)).toBe(4.5);
    setEdge(o, 3, 1, "w", { type: "secret" }); expect(castRay(o, 1.5, 1.5, 1, 0, 7)).toBe(1.5);
  });
  it("keep the light on the map: a ray ends at the border, with a wall drawn there and without", () => {
    const o = opened(gap()); for (const [dx, dy, far] of [[-1, 0, 1.5], [0, -1, 1.5], [0, 1, 1.5], [1, 0, 7.5]]) { expect(castRay(o, 1.5, 1.5, dx, dy, 20)).toBe(far); expect(castLight(grid(o), 1.5, 1.5, dx, dy, 20)).toBe(far); }
    setEdge(o, 0, 1, "w", { type: "wall" }); expect(castRay(o, 1.5, 1.5, -1, 0, 20)).toBe(1.5);
  });
  it("give Bird's-eye's rays the same reach as the editor's, also where they leave a map with walls drawn on its border", () => {
    let rays = 0, crossed = 0;
    for (const setting of ["sky_island", "dungeon", "town", "cavern"]) for (const level of Generators.newMap(setting, "gridwalk", { levels: 2 }).levels) {
      const L = opened(level); for (let y = 0; y < L.height; y += 2) { setEdge(L, 0, y, "w", { type: "wall" }); setEdge(L, L.width, y, "w", { type: "wall" }); } for (let x = 0; x < L.width; x += 2) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, L.height, "n", { type: "wall" }); }
      const G = grid(L);
      for (let y = 0; y < L.height; y += 2) for (let x = 0; x < L.width; x += 2) for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2 + 0.0123, dx = Math.cos(a), dy = Math.sin(a), far = castLight(G, x + 0.513, y + 0.517, dx, dy, 9);
        if (far !== castRay(L, x + 0.513, y + 0.517, dx, dy, 9)) throw new Error([setting, level.name, x, y, i].join(" "));
        rays++; if (far > castRay(level, x + 0.513, y + 0.517, dx, dy, 9)) crossed++;
      }
    }
    expect(rays).toBeGreaterThan(1000); expect(crossed).toBeGreaterThan(100);
  });
  it("change nothing about where a walker can go", () => {
    for (const setting of ["sky_island", "dungeon", "town"]) for (const L of Generators.newMap(setting, "gridwalk", { levels: 2 }).levels) expect(buildNav(opened(L))).toEqual(buildNav(L));
  });
  it("are kept by a save only when they are on", () => {
    const m = Generators.newMap("sky_island", "gridwalk"), plain = JSON.stringify(canonical(m)); expect(plain).not.toContain("openEdges");
    for (const v of [false, null, 1, "true", {}]) { (m.levels[0].lighting as unknown as Record<string, unknown>).openEdges = v; expect(JSON.stringify(canonical(m))).toBe(plain); }
    m.levels[0].lighting.openEdges = true; const saved = JSON.parse(JSON.stringify(canonical(m))); expect(migrate(saved).levels[0].lighting.openEdges).toBe(true);
    delete saved.levels[0].lighting.openEdges; expect(JSON.stringify(saved)).toBe(plain);
  });
});
