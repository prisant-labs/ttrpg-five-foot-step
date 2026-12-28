// Share links that carry a whole map (issue #81), src/core/map-link.ts: what a players' link leaves out, what a game master's link keeps, and what
// is refused. Round trips of the samples are in share-link.test.ts, and generated input is in share-link-fuzz.test.ts.
import { createHash } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CATALOG, CATALOG_BY_ID, Generators, MAP_LINK_MAX_BYTES, MAP_LINK_MAX_CHARS, MAP_LINK_MAX_DEPTH, MAP_LINK_MAX_EDGES, MAP_LINK_MAX_LABELS, MAP_LINK_MAX_LEVELS, MAP_LINK_MAX_LIGHTS, MAP_LINK_MAX_OBJECTS,
  MAP_LINK_MAX_SAVED, MAP_LINK_MAX_SECRETS, MAP_LINK_READ_MAX_CHARS, MAP_LINK_VERSION, MAP_LINK_WARN_CHARS, RESIZED, SEE_THROUGH, TERRAINS, canonical, coveredPieces, decodeMapLink, effSize, encodeMapLink, getEdge,
  isMapLink, linkPlayerCopy, makeCell, makeLevel, makeMap, makeObject, mapLinksSupported, objectLayer, packMap, playerLighting, playerView, setEdge, unpackMap,
  type CatalogEntry, type GridMap, type Lighting, type MapObject, type MapLinkDecoded, type MapLinkEncoded, withoutCovered,
} from "../src/core";

/** The text of the link for a map. */
async function linkOf(map: GridMap): Promise<string> {
  const r: MapLinkEncoded = await encodeMapLink(map);
  if (!r.ok) throw new Error("expected a link: " + r.reason);
  return r.text;
}
async function open(text: string): Promise<GridMap> {
  const r: MapLinkDecoded = await decodeMapLink(text);
  if (!r.ok) throw new Error("expected the link to open: " + r.reason);
  return r.map;
}
async function refusal(text: string): Promise<string> {
  const r = await decodeMapLink(text);
  if (r.ok) throw new Error("expected the link to be refused");
  return r.reason;
}
/** The documented form, read and written with Node's own zlib: "map=1." and base64url of the zlib deflate of the JSON. */
const inflated = (text: string) => inflateSync(Buffer.from(text.slice(text.indexOf(".") + 1), "base64url")).toString("utf8");
const written = (json: string | Buffer) => "map=1." + deflateSync(json).toString("base64url");
const crafted = (data: unknown) => written(JSON.stringify(data));

/** A map with every id replaced by its place, so that two maps can be compared apart from their ids. A link to nothing becomes null. */
function withoutIds(map: GridMap): string {
  const m = canonical(map), names = new Map<string, string>();
  m.levels.forEach((L, i) => { names.set(L.id, "level " + i); L.objects.forEach((o, j) => names.set(o.id, "object " + i + " " + j)); });
  m.id = "";
  for (const L of m.levels) {
    L.id = names.get(L.id)!;
    for (const o of L.objects) {
      o.id = names.get(o.id)!;
      o.props.linkedLevelId = names.get(o.props.linkedLevelId!) ?? null;
      o.props.linkedObjectId = names.get(o.props.linkedObjectId!) ?? null;
    }
  }
  return JSON.stringify(m);
}

/** A room of 6 by 4 squares with walls, a door and one secret door between two squares of floor, on each of two levels joined by stairs. */
function twoLevels(): GridMap {
  const m = makeMap({ name: "Smugglers under the mill", settingId: "dungeon", width: 12, height: 10, seed: "my secret seed" });
  m.levels.push(makeLevel({ name: "Where the chest is hidden", width: 12, height: 10, elevation: -10 }));
  for (const L of m.levels) {
    for (let y = 2; y < 6; y++) for (let x = 2; x < 8; x++) L.cells[y][x] = makeCell("stone");
    for (let x = 2; x < 8; x++) { setEdge(L, x, 2, "n", { type: "wall" }); setEdge(L, x, 6, "n", { type: "wall" }); }
    for (let y = 2; y < 6; y++) { setEdge(L, 2, y, "w", { type: "wall" }); setEdge(L, 8, y, "w", { type: "wall" }); }
    setEdge(L, 5, 3, "w", { type: "secret" });
    setEdge(L, 3, 6, "n", { type: "door", state: "locked", variant: "iron" });
  }
  const [a, b] = m.levels;
  a.cells[2][2]!.note = "The floor sounds hollow here.";
  const down = makeObject("stairs_down", 2, 2), up = makeObject("stairs_up", 2, 2);
  Object.assign(down.props, { linkedLevelId: b.id, linkedObjectId: up.id });
  Object.assign(up.props, { linkedLevelId: a.id, linkedObjectId: down.id });
  const chest = makeObject("chest", 3, 3);
  Object.assign(chest.props, { locked: true, trapDC: 15, label: "The guild's takings", variant: "not-a-variant", gmOnly: "poison needle" });
  const table = makeObject("table", 4, 4);
  table.props.variant = "cherry";
  const unknown = makeObject("barrel", 6, 4);
  unknown.typeId = "hidden_horror_from_a_newer_version";
  const goblin = makeObject("goblin", 7, 2);
  goblin.props.label = "Skiv the informer";
  a.objects.push(down, chest, table, unknown, goblin, makeObject("pit", 4, 2), makeObject("note_pin", 6, 2));
  b.objects.push(up);
  return canonical(m);
}

describe("map link: the text", () => {
  it("is map=1. and the base64url of the zlib deflate of JSON that carries the link's version and the schema version", async () => {
    const text = await linkOf(twoLevels());
    expect(text).toMatch(/^map=1\.[A-Za-z0-9_-]+$/);
    const packed = JSON.parse(inflated(text));
    expect(packed.slice(0, 2)).toEqual([MAP_LINK_VERSION, 2]);
    expect(isMapLink(text)).toBe(true);
    expect(isMapLink("#" + text)).toBe(true);
    for (const other of ["v=3&s=dungeon&seed=a&w=30&h=30&l=1&d=normal&z=normal", "maps=1.abc", "", "##map=1.a"]) expect(isMapLink(other), other).toBe(false);
  });
  it("holds no id of any level or object", async () => {
    const m = twoLevels(), json = inflated(await linkOf(m));
    for (const L of m.levels) { expect(json).not.toContain(L.id); for (const o of L.objects) expect(json).not.toContain(o.id); }
    expect(json).not.toContain(m.id);
  });
  it("opens with fresh ids each time, and a leading # makes no difference", async () => {
    const text = await linkOf(twoLevels()), a = await open(text), b = await open("#" + text);
    expect(withoutIds(a)).toBe(withoutIds(b));
    const ids = (m: GridMap) => [m.id, ...m.levels.flatMap((L) => [L.id, ...L.objects.map((o) => o.id)])];
    expect(ids(a).filter((id) => ids(b).includes(id))).toEqual([]);
  });
});

describe("map link: the game master's link", () => {
  it("gives back the whole map, apart from its ids, with the stairs still joined", async () => {
    const m = twoLevels(), back = await open(await linkOf(m));
    expect(withoutIds(back)).toBe(withoutIds(m));
    const [a, b] = back.levels, down = a.objects.find((o) => o.typeId === "stairs_down")!, up = b.objects.find((o) => o.typeId === "stairs_up")!;
    expect([down.props.linkedLevelId, down.props.linkedObjectId, up.props.linkedObjectId]).toEqual([b.id, up.id, down.id]);
  });
  it("keeps unknown props, object ids, floor ids, settings and kinds of door and window, and says so as opening a file does", async () => {
    const m = twoLevels(), L = m.levels[0];
    m.settingId = "setting_from_later";
    L.cells[3][3]!.terrainId = "floor_from_later";
    setEdge(L, 4, 6, "n", { type: "window", variant: "window_from_later" });
    setEdge(L, 6, 6, "n", { type: "door", variant: "door_from_later" });
    L.objects[0].props.extra = { b: [1, null, { c: "d" }], a: false };
    const r = await decodeMapLink(await linkOf(m));
    expect(r.ok && withoutIds(r.map)).toBe(withoutIds(m));
    expect(r.ok && r.warnings.some((w) => w.includes("setting_from_later"))).toBe(true);
    expect(r.ok && r.warnings.filter((w) => w.includes("hidden_horror_from_a_newer_version"))).toHaveLength(1);
  });
  it("makes a stair link whose target is gone null", async () => {
    const m = twoLevels();
    m.levels.pop();
    const down = (await open(await linkOf(m))).levels[0].objects.find((o) => o.typeId === "stairs_down")!;
    expect([down.props.linkedLevelId, down.props.linkedObjectId]).toEqual([null, null]);
  });
  it("carries level settings it does not know, packed and unpacked (openEdges is added by another change)", () => {
    const m = twoLevels();
    Object.assign(m.levels[0].lighting, { openEdges: true, ambient: 0.25, fogColor: "#102030", fogDensity: 0.1, openSky: true });
    const r = unpackMap(JSON.parse(JSON.stringify(packMap(m))));
    const levels = (r.ok ? (r.map as GridMap).levels : []);
    expect(levels[0].lighting).toEqual({ openEdges: true, ambient: 0.25, fogColor: "#102030", fogDensity: 0.1, openSky: true });
    expect(Object.keys(levels[1].lighting).sort()).toEqual(["ambient", "fogColor", "fogDensity", "openSky"]);
  });
});

describe("map link: the players' link", () => {
  it("holds the one level asked for, as the Player copy shows it", async () => {
    const m = twoLevels(), before = JSON.stringify(m), text = await linkOf(linkPlayerCopy(m, 0)), back = await open(text);
    expect(JSON.stringify(m)).toBe(before); // the game master's map is not changed
    expect(back.levels).toHaveLength(1);
    expect([back.name, back.seed, back.settingId, back.levels[0].name, back.levels[0].elevation]).toEqual(["Shared map", null, "dungeon", "Level 1", 0]);
    const L = back.levels[0];
    expect(L.edges.filter((e) => e.type === "secret")).toEqual([]);
    expect(getEdge(L, 5, 3, "w")?.type).toBe("wall");
    expect(getEdge(L, 3, 6, "n")).toEqual({ x: 3, y: 6, side: "n", type: "door", state: "locked", variant: "iron" }); // a locked door shows as one
    expect(L.cells.flat().filter((c) => c && c.note)).toEqual([]);
    expect(L.objects.map((o) => o.typeId)).toEqual(["stairs_down", "chest", "table"]); // no goblin, pit, pin or unknown object
    for (const o of L.objects) {
      const { variant, ...rest } = o.props;
      expect(rest, o.typeId).toEqual({ locked: false, trapDC: null, label: "", linkedLevelId: null, linkedObjectId: null });
      expect(variant).toBe(o.typeId === "table" ? "cherry" : undefined);
    }
    for (const secret of ["Smugglers", "hidden", "hollow", "takings", "Skiv", "my secret seed", "poison", "not-a-variant", "horror", "gmOnly", "goblin", "note_pin"]) expect(inflated(text), secret).not.toContain(secret);
  });
  it("takes the other level when that one is asked for, and refuses a level that is not there", () => {
    const m = twoLevels();
    expect(linkPlayerCopy(m, 1).levels[0].objects.map((o) => o.typeId)).toEqual(["stairs_up"]);
    expect(linkPlayerCopy(m, 1).levels[0].elevation).toBe(0); // the height of a level says where it lies, which the picture does not
    for (const i of [2, -1, 0.5]) expect(() => linkPlayerCopy(m, i), String(i)).toThrow(/no level/);
  });
  it("replaces an unknown floor with the setting's floor and an unknown setting with Dungeon", () => {
    const m = twoLevels();
    m.settingId = "constructor";
    m.levels[0].cells[3][3]!.terrainId = "floor_from_later";
    const copy = linkPlayerCopy(m, 0);
    expect(copy.settingId).toBe("dungeon");
    expect(copy.levels[0].cells[3][3]!.terrainId).toBe("stone");
    m.settingId = "ship";
    expect(linkPlayerCopy(m, 0).levels[0].cells[3][3]!.terrainId).toBe("wood_planks");
  });
  it("holds nothing of a marker word that is put in every text a map can carry", async () => {
    const MARK = "zzmarker", text = (n: number) => MARK + n;
    // A raw map, as no editor would write it: the marker also sits in keys that canonical() does not know.
    const object = (typeId: string, x: number, more: Record<string, unknown> = {}) => ({
      id: text(x + 100), typeId, x, y: 2, rotation: 0, w: 1, h: 1, [text(1)]: text(2),
      props: { locked: true, trapDC: 12, label: text(3), linkedLevelId: text(4), linkedObjectId: text(5), side: text(6), variant: text(7), [text(8)]: text(9), note: { [text(10)]: [text(11)] }, ...more },
    });
    const cell = (terrainId: string) => ({ terrainId, passable: true, difficult: false, note: text(12), [text(13)]: text(14) });
    const raw = {
      schemaVersion: 2, id: text(15), name: text(16), settingId: text(17), seed: text(18), gridFeetPerCell: 5, [text(19)]: text(20),
      levels: [{
        id: text(21), name: text(22), elevation: 30, width: 6, height: 6, [text(23)]: text(24),
        lighting: { ambient: 0.5, fogColor: text(25), fogDensity: 0.1, openSky: null, [text(26)]: text(27) },
        cells: Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => cell(x ? "stone" : text(28 + y)))),
        edges: [
          { x: 0, y: 0, side: "n", type: "wall", state: text(34), variant: text(35), [text(36)]: 1 },
          { x: 1, y: 0, side: "n", type: "door", state: text(37), variant: text(38) },
          { x: 2, y: 0, side: "n", type: "window", state: text(39), variant: text(40) },
          { x: 3, y: 0, side: "n", type: "secret", variant: text(41) },
          { x: 4, y: 0, side: text(42), type: "wall" },
          { x: 5, y: 0, side: "n", type: text(43) },
        ],
        objects: [object("table", 0), object("chest", 1), object("stairs_down", 2), object("goblin", 3), object(text(44), 4), object("note_pin", 5)],
      }],
    } as unknown as GridMap;
    const link = await linkOf(linkPlayerCopy(raw, 0)), back = await open(link);
    expect(inflated(link).toLowerCase()).not.toContain(MARK);
    expect(JSON.stringify(back).toLowerCase()).not.toContain(MARK);
    // The check is not empty: the level is there, with its floor, its edges and the objects a player sees.
    expect(back.levels[0].cells.flat().filter(Boolean)).toHaveLength(36);
    expect(back.levels[0].edges.length).toBeGreaterThanOrEqual(3);
    expect(back.levels[0].objects.map((o) => o.typeId)).toEqual(["table", "chest", "stairs_down"]);
    expect(back.levels[0].lighting).toEqual({ ambient: 0.5, fogColor: null, fogDensity: 0.1, openSky: null });
  });
  it("keeps a fog colour that is a colour", () => {
    const m = twoLevels();
    for (const [colour, kept] of [["#07080b", "#07080b"], ["#ABC", "#ABC"], ["#12345", null], ["red", null], ["#07080b ", null], ["rgb(1,2,3)", null]] as const) {
      m.levels[0].lighting.fogColor = colour;
      expect(linkPlayerCopy(m, 0).levels[0].lighting.fogColor, colour).toBe(kept);
    }
  });
  it("shows on every level of every sample the floors, walls and objects of its Player copy", async () => {
    for (const s of Generators.SAMPLES) {
      const m = Generators.sample(s.id);
      for (let i = 0; i < m.levels.length; i++) {
        const seen = playerView(m.levels[i]), got = (await open(await linkOf(linkPlayerCopy(m, i)))).levels[0];
        expect(got.cells, s.id).toEqual(seen.cells);
        expect(got.edges, s.id).toEqual(seen.edges);
        const where = (o: GridMap["levels"][number]["objects"][number]) => [o.typeId, o.x, o.y, o.rotation, o.w, o.h];
        expect(got.objects.map(where), s.id).toEqual(seen.objects.map(where));
        expect(got.objects.filter((o) => o.props.label || o.props.linkedLevelId || CATALOG_BY_ID[o.typeId].dmOnly), s.id).toEqual([]);
      }
    }
  });
});

