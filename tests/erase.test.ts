import { describe, expect, it } from "vitest";
import {
  ERASE_MODES, createHistory, eraseIsEmpty, eraseTargetAt, eraseTargets, getCell, getEdge, locateObject, makeCell, makeEdge, makeLevel, makeMap, makeObject, serialize, setEdge,
  type EraseMode, type EraseTargets, type GridMap, type HistoryApi, type Level,
} from "../src/core";

const json = (m: GridMap) => JSON.stringify(serialize(m));

/** Floor from (x0, y0) to (x1, y1) with walls round it, as the Room tool builds it. */
function room(L: Level, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.cells[y][x] = makeCell("stone");
  for (let x = x0; x <= x1; x++) { if (!getEdge(L, x, y0, "n")) setEdge(L, x, y0, "n", makeEdge(x, y0, "n", "wall")); if (!getEdge(L, x, y1 + 1, "n")) setEdge(L, x, y1 + 1, "n", makeEdge(x, y1 + 1, "n", "wall")); }
  for (let y = y0; y <= y1; y++) { if (!getEdge(L, x0, y, "w")) setEdge(L, x0, y, "w", makeEdge(x0, y, "w", "wall")); if (!getEdge(L, x1 + 1, y, "w")) setEdge(L, x1 + 1, y, "w", makeEdge(x1 + 1, y, "w", "wall")); }
}
function put(L: Level, typeId: string, x: number, y: number) { const o = makeObject(typeId, x, y, 0); L.objects.push(o); return o; }

/** A 20 x 16 map: a room from (3, 3) to (12, 10), a chest in its top-left corner and a table near the middle. */
function roomMap() {
  const m = makeMap({ width: 20, height: 16 }), L = m.levels[0];
  room(L, 3, 3, 12, 10);
  const corner = put(L, "chest", 3, 3), middle = put(L, "table", 8, 7);
  return { m, L, corner, middle };
}
const has = (t: EraseTargets, x: number, y: number, side: "n" | "w") => t.edges.some((e) => e.x === x && e.y === y && e.side === side);
const hasCell = (t: EraseTargets, x: number, y: number) => t.cells.some((c) => c.x === x && c.y === y);
/** Edges with empty space (or the outside of the map) on both sides. */
function floatingEdges(L: Level) {
  return L.edges.filter((e) => { const [ax, ay] = e.side === "n" ? [e.x, e.y - 1] : [e.x - 1, e.y]; return !getCell(L, ax, ay) && !getCell(L, e.x, e.y); });
}

/** Apply a target list the way the editor does: objects (unlinking a partner on any level), then edges, then cells, as one undo step. */
function apply(m: GridMap, L: Level, t: EraseTargets, h: HistoryApi) {
  h.begin("Erase");
  for (const id of t.objects) {
    const o = L.objects.find((q) => q.id === id)!;
    const pid = o.props.linkedObjectId;
    if (pid) {
      const loc = locateObject(m, pid);
      if (loc && loc.object.props.linkedObjectId === o.id) {
        const b = JSON.parse(JSON.stringify(loc.object)); b.props.linkedLevelId = null; b.props.linkedObjectId = null;
        h.exec(m, { t: "obj", L: loc.level.id, id: pid, idx: null, a: JSON.parse(JSON.stringify(loc.object)), b });
      }
    }
    const idx = L.objects.findIndex((q) => q.id === id);
    h.exec(m, { t: "obj", L: L.id, id, idx, a: JSON.parse(JSON.stringify(L.objects[idx])), b: null });
  }
  for (const e of t.edges) { const cur = getEdge(L, e.x, e.y, e.side)!; h.exec(m, { t: "edge", L: L.id, x: e.x, y: e.y, side: e.side, a: { ...cur }, b: null }); }
  for (const c of t.cells) h.exec(m, { t: "cell", L: L.id, x: c.x, y: c.y, a: { ...L.cells[c.y][c.x]! }, b: null });
  h.commit();
}

