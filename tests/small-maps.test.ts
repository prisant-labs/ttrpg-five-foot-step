import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Generators, buildNav, canStand, serialize, type GenOptions, type GridMap } from "../src/core";

/**
 * Small maps that used to break a rule (issue #38, generator version 2).
 *
 * The map sweep (tests/map-sweep.test.ts) found four kinds of broken small map. The generators now repair a
 * finished map that breaks a rule, after every random draw, so a map that kept the rules is unchanged. Each
 * describe block below asserts one rule on the seeds and sizes that broke it before, and one more block checks a few
 * larger maps that broke the same rules. The last block pins a few
 * small maps that were fine before, so a repair that starts touching good maps fails here by name.
 */

const SEEDS = ["sweep-a", "sweep-b", "sweep-c"];
const SMALL = [5, 6, 7, 8];
const map = (setting: string, seed: string, opts: GenOptions) => Generators.newMap(setting, seed, opts);
const starts = (m: GridMap) => m.levels.flatMap((L) => L.objects.filter((o) => o.typeId === "player_start").map((o) => ({ L, o })));
/** Indexes of the levels a walker can reach from the player start's level through linked connectors. */
function reachable(m: GridMap): Set<number> {
  const first = m.levels.findIndex((L) => L.objects.some((o) => o.typeId === "player_start")), seen = new Set([first]), todo = [first];
  while (todo.length) for (const o of m.levels[todo.pop()!].objects) {
    const j = m.levels.findIndex((L) => L.id === o.props.linkedLevelId);
    if (j >= 0 && !seen.has(j)) { seen.add(j); todo.push(j); }
  }
  return seen;
}

describe("small maps: one player start you can stand on", () => {
  // Natural, ice and fungal caves at 5 to 7 squares had no floor at all; dwarven, mine and elven had floor but no free cell was chosen.
  for (const setting of ["cavern", "icecave", "grotto", "mine", "dwarven", "elven"]) {
    it(`${setting}: every level count at 5 to 8 squares`, () => {
      for (const levels of Generators.levelChoices(setting)) for (const n of SMALL) for (const seed of SEEDS) {
        const m = map(setting, seed, { levels, width: n, height: n }), s = starts(m), key = `${setting} ${levels} ${n}x${n} ${seed}`;
        expect(s.length, key).toBe(1);
        expect(canStand(buildNav(s[0].L), s[0].o.x + 0.5, s[0].o.y + 0.5), key).toBe(true);
      }
    });
  }
  it("a 5 by 5 fungal grotto that came out solid rock gets a chamber with the start in its middle", () => {
    const m = map("grotto", "sweep-a", { levels: 1, width: 5, height: 5 }), L = m.levels[0];
    expect(L.cells.flat().filter(Boolean).length).toBe(9);
    expect(starts(m).map(({ o }) => [o.x, o.y])).toEqual([[2, 2]]);
  });
  it("a carved first cave level is joined to the level below when that level has room", () => {
    const m = map("cavern", "sweep-b", { levels: 2, width: 5, height: 5 });
    expect(reachable(m).size).toBe(2);
  });
});

describe("small maps: villages, towns and cities have the levels asked for", () => {
  for (const setting of ["village", "town", "city"]) {
    it(`${setting}: 2 and 3 levels at 5 to 8 and 12 squares, each one reachable`, () => {
      for (const levels of [2, 3]) for (const n of [...SMALL, 12]) for (const seed of SEEDS) {
        const m = map(setting, seed, { levels, width: n, height: n }), key = `${setting} ${levels} ${n}x${n} ${seed}`;
        expect(m.levels.length, key).toBe(levels);
        expect(m.levels.map((L) => Math.sign(L.elevation)), key).toEqual(levels === 3 ? [1, 0, -1] : [0, -1]);
        expect(reachable(m).size, key).toBe(levels);
      }
    });
  }
  it("a 5 by 5 town with three levels stacks a cellar and an upper floor on one 4 by 4 house", () => {
    const m = map("town", "sweep-a", { levels: 3, width: 5, height: 5 });
    expect(m.levels.map((L) => L.name)).toEqual(["Upper floors", "Street level", "Cellars"]);
    for (const L of [m.levels[0], m.levels[2]]) expect(L.cells.flat().filter(Boolean).length).toBe(16);
  });
});

