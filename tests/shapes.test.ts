// The counting behind "twelve maps to choose from" (src/core/shapes.ts): first small maps drawn by hand, where the answer is known, then the
// choosing rule over generated Dungeon maps.
import { describe, expect, it } from "vitest";
import {
  Generators, SHAPE_COUNT, SHAPE_OVERLAP, SHAPE_TRIES, buildNav, fitsShape, layoutOf, layoutOverlap, makeCell, makeMap, makeObject, measureShape, openWays, setEdge, shapePick,
  type Level, type ShapeId,
} from "../src/core";

/** A level from a plan. A letter is the floor of the room of that letter, ":" is corridor, a space is nothing. Floors of different letters get a
    wall between them, as rooms and corridors have. */
function plan(rows: string[]): Level {
  const width = Math.max(...rows.map((r) => r.length)), L = makeMap({ settingId: "dungeon", width, height: rows.length }).levels[0];
  const at = (x: number, y: number) => rows[y]?.[x] ?? " ";
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < width; x++) {
    if (at(x, y) === " ") continue;
    L.cells[y][x] = makeCell(at(x, y) === ":" ? "cobblestone" : "stone");
    for (const [side, other] of [["n", at(x, y - 1)], ["w", at(x - 1, y)]] as const) if (other !== " " && other !== at(x, y)) setEdge(L, x, y, side, { type: "wall" });
  }
  return L;
}
const door = (L: Level, x: number, y: number, side: "n" | "w", type: "door" | "secret" = "door", state: "closed" | "locked" = "closed") => setEdge(L, x, y, side, type === "door" ? { type, variant: "wood", state } : { type });
const put = (L: Level, typeId: string, x: number, y: number) => L.objects.push(makeObject(typeId, x, y));

/** A main room of 5 by 4 with a way in on each side, the one at the bottom through a secret door. */
function hub() {
  const L = plan([
    "     aaa     ",
    "     aaa     ",
    "      :      ",
    "bb  MMMMM  cc",
    "bb::MMMMM::cc",
    "    MMMMM    ",
    "    MMMMM    ",
    "      :      ",
    "     ddd     ",
  ]);
  door(L, 6, 2, "n"); door(L, 6, 3, "n"); // north
  door(L, 2, 4, "w"); door(L, 4, 4, "w"); // west
  door(L, 9, 4, "w"); door(L, 11, 4, "w"); // east
  door(L, 6, 7, "n", "secret"); door(L, 6, 8, "n"); // south
  put(L, "player_start", 5, 0);
  return L;
}

/** Two rooms side by side, joined the long way by a corridor. */
function around(secret: boolean) {
  const L = plan(["aazz", "aazz", ":  :", ":  :", "::::"]);
  door(L, 0, 2, "n"); door(L, 3, 2, "n", "door", "locked");
  if (secret) door(L, 2, 0, "w", "secret");
  put(L, "player_start", 0, 0);
  return L;
}

