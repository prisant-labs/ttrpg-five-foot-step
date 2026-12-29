// A rectangle of a level, cut out, turned, erased and stamped (src/core/area.ts). First chosen examples, then generated maps with random rectangles.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  Generators, Library, SETTINGS, clone, createHistory, cutArea, eraseArea, getCell, getEdge, isConnector, makeCell, makeEdge, makeLevel, makeMap, makeObject, migrate, moveArea, pieceIsEmpty, publicNumbers, serialize, setEdge, stampArea, turnPiece,
  type GridMap, type Level, type MapObject, type Op, type Piece,
} from "../src/core";

const text = (v: unknown) => JSON.stringify(v);
const canon = (m: GridMap) => text(serialize(m));
/** What the map holds now where an op is about to write: op.a must say the same, or an undo would write something else. */
function now(m: GridMap, op: Op): unknown {
  const L = "L" in op && m.levels.find((l) => l.id === op.L);
  if (!L) throw new Error("an op names no level: " + text(op));
  if (op.t === "cell") return getCell(L, op.x, op.y);
  if (op.t === "edge") return getEdge(L, op.x, op.y, op.side);
  if (op.t !== "obj") throw new Error("an unexpected op: " + op.t);
  return (op.a && !op.b ? L.objects[op.idx!] : L.objects.find((o) => o.id === op.id)) ?? null; // an add may go between two objects, but its id must be new
}
/** Runs ops as one undo step, as the editor does. */
function run(m: GridMap, ...steps: (() => Op[])[]) {
  const h = createHistory();
  h.begin("Area");
  for (const ops of steps) for (const op of ops()) { expect(text(op.a)).toBe(text(now(m, op))); h.exec(m, op); }
  h.commit();
  return h;
}
const cut = (L: Level, x0: number, y0: number, x1: number, y1: number) => cutArea(L, { x0, y0, x1, y1 })!;
function put(L: Level, typeId: string, x: number, y: number, more?: Partial<Omit<MapObject, "props">> & { props?: Record<string, unknown> }) {
  const o = makeObject(typeId, x, y), { props, ...rest } = more || {};
  Object.assign(o, rest); Object.assign(o.props, props); L.objects.push(o); return o;
}
const wall = (L: Level, x: number, y: number, side: "n" | "w") => setEdge(L, x, y, side, { type: "wall" });

/** A 5 by 4 room at (4, 3) that holds one of everything a recipe loses, on a map with a second level. */
function roomMap() {
  const m = makeMap({ width: 16, height: 12 }), L = m.levels[0];
  for (let y = 3; y <= 6; y++) for (let x = 4; x <= 8; x++) L.cells[y][x] = makeCell("wood_planks");
  for (let x = 4; x <= 8; x++) { wall(L, x, 3, "n"); wall(L, x, 7, "n"); }
  for (let y = 3; y <= 6; y++) { wall(L, 4, y, "w"); wall(L, 9, y, "w"); }
  setEdge(L, 6, 7, "n", makeEdge(6, 7, "n", "door", "locked", "iron")); // on the bottom border
  setEdge(L, 9, 4, "w", makeEdge(9, 4, "w", "window", null, "stained")); // on the right border
  setEdge(L, 5, 3, "n", makeEdge(5, 3, "n", "window", null, "slit"));
  L.cells[4][5]!.note = "The floor creaks"; L.cells[5][5] = Object.assign(makeCell("water"), { difficult: false });
  put(L, "goblin", 5, 5, { props: { label: "Goblin 3", side: "ally" } });
  put(L, "spike_trap", 6, 5, { props: { trapDC: 14 } });
  put(L, "chest", 4, 3, { rotation: 90, props: { locked: true, label: "Mimic?", newer: { b: 1, a: [2] } } });
  put(L, "table", 8, 4, { w: 3, h: 1 }); // two of its three squares stick out past the right border
  return { m, L, room: () => cut(L, 4, 3, 8, 6) };
}

/** Three goblins in the area, and three more outside it that come between them in the level's list. Players see a named or bare one by its place in that list. */
function goblins() {
  const m = makeMap({ width: 12, height: 12 }), L = m.levels[0];
  for (const row of L.cells) row.fill(makeCell("stone"));
  for (const [id, label, x, y] of [["grik", "Grik", 2, 2], ["snik", "Snik", 11, 9], ["one", "Goblin 1", 3, 2], ["boss", "Boss", 11, 10], ["bare", "", 2, 3], ["last", "", 11, 11]] as const) put(L, "goblin", x, y, { id, props: { label } });
  return { m, L, rect: { x0: 1, y0: 1, x1: 4, y1: 4 } };
}
/** Each creature with its label and the number players see for it, with both choices for a creature the DM named. */
const seen = (L: Pick<Level, "objects">) => { const a = publicNumbers(L), b = publicNumbers(L, "nothing"); return L.objects.map((o) => [o.id, o.props.label, a.get(o), b.get(o)]); };

