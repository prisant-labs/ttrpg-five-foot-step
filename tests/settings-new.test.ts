import { expect, it } from "vitest";
import { buildNav } from "../src/core/nav";
import { CATALOG, CATALOG_BY_ID, Generators, Library, SETTINGS, effSize } from "../src/core";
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
  giants_hall: {
    objects: ["giant_table", "giant_chair", "giant_bed", "giant_tankard", "giant_hearth"],
    rooms: ["giants_hall_feast", "giants_hall_hearth", "giants_hall_bedroom"],
  },
  fey_glade: {
    objects: ["moonbloom", "wisp_light", "living_arch", "briar_throne", "toadstool_ring"],
    rooms: ["fey_glade_court", "fey_glade_pool", "fey_glade_ring"],
  },
  prison: {
    objects: ["plank_cot", "bucket", "key_rack", "stocks"],
    rooms: ["prison_guardroom", "prison_yard", "prison_solitary"],
  },
  lighthouse: {
    objects: ["great_lamp", "signal_bell", "lobster_pots", "telescope"],
    rooms: ["lighthouse_lamp", "lighthouse_quarters", "lighthouse_landing"],
  },
  sunken: {
    objects: ["coral", "kelp", "giant_clam", "fallen_column"],
    rooms: ["sunken_shrine", "sunken_garden", "sunken_gallery"],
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

type Level = ReturnType<typeof Generators.newMap>["levels"][number];
type Placed = Level["objects"][number];

/** The squares reachable from (x, y). route: every door open and solid furniture in the way. Otherwise the room: every edge, door or not, is a wall. */
function reach(level: Level, x0: number, y0: number, route: boolean) {
  const nav = buildNav({ ...level, edges: route ? level.edges.filter(e => e.type !== "door") : level.edges.map(e => ({ ...e, type: "wall" as const })) });
  const queue = [[x0, y0]], seen = new Set<number>();
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i], at = y * nav.w + x;
    if (x < 0 || y < 0 || x >= nav.w || y >= nav.h || seen.has(at) || !nav.floor[at] || (route && nav.solid[at])) continue;
    seen.add(at);
    if (!nav.bn[at]) queue.push([x, y - 1]);
    if (!nav.bn[at + nav.w]) queue.push([x, y + 1]);
    if (!nav.bw[y * (nav.w + 1) + x]) queue.push([x - 1, y]);
    if (!nav.bw[y * (nav.w + 1) + x + 1]) queue.push([x + 1, y]);
  }
  return (x: number, y: number) => seen.has(y * nav.w + x);
}
/** The player start and the linked connectors that cannot be reached from the first of them, with every door open. */
function cutOff(level: Level) {
  const stops = level.objects.filter(o => o.typeId === "player_start" || o.props.linkedObjectId);
  if (!stops.length) return ["no landing"];
  const seen = reach(level, stops[0].x, stops[0].y, true);
  return stops.filter(o => !seen(o.x, o.y)).map(o => o.typeId + " at " + o.x + "," + o.y);
}
const footprint = (o: Placed) => { const [w, h] = effSize(o); return { x0: o.x, y0: o.y, x1: o.x + w - 1, y1: o.y + h - 1 }; };
/** Squares between two footprints: 1 when they touch along a side, 2 at a corner or one square apart. */
function gap(a: Placed, b: Placed) {
  const p = footprint(a), q = footprint(b);
  return Math.max(0, q.x0 - p.x1, p.x0 - q.x1) + Math.max(0, q.y0 - p.y1, p.y0 - q.y1);
}

it("keeps every ground-floor footprint on one side of the lighthouse wall", { timeout: 60000 }, () => {
  for (const [width, height] of [[6, 6], [8, 8], [16, 16], [30, 30], [60, 60], [5, 60]]) {
    for (const seed of ["gridwalk", "sweep", "d48"]) for (const density of ["sparse", "normal", "busy"] as const)
      for (const levels of Generators.levelChoices("lighthouse")) {
        const map = Generators.newMap("lighthouse", seed, { width, height, levels, density });
        const floor = map.levels.find(l => l.elevation === 0)!;
        const inside = (x: number, y: number) => floor.cells[y][x]?.terrainId === "stone";
        for (const obj of floor.objects) {
          const p = footprint(obj);
          if (p.x0 === p.x1 && p.y0 === p.y1) continue;
          for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++)
            expect(inside(x, y), [width, height, seed, density, levels, obj.typeId].join("/")).toBe(inside(obj.x, obj.y));
        }
      }
  }
});

