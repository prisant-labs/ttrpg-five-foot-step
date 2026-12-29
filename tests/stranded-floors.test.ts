// A party can walk from the start to every level of a generated map (issue #174, connect stranded floors). The walker below is this
// file's own: it shares only buildNav, the game's walk rules, with the repair in src/core/generators.ts, so the two can disagree.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildNav } from "../src/core/nav";
import { CATALOG_BY_ID, Generators, effSize, serialize, type GenOptions, type GridMap, type LinkParams } from "../src/core";

type Level = GridMap["levels"][number];
type Placed = Level["objects"][number];

/** The levels the party gets to, and the squares it can stand on there. It starts on the player start, opens every door and finds every
 *  secret door, is stopped by walls, drops and solid furniture, and takes a linked stair when it can stand on one of its squares. */
function party(map: GridMap): { reached: Set<number>; walked: Set<number>[] } {
  const covers = (o: Placed) => { const [w, h] = effSize(o); return Array.from({ length: w * h }, (_, i) => [o.x + (i % w), o.y + Math.floor(i / w)]); };
  const navs = map.levels.map((L) => buildNav({ ...L, edges: L.edges.filter((e) => e.type !== "door" && e.type !== "secret") }));
  const walked = map.levels.map(() => new Set<number>()), reached = new Set<number>();
  const queue: [number, number, number][] = [], taken = new Set<string>();
  const arrive = (level: number, o: Placed) => { reached.add(level); for (const [x, y] of covers(o)) queue.push([level, x, y]); };
  map.levels.forEach((L, i) => { const start = L.objects.find((o) => o.typeId === "player_start"); if (start && !reached.size) arrive(i, start); });
  for (let k = 0; k < queue.length; k++) {
    const [level, x, y] = queue[k], nav = navs[level], at = y * nav.w + x;
    if (x < 0 || y < 0 || x >= nav.w || y >= nav.h || walked[level].has(at) || !nav.floor[at] || nav.solid[at]) continue;
    walked[level].add(at);
    if (!nav.bn[at]) queue.push([level, x, y - 1]);
    if (!nav.bn[at + nav.w]) queue.push([level, x, y + 1]);
    if (!nav.bw[y * (nav.w + 1) + x]) queue.push([level, x - 1, y]);
    if (!nav.bw[y * (nav.w + 1) + x + 1]) queue.push([level, x + 1, y]);
    for (const o of map.levels[level].objects) {
      if (!o.props.linkedObjectId || taken.has(o.props.linkedObjectId) || !covers(o).some(([a, b]) => a === x && b === y)) continue;
      const to = map.levels.findIndex((L) => L.id === o.props.linkedLevelId), partner = map.levels[to]?.objects.find((q) => q.id === o.props.linkedObjectId);
      if (partner) { taken.add(partner.id); arrive(to, partner); }
    }
  }
  return { reached, walked };
}
/** The names of the levels the party cannot get to. */
function stranded(map: GridMap): string[] {
  const { reached } = party(map);
  return map.levels.filter((_, i) => !reached.has(i)).map((L) => L.name);
}

const make = (settingId: string, seed: string, width: number, height: number, levels: number, more: GenOptions = {}) =>
  Generators.newMap(settingId, seed, { width, height, levels, ...more });
const hash = (map: GridMap) => createHash("sha256").update(JSON.stringify(serialize(map))).digest("hex").slice(0, 16);
const sparse: GenOptions = { density: "sparse" };

/** Both ends of every linked pair point at each other. */
function checkConnectors(map: GridMap, where: string) {
  for (const L of map.levels) for (const o of L.objects.filter((q) => q.props.linkedObjectId)) {
    const other = map.levels.find((l) => l.id === o.props.linkedLevelId)?.objects.find((q) => q.id === o.props.linkedObjectId);
    expect(other?.props.linkedObjectId, where).toBe(o.id);
    expect(other?.props.linkedLevelId, where).toBe(L.id);
  }
}

/** Every square under a linked connector is floor, is not water, and holds nothing else. Only for a map whose linked connectors are all
 *  the repair's own: a generator may put its own stairs in shallows. */
