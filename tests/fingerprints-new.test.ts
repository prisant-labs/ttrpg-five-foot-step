import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { Generators, SETTINGS, serialize, type GenOptions } from "../src/core";
import base from "./content/base.json";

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
  // Prefix later entries with the comma so appending a setting leaves every existing hash line intact.
  const lines = Object.entries(rows).map(([key, hash], i) => (i ? ", " : "  ") + JSON.stringify(key) + ": " + JSON.stringify(hash));
  await expect("{\n" + lines.join("\n") + "\n}\n").toMatchFileSnapshot("./fingerprints/settings-new.json");
});
