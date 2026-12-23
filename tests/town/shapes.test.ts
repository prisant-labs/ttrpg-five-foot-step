// Shapes, handles, new things, the catalogue and what a click finds. Ported from the town editor prototype's shapes.test.mjs. Two assertions of the
// catalogue test are not ported: they check that each object has a drawing, and the drawing code is not ported.
import { test } from "vitest";
import assert from "node:assert/strict";
import { loadTown, newTown, rectFromDrag, circleFromDrag, polyFromClicks, freeFromHand, brushFromHand, outlineOf, boxOf, inShape, turnShape, moveCorner, addCorner, removeCorner, longSide, handlesFor, handleAt, startHandle, turnedTo, newBuilding, faceRoad, newRoad, snapToRoad, buildScene, hitAt, inBox, OBJECTS, OBJECT_GROUPS, findObjects, BUILDINGS, ROADS, ROAD_ORDER, removeItems, createStore } from "../../src/town/core";
import type { Building, CircleShape, CrossingChoice, Field, Point, Road, RoadKind, Shape, TownDocument, TownObject, Trace, View } from "../../src/town/core";
import { corners, evenly, nearest, polyArea, toWorld, rad } from "../../src/town/core/geometry";
import { changedBoxes } from "../../src/town/core/scene";
import { openSample } from "./helpers";

const near = (a: number, b: number, e = 0.2) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const town = openSample();
const area = (s: Shape) => polyArea(outlineOf(s)!);
const VIEWS: View[] = [0.35, 1, 3, 7].map((scale) => ({ scale, originX: 200, originY: 100, width: 1200, height: 800 }));
const put = (v: View, f: { x: number; y: number }): View => ({ ...v, originX: f.x - 600 / v.scale, originY: f.y - 400 / v.scale });

test("every shape of field can be drawn, turned and hit", () => {
  const list = { rect: rectFromDrag(100, 100, 200, 160, { angle: 10 })!, circle: circleFromDrag(300, 300, 340, 300)!, poly: polyFromClicks([[10, 10], [90, 5], [120, 60], [40, 90]])!, free: freeFromHand(Array.from({ length: 60 }, (_, i) => [500 + Math.cos((i / 60) * 6.28) * 50, 200 + Math.sin((i / 60) * 6.28) * 40]))!, brush: brushFromHand([[10, 300], [60, 320], [120, 300]], 30) };
  for (const [k, s] of Object.entries(list)) {
    assert.equal(s.type, k);
    const b = boxOf(s), t = turnShape(s, 90);
    assert.ok(b[2] > b[0] && b[3] > b[1], k);
    if (k !== "brush") {
      near(area(t), area(s), area(s) * 0.01);
      const q = outlineOf(s)!;
      assert.ok(inShape(s, q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length), k);
    }
    assert.ok(!inShape(s, 5000, 5000));
  }
  assert.equal(rectFromDrag(5, 5, 6, 6), null);
  assert.equal(circleFromDrag(5, 5, 6, 6), null);
});

test("a corner can be moved, added and taken away afterwards, also on a rectangle and a circle", () => {
  const p = polyFromClicks([[0, 0], [100, 0], [100, 100], [0, 100]])!, m = moveCorner(p, 2, 150, 140);
  assert.ok(m.type === "poly");
  assert.deepEqual(m.points[2], [150, 140]);
  assert.equal(p.points[2][0], 100, "the shape itself is not touched");
  const a = addCorner(p, 1, 130, 50);
  assert.ok(a.type === "poly");
  assert.equal(a.points.length, 5);
  assert.deepEqual(a.points[2], [130, 50]);
  assert.deepEqual((removeCorner(a, 2) as typeof p).points, p.points);
  assert.equal(removeCorner(polyFromClicks([[0, 0], [50, 0], [0, 50]])!, 0), null);
  const r = rectFromDrag(0, 0, 100, 60)!, q = moveCorner(r, 2, 120, 80);
  assert.ok(q.type === "rect");
  near(q.length, 120);
  near(q.depth, 80);
  assert.equal(moveCorner(r, 2, 120, 80, true).type, "poly");
  const more = addCorner(r, 0, 50, -20);
  assert.ok(more.type === "poly");
  assert.equal(more.points.length, 5);
});

const B: Building = { id: "b", kind: "house", x: 400, y: 300, length: 32, depth: 20, angle: 25, roof: "tile", storeys: 2, door: "s" };