describe("cutArea", () => {
  it("takes floors, notes, edges on every border and objects with all their properties", () => {
    const { L, room } = roomMap(), { piece, leftOut } = room();
    expect(leftOut).toEqual([]);
    expect([piece.w, piece.h]).toEqual([5, 4]);
    expect(piece.cells[1][1]).toEqual({ terrainId: "wood_planks", passable: true, difficult: false, note: "The floor creaks" });
    expect(piece.cells[2][1]!.difficult).toBe(false);
    expect(piece.edges).toHaveLength(18);
    expect(piece.edges).toContainEqual({ x: 2, y: 4, side: "n", type: "door", state: "locked", variant: "iron" });
    expect(piece.edges).toContainEqual({ x: 5, y: 1, side: "w", type: "window", state: null, variant: "stained" });
    expect(piece.objects.map((o) => o.typeId)).toEqual(["goblin", "spike_trap", "chest", "table"]);
    expect(piece.objects[3]).toMatchObject({ x: 4, y: 1, w: 3, h: 1 });
    piece.cells[0][0]!.note = "changed"; piece.objects[2].props.label = "changed"; // a piece is a copy
    expect([L.cells[3][4]!.note, L.objects[2].props.label]).toEqual(["", "Mimic?"]);
  });

  it("takes any two corners, keeps to the level, and gives null off it", () => {
    const { L } = roomMap();
    expect(text(cut(L, 8, 6, 4, 3))).toBe(text(cut(L, 4, 3, 8, 6)));
    expect([cut(L, -5, -5, 99, 99).piece.w, cut(L, -5, -5, 99, 99).piece.h]).toEqual([16, 12]);
    expect(cutArea(L, { x0: 16, y0: 0, x1: 20, y1: 3 })).toBeNull();
    expect(pieceIsEmpty(cut(L, 0, 0, 2, 2).piece)).toBe(true);
    expect(pieceIsEmpty(cut(L, 4, 3, 4, 3).piece)).toBe(false);
  });

  it("leaves stairs out and says which", () => {
    const { L } = roomMap(), up = put(L, "stairs_up", 7, 5), odd = put(L, "lift_of_a_newer_build", 7, 3, { props: { linkedObjectId: "far", linkedLevelId: "away" } });
    const { piece, leftOut } = cut(L, 4, 3, 8, 6);
    expect(leftOut.map((o) => o.id)).toEqual([up.id, odd.id]);
    expect(piece.objects).toHaveLength(4);
  });
});

