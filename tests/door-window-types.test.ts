import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, DOOR_VARIANTS, Generators, SETTINGS, WINDOW_VARIANTS, canonical, createHistory, edgeBlocksMove, edgeBlocksSight, getEdge, makeCell, makeEdge, makeLevel, makeMap, migrate, playerView, serialize, setEdge } from "../src/core/gridwalk-core.js";
import type { GridMap } from "../src/core/gridwalk-core";

/** A small map with one edge of each new kind, plus the plain window and the old doors. */
function sampleMap(): GridMap {
  const m = makeMap({ name: "Doors", settingId: "dungeon", width: 10, height: 6 }) as GridMap;
  const L = m.levels[0];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) L.cells[y][x] = makeCell("stone");
  setEdge(L, 1, 1, "n", { type: "door", variant: "barred", state: "closed" });
  setEdge(L, 2, 1, "n", { type: "door", variant: "barred", state: "locked" });
  setEdge(L, 3, 1, "n", { type: "door", variant: "curtain", state: "closed" });
  setEdge(L, 4, 1, "n", { type: "door", variant: "archway", state: "open" });
  setEdge(L, 5, 1, "n", { type: "window", variant: "slit" });
  setEdge(L, 6, 1, "n", { type: "window", variant: "stained" });
  setEdge(L, 7, 1, "n", { type: "window" });
  setEdge(L, 8, 1, "n", { type: "door", variant: "wood", state: "closed" });
  return m;
}

