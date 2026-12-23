import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { buildScene, heightOf } from "../../src/town/core";
import type { Scene, TownDocument } from "../../src/town/core";
import { openSample } from "./helpers";
import { fords, greens } from "./odd-towns";

/**
 * Pinned looks of a town.
 *
 * A town file holds only what was drawn. The trees, chimneys, shrubs, footpaths, road lines, wall runs and shores are worked out from it each time
 * the town is opened, so a change to that code changes every saved town. This test hashes what the scene works out for the sample town and two odd
 * towns, and compares it with fingerprints.json. A change fails with the part and the town named.
 *
 * The file is also frozen by a literal SHA-256, as tests/fingerprints.test.ts freezes the battle maps, so `vitest -u` alone cannot rewrite it.
 * When a change of looks is INTENDED and the owner asked for it: comment out the freeze line, run `npx vitest run tests/town/fingerprints.test.ts -u`,
 * read the diff of fingerprints.json, paste the new SHA-256 of that file over FROZEN_SHA256, restore the line, and add a CHANGELOG line.
 */
const FROZEN_SHA256 = "b3cce9ef7724d405e37dce82d00edaa4ae3d552646a368881ca9408688e89847";

/** Numbers to a hundredth of a foot, so that the last bits of a sine can never matter. */
const text = (value: unknown): string => JSON.stringify(value, (_, v: unknown) => (typeof v === "number" ? Math.round(v * 100) / 100 : v));

/** Each part of what the scene works out, as a list: one row for each thing, in the order it is drawn. */
function parts(scene: Scene): Record<string, unknown[]> {
  const spots: [number, number][] = [];
  for (let x = 5; x < scene.size[0]; x += 23) for (let y = 7; y < scene.size[1]; y += 23) spots.push([x, y]);
  const water = scene.water;
  return {
    trees: scene.trees.map((t) => [t.id, t.x, t.y, t.r, t.kind, t.v, t.wood, t.lit]),
    shrubs: scene.shrubs.map((s) => [s.id, s.x, s.y, s.r]),
    chimneys: scene.buildings.map((b) => [b.id, b.chimney]),
    buildings: scene.buildings.map((b) => [b.id, b.use, b.corners, b.ridge, b.door, b.height, heightOf(b, b.use)]),
    shadows: [...scene.over].map(([id, o]) => [id, o.list.map((b) => b.id)]),
    footpaths: scene.paths.map((p) => [p.id, p.pts, p.w, p.spot]),
    roads: scene.roads.order.map((r) => [r.id, r.level, r.line, r.half, r.ends]),
    kerbs: scene.roads.order.map((r) => [r.id, r.side(r.hw * 0.3, false), r.side(r.hw - 0.5, true)]),
    crossings: scene.crossings.map((c) => [c.id, c.kind, c.line, c.half, c.water, c.flow]),
    walls: scene.walls.map((w) => [w.id, w.kind, w.width, w.height, w.whole, w.runs, w.gates]),
    fields: [...scene.fields, ...scene.squares].map((f) => [f.id, f.crop, f.rows, f.edge, f.area, f.rims]),
    water: water.bodies.map((b) => [b.id, b.outer, b.islands, b.strokes]),
    depth: spots.map(([x, y]) => [water.depth(x, y), water.flow(x, y)]),
    "road distance": spots.map(([x, y]) => scene.roadDist(x, y)),
    objects: scene.objects.map((o) => [o.id, o.kind, o.x, o.y, o.angle, o.length, o.depth, o.height, o.colour]),
  };
}

const TOWNS: [string, () => TownDocument][] = [["larkweir", openSample], ["fords", fords], ["greens", greens]];

describe("the looks of a town", () => {
  const scenes = new Map(TOWNS.map(([name, open]) => [name, buildScene(open())]));

  it("uses every part of the scene, so that no fingerprint is of an empty list", () => {
    for (const [part, rows] of Object.entries(parts(scenes.get("fords")!))) if (["crossings", "walls", "roads", "water"].includes(part)) expect(rows.length, part).toBeGreaterThan(0);
    for (const [part, rows] of Object.entries(parts(scenes.get("greens")!))) if (part !== "crossings") expect(rows.length, part).toBeGreaterThan(0);
    const f = scenes.get("fords")!, g = scenes.get("greens")!;
    expect(new Set(f.crossings.map((c) => c.kind))).toEqual(new Set(["stone", "timber", "ford", "landing"]));
    expect(f.water.bodies.some((b) => b.islands.length > 0)).toBe(true);
    expect(f.walls.some((w) => w.gates.length > 0)).toBe(true);
    expect(new Set(g.trees.map((t) => t.kind))).toEqual(new Set(["broadleaf", "conifer", "fruit", "willow", "shrub"]));
    expect(g.trees.some((t) => t.id.startsWith("apples:"))).toBe(true);
    expect(g.shrubs.length).toBeGreaterThan(0);
  });

  it("is what it was when fingerprints.json was written", async () => {
    const lines: string[] = [];
    for (const [name, scene] of scenes)
      for (const [part, rows] of Object.entries(parts(scene)))
        lines.push(`  ${JSON.stringify(`${name} | ${part}`)}: ${JSON.stringify(`${rows.length} rows, ${createHash("sha256").update(text(rows)).digest("hex").slice(0, 16)}`)}`);
    const file = `{\n${lines.join(",\n")}\n}\n`;
    expect(createHash("sha256").update(file).digest("hex"), "the looks of a town changed: see the comment at the top of this file").toBe(FROZEN_SHA256);
    await expect(file).toMatchFileSnapshot("./fingerprints.json");
  });
});