test("handles stay the same size and distance on the screen at any zoom, and the right one is under the pointer", () => {
  for (const v0 of VIEWS)
    for (const o of [B, { ...B, kind: "shed" as const, length: 16, depth: 11 }, { ...B, angle: 200 }]) {
      const v = put(v0, o), hs = handlesFor("buildings", o, v), turn = hs.find((h) => h.role === "turn")!;
      assert.equal(hs.filter((h) => h.role === "corner").length, 4);
      near(Math.hypot(turn.x - turn.stem![0], turn.y - turn.stem![1]), 34, 0.01);
      for (const h of hs) {
        assert.equal(handleAt(hs, h.x + 1, h.y - 1), h, `${h.role} ${h.i} at ${v.scale}`);
        for (const g of hs) if (g !== h) assert.ok(Math.hypot(g.x - h.x, g.y - h.y) > 24, "far enough apart to be picked");
      }
      assert.equal(handleAt(hs, 600, 400), null);
    }
  assert.deepEqual(handlesFor("buildings", { ...B, locked: true }, VIEWS[1]), []);
});

test("the turn handle goes to the other side where it would be off the screen", () => {
  const v: View = { scale: 3, originX: 390, originY: 286, width: 800, height: 600 }, h = handlesFor("buildings", { ...B, angle: 0, x: 420 }, v)[0];
  assert.ok(h.y > 0 && h.y < 600 && h.y > (300 - 286) * 3);
});

test("turning follows the pointer, does not jump when it is picked up, and snaps to 15 degrees with Shift", () => {
  for (const v0 of VIEWS) {
    const v = put(v0, B), h = handlesFor("buildings", B, v)[0], drag = startHandle("buildings", B, h, v, h.x + 5, h.y + 4);
    near(drag(h.x + 5, h.y + 4).angle, 25, 0.01);
    for (const by of [10, 90, -47, 170]) {
      const a = rad(by), dx = h.x + 5 - 600, dy = h.y + 4 - 400, x = 600 + dx * Math.cos(a) - dy * Math.sin(a), y = 400 + dx * Math.sin(a) + dy * Math.cos(a);
      const t = drag(x, y).angle, s = drag(x, y, { shift: true }).angle;
      near(((t - 25 - by + 540) % 360) - 180, 0, 0.2);
      near(s % 15, 0, 1e-9);
      assert.ok(Math.abs(((s - t + 540) % 360) - 180) <= 7.6);
      assert.deepEqual([drag(x, y).x, drag(x, y).y], [400, 300]);
    }
  }
});

test("a corner handle sizes a thing and the opposite corner stays where it is", () => {
  for (const v0 of VIEWS) {
    const v = put(v0, B);
    for (const h of handlesFor("buildings", B, v).filter((q) => q.role === "corner")) {
      const drag = startHandle("buildings", B, h, v, h.x, h.y);
      assert.deepEqual([drag(h.x, h.y).length, drag(h.x, h.y).depth], [32, 20]);
      const [ox, oy] = [h.x - 600, h.y - 400], n = drag(600 + ox * 1.8 + 9, 400 + oy * 1.6), a = corners(B)[(h.i + 2) % 4], b = corners(n)[(h.i + 2) % 4];
      near(a[0], b[0], 0.15);
      near(a[1], b[1], 0.15);
      const alt = drag(600 + ox * 1.8, 400 + oy * 1.6, { alt: true });
      assert.deepEqual([alt.x, alt.y], [400, 300]);
      const sh = drag(600 + ox * 2, 400 + oy * 1.5, { shift: true });
      near(sh.length / sh.depth, 1.6, 0.02);
      assert.ok(drag(600 - ox * 5, 400 - oy * 5).length >= 8, "never inside out");
    }
  }
});

test("objects keep their proportions, trace pictures too unless Shift is held, a circle grows from its middle", () => {
  const v = VIEWS[1], o: TownObject = { id: "o", kind: "stall", x: 500, y: 400, angle: 0, scale: 1 };
  const c = handlesFor("objects", o, v).find((h) => h.role === "corner" && h.i === 2)!, big = startHandle("objects", o, c, v, c.x, c.y)(c.x + 12, c.y + 9);
  assert.ok(big.scale > 1 && big.scale <= 3);
  const t: Trace = { id: "t", src: "", x: 500, y: 400, length: 200, depth: 100, angle: 0, opacity: 1 };
  const h = handlesFor("traces", t, v).find((q) => q.role === "corner" && q.i === 2)!, d = startHandle("traces", t, h, v, h.x, h.y);
  near(d(h.x + 100, h.y).length / d(h.x + 100, h.y).depth, 2, 0.02);
  assert.notEqual(d(h.x + 100, h.y, { shift: true }).length / d(h.x + 100, h.y, { shift: true }).depth, 2);
  const f: Field = { id: "f", crop: "wheat", edge: "none", shape: { type: "circle", x: 500, y: 400, radius: 40 }, rows: 0 };
  const k = handlesFor("fields", f, v).find((q) => q.role === "corner")!, g = startHandle("fields", f, k, v, k.x, k.y)(k.x + 30 * (k.x > 300 ? 1 : -1), k.y);
  const grown = g.shape as CircleShape;
  assert.deepEqual([grown.x, grown.y], [500, 400]);
  assert.ok(grown.radius > 40);
});

