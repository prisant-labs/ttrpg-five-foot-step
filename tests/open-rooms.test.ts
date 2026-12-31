import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, Generators, SETTINGS, makeCell, makeLevel, makeObject, migrate, serialize, setEdge, type GenOptions, type GridMap, type Level, type LinkParams, type MapObject } from "../src/core";
import base from "./content/base.json";
import { openShutRooms } from "../src/core/open-rooms";
import { measureShape } from "../src/core/shapes";
import { OLD_SEED, randomSeed, wantsOpenRooms } from "../src/editor/seeds";

/** New maps keep the way into their rooms clear (src/core/open-rooms.ts), and every old seed and link still gives the map it always gave. */

const G = Generators;
const text = (m: GridMap) => JSON.stringify(serialize(m));
const busy = (size: number, over: GenOptions = {}): GenOptions => ({ levels: 1, width: size, height: size, density: "busy", ...over });
const kept = (o: MapObject) => G.KEPT_PIECES.includes(o.typeId);

/** Two rooms side by side, 4 by 4 squares, with a door between them at (4, 1). The party starts in the left one. */
function twoRooms(edge: "door" | "secret" = "door"): Level {
  const L = makeLevel({ name: "Test", width: 8, height: 4 });
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = makeCell("stone");
  for (let y = 0; y < 4; y++) setEdge(L, 4, y, "w", y === 1 ? { type: edge, ...(edge === "door" ? { variant: "wood", state: "closed" } : {}) } : { type: "wall" });
  put(L, "player_start", 0, 0);
  return L;
}
function put(L: Level, typeId: string, x: number, y: number): MapObject { const o = makeObject(typeId, x, y, 0); L.objects.push(o); return o; }

describe("open rooms: one level", () => {
  it("moves a barrel out of a doorway to another square of its own room", () => {
    const L = twoRooms(), barrel = put(L, "barrel", 4, 1);
    expect(measureShape(L)!.closed).toBe(1);
    expect(openShutRooms([L], kept)).toBe(true);
    expect(L.objects).toContain(barrel);
    expect(barrel.x >= 4 && !(barrel.x === 4 && barrel.y === 1), `at ${barrel.x},${barrel.y}`).toBe(true);
    expect(measureShape(L)!.closed).toBe(0);
  });
  it("opens a room behind a secret door, and leaves the secret door as it is", () => {
    const L = twoRooms("secret"), barrel = put(L, "barrel", 4, 1), edges = JSON.stringify(L.edges);
    expect(openShutRooms([L], kept)).toBe(true);
    expect([barrel.x, barrel.y]).not.toEqual([4, 1]);
    expect(JSON.stringify(L.edges)).toBe(edges);
  });
  it("leaves a room alone that only a door or a secret door closes", () => {
    for (const edge of ["door", "secret"] as const) {
      const L = twoRooms(edge); put(L, "barrel", 6, 3);
      const before = JSON.stringify(L);
      expect(openShutRooms([L], kept)).toBe(false);
      expect(JSON.stringify(L)).toBe(before);
    }
  });
  it("leaves out a barrel in a narrow corridor, and takes a chest from there to a room", () => {
    for (const typeId of ["barrel", "chest"]) {
      const L = makeLevel({ name: "Test", width: 12, height: 4 }); // room, corridor of four squares, room
      for (let y = 0; y < 4; y++) for (let x = 0; x < 12; x++) if (x < 4 || x > 7 || y === 1) L.cells[y][x] = makeCell("stone");
      for (const x of [4, 8]) setEdge(L, x, 1, "w", { type: "door", variant: "wood", state: "closed" });
      put(L, "player_start", 0, 0);
      const o = put(L, typeId, 6, 1);
      expect(openShutRooms([L], kept)).toBe(true);
      expect(L.objects.includes(o), typeId).toBe(typeId === "chest");
      if (typeId === "chest") expect(o.x < 4 || o.x > 7, `chest at ${o.x},${o.y}`).toBe(true);
      expect(measureShape(L)!.closed, typeId).toBe(0);
    }
  });
  it("does nothing on a map with no player start", () => {
    const L = twoRooms(); L.objects = []; put(L, "barrel", 4, 1);
    expect(openShutRooms([L], kept)).toBe(false);
  });
});

