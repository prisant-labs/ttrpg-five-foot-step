// The rules that every generated town must keep, checked on the town's own file and on what the town core makes of it. Nothing here comes from
// src/town/generate/: a rule that used the generator's own idea of a road or a shore would only prove that the generator agrees with itself.
import { OBJECTS, ROADS, WALLS, buildScene, loadTown, outlineOf, saveTown } from "../../../src/town/core";
import type { AreaShape, Point, Scene, TownDocument } from "../../../src/town/core";
import { corners, nearest, rectsOverlap, segCross, toWorld } from "../../../src/town/core/geometry";

/** The fields that version 1 of the town file has. A generated town may hold nothing else, or an editor could not change it. */
const FIELDS: Record<string, string[]> = {
  roads: ["id", "kind", "line", "width", "crossing"], waters: ["id", "op", "line", "width", "closed"], buildings: ["id", "kind", "x", "y", "length", "depth", "angle", "roof", "storeys", "door"],
  woods: ["id", "shape", "op", "conifer"], fields: ["id", "shape", "crop", "edge", "rows"], walls: ["id", "kind", "line"], objects: ["id", "kind", "x", "y", "angle", "scale", "colour"], names: ["id", "text", "of", "x", "y"], traces: [],
};
const AFLOAT = new Set(["rowing-boat", "fishing-boat", "barge", "landing", "water-wheel", "weir"]);

