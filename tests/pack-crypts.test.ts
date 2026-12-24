import { describe, expect, it } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LIGHTS } from "../src/birdseye/data";
import { CATALOG, CATALOG_BY_ID, Generators, Library, SETTINGS, catalogFor, effSize } from "../src/core";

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
// Too big to step over. They do not block yet (see the comment on their rows in the catalog), so the rooms are tested as if they did.
const BULKY = new Set(["burial_niches", "ossuary_wall", "open_sarcophagus", "bier", "sealed_slab"]);

describe("Crypt pack (#46)", () => {
  it.each(pieces)("registers %s with its footprint and height", (id, category, w, h, height) => {
    expect(CATALOG_BY_ID[id]).toMatchObject({ category, footprint: [w, h], settings: ["crypt"], sprite3d: { kind: "billboard", height } });
  });

  it("agrees with Bird's-eye on what blocks and what gives light", () => {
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

  it.each(rooms)("lets the party reach every free square of %s from its door, except behind the sealed slab", (id) => {
    const pf = Library.get(id)!, at = (x: number, y: number) => x + "," + y;
    const solid = new Set<string>(), slab = pf.objects.find((o) => o.typeId === "sealed_slab");
    for (const o of pf.objects) {
      if (!BULKY.has(o.typeId) && !CATALOG.find((e) => e.typeId === o.typeId)!.blocksMovement) continue;
      const [w, h] = effSize(o);
      for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) solid.add(at(x, y));
    }
    const wall = (x: number, y: number, side: string) => pf.edges.some((e) => e.x === x && e.y === y && e.side === side && e.type === "wall");
    const reach = (from: [number, number]) => {
      const seen = new Set([at(...from)]), todo = [from];
      for (const [x, y] of todo) {
        for (const [nx, ny, shut] of [[x, y - 1, wall(x, y, "n")], [x, y + 1, wall(x, y + 1, "n")], [x - 1, y, wall(x, y, "w")], [x + 1, y, wall(x + 1, y, "w")]] as [number, number, boolean][]) {
          if (shut || !pf.cells[ny]?.[nx] || solid.has(at(nx, ny)) || seen.has(at(nx, ny))) continue;
          seen.add(at(nx, ny)); todo.push([nx, ny]);
        }
      }
      return seen;
    };
    const free = pf.cells.flatMap((row, y) => row.map((c, x) => (c && !solid.has(at(x, y)) ? at(x, y) : ""))).filter(Boolean);
    const door = pf.edges.find((e) => e.type === "door")!, start: [number, number] = door.side === "w" ? [door.x, door.y] : [door.x, door.y - 1];
    if (!slab) { expect([...reach(start)].sort()).toEqual(free.sort()); return; }
    expect([...reach(start)].every((k) => Number(k.split(",")[0]) < 6)).toBe(true); // the slab shuts the inner room
    solid.delete(at(slab.x, slab.y)); // break the seal
    expect([...reach(start)].filter((k) => k !== at(slab.x, slab.y)).sort()).toEqual(free.sort());
  });
});
