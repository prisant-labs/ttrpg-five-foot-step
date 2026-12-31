// What the town file promises: every refusal has its own plain message, a file from a newer version is turned away, saving and loading gives the same
// text, and a damaged entry is named, whichever list it is in.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LISTS, LIST_WORD, TownFileError, createStore, loadTown, newTown, saveTown } from "../../src/town/core";
import type { ListName, TownDocument } from "../../src/town/core";
import { openSample, sampleText, sampleTrace, seeded } from "./helpers";
import * as core from "../../src/town/core";
import { randomEdit } from "./random-edits";

type Loose = Record<string, any>; // a parsed file that the test is about to damage, so no type can describe it

/** The sample town with one trace picture, so that every list has an entry. */
const whole = (): Loose => ({ ...JSON.parse(sampleText), traces: [sampleTrace()] });
const spoiled = (change: (d: Loose) => void): string => {
  const d = whole();
  change(d);
  return JSON.stringify(d);
};

/** The message a file is refused with. Anything but a TownFileError fails the test. */
function refusal(text: string): string {
  try {
    loadTown(text);
  } catch (e) {
    expect(e).toBeInstanceOf(TownFileError);
    return (e as Error).message;
  }
  throw new Error("the file was accepted: " + text.slice(0, 200));
}

const rect = { type: "rect", x: 100, y: 100, length: 50, depth: 40, angle: 0 };
const damaged = (what: string, why: string) => `This town file is damaged: ${what} ${why}. Nothing was changed.`;

/** The same reason for every list but the trace pictures: no thing stands more than 60,000 feet from the corner of the map. */
const FAR = "lies much too far outside the map";

/** For each list, the reasons its first entry can be refused for, and a change that causes each one. */
const ENTRY_CASES: Record<ListName, [string, (o: Loose) => void][]> = {
  roads: [
    ["is a kind this version does not know", (o) => { o.kind = "canal"; }],
    ["has a damaged line", (o) => { o.line = [[1, 2]]; }],
    ["has a width that is not usable", (o) => { o.width = 0; }],
    ["has a crossing this version does not know", (o) => { o.crossing = "ferry"; }],
    [FAR, (o) => { o.line = [[0, 0], [60001, 0]]; }],
  ],
  waters: [
    ["does not say whether it adds or erases water", (o) => { delete o.op; }],
    ["has a damaged line", (o) => { o.line = []; }],
    ["has a width that is not usable", (o) => { o.width = 5000; }],
    [FAR, (o) => { o.line = [[0, -60001]]; }],
  ],
  buildings: [
    ["is a kind this version does not know", (o) => { o.kind = "castle"; }],
    ["has no usable place", (o) => { o.x = "here"; }],
    ["has a size that is not usable", (o) => { o.depth = 0; }],
    ["has a number of floors that is not usable", (o) => { o.storeys = 7; }],
    ["has a roof this version does not know", (o) => { o.roof = "gold"; }],
    ["has no usable door", (o) => { o.door = "x"; }],
    [FAR, (o) => { o.y = 60001; }],
  ],
  woods: [
    ["has no shape", (o) => { delete o.shape; }],
    ["has a damaged rectangle", (o) => { o.shape = { ...rect, length: 0 }; }],
    ["has a damaged circle", (o) => { o.shape = { type: "circle", x: 1, y: 1, radius: -1 }; }],
    ["needs at least three good corners", (o) => { o.shape = { type: "poly", points: [[1, 1], [2, 2]] }; }],
    ["has a damaged brush stroke", (o) => { o.shape = { type: "brush", line: [[1, 1]], width: 0 }; }],
    ["has a shape this version does not know", (o) => { o.shape = { type: "star" }; }],
    ["does not say whether it plants or clears", (o) => { o.op = "burn"; }],
    ["has a mix of trees that is not usable", (o) => { o.conifer = 2; }],
    [FAR, (o) => { o.shape = { type: "brush", line: [[1, 1], [60001, 1]], width: 20 }; }],
    [FAR, (o) => { o.shape = { ...rect, x: -60001 }; }],
  ],
  fields: [
    ["has a crop this version does not know", (o) => { o.crop = "rice"; }],
    ["has no shape", (o) => { o.shape = null; }],
    ["has a shape that only a wood can have", (o) => { o.shape = { type: "brush", line: [[100, 100], [300, 100]], width: 40 }; }],
    ["has an edge this version does not know", (o) => { o.edge = "moat"; }],
    ["has rows that point nowhere", (o) => { o.rows = "north"; }],
    [FAR, (o) => { o.shape = { type: "poly", points: [[1, 1], [60001, 1], [1, 50]] }; }],
  ],
  walls: [
    ["is a kind this version does not know", (o) => { o.kind = "glass"; }],
    ["has a damaged line", (o) => { o.line = [[1, 1], [1e7, 1]]; }],
    [FAR, (o) => { o.line = [[1, 1], [900000, 1]]; }],
  ],
  objects: [
    ["is a kind this version does not know", (o) => { o.kind = "dragon-statue"; }],
    ["has no usable place", (o) => { o.angle = null; }],
    ["has a size that is not usable", (o) => { o.scale = 50; }],
    ["has a colour that is not usable", (o) => { o.colour = 1.5; }],
    [FAR, (o) => { o.x = 60001; }],
  ],
  names: [
    ["has no usable text", (o) => { o.text = "x".repeat(201); }],
    ["belongs to nothing", (o) => { o.of = 4; }],
    ["has no usable place", (o) => { delete o.of; delete o.x; }],
    [FAR, (o) => { delete o.of; o.x = 60001; o.y = 1; }],
  ],
  traces: [
    ["has no picture in it", (o) => { o.src = "https://example.org/map.png"; }],
    ["has no usable place", (o) => { o.length = 0; }],
    ["has a strength that is not usable", (o) => { o.opacity = 2; }],
  ],
};

