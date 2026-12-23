import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "vitest";
import * as fc from "fast-check";
import { CATALOG, Generators, SCHEMA_VERSION, SETTINGS, TERRAINS, canonical, clone, createHistory, getCell, getEdge, makeCell, makeEdge, makeLevel, makeObject, migrate, serialize, type GridMap, type Level } from "../src/core";

/**
 * Property tests for the three rules that hold for every map: migrate() brings every older save to the current schema and
 * is then stable, canonical() does not depend on key order and survives a save and a load, and any run of edits made
 * through the history is undone and redone exactly. tests/core.test.ts checks these on chosen examples; here the
 * input is generated.
 *
 * Seeds: in CI the seed is fixed, so a failure in CI always reproduces. Locally each run uses a new seed, to keep
 * exploring. A failing property prints its seed and the command that replays it: FC_SEED=<seed> npx vitest run tests/properties.test.ts
 */
const FIXED_SEED = 20261219;
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? FIXED_SEED : Math.floor(Math.random() * 2 ** 31);

/** Runs a property with the run's seed. On failure the error says which seed to replay.
    fc.assert() reports a failure as a rejected promise, so it is awaited here, and each test awaits check(). */
async function check<T>(name: string, arb: fc.Arbitrary<T>, predicate: (v: T) => void, numRuns = 120) {
  try {
    await fc.assert(fc.property(arb, (v) => { predicate(v); }), { seed: SEED, numRuns });
  } catch (e) {
    const err = e as Error;
    err.message = `Property "${name}" failed with seed ${SEED}. Replay: FC_SEED=${SEED} npx vitest run tests/properties.test.ts\n\n${err.message}`;
    throw err;
  }
}

const G = Generators;
const text = (m: unknown) => JSON.stringify(m);
const canon = (m: GridMap) => text(serialize(m));

/* ---- starting maps: one small generated map per setting, built once and copied for each run ---- */
const settingIds = SETTINGS.map((s) => s.settingId);
const pool = new Map<string, GridMap>();
function baseMap(settingId: string): GridMap {
  let m = pool.get(settingId);
  if (!m) { m = G.newMap(settingId, "props-" + settingId, { levels: 2, width: 16, height: 16 }) as GridMap; pool.set(settingId, m); }
  return clone(m);
}
const anySetting = fc.constantFrom(...settingIds);

/* ---- generated edits, applied through the history ---- */
const typeIds = CATALOG.map((c) => c.typeId);
const terrainIds = TERRAINS.map((t) => t.terrainId);
const frac = fc.double({ min: 0, max: 0.999, noNaN: true });
const pickIn = (f: number, n: number) => Math.floor(f * n);
const edit = fc.record({
  kind: fc.constantFrom("cell", "cell", "edge", "edge", "obj-add", "obj-del", "obj-move", "prop", "level-add", "level-del", "order"),
  li: frac, fx: frac, fy: frac, f2: frac,
  side: fc.constantFrom("n", "w"),
  pick: fc.integer({ min: 0, max: 40 }),
  joinPrevious: fc.boolean(),
});
type Edit = typeof edit extends fc.Arbitrary<infer T> ? T : never;
const edits = fc.array(edit, { minLength: 1, maxLength: 25 });

const EDGE_KINDS = [null, "wall", "door", "window", "secret"] as const;
const LIGHT_KEYS = ["ambient", "fogDensity"] as const;

