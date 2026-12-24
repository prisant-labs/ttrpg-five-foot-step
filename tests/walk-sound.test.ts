// Which settings always have the sea in Walk's sound comes from the setting's data (issue #184), not from a list of ids in the raycaster, so a new
// coast-like setting is one table row. The raycaster needs a page, so the sound levels themselves are checked in e2e/editor-fp-modes.cjs.
import { expect, it } from "vitest";
import { SETTINGS } from "../src/core";
import { sectionSource } from "./helpers/section-source";

it("gives the sea to Coast and Pirate cove, the two settings that had it before the data field, and to no other", () => {
  expect(SETTINGS.filter((s) => s.ambience?.includes("sea")).map((s) => s.settingId)).toEqual(["coast", "cove"]);
});

it("chooses the sound beds without naming any setting", () => {
  const body = /function ambTargets\(\)[\s\S]*?\n\s*function ambBuild\(/.exec(sectionSource("Raycaster"))?.[0] ?? "";
  expect(body).toContain("z.sea"); // the right block was found
  expect(SETTINGS.map((s) => s.settingId).filter((id) => new RegExp("[\"'`]" + id + "[\"'`]").test(body))).toEqual([]);
});