for (const id of ["lighthouse", "sunken"] as const) {
  const widths = id === "sunken" ? [12, 16, 20, 30, 60] : [16, 20, 30, 60];
  for (const width of widths) it(id + " keeps its furnishings and stairs at " + width + " squares", { timeout: 60000 }, () => {
    for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) for (const density of ["sparse", "normal", "busy"] as const)
      for (const levels of Generators.levelChoices(id)) {
        const map = Generators.newMap(id, seed, { width, height: width, density, levels });
        for (const level of map.levels) {
          const where = [id, width, seed, density, levels, level.name].join(" / ");
          const ground = level.elevation === 0, top = level.name === "Lamp room";
          const pieces = (typeId: string) => level.objects.filter(o => o.typeId === typeId);
          expect(cutOff(level), where).toEqual([]);
          if (levels > 1) expect(level.objects.some(o => o.props.linkedObjectId), where).toBe(true);
          if (id === "sunken") {
            expect(pieces("giant_clam").length, where).toBeLessThanOrEqual(1);
            if (ground) {
              for (const type of inventory.sunken.objects) expect(pieces(type).length, where + " " + type).toBeGreaterThan(0);
              const start = pieces("player_start")[0], inHall = reach(level, start.x, start.y, false);
              expect(level.cells[start.y][start.x]?.terrainId, where).not.toBe("water");
              expect(level.cells.some((row, y) => row.some((cell, x) => cell?.terrainId === "shallows" && inHall(x, y))), where).toBe(true);
              if (width >= 16) {
                const clam = pieces("giant_clam")[0], inShrine = reach(level, clam.x, clam.y, false);
                expect(pieces("statue").some(statue => inShrine(statue.x, statue.y)), where).toBe(true);
              }
            }
            expect(level.edges.some(e => e.state === "locked"), where).toBe(false);
          } else {
            expect(pieces("great_lamp").length, where).toBe(Number(top || levels === 1));
            expect(pieces("telescope").length, where).toBe(Number(top));
            expect(pieces("signal_bell").length, where).toBe(Number(ground));
            for (const type of ["desk", "bed", "chair"]) expect(pieces(type).length, where).toBe(Number(level.name === "Keeper's quarters"));
            const desk = pieces("desk")[0];
            if (desk) {
              const chair = pieces("chair")[0], stairs = level.objects.find(o => o.props.linkedObjectId)!;
              const delta = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] }[chair.rotation as 0 | 90 | 180 | 270];
              const p = footprint(desk), x = chair.x + delta[0], y = chair.y + delta[1];
              expect(x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1, where).toBe(true);
              expect(reach(level, stairs.x, stairs.y, true)(chair.x, chair.y), where).toBe(true);
            }
            if (ground) {
              const bell = pieces("signal_bell")[0], yard = reach(level, bell.x, bell.y, false);
              expect(level.cells[0].every(cell => cell?.terrainId === "water"), where).toBe(true);
              expect(level.cells.some(row => row.every(cell => cell?.terrainId === "shallows")), where).toBe(true);
              expect(level.cells[width - 1][width >> 1]?.terrainId, where).toBe("dirt");
              for (const stair of level.objects.filter(o => o.props.linkedObjectId))
                expect(level.cells[stair.y][stair.x]?.terrainId, where).toBe("stone");
              expect(pieces("lobster_pots").some(o => yard(o.x, o.y)), where).toBe(true);
              expect(pieces("lobster_pots").some(o => !yard(o.x, o.y)), where).toBe(true);
            }
            for (const lamp of pieces("great_lamp")) {
              const p = footprint(lamp);
              for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++)
                expect(level.cells[y][x]?.terrainId, where).toBe("stone");
            }
          }
        }
      }
  });
}

