// Dress this room and the scatter brush (issue #40), src/core/dress.ts. The editor's half is in tests/dress-tool.test.ts and e2e/editor-dress-room.cjs.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, SCATTER_KINDS, SETTINGS, buildNav, canStand, clone, dressRoom, effSize, getCell, getEdge, makeCell, makeLevel, makeMap, makeObject, roomAt, scatterDecor, setEdge, type DressDensity, type GridMap, type Level, type MapObject } from "../src/core";

const DENSITIES: DressDensity[] = ["sparse", "normal", "crowded"];

/** A map of one level, all floor over the rectangle, with walls round it. */
function hall(w: number, h: number): { map: GridMap; L: Level } {
  const map = makeMap({ width: w, height: h }), L = map.levels[0];
  L.id = "lvl_hall"; // the level is part of the seed, and makeMap draws a new id each time
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L.cells[y][x] = makeCell("stone");
  for (let x = 0; x < w; x++) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, h, "n", { type: "wall" }); }
  for (let y = 0; y < h; y++) { setEdge(L, 0, y, "w", { type: "wall" }); setEdge(L, w, y, "w", { type: "wall" }); }
  return { map, L };
}
const add = (L: Level, typeId: string, x: number, y: number, id = "old_" + x + "_" + y): MapObject => { const o = makeObject(typeId, x, y); o.id = id; L.objects.push(o); return o; };
const squares = (o: MapObject): [number, number][] => {
  const [w, h] = effSize(o), out: [number, number][] = [];
  for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) out.push([x, y]);
  return out;
};
const isDoorway = (L: Level, x: number, y: number) => [getEdge(L, x, y, "n"), getEdge(L, x, y + 1, "n"), getEdge(L, x, y, "w"), getEdge(L, x + 1, y, "w")]
  .some((e) => e?.type === "door" || e?.type === "secret");

/** Which squares of a level can be walked between, by the project's movement rules (buildNav and canStand), every door and secret door opened. */
function walkGroups(level: Level): Int32Array {
  const open: Level = { ...level, edges: level.edges.map((e) => e.type === "door" || e.type === "secret" ? { ...e, type: "door" as const, state: "open" as const } : e) };
  const nav = buildNav(open), W = level.width, group = new Int32Array(W * level.height).fill(-1);
  let n = 0;
  for (let s = 0; s < group.length; s++) {
    if (group[s] >= 0 || !canStand(nav, (s % W) + 0.5, Math.floor(s / W) + 0.5)) continue;
    const stack = [s]; group[s] = n;
    while (stack.length) {
      const at = stack.pop()!, x = at % W, y = Math.floor(at / W);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, to = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= level.height || group[to] >= 0) continue;
        if (canStand(nav, x + 0.5 + dx / 2, y + 0.5 + dy / 2) && canStand(nav, nx + 0.5, ny + 0.5)) { group[to] = n; stack.push(to); }
      }
    }
    n++;
  }
  return group;
}

/** Everything a dressing or a scatter must hold to, against the level before it. */
function expectSound(map: GridMap, L: Level, added: MapObject[]): void {
  const used = new Set<string>();
  for (const o of L.objects) for (const [x, y] of squares(o)) used.add(x + "," + y);
  const ids = new Set(map.levels.flatMap((l) => l.objects.map((o) => o.id)));
  for (const o of added) {
    const e = CATALOG_BY_ID[o.typeId];
    expect(e, o.typeId).toBeTruthy();
    expect(ids.has(o.id), "id " + o.id + " is new").toBe(false);
    ids.add(o.id);
    for (const [x, y] of squares(o)) {
      expect(getCell(L, x, y), o.typeId + " on floor at " + x + "," + y).toBeTruthy();
      expect(used.has(x + "," + y), o.typeId + " overlaps at " + x + "," + y).toBe(false);
      used.add(x + "," + y);
      if (isDoorway(L, x, y)) expect(e.sprite3d.kind, o.typeId + " in a doorway").toBe("floor");
    }
    // no piece lies across a wall
    for (const [x, y] of squares(o)) {
      if (squares(o).some(([a, b]) => a === x + 1 && b === y)) expect(getEdge(L, x + 1, y, "w")).toBeNull();
      if (squares(o).some(([a, b]) => a === x && b === y + 1)) expect(getEdge(L, x, y + 1, "n")).toBeNull();
    }
  }
  const before = walkGroups(L), after = walkGroups({ ...L, objects: L.objects.concat(added) });
  const joined = new Map<number, number>();
  for (let i = 0; i < before.length; i++) {
    if (before[i] < 0 || after[i] < 0) continue;
    if (!joined.has(before[i])) joined.set(before[i], after[i]);
    expect(after[i], "square " + (i % L.width) + "," + Math.floor(i / L.width) + " is cut off").toBe(joined.get(before[i]));
  }
}
const dressAll = (map: GridMap, levelId: string, x: number, y: number) => DRESS_THEMES.flatMap((t) => DENSITIES.map((density) => ({ t, density, got: dressRoom(map, levelId, x, y, t.id, "s", { density }) })));

