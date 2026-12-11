import { describe, expect, it } from "vitest";
import { measureSquares, measureFeet, radiusCells } from "../src/core";

describe("measureSquares", () => {
  it("counts a straight line one square per step", () => {
    expect(measureSquares(2, 3, 9, 3)).toBe(7);
    expect(measureSquares(4, 8, 4, 1)).toBe(7);
  });
  it("counts a diagonal the same as a straight line (every square is 5 feet)", () => {
    expect(measureSquares(0, 0, 3, 3)).toBe(3);
    expect(measureSquares(5, 5, 2, 8)).toBe(3);
  });
  it("counts a mixed move as the longer side", () => {
    expect(measureSquares(0, 0, 7, 2)).toBe(7);
    expect(measureSquares(0, 0, 2, 7)).toBe(7);
  });
  it("is zero when both ends are the same square", () => {
    expect(measureSquares(4, 4, 4, 4)).toBe(0);
  });
  it("gives the same answer in both directions", () => {
    expect(measureSquares(9, 1, 2, 6)).toBe(measureSquares(2, 6, 9, 1));
  });
  it("falls back to the default rule for an unknown rule name", () => {
    expect(measureSquares(0, 0, 3, 3, "no-such-rule")).toBe(3);
  });
});

describe("measureFeet", () => {
  it("uses 5 feet per square by default", () => {
    expect(measureFeet(7)).toBe(35);
    expect(measureFeet(0)).toBe(0);
  });
  it("uses the map's feet per cell when given", () => {
    expect(measureFeet(3, 10)).toBe(30);
  });
  it("ignores an invalid feet per cell", () => {
    expect(measureFeet(3, 0)).toBe(15);
    expect(measureFeet(3, NaN)).toBe(15);
  });
});

describe("radiusCells", () => {
  it("covers only the starting cell for a radius of zero", () => {
    expect(radiusCells(3, 3, 0, 10, 10)).toEqual([{ x: 3, y: 3 }]);
  });
  it("covers (2r+1) x (2r+1) cells in the open", () => {
    const cells = radiusCells(5, 5, 2, 12, 12);
    expect(cells).toHaveLength(25);
    for (const c of cells) expect(measureSquares(5, 5, c.x, c.y)).toBeLessThanOrEqual(2);
  });
  it("is cut off at the map's edge and corner", () => {
    const edge = radiusCells(0, 4, 2, 10, 10);
    expect(edge.every((c) => c.x >= 0 && c.y >= 0)).toBe(true);
    expect(edge).toHaveLength(3 * 5);
    expect(radiusCells(0, 0, 2, 10, 10)).toHaveLength(9);
    const far = radiusCells(9, 9, 3, 10, 10);
    expect(far.every((c) => c.x <= 9 && c.y <= 9)).toBe(true);
    expect(far).toHaveLength(16);
  });
  it("lists only the cells that exist on a small map", () => {
    expect(radiusCells(1, 1, 5, 3, 3)).toHaveLength(9);
  });
});