/** The file's own messages, outside the lists. */
const FILE_CASES: [string, string[]][] = [
  ["This file is damaged or is not a town file. Its text could not be read. Nothing was changed.", ["", "not a town", sampleText.slice(0, 4000)]],
  ["This is not a town file from Five Foot Step. Nothing was changed.", ["null", "3", '"town"', "[]", '{"a":1}', spoiled((d) => { d.format = "five-foot-step-map"; })]],
  ["This is a battle map and not a town. Open it in the battle map editor. Nothing was changed.", ['{"schemaVersion":2,"name":"Inn","levels":[]}']],
  ["This town file does not say which version it is, so it cannot be read safely. Nothing was changed.", [spoiled((d) => { delete d.version; }), spoiled((d) => { d.version = 0; }), spoiled((d) => { d.version = 1.5; }), spoiled((d) => { d.version = "1"; })]],
  ["This town was saved by a newer version of Five Foot Step. Update the app and open it again. Nothing was changed.", [spoiled((d) => { d.version = 2; })]],
  ["This town file has no name in it, so part of it is missing. Nothing was changed.", [spoiled((d) => { delete d.name; }), spoiled((d) => { d.name = 7; })]],
  ["This town file does not give a usable size for the map. Nothing was changed.", [spoiled((d) => { delete d.size; }), spoiled((d) => { d.size = [1400]; }), spoiled((d) => { d.size = [199, 900]; }), spoiled((d) => { d.size = [1400, 6001]; })]],
  ['This town file is damaged: the name "Lost" belongs to something that is not in the file. Nothing was changed.', [spoiled((d) => { d.names.push({ id: "zz", text: "Lost", of: "gone" }); })]],
];

