// One short, direct test for each rule of the store, the file and the hand's edits that the other tests reach only by chance, or not at all.
import { describe, expect, it } from "vitest";
import { LISTS, buildScene, copyItems, createStore, faceRoad, hitAt, loadTown, moveOnMap, newBuilding, newTown, newTrace, overlaps, removeItems, saveTown, traceAt, turnedTo } from "../../src/town/core";
import type { Building, Store, Wall } from "../../src/town/core";
import { generateTown } from "../../src/town/generate";
import { PNG, openSample, sampleText, sampleTrace } from "./helpers";

type Loose = Record<string, any>; // a parsed file that the test is about to change, so no type can describe it

const wall = (id: string, more: Partial<Wall> = {}): Wall => ({ id, kind: "town", line: [[10, 10], [90, 90]], ...more });
const withWall = (id: string, more: Partial<Wall> = {}): Store => {
  const s = createStore(newTown());
  s.edit("a", (e) => e.add("walls", wall(id, more)));
  return s;
};
const house = (id: string, x: number, y: number): Building => ({ id, ...newBuilding(newTown(), "house", x, y, { free: true }) });

describe("ids", () => {
  it("are not given again after the edit that used one is undone", () => {
    const s = withWall("w-1");
    s.undo();
    expect(s.newId("w")).not.toBe("w-1");
  });

  it("are not given again while the step that removed one can still be undone", () => {
    const s = withWall("w-1");
    removeItems(s, ["w-1"]);
    expect(s.newId("w")).not.toBe("w-1");
  });

  it("are not given again after the town was saved and opened again", () => {
    const s = createStore(newTown()), add = (to: Store) => { let id = ""; to.edit("a", (e) => { id = e.newId("wall"); e.add("walls", wall(id)); }); return id; };
    const first = add(s), second = add(s);
    removeItems(s, [first, second]);
    expect(s.doc.walls).toHaveLength(0);
    const later = createStore(loadTown(saveTown(s.doc)));
    expect([first, second]).not.toContain(add(later));
    // the same by "open", which puts another town in a store that has counted for a town of its own
    s.replace(loadTown(saveTown(s.doc)));
    expect([first, second]).not.toContain(add(s));
  });

  it("are not given again when a thing of a town without a counter is deleted, as in a generated town", () => {
    const { town } = generateTown("first", {}), last = town.buildings.at(-1)!.id, all = new Set(LISTS.flatMap((l) => town[l].map((o) => o.id)));
    expect(town.nextId).toBeUndefined();
    const s = createStore(loadTown(saveTown(town)));
    s.edit("delete", (e) => { e.remove("buildings", last); });
    const later = createStore(loadTown(saveTown(s.doc)));
    for (let i = 0; i < 400; i++) expect(all.has(later.newId("building"))).toBe(false);
  });

  it("are not given again after an undo, another change, and opening the town again", () => {
    const s = createStore(newTown());
    s.edit("one that stays", (e) => e.add("walls", wall("stays")));
    s.edit("a", (e) => e.add("walls", wall(e.newId("wall"))));
    const gone = s.doc.walls.at(-1)!.id;
    s.undo();
    const east = (join: boolean) => s.edit("move", (e) => { const w = e.get("walls", "stays")!; e.put("walls", { ...w, line: [[w.line[0][0] + 1, 10], [90, 90]] }); }, { join });
    east(false); east(true); east(true); // a key that is held is still one step
    expect(createStore(loadTown(saveTown(s.doc))).newId("wall")).not.toBe(gone);
    s.undo();
    expect(s.doc.walls[0].line[0]).toEqual([10, 10]);
  });

  it("are not given again when the counter in the file is too low", () => {
    const file = JSON.stringify({ ...newTown(), nextId: 2, walls: [wall("wall-1"), wall("wall-5")] }), s = createStore(loadTown(file));
    removeItems(s, ["wall-5"]);
    expect(createStore(loadTown(saveTown(s.doc))).newId("wall")).toBe("wall-6");
  });

  it("have a counter that goes back with an undo, so that undo gives back exactly the town before, and is not in a town that only changed its name", () => {
    const s = createStore(openSample()), before = saveTown(s.doc);
    s.edit("name", (e) => e.set("name", "Other"));
    expect(s.doc.nextId).toBeUndefined();
    s.undo();
    s.edit("a", (e) => e.add("walls", wall(e.newId("wall"))));
    const used = s.doc.walls.at(-1)!.id;
    expect(s.doc.nextId).toBeGreaterThan(0);
    s.undo();
    expect(saveTown(s.doc)).toBe(before);
    expect(s.newId("wall")).not.toBe(used);
    s.redo();
    expect(s.doc.walls.at(-1)!.id).toBe(used);
  });

  it("cannot be taken twice, in the same list or in another", () => {
    const s = withWall("x");
    expect(() => s.edit("same list", (e) => e.add("walls", wall("x")))).toThrow("the id x is taken");
    expect(() => s.edit("other list", (e) => e.add("roads", { id: "x", kind: "lane", line: [[1, 1], [50, 50]] }))).toThrow("the id x is taken");
  });

  it("cannot be in two lists of one file", () => {
    const whole: Loose = { ...JSON.parse(sampleText), traces: [sampleTrace()] };
    for (const list of LISTS.slice(1)) {
      const d: Loose = structuredClone(whole);
      d[list][0].id = d.roads[0].id;
      expect(() => loadTown(JSON.stringify(d)), list).toThrow("is in it twice");
    }
  });
});