function checkPlaces(map: GridMap, where: string) {
  const under = (o: Placed) => { const [w, h] = effSize(o); return Array.from({ length: w * h }, (_, i) => (o.x + (i % w)) + "," + (o.y + Math.floor(i / w))); };
  for (const L of map.levels) for (const o of L.objects.filter((q) => q.props.linkedObjectId)) {
    for (const square of under(o)) {
      const [x, y] = square.split(",").map(Number), cell = L.cells[y]?.[x];
      expect(cell, where + ": " + o.typeId + " is on floor").toBeTruthy();
      expect(["water", "shallows"], where + ": " + o.typeId + " is dry").not.toContain(cell?.terrainId);
      expect(L.objects.filter((q) => under(q).includes(square)).map((q) => q.typeId), where).toEqual([o.typeId]);
    }
  }
}

describe("stranded floors: the walker", () => {
  it("fails a level that has no linked stairs at all", () => {
    const map = make("dungeon", "gridwalk", 30, 30, 2);
    expect(stranded(map)).toEqual([]);
    for (const L of map.levels) L.objects = L.objects.filter((o) => !CATALOG_BY_ID[o.typeId].connector);
    expect(stranded(map)).toEqual([map.levels[1].name]);
  });
});

describe("stranded floors: maps named in the issue", () => {
  const cases: [string, string, number, number, number, GenOptions?][] = [
    ["elven", "post-repair-1924", 9, 19, 2],
    ["cove", "gridwalk", 7, 7, 2], ["cove", "gridwalk", 9, 9, 2], ["cove", "gridwalk", 10, 10, 2], ["cove", "gridwalk", 9, 9, 3],
    ["sky_island", "second-review", 10, 10, 2], ["sky_island", "v21", 40, 30, 2, { density: "busy" }],
    ["lair", "gridwalk", 40, 30, 3],
    ...["road", "river", "forest", "swamp"].flatMap((id) => [5, 8, 10].map((s): [string, string, number, number, number] => [id, "gridwalk", s, s, 2])),
    ["road", "sweep", 12, 12, 2], ["grotto", "gridwalk", 12, 12, 2, { density: "busy" }],
    ["village", "gridwalk", 12, 12, 3], ["village", "fingerprint-b", 12, 12, 3],
  ];
  it.each(cases)("%s %s %ix%i, %i levels", (id, seed, width, height, levels, more) => {
    const map = make(id, seed, width, height, levels, more);
    expect(map.levels).toHaveLength(levels);
    expect(stranded(map)).toEqual([]);
    checkConnectors(map, id);
  });
});

describe("stranded floors: where the new stairs go", () => {
  // none of these had a linked connector before, so every one they have now is the repair's
  const cases: [string, string, number, number, number][] = [
    ["elven", "post-repair-1924", 9, 19, 2], ["cove", "gridwalk", 7, 7, 2], ["cove", "gridwalk", 9, 9, 3], ["road", "sweep", 12, 12, 2],
    ["road", "gridwalk", 5, 5, 2], ["river", "gridwalk", 8, 8, 2], ["forest", "gridwalk", 5, 5, 2], ["swamp", "gridwalk", 10, 10, 2], ["grotto", "gridwalk", 7, 7, 2],
  ];
  it.each(cases)("%s %s %ix%i: on dry floor with nothing else there", (id, seed, width, height, levels) => {
    const map = make(id, seed, width, height, levels);
    expect(map.levels.flatMap((L) => L.objects).filter((o) => o.props.linkedObjectId).length).toBeGreaterThan(0);
    checkPlaces(map, id);
  });
});

describe("stranded floors: each kind of break", () => {
  const cases: [string, string, string, number, number, number][] = [
    ["a lower floor of solid rock", "road", "fingerprint-b", 9, 9, 2],
    ["no room for the stairs", "forest", "gridwalk", 9, 9, 2],
    ["stairs shut in by furniture", "cavern", "fingerprint-b", 9, 9, 2],
    ["stairs walled in", "dwarven", "sweep-a", 12, 12, 2],
    ["stairs beyond empty ground", "mine", "sweep-a", 5, 60, 2],
    ["a floor reached only through a stranded one", "cavern", "gridwalk", 9, 9, 3],
    ["a floor with no dry square", "grotto", "gridwalk", 7, 7, 2],
  ];
  it.each(cases)("%s: %s %s", (_, id, seed, width, height, levels) => {
    const map = make(id, seed, width, height, levels, sparse);
    expect(stranded(map)).toEqual([]);
    checkConnectors(map, id);
  });
});

