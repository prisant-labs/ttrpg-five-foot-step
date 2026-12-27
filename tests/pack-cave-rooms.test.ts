import { describe, expect, it, vi } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, LAYER, LIGHTS, TALL, WALL_H } from "../src/birdseye/data";
import { PROPS } from "../src/birdseye/models";
import { Render2D } from "../src/editor/render2d";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// The models ask materials.ts for their materials, and that module reads the page's address and settings. A test of the shapes needs neither.
vi.mock("../src/birdseye/materials", () => ({ mat: () => null, prng: () => () => 0 }));

// typeId, category, footprint, sprite kind, height in walls, stops the party, stops sight, light radius (0 gives none)
const pieces = [
  ["shelf_fungus", "terrain", 1, 1, "billboard", 0.6, true, false, 2],
  ["glow_lichen", "decor", 2, 2, "floor", 0, false, false, 2],
  ["puffballs", "decor", 1, 1, "billboard", 0.3, false, false, 0],
  ["cave_column", "terrain", 1, 1, "billboard", 1, true, true, 0],
  ["flowstone", "terrain", 2, 1, "billboard", 0.8, true, false, 0],
  ["rimstone_pool", "terrain", 2, 2, "floor", 0, false, false, 0],
  ["egg_sacs", "decor", 1, 1, "billboard", 0.4, false, false, 0],
  ["cocoon", "decor", 1, 1, "billboard", 0.5, true, false, 0],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const names = ["Shelf fungus", "Glowing lichen", "Puffballs", "Cave column", "Flowstone", "Rimstone pools", "Egg sacs", "Cocoon"];
const standing = pieces.filter((p) => p[4] === "billboard").map((p) => p[0]);
const rooms = ["cave_grove", "cave_gallery", "cave_hollow"];
const turned = rooms.flatMap((id) => [0, 1, 2, 3].map((turns) => [id, turns] as const));

// A stand-in for the model kit that notes each part: its colour, its height and its shape.
type Box = { min: { y: number; z: number }; max: { y: number; z: number } };
type Geo = { computeBoundingBox(): void; boundingBox: Box | null; index: { array: ArrayLike<number> } | null; attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } };
type Part = { col: number; y: number; z: number; sx: number; sy: number; sz: number; geo: Geo };
function partsOf(id: string, [w, h]: readonly number[] = CATALOG_BY_ID[id].footprint) {
  const parts: Part[] = [];
  PROPS[id]({ mesh: (geo: Geo, col: number, _x: number, y: number, z: number, sx: number, sy: number, sz: number) => { geo.computeBoundingBox(); parts.push({ col, y, z, sx, sy, sz, geo }); return {}; } }, w, h);
  return parts;
}
const top = (p: Part) => p.y + p.sy * p.geo.boundingBox!.max.y;
const bottom = (p: Part) => p.y + p.sy * p.geo.boundingBox!.min.y;