/** A level in the compact form: 3 by 2 squares, all stone. */
const packedLevel = (over: Record<number, unknown> = {}) => Object.assign(["Level 1", 0, 3, 2, [null, null, null, null], [["stone", 1, 0, ""]], [0, 6], [], []], over);
const packedMap = (levels: unknown[] = [packedLevel()], over: Record<number, unknown> = {}) => Object.assign([1, 2, "A map", "dungeon", 5, null, levels], over);
const object = (props?: unknown, typeId: unknown = "chest") => (props === undefined ? [typeId, 0, 0, 0, 1, 1] : [typeId, 0, 0, 0, 1, 1, props]);
/** The steps of so many "n" walls on a level 200 squares wide, row by row from the first square: the last place of a row holds none. */
const steps = (count: number) => Array.from({ length: count }, (_, i) => (i ? (i % 200 ? 2 : 4) : 0));

describe("map link: a link from a stranger", () => {
  it("opens the smallest crafted link, so the refusals below fail for their own reason", async () => {
    expect((await open(crafted(packedMap()))).levels[0].cells.flat().filter(Boolean)).toHaveLength(6);
  });
  it.each([
    ["text that is no map link", "v=3&s=dungeon", /not a Five Foot Step map link/],
    ["no version", "map=abc", /damaged/],
    ["a newer link version", "map=2.abc", /newer version/],
    ["nothing after the version", "map=1.", /damaged/],
    ["a character outside base64url", "map=1.ab*d", /damaged/],
    ["an impossible base64 length", "map=1.abcde", /damaged/],
    ["bytes that are not deflate", "map=1.AAAAAAAA", /damaged/],
    ["more than 100,000 characters", "map=1." + "A".repeat(MAP_LINK_READ_MAX_CHARS), /too long/],
    ["more than 2,000,000 bytes after inflating", written(Buffer.alloc(MAP_LINK_MAX_BYTES + 1, 32)), /too large/],
    ["bytes that are not UTF-8", written(Buffer.from([0x22, 0xff, 0x22])), /damaged/],
    ["text that is not JSON", written("[1,2,"), /damaged/],
    ["JSON that is a number", crafted(7), /damaged/],
    ["JSON that is an object", crafted({ schemaVersion: 2, levels: [] }), /damaged/],
    ["another form version", crafted(packedMap(undefined, { 0: 2 })), /newer version/],
    ["a newer schema", crafted(packedMap(undefined, { 1: 3 })), /newer version/],
    ["no schema version", crafted(packedMap(undefined, { 1: null })), /damaged/],
    ["no level", crafted(packedMap([])), /damaged/],
    ["21 levels", crafted(packedMap(Array.from({ length: MAP_LINK_MAX_LEVELS + 1 }, () => packedLevel()))), /more than 20 levels/],
    ["10,001 objects", crafted(packedMap([packedLevel({ 8: Array(5000).fill(object()) }), packedLevel({ 8: Array(5001).fill(object()) })])), /more than 10000 objects/],
    ["a level 201 squares wide", crafted(packedMap([packedLevel({ 2: 201 })])), /larger than 200/],
    ["a level a thousand million squares high", crafted(packedMap([packedLevel({ 3: 1e9 })])), /larger than 200/],
    ["a level of no width", crafted(packedMap([packedLevel({ 2: 0 })])), /larger than 200/],
    ["a run longer than the level", crafted(packedMap([packedLevel({ 6: [0, 1e12] })])), /damaged/],
    ["runs that stop short", crafted(packedMap([packedLevel({ 6: [0, 5] })])), /damaged/],
    ["a run of nothing", crafted(packedMap([packedLevel({ 6: [0, 0, 0, 6] })])), /damaged/],
    ["a floor number that is not there", crafted(packedMap([packedLevel({ 6: [1, 6] })])), /damaged/],
    ["an edge outside the level", crafted(packedMap([packedLevel({ 7: [["wall", null, null, [1000]]] })])), /damaged/],
    ["an edge before the level", crafted(packedMap([packedLevel({ 7: [["wall", null, null, [4, -5]]] })])), /damaged/],
    ["more edges than the level can hold", crafted(packedMap([packedLevel({ 7: [["wall", null, null, Array(30).fill(0)]] })])), /damaged/],
    ["an unknown type of edge", crafted(packedMap([packedLevel({ 7: [["x".repeat(500), null, null, [0]]] })])), /damaged/],
    ["an edge variant that is a list", crafted(packedMap([packedLevel({ 7: [["door", null, [1, 2], [0]]] })])), /damaged/],
    ["a stair to a level that is not there", crafted(packedMap([packedLevel({ 8: [object({ linkedLevelId: 1 })] })])), /damaged/],
    ["a stair to an object that is not there", crafted(packedMap([packedLevel({ 8: [object({ linkedObjectId: [0, 1] })] })])), /damaged/],
    ["a stair that names an id", crafted(packedMap([packedLevel({ 8: [object({ linkedObjectId: "obj_1" })] })])), /damaged/],
    ["an object without a type", crafted(packedMap([packedLevel({ 8: [object(undefined, 4)] })])), /damaged/],
  ])("refuses %s with a reason, not an error", async (_name, text, reason) => {
    expect(await refusal(text as string)).toMatch(reason as RegExp);
  });
  it("opens a map of exactly 10,000 objects", async () => {
    const half = () => packedLevel({ 8: Array(MAP_LINK_MAX_OBJECTS / 2).fill(object()) });
    expect((await open(crafted(packedMap([half(), half()])))).levels.map((L) => L.objects.length)).toEqual([5000, 5000]);
  });
  it("reads a link that inflates to exactly 2,000,000 bytes", async () => {
    const json = JSON.stringify(packedMap());
    expect((await open(written(json + " ".repeat(MAP_LINK_MAX_BYTES - json.length)))).levels).toHaveLength(1);
  });
  it("counts the 100,000 characters without the #", async () => {
    const longest = "map=1." + "A".repeat(MAP_LINK_READ_MAX_CHARS - 6);
    for (const text of [longest, "#" + longest]) expect(await refusal(text)).not.toMatch(/too long/);
    for (const text of [longest + "A", "#" + longest + "A"]) expect(await refusal(text)).toMatch(/too long/);
  });
  /** So many lists inside one another, as JSON text. */
  const nest = (depth: number) => "[".repeat(depth) + "]".repeat(depth);
  /** Every place in a link where a value may have a form that this version does not know, with "HERE" for the value. */
  const places: [string, unknown][] = [
    ["a prop", packedMap([packedLevel({ 8: [object({ extra: "HERE" })] })])],
    ["a further level setting", packedMap([packedLevel({ 4: [null, null, null, null, { later: "HERE" }] })])],
    ["a level setting", packedMap([packedLevel({ 4: [null, "HERE", null, null] })])],
    ["the name of a level", packedMap([packedLevel({ 0: "HERE" })])],
    ["the height of a level", packedMap([packedLevel({ 1: "HERE" })])],
    ["the name of the map", packedMap(undefined, { 2: "HERE" })],
    ["the setting", packedMap(undefined, { 3: "HERE" })],
    ["the feet of a square", packedMap(undefined, { 4: "HERE" })],
    ["the seed", packedMap(undefined, { 5: "HERE" })],
  ];
  const TOO_DEEP = "the map holds a value that is nested too deeply for a link";
  it.each(places)("opens %s that nests 100 deep and refuses one that nests deeper, with the same reason at any depth", async (_name, data) => {
    const at = (depth: number) => written(JSON.stringify(data).replace('"HERE"', nest(depth)));
    expect((await decodeMapLink(at(MAP_LINK_MAX_DEPTH))).ok).toBe(true);
    for (const depth of [MAP_LINK_MAX_DEPTH + 1, 3_000, 200_000]) expect(await refusal(at(depth)), String(depth)).toBe(TOO_DEEP);
  });
  it("counts the lists and objects, not the brackets inside a text", async () => {
    const map = await open(crafted(packedMap([packedLevel({ 8: [object({ label: "[{".repeat(5_000) })] })])));
    expect(map.levels[0].objects[0].props.label).toHaveLength(10_000);
    const mixed = JSON.parse('{"a":'.repeat(MAP_LINK_MAX_DEPTH + 1) + "1" + "}".repeat(MAP_LINK_MAX_DEPTH + 1));
    expect(await refusal(crafted(packedMap([packedLevel({ 8: [object({ extra: mixed })] })])))).toBe(TOO_DEEP);
  });
  it("gives a reason, not an error, for a value nested too deep, when it writes", async () => {
    const m = makeMap({ width: 5, height: 5 }), why = async (depth: number) => {
      m.levels[0].objects[0].props.extra = JSON.parse(nest(depth));
      const r = await encodeMapLink(m);
      return r.ok ? "a link" : r.reason;
    };
    m.levels[0].objects.push(makeObject("barrel", 1, 1));
    expect([await why(MAP_LINK_MAX_DEPTH), await why(MAP_LINK_MAX_DEPTH + 1), await why(200_000)]).toEqual(["a link", TOO_DEEP, TOO_DEEP]);
  });
  it("refuses floor names and notes that the map would repeat past the limit, however short the link", async () => {
    const big = packedLevel({ 2: 200, 3: 200, 5: [["stone", 1, 0, "n".repeat(500)]], 6: [0, 40000] });
    expect(await refusal(crafted(packedMap([big])))).toMatch(/too large/);
    const edges = packedLevel({ 2: 200, 3: 200, 6: [-1, 40000], 7: [["window", null, "v".repeat(1000), steps(5000)]] });
    expect(await refusal(crafted(packedMap([edges])))).toMatch(/too large/);
    expect(unpackMap(packedMap([edges]))).toEqual({ ok: false, reason: "the map is too large for a link" }); // before it is built
  });
  it.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])("never crashes or changes a prototype for the name %s", async (name) => {
    const before = Object.getOwnPropertyNames(Object.prototype).sort();
    expect(await refusal(crafted(packedMap([packedLevel({ 8: [object(undefined, name)] })])))).toMatch(/object with a name/);
    expect(await refusal(crafted(packedMap([packedLevel({ 5: [[name, 1, 0, ""]] })])))).toMatch(/floor with a name/);
    // As a setting, a kind of door, a variant, a prop or a level setting it is an ordinary unknown thing. JSON.parse makes "__proto__" an own key.
    const named = JSON.parse('{"' + name + '":{"x":1},"variant":"' + name + '"}');
    const level = packedLevel({ 4: [null, name, null, null, named], 7: [["door", name, name, [0]], ["window", null, name, [2]]], 8: [object(named)] });
    const map = await open(crafted(packedMap([level], { 2: name, 3: name })));
    expect(map.settingId).toBe(name);
    const props = map.levels[0].objects[0].props;
    expect(Object.hasOwn(props, name) && props.variant === name).toBe(true);
    expect(Object.getPrototypeOf(props)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(map.levels[0].lighting)).toBe(Object.prototype);
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
    expect((Object.prototype as any).x).toBeUndefined();
    const copy = linkPlayerCopy(map, 0);
    expect([copy.settingId, copy.levels[0].edges[0].variant, copy.levels[0].edges[1].variant, copy.levels[0].objects[0].props.variant]).toEqual(["dungeon", "wood", null, undefined]);
  });
});