/** Points all over a rectangle, about `step` feet apart, its corners included. */
function spots(b: { x: number; y: number; length: number; depth: number; angle: number }, step: number): Point[] {
  const nu = Math.max(1, Math.ceil(b.length / step)), nv = Math.max(1, Math.ceil(b.depth / step)), out: Point[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push(toWorld(b, (i / nu - 0.5) * b.length, (j / nv - 0.5) * b.depth));
  return out;
}

export interface Checked { doc: TownDocument; scene: Scene; problems: string[] }

/** Opens the file of a generated town and lists every rule it breaks. An empty list is a good town. */
export function checkTown(text: string): Checked {
  const doc = loadTown(text), problems: string[] = [], say = (rule: string, what: string) => problems.push(`${rule}: ${what}`), [W, H] = doc.size;
  if (saveTown(doc) !== text) say("round trip", "saving the opened town gives another text");
  for (const [list, known] of Object.entries(FIELDS)) for (const o of doc[list as "roads"]) for (const k of Object.keys(o)) if (!known.includes(k)) say("known fields", `${o.id} has a field ${k}`);
  const scene = buildScene(doc), { water, roads } = scene;

  // ---- inside the edges. Roads, water and woods may run off the map, but not far; everything else lies on it ----
  const onMap = (p: Point, far = 0) => p[0] >= -far && p[1] >= -far && p[0] <= W + far && p[1] <= H + far;
  for (const b of doc.buildings) if (!corners(b).every((p) => onMap(p))) say("inside the edges", b.id);
  for (const o of doc.objects) if (!onMap([o.x, o.y])) say("inside the edges", o.id);
  for (const f of doc.fields) { if (f.shape.type === "brush") say("a field has an outline", f.id); else if (!outlineOf(f.shape as AreaShape).every((p) => onMap(p))) say("inside the edges", f.id); }
  for (const w of doc.walls) if (!w.line.every((p) => onMap(p))) say("inside the edges", w.id);
  for (const n of doc.names) if (n.of === undefined && !onMap([n.x!, n.y!])) say("inside the edges", n.id);
  for (const r of doc.roads) if (!r.line.every((p) => onMap(p, 170))) say("inside the edges", r.id);
  for (const w of doc.waters) if (!w.line.every((p) => onMap(p, 320))) say("inside the edges", w.id);

  // ---- no building in water, on a road, on a square, on a wall or on another building ----
  doc.buildings.forEach((b, i) => {
    for (const o of doc.buildings.slice(i + 1)) if (rectsOverlap(b, o)) say("no overlaps", `${b.id} stands on ${o.id}`);
    const all = spots(b, 2);
    if (all.some(([x, y]) => scene.depth(x, y) > 0)) say("no building in water", b.id);
    if (all.some(([x, y]) => scene.onRoad(x, y))) say("no building on a road or a square", b.id);
    for (const w of doc.walls) if (all.some(([x, y]) => nearest(w.line, x, y).d < WALLS[w.kind].width / 2)) say("no building on a wall", b.id);
  });
  for (const o of doc.objects) {
    if (scene.buildings.some((b) => Math.abs(b.x - o.x) < 40 && Math.abs(b.y - o.y) < 40 && scene.builtAt(o.x, o.y, 0)?.id === b.id)) say("nothing inside a building", `${o.id} (${o.kind})`);
    if (!AFLOAT.has(o.kind) && scene.depth(o.x, o.y) > 0) say("only boats and stages in the water", `${o.id} (${o.kind})`);
    if (!OBJECTS[o.kind]) say("known objects", o.kind);
  }
  // ---- fields: not on a road, under a house or in the water (a green may have its pond in it) ----
  for (const f of [...scene.fields]) {
    const [x0, y0, x1, y1] = f.box; let road = 0, wet = 0, built = 0;
    for (let x = x0 + 3; x < x1; x += 7) for (let y = y0 + 3; y < y1; y += 7) { if (!inside(f.area, x, y)) continue; if (scene.roadDist(x, y) < 0) road++; if (scene.depth(x, y) > 1) wet++; if (scene.builtAt(x, y)) built++; }
    if (road) say("no field on a road", f.id); if (built) say("no field under a building", f.id); if (wet && f.crop !== "meadow") say("no field in water", f.id);
  }

  // ---- a bridge or a ford wherever a road meets water ----
  for (const c of scene.crossings) if (c.kind === "landing") say("a road does not end in water", c.road);
  for (const r of roads.roads) for (const [x, y] of r.line) if (scene.depth(x, y) > 1.5 && !scene.crossings.some((c) => c.road === r.id && nearest(c.line, x, y).d < 2)) { say("bridges where roads meet water", r.id); break; }
  for (const c of scene.crossings) { if (c.water > 130) say("a bridge is not absurdly long", `${c.road} has ${c.water} feet`); if (c.kind === "ford" && c.water > 60) say("no ford over a deep river", c.road); }

  // ---- every road joins the main road, and every door has a way to a road ----
  const joined = new Set<string>([doc.roads[0].id]), touch = (a: (typeof roads.roads)[0], b: (typeof roads.roads)[0]) => {
    for (const [p, q] of [[a, b], [b, a]]) for (const e of [p.line[0], p.line[p.line.length - 1]]) if (nearest(q.line, e[0], e[1]).d < q.hw + 1.5) return true;
    for (let i = 4; i < a.line.length; i += 4) for (let j = 4; j < b.line.length; j += 4) if (segCross(a.line[i - 4], a.line[i], b.line[j - 4], b.line[j])) return true;
    return scene.squares.some((s) => [a, b].every((r) => r.line.some(([x, y]) => inside(s.area, x, y))));
  };
  for (let grew = true; grew; ) { grew = false; for (const r of roads.roads) if (!joined.has(r.id) && roads.roads.some((o) => joined.has(o.id) && touch(r, o))) { joined.add(r.id); grew = true; } }
  for (const r of roads.roads) if (!joined.has(r.id)) say("every road is reached from the main road", r.id);
  if (ROADS[doc.roads[0].kind].rank < 1) say("the first road is the main road", doc.roads[0].kind);
  // on foot: from the main road over roads, bridges and dry open ground, in squares of 4 feet, not through a house or a wall
  const C = 4, w = Math.ceil(W / C), h = Math.ceil(H / C), state = new Uint8Array(w * h), walk = (x: number, y: number) => scene.onRoad(x, y) || (scene.depth(x, y) < 0 && !scene.builtAt(x, y) && !doc.walls.some((l) => nearest(l.line, x, y).d < WALLS[l.kind].width / 2 && !gateAt(x, y)));
  const gateAt = (x: number, y: number) => scene.roadDist(x, y) < 3, start = roads.byId.get(doc.roads[0].id)!.line.find((p) => onMap(p, -8))!, todo = [Math.floor(start[1] / C) * w + Math.floor(start[0] / C)]; state[todo[0]] = 1;
  while (todo.length) { const k = todo.pop()!, i = k % w, j = (k - i) / w; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= w || b >= h) continue; const z = b * w + a; if (state[z]) continue; state[z] = walk((a + 0.5) * C, (b + 0.5) * C) ? 1 : 2; if (state[z] === 1) todo.push(z); } }
  for (const b of scene.buildings) {
    const i = Math.floor(b.door.outX / C), j = Math.floor(b.door.outY / C); let ok = false; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) if (state[(j + c) * w + i + a] === 1) ok = true;
    if (!ok) say("every building is reached from the main road", b.id);
const far = Math.min(...roads.roads.map((r) => nearest(r.line, b.door.outX, b.door.outY).d - r.hw), ...scene.squares.map((q) => near(q.area, b.door.outX, b.door.outY)));
    const yard = ["barn", "shed", "granary"].includes(b.kind) && scene.buildings.some((o) => o.use === "house" && Math.hypot(o.x - b.x, o.y - b.y) < 70); // a barn stands in its farm's yard
    if (far > 80 && !yard && !["tower", "ruin"].includes(b.kind)) say("every building stands near a road", b.id);
  }

  // ---- names ----
  const texts = doc.names.map((n) => n.text); if (new Set(texts).size !== texts.length) say("no name comes twice", texts.filter((t, i) => texts.indexOf(t) !== i).join(", "));
  if (!doc.name) say("the town has a name", "none");
  return { doc, scene, problems };
}
function inside(p: Point[], x: number, y: number) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
const near = (area: Point[], x: number, y: number) => nearest(area.concat([area[0]]), x, y).d;
