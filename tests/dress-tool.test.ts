// Dress a room and Scatter in the editor (issue #40, src/editor/dress-tool.ts), without a page: what a click, a stroke and Another arrangement do to the
// map and to Undo, and what the DM is told. What goes where is tested in tests/dress.test.ts. The panel, the pointer and the keys are in e2e/editor-dress-room.cjs.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, History, SCATTER_KINDS, getCell, makeCell, makeMap, makeObject, canonical, setEdge, type GridMap, type Level } from "../src/core";
import { createDressTool } from "../src/editor/dress-tool";
import type { EditorState, Hover, Overlay } from "../src/editor/types";

/** The editor as far as the tool sees it. said: every message, a banner's with its kind. */
function editor(map: GridMap) {
  const state = { map, levelIndex: 0, levelId: map.levels[0].id, mode: "2d", tool: "object", objectMode: "dress", dressThemeId: "crypt", scatterKindId: "bones", dressDensity: "normal", scatterSize: 1, dressSeed: "" } as unknown as EditorState;
  const said: { text: string; kind?: string }[] = [], notes: { text: string; holds?: () => boolean }[] = [], banners: typeof notes = [];
  const level = (): Level => state.map.levels.find((l) => l.id === state.levelId)!;
  const tool = createDressTool({ state, level, changed: () => {}, toast: (text, kind, holds) => { said.push({ text, kind }); (kind ? banners : notes).push({ text, holds }); } });
  History.clear();
  let clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  return {
    state, tool, level, text: () => JSON.stringify(canonical(state.map)), steps: () => History.sizes().undo, last: () => said[said.length - 1],
    /** The passing note at the bottom, as long as it holds. */
    note: () => { const n = notes[notes.length - 1]; return n && (!n.holds || n.holds()) ? n.text : ""; },
    banner: () => { const n = banners[banners.length - 1]; return n && (!n.holds || n.holds()) ? n.text : ""; },
    said, undo: () => History.undo(state.map), redo: () => History.redo(state.map),
    /** A click, long enough after the one before not to be a double click. */
    click: (x: number, y: number, later = 5000) => { clock += later; tool.fill(at(x, y)); },
    stroke: (points: [number, number][], erase = false) => { const d = tool.start(at(...points[0]), erase); for (const p of points.slice(1)) tool.pull(d, at(...p)); tool.drop(d); return d; },
    show: (x: number, y: number, alt = false): Overlay => { const ov: Overlay = {}; tool.show(ov, at(x, y), null, alt); return ov; },
  };
}
const at = (cx: number, cy: number): Hover => ({ cx, cy, wx: cx + 0.5, wy: cy + 0.5, px: 0, py: 0, inside: cx >= 0 && cy >= 0, edge: null });
/** Two rooms of 8 by 7 with a door between them, a table that the DM placed in the first, and empty map to the right. */
function plan() {
  const map = makeMap({ width: 24, height: 9 }), L = map.levels[0];
  L.id = "lvl_plan"; // the level is part of the seed, and makeMap draws a new id each time
  for (const x0 of [0, 8]) {
    for (let y = 0; y < 7; y++) for (let x = x0; x < x0 + 8; x++) L.cells[y][x] = makeCell("stone");
    for (let x = x0; x < x0 + 8; x++) for (const y of [0, 7]) setEdge(L, x, y, "n", { type: "wall" });
    for (let y = 0; y < 7; y++) for (const x of [x0, x0 + 8]) setEdge(L, x, y, "w", { type: x === 8 && y === 3 ? "door" : "wall" });
  }
  const own = makeObject("table", 3, 3); own.id = "own"; L.objects.push(own);
  return map;
}
/** One room that fills its map, with a door in the south wall. */
function room(w: number, h: number): GridMap {
  const map = makeMap({ width: w, height: h }), L = map.levels[0];
  L.id = "lvl_room";
  for (const row of L.cells) for (let x = 0; x < w; x++) row[x] = makeCell("stone");
  for (let x = 0; x < w; x++) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, h, "n", { type: x === Math.floor(w / 2) ? "door" : "wall" }); }
  for (let y = 0; y < h; y++) for (const x of [0, w]) setEdge(L, x, y, "w", { type: "wall" });
  return map;
}
const layout = (L: Level) => L.objects.map((o) => o.typeId + o.x + "," + o.y).sort().join();

beforeEach(() => { vi.restoreAllMocks(); });

