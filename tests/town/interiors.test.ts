// The battle map of a building (src/town/interiors/): over many sizes, ids and doors it must be a map that the battle map editor opens unchanged, that a
// party can walk from the door to the highest floor, and that has the outline, the floors and the door of the building in the town.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, COUNTERPART, canonical, effSize, migrate } from "../../src/core/model";
import type { Edge, GridMap, Level, MapObject } from "../../src/core/types";
import { BUILDINGS, buildScene } from "../../src/town/core";
import type { BuildingKind, DoorSide } from "../../src/town/core";
import { stream } from "../../src/town/core/geometry";
import { AROUND, FRONT, buildingMap, floorsOf, footprint } from "../../src/town/interiors";
import type { Inside } from "../../src/town/interiors";
import { generateTown } from "../../src/town/generate";
import { openSample } from "./helpers";

const kinds = Object.keys(BUILDINGS) as BuildingKind[], DOORS: DoorSide[] = ["s", "e", "n", "w"], CLOCKWISE: DoorSide[] = ["s", "w", "n", "e"];
const plain = (kind: BuildingKind, more: Partial<Inside> = {}): Inside => ({ kind, id: kind + "-1", length: BUILDINGS[kind].length, depth: BUILDINGS[kind].depth, storeys: BUILDINGS[kind].storeys, door: "s", angle: 0, ...more });
/** Things that lie flat under others, or hang above them. */
const FLAT = ["rug", "round_rug", "chandelier"];
const at = (L: Level, x: number, y: number) => (x < 0 || y < 0 || x >= L.width || y >= L.height ? null : L.cells[y][x]);
const covers = (o: MapObject) => { const [w, h] = effSize(o), out: [number, number][] = []; for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) out.push([x, y]); return out; };
const lines = (L: Level) => new Map(L.edges.map((e) => [`${e.x},${e.y},${e.side}`, e]));
const between = (x: number, y: number, dx: number, dy: number) => (dx ? `${dx > 0 ? x + 1 : x},${y},w` : `${x},${dy > 0 ? y + 1 : y},n`);
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Every square that a person can come to from the player start: through doors that are not locked, round what blocks the way, and by stairs. */
function reached(map: GridMap): Set<string> {
  const edges = map.levels.map(lines), solid = map.levels.map((L) => new Set(L.objects.filter((o) => CATALOG_BY_ID[o.typeId].blocksMovement).flatMap(covers).map(String)));
  const start = map.levels[0].objects.filter((o) => o.typeId === "player_start"); expect(start.length).toBe(1);
  const seen = new Set<string>(), todo: [number, number, number][] = [[0, start[0].x, start[0].y]];
  for (let p = todo.pop(); p; p = todo.pop()) {
    const [l, x, y] = p, L = map.levels[l], k = p.join(); if (seen.has(k) || !at(L, x, y) || solid[l].has(`${x},${y}`)) continue;
    seen.add(k);
    for (const [dx, dy] of STEPS) { const e = edges[l].get(between(x, y, dx, dy)); if (!e || (e.type === "door" && e.state !== "locked")) todo.push([l, x + dx, y + dy]); }
    for (const o of L.objects) if (o.props.linkedObjectId && covers(o).some(([a, b]) => a === x && b === y)) { const to = map.levels.findIndex((q) => q.id === o.props.linkedLevelId); for (const [a, b] of covers(map.levels[to].objects.find((q) => q.id === o.props.linkedObjectId)!)) todo.push([to, a, b]); }
  }
  return seen;
}
const box = (edges: Edge[]) => ({ x0: Math.min(...edges.map((e) => e.x)), y0: Math.min(...edges.map((e) => e.y)), x1: Math.max(...edges.map((e) => (e.side === "n" ? e.x + 1 : e.x))), y1: Math.max(...edges.map((e) => (e.side === "w" ? e.y + 1 : e.y))) });

