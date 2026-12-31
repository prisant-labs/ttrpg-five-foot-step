import { describe, expect, it } from "vitest";
import { buildScene, createStore, loadTown, newRoad, newTown, newWater, saveTown } from "../../src/town/core";
import type { Building, Point, Road, TownDocument, WaterStroke } from "../../src/town/core";
import { roundLine } from "../../src/town/core/geometry";
import { drawnLine } from "../../src/town/core/straight";
import { buildingMap, mapName } from "../../src/town/interiors";
import { openSample, sampleText } from "./helpers";

/** Straight roads and water (`straight: true`): sharp corners, also where roads meet and under a bridge. Without the mark, everything is as it was. */
const town = (roads: Road[], waters: WaterStroke[] = [], buildings: Building[] = []): TownDocument => ({ ...newTown({ size: [400, 400] }), roads, waters, buildings });
const street = (id: string, line: Point[], more: Partial<Road> = {}): Road => ({ id, kind: "street", line, straight: true, ...more });
const near = (line: Point[], x: number, y: number) => Math.min(...line.map((p) => Math.hypot(p[0] - x, p[1] - y)));
const L: Point[] = [[50, 100], [150, 100], [150, 200]];

describe("a straight road", () => {
  it("runs through every corner exactly, and a road without the mark keeps its curve", () => {
    expect(near(drawnLine({ line: L, straight: true }, 2), 150, 100)).toBe(0);
    for (const [x, y] of drawnLine({ line: L, straight: true }, 2)) expect(y === 100 || x === 150).toBe(true);
    expect(drawnLine({ line: L }, 2)).toEqual(roundLine(L, 2));
    expect(buildScene(town([{ id: "a", kind: "street", line: L }])).roads.roads[0].corners).toBeUndefined();
  });
  it("has kerbs that meet in the corner, on the outer side and on the inner side", () => {
    const r = buildScene(town([street("a", L)])).roads.roads[0], hw = r.hw;
    expect(near(r.side(-hw, true)[0].line, 150 + hw, 100 - hw)).toBeLessThan(1e-9);
    expect(near(r.side(hw, true)[0].line, 150 - hw, 100 + hw)).toBeLessThan(1e-9);
    // no point of the inner kerb lies past the corner, which would draw a loop
    for (const [x, y] of r.side(hw, true)[0].line) expect(x <= 150 - hw + 1e-9 && y >= 100 + hw - 1e-9).toBe(true);
  });
  it("makes one sharp corner with the road that its end meets, whichever way the two were drawn", () => {
    for (const flip of [[false, false], [true, false], [false, true], [true, true]]) {
      const a: Point[] = [[50, 100], [150, 100]], b: Point[] = [[150, 100], [150, 200]];
      const s = buildScene(town([street("a", flip[0] ? a.reverse() : a), street("b", flip[1] ? b.reverse() : b)]));
      for (const r of s.roads.roads) expect(Math.min(...[-r.hw, r.hw].map((o) => near(r.side(o, true)[0].line, 150 + r.hw, 100 - r.hw))), flip.join()).toBeLessThan(1e-9);
    }
  });
  it("leaves the curve of a road that it is joined to as that road has it", () => {
    const bend: Point[] = [[20, 40], [60, 90], [100, 100]], s = buildScene(town([{ id: "c", kind: "lane", line: bend }, street("a", [[100, 100], [100, 220]])]));
    expect(s.roads.byId.get("c")!.line).toEqual(roundLine(bend, 2));
    expect(s.roads.byId.get("a")!.line.every(([x]) => x === 100)).toBe(true);
  });
  it("keeps the trees off the tip of its corner", () => {
    const d = buildScene(town([street("a", L)])).roadDist(157, 93); expect(d).toBeLessThan(0);
    expect(buildScene(town([street("a", L)])).roadDist(162, 88)).toBeGreaterThan(1);
  });
  it("carries its corner on to a bridge", () => {
    const s = buildScene(town([street("a", [[40, 100], [100, 100], [120, 130], [200, 130]])], [{ id: "w", op: "add", width: 40, line: [[110, 0], [110, 400]] }]));
    expect(s.crossings).toHaveLength(1);
    for (const c of s.crossings[0].corners!) expect([[100, 100], [120, 130]]).toContainEqual(s.crossings[0].line[c.i].map(Math.round));
    expect(s.crossings[0].corners).toHaveLength(2);
  });
  it("is made by the hand with the mark, and by a drag as one stretch", () => {
    expect(newRoad(L, "lane", [], { clicked: true, straight: true })).toEqual({ kind: "lane", line: L, straight: true });
    expect(newRoad(L, "lane", [], { clicked: true })).toEqual({ kind: "lane", line: L });
  });
  it("turns back on itself without a long spike", () => {
    const r = buildScene(town([street("a", [[50, 100], [150, 100], [60, 110]])])).roads.roads[0];
    for (const o of [-r.hw, r.hw]) for (const [x] of r.side(o, true)[0].line) expect(x).toBeLessThan(150 + r.hw * 1.5);
  });
});