/** What stands beside an altar, on the same side wall. */
const companions = (objects: MapObject[], altar: MapObject) => objects.filter((o) => ["statue", "candles", "brazier"].includes(o.typeId) && o.x === altar.x && o.y >= altar.y - 2 && o.y <= altar.y + 3);

/** Two rooms of 6 by 6 side by side with one edge between them. */
function twoRooms(edge: Parameters<typeof setEdge>[4]) {
  const { map, L } = hall(12, 6);
  for (let y = 0; y < 6; y++) setEdge(L, 6, y, "w", { type: "wall" });
  setEdge(L, 6, 3, "w", edge);
  return { map, L };
}

describe("roomAt", () => {
  it("stops at a door, an open archway, a window and a secret door", () => {
    for (const edge of [{ type: "door", variant: "wood", state: "closed" }, { type: "door", variant: "archway", state: "open" }, { type: "door", state: "open" }, { type: "window" }, { type: "secret" }] as const) {
      const room = roomAt(twoRooms(edge).L, 1, 1);
      expect(room.cells.length, edge.type).toBe(36);
      expect(room.cells.every((c) => c.x < 6)).toBe(true);
      expect(room.cutOff).toBe(false);
    }
  });
  it("cuts an open cave off by radius and by count, and says so", () => {
    const map = makeMap({ width: 80, height: 80 }), L = map.levels[0];
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) L.cells[y][x] = makeCell("cave");
    const wide = roomAt(L, 40, 40);
    expect(wide.cutOff).toBe(true);
    expect(wide.cells.length).toBeLessThanOrEqual(400);
    const near = roomAt(L, 40, 40, { radius: 3 });
    expect(near.cutOff).toBe(true);
    expect(near.cells.every((c) => (c.x - 40) ** 2 + (c.y - 40) ** 2 <= 9)).toBe(true);
    expect(near.cells.length).toBe(29);
    expect(roomAt(L, 40, 40, { radius: 100, maxCells: 50 })).toMatchObject({ cutOff: true });
    expect(roomAt(L, 40, 40, { radius: 100, maxCells: 50 }).cells.length).toBe(50);
  });
  it("takes a walled hall whole, however long, and only a part of one with more than 1,600 squares", () => {
    for (const [w, h] of [[40, 40], [100, 2]]) {
      const { L } = hall(w, h), room = roomAt(L, 0, 0);
      expect([room.cells.length, room.cutOff]).toEqual([w * h, false]);
    }
    const { L } = hall(60, 40), room = roomAt(L, 30, 20);
    expect(room.cutOff).toBe(true);
    expect(room.cells.every((c) => (c.x - 30) ** 2 + (c.y - 20) ** 2 <= 100)).toBe(true);
    expect(room.cells.length).toBeGreaterThan(280);
  });
  it("takes a small cave whole, and only a part of a larger one, of a street and of a forest", () => {
    const cave = (w: number, h: number) => { const L = makeLevel({ width: w, height: h }); for (const r of L.cells) r.fill(makeCell("cave")); return L; };
    expect(roomAt(cave(20, 20), 0, 0)).toMatchObject({ cutOff: false });
    expect(roomAt(cave(21, 20), 10, 10)).toMatchObject({ cutOff: true });
    for (const setting of ["cavern", "forest", "town"]) {
      const L = Generators.newMap(setting, 1, { width: 40, height: 40 }).levels[0];
      let most = 0;
      for (let y = 0; y < 40; y += 3) for (let x = 0; x < 40; x += 3) most = Math.max(most, roomAt(L, x, y).cells.length);
      expect(most, setting).toBeGreaterThan(150);
      expect(most, setting).toBeLessThanOrEqual(400);
    }
  });
  it("is empty off the floor", () => {
    const L = makeLevel({ width: 5, height: 5 });
    expect(roomAt(L, 2, 2)).toEqual({ cells: [], cutOff: false });
    expect(roomAt(L, -1, 9)).toEqual({ cells: [], cutOff: false });
  });
});