/** The rooms of a floor, found by walking inside their walls, each with the name in its note. `walk` gives the squares of a room that can be come to from one of them. */
function roomsOf(L: Level) {
  const edge = lines(L), rooms: { name: string; squares: Set<string> }[] = [], seen = new Set<string>();
  const walk = (x: number, y: number, shut: Set<string>) => { const got = new Set<string>(), todo = [[x, y]]; for (let p = todo.pop(); p; p = todo.pop()) { const [a, c] = p; if (got.has(`${a},${c}`) || shut.has(`${a},${c}`) || !at(L, a, c)) continue; got.add(`${a},${c}`); for (const [dx, dy] of STEPS) if (!edge.has(between(a, c, dx, dy))) todo.push([a + dx, c + dy]); } return got; };
  L.cells.forEach((row, y) => row.forEach((c, x) => { if (!c || seen.has(`${x},${y}`)) return; const squares = walk(x, y, new Set()); let name = ""; for (const k of squares) { seen.add(k); const [a, d] = k.split(",").map(Number); name ||= L.cells[d][a]!.note ?? ""; } rooms.push({ name, squares }); }));
  return { rooms, walk };
}
/** What is wrong with a building's map, in words. */
function faults(b: Inside, spoil?: (map: GridMap) => void): string[] {
  const map = buildingMap(b, "The Test House"); spoil?.(map);
  const text = JSON.stringify(map), out: string[] = [], warnings: string[] = [], say = (s: string) => { if (out.length < 5) out.push(`${JSON.stringify(b)}: ${s}`); };
  if (JSON.stringify(migrate(JSON.parse(text), warnings)) !== text || JSON.stringify(canonical(map)) !== text) say("migrate or canonical changes it");
  if (warnings.length) say(warnings[0]);
  if (map.levels.length !== floorsOf(b)) say("has " + map.levels.length + " floors");
  const seen = reached(map);
  map.levels.forEach((L, l) => {
    const edge = lines(L), solid = new Set(L.objects.filter((o) => CATALOG_BY_ID[o.typeId].blocksMovement).flatMap(covers).map(String)), standing = new Map<string, string>();
    if (L.elevation !== l * 10 || L.width !== map.levels[0].width || L.height !== map.levels[0].height) say("floor " + l + " does not lie over the one below");
    L.cells.forEach((row, y) => row.forEach((c, x) => { if (c && !solid.has(`${x},${y}`) && !seen.has(`${l},${x},${y}`)) say(`nobody can walk to ${x},${y} on floor ${l}`); }));
    const stairs = new Set(L.objects.filter((o) => CATALOG_BY_ID[o.typeId].connector).flatMap(covers).map(String));
    const doorways = new Set(L.edges.filter((e) => e.type === "door").flatMap((e) => [`${e.x},${e.y}`, e.side === "n" ? `${e.x},${e.y - 1}` : `${e.x - 1},${e.y}`]));
    for (const o of L.objects) {
      const squares = covers(o), [w, h] = effSize(o);
      for (const [x, y] of squares) {
        if (!at(L, x, y)) say(`${o.typeId} is off the floor`);
        if (FLAT.includes(o.typeId)) continue;
        if (standing.has(`${x},${y}`)) say(`${o.typeId} stands in ${standing.get(`${x},${y}`)}`);
        standing.set(`${x},${y}`, o.typeId);
        if (doorways.has(`${x},${y}`)) say(`${o.typeId} stands in a door`);
        if ((x > o.x && edge.has(`${x},${y},w`)) || (y > o.y && edge.has(`${x},${y},n`))) say(`${o.typeId} stands in a wall`);
      }
      if (FLAT.includes(o.typeId) && squares.some(([x, y]) => stairs.has(`${x},${y}`) && o.typeId !== "chandelier")) say(`${o.typeId} lies on a stair`);
      if (o.w !== CATALOG_BY_ID[o.typeId].footprint[0] || o.h !== CATALOG_BY_ID[o.typeId].footprint[1] || w * h !== squares.length) say(`${o.typeId} has another size`);
      if (CATALOG_BY_ID[o.typeId].connector) { const to = map.levels.find((q) => q.id === o.props.linkedLevelId)?.objects.find((q) => q.id === o.props.linkedObjectId); if (!to || to.props.linkedObjectId !== o.id || !([] as string[]).concat(COUNTERPART[o.typeId] as string | string[]).includes(to.typeId) || to.x !== o.x || to.y !== o.y) say(`${o.typeId} leads nowhere`); }
    }
  });
  // the outline
  const G = map.levels[0], [w, h] = footprint(b), o = box(G.edges), edge = lines(G);
  if (o.x1 - o.x0 !== w || o.y1 - o.y0 !== h) say(`is ${o.x1 - o.x0} by ${o.y1 - o.y0} squares and not ${w} by ${h}`);
  const outer: string[] = []; for (let x = o.x0; x < o.x1; x++) outer.push(`${x},${o.y0},n`, `${x},${o.y1},n`); for (let y = o.y0; y < o.y1; y++) outer.push(`${o.x0},${y},w`, `${o.x1},${y},w`);
  const there = outer.filter((k) => edge.has(k)).length; if (b.kind === "ruin" ? there < outer.length * .6 : there !== outer.length) say(`has ${outer.length - there} gaps in its outer wall`);
  for (const L of map.levels.slice(1)) L.cells.forEach((row, y) => row.forEach((c, x) => { if (c && (x < o.x0 || y < o.y0 || x >= o.x1 || y >= o.y1)) say("an upper floor hangs over the yard"); }));
  // the front door: on the side where the town draws it, in the middle, with the wide strip of ground before it
  const side = CLOCKWISE[(CLOCKWISE.indexOf(b.door) + Math.round((b.angle ?? 0) / 90) + 8) % 4], room = { s: G.height - o.y1, n: o.y0, w: o.x0, e: G.width - o.x1 };
  for (const s of DOORS) if (room[s] !== (s === side ? FRONT : AROUND)) say(`has ${room[s]} squares of ground on side ${s}, and its front is ${side}`);
  const mid = [0, 1].map((k) => { const n = side === "s" || side === "n" ? w : h, m = (n - 1) / 2 + (k ? .5 : -.5) * (n % 2 ? 0 : 1); return side === "s" ? `${o.x0 + m},${o.y1},n` : side === "n" ? `${o.x0 + m},${o.y0},n` : side === "w" ? `${o.x0},${o.y0 + m},w` : `${o.x1},${o.y0 + m},w`; });
  if (!mid.some((k) => edge.get(k)?.type === "door")) say("has no door in the middle of side " + side);
  return out;
}

