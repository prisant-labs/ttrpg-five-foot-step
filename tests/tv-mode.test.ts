import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { CARD_MAX, CARD_MIN, clampCard, clampCentre, firstCard, mapPart, moveCentre, newStrips, openingCentre, originOf, readScale, sameRatio, squareSize } from "../src/editor/tv-mode";

/**
 * The arithmetic of TV mode (issue #39): a card's width to the pixels of one square, the limits, and which part of the level is in view.
 * It says that one square is 25.4 / 85.6 of the card's width. Nothing here says that a real screen shows an inch: nobody has measured one yet.
 * Seeds: fixed in CI, new on each local run; FC_SEED=<seed> replays one.
 */
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261223 : Math.floor(Math.random() * 2 ** 31);
const holds = <T>(arb: fc.Arbitrary<T>, predicate: (v: T) => void) => fc.assert(fc.property(arb, (v) => { predicate(v); }), { seed: SEED, numRuns: 500 });
const RATIOS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.625, 3, 4, 5];
const ratio = fc.constantFrom(...RATIOS);

describe("a card's width gives the pixels of one square", () => {
  it("a card that is 85.6 pixels wide has 25.4 pixels to an inch", () => {
    expect(squareSize({ card: 85.6, dpr: 1 })).toBeCloseTo(25.4, 10);
  });
  it("counts device pixels, and is not rounded", () => {
    expect(squareSize({ card: 200, dpr: 1.5 })).toBeCloseTo(300 * 25.4 / 85.6, 10);
    expect(squareSize({ card: 173, dpr: 1 }) % 1).toBeGreaterThan(0.01);
  });
  it("the same card at another browser zoom gives the same square", async () => {
    await holds(fc.record({ card: fc.double({ min: CARD_MIN, max: CARD_MAX, noNaN: true }), a: ratio, b: ratio }), ({ card, a, b }) => {
      expect(squareSize({ card: card / a, dpr: a })).toBeCloseTo(squareSize({ card: card / b, dpr: b }), 6);
    });
  });
  it("one step of a device pixel changes 40 squares by less than 1 percent on a screen of 50 pixels to an inch", () => {
    const card = 50 * 85.6 / 25.4, at = (c: number) => 40 * squareSize({ card: c, dpr: 1 });
    expect((at(card + 1) - at(card)) / at(card)).toBeLessThan(0.01);
  });
});

describe("the limits", () => {
  it("hold in device pixels at every ratio", async () => {
    await holds(fc.record({ card: fc.double({ min: -100, max: 1e5, noNaN: true }), dpr: ratio }), ({ card, dpr }) => {
      const c = clampCard(card, dpr) * dpr;
      expect(c).toBeGreaterThanOrEqual(CARD_MIN - 1e-9); expect(c).toBeLessThanOrEqual(CARD_MAX + 1e-9);
    });
  });
  it("leave a card alone on screens from 20 to 450 pixels to an inch", () => {
    for (const ppi of [20, 24, 36, 51, 68, 96, 141, 227, 331, 450]) for (const dpr of RATIOS) { const card = ppi * 85.6 / 25.4 / dpr; expect(clampCard(card, dpr)).toBeCloseTo(card, 9); }
  });
});

describe("what the browser kept", () => {
  it("reads back every scale that a match can store", async () => {
    await holds(fc.record({ px: fc.double({ min: 0, max: 5000, noNaN: true }), dpr: ratio }), ({ px, dpr }) => {
      const s = { card: clampCard(px, dpr), dpr };
      expect(readScale(JSON.parse(JSON.stringify(s)))).toEqual(s);
    });
  });
  it("anything else asks for the card, as if there were nothing", () => {
    for (const v of [null, undefined, 0, "323", [], {}, { card: 300 }, { dpr: 1 }, { card: "300", dpr: 1 }, { card: 0, dpr: 1 }, { card: -5, dpr: 1 }, { card: 300, dpr: 0 }, { card: null, dpr: null }, { card: 5, dpr: 1 }, { card: 9000, dpr: 1 }]) expect(readScale(v)).toBeNull();
  });
  it("tells one ratio from the next step of the browser's zoom, and not from a rounding", () => {
    for (let i = 1; i < RATIOS.length; i++) expect(sameRatio(RATIOS[i], RATIOS[i - 1])).toBe(false);
    expect(sameRatio(1.1, 1.100000023841858)).toBe(true);
  });
  it("starts at 96 pixels to an inch, or at the last match in device pixels", () => {
    expect(firstCard(null, 1)).toBeCloseTo(323.53, 2);
    expect(firstCard({ card: 200, dpr: 1 }, 2)).toBeCloseTo(100, 10);
    expect(firstCard({ card: 200, dpr: 1.5 }, 1.5)).toBe(200);
  });
});

