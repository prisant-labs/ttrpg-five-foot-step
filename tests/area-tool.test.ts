// The Select tool's Area half (src/editor/area-tool.ts), without a page: what a move, a turn, a cut and a paste do to the map, to Undo and to the outline.
// The ops themselves are tested in tests/area.test.ts. The pointer, the keys and the windows are tested in e2e/editor-area-select.cjs.
import { beforeEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CATALOG, CATALOG_BY_ID, Generators, History, addPersonal, clone, createHistory, emptyLibrary, getCell, isConnector, makeCell, makeMap, makeObject, makePersonal, moveArea, publicNumbers, serialize, setEdge, writeLibrary, type GridMap, type Level, type Op } from "../src/core";
import { createAreaTool } from "../src/editor/area-tool";
import type { CellRect, EditorState, Hover, Selection } from "../src/editor/types";

const canon = (m: GridMap) => JSON.stringify(serialize(m));
const FLASH = "";

/** The editor as far as the tool sees it. said: every message. banner(): the one that still shows, as UI decides it. asked: every question; yes() answers the last one. */
function editor(map: GridMap) {
  const state = { map, levelIndex: 0, levelId: map.levels[0].id, mode: "2d", tool: "select", selectArea: true, selection: null, hover: null, clipboard: null, areaClip: null } as unknown as EditorState;
  const said: [string, string][] = [], asked: { title: string; message: string; go: () => void }[] = [];
  let applied = 0, changes = 0, shown: { text: string; holds?: () => boolean } | null = null;
  const level = (): Level => state.map.levels.find((l) => l.id === state.levelId)!;
  const tool = createAreaTool({
    state, level, applied: () => applied, changed: () => { changes++; }, select: (sel: Selection | null) => { state.selection = sel; },
    showArea: () => { state.tool = "select"; state.selectArea = true; }, middle: () => ({ x: 5, y: 5 }),
    toast: (m, kind, holds) => { said.push([kind ?? FLASH, m]); if (kind) shown = { text: m, holds }; }, confirmBox: (title, message, _yes, go) => { asked.push({ title, message, go }); },
  });
  History.clear();
  History.onApply = (op: Op) => { applied++; tool.noteOp(op); };
  const step = (dir: "undo" | "redo") => { History[dir](state.map); tool.afterHistory(dir); };
  return {
    state, tool, level, said, asked, undo: () => step("undo"), redo: () => step("redo"), changes: () => changes, banner: () => { if (shown?.holds && !shown.holds()) shown = null; return shown ? shown.text : ""; }, text: () => canon(state.map),
    mark: (x0: number, y0: number, x1: number, y1: number) => { state.selection = { kind: "area", x0, y0, x1, y1 }; },
    at: () => { const a = tool.current(); return a && [a.x0, a.y0, a.x1, a.y1]; },
    go: (levelId: string) => { state.levelId = levelId; state.selection = null; },
    steps: () => History.sizes().undo,
    names: (typeId = "goblin") => level().objects.filter((o) => o.typeId === typeId).map((o) => o.props.label),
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
  /** What a save in the middle of typing does: a step that is taken back before anybody sees it. */
  const PEEKS: Record<string, (e: ReturnType<typeof editor>) => void> = {
    "the map's name": (e) => History.exec(e.state.map, { t: "prop", L: null, key: "name", a: e.state.map.name, b: "Half typ" }),
    "a level's name, in two steps": (e) => { for (const b of ["Ha", "Half"]) History.exec(e.state.map, { t: "prop", L: e.level().id, key: "name", a: e.level().name, b }); },
    "a note": (e) => { const a = clone(getCell(e.level(), 0, 0)); History.exec(e.state.map, { t: "cell", L: e.level().id, x: 0, y: 0, a, b: { ...makeCell("stone"), note: "Half" } }); },
    "every label": (e) => { History.begin("Labels"); for (const a of clone(e.level().objects)) { const b = clone(a); b.props.label = "Half"; History.exec(e.state.map, { t: "obj", L: e.level().id, id: a.id, idx: null, a, b }); } History.commit(); },
  };
  const peek = (e: ReturnType<typeof editor>, what: string) => { const now = e.text(); expect(History.tentative(e.state.map, () => PEEKS[what](e), () => e.text())).not.toBe(now); expect(e.text()).toBe(now); };
  it.each(Object.keys(PEEKS))("a save in the middle of typing (%s) does not settle the area: what it stands on still comes back", (what) => {
    const e = editor(plan()), before = e.text(); e.mark(1, 1, 4, 3); for (let i = 0; i < 5; i++) e.tool.nudge(1, 0);
    expect(kept(e)).toBe(false); peek(e, what); expect(e.steps()).toBe(5);
    e.tool.nudge(5, 0); expect(kept(e)).toBe(true); peek(e, what); e.tool.nudge(-10, 0); expect(e.text()).toBe(before);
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
        if (s === "turn") { e.tool.turn(); if (!e.said.some(([, m]) => m.startsWith("There is no room"))) turns++; e.said.length = 0; } else e.tool.nudge(s.dx, s.dy);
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
        else { const was = turns; if (s === "turn") { e.tool.turn(); if (!e.said.some(([, m]) => m.startsWith("There is no room"))) turns++; e.said.length = 0; } else e.tool.nudge(s.dx, s.dy); if (e.steps() > n) { done.push([was, turns]); undone = []; } }
        expect(e.text()).toBe(direct(e.at()!, turns));
      }
    }), { seed: SEED, numRuns: 60 });
  });
  it("a tentative step between two of them changes nothing: not the map, not the outline, not a message", async () => {
    const act = fc.record({ do: fc.oneof(fc.constantFrom("turn" as const, "undo" as const, "redo" as const), fc.record({ dx: fc.integer({ min: -9, max: 9 }), dy: fc.integer({ min: -9, max: 9 }) })), peek: fc.option(fc.constantFrom(...Object.keys(PEEKS))) });
    await fc.assert(fc.property(fc.constantFrom("dungeon", "tavern", "forest", "castle"), fc.nat(40), fc.nat(15), fc.nat(15), fc.array(act, { minLength: 2, maxLength: 12 }), (setting, seed, x, y, acts) => {
      const map = Generators.newMap(setting, "area-peek-" + seed, { levels: 1 }), L = map.levels[0]; L.objects = L.objects.filter((o) => !isConnector(o)); L.objects.push(makeObject("goblin", 1, 1));
      const run = (peeks: boolean) => {
        const e = editor(clone(map)), seen: unknown[] = []; e.mark(x, y, Math.min(x + 5, L.width - 1), Math.min(y + 4, L.height - 1));
        for (const a of acts) {
          if (a.do === "turn") e.tool.turn(); else if (a.do === "undo") e.undo(); else if (a.do === "redo") e.redo(); else e.tool.nudge(a.do.dx, a.do.dy);
          if (peeks && a.peek) peek(e, a.peek);
          seen.push([e.text(), e.at(), e.steps(), e.banner()]);
        }
        return seen;
      };
      expect(run(true)).toEqual(run(false));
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

describe("an area that lands on creatures and on what the DM wrote", () => {
  type E = ReturnType<typeof editor>;
  const say = (names: string, one = false) => "Removed where the area landed: " + names + ". Undo brings " + (one ? "it" : "them") + "\u00a0back.";
  /** plan() with more objects: type, label, x, y. */
  const crowd = (...rows: [string, string, number, number][]) => { const m = plan(); for (const [type, label, x, y] of rows) { const o = makeObject(type, x, y); o.props.label = label; m.levels[0].objects.push(o); } const e = editor(m); e.mark(1, 1, 4, 3); return e; };
  const down: (e: E) => void = (e) => e.tool.nudge(0, 5); // from rows 1 to 3 to rows 6 to 8
  it.each<[string, [number, number], (e: E) => void]>([
    ["a move", [2, 7], down], ["a turn", [2, 4], (e) => e.tool.turn()], ["a paste", [8, 7], (e) => { e.tool.copy(); e.state.hover = hover(7.5, 6.5); e.tool.paste(); }], ["a duplicate", [6, 2], (e) => e.tool.duplicate()],
  ])("%s names them, and leaves plain furniture out", (_, [x, y], act) => {
    const e = crowd(["goblin", "Grik the Sly", x, y], ["chest", "Hoard", x, y], ["barrel", "", x, y], ["chest", " ", x, y]), before = e.text(); act(e);
    expect(e.said).toEqual([["warn", say("Grik the Sly and Hoard")]]); expect(e.steps()).toBe(1); expect(e.asked).toHaveLength(0);
    expect(e.names()).not.toContain("Grik the Sly"); e.undo(); expect(e.text()).toBe(before); expect(e.banner()).toBe("");
  });
  it.each<[string, string, [string, string][]]>([
    ["one with an automatic label", "Goblin 7", [["goblin", "Goblin 7"]]], ["one with no label", "Ogre", [["ogre", ""]]],
    ["several of a kind", "3 goblins and 2 wolves", [["goblin", "Goblin 7"], ["wolf", "Wolf 1"], ["goblin", ""], ["wolf", ""], ["goblin", "Goblin 9"]]],
    ["two with one name", "2 x Grik", [["goblin", "Grik"], ["goblin", "Grik"]]],
    ["names first, then kinds", "Grik, Hoard and Ogre", [["ogre", ""], ["goblin", "Grik"], ["chest", "Hoard"]]],
    ["a long list", "Grik, Snik, 3 goblins and 4 more", [["goblin", "Goblin 7"], ["goblin", "Grik"], ["ogre", ""], ["wolf", "Wolf 1"], ["goblin", "Goblin 8"], ["wolf", "Wolf 2"], ["wolf", "Wolf 3"], ["goblin", "Snik"], ["goblin", "Goblin 9"]]],
    ["a long name", "The one that nobody has…", [["goblin", "The one that nobody has ever seen by daylight"]]],
    ["a type this version does not know", "Relic", [["thing_of_a_newer_build", "Relic"], ["thing_of_a_newer_build", ""]]],
    ["stairs as well", "Hatch, Ladder and Grik", [["goblin", "Grik"], ["trapdoor", ""], ["ladder", "Up here"]]],
  ])("%s: %s", (_, names, rows) => {
    const e = crowd(...rows.map(([type, label], i) => [type, label, 1 + (i % 4), 6 + (i % 3)] as [string, string, number, number])); down(e);
    const hatch = names.replace("Hatch", CATALOG_BY_ID.trapdoor.name);
    expect(e.said).toEqual([["warn", say(hatch, !/ and | x |\d \D/.test(hatch.replace("Goblin 7", "")))]]);
  });
  it("every creature has a word for more than one of it", () => {
    const many = CATALOG.filter((c) => c.creature).map((c) => { const e = crowd([c.typeId, "", 1, 6], [c.typeId, "", 3, 7]); down(e); return e.said[0][1].match(/: 2 (.*)\. Undo/)![1]; });
    const odd = many.filter((s, i) => s !== CATALOG.filter((c) => c.creature)[i].name.toLowerCase() + "s"); // look at each new one here: does it read well?
    expect(odd).toEqual(["lizardfolk", "mummies", "wolves", "dire wolves", "winter wolves", "swarms of rats", "ochre jellies", "harpies"]);
    expect(many.filter((s) => /(s|x|z|ch|sh|man)s$/.test(s))).toEqual([]);
  });
  it("floor and plain furniture go without a word", () => { const e = crowd(["barrel", "", 2, 7], ["table", "", 3, 7]); down(e); e.tool.nudge(5, -4); expect(e.said).toEqual([]); });
  it("a floating copy never names what it carries itself, at any place", () => {
    const e = crowd(["goblin", "Grik", 3, 2], ["chest", "Hoard", 4, 3]); e.tool.copy(); e.state.hover = hover(1.5, 6.5); e.tool.paste();
    for (const [dx, dy] of [[1, 0], [0, 1], [3, 0], [0, -2]]) e.tool.nudge(dx, dy); e.tool.turn(); e.undo();
    expect(e.said).toEqual([]); expect(e.names().sort()).toEqual(["Goblin 1", "Goblin 4", "Grik", "Grik"]);
  });
  it("what the copy lays down again in the same step is not named: a paste over the room it was copied from", () => {
    const e = crowd(["goblin", "Grik", 3, 2], ["chest", "Hoard", 4, 3]); e.tool.copy(); e.state.hover = hover(1.5, 2.5); e.tool.paste();
    expect(e.said).toEqual([]); expect(e.names().sort()).toEqual(["Goblin 1", "Grik"]); expect(e.names("chest")).toEqual(["Hoard"]);
  });
  it("a second chest with the same label is named when an area with one of its own lands on it", () => {
    const e = crowd(["chest", "Hoard", 3, 2], ["chest", "Hoard", 2, 7]); down(e); expect(e.said).toEqual([["warn", say("Hoard", true)]]);
  });
  /** crowd() with floor notes, as [text, x, y]. */
  const noted = (notes: [string, number, number][], ...rows: [string, string, number, number][]) => { const e = crowd(...rows); for (const [text, x, y] of notes) (e.level().cells[y][x] ??= makeCell("stone")).note = text; return e; };
  it.each<[string, (e: E) => void]>([
    ["a move", down], ["a turn", (e) => { e.tool.nudge(0, 1); e.tool.turn(); e.tool.nudge(0, 4); }], ["a paste", (e) => { e.tool.copy(); e.state.hover = hover(1.5, 6.5); e.tool.paste(); }],
  ])("%s names a floor note that one of its own replaces, and the message goes when the note is back", (_, act) => {
    const all: [string, number, number][] = [2, 3, 4].flatMap((x) => [6, 7].map((y) => ["Loose stone", x, y] as [string, number, number])), e = noted([["Safe", 2, 2], ["Loose stone", 2, 7], ...(_ === "a turn" ? all : [])]), before = e.text(); act(e);
    expect(e.said).toEqual([["warn", say("the note “Loose stone”", true)]]);
    while (e.steps()) e.undo(); expect(e.text()).toBe(before); expect(e.banner()).toBe("");
  });
  it("does not name a note that stays under a floor without one, one of its own, or one that a copy brings again", () => {
    const e = noted([["Safe", 2, 2], ["Rope", 3, 2], ["Loose stone", 4, 7]]); down(e); expect(e.said).toEqual([]); expect(getCell(e.level(), 4, 7)!.note).toBe("Loose stone");
    const own = noted([["Safe", 2, 2], ["Rope", 3, 2]]); own.tool.nudge(1, 0); own.tool.nudge(1, 0); expect(own.said).toEqual([]);
    const over = noted([["Safe", 2, 2], ["Rope", 3, 2]]); over.tool.copy(); over.state.hover = hover(1.5, 1.5); over.tool.paste(); expect(over.said).toEqual([]);
  });
  it("a second note with the same words is named when an area with one of its own lands on it", () => { const e = noted([["Trap", 2, 2], ["Safe", 3, 2], ["Trap", 3, 7]]); down(e); expect(e.said).toEqual([["warn", say("the note “Trap”", true)]]); });
  it.each<[string, string, [string, string][], string[]]>([
    ["with a creature", "Grik and the note “Loose stone”", [["goblin", "Grik"]], ["Loose stone"]],
    ["with three that the DM named", "Grik, Snik, Zed and the note “Loose stone”", [["goblin", "Grik"], ["goblin", "Snik"], ["goblin", "Zed"]], ["Loose stone"]],
    ["two notes", "the note “Loose stone” and the note “Cold wind”", [], ["Loose stone", "Cold wind"]],
    ["two with the same words", "2 notes “Trap”", [], ["Trap", "Trap"]],
    ["three notes", "Grik, the note “Loose stone” and 2 other notes", [["goblin", "Grik"]], ["Loose stone", "Cold wind", "Trap"]],
    ["a long note on two lines", "the note “The third stone from th…”", [], ["The third\nstone from the left is loose"]],
    ["a long list, where the notes always have a place", "Grik, Snik, Ogre, the note “Loose stone”, the note “Cold wind” and 3 more", [["goblin", "Grik"], ["ogre", ""], ["wolf", "Wolf 1"], ["wolf", "Wolf 2"], ["goblin", "Snik"], ["goblin", "Goblin 9"]], ["Loose stone", "Cold wind"]],
  ])("notes, %s: %s", (_, names, rows, notes) => {
    const e = noted([["Safe", 2, 2], ["Safe too", 3, 2], ["Safe as well", 4, 2], ...notes.map((text, i) => [text, 2 + i, 7] as [string, number, number])], ...rows.map(([type, label], i) => [type, label, 1 + (i % 4), 6 + (i % 3)] as [string, string, number, number]));
    down(e); expect(e.said).toEqual([["warn", say(names, names.startsWith("the note") && !names.includes(" and "))]]);
  });
  it("a second note with the same words is named anew when the area moves on to it, and only then", () => {
    const e = noted([["Safe", 2, 2], ["Trap", 2, 7], ["Trap", 3, 7]]), trap = say("the note “Trap”", true); down(e); expect(e.said).toEqual([["warn", trap]]);
    e.tool.nudge(1, 0); expect([getCell(e.level(), 2, 7)!.note, getCell(e.level(), 3, 7)!.note]).toEqual(["Trap", "Safe"]);
    expect(e.said, "another note, so it is said again").toEqual([["warn", trap], ["warn", trap]]); expect(e.banner()).toBe(trap);
    e.tool.nudge(6, 0); expect(e.banner(), "both are back").toBe("");
  });
  it("the message stays while they are gone, is said anew when others go, and leaves when they are back", () => {
    const e = crowd(["goblin", "Grik", 2, 8], ["ogre", "", 2, 10]); e.tool.nudge(0, 5); expect(e.banner()).toBe(say("Grik", true));
    e.tool.nudge(1, 0); expect(e.said, "still on Grik: said once").toHaveLength(1); expect(e.banner()).toBe(say("Grik", true));
    e.tool.nudge(-1, 2); expect(e.banner()).toBe(say("Grik and Ogre"));
    e.tool.nudge(0, 1); expect(e.banner(), "Grik is back, the ogre is not").toBe(say("Ogre", true));
    e.tool.nudge(6, 0); expect(e.names("ogre")).toHaveLength(1); expect(e.banner()).toBe("");
    e.undo(); e.undo(); e.undo(); e.undo(); expect(e.at()).toEqual([1, 6, 4, 8]); e.undo(); expect(e.names()).toContain("Grik"); expect(e.banner()).toBe("");
  });
  it("Undo and Redo onto them say it again, and the next move there does not", () => {
    const e = crowd(["goblin", "Grik", 2, 8]); e.tool.nudge(0, 5); e.tool.nudge(0, 1); expect(e.said).toHaveLength(1);
    e.undo(); expect(e.names()).not.toContain("Grik"); expect(e.banner(), "one Undo, and the area still lies on Grik").toBe(say("Grik", true)); expect(e.said).toHaveLength(2);
    e.undo(); expect(e.names()).toContain("Grik"); expect(e.banner()).toBe("");
    e.redo(); expect(e.names()).not.toContain("Grik"); expect(e.banner()).toBe(say("Grik", true)); expect(e.said).toHaveLength(3);
    e.tool.nudge(6, 0); expect(e.names()).toContain("Grik"); expect(e.banner()).toBe("");
    e.undo(); expect(e.names(), "the Undo puts the area back on Grik").not.toContain("Grik"); expect(e.banner()).toBe(say("Grik", true));
    e.tool.nudge(0, 1); expect(e.names()).not.toContain("Grik"); expect(e.banner()).toBe(say("Grik", true)); expect(e.said).toHaveLength(4);
  });
  it("after any row of moves, turns, Undos and Redos, the message names what is gone and nothing else", async () => {
    const NAMES = ["Grik", "Snik", "Boss"], spot = fc.record({ x: fc.nat(13), y: fc.integer({ min: 4, max: 11 }) }), step = fc.integer({ min: -3, max: 3 });
    const act = fc.oneof({ weight: 3, arbitrary: fc.record({ dx: step, dy: step }) }, { weight: 2, arbitrary: fc.constantFrom("turn" as const, "undo" as const, "undo" as const, "redo" as const) });
    await fc.assert(fc.property(fc.uniqueArray(spot, { minLength: 3, maxLength: 3, selector: (p) => p.x + "," + p.y }), fc.array(act, { minLength: 2, maxLength: 14 }), (spots, acts) => {
      const m = makeMap({ width: 14, height: 12 }), L = m.levels[0]; for (const row of L.cells) for (let x = 0; x < 14; x++) row[x] = makeCell("stone");
      spots.forEach(({ x, y }, i) => { const o = makeObject("goblin", x, y); o.props.label = NAMES[i]; L.objects.push(o); });
      const e = editor(m); e.mark(2, 1, 4, 2);
      for (const a of acts) {
        if (a === "turn") e.tool.turn(); else if (a === "undo") e.undo(); else if (a === "redo") e.redo(); else e.tool.nudge(a.dx, a.dy);
        const here = e.names(), gone = NAMES.filter((n) => !here.includes(n));
        expect(e.banner()).toBe(gone.length ? say(gone.join(", ").replace(/, (?=[^,]*$)/, " and "), gone.length === 1) : "");
      }
    }), { seed: 20261225, numRuns: 200 });
  });
  it("another step takes it away as well: an edit of something else, a Delete, a paste", () => {
    const others: ((e: E) => void)[] = [(e) => PROP(e), (e) => e.tool.remove(), (e) => { e.tool.copy(); e.state.hover = hover(10.5, 5.5); e.tool.paste(); }];
    for (const act of others) { const e = crowd(["goblin", "Grik", 2, 7]); down(e); expect(e.banner()).not.toBe(""); act(e); expect(e.names()).not.toContain("Grik"); expect(e.banner()).toBe(""); }
  });
  const PROP = (e: E) => History.exec(e.state.map, { t: "prop", L: null, key: "name", a: e.state.map.name, b: "Renamed" });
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
  /** plan() with Snik, whom the DM named, before the room's goblin in the list, and Grik in the room after it. Players see Snik as Goblin 2. */
  function named() {
    const m = plan(), L = m.levels[0], put = (type: string, label: string, x: number, y: number) => { const o = makeObject(type, x, y); o.props.label = label; L.objects.push(o); };
    put("goblin", "Snik", 13, 9); put("goblin", "Grik", 3, 2); put("goblin", "", 4, 3); put("goblin", "Boss", 13, 10); put("goblin", "", 13, 11);
    L.objects.unshift(...L.objects.splice(2, 1)); m.levels.push(Object.assign(makeMap({ width: 16, height: 12 }).levels[0], { id: "lvl_two" }));
    const e = editor(m); e.mark(1, 1, 4, 3); return e;
  }
  const players = (e: ReturnType<typeof editor>) => [...publicNumbers(e.level())].map(([o, n]) => [o.typeId, o.props.label, n].join("|")).sort();
  const cutIt = (e: ReturnType<typeof editor>) => { let text = ""; e.tool.cut((c) => { text = c.text; }); return text; };
  const pasteAt = (e: ReturnType<typeof editor>, x: number, y: number, text?: string) => { e.state.hover = hover(x + 0.5, y + 0.5); return e.tool.paste(text); };
  it("what was cut comes back with its labels, and players see every number as before", () => {
    const e = named(), before = players(e), start = e.text(), text = cutIt(e); expect(players(e), "without the room's goblin, Snik is another number").not.toEqual(before.filter((s) => /Snik|Boss/.test(s)));
    expect(pasteAt(e, 7, 6, text)).toBe(true);
    expect(e.names().sort()).toEqual(["", "", "Boss", "Goblin 1", "Grik", "Snik"]); expect(players(e)).toEqual(before); expect(e.said).toEqual([]);
    e.tool.nudge(1, 1); e.tool.turn(); e.tool.nudge(-3, 0); expect(players(e), "also while it floats on").toEqual(before);
    e.tool.turn(); e.tool.turn(); e.tool.turn(); e.tool.nudge(1 - e.at()![0], 1 - e.at()![1]); expect(e.text(), "and back in its place the map is as it was before the cut").toBe(start);
    while (e.steps()) e.undo(); expect(e.text()).toBe(start);
  });
  it("a second paste is a copy: its creatures get new numbers, and the message says so", () => {
    const e = named(), text = cutIt(e); pasteAt(e, 7, 6, text); const seen = players(e);
    pasteAt(e, 7, 0, text); expect(e.names().sort()).toEqual(["", "", "", "Boss", "Goblin 1", "Goblin 9", "Grik", "Grik", "Snik"]);
    expect(players(e)).toEqual(expect.arrayContaining(seen)); expect(e.said).toEqual([["warn", "In the copy, Goblin 1 is now Goblin 9, because the old number is\u00a0taken."]]);
    e.undo(); expect(e.banner()).toBe(""); expect(players(e)).toEqual(seen);
  });
  it("after an Undo of the paste, the next one brings them back again, and after an Undo of the cut it is a copy", () => {
    const e = named(), before = players(e), text = cutIt(e); pasteAt(e, 7, 6, text); e.undo(); pasteAt(e, 1, 8, text); expect(players(e)).toEqual(before);
    e.undo(); e.undo(); pasteAt(e, 1, 8, text); expect(e.names().sort()).toEqual(["", "", "", "Boss", "Goblin 1", "Goblin 9", "Grik", "Grik", "Snik"]);
  });
  it("only a label that another creature has got by then changes, and the message names it", () => {
    const e = named(), text = cutIt(e), o = makeObject("goblin", 14, 1); o.props.label = "Goblin 1"; History.exec(e.state.map, { t: "obj", L: e.level().id, id: o.id, idx: e.level().objects.length, a: null, b: o });
    pasteAt(e, 7, 6, text); expect(e.names().filter((s) => /^Goblin/.test(s)).sort()).toEqual(["Goblin 1", "Goblin 7"]); expect(e.names()).toContain("Grik");
    expect(e.said).toEqual([["warn", "Goblin 1 is now Goblin 7, because the old number is\u00a0taken."]]); e.undo(); expect(e.banner()).toBe("");
  });
  it("a label that changes only when the area moves on is named then, together with what the area lands on", () => {
    const told = (n: number) => "Goblin 1 is now Goblin " + n + ", because the old number is\u00a0taken.", put = (e: ReturnType<typeof editor>, label: string, x: number, y: number) => { const o = makeObject("goblin", x, y); o.props.label = label; History.exec(e.state.map, { t: "obj", L: e.level().id, id: o.id, idx: e.level().objects.length, a: null, b: o }); };
    const e = named(), text = cutIt(e); put(e, "Goblin 1", 9, 8); put(e, "Zug", 13, 7);
    pasteAt(e, 7, 6, text); expect(e.names().filter((s) => /^Goblin/.test(s)), "it lies on the other Goblin 1").toEqual(["Goblin 1"]); expect(e.said).toEqual([]);
    e.tool.nudge(0, 3); expect(e.names().filter((s) => /^Goblin/.test(s)).sort()).toEqual(["Goblin 1", "Goblin 8"]); expect(e.said).toEqual([["warn", told(8)]]);
    e.tool.nudge(-1, 0); expect(e.said, "said once").toHaveLength(1); expect(e.banner()).toBe(told(8));
    e.tool.nudge(1, -3); expect(e.names()).not.toContain("Goblin 8"); expect(e.banner(), "it has the old number again").toBe("");
    e.tool.nudge(3, 0); expect(e.names()).toContain("Goblin 7"); expect(e.names()).not.toContain("Zug"); expect(e.banner()).toBe("Removed where the area landed: Zug. Undo brings it\u00a0back. " + told(7));
    e.undo(); expect(e.banner()).toBe(""); e.redo(); expect(e.banner()).toMatch(/Zug.*Goblin 7/);
  });
  it("Redo of a paste says again which numbers changed", () => {
    const e = named(), text = cutIt(e); pasteAt(e, 7, 6, text); pasteAt(e, 7, 0, text); const told = e.banner(); expect(told).toMatch(/^In the copy, Goblin 1 is now Goblin 9,/);
    e.undo(); expect(e.banner()).toBe(""); e.redo(); expect(e.banner()).toBe(told);
  });
  it("on another level the labels come along too, and a creature there that has one keeps it", () => {
    const e = named(), text = cutIt(e); e.go("lvl_two"); pasteAt(e, 2, 2, text); expect(e.names()).toEqual(["Goblin 1", "Grik", ""]); expect(e.said).toEqual([]);
    e.undo(); const o = makeObject("goblin", 14, 1); o.props.label = "Goblin 1"; e.level().objects.push(o); pasteAt(e, 2, 2, text); expect(e.names()).toEqual(["Goblin 1", "Goblin 4", "Grik", ""]); expect(e.said).toHaveLength(1);
  });
  it("a copy, a duplicate and another tab give new numbers and leave every creature that is there as it is; another tab cannot know of the cut, and says what changed", () => {
    for (const lay of [(e: ReturnType<typeof editor>) => pasteAt(e, 7, 6, e.tool.copy()!.text), (e: ReturnType<typeof editor>) => { e.tool.duplicate(); }]) {
      const e = named(), before = players(e); lay(e); expect(players(e)).toEqual(expect.arrayContaining(before)); expect(e.names()).toContain("Goblin 9"); expect(e.said).toEqual([]);
    }
    const text = cutIt(named()), tab = named(), before = players(tab); pasteAt(tab, 7, 6, text);
    expect(players(tab)).toEqual(expect.arrayContaining(before)); expect(tab.said).toEqual([["warn", "In the copy, Goblin 1 is now Goblin 9, because the old number is\u00a0taken."]]);
  });
  it("many new numbers make a short message", () => {
    const m = plan(), L = m.levels[0]; for (let i = 2; i <= 6; i++) { const o = makeObject("goblin", 1 + (i % 4), 1 + (i % 3)); o.props.label = "Goblin " + i; L.objects.push(o); }
    const e = editor(m); e.mark(1, 1, 4, 3); const text = cutIt(e); pasteAt(e, 7, 6, text); pasteAt(e, 7, 0, text);
    expect(e.said).toEqual([["warn", "In the copy, Goblin 1 is now Goblin 7, Goblin 2 is now Goblin 8, Goblin 3 is now Goblin 9 and 3 more have new numbers, because the old ones are\u00a0taken."]]);
  });
  it("any area that is cut and pasted on its level brings back every label, number and place in the list", async () => {
    const LABELS = ["", "Grik", "Snik", "Goblin 1", "Goblin 2", "Goblin 3", "Goblin 07", "Goblin 100", "Wolf 1", "Wolf 2"];
    await fc.assert(fc.property(fc.uniqueArray(fc.record({ type: fc.constantFrom("goblin", "goblin", "wolf", "chest"), label: fc.constantFrom(...LABELS), x: fc.nat(19), y: fc.nat(9) }), { minLength: 1, maxLength: 14, selector: (r) => (r.label ? r.type + r.label : r.x + "," + r.y) }), fc.nat(5), fc.nat(5), fc.nat(16), fc.nat(3), (rows, x0, y0, tx, turns) => {
      const m = makeMap({ width: 20, height: 20 }), L = m.levels[0];
      for (let y = 0; y < 10; y++) for (let x = 0; x < 20; x++) L.cells[y][x] = makeCell("stone");
      for (const r of rows) { const o = makeObject(r.type, r.x, r.y); o.props.label = r.label; L.objects.push(o); }
      const list = () => { const n = publicNumbers(e.level()); return e.level().objects.map((o) => [o.typeId, o.props.label, n.get(o)]); };
      const e = editor(m), was = list(), start = e.text(); e.mark(x0, y0, x0 + 3, y0 + 3);
      const text = cutIt(e); if (!text) return; // nothing in it
      pasteAt(e, tx, 12, text); for (let i = 0; i < turns; i++) e.tool.turn();
      expect(list()).toEqual(was); expect(e.said).toEqual([]);
      while (e.steps()) e.undo(); expect(e.text()).toBe(start);
    }), { seed: 20261225, numRuns: 80 });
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
