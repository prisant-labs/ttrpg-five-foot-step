import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { sectionSource } from "./helpers/section-source";
import { BLOCKS, C, LAYER, LIGHTS, TALL, WALL_H } from "../src/birdseye/data";
import { PROPS, kit } from "../src/birdseye/models";
import { Render2D } from "../src/editor/render2d";
import { SPRITES } from "../src/editor/sprites";
import { CATALOG_BY_ID, DRESS_THEMES, Generators, Library, Model, SETTINGS, buildNav, canStand, catalogFor } from "../src/core";

// The models ask materials.ts for their materials, and that module reads the page's address and settings. Here a material is its colour.
vi.mock("../src/birdseye/materials", () => ({ mat: (col: number) => ({ col }), prng: () => () => 0 }));

// typeId, category, footprint, sprite kind, height in walls, stops the party, stops sight
const pieces = [
  ["snow_house", "structure", 2, 2, "billboard", 0.7, true, true],
  ["snow_wall", "structure", 2, 1, "billboard", 0.45, true, false],
  ["snow_drift", "terrain", 2, 1, "floor", 0, false, false],
  ["ice_hole", "terrain", 1, 1, "floor", 0, false, false],
  ["sled", "structure", 1, 2, "billboard", 0.3, true, false],
  ["hide_rack", "furniture", 2, 1, "billboard", 0.7, true, false],
  ["frozen_figure", "structure", 1, 1, "billboard", 0.8, true, false],
  ["woodpile", "furniture", 2, 1, "billboard", 0.4, true, false],
] as const;
const ids: string[] = pieces.map(([id]) => id);
const names = ["Snow house", "Snow windbreak", "Snow drift", "Ice hole", "Sled", "Hide rack", "Frozen traveller", "Woodpile"];
const standing = pieces.filter((p) => p[4] === "billboard").map((p) => p[0]);
const wide = standing.filter((id) => CATALOG_BY_ID[id].footprint.some((n) => n > 1));
const rooms = ["winter_camp", "winter_lake", "winter_cache"];