describe("Deep cave pack: eight pieces (#46)", () => {
  it.each(pieces)("registers %s with its footprint, height, tooltip and light", (id, category, w, h, kind, height, stops, sight, radius) => {
    const e = CATALOG_BY_ID[id];
    expect(e).toMatchObject({ category, footprint: [w, h], settings: ["cavern"], sprite3d: { kind, height }, blocksMovement: stops, blocksSight: sight });
    expect(e.light?.radius ?? 0).toBe(radius);
    expect(e.name).toBe(names[ids.indexOf(id)]);
    expect(e.hint).toMatch(/^[A-Z].*\.$/);
  });

  it("agrees with Bird's-eye on what blocks, how tall it is and what light it gives", () => {
    for (const id of ids) {
      const e = CATALOG_BY_ID[id];
      expect(BLOCKS.has(id), id).toBe(e.blocksMovement);
      expect(TALL[id] ?? 0, id).toBe(e.sprite3d.height);
      expect(LIGHTS[id] ? [LIGHTS[id][0], "#" + LIGHTS[id][1].toString(16).padStart(6, "0")] : null, id).toEqual(e.light ? [e.light.radius, e.light.color] : null);
    }
  });

  // Walk and the map keep these two tables to themselves, so the test reads them in the source.
  it("draws the shelf fungus at full brightness in Walk, and shadows under the pieces that stand like their neighbours", () => {
    expect(sectionSource("Raycaster")).toMatch(/Object\.assign\(FULLBRIGHT, \{[^}]*\bshelf_fungus: 1\b/);
    for (const id of ["shelf_fungus", "cave_column", "flowstone", "cocoon"]) expect(sectionSource("Render2D"), id).toMatch(new RegExp("Object\\.assign\\(SHADOWS, \\{[^}]*\\b" + id + ":"));
  });

  it.each(standing)("builds the model of %s as tall as the map says, and stands it on the floor", (id) => {
    const parts = partsOf(id), want = CATALOG_BY_ID[id].sprite3d.height * WALL_H;
    expect(Math.abs(Math.max(...parts.map(top)) - want)).toBeLessThan(want / 10);
    expect(Math.min(...parts.map(bottom))).toBeLessThanOrEqual(0.02);
    expect(Math.min(...parts.map(bottom))).toBeGreaterThanOrEqual(-0.09); // nothing hangs far under the floor
  });

  it("keeps the words that other searches look for out of the names and tooltips", () => {
    // Searches match any run of letters, so "fewer" would answer a search for "ewer" and "flagstones" one for "stones".
    for (const id of ids) for (const word of ["sewer", "ewer", "tome", "scry", "leaves", "stones", "rubble", "wizard", "tower"]) {
      expect((CATALOG_BY_ID[id].name + " " + CATALOG_BY_ID[id].hint).toLowerCase(), id).not.toContain(word);
    }
  });

  // A list for a setting also offers what its sibling settings offer, so the Lair and the Smugglers' cove show the cave pieces too.
  it("offers the pieces in Cavern, Lair and Smugglers' cove, and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(["cavern", "lair", "cove"].includes(s.settingId) ? ids : []);
    }
  });

  it("stays out of the generators, the Dress themes, old maps and every other recipe", () => {
    const generators = sectionSource("Generators"), themes = JSON.stringify(DRESS_THEMES);
    for (const id of [...ids, ...rooms]) { expect(generators).not.toContain(id); expect(themes).not.toContain(id); }
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "drip"]) for (const level of Generators.newMap("cavern", seed, { levels: 2, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });

  // Two flat surfaces on one square flicker when their tops meet, and a part that is higher than a hazard or a stain cuts it.
  const surfaces = ["dashes", "quickRim", "glyphDisc", "acidRim", "collapse", "pit", "chasmPit", "netCords", "iceFrame", "glyphRing", "quickTop", "deepWater", "glyphRune", "web", "railTie", "ritual", "scorch", "tracks", "blood", "cobweb", "bones", "coins", "leaves"];
  it.each(["glow_lichen", "rimstone_pool"])("keeps every part of the model of %s under the hazards, webs, stains, tracks and bones laid on it", (id) => {
    const tops = partsOf(id).map(top);
    expect(tops.length).toBeGreaterThan(1);
    expect(Math.max(...tops)).toBeLessThanOrEqual(Math.min(...surfaces.map((name) => (LAYER as Record<string, number>)[name])) - 0.001 + 1e-6);
    expect(Math.min(...tops)).toBeGreaterThan(0.002); // and over the floor
  });

  // A DM can lay either of them on any other flat piece, so neither may share a height: two tops at one height tear into each other.
  it.each(["lichen", "rimstone"])("gives the %s a height that no other flat part has", (name) => {
    const mine = (LAYER as Record<string, number>)[name];
    expect(Object.entries(LAYER).filter(([other, y]) => other !== name && Math.abs(y - mine) < 0.0005 - 1e-9).map(([other]) => other)).toEqual([]);
  });

  // A DM can lay the lichen over the pools, so it has to be the higher one.
  it("lays the lichen over the rimstone pools", () => {
    expect(LAYER.lichen - LAYER.rimstone).toBeGreaterThanOrEqual(0.001 - 1e-9);
  });

  // Each flat piece lies at one height, so no two of its parts may cover the same spot.
  it.each([["glow_lichen", 2], ["rimstone_pool", 3]] as const)("never lays one flat part of %s over another", (id, count) => {
    const STEP = 0.008, n = Math.ceil(2 / STEP);
    const parts = partsOf(id), hits = new Uint8Array(n * n), seen: number[] = [];
    expect(parts).toHaveLength(count);
    for (const { geo } of parts) {
      const P = geo.attributes.position, at = geo.index ? Array.from(geo.index.array) : Array.from({ length: P.count }, (_, i) => i), mine = new Uint8Array(n * n);
      for (let t = 0; t < at.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [P.getX(at[t + k]), P.getZ(at[t + k])]);
        const side = (u: number[], v: number[], x: number, y: number) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
        const lo = (k: number) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) / STEP) - 1), hi = (k: number) => Math.min(n - 1, Math.ceil(Math.max(a[k], b[k], c[k]) / STEP));
        for (let j = lo(1); j <= hi(1); j++) for (let i = lo(0); i <= hi(0); i++) {
          const x = (i + 0.5137) * STEP, y = (j + 0.4871) * STEP, s = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)];
          if (s.every((v) => v > 0) || s.every((v) => v < 0)) mine[j * n + i]++;
        }
      }
      seen.push(mine.reduce((sum, v) => sum + v, 0));
      mine.forEach((v, i) => { hits[i] += v; });
    }
    expect(Math.min(...seen)).toBeGreaterThan(50);
    expect(hits.filter((v) => v > 1).length).toBe(0);
  });

  it.each(["glow_lichen", "rimstone_pool"])("draws %s in the size a DM gives it, as the map and Walk do", (id) => {
    for (const [w, h] of [[1, 1], [2, 2], [3, 5]]) for (const p of partsOf(id, [w, h])) expect([p.sx, p.sz]).toEqual([w / 2, h / 2]);
  });

  // From behind, a fungus whose brackets all lie in front of the rock is a plain rock. The map draws them to the west, the east and the south.
  it("turns the three brackets of the shelf fungus to the west, the east and the south, as on the map", () => {
    const shelves = partsOf("shelf_fungus").find((p) => p.col === 0xb9d466)!.geo.attributes.position;
    // The brackets are told apart by their heights: the west one is the highest and the south one the lowest.
    const middle = (from: number, to: number) => {
      const at = Array.from({ length: shelves.count }, (_, i) => i).filter((i) => shelves.getY(i) > from && shelves.getY(i) < to);
      const half = (get: (i: number) => number) => (Math.min(...at.map(get)) + Math.max(...at.map(get))) / 2;
      expect(at.length, from + " to " + to).toBeGreaterThan(20);
      return [half((i) => shelves.getX(i)), half((i) => shelves.getZ(i))];
    };
    expect(middle(0.72, 0.9)[0]).toBeLessThan(0.35);
    expect(middle(0.47, 0.65)[0]).toBeGreaterThan(0.65);
    expect(middle(0.19, 0.37)[1]).toBeGreaterThan(0.6);
  });

  // The map icon is also what Walk stamps on the floor. The light comes from the middle of the squares, so a drawing that stayed small would lie beside its own light.
  it.each(["glow_lichen", "rimstone_pool"])("draws the map icon of %s over all the squares a DM gives it", (id) => {
    for (const [w, h] of [[1, 1], [2, 2], [4, 4], [3, 5]]) {
      const xs: number[] = [], ys: number[] = [];
      let m = [1, 0, 0, 1, 0, 0]; // the canvas transform: a, b, c, d, e, f
      const stack: number[][] = [];
      const note = (x: number, y: number) => { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); };
      const move = (x: number, y: number) => { m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
      const paint: unknown = new Proxy({} as Record<string | symbol, unknown>, {
        get: (own, k) => {
          if (k === "getTransform") return undefined;
          if (k === "save") return () => { stack.push(m); };
          if (k === "restore") return () => { m = stack.pop() ?? m; };
          if (k === "translate") return move;
          if (k === "scale") return (x: number, y: number) => { m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; };
          if (k === "moveTo" || k === "lineTo") return note;
          return k in own ? own[k] : () => paint;
        },
      });
      Render2D.stamp(paint as CanvasRenderingContext2D, { ...Model.makeObject(id, 0, 0, 0), w, h });
      const size = w + " by " + h;
      expect(Math.max(...xs), size).toBeGreaterThan(0.9 * w);
      expect(Math.max(...ys), size).toBeGreaterThan(0.9 * h);
      expect(Math.max(...xs), size).toBeLessThanOrEqual(w);
      expect(Math.max(...ys), size).toBeLessThanOrEqual(h);
      expect(Math.min(...xs, ...ys), size).toBeGreaterThanOrEqual(0);
    }
  });

  // The front of a piece is south on the map. Bird's-eye has to show the same face there, so that it turns with the object.
  it("puts the brackets of the shelf fungus and the stripes of the flowstone on the south side", () => {
    const zs = (id: string, col: number) => partsOf(id).filter((p) => p.col === col).map((p) => p.z + p.sz * (p.geo.boundingBox!.min.z + p.geo.boundingBox!.max.z) / 2);
    expect(zs("shelf_fungus", 0xb9d466)[0]).toBeGreaterThan(zs("shelf_fungus", 0x6b6259)[0] + 0.1);
    expect(zs("flowstone", 0xc8933f)[0]).toBeGreaterThan(zs("flowstone", 0x6b6259)[0] + 0.3);
  });
});

