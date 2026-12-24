import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateTown } from "../../../src/town/generate";
import type { TownWishes } from "../../../src/town/generate";
import { saveTown } from "../../../src/town/core";

/**
 * Pinned towns.
 *
 * The same seed and choices must give the same town for as long as people may have written a seed down. This test hashes the saved text of twelve towns and
 * compares it with fingerprints.json. A change to the generator, to the parts of src/town/core/ that it builds on, or to the shape of the file fails here, with
 * the town named. No town that was already saved is touched by such a change: a saved town holds everything that was made, and never its seed.
 *
 * The file is also frozen by a literal SHA-256, so `vitest -u` alone cannot rewrite it. When new towns are MEANT to come out differently: comment out the freeze
 * line, run `npx vitest run tests/town/generate/fingerprints.test.ts -u`, read the diff of fingerprints.json, look at the towns, paste the new SHA-256 of that
 * file over FROZEN_SHA256, restore the line, and add a CHANGELOG line.
 */
const FROZEN_SHA256 = "073dbae99dfe8476756b472676ee808f9bfb27e839e470e1bd4ff1c650858ee1";

const TOWNS: [string, TownWishes][] = [
  ["first", {}], ["second", {}], ["42", {}],
  ["bramble", { size: "village", reason: "crossing", water: "river", walls: "none", layout: "winding", farmland: 55 }],
  ["kettle", { size: "town", reason: "harbour", water: "coast", walls: "walls", layout: "winding", farmland: 35 }],
  ["lantern", { size: "town", reason: "market", water: "dry", walls: "walls", layout: "planned", farmland: 70 }],
  ["plover", { size: "village", reason: "mine", water: "dry", walls: "none", layout: "winding", farmland: 25 }],
  ["thimble", { size: "hamlet", reason: "mill", water: "river", walls: "none", layout: "winding", farmland: 60 }],
  ["sorrel", { size: "village", reason: "harbour", water: "pond", walls: "none", layout: "winding", farmland: 50 }],
  ["heron", { size: "town", reason: "harbour", water: "river", walls: "none", layout: "planned", farmland: 45 }],
  ["candle", { size: "hamlet", reason: "mine", water: "river", walls: "walls", layout: "winding", farmland: 0 }],
  ["harvest", { size: "town", reason: "market", water: "dry", walls: "none", layout: "winding", farmland: 100 }],
];

it("makes the towns that it made when fingerprints.json was written", { timeout: 60_000 }, async () => {
  const lines = TOWNS.map(([seed, wishes]) => {
    const { town, choices } = generateTown(seed, wishes);
    return `  ${JSON.stringify(`${seed} | ${Object.values(choices).join(" ")}`)}: ${JSON.stringify(`${town.name}, ${town.buildings.length} buildings, ${createHash("sha256").update(saveTown(town)).digest("hex").slice(0, 16)}`)}`;
  });
  const file = `{\n${lines.join(",\n")}\n}\n`;
  expect(createHash("sha256").update(file).digest("hex"), "new towns come out differently: see the comment at the top of this file").toBe(FROZEN_SHA256);
  await expect(file).toMatchFileSnapshot("./fingerprints.json");
});