describe("door and window types", () => {
  it("lists the new ids and keeps the old ones", () => {
    expect(DOOR_VARIANTS).toEqual(["wood", "iron", "double", "portcullis", "barred", "curtain", "archway"]);
    expect(WINDOW_VARIANTS).toEqual(["slit", "stained"]);
  });

  it("has a catalog stamp for each new door that writes the matching edge", () => {
    expect(CATALOG_BY_ID.door_barred.edge).toEqual({ type: "door", variant: "barred", state: "closed" });
    expect(CATALOG_BY_ID.door_curtain.edge).toEqual({ type: "door", variant: "curtain", state: "closed" });
    expect(CATALOG_BY_ID.door_archway.edge).toEqual({ type: "door", variant: "archway", state: "open" });
    expect(CATALOG_BY_ID.door_archway.blocksMovement).toBe(false);
    expect(CATALOG_BY_ID.door_barred.blocksSight).toBe(false);
    expect(CATALOG_BY_ID.door_curtain.blocksSight).toBe(true);
  });

  it("round trips every new variant through canonical and the loader", () => {
    const m = sampleMap(), text = JSON.stringify(serialize(m));
    const back = migrate(JSON.parse(text)) as GridMap, L = back.levels[0];
    expect(JSON.stringify(serialize(back))).toBe(text);
    expect(getEdge(L, 1, 1, "n")).toMatchObject({ type: "door", variant: "barred", state: "closed" });
    expect(getEdge(L, 2, 1, "n")).toMatchObject({ type: "door", variant: "barred", state: "locked" });
    expect(getEdge(L, 3, 1, "n")).toMatchObject({ type: "door", variant: "curtain", state: "closed" });
    expect(getEdge(L, 4, 1, "n")).toMatchObject({ type: "door", variant: "archway", state: "open" });
    expect(getEdge(L, 5, 1, "n")).toMatchObject({ type: "window", variant: "slit", state: null });
    expect(getEdge(L, 6, 1, "n")).toMatchObject({ type: "window", variant: "stained", state: null });
    expect(getEdge(L, 7, 1, "n")).toMatchObject({ type: "window", variant: null });
    expect(canonical(m).schemaVersion).toBe(2); // widening the variant field needs no schema bump
  });

  it("loads an old save with plain windows and old doors unchanged", () => {
    const m = Generators.sample(Generators.SAMPLES[0].id) as GridMap;
    const text = JSON.stringify(serialize(m));
    expect(JSON.stringify(serialize(migrate(JSON.parse(text))))).toBe(text);
    const raw = JSON.parse(text);
    raw.levels[0].edges.push({ x: 0, y: 0, side: "n", type: "window", state: null, variant: null });
    const L = (migrate(raw) as GridMap).levels[0];
    expect(getEdge(L, 0, 0, "n")).toEqual({ x: 0, y: 0, side: "n", type: "window", state: null, variant: null });
  });

  it("keeps an unknown window variant (drawn as a plain window), and an unknown door variant", () => {
    const raw = JSON.parse(JSON.stringify(serialize(sampleMap())));
    const edges = raw.levels[0].edges as { x: number; variant: string | null }[];
    edges.find((e) => e.x === 5)!.variant = "rose"; // was a slit
    edges.find((e) => e.x === 8)!.variant = "glass"; // a door
    const L = (migrate(raw) as GridMap).levels[0];
    expect(getEdge(L, 5, 1, "n")?.variant).toBe("rose");
    expect(getEdge(L, 8, 1, "n")?.variant).toBe("glass");
  });

  it("gives walls, secret doors and plain windows a null variant, and a stray window type on a door a wood door", () => {
    expect(makeEdge(0, 0, "n", "wall", null, "slit").variant).toBeNull();
    expect(makeEdge(0, 0, "n", "secret", null, "stained").variant).toBeNull();
    expect(makeEdge(0, 0, "n", "window", null, "barred").variant).toBeNull();
    expect(makeEdge(0, 0, "n", "window").variant).toBeNull();
    expect(makeEdge(0, 0, "n", "window", null, "iron").variant).toBeNull(); // a door type is not a window type
    expect(makeEdge(0, 0, "n", "window", null, "rose").variant).toBe("rose"); // a newer build's window type is kept
    expect(makeEdge(0, 0, "n", "door", "closed", "slit").variant).toBe("wood");
  });

  it("makes an archway always open, so nothing can close or lock it", () => {
    for (const state of ["closed", "locked", "open", null, undefined, "bogus"]) {
      const e = makeEdge(2, 2, "n", "door", state as never, "archway");
      expect(e.state).toBe("open"); expect(edgeBlocksMove(e)).toBe(false); expect(edgeBlocksSight(e)).toBe(false);
    }
    const L = makeLevel({ width: 4, height: 4 });
    setEdge(L, 1, 1, "n", { type: "door", variant: "archway", state: "locked" });
    expect(getEdge(L, 1, 1, "n")?.state).toBe("open");
    // the editor's panel changes an edge by copying it, setting a field and putting it back; the put goes through makeEdge
    setEdge(L, 1, 1, "n", { ...getEdge(L, 1, 1, "n")!, state: "closed" });
    expect(getEdge(L, 1, 1, "n")?.state).toBe("open");
  });

  it("makes a wood door an archway when the variant changes, and back", () => {
    const L = makeLevel({ width: 4, height: 4 });
    setEdge(L, 1, 1, "n", { type: "door", variant: "wood", state: "locked" });
    setEdge(L, 1, 1, "n", { ...getEdge(L, 1, 1, "n")!, variant: "archway" });
    expect(getEdge(L, 1, 1, "n")).toMatchObject({ variant: "archway", state: "open" });
    setEdge(L, 1, 1, "n", { ...getEdge(L, 1, 1, "n")!, variant: "wood" });
    expect(getEdge(L, 1, 1, "n")).toMatchObject({ variant: "wood", state: "open" });
  });

  it("lets sight through a barred door but not movement, like the portcullis", () => {
    for (const state of ["closed", "locked"] as const) {
      const barred = makeEdge(0, 0, "n", "door", state, "barred"), port = makeEdge(0, 0, "n", "door", state, "portcullis");
      expect(edgeBlocksSight(barred)).toBe(false); expect(edgeBlocksMove(barred)).toBe(true);
      expect(edgeBlocksSight(barred)).toBe(edgeBlocksSight(port)); expect(edgeBlocksMove(barred)).toBe(edgeBlocksMove(port));
    }
    const open = makeEdge(0, 0, "n", "door", "open", "barred");
    expect(edgeBlocksMove(open)).toBe(false); // it opens like a wood door
    expect(edgeBlocksSight(open)).toBe(false);
  });

  it("makes a curtain block sight and movement when closed, and neither when open", () => {
    expect(edgeBlocksSight(makeEdge(0, 0, "n", "door", "closed", "curtain"))).toBe(true);
    expect(edgeBlocksMove(makeEdge(0, 0, "n", "door", "closed", "curtain"))).toBe(true);
    expect(edgeBlocksSight(makeEdge(0, 0, "n", "door", "open", "curtain"))).toBe(false);
    expect(edgeBlocksMove(makeEdge(0, 0, "n", "door", "open", "curtain"))).toBe(false);
  });

  it("treats every window type like a plain window for sight and movement", () => {
    for (const v of [null, ...WINDOW_VARIANTS]) {
      const e = makeEdge(0, 0, "n", "window", null, v);
      expect(edgeBlocksSight(e)).toBe(false); expect(edgeBlocksMove(e)).toBe(true);
    }
  });

  it("keeps the new variants in a player copy", () => {
    const P = playerView(sampleMap().levels[0]);
    expect(getEdge(P, 1, 1, "n")?.variant).toBe("barred");
    expect(getEdge(P, 5, 1, "n")?.variant).toBe("slit");
    expect(getEdge(P, 4, 1, "n")?.variant).toBe("archway");
  });

  it("undoes and redoes a window type change through the history", () => {
    const m = sampleMap(), L = m.levels[0], h = createHistory();
    const a = { ...getEdge(L, 7, 1, "n")! }, b = makeEdge(7, 1, "n", "window", null, "stained");
    h.exec(m, { t: "edge", L: L.id, x: 7, y: 1, side: "n", a, b });
    expect(getEdge(L, 7, 1, "n")?.variant).toBe("stained");
    h.undo(m); expect(getEdge(L, 7, 1, "n")?.variant).toBeNull();
    h.redo(m); expect(getEdge(L, 7, 1, "n")?.variant).toBe("stained");
  });

  it("keeps the new ids out of every setting's object palette", () => {
    for (const s of SETTINGS) for (const id of ["door_barred", "door_curtain", "door_archway"]) expect(s.objectPalette, s.settingId).not.toContain(id);
  });
});