describe("stampArea", () => {
  it("puts the same room on another map: floors, notes, edges and objects", () => {
    const { room } = roomMap(), { piece } = room(), other = makeMap({ width: 16, height: 12 });
    run(other, () => stampArea(other, other.levels[0], piece, { x: 2, y: 5 }).ops);
    const back = cut(other.levels[0], 2, 5, 6, 8);
    expect(text(back.piece)).toBe(text(piece));
    expect(other.levels[0].objects.every((o) => o.id)).toBe(true);
  });

  it("is one step for Undo, which gives back the exact map, stairs on both levels and the order of the objects too", () => {
    const { m, room } = roomMap(), L = m.levels[0], { piece } = room(), below = makeLevel({ name: "Cellar", elevation: -10, width: 16, height: 12 });
    m.levels.push(below); below.cells[9][3] = makeCell("stone");
    const up = put(below, "stairs_up", 3, 9), down = put(L, "stairs_down", 3, 9), barrel = put(L, "barrel", 4, 9), urn = put(L, "urn", 0, 0);
    Object.assign(up.props, { linkedLevelId: L.id, linkedObjectId: down.id }); Object.assign(down.props, { linkedLevelId: below.id, linkedObjectId: up.id });
    const before = canon(m), r = stampArea(m, L, piece, { x: 2, y: 8 }), h = run(m, () => r.ops), after = canon(m);
    expect(r.removed.map((o) => o.id)).toEqual([down.id, barrel.id]);
    expect(below.objects[0].props).toMatchObject({ linkedLevelId: null, linkedObjectId: null });
    expect(L.objects.map((o) => o.id)).toEqual(expect.arrayContaining([urn.id, ...r.ids]));
    expect(h.sizes().undo).toBe(1);
    h.undo(m); expect(canon(m)).toBe(before);
    h.redo(m); expect(canon(m)).toBe(after);
  });

  it("clears old walls inside the new floor and round it, but not a neighbour's wall", () => {
    const m = makeMap({ width: 10, height: 6 }), L = m.levels[0], piece = cut(L, 0, 0, 1, 1).piece;
    piece.cells = piece.cells.map((row) => row.map(() => makeCell("stone")));
    for (let y = 0; y < 6; y++) L.cells[y][4] = makeCell("dirt"); // the neighbour, right of the place to stamp
    wall(L, 3, 2, "w"); wall(L, 2, 2, "w"); wall(L, 4, 2, "w"); wall(L, 2, 4, "n"); wall(L, 0, 0, "n");
    run(m, () => stampArea(m, L, piece, { x: 2, y: 2 }).ops);
    expect(getEdge(L, 3, 2, "w")).toBeNull(); // inside the new floor
    expect(getEdge(L, 2, 2, "w")).toBeNull(); // on its outline, with nothing behind it
    expect(getEdge(L, 2, 4, "n")).toBeNull();
    expect(getEdge(L, 4, 2, "w")).not.toBeNull(); // the neighbour's wall
    expect(getEdge(L, 0, 0, "n")).not.toBeNull(); // elsewhere
  });

  it("leaves a square alone where the piece is empty, and keeps a note the new floor does not replace", () => {
    const { m, L, room } = roomMap(), { piece } = room();
    piece.cells[0][0] = null; L.cells[10][1] = makeCell("lava_of_a_newer_build", "keep me"); L.cells[10][2] = makeCell("dirt", "and me");
    run(m, () => stampArea(m, L, piece, { x: 1, y: 10 }).ops);
    expect(getCell(L, 1, 10)).toEqual({ terrainId: "lava_of_a_newer_build", passable: true, difficult: false, note: "keep me" });
    expect(getCell(L, 2, 10)).toMatchObject({ terrainId: "wood_planks", note: "and me" });
  });

  it("leaves out what falls off the level, and says which objects", () => {
    const { m, L, room } = roomMap(), { piece } = room();
    const r = stampArea(m, L, piece, { x: 11, y: 9 }), before = canon(m), h = run(m, () => r.ops);
    expect(r.leftOut.map((o) => o.typeId)).toEqual(["table"]); // it would end at square 17 of 16
    expect(getEdge(L, 11, 9, "n")).not.toBeNull();
    h.undo(m); expect(canon(m)).toBe(before);
    expect(stampArea(m, L, piece, { x: 40, y: 40 }).ops).toEqual([]);
    const corner = stampArea(m, L, piece, { x: -2, y: -2 }), g = run(m, () => corner.ops);
    g.undo(m); expect(canon(m)).toBe(before);
  });

  it("gives a creature a new number only when the level already has its label", () => {
    const { m, L, room } = roomMap(), { piece } = room(), names = () => L.objects.filter((o) => o.typeId === "goblin").map((o) => o.props.label);
    run(m, () => stampArea(m, L, piece, { x: 0, y: 8 }).ops);
    expect(names()).toEqual(["Goblin 3", "Goblin 4"]);
    piece.objects[0].props.label = "Grik"; // a name the DM wrote is copied as it is
    run(m, () => stampArea(m, L, piece, { x: 10, y: 8 }).ops);
    expect(names()).toEqual(["Goblin 3", "Goblin 4", "Grik"]);
    const { m: m2, L: L2 } = roomMap(); L2.objects[0].props.label = "Grik"; // players see Grik as Goblin 1
    piece.objects[0].props.label = "Goblin 1";
    run(m2, () => stampArea(m2, L2, piece, { x: 0, y: 8 }).ops);
    expect(L2.objects.at(-4)!.props.label).toBe("Goblin 2");
  });

  it("numbers a crowd that clashes from the highest number up, each creature type on its own", () => {
    const { m, L } = roomMap(), crowd = makeMap({ width: 16, height: 12 }), C = crowd.levels[0];
    for (let i = 1; i <= 100; i++) put(C, "goblin", i % 16, i % 12, { props: { label: "Goblin " + i } });
    put(C, "wolf", 0, 0, { props: { label: "Wolf 1" } }); put(L, "wolf", 15, 0, { props: { label: "Wolf 1" } });
    L.objects.push(...clone(C.objects.slice(0, 60)).map((o, i) => ({ ...o, id: "old" + i, x: 15, y: 0 })));
    const { piece } = cut(C, 0, 0, 15, 11), r = stampArea(m, L, piece, { x: 0, y: 0 }), labels = r.ops.flatMap((op) => (op.t === "obj" && op.b && !op.a ? [op.b.props.label] : []));
    expect(labels).toEqual([...Array.from({ length: 60 }, (_, i) => "Goblin " + (101 + i)), ...Array.from({ length: 40 }, (_, i) => "Goblin " + (61 + i)), "Wolf 2"]);
  });

  it("clears only what stands under the new floor: a stamped object that sticks out can share a square with an old one", () => {
    const { m, L, room } = roomMap(), { piece } = room(), chest = put(L, "chest", 6, 9), under = put(L, "barrel", 4, 9);
    const r = stampArea(m, L, piece, { x: 0, y: 8 }); // the table covers squares 4 to 6 of row 9
    expect(r.removed.map((o) => o.id)).toEqual([under.id]);
    run(m, () => r.ops);
    expect(L.objects.map((o) => o.id)).toContain(chest.id);
  });

  it("does not double an object that stands over empty space when a piece is stamped twice", () => {
    const m = makeMap({ width: 8, height: 8 }), L = m.levels[0]; put(L, "bridge", 2, 2);
    const { piece } = cut(L, 1, 1, 5, 5);
    run(m, () => stampArea(m, L, piece, { x: 1, y: 1 }).ops);
    expect(L.objects).toHaveLength(1);
  });

  it("does not change an area stamped back in its own place, turned or not: no two creatures trade numbers", () => {
    const { m, L, rect } = goblins(), was = seen(L), { piece } = cutArea(L, rect)!, same = stampArea(m, L, piece, { x: 1, y: 1 });
    expect([same.ops, same.removed, same.ids]).toEqual([[], [], ["grik", "one", "bare"]]);
    run(m, () => stampArea(m, L, turnPiece(piece), { x: 1, y: 1 }).ops);
    expect(seen(L)).toEqual(was);
    piece.objects[0].props.side = "ally"; // the stamp still brings what the piece has
    run(m, () => stampArea(m, L, piece, { x: 1, y: 1 }).ops);
    expect([seen(L), L.objects[0].props.side]).toEqual([was, "ally"]);
  });

  it("does not take an object that leads somewhere for the one in the piece, because its other end would be left alone", () => {
    const m = makeMap({ width: 8, height: 8 }), L = m.levels[0], a = put(L, "lift_of_a_newer_build", 1, 1), b = put(L, "lift_of_a_newer_build", 6, 6), { piece } = cut(L, 0, 0, 2, 2);
    a.props.linkedObjectId = b.id; b.props.linkedObjectId = a.id; a.props.linkedLevelId = b.props.linkedLevelId = L.id;
    run(m, () => stampArea(m, L, piece, { x: 0, y: 0 }).ops);
    expect(L.objects.map((o) => o.props.linkedObjectId)).toEqual([null, null]);
  });

  it("numbers copies of a creature whose number is too large to count with, each on its own", () => {
    const m = makeMap({ width: 9, height: 9 }), L = m.levels[0], label = "Goblin 99999999999999999999";
    for (let x = 0; x < 3; x++) { L.cells[0][x] = makeCell("stone"); put(L, "goblin", x, 0, { props: { label } }); }
    const { piece } = cut(L, 0, 0, 2, 0);
    for (const y of [2, 4]) run(m, () => stampArea(m, L, piece, { x: 0, y }).ops);
    expect(L.objects.slice(3).map((o) => o.props.label)).toEqual([4, 5, 6, 7, 8, 9].map((n) => "Goblin " + n)); // players see the first three as Goblin 1 to 3
    const one = makeMap({ width: 9, height: 9 }), O = one.levels[0]; put(O, "goblin", 8, 8, { props: { label } }); put(O, "goblin", 7, 8, { props: { label: "Goblin 3" } });
    run(one, () => stampArea(one, O, piece, { x: 0, y: 0 }).ops);
    expect(O.objects.slice(2).map((o) => o.props.label)).toEqual(["Goblin 2", "Goblin 4", "Goblin 5"]); // Goblin 3 is there, and players see the large one as Goblin 1
  });
});

