// Water strokes joined into one outline, and clicked lines. Ported from the town editor prototype's water.test.mjs.
import { test } from "vitest";
import assert from "node:assert/strict";
import { buildWater, waterFrom, loopOf } from "../../src/town/core/water";
import { buildRoads, roadFrom } from "../../src/town/core/roads";
import { signedArea, polyArea, ringIsSimple, boundsOf, evenly, nearest } from "../../src/town/core/geometry";
import type { Point, Road, WaterStroke } from "../../src/town/core";

const SIZE: Point = [1000, 800];
const W = (id: string, line: Point[], width: number, more: Partial<WaterStroke> = {}): WaterStroke => ({ id, op: "add", line, width, ...more });
const build = (...list: WaterStroke[]) => buildWater(list, SIZE);
const circle = (cx: number, cy: number, r: number, n = 120, turns = 1): Point[] => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos((i / n) * turns * Math.PI * 2) * r, cy + Math.sin((i / n) * turns * Math.PI * 2) * r]);

test("one straight stroke is as wide as it says", () => {
  const w = build(W("a", [[200, 400], [800, 400]], 40)), b = boundsOf(w.bodies[0].outer);
  assert.equal(w.bodies.length, 1);
  assert.ok(Math.abs(b[3] - b[1] - 40) < 0.5, `width ${b[3] - b[1]}`);
  assert.ok(Math.abs(b[0] - 180) < 1 && Math.abs(b[2] - 820) < 1);
  assert.ok(Math.abs(w.depth(500, 400) - 20) < 0.6);
  assert.ok(Math.abs(w.depth(500, 415) - 5) < 0.3);
  assert.ok(Math.abs(w.depth(500, 425) + 5) < 0.3);
});

test("strokes that overlap are one body with one bank and nothing inside", () => {
  const w = build(W("a", [[100, 400], [900, 420]], 40), W("b", [[100, 430], [500, 445], [900, 400]], 40), W("c", [[300, 200], [520, 420], [600, 700]], 30));
  assert.equal(w.bodies.length, 1);
  assert.equal(w.rings.length, 1, "one ring: no line and no scrap of land inside");
  assert.deepEqual(w.bodies[0].strokes, ["a", "b", "c"]);
  assert.ok(ringIsSimple(w.rings[0].filter((_, i) => i % 4 === 0)));
});

test("scribbling back and forth leaves no slivers", () => {
  const line: Point[] = [];
  for (let k = 0; k < 9; k++) line.push([k % 2 ? 700 : 200, 200 + k * 34], [k % 2 ? 200 : 700, 217 + k * 34]);
  const hand = evenly(line, 7), w = build({ id: "a", ...waterFrom(hand, 30) });
  assert.equal(w.bodies.length, 1);
  assert.equal(w.rings.length, 1, `${w.rings.length} rings`);
});

test("two strokes with a thin strip of land between them close up; a wide strip stays", () => {
  assert.equal(build(W("a", [[100, 400], [900, 400]], 30), W("b", [[100, 438], [900, 438]], 30)).bodies.length, 1);
  assert.equal(build(W("a", [[100, 400], [900, 400]], 30), W("b", [[100, 460], [900, 460]], 30)).bodies.length, 2);
});

test("drawing over the same water again does not make it wider", () => {
  const a = W("a", [[100, 400], [900, 400]], 40), once = build(a), many = build(a, { ...a, id: "b" }, { ...a, id: "c" }, { ...a, id: "d" });
  assert.ok(Math.abs(polyArea(once.rings[0]) - polyArea(many.rings[0])) < 1);
});

test("the order of the strokes does not change the outline", () => {
  const l = [W("a", [[100, 400], [900, 420]], 40), W("b", [[300, 200], [520, 420]], 20), W("c", [[600, 700], [560, 420]], 12)];
  assert.deepEqual(build(...l).grid!.v, build(...l.slice().reverse()).grid!.v);
});

