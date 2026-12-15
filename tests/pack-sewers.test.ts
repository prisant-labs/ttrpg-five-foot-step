import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, Generators, Library, SETTINGS, catalogFor, effSize } from "../src/core";

const pieces = [
  ["sluice_wheel", "structure", 1, 1, "billboard", 0.6],
  ["pump_cylinder", "structure", 1, 2, "billboard", 0.8],
  ["outfall_pipe", "structure", 2, 1, "billboard", 0.5],
  ["silt_fan", "decor", 2, 2, "floor", 0],
] as const;
const ids: string[] = pieces.map(([id]) => id);

describe("Sewers pump house", () => {
  it.each(pieces)("registers %s with its intended footprint and collision", (id, category, w, h, kind, height) => {
    expect(CATALOG_BY_ID[id]).toMatchObject({
      category, footprint: [w, h], settings: ["sewer"], sprite3d: { kind, height },
      blocksMovement: kind === "billboard", blocksSight: false,
    });
  });

  it("offers the pieces in Sewers and keeps them out of every setting's picks", () => {
    for (const setting of SETTINGS) {
      expect(setting.objectPalette.filter(id => ids.includes(id)), setting.name).toEqual([]);
      const offered = catalogFor(setting.settingId).map(e => e.typeId).filter(id => ids.includes(id));
      expect(offered, setting.name).toEqual(setting.settingId === "sewer" ? ids : []);
    }
  });

  it("keeps the pack out of room themes, cave decorations, generator sites and older recipes", () => {
    // ROOMS and CAVE_DECOR are private. Check the generator source without publishing test-only hooks.
    const generators = readFileSync("legacy/06-generators.js", "utf8");
    for (const id of [...ids, "pump_house"]) expect(generators).not.toContain(id);
    for (const recipe of Library.PREFABS.filter(p => p.id !== "pump_house")) {
      const used = recipe.ops.split(";").map(step => step.trim().split(/\s+/)[0]);
      expect(used.filter(id => ids.includes(id)), recipe.id).toEqual([]);
    }
  });

  it("leaves every sample and several generated Sewers maps free of the new pieces", () => {
    const samples = Generators.SAMPLES.map(s => Generators.sample(s.id));
    for (const seed of ["gridwalk", "outfall", "high-water"]) {
      samples.push(Generators.newMap("sewer", seed, { levels: 3, density: "busy" }));
    }
    for (const map of samples) for (const level of map.levels) {
      expect(level.objects.filter(o => ids.includes(o.typeId)), map.name).toEqual([]);
    }
  });

  it("builds a one-door room with all four pieces on the floor at every quarter turn", () => {
    expect(Library.BY_ID.pump_house).toMatchObject({ name: "Sluice pump house", group: "Dungeon", w: 7, h: 6 });
    expect(Library.validate()).toEqual([]);
    for (const turn of [0, 1, 2, 3]) {
      const room = Library.get("pump_house", turn)!;
      expect([room.w, room.h]).toEqual(turn % 2 ? [6, 7] : [7, 6]);
      expect(room.edges.filter(e => e.type === "door")).toHaveLength(1);
      expect(room.objects.map(o => o.typeId).filter(id => ids.includes(id)).sort()).toEqual([...ids].sort());
      for (const object of room.objects) {
        const [w, h] = effSize(object);
        for (let y = object.y; y < object.y + h; y++) for (let x = object.x; x < object.x + w; x++) {
          expect(room.cells[y]?.[x], object.typeId).toBeTruthy();
        }
      }
    }
  });
});
