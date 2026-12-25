// The Select tool's Area half (src/editor/area-tool.ts), without a page: what a move, a turn, a cut and a paste do to the map, to Undo and to the outline.
// The ops themselves are tested in tests/area.test.ts. The pointer, the keys and the windows are tested in e2e/editor-area-select.cjs.
import { beforeEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { Generators, History, addPersonal, clone, createHistory, emptyLibrary, getCell, isConnector, makeCell, makeMap, makeObject, makePersonal, moveArea, serialize, setEdge, writeLibrary, type GridMap, type Level, type Op } from "../src/core";
import { createAreaTool } from "../src/editor/area-tool";
import type { CellRect, EditorState, Hover, Selection } from "../src/editor/types";

const canon = (m: GridMap) => JSON.stringify(serialize(m));
const FLASH = "";

/** The editor as far as the tool sees it. said: every message. asked: every question; yes() answers the last one. */
function editor(map: GridMap) {
  const state = { map, levelIndex: 0, levelId: map.levels[0].id, mode: "2d", tool: "select", selectArea: true, selection: null, hover: null, clipboard: null, areaClip: null } as unknown as EditorState;
  const said: [string, string][] = [], asked: { title: string; message: string; go: () => void }[] = [];
  let applied = 0, changes = 0;
  const level = (): Level => state.map.levels.find((l) => l.id === state.levelId)!;
  const tool = createAreaTool({
    state, level, applied: () => applied, changed: () => { changes++; }, select: (sel: Selection | null) => { state.selection = sel; },
    showArea: () => { state.tool = "select"; state.selectArea = true; }, middle: () => ({ x: 5, y: 5 }),
    toast: (m, kind) => { said.push([kind ?? FLASH, m]); }, confirmBox: (title, message, _yes, go) => { asked.push({ title, message, go }); },
  });
  History.clear();
  History.onApply = (op: Op) => { applied++; tool.noteOp(op); };
  const step = (dir: "undo" | "redo") => { History[dir](state.map); tool.afterHistory(dir); };
  return {
    state, tool, level, said, asked, undo: () => step("undo"), redo: () => step("redo"), changes: () => changes, text: () => canon(state.map),
    mark: (x0: number, y0: number, x1: number, y1: number) => { state.selection = { kind: "area", x0, y0, x1, y1 }; },
    at: () => { const a = tool.current(); return a && [a.x0, a.y0, a.x1, a.y1]; },
    go: (levelId: string) => { state.levelId = levelId; state.selection = null; },
    steps: () => History.sizes().undo,
  };
}
const hover = (wx: number, wy: number): Hover => ({ wx, wy, cx: Math.floor(wx), cy: Math.floor(wy), px: 0, py: 0, inside: true, edge: null });
/** A 4 by 3 room of planks at (1, 1), and a statue with a carpet at (8, 2), on stone everywhere to the right of column 6. */
function plan() {
  const m = makeMap({ width: 16, height: 12 }), L = m.levels[0];
  for (let y = 0; y < 12; y++) for (let x = 6; x < 16; x++) L.cells[y][x] = makeCell("stone");
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 4; x++) L.cells[y][x] = makeCell("wood_planks");
  for (let x = 1; x <= 4; x++) { setEdge(L, x, 1, "n", { type: "wall" }); setEdge(L, x, 4, "n", { type: x === 2 ? "door" : "wall" }); }
  for (let y = 1; y <= 3; y++) { setEdge(L, 1, y, "w", { type: "wall" }); setEdge(L, 5, y, "w", { type: "window" }); }
  const goblin = makeObject("goblin", 2, 2); goblin.props.label = "Goblin 1";
  L.cells[2][8] = makeCell("carpet"); L.objects.push(goblin, makeObject("statue", 8, 2));
  return m;
}
const stairs = (m: GridMap, x: number, y: number) => {
  const other = clone(m.levels[0]); other.id = "lvl_other"; other.name = "Cellar"; other.objects = [];
  const down = makeObject("ladder", x, y), up = makeObject("ladder", 0, 0);
  Object.assign(down.props, { linkedLevelId: other.id, linkedObjectId: up.id }); Object.assign(up.props, { linkedLevelId: m.levels[0].id, linkedObjectId: down.id });
  m.levels[0].objects.push(down); other.objects.push(up); m.levels.push(other);
};