describe("moveArea", () => {
  it("keeps every label, and the number players see for every creature, in place, turned or elsewhere", () => {
    for (const [x, y, turns] of [[1, 1, 0], [1, 1, 1], [6, 1, 0], [2, 3, 2], [6, 2, 3]]) {
      const { m, L, rect } = goblins(), was = seen(L), before = canon(m), r = moveArea(m, L, rect, { x, y }, turns);
      expect([r.ids, r.removed, r.leftOut]).toEqual([["grik", "one", "bare"], [], []]);
      const h = run(m, () => r.ops), after = canon(m);
      expect(seen(L), [x, y, turns].join()).toEqual(was);
      if (r.ops.length) { h.undo(m); expect(canon(m)).toBe(before); h.redo(m); expect(canon(m)).toBe(after); }
    }
  });

  it("makes no ops when the area stays where it is, so there is no empty step for Undo", () => {
    const { m, L, rect } = goblins();
    expect(moveArea(m, L, rect, { x: 1, y: 1 }).ops).toEqual([]);
    expect(moveArea(m, L, rect, { x: 1, y: 1 }, 4).ops).toEqual([]);
    const down = put(L, "stairs_down", 4, 4), still = moveArea(m, L, rect, { x: 1, y: 1 });
    expect([still.ops, still.removed, still.ids]).toEqual([[], [], ["grik", "one", "bare"]]); // a room that is dropped where it was keeps its stairs
    expect(moveArea(m, L, rect, { x: 1, y: 1 }, 1).removed.map((o) => o.id)).toEqual([down.id]);
    expect(moveArea(m, L, { x0: 50, y0: 50, x1: 60, y1: 60 }, { x: 0, y: 0 })).toEqual({ ops: [], ids: [], removed: [], leftOut: [] });
  });

  it("says what it takes away: stairs, what stood in the way, and what would stick out past the level", () => {
    const { m, L } = roomMap(), below = makeLevel({ elevation: -10, width: 16, height: 12 }); m.levels.push(below);
    const up = put(below, "stairs_up", 7, 5), down = put(L, "stairs_down", 7, 5), urn = put(L, "urn", 12, 1);
    Object.assign(up.props, { linkedLevelId: L.id, linkedObjectId: down.id }); Object.assign(down.props, { linkedLevelId: below.id, linkedObjectId: up.id });
    const before = canon(m), r = moveArea(m, L, { x0: 4, y0: 3, x1: 8, y1: 6 }, { x: 11, y: 0 }), h = run(m, () => r.ops);
    expect(r.removed.map((o) => o.id)).toEqual([down.id, urn.id]);
    expect(r.leftOut.map((o) => o.typeId)).toEqual(["table"]);
    expect(L.objects.map((o) => o.id)).toEqual(r.ids);
    expect(below.objects[0].props).toMatchObject({ linkedLevelId: null, linkedObjectId: null });
    h.undo(m); expect(canon(m)).toBe(before);
  });

  it("does not double an object that stands over empty space", () => {
    const m = makeMap({ width: 12, height: 6 }), L = m.levels[0], one = put(L, "bridge", 1, 1), two = put(L, "bridge", 6, 1), r = moveArea(m, L, { x0: 0, y0: 0, x1: 4, y1: 4 }, { x: 5, y: 0 });
    run(m, () => r.ops);
    expect([L.objects.map((o) => o.id), r.removed.map((o) => o.id)]).toEqual([[one.id], [two.id]]);
  });

  it("brings an object back that is larger than its level", () => {
    const m = makeMap({ width: 10, height: 3 }), L = m.levels[0], area = { x0: 0, y0: 0, x1: 9, y1: 2 }; put(L, "bridge", 2, 0, { w: 3, h: 4 });
    const { piece } = cutArea(L, area)!;
    expect(moveArea(m, L, area, { x: 0, y: 0 })).toMatchObject({ ops: [], leftOut: [] });
    run(m, () => eraseArea(m, L, area), () => stampArea(m, L, piece, { x: 0, y: 0 }).ops);
    expect(text(cutArea(L, area)!.piece)).toBe(text(piece));
    expect(stampArea(m, L, piece, { x: 0, y: 1 }).leftOut).toHaveLength(1); // the loader of maps would move it back up
  });
});

