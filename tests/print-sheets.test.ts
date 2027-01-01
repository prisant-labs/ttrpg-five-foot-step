import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { Generators, effSize, makeCell, makeLevel, makeObject } from "../src/core";
import type { Level } from "../src/core/types";
import { fewerPagesOrientation, labelBoxes, pagesToPrint, planPages, printExtra, type PrintPlan, type PrintRect } from "../src/editor/print-map";
import { Render2D } from "../src/editor/render2d";

/**
 * Which sheets of a one-inch print are left out (issue #33). A sheet goes only when the sheets that do print show everything it would.
 * What a level shows is worked out here on its own, in dots (300 to a square): every square with floor or an object on it, every wall and door, and every label where the look really puts it.
 * Seeds: fixed in CI, new on each local run; FC_SEED=<seed> replays one.
 */
const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261223 : Math.floor(Math.random() * 2 ** 31);
const D = 300, WIDE = 40; // a letter of the stand-in canvas below, about as wide as a real one of a label
interface Thing { what: string; x0: number; y0: number; x1: number; y1: number }

/** A canvas that draws nothing and tells the tested code, and this file, where text goes. */
const fakeContext = () => new Proxy({ measureText: (t: string) => ({ width: t.length * WIDE }) } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : () => {}) });
beforeEach(() => { vi.stubGlobal("document", { createElement: () => ({ getContext: fakeContext }) }); });
afterEach(() => { vi.unstubAllGlobals(); });
const mapOf = (level: Level) => ({ settingId: "dungeon", gridFeetPerCell: 5, levels: [level] });

/** Everything the level shows, in dots of the map area. */
function shown(level: Level, plan: PrintPlan, look: string): Thing[] {
  const ex = Math.round(plan.extraX * D), ey = Math.round(plan.extraY * D), out: Thing[] = [], floor = (x: number, y: number) => !!(level.cells[y] && level.cells[y][x]);
  const add = (what: string, x0: number, y0: number, x1: number, y1: number) => { out.push({ what, x0: ex + x0 * D, y0: ey + y0 * D, x1: ex + x1 * D, y1: ey + y1 * D }); };
  for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) if (floor(x, y)) {
    add("square " + x + "," + y, x, y, x + 1, y + 1);
    // Floor beside empty space has a wall there, drawn or not. Its outer half is thinner than a tenth of a square.
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) if (!floor(x + dx, y + dy)) { const wx = x + (dx > 0 ? 1 : 0), wy = y + (dy > 0 ? 1 : 0); if (dx) add("wall beside " + x + "," + y, wx - 0.1, y, wx + 0.1, y + 1); else add("wall beside " + x + "," + y, x, wy - 0.1, x + 1, wy + 0.1); }
  }
  for (const o of level.objects) { const [w, h] = effSize(o); add(o.typeId, o.x, o.y, o.x + w, o.y + h); }
  // An open door swings down from a north edge, and left from a west one.
  for (const e of level.edges) if (e.side === "n") add("edge", e.x, e.y - 0.1, e.x + 1, e.y + (e.state === "open" ? 0.76 : 0.1)); else add("edge", e.x - (e.state === "open" ? 0.76 : 0.1), e.y, e.x + 0.1, e.y + 1);
  const c = fakeContext(); c.fillText = (t: string, x: number, y: number) => { out.push({ what: "label " + t, x0: x - t.length * WIDE / 2, x1: x + t.length * WIDE / 2, y0: y - 39, y1: y + 39 }); };
  Render2D.drawOverlay(c as unknown as CanvasRenderingContext2D, plan.mapW * D, plan.mapH * D, { map: mapOf(level), level, pxPerCell: D, originX: ex, originY: ey, dpr: 7.5, styleId: look, showGrid: true, overlay: {}, ...{ bandX: plan.extraX, bandY: plan.extraY, whole: true } });
  return out;
}
/** The part of a thing that a sheet shows, or null. Under half a dot is nothing. */
function cut(t: Thing, m: PrintRect): Omit<Thing, "what"> | null {
  const r = { x0: Math.max(t.x0, m.x0 * D), y0: Math.max(t.y0, m.y0 * D), x1: Math.min(t.x1, m.x1 * D), y1: Math.min(t.y1, m.y1 * D) };
  return r.x1 - r.x0 > 0.5 && r.y1 - r.y0 > 0.5 ? r : null;
}
const inside = (r: Omit<Thing, "what">, m: PrintRect) => r.x0 >= m.x0 * D - 0.01 && r.y0 >= m.y0 * D - 0.01 && r.x1 <= m.x1 * D + 0.01 && r.y1 <= m.y1 * D + 0.01;
const sheets = (level: Level, plan: PrintPlan, look: string) => pagesToPrint(level, plan, labelBoxes(mapOf(level), level, plan, look));
/** Whatever a sheet of the plan shows of a thing, one printed sheet shows as much of it. So all of it prints, and what fits on one sheet is still whole on one. */
function lost(level: Level, plan: PrintPlan, look: string): string[] {
  const print = sheets(level, plan, look), out: string[] = [];
  for (const t of shown(level, plan, look)) for (const p of plan.pages) { const part = cut(t, p.map); if (part && !print.some((q) => inside(part, q.map))) out.push(t.what + " on " + p.label); }
  return out;
}
/** The printed sheets that show, of each thing, only what one other printed sheet shows as well. */
function wasted(level: Level, plan: PrintPlan, look: string): string[] {
  const print = sheets(level, plan, look), all = shown(level, plan, look).map((t) => ({ ...t, x0: t.x0 - 45, y0: t.y0 - 45, x1: t.x1 + 45, y1: t.y1 + 45 })); // 0.15 square: the reach of a wall's halo and of a creature's ring
  return print.filter((p) => !all.some((t) => { const part = cut(t, p.map); return part && !print.some((q) => q !== p && inside(part, q.map)); })).map((p) => p.label);
}