for (const id of ["giants_hall", "fey_glade", "prison"] as const) {
  it("places each " + id + " furnishing on the individual sample maps", () => {
    // Each of these maps has room for the optional furnishing as well as the signature pieces.
    for (const [width, height, seed] of [[20, 20, "gridwalk"], [20, 20, "fingerprint-b"], [40, 30, "fingerprint-b"]] as const) {
      const [level] = Generators.newMap(id, seed, { width, height, levels: 1 }).levels;
      for (const type of inventory[id].objects) {
        expect(level.objects.some(o => o.typeId === type), [id, width, height, seed, type].join(" / ")).toBe(true);
      }
    }
  });

  it("keeps the signature furnishings and a route between landings in " + id, { timeout: 30000 }, () => {
    for (const [width, height] of [[20, 20], [40, 30]]) for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
      for (const density of ["normal", "sparse", "busy"] as const) {
        const map = Generators.newMap(id, seed, { width, height, levels: Math.max(...Generators.levelChoices(id)), density });
        for (const [index, level] of map.levels.entries()) {
          const where = [id, width, height, seed, density, level.name].join(" / ");
          expect(cutOff(level), where).toEqual([]);
          const count = (type: string) => level.objects.filter(o => o.typeId === type).length;
          if (id === "giants_hall") {
            const tables = level.objects.filter(o => o.typeId === "giant_table");
            if (index === 0) {
              expect(tables.length, where).toBe(1);
              const start = level.objects.find(o => o.typeId === "player_start")!;
              const room = reach(level, start.x, start.y, false), p = footprint(tables[0]);
              for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) expect(room(x, y), where).toBe(true);
            }
            expect(count("giant_bed"), where).toBeLessThanOrEqual(1);
            for (const c of level.objects.filter(o => o.typeId === "giant_chair")) {
              const facesTable = tables.some(t => {
                const p = footprint(t);
                if (c.x >= p.x0 && c.x + 1 <= p.x1)
                  return (c.y + 2 === p.y0 && c.rotation === 180) || (c.y === p.y1 + 1 && c.rotation === 0);
                return c.y >= p.y0 && c.y + 1 <= p.y1 &&
                  ((c.x + 2 === p.x0 && c.rotation === 90) || (c.x === p.x1 + 1 && c.rotation === 270));
              });
              expect(facesTable, where).toBe(true);
            }
          } else if (id === "prison") {
            expect(level.edges.some(e => e.variant === "iron" && e.state === "locked"), where).toBe(false);
            // Work from each furnished cell outwards, including a passage revealed after dressing.
            for (const cot of level.objects.filter(o => o.typeId === "plank_cot")) {
              const inside = reach(level, cot.x, cot.y, false);
              const doors = level.edges.filter(e => e.type === "door" &&
                inside(e.x, e.y) !== inside(e.x - Number(e.side === "w"), e.y - Number(e.side === "n")));
              const landing = level.objects.some(o => (o.typeId === "player_start" || o.props.linkedObjectId) && inside(o.x, o.y));
              for (const bar of doors.filter(e => e.variant === "barred")) expect(bar.state, where).toBe(doors.length === 1 && !landing ? "locked" : "closed");
            }
          } else if (index === 0) {
            expect(count("briar_throne"), where).toBe(1);
            expect(count("toadstool_ring"), where).toBeGreaterThan(0);
            expect(CATALOG_BY_ID.moonbloom.light).toBeUndefined();
          }
        }
      }
    }
  });
}

it("keeps feast room doors, stairs and a square at the table reachable with furniture solid", () => {
  for (const [seed, width, levels, density] of [["gridwalk", 30, 3, "normal"], ["r1", 60, 2, "normal"], ["r0", 20, 1, "busy"], ["r19", 20, 3, "busy"]] as const) {
    const map = Generators.newMap("giants_hall", seed, { width, height: width, levels, density });
    expect(map.levels[0].objects.some(o => o.typeId === "giant_chair")).toBe(true);
    for (const level of map.levels) {
      const walls = { ...level, edges: level.edges.map(e => ({ ...e, type: "wall" as const })) };
      for (const table of level.objects.filter(o => o.typeId === "giant_table")) {
        const inside = reach(level, table.x, table.y, false);
        const entries = level.objects.filter(o => (o.typeId === "player_start" || o.props.linkedObjectId) && inside(o.x,o.y));
        const doors = level.edges.filter(e => e.type === "door").flatMap(e =>
          [[e.x,e.y], [e.x - Number(e.side === "w"),e.y - Number(e.side === "n")]].filter(([x,y]) => inside(x,y)));
        const points = [...doors, ...entries.map(o => [o.x,o.y])];
        expect(points.length).toBeGreaterThan(0);
        const seen = reach(walls, points[0][0], points[0][1], true);
        expect(points.every(([x,y]) => seen(x,y)), seed + " " + level.name).toBe(true);
        const p = footprint(table);
        let beside = false;
        for (let x = p.x0; x <= p.x1; x++) beside ||= seen(x, p.y0 - 1) || seen(x, p.y1 + 1);
        for (let y = p.y0; y <= p.y1; y++) beside ||= seen(p.x0 - 1, y) || seen(p.x1 + 1, y);
        expect(beside, seed + " " + level.name).toBe(true);
      }
    }
  }
});

it("seats two giants at the default feast table", () => {
  const [level] = Generators.newMap("giants_hall", "gridwalk", { width: 30, height: 30, levels: 1 }).levels;
  expect(level.objects.filter(o => o.typeId === "giant_chair")).toHaveLength(2);
});

it("leaves the only barred exit openable at the lower Prison arrival", () => {
  const [, level] = Generators.newMap("prison", "r7", { width: 30, height: 30, levels: 2 }).levels;
  expect(level.objects.find(o => o.x === 26 && o.y === 17 && o.typeId === "stairs_up")?.props.linkedObjectId).toBeTruthy();
  expect(level.edges.find(e => e.x === 26 && e.y === 13 && e.side === "n")).toMatchObject({ variant: "barred", state: "closed" });
});

