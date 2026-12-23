// The part of the town's drawing code that needs no canvas: that everything a town can hold has a drawing, that a drawing gives usable numbers, and that it
// is the same every time. The pictures themselves need a browser, so nothing here says that a town looks right.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OBJECTS, OBJECT_GROUPS, STYLES, buildScene, newObject, newTown } from "../../src/town/core";
import type { TownDocument } from "../../src/town/core";
import * as draw from "../../src/town/draw";
import { DRAW } from "../../src/town/draw/objects";
import { makePen } from "../../src/town/draw/pen";
import { STYLE } from "../../src/town/draw/styles";
import type { StylePen } from "../../src/town/draw/types";

const items = OBJECT_GROUPS.flatMap((g) => g.items);
const town = (kind: string): TownDocument => ({ ...newTown(), objects: [{ id: "o", ...newObject(kind, 300, 300, { angle: 20 }) }] });

/** A pen that writes down what it is asked to draw. */
function writtenDown() {
  const calls: unknown[][] = [];
  const names: (keyof StylePen)[] = ["prism", "pole", "piece", "ball", "dot", "ground", "loop", "water", "foam", "wheel", "glow"];
  const pen = Object.fromEntries(names.map((n) => [n, (...a: unknown[]) => void calls.push([n, ...a])])) as object as StylePen;
  return { pen, calls };
}
function drawingOf(kind: string) {
  const { pen, calls } = writtenDown(), o = buildScene(town(kind)).objects[0];
  DRAW[kind](makePen(o, pen), o, o.row.length, o.row.depth);
  return calls;
}
const numbers = (v: unknown): number[] => typeof v === "number" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(numbers) : [];

describe("the drawings of the catalogue", () => {
  it("has a drawing for every object, and trees are drawn as crowns", () => {
    const without = items.filter((o) => !DRAW[o.id]).map((o) => o.id);
    expect(without.sort()).toEqual(["apple", "bush", "oak", "pine", "willow"]);
    for (const id of without) expect(buildScene(town(id)).trees, id).toHaveLength(1);
  });

  it("has no drawing without an object", () => {
    expect(Object.keys(DRAW).filter((id) => !OBJECTS[id])).toEqual([]);
  });

  it.each(items.filter((o) => DRAW[o.id]).map((o) => o.id))("draws %s with usable numbers, the same way twice", (id) => {
    const calls = drawingOf(id);
    expect(calls.length).toBeGreaterThan(0);
    expect(numbers(calls).every(Number.isFinite)).toBe(true);
    expect(drawingOf(id)).toEqual(calls);
  });
});

describe("the styles", () => {
  it("has every style of the picker, each under its own id", () => {
    expect(Object.keys(STYLE).sort()).toEqual(STYLES.map((s) => s.id).sort());
    for (const { id } of STYLES) expect(STYLE[id].id).toBe(id);
  });
});

describe("the drawing code", () => {
  it("has one door with the view, the picture (also in steps) and the thumbnail", () => {
    expect(Object.keys(draw).sort()).toEqual(["createTownView", "drawThumb", "drawTown", "drawTownSteps"]);
  });

  it("takes no chance and no time of day: a town is painted from its own numbers", () => {
    const dir = "src/town/draw/", files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(15);
    for (const f of files) expect(readFileSync(dir + f, "utf8"), f).not.toMatch(/Math\s*\.\s*random|\bDate\b|\bcrypto\b/);
  });
});