describe("eraseTargets: a drag across the room's top-left corner", () => {
  // The rectangle (1, 1) to (4, 4) covers the room's corner cells (3..4, 3..4) and the empty space above and to the left.
  const rect = { x0: 1, y0: 1, x1: 4, y1: 4 };
  const cornerCells = [[3, 3], [4, 3], [3, 4], [4, 4]];
  const cornerWalls: [number, number, "n" | "w"][] = [[3, 3, "n"], [4, 3, "n"], [3, 3, "w"], [3, 4, "w"]];

  it("Everything removes the corner floor, its walls and the chest, and keeps walls beside the remaining floor", () => {
    const { L, corner, middle } = roomMap(), t = eraseTargets(L, rect, "all");
    expect(t.cells).toHaveLength(4);
    for (const [x, y] of cornerCells) expect(hasCell(t, x, y)).toBe(true);
    expect(t.edges).toHaveLength(4);
    for (const [x, y, s] of cornerWalls) expect(has(t, x, y, s)).toBe(true);
    expect(t.objects).toEqual([corner.id]);
    expect(t.objects).not.toContain(middle.id);
  });
  it("Floor only removes the same floor and walls but keeps every object", () => {
    const { L } = roomMap(), t = eraseTargets(L, rect, "floor");
    expect(t.cells).toHaveLength(4);
    expect(t.edges).toEqual(eraseTargets(L, rect, "all").edges);
    expect(t.objects).toEqual([]);
  });
  it("Walls and doors removes every edge in the rectangle and on its border, and keeps floor and objects", () => {
    const { L } = roomMap(), t = eraseTargets(L, rect, "walls");
    expect(t.cells).toEqual([]);
    expect(t.objects).toEqual([]);
    expect(t.edges).toHaveLength(4);
    for (const [x, y, s] of cornerWalls) expect(has(t, x, y, s)).toBe(true);
    expect(has(t, 5, 3, "n")).toBe(false); // the next wall along, outside the rectangle
  });
  it("Objects only removes the chest and nothing else", () => {
    const { L, corner } = roomMap(), t = eraseTargets(L, rect, "objects");
    expect(t).toEqual({ cells: [], edges: [], objects: [corner.id] });
  });
  it("leaves no wall in empty space after Everything or Floor only", () => {
    for (const mode of ["all", "floor"] as EraseMode[]) {
      const { m, L } = roomMap(); apply(m, L, eraseTargets(L, rect, mode), createHistory());
      expect(floatingEdges(L)).toEqual([]);
      expect(getEdge(L, 5, 3, "n")).not.toBeNull();
      expect(getEdge(L, 3, 5, "w")).not.toBeNull();
    }
  });
  it("never changes the level, in any mode", () => {
    for (const mode of ERASE_MODES) { const { m, L } = roomMap(), before = json(m); eraseTargets(L, rect, mode); expect(json(m)).toBe(before); }
  });
});

describe("eraseTargets: a rectangle on a room's edge", () => {
  it("keeps the wall when the rectangle only touches it from outside", () => {
    const { L } = roomMap(); // cells 0..2 are empty; the room's west wall is on the rectangle's east border
    for (const mode of ["all", "floor"] as EraseMode[]) expect(eraseTargets(L, { x0: 0, y0: 3, x1: 2, y1: 10 }, mode).edges).toEqual([]);
  });
  it("Walls and doors does remove a wall on the rectangle's border", () => {
    const { L } = roomMap(), t = eraseTargets(L, { x0: 0, y0: 3, x1: 2, y1: 10 }, "walls");
    expect(t.edges).toHaveLength(8);
    for (let y = 3; y <= 10; y++) expect(has(t, 3, y, "w")).toBe(true);
  });
  it("removes the west wall with the room's west column, and keeps the north wall beside the floor that stays", () => {
    const { L } = roomMap(), t = eraseTargets(L, { x0: 3, y0: 3, x1: 3, y1: 10 }, "all");
    expect(t.cells).toHaveLength(8);
    for (let y = 3; y <= 10; y++) expect(has(t, 3, y, "w")).toBe(true);
    expect(has(t, 3, 3, "n")).toBe(true);
    expect(has(t, 3, 11, "n")).toBe(true);
    expect(has(t, 4, 3, "n")).toBe(false);
    expect(t.edges).toHaveLength(10);
  });
  it("keeps a door on the border when floor lies beyond it", () => {
    const m = makeMap({ width: 20, height: 16 }), L = m.levels[0];
    room(L, 2, 2, 6, 6); room(L, 7, 2, 10, 6); // two rooms sharing the wall at x = 7
    setEdge(L, 7, 4, "w", makeEdge(7, 4, "w", "door", "closed", "wood"));
    const t = eraseTargets(L, { x0: 2, y0: 2, x1: 6, y1: 6 }, "all"); // the whole west room
    for (let y = 2; y <= 6; y++) expect(has(t, 7, y, "w")).toBe(false);
    apply(m, L, t, createHistory());
    expect(getEdge(L, 7, 4, "w")).toMatchObject({ type: "door", state: "closed", variant: "wood" });
    for (const y of [2, 3, 5, 6]) expect(getEdge(L, 7, y, "w")).toMatchObject({ type: "wall" });
    expect(floatingEdges(L)).toEqual([]);
  });
});

