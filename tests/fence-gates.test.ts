// Gates in fences (#55): door edges with the variant "gate" or "iron_gate" (src/core/fences.ts).
import { describe, expect, it } from "vitest";
import { addPersonal, emptyLibrary, makePersonal, readLibraryFile, writeLibrary, CATALOG_BY_ID, DOOR_VARIANTS, FENCES, GATES, Generators, Library, SETTINGS, buildNav, canStand, castRay, cutArea, dressRoom, edgeBlocksMove, edgeBlocksSight, fenceBoxes, fenceNear, gateFor, getEdge, isFence, isGate, loneSecrets, lowName, makeCell, makeEdge, makeMap, migrate, playerView, roomAt, serialize, setEdge, turnPiece, type DoorState, type Edge, type GridMap } from "../src/core";
import { seesThrough } from "../src/birdseye/light";
import { BLOCKS, EYE, E_GATE, IS_DOOR, OPAQUE, WALL_H } from "../src/editor/fp-shared";

const STATES: DoorState[] = ["closed", "open", "locked"];
const gate = (state: DoorState, kind = "gate", x = 4, y = 4, side: "n" | "w" = "n") => makeEdge(x, y, side, "door", state, kind);
const field = () => { const map = makeMap({ width: 9, height: 9 }) as GridMap, L = map.levels[0]; for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) L.cells[y][x] = makeCell("grass"); return { map, L }; };
/** A yard of 4 by 3 squares from (2,2), with a fence all round and a gate in its south side. */
const yard = (fence = "fence", state: DoorState = "closed") => {
  const m = field();
  for (let x = 2; x < 6; x++) for (const y of [2, 5]) setEdge(m.L, x, y, "n", { type: "window", variant: fence });
  for (let y = 2; y < 5; y++) for (const x of [2, 6]) setEdge(m.L, x, y, "w", { type: "window", variant: fence });
  setEdge(m.L, 4, 5, "n", { type: "door", variant: gateFor(fence), state });
  return m;
};

describe("a gate as a kind of door edge", () => {
  it("is a door that no fence, no window and no other door is", () => {
    for (const k of Object.keys(GATES)) { expect(DOOR_VARIANTS).toContain(k); for (const s of STATES) { expect(isGate(gate(s, k))).toBe(true); expect(gate(s, k).state).toBe(s); expect(isFence(gate(s, k))).toBe(false); } }
    for (const e of [makeEdge(0, 0, "n", "door", "closed"), makeEdge(0, 0, "n", "door", "closed", "toString"), makeEdge(0, 0, "n", "window", null, "gate"), null]) expect(isGate(e)).toBe(false);
    expect(CATALOG_BY_ID.door_gate).toMatchObject({ edge: { type: "door", variant: "gate", state: "closed" }, blocksSight: false, blocksMovement: true });
  });
  it("has a name, and an edge that is no fence and no gate has none, whatever word a hand-edited file calls it", () => {
    expect(["gate", "iron_gate"].map((k) => lowName(gate("open", k)))).toEqual(["Wooden gate", "Iron gate"]); expect(Object.keys(FENCES).map((k) => lowName(makeEdge(0, 0, "n", "window", null, k)))).toEqual(["Wooden fence", "Iron railing", "Hedge"]);
    for (const word of ["wood", "newthing", "constructor", "toString", "__proto__", "hasOwnProperty"]) for (const e of [gate("closed", word), makeEdge(0, 0, "n", "window", null, word)]) expect(lowName(e), word).toBe("");
    for (const e of [makeEdge(0, 0, "n", "wall"), { type: "window" as const, variant: "gate" }, { type: "door" as const, variant: "fence" }, null]) expect(lowName(e)).toBe("");
  });
  it("stops walkers unless it is open, and never stops sight or light", () => {
    for (const k of Object.keys(GATES)) for (const s of STATES) { const e = gate(s, k); expect(edgeBlocksMove(e)).toBe(s !== "open"); expect(edgeBlocksSight(e)).toBe(false); expect(seesThrough(e)).toBe(true); }
    for (const s of STATES) { const { L } = yard("fence", s); expect(castRay(L, 4.5, 4.5, 0, 1, 20)).toBeGreaterThan(4); expect(canStand(buildNav(L), 4.5, 5.05)).toBe(s === "open"); }
    expect([BLOCKS[E_GATE], OPAQUE[E_GATE], IS_DOOR[E_GATE]]).toEqual([1, 0, 1]);
  });
  it("saves in schema version 2, loads byte for byte, and turns with an area", () => {
    for (const f of Object.keys(FENCES)) for (const s of STATES) {
      const { map, L } = yard(f, s), text = JSON.stringify(serialize(map)); expect(JSON.parse(text).schemaVersion).toBe(2);
      expect(JSON.stringify(serialize(migrate(JSON.parse(text)) as GridMap))).toBe(text);
      const turned = turnPiece(cutArea(L, { x0: 2, y0: 2, x1: 5, y1: 4 })!.piece); expect(turned.edges.filter(isGate)).toMatchObject([{ side: "w", state: s, variant: gateFor(f) }]);
    }
  });
  it("stays in the DM's own prebuilts, also through a file", () => {
    for (const s of STATES) {
      const made = makePersonal(cutArea(yard("railing", s).L, { x0: 2, y0: 2, x1: 5, y1: 4 })!.piece, "Yard"); if (!made.ok) throw new Error(made.reason);
      const added = addPersonal(emptyLibrary(), made.prebuilt); if (!added.ok) throw new Error(added.reason);
      const back = readLibraryFile(writeLibrary(added.library)); if (!back.ok) throw new Error(back.reason);
      expect(back.library.prebuilts[0].edges.filter((e) => isGate(e as Edge))).toMatchObject([{ variant: "iron_gate", state: s }]); expect(back.library.prebuilts[0].edges).toEqual(made.prebuilt.edges);
    }
  });
  it("is placed by no setting and no prebuilt", () => {
    for (const s of SETTINGS) for (const L of Generators.newMap(s.settingId, "gridwalk", { levels: Generators.defaultLevels(s.settingId) }).levels) expect(L.edges.some(isGate), s.settingId).toBe(false);
    for (const p of Library.PREFABS) expect(Library.get(p.id)!.edges.some((e) => isGate(e as Edge)), p.id).toBe(false);
  });
});

