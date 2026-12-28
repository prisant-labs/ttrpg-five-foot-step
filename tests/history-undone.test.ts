// History.undone: whether Undo has taken a step back. Share asks it, so that it never offers a generated layout that was undone.
import { describe, expect, it } from "vitest";
import { createHistory, makeMap, type Op } from "../src/core";

const rename = (a: string, b: string): Op => ({ t: "prop", L: null, key: "name", a, b });

describe("History.undone", () => {
  it("is true from Undo until Redo", () => {
    const history = createHistory(), map = makeMap({ name: "a" }), first = rename("a", "b"), second = rename("b", "c");
    history.exec(map, first); history.exec(map, second);
    expect([history.undone(first), history.undone(second)]).toEqual([false, false]);
    history.undo(map);
    expect([history.undone(first), history.undone(second)]).toEqual([false, true]);
    history.undo(map);
    expect([history.undone(first), history.undone(second)]).toEqual([true, true]);
    history.redo(map);
    expect([history.undone(first), history.undone(second)]).toEqual([false, true]);
  });
  it("stays true when a new edit has ended any chance of Redo", () => {
    const history = createHistory(), map = makeMap({ name: "a" }), gone = rename("a", "b"), next = rename("a", "c");
    history.exec(map, gone); history.undo(map); history.exec(map, next);
    expect([history.canRedo(), history.undone(gone), history.undone(next)]).toEqual([false, true, false]);
  });
  it("is false for a step too old to be undone, which is still in the map", () => {
    const history = createHistory(), map = makeMap({ name: "0" }), oldest = rename("0", "1");
    history.exec(map, oldest);
    for (let i = 1; i < 450; i++) history.exec(map, rename(String(i), String(i + 1)));
    while (history.undo(map)) { /* as far back as Undo goes */ }
    expect(map.name).not.toBe("0");
    expect(history.undone(oldest)).toBe(false);
  });
});
