import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_BY_ID, Generators, SETTINGS, getEdge, creatureLabel, loneSecrets, makeCell, makeLevel, makeMap, makeObject, migrate, playerView, publicNumbers, roundTripOk, serialize, setEdge, type EdgeType, type GridMap, type Level } from "../src/core";
import { dropOldMarkers } from "../src/birdseye/old-copy";

const json = (m: GridMap) => JSON.stringify(serialize(m));
const withLevel = (m: GridMap, i: number, L: Level): GridMap => ({ ...m, levels: m.levels.map((x, j) => (j === i ? L : x)) });
const isDmOnly = (typeId: string) => !!CATALOG_BY_ID[typeId]?.dmOnly;

/** Every map worth checking: the shipped samples, plus a generated map with many hazards for each setting. */
function maps(): { name: string; map: GridMap }[] {
  const out = Generators.SAMPLES.map((s) => ({ name: "sample " + s.id, map: Generators.sample(s.id) }));
  for (const s of SETTINGS) out.push({ name: "generated " + s.settingId, map: Generators.newMap(s.settingId, "player-copy", { levels: 1, hazards: "many" }) });
  return out;
}

describe("dmOnly catalog flags", () => {
  const hidden = ["pit", "spike_trap", "pressure_plate", "collapsing_floor", "bear_trap", "arrow_trap", "glyph", "poison_gas", "falling_rocks", "quicksand", "monster_spawn", "boss", "note_pin", "npc", "objective", "treasure"];
  const visible = ["lava", "deep_water", "chasm", "fire", "web", "brambles", "acid_pool", "geyser", "thin_ice"];
  it("marks exactly the concealed traps and DM markers", () => {
    expect(CATALOG.filter((e) => e.dmOnly).map((e) => e.typeId).sort()).toEqual([...hidden].sort());
  });
  it("leaves every visible hazard unflagged", () => {
    for (const id of visible) { expect(CATALOG_BY_ID[id], id).toBeTruthy(); expect(CATALOG_BY_ID[id].dmOnly, id).toBeFalsy(); }
  });
  it("classifies every hazard in the catalog as hidden or visible", () => {
    const known = new Set([...hidden, ...visible]);
    for (const e of CATALOG.filter((x) => x.category === "hazard")) expect(known.has(e.typeId), e.typeId).toBe(true);
  });
  it("hides every marker but the party's start", () => {
    const markers = CATALOG.filter((e) => e.category === "marker");
    expect(markers.filter((e) => !e.dmOnly).map((e) => e.typeId)).toEqual(["player_start"]);
    const L = makeLevel({ width: 8, height: 2 });
    markers.forEach((e, x) => L.objects.push(makeObject(e.typeId, x, 0)));
    L.objects.push(makeObject("chest", 0, 1), makeObject("treasure_pile", 2, 1));
    expect(playerView(L).objects.map((o) => o.typeId)).toEqual(["player_start", "chest", "treasure_pile"]);
    expect(playerView(L, { creatures: true }).objects.map((o) => o.typeId)).toEqual(["player_start", "chest", "treasure_pile"]);
    expect(L.objects).toHaveLength(markers.length + 2); // the DM's level keeps them all
  });
  it("is catalog vocabulary only: a saved map never carries it", () => {
    for (const { map } of maps()) expect(json(map)).not.toContain("dmOnly");
  });
});