// The Bird's-eye model of a piece, built by the real kit, at the size a DM gives it.
function model(id: string, [w, h]: readonly number[] = CATALOG_BY_ID[id].footprint) {
  const group = new THREE.Group();
  PROPS[id](kit(group), w, h);
  group.updateMatrixWorld(true);
  const meshes = group.children as THREE.Mesh[];
  return {
    box: new THREE.Box3().setFromObject(group, true),
    meshes,
    painted: (col: number) => meshes.filter((m) => (m.material as unknown as { col: number }).col === col).map((m) => new THREE.Box3().setFromObject(m, true).getCenter(new THREE.Vector3())),
  };
}
// What a drawing covers, by the points of its lines and curves, and the colours it sets. The canvas transform is followed.
function drawn(paintIt: (c: CanvasRenderingContext2D) => void) {
  const xs: number[] = [], ys: number[] = [], colours = new Set<string>();
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const note = (...p: number[]) => { for (let i = 0; i + 1 < p.length; i += 2) { xs.push(m[0] * p[i] + m[2] * p[i + 1] + m[4]); ys.push(m[1] * p[i] + m[3] * p[i + 1] + m[5]); } };
  const paint: unknown = new Proxy({} as Record<string | symbol, unknown>, {
    get: (own, k) => {
      if (k === "getTransform") return undefined;
      if (k === "save") return () => { stack.push(m); };
      if (k === "restore") return () => { m = stack.pop() ?? m; };
      if (k === "translate") return (x: number, y: number) => { m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
      if (k === "scale") return (x: number, y: number) => { m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; };
      if (k === "moveTo" || k === "lineTo" || k === "quadraticCurveTo" || k === "bezierCurveTo") return note;
      if (k === "addColorStop") return (_: number, v: string) => { colours.add(v); }; // the shading kit fills with gradients
      return k in own ? own[k] : () => paint;
    },
    set: (own, k, v) => { if ((k === "fillStyle" || k === "strokeStyle") && typeof v === "string") colours.add(v); own[k] = v; return true; },
  });
  paintIt(paint as CanvasRenderingContext2D);
  return { min: Math.min(...xs, ...ys), x: Math.max(...xs), y: Math.max(...ys), wide: Math.max(...xs) - Math.min(...xs), colours };
}
const stamped = (id: string, w: number, h: number) => drawn((c) => Render2D.stamp(c, { ...Model.makeObject(id, 0, 0, 0), w, h }));
const walkSprite = (id: string) => drawn((c) => SPRITES[id](c, null));

describe("Winter pack: eight pieces (#46)", () => {
  it.each(pieces)("registers %s with its footprint, height and tooltip", (id, category, w, h, kind, height, stops, sight) => {
    const e = CATALOG_BY_ID[id];
    expect(e).toMatchObject({ category, footprint: [w, h], settings: ["tundra"], sprite3d: { kind, height }, blocksMovement: stops, blocksSight: sight });
    expect(e.light).toBeFalsy();
    expect(e.name).toBe(names[ids.indexOf(id)]);
    expect(e.hint).toMatch(/^[A-Z].*\.$/);
  });

  it("agrees with Bird's-eye on what blocks and how tall it is, and gives no light there", () => {
    for (const id of ids) {
      const e = CATALOG_BY_ID[id];
      expect(BLOCKS.has(id), id).toBe(e.blocksMovement);
      expect(TALL[id] ?? 0, id).toBe(e.sprite3d.height);
      expect(LIGHTS[id], id).toBeUndefined();
    }
  });

  it("says that the snow house cannot be entered, and names no face, blood or wound on the traveller", () => {
    expect(CATALOG_BY_ID.snow_house.hint).toContain("cannot be entered");
    expect(CATALOG_BY_ID.frozen_figure.hint).not.toMatch(/face|blood|wound|dead|corpse/i);
  });

  // The map keeps this table to itself, so the test reads it in the source.
  it.each(standing)("draws a shadow under %s on the map, as under its neighbours", (id) => {
    expect(sectionSource("Render2D")).toMatch(new RegExp("Object\\.assign\\(SHADOWS, \\{[^}]*\\b" + id + ":"));
  });

  it.each(standing)("builds the model of %s as tall as the map says, on the floor and inside its squares", (id) => {
    const { box } = model(id), want = CATALOG_BY_ID[id].sprite3d.height * WALL_H, [w, h] = CATALOG_BY_ID[id].footprint;
    expect(Math.abs(box.max.y - want)).toBeLessThan(want / 10);
    expect(box.min.y).toBeLessThanOrEqual(0.02);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.09); // nothing hangs far under the floor
    expect(Math.min(box.min.x, box.min.z)).toBeGreaterThanOrEqual(-0.05);
    expect(box.max.x).toBeLessThanOrEqual(w + 0.05);
    expect(box.max.z).toBeLessThanOrEqual(h + 0.05);
  });

  // The map icon is pressed together too: e2e/editor-drawing-guard.cjs holds that.
  it.each(wide)("presses the model of %s into one square when a DM makes it that small", (id) => {
    const { box } = model(id, [1, 1]);
    expect(Math.min(box.min.x, box.min.z)).toBeGreaterThanOrEqual(-0.05);
    expect(Math.max(box.max.x, box.max.z)).toBeLessThanOrEqual(1.05);
  });

  // From behind, a door, an opening or a curled runner that faced the wrong way would be plain to see. The front of a piece is south on the map.
  it("puts the snow house's door, the traveller's arms and the sled's curled runners to the south", () => {
    const dark = 0x0b0b0e, south = (at: THREE.Vector3[], from: number, what: string) => {
      expect(at.length, what).toBeGreaterThan(0);
      for (const p of at) expect(p.z, what).toBeGreaterThan(from);
    };
    south(model("snow_house").painted(dark), 1.8, "door");
    south(model("frozen_figure").painted(0x7195c8), 0.55, "arms wrapped round in front");
    const woodDark = 0x6b4622, sled = model("sled").meshes.filter((m) => (m.material as unknown as { col: number }).col === woodDark).map((m) => new THREE.Box3().setFromObject(m, true)).filter((q) => q.max.y > 0.2);
    south(sled.map((q) => q.getCenter(new THREE.Vector3())), 1.5, "curled runners");
  });

  // A dark ball under the hood read as an open mouth. The map and Walk show only a fold under the hood.
  it("puts no dark mark on the frozen traveller, which would read as a face", () => {
    expect(model("frozen_figure").painted(0x0b0b0e)).toEqual([]);
  });

  // The camera of Bird's-eye starts north-east of the map and looks down. A pelt that leans one way is seen edge-on there at two of the four turns.
  it("shows the pelt of the hide rack to the camera where Bird's-eye starts, and from straight above, at all four turns", () => {
    const [, yaw, pitch] = readFileSync("src/birdseye/walk.ts", "utf8").match(/yaw: (-?[\d.]+), pitch: (-?[\d.]+)/)!.map(Number);
    const eye = new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
    const pelts = model("hide_rack").meshes.filter((m) => (m.material as unknown as { col: number }).col === 0xa65f33);
    expect(pelts.length).toBeGreaterThan(0);
    for (const turn of [0, 90, 180, 270]) {
      let total = 0, seen = 0, above = 0;
      for (const mesh of pelts) {
        const P = mesh.geometry.attributes.position, at = mesh.geometry.index ? Array.from(mesh.geometry.index.array) : Array.from({ length: P.count }, (_, i) => i);
        for (let t = 0; t < at.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, at[t + k]).applyMatrix4(mesh.matrixWorld).applyAxisAngle(new THREE.Vector3(0, 1, 0), (-turn * Math.PI) / 180));
          const normal = b.clone().sub(a).cross(c.clone().sub(a)), area = normal.length() / 2;
          normal.normalize();
          total += area; seen += Math.abs(normal.dot(eye)) * area; above += Math.abs(normal.y) * area;
        }
      }
      expect(seen / total, "from where Bird's-eye starts, turn " + turn).toBeGreaterThan(0.3);
      expect(above / total, "from straight above, turn " + turn).toBeGreaterThan(0.25);
    }
  });

  it("loads the sled in Bird's-eye with its blanket and its bundle", () => {
    expect(model("sled").painted(0xc09455).length, "the bundle").toBeGreaterThan(0);
    expect(model("sled").painted(C.red).length, "the rolled blanket").toBeGreaterThan(0);
  });

  it("draws the door of the snow house on the map", () => {
    expect([...stamped("snow_house", 2, 2).colours]).toContain("#10182a");
  });

  it.each(wide)("presses the map icon of %s into one square when a DM makes it that small", (id) => {
    const map = stamped(id, 1, 1);
    expect(map.min).toBeGreaterThanOrEqual(-0.05);
    expect(map.x).toBeLessThanOrEqual(1.05);
    expect(map.y).toBeLessThanOrEqual(1.05);
  });

  // In Walk a piece is one flat picture. Each one has to hold the part that tells what it is.
  it.each([["snow_house", "#10182a"], ["snow_wall", "#a9773f"], ["sled", "#c09455"], ["hide_rack", "#a65f33"], ["frozen_figure", "#6783b0"], ["woodpile", "#7a4c20"]])("draws the telling part of %s in Walk", (id, colour) => {
    expect([...walkSprite(id).colours]).toContain(colour);
  });

  // An end-on sled read as a padded stool. From the side its runners are long, in a picture that is wider than the sled's one square.
  it("shows the sled from the side in Walk, with long runners", () => {
    expect(CATALOG_BY_ID.sled.sprite3d.w).toBeGreaterThanOrEqual(1.4);
    expect(walkSprite("sled").wide).toBeGreaterThan(56); // of the 64 units across the picture
  });

  // Without a width of its own, a traveller that a DM makes bigger is stretched sideways in Walk alone.
  it("keeps the traveller's width in Walk when a DM makes it bigger", () => {
    expect(CATALOG_BY_ID.frozen_figure.sprite3d.w).toBe(0.92);
  });

  // The object search looks in the name, the category and the tooltip.
  it("finds the pieces by the words a game master would type", () => {
    const find = (q: string) => ids.filter((id) => { const e = CATALOG_BY_ID[id]; return (e.name + "\n" + e.category + "\n" + e.hint).toLowerCase().includes(q); });
    expect(find("winter")).toEqual(ids);
    for (const [q, id] of [["igloo", "snow_house"], ["snow wall", "snow_wall"], ["wind break", "snow_wall"], ["sledge", "sled"], ["traveler", "frozen_figure"], ["firewood", "woodpile"]]) expect(find(q), q).toEqual([id]);
  });

  it("keeps the words that other searches look for out of the names and tooltips", () => {
    // Searches match any run of letters, so "fewer" would answer a search for "ewer" and "flagstones" one for "stones".
    for (const id of ids) for (const word of ["sewer", "ewer", "tome", "scry", "leaves", "stones", "rubble", "wizard", "tower"]) {
      expect((CATALOG_BY_ID[id].name + " " + CATALOG_BY_ID[id].hint).toLowerCase(), id).not.toContain(word);
    }
  });

  it("offers the pieces for the Frozen tundra, and puts them in no setting's picks", () => {
    for (const s of SETTINGS) {
      expect(s.objectPalette.filter((id) => ids.includes(id)), s.name).toEqual([]);
      expect(catalogFor(s.settingId).map((e) => e.typeId).filter((id) => ids.includes(id)), s.name).toEqual(s.settingId === "tundra" ? ids : []);
    }
  });

  it("stays out of the generators, the Dress themes, old maps and every other recipe", () => {
    const generators = sectionSource("Generators"), themes = JSON.stringify(DRESS_THEMES);
    for (const id of [...ids, ...rooms]) { expect(generators).not.toContain(id); expect(themes).not.toContain(id); }
    for (const p of Library.PREFABS.filter((q) => !rooms.includes(q.id))) {
      expect(p.ops.split(";").map((step) => step.trim().split(/\s+/)[0]).filter((id) => ids.includes(id)), p.id).toEqual([]);
    }
    for (const seed of ["gridwalk", "rime"]) for (const level of Generators.newMap("tundra", seed, { levels: 2, density: "busy" }).levels) {
      expect(level.objects.filter((o) => ids.includes(o.typeId))).toEqual([]);
    }
  });
});