describe("map link: what gets no link", () => {
  afterEach(() => vi.unstubAllGlobals());
  const why = async (m: GridMap) => { const r = await encodeMapLink(m); return r.ok ? "a link of " + r.text.length : r.reason; };
  it("gives a reason instead of a link that could not be opened", async () => {
    const levels = makeMap({ width: 5, height: 5 });
    for (let i = 0; i < MAP_LINK_MAX_LEVELS; i++) levels.levels.push(makeLevel({ width: 5, height: 5 }));
    expect(await why(levels)).toMatch(/more than 20 levels/);
    const objects = makeMap({ width: 5, height: 5 });
    for (let i = 0; i <= MAP_LINK_MAX_OBJECTS; i++) objects.levels[0].objects.push(makeObject("barrel", 1, 1));
    expect(await why(objects)).toMatch(/more than 10000 objects/);
    const floor = makeMap({ width: 5, height: 5 });
    floor.levels[0].cells[0][0] = makeCell("toString");
    expect(await why(floor)).toMatch(/floor with a name/);
    const typed = makeMap({ width: 5, height: 5 }), o = makeObject("barrel", 1, 1);
    o.typeId = "constructor"; // canonical() keeps it as any unknown kind, and the link refuses the name
    typed.levels[0].objects.push(o);
    expect(await why(typed)).toMatch(/object with a name/);
    const broken = makeMap({ width: 5, height: 5 });
    broken.levels.push(null as never); // canonical() throws on a level that is nothing
    expect(await why(broken)).toMatch(/cannot carry/);
  });
  it("says that a map is too large when its JSON or its link would be", async () => {
    const long = makeMap({ width: 100, height: 100 });
    long.levels[0].cells[0][0] = makeCell("stone", "a".repeat(MAP_LINK_MAX_BYTES));
    expect(await why(long)).toMatch(/too large/);
    // Notes that deflate cannot shorten: the JSON fits, and the link is longer than is read.
    let s = 7;
    const letter = () => String.fromCharCode(33 + ((s = (s * 48271) % 2147483647) % 90));
    const noisy = makeMap({ width: 100, height: 100 });
    for (let i = 0; i < 100; i++) noisy.levels[0].cells[0][i] = makeCell("stone", Array.from({ length: 3000 }, letter).join(""));
    expect(await why(noisy)).toMatch(/too large/);
  });
  it("says so where the browser has no compression", async () => {
    expect(mapLinksSupported()).toBe(true);
    const text = await linkOf(twoLevels());
    vi.stubGlobal("CompressionStream", undefined);
    expect(mapLinksSupported()).toBe(false);
    expect(await why(twoLevels())).toMatch(/cannot make map links/);
    expect(await refusal(text)).toMatch(/too old/);
  });
  it("has the limits the Share dialog is to use", () => {
    expect([MAP_LINK_WARN_CHARS, MAP_LINK_MAX_CHARS, MAP_LINK_READ_MAX_CHARS, MAP_LINK_MAX_BYTES, MAP_LINK_MAX_LEVELS, MAP_LINK_MAX_OBJECTS, MAP_LINK_MAX_EDGES, MAP_LINK_MAX_SAVED, MAP_LINK_MAX_LIGHTS, MAP_LINK_MAX_SECRETS, MAP_LINK_MAX_LABELS, MAP_LINK_MAX_DEPTH])
      .toEqual([2000, 32000, 100000, 2000000, 20, 10000, 10000, 4500000, 600, 500, 500, 100]);
  });
});

// A short link costs one click, so what it stands for has to stay small enough to draw and to keep.
describe("map link: what the editor has to draw and keep", () => {
  afterEach(() => vi.unstubAllGlobals());
  const walls = (count: number) => packedMap([packedLevel({ 2: 200, 3: 200, 6: [0, 40000], 7: [["wall", null, null, steps(count)]] })]);
  const why = async (m: GridMap) => { const r = await encodeMapLink(m); return r.ok ? "a link of " + r.text.length : r.reason; };

  it("opens a level of 10,000 walls and refuses one more, when it reads and when it writes", async () => {
    expect((await open(crafted(walls(MAP_LINK_MAX_EDGES)))).levels[0].edges).toHaveLength(10_000);
    expect(await refusal(crafted(walls(MAP_LINK_MAX_EDGES + 1)))).toBe("a level of the map has more than 10000 walls, doors and windows");
    const m = makeMap({ width: 200, height: 200 });
    for (let i = 0; i <= MAP_LINK_MAX_EDGES; i++) m.levels[0].edges.push({ x: i % 200, y: Math.floor(i / 200), side: "n", type: "wall", state: null, variant: null });
    expect(await why(m)).toBe("a level of the map has more than 10000 walls, doors and windows");
    // The limit is for one level, over all the kinds of wall that it has.
    const two = walls(MAP_LINK_MAX_EDGES) as any;
    two[6][0][7].push(["door", "closed", "wood", [1]]);
    expect(await refusal(crafted(two))).toMatch(/more than 10000 walls/);
  });
  const objects = (typeId: string, count: number) => packedLevel({ 8: Array(count).fill(object(undefined, typeId)) });
  it("opens a level of 600 pieces that give light and refuses one more, when it reads and when it writes", async () => {
    // The limit is for one level, and a piece that gives no light does not count.
    const full = [...objects("torch", MAP_LINK_MAX_LIGHTS - 1)[8] as unknown[], object(undefined, "bonfire"), object(undefined, "crate"), object(undefined, "from_later")];
    expect((await open(crafted(packedMap([packedLevel({ 8: full }), objects("torch", 5)])))).levels[0].objects).toHaveLength(602);
    const reason = "a level of the map has more than 600 pieces that give light";
    expect(await refusal(crafted(packedMap([packedLevel(), objects("torch", MAP_LINK_MAX_LIGHTS + 1)])))).toBe(reason);
    const m = makeMap({ width: 50, height: 50 });
    for (let i = 0; i <= MAP_LINK_MAX_LIGHTS; i++) m.levels[0].objects.push(makeObject("torch", i % 50, Math.floor(i / 50)));
    expect(await why(m)).toBe(reason);
  });
  it("opens a level of 500 secret doors and refuses one more, when it reads, when it writes and when it makes the players' copy", async () => {
    const secrets = (count: number) => packedMap([packedLevel({ 2: 200, 3: 200, 6: [0, 40000], 7: [["secret", null, null, steps(count)], ["wall", null, null, [1]]] })]);
    expect((await open(crafted(secrets(MAP_LINK_MAX_SECRETS)))).levels[0].edges).toHaveLength(501);
    const reason = "a level of the map has more than 500 secret doors";
    expect(await refusal(crafted(secrets(MAP_LINK_MAX_SECRETS + 1)))).toBe(reason);
    const m = makeMap({ width: 200, height: 200 });
    for (let i = 0; i <= MAP_LINK_MAX_SECRETS; i++) m.levels[0].edges.push({ x: i % 200, y: Math.floor(i / 200), side: "n", type: "secret", state: null, variant: null });
    expect(await why(m)).toBe(reason);
    expect(() => linkPlayerCopy(m, 0)).toThrow("This level has more than 500 secret doors, which is too many for a link.");
    m.levels[0].edges.pop();
    expect(linkPlayerCopy(m, 0).levels).toHaveLength(1);
  });
  it("counts the secret doors of a level over all their kinds", async () => {
    // North walls in the first rows, and west walls in the first row for the second kind.
    const west = (count: number) => Array.from({ length: count }, (_, i) => (i ? 2 : 1));
    const two = (first: number, second: number) => crafted(packedMap([packedLevel({ 2: 200, 3: 200, 6: [0, 40000], 7: [["secret", null, null, steps(first)], ["secret", null, "later", west(second)]] })]));
    expect((await open(two(300, 200))).levels[0].edges).toHaveLength(500);
    expect(await refusal(two(300, 201))).toBe("a level of the map has more than 500 secret doors");
  });
  it("opens a level of 500 pieces with a label and refuses one more, when it reads and when it writes", async () => {
    const reason = "a level of the map has more than 500 pieces with a label";
    const level = (count: number, more: unknown[] = []) => packedLevel({ 8: [...Array(count).fill(object({ label: "a" })), ...more] });
    // An empty label, a label that is no text and a piece without one do not count, and the limit is for one level.
    const others = [object({ label: "" }), object({ label: 7 }), object({ variant: "x" }), object()];
    expect((await open(crafted(packedMap([level(MAP_LINK_MAX_LABELS, others), level(5)])))).levels[0].objects).toHaveLength(504);
    expect(await refusal(crafted(packedMap([packedLevel(), level(MAP_LINK_MAX_LABELS + 1)])))).toBe(reason);
    const m = makeMap({ width: 30, height: 30 });
    for (let i = 0; i <= MAP_LINK_MAX_LABELS; i++) { const o = makeObject("barrel", i % 30, Math.floor(i / 30)); o.props.label = "Barrel " + i; m.levels[0].objects.push(o); }
    expect(await why(m)).toBe(reason);
    expect((await encodeMapLink(linkPlayerCopy(m, 0))).ok).toBe(true); // a players' link carries no label
    m.levels[0].objects.pop();
    expect((await encodeMapLink(m)).ok).toBe(true);
  });
  it("spends the allowance for the saved map as that map will be written, before it builds it", () => {
    const tooLarge = { ok: false, reason: "the map is too large for a link" };
    // A note that each square repeats. Without the note, these squares would stay inside the allowance.
    expect(unpackMap(packedMap([packedLevel({ 2: 200, 3: 200, 5: [["stone", 1, 0, "n".repeat(500)]], 6: [0, 40000] })]))).toEqual(tooLarge);
    // An empty square takes 5 characters, so 20 levels of them leave less than 10,000 walls take.
    const empty = packedLevel({ 2: 200, 3: 200, 6: [-1, 40000] }), walled = packedLevel({ 2: 200, 3: 200, 6: [-1, 40000], 7: [["wall", null, null, steps(MAP_LINK_MAX_EDGES)]] });
    expect(unpackMap(packedMap([...Array(19).fill(empty), walled]))).toEqual(tooLarge);
    // A wall takes 60 characters, so 6 levels of 100 by 100 squares with 10,000 walls each still fit.
    const full = packedLevel({ 2: 100, 3: 100, 6: [-1, 10000], 7: [["wall", null, null, Array.from({ length: 10000 }, (_, i) => (i ? (i % 100 ? 2 : 4) : 0))]] });
    expect(unpackMap(packedMap(Array(6).fill(full))).ok).toBe(true);
  });
  it("refuses a short link for more squares than a map can be kept with, before it builds them", () => {
    const full = packedLevel({ 2: 200, 3: 200, 6: [0, 40000] });
    expect(unpackMap(packedMap(Array(20).fill(full)))).toEqual({ ok: false, reason: "the map is too large for a link" });
    expect(unpackMap(packedMap(Array(2).fill(full)))).toEqual({ ok: false, reason: "the map is too large for a link" });
    expect(unpackMap(packedMap([full])).ok).toBe(true);
  });
  it("measures the finished map too, because a saved map is longer than what its link says once", async () => {
    // Each of these characters takes six in JSON, so the squares are well inside what can be counted before the map is built.
    const level = packedLevel({ 2: 200, 3: 200, 5: [["stone", 1, 0, "\u0001".repeat(40)]], 6: [0, 40000] });
    expect(unpackMap(packedMap([level])).ok).toBe(true);
    expect(await refusal(crafted(packedMap([level])))).toBe("the map is too large for a link");
    const m = makeMap({ width: 200, height: 200 });
    for (const row of m.levels[0].cells) row.fill(makeCell("stone", "\u0001".repeat(40)));
    expect(await why(m)).toBe("the map is too large for a link");
  });
  it("opens a map that can be kept: at most 4,500,000 characters as the editor saves it", async () => {
    const m = makeMap({ width: 200, height: 200 });
    for (const row of m.levels[0].cells) row.fill(makeCell("stone"));
    for (let i = 0; i < MAP_LINK_MAX_EDGES; i++) m.levels[0].edges.push({ x: i % 200, y: Math.floor(i / 200), side: "n", type: "wall", state: null, variant: null });
    const back = await open(await linkOf(m));
    expect(JSON.stringify(back).length).toBeGreaterThan(3_000_000);
    expect(JSON.stringify(back).length).toBeLessThanOrEqual(MAP_LINK_MAX_SAVED);
  });
  it("feeds the inflate a small piece at a time and stops it at the limit", async () => {
    const Real = DecompressionStream, sizes: number[] = [];
    vi.stubGlobal("DecompressionStream", class {
      readable: ReadableStream; writable: WritableStream;
      constructor(format: CompressionFormat) {
        const real = new Real(format), tap = new TransformStream({ transform(chunk, c) { sizes.push(chunk.length); c.enqueue(chunk); } });
        this.writable = tap.writable;
        this.readable = tap.readable.pipeThrough(real);
      }
    });
    const cancelled = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");
    try {
      expect(await refusal(written(Buffer.alloc(20_000_000, 32)))).toBe("the map is too large for a link");
      expect(Math.max(...sizes)).toBeLessThanOrEqual(1024);
      expect(sizes.length).toBeGreaterThan(1);
      expect(cancelled).toHaveBeenCalled();
    } finally { cancelled.mockRestore(); }
  });
  it("says that a browser which can write but not read map links has none", () => {
    vi.stubGlobal("DecompressionStream", undefined);
    expect(mapLinksSupported()).toBe(false);
  });
});

/** A room of 12 by 12 stone squares with these objects in this order, each as [type, x, y, rotation]. */
function room(...list: [string, number, number, number?][]): GridMap {
  const m = makeMap({ width: 12, height: 12 });
  m.levels[0].cells = m.levels[0].cells.map((row) => row.map(() => makeCell("stone")));
  for (const [typeId, x, y, rotation] of list) m.levels[0].objects.push(makeObject(typeId, x, y, rotation));
  return m;
}
const inLink = (m: GridMap) => linkPlayerCopy(m, 0).levels[0].objects.map((o) => o.typeId);
/** Everything that a players' link says. */
const told = (m: GridMap) => JSON.stringify(packMap(linkPlayerCopy(m, 0)));
/** The object with this number in the room, in another size. */
const sized = (m: GridMap, i: number, w: number, h: number) => { Object.assign(m.levels[0].objects[i], { w, h }); return m; };

/** The least that shows of a lever, a trapdoor and a ladder under each piece that can lie over them, in pixels at 40 a square: in every turn, on every
    square of the piece, in the map style that shows the least. Alone they draw 299, 1,184 and 676. Measured on 2026-12-26 with software drawing. */
