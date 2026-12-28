// The glowing lichen, the rimstone pools, the snow drift and the ice hole are part of the ground: they lie in the layer of the hazards (objectLayer), so a
// trap or thin ice laid on one of them lies on top of it. The picture, what a click selects and what a players' link treats as covered all read that layer,
// so these tests ask all of them.
import { describe, expect, it } from "vitest";
import {
  CATALOG, Library, coveredPieces, effSize, linkPlayerCopy, makeCell, makeMap, makeObject, objectAt, objectLayer, playerView,
  type GridMap, type Level, type MapObject,
} from "../src/core";

const FLAT = ["glow_lichen", "rimstone_pool", "snow_drift", "ice_hole"];

/** A floor of 8 by 8 squares with the given pieces, laid in this order. */
function mapWith(...pieces: [typeId: string, x: number, y: number][]): { map: GridMap; L: Level; put: MapObject[] } {
  const map = makeMap({ settingId: "cavern", width: 8, height: 8 }), L = map.levels[0];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = makeCell("cave");
  const put = pieces.map(([typeId, x, y]) => makeObject(typeId, x, y));
  L.objects.push(...put);
  return { map, L, put };
}
const inLink = (map: GridMap) => linkPlayerCopy(map, 0).levels[0].objects.map((o) => o.typeId);

describe("the layer of the four flat pieces", () => {
  it("is the layer of the hazards, and no other piece has moved", () => {
    expect(CATALOG.filter((e) => FLAT.includes(e.typeId))).toHaveLength(FLAT.length);
    for (const e of CATALOG) {
      const want = FLAT.includes(e.typeId) || e.category === "hazard" ? 0 : e.category === "marker" || e.creature ? 2 : 1;
      expect(objectLayer(makeObject(e.typeId, 0, 0)), e.typeId).toBe(want);
    }
  });

  it.each(FLAT)("lets a trap or thin ice laid on %s be picked by a click", (id) => {
    for (const hazard of ["spike_trap", "thin_ice", "pit", "lava"]) {
      expect(objectAt(mapWith([id, 1, 1], [hazard, 1, 1]).L, 1, 1)!.typeId, hazard).toBe(hazard);
    }
  });

  it.each(FLAT)("lets thin ice on a corner of a 4 by 4 %s be picked by a click", (id) => {
    const { L, put } = mapWith([id, 1, 1], ["thin_ice", 1, 1]);
    put[0].w = 4; put[0].h = 4;
    expect(objectAt(L, 1, 1)!.typeId).toBe("thin_ice");
    expect(objectAt(L, 4, 4)!.typeId).toBe(id);
  });

  it.each(FLAT)("keeps the later piece on top inside the layer, also when that is %s", (id) => {
    expect(objectAt(mapWith(["thin_ice", 1, 1], [id, 1, 1]).L, 1, 1)!.typeId).toBe(id);
  });

  it.each(FLAT)("puts a lever, a chair and a creature above %s, also ones that were laid first", (id) => {
    for (const above of ["lever", "chair", "goblin"]) expect(objectAt(mapWith([above, 1, 1], [id, 1, 1]).L, 1, 1)!.typeId, above).toBe(above);
  });
});

describe("the players' link and the picture agree", () => {
  it.each(FLAT)("sends a lever that was laid before %s, which is seen on top of it", (id) => {
    const { map, L } = mapWith(["lever", 1, 1], [id, 1, 1]);
    expect(objectAt(L, 1, 1)!.typeId).toBe("lever");
    expect(coveredPieces(playerView(L, { creatures: false })).map((o) => o.typeId)).not.toContain("lever");
    expect(inLink(map)).toContain("lever");
  });

  it.each(FLAT)("sends thin ice that was laid on %s", (id) => {
    expect(inLink(mapWith([id, 1, 1], ["thin_ice", 1, 1]).map)).toContain("thin_ice");
  });

  it("leaves out an ice hole that thin ice covers whole", () => {
    expect(inLink(mapWith(["ice_hole", 1, 1], ["thin_ice", 1, 1]).map)).toEqual(["thin_ice"]);
  });

  // This one holds on the old code too: it is here so that the new layer does not change it.
  it.each(FLAT)("keeps a hidden trap on %s out of the link and of the Player copy", (id) => {
    const { map, L } = mapWith([id, 1, 1], ["spike_trap", 1, 1]);
    expect(playerView(L, { creatures: false }).objects.map((o) => o.typeId)).toEqual([id]);
    expect(inLink(map)).toEqual([id]);
  });
});

describe("the prebuilts that hold the four", () => {
  // A piece of the middle layer on a square of one of the four would now be drawn above it whichever was laid first, so a prebuilt could change its picture.
  it("lay no piece of the middle layer on a square of one of them", () => {
    const shared: string[] = [];
    let seen = 0;
    for (const def of Library.PREFABS) {
      const objects = Library.get(def.id, 0, "grass")!.objects;
      const box = (o: MapObject) => { const [w, h] = effSize(o); return { id: o.typeId, x0: o.x, y0: o.y, x1: o.x + w, y1: o.y + h }; };
      for (const a of objects.filter((o) => FLAT.includes(o.typeId))) {
        seen++;
        for (const b of objects) {
          const e = CATALOG.find((c) => c.typeId === b.typeId)!;
          if (FLAT.includes(b.typeId) || e.category === "hazard" || e.category === "marker" || e.creature) continue;
          const p = box(a), q = box(b);
          if (p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1) shared.push(def.id + ": " + a.typeId + " and " + b.typeId);
        }
      }
    }
    expect(seen).toBeGreaterThan(5);
    expect(shared).toEqual([]);
  });
});
