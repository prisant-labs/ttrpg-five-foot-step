// A file can hold any word as a kind of object, floor, setting, door or window. Some words are names that every JavaScript object already has
// ("constructor", "toString"), and a plain lookup table answers to them with something that is not a catalog row. Such a word must behave as any other
// unknown kind does: the file loads, the kind is kept, and a piece of it is a placeholder with a warning.
import { describe, expect, it } from "vitest";
import {
  CATALOG_BY_ID, TERRAIN_BY_ID, SETTING_BY_ID, catalogFor, coveredPieces, decodeMapLink, encodeMapLink, getSetting, isAutoLabel, isConnector,
  linkPlayerCopy, makeCell, makeMap, makeObject, migrate, objectAt, objectLayer, playerView, publicNumbers, serialize,
} from "../src/core";

const NAMES = ["constructor", "toString", "__proto__", "hasOwnProperty"];
/** A kind that no version has: what each of the names above is held to. */
const PLAIN = "kind_of_a_newer_version";

/** A saved file that uses one word for an object, a floor with and without its own flags, the setting, a door, a window and a choice of colour. */
function file(word: string): string {
  const w = JSON.stringify(word);
  // Written as text: an object literal would take a key or a value named "__proto__" in its own way.
  return '{"schemaVersion":2,"id":"map_1","name":"Odd words","settingId":' + w + ',"levels":[{"id":"lvl_1","name":"L","width":4,"height":2,' +
    '"cells":[[{"terrainId":' + w + '},{"terrainId":' + w + ',"passable":false,"difficult":true,"note":"n"},{"terrainId":"stone"},null],[null,null,null,null]],' +
    '"edges":[{"x":0,"y":0,"side":"n","type":"door","state":' + w + ',"variant":' + w + '},{"x":1,"y":0,"side":"n","type":"window","variant":' + w + "}]," +
    '"objects":[{"id":"obj_1","typeId":' + w + ',"x":1,"y":0,"props":{"variant":' + w + ',"side":' + w + '}},{"id":"obj_2","typeId":"chest","x":2,"y":0,"props":{"variant":' + w + "}}]}]}";
}
function load(word: string) {
  const warnings: string[] = [], map = migrate(JSON.parse(file(word)), warnings);
  return { map, warnings, text: JSON.stringify(serialize(map)) };
}

describe.each(NAMES)("the kind %s", (name) => {
  it("loads as any unknown kind does, with the same warnings, and saves the same text again", () => {
    const odd = load(name), plain = load(PLAIN);
    expect(odd.warnings.map((s) => s.split(name).join(PLAIN))).toEqual(plain.warnings);
    expect(odd.warnings).toContain('Unknown object type "' + name + '" kept as a placeholder.');
    expect(odd.text.split(JSON.stringify(name)).join(JSON.stringify(PLAIN))).toBe(plain.text);
    expect(JSON.stringify(serialize(migrate(JSON.parse(odd.text))))).toBe(odd.text);
  });

  it("has no entry in a lookup table, and gets a placeholder's size and layer", () => {
    expect(CATALOG_BY_ID[name]).toBeUndefined();
    expect(TERRAIN_BY_ID[name]).toBeUndefined();
    expect(SETTING_BY_ID[name]).toBeUndefined();
    expect(getSetting(name).settingId).toBe("dungeon");
    expect(catalogFor(name)).toEqual(catalogFor(PLAIN));
    expect(makeCell(name)).toEqual({ terrainId: name, passable: true, difficult: false, note: "" });
    expect(makeMap({ settingId: name }).settingId).toBe("dungeon");
    const o = makeObject(name, 1, 0);
    expect([o.w, o.h, objectLayer(o), isConnector(o), isAutoLabel(name, "x 1")]).toEqual([1, 1, 1, false, false]);
  });

  it("can be picked, is left out of the Player copy and of the players' link, and its players' link opens", async () => {
    const { map } = load(name), L = map.levels[0];
    expect(objectAt(L, 1, 0)!.typeId).toBe(name);
    expect(publicNumbers(L).size).toBe(0);
    const seen = playerView(L), players = linkPlayerCopy(map, 0);
    for (const level of [seen, players.levels[0]]) expect(level.objects.map((o) => o.typeId)).toEqual(["chest"]);
    expect(coveredPieces(seen)).toEqual([]);
    // Only the players' link. The game master's link carries the kind itself, and map-link.ts refuses a floor or an object of such a name on purpose.
    const made = await encodeMapLink(players);
    expect(made.ok).toBe(true);
    const read = made.ok ? await decodeMapLink(made.text) : null;
    expect(read && read.ok).toBe(true);
  });
});
