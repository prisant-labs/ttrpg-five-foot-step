// Loose rubble and fallen leaves (#40): the two small things for the ground, their place in Scatter and in the Abandoned theme.
import { describe, expect, it } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LAYER, TALL } from "../src/birdseye/data";
import { GEO } from "../src/birdseye/geometry";
import { CATALOG_BY_ID, DRESS_THEMES, Library, SCATTER_KINDS, SETTINGS, catalogFor, dressRoom, effSize, makeCell, makeMap, scatterDecor, setEdge } from "../src/core";
import type { MapObject } from "../src/core";

const ids = ["rubble_scatter", "leaf_scatter"];
/** A room of stone with walls all round and one door in the south wall. */
function room(w: number, h: number) {
  const map = makeMap({ width: w, height: h }), L = map.levels[0];
  L.id = "lvl_room"; // the level is part of the seed
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L.cells[y][x] = makeCell("stone");
  for (let x = 0; x < w; x++) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, h, "n", { type: x === w >> 1 ? "door" : "wall" }); }
  for (let y = 0; y < h; y++) { setEdge(L, 0, y, "w", { type: "wall" }); setEdge(L, w, y, "w", { type: "wall" }); }
  return { map, L, cells: Array.from({ length: w * h }, (_, i) => ({ x: i % w, y: Math.floor(i / w) })) };
}
/** Does the object lie on this square? */
const covers = (o: MapObject, x: number, y: number) => { const [w, h] = effSize(o); return x >= o.x && x < o.x + w && y >= o.y && y < o.y + h; };