describe("eraseArea", () => {
  it("empties the area, keeps the wall of a room beside it, and frees the other end of stairs", () => {
    const { m, L } = roomMap(), below = makeLevel({ elevation: -10, width: 16, height: 12 }); m.levels.push(below);
    const up = put(below, "stairs_up", 6, 6), down = put(L, "stairs_down", 7, 6), pair = [put(L, "portal", 4, 6), put(L, "portal", 5, 6)]; // one pair joins two levels, one stands on this level
    for (const [a, La, b, Lb] of [[up, below, down, L], [pair[0], L, pair[1], L]] as const) { Object.assign(a.props, { linkedLevelId: Lb.id, linkedObjectId: b.id }); Object.assign(b.props, { linkedLevelId: La.id, linkedObjectId: a.id }); }
    L.cells[3][9] = makeCell("stone");
    const before = canon(m), h = run(m, () => eraseArea(m, L, { x0: 4, y0: 3, x1: 8, y1: 6 }));
    expect(L.objects).toEqual([]);
    expect(L.edges.map((e) => [e.x, e.y, e.side])).toEqual([[9, 3, "w"]]);
    expect(below.objects[0].props.linkedObjectId).toBeNull();
    h.undo(m); expect(canon(m)).toBe(before);
    expect(eraseArea(m, L, { x0: 50, y0: 50, x1: 60, y1: 60 })).toEqual([]);
  });
});

