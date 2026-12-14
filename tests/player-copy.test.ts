import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_BY_ID, Generators, SETTINGS, getEdge, makeCell, makeLevel, makeMap, makeObject, migrate, playerView, roundTripOk, serialize, setEdge, type GridMap, type Level } from "../src/core";

const json = (m: GridMap) => JSON.stringify(serialize(m));
const withLevel = (m: GridMap, i: number, L: Level): GridMap => ({ ...m, levels: m.levels.map((x, j) => (j === i ? L : x)) });
const isDmOnly = (typeId: string) => !!CATALOG_BY_ID[typeId]?.dmOnly;

/** Every map worth checking: the shipped samples, plus a generated map with many hazards for each setting. */
function maps(): { name: string; map: GridMap }[] {
  const out = Generators.SAMPLES.map((s) => ({ name: "sample " + s.id, map: Generators.sample(s.id) }));
  for (const s of SETTINGS) out.push({ name: "generated " + s.settingId, map: Generators.newMap(s.settingId, "player-copy", { levels: 1, hazards: "many" }) });
  return out;
}

describe("dmOnly catalog flags", () => {
  const hidden = ["pit", "spike_trap", "pressure_plate", "collapsing_floor", "bear_trap", "arrow_trap", "glyph", "poison_gas", "falling_rocks", "quicksand", "monster_spawn", "boss", "note_pin"];
  const visible = ["lava", "deep_water", "chasm", "fire", "web", "brambles", "acid_pool", "geyser", "thin_ice"];
  it("marks exactly the concealed traps and DM markers", () => {
    expect(CATALOG.filter((e) => e.dmOnly).map((e) => e.typeId).sort()).toEqual([...hidden].sort());
  });
  it("leaves every visible hazard unflagged", () => {
    for (const id of visible) { expect(CATALOG_BY_ID[id], id).toBeTruthy(); expect(CATALOG_BY_ID[id].dmOnly, id).toBeFalsy(); }
  });
  it("classifies every hazard in the catalog as hidden or visible", () => {
    const known = new Set([...hidden, ...visible]);
    for (const e of CATALOG.filter((x) => x.category === "hazard")) expect(known.has(e.typeId), e.typeId).toBe(true);
  });
  it("is catalog vocabulary only: a saved map never carries it", () => {
    for (const { map } of maps()) expect(json(map)).not.toContain("dmOnly");
  });
});