beforeEach(() => { History.clear(); });

describe("marking an area", () => {
  it("a drag marks whole squares, in any direction and inside the level; a click marks none", () => {
    const e = editor(plan()), before = e.text();
    let d = e.tool.press(hover(6.5, 5.5), false);
    e.tool.pull(d, hover(6.6, 5.6)); expect(e.at()).toBeNull();
    e.tool.pull(d, hover(3.2, 2.1)); expect(e.at()).toEqual([3, 2, 6, 5]);
    e.tool.pull(d, hover(-4, 40)); expect(e.at()).toEqual([0, 5, 6, 11]);
    e.tool.drop(d); expect(e.at()).toEqual([0, 5, 6, 11]);
    d = e.tool.press(hover(12, 1), false); expect(e.at()).toBeNull(); e.tool.drop(d);
    expect(e.at()).toBeNull();
    expect(e.text()).toBe(before); expect(e.steps()).toBe(0); expect(e.changes()).toBe(0);
  });
  it("a press inside takes hold of it, and Shift starts a new one", () => {
    const e = editor(plan()); e.mark(1, 1, 4, 3);
    expect(e.tool.press(hover(2.5, 2.5), false).type).toBe("area"); expect(e.at()).toEqual([1, 1, 4, 3]);
    expect(e.tool.press(hover(2.5, 2.5), true).type).toBe("mark"); expect(e.at()).toBeNull();
  });
});

