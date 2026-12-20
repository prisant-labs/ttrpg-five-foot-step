// The map-sweep matrix, shared by tests/map-sweep.test.ts and scripts/gen-ab.mjs so both walk exactly the same maps.
// Plain JavaScript on purpose: the script runs under plain node. Change the matrix here and nowhere else.
// Changing it moves tests/sweep/known-failures.txt, so it needs the owner's yes.

export const SEEDS = ["sweep-a", "sweep-b", "sweep-c"];
export const SIZES = [[5, 5], [6, 6], [7, 7], [8, 8], [12, 12], [20, 20], [30, 30], [60, 60], [40, 12], [9, 30]];

/**
 * Every case for one setting. `Generators` is passed in because the script loads two copies of the core.
 * Each case is { key, settingId, seed, opts }, where opts goes straight to Generators.newMap.
 */
export function sweepCases(Generators, settingId) {
  const out = [];
  for (const levels of Generators.levelChoices(settingId)) for (const [width, height] of SIZES) for (const seed of SEEDS)
    out.push({ key: `${settingId} | levels ${levels} | ${width}x${height} | ${seed}`, settingId, seed, opts: { levels, width, height } });
  // The density and hazard options, at the default size and level count.
  for (const [density, hazards] of [["sparse", "none"], ["busy", "many"]])
    out.push({ key: `${settingId} | ${density} ${hazards} | default size | ${SEEDS[0]}`, settingId, seed: SEEDS[0], opts: { levels: Generators.defaultLevels(settingId), density, hazards } });
  return out;
}
