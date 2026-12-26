import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CATALOG, Generators, SETTINGS, TERRAINS, canonical, decodeMapLink, encodeMapLink, linkPlayerCopy, unpackMap, type GridMap, type LinkParams } from "../src/core";

/**
 * Share-link fuzzing. share-link.test.ts checks chosen examples; this file throws generated input at the decoder,
 * because a share link is text written by whoever sent it, and the editor decodes it on page load.
 *
 * Seeds: in CI the seed is fixed, so a failure in CI always reproduces. Locally each run uses a new seed, to keep
 * exploring. A failure prints its seed; replay it with FC_SEED=<seed> npx vitest run tests/share-link-fuzz.test.ts.
 */
const FIXED_SEED = 20261208;
const seed = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? FIXED_SEED : undefined;
fc.configureGlobal(seed === undefined ? { numRuns: 500 } : { seed, numRuns: 500 });

const G = Generators;
const KEYS = ["v", "s", "seed", "w", "h", "l", "d", "z"];
const settingIds = SETTINGS.map((s) => s.settingId);

/** Every code point, plus lone surrogate halves (which fast-check's "binary" unit leaves out) and the link's own syntax characters. */
const anyChar = fc.oneof(
  fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  fc.constantFrom("\uD800", "\uDC00", "&", "=", "#", "%", "%2", "%ZZ", "%26", "%3D", "+", " "),
);
const anyText = (maxLength: number) => fc.string({ unit: anyChar, maxLength });

/** A value for one key: sometimes valid, sometimes nearly valid, sometimes junk. */
const value = fc.oneof(
  fc.constantFrom(...settingIds, "1", "0", "5", "100", "101", "4", "30", "3", "normal", "sparse", "busy", "none", "many", "", "-1", "1e2", "30.0", "constructor", "__proto__"),
  fc.integer({ min: -10, max: 200 }).map(String),
  anyText(12),
);
/** Text that looks like a share link: key=value parts, joined by "&", with some keys repeated, missing or unknown. */
const linkLike = fc
  .array(fc.tuple(fc.oneof(fc.constantFrom(...KEYS), anyText(4)), value), { maxLength: 11 })
  .map((parts) => parts.map(([k, v]) => k + "=" + v).join("&"))
  .chain((t) => fc.constantFrom(t, "#" + t));

/** A valid link with one part replaced, dropped, duplicated or moved, so that inputs land near the edge of what the decoder accepts. */
const mutated = fc
  .tuple(fc.constantFrom(...settingIds), fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 }), value, fc.constantFrom("replace", "drop", "repeat", "swap", "none"))
  .map(([settingId, i, j, v, how]) => {
    const parts = (G.encodeLink({ settingId, seed: "fuzz", width: 30, height: 30, levels: G.defaultLevels(settingId), density: "normal", hazards: "normal" }) as string).split("&");
    if (how === "replace") parts[i] = parts[i].split("=")[0] + "=" + v;
    if (how === "drop") parts.splice(i, 1);
    if (how === "repeat") parts.push(parts[i]);
    if (how === "swap") [parts[i], parts[j]] = [parts[j], parts[i]];
    return parts.join("&");
  });

/** Parameters that are valid apart from the seed, which can be anything (too long, or with a lone surrogate). */
const params = fc.constantFrom(...settingIds).chain((settingId) =>
  fc.record({
    settingId: fc.constant(settingId),
    seed: anyText(70).filter((s) => s.length > 0),
    width: fc.integer({ min: 5, max: 100 }),
    height: fc.integer({ min: 5, max: 100 }),
    levels: fc.constantFrom(...G.levelChoices(settingId)),
    density: fc.constantFrom("sparse", "normal", "busy"),
    hazards: fc.constantFrom("none", "normal", "many"),
  }) as fc.Arbitrary<LinkParams>,
);

const hasLoneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