describe("open rooms: generated maps", () => {
  it("a Dungeon with Busy objects has no closed room, where the same seeds had many", () => {
    let before = 0, after = 0;
    for (const size of [20, 30, 50]) for (let i = 0; i < 20; i++) {
      before += measureShape(G.newMap("dungeon", "open-" + i, busy(size)).levels[0])!.closed ? 1 : 0;
      after += measureShape(G.newMap("dungeon", "open-" + i, busy(size, { openRooms: true })).levels[0])!.closed ? 1 : 0;
    }
    expect(before).toBeGreaterThan(20);
    expect(after).toBe(0);
  }, 60_000);

  it("changes a map only where a room is shut, only by moving or leaving out furniture, and once is enough", () => {
    const tally = { same: 0, changed: 0 };
    for (const { settingId } of SETTINGS) for (const density of ["sparse", "normal", "busy"] as const) for (const seed of ["a", "b"]) {
      const o: GenOptions = { levels: Math.min(2, Math.max(...G.levelChoices(settingId))), width: 30, height: 30, density };
      if (!G.levelChoices(settingId).includes(o.levels!)) o.levels = G.defaultLevels(settingId);
      const was = G.newMap(settingId, seed, o), now = G.newMap(settingId, seed, { ...o, openRooms: true }), key = [settingId, density, seed].join(" ");
      expect(G.hasShutRooms(now), key + ": once is enough").toBe(false);
      expect(text(now) !== text(was), key + ": changed only where a room is shut").toBe(G.hasShutRooms(was));
      if (text(now) === text(was)) { tally.same++; continue; }
      tally.changed++;
      expect(now.id).toBe(was.id);
      was.levels.forEach((L, i) => {
        const M = now.levels[i], by = new Map(M.objects.map((q) => [q.id, q]));
        expect({ ...M, objects: [] }, key).toEqual({ ...L, objects: [] });
        expect(M.objects.map((q) => q.id), key + ": the order stays").toEqual(L.objects.map((q) => q.id).filter((id) => by.has(id)));
        for (const q of L.objects) {
          const e = CATALOG_BY_ID[q.typeId], p = by.get(q.id);
          if (!p) { expect(e.blocksMovement && !e.connector && !kept(q) && !["hazard", "marker", "creature"].includes(e.category) && q.w * q.h < 4, key + ": left out " + q.typeId).toBe(true); continue; }
          expect({ ...p, x: q.x, y: q.y }, key).toEqual(q);
          if (!e.blocksMovement || e.connector) expect([p.x, p.y], key + ": moved " + q.typeId).toEqual([q.x, q.y]);
        }
      });
    }
    expect(tally.changed).toBeGreaterThan(20);
    expect(tally.same).toBeGreaterThan(100);
  }, 60_000);

  // A link with v=4 holds only the seed, so what the repair makes of a seed is a promise too. Never update this hash: a change needs a new link version.
  it("keeps giving the same repaired maps", () => {
    const hash = createHash("sha256");
    for (const settingId of base.settings) hash.update(text(G.newMap(settingId, "frozen", { levels: Math.max(...G.levelChoices(settingId)), width: 40, height: 36, density: "busy", hazards: "many", openRooms: true })));
    expect(hash.digest("hex").slice(0, 16)).toBe("b47893946929a6b3");
  });
});

