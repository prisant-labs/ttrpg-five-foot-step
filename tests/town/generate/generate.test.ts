import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateTown, settleChoices, fitsTogether, REASONS, SIZES, WATER_CHOICES } from "../../../src/town/generate";
import type { TownWishes } from "../../../src/town/generate";
import { FAMILY, INN_FIRST, INN_LAST, RIVERS, TOWN_FIRST, TOWN_LAST, makeNamer } from "../../../src/town/generate/names";
import { loadTown, saveTown, buildScene, BUILDINGS, OBJECTS } from "../../../src/town/core";
import { lineLength, nearest, polyBounds, roundLine } from "../../../src/town/core/geometry";
import published from "./published-names.json";
import { checkTown } from "./rules";
import { EVERY, missing, wishesOf } from "./wishes";

const make = (seed: string | number, wishes: TownWishes = {}) => saveTown(generateTown(seed, wishes).town);

describe("a generated town is the same every time", { timeout: 120_000 }, () => {
  it("gives the same text for the same seed and choices, whatever was made in between", () => {
    const first = [0, 40, 100, 1003, 1006].map((i) => make(`same-${i}`, wishesOf(i)));
    make("another", { size: "town" });
    expect([1006, 1003, 100, 40, 0].map((i) => make(`same-${i}`, wishesOf(i))).reverse()).toEqual(first);
  });

  it("gives another town for another seed", () => {
    expect(new Set(Array.from({ length: 12 }, (_, i) => make(`other-${i}`, { size: "hamlet" }))).size).toBe(12);
  });

  it("gives another town for another emoji", () => {
    const words = [..."\u{1F409}\u{1F432}\u{1F3F0}\u{1F984}\u{1F600}\u{1F608}\u{1F480}\u{1F47B}"];
    expect(new Set(words.map((word) => make(word, { size: "hamlet", reason: "crossing", water: "dry", farmland: 40 }))).size).toBe(8);
  });

  it("takes a number for a seed, and treats it as its text", () => expect(make(42, { size: "hamlet" })).toBe(make("42", { size: "hamlet" })));

  it("gives for a surprise the town that the same choices made by hand give", () => {
    for (const seed of ["open-1", "open-2", "open-3", "open-4"]) {
      const { town, choices } = generateTown(seed, { size: "hamlet", reason: "surprise", water: "surprise", farmland: "surprise" });
      expect(make(seed, choices)).toBe(saveTown(town));
    }
  });
});

describe("the choices", { timeout: 120_000 }, () => {
  it("covers every way to fill them in", () => expect(EVERY.length).toBe(3 * 5 * 4 * 2 * 2));

  it("keeps what was asked for, except a harbour on dry land, which gets water", () => {
    for (const wishes of EVERY) {
      const c = settleChoices("asked", { ...wishes, farmland: 12 });
      expect(c.farmland).toBe(12);
      for (const k of ["size", "reason", "walls", "layout"] as const) expect(c[k]).toBe(wishes[k]);
      if (fitsTogether(c.reason, wishes.water as never)) expect(c.water).toBe(wishes.water);
      else expect(["river", "coast", "pond"]).toContain(c.water);
    }
  });

  it("never picks a harbour when dry land was asked for", () => {
    for (let i = 0; i < 400; i++) expect(settleChoices(i, { water: "dry" }).reason).not.toBe("harbour");
  });

  it("picks every size, reason and water when all is left open", () => {
    const seen = Array.from({ length: 600 }, (_, i) => settleChoices(`any-${i}`));
    for (const [key, rows] of [["size", SIZES], ["reason", REASONS], ["water", WATER_CHOICES]] as const) expect(new Set(seen.map((c) => c[key])).size).toBe(rows.length);
  });

  it("brings farmland that is out of range, or not a number, back into range", () => {
    expect(settleChoices("f", { farmland: -5 }).farmland).toBe(0);
    expect(settleChoices("f", { farmland: 900 }).farmland).toBe(100);
    expect(settleChoices("f", { farmland: Number.NaN }).farmland).toBe(0);
  });

  it("gives more fields for more farmland", () => {
    const land = (farmland: number) => {
      let sum = 0;
      for (let i = 0; i < 8; i++) for (const f of buildScene(loadTown(make(`farm-${i}`, { size: "village", water: "river", farmland }))).fields) sum += area(f.area);
      return sum;
    };
    // every part of the slider does something, up to what the land has room for
    const [none, little, some, more, much] = [0, 25, 50, 75, 100].map(land);
    expect(little).toBeGreaterThan(none * 2);
    expect(some).toBeGreaterThan(little * 1.25);
    expect(more).toBeGreaterThan(some * 1.15);
    expect(much).toBeGreaterThan(more * 1.05);
  });
});

