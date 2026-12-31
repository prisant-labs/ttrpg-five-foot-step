// Undo and redo over random edits of every kind: each step back gives exactly the text that was there, and each step forward too.
import { describe, expect, it } from "vitest";
import * as core from "../../src/town/core";
import { openSample, seeded } from "./helpers";
import { randomEdit } from "./random-edits";

describe("undo and redo over random edits", () => {
  it.each([11, 12, 13])("go back and forward through the very same texts (seed %i)", (seed) => {
    const store = core.createStore(openSample(), { limit: 1000 }), r = seeded(seed), made = new Set<string>();
    // the texts the history passes through, oldest first. An undo or a redo among the random edits moves along it, and a new edit cuts off what was ahead.
    let texts = [core.saveTown(store.doc)], at = 0;
    store.listen(({ why, doc }) => {
      const text = core.saveTown(doc);
      if (why === "edit") {
        texts = [...texts.slice(0, ++at), text];
        return;
      }
      at += why === "undo" ? -1 : 1;
      expect(text).toBe(texts[at]);
    });
    for (let i = 0; i < 500; i++) made.add(randomEdit(core, store, r));
    expect(made.size).toBeGreaterThan(20);
    expect(at).toBeGreaterThan(100);
    while (store.canRedo !== null) store.redo();
    while (store.canUndo !== null) store.undo();
    expect(core.saveTown(store.doc)).toBe(texts[0]);
    while (store.canRedo !== null) store.redo();
    expect(core.saveTown(store.doc)).toBe(texts[texts.length - 1]);
    core.loadTown(texts[texts.length - 1]);
  });
});

describe("the setting of a town", () => {
  it("is a step of its own, and undo gives back a town without one", () => {
    const s = core.createStore(core.newTown()), before = core.saveTown(s.doc);
    s.edit("city", (e) => e.set("setting", "city"));
    const after = core.saveTown(s.doc);
    expect(JSON.parse(after).setting).toBe("city");
    s.undo();
    expect(core.saveTown(s.doc)).toBe(before);
    s.redo();
    expect(core.saveTown(s.doc)).toBe(after);
    expect(s.edit("again", (e) => e.set("setting", "city"))).toBe(s.doc);
    s.undo();
    expect(s.canUndo).toBeNull();
  });
});

describe("a step that is joined to the one before it", () => {
  /** A town with one cottage, and a way to move it east. */
  function cottage(limit?: number) {
    const store = core.createStore(core.newTown(), limit ? { limit } : {}); store.edit("Place", (e) => e.add("buildings", { id: "b", ...core.newBuilding(store.doc, "cottage", 100, 100) }));
    const east = (by: number, join: boolean) => store.edit("Move", (e) => { const b = e.get("buildings", "b")!; e.put("buildings", core.moved(b, by, 0)); }, { join });
    return { store, east, x: () => store.doc.buildings[0]?.x };
  }
  it("is undone and redone together with it", () => {
    const { store, east, x } = cottage(); for (let i = 0; i < 334; i++) east(1, i > 0); expect(x()).toBe(434);
    store.undo(); expect(x()).toBe(100); store.redo(); expect(x()).toBe(434); store.undo(); store.undo(); expect([x(), store.canUndo, store.trimmed]).toEqual([undefined, null, false]);
  });
  it("is no step at all when it goes back to where it began", () => {
    const { store, east, x } = cottage(); east(5, false); east(-5, true); expect([x(), store.canUndo]).toEqual([100, "Place"]); store.undo(); expect(x()).toBeUndefined(); store.redo(); expect(x()).toBe(100);
  });
  it("stays a step of its own after something was added, and after an undo", () => {
    const { store, east, x } = cottage(); east(1, true); store.undo(); expect(x()).toBe(100);      // it did not swallow the placing
    east(1, true); expect([x(), store.canRedo]).toEqual([101, null]); store.undo(); expect(x()).toBe(100);
  });
  it("knows when the oldest steps are no longer kept", () => {
    const { store, east } = cottage(10); for (let i = 0; i < 9; i++) east(1, false); expect(store.trimmed).toBe(false); east(1, false); expect(store.trimmed).toBe(true); store.replace(core.newTown()); expect(store.trimmed).toBe(false);
  });
});