describe("moving and turning", () => {
  const drag = (e: ReturnType<typeof editor>, from: [number, number], to: [number, number]) => { const d = e.tool.press(hover(...from), false); e.tool.pull(d, hover(...to)); e.tool.drop(d); };
  it("a drag is one step, and Undo and Redo take the outline along", () => {
    const e = editor(plan()), before = e.text(); e.mark(1, 1, 4, 3);
    const d = e.tool.press(hover(2.5, 2.5), false); e.tool.pull(d, hover(5.5, 7.5));
    expect(e.text(), "nothing changes until the button goes up").toBe(before);
    e.tool.drop(d);
    expect(e.at()).toEqual([4, 6, 7, 8]); expect(e.steps()).toBe(1); expect(getCell(e.level(), 1, 1)).toBeNull(); expect(getCell(e.level(), 4, 6)!.terrainId).toBe("wood_planks");
    expect(e.level().objects.find((o) => o.typeId === "goblin")).toMatchObject({ x: 5, y: 7, props: { label: "Goblin 1" } });
    const after = e.text();
    e.undo(); expect(e.text()).toBe(before); expect(e.at()).toEqual([1, 1, 4, 3]);
    e.redo(); expect(e.text()).toBe(after); expect(e.at()).toEqual([4, 6, 7, 8]);
  });
  it("a drag past the edge stops there, and keeps an object that sticks out on the map", () => {
    const m = plan(), cart = makeObject("table", 4, 2); cart.w = 3; m.levels[0].objects.push(cart);
    const e = editor(m); e.mark(1, 1, 4, 3); drag(e, [2.5, 2.5], [60, -60]);
    expect(e.at()).toEqual([10, 0, 13, 2]); // the table needs two squares more
    expect(e.level().objects.find((o) => o.id === cart.id)).toMatchObject({ x: 13, y: 1 });
  });
  it("an area that passes over something puts it back when it moves on, one step for each press", () => {
    const e = editor(plan()), at: string[] = [e.text()]; e.mark(1, 1, 4, 3);
    for (let i = 0; i < 9; i++) { e.tool.nudge(1, 0); at.push(e.text()); expect(e.steps()).toBe(i + 1); }
    expect(e.at()).toEqual([10, 1, 13, 3]);
    expect(e.level().objects.some((o) => o.typeId === "statue"), "the statue it passed over").toBe(true); expect(getCell(e.level(), 8, 2)!.terrainId).toBe("carpet");
    for (let i = 8; i >= 0; i--) { e.undo(); expect(e.text()).toBe(at[i]); expect(e.at()).toEqual([1 + i, 1, 4 + i, 3]); }
    for (let i = 1; i < 10; i++) { e.redo(); expect(e.text()).toBe(at[i]); }
  });
  /** What the statue at (8, 2) and its carpet look like: true while both are there. */
  const kept = (e: ReturnType<typeof editor>) => e.level().objects.some((o) => o.typeId === "statue" && o.x === 8 && o.y === 2) && getCell(e.level(), 8, 2)?.terrainId === "carpet";
  type Act = (e: ReturnType<typeof editor>) => void;
  const right: Act = (e) => e.tool.nudge(1, 0), undo: Act = (e) => e.undo(), redo: Act = (e) => e.redo(), turn: Act = (e) => e.tool.turn();
  it.each<[string, Act[]]>([
    ["Undo", [right, undo]], ["Redo", [undo, redo]], ["Undo, Redo and Undo", [right, undo, redo, undo]], ["three Undos and Redos", [undo, undo, undo, redo, redo, redo]],
    ["the Undo of a turn", [turn, undo]], ["the Undo of a Delete", [(e) => e.tool.remove(), undo]], ["the Undo of a paste", [(e) => { e.tool.copy(); e.state.hover = hover(1.5, 8.5); e.tool.paste(); }, undo]],
  ])("what the area stands on comes back when it moves on after %s", (_, acts) => {
    const e = editor(plan()), before = e.text(); e.mark(1, 1, 4, 3); for (let i = 0; i < 5; i++) right(e);
    expect(kept(e), "the area stands on the statue").toBe(false);
    for (const act of acts) act(e);
    expect(e.at()).toEqual([6, 1, 9, 3]); expect(kept(e)).toBe(false);
    e.tool.nudge(0, 6); expect(e.at()).toEqual([6, 7, 9, 9]); expect(kept(e)).toBe(true);
    e.undo(); expect(kept(e)).toBe(false); drag(e, [7.5, 2.5], [2.5, 2.5]); expect(e.at()).toEqual([1, 1, 4, 3]); expect(kept(e)).toBe(true);
    expect(e.text(), "back at the start, nothing is changed").toBe(before);
  });
  it("another edit in between settles the area: what it covers then is gone", () => {
    const e = editor(plan()); e.mark(1, 1, 4, 3);
    for (let i = 0; i < 5; i++) e.tool.nudge(1, 0);
    History.exec(e.state.map, { t: "cell", L: e.level().id, x: 0, y: 11, a: null, b: makeCell("stone") });
    e.tool.nudge(5, 0);
    expect(e.level().objects.some((o) => o.typeId === "statue")).toBe(false);
  });
  it("four turns change nothing, also where the map's edge pushes the area", () => {
    const m = makeMap({ width: 9, height: 6 }), L = m.levels[0];
    for (let x = 3; x < 9; x++) L.cells[4][x] = makeCell("stone"); L.cells[1][3] = makeCell("water"); L.objects.push(makeObject("chest", 8, 4));
    const e = editor(m), before = e.text(); e.mark(3, 4, 8, 5);
    e.tool.turn(); expect(e.at()).toEqual([3, 0, 4, 5]); expect(e.steps()).toBe(1);
    e.tool.turn(); expect(e.at()).toEqual([3, 4, 8, 5]); expect(getCell(e.level(), 3, 1)!.terrainId, "a turn that was not the last covers nothing for good").toBe("water");
    e.tool.turn(); e.tool.turn(); expect(e.at()).toEqual([3, 4, 8, 5]); expect(e.text()).toBe(before); expect(e.steps()).toBe(4);
    for (let i = 0; i < 4; i++) e.undo(); expect(e.text()).toBe(before);
  });
  it("a turn with no room is refused with a sentence", () => {
    const m = makeMap({ width: 9, height: 3 }); m.levels[0].cells[0][0] = makeCell("stone");
    const e = editor(m), before = e.text(); e.mark(0, 0, 5, 1); e.tool.turn();
    expect(e.said).toEqual([["warn", "There is no room to turn this area on this\u00a0level."]]); expect(e.text()).toBe(before); expect(e.steps()).toBe(0); expect(e.at()).toEqual([0, 0, 5, 1]);
  });
  it("an empty area moves its outline, and is no step", () => {
    const e = editor(makeMap({ width: 9, height: 9 })); e.mark(0, 0, 1, 1); e.tool.nudge(1, 1); e.tool.turn(); e.tool.remove();
    expect(e.steps()).toBe(0); expect(e.changes()).toBe(0); expect(e.at()).toBeNull();
  });

  // fc.assert() reports a failure as a rejected promise, so each one is awaited.
  const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261224 : Math.floor(Math.random() * 2 ** 31); // FC_SEED=<seed> replays a failure
  it("any row of moves and turns ends where one move from the start does, and each Undo takes back one", async () => {
    const rect = fc.record({ x0: fc.nat(23), y0: fc.nat(23), x1: fc.nat(23), y1: fc.nat(23) }), act = fc.oneof(fc.constant("turn" as const), fc.record({ dx: fc.integer({ min: -9, max: 9 }), dy: fc.integer({ min: -9, max: 9 }) }));
    await fc.assert(fc.property(fc.constantFrom("dungeon", "tavern", "forest", "castle"), fc.nat(40), rect, fc.array(act, { minLength: 1, maxLength: 7 }), (setting, seed, r, acts) => {
      const map = Generators.newMap(setting, "area-tool-" + seed, { levels: 1 }), L = map.levels[0]; L.objects = L.objects.filter((o) => !isConnector(o));
      const clean = (v: number, max: number) => Math.min(v, max - 1), a: CellRect = { x0: clean(Math.min(r.x0, r.x1), L.width), y0: clean(Math.min(r.y0, r.y1), L.height), x1: clean(Math.max(r.x0, r.x1), L.width), y1: clean(Math.max(r.y0, r.y1), L.height) };
      const start = clone(map), e = editor(map), texts = [e.text()]; let turns = 0;
      e.mark(a.x0, a.y0, a.x1, a.y1);
      for (const s of acts) {
        const was = e.text(), n = e.steps(), at = JSON.stringify(e.at());
        if (s === "turn") { e.tool.turn(); if (!e.said.length) turns++; e.said.length = 0; } else e.tool.nudge(s.dx, s.dy);
        if (e.steps() > n) texts.push(e.text()); else expect(e.text()).toBe(was);
        expect(e.steps() - n).toBeLessThanOrEqual(1); if (JSON.stringify(e.at()) === at && s !== "turn") expect(e.steps()).toBe(n);
      }
      const end = e.at()!, h = moveArea(start, start.levels[0], a, { x: end[0], y: end[1] }, turns);
      History.onApply = null; for (const op of h.ops) History.exec(start, op); for (let i = 0; i < h.ops.length; i++) History.undo(start); for (let i = 0; i < h.ops.length; i++) History.redo(start);
      expect(canon(start)).toBe(texts[texts.length - 1]);
    }), { seed: SEED, numRuns: 60 });
  });
  it("after any row of moves, turns, Undos and Redos, the map is as one move from the start would leave it", async () => {
    const rect = fc.record({ x0: fc.nat(23), y0: fc.nat(23), w: fc.integer({ min: 1, max: 8 }), h: fc.integer({ min: 1, max: 8 }) });
    const act = fc.oneof(fc.constantFrom("turn" as const, "undo" as const, "undo" as const, "redo" as const), fc.record({ dx: fc.integer({ min: -9, max: 9 }), dy: fc.integer({ min: -9, max: 9 }) }));
    await fc.assert(fc.property(fc.constantFrom("dungeon", "tavern", "forest", "castle"), fc.nat(40), rect, fc.array(act, { minLength: 3, maxLength: 14 }), (setting, seed, r, acts) => {
      const map = Generators.newMap(setting, "area-back-" + seed, { levels: 1 }), L = map.levels[0]; L.objects = L.objects.filter((o) => !isConnector(o));
      const x0 = Math.min(r.x0, L.width - 1), y0 = Math.min(r.y0, L.height - 1), a: CellRect = { x0, y0, x1: Math.min(x0 + r.w, L.width) - 1, y1: Math.min(y0 + r.h, L.height) - 1 };
      const start = clone(map), e = editor(map); const done: number[][] = []; let undone: number[][] = [], turns = 0; // the quarter turns before and after each step
      /** The start with one move of the area, by the core alone. */
      const direct = (at: number[], t: number) => { const m = clone(start), listen = History.onApply; History.onApply = null; const box = createHistory(); for (const op of moveArea(m, m.levels[0], a, { x: at[0], y: at[1] }, t).ops) box.exec(m, op); History.onApply = listen; return canon(m); };
      e.mark(a.x0, a.y0, a.x1, a.y1);
      for (const s of acts) {
        const n = e.steps();
        if (s === "undo") { if (n) { undone.push(done.pop()!); turns = undone[undone.length - 1][0]; } e.undo(); }
        else if (s === "redo") { if (undone.length) { done.push(undone.pop()!); turns = done[done.length - 1][1]; } e.redo(); }
        else { const was = turns; if (s === "turn") { e.tool.turn(); if (!e.said.length) turns++; e.said.length = 0; } else e.tool.nudge(s.dx, s.dy); if (e.steps() > n) { done.push([was, turns]); undone = []; } }
        expect(e.text()).toBe(direct(e.at()!, turns));
      }
    }), { seed: SEED, numRuns: 60 });
  });
  it("each Undo of a row of moves and turns gives back the map before that press", async () => {
    await fc.assert(fc.property(fc.nat(40), fc.array(fc.constantFrom("turn", "right", "down", "left"), { minLength: 1, maxLength: 9 }), (seed, acts) => {
      const e = editor(Generators.newMap("dungeon", "area-undo-" + seed, { levels: 1 })), L = e.level(); L.objects = L.objects.filter((o) => !isConnector(o));
      const seen = [{ text: e.text(), at: [2, 2, 9, 7] }]; e.mark(2, 2, 9, 7);
      for (const s of acts) { const n = e.steps(); if (s === "turn") e.tool.turn(); else e.tool.nudge(s === "right" ? 3 : s === "left" ? -2 : 0, s === "down" ? 2 : 0); if (e.steps() > n) seen.push({ text: e.text(), at: e.at()! }); }
      for (let i = seen.length - 2; i >= 0; i--) { e.undo(); expect(e.text()).toBe(seen[i].text); expect(e.at()).toEqual(seen[i].at); }
      for (let i = 1; i < seen.length; i++) { e.redo(); expect(e.text()).toBe(seen[i].text); expect(e.at()).toEqual(seen[i].at); }
    }), { seed: SEED, numRuns: 40 });
  });
});

