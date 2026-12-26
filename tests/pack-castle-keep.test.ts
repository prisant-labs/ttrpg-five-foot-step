import { describe, expect, it } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LIGHTS } from "../src/birdseye/data";
import { CATALOG_BY_ID, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// typeId, category, footprint, sprite kind, height in walls
const pieces = [
  ["battlement", "structure", 1, 1, "billboard", 0.6],
  ["battlement_corner", "structure", 1, 1, "billboard", 0.6],
  ["banquet_table", "furniture", 4, 1, "billboard", 0.55],
  ["gate_winch", "structure", 2, 1, "billboard", 0.6],
  ["murder_hole", "structure", 1, 1, "floor", 0],
  ["arrow_barrel", "furniture", 1, 1, "billboard", 0.65],
  ["catapult", "structure", 2, 2, "billboard", 0.8],
  ["signal_fire", "light", 1, 1, "billboard", 0.95],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const rooms = ["keep_great_hall", "keep_gatehouse", "keep_tower_top"];

describe("Castle keep pack (#46)", () => {
  it.each(pieces)("registers %s with its footprint and height", (id, category, w, h, kind, height) => {
    expect(CATALOG_BY_ID[id]).toMatchObject({ category, footprint: [w, h], settings: ["castle"], sprite3d: { kind, height }, blocksSight: false });
  });

  it("stops the walker at every standing piece, and agrees with Bird's-eye on what blocks and what gives light", () => {
    expect(ids.filter((id) => !CATALOG_BY_ID[id].blocksMovement)).toEqual(["murder_hole"]);
    for (const id of ids) {
      expect(BLOCKS.has(id), id).toBe(CATALOG_BY_ID[id].blocksMovement);
      expect(!!LIGHTS[id], id).toBe(!!CATALOG_BY_ID[id].light);
    }
  });

  it("offers the pieces in the castle and its kin, and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      const near = s.settingId === "castle" || (s.kin || []).includes("castle");
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(near ? ids : []);
    }
  });

  it("stays out of the generators and of every other recipe", () => {
    const generators = sectionSource("Generators");
    for (const id of [...ids, ...rooms]) expect(generators).not.toContain(id);
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "keep"]) for (const level of Generators.newMap("castle", seed, { levels: 3, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  it("uses every piece in at least one of the three rooms", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(rooms.map((id) => Library.BY_ID[id].name)).toEqual(["Keep great hall", "Keep gatehouse", "Keep tower top"]);
    expect(Library.validate()).toEqual([]);
  });

  it.each([0, 1, 2, 3])("turns each parapet of the tower top toward the drop (%i quarter turns)", (turns) => {
    const pf = Library.get("keep_tower_top", turns)!;
    const floor = (x: number, y: number) => x >= 0 && y >= 0 && x < pf.w && y < pf.h && !!pf.cells[y][x];
    const sides: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west: rotation 0, 90, 180, 270
    const parapets = pf.objects.filter((o) => o.typeId.startsWith("battlement"));
    expect(parapets).toHaveLength(28); // the whole outer ring of an 8 by 8 top
    for (const o of parapets) {
      const first = o.rotation / 90;
      // A straight piece guards one side. A corner guards that side and the one before it (north and west at rotation 0).
      for (const d of o.typeId === "battlement_corner" ? [first, (first + 3) % 4] : [first]) {
        const [dx, dy] = sides[d];
        expect(floor(o.x + dx, o.y + dy), o.typeId + " at " + o.x + "," + o.y).toBe(false);
      }
    }
  });

  // A throne and a fireplace have a back at the north side at rotation 0, on the map and in Bird's-eye, and look south. (Walk turns every piece to the viewer.)
  it.each([0, 1, 2, 3])("stands every throne and fireplace of the prebuilts with its back to the wall, facing the room (%i quarter turns)", (turns) => {
    const front: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // south, west, north, east: rotation 0, 90, 180, 270
    let seen = 0;
    for (const { id } of Library.PREFABS) {
      const pf = Library.get(id, turns)!, wall = (x: number, y: number, dx: number, dy: number) => pf.edges.some((e) => e.type === "wall" && e.side === (dx ? "w" : "n") && e.x === x + (dx > 0 ? 1 : 0) && e.y === y + (dy > 0 ? 1 : 0));
      for (const o of pf.objects.filter((q) => q.typeId === "throne" || q.typeId === "fireplace")) {
        const [dx, dy] = front[o.rotation / 90], at = id + ": " + o.typeId + " at " + o.x + "," + o.y; seen++;
        expect(wall(o.x, o.y, -dx, -dy), at + " has a wall behind it").toBe(true);
        expect(wall(o.x, o.y, dx, dy), at + " has the room before it").toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  // The squares of a stamped room that a walker reaches from its first door, by the rules of Walk (buildNav and canStand).
  const walk = (id: string, turns: number) => {
    const pf = Library.get(id, turns)!, L = Model.makeMap({ settingId: "castle", width: pf.w + 2, height: pf.h + 2 }).levels[0], key = (x: number, y: number) => x + "," + y;
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + 1][x + 1] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + 1, e.y + 1, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
    const nav = buildNav(L);
    const free: string[] = [];
    for (let y = 0; y < nav.h; y++) for (let x = 0; x < nav.w; x++) if (nav.floor[y * nav.w + x] && !nav.solid[y * nav.w + x]) free.push(key(x, y));
    const door = L.edges.find((e) => e.type === "door")!;
    const beside: [number, number][] = [[door.x, door.y], door.side === "w" ? [door.x - 1, door.y] : [door.x, door.y - 1]];
    const inside = beside.find(([x, y]) => free.includes(key(x, y)))!;
    const seen = new Set([key(...inside)]), todo = [inside];
    for (const [x, y] of todo) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (seen.has(key(x + dx, y + dy)) || ![0.25, 0.5, 0.75, 1].every((s) => canStand(nav, x + 0.5 + dx * s, y + 0.5 + dy * s))) continue;
      seen.add(key(x + dx, y + dy)); todo.push([x + dx, y + dy]);
    }
    return { reached: [...seen].sort(), free: free.sort() };
  };

  it.each(rooms.flatMap((id) => [0, 1, 2, 3].map((turns) => [id, turns] as const)))("leaves a way to every free square of %s (%i quarter turns)", (id, turns) => {
    const { reached, free } = walk(id, turns);
    expect(reached).toEqual(free);
  });
});
