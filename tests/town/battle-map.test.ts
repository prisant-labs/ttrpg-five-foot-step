// Handing the battle map of a building to the battle map editor (src/town/keep/battle-maps.ts): it may add a map to the ones the editor keeps and nothing else.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keptPut } from "../../src/platform/kept-rule";
import { EDITOR_KEEPS, handOver } from "../../src/town/keep/battle-maps";
import { buildingMap, mapName } from "../../src/town/interiors";
import { generateTown } from "../../src/town/generate";
import type { KeptMap, TownBattleMaps } from "../../src/platform/types";
import { openSample } from "./helpers";

/** The editor's store in memory, with the rule that every adapter has. `before` runs between a look and a write, as another window might. */
function store(before: () => void = () => {}) {
  const kept = new Map<string, KeptMap>(); let copies = 0, writes = 0;
  const maps: TownBattleMaps = {
    renew: async (id, at) => { before(); const was = kept.get(id); if (was?.untouched) kept.set(id, { ...was, changedAt: Math.max(was.changedAt, at) }); return !!was?.untouched; },
    get: async (id) => structuredClone(kept.get(id) ?? null),
    put: async (draft, rev) => { before(); const { write, result } = keptPut<KeptMap>(kept.get(draft.id) ?? null, draft, rev, () => "copy_" + ++copies); if (write) { writes++; kept.set(write.id, write); } return result; },
  };
  return { maps, kept, writes: () => writes };
}
const inn = buildingMap({ kind: "inn", id: "inn-1", length: 52, depth: 28, storeys: 2, door: "s" }, "The Copper Kettle"), text = JSON.stringify(inn);

describe("handing a building's battle map over", () => {
  it("adds it as a map that nobody has edited, once, and gives it a new date when it is asked for again", async () => {
    const s = store(), a = await handOver(s.maps, inn, 5), first = { id: a.id, name: "The Copper Kettle", settingId: "town", rev: 1, changedAt: 5, untouched: true, doc: text };
    expect(s.kept.get(a.id)).toEqual(first);
    expect(await handOver(s.maps, inn, 9)).toEqual(a); expect(s.writes()).toBe(1); expect([...s.kept.values()]).toEqual([{ ...first, changedAt: 9 }]);
    expect(await handOver(s.maps, inn, 7)).toEqual(a); expect(s.kept.get(a.id)!.changedAt).toBe(9); // a clock that was set back takes no map down the list
  });
  it("leaves the date of a map that somebody edited, also when it reads as it did before", async () => {
    const s = store(), a = await handOver(s.maps, inn, 5), mine = { ...s.kept.get(a.id)!, rev: 3, changedAt: 6, untouched: false }; s.kept.set(a.id, mine);
    expect(await handOver(s.maps, inn, 9)).toEqual(a); expect([...s.kept.values()]).toEqual([mine]);
  });
  it("gives a fresh map when another window edits or removes the old one in the same moment", async () => {
    for (const edited of [true, false]) {
      let now = false; const s = store(() => { if (!now) return; now = false; const was = s.kept.get(id)!; if (edited) s.kept.set(id, { ...was, doc: "{}", rev: 2, untouched: false }); else s.kept.delete(id); }), { id } = await handOver(s.maps, inn, 5);
      now = true; const got = await handOver(s.maps, inn, 9);
      expect([edited, got.changed, s.kept.get(got.id)]).toMatchObject([edited, edited ? 1 : 0, { doc: text, changedAt: 9, untouched: true }]); if (edited) expect(s.kept.get(id)!.doc).toBe("{}");
    }
  });
  it("knows how many of these the battle map editor keeps", () => { expect(readFileSync("src/editor/earlier-maps.ts", "utf8")).toContain(`const UNTOUCHED_LIMIT = ${EDITOR_KEEPS};`); });
  it("leaves a map that somebody changed as it is, and gives a fresh one beside it, which is not made again", async () => {
    const s = store(), a = await handOver(s.maps, inn, 5), mine = { ...s.kept.get(a.id)!, doc: text.replace("Copper", "Silver"), rev: 2, untouched: false }; s.kept.set(a.id, mine);
    const b = await handOver(s.maps, inn, 9), c = await handOver(s.maps, inn, 12);
    expect(b.id).not.toBe(a.id); expect([b.changed, c]).toEqual([1, b]); expect(s.kept.get(a.id)).toEqual(mine); expect(s.kept.get(b.id)?.doc).toBe(text); expect(s.kept.size).toBe(2);
  });
  it("leaves alone what another window puts there in the same moment", async () => {
    let id = ""; const other = { name: "Other", settingId: "inn", rev: 7, changedAt: 1, untouched: false, doc: "{}" }, probe = store(); id = (await handOver(probe.maps, inn, 1)).id;
    const s = store(() => { s.kept.set(id, { ...other, id }); }), got = await handOver(s.maps, inn, 5);
    expect(got.id).not.toBe(id); expect(s.kept.get(id)).toEqual({ ...other, id }); expect(s.kept.get(got.id)?.doc).toBe(text);
  });
  it("says so when the browser cannot keep it", async () => { await expect(handOver({ get: async () => null, renew: async () => false, put: async () => { throw new Error("full"); } }, inn, 1)).rejects.toThrow("full"); });
});

describe("what the battle map of a building is called", () => {
  const town = openSample(), of = (id: string) => mapName(town, town.buildings.find((b) => b.id === id)!), kinds = /^(Cottage|House|Shop|Inn|Tavern|Hall|Temple|Smithy|Mill|Barn|Granary|Shed|Tower|Ruin) \d+(, .+)?$/;
  it("is the building's own name, or its kind with a number and its street", () => {
    expect(of("heron-and-hook")).toBe("The Heron & Hook"); expect(of("millers-house")).toBe("House 1, Ford Lane");
    const lonely = { ...town.buildings[0], id: "far", kind: "shed" as const, x: 1e5, y: 1e5 }; expect(mapName({ ...town, buildings: [lonely] }, lonely)).toBe("Shed 1");
  });
  it("tells all buildings without a name apart, in the sample town and in made ones", () => {
    for (const t of [town, ...["a", "b", "c", "d"].map((s, i) => generateTown("names-" + s, { size: i % 2 ? "town" : "village" }).town)]) {
      const free = t.buildings.filter((b) => !t.names.some((n) => n.of === b.id)), names = free.map((b) => mapName(t, b));
      expect(free.length).toBeGreaterThan(20); expect(new Set(names).size).toBe(free.length); expect(names.filter((n) => !kinds.test(n))).toEqual([]);
    }
  }, 60000); // it makes four towns
  it("stays the same when a building is added", () => {
    const more = { ...town, buildings: [...town.buildings, { ...town.buildings[0], id: "new-one", kind: "house" as const }] };
    for (const b of town.buildings) expect(mapName(more, b)).toBe(mapName(town, b));
  });
});