describe("measureShape", () => {
  it("counts the main room and its ways in, and a secret door is not one that players see", () => {
    const m = measureShape(hub())!;
    expect(m.rooms).toBe(5);
    expect(m.hall).toEqual({ x: 4, y: 3, w: 5, h: 4, squares: 20 });
    expect(m.lead).toBe(14);
    expect(m.ways.length).toBe(4);
    expect(openWays(m)).toBe(3);
    expect(m.ways.filter((w) => w.secret).map((w) => w.doors)).toEqual([[{ side: "n", x: 6, y: 7 }]]);
    expect(m.hidden).toBe(1); // room d is behind the secret door
    expect(m.closed).toBe(0);
    expect(fitsShape("hub", m)).toBe(true);
    expect(fitsShape("long", m)).toBe(false); // the farthest room would depend on who knows the secret door
  });

  it("counts doors side by side on one wall as one way in", () => {
    const L = plan(["bbbb", "MMMM", "MMMM"]);
    door(L, 1, 1, "n"); door(L, 2, 1, "n");
    put(L, "player_start", 0, 0);
    const m = measureShape(L)!;
    expect(m.ways).toEqual([{ secret: false, doors: [{ side: "n", x: 1, y: 1 }, { side: "n", x: 2, y: 1 }] }]);
  });

  it("measures the walk to the farthest room, the squares it passes and its locked doors", () => {
    const m = measureShape(around(false))!;
    expect(m.walk).toBe(10); // 4 squares down, 3 across, 3 up to the first square of the other room: no corner is cut
    expect(m.route).toEqual([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 4], [2, 4], [3, 4], [3, 3], [3, 2], [3, 1]].map(([x, y]) => ({ x, y })));
    expect(m.locked).toBe(1);
    expect(m.shortcut).toBe(false);
    expect(m.bareWalk).toBe(10);
    expect(fitsShape("long", m)).toBe(true);
  });

  it("sees that a secret door cuts the walk short, and does not use it for the walk", () => {
    const m = measureShape(around(true))!;
    expect(m.walk).toBe(10);
    expect(m.shortcut).toBe(true);
    expect(fitsShape("long", m)).toBe(false);
  });

  it("sees that furniture closes off a room, and does not count the way in", () => {
    const L = hub();
    put(L, "barrel", 3, 4); put(L, "barrel", 1, 4); // one in the corridor before the west room, one inside it
    put(L, "barrel", 9, 4); // right outside the east doorway of the main room
    const m = measureShape(L)!;
    expect(m.closed).toBe(2);
    expect(openWays(m)).toBe(1); // the north one: the west and east doorways have a barrel outside them
    expect(fitsShape("hub", m)).toBe(false);
    expect(fitsShape("long", m)).toBe(false);
  });

  it("counts a room as closed off when only a secret door is left into it", () => {
    const L = around(true);
    put(L, "barrel", 3, 1); put(L, "barrel", 3, 3); // inside and outside the ordinary door of the second room
    put(L, "barrel", 2, 1);
    put(L, "barrel", 3, 4);
    const m = measureShape(L)!;
    expect(m.closed).toBe(1);
    expect(m.hidden).toBe(0);
    expect(fitsShape("hub", m)).toBe(false);
  });

  it("does not count a way in when something further down its corridor blocks it", () => {
    const L = hub();
    put(L, "barrel", 2, 4); // not at the main room's doorway: at the far end of the west corridor
    const m = measureShape(L)!;
    expect(openWays(m)).toBe(2);
    expect(fitsShape("hub", m)).toBe(false);
  });

  it("does not count a way in that reaches another room only through a secret door", () => {
    const L = hub();
    door(L, 11, 4, "w", "secret"); // the far door of the east corridor
    const m = measureShape(L)!;
    expect(openWays(m)).toBe(2);
    expect(fitsShape("hub", m)).toBe(false);
  });

  it("does not offer a main room that the party reaches only through a secret door", () => {
    const L = hub();
    door(L, 6, 2, "n", "secret"); // the start is in the north room, so the main room is now behind a secret door
    door(L, 6, 7, "n"); // and the south door is an ordinary one, so three ways into the main room still lead to a room
    const m = measureShape(L)!;
    expect(openWays(m)).toBe(3);
    expect(m.hallHidden).toBe(true);
    expect(fitsShape("hub", m)).toBe(false);
    expect(measureShape(hub())!.hallHidden).toBe(false);
  });

  it("counts a room as closed off when furniture cuts off more than half of it", () => {
    const rows = ["aaaaa", "zzzzz", "zzzzz", "zzzzz", "zzzzz"];
    const behind = (row: number) => {
      const L = plan(rows);
      door(L, 2, 1, "n");
      put(L, "player_start", 0, 0);
      for (let x = 0; x < 5; x++) put(L, "barrel", x, row);
      return measureShape(L)!;
    };
    expect(behind(2).closed).toBe(1); // 5 of the room's 15 free squares can be reached
    expect(behind(3).closed).toBe(0); // 10 of 15
  });

  it("asks a main room to be clearly the largest, more so when it is big", () => {
    const m = measureShape(hub())!, sized = (squares: number, lead: number) => fitsShape("hub", { ...m, lead, hall: { ...m.hall, squares } });
    expect(sized(20, 4)).toBe(true);
    expect(sized(20, 3)).toBe(false);
    expect(sized(60, 6)).toBe(true);
    expect(sized(60, 5)).toBe(false);
  });

  it("tells a walk that is long only because of furniture", () => {
    const rows = ["aaaaaaaa", "aaaaaaaa", "aaaaaaaa", "aaaaaaaa", "aaaaaaaa", "aaaaaaaa", "zz      "];
    const L = plan(rows);
    door(L, 0, 6, "n");
    put(L, "player_start", 0, 0);
    for (let x = 0; x < 7; x++) put(L, "barrel", x, 3); // the gap is at the far end
    const m = measureShape(L)!;
    expect(m.closed).toBe(0);
    expect(m.bareWalk).toBeLessThan(10);
    expect(m.walk).toBeGreaterThan(m.bareWalk * 2);
    expect(fitsShape("long", m)).toBe(false);
  });

  it("walks as buildNav does: an open secret is no wall, and nobody stands on a barrel", () => {
    const L = around(false);
    put(L, "barrel", 0, 3);
    expect(buildNav(L).solid[3 * 4]).toBe(1);
    expect(measureShape(L)!.closed).toBe(1);
  });

  it("has nothing to say about a level with no room or no start", () => {
    expect(measureShape(plan(["::::"]))).toBeNull();
    expect(measureShape(plan(["aaa", "aaa"]))).toBeNull();
    expect(measureShape(makeMap({ settingId: "dungeon", width: 5, height: 5 }).levels[0])).toBeNull();
  });

  it("changes nothing in the level it counts", () => {
    const L = hub(), before = JSON.stringify(L);
    measureShape(L); layoutOf(L);
    expect(JSON.stringify(L)).toBe(before);
  });
});