test("a stroke that closes on itself is a lake", () => {
  const s = waterFrom(circle(500, 400, 120), 20);
  assert.equal(s.closed, true);
  const w = build({ id: "a", ...s });
  assert.equal(w.rings.length, 1);
  assert.ok(w.depth(500, 400) > 20);
  assert.ok(Math.abs(polyArea(w.rings[0]) - Math.PI * 130 * 130) < 1100, String(polyArea(w.rings[0]) - Math.PI * 130 * 130));
  assert.equal(waterFrom(circle(500, 400, 120, 150, 1.25), 20).closed, true, "the hand went past the start");
  assert.equal(waterFrom(circle(500, 400, 120, 120, 0.97), 20).closed, true, "the hand stopped just short");
  assert.equal(waterFrom([[100, 100], [300, 180], [500, 120], [800, 300]], 40).closed, undefined, "a river is not a lake");
  assert.equal(loopOf([[100, 100], [400, 100], [400, 130], [100, 130]], 30), null, "a hairpin is not a lake");
});

test("a stream joins a river cleanly", () => {
  const w = build(W("r", [[500, 0], [500, 800]], 60), W("s", [[100, 300], [500, 400]], 12));
  assert.equal(w.rings.length, 1);
  for (let x = 200; x <= 500; x += 4) assert.ok(w.depth(x, 300 + (x - 100) / 4) > 2, `dry at ${x}`);
});

test("erasing makes an island, and only erasing keeps a small one", () => {
  const lake: WaterStroke = { id: "a", op: "add", width: 20, closed: true, line: circle(500, 400, 150) };
  const w = build(lake, { id: "e", op: "erase", width: 30, line: [[490, 400], [510, 400]] });
  assert.equal(w.rings.length, 2);
  assert.equal(w.bodies[0].islands.length, 1);
  assert.ok(signedArea(w.bodies[0].islands[0]) < 0);
  assert.ok(w.depth(500, 400) < 0);
  // a gap left by chance between four strokes, 16 feet square, is filled
  const four = build(W("a", [[200, 300], [800, 300]], 30), W("b", [[200, 346], [800, 346]], 30), W("c", [[400, 200], [400, 450]], 30), W("d", [[446, 200], [446, 450]], 30));
  assert.equal(four.rings.length, 1);
});

test("erasing right across a river cuts it in two, and drawing again joins it", () => {
  const r = W("r", [[100, 400], [900, 400]], 40), e: WaterStroke = { id: "e", op: "erase", width: 24, line: [[500, 340], [500, 460]] };
  assert.equal(build(r, e).bodies.length, 2);
  assert.equal(build(r, e, W("j", [[450, 400], [550, 400]], 40)).bodies.length, 1);
});

test("a large piece of land inside a ring of rivers stays", () => {
  assert.equal(build(W("a", circle(500, 400, 150, 24), 30)).rings.length, 2);
});

test("no water, or only erasing, is no water", () => {
  assert.equal(build().empty, true);
  assert.equal(build({ id: "e", op: "erase", width: 20, line: [[1, 1], [50, 50]] }).empty, true);
});

test("a town of 1400 by 875 feet takes little time", () => {
  const l: WaterStroke[] = [];
  for (let k = 0; k < 6; k++) l.push(W("s" + k, Array.from({ length: 30 }, (_, i) => [i * 48, 120 * k + 60 * Math.sin(i / 3 + k)]), 20 + k * 6));
  const t = performance.now();
  buildWater(l, [1400, 875]);
  const ms = performance.now() - t;
  // The prototype allowed 400 ms on the machine it was written on. A shared CI machine that runs test files side by side is slower, so this only catches a change of method.
  assert.ok(ms < 4000, `${ms.toFixed(1)} ms`);
});

// ---- found by the first people-like tests of the prototype's page
const CORNERS: Point[] = [[102, 163], [505, 163], [505, 566], [908, 566], [908, 163]];
const away = (line: Point[], pts: Point[]) => Math.max(...pts.map(([x, y]) => nearest(line, x, y).d));

test("a road and a stream that are clicked point by point pass every clicked point", () => {
  const r = roadFrom(CORNERS, "street", [], { clicked: true })!, line = buildRoads([{ id: "r", ...r }], SIZE).byId.get("r")!.line;
  assert.deepEqual(r.line, CORNERS);
  assert.ok(away(line, CORNERS) < 1, String(away(line, CORNERS)));
  const w = waterFrom(CORNERS, 18, "add", { clicked: true }), b = build({ id: "w", ...w });
  assert.deepEqual(w.line, CORNERS);
  assert.ok(away(b.strokes[0].line, CORNERS) < 1);
  for (const p of CORNERS) assert.ok(b.depth(...p) > 5, `dry at ${p}`);
  // points in a straight row and points close together stay too
  const row: Point[] = [[100, 100], [103, 100], [200, 100], [300, 100], [300, 103], [300, 200]];
  assert.deepEqual(roadFrom(row, "path", [], { clicked: true })!.line, row);
  // a hand that is dragged is still tidied
  assert.ok(roadFrom(evenly([[100, 100], [500, 120]], 3).map(([x, y], i): Point => [x, y + (i % 2)]), "lane")!.line.length < 8);
});

