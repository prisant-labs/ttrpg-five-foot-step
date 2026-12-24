// Handing the battle map of a building to the battle map editor (src/town/keep/battle-maps.ts): it may add a map to the ones the editor keeps and nothing else.
import { describe, expect, it } from "vitest";
import { keptPut } from "../../src/platform/kept-rule";
import { handOver } from "../../src/town/keep/battle-maps";
import { buildingMap } from "../../src/town/interiors";
import type { KeptMap, KeptMaps } from "../../src/platform/types";

/** The editor's store in memory, with the rule that every adapter has. `before` runs between a look and a write, as another window might. */
function store(before: () => void = () => {}) {
  const kept = new Map<string, KeptMap>(); let copies = 0, writes = 0;
  const maps: Pick<KeptMaps, "get" | "put"> = {
    get: async (id) => structuredClone(kept.get(id) ?? null),
    put: async (draft, rev) => { before(); const { write, result } = keptPut<KeptMap>(kept.get(draft.id) ?? null, draft, rev, () => "copy_" + ++copies); if (write) { writes++; kept.set(write.id, write); } return result; },
  };
  return { maps, kept, writes: () => writes };
}
const inn = buildingMap({ kind: "inn", id: "inn-1", length: 52, depth: 28, storeys: 2, door: "s" }, "The Copper Kettle"), text = JSON.stringify(inn);

describe("handing a building's battle map over", () => {
  it("adds it as a map that nobody has edited, once", async () => {
    const s = store(), a = await handOver(s.maps, inn, 5), b = await handOver(s.maps, inn, 9);
    expect(b).toEqual(a); expect(s.writes()).toBe(1);
    expect(s.kept.get(a.id)).toEqual({ id: a.id, name: "The Copper Kettle", settingId: "town", rev: 1, changedAt: 5, untouched: true, doc: text });
  });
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
  it("says so when the browser cannot keep it", async () => { await expect(handOver({ get: async () => null, put: async () => { throw new Error("full"); } }, inn, 1)).rejects.toThrow("full"); });
});