describe("open rooms: links", () => {
  /** A Dungeon that had a closed room, and the same one without. */
  const seed = "link-" + Array.from({ length: 20 }, (_, i) => i).find((i) => G.hasShutRooms(G.newMap("dungeon", "link-" + i, busy(30))));
  const p: LinkParams = { settingId: "dungeon", seed, width: 30, height: 30, levels: 1, density: "busy", hazards: "normal" }, open: LinkParams = { ...p, openRooms: true };
  const read = (link: string) => { const r = G.decodeLink(link); if (!r.ok) throw new Error(r.reason); return r; };

  it("writes the version that says which of the two maps it is", () => {
    expect(G.encodeLink(p)).toBe(`v=3&s=dungeon&seed=${seed}&w=30&h=30&l=1&d=busy&z=normal`);
    expect(G.encodeLink(open)).toBe(`v=4&s=dungeon&seed=${seed}&w=30&h=30&l=1&d=busy&z=normal`);
  });
  it("opens every link from before as it always did, and a new one with open rooms, without a warning", () => {
    const old = read(G.encodeLink(p)!), now = read(G.encodeLink(open)!);
    expect(old.params).toEqual(p); expect(now.params).toEqual(open);
    expect([old.versionMatches, now.versionMatches]).toEqual([true, true]);
    expect(text(G.mapFromLink(old.params))).toBe(text(G.newMap("dungeon", seed, busy(30, { hazards: "normal" }))));
    expect(text(G.mapFromLink(now.params))).not.toBe(text(G.mapFromLink(old.params)));
    for (const v of ["0", "1", "2", "5", "04", "4.0", "x"]) expect(read(G.encodeLink(p)!.replace("v=3", "v=" + v)).params, v).toEqual(p);
  });
  it("finds the link of a saved map again, and says the plain one where both give the same map", () => {
    expect(G.recoverLink(migrate(JSON.parse(text(G.mapFromLink(p)))))).toEqual(p);
    expect(G.recoverLink(migrate(JSON.parse(text(G.mapFromLink(open)))))).toEqual(open);
    const fine = { ...p, width: 12, height: 12, density: "sparse" as const };
    expect(G.recoverLink(G.mapFromLink({ ...fine, openRooms: true }))!.openRooms).toBeUndefined();
    expect(G.simplestParams({ ...fine, openRooms: true })).toEqual(fine);
    expect(G.simplestParams(open)).toEqual(open);
  });

  it("the editor asks for open rooms for a new seed, and never for one that it made before", () => {
    for (let i = 0; i < 50; i++) { const s = randomSeed(); expect(s).toMatch(/^[a-hjkmnp-z2-9]{9}$/); expect(wantsOpenRooms(s)).toBe(true); }
    for (const s of ["0", "928371", "abcdefgh", "k2m9xq7z"]) { expect(OLD_SEED.test(s), s).toBe(true); expect(wantsOpenRooms(s), s).toBe(false); }
    for (const s of ["goblin cave", "1234567", "Abcdefgh", "sunken-keep"]) expect(wantsOpenRooms(s), s).toBe(true);
  });
  it("Generate starter layout with the open map's own seed goes by how that map was made", () => {
    const was = G.mapFromLink(p), now = G.mapFromLink(open);
    expect(wantsOpenRooms(seed, was, p)).toBe(false);
    expect(wantsOpenRooms(seed, now, open)).toBe(true);
    // from a file, where nothing is known but the map itself
    expect(wantsOpenRooms(seed, was, null)).toBe(false);
    expect(wantsOpenRooms(seed, now, null)).toBe(true);
    expect(wantsOpenRooms("another", was, p)).toBe(true);
    // a new seed that came with a plain link, because open rooms changed nothing there, still gets them with other options
    const fresh = "abcdefgh2", plain: LinkParams = { ...p, seed: fresh, density: "sparse" }, sparse = G.mapFromLink(plain);
    expect(G.hasShutRooms(sparse)).toBe(false);
    expect(wantsOpenRooms(fresh, sparse, plain)).toBe(true);
    // a file from a newer editor can hold a piece that this one does not know
    const newer = JSON.parse(text(was)); newer.levels[0].objects[3].typeId = "from_the_future";
    expect(() => wantsOpenRooms(seed, migrate(newer), null)).not.toThrow();
    // a barrel that a person put in a doorway does not make a new map an old one
    const L = now.levels[0], door = L.edges.find((e) => e.type === "door" && !L.objects.some((o) => o.x === e.x && o.y === e.y))!;
    put(L, "barrel", door.x, door.y);
    expect(wantsOpenRooms(seed, now, null)).toBe(true);
  });
});