describe("stranded floors: room to stand on a floor the repair reaches", () => {
  // the party used to arrive on each of these floors and stand on one square of it, with nothing but ordinary furniture round it
  const cases: [string, string, number, number, number, string, GenOptions?][] = [
    ["road", "7f3a", 9, 9, 2, "Caves below"],
    ["lair", "attack-1", 30, 8, 2, "Lower warrens"],
    ["tavern", "42", 33, 33, 3, "Smugglers' tunnel", { density: "busy", hazards: "many" }],
  ];
  it.each(cases)("%s %s %ix%i, %i levels: %s", (id, seed, width, height, levels, name, more) => {
    const map = make(id, seed, width, height, levels, more), i = map.levels.findIndex((L) => L.name === name);
    expect(stranded(map)).toEqual([]);
    expect(map.levels[i].cells.flat().filter(Boolean).length).toBeGreaterThanOrEqual(12);
    expect(party(map).walked[i].size).toBeGreaterThanOrEqual(6);
    checkConnectors(map, id);
  });
});

describe("stranded floors: a start walled into one square", () => {
  it("digs a square beside the start, the same one at every density and hazard level", () => {
    const plans = new Set<string>();
    for (const density of ["sparse", "normal", "busy"] as const) for (const hazards of ["none", "normal", "many"] as const) {
      const map = make("dwarven", "attack-1", 18, 14, 3, { density, hazards });
      expect(stranded(map), density + " " + hazards).toEqual([]);
      checkConnectors(map, density + " " + hazards);
      plans.add(JSON.stringify(map.levels.map((L) => [L.cells, L.edges])));
    }
    expect(plans.size).toBe(1);
  });
});

describe("stranded floors: a level whose only dry square holds a ladder", () => {
  /** The map at all nine density and hazard pairs. Every one of them must have the same floor plan. */
  const nine = (id: string, seed: string, width: number, height: number) => {
    const maps = (["sparse", "normal", "busy"] as const).flatMap((density) => (["none", "normal", "many"] as const).map((hazards) => make(id, seed, width, height, 3, { density, hazards })));
    expect(new Set(maps.map((map) => JSON.stringify(map.levels.map((L) => [L.cells, L.edges])))).size, id + " " + seed).toBe(1);
    return maps;
  };
  it.each([["p5-tiny-1", 7], ["p5-why-1", 8]] as const)("gets another one, so the third level is linked too: grotto %s", (seed, size) => {
    const maps = nine("grotto", seed, size, size);
    for (const map of maps) {
      expect(stranded(map)).toEqual([]);
      checkConnectors(map, seed);
      checkPlaces(map, seed);
    }
    expect(Generators.recoverLink(maps[0]), "its share link is still found").toMatchObject({ seed, width: size, height: size, levels: 3, density: "sparse" });
  }, 30_000); // agreeing on a dig builds all nine pairs again, for every map here
  // Counting a ladder's square as taken from the first dig on gives these two a different floor plan at different densities. Then nothing
  // may dig at all, and maps that worked break. The hashes are of the maps made before a second dig was possible.
  it.each([
    ["cove", "aa18", 5, 9, "af13dec0108e4ec9 af13dec0108e4ec9 8e42d49e118697fa d449ff907acd0a20 d449ff907acd0a20 d449ff907acd0a20 d449ff907acd0a20 d449ff907acd0a20 d449ff907acd0a20"],
    ["grotto", "bb141", 7, 7, "e10072c983962840 e10072c983962840 fb01c5c16b3971fd 3fbbae120239f6c7 3fbbae120239f6c7 d07a453db592888e 17f8191467981b95 17f8191467981b95 7f8d15348c76355b"],
  ] as [string, string, number, number, string][])("never costs a map the digs it had: %s %s", (id, seed, width, height, before) => {
    expect(nine(id, seed, width, height).map(hash).join(" ")).toBe(before);
  });
});

