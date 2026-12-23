// The town document and its history. Ported from the town editor prototype's document.test.mjs.
import { test } from "vitest";
import assert from "node:assert/strict";
import { newTown, saveTown, loadTown, TownFileError, createStore, moveItems, removeItems, copyItems, changeItem, nameItem, newBuilding, newObject, newRoad, newWater, newField, newWood, newWall, newTrace, scaleTrace, turnedTo, BUILDING_ORDER, OBJECTS, LISTS, ROAD_ORDER, CROP_ORDER } from "../../src/town/core";
import type { Building, ListName, TownDocument, TownEntry } from "../../src/town/core";
import { PNG, sampleText as text, openSample as open, seeded as random } from "./helpers";

type Loose = Record<string, any>; // a parsed file that the test is about to damage, so no type can describe it

test("a town survives saving and opening", () => {
  assert.equal(saveTown(open()), text);
  const t = newTown({ name: "X" });
  assert.deepEqual(loadTown(saveTown(t)), t);
  assert.equal(t.style, "painted");
});

test("a damaged file is turned away with a plain message, and nothing else is thrown", () => {
  const d = (): Loose => JSON.parse(text);
  const cases: Record<string, string> = { "cut short": text.slice(0, 5000), nothing: "", "a list": "[]", "another file": '{"a":1}', newer: JSON.stringify({ ...d(), version: 99 }), "no version": JSON.stringify({ ...d(), version: undefined }), "no roads": JSON.stringify({ ...d(), roads: undefined }), "a silly size": JSON.stringify({ ...d(), size: [1, 1e9] }) };
  const spoil = (f: (t: Loose) => void) => {
    const t = d();
    f(t);
    return JSON.stringify(t);
  };
  cases["a line with text in it"] = spoil((t) => { t.roads[0].line[1] = ["a", 2]; });
  cases["an unknown building"] = spoil((t) => { t.buildings[3].kind = "castle"; });
  cases["a kind from the language itself"] = spoil((t) => { t.buildings[3].kind = "constructor"; });
  cases["the same id twice"] = spoil((t) => { t.objects[1].id = t.objects[0].id; });
  cases["a name of nothing"] = spoil((t) => { t.names.push({ id: "zz", text: "Lost", of: "gone" }); });
  cases["an empty entry"] = spoil((t) => { t.woods[0] = null; });
  cases["a trace from the web"] = spoil((t) => { t.traces.push({ id: "tr", name: "x", src: "https://example.org/a.png", x: 1, y: 1, length: 9, depth: 9, angle: 0, opacity: 1 }); });
  cases["a colour with text"] = spoil((t) => { t.objects[0].colour = "red"; });
  for (const [name, c] of Object.entries(cases))
    assert.throws(
      () => loadTown(c),
      (e: Error) => {
        assert.ok(e instanceof TownFileError, `${name}: ${e.stack}`);
        assert.match(e.message, /Nothing was changed\.$/);
        assert.doesNotMatch(e.message, /undefined|null|NaN|JSON|Object/, name);
        return true;
      },
      name,
    );
});

test("every way of removing one value from the file is either still a town or turned away, never a crash", () => {
  const t: Loose = JSON.parse(text);
  let n = 0;
  for (const l of LISTS) {
    const o = t[l][0];
    if (!o) continue;
    for (const k of Object.keys(o))
      for (const v of [undefined, null, "x", -1, {}, []]) {
        const c = { ...t, [l]: [{ ...o, [k]: v }, ...t[l].slice(1)] };
        n++;
        try {
          loadTown(JSON.stringify(c));
        } catch (e) {
          assert.ok(e instanceof TownFileError, `${l}.${k} = ${JSON.stringify(v)}: ${(e as Error).stack}`);
        }
      }
  }
  assert.ok(n > 100);
});