test("an end that is clicked at another road joins it, and the points between do not move", () => {
  const main: Road = { id: "m", kind: "highway", line: [[100, 400], [900, 400]] };
  const r = roadFrom([[400, 100], [420, 250], [405, 380], [400, 394]], "lane", [main], { clicked: true })!;
  assert.deepEqual(r.line, [[400, 100], [420, 250], [405, 380], [400, 400]]);
});

const SCRIBBLE = [{"id":"water-1","op":"add","line":[[102.1,162.6],[253.3,213],[278.1,220.4],[301.7,224],[323.5,222.1],[444.9,183.9],[466.1,182.9],[488.6,188.9],[629.5,257],[653,262.5],[676.5,260.4],[817.6,212.5],[841.7,209.8],[866.4,214.1],[1017.9,272.4],[1045.8,277.2],[1076.7,275.7],[1109.8,270.1],[1311.3,229.7]],"width":18},{"id":"water-2","op":"add","line":[[102.1,196.2],[253.3,239.5],[278.1,245.9],[301.7,249.1],[323.5,247.6],[444.9,216.1],[466.1,215.5],[488.6,220.6],[629.5,279.1],[653,283.9],[676.5,282.5],[794,249.9],[817.6,244.1],[841.7,242.2],[866.4,245.8],[1017.9,294.4],[1045.8,298.6],[1076.7,297.8],[1109.8,293.6],[1311.3,263.3]],"width":18},{"id":"water-3","op":"add","line":[[303.6,95.4],[354,246.5],[360.9,270.7],[362,290.6],[354.2,304.3],[340.6,313.7],[265.5,354.1],[253.1,354.7],[243.7,345.7],[209.6,263.3],[205.2,246.9],[210,232.2],[228.7,220.1],[256.6,209.6],[377.5,169.3],[406.5,161.7],[430.5,164.2],[446.8,181.9],[458.1,209.6],[518.6,391]],"width":18,"closed":true},{"id":"water-4","op":"add","line":[[706.7,498.5],[807.5,458.1],[824.3,452.5],[841.1,451],[857.9,455.8],[941.8,505.2],[956.5,515.4],[962.8,526.6],[956.5,539],[941.8,552.2],[858,618.1],[841.7,625.3],[826,624.8],[750.4,592.5],[736.1,585.6],[725.2,578.1],[719.3,569.7],[716.8,560.6],[706.7,505.2]],"width":18,"closed":true},{"id":"water-5","op":"add","line":[[975.4,525.3],[1076.2,505.2],[1093,502.7],[1109.8,503.5],[1126.6,509.4],[1143.4,518.6],[1244.1,579.1]],"width":18}] as WaterStroke[];

test("a scribble of streams beside one another leaves no thin island", () => {
  const w = buildWater(SCRIBBLE, [1400, 875]);
  assert.equal(w.bodies.flatMap((b) => b.islands).length, 0);
});

test("an island is judged by its width: thin ones fill, one with room for a house stays", () => {
  const eye = (gap: number, width: number) => {
    const half = (gap + width) / 2;
    const l = (...p: Point[]) => evenly(p, 5);
    return build(W("a", l([100, 400], [300, 400], [400, 400 - half], [600, 400 - half], [700, 400], [900, 400]), width), W("b", l([300, 400], [400, 400 + half], [600, 400 + half], [700, 400]), width)).bodies.flatMap((b) => b.islands).length;
  };
  assert.equal(eye(15, 18), 0, "15 feet between two streams of 18");
  assert.equal(eye(22, 18), 1, "22 feet between two streams of 18");
  assert.equal(eye(22, 40), 0, "22 feet in a river of 40");
  assert.equal(eye(28, 80), 1, "28 feet stays in any river");
  assert.equal(eye(17, 9), 1, "17 feet between two brooks");
});

test("a thin island that was made by taking water away stays", () => {
  const w = build(W("a", [[100, 400], [900, 400]], 80), { id: "e", op: "erase", width: 9, line: [[400, 400], [600, 400]] });
  assert.equal(w.bodies[0].islands.length, 1);
});