describe("dressRoom", () => {
  it("has the four first themes and more, each with a name", () => {
    expect(DRESS_THEMES.map((t) => t.id).slice(0, 4)).toEqual(["storeroom", "crypt", "barracks", "abandoned"]);
    expect(DRESS_THEMES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(DRESS_THEMES.map((t) => t.id)).size).toBe(DRESS_THEMES.length);
  });
  it("names only catalog objects that are clutter: no door, stairs, creature, marker or hidden trap", () => {
    const ids = DRESS_THEMES.flatMap((t) => t.rules.flatMap((r) => r.ids)).concat(SCATTER_KINDS.flatMap((k) => k.ids));
    for (const id of ids) {
      const e = CATALOG_BY_ID[id];
      expect(e, id).toBeTruthy();
      expect([!!e.placement, !!e.connector, !!e.creature, !!e.dmOnly, e.category === "marker"], id).toEqual([false, false, false, false, false]);
    }
    for (const id of SCATTER_KINDS.flatMap((k) => k.ids)) expect(CATALOG_BY_ID[id].blocksMovement, id).toBe(false);
  });
  it("fills a room with a door and keeps the doorway clear", () => {
    const { map, L } = hall(8, 7);
    setEdge(L, 3, 7, "n", { type: "door" });
    const text = JSON.stringify(map);
    for (const { t, density, got } of dressAll(map, L.id, 1, 1)) {
      expect(got.objects.length, t.id + " " + density).toBeGreaterThan(0);
      expectSound(map, L, got.objects);
      for (const o of got.objects) if (CATALOG_BY_ID[o.typeId].blocksMovement) expect(squares(o), t.id).not.toContainEqual([3, 5]); // the square ahead of the door
    }
    expect(JSON.stringify(map), "the map is not changed").toBe(text);
  });
  it("dresses one side of an archway only", () => {
    const { map, L } = twoRooms({ type: "door", variant: "archway", state: "open" });
    for (const { got } of dressAll(map, L.id, 8, 2)) {
      expect(got.objects.every((o) => o.x >= 6)).toBe(true);
      expectSound(map, L, got.objects);
    }
  });
  it("dresses only the piece of an open cave it can reach, and never walls off the rest", () => {
    const map = makeMap({ width: 50, height: 50 }), L = map.levels[0];
    for (let y = 0; y < 50; y++) for (let x = 0; x < 50; x++) L.cells[y][x] = makeCell("cave");
    for (const id of ["storeroom", "library", "temple"]) {
      const got = dressRoom(map, L.id, 25, 25, id, 4, { radius: 5, density: "crowded" });
      expect(got.cutOff).toBe(true);
      for (const o of got.objects) for (const [x, y] of squares(o)) expect((x - 25) ** 2 + (y - 25) ** 2).toBeLessThanOrEqual(25);
      expectSound(map, L, got.objects);
    }
  });
  it("leaves a one-square closet with a door passable, and copes with one that has none", () => {
    for (const door of [true, false]) {
      const { map, L } = hall(1, 1);
      if (door) setEdge(L, 0, 1, "n", { type: "door" });
      for (const { got } of dressAll(map, L.id, 0, 0)) {
        expect(got.objects.length).toBeLessThanOrEqual(1);
        if (door) for (const o of got.objects) expect(CATALOG_BY_ID[o.typeId].sprite3d.kind).toBe("floor");
      }
    }
  });
  it("only fills the empty squares of a furnished room", () => {
    const { map, L } = hall(9, 9);
    setEdge(L, 4, 9, "n", { type: "door" });
    const free = new Set(["4,8", "4,7", "4,6", "1,1", "2,1", "3,1", "7,7"]);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (!free.has(x + "," + y)) add(L, y % 2 ? "chair" : "crate", x, y);
    const text = JSON.stringify(map);
    for (const { got } of dressAll(map, L.id, 1, 1)) {
      for (const o of got.objects) for (const [x, y] of squares(o)) expect(free.has(x + "," + y)).toBe(true);
      expectSound(map, L, got.objects);
    }
    expect(JSON.stringify(map)).toBe(text);
  });
  it("keeps the squares beside stairs clear of solid pieces", () => {
    const { map, L } = hall(7, 7);
    add(L, "stairs_down", 3, 0);
    for (const { got } of dressAll(map, L.id, 0, 0)) {
      for (const o of got.objects) if (CATALOG_BY_ID[o.typeId].blocksMovement) for (const sq of [[2, 0], [2, 1], [4, 0], [4, 1], [3, 2]]) expect(squares(o)).not.toContainEqual(sq);
      expectSound(map, L, got.objects);
    }
  });
  it("works on another level, and gives ids no level uses", () => {
    const { map, L } = hall(8, 8), up = clone(L);
    up.id = "lvl_up"; up.elevation = 1; map.levels.push(up);
    setEdge(up, 0, 3, "w", { type: "door" });
    const first = dressRoom(map, L.id, 1, 1, "barracks", 9);
    L.objects.push(...first.objects);
    const second = dressRoom(map, up.id, 1, 1, "barracks", 9);
    expect(second.objects.length).toBeGreaterThan(0);
    expectSound(map, up, second.objects);
    expect(() => dressRoom(map, "nope", 1, 1, "barracks", 9)).toThrow(/level/);
    expect(() => dressRoom(map, L.id, 1, 1, "nope", 9)).toThrow(/theme/);
  });
  it("does not put anything standing in water", () => {
    const { map, L } = hall(8, 8);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) L.cells[y][x] = makeCell("water");
    for (const { got } of dressAll(map, L.id, 6, 6)) for (const o of got.objects) for (const [x] of squares(o)) expect(x).toBeGreaterThanOrEqual(4);
    for (const kind of SCATTER_KINDS) for (const o of scatterDecor(map, L.id, roomAt(L, 0, 0).cells, kind.id, 1, "crowded")) expect(o.x).toBeGreaterThanOrEqual(4);
  });
  it("puts the focal piece on the wall away from the door", () => {
    for (const [door, side] of [[{ x: 4, y: 7, side: "n" as const }, 0], [{ x: 4, y: 0, side: "n" as const }, 2]] as const) {
      const { map, L } = hall(9, 7);
      setEdge(L, door.x, door.y, door.side, { type: "door" });
      const altar = dressRoom(map, L.id, 1, 1, "temple", 1).objects.find((o) => o.typeId === "altar")!;
      expect([altar.y, altar.rotation]).toEqual(side === 0 ? [0, 0] : [6, 180]);
    }
  });
  it("puts the focal piece on another wall when the first has no room, with its companions beside it", () => {
    const { map, L } = hall(9, 8);
    setEdge(L, 4, 8, "n", { type: "door" });
    for (let x = 0; x < 9; x++) add(L, "crate", x, 0);
    for (const seed of [1, 2, 3, 4]) {
      const got = dressRoom(map, L.id, 4, 4, "temple", seed).objects, altar = got.find((o) => o.typeId === "altar")!;
      expect(altar, "seed " + seed).toBeTruthy();
      expect([90, 270]).toContain(altar.rotation);
      expect(altar.x).toBe(altar.rotation === 270 ? 0 : 8);
      expect(companions(got, altar).length, "seed " + seed).toBeGreaterThan(1);
      expectSound(map, L, got);
    }
  });
  it("faces an altar that the DM placed", () => {
    const { map, L } = hall(9, 9);
    setEdge(L, 4, 9, "n", { type: "door" });
    const own = makeObject("altar", 0, 3, 270); own.id = "own"; L.objects.push(own); // against the west wall, not the far one
    const got = dressRoom(map, L.id, 4, 4, "temple", 1).objects;
    expect(got.some((o) => o.typeId === "altar")).toBe(false);
    const by = companions(got, own);
    expect(by.length).toBeGreaterThan(1);
    for (const o of by) expect(o.rotation).toBe(270);
  });
  it("gives no seats to a table that has its own, and gives them to one that has none", () => {
    const { map, L } = hall(9, 6); // the room's share is two tables, and both are there
    add(L, "table", 2, 2); add(L, "chair", 2, 1); add(L, "table", 5, 4);
    const beside = (o: MapObject, x: number, y: number) => o.x >= x - 1 && o.x <= x + 2 && o.y >= y - 1 && o.y <= y + 1 && !((o.x < x || o.x > x + 1) && o.y !== y);
    let given = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const stools = dressRoom(map, L.id, 0, 0, "barracks", seed).objects.filter((o) => o.typeId === "stool");
      expect(stools.filter((o) => beside(o, 2, 2)), "seed " + seed).toEqual([]);
      given += stools.filter((o) => beside(o, 5, 4)).length;
    }
    expect(given).toBeGreaterThan(0);
  });
  it("keeps the only way over a chasm open: a square nobody can walk on is no way round", () => {
    const { map, L } = hall(9, 5);
    setEdge(L, 0, 2, "w", { type: "door" }); setEdge(L, 9, 2, "w", { type: "door" });
    for (let y = 0; y < 5; y++) if (y !== 2) L.cells[y][4]!.passable = false;
    for (let k = 0; k < 6; k++) for (const t of DRESS_THEMES) for (const o of dressRoom(map, L.id, 1, 1, t.id, k, { density: "crowded" }).objects) {
      for (const [x, y] of squares(o)) expect(L.cells[y][x]!.passable, t.id + " on the chasm").toBe(true);
      if (CATALOG_BY_ID[o.typeId].blocksMovement) for (const q of [[3, 2], [4, 2], [5, 2]]) expect(squares(o), t.id + " seed " + k).not.toContainEqual(q);
    }
  });
  it("counts what is there: a room dressed again and again soon gets nothing more", () => {
    for (const t of DRESS_THEMES) {
      const { map, L } = hall(9, 8);
      setEdge(L, 4, 8, "n", { type: "door" });
      const added = [1, 2, 3, 4].map((seed) => { const got = dressRoom(map, L.id, 1, 1, t.id, seed).objects; L.objects.push(...got); return got.length; });
      expect(added[1] + added[2], t.id + ": " + added.join()).toBeLessThanOrEqual(Math.max(2, Math.round(added[0] * 0.25)));
      expect(added[3], t.id).toBe(0);
    }
  });
  it("sets benches mirrored about an aisle, in odd and even widths", () => {
    for (const w of [9, 10, 12, 13]) for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { map, L } = hall(w, 11);
      setEdge(L, Math.floor(w / 2), 11, "n", { type: "door" });
      const benches = dressRoom(map, L.id, 1, 1, "temple", seed, { density: w % 2 ? "normal" : "sparse" }).objects.filter((o) => o.typeId === "bench");
      expect(benches.length, "width " + w).toBeGreaterThan(1);
      const at = new Set(benches.map((o) => o.x + "," + o.y));
      for (const o of benches) expect(at.has((w - o.x - 2) + "," + o.y), "width " + w + " bench at " + o.x + "," + o.y).toBe(true);
      for (const o of benches) expect([Math.floor((w - 1) / 2), Math.ceil((w - 1) / 2)].some((x) => squares(o).some(([a]) => a === x)), "aisle at width " + w).toBe(false);
    }
  });
  it("sets a temple out in more than one way: what stands by the altar, and where the benches begin", () => {
    for (const [w, h] of [[4, 4], [6, 6], [10, 8], [16, 12]]) {
      const { map, L } = hall(w, h), beside = new Set<string>(), places = new Set<string>(), rows = new Set<number>();
      setEdge(L, Math.floor(w / 2), h, "n", { type: "door" });
      for (let seed = 0; seed < 12; seed++) {
        const got = dressRoom(map, L.id, 1, 1, "temple", seed).objects, altar = got.find((o) => o.typeId === "altar")!;
        expect(altar.y, "the altar faces the door").toBe(0);
        beside.add(got.find((o) => o.y === 0 && o.x === altar.x - 1)?.typeId ?? "");
        places.add(got.map((o) => o.typeId + o.x + "," + o.y).sort().join());
        rows.add(Math.min(...got.filter((o) => o.typeId === "bench").map((o) => o.y)));
      }
      expect(places.size, w + " by " + h).toBeGreaterThan(2);
      if (w > 4) expect([...beside].sort(), w + " by " + h).toEqual(["brazier", "candles", "statue"]);
      if (h > 6) expect([...rows].sort(), w + " by " + h).toEqual([2, 3]);
    }
  });
  it("a temple dressed again gets no row of benches between the rows it has", () => {
    for (let seed = 0; seed < 12; seed++) {
      const { map, L } = hall(10, 8);
      setEdge(L, 5, 8, "n", { type: "door" });
      for (const k of [0, 1, 2]) L.objects.push(...dressRoom(map, L.id, 1, 1, "temple", seed + "/" + k).objects);
      const rows = [...new Set(L.objects.filter((o) => o.typeId === "bench").map((o) => o.y))].sort();
      expect(rows.length).toBeGreaterThan(1);
      for (const y of rows) expect(rows, "seed " + seed).not.toContain(y + 1);
    }
  });
  it("chooses among walls that are about as far from the doors, and keeps to the wall that has its pieces", () => {
    const { map, L } = hall(9, 9);
    setEdge(L, 0, 0, "w", { type: "door" }); // in a corner: the east wall and the south wall are as far
    const turns = Array.from({ length: 12 }, (_, seed) => dressRoom(map, L.id, 4, 4, "temple", seed).objects.find((o) => o.typeId === "altar")!.rotation);
    expect([...new Set(turns)].sort()).toEqual([180, 90]);
    for (let seed = 0; seed < 12; seed++) { // a row of coffins that is not complete goes on along its own wall
      const { map, L } = hall(9, 9);
      setEdge(L, 0, 0, "w", { type: "door" });
      const own = makeObject("sarcophagus", 8, 4, 90); own.id = "own"; L.objects.push(own);
      for (const o of dressRoom(map, L.id, 4, 4, "crypt", seed).objects) if (o.typeId === "sarcophagus") expect(o.rotation, "seed " + seed).toBe(90);
    }
  });
  it("same input, same objects, whichever square of the room was picked; a new seed rearranges", () => {
    const { map, L } = hall(9, 8);
    setEdge(L, 4, 8, "n", { type: "door" });
    for (const t of DRESS_THEMES) {
      const a = dressRoom(map, L.id, 1, 1, t.id, "reroll-1");
      expect(dressRoom(map, L.id, 1, 1, t.id, "reroll-1")).toEqual(a);
      expect(dressRoom(map, L.id, 7, 6, t.id, "reroll-1")).toEqual(a);
    }
    const seeds = new Set([1, 2, 3, 4, 5].map((s) => JSON.stringify(dressRoom(map, L.id, 1, 1, "storeroom", s).objects.map((o) => [o.typeId, o.x, o.y]))));
    expect(seeds.size).toBeGreaterThan(1);
  });
  it("uses no other source of chance", () => {
    const { map, L } = hall(9, 8), real = Math.random;
    const want = dressRoom(map, L.id, 1, 1, "tavern", 3);
    Math.random = () => { throw new Error("Math.random"); };
    try {
      expect(dressRoom(map, L.id, 1, 1, "tavern", 3)).toEqual(want);
      expect(scatterDecor(map, L.id, roomAt(L, 0, 0).cells, "bones", 3).length).toBeGreaterThan(0);
    } finally { Math.random = real; }
  });
  it("sparse holds fewer than normal, and crowded more, in rooms of every size", () => {
    for (const [w, h] of [[10, 10], [20, 20], [30, 40]]) {
      const { map, L } = hall(w, h);
      for (const t of DRESS_THEMES) {
        const [sparse, normal, crowded] = DENSITIES.map((density) => dressRoom(map, L.id, 1, 1, t.id, 2, { density }).objects.length);
        expect(sparse, t.id + " in " + w + " by " + h).toBeLessThan(normal);
        expect(normal, t.id + " in " + w + " by " + h).toBeLessThan(crowded);
      }
    }
  }, 30_000);
  it("a bedroom has one bed, however large and however often it is dressed, and none beside the DM's own", () => {
    for (const own of [false, true]) for (const [w, h] of [[6, 5], [10, 9], [30, 40]]) for (const density of DENSITIES) {
      const { map, L } = hall(w, h);
      if (own) add(L, "bed", 2, 0);
      for (const seed of [1, 2, 3]) L.objects.push(...dressRoom(map, L.id, 1, 1, "bedroom", seed, { density }).objects);
      expect(L.objects.filter((o) => o.typeId === "bed"), w + " by " + h + " " + density).toHaveLength(1);
    }
  });
});

