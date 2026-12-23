// The link from a building to the battle map editor (src/town/ui/battle-map.ts) is written by hand there. The editor's own reader and generators check it here.
import { describe, expect, it, vi } from "vitest";
import { Generators } from "../../src/core/generators";
import { BUILDINGS } from "../../src/town/core";
import type { BuildingKind } from "../../src/town/core";

vi.mock("../../src/town/ui/dom", () => ({ toast: () => {} }));
const { linkFor, mapFor } = await import("../../src/town/ui/battle-map");
const kinds = Object.keys(BUILDINGS) as BuildingKind[];

describe("the battle map of a building", () => {
  it.each(kinds)("%s: the link is the one that the battle map editor itself would write", (kind) => {
    for (const id of [kind + "-1", "a b&c=d#é\ud800", "x".repeat(300)]) {
      const link = linkFor({ kind, id }), got = Generators.decodeLink("#" + link);
      if (!got.ok) throw new Error(link + ": " + got.reason);
      expect([got.versionMatches, Generators.encodeLink(got.params)]).toEqual([true, link]);
    }
    expect(Generators.mapFromLink((Generators.decodeLink(linkFor({ kind, id: "one" })) as { params: Parameters<typeof Generators.mapFromLink>[0] }).params)?.levels.length).toBe(mapFor({ kind }).levels ?? 1);
  });
  it("is the same every time for one building, and another one for the next", () => {
    expect(linkFor({ kind: "inn", id: "inn-1" })).toBe("v=3&s=tavern&seed=inn-1&w=21&h=14&l=1&d=normal&z=none"); expect(linkFor({ kind: "inn", id: "heron" })).toContain("&seed=inn-heron&"); expect(linkFor({ kind: "inn", id: "inn-1" })).not.toBe(linkFor({ kind: "inn", id: "inn-2" }));
  });
});
