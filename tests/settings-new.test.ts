import { expect, it } from "vitest";
import { buildNav } from "../src/core/nav";
import { CATALOG, CATALOG_BY_ID, Generators, Library, SETTINGS } from "../src/core";
import base from "./content/base.json";

const inventory = {
  lair: {
    objects: ["dragon_eggs", "great_skull", "coin_scatter", "scorch_mark"],
    rooms: ["lair_hatchery", "lair_bone_pit", "lair_hollow"],
  },
  manor: {
    objects: ["portrait", "dust_sheet", "grand_stair", "tall_clock", "harpsichord", "candelabra"],
    rooms: ["manor_foyer", "manor_gallery", "manor_parlour"],
  },
  cove: {
    objects: ["beached_hull", "contraband", "figurehead", "tide_pool"],
    rooms: ["cove_cache", "cove_wreck", "cove_lookout"],
  },
  sky_island: {
    objects: ["wind_bent_tree", "floating_rock", "mooring_post", "rope_bridge"],
    rooms: ["sky_crossing", "sky_shrine", "sky_mooring"],
  },
};

it("appends the new settings in design order", () => {
  expect(SETTINGS.slice(base.settings.length).map(s => s.settingId)).toEqual(Object.keys(inventory));
});

for (const [id, { objects, rooms }] of Object.entries(inventory)) {
  it("keeps " + id + "'s objects and rooms together and out of other palettes", () => {
    expect(CATALOG.filter(o => o.settings.includes(id)).map(o => o.typeId)).toEqual(objects);
    const prefix = id === "sky_island" ? "sky_" : id + "_";
    expect(Library.PREFABS.filter(p => p.id.startsWith(prefix)).map(p => p.id)).toEqual(rooms);
    for (const setting of SETTINGS.filter(s => s.settingId !== id)) {
      expect(setting.objectPalette.filter(typeId => objects.includes(typeId))).toEqual([]);
    }
  });

  for (const density of ["normal", "busy"] as const) {
    it("keeps the 60-square " + id + " under the decal and light budgets at " + density + " density", () => {
      for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
        const map = Generators.newMap(id, seed, { width: 60, height: 60, levels: Math.max(...Generators.levelChoices(id)), density });
        for (const level of map.levels) {
          const decals = level.objects.filter(o => CATALOG_BY_ID[o.typeId].sprite3d.kind === "floor");
          expect(decals.reduce((area, o) => area + o.w * o.h, 0), seed + " " + level.name).toBeLessThanOrEqual(80);
          expect(level.objects.filter(o => CATALOG_BY_ID[o.typeId].light).length).toBeLessThanOrEqual(64);
        }
      }
    });
  }
}

it("leaves a route between the manor landings after furniture is placed", () => {
  for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
    for (const density of ["normal", "busy"] as const) {
      const map = Generators.newMap("manor", seed, { levels: 3, density });
      for (const level of map.levels) {
        // Trace a walk after the DM opens the doors. Keep walls and solid furniture in place.
        const nav = buildNav({ ...level, edges: level.edges.filter(e => e.type !== "door") });
        const stops = level.objects.filter(o => o.typeId === "player_start" || o.props.linkedObjectId);
        expect(stops.length).toBeGreaterThan(0);
        const queue = [[stops[0].x, stops[0].y]], seen = new Set<number>();
        for (let i = 0; i < queue.length; i++) {
          const [x, y] = queue[i], at = y * nav.w + x;
          if (x < 0 || y < 0 || x >= nav.w || y >= nav.h || seen.has(at) || !nav.floor[at] || nav.solid[at]) continue;
          seen.add(at);
          if (!nav.bn[at]) queue.push([x, y - 1]);
          if (!nav.bn[at + nav.w]) queue.push([x, y + 1]);
          if (!nav.bw[y * (nav.w + 1) + x]) queue.push([x - 1, y]);
          if (!nav.bw[y * (nav.w + 1) + x + 1]) queue.push([x + 1, y]);
        }
        for (const o of stops) expect(seen.has(o.y * nav.w + o.x), [seed, density, level.name, o.typeId].join(" / ")).toBe(true);
      }
    }
  }
});
