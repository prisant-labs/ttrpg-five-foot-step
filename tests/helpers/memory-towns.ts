// The town store of the platform layer in memory (KeptTowns in src/platform/types.ts), with the same rule for a save as the browser's (kept-rule.ts), and
// the checks that every such store must pass. tests/platform-contract.test.ts runs them on the memory store, and e2e/town-editor.cjs on the browser's own.
import { keptPut, newestFirst } from "../../src/platform/kept-rule";
import type { KeptTown, KeptTownDraft, KeptTowns, TownPictures } from "../../src/platform/types";

export function memoryTowns() {
  const kept = new Map<string, { town: KeptTown; pictures: TownPictures }>();
  let copies = 0;
  const trouble = { error: null as Error | null, hold: null as Promise<void> | null };
  const ready = async () => { if (trouble.hold) await trouble.hold; if (trouble.error) throw trouble.error; };
  const towns: KeptTowns = {
    async list() { await ready(); return [...kept.values()].map(({ town: { doc, ...info } }) => info).sort(newestFirst); },
    async get(id) { await ready(); return structuredClone(kept.get(id) ?? null); },
    async put(draft, expectRev, given) {
      await ready();
      const { write, result } = keptPut<KeptTown>(kept.get(draft.id)?.town ?? null, draft, expectRev, () => "copy_" + ++copies);
      if (write) {
        const all: TownPictures = { ...given, ...kept.get(write.id)?.pictures };
        kept.set(write.id, { town: write, pictures: Object.fromEntries(write.pictures.filter((k) => all[k] !== undefined).map((k) => [k, all[k]])) });
      }
      return result;
    },
    async remove(id) { await ready(); return kept.delete(id); },
  };
  return { towns, kept, trouble };
}

/** What every town store must do. Each check begins with a store that holds nothing. */
export const TOWN_STORE_CHECKS: { title: string; run(towns: KeptTowns): Promise<unknown>; expect: unknown }[] = (() => {
  const draft = (id: string, doc: string, changedAt: number, pictures: string[] = []): KeptTownDraft => ({ id, name: "Town " + id, changedAt, untouched: false, doc, pictures });
  return [
    { title: "gives back a town with its pictures, and lists without the text", expect: [1, "text", { p1: "data:one" }, ["b", "a"], false, null], async run(t) {
      const r = await t.put(draft("a", "text", 1, ["p1"]), null, { p1: "data:one" }); await t.put(draft("b", "other", 2), null, {});
      const got = await t.get("a"), all = await t.list();
      return [r.rev, got?.town.doc, got?.pictures, all.map((i) => i.id), "doc" in all[0], await t.get("nothing")];
    } },
    { title: "makes a copy with its pictures when another tab saved first", expect: [true, 1, "first", "second", { p1: "data:one" }], async run(t) {
      await t.put(draft("a", "start", 1, ["p1"]), null, { p1: "data:one" }); await t.put(draft("a", "first", 2, ["p1"]), 1, {});
      const r = await t.put(draft("a", "second", 3, ["p1"]), 1, { p1: "data:one" });
      return [r.copied, r.rev, (await t.get("a"))?.town.doc, (await t.get(r.id))?.town.doc, (await t.get(r.id))?.pictures];
    } },
    { title: "writes nothing for the same text again", expect: [1, false, 1], async run(t) {
      await t.put(draft("a", "same", 1), null, {}); const r = await t.put(draft("a", "same", 9), null, {});
      return [r.rev, r.copied, (await t.list())[0].changedAt];
    } },
    { title: "keeps a picture that is not given again, and drops one that is no longer named", expect: [{ p1: "data:one", p2: "data:two" }, { p2: "data:two" }], async run(t) {
      await t.put(draft("a", "1", 1, ["p1"]), null, { p1: "data:one" }); await t.put(draft("a", "2", 2, ["p1", "p2"]), 1, { p2: "data:two" });
      const both = (await t.get("a"))?.pictures; await t.put(draft("a", "3", 3, ["p2"]), 2, {});
      return [both, (await t.get("a"))?.pictures];
    } },
    { title: "leaves out a picture that was never there", expect: [["p1"], {}], async run(t) { await t.put(draft("a", "1", 1, ["p1"]), null, {}); const got = await t.get("a"); return [got?.town.pictures, got?.pictures]; } },
    { title: "removes one town and only its own pictures", expect: [true, false, null, { p1: "data:one" }], async run(t) {
      await t.put(draft("a", "1", 1, ["p1"]), null, { p1: "data:one" }); await t.put(draft("ab", "2", 1, ["p1"]), null, { p1: "data:one" });
      return [await t.remove("a"), await t.remove("a"), await t.get("a"), (await t.get("ab"))?.pictures];
    } },
  ];
})();
