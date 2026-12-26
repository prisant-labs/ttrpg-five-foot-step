// Fences, railings and hedges (#55): window edges with a variant of their own (src/core/fences.ts).
import { describe, expect, it } from "vitest";
import {
  addPersonal, DOOR_VARIANTS, DRESS_THEMES, FENCES, Generators, Library, SETTINGS, WINDOW_VARIANTS, buildNav, canStand, castRay, createHistory, cutArea, dressRoom, edgeBlocksMove, edgeBlocksSight, emptyLibrary, fenceBoxes, getEdge, isFence, joinLibraries, readLibraryFile,
  loneSecrets, makeCell, makeEdge, makeMap, makePersonal, migrate, moveArea, playerView, readLibrary, roomAt, scatterDecor, serialize, setEdge, turnPiece, writeLibrary, type Edge, type GridMap, type Level,
} from "../src/core";
import { FENCE_EDGE, HEDGE_EDGE, LOW_HALF, LOW_TOP, WALL_H as WALL_3D } from "../src/birdseye/data";
import { seesThrough } from "../src/birdseye/light";
import { BLOCKS, E_FENCE, EYE, IS_DOOR, OPAQUE, WALL_H } from "../src/editor/fp-shared";

const KINDS = Object.keys(FENCES);
const fence = (x: number, y: number, side: "n" | "w", kind = "fence") => makeEdge(x, y, side, "window", null, kind);
const open = (w = 10, h = 10): { map: GridMap; L: Level } => {
  const map = makeMap({ width: w, height: h }) as GridMap, L = map.levels[0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L.cells[y][x] = makeCell("grass");
  return { map, L };
};
/** A yard of w by h squares, from (2,2), with a fence all round. */
const yard = (kind = "fence", w = 4, h = 3) => {
  const m = open();
  for (let x = 2; x < 2 + w; x++) for (const y of [2, 2 + h]) setEdge(m.L, x, y, "n", fence(x, y, "n", kind));
  for (let y = 2; y < 2 + h; y++) for (const x of [2, 2 + w]) setEdge(m.L, x, y, "w", fence(x, y, "w", kind));
  return m;
};

describe("a fence as a kind of window edge", () => {
  it("has ids that no door and no window type uses", () => {
    expect(KINDS).toEqual(["fence", "railing", "hedge"]);
    for (const k of KINDS) expect([...DOOR_VARIANTS, ...WINDOW_VARIANTS]).not.toContain(k);
  });
  it("is told from a window, a door and a wall", () => {
    for (const k of KINDS) expect(isFence(fence(0, 0, "n", k))).toBe(true);
    for (const e of [makeEdge(0, 0, "n", "window"), makeEdge(0, 0, "n", "window", null, "slit"), makeEdge(0, 0, "n", "window", null, "rose"), makeEdge(0, 0, "n", "window", null, "toString"), makeEdge(0, 0, "n", "wall"), makeEdge(0, 0, "n", "door", "closed"), null, undefined]) expect(isFence(e)).toBe(false);
    expect(makeEdge(0, 0, "n", "door", "closed", "hedge").variant).toBe("wood"); // a fence turned into a door
    expect(makeEdge(0, 0, "n", "wall", null, "hedge").variant).toBeNull();
  });
  it("stops walkers and lets sight and light pass, in the core, in Walk and in Bird's-eye", () => {
    for (const k of KINDS) { const e = fence(0, 0, "n", k); expect(edgeBlocksMove(e)).toBe(true); expect(edgeBlocksSight(e)).toBe(false); expect(seesThrough(e)).toBe(true); }
    const { L } = yard();
    expect(castRay(L, 3.5, 3.5, 1, 0, 20)).toBeGreaterThan(6); // over the fence, to the end of the grass
    const nav = buildNav(L);
    expect(canStand(nav, 5.7, 3.5)).toBe(true); expect(canStand(nav, 5.95, 3.5)).toBe(false);
    expect([BLOCKS[E_FENCE], OPAQUE[E_FENCE], IS_DOOR[E_FENCE]]).toEqual([1, 0, 0]);
  });
  it("saves in schema version 2 and loads byte for byte", () => {
    for (const k of KINDS) {
      const { map } = yard(k), text = JSON.stringify(serialize(map)), back = migrate(JSON.parse(text)) as GridMap;
      expect(JSON.parse(text).schemaVersion).toBe(2);
      expect(JSON.stringify(serialize(back))).toBe(text);
      expect(back.levels[0].edges.filter(isFence)).toHaveLength(14);
    }
  });
  it("undoes and redoes a change of kind", () => {
    const { map, L } = yard(), h = createHistory(), a = { ...getEdge(L, 3, 2, "n")! };
    h.exec(map, { t: "edge", L: L.id, x: 3, y: 2, side: "n", a, b: fence(3, 2, "n", "hedge") });
    expect(getEdge(L, 3, 2, "n")?.variant).toBe("hedge");
    h.undo(map); expect(getEdge(L, 3, 2, "n")).toEqual(a);
  });
  it("is placed by no setting and no prebuilt", () => {
    for (const s of SETTINGS) for (const L of Generators.newMap(s.settingId, "gridwalk", { levels: Generators.defaultLevels(s.settingId) }).levels) expect(L.edges.some(isFence), s.settingId).toBe(false);
    for (const p of Library.PREFABS) expect(Library.get(p.id)!.edges.some((e) => isFence(e as Edge)), p.id).toBe(false);
  });
});

describe("a fence in the tools", () => {
  it("moves and turns with an area, and is kept in the DM's own prebuilts", () => {
    const { map, L } = yard("railing"), piece = cutArea(L, { x0: 2, y0: 2, x1: 5, y1: 4 })!.piece;
    expect(piece.edges.filter(isFence)).toHaveLength(14);
    const turned = turnPiece(piece);
    expect([turned.w, turned.h, turned.edges.filter((e) => e.variant === "railing").length]).toEqual([3, 4, 14]);
    const made = makePersonal(piece, "Balcony"); if (!made.ok) throw new Error(made.reason);
    const added = addPersonal(emptyLibrary(), made.prebuilt); if (!added.ok) throw new Error(added.reason);
    const back = readLibrary(writeLibrary(added.library)); if (!back.ok) throw new Error(back.reason);
    expect(back.library.prebuilts[0].edges).toEqual(made.prebuilt.edges);
    const h = createHistory(); for (const op of moveArea(map, L, { x0: 2, y0: 2, x1: 5, y1: 4 }, { x: 5, y: 6 }).ops) h.exec(map, op);
    expect(getEdge(L, 5, 6, "n")).toMatchObject({ type: "window", variant: "railing" });
  });
  it("goes with a prebuilt to a file and to another game master's shelf, in every kind (#44)", () => {
    let mine = emptyLibrary();
    for (const k of KINDS) {
      const made = makePersonal(cutArea(yard(k).L, { x0: 2, y0: 2, x1: 5, y1: 4 })!.piece, FENCES[k]); if (!made.ok) throw new Error(made.reason);
      const added = addPersonal(mine, made.prebuilt); if (!added.ok) throw new Error(added.reason); mine = added.library;
    }
    const file = readLibraryFile(writeLibrary(mine)); if (!file.ok) throw new Error(file.reason);
    const theirs = joinLibraries(emptyLibrary(), file.library); if (!theirs.ok) throw new Error(theirs.reason);
    expect(theirs.library.prebuilts.map((p) => p.edges)).toEqual(mine.prebuilts.map((p) => p.edges));
    expect(theirs.library.prebuilts.map((p) => p.edges.filter((e) => isFence(e as Edge)).length)).toEqual([14, 14, 14]);
  });
  it("shows on a Player copy, and a secret door between two fences is one more piece of it there, so it is no lone wall any more", () => {
    const { L } = open();
    for (const x of [3, 5]) setEdge(L, x, 5, "n", fence(x, 5, "n"));
    setEdge(L, 2, 5, "n", { type: "wall" }); setEdge(L, 6, 5, "n", { type: "wall" }); setEdge(L, 4, 5, "n", { type: "secret" });
    expect(getEdge(playerView(L), 3, 5, "n")).toMatchObject({ type: "window", variant: "fence" });
    expect(getEdge(playerView(L), 4, 5, "n")).toMatchObject({ type: "window", variant: "fence" }); expect(loneSecrets(L)).toBe(0); // it was a wall, and counted as 1, before the copy drew it as fence
    for (const x of [3, 5]) setEdge(L, x, 5, "n", { type: "window" }); // a window is part of the wall
    expect(getEdge(playerView(L), 4, 5, "n")?.type).toBe("wall"); expect(loneSecrets(L)).toBe(0);
  });
  it("ends the room that Dress a room fills, and holds no cobweb", () => {
    const { map, L } = yard(), room = roomAt(L, 3, 3);
    expect(room.cutOff).toBe(false); expect(room.cells).toHaveLength(12);
    const inside = (o: { x: number; y: number }) => o.x >= 2 && o.x <= 5 && o.y >= 2 && o.y <= 4;
    // Every theme: Crypt and Abandoned are the ones that hang cobwebs. The yard is so small that every wall piece stands at a side of it.
    const wantsWall = ["cobweb", "bookshelf", "cupboard", "wardrobe", "fireplace", "bunk_bed", "statue", "burial_niches", "ossuary_wall"], placed = (at: Level) => {
      const ids = new Set<string>();
      for (const { id } of DRESS_THEMES) for (let seed = 0; seed < 20; seed++) for (const o of dressRoom(map, at.id, 3, 3, id, seed).objects) { expect(inside(o)).toBe(true); ids.add(o.typeId); }
      return ids;
    };
    const atFence = placed(L);
    expect(wantsWall.filter((id) => atFence.has(id))).toEqual([]);
    for (const id of ["barrel", "weapon_rack"]) expect(atFence).toContain(id); // docs/FEATURES.md says that these, and the armor stand below, may stand at a fence
    const big = yard("fence", 6, 5);
    expect(dressRoom(big.map, big.L.id, 3, 3, "barracks", 1).objects.some((o) => o.typeId === "armor_stand" && [2, 7].includes(o.x) && [2, 6].includes(o.y))).toBe(true);
    const sides = L.edges.map((e) => ({ ...e }));
    for (const e of sides) setEdge(L, e.x, e.y, e.side, { type: "wall" });
    expect(wantsWall.filter((id) => !placed(L).has(id)), "the same yard with walls holds them all").toEqual([]);
    for (const e of sides) setEdge(L, e.x, e.y, e.side, e);
    expect(scatterDecor(map, L.id, room.cells, "cobwebs", 1)).toHaveLength(0);
    setEdge(L, 2, 2, "n", { type: "wall" }); setEdge(L, 2, 2, "w", { type: "wall" }); // a corner of walls holds one
    expect(scatterDecor(map, L.id, room.cells, "cobwebs", 1)).not.toHaveLength(0);
  });
});

describe("the pieces that the 3D views draw", () => {
  const area = (b: { x0: number; y0: number; x1: number; y1: number }) => (b.x1 - b.x0) * (b.y1 - b.y0);
  it("stay under the eye of a walker, and none is empty", () => {
    for (const k of KINDS) for (const b of fenceBoxes(yard(k).L.edges)) { expect(b.z1 * WALL_H).toBeLessThan(EYE - 0.15); expect(b.z1).toBeGreaterThan(b.z0); expect(area(b)).toBeGreaterThan(0); expect(b.z0).toBeGreaterThanOrEqual(0); }
  });
  it("are as high and as thick as Bird's-eye reckons for its pins and its standing creatures", () => {
    for (const k of KINDS) {
      const at = k === "hedge" ? HEDGE_EDGE : FENCE_EDGE, boxes = fenceBoxes([fence(4, 4, "n", k)]);
      expect(Math.abs(Math.max(...boxes.map((b) => b.z1)) * WALL_3D - LOW_TOP[at])).toBeLessThan(0.06);
      expect(Math.abs(Math.max(...boxes.map((b) => b.y1 - 4)) - LOW_HALF[at])).toBeLessThan(0.03);
    }
  });
  it("share one post at each corner of the squares, and have none at a wall", () => {
    const posts = (L: Level) => fenceBoxes(L.edges).filter((b) => b.up).length, { L } = yard();
    expect(posts(L)).toBe(14); // a closed ring of 14 sides
    setEdge(L, 2, 2, "n", { type: "wall" });
    expect(posts(L)).toBe(12);
  });
  it("draw nothing for walls, doors and windows", () => expect(fenceBoxes([makeEdge(0, 0, "n", "wall"), makeEdge(1, 0, "n", "window"), makeEdge(2, 0, "n", "door", "closed")])).toEqual([]));
  it("fill every way that hedges can meet without a gap and without standing twice in one place", () => {
    const four = [fence(4, 5, "n", "hedge"), fence(5, 5, "n", "hedge"), fence(5, 4, "w", "hedge"), fence(5, 5, "w", "hedge")];
    for (let mask = 1; mask < 16; mask++) {
      const boxes = fenceBoxes(four.filter((_, i) => mask & (1 << i)));
      const over = (x: number, y: number) => boxes.filter((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1).length;
      const rows = !!(mask & 3), cols = !!(mask & 12), all: number[] = [];
      for (let y = 4.86; y < 5.15; y += 0.03) for (let x = 4.86; x < 5.15; x += 0.03) all.push(over(x, y));
      expect(Math.max(...all), "hedges " + mask).toBe(1);
      if (rows && cols) expect(Math.min(...all), "hedges " + mask).toBe(1); // the corner is full
    }
  });
});