describe("layoutOverlap", () => {
  const rows = ["aaaa", "aa", "a", "a::::bbbbbbb", "       bbbbb"];
  const mirrored = (r: string[]) => { const w = Math.max(...r.map((q) => q.length)); return r.map((q) => [...q.padEnd(w)].reverse().join("")); };
  const turned = (r: string[]) => { const w = Math.max(...r.map((q) => q.length)); return Array.from({ length: w }, (_, x) => r.map((q) => q[x] ?? " ").reverse().join("")); };
  const shifted = (r: string[]) => ["", "", ...r.map((q) => "   " + q)];
  const of = (r: string[]) => layoutOf(plan(r));

  it("finds a layout again under every turn and mirroring, on a map that is not square too", () => {
    let r = rows;
    for (let i = 0; i < 4; i++) {
      expect(layoutOverlap(of(rows), of(r))).toBe(1);
      expect(layoutOverlap(of(rows), of(mirrored(r)))).toBe(1);
      expect(layoutOverlap(of(mirrored(r)), of(rows))).toBe(1);
      r = turned(r);
    }
  });

  it("finds it again when it only sits elsewhere", () => {
    expect(layoutOverlap(of(rows), of(shifted(rows)))).toBe(1);
  });

  it("gives the shared part of the floor", () => {
    expect(layoutOverlap(of(["aaaa"]), of(["aaaaaaaa"]))).toBe(0.5);
  });
});

/** Runs one search with a short, known list of seeds, so that a failure can be repeated. The editor uses fresh random seeds. */
function search(shape: ShapeId, size: number, salt: string) {
  const pick = shapePick<string>(shape), found: { seed: string; level: Level; value: number }[] = [];
  for (let i = 0; !pick.done; i++) {
    const seed = salt + i, level = Generators.newMap("dungeon", seed, { levels: 1, width: size, height: size }).levels[0];
    for (const g of pick.add(level, seed)) {
      const made = Generators.newMap("dungeon", g.item, { levels: 1, width: size, height: size }).levels[0];
      found.push({ seed: g.item, level: made, value: shape === "hub" ? openWays(g.m) : g.m.walk });
    }
  }
  return { found, tries: pick.tries, pick };
}

describe("shapePick", () => {
  for (const shape of ["hub", "long"] as const) {
    it(`gives twelve maps that fit "${shape}", no two of them alike`, () => {
      const { found, tries, pick } = search(shape, 30, "shape-test-");
      expect(found.length).toBe(SHAPE_COUNT);
      expect(tries).toBeLessThan(SHAPE_TRIES);
      expect(new Set(found.map((f) => f.seed)).size).toBe(SHAPE_COUNT);
      for (const f of found) {
        const m = measureShape(f.level)!;
        expect(fitsShape(shape, m), f.seed).toBe(true);
        expect(m.closed, f.seed).toBe(0);
        if (shape === "hub") expect(openWays(m), f.seed).toBeGreaterThanOrEqual(3);
        else expect(m.shortcut || m.hidden > 0, f.seed).toBe(false);
      }
      for (const a of found) for (const b of found) if (a !== b) expect(layoutOverlap(layoutOf(a.level), layoutOf(b.level)), a.seed + " " + b.seed).toBeLessThanOrEqual(SHAPE_OVERLAP);
      expect(pick.add(found[0].level, "one more")).toEqual([]); // a finished search stays finished
    }, 30_000);

    it(`gives up on "${shape}" where no map can have it`, () => {
      const { found, tries } = search(shape, 8, "small-"); // too small for a second room
      expect(found).toEqual([]);
      expect(tries).toBe(SHAPE_TRIES);
    }, 30_000);
  }
});