describe("a gate and the fence beside it", () => {
  it("knows its fence: on the edge, in its line, round a corner, or none", () => {
    const { L } = yard("hedge"); setEdge(L, 5, 5, "n", { type: "window", variant: "railing" });
    expect(fenceNear(L, 3, 2, "n")).toBe("hedge"); expect(fenceNear(L, 4, 5, "n")).toBe("hedge"); expect(fenceNear(L, 7, 7, "n")).toBeNull();
    const { L: C } = field(); setEdge(C, 4, 4, "w", { type: "window", variant: "railing" }); expect(fenceNear(C, 4, 4, "n")).toBe("railing"); expect(fenceNear(C, 3, 5, "n")).toBe("railing"); expect(fenceNear(C, 5, 4, "n")).toBeNull();
    expect(["fence", "railing", "hedge", null].map(gateFor)).toEqual(["gate", "iron_gate", "gate", "gate"]);
  });
  it("takes its fence from the gate beside it where no fence is left, and from a fence first", () => {
    const { L } = field(); for (const x of [3, 4, 5]) setEdge(L, x, 4, "n", gate("closed", "iron_gate"));
    expect(fenceNear(L, 4, 4, "n")).toBe("railing"); expect(fenceNear(L, 3, 4, "n")).toBe("railing"); expect(fenceNear(L, 2, 4, "n")).toBe("railing");
    setEdge(L, 3, 4, "n", gate("open")); expect(fenceNear(L, 4, 4, "n")).toBe("fence");
    setEdge(L, 4, 4, "w", { type: "window", variant: "hedge" }); expect(fenceNear(L, 4, 4, "n")).toBe("hedge"); // round the corner, and still a fence
    const { L: one } = field(); for (const s of STATES) { setEdge(one, 4, 4, "n", gate(s)); expect(fenceNear(one, 4, 4, "n")).toBeNull(); } // a gate alone brings back nothing
  });
  it("shows on a Player copy as it stands, and is no wall there", () => {
    const { L } = field(); setEdge(L, 2, 5, "n", { type: "wall" }); setEdge(L, 3, 5, "n", gate("locked")); setEdge(L, 4, 5, "n", { type: "secret" }); setEdge(L, 5, 5, "n", gate("open")); setEdge(L, 6, 5, "n", { type: "wall" });
    expect(getEdge(playerView(L), 3, 5, "n")).toMatchObject({ type: "door", variant: "gate", state: "locked" }); expect(loneSecrets(L)).toBe(1);
  });
  it("gives away a secret door in its fence at the edge of the floor, and the Player copy says so", () => {
    // a floor of 5 by 4 with nothing round it, and one kind of edge on some of its sides
    const plot = (kind: string, sides: string) => {
      const L = makeMap({ width: 11, height: 10 }).levels[0], edge = kind === "wall" ? { type: "wall" as const } : { type: "window" as const, variant: kind === "window" ? null : kind };
      for (let y = 3; y < 7; y++) for (let x = 3; x < 8; x++) L.cells[y][x] = makeCell("grass");
      for (let x = 3; x < 8; x++) for (const [y, s] of [[3, "n"], [7, "s"]] as const) if (sides.includes(s)) setEdge(L, x, y, "n", edge);
      for (let y = 3; y < 7; y++) for (const [x, s] of [[3, "w"], [8, "e"]] as const) if (sides.includes(s)) setEdge(L, x, y, "w", edge);
      setEdge(L, 8, 5, "w", { type: "secret" }); return L;
    };
    for (const kind of Object.keys(FENCES)) { expect(loneSecrets(plot(kind, "nesw")), kind + " all round").toBe(1); expect(loneSecrets(plot(kind, "e")), kind + " on one side").toBe(1); }
    for (const kind of ["wall", "window"]) for (const sides of ["nesw", ""]) expect(loneSecrets(plot(kind, sides)), kind + " " + sides).toBe(0);
    const L = plot("fence", ""); setEdge(L, 8, 4, "w", gate("closed")); setEdge(L, 8, 6, "w", gate("open")); expect(loneSecrets(L)).toBe(1);
    setEdge(L, 8, 4, "w", { type: "wall" }); expect(loneSecrets(L)).toBe(0); // a wall beside it hides it
  });
  it("ends the room that Dress a room fills, and nothing stands in its way", () => {
    const { map, L } = yard(), room = roomAt(L, 3, 3); expect(room.cells).toHaveLength(12);
    for (let seed = 0; seed < 20; seed++) for (const o of dressRoom(map, L.id, 3, 3, "storeroom", seed).objects) expect([o.x, o.y, CATALOG_BY_ID[o.typeId].blocksMovement]).not.toEqual([4, 4, true]);
  });
});