const SHOWS_UNDER = `
  crate 0 256 96, tree 0 152 40, wheel 187 765 354, trapdoor 0 132 53, cauldron 24 606 222, urn 48 788 344, shackles 166 947 485, cobweb 290 1156 671,
  pillar 0 168 72, tent 0 30 24, ballista 181 885 471, palm_tree 53 686 313, reeds 238 1060 585, anchor 168 905 460, coin_scatter 17 654 246,
  beached_hull 0 166 28, giant_table 0 107 0, briar_throne 0 493 169, lobster_pots 14 494 244, outfall_pipe 0 188 15, grave_goods 61 459 188,
  signal_fire 0 12 24, unfinished_golem 0 34 24, bookshelf 0 268 0, rocks 31 750 321, cannon 14 571 231, portal 222 935 552, keg_rack 0 478 142,
  coffin 0 343 53, treasure_pile 19 631 247, flowers 203 973 513, obelisk 21 592 222, cart 0 195 47, mine_cart 0 344 96, bush 34 714 296,
  cactus 67 832 390, capstan 39 727 326, scorch_mark 130 727 417, contraband 0 225 98, giant_chair 0 306 87, toadstool_ring 19 652 238,
  telescope 40 639 307, silt_fan 0 270 71, battlement 78 478 268, orrery 126 645 360, rubble_scatter 142 796 399, table 0 0 12, altar 0 127 12,
  cliff_edge 0 415 152, rigging 279 1028 596, round_table 34 433 221, weapon_rack 76 663 340, sarcophagus 0 64 0, rug 0 30 0, lily_pads 43 689 297,
  gravestone 28 616 224, hay_bale 0 375 80, ore_pile 24 751 339, stump 48 788 344, ice_block 16 541 176, fishing_net 286 1138 671, portrait 23 492 100,
  figurehead 36 658 269, giant_bed 0 0 0, plank_cot 0 234 35, coral 79 629 312, burial_niches 0 0 0, battlement_corner 28 201 122, star_map 0 0 0,
  leaf_scatter 212 958 533, chair 2 504 134, throne 0 152 69, torch 137 979 519, gangplank 0 200 0, stool 93 937 483, armor_stand 85 884 437,
  lectern 1 590 194, round_rug 13 367 184, rail_track 77 536 180, fence 137 869 474, trough 15 482 85, totem 50 708 306, log 51 693 320,
  nest 88 613 244, candles 60 878 446, spiral_stairs 0 199 74, dust_sheet 0 387 70, tide_pool 0 348 96, giant_tankard 6 419 116, bucket 10 516 180,
  kelp 182 813 418, ossuary_wall 0 0 0, banquet_table 0 0 0, crystal_ball 0 20 48, bench 51 698 306, counter 14 470 62, brazier 33 658 260,
  hatch 0 28 48, desk 0 125 12, workbench 0 64 0, alchemy_table 0 121 0, banner 26 745 310, tracks 296 1175 676, hedge 0 293 0, scarecrow 108 894 468,
  shrine 7 545 172, boulder 31 449 225, street_lamp 139 986 520, rope 60 690 278, grand_stair 0 106 0, wind_bent_tree 42 636 284, giant_hearth 0 0 0,
  key_rack 32 466 202, giant_clam 0 360 105, open_sarcophagus 0 0 0, gate_winch 0 353 71, magic_mirror 18 440 102, bed 0 0 0, market_stall 0 0 16,
  campfire 61 790 384, stairs_up 0 0 12, wardrobe 0 191 0, bunk_bed 0 0 0, cage 0 168 72, ritual_circle 8 324 158, well 8 408 140, palisade 87 746 362,
  hitching_post 223 1002 559, basin 29 635 239, stalagmite 29 635 239, bonfire 134 753 468, player_start 10 456 153, tall_clock 14 458 64,
  floating_rock 17 546 212, moonbloom 0 177 61, stocks 6 380 18, fallen_column 0 204 17, bier 0 206 84, murder_hole 0 28 48, scroll_rack 0 121 0,
  chest 0 408 96, anvil 52 836 398, lantern 115 994 512, stairs_down 0 0 12, cupboard 0 108 48, bedroll 0 315 38, pedestal 7 545 168,
  bloodstain 66 868 413, fountain 8 320 158, bridge 0 0 0, archery_target 23 537 167, pine_tree 12 430 147, crystal 67 822 382,
  chandelier 254 1053 603, dragon_eggs 0 198 70, harpsichord 0 264 63, mooring_post 4 381 130, wisp_light 0 260 93, great_lamp 8 319 158,
  sluice_wheel 23 390 124, censer 25 521 205, arrow_barrel 0 268 100, specimen_tank 0 115 48, barrel 14 492 164, forge 0 0 12, mast 37 640 256,
  ladder 91 699 192, fireplace 0 117 5, sacks 10 625 251, lever 61 940 468, bones 145 946 485, statue 0 398 120, signpost 124 965 503,
  training_dummy 98 875 443, dead_tree 121 763 377, mushrooms 50 750 335, rowboat 0 195 0, great_skull 179 640 367, candelabra 111 704 341,
  rope_bridge 48 180 136, living_arch 48 652 243, signal_bell 34 574 266, pump_cylinder 0 172 66, sealed_slab 0 0 0, catapult 14 280 114,
  book_stacks 7 404 170`;

