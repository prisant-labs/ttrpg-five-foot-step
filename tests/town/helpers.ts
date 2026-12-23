// What the town core tests share. larkweir.json is the invented sample town of the town editor prototype.
import { readFileSync } from "node:fs";
import { loadTown } from "../../src/town/core";
import type { TownDocument, Trace } from "../../src/town/core";

export const sampleText = readFileSync(new URL("../../src/town/sample/larkweir.json", import.meta.url), "utf8");
export const openSample = (): TownDocument => loadTown(sampleText);

/** A picture that is nothing but the first bytes of a PNG: enough for the file's rules, which do not decode it. */
export const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** A trace picture, because the sample town has none. */
export const sampleTrace = (): Trace => ({ id: "trace-test", name: "Old sketch", src: PNG, x: 400, y: 300, length: 300, depth: 150, angle: 10, opacity: 0.5 });

/** A repeatable stream of numbers in (0, 1). The same seed gives the same numbers. */
export const seeded = (seed: number): (() => number) => {
  let n = (seed * 7919) % 2147483647 || 1;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
};