describe("an area with stairs", () => {
  const at = () => { const m = plan(); stairs(m, 3, 2); const e = editor(m); e.mark(1, 1, 4, 3); return e; };
  it.each([["a move", (e: ReturnType<typeof at>) => e.tool.nudge(0, 5)], ["a turn", (e: ReturnType<typeof at>) => e.tool.turn()], ["a cut", (e: ReturnType<typeof at>) => e.tool.cut(() => {})]])("asks before %s, and changes nothing until the answer", (_, act) => {
    const e = at(), before = e.text(); act(e);
    expect(e.text()).toBe(before); expect(e.steps()).toBe(0); expect(e.asked).toHaveLength(1); expect(e.asked[0].message).toContain("Ladder");
    e.asked[0].go();
    expect(e.steps()).toBe(1); expect(e.level().objects.some(isConnector)).toBe(false); expect(e.state.map.levels[1].objects[0].props.linkedObjectId, "the other end leads nowhere now").toBeNull();
    e.undo(); expect(e.text()).toBe(before);
  });
  it("asks once for a row of moves, and the stairs are back when the area is", () => {
    const e = at(), before = e.text(); e.tool.nudge(0, 1); e.asked[0].go(); e.tool.nudge(0, 1); e.tool.nudge(0, -2);
    expect(e.asked).toHaveLength(1); expect(e.text()).toBe(before);
  });
  it("asks again after an Undo has brought the stairs back, and not in the middle of the moves", () => {
    const e = at(), before = e.text(); e.tool.nudge(0, 1); e.asked[0].go(); e.tool.nudge(0, 1); e.undo(); e.tool.nudge(1, 0); expect(e.asked).toHaveLength(1);
    e.undo(); e.undo(); expect(e.text()).toBe(before); e.tool.nudge(0, 1); expect(e.asked).toHaveLength(2); expect(e.text()).toBe(before);
  });
  it("copies without them, and says so", () => {
    const e = at(); expect(e.tool.copy()!.say).toBe("4 x 3 squares, without the stairs"); expect(e.asked).toHaveLength(0);
    expect(e.tool.toSave()!.leftOut.map((o) => o.typeId)).toEqual(["ladder"]);
  });
  it("deletes them with a word, in a message that stays", () => { const e = at(); e.tool.remove(); expect(e.said).toEqual([["warn", "Deleted the area and its stairs. Undo brings them\u00a0back."]]); });
  it("a duplicate goes to a side where it does not cover stairs that stick out of the area", () => {
    const m = plan(), down = makeObject("stairs_down", 4, 2, 90); m.levels[0].objects.push(down); // two squares wide, one of them to the right of the area
    const e = editor(m); e.mark(1, 1, 4, 3); e.tool.duplicate();
    expect(e.at()).toEqual([1, 4, 4, 6]); expect(e.level().objects.some((o) => o.id === down.id)).toBe(true); expect(e.said).toEqual([[FLASH, "Duplicated without the stairs."]]);
  });
});