describe("stranded floors: what the repair leaves alone", () => {
  // These are the hashes of the maps made before the repair existed. A secret door is a way in, so the first two are not broken.
  it.each([
    ["dungeon", "gridwalk", 40, 30, 2, "608de07ce58dd439"],
    ["crypt", "sweep", 40, 30, 2, "d8b07284c5f49f68"],
  ])("a map whose stairs are behind a secret door is unchanged: %s %s", (id, seed, width, height, levels, before) => {
    const map = make(id, seed, width, height, levels);
    expect(hash(map)).toBe(before);
    for (const L of map.levels) L.edges = L.edges.map((e) => (e.type === "secret" ? { ...e, type: "wall" as const } : e));
    expect(stranded(map), "the way down is through a secret door").not.toEqual([]);
  });

  it.each([
    ["dungeon", "gridwalk", 30, 30, 2, {}, "f4e60ffd4dbf2411"],
    ["village", "sweep", 12, 12, 3, {}, "5f3960252d736ad1"],
    ["sky_island", "v21", 40, 30, 2, { density: "busy" }, "0ce1594b64b6bd86"],
    ["forest", "gridwalk", 10, 10, 2, {}, "6b0545db7a57c08f"],
    ["icecave", "gridwalk", 9, 9, 2, {}, "655fd8ed2fa24ba9"], // the party can stand on two squares of its lower floor, and that is not a break
  ] as [string, string, number, number, number, GenOptions, string][])("a working map is unchanged: %s %s %ix%i", (id, seed, width, height, levels, more, before) => {
    expect(hash(make(id, seed, width, height, levels, more))).toBe(before);
  });

  it("keeps the statues that stand in the only way, and links a new stair this side of them", () => {
    const map = make("tower", "gridwalk", 9, 9, 2, sparse);
    expect(stranded(map)).toEqual([]);
    const ground = map.levels.find((L) => L.objects.some((o) => o.typeId === "player_start"))!;
    expect(ground.objects.filter((o) => o.typeId === "statue")).toHaveLength(2);
    // take the added stairs and ladders out again, and every solid thing but the statues: the spiral stair is still shut off
    for (const L of map.levels) L.objects = L.objects.filter((o) => o.typeId === "spiral_stairs" || o.typeId === "statue" || (!CATALOG_BY_ID[o.typeId].connector && !CATALOG_BY_ID[o.typeId].blocksMovement));
    expect(stranded(map)).not.toEqual([]);
  });

  it("names only objects that are in the catalog", () => {
    expect(Generators.KEPT_PIECES.filter((id) => !CATALOG_BY_ID[id])).toEqual([]); // a misspelled id would protect nothing
  });
  it("keeps a rowboat, and finds the party another way", () => {
    const map = Generators.newMap("swamp", "t3", { width: 30, height: 30, levels: 2, density: "normal", hazards: "normal" });
    expect(map.levels[0].objects.filter((o) => o.typeId === "rowboat")).toHaveLength(2); // main has the same two
    expect(party(map).reached.size).toBe(2);
  });
  it("keeps the loot that stands in the way", () => {
    const map = make("village", "gridwalk", 6, 6, 3);
    expect(stranded(map)).toEqual([]);
    const count = (typeId: string) => map.levels.flatMap((L) => L.objects).filter((o) => o.typeId === typeId).length;
    expect([count("chest"), count("market_stall")]).toEqual([3, 1]);
  });

  it("gives a map one floor plan at every density and hazard level, whether or not it digs a square", () => {
    for (const [id, seed, size] of [["grotto", "gridwalk", 7], ["grotto", "old keep", 8], ["ruins", "v21", 5]] as const) {
      const plans = new Set<string>();
      for (const density of ["sparse", "normal", "busy"] as const) for (const hazards of ["none", "normal", "many"] as const)
        plans.add(JSON.stringify(make(id, seed, size, id === "ruins" ? 60 : size, 2, { density, hazards }).levels.map((L) => [L.cells, L.edges])));
      expect(plans.size, id + " " + seed).toBe(1);
    }
  });
});

describe("stranded floors: share links", () => {
  const link = (v: string, settingId: string, seed: string, size: number, levels: number) => {
    const p: LinkParams = { settingId, seed, width: size, height: size, levels, density: "normal", hazards: "normal" };
    const r = Generators.decodeLink(Generators.encodeLink(p)!.replace(/^v=\d+/, "v=" + v));
    if (!r.ok) throw new Error(r.reason);
    return r.versionMatches;
  };
  it("warns on a version 2 link only when the repair changed its map", () => {
    expect(link("2", "cove", "gridwalk", 9, 2), "repaired").toBe(false);
    expect(link("2", "dungeon", "gridwalk", 30, 2), "a map that already worked").toBe(true);
    expect(link("2", "cove", "gridwalk", 9, 1), "one level").toBe(true);
  });
  it("never warns on a link of this version", () => {
    expect(link("3", "cove", "gridwalk", 9, 2)).toBe(true);
    expect(link("3", "dungeon", "gridwalk", 30, 2)).toBe(true);
  });
  it("still warns on every older or unknown version", () => {
    for (const v of ["0", "1", "4"]) for (const levels of [1, 2]) expect(link(v, "dungeon", "gridwalk", 30, levels), v).toBe(false);
  });
});