describe("a move near the edge of the map", () => {
  const size: [number, number] = [1400, 1000];
  it("stops where the middle of the outermost thing reaches the edge, and keeps things together", () => {
    const two = [house("a", 100, 500), house("b", 1300, 500)];
    expect(moveOnMap(size, two, -400, 0)).toEqual([-100, 0]);
    expect(moveOnMap(size, two, 400, 900)).toEqual([100, 500]);
    expect(moveOnMap(size, two, 30, -20)).toEqual([30, -20]);
  });
  it("brings a building back that an older version left outside, and leaves roads and trace pictures free", () => {
    expect(moveOnMap(size, [house("a", -20, -97)], 1, 0)).toEqual([20, 97]);
    expect(moveOnMap(size, [wall("w"), sampleTrace()], -5000, 0)).toEqual([-5000, 0]);
  });
});

describe("limits", () => {
  it("keeps the last 300 steps to undo, and no more", () => {
    const s = createStore(newTown());
    for (let i = 0; i < 310; i++) s.edit("name " + i, (e) => e.set("name", "n" + i));
    let undone = 0;
    while (s.undo() !== null) undone++;
    expect(undone).toBe(300);
    expect(s.doc.name).toBe("n9");
  });

  it("opens a line of 5000 points and refuses one of 5001", () => {
    const file = (n: number) => JSON.stringify({ ...newTown(), walls: [{ id: "w", kind: "town", line: Array.from({ length: n }, (_, i) => [i / 10, 1]) }] });
    expect(loadTown(file(5000)).walls[0].line).toHaveLength(5000);
    expect(() => loadTown(file(5001))).toThrow("has a damaged line");
  });
});

describe("locked things", () => {
  it("stay when they are deleted, unless the delete is forced", () => {
    const s = withWall("w", { locked: true });
    removeItems(s, ["w"]);
    expect(s.doc.walls).toHaveLength(1);
    removeItems(s, ["w"], { force: true });
    expect(s.doc.walls).toHaveLength(0);
  });

  it("are copied without their lock", () => {
    const s = withWall("w", { locked: true });
    const [copy] = copyItems(s, ["w"]);
    expect(s.find(copy)!.item).not.toHaveProperty("locked");
  });

  it("include trace pictures, which a click then passes over", () => {
    const doc = { ...newTown(), traces: [{ id: "t", ...newTrace(PNG, [200, 100], 500, 500, 200), locked: true }] };
    expect(traceAt(doc, 500, 500)).toBeNull();
    expect(traceAt(doc, 500, 500, true)).toBe("t");
  });
});

describe("the hand's edits", () => {
  it("do not copy the name of a thing when the name alone is copied", () => {
    const s = withWall("w");
    s.edit("n", (e) => e.add("names", { id: "n", text: "North wall", of: "w" }));
    expect(copyItems(s, ["n"])).toEqual([]);
    expect(s.doc.names).toHaveLength(1);
  });

  it("warn about a house that stands on another, and not about one that stands apart", () => {
    const doc = { ...newTown(), buildings: [house("a", 100, 100), house("far", 600, 600)] };
    expect(overlaps(doc, house("b", 105, 102))).toEqual(["a"]);
    expect(overlaps(doc, house("b", 300, 300))).toEqual([]);
  });

  it("move a new house back off the road that it turns to face", () => {
    const doc = { ...newTown(), roads: [{ id: "r", kind: "lane" as const, line: [[0, 100], [600, 100]] as [number, number][] }] };
    const before = house("b", 300, 108), after = faceRoad(doc, before);
    expect(after.y).toBeGreaterThan(before.y + 5);
    // the front of the house keeps clear of the lane's edge, which is 5 feet from its middle
    expect(after.y - after.depth / 2 - 105).toBeGreaterThanOrEqual(3);
  });

  it("keep a turned angle between -180 and 180", () => {
    const b = house("b", 100, 100);
    expect(turnedTo("buildings", b, 370).angle).toBe(10);
    expect(turnedTo("buildings", b, -270).angle).toBe(90);
    expect(Math.abs(turnedTo("buildings", b, 900).angle)).toBeLessThanOrEqual(180);
  });

  it("find the thing that was clicked on the sample town", () => {
    const scene = buildScene(openSample()), b = scene.buildings[0];
    expect(hitAt(scene, b.x, b.y)).toEqual({ list: "buildings", id: b.id });
  });
});