describe("turnPiece", () => {
  it("turns floors, edges and objects clockwise, and four turns give the piece back", () => {
    const { piece } = roomMap().room(), one = turnPiece(piece);
    expect([one.w, one.h]).toEqual([4, 5]);
    expect(one.cells[1][2]!.note).toBe("The floor creaks"); // (1, 1) of a piece 4 high goes to (2, 1)
    expect(one.edges).toContainEqual({ x: 0, y: 2, side: "w", type: "door", state: "locked", variant: "iron" }); // the south door is now in the west
    expect(one.edges).toContainEqual({ x: 2, y: 5, side: "n", type: "window", state: null, variant: "stained" }); // and the east window in the south
    expect(one.objects[2]).toMatchObject({ typeId: "chest", rotation: 180 });
    expect(text(turnPiece(turnPiece(turnPiece(one))))).toBe(text(piece));
  });
});

it("turnPiece turns every built-in prebuilt as Library.get does", () => {
  const as = (id: string, rot: number): Piece => { const { w, h, cells, edges, objects } = Library.get(id, rot, "grass")!; return { w, h, cells: cells.map((row) => row.map((t) => t && makeCell(t))) as Piece["cells"], edges: edges as Piece["edges"], objects }; };
  const sorted = (p: Piece) => ({ ...p, edges: p.edges.map(text).sort() });
  for (const { id } of Library.PREFABS) expect(sorted(turnPiece(as(id, 0))), id).toEqual(sorted(as(id, 1)));
});

/* ---- generated maps and random rectangles. A failure prints its seed; FC_SEED=<seed> npx vitest run tests/area.test.ts replays it. ---- */
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261224 : Math.floor(Math.random() * 2 ** 31);
// fc.assert() reports a failure as a rejected promise, so each test awaits or returns its check.
const check = <T>(arb: fc.Arbitrary<T>, predicate: (v: T) => void) => fc.assert(fc.property(arb, (v) => { predicate(v); }), { seed: SEED, numRuns: 150 });
const pool = new Map<string, GridMap>();
function baseMap(settingId: string): GridMap {
  if (!pool.has(settingId)) pool.set(settingId, Generators.newMap(settingId, "area-" + settingId, { levels: 2, width: 20, height: 20, density: "busy" }));
  return clone(pool.get(settingId)!);
}
const frac = fc.double({ min: 0, max: 0.999, noNaN: true });
const place = fc.record({ settingId: fc.constantFrom(...SETTINGS.map((s) => s.settingId)), level: frac, ax: frac, ay: frac, bx: frac, by: frac, turns: fc.integer({ min: 0, max: 3 }), tx: fc.integer({ min: -6, max: 22 }), ty: fc.integer({ min: -6, max: 22 }) });
type Place = typeof place extends fc.Arbitrary<infer T> ? T : never;
function pick(p: Place) {
  const m = baseMap(p.settingId), L = m.levels[Math.floor(p.level * m.levels.length)], x = (f: number) => Math.floor(f * L.width), y = (f: number) => Math.floor(f * L.height);
  const rect = { x0: Math.min(x(p.ax), x(p.bx)), y0: Math.min(y(p.ay), y(p.by)), x1: Math.max(x(p.ax), x(p.bx)), y1: Math.max(y(p.ay), y(p.by)) };
  return { m, L, rect, at: { x: rect.x0, y: rect.y0 }, ...cutArea(L, rect)! };
}
/** A map as text without what a stamp may change: the ids of objects and their order. Given ids, without those objects too, and with nothing that points at them. */
function plain(m: GridMap, without: string[] = []) {
  const s = serialize(clone(m)), gone = new Set(without);
  return text(s.levels.map((L) => ({ ...L, objects: L.objects.filter((o) => !gone.has(o.id)).map((o) => {
    if (gone.has(o.props.linkedObjectId!)) { o.props.linkedObjectId = null; o.props.linkedLevelId = null; }
    return text(isConnector(o) ? o : { ...o, id: "" });
  }).sort() })));
}

