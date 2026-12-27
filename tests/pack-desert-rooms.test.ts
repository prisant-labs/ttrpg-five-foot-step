import { describe, expect, it, vi } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LAYER, TALL } from "../src/birdseye/data";
import { PROPS } from "../src/birdseye/models";
import { Render2D } from "../src/editor/render2d";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// The models ask materials.ts for their materials, and that module reads the page's address and settings. A test of the shapes needs neither.
vi.mock("../src/birdseye/materials", () => ({ mat: () => null, prng: () => () => 0 }));

// typeId, category, footprint, sprite kind, height in walls, stops the party
const pieces = [
  ["half_buried_wall", "structure", 2, 1, "billboard", 0.5, true],
  ["broken_column", "structure", 1, 1, "billboard", 0.55, true],
  ["buried_head", "structure", 2, 2, "billboard", 0.7, true],
  ["sand_drift", "decor", 2, 1, "floor", 0, false],
  ["jackal_statue", "structure", 1, 1, "billboard", 0.8, true],
  ["stone_stele", "structure", 1, 1, "billboard", 0.8, true],
  ["dig_hoist", "structure", 2, 2, "billboard", 0.85, true],
  ["pot_shards", "decor", 1, 1, "floor", 0, false],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const names = ["Half-buried wall", "Broken column", "Buried head", "Sand drift", "Jackal statue", "Carved stele", "Digging hoist", "Pot shards"];
const rooms = ["desert_gate", "desert_court", "desert_dig"];
const turned = rooms.flatMap((id) => [0, 1, 2, 3].map((turns) => [id, turns] as const));

// A stand-in for the model kit that notes each part: the call, its colour and where its middle is.
type Part = { call: string; col: unknown; x: number; y: number; z: number; geo?: { computeBoundingBox(): void; boundingBox: { max: { y: number } } | null }; sy: number };
function partsOf(id: string) {
  const parts: Part[] = [], made = () => ({ rotation: {} });
  const note = (call: string, col: unknown, x: number, y: number, z: number, sy = 0, geo?: Part["geo"]) => { parts.push({ call, col, x, y, z, sy, geo }); return made(); };
  PROPS[id]({
    box: (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number) => note("box", col, x + sx / 2, y + sy / 2, z + sz / 2, sy),
    cyl: (x: number, y: number, z: number, _r: number, h: number, col: number) => note("cyl", col, x, y + h / 2, z, h),
    ball: (x: number, y: number, z: number, r: number, col: number) => note("ball", col, x, y, z, r),
    rod: (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, _r: number, col: number) => note("rod", col, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2),
    spike: (_x1: number, _y1: number, _z1: number, x2: number, y2: number, z2: number, _r: number, col: number) => note("spike", col, x2, y2, z2),
    mesh: (geo: Part["geo"], col: number, x: number, y: number, z: number, _sx: number, sy: number) => note("mesh", col, x, y, z, sy, geo),
  }, 1, 1);
  return parts;
}

describe("Desert pack: eight pieces (#46)", () => {
  it.each(pieces)("registers %s with its footprint, height, tooltip and no light", (id, category, w, h, kind, height, stops) => {
    const e = CATALOG_BY_ID[id];
    expect(e).toMatchObject({ category, footprint: [w, h], settings: ["desert"], sprite3d: { kind, height }, blocksMovement: stops, blocksSight: false });
    expect(e.light).toBeUndefined();
    expect(e.name).toBe(names[ids.indexOf(id)]);
    expect(e.hint).toMatch(/^[A-Z].*\.$/);
  });

  it("is found by a search for half buried, typed without the hyphen", () => {
    expect(CATALOG_BY_ID.half_buried_wall.hint!.toLowerCase()).toContain("half buried");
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

  it("offers the pieces in Desert and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(s.settingId === "desert" ? ids : []);
    }
  });

  it("stays out of the generators, the Dress themes, old maps and every other recipe", () => {
    const generators = sectionSource("Generators"), themes = JSON.stringify(DRESS_THEMES);
    for (const id of [...ids, ...rooms]) { expect(generators).not.toContain(id); expect(themes).not.toContain(id); }
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "oasis"]) for (const level of Generators.newMap("desert", seed, { levels: 2, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  // Two flat surfaces on one square flicker when their tops meet, and a part that is higher than a hazard or a stain cuts it.
  it.each(["sand_drift", "pot_shards"])("keeps every part of the model of %s under the hazards, webs, stains, tracks and bones laid on it", (id) => {
    const tops = partsOf(id).map((p) => { p.geo!.computeBoundingBox(); return p.y + p.sy * p.geo!.boundingBox!.max.y; });
    expect(tops.length).toBeGreaterThan(1);
    const surfaces = ["dashes", "quickRim", "glyphDisc", "acidRim", "collapse", "pit", "chasmPit", "netCords", "iceFrame", "glyphRing", "quickTop", "deepWater", "glyphRune", "web", "railTie", "ritual", "scorch", "tracks", "blood", "cobweb", "bones", "coins", "leaves"] as const;
    expect(Math.max(...tops)).toBeLessThanOrEqual(Math.min(...surfaces.map((name) => LAYER[name])) - 0.001 + 1e-6);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(LAYER.drift - 1e-9); // and over the floor
  });

  // Nothing lower than a hazard is left at the usual gap of 0.002, so these use the half steps, as the star map does.
  it("gives the drift and the shards heights of their own, the shards over the drift", () => {
    expect(LAYER.shards - LAYER.drift).toBeGreaterThanOrEqual(0.001 - 1e-9);
    for (const h of [LAYER.drift, LAYER.shards]) {
      for (const other of [LAYER.starMap, LAYER.rug, LAYER.hangRing, LAYER.roundRug, LAYER.dashes, LAYER.quickRim]) expect(Math.abs(h - other)).toBeGreaterThanOrEqual(0.001 - 1e-9);
    }
  });

  // Each piece lies at one height, so no two of its parts may cover the same spot, and the holes that make room for a part must lie inside their outline.
  it.each([["sand_drift", 2], ["pot_shards", 1]] as const)("never lays one flat part of %s over another, or a part beside bare floor", (id, width) => {
    const STEP = 0.008, nx = Math.ceil(width / STEP), ny = Math.ceil(1 / STEP);
    const layers = partsOf(id).map((p) => {
      const geo = p.geo as unknown as { index: { array: ArrayLike<number> } | null; attributes: { position: { count: number; getX(i: number): number; getZ(i: number): number } } };
      const at = geo.index ? Array.from(geo.index.array) : Array.from({ length: geo.attributes.position.count }, (_, i) => i), P = geo.attributes.position;
      const hits = new Uint8Array(nx * ny);
      for (let t = 0; t < at.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [P.getX(at[t + k]), P.getZ(at[t + k])]);
        const side = (u: number[], v: number[], x: number, y: number) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
        const lo = (k: number) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) / STEP) - 1), hi = (k: number, n: number) => Math.min(n - 1, Math.ceil(Math.max(a[k], b[k], c[k]) / STEP));
        for (let j = lo(1); j <= hi(1, ny); j++) for (let i = lo(0); i <= hi(0, nx); i++) {
          const x = (i + 0.5137) * STEP, y = (j + 0.4871) * STEP, s = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)];
          if (s.every((v) => v > 0) || s.every((v) => v < 0)) hits[j * nx + i]++;
        }
      }
      return hits;
    });
    expect(layers).toHaveLength(2);
    const covered = (i: number) => layers[0][i] + layers[1][i];
    let twice = 0, loose = 0;
    // the pale sand of the drift and the black paint of the shards are the parts that another part surrounds
    const inner = layers[1];
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (covered(k) > 1) twice++;
      if (inner[k] && [k - 1, k + 1, k - nx, k + nx].some((n) => !covered(n))) loose++;
    }
    expect(inner.reduce((s, v) => s + v, 0)).toBeGreaterThan(50);
    expect([twice, loose]).toEqual([0, 0]);
  });

  // The front of a piece is south on the map. Bird's-eye has to show the same face there, so that it turns with the object.
  it("puts the frieze, the stele's marks, the jackal's muzzle and the head's jewel on the south side", () => {
    const zs = (id: string, col: number) => partsOf(id).filter((p) => p.col === col).map((p) => p.z);
    expect(zs("half_buried_wall", 0x2a9d94)).toHaveLength(1);
    expect(zs("half_buried_wall", 0x2a9d94)[0]).toBeGreaterThan(0.64);
    const marks = zs("stone_stele", 0xece4cc);
    expect(marks.length).toBeGreaterThan(20);
    expect(Math.min(...marks)).toBeGreaterThan(0.6); // the slab's front is at z 0.6, and its back stays plain
    const coat = partsOf("jackal_statue").filter((p) => p.col === 0x3a3742);
    const muzzle = coat.reduce((a, b) => (b.z > a.z ? b : a));
    expect([muzzle.call, muzzle.z > 0.9, muzzle.y > 0.9]).toEqual(["spike", true, true]);
    expect(zs("buried_head", 0x9458c8)[0]).toBeGreaterThan(1);
    // The sand lies over the east end of the wall, as on the map
    for (const p of partsOf("half_buried_wall").filter((q) => q.call === "mesh" && q.col === 0xe3c67e)) expect(p.x).toBeGreaterThan(1);
  });

  // The map's lamp stays at the top left of the screen when a DM turns an object, so the lit edge of each ripple has to stay above and left of its ripple.
  it("lights the ripples of the drift from the top left at every turn", () => {
    for (const rotation of [0, 90, 180, 270]) {
      const strokes: { colour: unknown; at: number[] }[] = [];
      let at: number[] | null = null;
      const paint: unknown = new Proxy({} as Record<string | symbol, unknown>, {
        get: (own, key) => {
          if (key === "getTransform") return undefined;
          if (key === "beginPath") return () => { at = null; };
          if (key === "moveTo") return (x: number, y: number) => { at = at || [x, y]; };
          if (key === "stroke") return () => { if (at) strokes.push({ colour: own.strokeStyle, at }); };
          return key in own ? own[key] : () => paint;
        },
      });
      Render2D.stamp(paint as CanvasRenderingContext2D, Model.makeObject("sand_drift", 0, 0, rotation as 0 | 90 | 180 | 270));
      const light = strokes.filter((s) => s.colour === "#fffcec"), dark = strokes.filter((s) => s.colour === "#94682c");
      expect([light.length, dark.length], rotation + " degrees").toEqual([3, 3]);
      const a = (rotation * Math.PI) / 180;
      light.forEach((s, i) => {
        const dx = s.at[0] - dark[i].at[0], dy = s.at[1] - dark[i].at[1]; // in the object's own frame: turn it back into the screen's
        expect(dx * Math.cos(a) - dy * Math.sin(a), rotation + " degrees").toBeLessThan(-0.01);
        expect(dx * Math.sin(a) + dy * Math.cos(a), rotation + " degrees").toBeLessThan(-0.01);
      });
    }
  });
});

