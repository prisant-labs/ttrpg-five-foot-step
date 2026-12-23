import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { atan2, cos, hypot, sin } from "../../src/town/core/exact";

/** Numbers spread over a range, without chance. */
const spread = (n: number, lo: number, hi: number) => Array.from({ length: n }, (_, i) => lo + ((i * 0.6180339887498949) % 1) * (hi - lo));

describe("sines, angles and lengths that are the same in every browser", () => {
  it("agree with the built-in ones to about fifteen digits", () => {
    let worst = 0;
    for (const a of spread(20_000, -40, 40)) worst = Math.max(worst, Math.abs(sin(a) - Math.sin(a)), Math.abs(cos(a) - Math.cos(a)));
    expect(worst).toBeLessThan(2e-14);
    worst = 0;
    const xs = spread(20_000, -1500, 1500), ys = spread(20_000, 900, -1100);
    xs.forEach((x, i) => { worst = Math.max(worst, Math.abs(atan2(ys[i], x) - Math.atan2(ys[i], x))); });
    expect(worst).toBeLessThan(2e-15);
  });

  it("are right at the quarter turns and on the axes", () => {
    for (let k = -8; k <= 8; k++) {
      const s = [0, 1, 0, -1][((k % 4) + 4) % 4], c = [1, 0, -1, 0][((k % 4) + 4) % 4];
      expect(sin((k * Math.PI) / 2)).toBeCloseTo(s, 14);
      expect(cos((k * Math.PI) / 2)).toBeCloseTo(c, 14);
    }
    expect([atan2(0, 1), atan2(1, 0), atan2(0, -1), atan2(-1, 0), atan2(0, 0)]).toEqual([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0]);
    expect(atan2(1, 1)).toBeCloseTo(Math.PI / 4, 15);
    expect([hypot(3, 4), hypot(-3, 4), hypot(0, 0), hypot(0, -2)]).toEqual([5, 5, 0, 2]);
  });

  // The generator promises the same town for the same seed in every browser. One built-in sine in what it uses would break that for one town in a few hundred.
  it("are the only ones that the town generator and the core beneath it use", () => {
    const files = [...readdirSync("src/town/generate").map((f) => `src/town/generate/${f}`), ...["geometry", "grid", "roads", "water"].map((f) => `src/town/core/${f}.ts`)];
    expect(files.length).toBeGreaterThan(12);
    for (const f of files) {
      const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code.match(/Math\.(?!(?:PI|abs|ceil|floor|imul|max|min|round|sign|sqrt|trunc)\b)\w+/g), f).toBeNull();
      expect(code.match(/\*\*(?!\s*2\b)/g), f).toBeNull(); // squares are exact; other powers need not be
    }
  });
});