function applyEdit(m: GridMap, h: ReturnType<typeof createHistory>, e: Edit) {
  const L: Level = m.levels[pickIn(e.li, m.levels.length)];
  const x = pickIn(e.fx, L.width), y = pickIn(e.fy, L.height);
  switch (e.kind) {
    case "cell": {
      const t = e.pick % (terrainIds.length + 1);
      h.exec(m, { t: "cell", L: L.id, x, y, a: clone(getCell(L, x, y)), b: t === terrainIds.length ? null : makeCell(terrainIds[t]) });
      break;
    }
    case "edge": {
      const type = EDGE_KINDS[e.pick % EDGE_KINDS.length];
      const ex = e.side === "w" ? pickIn(e.fx, L.width + 1) : x, ey = e.side === "n" ? pickIn(e.fy, L.height + 1) : y;
      h.exec(m, { t: "edge", L: L.id, x: ex, y: ey, side: e.side, a: clone(getEdge(L, ex, ey, e.side)), b: type ? makeEdge(ex, ey, e.side, type, e.pick % 2 ? "open" : "closed", null) : null });
      break;
    }
    case "obj-add": {
      const o = makeObject(typeIds[e.pick % typeIds.length], x, y, (e.pick % 4) * 90), idx = pickIn(e.f2, L.objects.length + 1);
      h.exec(m, { t: "obj", L: L.id, id: o.id, idx, a: null, b: o });
      break;
    }
    case "obj-del": {
      if (!L.objects.length) return;
      const idx = e.pick % L.objects.length, o = L.objects[idx];
      h.exec(m, { t: "obj", L: L.id, id: o.id, idx, a: clone(o), b: null });
      break;
    }
    case "obj-move": {
      if (!L.objects.length) return;
      const idx = e.pick % L.objects.length, o = L.objects[idx];
      h.exec(m, { t: "obj", L: L.id, id: o.id, idx, a: clone(o), b: Object.assign(clone(o), { x, y, rotation: (e.pick % 4) * 90 }) });
      break;
    }
    case "prop": {
      if (e.pick % 3 === 0) { h.exec(m, { t: "prop", L: null, key: "name", a: m.name, b: "Map " + e.pick }); break; }
      if (e.pick % 3 === 1) { h.exec(m, { t: "prop", L: L.id, key: "name", a: L.name, b: "Level " + e.pick }); break; }
      const key = LIGHT_KEYS[e.pick % 2], now = L.lighting[key];
      h.exec(m, { t: "prop", L: L.id, key: "lighting." + key, a: now, b: (e.pick % 10) / 10 });
      break;
    }
    case "level-add": {
      if (m.levels.length >= 4) return;
      const lvl = makeLevel({ name: "Added " + e.pick, width: 6 + (e.pick % 5), height: 6, elevation: e.pick });
      h.exec(m, { t: "level", id: lvl.id, idx: pickIn(e.f2, m.levels.length + 1), a: null, b: lvl });
      break;
    }
    case "level-del": {
      if (m.levels.length < 2) return;
      const idx = pickIn(e.li, m.levels.length);
      h.exec(m, { t: "level", id: m.levels[idx].id, idx, a: clone(m.levels[idx]), b: null });
      break;
    }
    case "order": {
      const ids = m.levels.map((l) => l.id), k = e.pick % ids.length;
      h.exec(m, { t: "order", a: ids, b: [...ids.slice(k), ...ids.slice(0, k)] });
      break;
    }
  }
}

/** Applies the edits, grouping some into one undo step each, and returns the history. */
function runEdits(m: GridMap, list: Edit[]) {
  const h = createHistory();
  h.begin("edit");
  list.forEach((e, i) => {
    if (i > 0 && !e.joinPrevious) { h.commit(); h.begin("edit"); }
    applyEdit(m, h, e);
  });
  h.commit();
  return h;
}