it("keeps a fitted giant bed at every density and leaves the tiny upper landing reachable", () => {
  for (const density of ["normal", "sparse", "busy"] as const) {
    for (const [width, height] of [[20, 20], [40, 30]]) {
      const [ground] = Generators.newMap("giants_hall", "gridwalk", { width, height, levels: 3, density }).levels;
      expect(ground.objects.filter(o => o.typeId === "giant_bed")).toHaveLength(1);
    }
    const [, upper] = Generators.newMap("giants_hall", "t19", { width: 5, height: 5, levels: 3, density }).levels;
    expect(upper.objects.some(o => o.typeId === "giant_table")).toBe(false);
    expect(cutOff(upper)).toEqual([]);
  }
});

it("leaves a route between the manor landings after furniture is placed", () => {
  for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
    for (const density of ["normal", "busy"] as const) {
      const map = Generators.newMap("manor", seed, { levels: 3, density });
      // Trace a walk after the DM opens the doors. Keep walls and solid furniture in place.
      for (const level of map.levels) expect(cutOff(level), [seed, density, level.name].join(" / ")).toEqual([]);
    }
  }
});

// 162 maps: about 1.3 s on one machine, so the limit leaves room for a slow CI worker.
it("stands the manor's one grand stair in the foyer, beside the stairs to the next floor", { timeout: 30000 }, () => {
  for (const seed of ["gridwalk", "fingerprint-b", "sweep", "r3", "r11", "r16"]) {
    for (const [width, height] of [[30, 30], [40, 30], [60, 60]]) {
      for (const levels of [1, 2, 3]) {
        for (const density of ["normal", "sparse", "busy"] as const) {
          const map = Generators.newMap("manor", seed, { width, height, levels, density }), [ground, ...upper] = map.levels;
          const where = [seed, width + "x" + height, levels + " levels", density].join(" / ");
          const stairs = ground.objects.filter(o => o.typeId === "grand_stair"), start = ground.objects.find(o => o.typeId === "player_start")!;
          expect(stairs.length, where).toBe(1);
          for (const level of upper) expect(level.objects.filter(o => o.typeId === "grand_stair"), where + " / " + level.name).toEqual([]);
          // The foyer is the player start's room, bounded by its walls and doors.
          const foyer = reach(ground, start.x, start.y, false), f = footprint(stairs[0]);
          for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) expect(foyer(x, y), where).toBe(true);
          if (levels === 1) continue;
          const linked = ground.objects.filter(o => o.props.linkedObjectId && o.typeId.startsWith("stairs_"));
          const route = reach(ground, start.x, start.y, true);
          expect(linked.length, where).toBe(1);
          for (const o of linked) {
            expect(gap(stairs[0], o), where).toBeLessThanOrEqual(2);
            expect(route(o.x, o.y), where).toBe(true);
          }
        }
      }
    }
  }
});

// chk-2 at 12x12 with 2 levels, chk-0 at 9x30 with 3 and chk-16 at 16x16 with 1 lost their wreck to the landing clearance
// before scatterWhole (#158 second review).
it("keeps the Pirate cove's one wreck on small maps without cutting a landing off", { timeout: 30000 }, () => {
  for (const seed of ["gridwalk", "fingerprint-b", "sweep", "chk-0", "chk-2", "chk-16"]) {
    for (const [width, height] of [[9, 30], [12, 12], [16, 16], [40, 12]]) {
      for (const levels of Generators.levelChoices("cove")) {
        for (const density of ["normal", "sparse", "busy"] as const) {
          const map = Generators.newMap("cove", seed, { width, height, levels, density });
          const where = [seed, width + "x" + height, levels + " levels", density].join(" / ");
          expect(map.levels[0].objects.filter(o => o.typeId === "beached_hull").length, where).toBe(1);
          for (const level of map.levels) {
            expect(level.objects.filter(o => o.typeId === "beached_hull").length, where + " / " + level.name).toBeLessThanOrEqual(1);
            expect(cutOff(level), where + " / " + level.name).toEqual([]);
          }
        }
      }
    }
  }
});

it("leaves a route to the start and every linked connector in the Pirate cove and the Sky island at 40 by 30", () => {
  for (const id of ["cove", "sky_island"]) {
    for (const seed of ["gridwalk", "fingerprint-b", "sweep"]) {
      for (const levels of Generators.levelChoices(id)) {
        for (const density of ["normal", "busy"] as const) {
          const map = Generators.newMap(id, seed, { width: 40, height: 30, levels, density });
          for (const level of map.levels) expect(cutOff(level), [id, seed, levels + " levels", density, level.name].join(" / ")).toEqual([]);
        }
      }
    }
  }
});
