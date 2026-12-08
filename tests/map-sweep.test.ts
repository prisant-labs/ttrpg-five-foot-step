import { describe, expect, it } from "vitest";
import { CATALOG_BY_ID, Generators, SETTINGS, buildNav, canStand, locateObject, roundTripOk, type GenOptions, type GridMap } from "../src/core";

/**
 * Map sweep: generate many maps and check the rules every generated map should follow.
 *
 * The fingerprint test pins what a few seeds produce. It cannot tell whether an unpinned seed or size gives a
 * broken map. This sweep generates every setting at every level count it offers, at ten sizes from 5 by 5
 * (the smallest the New map dialog allows) to 60 by 60, with three seeds, and checks each map.
 *
 * Some rules fail today. Those failures are listed in tests/sweep/known-failures.txt, one line per broken map.
 * The test compares today's list with that file, so it fails in both directions:
 * - a NEW line means a change broke a map that used to be fine;
 * - a MISSING line means a bug was fixed, and the file should shrink to lock the fix in.
 * After reading the diff, update the file with `npm run sweep:update` and commit it. Never update it just to
 * make a new failure go away.
 *
 * Rules that hold for every map today are asserted directly, so they cannot be waved through by an update.
 */

const SEEDS = ["sweep-a", "sweep-b", "sweep-c"];
const SIZES: [number, number][] = [[5, 5], [6, 6], [7, 7], [8, 8], [12, 12], [20, 20], [30, 30], [60, 60], [40, 12], [9, 30]];

type Case = { key: string; settingId: string; seed: string; opts: GenOptions };

function cases(settingId: string): Case[] {
  const out: Case[] = [];
  for (const levels of Generators.levelChoices(settingId)) for (const [width, height] of SIZES) for (const seed of SEEDS)
    out.push({ key: `${settingId} | levels ${levels} | ${width}x${height} | ${seed}`, settingId, seed, opts: { levels, width, height } });
  // The density and hazard options, at the default size and level count.
  for (const [density, hazards] of [["sparse", "none"], ["busy", "many"]] as const)
    out.push({ key: `${settingId} | ${density} ${hazards} | default size | ${SEEDS[0]}`, settingId, seed: SEEDS[0], opts: { levels: Generators.defaultLevels(settingId), density, hazards } });
  return out;
}

/** Rules that fail today on some maps. Each returns a problem description, or null when the map is fine. */
function softProblems(m: GridMap, opts: GenOptions): string[] {
  const out: string[] = [];
  if (opts.levels !== undefined && m.levels.length !== opts.levels) out.push(`level count: asked for ${opts.levels}, got ${m.levels.length}`);
  const starts = m.levels.flatMap((L) => L.objects.filter((o) => o.typeId === "player_start").map((o) => ({ L, o })));
  if (starts.length !== 1) out.push(`player start: expected 1, got ${starts.length}`);
  else { const { L, o } = starts[0]; if (!canStand(buildNav(L), o.x + 0.5, o.y + 0.5)) out.push("player start: cannot stand there"); }
  const off: Record<string, number> = {};
  for (const L of m.levels) for (const o of L.objects) if (o.typeId !== "gangplank" && !L.cells[o.y]?.[o.x]) off[o.typeId] = (off[o.typeId] || 0) + 1;
  for (const [t, n] of Object.entries(off)) out.push(`object off the floor: ${t} x${n}`);
  return out;
}

/** Rules every generated map follows today. A failure here is a plain test failure, never a known-failure line. */
function hardCheck(m: GridMap, key: string) {
  expect(roundTripOk(m), key + ": save and load give the same map").toBe(true);
  for (const L of m.levels) {
    expect([L.width, L.height], key + ": every level has the same size").toEqual([m.levels[0].width, m.levels[0].height]);
    expect(L.cells.length === L.height && L.cells.every((r) => r.length === L.width), key + ": cell grid matches the level size").toBe(true);
    for (const e of L.edges) {
      expect(e.side === "n" || e.side === "w", key + ": walls and doors sit on n or w edges").toBe(true);
      expect(e.x >= 0 && e.y >= 0 && e.x <= L.width && e.y <= L.height, key + ": edge inside the level").toBe(true);
    }
    for (const o of L.objects) {
      expect(CATALOG_BY_ID[o.typeId], key + ": known object " + o.typeId).toBeTruthy();
      // Unlinked connectors are allowed (a single-level dungeon still draws its stairs down), but a link must be real and point back.
      if (!o.props.linkedObjectId) continue;
      const other = locateObject(m, o.props.linkedObjectId);
      expect(other, key + ": " + o.typeId + " links to an object that exists").not.toBeNull();
      expect(other!.object.props.linkedObjectId, key + ": " + o.typeId + " is linked both ways").toBe(o.id);
    }
  }
}

const found: string[] = [];

describe("map sweep", () => {
  for (const s of SETTINGS) {
    it(`${s.settingId}: every case generates a map that keeps the rules`, () => {
      for (const c of cases(s.settingId)) {
        let m: GridMap;
        try { m = Generators.newMap(c.settingId, c.seed, c.opts); }
        // Only the error type is recorded: the message text comes from the JavaScript engine and can change with the Node version.
        catch (e) { found.push(`${c.key} | crashes: ${(e as Error).name}`); continue; }
        hardCheck(m, c.key);
        for (const p of softProblems(m, c.opts)) found.push(`${c.key} | ${p}`);
      }
    });
  }

  it("the list of known failures matches tests/sweep/known-failures.txt", async () => {
    const header = [
      "# Generated maps that break a rule today, one line per problem.",
      "# Written by tests/map-sweep.test.ts. Update with `npm run sweep:update` only after reading the diff.",
      "# A new line is a regression. A removed line is a fix.",
    ];
    await expect([...header, ...found.sort()].join("\n") + "\n").toMatchFileSnapshot("./sweep/known-failures.txt");
  });
});
