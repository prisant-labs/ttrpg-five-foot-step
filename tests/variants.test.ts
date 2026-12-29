// A colour or material for an object (#47): props.variant and the lists in src/core/variants.ts. The clicks and the pixels are in e2e/editor-variants.cjs.
import { describe, expect, it } from "vitest";
import {
  CATALOG, CATALOG_BY_ID, DRESS_THEMES, Generators, Library, SCATTER_KINDS, SETTINGS, VARIANTS, addPersonal, createHistory, cutArea, dressRoom, emptyLibrary, joinLibraries, makeCell, makeMap, makeObject, makePersonal, migrate,
  moveArea, playerView, readLibraryFile, repaint, scatterDecor, serialize, stampArea, turnPiece, variantOf, variantsOf, writeLibrary, type GridMap, type Level, type MapObject,
} from "../src/core";
import { C } from "../src/birdseye/data";
import { Render2D } from "../src/editor/render2d";
import { SPRITES, paintSprite } from "../src/editor/sprites";

type Loose = any; // props as a damaged or newer file may hold them
const TYPES = Object.keys(VARIANTS), chosen = TYPES.flatMap((t) => VARIANTS[t].list.filter((v) => v.id).map((v) => [t, v.id] as const));
const make = (typeId: string, x: number, y: number, variant?: unknown): MapObject => { const o = makeObject(typeId, x, y); if (variant !== undefined) (o.props as Loose).variant = variant; return o; };
const hall = (...objects: MapObject[]): { map: GridMap; L: Level } => {
  const map = makeMap({ width: 16, height: 12 }), L = map.levels[0];
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) L.cells[y][x] = makeCell("stone");
  L.objects.push(...objects); return { map, L };
};
const text = (map: GridMap) => JSON.stringify(serialize(map)), reload = (t: string) => migrate(JSON.parse(t)) as GridMap;
const choices = (objects: { typeId: string; props: Loose }[]) => objects.map((o) => o.typeId + ":" + o.props.variant).sort();