/** What every decode result must look like, whatever the input. */
function checkResult(text: string) {
  const r = G.decodeLink(text);
  if (!r.ok) { expect(typeof r.reason).toBe("string"); expect(r.reason.length).toBeGreaterThan(0); return; }
  // An accepted link carries only values the generators accept, and writing it out again gives a link that decodes the same.
  expect(G.linkProblem(r.params)).toBeNull();
  const again = G.encodeLink(r.params);
  expect(again).not.toBeNull();
  const r2 = G.decodeLink(again as string);
  expect(r2.ok && r2.params).toEqual(r.params);
}

describe("share link fuzzing", () => {
  it("never throws on arbitrary text, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(anyText(200), (text) => checkResult(text)));
  });
  it("never throws on link-shaped text, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(linkLike, (text) => checkResult(text)), { numRuns: 3000 });
  });
  it("never throws on a damaged valid link, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(mutated, (text) => checkResult(text)), { numRuns: 2000 });
  });
  it("round trips every valid link, and refuses to write the ones it could not read back", async () => {
    await fc.assert(fc.property(params, (p) => {
      const text = G.encodeLink(p);
      const writable = p.seed.length <= 64 && !hasLoneSurrogate(p.seed);
      expect(text !== null, `encodeLink returned ${text === null ? "null" : "a link"} for seed ${JSON.stringify(p.seed)}`).toBe(writable);
      if (text === null) return;
      const r = G.decodeLink(text);
      expect(r.ok && r.params).toEqual(p);
      expect(r.ok && r.versionMatches).toBe(true);
    }));
  });
});

/* ---- Map links: the link that carries the map itself (src/core/map-link.ts, issue #81) ----------------------------------------- */

const word = fc.oneof({ weight: 6, arbitrary: fc.constantFrom("", "a note", "Goblin 1", "#07080b", "constructor", "__proto__", "toString") }, { weight: 1, arbitrary: anyText(12) });
/** A floor or object id as a file can hold it: a name that every object has is left out, because no map with one can get a link. */
const newerId = word.map((s) => (s in Object.prototype || !s ? "from_a_newer_version" : s));
const side = fc.constantFrom("n", "w");
/** A small raw map with anything in it: unknown ids, props and kinds, stairs that lead somewhere or nowhere. canonical() makes it a map. */
const anyMap: fc.Arbitrary<GridMap> = fc.integer({ min: 1, max: 6 }).chain((width) => fc.integer({ min: 1, max: 6 }).chain((height) => {
  const cell = fc.option(fc.record({ terrainId: fc.oneof(fc.constantFrom(...TERRAINS.map((t) => t.terrainId)), newerId), passable: fc.boolean(), difficult: fc.boolean(), note: word }), { freq: 3 });
  const edge = fc.record({ x: fc.integer({ min: 0, max: width }), y: fc.integer({ min: 0, max: height }), side, type: fc.constantFrom("wall", "door", "window", "secret"), state: fc.constantFrom("open", "closed", "locked", null), variant: fc.oneof(fc.constantFrom(null, "iron", "archway", "slit", "fence", "iron_gate"), word) });
  const props = fc.record({
    locked: fc.boolean(), trapDC: fc.option(fc.integer({ min: 0, max: 30 })), label: word, variant: fc.constantFrom("cherry", "marble", "", "nope"), side: fc.constantFrom("ally", "neutral"),
    linkedLevelId: fc.constantFrom("L0", "L1", "gone", null), linkedObjectId: fc.constantFrom("O0.0", "O0.1", "O1.0", "gone", null),
  }, { requiredKeys: [] });
  const object = fc.record({ typeId: fc.oneof(fc.constantFrom(...CATALOG.map((e) => e.typeId)), newerId), x: fc.integer({ min: 0, max: width }), y: fc.integer({ min: 0, max: height }), rotation: fc.constantFrom(0, 90, 180, 270), w: fc.integer({ min: 1, max: 3 }), h: fc.integer({ min: 1, max: 3 }), props,
    more: fc.dictionary(word, fc.jsonValue({ maxDepth: 2 }), { maxKeys: 2 }) });
  const level = fc.record({
    name: word, elevation: fc.integer({ min: -30, max: 30 }),
    lighting: fc.record({ ambient: fc.option(fc.double({ min: 0, max: 1, noNaN: true })), fogColor: fc.option(word), fogDensity: fc.constantFrom(null, 0.1), openSky: fc.constantFrom(null, true, false) }),
    cells: fc.array(fc.array(cell, { minLength: width, maxLength: width }), { minLength: height, maxLength: height }),
    edges: fc.array(edge, { maxLength: 8 }), objects: fc.array(object, { maxLength: 5 }),
  });
  return fc.record({ name: word, settingId: fc.oneof(fc.constantFrom(...settingIds), word), seed: fc.option(word), gridFeetPerCell: fc.constantFrom(5, 10), levels: fc.array(level, { minLength: 1, maxLength: 2 }) }).map((m) => canonical({
    ...m,
    levels: m.levels.map((L, i) => ({ ...L, id: "L" + i, width, height, objects: L.objects.map((o, j) => ({ ...o, id: "O" + i + "." + j, props: Object.fromEntries([...Object.entries(o.more), ...Object.entries(o.props)]) })) })),
  }));
}));