describe("an area that lands on stairs", () => {
  type E = ReturnType<typeof editor>;
  const SAY = ["warn", "Removed where the area landed: Ladder. Undo brings it\u00a0back."];
  const onto = (x: number, y: number) => { const m = plan(); stairs(m, x, y); const e = editor(m); e.mark(1, 1, 4, 3); return e; };
  it.each<[string, [number, number], (e: E) => void]>([
    ["a move", [2, 7], (e) => e.tool.nudge(0, 5)],
    ["a drag", [2, 7], (e) => { const d = e.tool.press(hover(2.5, 2.5), false); e.tool.pull(d, hover(2.5, 7.5)); e.tool.drop(d); }],
    ["a turn", [2, 4], (e) => e.tool.turn()],
    ["a paste", [8, 7], (e) => { e.tool.copy(); e.state.hover = hover(7.5, 6.5); e.tool.paste(); }],
    ["a duplicate", [6, 2], (e) => e.tool.duplicate()],
  ])("%s removes them with a message and no question, and one Undo brings them back", (_, [x, y], act) => {
    const e = onto(x, y), before = e.text(); act(e);
    expect(e.asked).toHaveLength(0); expect(e.said).toEqual([SAY]); expect(e.steps()).toBe(1);
    expect(e.level().objects.some(isConnector)).toBe(false); expect(e.state.map.levels[1].objects[0].props.linkedObjectId, "the other end leads nowhere now").toBeNull();
    e.undo(); expect(e.text()).toBe(before);
  });
  it("says it once while the area stays on them, and again at the next landing", () => {
    const e = onto(2, 7), there = () => e.level().objects.some(isConnector);
    e.tool.nudge(0, 5); e.tool.nudge(1, 0); expect(there()).toBe(false); expect(e.said).toHaveLength(1);
    e.tool.nudge(0, -5); expect(there(), "back when the area moves on").toBe(true); expect(e.said).toHaveLength(1);
    e.tool.nudge(0, 5); expect(there()).toBe(false); expect(e.said).toEqual([SAY, SAY]); expect(e.asked).toHaveLength(0);
  });
  it("the question names the area's own, and the message the ones where it lands", () => {
    const m = plan(); stairs(m, 3, 2); m.levels[0].objects.push(makeObject("stairs_down", 2, 7), makeObject("stairs_up", 4, 7));
    const e = editor(m), before = e.text(); e.mark(1, 1, 4, 3); e.tool.nudge(0, 5);
    expect(e.asked[0].message).toContain("Ladder"); expect(e.asked[0].message).not.toContain("Stairs"); expect(e.said).toHaveLength(0);
    e.asked[0].go();
    expect(e.said).toEqual([["warn", "Removed where the area landed: Stairs down, Stairs up. Undo brings them\u00a0back."]]); expect(e.steps()).toBe(1);
    e.undo(); expect(e.text()).toBe(before);
  });
  it("asks again when the area is back where it started, with its stairs, and moves off once more", () => {
    const m = plan(); stairs(m, 3, 2); const e = editor(m), before = e.text(); e.mark(1, 1, 4, 3);
    e.tool.nudge(0, 1); e.asked[0].go(); e.tool.nudge(0, -1); expect(e.text()).toBe(before);
    e.tool.nudge(0, 1); expect(e.asked).toHaveLength(2); expect(e.text()).toBe(before);
  });
  it("a paste that also leaves something out says both in one message", () => {
    const m = plan(), cart = makeObject("table", 4, 2); cart.w = 3; m.levels[0].objects.push(cart);
    m.levels.push(Object.assign(makeMap({ width: 5, height: 5 }).levels[0], { id: "small" }));
    m.levels[1].objects.push(makeObject("ladder", 2, 2));
    const e = editor(m); e.mark(1, 1, 4, 3); e.tool.copy(); e.go("small"); e.tool.paste();
    expect(e.said).toHaveLength(1); expect(e.said[0][1]).toMatch(/^Left out, because the level ends there: .*\. Removed where the area landed: Ladder\. /);
  });
});

