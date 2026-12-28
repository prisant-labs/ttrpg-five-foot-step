// Every kind of piece has an entry in RESIZED (how the players' link treats it in another size), or a place with a reason on the list of
// scripts/measure-resized.kinds.json. Whether the entries and reasons are true is measured by scripts/measure-resized.mjs, which needs a browser and is
// run by hand. A new kind fails here until somebody has measured it: build, run "node scripts/measure-resized.mjs <id>", and do what it says.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_BY_ID } from "../src/core";
import type { CatalogEntry } from "../src/core";
import { RESIZED } from "../src/core/map-link";

interface Group { word: string; why: string; kinds: string }
const { groups, keptThin } = JSON.parse(readFileSync(new URL("../scripts/measure-resized.kinds.json", import.meta.url), "utf8")) as { groups: Group[]; keptThin: { kinds: string } };
const listed = groups.flatMap((g) => g.kinds.split(" ").map((id): [string, string] => [id, g.word]));
/** The word for a kind that a players' link never holds, or "" for one that it can hold. */
const neverWord = (e: CatalogEntry) => (e.placement === "edge" ? "door" : e.creature ? "creature" : e.dmOnly ? "gm" : "");

/** What is missing or said twice. */
function gaps(catalog: CatalogEntry[]): string[] {
  const at = new Map(listed);
  return catalog.filter((e) => RESIZED.has(e.typeId) === at.has(e.typeId)).map((e) => e.typeId + (at.has(e.typeId) ? " has an entry and is on the list" : " has neither an entry nor a place on the list"));
}

describe("map link: every kind of piece in another size", () => {
  it("has an entry in RESIZED or a place on the list, and not both", () => {
    expect(gaps(CATALOG)).toEqual([]);
  });
  it("fails for a kind that a later version adds, until it is measured", () => {
    expect(gaps([...CATALOG, { ...CATALOG_BY_ID.crate, typeId: "from_later" }])).toEqual(["from_later has neither an entry nor a place on the list"]);
    expect(gaps([{ ...CATALOG_BY_ID.crate, typeId: "anvil" }, CATALOG_BY_ID.crate])).toEqual([]);
  });
  it("names no kind twice, and no kind that does not exist", () => {
    const ids = listed.map(([id]) => id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect([...ids, ...RESIZED.keys()].filter((id) => !Object.hasOwn(CATALOG_BY_ID, id))).toEqual([]);
  });
  it("names as thin and kept only kinds with a fills or long entry", () => {
    expect(keptThin.kinds.split(" ").filter((id) => !["fills", "long"].includes(RESIZED.get(id) ?? ""))).toEqual([]);
  });
  it("says for each group why, and keeps creatures, doors and the game master's own pieces apart from the kinds that are measured", () => {
    expect(groups.filter((g) => !/^[A-Z].*\.$/.test(g.why)).map((g) => g.word)).toEqual([]);
    const wrong = listed.filter(([id, word]) => (neverWord(CATALOG_BY_ID[id]) ? word !== neverWord(CATALOG_BY_ID[id]) : !["gaps", "spills", "faint", "thin", "held", "narrow"].includes(word)));
    expect(wrong).toEqual([]);
  });
});