describe("the battle map of a building", () => {
  it.each(kinds)("%s: opens unchanged, can be walked from the door to every room and floor, and has the building's outline", (kind) => {
    const list: Inside[] = [];
    for (const door of DOORS) for (const angle of [0, 90, 200, -61]) list.push(plain(kind, { door, angle, id: kind + door + angle }));
    for (const length of [8, 11, 16, 21, 26, 33, 41, 52, 66]) for (const depth of [8, 13, 18, 24, 31, 44]) list.push(plain(kind, { length, depth, storeys: 1 + ((length + depth) % 6), id: `n${length}-${depth}`, door: DOORS[(length + depth) % 4] }));
    // long ones, with a corridor behind the altar or the high table
    for (const length of [90, 120, 160, 200, 240]) for (const depth of [35, 40, 48, 60]) list.push(plain(kind, { length, depth, storeys: 1 + (depth % 2), id: `l${length}-${depth}` }), plain(kind, { length: depth, depth: length, storeys: 2, id: `l${depth}-${length}` }));
    const q = stream("many:" + kind); for (let i = 0; i < 90; i++) list.push(plain(kind, { id: "b" + i, length: q.range(8, 90), depth: q.range(8, 70), storeys: q.int(1, 6), door: q.pick(DOORS), angle: q.range(-180, 180), roof: q.chance(.5) ? "none" : "tile" }));
    list.push(plain(kind, { length: 240, depth: 240, storeys: 2 }), plain(kind, { length: 240, depth: 8, storeys: 3, door: "e" }), plain(kind, { length: 8, depth: 240, storeys: 6 }));
    expect(list.flatMap((b) => faults(b)).slice(0, 8)).toEqual([]);
  }, 120000);

  // The high table goes in before the doors are made. In these halls a room behind it has its only door there, and a chair used to stand in it.
  it.each([["s", 61, 106], ["e", 88, 61], ["e", 97, 61]] as [DoorSide, number, number][])("keeps the doors behind the high table clear, with the front on side %s and %i by %i feet", (door, length, depth) => {
    expect(faults(plain("hall", { id: `dr${length}-${depth}`, length, depth, door }))).toEqual([]);
  });
  it("the check above finds a fault that is put in", () => {
    const b = plain("inn"), L = (m: GridMap) => m.levels[0], spoiled = (fn: (m: GridMap) => void) => faults(b, fn).join("\n");
    expect(faults(b)).toEqual([]);
    expect(spoiled((m) => { const d = L(m).edges.find((e) => e.type === "door" && e.variant === "wood")!; d.type = "wall"; d.state = d.variant = null; })).toBe(""); // the kitchen has a second door
    expect(spoiled((m) => { for (const d of L(m).edges) if (d.type === "door") d.state = "locked"; })).toContain("nobody can walk to");
    expect(spoiled((m) => { L(m).objects.find((o) => o.typeId === "stairs_up")!.props.linkedObjectId = null; })).toMatch(/leads nowhere|nobody can walk/);
    expect(spoiled((m) => { L(m).edges.splice(L(m).edges.findIndex((e) => e.type === "window"), 1); })).toContain("gaps in its outer wall");
    expect(spoiled((m) => { const t = L(m).objects.find((o) => o.typeId === "counter")!; t.x -= 1; t.y -= 1; })).toMatch(/stands in/);
    expect(spoiled((m) => { m.levels[1].objects.push({ ...m.levels[1].objects[0] }); })).toContain("changes it");
  });
  // The check above follows the maker's own rule for turning. This one asks the town's drawing where the door and the corners of the building are.
  it.each(DOORS)("has its door and its long side where the town draws them, for a door on side %s", (door) => {
    const town = openSample();
    for (const angle of [0, 90, 180, 270, -90, 30, -40, 100]) for (const [length, depth] of [[52, 28], [26, 46]]) {
      const b = { ...town.buildings[0], kind: "house" as const, id: "h" + angle, x: 300, y: 200, length, depth, angle, door }, house = buildScene({ ...town, buildings: [b] }).buildings[0];
      const [dx, dy] = [house.door.outX - house.door.x, house.door.outY - house.door.y], drawn = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "e" : "w") : dy > 0 ? "s" : "n";
      const across = Math.abs(house.ridge[1][0] - house.ridge[0][0]) > Math.abs(house.ridge[1][1] - house.ridge[0][1]), G = buildingMap(b).levels[0], o = box(G.edges);
      const front = G.edges.filter((e) => e.type === "door").map((e) => (e.side === "n" ? (e.y === o.y0 ? "n" : e.y === o.y1 ? "s" : "") : e.x === o.x0 ? "w" : e.x === o.x1 ? "e" : ""));
      const start = G.objects.find((q) => q.typeId === "player_start")!, outside = start.y >= o.y1 ? "s" : start.y < o.y0 ? "n" : start.x < o.x0 ? "w" : "e";
      expect([angle, outside, front.includes(drawn)]).toEqual([angle, drawn, true]);
      expect([angle, o.x1 - o.x0, o.y1 - o.y0]).toEqual([angle, ...(across ? [length, depth] : [depth, length]).map((n) => Math.round(n / 5))]);
    }
  });
  // Bedrooms are private: where a floor has a landing or a gallery, every stair of that floor stands there. In a town that was made, nobody
  // has to cross the stair of a building with two floors to walk along its landing. In a few narrow inns, taverns and halls drawn by hand there is no such place.
  it("has its stairs on the landing, and not in a bedroom", () => {
    const list: Inside[] = [];
    for (const kind of ["house", "shop", "inn", "tavern", "hall", "cottage", "smithy", "temple"] as const) for (let length = 15; length <= 70; length += 5) for (let depth = 15; depth <= 50; depth += 5) list.push(plain(kind, { length, depth, storeys: 2, id: `s${length}-${depth}` }));
    const wrong: string[] = [], drawn = list.length;
    for (const size of ["village", "town"] as const) list.push(...generateTown("stairs-" + size, { size }).town.buildings);
    let landings = 0;
    for (const [n, b] of list.entries()) for (const L of buildingMap(b).levels) {
      const { rooms, walk } = roomsOf(L);
      const landing = rooms.find((r) => /^(Landing|Gallery)$/.test(r.name)); if (!landing) continue;
      landings++;
      for (const o of L.objects) if (CATALOG_BY_ID[o.typeId].connector) {
        const mine = covers(o).map(String), who = `${b.kind} ${b.id} ${b.length}x${b.depth} ${L.name}`;
        if (!mine.every((k) => landing.squares.has(k))) wrong.push(`${who}: ${o.typeId} in ${rooms.find((r) => r.squares.has(mine[0]))?.name}`);
        else if (n >= drawn && b.storeys === 2) { const [x, y] = [...landing.squares].find((k) => !mine.includes(k))!.split(",").map(Number); if (walk(x, y, new Set(mine)).size !== landing.squares.size - mine.length) wrong.push(`${who}: ${o.typeId} cuts the landing in two`); }
      }
    }
    expect(landings).toBeGreaterThan(400); expect(wrong).toEqual([]);
  }, 60000);
  // Without corridors, the rooms of a very large building would open only into one another.
  it("has corridors when it is very large, so that nobody walks through a bedroom to reach another room", () => {
    const through = /^(Passage|Landing|Gallery|Common room|Taproom|Living room|Shop floor|Great hall|Nave|Forge)$/;
    for (const kind of ["inn", "tavern", "house", "shop", "hall", "temple", "smithy"] as const) for (const [length, depth] of [[150, 120], [120, 150], [200, 100], [240, 240]]) {
      const map = buildingMap(plain(kind, { length, depth, storeys: 2 })), names = map.levels.map((L) => roomsOf(L).rooms.map((r) => r.name.replace(/ \d+$/, "")));
      map.levels.forEach((L, l) => {
        const { rooms } = roomsOf(L), of = new Map(rooms.flatMap((r) => [...r.squares].map((k) => [k, r] as const)));
        const far = rooms.filter((r) => r.name && !through.test(r.name) && !L.edges.some((e) => { if (e.type !== "door") return false; const a = of.get(`${e.x},${e.y}`), b = of.get(e.side === "n" ? `${e.x},${e.y - 1}` : `${e.x - 1},${e.y}`); return (a === r && !!b && through.test(b.name)) || (b === r && !!a && through.test(a.name)); }));
        expect([kind, length, depth, l, far.map((r) => r.name)]).toEqual([kind, length, depth, l, []]);
      });
      expect([kind, length, depth, new Set(names[0]).size > 5]).toEqual([kind, length, depth, true]);
    }
  }, 60000);
  it("is the same every time, wherever the building stands, and another one for the next building", () => {
    for (const kind of kinds) {
      const one = JSON.stringify(buildingMap(plain(kind))), place = { ...plain(kind), x: 5, y: 700, locked: true };
      expect(JSON.stringify(buildingMap(place))).toBe(one);
      expect(JSON.stringify(buildingMap(plain(kind, { id: "other" })))).not.toBe(one);
    }
  });
  it("has a name, no seed, and a note with its name in every room", () => {
    const map = buildingMap(plain("inn"), "The Copper Kettle"), notes = map.levels.map((L) => L.cells.flat().flatMap((c) => c?.note ? [c.note] : []));
    expect([map.name, map.seed, buildingMap(plain("inn")).name]).toEqual(["The Copper Kettle", null, "Inn"]);
    expect(notes[0]).toEqual(expect.arrayContaining(["Common room", "Kitchen"])); expect(notes[1].filter((n) => /^Guest room \d$/.test(n)).length).toBeGreaterThan(3);
  });
  it("keeps the bytes of its maps", () => {
    const pins = Object.fromEntries(kinds.map((kind) => [kind, createHash("sha256").update(DOORS.map((door, i) => JSON.stringify(buildingMap(plain(kind, { door, id: "pin-" + i, length: BUILDINGS[kind].length + 9 * i, angle: 40 * i })))).join("\n")).digest("hex").slice(0, 16)]));
    expect(pins).toEqual(PINS);
  });
});

// A change to a layout, a recipe or a stream changes these on purpose. Nothing else may. Look at the maps of every kind before you write new ones.
const PINS: Record<BuildingKind, string> = {
  barn: "00cfbbb776b8e280",
  cottage: "f18ba13f6922d090",
  granary: "43d6772dff3a9fee",
  hall: "8ffd1b1a5872c696",
  house: "226f6b04c775795f",
  inn: "11dc67485e1d4e39",
  mill: "240fc4a4a5dccc23",
  ruin: "4afd506f1b411401",
  shed: "180bb7e321334a85",
  shop: "5c5be6a4c9a2641f",
  smithy: "03a49a70e0aedc46",
  tavern: "acb85f822565b875",
  temple: "29d24bde7b10f4c8",
  tower: "14471fde79a651c0",
};
