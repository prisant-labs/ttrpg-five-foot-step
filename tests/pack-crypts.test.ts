import { describe, expect, it } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LIGHTS } from "../src/birdseye/data";
import { CATALOG_BY_ID, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";
import type { Level, MapObject } from "../src/core";

// typeId, category, footprint, height in walls
const pieces = [
  ["burial_niches", "structure", 2, 1, 0.95],
  ["ossuary_wall", "structure", 2, 1, 0.85],
  ["open_sarcophagus", "furniture", 1, 2, 0.5],
  ["bier", "furniture", 1, 2, 0.45],
  ["censer", "furniture", 1, 1, 0.75],
  ["sealed_slab", "structure", 1, 1, 0.95],
  ["grave_goods", "decor", 1, 1, 0.35],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const rooms = ["robbed_crypt", "crypt_chapel", "sealed_crypt"];
// Too big to step over
const BULKY = new Set(["burial_niches", "ossuary_wall", "open_sarcophagus", "bier", "sealed_slab"]);

describe("Crypt pack (#46)", () => {
  it.each(pieces)("registers %s with its footprint and height", (id, category, w, h, height) => {
    expect(CATALOG_BY_ID[id]).toMatchObject({ category, footprint: [w, h], settings: ["crypt"], sprite3d: { kind: "billboard", height } });
  });

  it("stops the walker at the five big pieces, and agrees with Bird's-eye on what blocks and what gives light", () => {
    expect(ids.filter((id) => CATALOG_BY_ID[id].blocksMovement)).toEqual(ids.filter((id) => BULKY.has(id)));
    for (const id of ids) {
      expect(BLOCKS.has(id), id).toBe(CATALOG_BY_ID[id].blocksMovement);
      expect(!!LIGHTS[id], id).toBe(!!CATALOG_BY_ID[id].light);
    }
  });

  it("offers the pieces in the crypt and its kin, and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      const near = s.settingId === "crypt" || (s.kin || []).includes("crypt");
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(near ? ids : []);
    }
  });

  it("stays out of the generators and of every other recipe", () => {
    const generators = sectionSource("Generators");
    for (const id of [...ids, ...rooms]) expect(generators).not.toContain(id);
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "ossuary"]) for (const level of Generators.newMap("crypt", seed, { levels: 3, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  it("uses every piece in at least one of the three rooms", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(Library.validate()).toEqual([]);
  });

  // The squares of a stamped room that a walker reaches from its door, by the rules of Walk (buildNav and canStand).
  const walk = (id: string, turns: number, change: (L: Level, slab?: MapObject) => void = () => {}) => {
    const pf = Library.get(id, turns)!, L = Model.makeMap({ settingId: "crypt", width: pf.w + 2, height: pf.h + 2 }).levels[0], key = (x: number, y: number) => x + "," + y;
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + 1][x + 1] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + 1, e.y + 1, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
    change(L, L.objects.find((o) => o.typeId === "sealed_slab"));
    const nav = buildNav(L);
    const free: string[] = [];
    for (let y = 0; y < nav.h; y++) for (let x = 0; x < nav.w; x++) if (nav.floor[y * nav.w + x] && !nav.solid[y * nav.w + x]) free.push(key(x, y));
    const door = L.edges.find((e) => e.type === "door")!, inside: [number, number] = L.cells[door.y][door.x] ? [door.x, door.y] : door.side === "w" ? [door.x - 1, door.y] : [door.x, door.y - 1];
    const seen = new Set([key(...inside)]), todo = [inside];
    for (const [x, y] of todo) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (seen.has(key(x + dx, y + dy)) || ![0.25, 0.5, 0.75, 1].every((s) => canStand(nav, x + 0.5 + dx * s, y + 0.5 + dy * s))) continue;
      seen.add(key(x + dx, y + dy)); todo.push([x + dx, y + dy]);
    }
    return { reached: [...seen].sort(), free: free.sort() };
  };

  it.each(["robbed_crypt", "crypt_chapel"])("leaves a way to every free square of %s, round the bulky pieces", (id) => {
    const { reached, free } = walk(id, 0);
    expect(reached).toEqual(free);
  });

  it.each([0, 1, 2, 3])("keeps the walker out of the sealed inner room until the slab is deleted and the wall behind it erased (%i quarter turns)", (turns) => {
    const shut = walk("sealed_crypt", turns), noSlab = walk("sealed_crypt", turns, (L, slab) => { L.objects.splice(L.objects.indexOf(slab!), 1); });
    expect(shut.free).toHaveLength(29); // 17 in the outer room, 12 in the inner room
    expect(shut.reached).toHaveLength(17); // the outer room, less the skulls, the niches and the slab
    expect(noSlab.reached).toHaveLength(18); // the wall shuts the room, not the slab
    const open = walk("sealed_crypt", turns, (L, slab) => {
      const [side, dx, dy] = ([["w", 1, 0], ["n", 0, 1], ["w", 0, 0], ["n", 0, 0]] as const)[turns];
      const x = slab!.x + dx, y = slab!.y + dy;
      expect(L.edges.find((e) => e.x === x && e.y === y && e.side === side)?.type).toBe("wall");
      L.objects.splice(L.objects.indexOf(slab!), 1);
      Model.setEdge(L, x, y, side, { type: "none" });
    });
    expect(open.reached).toEqual(open.free);
  });
});