describe("eraseTargets: a rectangle that removes a whole room", () => {
  it("Everything leaves no edge at all", () => {
    const { m, L } = roomMap(), t = eraseTargets(L, { x0: 1, y0: 1, x1: 15, y1: 13 }, "all");
    expect(t.cells).toHaveLength(80);
    expect(t.objects).toHaveLength(2);
    apply(m, L, t, createHistory());
    expect(L.edges).toEqual([]);
    expect(L.objects).toEqual([]);
    expect(L.cells.flat().filter(Boolean)).toHaveLength(0);
  });
  it("Floor only leaves no edge either, and keeps the objects", () => {
    const { m, L } = roomMap(), t = eraseTargets(L, { x0: 3, y0: 3, x1: 12, y1: 10 }, "floor"); // exactly the room's floor: its walls are on the border
    apply(m, L, t, createHistory());
    expect(L.edges).toEqual([]);
    expect(L.objects).toHaveLength(2);
  });
});

describe("eraseTargets: a stair whose partner is on another level", () => {
  function twoLevels() {
    const m = makeMap({ width: 12, height: 12 }), A = m.levels[0], B = makeLevel({ name: "Below", elevation: -10, width: 12, height: 12 });
    m.levels.push(B); room(A, 2, 2, 6, 6); room(B, 2, 2, 6, 6);
    const down = put(A, "stairs_down", 4, 4), up = put(B, "stairs_up", 4, 4);
    down.props.linkedLevelId = B.id; down.props.linkedObjectId = up.id; up.props.linkedLevelId = A.id; up.props.linkedObjectId = down.id;
    return { m, A, B, down, up };
  }
  it("lists only the stair on this level, never its partner", () => {
    const { A, down, up } = twoLevels(), t = eraseTargets(A, { x0: 3, y0: 3, x1: 5, y1: 5 }, "objects");
    expect(t.objects).toEqual([down.id]);
    expect(t.objects).not.toContain(up.id);
  });
  it("applying it unlinks the partner, and one undo restores the whole map exactly", () => {
    const { m, A, B, up } = twoLevels(), h = createHistory(), before = json(m);
    apply(m, A, eraseTargets(A, { x0: 3, y0: 3, x1: 5, y1: 5 }, "all"), h);
    expect(A.objects).toEqual([]);
    const partner = B.objects.find((o) => o.id === up.id)!;
    expect(partner.props.linkedObjectId).toBeNull();
    expect(partner.props.linkedLevelId).toBeNull();
    expect(h.sizes().undo).toBe(1);
    h.undo(m);
    expect(json(m)).toBe(before);
  });
});

describe("eraseTargets: nothing to erase", () => {
  it("an empty rectangle lists nothing and records no undo step", () => {
    const { m, L } = roomMap(), h = createHistory(), before = json(m);
    for (const mode of ERASE_MODES) {
      const t = eraseTargets(L, { x0: 14, y0: 12, x1: 18, y1: 14 }, mode);
      expect(t).toEqual({ cells: [], edges: [], objects: [] });
      expect(eraseIsEmpty(t)).toBe(true);
      apply(m, L, t, h);
    }
    expect(h.sizes().undo).toBe(0);
    expect(json(m)).toBe(before);
  });
  it("a rectangle entirely outside the level lists nothing", () => {
    const { L } = roomMap();
    expect(eraseIsEmpty(eraseTargets(L, { x0: 30, y0: 30, x1: 40, y1: 40 }, "all"))).toBe(true);
    expect(eraseIsEmpty(eraseTargets(L, { x0: -5, y0: -5, x1: -1, y1: -1 }, "walls"))).toBe(true);
  });
  it("accepts corners in any order and clips to the level", () => {
    const { L } = roomMap();
    expect(eraseTargets(L, { x0: 4, y0: 4, x1: 1, y1: 1 }, "all")).toEqual(eraseTargets(L, { x0: 1, y0: 1, x1: 4, y1: 4 }, "all"));
    expect(eraseTargets(L, { x0: -10, y0: -10, x1: 4, y1: 4 }, "all")).toEqual(eraseTargets(L, { x0: 0, y0: 0, x1: 4, y1: 4 }, "all"));
  });
  it("treats an unknown mode as Everything", () => {
    const { L } = roomMap(), rect = { x0: 1, y0: 1, x1: 4, y1: 4 };
    expect(eraseTargets(L, rect, "nonsense" as EraseMode)).toEqual(eraseTargets(L, rect, "all"));
  });
});