describe("straight water", () => {
  const river = (more: Partial<WaterStroke> = {}): WaterStroke => ({ id: "w", op: "add", width: 30, line: [[50, 100], [150, 100], [150, 250]], straight: true, ...more });
  it("has a sharp corner on both banks, where a curve is round", () => {
    const s = buildScene(town([], [river()])).water;
    expect(s.depth(162, 88)).toBeGreaterThan(0);                 // in the tip: farther from the corner than half the width
    expect(s.depth(168, 82)).toBeLessThan(0);
    expect(s.depth(132, 118)).toBeLessThan(0);                   // land in the inner corner, which is not rounded off
    expect(buildScene(town([], [river({ straight: undefined })])).water.depth(162, 88)).toBeLessThan(0);
  });
  it("still closes a narrow gap to other water beside its corner", () => {
    const beside: WaterStroke = { id: "v", op: "add", width: 10, line: [[120, 124], [120, 250]] };
    expect(buildScene(town([], [river(), beside])).water.bodies).toHaveLength(1);
  });
  it("makes a lake with four sharp corners when it closes on itself, also when the last click missed the first by a few feet", () => {
    const w = newWater([[100, 100], [200, 100], [200, 200], [100, 200], [103, 104]], 10, "add", { clicked: true, straight: true })!;
    expect(w).toMatchObject({ closed: true, straight: true }); expect(w.line.at(-1)).toEqual([100, 100]);
    const s = buildScene(town([], [{ id: "w", ...w }])).water;
    for (const [x, y] of [[97, 97], [203, 97], [203, 203], [97, 203], [150, 150]]) expect(s.depth(x, y), `${x}, ${y}`).toBeGreaterThan(0);
  });
});

describe("the mark in the file", () => {
  it("is kept when it is on, taken out when it is no switch, and never written for a town that has none", () => {
    const d = town([street("a", L), { ...street("b", L), straight: "yes" } as unknown as Road], [{ id: "w", op: "add", width: 9, line: L, straight: true }]), open = loadTown(JSON.stringify(d));
    expect(open.roads.map((r) => r.straight)).toEqual([true, undefined]); expect(open.waters[0].straight).toBe(true);
    expect(loadTown(saveTown(open))).toEqual(open);
    expect(saveTown(openSample())).toBe(sampleText.replace(/\r\n/g, "\n")); expect(sampleText).not.toContain("straight");
  });
  it("can be put on a road that is there and taken off again, which gives back the same town", () => {
    const store = createStore(openSample()), before = saveTown(store.doc), r = store.doc.roads[0];
    store.edit("Make the road straight", (e) => e.put("roads", { ...r, straight: true })); expect(buildScene(store.doc).roads.byId.get(r.id)!.src.straight).toBe(true);
    store.edit("Make the road curved", (e) => e.put("roads", r)); expect(saveTown(store.doc)).toBe(before);
  });
});

describe("the battle map of a building beside a straight road", () => {
  const house: Building = { id: "h", kind: "house", x: 120, y: 130, length: 32, depth: 20, angle: 0, roof: "tile", storeys: 2, door: "s" };
  it("is the same map as beside a curved one: it lays its own straight way to the door and takes only the street's name from the town", () => {
    const make = (straight?: true) => { const d = { ...town([street("a", L, { straight })], [], [house]), names: [{ id: "n", of: "a", text: "Mill Lane" }] }; return buildingMap(house, mapName(d, house)); };
    expect(make(true)).toEqual(make()); expect(make(true).name).toBe("House 1, Mill Lane");
  });
});
