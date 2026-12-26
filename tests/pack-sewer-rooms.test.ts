import { describe, expect, it, vi } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, C, LAYER, TALL } from "../src/birdseye/data";
import { PROPS } from "../src/birdseye/models";
import { Render2D } from "../src/editor/render2d";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// The models ask materials.ts for their materials, and that module reads the page's address and settings. A test of the shapes needs neither.
vi.mock("../src/birdseye/materials", () => ({ mat: () => null, prng: () => () => 0 }));

// typeId, category, footprint, sprite kind, height in walls, stops the party
const pieces = [
  ["floor_grate", "structure", 1, 1, "floor", 0, false],
  ["pipe_manifold", "structure", 2, 1, "billboard", 0.7, true],
  ["refuse_heap", "decor", 1, 1, "billboard", 0.3, false],
  ["drain_mouth", "structure", 1, 1, "billboard", 0.7, true],
  ["channel_weir", "structure", 2, 1, "floor", 0, false],
  ["scum_patch", "decor", 1, 1, "floor", 0, false],
  ["flotsam", "decor", 1, 1, "floor", 0, false],
  ["sludge_vat", "structure", 2, 2, "billboard", 0.45, true],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const names = ["Floor grate", "Pipe manifold", "Refuse heap", "Drain mouth", "Weir", "Scum patch", "Flotsam", "Sludge vat"];
const rooms = ["sewer_cistern", "sewer_outfall", "sewer_hideout"];
const chained = [...rooms, "pump_house"];
const turned = rooms.flatMap((id) => [0, 1, 2, 3].map((turns) => [id, turns] as const));

describe("Sewer pack: eight pieces (#46)", () => {
  it.each(pieces)("registers %s with its footprint, height, tooltip and no light", (id, category, w, h, kind, height, stops) => {
    const e = CATALOG_BY_ID[id];
    expect(e).toMatchObject({ category, footprint: [w, h], settings: ["sewer"], sprite3d: { kind, height }, blocksMovement: stops, blocksSight: false });
    expect(e.light).toBeUndefined();
    expect(e.name).toBe(names[ids.indexOf(id)]);
    expect(e.hint).toMatch(/^[A-Z].*\.$/);
  });

  it("agrees with Bird's-eye on what blocks and how tall it is", () => {
    for (const id of ids) {
      const e = CATALOG_BY_ID[id];
      expect(BLOCKS.has(id), id).toBe(e.blocksMovement);
      expect(TALL[id] ?? 0, id).toBe(e.sprite3d.height);
    }
  });

  it("keeps the words that other searches look for out of the names and tooltips", () => {
    // Searches match any run of letters, so "fewer" would answer a search for "ewer" and "flagstones" one for "stones".
    for (const id of ids) for (const word of ["sewer", "ewer", "tome", "scry", "leaves", "stones", "rubble", "wizard", "tower"]) {
      expect((CATALOG_BY_ID[id].name + " " + CATALOG_BY_ID[id].hint).toLowerCase(), id).not.toContain(word);
    }
  });

  it("offers the pieces in Sewers and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(s.settingId === "sewer" ? ids : []);
    }
  });

  it("stays out of the generators, the Dress themes, old maps and every other recipe", () => {
    const generators = sectionSource("Generators"), themes = JSON.stringify(DRESS_THEMES);
    for (const id of [...ids, ...rooms]) { expect(generators).not.toContain(id); expect(themes).not.toContain(id); }
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "outfall"]) for (const level of Generators.newMap("sewer", seed, { levels: 3, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  // Two flat surfaces on one square flicker when their tops meet, and a part that is higher than a stain hides it. So the whole grate, not only its black drop, stays below what a DM lays on it.
  it("keeps every part of the grate's model under the runes, webs, stains, tracks and bones laid on it", () => {
    const tops: number[] = [];
    PROPS.floor_grate({ box: (_x: number, y: number, _z: number, _sx: number, sy: number) => tops.push(y + sy) });
    expect(tops.length).toBeGreaterThan(5);
    const lowest = Math.min(...(["glyphRune", "web", "railTie", "ritual", "scorch", "tracks", "blood", "cobweb", "bones", "coins", "leaves"] as const).map((name) => LAYER[name]));
    expect(Math.max(...tops)).toBeLessThanOrEqual(lowest - 0.002 + 1e-9);
    expect(Math.min(...tops)).toBeCloseTo(LAYER.grate, 9); // the black drop is the lowest part, and the bars stand on it
  });

  // The map's lamp stays at the top left of the screen when a DM turns an object, so the light dot of each bubble has to stay at the top left of its bubble.
  it.each([["scum_patch", 5], ["sludge_vat", 6]] as const)("lights the bubbles of %s from the top left at every turn", (id, bubbles) => {
    for (const rotation of [0, 90, 180, 270]) {
      const arcs: number[][] = [];
      const paint: unknown = new Proxy({} as Record<string | symbol, unknown>, {
        get: (own, key) => (key in own ? own[key] : key === "getTransform" ? undefined : key === "arc" ? (x: number, y: number, r: number) => arcs.push([x, y, r]) : () => paint),
      });
      Render2D.stamp(paint as CanvasRenderingContext2D, Model.makeObject(id, 0, 0, rotation as 0 | 90 | 180 | 270));
      const a = (rotation * Math.PI) / 180;
      const dots = arcs.flatMap(([x, y, r], i) => {
        const next = arcs[i + 1];
        if (!next || Math.abs(next[2] - r * 0.3) > 1e-9) return [];
        const dx = next[0] - x, dy = next[1] - y; // in the object's own frame: turn it back into the screen's
        return [[dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]];
      });
      expect(dots.length, rotation + " degrees").toBe(bubbles);
      for (const [x, y] of dots) { expect(x, rotation + " degrees").toBeLessThan(0); expect(y, rotation + " degrees").toBeLessThan(0); }
    }
  });

  it("ends the three pipes of the manifold in open mouths that face the same way as on the map and in Walk", () => {
    const mouths: number[][] = [], none = () => ({ rotation: {} });
    PROPS.pipe_manifold({
      rod: none, ball: none, cyl: none,
      mesh: (_geo: unknown, col: number, x: number, y: number, z: number) => { if (col === C.dark) mouths.push([x, y, z]); return { rotation: {} }; },
    });
    expect(mouths.map((m) => m[0])).toEqual([0.4, 1, 1.6]);
    for (const [, y, z] of mouths) { expect(y).toBeGreaterThan(0.3); expect(z).toBeGreaterThan(0.8); }
  });
});

describe("Sewer pack: three rooms (#46)", () => {
  it("uses every piece in at least one of the three rooms", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(rooms.map((id) => [Library.BY_ID[id].name, Library.BY_ID[id].group, Library.BY_ID[id].w, Library.BY_ID[id].h])).toEqual([["Settling hall", "Dungeon", 7, 6], ["Grated outfall", "Dungeon", 7, 6], ["Thieves' hideout", "Dungeon", 7, 6]]);
    expect(Library.validate()).toEqual([]);
  });

  it("holds no piece that belongs to one other setting alone, so the search shows the rooms for Sewers only", () => {
    for (const id of rooms) {
      const homes = new Set(Library.get(id)!.objects.map((o) => CATALOG_BY_ID[o.typeId].settings).filter((s) => s.length === 1 && s[0] !== "*").map((s) => s[0]));
      expect([...homes], id).toEqual(["sewer"]);
    }
  });

  it.each([0, 1, 2, 3])("gives the three rooms and the pump house the same water, door and openings (%i quarter turns)", (turns) => {
    // Water by square, and every edge of the recipe by its place and type. The gaps in the walls are "none" edges, so they count.
    const shape = (id: string) => {
      const pf = Library.get(id, turns)!;
      return { size: [pf.w, pf.h], floor: pf.cells.map((r) => r.map((c) => (c === "water" ? "~" : c ? "#" : ".")).join("")), edges: pf.edges.map((e) => e.side + e.x + "," + e.y + ":" + e.type).sort() };
    };
    const pump = shape("pump_house");
    for (const id of rooms) expect(shape(id), id).toEqual(pump);
    expect(pump.floor.join("").split("~").length - 1).toBe(10); // columns 2 and 3, less the two squares of the crossing
    expect(pump.edges.filter((e) => e.endsWith(":none"))).toHaveLength(4);
    expect(pump.edges.filter((e) => e.endsWith(":door"))).toHaveLength(1);
  });

  it("meets the next room with water on water, so the four chain north and south", () => {
    for (const a of chained) for (const b of chained) {
      const top = Library.get(a)!.cells[5], bottom = Library.get(b)!.cells[0];
      expect(top.map((c) => c === "water"), a + " over " + b).toEqual(bottom.map((c) => c === "water"));
    }
  });

  // Turned a quarter turn, the channel runs from west to east, so the rooms chain side by side and no longer one below the other.
  it.each([[0, "ns"], [1, "we"], [2, "ns"], [3, "we"]] as const)("chains rooms that are turned the same way (%i quarter turns: openings %s)", (turns, way) => {
    const water = (id: string) => Library.get(id, turns)!.cells.map((row) => row.map((c) => c === "water"));
    for (const id of chained) {
      expect([...new Set(Library.get(id, turns)!.edges.filter((e) => e.type === "none").map((e) => e.side))], id).toEqual([way === "ns" ? "n" : "w"]);
      for (const other of chained) {
        const a = water(id), b = water(other);
        if (way === "ns") expect(a[a.length - 1], id + " over " + other).toEqual(b[0]);
        else expect(a.map((row) => row[row.length - 1]), id + " beside " + other).toEqual(b.map((row) => row[0]));
      }
    }
  });

  it("stands the drain mouth of the outfall against the west wall, facing the channel", () => {
    const pf = Library.get("sewer_outfall")!, mouth = pf.objects.find((o) => o.typeId === "drain_mouth")!;
    expect([mouth.x, mouth.rotation]).toEqual([0, 270]);
    expect(pf.edges.find((e) => e.side === "w" && e.x === 0 && e.y === mouth.y)?.type).toBe("wall");
  });

  // The squares a walker reaches from the door, by the rules of Walk (buildNav and canStand). With dry true, it never steps into water.
  const walk = (id: string, turns: number, dry: boolean) => {
    const pf = Library.get(id, turns)!, L = Model.makeMap({ settingId: "sewer", width: pf.w + 2, height: pf.h + 2 }).levels[0], key = (x: number, y: number) => x + "," + y;
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + 1][x + 1] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + 1, e.y + 1, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
    const nav = buildNav(L), wet = (x: number, y: number) => L.cells[y]?.[x]?.terrainId === "water", free: string[] = [];
    for (let y = 0; y < nav.h; y++) for (let x = 0; x < nav.w; x++) if (nav.floor[y * nav.w + x] && !nav.solid[y * nav.w + x] && !wet(x, y)) free.push(key(x, y));
    const door = L.edges.find((e) => e.type === "door")!;
    const beside: [number, number][] = [[door.x, door.y], door.side === "w" ? [door.x - 1, door.y] : [door.x, door.y - 1]];
    const inside = beside.find(([x, y]) => free.includes(key(x, y)))!;
    const seen = new Set([key(...inside)]), todo = [inside];
    for (const [x, y] of todo) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (seen.has(key(x + dx, y + dy)) || (dry && wet(x + dx, y + dy)) || ![0.25, 0.5, 0.75, 1].every((s) => canStand(nav, x + 0.5 + dx * s, y + 0.5 + dy * s))) continue;
      seen.add(key(x + dx, y + dy)); todo.push([x + dx, y + dy]);
    }
    return { reached: [...seen].filter((s) => { const [x, y] = s.split(",").map(Number); return !wet(x, y); }).sort(), free: free.sort() };
  };

  it.each(turned)("leads from the door of %s to every free dry square (%i quarter turns)", (id, turns) => {
    const { reached, free } = walk(id, turns, false);
    expect(reached).toEqual(free);
  });

  it.each(turned)("lets the party reach every free dry square of %s without wading (%i quarter turns)", (id, turns) => {
    const { reached, free } = walk(id, turns, true);
    expect(reached).toEqual(free);
  });
});
