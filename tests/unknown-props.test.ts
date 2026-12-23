/* Unknown props keys with deeply nested values (issue #297, fixed key order).
   canonical() sorts the keys of such a value to a depth of 100 and keeps anything deeper as it arrived. Sorting calls itself once for each level,
   so without a stop a very deep value ends in a stack overflow, and a file that opened before no longer opens.
   The values are built in memory and walked with loops: JSON.parse and JSON.stringify have limits of their own, which differ by engine. */
import { describe, expect, it } from "vitest";
import { Generators, serialize } from "../src/core";

type Nested = Record<string, unknown>;

/** A small map whose first object holds the value under a key this version does not know, and that key's value as it would be saved. */
function savedAs(value: unknown): unknown {
  const map = Generators.newMap("dungeon", "deep", { levels: 1, width: 16, height: 16 });
  (map.levels[0].objects[0].props as unknown as Nested).deep = value;
  return (serialize(map).levels[0].objects[0].props as unknown as Nested).deep;
}

describe("a deeply nested unknown value in props", () => {
  it.each(["objects", "lists", "objects and lists in turn"])("of %s, 100,000 levels deep, is saved whole and without a stack overflow", (kind) => {
    const DEPTH = 100000;
    const isList = (level: number) => kind === "lists" || (kind !== "objects" && level % 2 === 0);
    let value: unknown = "end";
    for (let level = DEPTH; level >= 1; level--) value = isList(level) ? [value] : { a: value };

    let out = savedAs(value), level = 1;
    for (; out !== "end"; level++) {
      if (Array.isArray(out) !== isList(level)) throw new Error("level " + level + " changed its kind");
      out = Array.isArray(out) ? out[0] : (out as Nested).a;
    }
    expect(level - 1).toBe(DEPTH);
  });

  it("has its keys sorted down to level 100, and kept as they arrived below it", () => {
    let value: unknown = "end";
    for (let level = 102; level >= 1; level--) value = { z: level, a: value };

    let out = savedAs(value);
    const orders: string[] = [];
    while (out !== "end") { orders.push(Object.keys(out as Nested).join("")); out = (out as Nested).a; }
    expect(orders).toEqual([...Array(100).fill("az"), "za", "za"]);
  });

  it("counts a list as a level too", () => {
    // 99 objects hold a list at level 100, so the object inside that list is at level 101.
    const wrap = (objects: number) => { let v: unknown = [{ z: 1, a: 2 }]; for (let i = 0; i < objects; i++) v = { a: v }; return v; };
    const innermost = (v: unknown) => { while (!Array.isArray(v)) v = (v as Nested).a; return Object.keys((v as Nested[])[0]).join(""); };
    expect(innermost(savedAs(wrap(98)))).toBe("az");
    expect(innermost(savedAs(wrap(99)))).toBe("za");
  });
});