describe("Dress a room", () => {
  it("a click fills the room in one step, keeps what was there, and one Undo takes it all back", () => {
    const e = editor(plan()), before = e.text();
    e.click(1, 1);
    expect(e.level().objects.length).toBeGreaterThan(8);
    expect(e.level().objects[0]).toMatchObject({ id: "own", x: 3, y: 3 });
    expect(e.level().objects.every((o) => o.x < 8)).toBe(true);
    expect(e.steps()).toBe(1);
    expect(e.last().text).toMatch(/^Crypt: \d+ things added\. R\u00a0tries another\u00a0arrangement\.$/);
    e.undo();
    expect(e.text()).toBe(before);
  });
  it("the outline is the room's own border, and a square without floor has none", () => {
    const e = editor(plan()), ov = e.show(10, 2);
    expect([...ov.squares!.cells]).toHaveLength(56);
    expect(ov.edges).toHaveLength(30);
    expect(ov.edges).toContainEqual({ x: 8, y: 3, side: "w" });
    expect(ov.edges!.every((q) => q.x >= 8)).toBe(true);
    expect(e.show(20, 2)).toEqual({});
    e.click(10, 2); expect(e.show(10, 4).squares, "no tint over the finished room").toBeUndefined(); expect(e.show(10, 4).edges).toHaveLength(30); expect(e.show(1, 1).squares).toBeTruthy();
    // It follows a change of the walls.
    History.exec(e.state.map, { t: "edge", L: e.state.levelId, x: 8, y: 3, side: "w", a: { x: 8, y: 3, side: "w", type: "door", state: "closed" }, b: null } as never);
    expect(e.show(10, 2).edges).toHaveLength(46);
    expect([...e.show(1, 1).squares!.cells]).toHaveLength(112);
  });
  it("the second press of a double click adds nothing, and says nothing", () => {
    const e = editor(plan());
    e.click(1, 1); const once = e.text();
    e.click(2, 1, 200);
    expect([e.text(), e.steps(), e.said.length]).toEqual([once, 1, 1]);
    e.click(9, 1, 200); // another room at once is meant
    expect(e.steps()).toBe(2);
  });
  it("uses the seed it is given once, and a new one after that", () => {
    const map = plan(), same = structuredClone(map), a = editor(map); a.state.dressSeed = "pin"; a.click(1, 1);
    const first = layout(a.level()); expect(a.state.dressSeed).toBe("");
    const b = editor(same); b.state.dressSeed = "pin"; b.click(1, 1);
    expect(layout(b.level())).toBe(first);
  });
});

