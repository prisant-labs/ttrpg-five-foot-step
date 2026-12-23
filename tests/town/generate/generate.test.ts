import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateTown, settleChoices, fitsTogether, REASONS, SIZES, WATER_CHOICES } from "../../../src/town/generate";
import type { TownWishes } from "../../../src/town/generate";
import { FAMILY, INN_FIRST, INN_LAST, RIVERS, TOWN_FIRST, TOWN_LAST, makeNamer } from "../../../src/town/generate/names";
import { loadTown, saveTown, buildScene, BUILDINGS, OBJECTS } from "../../../src/town/core";
import published from "./published-names.json";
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

describe("what a town is made of", { timeout: 120_000 }, () => {
  const towns = Array.from({ length: 24 }, (_, i) => generateTown(`made-${i}`, { size: "village", reason: REASONS[i % 5].id }));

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
