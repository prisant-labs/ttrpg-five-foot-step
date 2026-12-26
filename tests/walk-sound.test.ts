// Which settings always have the sea in Walk's sound comes from the setting's data (issue #184), not from a list of ids in the raycaster, so a new
// coast-like setting is one table row. The raycaster needs a page, so the sound levels themselves are checked in e2e/editor-fp-modes.cjs.
import { expect, it } from "vitest";
import { SETTINGS } from "../src/core";
import { sectionSource } from "./helpers/section-source";
import base from "./content/base.json";

// The 42 settings of the day the list left the raycaster. A later setting is free to carry the field, so none is pinned here.
const THEN = base.settings.concat(["lair", "manor", "cove", "sky_island", "giants_hall", "fey_glade", "prison", "lighthouse", "sunken"]);

it("of the settings that existed then, gives the sea to Coast, Pirate cove and Lighthouse and to no other", () => {
  expect(SETTINGS.filter((s) => THEN.includes(s.settingId) && s.ambience?.includes("sea")).map((s) => s.settingId)).toEqual(["coast", "cove", "lighthouse"]);
});

it("keeps the drips of a cave out of the Lighthouse, and of no other setting that existed then", () => {
  expect(SETTINGS.filter((s) => THEN.includes(s.settingId) && s.ambience?.includes("dry")).map((s) => s.settingId)).toEqual(["lighthouse"]);
});

it("chooses the sound beds without naming any setting", () => {
  const body = /function ambTargets\(\)[\s\S]*?\n\s*function ambBuild\(/.exec(sectionSource("Raycaster"))?.[0] ?? "";
  expect(body).toContain("z.sea"); // the right block was found
  expect(SETTINGS.map((s) => s.settingId).filter((id) => new RegExp("[\"'`]" + id + "[\"'`]").test(body))).toEqual([]);
});
