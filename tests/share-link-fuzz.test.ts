import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { Generators, SETTINGS, type LinkParams } from "../src/core";

/**
 * Share-link fuzzing. share-link.test.ts checks chosen examples; this file throws generated input at the decoder,
 * because a share link is text written by whoever sent it, and the editor decodes it on page load.
 *
 * Seeds: in CI the seed is fixed, so a failure in CI always reproduces. Locally each run uses a new seed, to keep
 * exploring. A failure prints its seed; replay it with FC_SEED=<seed> npx vitest run tests/share-link-fuzz.test.ts.
 */
const FIXED_SEED = 20261208;
const seed = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? FIXED_SEED : undefined;
fc.configureGlobal(seed === undefined ? { numRuns: 500 } : { seed, numRuns: 500 });

const G = Generators;
const KEYS = ["v", "s", "seed", "w", "h", "l", "d", "z"];
const settingIds = SETTINGS.map((s) => s.settingId);

/** Every code point, plus lone surrogate halves (which fast-check's "binary" unit leaves out) and the link's own syntax characters. */
const anyChar = fc.oneof(
  fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  fc.constantFrom("\uD800", "\uDC00", "&", "=", "#", "%", "%2", "%ZZ", "%26", "%3D", "+", " "),
);
const anyText = (maxLength: number) => fc.string({ unit: anyChar, maxLength });

/** A value for one key: sometimes valid, sometimes nearly valid, sometimes junk. */
const value = fc.oneof(
  fc.constantFrom(...settingIds, "1", "0", "5", "100", "101", "4", "30", "3", "normal", "sparse", "busy", "none", "many", "", "-1", "1e2", "30.0", "constructor", "__proto__"),
  fc.integer({ min: -10, max: 200 }).map(String),
  anyText(12),
);
/** Text that looks like a share link: key=value parts, joined by "&", with some keys repeated, missing or unknown. */
const linkLike = fc
  .array(fc.tuple(fc.oneof(fc.constantFrom(...KEYS), anyText(4)), value), { maxLength: 11 })
  .map((parts) => parts.map(([k, v]) => k + "=" + v).join("&"))
  .chain((t) => fc.constantFrom(t, "#" + t));

/** A valid link with one part replaced, dropped, duplicated or moved, so that inputs land near the edge of what the decoder accepts. */
const mutated = fc
  .tuple(fc.constantFrom(...settingIds), fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 }), value, fc.constantFrom("replace", "drop", "repeat", "swap", "none"))
  .map(([settingId, i, j, v, how]) => {
    const parts = (G.encodeLink({ settingId, seed: "fuzz", width: 30, height: 30, levels: G.defaultLevels(settingId), density: "normal", hazards: "normal" }) as string).split("&");
    if (how === "replace") parts[i] = parts[i].split("=")[0] + "=" + v;
    if (how === "drop") parts.splice(i, 1);
    if (how === "repeat") parts.push(parts[i]);
    if (how === "swap") [parts[i], parts[j]] = [parts[j], parts[i]];
    return parts.join("&");
  });

/** Parameters that are valid apart from the seed, which can be anything (too long, or with a lone surrogate). */
const params = fc.constantFrom(...settingIds).chain((settingId) =>
  fc.record({
    settingId: fc.constant(settingId),
    seed: anyText(70).filter((s) => s.length > 0),
    width: fc.integer({ min: 5, max: 100 }),
    height: fc.integer({ min: 5, max: 100 }),
    levels: fc.constantFrom(...G.levelChoices(settingId)),
    density: fc.constantFrom("sparse", "normal", "busy"),
    hazards: fc.constantFrom("none", "normal", "many"),
  }) as fc.Arbitrary<LinkParams>,
);

const hasLoneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

/** What every decode result must look like, whatever the input. */
function checkResult(text: string) {
  const r = G.decodeLink(text);
  if (!r.ok) { expect(typeof r.reason).toBe("string"); expect(r.reason.length).toBeGreaterThan(0); return; }
  // An accepted link carries only values the generators accept, and writing it out again gives a link that decodes the same.
  expect(G.linkProblem(r.params)).toBeNull();
  const again = G.encodeLink(r.params);
  expect(again).not.toBeNull();
  const r2 = G.decodeLink(again as string);
  expect(r2.ok && r2.params).toEqual(r.params);
}

describe("share link fuzzing", () => {
  it("never throws on arbitrary text, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(anyText(200), (text) => checkResult(text)));
  });
  it("never throws on link-shaped text, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(linkLike, (text) => checkResult(text)), { numRuns: 3000 });
  });
  it("never throws on a damaged valid link, and anything it accepts is valid", async () => {
    await fc.assert(fc.property(mutated, (text) => checkResult(text)), { numRuns: 2000 });
  });
  it("round trips every valid link, and refuses to write the ones it could not read back", async () => {
    await fc.assert(fc.property(params, (p) => {
      const text = G.encodeLink(p);
      const writable = p.seed.length <= 64 && !hasLoneSurrogate(p.seed);
      expect(text !== null, `encodeLink returned ${text === null ? "null" : "a link"} for seed ${JSON.stringify(p.seed)}`).toBe(writable);
      if (text === null) return;
      const r = G.decodeLink(text);
      expect(r.ok && r.params).toEqual(p);
      expect(r.ok && r.versionMatches).toBe(true);
    }));
  });
});