describe("every refusal of loadTown", () => {
  const seen = new Set<string>();
  const check = (text: string, message: string) => {
    expect(refusal(text)).toBe(message);
    seen.add(message);
  };

  it.each(FILE_CASES)("says: %s", (message, texts) => {
    for (const text of texts) check(text, message);
  });

  it.each(LISTS)("says when the list of %s is missing", (list) => {
    const word = list === "traces" ? "trace pictures" : list;
    check(spoiled((d) => { delete d[list]; }), `This town file is missing its list of ${word}, so part of it is lost. Nothing was changed.`);
    check(spoiled((d) => { d[list] = {}; }), `This town file is missing its list of ${word}, so part of it is lost. Nothing was changed.`);
  });

  it.each(LISTS)("names a damaged entry in the list of %s, by its number and its name", (list) => {
    const n = whole()[list].length;
    expect(n).toBeGreaterThan(0);
    const name = list === "traces" ? " (Old sketch)" : "";
    const first = `${LIST_WORD[list]} number 1${name}`;
    for (const [why, change] of ENTRY_CASES[list]) check(spoiled((d) => change(d[list][0])), damaged(first, why));
    // an entry that is not an entry at all, and one with no id, are found wherever they stand
    for (const bad of [null, [], "x", 5, {}, { id: "" }, { id: 4 }]) check(spoiled((d) => { d[list][n - 1] = bad; }), `This town file is damaged: ${LIST_WORD[list]} number ${n} cannot be read. Nothing was changed.`);
    check(spoiled((d) => { d[list].push(d[list][0]); }), damaged(`${LIST_WORD[list]} number ${n + 1}${name}`, "is in it twice"));
  });

  it("puts at most 40 letters of a name in a message", () => {
    const message = refusal(spoiled((d) => { d.roads[0].name = "A".repeat(90); d.roads[0].kind = "canal"; }));
    expect(message).toBe(damaged(`road number 1 (${"A".repeat(40)})`, "is a kind this version does not know"));
  });

  it("has a test for every message that document.ts can give", () => {
    const source = readFileSync(new URL("../../src/town/core/document.ts", import.meta.url), "utf8");
    const whole = [...source.matchAll(/fail\((?:'((?:[^'\\]|\\.)*)'|`([^`]*)`)\)/g)].map((m) => m[1] ?? m[2]);
    const reasons = [...source.matchAll(/'((?:has|is|does|needs|belongs|lies) [^']*)'/g)].map((m) => m[1]);
    expect(whole.length).toBeGreaterThan(8);
    expect(reasons.length).toBeGreaterThan(20);
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const all = [...seen];
    for (const template of whole) {
      // each ${...} of a template may be any text
      const pattern = new RegExp("^" + template.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/).map(escape).join(".*") + "$");
      expect(all.some((m) => pattern.test(m)), template).toBe(true);
    }
    for (const why of reasons) expect(all.some((m) => m.includes(" " + why + ". Nothing was changed.")), why).toBe(true);
  });
});

describe("a file from a newer version", () => {
  it("is turned away for its version before anything else in it is judged", () => {
    const newer = { format: "five-foot-step-town", version: 2, name: 9, somethingNew: true };
    expect(refusal(JSON.stringify(newer))).toBe("This town was saved by a newer version of Five Foot Step. Update the app and open it again. Nothing was changed.");
  });
});

describe("a thing far outside the map", () => {
  it("is kept at exactly 60,000 feet, and a trace picture may stand anywhere", () => {
    const d = whole();
    d.walls[0].line = [[-60000, 0], [0, 60000]];
    d.traces[0].x = 90000;
    const town = loadTown(JSON.stringify(d));
    expect(town.walls[0].line[1]).toEqual([0, 60000]);
    expect(town.traces[0].x).toBe(90000);
  });
});

