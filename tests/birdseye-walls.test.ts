import { describe, expect, it } from "vitest";
import { T } from "../src/birdseye/data";
import { wallEnd } from "../src/birdseye/walls";

// Where the pieces of wall end at a joint in the Bird's-eye page (issue #179): no two may overlap, or their faces flicker while the DM zooms, and none may leave a gap.
type Edge = { x: number; y: number; side: string };
const key = (e: Edge) => e.x + "," + e.y + "," + e.side;
/** A wall's floor plan as [x0, x1, y0, y1], in halves of its thickness: whole numbers, so the test compares exactly. */
const plan = (e: Edge, start: number, end: number) => (e.side === "n" ? [e.x * 20 - start, (e.x + 1) * 20 + end, e.y * 20 - 1, e.y * 20 + 1] : [e.x * 20 - 1, e.x * 20 + 1, e.y * 20 - start, (e.y + 1) * 20 + end]);
const paint = (edges: Map<string, Edge>, cut: boolean) => {
  const n = new Map<string, number>();
  for (const e of edges.values()) {
    const past = (start: boolean) => (cut ? wallEnd(edges, e, start).past / (T / 2) : 1), [x0, x1, y0, y1] = plan(e, past(true), past(false));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n.set(x + "," + y, (n.get(x + "," + y) || 0) + 1);
  }
  return n;
};
const made = (list: Edge[]) => new Map(list.map((e) => [key(e), e]));

describe("the ends of the walls at a joint", () => {
  it("leave no overlap and no gap, whichever of the four walls of a joint stand", () => {
    const four: Edge[] = [{ x: 1, y: 2, side: "n" }, { x: 2, y: 2, side: "n" }, { x: 2, y: 1, side: "w" }, { x: 2, y: 2, side: "w" }];
    for (let mask = 1; mask < 16; mask++) {
      const edges = made(four.filter((_, i) => mask & (1 << i))), cut = paint(edges, true), whole = paint(edges, false);
      expect(Math.max(...cut.values()), "overlap, joint " + mask).toBe(1);
      expect([...cut.keys()].sort(), "outline, joint " + mask).toEqual([...whole.keys()].sort());
    }
  });

  it("do so on a crowded grid too", () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = seed; const roll = () => (s = (s * 48271) % 2147483647) / 2147483647, list: Edge[] = [];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) for (const side of ["n", "w"]) if (roll() < 0.6) list.push({ x, y, side });
      const cut = paint(made(list), true), whole = paint(made(list), false);
      expect(Math.max(...cut.values())).toBe(1); expect(cut.size).toBe(whole.size);
    }
  });

  it("show the other wall's picture at a corner only", () => {
    const n = { x: 2, y: 2, side: "n" }, down = { x: 2, y: 2, side: "w" }, up = { x: 2, y: 1, side: "w" }, west = { x: 1, y: 2, side: "n" };
    expect(wallEnd(made([n, down]), n, true).face).toBe(1);
    expect(wallEnd(made([n, up]), n, true).face).toBe(2);
    expect(wallEnd(made([west, down]), west, false).face).toBe(2);
    expect(wallEnd(made([west, up]), west, false).face).toBe(1);
    for (const joint of [[n], [n, west], [n, up, down], [n, west, up, down]]) expect(wallEnd(made(joint), n, true).face).toBe(0);
  });
});
