// Two small invented towns that use what the sample town has little or nothing of. They are written as files would be and read with loadTown, so
// that fingerprints.test.ts pins how they are worked out and not how an edit makes them.
import { BUILDING_ORDER, CROP_ORDER, loadTown } from "../../src/town/core";
import type { Point, TownDocument } from "../../src/town/core";

const town = (name: string, size: Point, lists: Partial<Record<string, object[]>>): TownDocument => {
  const empty = { roads: [], waters: [], buildings: [], woods: [], fields: [], walls: [], objects: [], names: [], traces: [] };
  return loadTown(JSON.stringify({ format: "five-foot-step-town", version: 1, name, style: "painted", size, ...empty, ...lists }));
};

const ring = (x: number, y: number, radius: number, n = 20): Point[] => Array.from({ length: n + 1 }, (_, i): Point => [Math.round((x + Math.cos((i / n) * Math.PI * 2) * radius) * 10) / 10, Math.round((y + Math.sin((i / n) * Math.PI * 2) * radius) * 10) / 10]);

/** Rivers, a lake with an island, erased water, every kind of crossing, roads that meet in every way, and walls that roads and water cut. */
export const fords = (): TownDocument =>
  town("Fords", [900, 700], {
    waters: [
      { id: "river", op: "add", width: 40, line: [[-60, 350], [200, 330], [450, 370], [700, 345], [960, 360]] },
      { id: "stream", op: "add", width: 18, line: [[300, -60], [320, 120], [290, 240], [310, 345]] },
      { id: "lake", op: "add", width: 30, closed: true, line: ring(700, 560, 80) },
      { id: "isle", op: "erase", width: 34, line: [[695, 560], [705, 560]] },
      { id: "cut", op: "erase", width: 24, line: [[120, 280], [130, 420]] },
      { id: "again", op: "add", width: 12, line: [[100, 338], [160, 338]] },
    ],
    roads: [
      { id: "high", kind: "highway", line: [[60, 620], [450, 600], [880, 640]] },
      { id: "stone", kind: "street", line: [[450, 600], [460, 420], [455, 200]] },
      { id: "timber", kind: "lane", line: [[620, 280], [610, 440]] },
      { id: "wade", kind: "path", line: [[250, 180], [370, 185]] },
      { id: "bridged", kind: "lane", line: [[240, 60], [380, 70]], crossing: "bridge" },
      { id: "forded", kind: "street", width: 14, line: [[780, 270], [790, 440]], crossing: "ford" },
      { id: "landing", kind: "lane", line: [[540, 250], [545, 350]] },
      // two that run on into one another, so their line and their width are blended
      { id: "west", kind: "street", line: [[50, 120], [150, 100], [220, 130]] },
      { id: "east", kind: "path", line: [[220, 130], [260, 140], [420, 150]] },
      // a narrow road that ends on a broad one goes under it, and a broad road that ends on a much narrower one stays on top
      { id: "under", kind: "path", line: [[180, 520], [200, 612]] },
      { id: "thin", kind: "path", line: [[640, 100], [880, 100]] },
      { id: "over", kind: "highway", line: [[760, 230], [760, 101]] },
    ],
    walls: [
      { id: "town-wall", kind: "town", line: [[60, 500], [400, 480], [560, 490], [880, 470]] },
      { id: "stakes", kind: "palisade", line: [[380, 260], [420, 450], [520, 470]] },
      { id: "paling", kind: "fence", line: [[100, 560], [360, 660]] },
      { id: "green", kind: "hedge", line: [[560, 620], [560, 690], [860, 690]] },
      { id: "old", kind: "stone", line: [[40, 40], [40, 200], [200, 40]] },
    ],
  });

/** Woods of every shape with a clearing, orchards, a paved square, edged fields, a house of every kind and hand-placed things. */
export const greens = (): TownDocument =>
  town("Greens", [800, 600], {
    waters: [{ id: "brook", op: "add", width: 16, line: [[-40, 470], [200, 450], [420, 500], [840, 470]] }],
    roads: [
      { id: "main", kind: "street", line: [[-40, 200], [300, 190], [840, 210]] },
      { id: "up", kind: "lane", line: [[620, 205], [640, 80], [700, -40]] },
      { id: "in", kind: "path", line: [[190, 194], [190, 300]] },
    ],
    buildings: [
      ...BUILDING_ORDER.map((kind, i) => ({
        id: "b-" + kind, kind, x: 40 + (i % 7) * 76 + (i % 2) * 6, y: i < 7 ? 155 : 250, length: 30 + (i % 3) * 8, depth: 20 + (i % 4) * 3,
        angle: ((i * 37) % 360) - 180, roof: ["tile", "slate", "shingle", "thatch", "none"][i % 5], storeys: 1 + (i % 6), door: ["n", "e", "s", "w"][i % 4],
      })),
      // a row of houses off the road, so that some of them have shrubs
      ...Array.from({ length: 8 }, (_, i) => ({ id: "h" + i, kind: "house", x: 200 + i * 40, y: 115, length: 24, depth: 18, angle: i * 4, roof: "tile", storeys: 2, door: "s" })),
    ],
    woods: [
      { id: "g1", op: "add", conifer: 0.5, shape: { type: "rect", x: 650, y: 360, length: 200, depth: 140, angle: 20 } },
      { id: "g2", op: "erase", conifer: 0, shape: { type: "circle", x: 650, y: 360, radius: 35 } },
      { id: "g3", op: "add", conifer: 1, shape: { type: "brush", line: [[500, 40], [560, 140], [600, 180]], width: 60 } },
      { id: "g4", op: "add", conifer: 0, shape: { type: "poly", points: [[20, 20], [180, 30], [120, 130]] } },
      { id: "g5", op: "add", conifer: 0.3, shape: { type: "free", points: ring(300, 60, 55, 9) } },
    ],
    fields: [
      { id: "apples", crop: "orchard", edge: "hedge", rows: 30, shape: { type: "rect", x: 100, y: 370, length: 140, depth: 110, angle: 30 } },
      { id: "square", crop: "square", edge: "none", rows: 0, shape: { type: "rect", x: 300, y: 195, length: 90, depth: 70, angle: 0 } },
      { id: "wheat", crop: "wheat", edge: "fence", rows: 75, shape: { type: "poly", points: [[220, 330], [360, 340], [330, 430], [230, 420]] } },
      { id: "yard", crop: "yard", edge: "wall", rows: 10, shape: { type: "circle", x: 440, y: 350, radius: 45 } },
      ...CROP_ORDER.map((crop, i) => ({ id: "c-" + crop, crop, edge: "none", rows: i * 13, shape: { type: "free", points: ring(30 + i * 64, 550, 26, 7) } })),
    ],
    objects: ["oak", "pine", "apple", "willow", "bush", "well", "barrels", "stall"].map((kind, i) => ({
      id: "o-" + kind, kind, x: 500 + i * 30, y: 270 + (i % 2) * 25, angle: i * 25 - 90, scale: [0.5, 1, 1.5, 2][i % 4], ...(i > 4 ? { colour: i } : {}),
    })),
  });
