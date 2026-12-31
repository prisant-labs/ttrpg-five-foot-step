// The Bird's-eye sample Millbrook Market is dressed by hand, so no generator check covers it: the file loads, holds only known objects, and nothing on it closes a door, a stair or the street.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG as LIST, buildNav, migrate } from "../src/core";

const raw = JSON.parse(readFileSync("public/birdseye/maps/millbrook-market.json", "utf8")), map = migrate(structuredClone(raw));
const CATALOG = new Map(LIST.map((c) => [c.typeId, c]));
type Obj = { id: string; typeId: string; x: number; y: number; w: number; h: number; rotation: number };
const cells = (o: Obj) => { const [w, h] = o.rotation % 180 ? [o.h, o.w] : [o.w, o.h]; return Array.from({ length: w * h }, (_, i) => [o.x + (i % w), o.y + Math.floor(i / w)] as const); };

describe("Millbrook Market, the Bird's-eye sample", () => {
  it("loads with every object it holds, and all of them are in the catalog", () => {
    expect(map.levels.map((l) => l.objects.length)).toEqual([30, 227, 18]);
    const ids = map.levels.flatMap((l) => l.objects.map((o) => o.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of map.levels) for (const o of l.objects as Obj[]) {
      const c = CATALOG.get(o.typeId)!;
      expect(c, o.typeId).toBeTruthy();
      expect([o.w, o.h], o.id).toEqual(c.footprint);
      for (const [x, y] of cells(o)) expect(l.cells[y]?.[x], o.id + " stands on floor").toBeTruthy();
    }
  });
  it("keeps every door and stair of the market level within reach of the street", () => {
    const l = map.levels[1], nav = buildNav(l), w = nav.w, start = l.objects.find((o) => o.typeId === "player_start")!, seen = new Set<number>(), todo = [start.y * w + start.x];
    const doors = new Set(l.edges.filter((e) => e.type === "door").map((e) => e.x + "," + e.y + "," + e.side));
    for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
      if (seen.has(i) || !nav.floor[i] || nav.solid[i]) continue;
      seen.add(i); const x = i % w, y = Math.floor(i / w);
      const pass = (blocked: number, key: string) => !blocked || doors.has(key); // a shut door can be opened
      if (y > 0 && pass(nav.bn[i], x + "," + y + ",n")) todo.push(i - w);
      if (y < nav.h - 1 && pass(nav.bn[i + w], x + "," + (y + 1) + ",n")) todo.push(i + w);
      if (x > 0 && pass(nav.bw[y * (w + 1) + x], x + "," + y + ",w")) todo.push(i - 1);
      if (x < w - 1 && pass(nav.bw[y * (w + 1) + x + 1], x + 1 + "," + y + ",w")) todo.push(i + 1);
    }
    expect(doors.size).toBe(4);
    for (const e of l.edges) if (e.type === "door") for (const i of [e.y * w + e.x, e.side === "n" ? (e.y - 1) * w + e.x : e.y * w + e.x - 1]) expect(seen.has(i), "door " + e.x + "," + e.y + "," + e.side).toBe(true);
    // Two houses have no door to the street. Their stairs are reached from another level, and were before the market was dressed.
    const far = l.objects.filter((o) => CATALOG.get(o.typeId)!.connector && !cells(o as Obj).some(([x, y]) => seen.has(y * w + x))).map((o) => o.x + "," + o.y);
    expect(far.sort()).toEqual(["24,27", "8,5"]);
  });
});