/** A map with its ids replaced by their places; a link to nothing becomes null. */
function placed(map: GridMap): string {
  const m = canonical(map), names = new Map<string, string>();
  m.levels.forEach((L, i) => { names.set(L.id, "L" + i); L.objects.forEach((o, j) => names.set(o.id, "O" + i + "." + j)); });
  for (const L of m.levels) {
    L.id = names.get(L.id)!;
    for (const o of L.objects) { o.id = names.get(o.id)!; o.props.linkedLevelId = names.get(o.props.linkedLevelId!) ?? null; o.props.linkedObjectId = names.get(o.props.linkedObjectId!) ?? null; }
  }
  m.id = "";
  return JSON.stringify(m);
}

/** Whatever the text, the decoder answers: a map that canonical() accepts, or a reason. */
async function checkOpen(text: string): Promise<void> {
  const r = await decodeMapLink(text);
  if (r.ok) expect(() => canonical(r.map)).not.toThrow();
  else expect(r.reason.length).toBeGreaterThan(0);
}
const linkOf = async (m: GridMap) => { const r = await encodeMapLink(m); if (!r.ok) throw new Error(r.reason); return r.text; };
const written = (json: string) => "map=1." + deflateRawSync(json).toString("base64url");

describe("map link fuzzing", () => {
  it("round trips any map through the game master's link", async () => {
    await fc.assert(fc.asyncProperty(anyMap, async (m) => {
      const r = await decodeMapLink(await linkOf(m));
      expect(r.ok && placed(r.map)).toBe(placed(m));
    }), { numRuns: 200 });
  }, 20_000); // 200 maps: near the usual 5 seconds on a busy computer
  it("writes a players' link for any level of any map, with one level and nothing for the game master", async () => {
    await fc.assert(fc.asyncProperty(anyMap, fc.nat(), async (m, n) => {
      const r = await decodeMapLink(await linkOf(linkPlayerCopy(m, n % m.levels.length)));
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const [L, ...rest] = r.map.levels;
      expect([rest.length, r.map.seed, r.map.name, L.name, r.warnings]).toEqual([0, null, "Shared map", "Level 1", []]);
      expect(L.cells.flat().filter((c) => c && (c.note || !TERRAINS.some((t) => t.terrainId === c.terrainId)))).toEqual([]);
      expect(L.edges.filter((e) => e.type === "secret")).toEqual([]);
      for (const o of L.objects) {
        const { variant, ...props } = o.props;
        expect(CATALOG.find((e) => e.typeId === o.typeId && !e.dmOnly && !e.creature), o.typeId).toBeTruthy();
        expect(props).toEqual({ locked: false, trapDC: null, label: "", linkedLevelId: null, linkedObjectId: null });
        expect([undefined, "cherry", "marble"]).toContain(variant);
      }
    }), { numRuns: 200 });
  }, 20_000); // 200 maps: near the usual 5 seconds on a busy computer
  it("never throws on arbitrary text", async () => {
    const text = fc.oneof(anyText(60), fc.string({ unit: fc.constantFrom(..."ABCxyz019-_=. %#"), maxLength: 120 }).map((s) => "map=1." + s), anyText(20).map((s) => "map=" + s));
    await fc.assert(fc.asyncProperty(text, checkOpen), { numRuns: 300 });
  });
  it("never throws on an altered or cut link", async () => {
    const link = await linkOf(Generators.newMap("dungeon", "fuzz", { levels: 2, width: 14, height: 12 }));
    const at = fc.integer({ min: 0, max: link.length - 1 }), ch = fc.constantFrom(..."AZaz059-_=. %#");
    const altered = fc.oneof(
      at.map((i) => link.slice(0, i)),
      fc.tuple(at, ch).map(([i, c]) => link.slice(0, i) + c + link.slice(i + 1)),
      fc.tuple(at, at).map(([i, j]) => link.slice(0, i) + link.slice(j)),
      ch.map((c) => link + c),
    );
    await fc.assert(fc.asyncProperty(altered, checkOpen), { numRuns: 300 });
    const half = await decodeMapLink(link.slice(0, link.length / 2));
    expect(half.ok).toBe(false);
  });
  it("never throws when a value inside a link is replaced by another", async () => {
    const link = await linkOf(Generators.newMap("crypt", "fuzz", { levels: 2, width: 12, height: 12 }));
    const json = inflateRawSync(Buffer.from(link.slice(6), "base64url")).toString("utf8");
    const value = fc.oneof(fc.jsonValue({ maxDepth: 2 }), fc.constantFrom(-1, 0, 1, 1.5, 200, 201, 1e9, 1e308, "constructor", "__proto__", [] as never[]));
    await fc.assert(fc.asyncProperty(fc.array(fc.nat(), { minLength: 1, maxLength: 12 }), value, fc.boolean(), async (path, v, cut) => {
      const data = JSON.parse(json);
      let node: any = data, key = "";
      for (const step of path) {
        if (key) node = node[key];
        const keys = node && typeof node === "object" ? Object.keys(node) : [];
        if (!keys.length) break;
        key = keys[step % keys.length];
        if (!node[key] || typeof node[key] !== "object" || !Object.keys(node[key]).length) break;
      }
      if (node && typeof node === "object" && key) { if (cut && Array.isArray(node)) node.splice(Number(key), 1); else node[key] = v; }
      await checkOpen(written(JSON.stringify(data)));
    }), { numRuns: 600 });
  });
  it("gives a result for any JSON value in place of the compact form", async () => {
    await fc.assert(fc.property(fc.jsonValue(), fc.array(fc.jsonValue(), { maxLength: 9 }), (v, tail) => {
      for (const data of [v, [1, v], [1, 2, v, v, v, v, tail], [1, 2, "n", "dungeon", 5, null, [tail]]]) {
        const r = unpackMap(data);
        expect(typeof r.ok).toBe("boolean");
      }
    }), { numRuns: 300 });
  });
  it("stops an oversized inflate long before it fills the memory", async () => {
    // 60 million bytes of spaces make a link of under 100,000 characters.
    const bomb = written(" ".repeat(60_000_000));
    expect(bomb.length).toBeLessThan(100_000);
    const before = process.memoryUsage().arrayBuffers;
    expect(await decodeMapLink(bomb)).toEqual({ ok: false, reason: "the map is too large for a link" });
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(20_000_000);
  });
});