// The picture hides a piece that lies under another one. A link is a map that can be edited, so it must not hold what the picture hid.
describe("map link: a piece that lies hidden under another", () => {
  it.each([
    ["a ladder under a rug", ["ladder", 3, 3], ["rug", 3, 2]],
    ["a trapdoor under a rug's corner", ["trapdoor", 3, 2], ["rug", 3, 2]],
    ["a lever under a crate", ["lever", 3, 3], ["crate", 3, 3]],
    ["a trapdoor under a barrel", ["trapdoor", 3, 3], ["barrel", 3, 3]],
    ["a trapdoor under a bridge", ["trapdoor", 3, 3], ["bridge", 3, 2]],
    ["stairs under a giant bed", ["stairs_down", 4, 3], ["giant_bed", 3, 2]],
    ["a chest under the corner of a giant bed", ["chest", 3, 2], ["giant_bed", 3, 2]],
    ["a chest under a gangplank", ["chest", 3, 3], ["gangplank", 3, 2]],
    ["a ladder under a rug that is turned", ["ladder", 5, 3], ["rug", 3, 2, 90]],
    ["a table under a rug that is turned", ["table", 3, 3], ["rug", 3, 2, 90]],
    ["a torch under a rug, although it gives light", ["torch", 3, 3], ["rug", 3, 2]],
    ["deep water under a bed, which is drawn above it although it was placed first", ["bed", 3, 3], ["deep_water", 3, 3]],
  ] as [string, [string, number, number, number?], [string, number, number, number?]][])("is left out: %s", (_name, a, b) => {
    const m = room(a, b), hidden = a[0] === "bed" ? b : a, over = a[0] === "bed" ? a : b;
    expect(inLink(m)).toEqual([over[0]]);
    expect(told(m)).toBe(told(room(over))); // nothing tells that a piece was there
    expect(coveredPieces(playerView(m.levels[0])).map((o) => o.typeId)).toEqual([hidden[0]]);
    expect(playerView(m.levels[0]).objects).toHaveLength(2); // the Player copy of the editor is as before
  });
  it.each([
    ["a ladder on top of a rug", ["rug", 3, 2], ["ladder", 3, 3]],
    ["a table with candles on it", ["table", 3, 3], ["candles", 3, 3]],
    ["a chest under a cobweb, which hides almost nothing", ["chest", 3, 3], ["cobweb", 3, 3]],
    ["a trapdoor under tracks, which hide almost nothing", ["trapdoor", 3, 3], ["tracks", 3, 3]],
    ["a table that reaches out from under a bed", ["table", 3, 3], ["bed", 3, 3]],
  ] as [string, [string, number, number], [string, number, number]][])("stays: %s", (_name, a, b) => {
    const m = room(a, b);
    expect(inLink(m)).toEqual([a[0], b[0]]);
    expect(coveredPieces(playerView(m.levels[0]))).toEqual([]);
  });
  it("is left out under every square of every kind of piece, except the ones that are named as see-through", () => {
    const uppers = CATALOG.filter((e) => !e.dmOnly && !e.creature && e.placement !== "edge" && !SEE_THROUGH.has(e.typeId));
    expect(uppers.length).toBeGreaterThan(150);
    const kept: string[] = [];
    // A web lies on the floor as acid and fire do, so it can lie under them. The others are always drawn above those.
    for (const e of uppers) for (const turn of [0, 90]) for (const small of ["lever", "trapdoor", "ladder", "web"]) {
      const upper = makeObject(e.typeId, 3, 3, turn), [w, h] = effSize(upper);
      if (objectLayer(upper) < objectLayer(makeObject(small, 0, 0))) continue;
      const without = told(room([e.typeId, 3, 3, turn]));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (e.typeId === "toadstool_ring" && x === 1 && y === 1) continue; // it draws nothing there: see the next tests
        if (told(room([small, 3 + x, 3 + y], [e.typeId, 3, 3, turn])) !== without) kept.push(small + " under " + e.typeId);
      }
    }
    expect(kept).toEqual([]);
  }, 20_000); // about 1 second, and near the usual 5 on a busy computer
  it("names as see-through only pieces under which a lever, a trapdoor and a ladder were measured to show", () => {
    expect([...SEE_THROUGH]).toEqual(["cobweb", "tracks"]);
    const shows = new Map(SHOWS_UNDER.trim().split(/,\s+/).map((row) => { const [id, ...px] = row.split(" "); return [id, px.map(Number)]; }));
    expect(shows.size).toBe(186);
    expect(shows.get("crate")![0]).toBe(0);
    for (const id of SEE_THROUGH) {
      const [lever, trapdoor, ladder] = shows.get(id) || [0, 0, 0];
      expect([lever > 280, trapdoor > 1100, ladder > 640], id).toEqual([true, true, true]); // nearly all of each
    }
  });
  it("is left out under a kind of piece that a later version adds, without a change to a list", () => {
    CATALOG_BY_ID.from_later = { ...CATALOG_BY_ID.crate, typeId: "from_later" } as CatalogEntry;
    try { expect(inLink(room(["lever", 3, 3], ["from_later", 3, 3]))).toEqual(["from_later"]); } finally { delete CATALOG_BY_ID.from_later; }
  });
  it("counts the squares that several pieces cover between them", () => {
    expect(inLink(room(["table", 3, 3], ["crystal_ball", 3, 3]))).toEqual(["table", "crystal_ball"]);
    expect(inLink(room(["table", 3, 3], ["crystal_ball", 3, 3], ["throne", 4, 3]))).toEqual(["crystal_ball", "throne"]);
    expect(inLink(room(["chest", 3, 3], ["rug", 3, 2], ["rug", 3, 2]))).toEqual(["rug"]);
  });
  it("is left out under two see-through pieces, because many of them together hide a lever", () => {
    expect(inLink(room(["lever", 3, 3], ["cobweb", 3, 3], ["cobweb", 3, 3]))).toEqual(["cobweb", "cobweb"]);
    expect(inLink(room(["lever", 3, 3], ["tracks", 3, 3], ["cobweb", 3, 3]))).toEqual(["tracks", "cobweb"]);
  });
  it.each(["toString", "constructor", "__proto__", "hasOwnProperty", "from_nowhere"])("skips a piece of the kind %s, which the catalog does not have, without an error", (name) => {
    const m = room(["lever", 3, 3], ["crate", 3, 3], ["lever", 5, 3], ["crate", 5, 3]);
    m.levels[0].objects[3].typeId = name; // it hides nothing, so the lever under it is not counted
    m.levels[0].objects.push({ ...makeObject("crate", 7, 7), typeId: name });
    expect(coveredPieces(m.levels[0]).map((o) => [o.typeId, o.x])).toEqual([["lever", 3]]);
  });
  it("counts only the squares inside the level", () => {
    const m = makeMap({ width: 2, height: 2 });
    m.levels[0].objects.push(makeObject("rug", 0, 0), makeObject("bed", 0, 0), makeObject("bed", 1, 0));
    expect(inLink(m)).toEqual(["bed", "bed"]); // the third row of the rug is outside the level, where nothing is drawn
  });
  it("counts in an unusual size on the squares where it is drawn, as measured", () => {
    const ids = (how: string) => [...RESIZED].filter(([, h]) => h === how).map(([id]) => id);
    expect(["fills", "long", "first", "middle"].map((how) => ids(how).length)).toEqual([50, 12, 35, 7]);
    expect([...RESIZED.keys()].filter((id) => !CATALOG_BY_ID[id] || CATALOG_BY_ID[id].dmOnly || CATALOG_BY_ID[id].creature)).toEqual([]);
    expect([...ids("first"), ...ids("middle")].filter((id) => CATALOG_BY_ID[id].footprint.join() !== "1,1")).toEqual([]);
    const crateOn = (id: string, w: number, h: number, x: number, y: number, turn = 0) => inLink(sized(room([id, 3, 3, turn], ["crate", x, y]), 0, w, h)).length === 2;
    const free = (id: string, w: number, h: number, turn = 0) => { const out: string[] = [], [ew, eh] = turn % 180 ? [h, w] : [w, h]; for (let y = 0; y < eh; y++) for (let x = 0; x < ew; x++) if (!crateOn(id, w, h, 3 + x, 3 + y, turn)) out.push(x + "," + y); return out; };
    // It is left out under a crate on these squares alone:
    expect([0, 90, 180, 270].map((turn) => free("lever", 3, 2, turn))).toEqual([["0,0"], ["1,0"], ["2,1"], ["0,2"]]); // the picture shows nothing of it then
    expect([free("torch", 3, 3), free("torch", 1, 1), free("bed", 3, 3), free("bed", 1, 1), free("counter", 5, 1), free("counter", 5, 1, 90)]).toEqual([["1,1"], ["0,0"], [], ["0,0"], [], []]);
    // In an even size the middle lies across squares that each hold little of the piece, so it is treated as a kind that nobody knows.
    // Of a stool in an even size too little is drawn for four hedges that cross in its middle, so it is never told.
    expect([[2, 2], [1, 2], [4, 1], [3, 3], [1, 3]].map(([w, h]) => inLink(sized(room(["stool", 3, 3]), 0, w, h)))).toEqual([[], [], [], ["stool"], ["stool"]]);
    expect([free("torch", 2, 2), free("torch", 1, 2), free("torch", 2, 1)]).toEqual([["0,0", "1,0", "0,1", "1,1"], ["0,0", "0,1"], ["0,0", "1,0"]]);
    // Nobody knows where these draw at this size, so any covered square is enough.
    expect([free("round_rug", 3, 1), free("counter", 2, 2), free("anvil", 1, 2)]).toEqual([["0,0", "1,0", "2,0"], ["0,0", "1,0", "0,1", "1,1"], ["0,0", "0,1"]]);
    expect(inLink(sized(room(["anvil", 3, 3], ["crate", 6, 3]), 0, 3, 3))).toEqual(["anvil", "crate"]); // nothing lies on it
    for (const id of ids("fills")) {
      expect(inLink(sized(room([id, 2, 2], ["crate", 3, 3]), 0, 5, 4)), id).toEqual([id, "crate"]);
      expect(inLink(sized(sized(room([id, 2, 2], ["market_stall", 2, 2]), 0, 3, 3), 1, 3, 3)), id).toEqual(["market_stall"]);
    }
  });
  it("keeps a piece of another size with something on part of it, where the measurement says where it is drawn", () => {
    // A scroll rack of 4 by 1 shows on every one of its squares, so a crate on one end leaves it in the link. Two squares deep, nobody knows.
    expect(inLink(sized(room(["scroll_rack", 2, 3], ["crate", 5, 3]), 0, 4, 1))).toEqual(["scroll_rack", "crate"]);
    expect(inLink(sized(room(["scroll_rack", 2, 3], ["crate", 5, 3]), 0, 4, 2))).toEqual(["crate"]);
    // A catapult that is made one square deep, under a crate at both ends.
    expect(inLink(sized(room(["catapult", 2, 3], ["crate", 2, 3], ["crate", 5, 3]), 0, 4, 1))).toEqual(["catapult", "crate", "crate"]);
    // A sludge vat fills any size. A floor grate and egg sacs stay in their first square.
    expect(inLink(sized(room(["sludge_vat", 3, 3], ["crate", 3, 3]), 0, 3, 3))).toEqual(["sludge_vat", "crate"]);
    for (const id of ["floor_grate", "egg_sacs"]) {
      expect(inLink(sized(room([id, 3, 3], ["crate", 4, 4]), 0, 3, 3)), id).toEqual([id, "crate"]);
      expect(inLink(sized(room([id, 3, 3], ["crate", 3, 3]), 0, 3, 3)), id).toEqual(["crate"]);
    }
  });
  it("adds no floor to the empty space beside a thin piece of another size", () => {
    // Which squares of row y have a floor: F for a floor, a full stop for empty space. The pieces are so thin that the picture shows that empty space.
    const row = (m: GridMap, y: number) => linkPlayerCopy(m, 0).levels[0].cells[y].map((c) => (c ? "F" : ".")).join("");
    const rooms = (wide: number, holds: (x: number, y: number) => boolean, id: string, x: number, y: number, w: number) => {
      const m = makeMap({ width: wide, height: 8 });
      m.levels[0].cells = m.levels[0].cells.map((cells, cy) => cells.map((_, cx) => (holds(cx, cy) ? makeCell("stone") : null)));
      m.levels[0].objects.push(makeObject(id, x, y, 0));
      return sized(m, 0, w, 1);
    };
    // A cliff edge along the first empty row below a floor, and a hitching post across the gap between two rooms.
    const cliff = rooms(10, (x, y) => x >= 1 && x < 9 && y >= 1 && y < 4, "cliff_edge", 1, 4, 5);
    const post = rooms(13, (x, y) => (x <= 4 || x >= 8) && y >= 1 && y < 6, "hitching_post", 3, 3, 7);
    expect([row(cliff, 4), row(post, 3)]).toEqual(["..........", "FFFFF...FFFFF"]);
  });
  it("is left out under a piece that is left out itself, where that one may be the only thing that hides it", () => {
    // An anvil of 3 by 3 squares with a crate on it goes, and the lever and the marks under the rest of the anvil go with it.
    const anvil = (...low: [string, number, number][]) => sized(room(...low, ["anvil", 3, 3], ["crate", 4, 4]), low.length, 3, 3);
    expect(inLink(anvil(["lever", 5, 4]))).toEqual(["crate"]);
    expect(linkPlayerCopy(((m) => { Object.assign(m.levels[0].cells[4][5]!, { passable: false }); return m; })(anvil()), 0).levels[0].cells[4][5]).toEqual(makeCell("stone"));
    // The same for a kind of piece that a later version adds.
    CATALOG_BY_ID.from_later = { ...CATALOG_BY_ID.lever, typeId: "from_later" } as CatalogEntry;
    try { expect(inLink(sized(room(["lever", 5, 4], ["from_later", 3, 3], ["crate", 4, 4]), 1, 3, 3))).toEqual(["crate"]); } finally { delete CATALOG_BY_ID.from_later; }
    // Large tracks with a crate on them go too, but tracks hide nothing, so the cobweb still lies alone on the lever.
    expect(inLink(sized(room(["lever", 5, 4], ["tracks", 3, 3], ["cobweb", 5, 4], ["crate", 4, 4]), 1, 3, 3))).toEqual(["lever", "cobweb", "crate"]);
    // A counter that is kept hides the lever under its free end.
    expect(inLink(sized(room(["lever", 6, 3], ["counter", 2, 3], ["candles", 3, 3]), 1, 5, 1))).toEqual(["counter", "candles"]);
  });

  /** Crates on the eight outer squares of a ring of toadstools at 3,3. */
  const eight: [string, number, number][] = [[3, 3], [4, 3], [5, 3], [3, 4], [5, 4], [3, 5], [4, 5], [5, 5]].map(([x, y]) => ["crate", x, y]);
  const crates = eight.map(() => "crate");
  it("is left out: a ring of toadstools under crates on its other eight squares, because its middle square shows nothing of it", () => {
    for (const turn of [0, 90, 180, 270]) expect(inLink(room(["toadstool_ring", 3, 3, turn], ...eight)), String(turn)).toEqual(crates);
    expect(told(room(["toadstool_ring", 3, 3], ...eight))).toBe(told(room(...eight)));
    expect(coveredPieces(room(["toadstool_ring", 3, 3], ...eight).levels[0]).map((o) => o.typeId)).toEqual(["toadstool_ring"]);
    // It stays while any one of the eight is free.
    for (let free = 0; free < 8; free++) expect(inLink(room(["toadstool_ring", 3, 3], ...eight.filter((_, i) => i !== free)))[0], String(free)).toBe("toadstool_ring");
  });
  it("stays: a piece, a mark and a floor in the middle of a ring of toadstools, where the ring draws nothing", () => {
    expect(inLink(room(["lever", 4, 4], ["toadstool_ring", 3, 3]))).toEqual(["lever", "toadstool_ring"]);
    expect(inLink(room(["lever", 4, 4], ["toadstool_ring", 3, 3], ...eight))).toEqual(["lever", ...crates]);
    const m = room(["toadstool_ring", 3, 3]);
    Object.assign(m.levels[0].cells[4][4]!, { terrainId: "ice", passable: false });
    expect(linkPlayerCopy(m, 0).levels[0].cells[4][4]).toEqual({ ...makeCell("ice"), passable: false, difficult: false });
    // In another size nobody knows where it is drawn, so its middle counts as any square does.
    expect(inLink(sized(room(["lever", 4, 4], ["toadstool_ring", 3, 3]), 1, 4, 4))).toEqual(["toadstool_ring"]);
  });
  it("finds the ring's middle square by its place, also where that place lies past the border of the level", () => {
    // On a level one square wide the middle of the ring is past the border, and the three squares on the level are its outer ones.
    const narrow = (crateRows: number[]) => {
      const m = makeMap({ width: 1, height: 3 });
      m.levels[0].objects.push(makeObject("toadstool_ring", 0, 0), ...crateRows.map((y) => makeObject("crate", 0, y)));
      return m;
    };
    expect(inLink(narrow([0, 1]))).toEqual(["toadstool_ring", "crate", "crate"]);
    expect(inLink(narrow([0, 1, 2]))).toEqual(["crate", "crate", "crate"]);
    // On a level two squares wide the middle is the fourth of the six squares there, not the fifth of nine.
    const m = makeMap({ width: 2, height: 3 });
    m.levels[0].objects.push(makeObject("lever", 1, 1), makeObject("lever", 0, 2), makeObject("toadstool_ring", 0, 0));
    expect(linkPlayerCopy(m, 0).levels[0].objects.map((o) => o.typeId + " " + o.x + "," + o.y)).toEqual(["lever 1,1", "toadstool_ring 0,0"]);
  });
  it.each(["door_wood", "door_secret"])("is left out: a piece under an object with the id %s, which the picture draws as a box", (door) => {
    for (const low of ["bloodstain", "lever", "bones"]) expect(inLink(room([low, 3, 3], [door, 3, 3])), low).toEqual([]);
    expect(coveredPieces(room(["lever", 3, 3], [door, 3, 3]).levels[0]).map((o) => o.typeId)).toEqual(["lever"]);
    // The box of a larger one fills every square of it.
    expect(inLink(sized(room(["lever", 4, 4], ["bones", 5, 5], [door, 3, 3]), 2, 3, 3))).toEqual([]);
    expect(inLink(sized(room(["table", 3, 3], [door, 3, 3]), 1, 3, 3))).toEqual([]);
    // Under it a mark is hidden too.
    const m = room([door, 3, 3]);
    Object.assign(m.levels[0].cells[3][3]!, { passable: false });
    expect(linkPlayerCopy(m, 0).levels[0].cells[3][3]).toEqual(makeCell("stone"));
  });
  it("adds nothing for an object with a door's id that lies hidden itself, and never names one as left out", () => {
    // Water under the pieces: a box that counted twice over them would hide the kind of this floor.
    const wet = (m: GridMap) => { m.levels[0].cells[3][3] = makeCell("water"); return m; };
    for (const over of [[["crate", 3, 3]], [["rug", 3, 2]], [["crate", 3, 3], ["cobweb", 3, 3]]] as [string, number, number][][]) {
      const under = wet(room(["door_wood", 3, 3], ...over));
      expect(told(under), over[0][0]).toBe(told(wet(room(...over))));
      expect(coveredPieces(under.levels[0]), over[0][0]).toEqual([]);
    }
  });
  it("is left out: a piece in an unknown size that reaches past the border of its level, as one larger than the level does", () => {
    const small = (w: number, h: number) => sized(((m) => { m.levels[0].objects.push(makeObject("round_rug", 0, 0)); return m; })(makeMap({ width: 8, height: 8 })), 0, w, h);
    expect([inLink(small(20, 1)), inLink(small(1, 20)), inLink(small(9, 9))]).toEqual([[], [], []]);
    expect([inLink(small(8, 8)), inLink(small(8, 1))]).toEqual([["round_rug"], ["round_rug"]]);
    // One square past the border is enough, on each side. linkPlayerCopy first moves such a piece onto the level, as opening a file does, so this asks
    // coveredPieces() itself.
    const named = (x: number, y: number) => coveredPieces(sized(room(["anvil", x, y]), 0, 3, 3).levels[0]).length;
    expect([named(10, 3), named(3, 10), named(-1, 3), named(3, -1), named(9, 9), named(0, 0)]).toEqual([1, 1, 1, 1, 0, 0]);
  });
  it("is left out: a piece that draws in no square of its level", () => {
    const tiny = (id: string, w: number, h: number, turn = 0) => {
      const m = makeMap({ width: 3, height: 3 });
      m.levels[0].objects.push(Object.assign(makeObject(id, 0, 0, turn), { w, h }));
      return inLink(m);
    };
    // A lever keeps to its first square, and a torch to its middle one.
    expect([tiny("lever", 5, 5, 90), tiny("lever", 5, 5, 180), tiny("torch", 9, 9)]).toEqual([[], [], []]);
    expect([tiny("lever", 5, 5), tiny("torch", 5, 5)]).toEqual([["lever"], ["torch"]]);
    // A rug fills its size, so it stays while some of it lies on the level.
    expect(tiny("rug", 20, 20)).toEqual(["rug"]);
  });
});