/* Small maps with a crowd: every kind of label, a floor with holes, and objects of every size, some larger than their level. */
const LABELS = ["", " ", "Grik", "Snik", "Goblin 1", "Goblin 1", "Goblin 2", "Goblin 3", "Goblin 07", "Goblin 99", "Goblin 100", "Wolf 1", "Wolf 2", "Goblin 99999999999999999999"];
const crowd = fc.record({
  w: fc.integer({ min: 2, max: 14 }), h: fc.integer({ min: 2, max: 14 }), holes: fc.array(fc.nat(195), { maxLength: 60 }), ax: frac, ay: frac, bx: frac, by: frac, turns: fc.integer({ min: 0, max: 3 }), tx: fc.integer({ min: -3, max: 14 }), ty: fc.integer({ min: -3, max: 14 }), still: fc.boolean(),
  objects: fc.array(fc.record({ type: fc.constantFrom("goblin", "goblin", "goblin", "wolf", "wolf", "chest", "bridge", "stairs_up"), label: fc.constantFrom(...LABELS), x: frac, y: frac, w: fc.constantFrom(1, 1, 1, 2, 5), h: fc.constantFrom(1, 1, 1, 3), rotation: fc.constantFrom(0, 90, 180, 270) }), { maxLength: 14 }),
});
function crowded(p: typeof crowd extends fc.Arbitrary<infer T> ? T : never) {
  const raw = makeMap({ width: p.w, height: p.h }), R = raw.levels[0], x = (f: number) => Math.floor(f * p.w), y = (f: number) => Math.floor(f * p.h);
  for (const row of R.cells) for (let i = 0; i < p.w; i++) row[i] = makeCell("stone");
  for (const n of p.holes) if (n % 14 < p.w && Math.floor(n / 14) < p.h) R.cells[Math.floor(n / 14)][n % 14] = null;
  for (const o of p.objects) put(R, o.type, x(o.x), y(o.y), { w: o.w, h: o.h, rotation: o.rotation, props: { label: o.label } });
  const m = migrate(JSON.parse(canon(raw))), rect = { x0: Math.min(x(p.ax), x(p.bx)), y0: Math.min(y(p.ay), y(p.by)), x1: Math.max(x(p.ax), x(p.bx)), y1: Math.max(y(p.ay), y(p.by)) };
  return { m, L: m.levels[0], rect, at: p.still ? { x: rect.x0, y: rect.y0 } : { x: p.tx, y: p.ty } };
}

describe("property: moves", () => {
  it("a moved or turned area keeps every label and the number players see for every creature; only a creature that is gone frees its number", async () => {
    let whole = 0;
    await check(crowd, (p) => {
      const { m, L, rect, at } = crowded(p), before = canon(m), was = clone(L), r = moveArea(m, L, rect, at, p.turns), h = run(m, () => r.ops), here = new Set(L.objects.map((o) => o.id));
      const left = was.objects.filter((o) => here.has(o.id));
      expect(seen(L)).toEqual(seen({ objects: left }));
      if (left.length === was.objects.length) { whole++; expect(seen(L)).toEqual(seen(was)); }
      expect(left.length + r.removed.length + r.leftOut.length).toBe(was.objects.length);
      if (h.sizes().undo) h.undo(m);
      expect(canon(m)).toBe(before);
    });
    expect(whole).toBeGreaterThan(20);
  });

  it("an area stamped back in its own place without an erase keeps them too", () =>
    check(crowd, (p) => {
      const { m, L, rect } = crowded(p), was = clone(L), { piece } = cutArea(L, rect)!, r = stampArea(m, L, piece, { x: rect.x0, y: rect.y0 });
      run(m, () => r.ops);
      expect(r.leftOut).toEqual([]);
      expect(seen(L)).toEqual(seen({ objects: was.objects.filter((o) => L.objects.some((q) => q.id === o.id)) }));
      expect(r.removed.every(isConnector)).toBe(true);
    }));

  it("a move does to the map what an erase and a stamp do, apart from labels, ids and the order of the objects", async () => {
    const bare = (m: GridMap) => { const s = clone(m); for (const L of s.levels) for (const o of L.objects) if (!isConnector(o)) o.props.label = ""; return plain(s); };
    const both = (m: GridMap, L: Level, rect: { x0: number; y0: number; x1: number; y1: number }, at: { x: number; y: number }, turns: number) => {
      if (at.x === rect.x0 && at.y === rect.y0 && !turns) { expect(moveArea(m, L, rect, at).ops).toEqual([]); return; } // a move to its own place keeps the stairs, an erase and a stamp do not
      const two = clone(m), T = two.levels.find((l) => l.id === L.id)!; let { piece } = cutArea(T, rect)!; for (let i = 0; i < turns; i++) piece = turnPiece(piece);
      run(two, () => eraseArea(two, T, rect), () => stampArea(two, T, piece, at).ops);
      const { ops } = moveArea(m, L, rect, at, turns);
      for (const op of ops) expect(text("a" in op && op.a)).not.toBe(text("b" in op && op.b));
      run(m, () => ops);
      expect(bare(m)).toBe(bare(two));
    };
    await check(crowd, (p) => { const { m, L, rect, at } = crowded(p); both(m, L, rect, at, p.turns); });
    await check(place, (p) => { const { m, L, rect } = pick(p); both(m, L, rect, { x: p.tx, y: p.ty }, p.turns); });
  });
});

