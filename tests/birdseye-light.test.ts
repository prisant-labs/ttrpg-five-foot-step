import { describe, expect, it } from "vitest";
import { seesThrough } from "../src/birdseye/light";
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