describe("playerView", () => {
  it("removes every dmOnly object, secret door, cell note and label, in every sample and generated map", () => {
    let secrets = 0, hiddenObjects = 0, labels = 0;
    for (const { name, map } of maps()) {
      for (const L of map.levels) {
        const P = playerView(L);
        secrets += L.edges.filter((e) => e.type === "secret").length;
        hiddenObjects += L.objects.filter((o) => isDmOnly(o.typeId)).length;
        labels += L.objects.filter((o) => o.props.label).length;
        expect(P.objects.filter((o) => isDmOnly(o.typeId)), name).toEqual([]);
        expect(P.edges.filter((e) => e.type === "secret"), name).toEqual([]);
        expect(P.objects.filter((o) => o.props.label), name).toEqual([]);
        expect(P.cells.flat().filter((c) => c && c.note), name).toEqual([]);
      }
    }
    // The check is not vacuous: the maps really contain things to hide.
    expect(secrets).toBeGreaterThan(0); expect(hiddenObjects).toBeGreaterThan(0); expect(labels).toBeGreaterThan(0);
  });

  it("keeps every non-dmOnly object, including visible hazards", () => {
    let visibleHazards = 0;
    for (const { name, map } of maps()) {
      for (const L of map.levels) {
        const P = playerView(L), expected = L.objects.filter((o) => !isDmOnly(o.typeId));
        expect(P.objects.length, name).toBe(L.objects.length - L.objects.filter((o) => isDmOnly(o.typeId)).length);
        expect(P.objects.map((o) => o.id), name).toEqual(expected.map((o) => o.id));
        visibleHazards += P.objects.filter((o) => ["lava", "chasm", "deep_water", "fire", "web", "brambles", "acid_pool", "geyser", "thin_ice"].includes(o.typeId)).length;
      }
    }
    expect(visibleHazards).toBeGreaterThan(0);
  });

  it("keeps lava and chasm visible", () => {
    const L = makeLevel({ width: 4, height: 4 });
    L.objects.push(makeObject("lava", 0, 0), makeObject("chasm", 2, 0), makeObject("pit", 1, 2));
    expect(playerView(L).objects.map((o) => o.typeId).sort()).toEqual(["chasm", "lava"]);
  });

  it("turns each secret door into a plain wall on the same edge and keeps other edges", () => {
    const L = makeLevel({ width: 5, height: 5 });
    setEdge(L, 1, 1, "n", { type: "secret" });
    setEdge(L, 2, 2, "w", { type: "door", state: "locked", variant: "iron" });
    setEdge(L, 3, 3, "n", { type: "window" });
    setEdge(L, 0, 0, "n", { type: "wall" });
    const P = playerView(L);
    expect(P.edges.length).toBe(L.edges.length);
    expect(getEdge(P, 1, 1, "n")).toEqual({ x: 1, y: 1, side: "n", type: "wall", state: null, variant: null });
    // Locked doors stay visible as locked doors.
    expect(getEdge(P, 2, 2, "w")).toEqual({ x: 2, y: 2, side: "w", type: "door", state: "locked", variant: "iron" });
    expect(getEdge(P, 3, 3, "n")?.type).toBe("window");
    expect(getEdge(P, 0, 0, "n")?.type).toBe("wall");
  });

  it("removes labels and notes but keeps other object properties and every other level field", () => {
    const L = makeLevel({ width: 3, height: 3, name: "Cellar", elevation: -10 });
    L.cells[1][1] = makeCell("stone", "Trapdoor under the rug");
    L.cells[0][0] = makeCell("stone");
    const chest = makeObject("chest", 0, 0); chest.props.label = "Hoard"; chest.props.locked = true; chest.props.trapDC = 15;
    L.objects.push(chest);
    const P = playerView(L);
    expect(P.objects[0].props).toMatchObject({ label: "", locked: true, trapDC: 15 });
    expect(P.cells[1][1]).toMatchObject({ terrainId: "stone", note: "" });
    expect(P.cells[2][2]).toBeNull();
    for (const k of ["id", "name", "elevation", "width", "height", "lighting"] as const) expect(P[k]).toEqual(L[k]);
  });

  it("never mutates the level it is given", () => {
    for (const { name, map } of maps()) {
      const before = json(map);
      for (const L of map.levels) playerView(L);
      expect(json(map), name).toBe(before);
    }
    const L = makeLevel({ width: 3, height: 3 });
    L.cells[0][0] = makeCell("stone", "secret"); setEdge(L, 1, 1, "n", { type: "secret" });
    const o = makeObject("chest", 0, 0); o.props.label = "Hoard"; L.objects.push(o, makeObject("pit", 1, 0));
    const before = JSON.stringify(L); playerView(L);
    expect(JSON.stringify(L)).toBe(before);
  });

  it("returns a copy that shares no mutable data with the original", () => {
    const L = makeLevel({ width: 3, height: 3 });
    L.cells[0][0] = makeCell("stone"); L.objects.push(makeObject("chest", 0, 0)); setEdge(L, 0, 0, "n", { type: "wall" });
    const P = playerView(L);
    expect(P).not.toBe(L); expect(P.cells[0][0]).not.toBe(L.cells[0][0]); expect(P.objects[0]).not.toBe(L.objects[0]); expect(P.objects[0].props).not.toBe(L.objects[0].props); expect(P.edges[0]).not.toBe(L.edges[0]);
  });

  it("round trips through serialize", () => {
    for (const { name, map } of maps()) {
      const pm = { ...map, levels: map.levels.map((L) => playerView(L)) } as GridMap;
      expect(roundTripOk(pm), name).toBe(true);
      const a = json(pm);
      expect(json(migrate(JSON.parse(a))), name).toBe(a);
    }
    const m = makeMap({ settingId: "dungeon", width: 4, height: 4 });
    expect(roundTripOk(withLevel(m, 0, playerView(m.levels[0])))).toBe(true);
  });
});