describe("Another arrangement", () => {
  it("replaces the last dressing in one step, and Undo goes back to the arrangement before it", () => {
    const e = editor(plan());
    e.click(1, 1); const one = e.text(), was = layout(e.level());
    e.tool.again(); const two = e.text();
    expect(layout(e.level())).not.toBe(was);
    expect(e.level().objects[0].id).toBe("own");
    expect(e.steps()).toBe(2);
    e.undo(); expect(e.text()).toBe(one);
    expect(e.tool.last(), "it goes on from there").toBe(true);
    e.redo(); expect(e.text()).toBe(two);
    e.undo(); e.tool.again(); expect(e.steps()).toBe(2);
    e.undo(); e.undo(); expect(e.level().objects).toHaveLength(1);
  });
  it("does not pile up over many turns", () => {
    const e = editor(plan()); e.click(1, 1);
    for (let i = 0; i < 30; i++) e.tool.again();
    const cells = new Set<string>();
    for (const o of e.level().objects) { expect(cells.has(o.x + "," + o.y)).toBe(false); cells.add(o.x + "," + o.y); }
    expect(new Set(e.level().objects.map((o) => o.id)).size).toBe(e.level().objects.length);
    expect(e.steps()).toBe(31);
    while (e.steps()) e.undo();
    expect(e.level().objects).toHaveLength(1);
  });
  it("takes the theme and the fullness that are chosen now", () => {
    const e = editor(plan()); e.click(1, 1);
    e.state.dressThemeId = "library"; e.tool.again();
    expect(e.level().objects.some((o) => o.typeId === "bookshelf")).toBe(true);
    expect(e.level().objects.some((o) => o.typeId === "sarcophagus")).toBe(false);
  });
  it("leaves the room alone after any other change, and works again once that is undone", () => {
    const e = editor(plan()); e.click(1, 1);
    const L = e.level(), moved = L.objects[2], b = { ...moved, x: moved.x, rotation: (moved.rotation + 90) % 360 };
    History.exec(e.state.map, { t: "obj", L: L.id, id: moved.id, idx: null, a: { ...moved }, b });
    const text = e.text();
    expect(e.tool.last()).toBe(false);
    e.tool.again();
    expect(e.text()).toBe(text);
    expect(e.last()).toMatchObject({ kind: "warn" }); expect(e.last().text).toMatch(/while nothing else has\u00a0changed/);
    e.undo(); expect(e.tool.last()).toBe(true);
    e.tool.again(); expect(e.text()).not.toBe(text);
  });
  it("does nothing before the first room, on another level and on another map", () => {
    const map = plan(), up = structuredClone(map.levels[0]); up.id = "up"; up.objects[0].id = "upstairs"; map.levels.push(up);
    const e = editor(map); e.tool.again(); expect([e.steps(), e.last().kind]).toEqual([0, "warn"]);
    e.click(1, 1); e.state.levelId = "up"; expect(e.tool.last()).toBe(false);
    const text = e.text(); e.tool.again(); expect(e.text()).toBe(text);
    e.state.levelId = map.levels[0].id; expect(e.tool.last()).toBe(true);
    History.clear(); e.state.map = plan(); e.state.levelId = e.state.map.levels[0].id; expect(e.tool.last()).toBe(false);
  });
  it("after a second click on the same room it re-arranges the whole room, and Undo goes back click by click", () => {
    for (const t of DRESS_THEMES) for (const seed of ["a", "b", "c"]) {
      const e = editor(plan()); e.state.dressThemeId = t.id; e.state.dressDensity = "sparse"; e.state.dressSeed = "1" + seed; e.click(1, 1); const one = e.text();
      e.state.dressDensity = "crowded"; e.state.dressSeed = "2" + seed; e.click(6, 5); const two = e.text(), was = new Set(e.level().objects.map((o) => o.id)); // the second click adds the rest of a crowded room
      expect(e.steps(), t.id).toBe(2);
      e.state.dressSeed = "3" + seed; e.tool.again();
      expect(e.steps(), t.id).toBe(3);
      expect(e.level().objects.filter((o) => was.has(o.id)).map((o) => o.id), t.id).toEqual(["own"]);
      e.undo(); expect(e.text()).toBe(two); e.undo(); expect(e.text()).toBe(one);
    }
  });
  it("after a click on another room and back, it re-arranges all of the room that was clicked last, and only that one", () => {
    const e = editor(plan()); e.state.dressDensity = "sparse"; e.click(1, 1); e.click(9, 1);
    const inFirst = () => e.level().objects.filter((o) => o.x < 8 && o.id !== "own").map((o) => o.id), other = e.level().objects.filter((o) => o.x >= 8).map((o) => o.id), was = new Set(inFirst());
    e.state.dressDensity = "normal"; e.click(1, 1); expect(e.steps()).toBe(3);
    e.tool.again();
    expect(inFirst().filter((id) => was.has(id))).toEqual([]);
    expect(e.level().objects.filter((o) => o.x >= 8).map((o) => o.id)).toEqual(other);
  });
  it("leaves the things of another theme, when the DM dressed the room with one after the other", () => {
    const e = editor(plan()); e.state.dressThemeId = "crypt"; e.state.dressDensity = "sparse"; e.click(1, 1); const crypt = e.level().objects.map((o) => o.id);
    e.state.dressThemeId = "storeroom"; e.click(1, 1); expect(e.steps()).toBe(2);
    e.tool.again(); const now = e.level().objects.map((o) => o.id);
    expect(crypt.filter((id) => !now.includes(id))).toEqual([]);
  });
  it("on open ground it fills the patch round the last click anew, and leaves what lies outside it", () => {
    const map = makeMap({ width: 60, height: 60 }); for (const row of map.levels[0].cells) row.fill(makeCell("cave"));
    map.levels[0].id = "lvl_cave"; // a fixed id and fixed seeds: about one arrangement in 80 has only five things near the click, so a test left to chance would fail now and then
    const e = editor(map), near = (o: { x: number; y: number }) => Math.hypot(o.x - 31, o.y - 30) < 8, seed = (s: string) => { e.state.dressSeed = s; };
    e.state.dressDensity = "sparse"; seed("a"); e.click(18, 30); seed("b"); e.click(30, 30); const west = e.level().objects.filter((o) => o.x < 20).map((o) => o.id);
    e.state.dressDensity = "normal"; seed("c"); e.click(31, 30); expect(e.steps()).toBe(3); const was = new Set(e.level().objects.filter(near).map((o) => o.id));
    seed("d"); e.tool.again();
    expect(e.level().objects.filter((o) => was.has(o.id))).toEqual([]);
    expect(e.level().objects.filter((o) => o.x < 20).map((o) => o.id)).toEqual(west);
    expect(e.level().objects.filter(near).length).toBeGreaterThan(5);
  });
  it("says so when nothing else fits", () => {
    const map = makeMap({ width: 5, height: 5 }); map.levels[0].cells[2][2] = makeCell("stone"); // one square
    const e = editor(map); e.state.dressThemeId = "kitchen"; e.click(2, 2);
    expect(e.level().objects.length).toBe(1);
    const n = e.steps(); for (let i = 0; i < 20 && e.last().kind !== "warn"; i++) e.tool.again();
    expect(e.level().objects.length).toBe(1);
    expect(e.steps()).toBeGreaterThanOrEqual(n);
  });
  it("is offered only where there is one, and is then there: small rooms of every theme", () => {
    let offered = 0, not = 0;
    for (const t of DRESS_THEMES) for (const [w, h] of [[1, 1], [2, 1], [2, 2], [3, 3], [4, 4]]) for (const density of ["sparse", "crowded"] as const) for (const seed of ["a", "b"]) {
      const e = editor(room(w, h)); e.state.dressThemeId = t.id; e.state.dressDensity = density; e.state.dressSeed = seed; e.click(0, 0);
      if (!e.steps()) continue;
      const offers = /R\u00a0tries/.test(e.note()), was = layout(e.level()); e.state.dressSeed = seed + "r"; e.tool.again();
      if (offers) { offered++; expect([e.steps(), layout(e.level()) !== was], t.id + " in " + w + " by " + h).toEqual([2, true]); }
      else { not++; expect(e.last().kind, t.id + " in " + w + " by " + h).toBe("warn"); expect(e.steps()).toBe(1); }
    }
    expect([offered > 100, not > 10], offered + " offered, " + not + " not").toEqual([true, true]);
  });
  it("is clearly different: in every theme and room, at least a quarter of the things have moved", () => {
    for (const t of DRESS_THEMES) for (const [w, h] of [[6, 6], [10, 8], [16, 12]]) for (const density of ["sparse", "normal", "crowded"] as const) for (const seed of ["a", "b", "c"]) {
      const e = editor(room(w, h)); e.state.dressThemeId = t.id; e.state.dressDensity = density; e.state.dressSeed = seed; e.click(1, 1);
      const things = () => e.level().objects.map((o) => o.typeId + o.x + "," + o.y), was = new Set(things());
      e.state.dressSeed = seed + "r"; e.tool.again(); const now = things();
      expect(now.filter((o) => !was.has(o)).length * 4, t.id + " in " + w + " by " + h + ", " + density + " " + seed).toBeGreaterThanOrEqual(Math.max(now.length, was.size) - 4);
    }
  }, 30_000); // 324 rooms, each set out twice: 1.5 seconds here, and over 5 on a slow machine on GitHub
});