describe("which part of the level is in view", () => {
  it("a level that fits opens in the middle", () => {
    expect(openingCentre(3, 10, 40)).toBe(5);
    expect(originOf(5, 1000, 50)).toBe(250);
  });
  it("a larger level opens where the DM looked, and shows no empty border it can avoid", () => {
    expect(openingCentre(100, 200, 40)).toBe(100);
    expect(openingCentre(2, 200, 40)).toBe(20);
    expect(openingCentre(900, 200, 40)).toBe(180);
  });
  it("the middle of the screen never leaves the level, so every corner square can come to the middle", async () => {
    await holds(fc.record({ at: fc.double({ min: -500, max: 500, noNaN: true }), n: fc.integer({ min: 1, max: 200 }) }), ({ at, n }) => {
      const c = clampCentre(at, n);
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(n);
    });
    expect(clampCentre(0.5, 200)).toBe(0.5); expect(clampCentre(199.5, 200)).toBe(199.5);
  });
  it("a move goes as far as it is asked to, and stops with the middle of the screen on the level's edge", () => {
    expect(moveCentre(10, 1, 60)).toBe(11); expect(moveCentre(59.5, 1, 60)).toBe(60); expect(moveCentre(3, -20, 60)).toBe(0);
  });
  it("on a smaller level a move starts from where that level is drawn", () => { expect(moveCentre(40, -1, 24)).toBe(23); });
  it("a visit to a smaller level, with presses that go nowhere there, leaves the place of the larger level alone", async () => {
    expect(moveCentre(40, 0, 24)).toBe(40); expect(moveCentre(40, 1, 24)).toBe(40);
    await holds(fc.record({ at: fc.double({ min: 0, max: 200, noNaN: true }), by: fc.double({ min: 0, max: 50, noNaN: true }), n: fc.integer({ min: 1, max: 200 }) }), ({ at, by, n }) => {
      if (at >= n) expect(moveCentre(at, by, n)).toBe(at);
      expect(moveCentre(at, 0, n)).toBe(at);
    });
  });
  it("the level starts on a whole device pixel", async () => {
    await holds(fc.record({ c: fc.double({ min: 0, max: 200, noNaN: true }), W: fc.integer({ min: 300, max: 7680 }), z: fc.double({ min: 17, max: 480, noNaN: true }) }), ({ c, W, z }) => { expect(Number.isInteger(originOf(c, W, z))).toBe(true); });
  });
  it("draws only the part of the screen that the level covers, in whole pixels", () => {
    const screen = { x: 0, y: 0, w: 1920, h: 1080 };
    expect(mapPart(screen, 460, 40, 50, 20, 20, 0)).toEqual({ x: 460, y: 40, w: 1000, h: 1000 });
    expect(mapPart(screen, 460, 40, 50, 20, 20, 1)).toEqual({ x: 410, y: 0, w: 1100, h: 1080 });
    expect(mapPart(screen, -5000, -5000, 50, 200, 200, 0.15)).toEqual(screen);
    expect(mapPart({ x: 0, y: 0, w: 100, h: 1080 }, 460, 40, 50, 20, 20, 0)).toBeNull();
  });
});

describe("moving the map", () => {
  it("the kept picture and the new strips cover every pixel of the screen", async () => {
    await holds(fc.record({ W: fc.integer({ min: 1, max: 24 }), H: fc.integer({ min: 1, max: 24 }), dx: fc.integer({ min: -30, max: 30 }), dy: fc.integer({ min: -30, max: 30 }) }), ({ W, H, dx, dy }) => {
      const strips = newStrips(dx, dy, W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const kept = x - dx >= 0 && x - dx < W && y - dy >= 0 && y - dy < H, fresh = strips.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
        expect(kept || fresh).toBe(true);
      }
      for (const s of strips) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.y).toBeGreaterThanOrEqual(0); expect(s.x + s.w).toBeLessThanOrEqual(W); expect(s.y + s.h).toBeLessThanOrEqual(H); }
    });
  });
  it("draws nothing when nothing moved", () => { expect(newStrips(0, 0, 1920, 1080)).toEqual([]); });
});