// The mat sheet and the Bird's-eye Photo have their Player copy from withoutCovered. It goes by the same squares as the link.
describe("map link: the Player copy of the mat sheet and the Photo, without the pieces that lie hidden", () => {
  const shown = (m: GridMap) => withoutCovered(playerView(m.levels[0])).objects.map((o) => o.typeId);
  it("leaves out a hatch under a rug, as the link does, and changes nothing that it is given", () => {
    const m = room(["hatch", 3, 3], ["rug", 3, 2], ["chest", 6, 6]), view = playerView(m.levels[0]), before = JSON.stringify(view);
    expect(withoutCovered(view).objects.map((o) => o.typeId)).toEqual(["rug", "chest"]);
    expect(inLink(m)).toEqual(["rug", "chest"]);
    expect(JSON.stringify(view)).toBe(before);
  });
  it("keeps a piece of another size that is half covered, where its drawing is known to fill its squares", () => {
    expect(shown(sized(room(["table", 3, 3], ["crate", 3, 3], ["crate", 3, 4]), 0, 2, 2))).toEqual(["table", "crate", "crate"]);
    expect(shown(sized(room(["rug", 3, 3], ["crate", 3, 3], ["crate", 3, 4]), 0, 2, 2))).toEqual(["rug", "crate", "crate"]);
  });
  it("leaves out a piece of another size that lies wholly under others", () => {
    expect(shown(sized(room(["table", 3, 3], ["rug", 3, 3], ["crate", 5, 3], ["crate", 5, 4]), 0, 3, 2))).toEqual(["rug", "crate", "crate"]);
  });
  // A torch, candles, a lever and a lantern are small. Most of a larger piece shows round them, so they do not hide it from these two copies. The link stays careful.
  it("keeps a piece that shows round a torch, candles, a lever or a lantern, which the link still leaves out", () => {
    for (const top of ["torch", "candles", "lever", "lantern"]) for (const under of ["chest", "crate", "barrel", "pedestal", "throne", "hatch"]) {
      const m = room([under, 3, 3], [top, 3, 3]);
      expect(shown(m), top + " on " + under).toEqual([under, top]);
      expect(inLink(m), top + " on " + under).toEqual([top]);
    }
    expect(shown(room(["table", 3, 3], ["candles", 3, 3], ["candles", 4, 3]))).toEqual(["table", "candles", "candles"]);
    // The small pieces still hide each other by squares, so of the four only the top one is named.
    expect(shown(room(["chest", 3, 3], ["torch", 3, 3], ["candles", 3, 3], ["lever", 3, 3], ["lantern", 3, 3]))).toEqual(["chest", "lantern"]);
  });
  it("leaves out a piece that shows little or nothing under them, and one that a larger piece hides as well", () => {
    for (const under of ["lever", "candles", "lantern", "stool", "bloodstain"]) expect(shown(room([under, 3, 3], ["torch", 3, 3])), under).toEqual(["torch"]);
    expect(shown(room(["pedestal", 3, 3], ["crystal_ball", 3, 3]))).toEqual(["crystal_ball"]);
    expect(shown(room(["chest", 3, 3], ["rug", 3, 2], ["torch", 3, 3]))).toEqual(["rug", "torch"]);
    // A table that was made smaller is drawn smaller, and nobody has measured what shows of it under a torch.
    expect(shown(sized(room(["table", 3, 3], ["torch", 3, 3]), 0, 1, 1))).toEqual(["torch"]);
  });
  it("keeps a large resized piece that only small pieces lie on", () => {
    expect(shown(sized(room(["round_rug", 3, 3], ["lever", 4, 4]), 0, 4, 4))).toEqual(["round_rug", "lever"]);
    expect(shown(sized(room(["ritual_circle", 3, 3], ["candles", 5, 5]), 0, 5, 5))).toEqual(["ritual_circle", "candles"]);
    expect(shown(sized(room(["round_table", 3, 3], ["candles", 4, 4]), 0, 3, 3))).toEqual(["round_table", "candles"]);
  });
  // The link always leaves out a stool of an even size, because four hedges that cross on its middle hide it. Here a stool with nothing on it stays.
  it("keeps a stool of 2 by 2 squares with nothing on it, and leaves it out where a hedge touches it", () => {
    const stool = () => sized(room(["stool", 3, 3]), 0, 2, 2), hedged = stool();
    expect(shown(stool())).toEqual(["stool"]);
    expect(inLink(stool())).toEqual([]);
    setEdge(hedged.levels[0], 4, 3, "w", { type: "window", variant: "hedge" });
    expect(shown(hedged)).toEqual([]);
    expect(shown(sized(room(["stool", 3, 3], ["rug", 3, 3]), 0, 2, 2))).toEqual(["rug"]);
  });
  // Known limits. Nobody knows on which squares such a piece is drawn, so it may be wholly under the chair, and it must not be named then.
  it("leaves out a partly covered piece of another size whose drawing nobody knows", () => {
    expect(RESIZED.has("round_table")).toBe(false);
    expect(shown(sized(room(["round_table", 3, 3], ["crate", 3, 3]), 0, 3, 1))).toEqual(["crate"]);
    expect(shown(sized(room(["round_rug", 3, 3], ["chair", 4, 4]), 0, 4, 4))).toEqual(["chair"]);
  });
});

// A mark or a floor that a piece hides is as secret as a piece.
describe("map link: the floor under a piece", () => {
  const marked = (m: GridMap, x: number, y: number, more: object) => { Object.assign(m.levels[0].cells[y][x]!, more); return m; };
  const floor = (m: GridMap, x: number, y: number, terrainId: string | null) => { m.levels[0].cells[y][x] = terrainId && makeCell(terrainId) || null; return m; };
  it.each([["nobody can enter", { passable: false }], ["difficult ground", { difficult: true }]])("tells no mark for %s", (_name, mark) => {
    for (const [id, x, y] of [["rug", 3, 3], ["crate", 2, 2], ["forge", 3, 2], ["star_map", 5, 5]] as const) expect(told(marked(room([id, 2, 2]), x, y, mark)), id).toBe(told(room([id, 2, 2])));
    expect(told(marked(room(["tracks", 2, 2], ["cobweb", 2, 2]), 2, 2, mark))).toBe(told(room(["tracks", 2, 2], ["cobweb", 2, 2])));
    // It still tells one that shows: beside a piece, and under one that hides nothing.
    expect(told(marked(room(["rug", 2, 2]), 4, 3, mark))).not.toBe(told(room(["rug", 2, 2])));
    expect(told(marked(room(["cobweb", 2, 2]), 2, 2, mark))).not.toBe(told(room(["cobweb", 2, 2])));
  });
  it("gives a square with a hidden mark what its floor usually is, so water stays difficult", () => {
    const cell = linkPlayerCopy(marked(floor(room(["crate", 2, 2]), 2, 2, "water"), 2, 2, { difficult: false }), 0).levels[0].cells[2][2];
    expect(cell).toEqual(makeCell("water")); // the edge of the floor shows round the crate, so the water stays
  });
  it.each([
    ["in the middle of a giant bed", room(["giant_bed", 3, 3]), 4, 4],
    ["in the middle of a star map", room(["star_map", 3, 3]), 5, 4],
    ["in the middle of a large rug", sized(room(["rug", 3, 3]), 0, 5, 5), 5, 5],
    ["at the edge of a large bridge, which fills its size", sized(room(["bridge", 3, 3]), 0, 5, 5), 4, 7],
    ["where two rugs overlap", room(["rug", 3, 3], ["rug", 4, 3]), 4, 4],
  ])("tells no floor that is hidden %s, and no empty square", (_name, m, x, y) => {
    const plain = told(m), was = m.levels[0].cells[y][x];
    for (const id of ["water", "wood_planks", "floor_from_later", null]) expect(told(floor(m, x, y, id)), String(id)).toBe(plain);
    m.levels[0].cells[y][x] = was;
  });
  it("tells no floor at the edge of a piece where walls, empty space or the end of the level hide the whole edge", () => {
    // A bridge fills its squares from end to end. It shows the floor at its left and right side only, and one of them is enough.
    const bridge = (x: number) => room(["bridge", x, 3]), other = (m: GridMap, x: number) => told(floor(m, x, 4, "water"));
    expect(other(bridge(3), 3)).not.toBe(told(bridge(3)));
    const walled = (m: GridMap, ...sides: number[]) => { for (const x of sides) setEdge(m.levels[0], x, 4, "w", { type: "wall" }); return m; };
    expect(other(walled(bridge(3), 3), 3)).not.toBe(told(walled(bridge(3), 3)));
    expect(other(walled(bridge(3), 3, 4), 3)).toBe(told(walled(bridge(3), 3, 4)));
    expect(other(walled(bridge(0), 1), 0)).toBe(told(walled(bridge(0), 1)));
    // With empty space on both sides the square keeps a floor, and the kind of it is that of the ends of the bridge.
    const over = floor(floor(bridge(3), 2, 4, null), 4, 4, null);
    expect(linkPlayerCopy(floor(over, 3, 4, "water"), 0).levels[0].cells[4][3]).toEqual(makeCell("stone"));
    const island = room(["bridge", 3, 3]);
    for (const row of island.levels[0].cells) row.fill(null);
    expect(linkPlayerCopy(floor(island, 3, 4, "water"), 0).levels[0].cells[4][3]).toEqual(makeCell("stone"));
    // A piece in a corner still has two open sides.
    const corner = () => room(["crate", 0, 0]);
    expect(told(floor(corner(), 0, 0, "water"))).not.toBe(told(corner()));
    // Whether there is a floor at all shows, so the bridge still spans a gap.
    expect(linkPlayerCopy(floor(over, 3, 4, null), 0).levels[0].cells[4][3]).toBeNull();
  });
  it("tells the floor at the edge of a piece, which shows", () => {
    expect(linkPlayerCopy(floor(room(["giant_bed", 3, 3]), 3, 3, "water"), 0).levels[0].cells[3][3]!.terrainId).toBe("water");
  });
  it("writes the nearest floor that shows, on this side of a wall", () => {
    const m = room(["giant_bed", 3, 3]); // 3 by 4 squares, so the floors of the two in its middle are hidden
    for (const [x, y] of [[4, 3], [3, 4], [5, 4], [3, 5], [5, 5], [4, 6]]) floor(m, x, y, "wood_planks");
    for (const y of [4, 5]) floor(m, 4, y, "ice");
    expect(linkPlayerCopy(m, 0).levels[0].cells[4][4]).toEqual(makeCell("wood_planks"));
    // Water to the north lies behind a wall.
    floor(m, 4, 3, "water");
    setEdge(m.levels[0], 4, 4, "n", { type: "wall" });
    expect(linkPlayerCopy(m, 0).levels[0].cells[4][4]!.terrainId).toBe("wood_planks");
    // With a wall on every side, it is the nearest one behind a wall, and not the setting's stone.
    for (const [x, y, side] of [[4, 4, "w"], [5, 4, "w"], [4, 5, "w"], [5, 5, "w"], [4, 6, "n"]] as const) setEdge(m.levels[0], x, y, side, { type: "wall" });
    expect(linkPlayerCopy(m, 0).levels[0].cells[4][4]!.terrainId).toBe("water");
  });
  it("tells nothing of a square wholly inside a piece that stands over empty space, also not that it has a floor", () => {
    const over = (middle: string | null) => {
      const m = room(["giant_bed", 3, 3]);
      for (const row of m.levels[0].cells) row.fill(null);
      return floor(floor(m, 4, 4, middle), 4, 5, middle);
    };
    expect(told(over("water"))).toBe(told(over(null)));
    expect(linkPlayerCopy(over("water"), 0).levels[0].cells[4][4]).toBeNull();
  });
  it("takes a floor before empty space, and leaves empty space inside empty space", () => {
    const m = room(["table", 3, 3], ["candles", 3, 3]);
    floor(m, 3, 2, null);
    floor(m, 3, 4, null);
    expect(linkPlayerCopy(m, 0).levels[0].cells[3][3]).toEqual(makeCell("stone"));
    const bridge = sized(room(["bridge", 3, 3]), 0, 3, 3);
    for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) floor(bridge, x, y, null);
    expect(linkPlayerCopy(bridge, 0).levels[0].cells[4][4]).toBeNull();
  });
  it.each([
    ["a large snow drift at the end of the floor", "snow_drift", 5, 1, 4, 3],
    ["a large ice hole in a corner of the floor", "ice_hole", 1, 1, 3, 3],
    ["a large rug at the end of the floor", "rug", 4, 6, 3, 3],
    ["a long rug in a corridor of one square", "rug", 9, 4, 6, 1],
  ])("keeps the floor under %s, where empty space is as near or nearer", (_name, id, x, y, w, h) => {
    const m = makeMap({ width: 18, height: 10, settingId: "tundra" }), L = m.levels[0];
    for (let cy = 0; cy < 10; cy++) for (let cx = 0; cx < 18; cx++) L.cells[cy][cx] = (cx >= 1 && cx <= 8 && cy >= 1 && cy <= 8) || (cy === 4 && cx >= 1 && cx <= 16) ? makeCell("snow") : null;
    L.objects.push(Object.assign(makeObject(id, x, y), { w, h }));
    expect(linkPlayerCopy(m, 0).levels[0].cells).toEqual(L.cells);
    // It is a guess from what shows, so an empty square under the piece gives the same link.
    const plain = told(m), at = [x + 1, y + (h > 1 ? 1 : 0)];
    L.cells[at[1]][at[0]] = null;
    expect(told(m)).toBe(plain);
  });
  // The game master makes a piece larger, and its drawing stays small or fills nobody knows which squares. The picture shows bare rock beside it.
  it.each([
    ["a sand drift between two caves", "sand_drift", 5, 4, 4, 1],
    ["a snow house at the end of the floor", "snow_house", 4, 3, 4, 4],
    ["a treasure pile at the end of the floor", "treasure_pile", 5, 6, 4, 1],
  ])("adds no floor under %s that was made larger and reaches over empty space", (_name, id, x, y, w, h) => {
    const m = makeMap({ width: 15, height: 10, settingId: "cavern" }), L = m.levels[0];
    for (let cy = 0; cy < 10; cy++) for (let cx = 0; cx < 15; cx++) L.cells[cy][cx] = cy >= 1 && cy <= 7 && ((cx >= 1 && cx <= 5) || (cx >= 7 && cx <= 12)) ? makeCell("cave") : null;
    L.objects.push(Object.assign(makeObject(id, x, y), { w, h }));
    for (const openEdges of [false, true]) {
      if (openEdges) L.lighting.openEdges = true;
      const cells = linkPlayerCopy(m, 0).levels[0].cells;
      expect(cells.map((row) => row.map((c) => (c ? "#" : ".")).join(""))).toEqual(L.cells.map((row) => row.map((c) => (c ? "#" : ".")).join("")));
    }
  });
  // The picture that shows the empty squares under such a piece shows the floor beside them too. Only its kind stays hidden.
  it.each([
    ["a vault behind a door, under a treasure pile that is wider than the vault", "treasure_pile", 6, 2, 3, 3, ["..........", ".#####....", ".#######..", ".#####....", ".........."]],
    ["a small cave beside a larger one, under one treasure pile", "treasure_pile", 5, 0, 4, 4, ["####......", "####..##..", "####..##..", "####......", ".........."]],
    ["a ledge of one square under a sand drift", "sand_drift", 4, 2, 4, 1, ["####......", "####......", "####...#..", "####......", ".........."]],
    ["an island alone on the level, under a snow house", "snow_house", 3, 0, 4, 4, ["..........", "....##....", "....##....", "..........", ".........."]],
  ] as [string, string, number, number, number, number, string[]][])("keeps %s", (_name, id, x, y, w, h, plan) => {
    const m = makeMap({ width: 10, height: 5, settingId: "cavern" }), L = m.levels[0];
    L.cells = plan.map((row) => [...row].map((c) => (c === "#" ? makeCell("cave") : null)));
    if (id === "treasure_pile" && x === 6) setEdge(L, 6, 2, "w", { type: "door", state: "closed" });
    const o = Object.assign(makeObject(id, x, y), { w, h });
    L.objects.push(o);
    const link = () => linkPlayerCopy(m, 0).levels[0].cells.map((row) => row.map((c) => (c ? "#" : ".")).join(""));
    expect(link()).toEqual(plan);
    // The kind of that floor is not told.
    const plain = told(m);
    for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) if (L.cells[cy]?.[cx]) L.cells[cy][cx] = makeCell("water");
    expect(told(m)).toBe(plain);
  });
  it("still has a strip of floor under a bridge made longer over a gap, where the picture shows planks", () => {
    const m = makeMap({ width: 9, height: 5, settingId: "cavern" }), L = m.levels[0];
    L.cells = L.cells.map((row) => row.map((_c, x) => (x === 4 ? null : makeCell("cave"))));
    L.objects.push(Object.assign(makeObject("bridge", 3, 2), { w: 3, h: 1 }));
    expect(linkPlayerCopy(m, 0).levels[0].cells.map((row) => !!row[4])).toEqual([false, false, true, false, false]);
  });
  /** A house of 6 by 5 squares with drawn walls and no other floor on the level. */
  const house = (): GridMap => {
    const m = makeMap({ width: 16, height: 9, settingId: "tundra" }), L = m.levels[0];
    L.cells = L.cells.map((row, y) => row.map((_c, x) => (x >= 2 && x < 8 && y >= 2 && y < 7 ? makeCell("wood_planks") : null)));
    for (let x = 2; x < 8; x++) { setEdge(L, x, 2, "n", { type: "wall" }); setEdge(L, x, 7, "n", { type: "wall" }); }
    for (let y = 2; y < 7; y++) { setEdge(L, 2, y, "w", { type: "wall" }); setEdge(L, 8, y, "w", { type: "wall" }); }
    return m;
  };
  it("gives the ground outside a house nothing of its floor, where a piece lies against the wall", () => {
    const m = house();
    m.levels[0].objects.push(Object.assign(makeObject("rug", 8, 3), { w: 3, h: 3 }));
    expect(linkPlayerCopy(m, 0).levels[0].cells).toEqual(m.levels[0].cells);
  });
  it("keeps a floor in a closed house that one piece covers from wall to wall", () => {
    const m = house();
    m.levels[0].objects.push(Object.assign(makeObject("rug", 2, 2), { w: 6, h: 5 }));
    const cells = linkPlayerCopy(m, 0).levels[0].cells;
    expect(cells.flat().filter(Boolean)).toHaveLength(30);
    expect(cells[4][4]).toEqual(makeCell("snow")); // nothing shows the planks, so it is the setting's floor
    expect(cells[4][9]).toBeNull();
  });
  it("loses no floor in random places without walls, whatever stands on it", () => {
    let seed = 7919, kept = 0;
    const pick = (n: number) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n), ids = CATALOG.filter((e) => !e.dmOnly && !e.creature && e.placement !== "edge").map((e) => e.typeId), lost: string[] = [];
    for (let i = 0; i < 1200; i++) {
      const m = makeMap({ width: 12, height: 12, settingId: "tundra" }), L = m.levels[0];
      for (const row of L.cells) row.fill(null);
      for (let r = 0; r < 3; r++) { const x = pick(9), y = pick(9), w = 1 + pick(6), h = 1 + pick(6); for (let cy = y; cy < Math.min(12, y + h); cy++) for (let cx = x; cx < Math.min(12, x + w); cx++) L.cells[cy][cx] = makeCell("snow"); }
      const on = new Set<number>();
      for (let n = 0; n < 4; n++) {
        const o = Object.assign(makeObject(ids[pick(ids.length)], pick(12), pick(12)), { w: 1 + pick(5), h: 1 + pick(5) }), squares: number[] = [];
        for (let cy = o.y; cy < o.y + o.h; cy++) for (let cx = o.x; cx < o.x + o.w; cx++) squares.push(L.cells[cy]?.[cx] ? cy * 12 + cx : -1);
        if (squares.includes(-1)) continue; // only pieces that stand wholly on a floor
        L.objects.push(o); squares.forEach((s) => on.add(s));
      }
      // Every floor that is joined to a square beside the pieces has something to take its floor from.
      const reach = L.cells.flat().map((c, s) => (c && !on.has(s) ? s : -1)).filter((s) => s >= 0), seen = new Set(reach);
      for (const s of reach) for (const next of [s - 12, s + 12, ...(s % 12 ? [s - 1] : []), ...(s % 12 < 11 ? [s + 1] : [])]) if (on.has(next) && !seen.has(next)) { seen.add(next); reach.push(next); }
      const cells = linkPlayerCopy(m, 0).levels[0].cells.flat();
      for (const s of seen) if (on.has(s)) { if (cells[s]) kept++; else lost.push("map " + i + ", square " + (s % 12) + "," + Math.floor(s / 12)); }
    }
    expect(lost).toEqual([]);
    expect(kept).toBeGreaterThan(1000);
  });
  it("uses the setting's floor where the whole level lies under two pieces", () => {
    const m = makeMap({ width: 1, height: 1, settingId: "ship" });
    m.levels[0].cells[0][0] = makeCell("ice");
    m.levels[0].objects.push(makeObject("crate", 0, 0), makeObject("cobweb", 0, 0));
    expect(linkPlayerCopy(m, 0).levels[0].cells[0][0]!.terrainId).toBe("wood_planks");
  });
  it("takes a neighbour whose floor is hidden as open, because it may have a floor that shows the edge", () => {
    // A crate with walls on three sides. East of it lies a square without a floor, under a large rug, so nobody can tell that it is empty.
    const m = sized(room(["crate", 3, 3], ["rug", 4, 2]), 1, 3, 3), L = floor(m, 3, 3, "water").levels[0];
    L.cells[3][4] = null;
    setEdge(L, 3, 3, "w", { type: "wall" });
    setEdge(L, 3, 3, "n", { type: "wall" });
    setEdge(L, 3, 4, "n", { type: "wall" });
    expect(linkPlayerCopy(m, 0).levels[0].cells[3][3]!.terrainId).toBe("water");
  });
  it("tells the floor at the edge of a piece as if nothing else lay under it", () => {
    const middle = (m: GridMap) => linkPlayerCopy(floor(m, 4, 4, "water"), 0).levels[0].cells[4][4]!.terrainId;
    expect(middle(room(["crate", 4, 4]))).toBe("water");
    expect(middle(room(["lever", 4, 4], ["crate", 4, 4]))).toBe("water"); // another floor here would say that something is under the crate
    expect(middle(room(["bridge", 4, 3], ["star_map", 4, 3]))).toBe("water"); // the picture still shows 607 pixels of the water
    expect(middle(sized(room(["bed", 3, 3], ["crate", 3, 3]), 0, 3, 3))).toBe("stone"); // the middle of a large bed, which is kept
  });
  it("tells no mark for difficult ground that an open door or a hedge can cover, and still tells a cross there", () => {
    const at = (m: GridMap, x: number, y: number, mark: object) => told(marked(m, x, y, mark)), hard = { difficult: true }, cross = { passable: false };
    const door = (state: "open" | "closed") => { const m = room(); setEdge(m.levels[0], 4, 4, "n", { type: "door", state, variant: "double" }); setEdge(m.levels[0], 4, 4, "w", { type: "door", state, variant: "gate" }); return m; };
    for (const [x, y] of [[4, 4], [3, 4]]) { // the square south of the one door, and the one west of the other
      expect(at(door("open"), x, y, hard)).toBe(told(door("open")));
      expect(at(door("closed"), x, y, hard)).not.toBe(told(door("closed")));
      expect(at(door("open"), x, y, cross)).not.toBe(told(door("open")));
    }
    expect(at(door("open"), 4, 3, hard)).not.toBe(told(door("open")));
    const hedge = () => { const m = room(); setEdge(m.levels[0], 4, 4, "n", { type: "window", variant: "hedge" }); setEdge(m.levels[0], 4, 4, "w", { type: "window", variant: "hedge" }); return m; };
    expect([at(hedge(), 4, 4, hard) === told(hedge()), at(hedge(), 3, 4, hard) === told(hedge()), at(hedge(), 4, 4, cross) === told(hedge())]).toEqual([true, true, false]);
  });
  // An unfinished golem is 2 by 2 squares. Made smaller, it is drawn past its squares.
  it.each([
    [1, 1, [[3, 3], [4, 3], [5, 3], [3, 4], [5, 4], [3, 5], [4, 5], [5, 5]], [[2, 4], [6, 4], [4, 2], [4, 6]]],
    [1, 2, [[3, 3], [4, 3], [5, 3], [3, 4], [5, 4], [3, 6], [4, 6], [5, 6]], [[2, 4], [6, 4], [4, 2], [4, 7]]],
    [2, 1, [[3, 3], [5, 3], [6, 3], [3, 4], [6, 4], [3, 5], [4, 5], [6, 5]], [[2, 4], [7, 4], [4, 2], [4, 6]]],
  ] as [number, number, [number, number][], [number, number][]][])("tells no mark for difficult ground beside a piece made smaller, here %i by %i, and still tells a cross there", (w, h, beside, past) => {
    const golem = () => sized(room(["unfinished_golem", 4, 4]), 0, w, h);
    for (const [x, y] of beside) expect(told(marked(golem(), x, y, { difficult: true })), x + "," + y).toBe(told(golem()));
    for (const [x, y] of past) expect(told(marked(golem(), x, y, { difficult: true })), x + "," + y).not.toBe(told(golem()));
    for (const [x, y] of [...beside, ...past]) expect(told(marked(golem(), x, y, { passable: false })), x + "," + y).not.toBe(told(golem()));
  });
  it("tells the mark for difficult ground beside a piece of a larger size", () => {
    const large = sized(room(["unfinished_golem", 4, 4]), 0, 3, 3);
    expect(told(marked(large, 4, 7, { difficult: true }))).not.toBe(told(sized(room(["unfinished_golem", 4, 4]), 0, 3, 3)));
  });
  it("tells no mark beside a piece made smaller that is left out, because it may cover that mark", () => {
    const under = () => sized(room(["unfinished_golem", 4, 4], ["crate", 4, 4]), 0, 1, 1);
    expect(inLink(under())).toEqual(["crate"]);
    expect(told(marked(under(), 4, 5, { difficult: true }))).toBe(told(under()));
    expect(told(marked(under(), 4, 6, { difficult: true }))).not.toBe(told(under()));
    expect(told(marked(under(), 4, 5, { passable: false }))).not.toBe(told(under())); // a cross that is missing would say that something lies under the crate
  });
});

