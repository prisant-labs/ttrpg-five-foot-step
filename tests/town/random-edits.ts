// One random thing a hand could do to a town. Every choice comes from the stream that is passed in, and the edit is made only with the functions of
// `core`. So the same stream on the same town does the same thing, whichever build of the core is handed over. The undo test uses it, and so does the
// local tool that runs the prototype's JavaScript beside this TypeScript.
import type * as Core from "../../src/town/core";
import type { Field, ListName, Point, Road, Shape, Store, TownEntry, View, Wood } from "../../src/town/core";
import { PNG } from "./helpers";

export function randomEdit(core: typeof Core, store: Store, r: () => number): string {
  const doc = () => store.doc;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const chance = (p: number) => r() < p;
  const point = (): Point => [Math.round(r() * doc().size[0] * 10) / 10, Math.round(r() * doc().size[1] * 10) / 10];
  const near = (p: Point, reach: number): Point => [p[0] + (r() - 0.5) * reach, p[1] + (r() - 0.5) * reach];
  /** A stroke of the hand: a few points that wander from a start, or a loop that comes back to it. */
  const stroke = (loop: boolean): Point[] => {
    const start = point();
    if (loop) {
      const radius = 30 + r() * 120, turns = 0.95 + r() * 0.2;
      return Array.from({ length: 41 }, (_, i): Point => [start[0] + Math.cos((i / 40) * turns * Math.PI * 2) * radius, start[1] + Math.sin((i / 40) * turns * Math.PI * 2) * radius]);
    }
    const line: Point[] = [start];
    for (let i = int(1, 5); i > 0; i--) line.push(near(line[line.length - 1], 260));
    return line;
  };
  const shape = (): Shape | null => {
    const [x, y] = point();
    const kind = pick(["rect", "circle", "poly", "free"] as const);
    if (kind === "rect") return core.rectFromDrag(x, y, x + 20 + r() * 150, y + 20 + r() * 100, { angle: int(-90, 90), square: chance(0.2) });
    if (kind === "circle") return core.circleFromDrag(x, y, x + 10 + r() * 80, y);
    const ring = Array.from({ length: int(3, 8) }, (_, i): Point => [x + Math.cos(i) * (20 + r() * 70), y + Math.sin(i) * (20 + r() * 70)]);
    return kind === "poly" ? core.polyFromClicks(ring) : core.freeFromHand(stroke(true));
  };
  const filled = (skip: ListName[] = []) => core.LISTS.filter((l) => !skip.includes(l) && doc()[l].length);
  const someOf = (list: ListName): TownEntry => pick(doc()[list] as TownEntry[]);
  const some = () => {
    const list = pick(filled());
    return { list, item: someOf(list) };
  };
  const ids = () => Array.from({ length: int(1, 3) }, () => some().item.id);
  const add = <L extends ListName>(list: L, word: string, entry: object | null, index?: number) => {
    if (entry) store.edit("add " + list, (e) => e.add(list, { id: e.newId(word), ...entry } as never, index));
  };
  const put = (list: ListName, item: TownEntry | null) => {
    if (item) store.edit("put " + list, (e) => e.put(list, item as never));
  };
  const view = (item: TownEntry): View => {
    const scale = pick([0.35, 1, 3, 7]);
    const at = "x" in item && typeof item.x === "number" ? [item.x, item.y as number] : point();
    return { scale, originX: at[0] - 600 / scale, originY: at[1] - 400 / scale, width: 1200, height: 800 };
  };

  const acts: Record<string, () => void> = {
    move: () => core.moveItems(store, ids(), int(-40, 40) + r(), int(-40, 40)),
    remove: () => core.removeItems(store, ids(), { force: chance(0.3) }),
    copy: () => core.copyItems(store, ids(), int(-30, 30), int(-30, 30)),
    // Only a thing is named, never a name: the interface cannot do that, and the store refuses it (openable.test.ts).
    name: () => core.nameItem(store, someOf(pick(filled(["names"]))).id, chance(0.8) ? "Name " + int(0, 999) : ""),
    lock: () => {
      const { list, item } = some();
      core.changeItem(store, list, item.id, { locked: chance(0.5) ? true : undefined });
    },
    building: () => add("buildings", "b", core.newBuilding(doc(), pick(core.BUILDING_ORDER), ...point(), { free: chance(0.3), angle: int(-180, 180), storeys: chance(0.3) ? int(1, 6) : undefined, roof: chance(0.3) ? "slate" : undefined }), chance(0.3) ? int(0, 5) : undefined),
    face: () => {
      if (doc().buildings.length) put("buildings", core.faceRoad(doc(), pick(doc().buildings), { clear: chance(0.7) }));
    },
    object: () => add("objects", "o", core.newObject(pick(Object.keys(core.OBJECTS)), ...point(), { angle: int(-180, 180), scale: pick([0.5, 1, 1.5, 2]) })),
    road: () => add("roads", "r", core.newRoad(stroke(false), pick(core.ROAD_ORDER), doc().roads, { clicked: chance(0.4), width: chance(0.3) ? int(4, 60) : undefined })),
    roadJoin: () => {
      if (!doc().roads.length) return;
      const other = pick(doc().roads), end = chance(0.5) ? other.line[0] : other.line[other.line.length - 1];
      add("roads", "r", core.newRoad([near(end, 300), near(end, 100), near(end, 14)], pick(core.ROAD_ORDER), doc().roads, { clicked: chance(0.5) }));
    },
    water: () => add("waters", "w", core.newWater(stroke(chance(0.25)), pick([9, 18, 40, 80]), chance(0.25) ? "erase" : "add", { clicked: chance(0.3) })),
    field: () => {
      const s = shape();
      if (s) add("fields", "f", core.newField(s, pick(core.CROP_ORDER), pick(["none", "hedge", "fence", "wall"] as const)));
    },
    wood: () => {
      const s = chance(0.4) ? core.brushFromHand(stroke(false), int(20, 90)) : shape();
      if (s) add("woods", "g", core.newWood(s, pick(core.WOOD_ORDER), chance(0.25) ? "erase" : "add"));
    },
    wall: () => add("walls", "l", core.newWall(stroke(false), pick(core.WALL_ORDER))),
    trace: () => {
      if (doc().traces.length < 6) add("traces", "t", core.newTrace(PNG, [int(100, 900), int(100, 900)], ...point(), int(50, 700)));
      else core.removeItems(store, [pick(doc().traces).id], { force: true });
    },
    traceSize: () => {
      if (doc().traces.length) put("traces", core.scaleTrace(pick(doc().traces), point(), point(), int(20, 600)));
    },
    settings: () =>
      store.edit("settings", (e) => {
        e.set("style", pick(["painted", "ink", "storybook"] as const));
        if (chance(0.5)) e.set("name", "Town " + int(0, 999));
        if (chance(0.15)) e.set("size", [int(core.MIN_SIZE, 1800), int(core.MIN_SIZE, 1200)]);
        if (chance(0.3)) e.set("setting", pick(["town", "village", "city"]));
      }),
    crossing: () => {
      if (!doc().roads.length) return;
      const road: Road = pick(doc().roads);
      core.changeItem(store, "roads", road.id, { crossing: pick(["bridge", "ford", undefined] as const), width: chance(0.3) ? int(4, 60) : road.width });
    },
    drag: () => {
      const list = pick(filled(["names"])), item = someOf(list), v = view(item);
      const handles = core.handlesFor(list, item, v);
      if (!handles.length) return;
      const h = pick(handles), at = core.handleAt(handles, h.x + 1, h.y - 1) ?? h;
      const drag = core.startHandle(list, item, at, v, at.x + 2, at.y - 3);
      put(list, drag(at.x + int(-120, 120), at.y + int(-120, 120), { shift: chance(0.3), alt: chance(0.3) }));
    },
    turn: () => {
      const list = pick(filled(["names"]));
      put(list, core.turnedTo(list, someOf(list), int(-360, 360) + r()));
    },
    point: () => {
      const list = pick(filled(["names", "buildings", "objects", "traces", "waters"]));
      const item = someOf(list);
      const shaped = item as Field | Wood;
      if (shaped.shape?.type === "rect" || shaped.shape?.type === "circle" || shaped.shape?.type === "brush") return;
      const points = "line" in item ? item.line : shaped.shape.type === "poly" || shaped.shape.type === "free" ? shaped.shape.points : [];
      if (!points.length) return;
      if (chance(0.5)) put(list, core.withoutPoint(list, item, int(0, points.length - 1)));
      else put(list, core.withPointAt(list, item, ...near(points[int(0, points.length - 1)], 6), 30));
    },
    corner: () => {
      const list = pick((["fields", "woods"] as const).filter((l) => doc()[l].length));
      const item = someOf(list) as Field | Wood;
      if (item.shape.type === "brush") return put(list, { ...item, shape: core.turnShape(item.shape, int(-180, 180)) });
      const what = pick(["move", "free", "add", "remove", "corners", "turn"] as const), p = point();
      let next: Shape | null = item.shape;
      const corners = core.cornersOf(item.shape).length || 12;
      if (what === "move" || what === "free") next = core.moveCorner(item.shape, int(0, Math.min(3, corners - 1)), ...p, what === "free");
      if (what === "add") {
        const e = core.edgeAt(item.shape, ...p);
        next = core.addCorner(item.shape, e.after, ...p);
      }
      if (what === "remove") next = core.removeCorner(item.shape, int(0, corners - 1));
      if (what === "corners") next = core.toCorners(item.shape);
      if (what === "turn") next = core.moveShape(core.turnShape(item.shape, int(-180, 180)), int(-20, 20), int(-20, 20));
      if (next) put(list, { ...item, shape: next, ...(list === "fields" ? { rows: core.longSide(next) } : {}) } as TownEntry);
    },
    undo: () => {
      for (let i = int(1, 4); i > 0; i--) store.undo();
    },
    // back a few steps and forward again, or a part of the way, so that redo has something to do
    redo: () => {
      const back = int(1, 4);
      for (let i = back; i > 0; i--) store.undo();
      for (let i = int(1, back); i > 0; i--) store.redo();
    },
  };
  const what = pick(Object.keys(acts));
  try {
    acts[what]();
  } catch (e) {
    // the store refuses an entry that its file's rules refuse, for example a thing dragged far past its largest size
    return what + " refused: " + (e as Error).message;
  }
  return what;
}