describe("Loose rubble and Fallen leaves (#40)", () => {
  it("are one square of decor that the party walks over and sees past; the rubble stands a little, the leaves lie flat", () => {
    for (const id of ids) expect(CATALOG_BY_ID[id]).toMatchObject({ category: "decor", footprint: [1, 1], blocksMovement: false, blocksSight: false, settings: ["*"] });
    expect(CATALOG_BY_ID.rubble_scatter).toMatchObject({ name: "Loose rubble", sprite3d: { kind: "billboard", height: 0.15, w: 0.9 } });
    expect(CATALOG_BY_ID.leaf_scatter).toMatchObject({ name: "Fallen leaves", sprite3d: { kind: "floor", height: 0 } });
    expect(CATALOG_BY_ID.rubble_scatter.hint).toMatch(/Rocks stop the party.*Rubble floor/); // how a DM tells the three apart
    expect(CATALOG_BY_ID.leaf_scatter.hint).toMatch(/Leaf litter floor/);
  });
  it("are offered in every setting, and are in no setting's picks, no generator and no prebuilt", () => {
    const generators = sectionSource("Generators");
    for (const id of ids) {
      for (const s of SETTINGS) { expect(catalogFor(s.settingId).some((e) => e.typeId === id), s.name).toBe(true); expect(s.objectPalette, s.name).not.toContain(id); expect(JSON.stringify(s.generator ?? null), s.name).not.toContain(id); }
      expect(generators).not.toContain(id);
      for (const p of Library.PREFABS) expect(p.ops, p.id).not.toContain(id);
    }
  });
  it("agree with Bird's-eye: they block nothing, the stones reach the floor, and the leaves have a height of their own under the top of a creature's base", () => {
    for (const id of ids) { expect(BLOCKS.has(id), id).toBe(false); expect(TALL[id] ?? 0, id).toBe(CATALOG_BY_ID[id].sprite3d.height); }
    for (const g of [GEO.rubble, GEO.rubbleLight]) { g.computeBoundingBox(); expect(g.boundingBox.min.y).toBeLessThanOrEqual(0); expect(g.boundingBox.max.y).toBeLessThan(0.3); }
    for (const [name, y] of Object.entries(LAYER)) if (name !== "leaves") expect(Math.abs(y - LAYER.leaves), name).toBeGreaterThanOrEqual(0.0019);
    for (const g of [GEO.leavesRed, GEO.leavesGold]) { g.computeBoundingBox(); expect(LAYER.leaves + g.boundingBox.max.y).toBeLessThan(0.088); }
  });
  it("are two kinds of Scatter, next to Bones, and come in all four turns", () => {
    expect(SCATTER_KINDS.slice(0, 3).map((k) => [k.id, k.name, k.ids])).toEqual([["bones", "Bones", ["bones"]], ["rubble", "Rubble", [ids[0]]], ["leaves", "Leaves", [ids[1]]]]);
    const { map, L, cells } = room(12, 12);
    for (const kind of ["rubble", "leaves"]) expect(new Set(scatterDecor(map, L.id, cells, kind, 1).map((o) => o.rotation)).size, kind).toBe(4);
  });
  it("in a doorway, leaves may lie and rubble does not", () => {
    const { map, L } = room(1, 1);
    expect(scatterDecor(map, L.id, [{ x: 0, y: 0 }], "leaves", 1).map((o) => o.typeId)).toEqual(["leaf_scatter"]);
    expect(scatterDecor(map, L.id, [{ x: 0, y: 0 }], "rubble", 1)).toEqual([]);
  });
  it("belong to the Abandoned theme alone, as its last rule, so that the pieces of the other rules stay where they were", () => {
    for (const t of DRESS_THEMES) for (const rules of [t.rules, ...(t.others ?? [])]) rules.forEach((r, i) => {
      if (r.ids.some((id) => ids.includes(id))) expect([t.id, i, r.ids.every((id) => ids.includes(id))]).toEqual(["abandoned", rules.length - 1, true]);
    });
    const { map, L } = room(9, 7), got = dressRoom(map, L.id, 0, 0, "abandoned", 3).objects, first = got.findIndex((o) => ids.includes(o.typeId));
    expect(got.length - first).toBe(5); // 63 squares, about one for each 14
    expect(got.slice(first).every((o) => ids.includes(o.typeId))).toBe(true);
  });
  it("an Abandoned room lacks them only when no square but the doorway is free, on the first click and on one dressed before they existed; from 6 by 6 squares on it always gets some", () => {
    const some = (list: MapObject[]) => list.some((o) => ids.includes(o.typeId)); let small = 0;
    for (const [w, h] of [[3, 3], [5, 4], [6, 6], [9, 7]]) for (const density of ["sparse", "normal", "crowded"] as const) for (let seed = 0; seed < 25; seed++) {
      const { map, L, cells } = room(w, h), free = () => cells.filter((c) => !(c.x === w >> 1 && c.y === h - 1) && !L.objects.some((o) => covers(o, c.x, c.y))).length, what = [w, h, density, seed].join();
      const got = dressRoom(map, L.id, 0, 0, "abandoned", seed, { density }).objects;
      for (const older of [false, true]) { // the older rules draw first, so without the last rule the room is what an earlier version made of it
        L.objects = older ? got.filter((o) => !ids.includes(o.typeId)) : got;
        if (older) L.objects = L.objects.concat(dressRoom(map, L.id, 0, 0, "abandoned", seed + 1000, { density }).objects);
        if (some(L.objects)) continue;
        small++;
        expect(free(), what).toBe(0); expect(w, what).toBeLessThan(6);
      }
    }
    expect(small, "the changelog says that a very small room may have no space").toBeGreaterThan(0);
  });
  it("in an Abandoned room they may lie in front of the door, where nothing that stops the party goes, and in the doorway only what lies flat (docs/FEATURES.md)", () => {
    const front = new Set<string>(), doorway = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const { map, L } = room(9, 7), got = dressRoom(map, L.id, 0, 0, "abandoned", seed).objects;
      for (const o of got) { if (covers(o, 4, 5)) front.add(o.typeId); if (covers(o, 4, 6)) doorway.add(o.typeId); }
    }
    expect([...front]).toEqual(expect.arrayContaining(["bones", "mushrooms", ...ids]));
    for (const id of front) expect(CATALOG_BY_ID[id].blocksMovement, id).toBe(false);
    expect([...doorway]).toEqual(expect.arrayContaining(["tracks", "leaf_scatter"]));
    for (const id of doorway) expect(CATALOG_BY_ID[id].sprite3d.kind, id).toBe("floor");
  });
});
