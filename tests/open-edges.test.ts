import { describe, expect, it } from "vitest";
import { Generators, buildNav, castRay, clone, createHistory, getCell, migrate, serialize, setEdge } from "../src/core";
import { castLight, lightGrid } from "../src/birdseye/light";
import type { Level } from "../src/core/types";

// Open edges (issue #63): the level setting that leaves out the wall where floor meets empty space. The key in a save is checked in core.test.ts, the Player copy in
// player-copy.test.ts, and Bird's-eye's rays against the editor's in birdseye-light.test.ts.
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
  it("still give no light to a source that stands on an empty square", () => {
    const o = opened(gap()); expect(getCell(o, 4, 1)).toBeNull(); expect(castRay(o, 4.5, 1.5, 1, 0, 7)).toBe(0); expect(castLight(grid(o), 4.5, 1.5, 1, 0, 7)).toBe(0);
  });
  it("change nothing about where a walker can go", () => {
    for (const setting of ["sky_island", "dungeon", "town"]) for (const L of Generators.newMap(setting, "gridwalk", { levels: 2 }).levels) expect(buildNav(opened(L))).toEqual(buildNav(L));
  });
  it("go with a copy of a level, through undo, redo and a save", () => {
    const m = Generators.newMap("sky_island", "gridwalk"), h = createHistory(); m.levels[0].lighting.openEdges = true;
    const copy = Object.assign(clone(m.levels[0]), { id: "lvl_copy", name: "A copy" });
    h.exec(m, { t: "level", id: copy.id, idx: 1, a: null, b: copy }); h.undo(m); h.redo(m);
    expect(migrate(JSON.parse(JSON.stringify(serialize(m)))).levels.map((L) => L.lighting.openEdges)).toEqual([true, true]);
  });
});