describe("eraseTargets: apply, then one undo", () => {
  it("restores the map exactly in every mode", () => {
    for (const mode of ERASE_MODES) {
      const { m, L } = roomMap(), h = createHistory(), before = json(m);
      apply(m, L, eraseTargets(L, { x0: 1, y0: 1, x1: 9, y1: 8 }, mode), h);
      expect(json(m)).not.toBe(before);
      expect(h.sizes().undo).toBe(1);
      h.undo(m);
      expect(json(m)).toBe(before);
    }
  });
});

describe("eraseTargetAt: one click", () => {
  it("takes the object under the pointer first", () => {
    const { L, corner } = roomMap();
    expect(eraseTargetAt(L, { wx: 3.1, wy: 3.1 })).toEqual({ cells: [], edges: [], objects: [corner.id] }); // even right beside the corner walls
  });
  it("takes a wall or door close to the pointer next", () => {
    const { L } = roomMap();
    expect(eraseTargetAt(L, { wx: 6.5, wy: 3.1 })).toEqual({ cells: [], edges: [{ x: 6, y: 3, side: "n" }], objects: [] });
    expect(eraseTargetAt(L, { wx: 12.9, wy: 6.5 })).toEqual({ cells: [], edges: [{ x: 13, y: 6, side: "w" }], objects: [] });
    expect(eraseTargetAt(L, { wx: 6.5, wy: 2.9 })).toEqual({ cells: [], edges: [{ x: 6, y: 3, side: "n" }], objects: [] }); // from the empty side too
  });
  it("finds the wall near a corner even when a closer edge is empty", () => {
    const { L } = roomMap(); // at (6.1, 3.15) the closest edge is the empty w edge of (6, 3); the north wall is 0.15 away
    expect(eraseTargetAt(L, { wx: 6.1, wy: 3.15 }).edges).toEqual([{ x: 6, y: 3, side: "n" }]);
  });
  it("takes the floor when the pointer is not near a wall, with any wall that would be left in empty space", () => {
    const { L } = roomMap();
    expect(eraseTargetAt(L, { wx: 6.5, wy: 6.5 })).toEqual({ cells: [{ x: 6, y: 6 }], edges: [], objects: [] });
    const corner = eraseTargetAt(L, { wx: 12.5, wy: 10.5 }); // the bottom-right corner cell
    expect(corner.cells).toEqual([{ x: 12, y: 10 }]);
    expect(corner.edges).toEqual([{ x: 13, y: 10, side: "w" }, { x: 12, y: 11, side: "n" }]);
  });
  it("takes nothing on empty space away from any wall, or with no pointer position", () => {
    const { L } = roomMap();
    expect(eraseIsEmpty(eraseTargetAt(L, { wx: 16.5, wy: 13.5 }))).toBe(true);
    expect(eraseIsEmpty(eraseTargetAt(L, { wx: NaN, wy: 1 }))).toBe(true);
  });
  it("can reach the wall on the map's outer border", () => {
    const m = makeMap({ width: 6, height: 6 }), L = m.levels[0];
    room(L, 0, 0, 5, 5);
    expect(eraseTargetAt(L, { wx: 6.05, wy: 2.5 }).edges).toEqual([{ x: 6, y: 2, side: "w" }]);
    expect(eraseTargetAt(L, { wx: 2.5, wy: 5.95 }).edges).toEqual([{ x: 2, y: 6, side: "n" }]);
  });
  it("never changes the level", () => {
    const { m, L } = roomMap(), before = json(m);
    for (const [wx, wy] of [[3.1, 3.1], [6.5, 3.1], [6.5, 6.5], [16.5, 13.5]]) eraseTargetAt(L, { wx, wy });
    expect(json(m)).toBe(before);
  });
});