describe("the passing note, R tries another arrangement", () => {
  const dressed = () => { const e = editor(plan()); e.click(1, 1); expect(e.note()).toMatch(/^Crypt: \d+ things added\. R\u00a0tries another\u00a0arrangement\.$/); return e; };
  it("stays while R does that", () => {
    const e = dressed(); e.state.dressThemeId = "tavern"; expect(e.note()).not.toBe("");
    e.tool.again(); expect(e.note()).toMatch(/^Tavern: /);
    const map = makeMap({ width: 60, height: 60 }); for (const row of map.levels[0].cells) row.fill(makeCell("cave"));
    const c = editor(map); c.click(30, 30); expect(c.last().kind).toBe("warn"); expect(c.note(), "an open cave gets both messages").not.toBe("");
  });
  it("goes away with an Undo, any other change, another way of working, a selection, another level, and a message that nothing was added", () => {
    const ends: [string, (e: ReturnType<typeof editor>) => void][] = [
      ["Undo", (e) => e.undo()], ["a stroke", (e) => e.stroke([[10, 3]])], ["Scatter", (e) => { e.state.objectMode = "scatter"; }], ["another tool", (e) => { e.state.tool = "select"; }],
      ["Select all", (e) => { e.state.selection = { kind: "object", ids: ["own"] } as never; }], ["the walk", (e) => { e.state.mode = "fp"; }], ["another level", (e) => { e.state.levelId = "up"; }],
      ["a click off the floor", (e) => e.click(20, 3)],
    ];
    for (const [name, end] of ends) { const e = dressed(); end(e); expect(e.note(), name).toBe(""); }
  });
  it("a click that adds nothing to the room just dressed offers R, and one on another room does not", () => {
    const e = dressed(); for (let i = 0; i < 6; i++) e.click(1, 1);
    expect(e.last()).toMatchObject({ kind: "warn" }); expect(e.last().text).toMatch(/nothing was\u00a0added\. R\u00a0tries another\u00a0arrangement\.$/);
    const n = e.steps(); expect(e.banner()).not.toBe(""); e.tool.again(); expect(e.steps()).toBe(n + 1);
    expect(e.banner(), "the banner goes away once R did it").toBe(""); expect(e.note()).not.toBe("");
    for (const x of [1, 9]) for (let i = 0; i < 6; i++) e.click(x, 1);
    e.click(1, 1);
    expect(e.last().text).toMatch(/nothing was\u00a0added\.$/);
  });
});

