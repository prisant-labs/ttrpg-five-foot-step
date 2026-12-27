import { describe, expect, it } from "vitest";
import { castRay, Generators, getCell, setEdge } from "../src/core";
import { castLight, lightGrid, seesThrough } from "../src/birdseye/light";
import { usableView } from "../src/birdseye/view";

// The parts of the Bird's-eye page that need no browser (issue #184): which edges stop the baked light, and which editor views the lift can start from.
describe("the baked light's edges", () => {
  const door = (variant: string, state = "closed") => ({ type: "door", variant, state });

  it("lets light through an archway, whatever state a hand-edited file gives it", () => {
    for (const state of ["open", "closed", "locked"]) expect(seesThrough(door("archway", state)), state).toBe(true);
  });

  it("still stops light at a closed door, a curtain, a wall and a secret door", () => {
    for (const e of [door("wood"), door("curtain"), door("iron", "locked"), { type: "wall" }, { type: "secret" }]) expect(seesThrough(e)).toBe(false);
    for (const e of [door("wood", "open"), door("barred"), door("portcullis"), { type: "window" }, undefined]) expect(seesThrough(e)).toBe(true);
  });
});

describe("the baked light's rays", () => {
  it("reach as far as the editor's own rays, to the last bit, from every third cell of three made maps", () => {
    let rays = 0, stopped = 0;
    for (const setting of ["dungeon", "town", "cavern"]) for (const level of Generators.sample(setting).levels) {
      const grid = lightGrid(level, new Map(level.edges.map((e) => [e.x + "," + e.y + "," + e.side, e])));
      for (let y = 0; y < level.height; y += 3) for (let x = 0; x < level.width; x += 3) for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2 + 0.0123, dx = Math.cos(a), dy = Math.sin(a), far = castLight(grid, x + 0.513, y + 0.517, dx, dy, 6);
        if (far !== castRay(level, x + 0.513, y + 0.517, dx, dy, 6)) throw new Error([setting, level.name, x, y, i].join(" "));
        rays++; if (getCell(level, x, y) && far < 6) stopped++;
      }
    }
    expect(rays).toBeGreaterThan(1000); expect(stopped).toBeGreaterThan(100);
  });

  it("reach as far on a level with open edges, also where they leave a map with walls drawn on its border (issue #63)", () => {
    let rays = 0, crossed = 0;
    for (const setting of ["sky_island", "dungeon", "town", "cavern"]) for (const level of Generators.newMap(setting, "gridwalk", { levels: 2 }).levels) {
      const L = { ...level, edges: level.edges.slice(), lighting: { ...level.lighting, openEdges: true as const } };
      for (let y = 0; y < L.height; y += 2) { setEdge(L, 0, y, "w", { type: "wall" }); setEdge(L, L.width, y, "w", { type: "wall" }); }
      for (let x = 0; x < L.width; x += 2) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, L.height, "n", { type: "wall" }); }
      const grid = lightGrid(L, new Map(L.edges.map((e) => [e.x + "," + e.y + "," + e.side, e])));
      for (let y = 0; y < L.height; y += 2) for (let x = 0; x < L.width; x += 2) for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2 + 0.0123, dx = Math.cos(a), dy = Math.sin(a), far = castLight(grid, x + 0.513, y + 0.517, dx, dy, 9);
        if (far !== castRay(L, x + 0.513, y + 0.517, dx, dy, 9)) throw new Error([setting, level.name, x, y, i].join(" "));
        rays++; if (far > castRay(level, x + 0.513, y + 0.517, dx, dy, 9)) crossed++;
      }
    }
    expect(rays).toBeGreaterThan(1000); expect(crossed).toBeGreaterThan(100);
  });
});

describe("the view that the lift starts from", () => {
  it("takes every zoom that the editor can have", () => {
    for (const zoom of [5, 23.9, 128]) expect(usableView({ ox: 322, oy: -78, zoom })).toEqual({ ox: 322, oy: -78, zoom });
  });

  it("refuses a view from which no finite camera can be placed", () => {
    for (const zoom of [1e-307, Number.MIN_VALUE, 0, -3, 1e307, NaN, Infinity]) expect(usableView({ ox: 322, oy: 78, zoom }), String(zoom)).toBe(null);
    for (const ox of [1e307, NaN]) expect(usableView({ ox, oy: 78, zoom: 24 }), String(ox)).toBe(null);
    expect(usableView(undefined)).toBe(null);
  });
});
