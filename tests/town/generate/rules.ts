// The rules that every generated town must keep, checked on the town's own file and on what the town core makes of it. Nothing here comes from
// src/town/generate/: a rule that used the generator's own idea of a road or a shore would only prove that the generator agrees with itself.
import { OBJECTS, ROADS, WALLS, buildScene, loadTown, outlineOf, saveTown } from "../../../src/town/core";
import type { AreaShape, Point, Scene, TownDocument } from "../../../src/town/core";
import { corners, inRect, nearest, rectsOverlap, segCross, segDist, toWorld } from "../../../src/town/core/geometry";

/** The fields that version 1 of the town file has. A generated town may hold nothing else, or an editor could not change it. */
const FIELDS: Record<string, string[]> = {
  roads: ["id", "kind", "line", "width", "crossing"], waters: ["id", "op", "line", "width", "closed"], buildings: ["id", "kind", "x", "y", "length", "depth", "angle", "roof", "storeys", "door"],
  woods: ["id", "shape", "op", "conifer"], fields: ["id", "shape", "crop", "edge", "rows"], walls: ["id", "kind", "line"], objects: ["id", "kind", "x", "y", "angle", "scale", "colour"], names: ["id", "text", "of", "x", "y"], traces: [],
};
const AFLOAT = new Set(["rowing-boat", "fishing-boat", "barge", "landing", "water-wheel", "weir"]);