test("points of a road and of a many-sided field can be dragged, and a side gives a new point", () => {
  const v = VIEWS[1], r: Road = { id: "r", kind: "lane", line: [[300, 300], [400, 320], [600, 300]] };
  const hs = handlesFor("roads", r, v), p = hs.filter((h) => h.role === "point"), a = hs.find((h) => h.role === "add")!;
  assert.deepEqual(p.map((h) => !!h.end), [true, false, true]);
  assert.deepEqual(startHandle("roads", r, p[1], v, p[1].x, p[1].y)(p[1].x + 10, p[1].y).line[1], [410, 320]);
  assert.equal(startHandle("roads", r, a, v, a.x, a.y)(a.x, a.y + 20).line.length, 4);
  const f: Field = { id: "f", crop: "wheat", edge: "none", rows: 10, shape: polyFromClicks([[300, 300], [400, 300], [400, 400], [300, 400]])! };
  assert.equal(handlesFor("fields", f, v).filter((h) => h.role === "add").length, 4);
  near(turnedTo("fields", f, 90).rows, 100, 0.01);
});

test("a new building turns its door to the nearest road from any side", () => {
  const doc: TownDocument = { ...newTown(), roads: [{ id: "r", kind: "street", line: [[100, 400], [900, 460]] }] };
  for (const [x, y] of [[300, 350], [500, 520], [700, 380]])
    for (const kind of ["house", "barn", "tower"] as const) {
      const b = { id: "n", ...newBuilding(doc, kind, x, y) }, d = buildScene({ ...doc, buildings: [b] }).buildings[0].door, m = [b.x, b.y], road = snapToRoad(doc.roads, d.x, d.y, 200)!;
      assert.ok(Math.hypot(road.x - d.x, road.y - d.y) < Math.hypot(road.x - m[0], road.y - m[1]));
      const dot = ((road.x - d.x) * Math.cos(rad(d.angle)) + (road.y - d.y) * Math.sin(rad(d.angle))) / Math.hypot(road.x - d.x, road.y - d.y);
      assert.ok(dot > 0.97, `door looks at the road: ${dot}`);
    }
  const far = { id: "n", ...newBuilding(newTown(), "house", 300, 300, { angle: 20 }) };
  assert.equal(far.angle, 20);
  assert.equal(faceRoad(newTown(), far).angle, 20);
});

test("road kinds differ and an end near another road joins it", () => {
  assert.equal(new Set(ROAD_ORDER.map((k) => ROADS[k].width)).size, 4);
  const roads: Road[] = [{ id: "a", kind: "highway", line: [[100, 400], [900, 400]] }], n = newRoad([[500, 200], [505, 300], [498, 380]], "lane", roads)!;
  near(n.line[n.line.length - 1][1], 400, 0.3);
  assert.equal(newRoad([[1, 1], [2, 2]], "lane", []), null);
});

test("roads get a stone bridge, a timber bridge or a ford over water, and the choice can be made by hand", () => {
  const at = (kind: RoadKind, width: number, crossing?: CrossingChoice) =>
    buildScene({ ...newTown(), waters: [{ id: "w", op: "add", width, line: [[100, 500], [900, 500]] }], roads: [{ id: "r", kind, line: [[500, 300], [510, 700]], ...(crossing ? { crossing } : {}) }] }).crossings.map((c) => c.kind);
  assert.deepEqual(at("street", 40), ["stone"]);
  assert.deepEqual(at("highway", 40), ["stone"]);
  assert.deepEqual(at("lane", 40), ["timber"]);
  assert.deepEqual(at("path", 9), ["ford"]);
  assert.deepEqual(at("street", 40, "ford"), ["ford"]);
  assert.deepEqual(at("path", 9, "bridge"), ["timber"]);
});