describe("property: areas of generated maps", () => {
  it("an area that is erased and stamped back is the same, and so is the rest of the map; Undo gives back the exact map", () =>
    check(place, (p) => {
      const { m, L, rect, at, piece, leftOut } = pick(p), before = canon(m), want = plain(m, leftOut.map((o) => o.id));
      const h = run(m, () => eraseArea(m, L, rect), () => { expect(cut(L, rect.x0, rect.y0, rect.x1, rect.y1).piece.objects).toEqual([]); return stampArea(m, L, piece, at).ops; });
      expect(text(cutArea(L, rect)!.piece)).toBe(text(piece));
      expect(plain(m)).toBe(want);
      if (h.sizes().undo) h.undo(m);
      expect(canon(m)).toBe(before);
    }));

  it("an area that is cut and stamped back with its origin is the very same: ids, labels, places in the list and the numbers players see", async () => {
    let whole = 0;
    const both = (m: GridMap, L: Level, rect: Parameters<typeof cutArea>[1]) => {
      const { piece, ids, leftOut } = cutArea(L, rect)!, list = L.objects.map((o) => o.id), before = canon(m), numbers = seen(L); let renamed: [string, string][] = [];
      const h = run(m, () => eraseArea(m, L, rect), () => { const s = stampArea(m, L, piece, { x: rect.x0, y: rect.y0 }, { ids, list }); renamed = s.renamed; expect(s.leftOut).toEqual([]); return s.ops; });
      expect(L.objects.map((o) => o.id)).toEqual(list.filter((id) => !leftOut.some((o) => o.id === id)));
      if (!leftOut.length && !renamed.length) { whole++; expect(canon(m)).toBe(before); expect(seen(L)).toEqual(numbers); }
      if (h.sizes().undo) h.undo(m);
      expect(canon(m)).toBe(before);
    };
    await check(crowd, (p) => { const { m, L, rect } = crowded(p); both(m, L, rect); });
    await check(place, (p) => { const { m, L, rect } = pick(p); both(m, L, rect); });
    expect(whole).toBeGreaterThan(60);
  });

  it("an area stamped on an empty level of the same size is the same", () =>
    check(place, (p) => {
      const { L, rect, at, piece } = pick(p), m = makeMap({ width: L.width, height: L.height });
      run(m, () => stampArea(m, m.levels[0], piece, at).ops);
      expect(text(cutArea(m.levels[0], rect)!.piece)).toBe(text(piece));
    }));

  it("a turned area stamped anywhere lands whole where it fits, changes nothing it need not, and one Undo takes it back", () =>
    check(place, (p) => {
      const { m, L, piece: straight } = pick(p), before = canon(m), at = { x: p.tx, y: p.ty };
      let piece: Piece = straight; for (let i = 0; i < p.turns; i++) piece = turnPiece(piece);
      let round = piece; for (let i = p.turns; i % 4 || i === p.turns; i++) round = turnPiece(round);
      if (p.turns) expect(text(round)).toBe(text(straight));
      const { ops, ids, leftOut } = stampArea(m, L, piece, at), h = run(m, () => ops);
      expect(ids.length + leftOut.length).toBe(piece.objects.length);
      for (const op of ops) expect(text("a" in op && op.a)).not.toBe(text("b" in op && op.b));
      piece.cells.forEach((row, y) => row.forEach((c, x) => {
        const now = getCell(L, x + at.x, y + at.y);
        if (c && x + at.x >= 0 && y + at.y >= 0 && x + at.x < L.width && y + at.y < L.height) expect({ ...now, note: "" }).toEqual({ ...c, note: "" });
      }));
      for (const e of piece.edges) { const now = getEdge(L, e.x + at.x, e.y + at.y, e.side); if (now) expect([now.type, now.state, now.variant]).toEqual([e.type, e.state, e.variant]); }
      if (h.sizes().undo) h.undo(m);
      expect(canon(m)).toBe(before);
    }));
});