describe("why nothing happened, in plain words", () => {
  const refused = (e: ReturnType<typeof editor>, x: number, y: number) => { const before = e.text(); e.click(x, y); expect(e.text()).toBe(before); expect(e.steps()).toBe(0); expect(e.last().kind).toBe("warn"); return e.last().text; };
  it("no floor, floor that holds nothing, a full room, a room that has it all, and no room left", () => {
    expect(refused(editor(plan()), 20, 3)).toMatch(/There is no floor here/);
    const wet = plan(); for (const row of wet.levels[0].cells) for (let x = 0; x < 8; x++) if (row[x]) row[x] = makeCell("water");
    expect(refused(editor(wet), 1, 1)).toMatch(/Nothing can stand on this floor/);
    const full = plan(); for (let y = 0; y < 7; y++) for (let x = 0; x < 8; x++) full.levels[0].objects.push(makeObject("crate", x, y));
    expect(refused(editor(full), 1, 1)).toMatch(/every square of this room/);
    const tiny = makeMap({ width: 3, height: 3 }); tiny.levels[0].cells[1][1] = makeCell("stone"); setEdge(tiny.levels[0], 1, 1, "n", { type: "door" });
    const t = editor(tiny); t.state.dressThemeId = "barracks"; expect(refused(t, 1, 1)).toMatch(/would block a door/);
    const e = editor(plan()); for (let i = 0; i < 6; i++) e.click(1, 1);
    expect(e.last().text).toMatch(/already has its share of crypt things/);
  });
  it("an open cave: says which part was filled, in feet", () => {
    const map = makeMap({ width: 60, height: 60 }); for (const row of map.levels[0].cells) row.fill(makeCell("cave"));
    const e = editor(map); e.click(30, 30);
    expect(e.last()).toMatchObject({ kind: "warn" }); expect(e.last().text).toMatch(/only the part within 50 feet of your click was filled/);
    for (const o of e.level().objects) expect(Math.hypot(o.x - 30, o.y - 30)).toBeLessThanOrEqual(10);
    expect(e.show(40, 30).edges).not.toEqual(e.show(30, 30).edges);
  });
  it("every message keeps its last two words together", () => {
    const texts = [...new Set(collect())];
    expect(texts.length).toBeGreaterThan(8);
    for (const m of texts) expect(m, m).toMatch(/\u00a0\S+$/);
  });
  function collect(): string[] {
    const all: string[] = [];
    const run = (map: GridMap, fn: (e: ReturnType<typeof editor>) => void) => { const e = editor(map); fn(e); all.push(...e.said.map((s) => s.text)); };
    run(plan(), (e) => { e.tool.again(); e.click(20, 3); for (let i = 0; i < 6; i++) e.click(1, 1); e.stroke([[20, 1]]); e.state.scatterKindId = "cobwebs"; e.stroke([[10, 3]]); e.stroke([[3, 3]]); });
    run(plan(), (e) => { e.stroke([[10, 3]]); e.stroke([[10, 3]]); });
    const wet = plan(); for (const row of wet.levels[0].cells) for (let x = 0; x < 8; x++) if (row[x]) row[x] = makeCell("water");
    run(wet, (e) => e.click(1, 1));
    const cave = makeMap({ width: 60, height: 60 }); for (const row of cave.levels[0].cells) row.fill(makeCell("cave"));
    run(cave, (e) => e.click(30, 30));
    return all;
  }
});