describe("small maps: monster spawns on the road stand on the floor", () => {
  it("road at 5 to 8 squares, and the 12 by 12 and 40 by 12 maps that broke", () => {
    const sizes: [number, number][] = [...SMALL.map((n): [number, number] => [n, n]), [12, 12], [40, 12]];
    for (const levels of [1, 2]) for (const [width, height] of sizes) for (const seed of SEEDS) {
      const m = map("road", seed, { levels, width, height });
      for (const L of m.levels) for (const o of L.objects) expect(L.cells[o.y]?.[o.x], `road ${levels} ${width}x${height} ${seed}: ${o.typeId} at ${o.x},${o.y}`).toBeTruthy();
    }
  });
});

describe("small maps: an elven forest with its canopy", () => {
  // The canopy hangs from a ladder on the forest floor. When the ladder did not fit, generating the map crashed.
  it("generates where the ladder does not fit, and the canopy is still reachable", () => {
    for (const [width, height, seed] of [[9, 9, "gridwalk"], [8, 5, "gridwalk"], [10, 6, "hash-b"], [12, 5, "hash-c"], [16, 7, "gridwalk"]] as const) {
      const m = map("elven", seed, { levels: 2, width, height });
      expect(m.levels.map((L) => L.name), `${width}x${height} ${seed}`).toEqual(["Canopy", "Forest floor"]);
      expect(reachable(m).size, `${width}x${height} ${seed}`).toBe(2);
    }
  });
});

describe("larger maps that broke are repaired too", () => {
  // A wider check of 324,132 maps, sizes 5 to 30, found these nine broken maps of 21 and 22 squares on the short side.
  // On generator version 1 the villages and the city had too few levels, the roads had a monster spawn off the floor, and the elven map crashed.
  const CASES: [string, number, number, number, string][] = [
    ["village", 2, 22, 21, "attack-2"], ["village", 2, 21, 21, "attack-3"], ["village", 2, 24, 21, "attack-4"], ["city", 3, 21, 21, "attack-10"],
    ["road", 2, 26, 21, "attack-6"], ["road", 2, 30, 21, "attack-6"], ["road", 2, 27, 22, "attack-6"], ["road", 1, 27, 22, "attack-7"], ["elven", 2, 27, 22, "attack-2"],
  ];
  for (const [setting, levels, width, height, seed] of CASES) it(`${setting} ${levels} ${width}x${height} ${seed}: its levels, one start to stand on, every object on the floor`, () => {
    const m = map(setting, seed, { levels, width, height }), s = starts(m);
    expect(m.levels.length).toBe(levels);
    expect(s.length).toBe(1);
    expect(canStand(buildNav(s[0].L), s[0].o.x + 0.5, s[0].o.y + 0.5)).toBe(true);
    for (const L of m.levels) for (const o of L.objects) if (o.typeId !== "gangplank") expect(L.cells[o.y]?.[o.x], `${o.typeId} at ${o.x},${o.y}`).toBeTruthy();
    expect(reachable(m).size).toBe(levels);
  });
});

describe("small maps that kept the rules are unchanged", () => {
  // Hashes taken from generator version 1, before the repairs. Each map kept every sweep rule, so it must not change.
  const PINNED: [string, string, GenOptions, string][] = [
    ["grotto", "sweep-a", { levels: 1, width: 7, height: 7 }, "56158efda6b348e6"],
    ["cavern", "sweep-a", { levels: 2, width: 6, height: 6 }, "d8c740d5d6574d12"],
    ["mine", "sweep-a", { levels: 1, width: 7, height: 7 }, "53c71b94da5689a2"],
    ["dwarven", "sweep-a", { levels: 1, width: 7, height: 7 }, "94a1252bc86df226"],
    ["elven", "sweep-b", { levels: 1, width: 8, height: 8 }, "7087a0b2ad0c80d5"],
    ["road", "sweep-a", { levels: 1, width: 12, height: 12 }, "0bfcf8d555891eca"],
    ["town", "sweep-a", { levels: 2, width: 20, height: 20 }, "61f4a06282ff75d9"],
    ["village", "sweep-a", { levels: 3, width: 30, height: 30 }, "e3e6bfcafbf37e24"],
    ["city", "sweep-a", { levels: 2, width: 20, height: 20 }, "b5664f2589df4dec"],
    ["city", "sweep-a", { levels: 3, width: 9, height: 30 }, "2533c55b2fd884f2"],
  ];
  for (const [setting, seed, opts, hash] of PINNED) it(`${setting} ${opts.levels} ${opts.width}x${opts.height} ${seed}`, () => {
    expect(createHash("sha256").update(JSON.stringify(serialize(map(setting, seed, opts)))).digest("hex").slice(0, 16)).toBe(hash);
  });
});