const LOOKS = ["print", "tactical", "painted", "parchment", "inkwash"];
const paperOf = { paper: fc.constantFrom("letter" as const, "a4" as const), orientation: fc.constantFrom("portrait" as const, "landscape" as const), margin: fc.double({ min: 0.4, max: 2, noNaN: true }), overlap: fc.oneof(fc.constantFrom(0, 0.1, 0.25, 0.5), fc.double({ min: 0, max: 2, noNaN: true })), look: fc.constantFrom(...LOOKS) };
/** Levels with a few rooms, lone walls, open doors and objects, most of them labelled. */
const drawn = fc.record({
  width: fc.integer({ min: 1, max: 36 }), height: fc.integer({ min: 1, max: 36 }), ...paperOf,
  rooms: fc.array(fc.tuple(fc.nat(35), fc.nat(35), fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 })), { maxLength: 5 }),
  edges: fc.array(fc.tuple(fc.nat(35), fc.nat(35), fc.constantFrom("n" as const, "w" as const), fc.boolean()), { maxLength: 6 }),
  objects: fc.array(fc.tuple(fc.nat(35), fc.nat(35), fc.constantFrom("goblin", "chest", "ogre", "table"), fc.constantFrom("", "Goblin 3", "The missing crown", "Hargulka, chief of the Broken Tooth")), { maxLength: 6 }),
});
function build(i: typeof drawn extends fc.Arbitrary<infer T> ? T : never): Level {
  const L = makeLevel({ width: i.width, height: i.height });
  for (const [rx, ry, w, h] of i.rooms) for (let y = ry; y < Math.min(L.height, ry + h); y++) for (let x = rx; x < Math.min(L.width, rx + w); x++) L.cells[y][x] = makeCell("stone");
  for (const [x, y, side, open] of i.edges) if (x < L.width && y < L.height && !L.edges.some((e) => e.x === x && e.y === y && e.side === side)) L.edges.push({ x, y, side, type: open ? "door" : "wall", state: open ? "open" : null, variant: open ? "wood" : null });
  for (const [x, y, type, label] of i.objects) { const o = makeObject(type, x, y); if (x + o.w <= L.width && y + o.h <= L.height) { o.props.label = label; L.objects.push(o); } }
  return L;
}
const planOf = (level: Level, i: { paper: "letter" | "a4"; orientation: "portrait" | "landscape"; margin: number; overlap: number; look: string }) => planPages({ width: level.width, height: level.height, extra: printExtra(i.look), paper: i.paper, orientation: i.orientation, margin: i.margin, overlap: i.overlap });
async function run<T>(arb: fc.Arbitrary<T>, predicate: (v: T) => void, numRuns: number) {
  try { await fc.assert(fc.property(arb, (v) => { predicate(v); }), { seed: SEED, numRuns }); } catch (e) { throw new Error((e as Error).message + "\nReplay: FC_SEED=" + SEED + " npx vitest run tests/print-sheets.test.ts"); }
}

describe("leaving sheets out of a one-inch print", () => {
  it("leaves out nothing that no printed sheet shows: squares, walls, doors, objects and labels, for many levels, papers, margins and overlaps", async () => {
    await run(drawn, (i) => { const L = build(i); expect(lost(L, planOf(L, i), i.look)).toEqual([]); }, 400);
  });
  it("prints no sheet that shows only what another printed sheet shows", async () => {
    await run(drawn, (i) => { const L = build(i); expect(wasted(L, planOf(L, i), i.look)).toEqual([]); }, 400);
  });
  it("the same for generated maps", async () => {
    const maps = fc.record({ setting: fc.constantFrom("dungeon", "crypt", "cave", "castle", "town", "tower", "sewers", "forest"), seed: fc.integer({ min: 1, max: 1e6 }), size: fc.integer({ min: 15, max: 40 }), ...paperOf });
    await run(maps, (i) => { const L = Generators.newMap(i.setting, "sheets " + i.seed, { levels: 1, width: i.size, height: i.size }).levels[0], p = planOf(L, i); expect([lost(L, p, i.look), wasted(L, p, i.look)]).toEqual([[], []]); }, 40);
  });
  it("the dungeon of the trial evening (seed second, 30 by 30, every option as it starts) prints 12 sheets of 20, not 17", () => {
    const L = Generators.newMap("dungeon", "second", { levels: 1, width: 30, height: 30 }).levels[0], input = { width: 30, height: 30, extra: printExtra("print"), paper: "letter" as const, margin: 0.4, overlap: 0.5 };
    const p = planPages({ ...input, orientation: fewerPagesOrientation(input) });
    expect([p.pages.length, sheets(L, p, "print").length]).toEqual([20, 12]);
  });
  it("a name that hangs over onto a sheet with nothing else on it prints there", () => {
    const L = makeLevel({ width: 20, height: 5 }); L.cells[2][7] = makeCell("stone");
    const o = makeObject("goblin", 7, 2), input = { width: 20, height: 5, extra: 0.15, paper: "letter" as const, orientation: "portrait" as const, margin: 0.4, overlap: 0.5 }, p = planPages(input);
    L.objects.push(o);
    const labels = () => sheets(L, p, "print").map((q) => q.label).join();
    expect(labels()).toBe("A1,A2"); // square 7 lies across the end of sheet A1
    L.cells[2][7] = null; L.cells[2][6] = makeCell("stone"); o.x = 6;
    expect(labels()).toBe("A1");
    o.props.label = "Hargulka, chief of the Broken Tooth";
    expect(labels()).toBe("A1,A2");
  });
});
