import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LAYER, LIGHTS, TALL } from "../src/birdseye/data";
import { GEO } from "../src/birdseye/geometry";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// typeId, category, footprint, sprite kind, height in walls, the radius of its light
const pieces = [
  ["orrery", "furniture", 2, 2, "billboard", 0.75, 0],
  ["star_map", "decor", 4, 4, "floor", 0, 0],
  ["crystal_ball", "furniture", 1, 1, "billboard", 0.6, 2],
  ["magic_mirror", "furniture", 1, 1, "billboard", 0.95, 0],
  ["scroll_rack", "furniture", 2, 1, "billboard", 0.95, 0],
  ["specimen_tank", "furniture", 1, 1, "billboard", 0.85, 2],
  ["book_stacks", "decor", 1, 1, "billboard", 0.35, 0],
  ["unfinished_golem", "furniture", 2, 2, "billboard", 0.55, 0],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const walkOver = ["star_map", "book_stacks"];
const rooms = ["tower_observatory", "tower_library", "tower_workshop"];
const turned = rooms.flatMap((id) => [0, 1, 2, 3].map((turns) => [id, turns] as const));

describe("Wizard's tower pack (#46)", () => {
  it.each(pieces)("registers %s with its footprint, height, light and tooltip", (id, category, w, h, kind, height, light) => {
    const e = CATALOG_BY_ID[id];
    expect(e).toMatchObject({ category, footprint: [w, h], settings: ["tower"], sprite3d: { kind, height }, blocksSight: id === "scroll_rack" });
    expect(e.light?.radius ?? 0).toBe(light);
    expect(e.hint).toMatch(/^[A-Z].*\.$/);
  });

  it("stops the walker at the six large pieces, and agrees with Bird's-eye on what blocks, what gives light and how tall it is", () => {
    expect(ids.filter((id) => !CATALOG_BY_ID[id].blocksMovement)).toEqual(walkOver);
    for (const id of ids) {
      const e = CATALOG_BY_ID[id];
      expect(BLOCKS.has(id), id).toBe(e.blocksMovement);
      expect(LIGHTS[id]?.[0], id).toBe(e.light?.radius);
      expect(TALL[id] ?? 0, id).toBe(e.sprite3d.height);
    }
  });

  it("offers the pieces in the Wizard's tower and its kin, and puts them in no setting's picks", () => {
    const near = SETTINGS.filter((s) => s.settingId === "tower" || (s.kin || []).includes("tower"));
    expect(near.map((s) => s.settingId)).toEqual(["tower", "lighthouse"]);
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(near.includes(s) ? ids : []);
    }
    expect(CATALOG_BY_ID.telescope.settings).toEqual(["lighthouse", "tower"]); // so the observatory's telescope does not make it a lighthouse room
  });

  it("stays out of the generators, the Dress themes and every other recipe", () => {
    const generators = sectionSource("Generators"), themes = JSON.stringify(DRESS_THEMES);
    for (const id of [...ids, ...rooms]) { expect(generators).not.toContain(id); expect(themes).not.toContain(id); }
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const setting of ["tower", "lighthouse"]) for (const seed of ["gridwalk", "spire"]) for (const level of Generators.newMap(setting, seed, { levels: 3, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  it("uses every piece in at least one of the three rooms", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(rooms.map((id) => [Library.BY_ID[id].name, Library.BY_ID[id].group])).toEqual([["Tower observatory", "Rooms"], ["Tower library", "Rooms"], ["Tower workshop", "Rooms"]]);
    expect(Library.validate()).toEqual([]);
  });

  it("holds no piece that belongs to one other setting alone, so the search shows the rooms for the tower only", () => {
    for (const id of rooms) {
      const homes = new Set(Library.get(id)!.objects.map((o) => CATALOG_BY_ID[o.typeId].settings).filter((s) => s.length === 1 && s[0] !== "*").map((s) => s[0]));
      expect([...homes], id).toEqual(["tower"]);
    }
  });

  it.each(turned)("closes the round floor of %s on every side (%i quarter turns)", (id, turns) => {
    const pf = Library.get(id, turns)!, open: string[] = [];
    expect(pf.cells.flat().filter(Boolean)).toHaveLength(52);
    pf.cells.forEach((row, y) => row.forEach((c, x) => {
      if (!c) return;
      for (const [side, nx, ny, ex, ey] of [["n", x, y - 1, x, y], ["n", x, y + 1, x, y + 1], ["w", x - 1, y, x, y], ["w", x + 1, y, x + 1, y]] as const) {
        if (!pf.cells[ny]?.[nx] && !pf.edges.some((e) => e.x === ex && e.y === ey && e.side === side)) open.push(side + ex + "," + ey);
      }
    }));
    expect(open).toEqual([]);
  });

  it("gives the three rooms one outline and one door, so they stand one above the other", () => {
    const shape = (id: string) => {
      const pf = Library.get(id)!, doors = pf.edges.filter((e) => e.type === "door").map((e) => e.side + e.x + "," + e.y).sort();
      return { floor: pf.cells.map((r) => r.map((c) => (c ? "#" : ".")).join("")), doors, edges: pf.edges.map((e) => e.side + e.x + "," + e.y).sort() };
    };
    expect(shape("tower_library")).toEqual(shape("tower_observatory"));
    expect(shape("tower_workshop")).toEqual(shape("tower_observatory"));
    expect(shape("tower_observatory").doors).toEqual(["n3,8", "n4,8"]);
  });

  // The squares of a stamped room that a walker reaches from its first door, by the rules of Walk (buildNav and canStand).
  const walk = (id: string, turns: number) => {
    const pf = Library.get(id, turns)!, L = Model.makeMap({ settingId: "tower", width: pf.w + 2, height: pf.h + 2 }).levels[0], key = (x: number, y: number) => x + "," + y;
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + 1][x + 1] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + 1, e.y + 1, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
    const nav = buildNav(L), free: string[] = [];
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

  it.each(turned)("leaves a way to every free square of %s (%i quarter turns)", (id, turns) => {
    const { reached, free } = walk(id, turns);
    expect(reached).toEqual(free);
  });

  // One staircase leads to one other level, so a middle level needs two squares: one for the stairs down, one for the stairs up.
  it.each(turned)("keeps the two northern squares on the east side of %s free for spiral stairs, also when all three rooms are turned (%i quarter turns)", (id, turns) => {
    const east = Library.get(id)!.cells.flatMap((row, y) => (row[7] ? [y] : []));
    expect(east.slice(0, 2)).toEqual([2, 3]);
    for (const row of east.slice(0, 2)) {
      let x = 7, y = row;
      for (let i = 0; i < turns; i++) [x, y] = [7 - y, x];
      const on = Library.get(id, turns)!.objects.filter((o) => { const [w, h] = Model.effSize(o); return o.x <= x && o.x + w > x && o.y <= y && o.y + h > y; });
      expect(on.map((o) => o.typeId)).toEqual([]);
      expect(walk(id, turns).reached).toContain(x + 1 + "," + (y + 1)); // the room stands one square in from the map's corner
    }
  });

  it("draws the same constellations on the map and in Bird's-eye, and lays the star map under every other flat part", () => {
    const list = (file: string) => JSON.parse(/const STAR_LINES = (\[\[.*?\]\]);/.exec(readFileSync(join(__dirname, "..", file), "utf8"))![1]);
    expect(list("src/birdseye/geometry.ts")).toEqual(list("src/editor/render2d.ts"));
    expect(list("src/editor/render2d.ts")).toHaveLength(4);
    const { starMap, ...others } = LAYER;
    // Below FLO the ink of the Parchment look takes a flat part for the floor itself, and at FLO it does so in patches
    expect(starMap).toBeGreaterThan(Number(/FLO = ([\d.]+)/.exec(readFileSync(join(__dirname, "../src/birdseye/ink.ts"), "utf8"))![1]) + 0.0003);
    expect(starMap).toBeLessThan(Math.min(...Object.values(others)));
  });

  it("gives the orrery a green planet in every view", () => {
    const part = (file: string, id: string) => { const s = readFileSync(join(__dirname, "..", file), "utf8"), at = s.indexOf("\n    " + id + "(") + 1 || s.indexOf("\n  " + id + "(") + 1; expect(at, file).toBeGreaterThan(0); return s.slice(at, s.indexOf("\n  }", at)); };
    for (const file of ["src/editor/render2d.ts", "src/editor/sprites.ts", "src/birdseye/models.ts"]) expect(part(file, "orrery"), file).toMatch(/\b[KC]\.greenD?\b|#3f8f4d/);
  });

  it("draws the silt of the pump house as two mounds in Bird's-eye: inside its 2 by 2 squares, high enough to throw a slope, with a round rim under the water", () => {
    for (const id of ["siltWide", "siltWet"]) {
      const at = GEO[id].attributes.position, up = GEO[id].attributes.normal, p = Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)]), rim = p.slice(-28);
      for (const [x, , z] of p) { expect(Math.min(x, z), id).toBeGreaterThanOrEqual(0); expect(Math.max(x, z), id).toBeLessThan(2); }
      expect(Math.max(...p.map((q) => q[1])), id).toBeGreaterThanOrEqual(0.25);
      for (const q of rim) expect(q[1], id).toBeLessThan(-0.04); // where the water lies
      for (let i = 0; i < at.count; i++) expect(up.getY(i), id).toBeGreaterThan(0); // every face looks up, so the light falls on it
      rim.forEach(([x, , z], i) => { // no corner of the rim is sharper than about 60 degrees
        const [ax, , az] = rim[(i + 27) % 28], [bx, , bz] = rim[(i + 1) % 28], turn = Math.atan2(bz - z, bx - x) - Math.atan2(z - az, x - ax);
        expect(Math.cos(turn), id + " " + i).toBeGreaterThan(0.5);
      });
    }
  });
});
