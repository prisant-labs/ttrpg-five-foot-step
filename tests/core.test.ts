import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { CATALOG, CATALOG_BY_ID, COUNTERPART, Generators, Library, SCHEMA_VERSION, SETTINGS, TERRAINS, TERRAIN_BY_ID, buildNav, canStand, createHistory, getCell, getEdge, getSetting, locateObject, makeCell, makeEdge, makeLevel, makeMap, migrate, roundTripOk, serialize, type GridMap } from "../src/core";
import BASE from "./content/base.json";

const json = (m: GridMap) => JSON.stringify(serialize(m));

describe("schema", () => {
  it("is at version 2", () => expect(SCHEMA_VERSION).toBe(2));
  it("round trips a new map", () => expect(roundTripOk(makeMap({ name: "T", settingId: "dungeon", width: 12, height: 9 }))).toBe(true));
  it("save, load, save gives identical text for every sample", () => {
    for (const s of Generators.SAMPLES) { const a = json(Generators.sample(s.id)); expect(json(migrate(JSON.parse(a)))).toBe(a); }
  });
  it("migrates an unversioned and a v1 save up to the current version", () => {
    const v2 = serialize(Generators.newMap("dungeon", "mig", { levels: 1 })) as unknown as Record<string, unknown> & { levels: Record<string, unknown>[] };
    const v1 = JSON.parse(JSON.stringify(v2)); v1.schemaVersion = 1; delete v1.seed; for (const l of v1.levels) delete l.lighting.openSky;
    const warnings: string[] = [], up = migrate(v1, warnings);
    expect(up.schemaVersion).toBe(SCHEMA_VERSION); expect(up).toHaveProperty("seed"); expect(up.levels[0].lighting).toHaveProperty("openSky");
    const v0 = JSON.parse(JSON.stringify(v1)); delete v0.schemaVersion;
    expect(migrate(v0).schemaVersion).toBe(SCHEMA_VERSION);
  });
  it("reads the sample files in tests/fixtures/maps", { timeout: 30000 }, () => {
    const dir = new URL("./fixtures/maps/", import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBe(Generators.SAMPLES.length);
    for (const f of files) { const m = migrate(JSON.parse(readFileSync(new URL(f, dir), "utf8"))); expect(m.levels.length).toBeGreaterThan(0); expect(roundTripOk(m)).toBe(true); }
  });
});

describe("a level with open edges (issue #63)", () => {
  const island = () => Generators.newMap("sky_island", "gridwalk");
  it("keeps the switch through a save and a load", () => {
    const m = island(); m.levels[0].lighting.openEdges = true;
    const back = migrate(JSON.parse(json(m)));
    expect(back.levels[0].lighting.openEdges).toBe(true); expect(json(back)).toBe(json(m)); expect(roundTripOk(m)).toBe(true);
  });
  it("saves as it always did when the switch is off, also after it was on", () => {
    const m = island(), plain = json(m); expect(plain).not.toContain("openEdges");
    const L = m.levels[0].lighting;
    for (const off of [false, null, undefined] as const) { (L as unknown as Record<string, unknown>).openEdges = off; expect(json(m), String(off)).toBe(plain); }
    L.openEdges = true; const saved = JSON.parse(json(m)); delete saved.levels[0].lighting.openEdges; expect(JSON.stringify(saved)).toBe(plain);
  });
  it("drops any value but true when it loads", () => {
    const plain = json(island());
    for (const v of [false, null, 0, 1, "true", "open", {}, [true]]) {
      const saved = JSON.parse(plain); saved.levels[0].lighting.openEdges = v;
      const back = migrate(saved);
      expect("openEdges" in back.levels[0].lighting, JSON.stringify(v)).toBe(false); expect(json(back), JSON.stringify(v)).toBe(plain);
    }
  });
});

describe("a setting whose generator names no algorithm (issue #253)", () => {
  const setting = SETTINGS.find((s) => s.settingId === "dungeon")!, real = setting.generator;
  afterEach(() => { setting.generator = real; });
  it.each([
    ["an algorithm that does not exist", { algo: "none", params: {} }],
    ["no generator at all", undefined],
  ])("%s: hasGenerator is false and newMap throws a plain message", (_, generator) => {
    setting.generator = generator as typeof real;
    expect(Generators.hasGenerator("dungeon")).toBe(false);
    expect(() => Generators.newMap("dungeon", "x")).toThrow("The Dungeon setting has no map generator");
    expect(Generators.run("dungeon", "x")).toBeNull();
    expect(Generators.defaultLevels("dungeon")).toBe(1);
    expect(Generators.levelChoices("dungeon")).toEqual([1]);
    const link = { settingId: "dungeon", seed: "x", width: 24, height: 20, levels: 1, density: "normal", hazards: "normal" } as const;
    expect(Generators.linkProblem(link)).toBe("the setting has no map generator");
    expect(Generators.decodeLink("v=2&s=dungeon&seed=x&w=24&h=20&l=1&d=normal&z=normal")).toEqual({ ok: false, reason: "the setting has no map generator" });
  });
  it("every setting today has a generator", () => {
    expect(SETTINGS.filter((s) => !Generators.hasGenerator(s.settingId)).map((s) => s.settingId)).toEqual([]);
  });
});

describe("a setting this version does not know (issue #295)", () => {
  // A name every object inherits must count as unknown too, or a plain lookup finds a function.
  const save = (settingId: unknown) => { const m = JSON.parse(JSON.stringify(serialize(Generators.newMap("tavern", "keep-me", { levels: 1 })))); m.settingId = settingId; return m; };
  it.each(["future_setting", "constructor", "toString", "__proto__"])("keeps the setting %s through load, edit and save, and says so", (id) => {
    const warnings: string[] = [], map = migrate(save(id), warnings);
    expect(map.settingId).toBe(id);
    expect(warnings).toEqual(['Unknown setting "' + id + '" kept. The map looks like a dungeon in this version.']);
    const h = createHistory(); h.exec(map, { t: "prop", L: null, key: "name", a: map.name, b: "Edited" });
    const again = migrate(JSON.parse(JSON.stringify(serialize(map))));
    expect([again.settingId, again.name]).toEqual([id, "Edited"]);
    expect(roundTripOk(map)).toBe(true);
    expect(getSetting(id).settingId).toBe("dungeon"); // what the map is drawn and generated with
  });
  it("gives a save with no usable setting Dungeon, and warns only when the value is damaged", () => {
    for (const [id, n] of [[undefined, 0], [null, 0], ["", 0], [5, 1], [{}, 1]] as [unknown, number][]) {
      const warnings: string[] = [];
      expect(migrate(save(id), warnings).settingId, JSON.stringify(id)).toBe("dungeon");
      expect(warnings.length, JSON.stringify(id)).toBe(n);
    }
  });
  it("offers no share link for a map with an unknown setting", () => {
    expect(Generators.recoverLink(migrate(save("future_setting")))).toBeNull();
  });
});

describe("generators", () => {
  it("same seed and setting always give the same map, for all settings", () => {
    for (const s of SETTINGS) {
      const n = Generators.levelChoices(s.settingId).at(-1) ?? 1;
      expect(json(Generators.newMap(s.settingId, "seed-1", { levels: n }))).toBe(json(Generators.newMap(s.settingId, "seed-1", { levels: n })));
      expect(json(Generators.newMap(s.settingId, "seed-1", { levels: n }))).not.toBe(json(Generators.newMap(s.settingId, "seed-2", { levels: n })));
    }
  });
  it("every setting generates at three sizes with one player start and every object on the floor", () => {
    for (const s of SETTINGS) for (const size of [20, 30, 44]) {
      const m = Generators.newMap(s.settingId, "sz", { levels: Generators.defaultLevels(s.settingId), width: size, height: size });
      expect(m.levels.reduce((n, L) => n + L.objects.filter((o) => o.typeId === "player_start").length, 0), s.settingId + " " + size).toBe(1);
      for (const L of m.levels) for (const o of L.objects) { expect(CATALOG_BY_ID[o.typeId], o.typeId).toBeTruthy(); if (o.typeId !== "gangplank") expect(L.cells[o.y]?.[o.x], s.settingId + " " + o.typeId + " on floor").toBeTruthy(); }
    }
  });
  it("density and hazard options are deterministic, and the defaults change nothing", () => {
    const plain = json(Generators.newMap("forest", "opt", { levels: 1 }));
    expect(json(Generators.newMap("forest", "opt", { levels: 1, density: "normal", hazards: "normal" }))).toBe(plain);
    const busy = Generators.newMap("forest", "opt", { levels: 1, density: "busy" }), sparse = Generators.newMap("forest", "opt", { levels: 1, density: "sparse", hazards: "none" });
    expect(json(busy)).toBe(json(Generators.newMap("forest", "opt", { levels: 1, density: "busy" })));
    expect(busy.levels[0].objects.length).toBeGreaterThan(sparse.levels[0].objects.length);
    expect(sparse.levels[0].objects.some((o) => CATALOG_BY_ID[o.typeId].category === "hazard")).toBe(false);
  });
  it("samples link every connector both ways; the first three cover every connector type", () => {
    const seen = new Set<string>(), all = CATALOG.filter((c) => c.connector).map((c) => c.typeId);
    for (const s of Generators.SAMPLES) {
      const m = Generators.sample(s.id);
      for (const L of m.levels) for (const o of L.objects) {
        if (!COUNTERPART[o.typeId]) continue;
        if (s.opts.allConnectors) seen.add(o.typeId);
        const other = o.props.linkedObjectId ? locateObject(m, o.props.linkedObjectId) : null;
        expect(other, s.id + " " + o.typeId + " is linked").not.toBeNull();
        expect(other!.object.props.linkedObjectId).toBe(o.id);
      }
    }
    for (const t of all) expect(seen.has(t), t + " appears in a sample").toBe(true);
  });
});

describe("content", () => {
  // The totals are not pinned here, because every lane that adds content would edit the same line. Instead the original rows are frozen in
  // tests/content/base.json (written once, from origin/main's core), each table must start with exactly that list, and ids must be unique.
  // Each lane pins its own additions in its own test file (creatures in tests/creatures.test.ts).
  const tables: Record<keyof typeof BASE, string[]> = {
    terrains: TERRAINS.map((t) => t.terrainId), catalog: CATALOG.map((c) => c.typeId), prefabs: Library.PREFABS.map((p) => p.id), settings: SETTINGS.map((s) => s.settingId),
  };
  for (const [name, ids] of Object.entries(tables)) {
    const base = BASE[name as keyof typeof BASE];
    it(`${name}: the frozen base list comes first, in order`, () => {
      expect(base.length, name + " base list is not empty").toBeGreaterThan(0);
      expect(ids.slice(0, base.length)).toEqual(base);
    });
    it(`${name}: every id is unique`, () => {
      const seen = new Set<string>(), dup = ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
      expect(dup, name + " duplicate ids").toEqual([]);
    });
  }
  it("every setting names known floors and objects", () => {
    for (const s of SETTINGS) { for (const t of [s.defaultTerrain, ...s.floorPalette]) expect(TERRAIN_BY_ID[t], s.settingId + " " + t).toBeTruthy(); for (const o of s.objectPalette) expect(CATALOG_BY_ID[o], s.settingId + " " + o).toBeTruthy(); }
  });
  it("every prebuilt builds cleanly, and four quarter turns bring it back", () => {
    expect(Library.validate()).toEqual([]);
    for (const d of Library.PREFABS) {
      const a = Library.get(d.id, 0, "grass")!, b = Library.get(d.id, 1, "grass")!, c = Library.get(d.id, 4, "grass")!;
      expect([b.w, b.h]).toEqual([a.h, a.w]); expect(c).toBe(a);
      expect(b.cells.flat().filter(Boolean).length).toBe(a.cells.flat().filter(Boolean).length); expect(b.objects.length).toBe(a.objects.length); expect(b.edges.length).toBe(a.edges.length);
      const L = Library.toLevel(b); for (const o of L.objects) expect(L.cells[o.y]?.[o.x], d.id + " turned: " + o.typeId).toBeTruthy();
    }
  });
});

describe("history", () => {
  it("undo and redo restore the exact map", () => {
    const m = Generators.newMap("dungeon", "hist", { levels: 1 }), h = createHistory(), L = m.levels[0], before = json(m);
    h.begin("stroke");
    for (let x = 0; x < 4; x++) { const c = getCell(L, x, 0); h.exec(m, { t: "cell", L: L.id, x, y: 0, a: c, b: makeCell("water") }); }
    h.commit();
    const e = getEdge(L, 3, 3, "n"); h.exec(m, { t: "edge", L: L.id, x: 3, y: 3, side: "n", a: e, b: makeEdge(3, 3, "n", "door", "closed", "iron") });
    const after = json(m);
    expect(after).not.toBe(before); expect(h.sizes().undo).toBe(2);
    h.undo(m); h.undo(m); expect(json(m)).toBe(before);
    h.redo(m); h.redo(m); expect(json(m)).toBe(after);
  });
  it("a tentative step counts for one look at the map only: the map, Undo and Redo are then what they were", () => {
    const m = makeMap({}), h = createHistory(), name = (b: string) => h.exec(m, { t: "prop", L: null, key: "name", a: m.name, b });
    for (const steps of [0, 2, 400]) { // no step yet, a few, and as many as the history holds
      h.clear(); m.name = "Zero"; for (let i = 1; i <= steps; i++) name("Step " + i);
      if (steps) h.undo(m);
      const was = JSON.stringify(serialize(m)), sizes = h.sizes();
      expect(h.tentative(m, () => { name("Half"); name("Half typed"); }, () => m.name)).toBe("Half typed");
      expect([JSON.stringify(serialize(m)), h.sizes()]).toEqual([was, sizes]);
      expect(() => h.tentative(m, () => name("Half"), () => { throw new Error("no"); })).toThrow("no");
      expect([JSON.stringify(serialize(m)), h.sizes()]).toEqual([was, sizes]);
      if (steps) { h.redo(m); expect(m.name).toBe("Step " + steps); h.undo(m); h.undo(m); h.redo(m); expect(JSON.stringify(serialize(m))).toBe(was); }
    }
  });
  it("a tentative change that is no step gives nothing, and neither does one in the middle of a stroke", () => {
    const m = makeMap({}), h = createHistory(), name = (b: string) => h.exec(m, { t: "prop", L: null, key: "name", a: m.name, b });
    expect(h.tentative(m, () => {}, () => m.name)).toBe(null);
    h.begin("Stroke"); name("One");
    expect(h.tentative(m, () => name("Half"), () => m.name)).toBe(null);
    h.commit(); expect([m.name, h.sizes()]).toEqual(["One", { undo: 1, redo: 0 }]);
  });
  describe("the level that Undo and Redo lead to", () => {
    /** Three levels, a history that knows the level on screen, and act(): one action, after which the DM sees level `then`. */
    const setup = (knows = true) => {
      const m = makeMap({}); m.levels = ["a", "b", "c"].map((id) => Object.assign(makeLevel({ name: id, width: 4, height: 4 }), { id }));
      const h = createHistory(); let on = "a";
      if (knows) h.onScreen = () => on;
      const cell = (L: string, x = 0) => h.exec(m, { t: "cell", L, x, y: 0, a: null, b: makeCell("stone_floor") });
      return { m, h, cell, see: (id: string) => { on = id; }, act: (from: string, then: string, fn: () => void) => { on = from; fn(); on = then; if (knows) h.shown(then); },
        undo: (now: string) => { h.undo(m); return h.leadsTo(m, now); }, redo: (now: string) => { h.redo(m); return h.leadsTo(m, now); } };
    };
    const remove = (s: ReturnType<typeof setup>, id: string) => { const idx = s.m.levels.findIndex((l) => l.id === id); s.h.exec(s.m, { t: "level", id, idx, a: s.m.levels[idx], b: null }); };
    it("stays for a change of the level on screen and for a change of the whole map, and goes to a level that is not on screen", () => {
      const s = setup();
      expect(s.h.leadsTo(s.m, "a")).toBe(null);
      s.act("a", "a", () => s.cell("a")); s.act("c", "c", () => s.h.exec(s.m, { t: "prop", L: null, key: "name", a: s.m.name, b: "New" }));
      expect([s.undo("b"), s.undo("a"), s.redo("c"), s.redo("b")]).toEqual([null, null, "a", null]);
    });
    it("a step on two levels goes to the one that was on screen, from the other one too", () => {
      const s = setup();
      s.act("b", "b", () => { s.h.begin("Link"); s.cell("a"); s.cell("b"); s.h.commit(); });
      expect([s.undo("b"), s.redo("a"), s.undo("c")]).toEqual([null, "b", "b"]);
    });
    it("a removed level comes back on screen, and Redo shows the level that was there after it", () => {
      const s = setup();
      s.act("b", "a", () => remove(s, "b"));
      expect([s.undo("c"), s.redo("b"), s.undo("a")]).toEqual(["b", "a", "b"]);
    });
    it("a new order of the levels goes back to the level that was on screen", () => {
      const s = setup();
      s.act("a", "a", () => s.h.exec(s.m, { t: "order", a: ["a", "b", "c"], b: ["b", "a", "c"] }));
      expect([s.undo("a"), s.redo("c")]).toEqual([null, "a"]);
    });
    it("a step that does not know its level leads to the level it changed, and one that changed the list leaves the view alone", () => {
      const s = setup(false);
      s.cell("b"); remove(s, "c");
      expect([s.undo("a"), s.undo("a"), s.undo("a"), s.redo("a"), s.redo("a")]).toEqual([null, "b", null, "b", null]);
    });
    it("a look at half-typed text does not take the place of the step before it", () => {
      const s = setup();
      remove(s, "c"); s.h.tentative(s.m, () => { s.cell("a"); s.h.shown("a"); }, () => 1); s.h.shown("b");
      expect([s.undo("a"), s.redo("a")]).toEqual([null, "b"]);
    });
    it("what a step remembers never reaches the map", () => {
      const s = setup(), before = json(s.m);
      s.act("a", "b", () => s.cell("a")); s.undo("b");
      expect(json(s.m)).toBe(before);
    });
  });
});

describe("navigation and 3D build", () => {
  const m = Generators.sample("dungeon");
  it("lets the player stand at the start and never inside empty space", () => {
    const L = m.levels.find((l) => l.objects.some((o) => o.typeId === "player_start"))!, s = L.objects.find((o) => o.typeId === "player_start")!, nav = buildNav(L);
    expect(canStand(nav, s.x + 0.5, s.y + 0.5)).toBe(true);
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (!L.cells[y][x]) expect(canStand(nav, x + 0.5, y + 0.5)).toBe(false);
  });
  it("a closed door blocks and an open door lets you through", () => {
    const L = m.levels[0], d = L.edges.find((e) => e.type === "door" && e.side === "n" && e.state === "closed" && L.cells[e.y]?.[e.x] && L.cells[e.y - 1]?.[e.x])!;
    expect(d).toBeTruthy();
    expect(canStand(buildNav(L), d.x + 0.5, d.y + 0.1)).toBe(false);
    d.state = "open"; expect(canStand(buildNav(L), d.x + 0.5, d.y + 0.1)).toBe(true); d.state = "closed";
  });
});