// Nothing in a players' link may say that a piece was left out of it. Otherwise a player who has the picture too can find the square of a secret. There are
// two exceptions: the mark for difficult ground beside a piece made smaller, and a piece in another size whose drawing nobody knows, that is covered in part or reaches past
// the level. An object with a door's id is not counted here: the picture shows its box, and no link holds it.
describe("map link: a piece that is left out changes nothing", () => {
  const where = (o: MapObject) => [o.typeId, o.x, o.y, o.rotation, o.w, o.h].join(" ");
  /** The pieces of a level that are not in its link, by comparing the two. Of two that are the same, the upper one counts as kept. Door ids are not listed. */
  const gone = (m: GridMap, i = 0) => {
    const link = linkPlayerCopy(m, i).levels[0].objects.map(where);
    return m.levels[i].objects.slice().reverse().filter((o) => { const at = link.lastIndexOf(where(o)); if (at >= 0) link.splice(at, 1); return at < 0 && CATALOG_BY_ID[o.typeId].placement !== "edge"; });
  };
  const without = (m: GridMap, out: MapObject[], i = 0) => ({ ...m, levels: m.levels.map((L, j) => (j === i ? { ...L, objects: L.objects.filter((o) => !out.includes(o)) } : L)) });
  /** A piece that was made smaller. The mark for difficult ground beside it is left out of the link, whether or not the piece is in it. */
  const smaller = (o: MapObject) => { const [w, h] = CATALOG_BY_ID[o.typeId].footprint; return o.w < w || o.h < h; };
  /** Everything that the link says, without the marks for difficult ground beside these pieces. */
  const all = (m: GridMap, i = 0, beside: MapObject[] = []) => {
    const copy = linkPlayerCopy(m, i);
    for (const o of beside.filter(smaller)) { const [w, h] = effSize(o); copy.levels[0].cells.forEach((row, y) => row.forEach((c, x) => { if (c && x >= o.x - 1 && x <= o.x + w && y >= o.y - 1 && y <= o.y + h) c.difficult = false; })); }
    return JSON.stringify(packMap(copy));
  };
  /** The exception of the rule: a piece of an unusual size of which nobody knows where it is drawn. */
  const unknown = (o: MapObject) => { const [w, h] = CATALOG_BY_ID[o.typeId].footprint, how = RESIZED.get(o.typeId); return (o.w !== w || o.h !== h) && (!how || (how === "long" && o.h > 1) || (how === "middle" && (o.w % 2 === 0 || o.h % 2 === 0))); };
  /** The left-out pieces that change the link, one at a time and then all of them at once. */
  const signs = (m: GridMap, i = 0): string[] => {
    const out = gone(m, i).filter((o) => !unknown(o)), one = out.filter((o) => all(without(m, [o], i), i, [o]) !== all(m, i, [o])).map(where);
    return all(without(m, out, i), i, out) === all(m, i, out) ? one : [...one, "all " + out.length];
  };
  it("under a piece of a sample that stands on another floor than the squares beside it", () => {
    for (const [id, i, secret, x, y, top] of [["village", 1, "lever", 14, 12, "crate"], ["coast", 0, "treasure_pile", 17, 18, "tree"]] as const) {
      const m = Generators.sample(id), low = makeObject(secret, x, y);
      expect(m.levels[i].objects.filter((o) => o.x === x && o.y === y).map((o) => o.typeId)).toEqual([top]);
      m.levels[i].objects.unshift(low);
      expect(gone(m, i)).toContain(low);
      expect(signs(m, i), id).toEqual([]);
    }
  });
  it("in random crowded rooms, with every kind of piece in usual and other sizes", () => {
    let seed = 7919, left = 0;
    const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
    const pieces = CATALOG.filter((e) => !e.dmOnly && !e.creature && e.placement !== "edge");
    for (let n = 0; n < 1200; n++) {
      const size = int(3, 7), m = makeMap({ width: size, height: size }), L = m.levels[0], ground = pick(TERRAINS).terrainId;
      L.cells = L.cells.map((row) => row.map(() => (r() < 0.08 ? null : { ...makeCell(r() < 0.3 ? pick(TERRAINS).terrainId : ground), ...(r() < 0.12 ? { passable: false } : {}), ...(r() < 0.12 ? { difficult: true } : {}) })));
      for (let k = int(3, 14); k > 0; k--) {
        const o = makeObject(r() < 0.04 ? pick(["door_wood", "goblin", "spike_trap"]) : pick(pieces).typeId, 0, 0, pick([0, 90, 180, 270]));
        if (r() < 0.35) Object.assign(o, { w: int(1, 4), h: int(1, 4) });
        const [w, h] = effSize(o);
        L.objects.push(Object.assign(o, { x: int(0, Math.max(0, size - w)), y: int(0, Math.max(0, size - h)) }));
      }
      for (let k = int(0, 3) * size; k > 0; k--) setEdge(L, int(0, size - 1), int(0, size - 1), pick(["n", "w"] as const), { type: pick(["wall", "wall", "door", "window", "secret"] as const), state: pick(["open", "closed"] as const) });
      left += gone(m).length;
      expect(signs(m), "room " + n).toEqual([]);
    }
    expect(left).toBeGreaterThan(3000);
  }, 20_000);
});