describe("the lists of choices", () => {
  it("belong to the two tables, which share one, the banner and the statue", () => {
    expect(TYPES).toEqual(["table", "round_table", "banner", "statue"]);
    expect(VARIANTS.table).toBe(VARIANTS.round_table);
    for (const t of TYPES) expect(CATALOG_BY_ID[t], t).toBeDefined();
    expect(TYPES.map((t) => VARIANTS[t].list.length)).toEqual([4, 4, 6, 4]);
  });
  it("start with the default, which has no id and no colours, and name each choice in one word", () => {
    for (const t of TYPES) {
      const { list } = VARIANTS[t];
      expect([list[0].id, list[0].paint]).toEqual(["", undefined]);
      for (const key of ["id", "name"] as const) expect(new Set(list.map((v) => v[key])).size, t).toBe(list.length);
      for (const v of list) expect(v.name).toMatch(/^[A-Z][a-z]+$/);
      for (const v of list.slice(1)) { expect(v.id).toMatch(/^[a-z]+$/); expect(Object.keys(v.paint!).length).toBeGreaterThan(0); }
    }
  });
  it("name colours that the drawing kits have, as #rrggbb, because Print and Parchment leave any other form alone", () => {
    for (const t of TYPES) for (const v of VARIANTS[t].list.slice(1)) for (const [k, hex] of Object.entries(v.paint!)) { expect(hex).toMatch(/^#[0-9a-f]{6}$/); expect(Object.keys(C)).toContain(k); }
  });
  it("differ from each other and from the default in every drawing, and leave the usual colours as they were", () => {
    /** What a drawing does to its canvas, as text. */
    const record = (draw: (c: CanvasRenderingContext2D) => void) => {
      const log: string[] = [], known: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 };
      const c = new Proxy(known, { get: (t, k: string) => (k in t ? t[k] : k === "getTransform" ? undefined : (...a: unknown[]) => { log.push(k + a.map((x) => (typeof x === "object" ? "" : x))); return { addColorStop: (n: number, s: string) => log.push(n + s) }; }), set: (t, k: string, v) => { t[k] = v; log.push(k + "=" + (typeof v === "object" ? "" : v)); return true; } });
      draw(c as unknown as CanvasRenderingContext2D); return log.join("\n");
    };
    const icon = (t: string, id: string) => record((c) => Render2D.thumb({ width: 80, getContext: () => c } as unknown as HTMLCanvasElement, CATALOG_BY_ID[t], "dungeon", { variant: id }));
    const sprite = (t: string, id: string) => record((c) => paintSprite(SPRITES[t], variantOf(make(t, 0, 0, id)))(c, null));
    for (const draw of [icon, sprite]) for (const t of TYPES) {
      const plain = draw(t, ""), all = VARIANTS[t].list.map((v) => draw(t, v.id));
      expect(plain.length).toBeGreaterThan(200);
      expect(new Set(all).size, t).toBe(all.length);
      expect(draw(t, "")).toBe(plain); expect(draw(t, "from-a-later-version")).toBe(plain);
    }
  });
});

describe("the choice of an object", () => {
  it("is found by its id in the object's own list only", () => {
    for (const [t, id] of chosen) expect(variantOf(make(t, 0, 0, id))?.id).toBe(id);
    expect(variantOf(make("table", 0, 0))).toBeNull(); expect(variantOf(make("table", 0, 0, ""))).toBeNull();
    expect(variantOf(make("table", 0, 0, "blue"))).toBeNull(); expect(variantOf(make("chest", 0, 0, "pine"))).toBeNull();
    expect(variantOf({ typeId: "table" })).toBeNull();
    expect(CATALOG.filter((e) => variantsOf(e.typeId)).map((e) => e.typeId).sort()).toEqual([...TYPES].sort());
  });
  it("is the default for a value that is no text, or is the name of something every object has", () => {
    for (const v of [null, 0, 1, true, {}, [], ["pine"], { id: "pine" }, "__proto__", "toString", "constructor", "PINE", " pine", "x".repeat(1e5)]) for (const t of [...TYPES, "__proto__", "toString", "gone"]) expect(variantOf({ typeId: t, props: { variant: v as Loose } }), t + " " + String(v).slice(0, 20)).toBeNull();
    for (const t of ["__proto__", "toString", "constructor"]) expect(variantsOf(t)).toBeNull();
  });
  it("paints with the colours of the choice, and puts the usual ones back when the drawing fails", () => {
    const kit: Record<string, string> = { wood: "a", woodDk: "b", red: "c" }, before = { ...kit }, pine = VARIANTS.table.list[1];
    let seen = {};
    expect(() => repaint(kit, pine, (hex) => hex, () => { seen = { ...kit }; throw new Error("a broken drawing"); }, { woodD: "woodDk" })).toThrow("a broken drawing");
    expect(seen).toEqual({ wood: pine.paint!.wood, woodDk: pine.paint!.woodD, red: "c" });
    expect(kit).toEqual(before);
    repaint(kit, null, (hex) => hex, () => { seen = { ...kit }; }); expect(seen).toEqual(before);
  });
});

describe("the choice in a saved map", () => {
  it("is written as props.variant in schema version 2, and the map loads byte for byte", () => {
    const { map } = hall(...chosen.map(([t, id], i) => make(t, (i % 5) * 3, Math.floor(i / 5) * 3, id))), saved = text(map), back = reload(saved);
    expect(JSON.parse(saved).schemaVersion).toBe(2);
    expect(back.levels[0].objects.map((o) => [o.typeId, o.props.variant])).toEqual(chosen.map((c) => [...c]));
    expect(text(back)).toBe(saved);
  });
  it("is not written for the default", () => {
    expect(text(hall(...TYPES.map((t, i) => make(t, i * 3, 0))).map)).not.toContain("variant\":\"");
    expect(Object.keys(serialize(hall(make("table", 0, 0)).map).levels[0].objects[0].props)).toEqual(["locked", "trapDC", "label", "linkedLevelId", "linkedObjectId"]);
  });
  it("is kept when this version does not know it, whatever it is", () => {
    for (const v of ["teak", "__proto__", "toString", 7, null, false, ["pine"], { b: 1, a: { __proto__: null, z: 2 } }]) for (const t of ["table", "chest", "from_a_later_version"]) {
      const { map } = hall(make(t, 1, 1, v)), saved = text(map), back = reload(saved);
      expect(back.levels[0].objects[0].props.variant).toEqual(v); expect(text(back)).toBe(saved);
    }
  });
});

describe("the choice goes along", () => {
  const RECT = { x0: 0, y0: 0, x1: 8, y1: 6 };
  const set = () => hall(make("table", 1, 1, "pine"), make("round_table", 4, 1, "ebony"), make("banner", 1, 4, "blue"), make("statue", 3, 4, "marble"), make("statue", 5, 4, "jade"), make("table", 6, 5));
  const all = ["banner:blue", "round_table:ebony", "statue:jade", "statue:marble", "table:pine", "table:undefined"];
  it("with an area that is cut, turned, moved and stamped", () => {
    const { map, L } = set(), { piece } = cutArea(L, RECT)!, h = createHistory(), before = text(map);
    expect(choices(piece.objects)).toEqual(all); expect(choices(turnPiece(piece).objects)).toEqual(all);
    h.begin("Move"); for (const op of moveArea(map, L, RECT, { x: 2, y: 2 }, 1).ops) h.exec(map, op); h.commit();
    expect(choices(L.objects)).toEqual(all);
    h.undo(map); expect(text(map)).toBe(before); h.redo(map); expect(choices(L.objects)).toEqual(all);
    const other = hall(); for (const op of stampArea(other.map, other.L, piece, { x: 5, y: 3 }).ops) h.exec(other.map, op);
    expect(choices(other.L.objects)).toEqual(all);
  });
  it("in the DM's own prebuilts and in their file", () => {
    const made = makePersonal(cutArea(set().L, RECT)!.piece, "Hall"); if (!made.ok) throw new Error(made.reason);
    const added = addPersonal(emptyLibrary(), made.prebuilt); if (!added.ok) throw new Error(added.reason);
    const file = writeLibrary(added.library), back = readLibraryFile(file); if (!back.ok) throw new Error(back.reason);
    expect(choices(back.library.prebuilts[0].objects)).toEqual(all); expect(writeLibrary(back.library)).toBe(file);
    const joined = joinLibraries(emptyLibrary(), back.library); expect(joined.ok && choices(joined.library.prebuilts[0].objects)).toEqual(all);
  });
  it("to the Player copy, because players see it", () => { expect(choices(playerView(set().L).objects)).toEqual(all); });
  it("through Undo and Redo of a change", () => {
    const { map, L } = set(), h = createHistory(), a = L.objects[0], b = { ...a, props: { ...a.props, variant: "cherry" } };
    h.exec(map, { t: "obj", L: L.id, id: a.id, idx: null, a: structuredClone(a), b });
    expect(L.objects[0].props.variant).toBe("cherry"); h.undo(map); expect(L.objects[0].props.variant).toBe("pine"); h.redo(map); expect(L.objects[0].props.variant).toBe("cherry");
  });
});

it("no setting, prebuilt, dressed room or scatter stroke makes a choice", () => {
  const free = (objects: { props: Loose }[], what: string) => expect(objects.some((o) => "variant" in o.props), what).toBe(false);
  for (const s of SETTINGS) for (const L of Generators.newMap(s.settingId, "gridwalk", { levels: Generators.defaultLevels(s.settingId) }).levels) free(L.objects, s.settingId);
  for (const p of Library.PREFABS) free(Library.get(p.id)!.objects, p.id);
  const { map, L } = hall(make("table", 6, 6, "pine")), floor = L.cells.flatMap((row, y) => row.map((_, x) => ({ x, y })));
  for (const t of DRESS_THEMES) free(dressRoom(map, L.id, 3, 3, t.id, "seed").objects, t.id);
  for (const k of SCATTER_KINDS) free(scatterDecor(map, L.id, floor, k.id, "seed"), k.id);
});
