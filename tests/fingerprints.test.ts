import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Generators, serialize, type GenOptions, type GridMap } from "../src/core";
import BASE from "./content/base.json";

/**
 * Pinned generator fingerprints.
 *
 * core.test.ts proves a generator gives the same map twice in one run. It cannot notice a code change that
 * alters what an existing seed produces. This test compares a hash of every pinned map against the committed
 * file tests/fingerprints/generators.json, so any change to an existing seed's output fails with the changed
 * key named. Seeds are a permanent promise (saved maps and seed share links depend on them).
 *
 * The file is also frozen by a literal SHA-256 (FROZEN_SHA256 below), so `npm run fingerprints:update` alone can no longer rewrite it.
 * When a change to a generator is INTENDED and the owner asked for it (AGENTS.md rule 3), follow the steps in the comment above
 * the freeze assertion: update the file, read its diff (one entry per line, so the diff names exactly which keys moved), paste the
 * new hash over FROZEN_SHA256, and commit both with the change.
 */

/** SHA-256 of the whole text of tests/fingerprints/generators.json. See the freeze in the test below. */
const FROZEN_SHA256 = "df115666826cb724793666945b5e58f683b75a40333836a3be9e3cc189f827d4";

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

  // The frozen matrix loops over the base settings only (tests/content/base.json), so a content pull request that appends a setting
  // adds no line here. New settings get their own fingerprint test later (#96).
  for (const id of BASE.settings) add(id, SEED_A, "default");
  for (const id of BASE.settings) add(id, SEED_B, "default");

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
    expect(entries.length).toBeGreaterThanOrEqual(BASE.settings.length * 2);
    const lines = entries.map(([key, make]) => `  ${JSON.stringify(key)}: ${JSON.stringify(fingerprint(make()))}`);
    const text = `{\n${lines.join(",\n")}\n}\n`;
    // The freeze. A literal cannot be rewritten by `vitest -u`, and this line runs before the snapshot line, so a changed
    // existing map throws here and `npm run fingerprints:update` cannot quietly rewrite generators.json to match it.
    // To change it after an OWNER-REQUESTED generator change (AGENTS.md rule 3): run `npm run fingerprints:update` with the
    // line below temporarily commented out, read the diff of generators.json, then run
    //   node -e "const c=require('crypto'),f=require('fs');console.log(c.createHash('sha256').update(f.readFileSync('tests/fingerprints/generators.json')).digest('hex'))"
    // paste the result over FROZEN_SHA256, restore the line, and add a CHANGELOG line. docs/TESTING.md repeats these steps.
    expect(createHash("sha256").update(text).digest("hex"), "an existing generator's output changed: the frozen fingerprint text no longer matches FROZEN_SHA256").toBe(FROZEN_SHA256);
    await expect(text).toMatchFileSnapshot("./fingerprints/generators.json");
  });
});