describe("Winter pack: the two flat pieces (#46)", () => {
  const flat = [["snow_drift", "snowDrift"], ["ice_hole", "iceHole"]] as const;
  // Two flat surfaces on one square flicker when their tops meet, and a part that is higher than a hazard or a stain cuts it.
  const surfaces = ["dashes", "quickRim", "glyphDisc", "acidRim", "collapse", "pit", "chasmPit", "netCords", "iceFrame", "glyphRing", "quickTop", "deepWater", "glyphRune", "web", "railTie", "ritual", "scorch", "tracks", "blood", "cobweb", "bones", "coins", "leaves"];
  const layers = LAYER as Record<string, number>;
  const flatParts = (id: string, layer: string, size?: number[]) => model(id, size).meshes.filter((m) => Math.abs(m.position.y - layers[layer]) < 1e-9);

  it.each(flat)("lays %s over the floor, under every hazard and stain, at a height of its own", (id, layer) => {
    expect(flatParts(id, layer)).toHaveLength(2);
    expect(layers[layer]).toBeGreaterThan(0.002);
    expect(layers[layer]).toBeLessThanOrEqual(Math.min(...surfaces.map((name) => layers[name])) - 0.001 + 1e-9);
    expect(Object.entries(layers).filter(([other, y]) => other !== layer && Math.abs(y - layers[layer]) < 0.0005 - 1e-9).map(([other]) => other)).toEqual([]);
  });

  // Each flat piece lies at one height, so no two of its parts may cover the same spot.
  it.each(flat)("never lays one flat part of %s over another", (id, layer) => {
    const STEP = 0.006, n = Math.ceil(2 / STEP), hits = new Uint8Array(n * n);
    for (const mesh of flatParts(id, layer)) {
      const geo = mesh.geometry, P = geo.attributes.position, at = geo.index ? Array.from(geo.index.array) : Array.from({ length: P.count }, (_, i) => i);
      let covered = 0;
      for (let t = 0; t < at.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => { const v = new THREE.Vector3().fromBufferAttribute(P, at[t + k]).applyMatrix4(mesh.matrixWorld); return [v.x, v.z]; });
        const side = (u: number[], v: number[], x: number, y: number) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
        const lo = (k: number) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) / STEP) - 1), hi = (k: number) => Math.min(n - 1, Math.ceil(Math.max(a[k], b[k], c[k]) / STEP));
        for (let j = lo(1); j <= hi(1); j++) for (let i = lo(0); i <= hi(0); i++) {
          const x = (i + 0.5137) * STEP, y = (j + 0.4871) * STEP, s = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)];
          if (s.every((v) => v > 0) || s.every((v) => v < 0)) { hits[j * n + i]++; covered++; }
        }
      }
      expect(covered).toBeGreaterThan(50);
    }
    expect(hits.filter((v) => v > 1).length).toBe(0);
  });

  it.each(flat)("draws %s over all the squares a DM gives it, in Bird's-eye and on the map (which Walk lays on the floor)", (id) => {
    for (const [w, h] of [[1, 1], [2, 2], [4, 4], [3, 5]]) {
      const size = w + " by " + h, { box } = model(id, [w, h]), map = stamped(id, w, h);
      for (const [x, y, low] of [[box.max.x, box.max.z, Math.min(box.min.x, box.min.z)], [map.x, map.y, map.min]]) {
        expect(x, size).toBeGreaterThan(0.9 * w);
        expect(y, size).toBeGreaterThan(0.9 * h);
        expect(x, size).toBeLessThanOrEqual(w + 1e-6);
        expect(y, size).toBeLessThanOrEqual(h + 1e-6);
        expect(low, size).toBeGreaterThanOrEqual(-1e-6);
      }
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

// The three rooms joined, as they come: the cache north of the camp, its door one square in, and the lake south of the camp. A quarter turn carries the whole plan round.
const PLAN = [["winter_cache", 1, 0], ["winter_camp", 0, 6], ["winter_lake", 0, 14]] as const;
function joined(turns: number, list: readonly (readonly [string, number, number])[] = PLAN) {
  let W = 9, H = 21;
  let at = list.map(([id, x, y]) => ({ id, x, y, w: Library.get(id)!.w, h: Library.get(id)!.h }));
  for (let t = 0; t < turns; t++) { at = at.map((r) => ({ id: r.id, x: H - r.y - r.h, y: r.x, w: r.h, h: r.w })); [W, H] = [H, W]; }
  const L = Model.makeMap({ settingId: "tundra", width: W + 2, height: H + 2 }).levels[0];
  L.cells.forEach((row) => row.fill(null));
  for (const r of at) {
    const pf = Library.get(r.id, turns)!, ox = r.x + 1, oy = r.y + 1;
    expect([pf.w, pf.h], r.id).toEqual([r.w, r.h]);
    pf.cells.forEach((row, y) => row.forEach((c, x) => { if (c) L.cells[y + oy][x + ox] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + ox, e.y + oy, e.side, e.type === "door" ? { ...e, state: "open" } : e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + ox, y: o.y + oy });
  }
  return { L, at };
}
// The nine squares along the open side, in a turned room's own coordinates: the camp's south side and the lake's north side, carried round by the turns.
const openSide = (id: "winter_camp" | "winter_lake", turns: number) => {
  const pf = Library.get(id, turns)!, side = ((id === "winter_camp" ? 2 : 0) + turns) % 4; // 0 north, 1 east, 2 south, 3 west
  return Array.from({ length: 9 }, (_, i): [number, number] => [[i, 0], [pf.w - 1, i], [i, pf.h - 1], [0, i]][side] as [number, number]);
};
// The square just inside the cache's door.
const inside = (turns: number) => {
  const e = Library.get("winter_cache", turns)!.edges.find((q) => q.type === "door")!, pf = Library.get("winter_cache", turns)!;
  return [e.side === "w" && e.x === pf.w ? e.x - 1 : e.x, e.side === "n" && e.y === pf.h ? e.y - 1 : e.y] as [number, number];
};

describe("Winter pack: three rooms (#46)", () => {
  it("uses every piece in at least one of the three rooms, with the campfire, the thin ice and the door", () => {
    const used = new Set(rooms.flatMap((id) => Library.get(id)!.objects.map((o) => o.typeId)));
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
    expect(Library.get("winter_camp")!.objects.some((o) => o.typeId === "campfire")).toBe(true);
    expect(Library.get("winter_lake")!.objects.filter((o) => o.typeId === "thin_ice").length).toBeGreaterThan(0);
    expect(Library.get("winter_lake")!.cells.flat().filter((c) => c === "ice").length).toBeGreaterThan(30);
    expect(Library.get("winter_cache")!.edges.filter((e) => e.type === "door")).toHaveLength(1);
    expect(rooms.map((id) => [Library.BY_ID[id].name, Library.BY_ID[id].group, Library.BY_ID[id].w, Library.BY_ID[id].h])).toEqual([["Snowbound camp", "Outdoors", 9, 8], ["Fishing lake", "Outdoors", 9, 7], ["Frozen cache", "Outdoors", 7, 6]]);
    expect(Library.validate()).toEqual([]);
  });

  it("holds no piece that belongs to one other setting alone, so the search shows the rooms for the tundra", () => {
    for (const id of rooms) {
      const homes = new Set(Library.get(id)!.objects.map((o) => CATALOG_BY_ID[o.typeId].settings).filter((s) => s.length === 1 && s[0] !== "*").map((s) => s[0]));
      expect([...homes], id).toEqual(["tundra"]);
    }
  });

  it.each([0, 1, 2, 3])("joins the camp and the lake along nine open squares (%i quarter turns)", (turns) => {
    const { L, at } = joined(turns);
    const world = (id: "winter_camp" | "winter_lake") => { const r = at.find((q) => q.id === id)!; return openSide(id, turns).map(([x, y]) => [x + r.x + 1, y + r.y + 1]); };
    const camp = world("winter_camp"), lake = world("winter_lake"), nav = buildNav(L);
    camp.forEach(([x, y], i) => {
      const [u, v] = lake[i];
      expect(Math.abs(x - u) + Math.abs(y - v), "square " + i + " of the camp meets square " + i + " of the lake").toBe(1);
      expect(canStand(nav, x + 0.5, y + 0.5), key(x, y)).toBe(true);
      expect([0.25, 0.5, 0.75, 1].every((s) => canStand(nav, x + 0.5 + (u - x) * s, y + 0.5 + (v - y) * s)), "step " + i).toBe(true);
    });
  });

  it.each([0, 1, 2, 3])("can be walked through from the camp into the lake and through the door into the cache (%i quarter turns)", (turns) => {
    const { L, at } = joined(turns), camp = at.find((r) => r.id === "winter_camp")!;
    const [x, y] = openSide("winter_camp", turns)[4];
    const { reached, free } = reachable(L, [x + camp.x + 1, y + camp.y + 1]);
    expect(reached).toEqual(free);
    expect(free.length).toBeGreaterThan(9 * 8 + 9 * 7); // more squares than the camp and the lake together have, less their pieces
  });

  it.each([0, 1, 2, 3])("leads from the way in to every free square of each room on its own (%i quarter turns)", (turns) => {
    for (const id of ["winter_camp", "winter_lake"] as const) for (const [x, y] of openSide(id, turns)) {
      const pf = Library.get(id, turns)!, L = Model.makeMap({ settingId: "tundra", width: pf.w + 2, height: pf.h + 2 }).levels[0];
      L.cells.forEach((row) => row.fill(null));
      pf.cells.forEach((row, j) => row.forEach((c, i) => { if (c) L.cells[j + 1][i + 1] = Model.makeCell(c); }));
      for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
      const { reached, free } = reachable(L, [x + 1, y + 1]);
      expect(reached, id + " from " + key(x, y)).toEqual(free);
    }
    const pf = Library.get("winter_cache", turns)!, L = Model.makeMap({ settingId: "tundra", width: pf.w + 2, height: pf.h + 2 }).levels[0];
    L.cells.forEach((row) => row.fill(null));
    pf.cells.forEach((row, j) => row.forEach((c, i) => { if (c) L.cells[j + 1][i + 1] = Model.makeCell(c); }));
    for (const e of pf.edges) Model.setEdge(L, e.x + 1, e.y + 1, e.side, e);
    for (const o of pf.objects) L.objects.push({ ...o, x: o.x + 1, y: o.y + 1 });
    const [x, y] = inside(turns), { reached, free } = reachable(L, [x + 1, y + 1]);
    expect(reached, "winter_cache").toEqual(free);
  });

  // The racks, the woodpiles and the traveller have their backs to a wall. In the camp the windbreaks have their backs to the edge and face the fire.
  it("stands the cache's pieces against its walls and turns the camp's windbreaks to the fire", () => {
    const cache = Library.get("winter_cache")!;
    for (const o of cache.objects.filter((q) => CATALOG_BY_ID[q.typeId].blocksMovement)) {
      const across = o.rotation % 180 !== 0, w = across ? o.h : o.w, h = across ? o.w : o.h;
      expect(o.y === 0 || o.x === 0 || o.x + w === cache.w || o.y + h === cache.h, o.typeId + " at " + o.x + "," + o.y).toBe(true);
    }
    expect(Library.get("winter_camp")!.objects.filter((o) => o.typeId === "snow_wall").map((o) => [o.x, o.rotation])).toEqual([[0, 270], [8, 90]]);
  });
});