test("the catalogue: about sixty things in named groups, each found by name", () => {
  const rows = OBJECT_GROUPS.flatMap((g) => Object.values(OBJECTS).filter((o) => o.group === g.id));
  assert.ok(rows.length >= 60, String(rows.length));
  assert.equal(rows.length, Object.keys(OBJECTS).length);
  assert.ok(OBJECT_GROUPS.length >= 8);
  const trees = buildScene({ ...newTown(), objects: Object.keys(OBJECTS).map((kind, i) => ({ id: "o" + i, kind, x: 20 + i * 15, y: 300, angle: 0, scale: 1 })) });
  assert.equal(trees.objects.length + trees.trees.length, rows.length);
  for (const o of rows) assert.ok(findObjects(o.name).some((g) => g.items.some((q) => q.id === o.id)), o.name);
});

test("moving one house marks only its own surroundings as changed; the same town marks nothing", () => {
  const b = town.buildings[40], next = { ...town, buildings: town.buildings.map((q) => (q === b ? { ...b, x: b.x + 6 } : q)) };
  const A = buildScene(town), boxes = changedBoxes(A, buildScene(next));
  assert.ok(boxes.length);
  for (const { box } of boxes) assert.ok(box[2] - box[0] < 260 && box[3] - box[1] < 260 && Math.hypot((box[0] + box[2]) / 2 - b.x, (box[1] + box[3]) / 2 - b.y) < 200, JSON.stringify(box));
  assert.deepEqual(changedBoxes(A, buildScene(loadTown(JSON.stringify(town)))), []);
});

test("a click finds the building at any place on it, and the box finds what it covers", () => {
  const s = buildScene(town);
  let n = 0;
  for (const b of town.buildings) {
    const h = hitAt(s, ...toWorld(b, b.length * 0.3, b.depth * 0.3));
    if (h?.id === b.id) n++;
  }
  assert.ok(n >= town.buildings.length - 3, `${n} of ${town.buildings.length}`);
  assert.equal(hitAt(s, 4000, 4000), null);
  const all = inBox(town, [0, 0, ...town.size]);
  assert.ok(all.length > 250);
  assert.ok(Object.keys(BUILDINGS).length >= 12);
});

test("where houses lean up the map, a click on the roof finds the house and the ground behind it is still the ground", () => {
  const b = { ...B, angle: 0 }, s = buildScene({ ...newTown(), buildings: [b, { ...b, id: "front", y: 326 }] }), r = s.buildings[0].height.ridge;
  assert.equal(hitAt(s, 400, 300 - r * 0.35 - 6, 1), null);
  assert.equal(hitAt(s, 400, 300 - r * 0.35 - 6, 1, 0.5)!.id, "b");
  assert.equal(hitAt(s, 400, 308, 1, 0.5)!.id, "front", "the nearer house covers the farther one");
  assert.equal(hitAt(s, 400, 260, 1, 0.5), null);
  assert.equal(hitAt(s, 460, 300, 1, 0.5), null);
});

test("a square lies on top of the road that runs into it", () => {
  const s = buildScene({ ...newTown(), roads: [{ id: "r", kind: "street", line: [[100, 300], [500, 300]] }], fields: [{ id: "f", crop: "square", edge: "none", rows: 0, shape: { type: "circle", x: 500, y: 300, radius: 60 } }] });
  assert.equal(hitAt(s, 470, 300)!.id, "f");
  assert.equal(hitAt(s, 300, 300)!.id, "r");
});

test("Alt on the corner handle of a rectangular field frees that one corner, and without Alt the field stays a rectangle", () => {
  const view: View = { scale: 2, originX: 0, originY: 0, width: 800, height: 600 };
  const rect = { type: "rect" as const, x: 150, y: 120, length: 100, depth: 60, angle: 0 };
  const f: Field = { id: "f", shape: rect, crop: "wheat", edge: "none", rows: 0 };
  const h = handlesFor("fields", f, view).filter((q) => q.role === "corner")[0], drag = startHandle("fields", f, h, view, h.x, h.y);
  const free = drag(h.x - 40, h.y - 20, { alt: true }), kept = drag(h.x - 40, h.y - 20, {});
  assert.equal(kept.shape.type, "rect");
  assert.ok(free.shape.type === "poly");
  assert.equal(free.shape.points.length, 4);
  near(free.shape.points[0][0], 80, 1);
  near(free.shape.points[0][1], 80, 1);
  for (const i of [1, 2, 3]) {
    near(free.shape.points[i][0], corners(rect)[i][0], 0.1);
    near(free.shape.points[i][1], corners(rect)[i][1], 0.1);
  }
});