test("undo and redo go through a long random history to the very same text, order included", () => {
  for (const seed of [1, 2, 3, 4]) {
    const r = random(seed);
    const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)];
    const s = createStore(open()), at = [saveTown(s.doc)];
    const P = (): [number, number] => [Math.round(r() * 1300), Math.round(r() * 800)];
    const some = () => {
      const l = pick(LISTS.filter((q) => q !== "names" && s.doc[q].length));
      return pick(s.doc[l] as TownEntry[]).id;
    };
    const acts = [
      () => moveItems(s, [some(), some()], 7, -3),
      () => removeItems(s, [some(), some()]),
      () => copyItems(s, [some()]),
      () => nameItem(s, some(), "N" + r()),
      () => nameItem(s, some(), ""),
      () => s.edit("b", (e) => e.add("buildings", { id: e.newId("b"), ...newBuilding(s.doc, pick(BUILDING_ORDER), ...P()) }, Math.floor(r() * 5))),
      () => s.edit("o", (e) => e.add("objects", { id: e.newId("o"), ...newObject(pick(Object.keys(OBJECTS)), ...P()) })),
      () => {
        const n = newRoad([P(), P(), P()], pick(ROAD_ORDER), s.doc.roads);
        if (n) s.edit("r", (e) => e.add("roads", { id: e.newId("r"), ...n }));
      },
      () => s.edit("w", (e) => e.add("waters", { id: e.newId("w"), ...newWater([P(), P()], 30) })),
      () => s.edit("f", (e) => e.add("fields", { id: e.newId("f"), ...newField({ type: "circle", x: 50, y: 50, radius: 20 }, pick(CROP_ORDER)) })),
      () => s.edit("t", (e) => e.add("traces", { id: e.newId("t"), ...newTrace(PNG, [200, 100], ...P(), 300) })),
      () =>
        s.edit("style", (e) => {
          e.set("style", pick(["painted", "ink", "storybook"] as const));
          e.set("name", "T" + r());
        }),
      () => {
        const b = pick(s.doc.buildings);
        changeItem(s, "buildings", b.id, { roof: "slate", locked: r() < 0.5 ? true : undefined });
      },
    ];
    for (let k = 0; k < 200; k++) {
      const b: TownDocument = s.doc;
      pick(acts)();
      if (s.doc !== b) at.push(saveTown(s.doc));
    }
    assert.ok(at.length > 120);
    loadTown(at[at.length - 1]);
    for (let k = at.length - 2; k >= 0; k--) {
      s.undo();
      assert.equal(saveTown(s.doc), at[k]);
    }
    assert.equal(s.undo(), null);
    assert.equal(s.canUndo, null);
    for (let k = 1; k < at.length; k++) {
      s.redo();
      assert.equal(saveTown(s.doc), at[k]);
    }
    assert.equal(s.redo(), null);
    for (let k = 0; k < 60; k++) s.undo();
    s.edit("new", (e) => e.set("name", "branch"));
    assert.equal(s.canRedo, null);
  }
});

test("an edit that fails halfway changes nothing and leaves no step", () => {
  const s = createStore(open()), before = s.doc;
  assert.throws(() =>
    s.edit("x", (e) => {
      e.remove("roads", s.doc.roads[0].id);
      e.put("buildings", { ...s.doc.buildings[0], length: NaN });
    }),
  );
  assert.equal(s.doc, before);
  assert.equal(s.canUndo, null);
  assert.equal(s.edit("nothing", (e) => e.put("buildings", { ...s.doc.buildings[0] })), before);
  assert.equal(s.canUndo, null);
});

test("a town cannot be changed behind the back of the history", () => {
  const s = createStore(open());
  assert.throws(() => { s.doc.buildings[0].x = 5; }, TypeError);
  assert.throws(() => { s.doc.roads.push({} as never); }, TypeError);
  assert.throws(() => { s.doc.roads[0].line[0][0] = 1; }, TypeError);
});

test("removing a thing removes its name, and one undo brings both back", () => {
  const s = createStore(open()), n = s.doc.names.find((q) => q.of && s.doc.buildings.some((b) => b.id === q.of))!, was = saveTown(s.doc);
  removeItems(s, [n.of!]);
  assert.equal(s.doc.names.some((q) => q.id === n.id), false);
  loadTown(saveTown(s.doc));
  s.undo();
  assert.equal(saveTown(s.doc), was);
});

test("a locked thing is not moved or deleted with the rest", () => {
  const s = createStore(open()), [a, b] = s.doc.buildings;
  changeItem(s, "buildings", a.id, { locked: true });
  moveItems(s, [a.id, b.id], 10, 0);
  assert.equal((s.find(a.id)!.item as Building).x, a.x);
  assert.equal((s.find(b.id)!.item as Building).x, b.x + 10);
  removeItems(s, [a.id, b.id]);
  assert.ok(s.find(a.id));
  assert.equal(s.find(b.id), null);
});

test("several trace pictures can be locked, sized to a known distance and turned", () => {
  const s = createStore(newTown());
  s.edit("t", (e) => {
    for (let i = 0; i < 3; i++) e.add("traces", { id: e.newId("t"), ...newTrace(PNG, [400, 200], 100 + i * 50, 100, 200, "P" + i) });
  });
  const [t] = s.doc.traces;
  assert.equal(t.depth, 100);
  const u = scaleTrace(t, [100, 100], [150, 100], 100);
  assert.equal(u.length, 400);
  assert.equal(u.depth, 200);
  assert.equal(turnedTo("traces" as ListName, t, 30).angle, 30);
  changeItem(s, "traces", t.id, { locked: true });
  moveItems(s, s.doc.traces.map((q) => q.id), 5, 5);
  assert.deepEqual(s.doc.traces.map((q) => q.x), [100, 155, 205]);
  loadTown(saveTown(s.doc));
});

test("walls and woods are made ready to store", () => {
  const s = createStore(newTown());
  s.edit("a", (e) => {
    e.add("walls", { id: "w1", ...newWall([[10, 10], [80, 10]], "town")! });
    e.add("woods", { id: "g1", ...newWood({ type: "circle", x: 300, y: 300, radius: 40 }) });
  });
  assert.equal(loadTown(saveTown(s.doc)).walls.length, 1);
});
