import { expect, it } from "vitest";
import { CATALOG, CATALOG_BY_ID, Generators, Library, SETTINGS } from "../src/core";
import base from "./content/base.json";

const objects = ["dragon_eggs", "great_skull", "coin_scatter", "scorch_mark"];
it("keeps the lair's objects and rooms together and out of older palettes", () => {
  expect(SETTINGS.slice(base.settings.length).map(s => s.settingId)).toEqual(["lair"]);
  expect(CATALOG.filter(o => o.settings.includes("lair")).map(o => o.typeId)).toEqual(objects);
  expect(Library.PREFABS.filter(p => p.id.startsWith("lair_")).map(p => p.id)).toEqual(["lair_hatchery", "lair_bone_pit", "lair_hollow"]);
  for (const s of SETTINGS.filter(s => base.settings.includes(s.settingId))) {
    expect(s.objectPalette.filter(id => objects.includes(id))).toEqual([]);
  }
});

for (const density of ["normal", "busy"] as const) {
  it("keeps the 60-square lair under the decal and light budgets at " + density + " density", () => {
    for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
      const map = Generators.newMap("lair", seed, { width: 60, height: 60, levels: 3, density });
      for (const level of map.levels) {
        const decals = level.objects.filter(o => CATALOG_BY_ID[o.typeId].sprite3d.kind === "floor");
        expect(decals.reduce((area, o) => area + o.w * o.h, 0), seed + " " + level.name).toBeLessThanOrEqual(80);
        expect(level.objects.filter(o => CATALOG_BY_ID[o.typeId].light).length).toBeLessThanOrEqual(64);
      }
    }
  });
}