describe("the farmland slider", { timeout: 120_000 }, () => {
  const places: TownWishes[] = [
    { size: "village", reason: "crossing", water: "river", walls: "none", layout: "winding" }, { size: "hamlet", reason: "mill", water: "river" }, { size: "village", reason: "market", water: "dry", layout: "planned" },
    { size: "town", reason: "harbour", water: "coast", walls: "walls" }, { size: "village", reason: "mine", water: "pond" },
  ];

  it("leaves every building, square, green and street of the town where it was, and at most trims the loose end of a farm lane", () => {
    let more = 0;
    places.forEach((wishes, i) => { for (const seed of [`slide-${i}`, `slide-${i + 10}`, `slide-${i + 20}`]) {
      const at = (farmland: number) => { const { town } = generateTown(seed, { ...wishes, farmland }), called = (id: string) => town.names.find((n) => n.of === id)?.text ?? ""; return { town, name: town.name, buildings: town.buildings.map((b) => JSON.stringify([b, called(b.id)])), squares: town.fields.filter((f) => f.crop === "square" || (f.crop === "meadow" && called(f.id))).map((f) => JSON.stringify(f.shape)), roads: town.roads.map((r) => `${r.id} ${r.kind} ${called(r.id)}`) }; };
      const few = at(20);
      for (const farmland of [0, 60, 66, 100]) {
        const now = at(farmland);
        // more farmland may add lanes and a farm, at the end of the lists. It moves and renames nothing
        const [less, most] = farmland < 20 ? [now, few] : [few, now];
        expect(most.name).toBe(less.name); expect(most.buildings.slice(0, less.buildings.length), `${seed}, ${farmland}`).toEqual(less.buildings);
        expect(most.squares).toEqual(less.squares); expect(most.roads.slice(0, less.roads.length)).toEqual(less.roads);
        less.town.roads.forEach((road, k) => {
          const now = most.town.roads[k]; if (JSON.stringify(road) === JSON.stringify(now)) return;
          // a farm lane ends at the last field that it serves, so its loose end moves along its own course. The end that joins another road stays
          const [a, b] = [roundLine(road.line, 4), roundLine(now.line, 4)], [short, long] = a.length < b.length ? [a, b] : [b, a], far = (i: number) => Math.hypot(a.at(i)![0] - b.at(i)![0], a.at(i)![1] - b.at(i)![1]), loose = far(0) > far(-1) ? 0 : -1, who = `${seed}, ${farmland}, ${road.id} ${less.roads[k]}`;
          expect(road.kind, who).toBe("lane"); expect(Math.min(far(0), far(-1)), who).toBeLessThan(0.2);
          expect(Math.max(...short.map(([x, y]) => nearest(long, x, y).d)), who).toBeLessThan(2);
          for (const other of [less, most]) { const e = other.town.roads[k].line.at(loose)!; for (const r of other.town.roads) if (r.id !== road.id) expect(nearest(roundLine(r.line, 4), e[0], e[1]).d, `${who} joins ${r.id} there`).toBeGreaterThan(3); }
        });
        if (farmland === 100) more += most.roads.length - less.roads.length;
      }
    } });
    expect(more).toBeGreaterThan(10);
  });

  it("does not make a shrine come and go", () => {
    // in each of these a shrine once stood at the end of a lane, until a field took its place
    for (const [seed, wishes] of [["old oak s6", { size: "hamlet", reason: "mine", water: "river" }], ["old oak s13", { size: "village", reason: "mill", water: "river" }], ["old oak s49", { size: "village", reason: "harbour", water: "dry" }]] as [string, TownWishes][])
      expect(new Set([0, 30, 60, 100].map((farmland) => JSON.stringify(generateTown(seed, { ...wishes, farmland }).town.objects.filter((o) => o.kind === "shrine").map((o) => [o.x, o.y])))).size, seed).toBe(1);
  });
});