/** hub() with an ordinary south door: four ways in, so the first map of a search shows it at once. */
function hub4() {
  const L = hub();
  door(L, 6, 7, "n");
  return L;
}

/** hub4() with a barrel that closes off the west room. Without the barrel it has both shapes. */
function shut() {
  const L = hub4();
  put(L, "barrel", 2, 4);
  return L;
}

/** Two small rooms, with a barrel in the doorway between them. Without the barrel it still has no main room. */
function shutSmall() {
  const L = plan(["aaa", "bbb"]);
  door(L, 1, 1, "n");
  put(L, "player_start", 0, 0);
  put(L, "barrel", 1, 1);
  return L;
}

describe("shapePick on maps with a known answer", () => {
  it("shows only one of two nearly identical maps", () => {
    const twin = hub4();
    twin.cells[0][4] = makeCell("stone"); // one square more
    expect(layoutOverlap(layoutOf(hub4()), layoutOf(twin))).toBeGreaterThan(SHAPE_OVERLAP);
    const pick = shapePick<string>("hub");
    expect(pick.add(hub4(), "one").map((g) => g.item)).toEqual(["one"]);
    expect(pick.add(twin, "two")).toEqual([]);
  });

  for (const shape of ["hub", "long"] as const) {
    it(`gives up early on "${shape}" when furniture closes off a room on nearly every map`, () => {
      const pick = shapePick<string>(shape);
      for (let i = 0; i < 99; i++) pick.add(shut(), "shut");
      expect(pick.done).toBe(false);
      pick.add(shut(), "shut");
      expect(pick.done).toBe(true);
      expect(pick.tries).toBe(100);
      expect(pick.furniture).toBe(true);
    });
  }

  it("does not blame furniture when the shape could not fit without it either", () => {
    const pick = shapePick<string>("hub");
    for (let i = 0; i < 100; i++) pick.add(shutSmall(), "shut");
    expect(pick.done).toBe(true);
    expect(pick.furniture).toBe(false);
  });

  it("blames furniture also when the first map that would fit without it comes late", () => {
    const pick = shapePick<string>("hub");
    for (let i = 0; i < 90; i++) pick.add(shutSmall(), "shut");
    pick.add(shut(), "shut");
    expect(pick.furniture).toBe(true);
  });

  it("goes on searching while two maps in a hundred have every room open", () => {
    const open = plan(["aaa", "bbb"]);
    door(open, 1, 1, "n");
    put(open, "player_start", 0, 0);
    const pick = shapePick<string>("hub");
    for (let i = 0; i < 100; i++) pick.add(i < 2 ? open : shut(), "");
    expect(pick.done).toBe(false);
    expect(pick.furniture).toBe(true);
  });

  it("does not give up early once a map could be offered", () => {
    const pick = shapePick<string>("hub");
    pick.add(hub4(), "good");
    for (let i = 0; i < 200; i++) pick.add(shut(), "shut");
    expect(pick.done).toBe(false);
  });

  it("does not blame furniture, and does not give up early, when the map has no second room", () => {
    const pick = shapePick<string>("hub");
    for (let i = 0; i < 200; i++) pick.add(plan(["aaa", "aaa"]), "one room");
    expect(pick.done).toBe(false);
    expect(pick.furniture).toBe(false);
  });

  it("stops soon on a large Dungeon with busy objects, and blames the furniture", () => {
    const pick = shapePick<string>("hub");
    let found = 0;
    for (let i = 0; !pick.done; i++) found += pick.add(Generators.newMap("dungeon", "busy-test-" + i, { levels: 1, width: 60, height: 60, density: "busy" }).levels[0], "").length;
    expect(found).toBe(0);
    expect(pick.tries).toBe(100);
    expect(pick.furniture).toBe(true);
  }, 60_000);
});