describe("map link: more of the players' link", () => {
  it("marks no square as difficult that nobody can enter, because the picture does not", () => {
    const m = room();
    Object.assign(m.levels[0].cells[1][1]!, { passable: false, difficult: true });
    Object.assign(m.levels[0].cells[1][2]!, { passable: true, difficult: true });
    const cells = linkPlayerCopy(m, 0).levels[0].cells[1];
    expect([cells[1]!.passable, cells[1]!.difficult, cells[2]!.difficult]).toEqual([false, false, true]);
  });
  it("leaves out an object that has a door's id, whose name would say that it is secret", () => {
    const m = room(["door_secret", 1, 1], ["door_locked", 2, 2], ["door_wood", 3, 3], ["barrel", 4, 4]);
    expect(inLink(m)).toEqual(["barrel"]);
  });
  it("takes the level settings by name and form, so that no key or word of the game master's goes through", () => {
    const given = { ambient: 0.5, fogColor: "#102030", fogDensity: 0.1, openSky: false, openEdges: true, "the baron is the killer": 1, weather: "rain" };
    expect(playerLighting(given as unknown as Lighting)).toEqual({ ambient: 0.5, fogColor: "#102030", fogDensity: 0.1, openSky: false, openEdges: true });
    for (const openEdges of [false, 1, "true", null]) expect(Object.keys(playerLighting({ ...given, openEdges } as unknown as Lighting)), String(openEdges)).toEqual(["ambient", "fogColor", "fogDensity", "openSky"]);
    expect(playerLighting({ ambient: "dim", fogColor: 5, fogDensity: Infinity, openSky: "yes" } as unknown as Lighting)).toEqual({ ambient: null, fogColor: null, fogDensity: null, openSky: null });
    expect(linkPlayerCopy(room(), 0).levels[0].lighting).toEqual({ ambient: null, fogColor: null, fogDensity: null, openSky: null });
  });
  it("keeps every kind of fence and window that this version knows", () => {
    const m = room(), L = m.levels[0];
    ["fence", "railing", "hedge", "slit", "stained", null].forEach((variant, x) => setEdge(L, x, 3, "n", { type: "window", variant }));
    ["gate", "iron_gate"].forEach((variant, x) => setEdge(L, x, 5, "n", { type: "door", variant }));
    expect(linkPlayerCopy(m, 0).levels[0].edges.map((e) => [e.type, e.variant])).toEqual([["window", "fence"], ["window", "railing"], ["window", "hedge"], ["window", "slit"], ["window", "stained"], ["window", null], ["door", "gate"], ["door", "iron_gate"]]);
  });
  it("keeps the feet of a square, gives new ids, and reads the map as opening a file does", () => {
    const m = room(["barrel", 2, 2]);
    m.gridFeetPerCell = 10;
    const copy = linkPlayerCopy(m, 0);
    expect(copy.gridFeetPerCell).toBe(10);
    expect([copy.id === m.id, copy.levels[0].id === m.levels[0].id, copy.levels[0].objects[0].id === m.levels[0].objects[0].id]).toEqual([false, false, false]);
    m.levels[0].cells[3][3]!.terrainId = "constructor";
    expect(linkPlayerCopy(m, 0).levels[0].cells[3][3]!.terrainId).toBe("stone");
    Object.assign(m.levels[0].objects[0], { x: "2" });
    delete (m.levels[0] as { lighting?: unknown }).lighting;
    expect(linkPlayerCopy(m, 0).levels[0].objects[0].x).toBe(2);
  });
  it("says in plain words that a map cannot be read", () => {
    const m = room(["barrel", 1, 1]);
    m.levels.push(null as never); // canonical() throws on a level that is nothing
    expect(() => linkPlayerCopy(m, 0)).toThrow("The map holds something that a link cannot carry.");
  });
});

describe("map link: a link that was changed on the way", () => {
  it("opens with the spaces, line breaks and punctuation that an app put in or after it", async () => {
    const link = await linkOf(twoLevels()), want = withoutIds(await open(link)), half = link.length >> 1;
    const changed = [link + " ", link + "\n", "  " + link, "#" + link + "%20", link.slice(0, half) + "\r\n" + link.slice(half), link.slice(0, half) + "%0A" + link.slice(half), link.slice(0, half) + " \u200B" + link.slice(half),
      link + ".", link + ")", link + ">.", link + "\u201D", link + "\u200B", link.replace("=", "%3D"), link + "&utm_source=chat",
      link + "*", link + "**", link + "|", link + "%29", link + "%22", link + "\u00AD", link + "%C2%AD", link + "=", link + "/", link + "...", "(" + link + ")", "<" + link + ">", "<#" + link + ">.", "[" + link + "](x)", "**" + link + "**", "'" + link + "'",
      "\u201C" + link + "\u201D", "`" + link + "`", link.slice(0, half) + "\u00AD" + link.slice(half), link.slice(0, half) + "%E2%80%8B" + link.slice(half), "M" + link.slice(1), "MAP" + link.slice(3)];
    for (const text of changed) {
      expect(isMapLink(text), JSON.stringify(text.slice(0, 12) + text.slice(-20))).toBe(true);
      expect(withoutIds(await open(text))).toBe(want);
    }
  });
  /** A link written for a map whose name differs with i, so that the letters and the end of the link differ too. */
  const named = (i: number) => crafted(packedMap(undefined, { 2: createHash("sha256").update(String(i)).digest("hex") }));
  it("takes away no - or _, which a link can end in", async () => {
    const ending = (end: string) => { for (let i = 0; i < 5000; i++) if (named(i).endsWith(end)) return named(i); throw new Error("no link ends in " + end); };
    for (const end of ["-", "_"]) expect((await open(ending(end) + ".")).name).toHaveLength(64);
  });
  it("finds a link behind a long run of brackets and quotes", async () => {
    const link = await linkOf(twoLevels()), wrapped = "([<\"'".repeat(30) + link;
    expect(isMapLink(wrapped)).toBe(true);
    expect(withoutIds(await open(wrapped))).toBe(withoutIds(await open(link)));
  });
  it("says that a version it cannot have is damage, not a newer version", async () => {
    for (const v of ["0", "01"]) expect(await refusal(crafted(packedMap()).replace("=1.", "=" + v + ".")), v).toMatch(/damaged/);
    expect(await refusal("map=2.abc")).toMatch(/newer version/);
  });
  it("answers a hostile text of 100,000 characters at once, whatever fills it", async () => {
    const fill = (unit: string, end = "A") => ("map=1." + unit.repeat(100_000)).slice(0, 99_990) + end;
    const texts = [...[".", ")", "]", ">", "&", "%", "%2", "%20", " ", "=", "-", "_", "*", "\u00AD", "\u200B", ". ", ".A", "%3D", "1", "#", "'\""].map((unit) => fill(unit)), "map=" + "1".repeat(99_990), "map=" + "1".repeat(99_000) + ".A",
      "(".repeat(99_990) + "map=1.A", " ".repeat(99_990) + "map=1.A", "map=1.A" + ".".repeat(99_990)];
    for (const text of texts) {
      const from = performance.now();
      expect(await refusal(text)).not.toMatch(/too long/);
      expect(performance.now() - from, JSON.stringify(text.slice(0, 12))).toBeLessThan(400); // each takes a few thousandths of a second
    }
  });
  it("asks whether a text is a map link without an error, however long it is", () => {
    for (const unit of [" ", "%20", "(", "map=", "#"]) expect(isMapLink(unit.repeat(10_000_000 / unit.length) + "x"), JSON.stringify(unit)).toBe(unit === "map=");
  });
  it("agrees with the reader about capital letters and wrappings", async () => {
    const link = await linkOf(twoLevels());
    for (const text of ["MAP" + link.slice(3), "<" + link + ">", "maps" + link.slice(3), "##" + link, "a " + link, "\"" + link]) expect((await decodeMapLink(text)).ok, text.slice(0, 12)).toBe(isMapLink(text));
  });
  // The link ends in a checksum. Without it, a changed link could open as another map.
  it("refuses a link that was changed or cut, and never opens it as another map", async () => {
    const link = await linkOf(room(["crate", 3, 3], ["rug", 5, 5])), want = withoutIds(await open(link)), letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let refused = 0, same = 0;
    for (let i = 6; i < link.length; i++) for (const step of [1, 32]) {
      const r = await decodeMapLink(link.slice(0, i) + letters[(letters.indexOf(link[i]) + step) % 64] + link.slice(i + 1));
      if (r.ok) { same++; expect(withoutIds(r.map), "letter " + i).toBe(want); } else refused++;
    }
    expect(refused).toBeGreaterThan(200);
    expect(same).toBeLessThanOrEqual(2); // the last letter can hold bits that nothing reads
    for (let i = 0; i < link.length; i++) expect((await decodeMapLink(link.slice(0, i))).ok, "cut at " + i).toBe(false);
    for (const more of ["AAAA", "abcdefgh", link.slice(6)]) expect(await refusal(link + more)).toMatch(/damaged/);
  });
  it("notices one changed letter of a name even where nothing else could", async () => {
    // Level 0 writes the JSON as it is, so the changed text still inflates and is still a map.
    const bytes = deflateSync(JSON.stringify(packedMap(undefined, { 2: "Red keep" })), { level: 0 }), as = (b: Buffer) => "map=1." + b.toString("base64url");
    expect((await open(as(bytes))).name).toBe("Red keep");
    bytes[bytes.indexOf("Red keep")] = "B".charCodeAt(0);
    expect(await refusal(as(bytes))).toMatch(/damaged/);
  });
  it("reads only the base64url alphabet", async () => {
    let i = 0;
    while (!named(i).slice(6).includes("-")) expect(++i).toBeLessThan(500);
    expect((await open(named(i))).name).toHaveLength(64);
    expect(await refusal(named(i).replace(/-/g, "+"))).toMatch(/damaged/);
  });
  it("takes text only", async () => {
    expect((await decodeMapLink({ toString: () => "map=1.abc" } as unknown as string))).toEqual({ ok: false, reason: "this is not a Five Foot Step map link" });
  });
});

// What the reader checks itself, before canonical() would mend it or a failure further on would catch it.
describe("map link: what the reader checks itself", () => {
  const read = (over: Record<number, unknown>) => unpackMap(packedMap([packedLevel(over)]));
  it("takes the smallest level, so the refusals below fail for their own reason", () => {
    expect(read({ 7: [["wall", null, null, [0]]], 8: [object({ extra: 1 })] }).ok).toBe(true);
  });
  it.each([
    ["a north wall past the last column", { 7: [["wall", null, null, [6]]] }],
    ["a west wall past the last row", { 7: [["wall", null, null, [17]]] }],
    ["a step that is nothing", { 7: [["wall", null, null, [null]]] }],
    ["a step that is true", { 7: [["wall", null, null, [true]]] }],
    ["a number of an object written as text", { 8: [["chest", "0", 0, 0, 1, 1]] }],
    ["props that are a number", { 8: [["chest", 0, 0, 0, 1, 1, 5]] }],
    ["level settings that are text", { 4: "dark" }],
    ["further level settings that are a number", { 4: [null, null, null, null, 5] }],
    ["floors that are text", { 5: "stone" }],
    ["a floor whose name is a number", { 5: [[5, 1, 0, ""]] }],
    ["a floor whose note is a number", { 5: [["stone", 1, 0, 5]] }],
  ] as [string, Record<number, unknown>][])("refuses %s", (_name, over) => {
    expect(read(over)).toEqual({ ok: false, reason: "the link is damaged or was cut off" });
  });
  it("refuses a schema version before the first that had a link", () => {
    expect(unpackMap(packedMap(undefined, { 1: 1 })).ok).toBe(false);
  });
  it("lets no further level setting replace one of the four", () => {
    const r = read({ 4: [0.5, null, null, true, { ambient: 9, openSky: false }] });
    expect(r.ok && (r.map as GridMap).levels[0].lighting).toEqual({ ambient: 0.5, fogColor: null, fogDensity: null, openSky: true });
  });
  it("makes every square its own", () => {
    const r = read({});
    const row = r.ok ? (r.map as GridMap).levels[0].cells[0] : [];
    expect(row[0]).toEqual(row[1]);
    expect(row[0]).not.toBe(row[1]);
  });
  it("writes the places of each kind of wall in order, whatever the order of the list", () => {
    const m = makeMap({ width: 5, height: 5 });
    for (const x of [4, 1, 3, 0]) m.levels[0].edges.push({ x, y: 0, side: "n", type: "wall", state: null, variant: null });
    expect((packMap(m)[6] as unknown[][])[0][7]).toEqual([["wall", null, null, [0, 2, 4, 2]]]);
  });
  it("refuses a name that is not UTF-8", async () => {
    const bytes = Buffer.from(JSON.stringify(packedMap(undefined, { 2: "A?B" })));
    bytes[bytes.indexOf("?")] = 0xff;
    expect(await refusal(written(bytes))).toMatch(/damaged/);
  });
  it("gives each warning once", async () => {
    const r = await decodeMapLink(crafted(packedMap([packedLevel({ 8: [object(undefined, "from_later"), object(undefined, "from_later")] })])));
    expect(r.ok && r.warnings.filter((w) => w.includes("from_later"))).toHaveLength(1);
  });
});