describe("what a town is made of", { timeout: 120_000 }, () => {
  const towns = Array.from({ length: 24 }, (_, i) => generateTown(`made-${i}`, { size: "village", reason: REASONS[i % 5].id }));

  it("does not dig every mine to one plan", () => {
    const plans = Array.from({ length: 12 }, (_, i) => generateTown(`dig-${i}`, { size: "village", reason: "mine", water: "dry", walls: "none" }).town).map((t) => {
      const mine = t.fields.find((f) => f.id === t.names.find((n) => / Mine$/.test(n.text))!.of)!, box = polyBounds((mine.shape as { points: [number, number][] }).points), [w, h] = [box[2] - box[0], box[3] - box[1]], hoists = t.objects.filter((o) => o.kind === "crane").length;
      return hoists > 1 ? "two pits" : area((mine.shape as { points: [number, number][] }).points) > 3600 || Math.abs(w - h) < 14 ? "round" : "long";
    });
    expect(new Set(plans).size, plans.join(", ")).toBe(3);
  });

  it("has shops with names in nearly every village, and four of them in a small town", () => {
    const named = ({ town }: (typeof towns)[number]) => town.buildings.filter((b) => b.kind === "shop" && town.names.some((n) => n.of === b.id)).length;
    expect(towns.filter((t) => named(t) > 0).length, towns.map(named).join(" ")).toBeGreaterThan(20);
    expect([0, 1, 2, 3].map((i) => named(generateTown(`shops-${i}`, { size: "town" })))).toEqual([4, 4, 4, 4]);
  });

  it("has a house, a field, another road or something to see at the end of every lane", () => {
    const seen = new Set(["woodpile", "log", "haystack", "beehives", "sheepfold", "shrine", "stone-circle", "watchtower", "standing-stone", "crane"]), bare: string[] = []; let ends = 0;
    for (const { town } of towns) {
      const [W, H] = town.size, scene = buildScene(town), by = (ring: [number, number][], x: number, y: number) => nearest(ring.concat([ring[0]]), x, y).d;
      for (const r of scene.roads.roads) for (const [x, y] of [r.line[0], r.line.at(-1)!]) {
        if (x < 14 || y < 14 || x > W - 14 || y > H - 14 || scene.roads.roads.some((o) => o !== r && nearest(o.line, x, y).d < o.hw + 3)) continue;
        ends++;
        if (!town.buildings.some((b) => Math.hypot(b.x - x, b.y - y) < 45 + b.length / 2) && !town.objects.some((o) => seen.has(o.kind) && Math.hypot(o.x - x, o.y - y) < 45) && !scene.fields.some((f) => by(f.area, x, y) < 30) && !scene.squares.some((f) => by(f.area, x, y) < 12)) bare.push(`${town.name}, ${r.id}`);
      }
    }
    expect(ends).toBeGreaterThan(40);
    expect(bare).toEqual([]);
  });

  it("has a main road that leaves the map at both ends, also where the shore or a brook lies across its way", () => {
    // three towns by the sea whose road once stopped among the houses. The sweep holds every town to the same rule
    for (const [seed, wishes] of [["far 4340", { size: "village", reason: "harbour", water: "coast", walls: "none", layout: "winding" }], ["gable 151", { size: "village", reason: "mill", water: "coast", walls: "walls", layout: "winding", farmland: 0 }], ["salt 135", { size: "village", reason: "market", water: "coast", walls: "walls", layout: "winding", farmland: 35 }]] as [string, TownWishes][])
      expect(checkTown(make(seed, wishes)).problems, seed).toEqual([]);
  });

  it("cuts no lane down to a stub that is shorter than its own name", () => {
    const { town } = generateTown("evening 193", { size: "town", reason: "mine", water: "river", walls: "none", layout: "winding", farmland: 0 }), called = new Map(town.names.map((n) => [n.of, n.text]));
    for (const name of ["Cow Lane", "Long Lane"]) expect(lineLength(roundLine(town.roads.find((r) => called.get(r.id) === name)!.line, 4)), name).toBeGreaterThan(70);
  });

  it("has no door that opens against the wall of the graveyard", () => {
    // two villages where a cottage did. The sweep holds every town to the same rule
    for (const [seed, wishes] of [["old oak 61", { size: "village", reason: "mine", water: "pond", walls: "walls", layout: "planned" }], ["salt 64", { size: "village", reason: "mill", water: "pond", walls: "walls", layout: "planned", farmland: 0 }]] as [string, TownWishes][])
      expect(checkTown(make(seed, wishes)).problems, seed).toEqual([]);
  });

  it("opens without a notice, and holds only kinds that the editor has", () => {
    for (const { town, choices } of towns) {
      expect(missing(town, choices)).toEqual([]);
      expect(loadTown(saveTown(town))).toEqual(town);
      for (const o of town.objects) expect(OBJECTS[o.kind], o.kind).toBeDefined();
      for (const b of town.buildings) expect(BUILDINGS[b.kind], b.kind).toBeDefined();
    }
  });
});