describe("saving and loading", () => {
  const again = (doc: TownDocument) => {
    const text = saveTown(doc);
    expect(saveTown(loadTown(text))).toBe(text);
    return text;
  };

  it("gives the sample town's own text back, byte for byte", () => {
    expect(saveTown(openSample())).toBe(sampleText);
  });

  it("gives the same text for an empty town, for every list and for letters that need care", () => {
    again(newTown());
    const s = createStore(loadTown(JSON.stringify(whole())));
    s.edit("name", (e) => e.set("name", 'The "Old" Town \\ Ünd 町\n second line'));
    again(s.doc);
  });

  it("gives the same text after each of 300 random edits", () => {
    const store = createStore(openSample()), r = seeded(21);
    for (let i = 0; i < 300; i++) {
      randomEdit(core, store, r);
      again(store.doc);
    }
  });

  it("keeps a field of an entry that this version does not know", () => {
    const text = spoiled((d) => { d.walls[0].madeOf = "flint"; });
    expect((loadTown(text).walls[0] as unknown as Loose).madeOf).toBe("flint");
    expect(saveTown(loadTown(text))).toContain('"madeOf":"flint"');
  });

  // The two below say what the prototype does today, not what a published format should do: docs/plans/2026-12-22-town-file-format.md proposes a change.
  it("drops a field of the town itself that this version does not know", () => {
    expect(saveTown(loadTown(spoiled((d) => { d.weather = "rain"; })))).not.toContain("weather");
  });

  it("keeps the setting of a town, also a word that this version does not know, and writes none for a town that has none", () => {
    for (const setting of ["village", "city", "harbour"]) {
      const text = spoiled((d) => { d.setting = setting; });
      expect(loadTown(text).setting).toBe(setting);
      expect(JSON.parse(saveTown(loadTown(text))).setting).toBe(setting);
    }
    expect(loadTown(saveTown(newTown())).setting).toBeUndefined();
    expect(saveTown(newTown())).not.toContain('"setting"');
  });

  it("opens a town whose setting is damaged as a town that has none", () => {
    for (const setting of [7, "", null, ["city"], "x".repeat(41)]) expect("setting" in loadTown(spoiled((d) => { d.setting = setting; }))).toBe(false);
  });

  it("opens a town with a style it does not know in the painted style", () => {
    expect(loadTown(spoiled((d) => { d.style = "neon"; })).style).toBe("painted");
  });
});

describe("a store", () => {
  it("never takes an entry that the file's rules refuse", () => {
    const s = createStore(openSample()), before = s.doc;
    expect(() => s.edit("bad", (e) => e.add("roads", { id: "new", kind: "canal" as never, line: [[1, 1], [9, 9]] }))).toThrow("is a kind this version does not know");
    expect(s.doc).toBe(before);
  });
});

describe("what is odd and never costs a town", () => {
  it("reads only true as locked, closed or hidden, and keeps true and false as they are", () => {
    const town = loadTown(spoiled((d) => { d.roads[0].locked = "no"; d.roads[1].locked = true; d.buildings[0].locked = false; d.waters[0].closed = 1; d.traces[0].hidden = "yes"; d.traces[0].name = 7; }));
    expect(town.roads[0]).not.toHaveProperty("locked");
    expect([town.roads[1].locked, town.buildings[0].locked]).toEqual([true, false]);
    expect(town.waters[0]).not.toHaveProperty("closed");
    expect(town.traces[0]).not.toHaveProperty("hidden");
    expect(town.traces[0]).not.toHaveProperty("name");
  });

  it("opens a town whose counter of ids is damaged, and counts on from the ids that are there", () => {
    for (const nextId of ["9", 0, -4, 2.5, null, 1e6, Number.MAX_SAFE_INTEGER, 1e300]) {
      const town = loadTown(spoiled((d) => { d.nextId = nextId; }));
      expect(town.nextId, String(nextId)).toBeUndefined();
    }
  });
});

describe("a file that opens", () => {
  it("can always be drawn: a field painted as a brush stroke is refused, and a store does not take one either", () => {
    const shape = { type: "brush" as const, line: [[100, 100], [300, 100]] as [number, number][], width: 40 };
    expect(refusal(spoiled((d) => { d.fields[0].shape = shape; }))).toContain("has a shape that only a wood can have");
    const s = createStore(openSample()), field = s.doc.fields[0];
    expect(() => s.edit("bad", (e) => e.put("fields", { ...field, shape }))).toThrow("has a shape that only a wood can have");
  });
});
