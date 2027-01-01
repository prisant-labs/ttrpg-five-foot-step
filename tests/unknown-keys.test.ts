import { expect, it } from "vitest";
import {
  cellsEqual, createHistory, cutArea, decodeMapLink, edgesEqual, encodeMapLink, getEdge, linkPlayerCopy, makeCell, makeEdge, makeMap, makeObject,
  makePersonal, migrate, packMap, playerView, serialize, withoutCovered, type GridMap,
} from "../src/core";

function fixture() {
  const map = makeMap({ width: 4, height: 4 }), level = map.levels[0];
  level.cells[0][0] = makeCell("stone");
  level.edges.push(makeEdge(0, 0, "n", "wall"));
  level.objects.push(makeObject("table", 0, 0));
  level.objects[0].props.variant = "pine";
  return map;
}
function parts(map: GridMap) {
  const level = map.levels[0], object = level.objects[0];
  return { map, level, lighting: level.lighting, cell: level.cells[0][0]!, edge: level.edges[0], object, props: object.props };
}
function mark(target: object) {
  Object.defineProperty(target, "__proto__", { value: { privateKey: "secret value" }, enumerable: true });
  Object.assign(target, { zFuture: [{ z: 2, a: 1 }], aFuture: false });
}
const text = (map: GridMap) => JSON.stringify(serialize(map));

it.each(["map", "level", "lighting", "cell", "edge", "object"] as const)("keeps sorted details on the %s without warning", (place) => {
  const raw = fixture(), target = parts(raw)[place], keys = Object.keys(target), warnings: string[] = [];
  mark(target);
  const first = migrate(raw, warnings), saved = text(first);
  expect(warnings).toEqual([]);
  for (const map of [first, serialize(first), migrate(JSON.parse(saved))]) {
    const part = parts(map)[place];
    expect(Object.keys(part)).toEqual([...keys, "__proto__", "aFuture", "zFuture"]);
    expect(Object.getPrototypeOf(part)).toBe(Object.prototype);
    expect(JSON.stringify(part)).toContain('"__proto__":{"privateKey":"secret value"},"aFuture":false,"zFuture":[{"a":1,"z":2}]');
    expect(text(map)).toBe(saved);
  }
});

it("still omits retired keys and openEdges when off, even on a current file", () => {
  const raw = fixture(), before = text(raw);
  Object.assign(raw, { level: {} });
  Object.assign(parts(raw).edge, { open: true });
  Object.assign(parts(raw).lighting, { openEdges: false });
  expect(text(migrate(raw))).toBe(before);
  const old = migrate({ id: raw.id, level: { ...raw.levels[0], edges: [{ x: 0, y: 0, side: "n", type: "door", open: true }] } });
  expect(parts(old).edge).toEqual(makeEdge(0, 0, "n", "door", "open"));
  expect(old).not.toHaveProperty("level");
});

it("keeps every extra out of the player level, photo, mat and link, with the same visible finish", async () => {
  const raw = fixture(), plain = JSON.stringify(playerView(raw.levels[0]));
  Object.values(parts(raw)).forEach(mark);
  const map = migrate(raw), level = map.levels[0], view = playerView(level);
  expect(JSON.stringify(view)).toBe(plain);
  const photo = text({ ...map, levels: [withoutCovered(view)] });
  const copy = linkPlayerCopy(map, 0), encoded = await encodeMapLink(copy);
  if (!encoded.ok) throw Error(encoded.reason);
  const decoded = await decodeMapLink(encoded.text);
  if (!decoded.ok) throw Error(decoded.reason);
  for (const s of [photo, JSON.stringify(view), JSON.stringify(playerView(level, { creatures: true })), JSON.stringify(withoutCovered(view)), text(copy), text(decoded.map)]) {
    expect(s).not.toMatch(/__proto__|privateKey|secret value|aFuture|zFuture/);
    expect(s).toContain('"variant":"pine"');
  }
  expect(text(map).match(/secret value/g)).toHaveLength(7);
  expect(JSON.stringify(packMap(map)).match(/secret value/g)).toHaveLength(1); // DM link still carries props alone
});

it("records a change to just the extras and undoes and redoes it exactly", () => {
  const raw = fixture();
  mark(parts(raw).cell);
  mark(parts(raw).edge);
  const map = migrate(raw), { level, cell, edge } = parts(map), h = createHistory(), before = text(map);
  const floor = makeCell("stone"), wall = makeEdge(0, 0, "n", "wall");
  expect(cellsEqual(cell, floor)).toBe(false);
  expect(edgesEqual(edge, wall)).toBe(false);
  expect(edgesEqual({ ...wall, ...{ future: 1 } }, { ...wall, ...{ future: 2 } })).toBe(false);
  expect(cellsEqual(cell, structuredClone(cell))).toBe(true);
  expect(edgesEqual(edge, structuredClone(edge))).toBe(true);
  h.begin("Replace");
  h.exec(map, { t: "cell", L: level.id, x: 0, y: 0, a: cell, b: floor });
  h.exec(map, { t: "edge", L: level.id, x: 0, y: 0, side: "n", a: edge, b: wall });
  h.commit();
  const after = text(map);
  expect(after).not.toContain("privateKey");
  h.undo(map);
  expect(text(map)).toBe(before);
  h.redo(map);
  expect(text(map)).toBe(after);
});

it("adds no cache or edit fields to an ordinary save", () => {
  const map = fixture(), expected = structuredClone(map), { level, object } = parts(map), h = createHistory();
  getEdge(level, 0, 0, "n");
  h.exec(map, { t: "obj", L: level.id, id: object.id, idx: 0, a: object, b: { ...object, rotation: 90 } });
  parts(expected).object.rotation = 90;
  playerView(level);
  expect(text(map)).toBe(JSON.stringify(expected));
});

it("keeps the personal prebuilt format separate", () => {
  const raw = fixture();
  Object.values(parts(raw)).forEach(mark);
  const piece = cutArea(raw.levels[0], { x0: 0, y0: 0, x1: 2, y1: 2 })!.piece;
  const result = makePersonal(piece, "Table");
  if (!result.ok) throw Error(result.reason);
  expect(JSON.stringify(result.prebuilt).match(/secret value/g)).toHaveLength(1);
  expect(result.prebuilt.objects[0].props).toHaveProperty("zFuture");
});
