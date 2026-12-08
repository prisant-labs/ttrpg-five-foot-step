import { describe, expect, it } from "vitest";
import { flicker } from "../src/core";

// Sample times in seconds: a long run at 1/60 s steps, plus negative times and a large time.
const FRAME = 1 / 60;
const times: number[] = [];
for (let i = -300; i < 6000; i++) times.push(i * FRAME);
times.push(1e5, 12345.678);

describe("flicker", () => {
  it("stays inside [1 - amount, 1 + amount] for many times, phases and amounts", () => {
    for (const amount of [0.06, 0.18, 0.5, 1]) {
      for (const phase of [0, 1, 7, -3, 123456789, 2 ** 31 - 1]) {
        for (const t of times) {
          const v = flicker(t, phase, amount);
          expect(v).toBeGreaterThanOrEqual(1 - amount);
          expect(v).toBeLessThanOrEqual(1 + amount);
        }
      }
    }
  });

  it("returns exactly 1 when the amount is 0", () => {
    for (const phase of [0, 5, -9]) for (const t of times) expect(flicker(t, phase, 0)).toBe(1);
  });

  it("changes by only a small step between frames 1/60 s apart", () => {
    // The noise has a bounded slope, so the multiplier moves by at most about 28 percent of the amount per frame (3 x the sum of weight x frequency, divided by 60). The assertion allows 40 percent, so retuning the octave frequencies by eye does not break it; it still catches a jump.
    for (const amount of [0.06, 0.18]) {
      let worst = 0;
      for (const phase of [0, 1, 99]) for (let i = 0; i < 6299 - 1; i++) worst = Math.max(worst, Math.abs(flicker(times[i + 1], phase, amount) - flicker(times[i], phase, amount)));
      expect(worst / amount).toBeLessThan(0.4);
    }
  });

  it("does move: over 10 seconds it uses most of its range", () => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 600; i++) { const v = flicker(i * FRAME, 3, 0.18); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    expect(hi - lo).toBeGreaterThan(0.18);
  });

  it("is deterministic: the same inputs give the same value", () => {
    const a = times.map((t) => flicker(t, 42, 0.18)), b = times.map((t) => flicker(t, 42, 0.18));
    expect(b).toEqual(a);
  });

  it("gives different values for different phases at the same time", () => {
    let differing = 0, total = 0;
    for (let i = 0; i < 200; i++) { const t = 0.5 + i * 0.37; total++; if (flicker(t, 11, 0.18) !== flicker(t, 12, 0.18)) differing++; }
    expect(differing).toBe(total);
  });
});