describe("copy, cut and paste", () => {
  it("cut and paste to another level are one step each", () => {
    const m = plan(); m.levels.push(Object.assign(makeMap({ width: 16, height: 12 }).levels[0], { id: "lvl_two" }));
    const e = editor(m), before = e.text(); e.mark(1, 1, 4, 3); let out = "";
    e.tool.cut((c) => { out = c.text; }); expect(out).toContain("five-foot-step-prebuilts"); expect(e.steps()).toBe(1); expect(getCell(e.level(), 1, 1)).toBeNull(); expect(e.at()).toBeNull();
    e.go("lvl_two"); expect(e.tool.paste()).toBe(true);
    expect(e.at(), "the same place on another level").toEqual([1, 1, 4, 3]); expect(e.steps()).toBe(2); expect(e.level().edges).toHaveLength(14); expect(e.level().objects[0]).toMatchObject({ typeId: "goblin", x: 2, y: 2 });
    e.undo(); expect(e.at()).toBeNull(); e.undo(); expect(e.text()).toBe(before);
  });
  it("a pasted copy can be moved on, and what it covered first comes back", () => {
    const e = editor(plan()), before = e.text(); e.mark(1, 1, 4, 3); e.tool.copy();
    e.state.hover = hover(7.5, 1.5); e.tool.paste(); expect(e.at()).toEqual([7, 1, 10, 3]); expect(e.level().objects.some((o) => o.typeId === "statue")).toBe(false);
    expect(e.level().objects.filter((o) => o.typeId === "goblin").map((o) => o.props.label)).toEqual(["Goblin 1", "Goblin 2"]);
    e.tool.nudge(0, 6); expect(e.level().objects.some((o) => o.typeId === "statue")).toBe(true); expect(e.level().objects.filter((o) => o.typeId === "goblin")).toHaveLength(2);
    expect(getCell(e.level(), 1, 1), "the first room stays").not.toBeNull();
    e.undo(); e.undo(); expect(e.text()).toBe(before);
  });
  it.each<[string, (e: ReturnType<typeof editor>) => void]>([["a pasted copy", (e) => { e.state.hover = hover(7.5, 1.5); e.tool.copy(); e.tool.paste(); }], ["a duplicate", (e) => e.tool.duplicate()]])("%s gives back what it covered also after Undo and Redo", (_, lay) => {
    const e = editor(plan()), before = e.text(), statue = () => e.level().objects.some((o) => o.typeId === "statue"); e.mark(1, 1, 4, 3); lay(e); expect(statue()).toBe(false);
    e.tool.nudge(0, 1); e.undo(); expect(statue()).toBe(false); e.tool.nudge(0, 6); expect(statue()).toBe(true); // the Undo of a move
    e.undo(); e.undo(); expect(e.text()).toBe(before); e.redo(); expect(statue()).toBe(false); e.tool.nudge(0, 6); expect(statue()).toBe(true); // the Redo of the paste
    e.undo(); e.undo(); expect(e.text()).toBe(before);
  });
  it("text from another tab goes through the reader", () => {
    const e = editor(plan()), before = e.text(), piece = { w: 2, h: 1, cells: [[makeCell("water"), makeCell("water")]], edges: [], objects: [] };
    const made = makePersonal(piece, "Pond"); if (!made.ok) throw new Error(made.reason); const lib = addPersonal(emptyLibrary(), made.prebuilt); if (!lib.ok) throw new Error(lib.reason);
    const text = writeLibrary(lib.library);
    for (const bad of ["{}", "nonsense", text.replace('"w":2', '"w":-2'), text.replace('"terrainId":"water"', '"terrainId":7')]) expect(e.tool.paste(bad)).toBe(false);
    expect(e.said.every(([kind, m]) => kind === "warn" && m.startsWith("Nothing was pasted. ")), JSON.stringify(e.said)).toBe(true); expect(e.text()).toBe(before);
    expect(e.tool.paste(text)).toBe(true); expect(e.at(), "with no pointer on the map, the middle of the window").toEqual([4, 5, 5, 5]); expect(getCell(e.level(), 4, 5)!.terrainId).toBe("water");
  });
  it("an area too large for the level, too large to copy, or empty is refused with a sentence", () => {
    const big = makeMap({ width: 120, height: 10 }); big.levels[0].cells[0][0] = makeCell("stone"); big.levels.push(Object.assign(makeMap({ width: 5, height: 5 }).levels[0], { id: "small" }));
    const e = editor(big); e.mark(0, 0, 110, 5); expect(e.tool.copy()).toBeNull(); e.mark(20, 0, 25, 5); expect(e.tool.copy()).toBeNull(); expect(e.state.areaClip).toBeNull();
    e.mark(0, 0, 9, 5); expect(e.tool.copy()).not.toBeNull(); e.go("small"); expect(e.tool.paste()).toBe(false);
    expect(e.said.map((s) => s[1])).toEqual(["Nothing was copied. This area is 111 by 6 squares, and 100 by 100 is the\u00a0most.", "Nothing was copied. This area is\u00a0empty.", "Nothing was pasted. The copied area is 10 by 6 squares, and this level is 5 by\u00a05."]);
    expect(e.steps()).toBe(0);
  });
  it("Duplicate lays the copy beside the area, on a side with room", () => {
    const e = editor(plan()); e.mark(1, 1, 4, 3); e.tool.duplicate(); expect(e.at()).toEqual([5, 1, 8, 3]); expect(getCell(e.level(), 1, 1)).not.toBeNull(); expect(e.steps()).toBe(1);
    e.mark(12, 1, 15, 3); e.tool.duplicate(); expect(e.at()).toEqual([12, 4, 15, 6]);
    e.mark(0, 0, 15, 11); e.tool.duplicate(); expect(e.said.at(-1)![1]).toContain("no room beside"); expect(e.at()).toEqual([0, 0, 15, 11]);
  });
});