/** A line drawn by a steady hand through these corners, a point every 6 feet. It stops a few feet short of where it began. */
const drawnBy = (ring: Point[]): Point[] => evenly(ring.concat([ring[0]]), 6).slice(0, -1);
/** The farthest that the outline of a shape strays from the line that was drawn. */
const stray = (s: Shape, drawn: Point[]) => Math.max(...outlineOf(s)!.map(([x, y]) => nearest(drawn.concat([drawn[0]]), x, y).d));

test("a freehand shape with corners keeps its straight sides, and each sharp corner has at most two handles", () => {
  const yard: Point[] = [[100, 100], [300, 100], [300, 220], [100, 220]], bent: Point[] = [[100, 100], [300, 100], [300, 180], [200, 180], [200, 300], [100, 300]];
  for (const ring of [yard, bent]) {
    const line = drawnBy(ring), s = freeFromHand(line)!;
    assert.ok(s.points.length <= ring.length * 2, `${s.points.length} handles`);
    assert.ok(stray(s, line) < 8, `strays ${stray(s, line)} feet`);
    // (a corner is rounded between its two handles, which stand 11 feet from it at most)
    // in the middle of each side, away from the rounded corners, the outline lies within 2 feet of the side
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length], ringOf = outlineOf(s)!;
      assert.ok(nearest(ringOf.concat([ringOf[0]]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2).d < 2, `side ${i}`);
    }
  }
});

test("a round freehand shape has handles that are evenly spread, and its outline runs where the hand did", () => {
  const line = Array.from({ length: 80 }, (_, i): Point => [400 + Math.cos((i / 80) * Math.PI * 2) * 90, 300 + Math.sin((i / 80) * Math.PI * 2) * 60]), s = freeFromHand(line)!;
  assert.ok(s.points.length >= 8 && s.points.length <= 16, String(s.points.length));
  const gaps = s.points.map((p, i) => Math.hypot(p[0] - s.points[(i + 1) % s.points.length][0], p[1] - s.points[(i + 1) % s.points.length][1]));
  assert.ok(Math.max(...gaps) < Math.min(...gaps) * 2, gaps.join());
  assert.ok(stray(s, line) < 7);
});

test("the furrows of a freehand field follow the long side of the whole shape, at any angle", () => {
  for (const angle of [0, 30, 75]) {
    const s = freeFromHand(drawnBy(corners({ x: 400, y: 300, length: 200, depth: 90, angle })))!, off = Math.abs(((longSide(s) - angle + 270) % 180) - 90);
    assert.ok(off <= 1, `${longSide(s)} for ${angle}`);
  }
});

test("the handles of a freehand shape sit on its outline, and picking one up moves nothing", () => {
  const f: Field = { id: "f", crop: "wheat", edge: "none", rows: 0, shape: { type: "free", points: [[300, 300], [420, 290], [430, 400], [310, 410]] } }, ring = outlineOf(f.shape)!;
  for (const v of VIEWS.slice(1)) {
    const hs = handlesFor("fields", f, v).filter((h) => h.role !== "turn");
    assert.equal(hs.filter((h) => h.role === "point").length, 4);
    for (const h of hs) near(nearest(ring.concat([ring[0]]), h.x / v.scale + v.originX, h.y / v.scale + v.originY).d, 0, 0.01);
    for (const h of hs.filter((q) => q.role === "point")) assert.deepEqual(startHandle("fields", f, h, v, h.x + 3, h.y - 2)(h.x + 3, h.y - 2).shape, f.shape);
  }
});

test("the search finds things by the words a game master would try", () => {
  const found = (word: string) => findObjects(word).flatMap((g) => g.items.map((o) => o.id));
  for (const [word, id] of [["rubbish", "midden"], ["horse", "trough"], ["catapult", "ballista"], ["torch", "brazier"], ["corpse", "graves"]]) assert.ok(found(word).includes(id), word);
});

test("taking away an earlier road marks a highway as changed, because its set stones are picked by its place in the list", () => {
  const roads: Road[] = [{ id: "a", kind: "lane", line: [[50, 50], [200, 50]] }, { id: "b", kind: "highway", line: [[100, 700], [900, 700]] }, { id: "c", kind: "lane", line: [[100, 900], [900, 900]] }];
  const store = createStore({ ...newTown(), roads }), A = buildScene(store.doc);
  removeItems(store, ["a"]);
  const boxes = changedBoxes(A, buildScene(store.doc)).map((q) => q.box);
  assert.ok(boxes.some((b) => b[1] < 700 && b[3] > 700), "the highway");
  assert.ok(!boxes.some((b) => b[1] < 900 && b[3] > 900), "the lane draws the same marks");
});