const BOATS = new Set(["rowing-boat", "fishing-boat", "barge"]), BESIDE = new Set(["standing-stone", "signpost", "milestone"]);
/** The buildings that people live in. */
export const LIVED_IN = new Set(["house", "cottage", "shop", "inn", "tavern"]);
/** The least share of the homes that a wall holds. The farms outside count as homes too. */
const HELD = 0.5;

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
  // the main road goes through the town and leaves the map at both ends, over the wide roads that carry it on
  const main = doc.roads[0], off = ([x, y]: Point) => x <= 0 || y <= 0 || x >= W || y >= H, ends = (l: Point[]) => [l[0], l[l.length - 1]];
  for (const e of ends(main.line)) if (!off(e) && !doc.roads.some((r) => r !== main && r.kind === "highway" && ends(r.line).some((a, i, both) => Math.hypot(a[0] - e[0], a[1] - e[1]) < 3 && off(both[1 - i])))) say("the main road leaves the map at both ends", `it stops at ${e.map(Math.round).join(", ")}`);
  // on foot: from the main road over roads, bridges and dry open ground, in squares of 1 foot, for a person who is 2 feet wide. Houses and walls stop them, and a road leads through a wall
  const w = Math.ceil(W), h = Math.ceil(H), shut = new Uint8Array(w * h), SIDE = 0.9, onFoot = (box: [number, number, number, number], f: (x: number, y: number) => boolean) => { for (let j = Math.max(0, Math.floor(box[1])); j < Math.min(h, Math.ceil(box[3])); j++) for (let i = Math.max(0, Math.floor(box[0])); i < Math.min(w, Math.ceil(box[2])); i++) if (!shut[j * w + i] && f(i + 0.5, j + 0.5)) shut[j * w + i] = 1; };
  if (doc.waters.length) onFoot([0, 0, W, H], (x, y) => scene.depth(x, y) > 0 && !scene.onRoad(x, y));
  for (const l of doc.walls) { const half = WALLS[l.kind].width / 2 + SIDE; for (let k = 1; k < l.line.length; k++) { const [[ax, ay], [bx, by]] = [l.line[k - 1], l.line[k]]; onFoot([Math.min(ax, bx) - half, Math.min(ay, by) - half, Math.max(ax, bx) + half, Math.max(ay, by) + half], (x, y) => segDist(x, y, ax, ay, bx, by) < half && scene.roadDist(x, y) >= 3); } }
  for (const b of doc.buildings) { const r = Math.hypot(b.length, b.depth) / 2 + 2; onFoot([b.x - r, b.y - r, b.x + r, b.y + r], (x, y) => inRect(b, x, y, SIDE)); }
  const reached = flood(shut, w, h, roads.byId.get(doc.roads[0].id)!.line.filter((p) => onMap(p, -8)).slice(0, 1));
  for (const b of scene.buildings) {
    const i = Math.floor(b.door.outX), j = Math.floor(b.door.outY); let ok = false; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (i + a >= 0 && i + a < w && reached[(j + c) * w + i + a]) ok = true;
    if (!ok) say("every building is reached from the main road", b.id);
const far = Math.min(...roads.roads.map((r) => nearest(r.line, b.door.outX, b.door.outY).d - r.hw), ...scene.squares.map((q) => near(q.area, b.door.outX, b.door.outY)));
    const yard = ["barn", "shed", "granary"].includes(b.kind) && scene.buildings.some((o) => o.use === "house" && Math.hypot(o.x - b.x, o.y - b.y) < 70); // a barn stands in its farm's yard
    if (far > 80 && !yard && !["tower", "ruin"].includes(b.kind)) say("every building stands near a road", b.id);
  }

  // ---- no door opens against the wall of the graveyard ----
  const graves = doc.objects.filter((o) => o.kind === "graves");
  for (const f of scene.fields) if (graves.some((g) => inside(f.area, g.x, g.y))) for (const b of scene.buildings) if (inside(f.area, b.door.outX, b.door.outY)) say("no door opens on a graveyard", b.id);

  // ---- no road lies hidden under another ----
  for (const a of roads.roads) for (const b of roads.roads) {
    if (a === b) continue;
    let run = 0, most = 0; for (let i = 0; i < a.line.length; i += 2) { const [x, y] = a.line[i], under = x > b.box[0] - b.hw && x < b.box[2] + b.hw && y > b.box[1] - b.hw && y < b.box[3] + b.hw && nearest(b.line, x, y).d < b.hw; run = under ? run + 4 : 0; most = Math.max(most, run); }
    if (most > 60) say("no road lies under another", `${a.id} runs inside ${b.id} for ${most} feet`);
  }
  // ---- two bridges over the river do not stand side by side ----
  const spans = scene.crossings.filter((c) => c.kind !== "landing" && c.water > 18);
  spans.forEach((a, i) => { for (const b of spans.slice(i + 1)) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 150 && !a.line.some(([x, y]) => nearest(b.line, x, y).d < b.hw)) say("bridges stand well apart", `${a.road} and ${b.road} are ${Math.round(d)} feet apart`); } });

  // ---- a wall is whole, and goes round the town ----
  for (const l of doc.walls) {
    const [a, z] = [l.line[0], l.line[l.line.length - 1]];
    if (Math.hypot(a[0] - z[0], a[1] - z[1]) > 2 && ![a, z].every(([x, y]) => scene.depth(x, y) > -4)) say("a wall closes on itself or ends at the water", l.id);
  }
  if (doc.walls.length) {
    // whoever comes over land from the edge of the map, and may use neither a gate nor a bridge, gets to few of the homes. A wall with a gap lets them in everywhere
    shut.fill(0); if (doc.waters.length) onFoot([0, 0, W, H], (x, y) => scene.depth(x, y) > 0);
    for (const l of doc.walls) for (let k = 1; k < l.line.length; k++) { const [[ax, ay], [bx, by]] = [l.line[k - 1], l.line[k]]; onFoot([Math.min(ax, bx) - 4, Math.min(ay, by) - 4, Math.max(ax, bx) + 4, Math.max(ay, by) + 4], (x, y) => segDist(x, y, ax, ay, bx, by) < 4); }
    const homes = doc.buildings.filter((b) => LIVED_IN.has(b.kind)), rim: Point[] = []; for (let x = 0; x < w; x++) rim.push([x, 0], [x, h - 1]); for (let y = 0; y < h; y++) rim.push([0, y], [w - 1, y]);
    const outside = flood(shut, w, h, rim), held = homes.filter((b) => !outside[Math.floor(b.y) * w + Math.floor(b.x)]).length;
    if (held < homes.length * HELD) say("a wall holds most homes", `${held} of ${homes.length}`);
  }

  // ---- things that stand beside a road stand beside it, and no boat lies on another ----
  for (const o of doc.objects) if (BESIDE.has(o.kind) && scene.roadDist(o.x, o.y) < 1) say("stones and signposts stand beside the road", `${o.id} (${o.kind})`);
  const boats = doc.objects.filter((o) => BOATS.has(o.kind)).map((o) => ({ ...o, length: OBJECTS[o.kind].length * o.scale, depth: OBJECTS[o.kind].depth * o.scale }));
  boats.forEach((a, i) => { for (const b of boats.slice(i + 1)) if (rectsOverlap(a, b)) say("no boat lies on another", `${a.id} and ${b.id}`); });

  // ---- names ----
  const called = (text: RegExp) => doc.names.filter((n) => text.test(n.text)), mill = doc.buildings.some((b) => b.kind === "mill"), quay = called(/ Quay$/).map((n) => scene.squares.find((f) => f.id === n.of)).find((f) => f), alike = doc.names.find((n) => /(\w{4,}) \1$/i.test(n.text));
  if (called(/^Mill Lane$/).length && !mill) say("names fit what they name", "Mill Lane in a town without a mill");
  if (alike) say("names fit what they name", alike.text);
  for (const n of called(/^The Warehouse$/)) { const b = doc.buildings.find((o) => o.id === n.of); if (!b || !quay || near(quay.area, b.x, b.y) > 60) say("names fit what they name", "The Warehouse is not at the quay"); }
  const texts = doc.names.map((n) => n.text); if (new Set(texts).size !== texts.length) say("no name comes twice", texts.filter((t, i) => texts.indexOf(t) !== i).join(", "));
  const words = doc.roads.flatMap((r) => doc.names.filter((n) => n.of === r.id)).map((n) => n.text.split(" ")[0]); if (new Set(words).size !== words.length) say("no two roads begin with one word", words.filter((t, i) => words.indexOf(t) !== i).join(", "));
  if (!doc.name) say("the town has a name", "none");
  return { doc, scene, problems };
}
function inside(p: Point[], x: number, y: number) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
/** Every square that can be walked to from these places, step by step, over squares that are not shut. */
function flood(shut: Uint8Array, w: number, h: number, from: Point[]): Uint8Array {
  const seen = new Uint8Array(w * h), todo: number[] = []; for (const [x, y] of from) { const k = Math.floor(y) * w + Math.floor(x); if (!shut[k] && !seen[k]) { seen[k] = 1; todo.push(k); } }
  while (todo.length) { const k = todo.pop()!, i = k % w; for (const z of [i ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w]) if (z >= 0 && z < w * h && !seen[z] && !shut[z]) { seen[z] = 1; todo.push(z); } }
  return seen;
}
const near = (area: Point[], x: number, y: number) => nearest(area.concat([area[0]]), x, y).d;