describe("the names", { timeout: 120_000 }, () => {
  const plain = (s: string) => s.toLowerCase().replace(/^the |^river /, "").replace(/[^a-z]/g, ""), hash = (s: string) => createHash("sha256").update("published:" + plain(s)).digest("hex").slice(0, 16), refused = new Set(published.hashes);
  const ends = [...Object.values(TOWN_LAST).flat(), "wick", "ton"];

  it("can make no name of a published town, inn or river", () => {
    const all = [
      ...TOWN_FIRST.flatMap((a) => ends.map((b) => a + b)), ...RIVERS, ...FAMILY,
      ...INN_LAST.flatMap((b) => [...INN_FIRST.map((a) => `The ${a} ${b}`), ...INN_LAST.map((a) => `The ${a} & ${b}`)]),
    ];
    expect(refused.size).toBeGreaterThan(150);
    expect(all.filter((n) => refused.has(hash(n)))).toEqual([]);
  });

  it("gives none of them to a brook, a sea, a temple, a shop, a street or a road either", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2500; i++) {
      const n = makeNamer(`every-${i}`, REASONS[i % 5].id, "river");
      for (const say of Object.values(n)) for (let k = 0; k < 2; k++) seen.add(typeof say === "function" ? say() : say);
    }
    expect(seen.size).toBeGreaterThan(3000);
    // a road, a farm or a mill is named after a place or a family, so the name is also looked up without its last word
    expect([...seen].filter((n) => refused.has(hash(n)) || refused.has(hash(n.replace(/ \S+$/, ""))))).toEqual([]);
  });

  it("gives no two towns of one word the same name, up to 48 of them side by side", () => {
    // the seeds are the ones that the New town window makes of a word (seedFor in src/town/ui/wishes.ts)
    for (let word = 0; word < 60; word++) for (const wishes of [{}, { reason: "mill" }, { reason: "crossing", water: "dry" }, { size: "hamlet", water: "coast" }] as TownWishes[]) {
      const names = Array.from({ length: 48 }, (_, i) => { const seed = `old mill ${word} ${i + 1}`, c = settleChoices(seed, wishes); return makeNamer(seed, c.reason, c.water).town; });
      expect(new Set(names).size, `old mill ${word}: ${names.filter((n, i) => names.indexOf(n) !== i).join(", ")}`).toBe(48);
    }
    expect(generateTown("old mill 3", { size: "hamlet" }).town.name).toBe(makeNamer("old mill 3", settleChoices("old mill 3", { size: "hamlet" }).reason, settleChoices("old mill 3", { size: "hamlet" }).water).town);
  });

  it("takes a seed that ends in a number of any length", () => {
    const name = (n: string) => makeNamer(`x ${n}`, "mill", "river").town;
    for (const long of [16, 309, 5000]) expect(new Set([1, 2, 3, 4].map((last) => name("9".repeat(long) + last))).size, `${long} digits`).toBe(4);
    expect(generateTown("x " + "9".repeat(309), { size: "hamlet" }).town.name).toBe(name("9".repeat(309)));
  });

  it("does not begin two streets or lanes, or two roads, of a town with one word, nor a road like the town itself", () => {
    const first = (n: string) => TOWN_FIRST.filter((w) => n.startsWith(w)).sort((a, b) => b.length - a.length)[0];
    for (let i = 0; i < 200; i++) {
      const n = makeNamer(i % 2 ? `lanes ${i}` : `lanes-${i}-`, REASONS[i % 5].id, "river"), some = (count: number, say: () => string) => Array.from({ length: count }, say);
      const lanes = [i % 4 < 2 ? n.known("Bridge Street") : n.highStreet(), n.known("Mill Lane"), n.bridgeLane(), ...some(14, n.street), ...some(8, n.farmLane)].map((t) => t.split(" ")[0]), roads = [n.town, ...some(7, n.awayRoad)].map(first);
      expect(new Set(lanes).size, lanes.join(", ")).toBe(lanes.length);
      expect(new Set(roads).size, roads.join(", ")).toBe(roads.length);
    }
  });

  it("does not give one word to two inns, or one trade to two shops, of a town", () => {
    for (let i = 0; i < 60; i++) {
      const n = makeNamer(`names-${i}`, "market", "dry"), inns = [n.inn(), n.inn(), n.inn()].flatMap((t) => t.replace(/^The /, "").split(/ & | /)), trades = [n.shop(), n.shop(), n.shop(), n.shop()].map((t) => t.replace(/^\S+ /, ""));
      expect(new Set(inns).size, inns.join(", ")).toBe(inns.length);
      expect(new Set(trades).size, trades.join(", ")).toBe(trades.length);
    }
  });
});

describe("the time it takes", { timeout: 120_000 }, () => {
  // A person waits for it, so it has a ceiling. The ceiling is far above what it takes (a third of a second, or two seconds at worst), because a build server can be slow and busy.
  it("makes even the slowest small town in under ten seconds", { timeout: 120_000 }, () => {
    // the last is the slowest of the 2,000: a mill on dry land, for which several lands are tried
    for (const [seed, wishes] of [...[0, 1, 2, 3, 4].map((i) => [`time-${i}`, { size: "town", walls: "walls", farmland: 100 }]), ["sweep-237", { size: "town", reason: "mill", water: "dry", walls: "none", layout: "planned", farmland: 35 }]] as [string, TownWishes][]) {
      let best = Infinity;
      for (let k = 0; k < 3; k++) { const from = performance.now(); generateTown(seed, wishes); best = Math.min(best, performance.now() - from); }
      expect(best, seed).toBeLessThan(10_000);
    }
  });
});

function area(p: [number, number][]): number { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(s / 2); }
