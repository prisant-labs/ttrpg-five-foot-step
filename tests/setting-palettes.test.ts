// Each base setting's object palette, in order, and its room themes, frozen in content/palettes.json (issue #185). A DM sees the palette as the first
// group of the object picker, and both feed the generators and the setting's preview. New objects stay out of them (decision D13 in docs/TRANSITION.md).
// The file was written once from the editor of 2026-12-24 and no command rewrites it: change a row by hand, in the pull request that means to.
import { expect, it } from "vitest";
import { SETTINGS } from "../src/core";
import base from "./content/base.json";
import frozen from "./content/palettes.json";
import { pickerPins } from "./helpers/picker-pins";

it("keeps every base setting's object palette and themes as they were", () => {
  expect(Object.keys(frozen)).toEqual(base.settings);
  expect(pickerPins(SETTINGS.filter((s) => base.settings.includes(s.settingId)))).toEqual(frozen);
});
