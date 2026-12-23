import { describe, expect, it } from "vitest";
import { CATALOG, Generators, SETTINGS, creatureLabel, createHistory, isAutoLabel, makeCell, makeLevel, makeMap, makeObject, migrate, objectLayer, playerView, roundTripOk, serialize, type GridMap, type Level, type MapObject } from "../src/core";

const creatures = CATALOG.filter((e) => e.creature);
const json = (m: GridMap) => JSON.stringify(serialize(m));
const room = () => { const L = makeLevel({ width: 12, height: 12 }); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) L.cells[y][x] = makeCell("stone"); return L; };
const goblin = (L: Level, x: number, label: string) => { const o = makeObject("goblin", x, 0); o.props.label = label; L.objects.push(o); return o; };

describe("creature catalog rows", () => {
  it("adds the 27 humanoids of pull request 1, the 28 beasts, snakes and blobs of pull request 2 and the 23 flyers and dragons of pull request 3 at the end, in a Creatures category, on layer 2", () => {
    expect(creatures.length).toBe(78);
    expect(CATALOG.slice(-78).every((e) => e.creature)).toBe(true);
    const n = (s: string) => creatures.filter((e) => e.creature!.shape === s).length;
    expect([n("humanoid"), n("beast"), n("snake"), n("blob"), n("flyer"), n("dragon")]).toEqual([27, 17, 5, 6, 10, 13]);
    for (const e of creatures) { expect(e.category).toBe("creature"); expect(["humanoid", "beast", "snake", "blob", "flyer", "dragon"]).toContain(e.creature!.shape); expect(objectLayer(makeObject(e.typeId, 0, 0))).toBe(2); }
  });
  it("sets the footprint by size, and never blocks movement or sight", () => {
    const side = { T: 1, S: 1, M: 1, L: 2, H: 3, G: 4 } as const;
    for (const e of creatures) { expect(e.footprint, e.typeId).toEqual([side[e.creature!.size], side[e.creature!.size]]); expect(e.blocksMovement || e.blocksSight, e.typeId).toBe(false); }
  });
  it("gives each billboard a width that follows its height (its shape\x27s width factor, or the row\x27s own wf, times 1.5), and a flyer a lift", () => {
    const shapeW = { humanoid: 0.9, beast: 1.6, snake: 1, blob: 1.3, flyer: 1.6, dragon: 1.8 } as const, rowW: Record<string, number> = { ogre: 1, hill_giant: 1, crocodile: 2, gelatinous_cube: 1 };
    for (const e of creatures) { expect(e.sprite3d.kind).toBe("billboard"); expect(e.sprite3d.w!).toBeCloseTo(e.sprite3d.height * 1.5 * (rowW[e.typeId] || shapeW[e.creature!.shape as keyof typeof shapeW]), 6); expect(e.sprite3d.lift).toBe(e.creature!.shape === "flyer" ? 0.25 : 0); }
  });
  it("keeps every creature out of every setting's palette (D13)", () => {
    for (const s of SETTINGS) for (const id of s.objectPalette) expect(creatures.some((e) => e.typeId === id), s.settingId + " " + id).toBe(false);
  });
  it("uses only new ids, each lower case with underscores", () => { for (const e of creatures) expect(e.typeId).toMatch(/^[a-z]+(_[a-z]+)*$/); expect(new Set(CATALOG.map((e) => e.typeId)).size).toBe(CATALOG.length); });
});

describe("side", () => {
  const withSide = (side?: string) => { const m = makeMap({ settingId: "dungeon", width: 8, height: 8 }); const o = makeObject("ogre", 1, 1); if (side) o.props.side = side as "ally"; m.levels[0].objects.push(o); return m; };
  it("round trips through serialize, JSON and migrate", () => {
    for (const side of ["ally", "neutral", "friend"]) {
      const m = withSide(side), a = json(m);
      expect(roundTripOk(m), side).toBe(true);
      expect(migrate(JSON.parse(a)).levels[0].objects.find((o) => o.typeId === "ogre")!.props.side, side).toBe(side);
      expect(json(migrate(JSON.parse(a))), side).toBe(a);
    }
  });
  it("saves no side key for a foe, so a map of foes saves what it saved before", () => {
    const m = withSide();
    expect(json(m)).not.toContain("side");
    expect(roundTripOk(m)).toBe(true);
    expect(makeObject("goblin", 0, 0).props).not.toHaveProperty("side");
  });
  it("leaves the sample maps and generated maps without creatures or sides", () => {
    for (const s of Generators.SAMPLES) { const m = Generators.sample(s.id); for (const L of m.levels) for (const o of L.objects) { expect(o.props, s.id).not.toHaveProperty("side"); expect(creatures.some((e) => e.typeId === o.typeId), s.id).toBe(false); } }
  });
});