// The map's lamp stays at the top left of the screen when a DM turns an object, so a pale edge has to stay above or left of its dark line.
describe("Deep cave pack: the lamp side of the map icons (#46)", () => {
  function strokesOf(id: string, rotation: 0 | 90 | 180 | 270) {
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
    Render2D.stamp(paint as CanvasRenderingContext2D, Model.makeObject(id, 0, 0, rotation));
    return strokes;
  }
  it.each([["flowstone", "#fff8e2", "#c4822c", 6], ["cocoon", "#fbf6e4", "#7a6c50", 7]] as const)("keeps the pale edges of %s on the side of the lamp at every turn", (id, pale, dark, count) => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const strokes = strokesOf(id, rotation), light = strokes.filter((s) => s.colour === pale), line = strokes.filter((s) => s.colour === dark);
      expect([light.length, line.length], rotation + " degrees").toEqual([count, count]);
      const a = (rotation * Math.PI) / 180;
      light.forEach((s, i) => {
        const dx = s.at[0] - line[i].at[0], dy = s.at[1] - line[i].at[1]; // in the object's own frame: turn it back into the screen's
        expect(dx * Math.cos(a) - dy * Math.sin(a) + dx * Math.sin(a) + dy * Math.cos(a), rotation + " degrees").toBeLessThan(-0.01);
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
  const L = Model.makeMap({ settingId: "cavern", width: (way === "we" ? n * first.w : first.w) + 2, height: (way === "ns" ? n * first.h : first.h) + 2 }).levels[0];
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

describe("Deep cave pack: three rooms (#46)", () => {
  it("uses every piece in at least one of the three rooms, with the chasm, the web and a monster", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(Library.get("cave_gallery")!.objects.some((o) => o.typeId === "chasm")).toBe(true);
    for (const id of ["web", "monster_spawn"]) expect(Library.get("cave_hollow")!.objects.some((o) => o.typeId === id), id).toBe(true);
    expect(rooms.map((id) => [Library.BY_ID[id].name, Library.BY_ID[id].group, Library.BY_ID[id].w, Library.BY_ID[id].h])).toEqual([["Fungus grove", "Dungeon", 8, 8], ["Dripping gallery", "Dungeon", 8, 8], ["Webbed hollow", "Dungeon", 8, 8]]);
    expect(Library.validate()).toEqual([]);
  });

  it("holds no piece that belongs to one other setting alone, so the search shows the rooms for the caves only", () => {
    for (const id of rooms) {
      const homes = new Set(Library.get(id)!.objects.map((o) => CATALOG_BY_ID[o.typeId].settings).filter((s) => s.length === 1 && s[0] !== "*").map((s) => s[0]));
      expect([...homes], id).toEqual(["cavern"]);
    }
  });

  // Turned as they come or half round, the openings are west and east. Turned a quarter turn, they are north and south.
  it.each([[0, "we"], [1, "ns"], [2, "we"], [3, "ns"]] as const)("gives the three rooms the same walls and openings of two squares (%i quarter turns: %s)", (turns, way) => {
    const shape = (id: string) => {
      const pf = Library.get(id, turns)!;
      return { size: [pf.w, pf.h], edges: pf.edges.map((e) => e.side + e.x + "," + e.y + ":" + e.type).sort() };
    };
    for (const id of rooms) expect(shape(id), id).toEqual(shape(rooms[0]));
    const gaps = Library.get(rooms[0], turns)!.edges.filter((e) => e.type === "none");
    expect(gaps.map((e) => e.side)).toEqual(Array(4).fill(way === "ns" ? "n" : "w"));
    expect(gaps.map((e) => (way === "ns" ? e.x : e.y)).sort()).toEqual([3, 3, 4, 4]);
  });

  it.each([[0, "we"], [1, "ns"], [2, "we"], [3, "ns"]] as const)("meets the next room with gravel on gravel, and the three can be walked through (%i quarter turns: %s)", (turns, way) => {
    const floor = (id: string) => Library.get(id, turns)!.cells;
    for (const id of rooms) { // the gravel way reaches both openings
      const A = floor(id);
      const ends = way === "ns" ? [A[0].slice(3, 5), A[A.length - 1].slice(3, 5)] : [A.slice(3, 5).map((row) => row[0]), A.slice(3, 5).map((row) => row[row.length - 1])];
      expect(ends, id).toEqual(Array(2).fill(Array(2).fill("gravel")));
    }
    const L = mapOf(rooms, turns, way), first = Library.get(rooms[0], turns)!;
    const [x, y] = waysIn(rooms[0], turns)[0];
    const { reached, free } = reachable(L, [x + 1, y + 1]);
    expect(reached).toEqual(free);
    expect(free.length).toBeGreaterThan(2 * first.w * first.h); // all three rooms are on the map
  });

  it.each(turned)("leads from each opening of %s to every free square (%i quarter turns)", (id, turns) => {
    const starts = waysIn(id, turns);
    expect(starts).toHaveLength(4);
    for (const [x, y] of starts) {
      const { reached, free } = reachable(mapOf([id], turns, "we"), [x + 1, y + 1]);
      expect(reached, "from " + key(x, y)).toEqual(free);
    }
  });

  it.each(rooms)("keeps the gravel way of %s clear of what stops the party", (id) => {
    for (const o of Library.get(id)!.objects.filter((q) => CATALOG_BY_ID[q.typeId].blocksMovement)) {
      const h = o.rotation % 180 ? o.w : o.h;
      expect(o.y + h <= 3 || o.y >= 5, o.typeId + " at " + o.x + "," + o.y).toBe(true);
    }
  });

  // What grows out of rock or has a plain back stands against a wall, and faces into the room.
  it("backs the shelf fungus and the flowstone with a wall", () => {
    let count = 0;
    for (const room of rooms) for (const o of Library.get(room)!.objects.filter((q) => q.typeId === "shelf_fungus" || q.typeId === "flowstone")) {
      count++;
      expect([0, 180], o.typeId).toContain(o.rotation);
      expect(o.y, o.typeId).toBe(o.rotation ? 7 : 0);
      for (let x = o.x; x < o.x + CATALOG_BY_ID[o.typeId].footprint[0]; x++) {
        expect(Library.get(room)!.edges.find((e) => e.side === "n" && e.x === x && e.y === (o.rotation ? 8 : 0))?.type, o.typeId + " at " + x).toBe("wall");
      }
    }
    expect(count).toBe(7);
  });
});
