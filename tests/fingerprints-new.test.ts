// The maps of the settings added after the base library, pinned in fingerprints/settings-new.json.
// `npm run fingerprints-new:update` adds the rows of a new setting. It refuses to change or drop a row that is already there, and lists each one, because
// a DM's seed for that setting would give another map. To accept that list on purpose, set FFS_ACCEPT_NEW_HASHES=1 for the one run (docs/TESTING.md).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { Generators, SETTINGS, serialize, type GenOptions } from "../src/core";
import base from "./content/base.json";
import { changedPins } from "./helpers/changed-pins";

const PINNED = fileURLToPath(new URL("./fingerprints/settings-new.json", import.meta.url));

it("pins six complete maps for each setting added after the base library", async () => {
  const rows: Record<string, string> = {};
  for (const { settingId } of SETTINGS.filter(s => !base.settings.includes(s.settingId))) {
    const levels = Math.max(...Generators.levelChoices(settingId));
    const cases: [string, string, GenOptions][] = [
      ["default", "gridwalk", {}], ["default", "fingerprint-b", {}],
      ["40x30 max levels", "gridwalk", { width: 40, height: 30, levels }],
      ["busy", "gridwalk", { density: "busy" }], ["many hazards", "gridwalk", { hazards: "many" }],
      ["9x30", "gridwalk", { width: 9, height: 30 }],
    ];
    for (const [name, seed, options] of cases) {
      const map = Generators.newMap(settingId, seed, options);
      rows[[settingId, seed, name].join(" | ")] = createHash("sha256").update(JSON.stringify(serialize(map))).digest("hex");
    }
  }
  // Before the file snapshot, which `-u` would overwrite: a shipped row may not change unseen.
  const changed = changedPins(JSON.parse(readFileSync(PINNED, "utf8")) as Record<string, string>, rows);
  if (process.env.FFS_ACCEPT_NEW_HASHES === "1") { if (changed.length) console.log("accepted changes to pinned maps:\n" + changed.join("\n")); }
  else expect(changed, "pinned maps of shipped settings would change; see the note at the top of this file").toEqual([]);
  // Prefix later entries with the comma so appending a setting leaves every existing hash line intact.
  const lines = Object.entries(rows).map(([key, hash], i) => (i ? ", " : "  ") + JSON.stringify(key) + ": " + JSON.stringify(hash));
  await expect("{\n" + lines.join("\n") + "\n}\n").toMatchFileSnapshot("./fingerprints/settings-new.json");
});

it("lists a pinned row that would change or go, and lets a new row in", () => {
  const pinned = { "a | gridwalk | default": "1".repeat(64), "a | gridwalk | busy": "2".repeat(64) };
  expect(changedPins(pinned, { ...pinned })).toEqual([]);
  expect(changedPins(pinned, { ...pinned, "b | gridwalk | default": "3".repeat(64) })).toEqual([]);
  expect(changedPins(pinned, { ...pinned, "a | gridwalk | busy": "4".repeat(64) })).toEqual(["a | gridwalk | busy: 222222222222 -> 444444444444"]);
  expect(changedPins(pinned, { "a | gridwalk | busy": "2".repeat(64) })).toEqual(["a | gridwalk | default: 111111111111 -> no such map now"]);
});
