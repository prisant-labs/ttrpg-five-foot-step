// The store takes no edit that would give a town which cannot be saved and opened again, undo puts back exactly what was there, and a file that
// opens can be drawn. The prototype's core breaks each of these, so here the port behaves differently from it on purpose.
import { describe, expect, it } from "vitest";
import { buildScene, createStore, loadTown, moveItems, nameItem, newTown, removeItems, saveTown } from "../../src/town/core";
import type { Store, TownDocument, TownEdit, Wall } from "../../src/town/core";

const wall: Wall = { id: "w", kind: "town", line: [[1, 1], [90, 90]] };
const withWall = (): Store => {
  const s = createStore(newTown());
  s.edit("a", (e) => e.add("walls", wall));
  return s;
};
const opens = (doc: TownDocument) => expect(() => loadTown(saveTown(doc))).not.toThrow();

/** An edit the store must refuse as a whole: the town and its history stay as they were. */
function refuses(s: Store, edit: () => void, message: string) {
  const before = s.doc, label = s.canUndo;
  expect(edit).toThrow(message);
  expect(s.doc).toBe(before);
  expect(s.canUndo).toBe(label);
  opens(s.doc);
}

describe("an edit that would make a town that cannot be opened", () => {
  const cases: [string, (e: TownEdit) => void, string][] = [
    ["a name of a thing that is not there", (e) => e.add("names", { id: "n", text: "Lost", of: "ghost" }), 'the name "Lost" has nothing to belong to'],
    ["a name moved to a thing that is not there", (e) => { e.add("names", { id: "n", text: "Gate", of: "w" }); e.put("names", { id: "n", text: "Gate", of: "ghost" }); }, 'the name "Gate" has nothing to belong to'],
    ["a name added again after its thing is removed", (e) => { e.remove("walls", "w"); e.add("names", { id: "n", text: "Gone", of: "w" }); }, 'the name "Gone" has nothing to belong to'],
    ["a name of a name", (e) => { e.add("names", { id: "n", text: "Gate", of: "w" }); e.add("names", { id: "m", text: "Second", of: "n" }); }, 'the name "Second" has nothing to belong to'],
    ["a map that is too small", (e) => e.set("size", [10, 10]), "the town's size is not usable"],
    ["a map that is too large", (e) => e.set("size", [6000.5, 900]), "the town's size is not usable"],
    ["a size with one number", (e) => e.set("size", [900] as never), "the town's size is not usable"],
    ["a town name that is a number", (e) => e.set("name", 7 as never), "the town's name is not usable"],
    ["a setting with no letters", (e) => e.set("setting", ""), "the town's setting is not usable"],
    ["a setting of more than 40 letters", (e) => e.set("setting", "x".repeat(41)), "the town's setting is not usable"],
    ["a setting that is a number", (e) => e.set("setting", 3 as never), "the town's setting is not usable"],
    ["an entry with an empty id", (e) => e.add("walls", { ...wall, id: "" }), "needs an id"],
    ["an entry with no id", (e) => e.add("walls", { kind: "town", line: wall.line } as never), "needs an id"],
    ["an entry whose id is a number", (e) => e.add("walls", { ...wall, id: 4 as never }), "needs an id"],
  ];

  it.each(cases)("refuses %s", (_, edit, message) => {
    const s = withWall();
    refuses(s, () => s.edit("bad", edit), message);
  });

  it("refuses to name a thing that is not there, and to name a name", () => {
    const s = withWall();
    refuses(s, () => nameItem(s, "ghost", "X"), "has nothing to belong to");
    nameItem(s, "w", "North wall");
    refuses(s, () => nameItem(s, s.doc.names[0].id, "A name of the name"), "has nothing to belong to");
  });

  it("refuses to move a thing more than 60,000 feet from the corner of the map, as the file check does", () => {
    const s = withWall();
    refuses(s, () => moveItems(s, ["w"], 0, 59911), "lies much too far outside the map");
    moveItems(s, ["w"], 0, 59910);
    opens(s.doc);
  });

  it("takes a name that is given before its thing, within one step", () => {
    const s = createStore(newTown());
    s.edit("both", (e) => { e.add("names", { id: "n", text: "Wall", of: "w" }); e.add("walls", wall); });
    opens(s.doc);
  });
});

describe("a file whose names belong to other names", () => {
  const chained = (): Store =>
    createStore(loadTown(JSON.stringify({ ...newTown(), walls: [wall], names: [{ id: "a", text: "One", of: "w" }, { id: "b", text: "Two", of: "a" }, { id: "c", text: "Three", of: "b" }] })));

  it("loses the whole chain with its thing, and one undo brings it back", () => {
    const s = chained(), before = saveTown(s.doc);
    removeItems(s, ["w"]);
    expect(s.doc.names).toEqual([]);
    opens(s.doc);
    s.undo();
    expect(saveTown(s.doc)).toBe(before);
  });

  it("loses the rest of the chain with the first name", () => {
    const s = chained();
    nameItem(s, "w", "");
    expect(s.doc.names).toEqual([]);
    opens(s.doc);
  });

  it("can still have such a name rewritten", () => {
    const s = chained();
    s.edit("rewrite", (e) => e.put("names", { id: "b", text: "Deux", of: "a" }));
    expect(s.doc.names[1].text).toBe("Deux");
  });
});

describe("an entry added at a place that the list does not have", () => {
  const three = (): Store => {
    const s = createStore(newTown());
    s.edit("a", (e) => { for (const id of ["a", "b", "c"]) e.add("walls", { ...wall, id }); });
    return s;
  };
  // where each index puts the entry, as Array.splice always has
  const cases: [number, string][] = [[99, "abcq"], [3, "abcq"], [-1, "abqc"], [-99, "qabc"], [1.7, "aqbc"], [NaN, "qabc"]];

  it.each(cases)("is put where it was before, and undo and redo are exact (index %s)", (index, order) => {
    const s = three(), before = saveTown(s.doc);
    s.edit("add", (e) => e.add("walls", { ...wall, id: "q" }, index));
    expect(s.doc.walls.map((w) => w.id).join("")).toBe(order);
    const after = saveTown(s.doc);
    s.undo();
    expect(saveTown(s.doc)).toBe(before);
    s.redo();
    expect(saveTown(s.doc)).toBe(after);
  });
});

describe("a file that opens", () => {
  it("can be worked out when a wall in it is as long as a file may have it", () => {
    const town = loadTown(JSON.stringify({ ...newTown(), walls: [{ id: "w", kind: "stone", line: [[-60000, -60000], [60000, 60000]] }] }));
    expect(() => buildScene(town)).not.toThrow();
  });

  it("does not need that limit: a longer wall that never came from a file can be worked out as well", () => {
    expect(() => buildScene({ ...newTown(), walls: [{ id: "w", kind: "stone", line: [[0, 0], [900000, 0]] }] })).not.toThrow();
  });
});