// The squares of a map that a walker reaches from one square, by the rules of Walk (buildNav and canStand).
type Level = ReturnType<typeof Model.makeMap>["levels"][number];
const key = (x: number, y: number) => x + "," + y;
function reachable(L: Level, from: [number, number]) {
  const nav = buildNav(L), free: string[] = [];
  for (let y = 0; y < nav.h; y++) for (let x = 0; x < nav.w; x++) if (nav.floor[y * nav.w + x] && !nav.solid[y * nav.w + x]) free.push(key(x, y));
  const seen = new Set([key(...from)]), todo = [from];
  for (const [x, y] of todo) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    if (seen.has(key(x + dx, y + dy)) || ![0.25, 0.5, 0.75, 1].every((s) => canStand(nav, x + 0.5 + dx * s, y + 0.5 + dy * s))) continue;
    seen.add(key(x + dx, y + dy)); todo.push([x + dx, y + dy]);
  }
  return { reached: [...seen].sort(), free: free.sort() };
}
// Rooms stamped on a map with one empty square round them, one below the other or side by side.
function mapOf(list: string[], turns: number, way: "ns" | "we") {
  const first = Library.get(list[0], turns)!, n = list.length;
  const L = Model.makeMap({ settingId: "desert", width: (way === "we" ? n * first.w : first.w) + 2, height: (way === "ns" ? n * first.h : first.h) + 2 }).levels[0];
  L.cells.forEach((row) => row.fill(null));
  list.forEach((id, i) => {
    const pf = Library.get(id, turns)!, ox = 1 + (way === "we" ? i * first.w : 0), oy = 1 + (way === "ns" ? i * first.h : 0);
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + oy][x + ox] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + ox, e.y + oy, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + ox, y: o.y + oy });
  });
  return L;
}
// The squares just inside the openings of a room, in the room's own coordinates.
const waysIn = (id: string, turns: number) => {
  const pf = Library.get(id, turns)!;
  return pf.edges.filter((e) => e.type === "none").map((e): [number, number] => [e.side === "w" && e.x === pf.w ? e.x - 1 : e.x, e.side === "n" && e.y === pf.h ? e.y - 1 : e.y]);
};