describe("scatterDecor", () => {
  it("leaves what stands there, one piece to a square, and adds no more on a second pass", () => {
    const { map, L } = hall(10, 10), cells = roomAt(L, 0, 0).cells;
    add(L, "table", 4, 4);
    for (const kind of SCATTER_KINDS) {
      for (const density of DENSITIES) {
        const got = scatterDecor(map, L.id, cells, kind.id, 7, density);
        expect(got.length, kind.id + " " + density).toBeGreaterThan(0);
        expectSound(map, L, got);
      }
      const once = scatterDecor(map, L.id, cells, kind.id, 7);
      const after = clone(map);
      after.levels[0].objects.push(...once);
      expect(scatterDecor(after, L.id, cells, kind.id, 8).length, kind.id).toBe(0);
    }
  });
  it("finds the last place for footprints, which way round they fit, so a second stroke adds none", () => {
    for (const [w, h] of [[1, 2], [2, 1]]) for (let seed = 0; seed < 12; seed++) {
      const { map, L } = hall(w, h), got = scatterDecor(map, L.id, roomAt(L, 0, 0).cells, "tracks", seed);
      expect(got, w + " by " + h + " seed " + seed).toHaveLength(1);
      expectSound(map, L, got);
    }
    for (let seed = 0; seed < 60; seed++) { // a floor cluttered so that few pairs of squares are left
      const { map, L } = hall(9, 6), cells = roomAt(L, 0, 0).cells;
      for (const c of cells) if ((c.x * 7 + c.y * 5 + seed * 3 + c.x * c.y) % 5 < 3) add(L, "crate", c.x, c.y);
      L.objects.push(...scatterDecor(map, L.id, cells, "tracks", seed, "crowded"));
      expect(scatterDecor(map, L.id, cells, "tracks", "again" + seed, "crowded"), "seed " + seed).toEqual([]);
    }
  });
  it("in a doorway, undergrowth is always something that lies flat", () => {
    const { map, L } = hall(1, 1); setEdge(L, 0, 1, "n", { type: "door" });
    for (let seed = 0; seed < 12; seed++) expect(scatterDecor(map, L.id, [{ x: 0, y: 0 }], "plants", seed).map((o) => o.typeId)).toEqual(["flowers"]);
  });
  it("is sparser than crowded, and spreads its pieces out", () => {
    const { map, L } = hall(20, 20), cells = roomAt(L, 0, 0).cells;
    const n = DENSITIES.map((d) => scatterDecor(map, L.id, cells, "bones", 1, d).length);
    expect(n).toEqual([32, 64, 120]);
    const got = scatterDecor(map, L.id, cells, "bones", 1);
    for (const a of got) for (const b of got) if (a !== b) expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeGreaterThan(1);
  });
  it("hangs cobwebs on walls only, turned into the corners", () => {
    const { map, L } = hall(6, 6), cells = roomAt(L, 0, 0).cells;
    const got = scatterDecor(map, L.id, cells, "cobwebs", 1, "crowded");
    for (const o of got) expect(o.x === 0 || o.y === 0 || o.x === 5 || o.y === 5).toBe(true);
    const at = (x: number, y: number) => got.find((o) => o.x === x && o.y === y)?.rotation;
    expect([at(0, 0), at(5, 0), at(5, 5), at(0, 5)]).toEqual([0, 90, 180, 270]);
  });
  it("gives the same pieces whatever order the squares were painted in, and ignores squares with no floor", () => {
    const { map, L } = hall(8, 8), cells = roomAt(L, 0, 0).cells;
    const a = scatterDecor(map, L.id, cells, "flowers", "x");
    expect(scatterDecor(map, L.id, cells.slice().reverse().concat(cells[3], { x: -1, y: 2 }, { x: 99, y: 99 }), "flowers", "x")).toEqual(a);
    expect(scatterDecor(map, L.id, [], "flowers", "x")).toEqual([]);
    expect(scatterDecor(map, L.id, [{ x: 2, y: 2 }], "flowers", "x", "sparse")).toHaveLength(1);
    expect(() => scatterDecor(map, L.id, cells, "nope", 1)).toThrow(/kind/);
  });
});