describe("the pieces of a gate", () => {
  it("stay under the eye of a walker, in every state and on both sides", () => {
    for (const k of Object.keys(GATES)) for (const s of STATES) for (const side of ["n", "w"] as const) for (const b of fenceBoxes([gate(s, k, 4, 4, side)])) { expect(b.z1 * WALL_H).toBeLessThan(EYE - 0.15); expect(b.z1).toBeGreaterThan(b.z0); expect(b.x1).toBeGreaterThan(b.x0); expect(b.y1).toBeGreaterThan(b.y0); }
  });
  it("closed the leaf lies on the line, open it stands south of a north edge and west of a west one", () => {
    const leaf = (e: Edge) => { const b = fenceBoxes([e]).filter((q) => q.gate); return [Math.min(...b.map((q) => q.x0)), Math.max(...b.map((q) => q.x1)), Math.min(...b.map((q) => q.y0)), Math.max(...b.map((q) => q.y1))].map((n) => Math.round(n * 10) / 10); };
    expect(leaf(gate("closed"))).toEqual([4.1, 4.9, 4, 4]); expect(leaf(gate("open"))).toEqual([4.1, 4.2, 4, 4.8]); expect(leaf(gate("open", "gate", 4, 4, "w"))).toEqual([3.2, 4, 4.1, 4.2]);
  });
  it("has two posts, which stand in for the fence's own there, and none at a wall", () => {
    const { L } = yard(), posts = () => fenceBoxes(L.edges).filter((b) => b.up && !b.gate); expect(posts()).toHaveLength(14); expect(posts().filter((b) => b.z1 > 0.5)).toHaveLength(2);
    setEdge(L, 3, 5, "n", { type: "wall" }); expect(posts().filter((b) => b.z1 > 0.5)).toHaveLength(1);
  });
});