describe("Scatter", () => {
  it("one stroke is one step, on the painted squares only, with no gap in a fast drag", () => {
    const e = editor(plan()), before = e.text(); e.state.dressDensity = "crowded";
    const d = e.stroke([[8, 1], [15, 1], [15, 6]]);
    expect(d.cells.size).toBe(13);
    const on = e.level().objects.filter((o) => o.typeId === "bones");
    expect(on.length).toBeGreaterThan(2);
    for (const o of on) expect(o.y === 1 || o.x === 15).toBe(true);
    expect(e.steps()).toBe(1);
    e.undo(); expect(e.text()).toBe(before);
  });
  it("the same squares again add nothing, make no step, and say why", () => {
    for (const kind of SCATTER_KINDS) {
      const e = editor(plan()); e.state.scatterKindId = kind.id; e.state.scatterSize = 3;
      const over: [number, number][] = [[9, 1], [14, 1], [14, 5], [9, 5]];
      e.stroke(over); const text = e.text(); expect(e.steps(), kind.id).toBe(1);
      for (let i = 0; i < 4; i++) e.stroke(over);
      expect([e.text(), e.steps()], kind.id).toEqual([text, 1]);
      expect(e.last().text).toMatch(/already have their share/);
    }
  });
  it("the brush is as wide as it says, and stops at the map's edge", () => {
    const e = editor(plan()); e.state.scatterSize = 3;
    expect([...e.stroke([[10, 3]]).cells.values()].map((c) => c.x + "," + c.y).sort()).toEqual(["10,2", "10,3", "10,4", "11,2", "11,3", "11,4", "9,2", "9,3", "9,4"]);
    expect(e.stroke([[0, 0]]).cells.size).toBe(4);
    expect(e.stroke([[-5, -5]]).cells.size).toBe(0);
    const d = e.tool.start(at(16, 3), false), ov: Overlay = {}; e.state.objectMode = "scatter"; // half on the floor, half on bare rock
    e.tool.show(ov, at(16, 3), d, false);
    expect([...ov.squares!.cells].map((c) => c.x + "," + c.y)).toEqual(["15,2", "15,3", "15,4"]);
  });
  it("Alt takes the chosen kind away again, and nothing else", () => {
    const e = editor(plan()); e.state.scatterSize = 3; e.state.dressDensity = "crowded";
    e.stroke([[1, 1], [6, 1], [6, 5], [1, 5]]); const n = e.level().objects.length; expect(n).toBeGreaterThan(3);
    e.state.scatterKindId = "flowers"; e.stroke([[1, 1], [6, 5]], true); expect(e.steps()).toBe(1);
    e.state.scatterKindId = "bones"; e.stroke([[1, 1], [6, 1], [6, 5], [1, 5], [3, 3]], true);
    expect(e.level().objects.map((o) => o.id)).toEqual(["own"]);
    expect(e.steps()).toBe(2);
    e.undo(); expect(e.level().objects.length).toBe(n);
  });
  it("cobwebs away from a wall: says where they hang", () => {
    const e = editor(plan()); e.state.scatterKindId = "cobwebs"; e.stroke([[10, 3], [12, 3]]);
    expect(e.steps()).toBe(0); expect(e.last().text).toMatch(/Cobwebs hang on walls/);
  });
});

it("on generated maps every click gives one step or a reason, and Undo gives the map back", () => {
  for (const setting of ["dungeon", "caverns", "city", "sewers"]) {
    const map = Generators.newMap(Generators.hasGenerator(setting) ? setting : "dungeon", "dress", { width: 30, height: 30 }), e = editor(map), before = e.text();
    for (let k = 0; k < 40; k++) {
      const x = (k * 7) % 30, y = (k * 11) % 30, n = e.steps(), said = e.said.length;
      e.state.dressThemeId = DRESS_THEMES[k % DRESS_THEMES.length].id;
      e.click(x, y);
      expect(e.said.length).toBe(said + (/only the part within/.test(e.last().text) ? 2 : 1)); // open ground: what was added, and which part was filled
      if (e.steps() === n) expect(e.last().kind).toBe("warn"); else expect(getCell(e.level(), x, y)).toBeTruthy();
      if (k % 3 === 0) e.tool.again();
    }
    for (const o of e.level().objects) expect(CATALOG_BY_ID[o.typeId]).toBeTruthy();
    while (e.steps()) e.undo();
    expect(e.text()).toBe(before);
  }
});
