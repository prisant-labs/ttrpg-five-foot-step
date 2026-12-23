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
