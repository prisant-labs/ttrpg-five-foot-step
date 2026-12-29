import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCell, makeMap, makeObject } from "../src/core";
import type { Level, MapObject } from "../src/core/types";
import { Render2D } from "../src/editor/render2d";

// A map with very many labels made the editor stand still, because each label was weighed against every piece on the level. These tests hold the two sides of the repair:
// the labels keep the places they had (a fingerprint of every place, taken from the code before the change), and the placing looks at few boxes (counted, not timed).

/** A canvas that draws nothing and writes down where each text goes. The width of a letter is made up, the same for every run. */
function fakeContext(out?: string[]) {
  const known: Record<string, unknown> = { measureText: (t: string) => ({ width: t.length * 6.5 }) };
  if (out) known.fillText = (t: string, x: number, y: number) => { out.push(t + "@" + x.toFixed(4) + "," + y.toFixed(4)); };
  return new Proxy(known, { get: (o, k: string) => (k in o ? o[k] : () => {}), set: (o, k: string, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
}
beforeEach(() => { vi.stubGlobal("document", { createElement: () => ({ getContext: () => fakeContext() }) }); });
afterEach(() => { vi.unstubAllGlobals(); });

/** Numbers in [0, 1) from a seed, the same on every machine. */
const stream = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

/** A level of `size` squares a side with `n` pieces, every `every`th of them labelled. Some are creatures, some are larger than a square, and many share a square. */
function crowded(size: number, n: number, every: number, seed: number, stacked = false) {
  const map = makeMap({ settingId: "dungeon", width: size, height: size }), level: Level = map.levels[0], r = stream(seed);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) level.cells[y][x] = makeCell("stone");
  const kinds = ["rug", "barrel", "crate", "goblin", "ogre", "table"];
  for (let i = 0; i < n; i++) {
    const labelled = i % every === 0, kind = kinds[Math.floor(r() * kinds.length)];
    const x = stacked ? size >> 1 : Math.floor(r() * (size - 3)), y = stacked ? size >> 1 : Math.floor(r() * (size - 3));
    const o: MapObject = makeObject(stacked && !labelled ? "rug" : kind, x, y);
    if (i % 41 === 5) { o.w = 1 + (i % 7); o.h = 2 + (i % 9); o.rotation = (i % 4) * 90; } // some pieces are much taller or wider than the rest
    o.id = "o" + i; o.props = { ...o.props, label: labelled ? "Piece " + i + " ".repeat(Math.floor(r() * 3)) + "x".repeat(Math.floor(r() * (i % 61 === 0 ? 300 : 9))) : "" };
    level.objects.push(o);
  }
  return { map, level };
}

interface Extra { whole?: boolean; wholeTokens?: boolean; bandX?: number; bandY?: number }
/** The labels that one drawing of the overlay writes. */
function labels(m: ReturnType<typeof crowded>, styleId: string, pxPerCell: number, originX: number, originY: number, W: number, H: number, extra: Extra = {}) {
  const out: string[] = [];
  Render2D.drawOverlay(fakeContext(out), W, H, { map: m.map, level: m.level, pxPerCell, originX, originY, dpr: 1, styleId, showGrid: true, overlay: {}, ...extra });
  return out;
}

/** Every label that the maps write in the four styles, at three zooms, panned, in a picture file and on paper. */
function everyDrawing(maps: ReturnType<typeof crowded>[], moreThan: number) {
  const all: string[] = [];
  for (const m of maps) for (const style of ["tactical", "parchment", "painted", "print"]) {
    const n = m.level.width;
    for (const z of [16, 40, 71.5]) {
      all.push(...labels(m, style, z, 30, 20, 4000, 4000));
      all.push(...labels(m, style, z, -z * 4, -z * 5, 700, 500)); // panned: the labels off the screen are placed and not written
    }
    all.push(...labels(m, style, 40, 0, 0, n * 40, n * 40, { wholeTokens: true }));
    all.push(...labels(m, style, 40, 20, 20, n * 40 + 40, n * 40 + 40, { whole: true, bandX: 0.5, bandY: 0.5 }));
  }
  expect(all.length).toBeGreaterThan(moreThan);
  return createHash("sha256").update(all.join("\n")).digest("hex");
}

describe("the places of the labels", () => {
  // If a change to the label rules is intended, look at the new places on screen, then put the received fingerprint below.
  it("are the places they had before the placing was made faster", () => {
    const maps = [crowded(12, 90, 2, 7), crowded(24, 400, 3, 11), crowded(9, 60, 1, 5), crowded(16, 300, 6, 3, true)];
    expect(everyDrawing(maps, 5000)).toBe("46afc3a235c95a92d363e316620481187d726f353b2c241517e3a489f73906c9");
  });
  // The pieces are grouped only above 40 labels. These maps have 10, 37, 38 and 40 labels, which are not grouped, and 41 in a heap, which are.
  it("are the same places with few labels, and on both sides of the number where the pieces are grouped", () => {
    const maps = [crowded(12, 90, 9, 7), crowded(24, 400, 11, 11), crowded(16, 300, 8, 3, true), crowded(16, 400, 10, 13), crowded(16, 410, 10, 17, true)];
    expect(maps.map((m) => m.level.objects.filter((o) => o.props.label).length)).toEqual([10, 37, 38, 40, 41]);
    expect(everyDrawing(maps, 4000)).toBe("4c26ff85f05f1bdff703823c5d0ef3afda3577d5654202f5556886dacf49a65b");
  });
});

describe("the work of placing the labels", () => {
  /** A level with 500 labelled pieces among 10,000, the most a map link may hold (map-link.ts). */
  function atTheLimit(size: number, stacked: boolean) {
    const m = crowded(size, 10000, 20, 3, stacked);
    for (const o of m.level.objects) { o.w = 1; o.h = 1; if (o.props.label) o.props.label = "Piece " + o.id; }
    return m;
  }
  const looks = (m: ReturnType<typeof crowded>, px: number) => { expect(labels(m, "tactical", px, 0, 0, 1400, 900).length).toBeGreaterThan(0); return Render2D.labelLooks(); };

  // Before the change every one of the 500 labels was weighed against all 10,000 pieces, at least 5,000,000 looks, and again for each place it tried.
  // The two bounds lie just above the counts of today, and below the counts that come out when a losing place is weighed to its end.
  it("looks at few boxes when pieces lie in a heap", () => {
    expect(looks(atTheLimit(20, true), 40)).toBeLessThan(900000); // most of these are looks at the other labels, which lie on one another
  });
  it("looks at few boxes when pieces lie all over a large level", () => {
    expect(looks(atTheLimit(150, false), 40)).toBeLessThan(101000);
  });

  /** How many entries one drawing puts in a Map. Only the grouping of the pieces does that here. */
  function entries(m: ReturnType<typeof crowded>) {
    const set = Map.prototype.set;
    let n = 0;
    Map.prototype.set = function (key, value) { n++; return set.call(this, key, value); };
    try { labels(m, "tactical", 40, 0, 0, 4000, 4000); } finally { Map.prototype.set = set; }
    return n;
  }
  it("groups the pieces only when there are more than a few dozen labels", () => {
    expect(entries(crowded(100, 10000, 2000, 3))).toBe(0); // 5 labels
    expect(entries(crowded(100, 400, 10, 3))).toBe(0); // 40 labels
    expect(entries(crowded(100, 410, 10, 3))).toBeGreaterThan(300); // 41 labels
  });
  it("does not measure any piece on a level without labels", () => {
    const m = crowded(100, 1000, 1, 3);
    let reads = 0;
    for (const o of m.level.objects) { const x = o.x; o.props.label = ""; Object.defineProperty(o, "x", { get: () => { reads++; return x; } }); }
    expect(labels(m, "tactical", 40, 0, 0, 4000, 4000)).toEqual([]);
    expect(reads).toBe(0);
  });
});
