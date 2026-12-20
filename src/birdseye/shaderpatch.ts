// Shader chunk patches that fail loudly (V-4). A three.js upgrade can rename or reshape a shader chunk; a plain String.replace then does nothing and an effect (water, lava, smoke) vanishes without a word.
// patchChunk throws, naming the effect and the needle, when the needle is not in the source. Every success is counted in PATCHES, which Spike.shaderPatches() shows to e2e/birdseye-effects.cjs.
// Part of the Bird's-eye page (src/birdseye/).

/** effect name -> { applied: needles replaced so far, expected: needles one compile of this effect replaces, compiles: how many times its program was compiled } */
export const PATCHES: Dict = {};

/** Replaces the first occurrence of needle in src with add, or throws when src does not hold the needle. */
export function patchChunk(src?: Loose, needle?: Loose, add?: Loose, effect?: Loose) {
  if (!src.includes(needle)) throw new Error("Bird's-eye " + effect + " shader: the needle " + JSON.stringify(needle) + " is not in this three.js version's shader, so the effect would not draw. Update the patch.");
  const p = PATCHES[effect] || (PATCHES[effect] = { applied: 0, expected: 0, compiles: 0 });
  p.applied++;
  return src.replace(needle, () => add);
}

/** Declares how many needles one compile of an effect replaces, and counts the compile. Called once at the start of each onBeforeCompile. */
export function beginPatch(effect?: Loose, expected?: Loose) {
  const p = PATCHES[effect] || (PATCHES[effect] = { applied: 0, expected: 0, compiles: 0 });
  p.expected = expected; p.compiles++;
}