describe("numbering", () => {
  it("starts at 1 and goes to one more than the highest number of that type", () => {
    const L = room();
    expect(creatureLabel(L, "goblin")).toBe("Goblin 1");
    goblin(L, 0, "Goblin 1"); goblin(L, 1, "Goblin 2"); goblin(L, 2, "Goblin 3");
    expect(creatureLabel(L, "goblin")).toBe("Goblin 4");
    expect(creatureLabel(L, "orc")).toBe("Orc 1");
  });
  it("never fills a gap: deleting Goblin 2 while Goblin 3 stands gives Goblin 4", () => {
    const L = room(); goblin(L, 0, "Goblin 1"); goblin(L, 2, "Goblin 3");
    expect(creatureLabel(L, "goblin")).toBe("Goblin 4");
  });
  it("lets a number come back only when the highest one is deleted", () => {
    const L = room(); goblin(L, 0, "Goblin 1"); const top = goblin(L, 1, "Goblin 2");
    L.objects.splice(L.objects.indexOf(top), 1);
    expect(creatureLabel(L, "goblin")).toBe("Goblin 2");
  });
  it("goes past 99 with the full number, and never repeats one there", () => {
    const L = room(); goblin(L, 1, "Goblin 99");
    expect(creatureLabel(L, "goblin")).toBe("Goblin 100");
    goblin(L, 2, "Goblin 100");
    expect(creatureLabel(L, "goblin")).toBe("Goblin 101");
  });
  it("never counts on from a number in a name the DM wrote", () => {
    for (const name of ["Locker 41", "Vault 07", "Goblin 07", "Goblin 0", "Grik the chief 7", "goblin 12", "Goblin  12", "Goblin 3 4729", "4729", "Ogre 5"]) {
      const L = room(); goblin(L, 0, name);
      expect(creatureLabel(L, "goblin"), name).toBe("Goblin 2"); // players see the named goblin as Goblin 1
      goblin(L, 1, "Goblin 2");
      expect(creatureLabel(L, "goblin"), name).toBe("Goblin 3");
    }
  });
  it("skips the number players see for a creature the DM named, of its own type only", () => {
    const L = room(); goblin(L, 0, "Boss Grik"); goblin(L, 1, "Nib");
    expect(creatureLabel(L, "goblin")).toBe("Goblin 3");
    expect(creatureLabel(L, "wolf")).toBe("Wolf 1");
  });
  it("counts objects not yet on the level, as a paste of several does", () => {
    const L = room(); goblin(L, 0, "Goblin 1");
    const more = [Object.assign(makeObject("goblin", 1, 0), { props: { ...makeObject("goblin", 1, 0).props, label: "Goblin 2" } })] as MapObject[];
    expect(creatureLabel(L, "goblin", more)).toBe("Goblin 3");
  });
  it("tells an automatic label from one the DM wrote", () => {
    expect(isAutoLabel("goblin", "Goblin 3")).toBe(true);
    expect(isAutoLabel("goblin", "Goblin 103")).toBe(true);
    expect(isAutoLabel("hill_giant", "Hill giant 2")).toBe(true);
    expect(isAutoLabel("goblin", "Grik the chief 3")).toBe(false);
    expect(isAutoLabel("goblin", "Goblin")).toBe(false);
    expect(isAutoLabel("goblin", "Goblin 3 (hurt)")).toBe(false);
    expect(isAutoLabel("chest", "Chest 1")).toBe(false);
  });
  it("is one undo when the label rides in the placing op", () => {
    const m = makeMap({ settingId: "dungeon", width: 8, height: 8 }), H = createHistory(), L = m.levels[0];
    const n = makeObject("goblin", 1, 1); n.props.label = creatureLabel(L, "goblin");
    H.begin("Place"); H.exec(m, { t: "obj", L: L.id, id: n.id, idx: L.objects.length, a: null, b: JSON.parse(JSON.stringify(n)) }); H.commit();
    expect(L.objects.find((o) => o.id === n.id)!.props.label).toBe("Goblin 1");
    H.undo(m);
    expect(L.objects.some((o) => o.typeId === "goblin")).toBe(false);
  });
});

describe("Player copy and creatures", () => {
  const level = () => {
    const L = room(); goblin(L, 0, "Goblin 3"); goblin(L, 1, "Grik the chief 7"); goblin(L, 2, "Ambush"); goblin(L, 3, "");
    const chest = makeObject("chest", 4, 0); chest.props.label = "Hoard"; L.objects.push(chest); return L;
  };
  it("drops every creature by default", () => {
    expect(playerView(level()).objects.map((o) => o.typeId)).toEqual(["chest"]);
    expect(playerView(level(), {}).objects.map((o) => o.typeId)).toEqual(["chest"]);
    expect(playerView(level(), { creatures: false }).objects.map((o) => o.typeId)).toEqual(["chest"]);
  });
  it("keeps them when asked, with an automatic label whole, a new number for a named creature and for the unlabelled one of its kind, and every other label blank", () => {
    const P = playerView(level(), { creatures: true });
    expect(P.objects.map((o) => o.typeId)).toEqual(["goblin", "goblin", "goblin", "goblin", "chest"]);
    expect(P.objects.map((o) => o.props.label)).toEqual(["Goblin 3", "Goblin 1", "Goblin 2", "Goblin 4", ""]);
  });
  it("still drops dmOnly objects when creatures are kept", () => {
    const L = level(); L.objects.push(makeObject("monster_spawn", 5, 0), makeObject("boss", 6, 0));
    expect(playerView(L, { creatures: true }).objects.some((o) => o.typeId === "monster_spawn" || o.typeId === "boss")).toBe(false);
  });
  it("never mutates the level it is given", () => {
    const L = level(), before = JSON.stringify(L);
    playerView(L); playerView(L, { creatures: true });
    expect(JSON.stringify(L)).toBe(before);
  });
  it("round trips a map of creatures, and its player copy", () => {
    const m = makeMap({ settingId: "dungeon", width: 12, height: 12 }); m.levels[0] = level();
    expect(roundTripOk(m)).toBe(true);
    expect(roundTripOk({ ...m, levels: [playerView(m.levels[0], { creatures: true })] } as GridMap)).toBe(true);
  });
});
