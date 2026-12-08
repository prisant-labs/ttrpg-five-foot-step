import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Generators, SETTINGS, serialize, type GenOptions, type GridMap } from "../src/core";

/**
 * Pinned generator fingerprints.
 *
 * core.test.ts proves a generator gives the same map twice in one run. It cannot notice a code change that
 * alters what an existing seed produces. This test compares a hash of every pinned map against the committed
 * file tests/fingerprints/generators.json, so any change to an existing seed's output fails with the changed
 * key named. Seeds are a permanent promise (saved maps and seed share links depend on them).
 *
 * When a change to a generator is INTENDED, run `npm run fingerprints:update`, read the diff of the data file,
 * and commit it with the change. One entry per line, so the diff names exactly which keys moved.
 */

const SEED_A = "gridwalk"; // the app's default seed
const SEED_B = "fingerprint-b";

type Fingerprint = { hash: string; width: number; height: number; levels: number; cells: number; edges: number; objects: number };

function fingerprint(m: GridMap): Fingerprint {
  const text = JSON.stringify(serialize(m));
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
  let cells = 0, edges = 0, objects = 0;
  for (const L of m.levels) {
    for (const row of L.cells) for (const c of row) if (c) cells++;
    edges += L.edges.length;
    objects += L.objects.length;
  }
  return { hash, width: m.levels[0].width, height: m.levels[0].height, levels: m.levels.length, cells, edges, objects };
}

/** The ordered list of [key, map factory] pairs. Keys read as "setting | seed | variation". */
function matrix(): [string, () => GridMap][] {
  const out: [string, () => GridMap][] = [];
  const add = (setting: string, seed: string, label: string, opts?: GenOptions) =>
    out.push([`${setting} | ${seed} | ${label}`, () => Generators.newMap(setting, seed, opts)]);

  for (const s of SETTINGS) add(s.settingId, SEED_A, "default");
  for (const s of SETTINGS) add(s.settingId, SEED_B, "default");

  // Non-default size, on one setting per generator family.
  for (const id of ["dungeon", "village", "forest", "cavern", "arena", "town"]) add(id, SEED_A, "size 40x30", { width: 40, height: 30 });

  // Non-default level count: the largest count the generator offers, on settings that offer more than one.
  for (const id of ["dungeon", "village", "forest", "cavern", "tower", "arena"]) {
    const choices = Generators.levelChoices(id), n = choices[choices.length - 1];
    if (n !== Generators.defaultLevels(id)) add(id, SEED_A, `levels ${n}`, { levels: n });
  }

  // Density and hazards options, on a few representative settings. "hazards none" is skipped on village:
  // a village has no hazards by default, so that entry would only repeat its default fingerprint.
  for (const id of ["dungeon", "village", "forest"]) {
    add(id, SEED_A, "density sparse", { density: "sparse" });
    add(id, SEED_A, "density busy", { density: "busy" });
    if (id !== "village") add(id, SEED_A, "hazards none", { hazards: "none" });
    add(id, SEED_A, "hazards many", { hazards: "many" });
  }

  // The shipped sample maps.
  for (const s of Generators.SAMPLES) out.push([`sample | ${s.id}`, () => Generators.sample(s.id)]);
  return out;
}

describe("generator fingerprints", () => {
  it("every pinned map still matches the committed fingerprint file", async () => {
    const entries = matrix();
    const keys = entries.map(([k]) => k);
    expect(new Set(keys).size, "fingerprint keys must be unique").toBe(keys.length);
    expect(entries.length).toBeGreaterThanOrEqual(SETTINGS.length * 2);
    const lines = entries.map(([key, make]) => `  ${JSON.stringify(key)}: ${JSON.stringify(fingerprint(make()))}`);
    const text = `{\n${lines.join(",\n")}\n}\n`;
    await expect(text).toMatchFileSnapshot("./fingerprints/generators.json");
  });
});