describe("over generated maps", () => {
  const made = new Map<string, GridMap>();
  const generated = (settingId: string, seed: number) => {
    const key = settingId + seed;
    if (!made.has(key)) made.set(key, Generators.newMap(settingId, seed, { width: 30, height: 30 }));
    return made.get(key)!;
  };
  const arb = fc.record({
    setting: fc.constantFrom(...SETTINGS.map((s) => s.settingId).filter((id) => Generators.hasGenerator(id))), seed: fc.integer({ min: 1, max: 6 }),
    level: fc.nat(3), at: fc.nat(100000), theme: fc.constantFrom(...DRESS_THEMES.map((t) => t.id)), density: fc.constantFrom(...DENSITIES),
    again: fc.integer({ min: 0, max: 1000 }), kind: fc.constantFrom(...SCATTER_KINDS.map((k) => k.id)),
  });
  it("nothing overlaps, all on floor, no way is lost, the same twice", async () => {
    let pieces = 0;
    await fc.assert(fc.property(arb, (v) => {
      const map = generated(v.setting, v.seed), L = map.levels[v.level % map.levels.length], floor: [number, number][] = [];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (getCell(L, x, y)) floor.push([x, y]);
      const [x, y] = floor[v.at % floor.length];
      const got = dressRoom(map, L.id, x, y, v.theme, v.again, { density: v.density });
      expectSound(map, L, got.objects);
      expect(dressRoom(map, L.id, x, y, v.theme, v.again, { density: v.density })).toEqual(got);
      const inRoom = new Set(roomAt(L, x, y).cells.map((c) => c.x + "," + c.y));
      for (const o of got.objects) for (const [a, b] of squares(o)) expect(inRoom.has(a + "," + b)).toBe(true);
      const decor = scatterDecor(map, L.id, roomAt(L, x, y).cells, v.kind, v.again, v.density);
      expectSound(map, L, decor);
      pieces += got.objects.length;
    }), { seed: 40, numRuns: 250 });
    expect(pieces, "the runs placed something").toBeGreaterThan(3000);
  }, 120000);
});

