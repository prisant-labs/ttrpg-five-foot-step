// The extra words of the library's two searches (src/core/search-words.ts). The search itself is checked in e2e/editor-library-rows.cjs.
import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, Library } from "../src/core";
import { SEARCH_WORDS } from "../src/core/search-words";

describe("search words", () => {
  it("name only pieces and rooms that exist", () => {
    expect(Object.keys(SEARCH_WORDS.pieces).filter((id) => !Object.hasOwn(CATALOG_BY_ID, id))).toEqual([]);
    expect(Object.keys(SEARCH_WORDS.rooms).filter((id) => !Library.get(id))).toEqual([]);
  });
  it("are lower case, without an apostrophe, and each led by one space, as the search compares them", () => {
    for (const words of [...Object.values(SEARCH_WORDS.pieces), ...Object.values(SEARCH_WORDS.rooms)]) expect(words).toMatch(/^( [a-z]+)+$/);
  });
  it("answer the words that a tester typed and that found nothing", () => {
    const pieces = (q: string) => Object.keys(SEARCH_WORDS.pieces).filter((id) => SEARCH_WORDS.pieces[id].includes(" " + q)), rooms = (q: string) => Object.keys(SEARCH_WORDS.rooms).filter((id) => SEARCH_WORDS.rooms[id].includes(" " + q));
    expect(pieces("ruin")).toHaveLength(8);
    expect(rooms("ruins")).toEqual(["desert_gate", "desert_court", "desert_dig"]);
    for (const q of ["trash", "garbage", "rubbish", "debris", "sewage"]) expect(pieces(q), q).toContain("refuse_heap");
    for (const q of ["fungi", "mushroom"]) { expect(pieces(q), q).toContain("puffballs"); expect(rooms(q), q).toEqual(["cave_grove"]); }
    expect(rooms("spider")).toEqual(["cave_hollow"]);
    expect(rooms("winter")).toEqual(["winter_camp", "winter_lake", "winter_cache"]);
    for (const q of ["arctic", "snow", "ice"]) { expect(pieces(q), q).toHaveLength(8); expect(rooms(q), q).toEqual(["winter_camp", "winter_lake", "winter_cache"]); }
    for (const q of ["spiders", "webs"]) expect(pieces(q), q).toEqual(expect.arrayContaining(["web", "giant_spider"]));
    expect(pieces("tomb")).toEqual(expect.arrayContaining(["sarcophagus", "open_sarcophagus"]));
    expect(rooms("tombs")).toEqual(expect.arrayContaining(["crypt_chamber", "mausoleum", "sealed_crypt", "desert_gate"]));
  });
});