describe("playerView", () => {
  it("removes every dmOnly object, secret door, cell note and label, in every sample and generated map", () => {
    let secrets = 0, hiddenObjects = 0, labels = 0;
    for (const { name, map } of maps()) {
      for (const L of map.levels) {
        const P = playerView(L);
        secrets += L.edges.filter((e) => e.type === "secret").length;
        hiddenObjects += L.objects.filter((o) => isDmOnly(o.typeId)).length;
        labels += L.objects.filter((o) => o.props.label).length;
        expect(P.objects.filter((o) => isDmOnly(o.typeId)), name).toEqual([]);
        expect(P.edges.filter((e) => e.type === "secret"), name).toEqual([]);
        expect(P.objects.filter((o) => o.props.label), name).toEqual([]);
        expect(P.cells.flat().filter((c) => c && c.note), name).toEqual([]);
      }
    }
    // The check is not vacuous: the maps really contain things to hide.
    expect(secrets).toBeGreaterThan(0); expect(hiddenObjects).toBeGreaterThan(0); expect(labels).toBeGreaterThan(0);
  });

  it("keeps every non-dmOnly object, including visible hazards", () => {
    let visibleHazards = 0;
    for (const { name, map } of maps()) {
      for (const L of map.levels) {
        const P = playerView(L), expected = L.objects.filter((o) => !isDmOnly(o.typeId));
        expect(P.objects.length, name).toBe(L.objects.length - L.objects.filter((o) => isDmOnly(o.typeId)).length);
        expect(P.objects.map((o) => o.id), name).toEqual(expected.map((o) => o.id));
        visibleHazards += P.objects.filter((o) => ["lava", "chasm", "deep_water", "fire", "web", "brambles", "acid_pool", "geyser", "thin_ice"].includes(o.typeId)).length;
      }
    }
    expect(visibleHazards).toBeGreaterThan(0);
  });

  it("keeps lava and chasm visible", () => {
    const L = makeLevel({ width: 4, height: 4 });
    L.objects.push(makeObject("lava", 0, 0), makeObject("chasm", 2, 0), makeObject("pit", 1, 2));
    expect(playerView(L).objects.map((o) => o.typeId).sort()).toEqual(["chasm", "lava"]);
  });

  it("turns each secret door into a plain wall on the same edge and keeps other edges", () => {
    const L = makeLevel({ width: 5, height: 5 });
    L.cells[0][1] = makeCell("stone"); L.cells[1][1] = makeCell("stone"); // floor on both sides of the secret door
    setEdge(L, 1, 1, "n", { type: "secret" });
    setEdge(L, 2, 2, "w", { type: "door", state: "locked", variant: "iron" });
    setEdge(L, 3, 3, "n", { type: "window" });
    setEdge(L, 0, 0, "n", { type: "wall" });
    const P = playerView(L);
    expect(P.edges.length).toBe(L.edges.length);
    expect(getEdge(P, 1, 1, "n")).toEqual({ x: 1, y: 1, side: "n", type: "wall", state: null, variant: null });
    // Locked doors stay visible as locked doors.
    expect(getEdge(P, 2, 2, "w")).toEqual({ x: 2, y: 2, side: "w", type: "door", state: "locked", variant: "iron" });
    expect(getEdge(P, 3, 3, "n")?.type).toBe("window");
    expect(getEdge(P, 0, 0, "n")?.type).toBe("wall");
  });

  describe("a secret door on the edge of a floor", () => {
    /** A level of 9 by 9 with a floor of 5 by 5 in the middle (squares 2 to 6), as the Brush paints it: no wall is drawn. */
    const floor = () => { const L = makeLevel({ width: 9, height: 9 }); for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) L.cells[y][x] = makeCell("stone"); return L; };
    const walls = (L: Level) => { for (let i = 2; i < 7; i++) { setEdge(L, i, 2, "n", { type: "wall" }); setEdge(L, i, 7, "n", { type: "wall" }); setEdge(L, 2, i, "w", { type: "wall" }); setEdge(L, 7, i, "w", { type: "wall" }); } return L; };
    const OUTER = [[4, 2, "n"], [2, 2, "n"], [6, 7, "n"], [2, 4, "w"], [7, 6, "w"]] as [number, number, "n" | "w"][];

    it("is left out when no wall is drawn there, so the picture is that of a floor that never had it", () => {
      for (const [x, y, side] of OUTER) {
        const L = floor(); setEdge(L, x, y, side, { type: "secret" });
        expect(playerView(L), [x, y, side].join()).toEqual(playerView({ ...L, edges: [] }));
        expect(getEdge(L, x, y, side)?.type).toBe("secret");
      }
    });
    it("is a wall when the edge beside it is drawn, also round a corner and past a door or another secret door", () => {
      for (const [x, y, side] of OUTER) {
        const L = walls(floor()); setEdge(L, x, y, side, { type: "secret" });
        expect(getEdge(playerView(L), x, y, side)?.type, [x, y, side].join()).toBe("wall"); expect(playerView(L).edges).toHaveLength(20);
      }
      const L = walls(floor()); setEdge(L, 4, 2, "n", { type: "secret" }); setEdge(L, 3, 2, "n", { type: "door" }); setEdge(L, 5, 2, "n", { type: "secret" });
      expect(playerView(L).edges.map((e) => e.type).sort().join()).toBe("door," + Array(19).fill("wall").join());
      const one = makeLevel({ width: 3, height: 3 }); one.cells[1][1] = makeCell("stone"); // one square with walls round it: only walls round a corner touch the door
      for (const [x, y, side] of [[1, 2, "n"], [1, 1, "w"], [2, 1, "w"]] as const) setEdge(one, x, y, side, { type: "wall" });
      setEdge(one, 1, 1, "n", { type: "secret" });
      expect(getEdge(playerView(one), 1, 1, "n")?.type).toBe("wall");
    });
    it("is left out beside a plain door, another secret door, or a wall inside the room, which are no wall of the outline", () => {
      const L = floor(); setEdge(L, 4, 2, "n", { type: "secret" }); setEdge(L, 5, 2, "n", { type: "secret" }); setEdge(L, 3, 2, "n", { type: "door" });
      expect(playerView(L).edges.map((e) => e.type)).toEqual(["door"]);
      const T = floor(); setEdge(T, 4, 2, "w", { type: "wall" }); setEdge(T, 4, 2, "n", { type: "secret" });
      expect(playerView(T).edges.map((e) => [e.x, e.y, e.side, e.type].join())).toEqual(["4,2,w,wall"]);
    });
    it("counts the end of the map as empty space", () => {
      const L = makeLevel({ width: 3, height: 3 }); for (const row of L.cells) row.fill(makeCell("stone"));
      setEdge(L, 1, 0, "n", { type: "secret" }); setEdge(L, 3, 1, "w", { type: "secret" });
      expect(playerView(L).edges).toEqual([]);
    });
    it("counts a door that stands alone in the copy, also when a secret door beside it is left out", () => {
      // The last review's map (2026-12-24): a corridor, a hidden alcove at its left and another alcove at its right, floor painted with the Brush. Rock between the alcoves.
      const L = makeMap({ width: 8, height: 5 }).levels[0], paint = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.cells[y][x] = makeCell("stone"); };
      paint(1, 3, 6, 3); paint(2, 1, 2, 2); paint(4, 1, 5, 2);
      setEdge(L, 2, 3, "n", { type: "secret" }); setEdge(L, 4, 3, "n", { type: "wall" }); setEdge(L, 5, 3, "n", { type: "wall" });
      expect(loneSecrets(L)).toBe(1);
      setEdge(L, 3, 3, "n", { type: "secret" }); // under the rock: left out of the copy, so it joins nothing to the wall behind it
      expect(getEdge(playerView(L), 3, 3, "n")).toBeNull(); expect(loneSecrets(L)).toBe(1);
      setEdge(L, 3, 3, "n", { type: "wall" }); expect(loneSecrets(L)).toBe(0);
    });
    it("counts every door between two squares of floor that the copy shows with nothing at either end", () => {
      let s = 7, alone = 0; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, types = ["wall", "secret", "secret", "door", "window"] as const;
      for (let n = 0; n < 4000; n++) {
        const w = 3 + Math.floor(r() * 4), h = 3 + Math.floor(r() * 4), L = makeMap({ width: w, height: h }).levels[0];
        for (const row of L.cells) for (let x = 0; x < w; x++) if (r() < 0.7) row[x] = makeCell("stone");
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const side of ["n", "w"] as const) if (r() < 0.25) setEdge(L, x, y, side, { type: types[Math.floor(r() * 5)] });
        const P = playerView(L), touches = (px: number, py: number, x: number, y: number, side: "n" | "w") => ([[px - 1, py, "n"], [px, py, "n"], [px, py - 1, "w"], [px, py, "w"]] as const).some(([a, b, c]) => !(a === x && b === y && c === side) && !!getEdge(P, a, b, c));
        const seen = L.edges.filter((e) => e.type === "secret" && L.cells[e.y]?.[e.x] && (e.side === "n" ? L.cells[e.y - 1]?.[e.x] : L.cells[e.y][e.x - 1]) && !touches(e.x, e.y, e.x, e.y, e.side) && !touches(e.x + (e.side === "n" ? 1 : 0), e.y + (e.side === "n" ? 0 : 1), e.x, e.y, e.side)).length;
        alone += seen; expect(loneSecrets(L), "level " + n).toBeGreaterThanOrEqual(seen);
      }
      expect(alone).toBeGreaterThan(500);
    });
    it("follows a row of secret doors longer than any map without running out of stack", () => {
      /** A row of squares with a door between each two, secret doors all along its top and a window at its near end. Only the first secret door is followed along the row. */
      const first = (farWindow: boolean) => {
        const n = 20000, L = makeLevel({ width: n + 2, height: 3 });
        for (let x = 1; x <= n; x++) { L.cells[1][x] = makeCell("stone"); setEdge(L, x, 1, "n", { type: "secret" }); setEdge(L, x, 1, "w", { type: x > 1 ? "door" : "window" }); }
        setEdge(L, 1, 2, "n", { type: "door" }); if (farWindow) setEdge(L, n + 1, 1, "w", { type: "window" });
        return getEdge(playerView(L), 1, 1, "n")?.type || "none";
      };
      expect(first(false)).toBe("none"); expect(first(true)).toBe("wall");
    });
    describe("beside walls that belong to other floor", () => {
      type E = [number, number, "n" | "w"];
      const paint = (L: Level, x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.cells[y][x] = makeCell("stone"); };
      /** A room as the Room tool draws it: its floor, and a wall on every edge of it that is still free. */
      const drawn = (L: Level, x0: number, y0: number, x1: number, y1: number) => {
        paint(L, x0, y0, x1, y1); const wall = (x: number, y: number, side: "n" | "w") => { if (!getEdge(L, x, y, side)) setEdge(L, x, y, side, { type: "wall" }); };
        for (let x = x0; x <= x1; x++) { wall(x, y0, "n"); wall(x, y1 + 1, "n"); } for (let y = y0; y <= y1; y++) { wall(x0, y, "w"); wall(x1 + 1, y, "w"); }
      };
      const level = () => makeLevel({ width: 16, height: 12 });
      /** What the Player copy has where the secret door is. When it is left out, the copy must be that of the same level without the door. */
      const shows = (build: (L: Level) => void, ...doors: E[]) => {
        const L = level(); build(L); const bare = level(); build(bare); for (const [x, y, side] of doors) { setEdge(bare, x, y, side, null); setEdge(L, x, y, side, { type: "secret" }); }
        const P = playerView(L), got = doors.map(([x, y, side]) => getEdge(P, x, y, side)?.type || "none");
        if (got.every((t) => t === "none")) expect(P.edges).toEqual(playerView(bare).edges);
        return got.join();
      };
      /** A drawn room (1,2 to 5,6) with a brushed corridor from its right side (6,4 to `to`,4). open: the way between them is open; without it the room's wall is still there. */
      const corridor = (to: number, open: boolean) => (L: Level) => { drawn(L, 1, 2, 5, 6); paint(L, 6, 4, to, 4); if (open) setEdge(L, 6, 4, "w", null); };

      it("is left out on a brushed corridor, on its first square beside a drawn room as on the others", () => {
        for (const open of [true, false]) for (const at of [[6, 4, "n"], [6, 5, "n"], [7, 4, "n"], [12, 5, "n"], [13, 4, "w"]] as E[]) expect(shows(corridor(12, open), at), at.join() + open).toBe("none");
        for (const open of [true, false]) for (const at of [[6, 4, "n"], [6, 5, "n"], [7, 4, "w"]] as E[]) expect(shows(corridor(6, open), at), "one square " + at.join() + open).toBe("none");
        expect(shows(corridor(12, true), [6, 4, "n"], [7, 4, "n"])).toBe("none,none");
      });
      it("is left out on a corridor of one square between two drawn rooms, and is a wall once that corridor is drawn", () => {
        for (const open of [true, false]) {
          const link = (L: Level) => { corridor(6, open)(L); drawn(L, 7, 2, 11, 6); if (open) setEdge(L, 7, 4, "w", null); };
          expect(shows(link, [6, 4, "n"])).toBe("none"); expect(shows(link, [6, 5, "n"])).toBe("none");
          expect(shows((L) => { link(L); setEdge(L, 6, 5, "n", { type: "wall" }); }, [6, 4, "n"])).toBe("wall");
        }
      });
      it("is left out on a brushed floor that touches a drawn room at a corner only, and is a wall on that room", () => {
        const touch = (L: Level) => { drawn(L, 1, 1, 4, 4); paint(L, 5, 5, 9, 9); };
        for (const at of [[5, 5, "n"], [5, 5, "w"]] as E[]) expect(shows(touch, at), at.join()).toBe("none");
        for (const at of [[4, 5, "n"], [5, 4, "w"]] as E[]) expect(shows(touch, at), at.join()).toBe("wall");
      });
      it("is a wall where one wall of a partly drawn outline touches it", () => {
        // A corridor square under a window across the floor. The way along its outline ends with no answer: above where the corridor meets the wider floor, below at a door.
        const stub = (L: Level) => {
          paint(L, 3, 2, 4, 2); paint(L, 4, 3, 4, 4); setEdge(L, 4, 2, "w", { type: "window" }); setEdge(L, 4, 4, "n", { type: "door" });
          setEdge(L, 4, 4, "w", { type: "wall" }); setEdge(L, 5, 3, "w", { type: "wall" });
        };
        expect(shows(stub, [4, 3, "w"])).toBe("wall");
      });
      it("is left out beside one drawn wall on a brushed floor", () => {
        expect(shows((L) => { paint(L, 2, 2, 8, 8); setEdge(L, 4, 2, "n", { type: "wall" }); }, [5, 2, "n"])).toBe("none");
      });
      it("is a wall in the wall of a drawn room, also beside a brushed corridor or a brushed floor, where a gap would show it", () => {
        for (const open of [true, false]) for (const at of [[6, 3, "w"], [6, 5, "w"], [6, 2, "w"], [5, 2, "n"]] as E[]) expect(shows(corridor(12, open), at), at.join() + open).toBe("wall");
        const beside = (L: Level) => { drawn(L, 1, 2, 5, 6); paint(L, 6, 2, 10, 6); };
        expect(shows(beside, [5, 2, "n"])).toBe("wall"); expect(shows(beside, [6, 2, "n"])).toBe("none");
        expect(shows((L) => { beside(L); drawn(L, 5, 2, 5, 6); }, [5, 2, "n"])).toBe("wall"); // a drawn strip one square wide, with brushed floor beside it
      });
      it("is a wall at an inner corner of a drawn room", () => {
        const ell = (L: Level) => { paint(L, 1, 1, 4, 4); paint(L, 1, 5, 8, 8); for (let y = 0; y <= 12; y++) for (let x = 0; x <= 16; x++) for (const side of ["n", "w"] as const) { const a = !!L.cells[y]?.[x], b = side === "n" ? !!L.cells[y - 1]?.[x] : !!L.cells[y]?.[x - 1]; if (a !== b) setEdge(L, x, y, side, { type: "wall" }); } };
        for (const at of [[5, 4, "w"], [5, 5, "n"], [8, 5, "n"], [1, 1, "n"]] as E[]) expect(shows(ell, at), at.join()).toBe("wall");
      });
      it("with no floor on either side is left out, unless it stands in a line of drawn walls", () => {
        expect(shows(() => {}, [5, 5, "n"])).toBe("none"); // what is left after the Brush took the floor away
        expect(shows((L) => { setEdge(L, 4, 5, "n", { type: "wall" }); }, [5, 5, "n"])).toBe("none");
        const line = (L: Level) => { for (let x = 2; x < 9; x++) setEdge(L, x, 5, "n", { type: "wall" }); };
        expect(shows(line, [5, 5, "n"])).toBe("wall"); expect(shows(line, [5, 5, "n"], [6, 5, "n"])).toBe("wall,wall");
      });
      /** Every edge with floor on one side, drawn as the Room tool draws it. */
      const outlined = (L: Level) => { for (let y = 0; y <= L.height; y++) for (let x = 0; x <= L.width; x++) for (const side of ["n", "w"] as const) if (!!L.cells[y]?.[x] !== !!(side === "n" ? L.cells[y - 1]?.[x] : L.cells[y]?.[x - 1])) setEdge(L, x, y, side, { type: "wall" }); };
      /** Five squares in a row with walls between them and a door each to a corridor below them: no way along the outline gets past those walls. */
      const cells = (L: Level) => { paint(L, 3, 5, 7, 6); for (let x = 4; x <= 7; x++) setEdge(L, x, 5, "w", { type: "wall" }); for (let x = 3; x <= 7; x++) setEdge(L, x, 6, "n", { type: "door" }); };
      it("is left out when only an edge across the floor is drawn, and no wall of the outline", () => {
        expect(shows(cells, [5, 5, "n"])).toBe("none");
        expect(shows((L) => { paint(L, 1, 1, 9, 9); L.cells[5][5] = null; setEdge(L, 5, 9, "n", { type: "door" }); }, [5, 6, "n"])).toBe("none"); // a hole in a brushed floor, a door further on
      });
      it("is a wall on the same squares once the outline is drawn", () => {
        expect(shows((L) => { cells(L); outlined(L); }, [5, 5, "n"])).toBe("wall");
      });
      describe("where a door, a window or another secret door stands round the corner at each end", () => {
        type Kind = "wall" | "door" | "window" | "secret";
        /** A building with two wings and an alley of one square between them. The secret door is at the end of the alley, a and b are the sides of the wings beside it. */
        const wings = (a: Kind, b: Kind, walls = true) => (L: Level) => { paint(L, 1, 1, 9, 8); for (let y = 1; y <= 4; y++) L.cells[y][5] = null; if (walls) outlined(L); setEdge(L, 5, 4, "w", { type: a }); setEdge(L, 6, 4, "w", { type: b }); };
        /** A floor with a hole of one square: a shaft, or a closet that was never painted. */
        const shaft = (a: Kind, b: Kind, walls = true) => (L: Level) => { paint(L, 1, 1, 9, 9); L.cells[4][5] = null; if (walls) outlined(L); setEdge(L, 5, 4, "w", { type: a }); setEdge(L, 6, 4, "w", { type: b }); };
        const pairs: [Kind, Kind][] = [["wall", "wall"], ["window", "wall"], ["window", "window"], ["door", "door"], ["door", "window"], ["secret", "window"], ["secret", "secret"]];
        it("is a wall when the outline is drawn, or it would be the one gap in it", () => {
          for (const [a, b] of pairs) { expect(shows(wings(a, b), [5, 5, "n"]), "wings " + a + " " + b).toBe("wall"); expect(shows(shaft(a, b), [5, 5, "n"]), "shaft " + a + " " + b).toBe("wall"); }
          expect(shows((L) => { paint(L, 3, 3, 6, 5); outlined(L); for (const e of [...L.edges]) setEdge(L, e.x, e.y, e.side, { type: "window" }); }, [4, 3, "n"])).toBe("wall"); // windows all round
          expect(shows((L) => { cells(L); for (let x = 3; x <= 7; x++) setEdge(L, x, 5, "n", { type: "window" }); }, [5, 5, "n"])).toBe("wall"); // a row of windows, and nothing else of the outline
        });
        it("is a wall in a ring of secret doors only, which stays whole", () => {
          expect(shows(shaft("secret", "secret"), [5, 5, "n"], [5, 4, "n"], [5, 4, "w"], [6, 4, "w"])).toBe("wall,wall,wall,wall");
        });
        it("is left out when only another secret door is there, and nothing is drawn past it", () => {
          for (const [a, b] of pairs.slice(5)) { expect(shows(wings(a, b, false), [5, 5, "n"]), "wings " + a + " " + b).toBe("none"); expect(shows((L) => { shaft(a, b, false)(L); setEdge(L, 5, 9, "n", { type: "door" }); }, [5, 5, "n"]), "shaft " + a + " " + b).toBe("none"); }
          expect(shows(cells, [4, 5, "n"], [5, 5, "n"], [6, 5, "n"])).toBe("none,none,none");
        });
      });
      it("is a wall in a drawn line across a brushed floor, where it passes a hole and leaving it out would show a gap", () => {
        const hall = (L: Level) => { paint(L, 1, 1, 7, 7); L.cells[3][4] = null; for (let x = 1; x <= 7; x++) setEdge(L, x, 8, "n", { type: "door" }); };
        const line = (to: number) => (L: Level) => { hall(L); for (let x = 1; x <= to; x++) setEdge(L, x, 4, "n", { type: "wall" }); };
        expect(shows(line(7), [4, 4, "n"])).toBe("wall");
        expect(shows((L) => { line(3)(L); setEdge(L, 5, 4, "w", { type: "wall" }); }, [4, 4, "n"])).toBe("wall"); // the line ends on a wall that crosses it
      });
    });
    describe("on random floors", () => {
      type E = [number, number, "n" | "w"];
      /** Rooms of floor on 7 by 7 squares, walls and doors across the floor, and one secret door on the outline. drawn: every other edge of the outline is a wall, or a door or a window for about three in ten, else none is drawn. */
      function* levels(count: number, drawn: boolean) {
        let seed = 7; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647, upTo = (n: number) => Math.floor(r() * n);
        for (let k = 0; k < count; k++) {
          const L = makeLevel({ width: 7, height: 7 }), outline: E[] = [];
          for (let i = upTo(4); i >= 0; i--) { const x = 1 + upTo(5), y = 1 + upTo(5), w = 1 + upTo(3), h = 1 + upTo(2); for (let a = y; a < Math.min(6, y + h); a++) for (let b = x; b < Math.min(6, x + w); b++) L.cells[a][b] = makeCell("stone"); }
          for (let y = 0; y <= 7; y++) for (let x = 0; x <= 7; x++) for (const side of ["n", "w"] as const) {
            const a = !!L.cells[y]?.[x], b = !!(side === "n" ? L.cells[y - 1]?.[x] : L.cells[y]?.[x - 1]);
            if (a !== b) { outline.push([x, y, side]); if (drawn) setEdge(L, x, y, side, { type: (["door", "window"] as const)[upTo(6.7)] || "wall" }); } else if (a && r() < 0.35) setEdge(L, x, y, side, { type: r() < 0.7 ? "wall" : "door" });
          }
          const at = outline[upTo(outline.length)]; setEdge(L, ...at, { type: "secret" });
          yield { L, at };
        }
      }
      /** Whether the next wall or gap along the door's own line, past doors, is a wall. */
      const runsOn = (L: Level, [x, y, side]: E, step: 1 | -1) => {
        for (let i = step; ; i += step) { const t = getEdge(L, side === "n" ? x + i : x, side === "n" ? y : y + i, side)?.type; if (t !== "door") return t === "wall"; }
      };
      it("never is a wall where no wall of the outline is drawn and no drawn wall runs on from it", () => {
        const bad: string[] = [];
        for (const { L, at } of levels(4000, false)) if (getEdge(playerView(L), ...at) && !runsOn(L, at, 1) && !runsOn(L, at, -1)) bad.push(JSON.stringify([at, L.edges]));
        expect(bad.length, bad[0]).toBe(0);
      });
      it("is always a wall where the outline is drawn", () => {
        const bad: string[] = [];
        for (const { L, at } of levels(2000, true)) if (getEdge(playerView(L), ...at)?.type !== "wall") bad.push(JSON.stringify([at, L.edges]));
        expect(bad.length, bad[0]).toBe(0);
      });
    });
    it("stays a wall between two floors, where taking it out would open the way", () => {
      const L = floor(); setEdge(L, 4, 4, "n", { type: "secret" });
      expect(getEdge(playerView(L), 4, 4, "n")?.type).toBe("wall");
    });
  });

  it("removes labels and notes but keeps other object properties and every other level field", () => {
    const L = makeLevel({ width: 3, height: 3, name: "Cellar", elevation: -10 });
    L.cells[1][1] = makeCell("stone", "Trapdoor under the rug");
    L.cells[0][0] = makeCell("stone");
    const chest = makeObject("chest", 0, 0); chest.props.label = "Hoard"; chest.props.locked = true; chest.props.trapDC = 15;
    L.objects.push(chest);
    const P = playerView(L);
    expect(P.objects[0].props).toMatchObject({ label: "", locked: true, trapDC: 15 });
    expect(P.cells[1][1]).toMatchObject({ terrainId: "stone", note: "" });
    expect(P.cells[2][2]).toBeNull();
    for (const k of ["id", "name", "elevation", "width", "height", "lighting"] as const) expect(P[k]).toEqual(L[k]);
  });

  it("never mutates the level it is given", () => {
    for (const { name, map } of maps()) {
      const before = json(map);
      for (const L of map.levels) playerView(L);
      expect(json(map), name).toBe(before);
    }
    const L = makeLevel({ width: 3, height: 3 });
    L.cells[0][0] = makeCell("stone", "secret"); setEdge(L, 1, 1, "n", { type: "secret" });
    const o = makeObject("chest", 0, 0); o.props.label = "Hoard"; L.objects.push(o, makeObject("pit", 1, 0));
    const before = JSON.stringify(L); playerView(L);
    expect(JSON.stringify(L)).toBe(before);
  });

  it("returns a copy that shares no mutable data with the original", () => {
    const L = makeLevel({ width: 3, height: 3 });
    L.cells[0][0] = makeCell("stone"); L.objects.push(makeObject("chest", 0, 0)); setEdge(L, 0, 0, "n", { type: "wall" });
    const P = playerView(L);
    expect(P).not.toBe(L); expect(P.cells[0][0]).not.toBe(L.cells[0][0]); expect(P.objects[0]).not.toBe(L.objects[0]); expect(P.objects[0].props).not.toBe(L.objects[0].props); expect(P.edges[0]).not.toBe(L.edges[0]);
  });

  it("round trips through serialize", () => {
    for (const { name, map } of maps()) {
      const pm = { ...map, levels: map.levels.map((L) => playerView(L)) } as GridMap;
      expect(roundTripOk(pm), name).toBe(true);
      const a = json(pm);
      expect(json(migrate(JSON.parse(a))), name).toBe(a);
    }
    const m = makeMap({ settingId: "dungeon", width: 4, height: 4 });
    expect(roundTripOk(withLevel(m, 0, playerView(m.levels[0])))).toBe(true);
  });
});