/** A hall with walls on three sides and nothing drawn on the north, where the floor ends: rock there, or a drop on a level with open edges (#63). */
function ledge(w: number, h: number, openEdges: boolean): { map: GridMap; L: Level } {
  const { map, L } = hall(w, h + 1);
  for (let x = 0; x < w; x++) { L.cells[0][x] = null; setEdge(L, x, 0, "n", null); }
  setEdge(L, 0, 0, "w", null); setEdge(L, w, 0, "w", null);
  if (openEdges) L.lighting.openEdges = true;
  return { map, L };
}
describe("beside a drop", () => {
  const TALL = ["bookshelf", "wardrobe", "cupboard", "fireplace", "burial_niches", "ossuary_wall"];
  /** The tall pieces that stand on the north row with their back to the north, over every theme, density and a few seeds. */
  const backs = (openEdges: boolean) => {
    const { map, L } = ledge(9, 6, openEdges);
    return ["a", "b", "c", "d", "e", "f"].flatMap((seed) => DRESS_THEMES.flatMap((t) => DENSITIES.flatMap((density) =>
      dressRoom(map, L.id, 4, 3, t.id, seed, { density }).objects.filter((o) => o.y === 1 && o.rotation === 0 && TALL.includes(o.typeId)).map((o) => t.id + " " + o.typeId))));
  };
  it("stands no shelf, wardrobe or fireplace with its back to the drop, and does when the edges are walls", () => {
    expect(new Set(backs(false).map((s) => s.split(" ")[1])).size).toBeGreaterThan(2); // without the switch the north side is a wall like any other
    expect(backs(true)).toEqual([]);
  });
  it("changes nothing where every side has a drawn wall", () => {
    const { map, L } = hall(9, 6), open = clone(map); open.levels[0].lighting.openEdges = true;
    for (const t of DRESS_THEMES) expect(dressRoom(open, L.id, 4, 3, t.id, "a")).toEqual(dressRoom(map, L.id, 4, 3, t.id, "a"));
  });
  it("hangs no cobweb on a drop when a room is dressed, and does when the edges are walls", () => {
    /** The cobwebs on the north row, over every theme, density and a few seeds. */
    const webs = (openEdges: boolean) => {
      const { map, L } = ledge(9, 6, openEdges);
      return ["a", "b", "c", "d", "e", "f"].flatMap((seed) => DRESS_THEMES.flatMap((t) => DENSITIES.flatMap((density) =>
        dressRoom(map, L.id, 4, 3, t.id, seed, { density }).objects.filter((o) => o.typeId === "cobweb" && o.y === 1).map((o) => t.id + " " + o.x))));
    };
    expect(webs(false).length).toBeGreaterThan(0);
    expect(webs(true)).toEqual([]);
  });
  it("hangs no cobweb on a drop, from a brush", () => {
    const north = Array.from({ length: 7 }, (_, i) => ({ x: i + 1, y: 1 })); // the north row without its two corners, which have a side wall
    const walls = ledge(9, 6, false), drop = ledge(9, 6, true);
    expect(scatterDecor(walls.map, walls.L.id, north, "cobwebs", "s", "crowded").length).toBeGreaterThan(0);
    expect(scatterDecor(drop.map, drop.L.id, north, "cobwebs", "s", "crowded")).toEqual([]);
  });
});