describe("Desert pack: three rooms (#46)", () => {
  it("uses every piece in at least one of the three rooms", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(rooms.map((id) => [Library.BY_ID[id].name, Library.BY_ID[id].group, Library.BY_ID[id].w, Library.BY_ID[id].h])).toEqual([["Buried gateway", "Outdoors", 9, 7], ["Buried colonnade", "Outdoors", 9, 7], ["Dig site", "Outdoors", 9, 7]]);
    expect(Library.validate()).toEqual([]);
  });

  it("holds no piece that belongs to one other setting alone, so the search shows the rooms for Desert only", () => {
    for (const id of rooms) {
      const homes = new Set(Library.get(id)!.objects.map((o) => CATALOG_BY_ID[o.typeId].settings).filter((s) => s.length === 1 && s[0] !== "*").map((s) => s[0]));
      expect([...homes], id).toEqual(["desert"]);
    }
  });

  // Turned as they come or half round, the openings are north and south. Turned a quarter turn, they are west and east.
  it.each([[0, "ns"], [1, "we"], [2, "ns"], [3, "we"]] as const)("gives the three rooms the same walls and openings of three squares (%i quarter turns: %s)", (turns, way) => {
    const shape = (id: string) => {
      const pf = Library.get(id, turns)!;
      return { size: [pf.w, pf.h], edges: pf.edges.map((e) => e.side + e.x + "," + e.y + ":" + e.type).sort() };
    };
    for (const id of rooms) expect(shape(id), id).toEqual(shape(rooms[0]));
    const gaps = Library.get(rooms[0], turns)!.edges.filter((e) => e.type === "none");
    expect(gaps.map((e) => e.side)).toEqual(Array(6).fill(way === "ns" ? "n" : "w"));
    expect(gaps.map((e) => (way === "ns" ? e.x : e.y)).sort()).toEqual([3, 3, 4, 4, 5, 5]);
  });

  it.each([[0, "ns"], [1, "we"], [2, "ns"], [3, "we"]] as const)("meets the next room with paving on paving, and the three can be walked through (%i quarter turns: %s)", (turns, way) => {
    const floor = (id: string) => Library.get(id, turns)!.cells;
    for (const id of rooms) { // the paved way reaches both openings
      const A = floor(id);
      const ends = way === "ns" ? [A[0].slice(3, 6), A[A.length - 1].slice(3, 6)] : [A.slice(3, 6).map((row) => row[0]), A.slice(3, 6).map((row) => row[row.length - 1])];
      expect(ends, id).toEqual(Array(2).fill(Array(3).fill("stone")));
    }
    for (const a of rooms) for (const b of rooms) {
      const A = floor(a), B = floor(b);
      if (way === "ns") expect(A[A.length - 1].slice(3, 6), a + " over " + b).toEqual(B[0].slice(3, 6));
      else expect(A.slice(3, 6).map((row) => row[row.length - 1]), a + " beside " + b).toEqual(B.slice(3, 6).map((row) => row[0]));
    }
    const [x, y] = waysIn(rooms[0], turns)[0];
    const { reached, free } = reachable(mapOf(rooms, turns, way), [x + 1, y + 1]);
    expect(reached).toEqual(free);
  });

  it.each(turned)("leads from each opening of %s to every free square (%i quarter turns)", (id, turns) => {
    const starts = waysIn(id, turns);
    expect(starts).toHaveLength(6);
    for (const [x, y] of starts) {
      const { reached, free } = reachable(mapOf([id], turns, "ns"), [x + 1, y + 1]);
      expect(reached, "from " + key(x, y)).toEqual(free);
    }
  });

  it.each(rooms)("keeps the way through the middle of %s clear, three squares wide", (id) => {
    const pf = Library.get(id)!;
    for (const o of pf.objects.filter((q) => CATALOG_BY_ID[q.typeId].blocksMovement)) {
      const w = o.rotation % 180 ? o.h : o.w;
      expect(o.x + w <= 3 || o.x >= 6, o.typeId + " at " + o.x + "," + o.y).toBe(true);
    }
  });

  // The way in is the south opening. What has a front faces it, and what has a plain back has a wall behind it.
  it("faces the way in, with a wall behind what has a plain back", () => {
    const at = (room: string, id: string) => Library.get(room)!.objects.filter((o) => o.typeId === id);
    expect(at("desert_gate", "jackal_statue").map((o) => [o.x, o.y, o.rotation])).toEqual([[2, 3, 0], [6, 3, 0]]);
    expect(at("desert_gate", "half_buried_wall").map((o) => [o.x, o.rotation])).toEqual([[0, 0], [7, 0]]); // each runs out from a side wall
    for (const [room, id] of [["desert_gate", "stone_stele"], ["desert_court", "buried_head"], ["desert_dig", "half_buried_wall"]]) {
      const [o] = at(room, id);
      expect([o.y, o.rotation], id).toEqual([0, 0]);
      expect(Library.get(room)!.edges.find((e) => e.side === "n" && e.x === o.x && e.y === 0)?.type, id).toBe("wall");
    }
  });
});