describe("a creature the DM named", () => {
  /** A level of creatures in this order, with fixed ids so that a search of the exported text cannot match an id by chance. */
  const room = (...list: [typeId: string, label: string][]) => {
    const L = makeLevel({ width: 40, height: 2 });
    L.objects = list.map(([typeId, label], i) => { const o = makeObject(typeId, i, 0); o.id = "c" + i; o.props.label = label; return o; });
    return L;
  };
  const labels = (L: Level, named?: "number" | "nothing") => playerView(L, { creatures: true, named }).objects.map((o) => o.props.label);
  const PRIVATE = ["4729", "4730", "Vault", "combination"];

  it("shows its kind and the next free number, as any other creature does, and never a digit of its label", () => {
    const L = room(["goblin", "Vault combination 4729"]);
    expect(labels(L)).toEqual(["Goblin 1"]);
    expect(labels(L, "number")).toEqual(["Goblin 1"]);
    for (const word of PRIVATE) expect(JSON.stringify(playerView(L, { creatures: true })), word).not.toContain(word);
  });

  it("shows no number and no label when the choice is nothing, while an automatic label stays", () => {
    const L = room(["goblin", "Vault combination 4729"], ["goblin", "Goblin 3"], ["ogre", "Grik the chief"]);
    expect(labels(L, "nothing")).toEqual(["", "Goblin 3", ""]);
    for (const word of [...PRIVATE, "Grik"]) expect(JSON.stringify(playerView(L, { creatures: true, named: "nothing" })), word).not.toContain(word);
  });

  it("does not repeat a number an automatic label of its type uses, counts each type on its own, and is the same each time", () => {
    const L = room(["goblin", "Grik"], ["goblin", "Goblin 1"], ["ogre", "Ogre 2"], ["ogre", "Door code 9"], ["goblin", "Nib"]);
    expect(labels(L)).toEqual(["Goblin 2", "Goblin 1", "Ogre 2", "Ogre 1", "Goblin 3"]);
    expect(labels(L)).toEqual(labels(L));
    expect(labels(migrate(JSON.parse(JSON.stringify(serialize({ ...makeMap({ settingId: "dungeon", width: 40, height: 2 }), levels: [L] })))).levels[0])).toEqual(labels(L));
  });

  it("counts only the app's own form as automatic: the creature's name, one space and 1 to 99 with no leading zero", () => {
    for (const label of ["Goblin 1", "Goblin 9", "Goblin 99"]) expect(labels(room(["goblin", label])), label).toEqual([label]);
    expect(labels(room(["hill_giant", "Hill giant 2"]))).toEqual(["Hill giant 2"]);
    // each of these is a name the DM gave: it shows a new number, and with "nothing" it shows nothing
    for (const label of ["Goblin 0", "Goblin 07", "Goblin 100", "Goblin 4729", "goblin 3", "Goblin  3", "Goblin 3 ", " Goblin 3", "Goblin 3 4729", "Goblin -3", "Ogre 3", "Vault 07", "4729", "7", "Goblin", "Grik"]) {
      expect(labels(room(["goblin", label])), label).toEqual(["Goblin 1"]);
      expect(labels(room(["goblin", label]), "nothing"), label).toEqual([""]);
    }
    expect(labels(room(["goblin", ""], ["goblin", "   "]))).toEqual(["", ""]); // no label is not a name
  });

  it("never passes on a digit of a label through the next creature placed", () => {
    const L = room(["goblin", "Vault combination 4729"]);
    const next = makeObject("goblin", 1, 0); next.id = "c1"; next.props.label = creatureLabel(L, "goblin"); L.objects.push(next);
    expect(next.props.label).toBe("Goblin 2");
    expect(labels(L)).toEqual(["Goblin 1", "Goblin 2"]);
    for (const word of PRIVATE) expect(JSON.stringify(playerView(L, { creatures: true })), word).not.toContain(word);
  });

  it("shows the only creature of its type as number 1, named or not", () => {
    const others: [string, string][] = [["goblin", "Goblin 1"], ["goblin", "Goblin 2"], ["goblin", "Goblin 3"], ["wolf", "Wolf 1"]];
    expect(labels(room(...others, ["ogre", "The traitor"]))).toEqual(labels(room(...others, ["ogre", "Ogre 1"])));
  });

  it("keeps the number of every creature when more are placed, so two pictures of one fight do not point at the named one", () => {
    const kinds = ["goblin", "ogre", "wolf"], random = (n: number) => { let s = n; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
    for (let n = 1; n <= 40; n++) {
      const r = random(n), L = room(["goblin", "Boss Grik"]);
      for (let i = 1; i < 25; i++) {
        const before = labels(L), typeId = kinds[Math.floor(r() * 3)], o = makeObject(typeId, i, 1); o.props.label = creatureLabel(L, typeId); L.objects.push(o);
        const after = labels(L);
        expect(after.slice(0, -1), n + " after " + o.props.label).toEqual(before);
        expect(after[after.length - 1]).toBe(o.props.label); // the DM's label for it is what players see
        if (r() < 0.3) o.props.label = "Named " + i; // the DM names it: it is the newest of its type, so its number stays too
        expect(labels(L)).toEqual(after);
      }
    }
  });

  it("is not the only one of its kind with a number: beside it, a creature with no label gets one too, in the level's order", () => {
    const L = room(["goblin", ""], ["goblin", "  "], ["goblin", "Grik"], ["goblin", ""], ["wolf", ""]);
    expect(labels(L)).toEqual(["Goblin 1", "Goblin 2", "Goblin 3", "Goblin 4", ""]); // no wolf is named
    expect(labels(L, "nothing")).toEqual(["", "", "", "", ""]);
    expect(creatureLabel(L, "goblin")).toBe("Goblin 5");
    expect(labels(room(["goblin", ""], ["goblin", "Goblin 1"], ["goblin", "Grik"]))).toEqual(["Goblin 2", "Goblin 1", "Goblin 3"]);
    expect(labels(room(["goblin", ""], ["goblin", "Goblin 1"]))).toEqual(["", "Goblin 1"]);
  });

  it("does not stand out: with a number, every creature's label has the same form", () => {
    const L = room(["goblin", "Goblin 3"], ["goblin", "Grik"], ["ogre", "The real king 12"], ["ogre", "Ogre 2"]);
    for (const label of labels(L)) expect(label).toMatch(/^(Goblin|Ogre) [1-9]\d?$/);
  });

  it("gives the standees and the map one number: publicNumbers is what both read", () => {
    const L = room(["goblin", "Goblin 0"], ["goblin", "Vault 07"], ["goblin", "Goblin 3"]);
    expect(labels(L)).toEqual(["Goblin 1", "Goblin 2", "Goblin 3"]);
    expect([...publicNumbers(L).values()]).toEqual([1, 2, 3]);
    expect([...publicNumbers(L, "nothing").values()]).toEqual([null, null, 3]);
  });

  it("never changes the DM's level", () => {
    const L = room(["goblin", "Vault combination 4729"]), before = JSON.stringify(L);
    playerView(L, { creatures: true }); playerView(L, { creatures: true, named: "nothing" }); publicNumbers(L);
    expect(JSON.stringify(L)).toBe(before);
    expect(L.objects[0].props.label).toBe("Vault combination 4729");
  });
});

describe("an object type this build does not know", () => {
  it("never reaches a player copy, with creatures off or on, and stays on the DM's map", () => {
    const L = makeLevel({ width: 6, height: 2 });
    L.objects = ["chest", "lurker_from_a_newer_save", "goblin"].map((typeId, i) => { const o = makeObject("chest", i, 0); o.typeId = typeId; o.props.label = "Secret " + i; return o; });
    const m = migrate(JSON.parse(JSON.stringify(serialize({ ...makeMap({ settingId: "dungeon", width: 6, height: 2 }), levels: [L] }))));
    expect(m.levels[0].objects).toHaveLength(3);
    expect(playerView(m.levels[0]).objects.map((o) => o.typeId)).toEqual(["chest"]);
    expect(playerView(m.levels[0], { creatures: false }).objects.map((o) => o.typeId)).toEqual(["chest"]);
    expect(playerView(m.levels[0], { creatures: true }).objects.map((o) => o.typeId)).toEqual(["chest", "goblin"]);
    expect(m.levels[0].objects).toHaveLength(3);
    // a type that only happens to share the name of something every object has is not in the catalog either
    const odd = makeLevel({ width: 3, height: 1 }); odd.objects = ["constructor", "toString"].map((typeId) => ({ ...makeObject("chest", 0, 0), typeId }));
    expect(playerView(odd, { creatures: true }).objects).toEqual([]);
  });
});

// Version 0.7.1 and earlier kept the NPC, Objective and Treasure markers in a Player copy, and left that copy in the browser for Bird's-eye.
describe("a Player copy that an older editor stored for Bird's-eye", () => {
  const stored = (m: GridMap, levels: Level[]) => JSON.parse(json({ ...m, levels }));

  it("loses the markers that the older editor kept", () => {
    const m = makeMap({ settingId: "dungeon", width: 8, height: 2 }), L = m.levels[0];
    CATALOG.filter((e) => e.category === "marker").forEach((e, x) => L.objects.push(makeObject(e.typeId, x, 0)));
    L.objects.push(makeObject("chest", 0, 1), makeObject("treasure_pile", 2, 1));
    // What 0.7.1 stored: today's copy, and with it the three markers that it did not hide yet.
    const old = playerView(L);
    old.objects = L.objects.filter((o) => !["boss", "note_pin", "monster_spawn"].includes(o.typeId));
    const copy = stored(m, [old]);
    dropOldMarkers(copy);
    expect(copy).toEqual(stored(m, [playerView(L)]));
  });

  it("leaves a copy that today's editor wrote as it was", () => {
    for (const { name, map } of maps()) {
      const copy = stored(map, map.levels.map((L) => playerView(L)));
      const before = JSON.stringify(copy);
      dropOldMarkers(copy);
      expect(JSON.stringify(copy), name).toBe(before);
    }
  });
});

// Open edges (issue #63): the copy carries the level's switch. The switch changes one thing that the copy takes or leaves: a secret door with the outline drawn at both its ends stays, as a wall.
describe("a Player copy of a level with open edges", () => {
  const opened = (L: Level): Level => ({ ...L, lighting: { ...L.lighting, openEdges: true } });
  const parts = (L: Level) => JSON.stringify([L.cells, L.edges, L.objects]);
  /** A brushed floor with one secret door on its outline that stands alone, and another that stands in a piece of drawn wall. */
  const doors = () => {
    const m = makeMap({ settingId: "sky_island", width: 8, height: 6 }), L = m.levels[0];
    for (let y = 1; y <= 4; y++) for (let x = 1; x <= 5; x++) L.cells[y][x] = makeCell("stone");
    setEdge(L, 2, 1, "n", { type: "secret" });
    setEdge(L, 6, 1, "w", { type: "wall" }); setEdge(L, 6, 2, "w", { type: "secret" }); setEdge(L, 6, 3, "w", { type: "wall" });
    return { m, L };
  };

  /** A room of 6 by 3 with walls drawn on its west side and along half of its north, then one edge, a secret door and one more edge at the north-east corner. Nothing is drawn south and east. */
  const pieces = (before: EdgeType | null, after: EdgeType | null) => {
    const L = makeLevel({ width: 8, height: 5 }); for (let y = 1; y < 4; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = makeCell("stone");
    for (let x = 1; x < 4; x++) setEdge(L, x, 1, "n", { type: "wall" }); for (let y = 1; y < 4; y++) setEdge(L, 1, y, "w", { type: "wall" });
    if (before) setEdge(L, 4, 1, "n", { type: before }); if (after) setEdge(L, 6, 1, "n", { type: after });
    setEdge(L, 5, 1, "n", { type: "secret" });
    return L;
  };

  it("draws a wall for a secret door with the outline drawn at both its ends, so that no gap of one square shows where it is", () => {
    for (const before of ["wall", "window", "door"] as const) for (const after of ["wall", "window", "door"] as const) {
      expect(getEdge(playerView(opened(pieces(before, after))), 5, 1, "n")?.type, before + " " + after).toBe("wall");
    }
    // With nothing drawn at one end the drop goes on through the door, as it does beside it.
    expect(getEdge(playerView(opened(pieces("wall", null))), 5, 1, "n")).toBeNull();
    expect(getEdge(playerView(opened(pieces(null, "window"))), 5, 1, "n")).toBeNull();
  });

  it("never leaves a secret door out between two drawn edges of the outline, over random outlines", () => {
    let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const shapes = [["..........", ".######...", ".######...", ".######...", ".###......", ".###......", ".........."], ["######", "######", "######"], [".......", ".#####.", ".##.##.", ".#####.", "......."], ["..........", ".###......", ".######...", ".###..#...", "......#...", ".........."]];
    const kinds = [{ type: "wall" }, { type: "wall" }, { type: "door" }, { type: "window" }, { type: "window", variant: "fence" }, { type: "door", variant: "gate" }, { type: "secret" }] as const;
    let kept = 0, left = 0;
    for (let n = 0; n < 3000; n++) {
      const rows = shapes[n % shapes.length], L = makeLevel({ width: rows[0].length, height: rows.length });
      rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "#") L.cells[y][x] = makeCell("stone"); }));
      const floor = (x: number, y: number) => !!L.cells[y]?.[x], outline: [number, number, "n" | "w"][] = [];
      for (let y = 0; y <= L.height; y++) for (let x = 0; x <= L.width; x++) for (const s of ["n", "w"] as const) if (floor(x, y) !== (s === "n" ? floor(x, y - 1) : floor(x - 1, y))) outline.push([x, y, s]);
      let on = rnd() < 0.5;
      for (const [x, y, s] of outline) { if (rnd() < 0.25) on = !on; if (on) setEdge(L, x, y, s, kinds[Math.floor(rnd() * kinds.length)]); }
      const [x, y, s] = outline[Math.floor(rnd() * outline.length)]; setEdge(L, x, y, s, { type: "secret" });
      const P = playerView(opened(L));
      if (getEdge(P, x, y, s)) { kept++; continue; }
      left++;
      /** Whether the copy draws an edge of the outline at this corner of the squares, other than the door's own place. */
      const drawnAt = (vx: number, vy: number) => ([[vx - 1, vy, "n"], [vx, vy, "n"], [vx, vy - 1, "w"], [vx, vy, "w"]] as [number, number, "n" | "w"][])
        .some(([a, b, c]) => !(a === x && b === y && c === s) && !!getEdge(P, a, b, c) && outline.some(([p, q, r]) => p === a && q === b && r === c));
      expect(drawnAt(x, y) && drawnAt(x + (s === "n" ? 1 : 0), y + (s === "n" ? 0 : 1)), JSON.stringify([n, x, y, s, L.edges])).toBe(false);
    }
    expect(kept).toBeGreaterThan(300); expect(left).toBeGreaterThan(300);
  });

  it("has the same cells, edges and objects as with walls, in every sample and generated map, and keeps the switch", () => {
    for (const { name, map } of [...maps(), { name: "secret doors on the outline", map: doors().m }]) for (const L of map.levels) {
      const P = playerView(opened(L), { creatures: true });
      expect(parts(P), name).toBe(parts(playerView(L, { creatures: true })));
      expect(P.lighting.openEdges, name).toBe(true);
    }
  });

  it("leaves no edge where a secret door stands alone on the outline, so the drop is open there as beside it, and draws a wall where drawn wall runs on", () => {
    const { m, L } = doors(), P = playerView(opened(L));
    expect(getEdge(P, 2, 1, "n")).toBeNull(); expect(getEdge(P, 3, 1, "n")).toBeNull();
    expect(getEdge(P, 6, 2, "w")?.type).toBe("wall");
    const saved = migrate(JSON.parse(json(withLevel(m, 0, P)))).levels[0]; // what a link or Bird's-eye reads
    expect(saved.lighting.openEdges).toBe(true); expect(saved.edges.filter((e) => e.type === "secret")).toEqual([]);
  });
});