/* ---- key order: copies a value with every object's keys in an order taken from the generated numbers ---- */
function shuffleKeys(v: unknown, rnd: () => number): unknown {
  if (Array.isArray(v)) return v.map((x) => shuffleKeys(x, rnd));
  if (v && typeof v === "object") {
    const keys = Object.keys(v as object).map((k) => [rnd(), k] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    return Object.fromEntries(keys.map((k) => [k, shuffleKeys((v as Record<string, unknown>)[k], rnd)]));
  }
  return v;
}
/** A small seeded generator (mulberry32), so the shuffle comes from the generated number and replays with the run's seed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---- unknown props keys: keys a newer version might write, including the awkward ones ----
   Parsed from JSON text, so that "__proto__" is an ordinary key here, as it is in a loaded file. */
const UNKNOWN_PROPS = '{"zeta":1,"é":1,"Zed":"upper","side":"ally","10":"ten","toString":"t","__proto__":{"b":1,"a":2},"01":"x","constructor":"c","-1":"y","7":"seven",' +
  '"alpha":{"b":{"y":1,"__proto__":{"q":1},"x":2},"a":[{"d":1,"c":2},"z","a"],"10":1,"9":2}}';
/* What canonical() must write for them. Whole-number keys come first in number order, because JavaScript lists them so.
   Then come the five known keys, then the other keys by code unit. Nested objects follow the same order, and arrays keep theirs. */
const UNKNOWN_FIRST = '{"7":"seven","10":"ten","locked":';
const UNKNOWN_LAST = ',"-1":"y","01":"x","Zed":"upper","__proto__":{"a":2,"b":1},"alpha":{"9":2,"10":1,"a":[{"c":2,"d":1},"z","a"],"b":{"__proto__":{"q":1},"x":2,"y":1}},"constructor":"c","side":"ally","toString":"t","zeta":1,"é":1}';

/** A saved copy of the map with the unknown keys on the first object and on some others, and the objects that got them. */
function withUnknownProps(m: GridMap, rnd: () => number) {
  const saved = JSON.parse(canon(m)) as GridMap, marked = new Set<string>();
  if (!saved.levels[0].objects.length) saved.levels[0].objects.push(makeObject("chest", 1, 1));
  for (const L of saved.levels) for (const o of L.objects) {
    if (marked.size && rnd() >= 0.4) continue;
    // Object.fromEntries, not Object.assign: assigning "__proto__" would change the prototype and add no key.
    o.props = Object.fromEntries([...Object.entries(JSON.parse(UNKNOWN_PROPS)), ...Object.entries(o.props)]) as typeof o.props;
    marked.add(o.id);
  }
  return { saved, marked };
}

describe("property: migrate()", () => {
  const v1Files: [string, unknown][] = [["e2e/fixtures/v1-save.battlemap.json", JSON.parse(readFileSync(new URL("../e2e/fixtures/v1-save.battlemap.json", import.meta.url), "utf8"))]];
  // Any other save in the repository that still says schemaVersion 1 joins the list.
  const dir = new URL("./fixtures/maps/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    const raw = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    if (raw.schemaVersion === 1) v1Files.push(["tests/fixtures/maps/" + f, raw]);
  }

  it("brings every version 1 fixture to the current schema, and a second pass changes nothing", () => {
    for (const [name, raw] of v1Files) {
      const once = migrate(raw), twice = migrate(once);
      if (once.schemaVersion !== SCHEMA_VERSION) throw new Error(name + " migrated to schema " + once.schemaVersion);
      if (text(once) !== text(twice)) throw new Error(name + " changes on a second migrate()");
    }
  });

  /** A version 2 map with every field the 1 to 2 step adds set to its default, so that undoing the step is exact. */
  const lighting = fc.record({ ambient: fc.option(fc.integer({ min: 0, max: 10 }).map((n) => n / 10), { nil: null }), fogColor: fc.option(fc.constantFrom("#223344", "#aabbcc"), { nil: null }), fogDensity: fc.option(fc.integer({ min: 0, max: 10 }).map((n) => n / 10), { nil: null }) });
  const v2Source = fc.tuple(anySetting, fc.array(lighting, { minLength: 2, maxLength: 2 }), fc.constantFrom(false, true)).map(([settingId, lights, dropLighting]) => {
    const m = baseMap(settingId);
    m.seed = null;
    m.levels.forEach((L, i) => { L.lighting = { ...lights[i], openSky: null }; });
    return { m, dropLighting };
  });

  it("brings generated version 1 maps to exactly the version 2 map they came from, and a second pass changes nothing", async () => {
    await check("migrate", v2Source, ({ m, dropLighting }) => {
      const want = canon(m);
      // Undo what MIGRATIONS[1] adds: the seed and the openSky field, and set the version back.
      const v1 = JSON.parse(want);
      v1.schemaVersion = 1; delete v1.seed;
      for (const L of v1.levels) { delete L.lighting.openSky; if (dropLighting && Object.values(L.lighting).every((v) => v === null)) delete L.lighting; }
      const once = migrate(v1), twice = migrate(once);
      if (once.schemaVersion !== SCHEMA_VERSION) throw new Error("migrated to schema " + once.schemaVersion);
      if (text(once) !== want) throw new Error("migrate(v1) differs from the version 2 map it came from:\n" + text(once).slice(0, 300));
      if (text(twice) !== text(once)) throw new Error("a second migrate() changed the map");
    });
  });
});

describe("property: canonical()", () => {
  const mapAfterEdits = fc.tuple(anySetting, edits).map(([settingId, list]) => { const m = baseMap(settingId); runEdits(m, list); return m; });

  it("gives the same text whatever the key order of every object", async () => {
    await check("canonical key order", fc.tuple(mapAfterEdits, fc.integer({ min: 0, max: 2 ** 31 })), ([m, shuffleSeed]) => {
      const want = canon(m), shuffled = shuffleKeys(JSON.parse(want), rng(shuffleSeed));
      const got = text(canonical(shuffled));
      if (got !== want) throw new Error("canonical() output depends on key order (shuffle seed " + shuffleSeed + ")");

      // The same with unknown keys in some objects' props. canonical() keeps every one and writes them in a fixed order.
      const { saved, marked } = withUnknownProps(m, rng(shuffleSeed + 1));
      const out = canonical(shuffleKeys(saved, rng(shuffleSeed + 2)) as GridMap);
      let seen = 0;
      for (const o of out.levels.flatMap((L) => L.objects)) {
        if (!marked.has(o.id)) continue;
        seen++;
        const props = text(o.props);
        if (!props.startsWith(UNKNOWN_FIRST) || !props.endsWith(UNKNOWN_LAST)) throw new Error("unknown props keys are lost or out of order (shuffle seed " + shuffleSeed + "):\n" + props);
        if (Object.getPrototypeOf(o.props) !== Object.prototype) throw new Error('a "__proto__" key changed the prototype of props');
      }
      if (seen !== marked.size) throw new Error("expected " + marked.size + " objects with unknown keys, found " + seen);
      if (text(canonical(saved)) !== text(out)) throw new Error("canonical() output depends on the order of unknown keys (shuffle seed " + shuffleSeed + ")");
      if (canon(migrate(JSON.parse(text(out)))) !== text(out)) throw new Error("unknown keys do not survive a save and a load unchanged");
    });
  });

  it("gives the same text after a save and a load", async () => {
    await check("canonical save and load", mapAfterEdits, (m) => {
      const saved = canon(m), loaded = migrate(JSON.parse(saved));
      if (text(serialize(loaded)) !== saved) throw new Error("serialize(load(save(map))) differs from save(map)");
      if (text(canonical(JSON.parse(saved))) !== saved) throw new Error("canonical() of a saved map changes it");
    });
  });
});

describe("property: undo and redo", () => {
  it("undoing every step gives the starting map, and redoing every step gives the end map", async () => {
    await check("undo and redo", fc.tuple(anySetting, edits), ([settingId, list]) => {
      const m = baseMap(settingId), start = canon(m), h = runEdits(m, list), end = canon(m), steps = h.sizes().undo;
      for (let i = 0; i < steps; i++) h.undo(m);
      if (canon(m) !== start) throw new Error("after " + steps + " undos the map is not the starting map");
      for (let i = 0; i < steps; i++) h.redo(m);
      if (canon(m) !== end) throw new Error("after " + steps + " redos the map is not the end map");
      // Stopping half way must also be exact: undo all, redo some, undo them again.
      const half = Math.floor(steps / 2);
      for (let i = 0; i < steps; i++) h.undo(m);
      for (let i = 0; i < half; i++) h.redo(m);
      for (let i = 0; i < half; i++) h.undo(m);
      if (canon(m) !== start) throw new Error("a partial redo and undo left the map changed");
    }, 100);
  });
});
