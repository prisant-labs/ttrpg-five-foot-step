// The DM's own prebuilts as data (src/core/personal.ts): the stored form, damaged text, and the library of them.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  Generators, LIBRARY_MAX_CHARS, Library, PERSONAL_GROUP, PERSONAL_MAX_SIDE, SETTINGS, addPersonal, clone, createHistory, cutArea, emptyLibrary, findPrebuilt, joinLibraries, listPersonal, makeCell, makeEdge, makeMap, makeObject,
  makePersonal, migrate, PERSONAL_MAX_FLOOR_TEXT, personalGroups, pieceIsEmpty, readLibrary, readPersonal, readPiece, removePersonal, removeUnread, renamePersonal, serialize, setEdge, stampArea, turnPiece, writeLibrary,
  type PersonalLibrary, type PersonalPrebuilt, type Piece,
} from "../src/core";

type Loose = any; // a stored prebuilt that a test damages
const text = (v: unknown) => JSON.stringify(v);
/** A 3 by 2 room with one of everything a recipe loses. */
function room(note = "Loose board"): Piece {
  const m = makeMap({ width: 8, height: 8 }), L = m.levels[0];
  for (let y = 1; y <= 2; y++) for (let x = 1; x <= 3; x++) L.cells[y][x] = makeCell("stone", x === 2 && y === 2 ? note : "");
  L.cells[1][1]!.passable = false;
  setEdge(L, 2, 3, "n", makeEdge(2, 3, "n", "door", "open", "double")); setEdge(L, 4, 1, "w", makeEdge(4, 1, "w", "window", null, "stained")); setEdge(L, 1, 1, "w", makeEdge(1, 1, "w", "window", null, "rose_window_of_a_newer_build"));
  const goblin = makeObject("goblin", 1, 2), trap = makeObject("spike_trap", 2, 1), table = makeObject("table", 3, 1), odd = makeObject("orrery_of_a_newer_build", 0, 2);
  goblin.props.label = "Goblin 2"; goblin.props.side = "ally"; trap.props.trapDC = 15; Object.assign(table, { w: 4, h: 1 }); Object.assign(odd, { w: 2 });
  odd.props = Object.fromEntries([...Object.entries(odd.props), ...Object.entries(JSON.parse('{"zeta":{"b":1,"a":2},"__proto__":{"x":1},"alpha":[1]}'))]) as typeof odd.props;
  L.objects.push(goblin, trap, table, odd);
  return cutArea(L, { x0: 1, y0: 1, x1: 3, y1: 2 })!.piece;
}
const made = (name = "Tavern", group?: string, piece = room()): PersonalPrebuilt => { const r = makePersonal(piece, name, group); if (!r.ok) throw new Error(r.reason); return r.prebuilt; };
const libraryOf = (...list: PersonalPrebuilt[]): PersonalLibrary => list.reduce((lib, p) => { const r = addPersonal(lib, p); if (!r.ok) throw new Error(r.reason); return r.library; }, emptyLibrary());
const read = (s: string) => { const r = readLibrary(s); if (!r.ok) throw new Error(r.reason); return r; };
const pieceOf = ({ w, h, cells, edges, objects }: Piece): Piece => ({ w, h, cells, edges, objects });
/** One stored prebuilt as plain data, to damage. */
const stored = (): Loose => JSON.parse(writeLibrary(libraryOf(made()))).prebuilts[0];

describe("the stored form", () => {
  it("holds everything the piece holds", () => {
    const piece = room(), lib = libraryOf(made("Tavern", "Buildings", piece)), back = read(writeLibrary(lib));
    expect(back.problems).toEqual([]);
    expect(back.library).toEqual(lib);
    const p = back.library.prebuilts[0];
    expect([p.name, p.group, p.w, p.h]).toEqual(["Tavern", "Buildings", 3, 2]);
    expect(pieceOf(p)).toEqual(piece);
    expect(Object.keys(p.objects[3].props)).toContain("__proto__");
    expect(writeLibrary(back.library)).toBe(writeLibrary(lib));
  });

  it("stamps on another map the same as the area it came from", () => {
    const piece = room(), p = read(writeLibrary(libraryOf(made("Tavern", undefined, piece)))).library.prebuilts[0], m = makeMap({ width: 9, height: 9 }), h = createHistory();
    for (const op of stampArea(m, m.levels[0], p, { x: 2, y: 4 }).ops) h.exec(m, op);
    expect(cutArea(m.levels[0], { x0: 2, y0: 4, x1: 4, y1: 5 })!.piece).toEqual(piece);
  });

  it("keeps two squares apart that differ in one thing only", () => {
    const base = makeCell("stone"), cells = [[base, { ...base, difficult: true }, { ...base, passable: false }, { ...base, note: "Wet" }, { ...base, terrainId: "dirt" }]], piece: Piece = { w: 5, h: 1, cells, edges: [], objects: [] };
    expect(read(writeLibrary(libraryOf(made("Strip", undefined, piece)))).library.prebuilts[0].cells).toEqual(cells);
  });

  it("writes a floor in far less text than the piece has", () => {
    const piece: Piece = { w: 30, h: 30, cells: Array.from({ length: 30 }, () => Array.from({ length: 30 }, () => makeCell("stone"))), edges: [], objects: [] };
    expect(writeLibrary(libraryOf(made("Yard", undefined, piece))).length).toBeLessThan(text(piece).length / 25);
  });

  it("does not take a piece it could not read again, and says why", () => {
    const why = (piece: Piece, name = "Hall") => { const r = makePersonal(piece, name); return r.ok ? "" : r.reason; };
    expect(why(room(), "  ")).toBe("It has no name.");
    expect(why({ w: 1, h: 1, cells: [[null]], edges: [], objects: [] })).toBe("It is empty.");
    const wide = PERSONAL_MAX_SIDE + 1;
    expect(why({ w: wide, h: 1, cells: [new Array(wide).fill(makeCell("stone"))], edges: [], objects: [] })).toBe("It is 101 by 1 squares. A prebuilt can have 100 by 100 at most.");
  });

  it("tidies a name, and puts a prebuilt with no group or an unknown one in My prebuilts", () => {
    expect(made("  The \n Prancing\tPony ").name).toBe("The Prancing Pony");
    expect([...made("🐉".repeat(200)).name]).toHaveLength(80);
    expect(made("A").group).toBe(PERSONAL_GROUP);
    expect(made("A", "Not a group").group).toBe(PERSONAL_GROUP);
    for (const g of personalGroups()) expect(made("A", g).group).toBe(g);
  });

  it("takes characters that nobody can see out of a name, and does not take a name of nothing else", () => {
    expect(made("Ta\u202evern\u0000 \u200b Hall").name).toBe("Tavern Hall"); // U+202E would turn the text after it round
    expect(made("\u{1f469}\u200d\u{1f373} Kitchen").name).toBe("\u{1f469}\u200d\u{1f373} Kitchen"); // the joiner makes one picture of two
    for (const name of ["\u200b", "\u0000", "\u200d", "\ufe0f \u2060", "\u200d".repeat(80) + "Hall"]) expect(makePersonal(room(), name), text(name)).toEqual({ ok: false, reason: "It has no name." });
  });
});

describe("a damaged stored form", () => {
  const damage: [string, (s: Loose) => unknown, string][] = [
    ["nothing", () => null, "It is not a prebuilt."], ["a list", () => [1], "It is not a prebuilt."], ["text", () => "x", "It is not a prebuilt."],
    ["a map", () => serialize(makeMap()), "It is a map, not a prebuilt."],
    ["no format number", (s) => { delete s.format; }, "It is not a prebuilt, or its version number is damaged."],
    ["a newer format", (s) => { s.format = 2; }, "It was saved by a newer version of the editor."],
    ["no name", (s) => { s.name = 7; }, "It has no name."],
    ["no size", (s) => { delete s.w; }, "Its size is missing or damaged."], ["half a square", (s) => { s.h = 1.5; }, "Its size is missing or damaged."],
    ["a huge size", (s) => { s.w = 1e9; }, "It is 1000000000 by 2 squares. A prebuilt can have 100 by 100 at most."],
    ["a row too few", (s) => { s.cells.pop(); }, "Its floor does not match its size."], ["a short row", (s) => { s.cells[0].pop(); }, "Its floor does not match its size."], ["no floors", (s) => { delete s.floors; }, "Its floor does not match its size."],
    ["a floor that is not listed", (s) => { s.cells[0][0] = 99; }, "Its floor is damaged."], ...Object.getOwnPropertyNames(Object.prototype).map((id): [string, (s: Loose) => unknown, string] => ["a floor with the id " + id, (s) => { s.floors[0].terrainId = id; }, "Its floor is damaged."]), ["a floor with no id", (s) => { s.floors[0].terrainId = ""; }, "Its floor is damaged."],
    ["no edges", (s) => { delete s.edges; }, "A wall, door or window in it is damaged or lies outside it."],
    ["an edge outside", (s) => { s.edges[0].x = 4; }, "A wall, door or window in it is damaged or lies outside it."],
    ["an edge on a side there is none", (s) => { s.edges[0].side = "e"; }, "A wall, door or window in it is damaged or lies outside it."],
    ["an unknown kind of edge", (s) => { s.edges[0].type = "none"; }, "A wall, door or window in it is damaged or lies outside it."],
    ["the same edge twice", (s) => { s.edges.push(s.edges[0]); }, "It has two walls, doors or windows in one place."],
    ["no objects", (s) => { s.objects = {}; }, "An object in it is damaged."], ["an object with no type", (s) => { delete s.objects[0].typeId; }, "An object in it is damaged."], ["an object with no props", (s) => { s.objects[0].props = null; }, "An object in it is damaged."],
    ["an object at an angle", (s) => { s.objects[0].rotation = 45; }, "An object in it is damaged."], ["an object of no size", (s) => { s.objects[0].w = 0; }, "An object in it is damaged."],
    ["an object outside", (s) => { s.objects[0].x = 3; }, "An object lies outside it."], ["an object left of it", (s) => { s.objects[0].x = -1; }, "An object lies outside it."],
    ["stairs", (s) => { s.objects[0].typeId = "stairs_up"; }, "It holds stairs or another way between levels, which would lead nowhere."],
    ["a link to another map", (s) => { s.objects[0].props.linkedObjectId = "obj_x"; }, "It holds stairs or another way between levels, which would lead nowhere."],
    ["nothing in it", (s) => { s.cells = s.cells.map((r: Loose) => r.map(() => null)); s.edges = []; s.objects = []; }, "It is empty."],
    ["lists inside lists without end", (s) => { let v: Loose = 1; for (let i = 0; i < 50_000; i++) v = [v]; s.objects[0].props.deep = v; }, "It is damaged and cannot be read."],
  ];
  it.each(damage)("%s", (_, change, reason) => {
    const s = stored(), v = change(s), r = readPersonal(v === undefined ? s : v);
    expect(r).toEqual({ ok: false, reason });
  });

  it("is refused, not thrown, when an area to save has the wrong shape", () => {
    for (const piece of [null, 7, {}, { w: 1, h: 1, cells: null, edges: [], objects: [] }, { w: 1, h: 1, cells: [null], edges: [], objects: [] }, { ...room(), objects: [{ typeId: "goblin", x: 0, y: 0 }] }]) expect(makePersonal(piece as unknown as Piece, "Hall").ok, text(piece)).toBe(false);
  });

  it("repairs a door state, a missing group and a strange id, as the loader of maps would", () => {
    const s = stored(); s.edges.find((e: Loose) => e.type === "door").state = "ajar"; delete s.group; s.id = "constructor";
    const r = readPersonal(s);
    if (!r.ok) throw new Error(r.reason);
    expect(r.prebuilt.edges.find((e) => e.type === "door")!.state).toBe("closed");
    expect(r.prebuilt.group).toBe(PERSONAL_GROUP);
    expect(r.prebuilt.id).toMatch(/^my_/);
  });

  const SEED = process.env.FC_SEED ? Number(process.env.FC_SEED) : process.env.CI ? 20261224 : Math.floor(Math.random() * 2 ** 31); // FC_SEED=<seed> replays a failure
  it("never throws, whatever the value or the text", async () => {
    await fc.assert(fc.property(fc.anything(), fc.string(), fc.json(), (v, s, j) => { readPersonal(v); readLibrary(s); readLibrary(j); readLibrary(v as string); readPiece(s); readPiece(j); readPiece(v as string); makePersonal(v as Piece, s); }), { seed: SEED, numRuns: 500 });
  });
  it("gives a prebuilt that can be stamped and saved, or a reason, after any one field is replaced", async () => {
    let good = 0;
    await fc.assert(fc.property(fc.array(fc.nat(), { minLength: 30, maxLength: 30 }), fc.oneof(fc.jsonValue(), fc.integer({ min: -3, max: 5 }), fc.constantFrom("n", "w", "door", "table")), (steps, value) => {
      const s = stored(); let at = s;
      for (const n of steps) { const keys = Object.keys(at), k = keys[n % keys.length]; if (n % 3 && at[k] && typeof at[k] === "object" && Object.keys(at[k]).length) at = at[k]; else { at[k] = value; break; } }
      const r = readPersonal(JSON.parse(text(s)));
      if (!r.ok) { expect(r.reason).toMatch(/^[A-Z].*\.$/); return; }
      good++;
      const m = makeMap({ width: 12, height: 12 }), h = createHistory();
      for (const op of stampArea(m, m.levels[0], r.prebuilt, { x: 3, y: 3 }).ops) h.exec(m, op);
      expect(read(writeLibrary({ prebuilts: [r.prebuilt], unread: [] })).library.prebuilts[0]).toEqual(r.prebuilt);
    }), { seed: SEED, numRuns: 600 });
    expect(good).toBeGreaterThan(20);
  });
});

/** A stored yard of 100 by 100 squares that all name one floor, as a small file can hold. */
const yard = (note: string, terrainId = "stone"): Loose => ({ ...stored(), name: "Yard", w: 100, h: 100, floors: [{ terrainId, passable: true, difficult: false, note }], cells: Array.from({ length: 100 }, () => new Array(100).fill(0)), edges: [], objects: [] });
describe("a small file with a huge floor in it", () => {
  const TOO_MUCH = "The names and notes of its floor squares are too much text for a map.";
  it("is refused when one long note or floor name stands on every square, and the other prebuilts load", () => {
    for (const s of [yard("x".repeat(100_000)), yard("", "x".repeat(100_000))]) { const r = readPersonal(s); expect(r.ok ? "" : r.reason).toBe(TOO_MUCH); }
    const s = JSON.parse(writeLibrary(libraryOf(made("One")))); s.prebuilts.unshift(yard("x".repeat(100_000)));
    const r = read(text(s));
    expect(r.library.prebuilts.map((p) => p.name)).toEqual(["One"]);
    expect(r.problems).toEqual([{ name: "Yard", place: 1, reason: TOO_MUCH, kept: true }]);
  });

  it("is measured as a map writes it, so a stamped prebuilt stays small enough to save", () => {
    const bare = text(makeCell("stone")).length, left = Math.floor(PERSONAL_MAX_FLOOR_TEXT / 10_000) - bare, r = readPersonal(yard("x".repeat(left)));
    if (!r.ok) throw new Error(r.reason);
    const m = makeMap({ width: 100, height: 100 }), h = createHistory();
    for (const op of stampArea(m, m.levels[0], r.prebuilt, { x: 0, y: 0 }).ops) h.exec(m, op);
    expect(text(serialize(m)).length).toBeLessThan(PERSONAL_MAX_FLOOR_TEXT * 1.1);
    expect(readPersonal(yard("x".repeat(left + 1))).ok).toBe(false);
    expect(readPersonal(yard("\u0001".repeat(left / 2))).ok).toBe(false); // a map writes six characters for each of these
  });

  it("cannot be saved either, so nothing is written that cannot be read", () => {
    const cells = Array.from({ length: 100 }, () => Array.from({ length: 100 }, () => makeCell("stone", "x".repeat(1000)))), r = makePersonal({ w: 100, h: 100, cells, edges: [], objects: [] }, "Yard");
    expect(r.ok ? "" : r.reason).toBe(TOO_MUCH);
  });
});

describe("a library as text", () => {
  it("gives back the good prebuilts, reports the bad ones, and does not lose those when it is written again", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("One"), made("Two"), made("Three"))));
    s.prebuilts[1].format = 9; s.prebuilts.splice(2, 0, "junk");
    const r = read(text(s));
    expect(r.library.prebuilts.map((p) => p.name)).toEqual(["One", "Three"]);
    expect(r.problems).toEqual([{ name: "Two", place: 2, reason: "It was saved by a newer version of the editor.", kept: true }, { name: "", place: 3, reason: "It is not a prebuilt.", kept: true }]);
    expect(JSON.parse(writeLibrary(r.library)).prebuilts.slice(2)).toEqual([s.prebuilts[1], "junk"]);
    expect(read(writeLibrary(r.library)).problems).toHaveLength(2);
  });

  it("lets go of a prebuilt it could not read, so that a library full of them has room again", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("One")))); let deep: Loose = 1; for (let i = 0; i < 120; i++) deep = [deep];
    s.prebuilts = [{ format: 9, name: "Huge", more: "x".repeat(LIBRARY_MAX_CHARS) }, s.prebuilts[0], deep, "junk", "junk"];
    const { library, problems } = read(text(s)), was = text(library);
    expect(problems.filter((p) => p.kept).map((p) => [p.name, p.place])).toEqual([["Huge", 1], ["", 4], ["", 5]]); // in the order of library.unread, as removeUnread counts
    expect(library.unread).toEqual([s.prebuilts[0], "junk", "junk"]);
    expect(addPersonal(library, made("Two")).ok).toBe(false);
    const less = removeUnread(library, 0);
    expect(less).toEqual({ prebuilts: library.prebuilts, unread: ["junk", "junk"] });
    expect(addPersonal(less, made("Two")).ok).toBe(true);
    expect(removeUnread(less, 1).unread).toEqual(["junk"]);
    for (const at of [-1, 2, 0.5, NaN]) expect(removeUnread(less, at)).toEqual(less);
    expect(text(library)).toBe(was);
  });

  it("says when a prebuilt it could not read will be lost at the next write", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("One"), made("Deep")))); let v: Loose = 1;
    for (let i = 0; i < 120; i++) v = [v];
    s.prebuilts[1].objects[0].props.deep = v;
    const r = read(text(s));
    expect(r.library.unread).toEqual([]);
    expect(r.problems).toEqual([{ name: "Deep", place: 2, reason: "It is damaged and cannot be read.", kept: false }]);
  });

  /** A library whose text grows when it is written again, because its objects have no props. */
  const growing = (count: number) => { const s = JSON.parse(writeLibrary(libraryOf(made("Small"), made("Crowd")))); s.prebuilts[1].objects = Array.from({ length: count }, () => ({ typeId: "crate", x: 0, y: 0, rotation: 0, w: 1, h: 1, props: {} })); return text(s); };
  it("reads one that grows past the limit, and what is left of it after a prebuilt is removed", () => {
    const s = growing(9_000);
    expect(s.length).toBeLessThan(LIBRARY_MAX_CHARS);
    const { library } = read(s), less = removePersonal(library, library.prebuilts[0].id), again = writeLibrary(less);
    expect(again.length).toBeGreaterThan(LIBRARY_MAX_CHARS);
    expect(writeLibrary(read(again).library) === again).toBe(true);
    expect(joinLibraries(emptyLibrary(), library)).toMatchObject({ ok: true, added: 1, same: 0, left: 1, library: { prebuilts: [{ name: "Small" }] } }); // the crowd alone is over the limit
    const crowd = joinLibraries(emptyLibrary(), less);
    expect(crowd.ok ? "" : crowd.reason).toBe("The other library is too large. It can have 1,000,000 characters at most.");
    expect(joinLibraries(library, emptyLibrary())).toEqual({ ok: true, library, added: 0, same: 0, left: 0, renamed: [] }); // nothing comes, so nothing can be too much
    expect(joinLibraries(library, clone(library))).toEqual({ ok: true, library, added: 0, same: 2, left: 0, renamed: [] });
  });
  it("refuses one that would grow past what can be read again", () => {
    const r = readLibrary(growing(20_000));
    expect(r.ok ? "" : r.reason).toBe("This library is too large. It can have 2,000,000 characters at most.");
  });

  it("gives a repeated id a new one", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("One")))); s.prebuilts.push(s.prebuilts[0]);
    const [a, b] = read(text(s)).library.prebuilts;
    expect(a.id).not.toBe(b.id);
  });

  it("refuses what is not a library, in words", () => {
    const why = (s: string) => { const r = readLibrary(s); return r.ok ? "" : r.reason; };
    expect(why("")).toBe("This is not a library of prebuilts, or its text is damaged.");
    expect(why(writeLibrary(libraryOf(made())).slice(0, 200))).toBe("This is not a library of prebuilts, or its text is damaged.");
    for (const s of ["null", "[]", "7", "{}", '{"kind":"other","prebuilts":[]}']) expect(why(s)).toBe("This is not a library of prebuilts.");
    expect(why('{"kind":"five-foot-step-prebuilts","format":2,"prebuilts":[]}')).toBe("This library was saved by a newer version of the editor.");
    expect(why('{"kind":"five-foot-step-prebuilts","format":1}')).toBe("This library of prebuilts is damaged.");
    expect(why(" ".repeat(2 * LIBRARY_MAX_CHARS + 1))).toBe("This library is too large. It can have 2,000,000 characters at most.");
  });

  it("is not taken for a map, and a map is not taken for a library", () => {
    expect(() => migrate(JSON.parse(writeLibrary(libraryOf(made()))))).toThrow("This file holds prebuilts, not a\u00a0map.");
    const r = readLibrary(text(serialize(makeMap())));
    expect(r).toEqual({ ok: false, reason: "This is a map, not a library of prebuilts. To open it, choose File, then Open." });
  });
});

describe("a personal library", () => {
  it("adds, renames, moves, removes and lists, and never changes the value it is given", () => {
    const a = made("Tavern", "Buildings"), b = made("Alley"), c = made("Crypt", "Dungeon"), lib = libraryOf(a, b, c), was = text(lib);
    expect(listPersonal(lib).map((g) => [g.group, g.prebuilts.map((p) => p.name)])).toEqual([["Dungeon", ["Crypt"]], ["Buildings", ["Tavern"]], [PERSONAL_GROUP, ["Alley"]]]);
    const r = renamePersonal(lib, b.id, " Back  alley ", "Outdoors");
    expect(r.ok && r.library.prebuilts.map((p) => [p.name, p.group])).toEqual([["Tavern", "Buildings"], ["Back alley", "Outdoors"], ["Crypt", "Dungeon"]]);
    expect(renamePersonal(lib, b.id, "")).toEqual({ ok: false, reason: "A prebuilt needs a name." });
    expect(renamePersonal(lib, "my_gone", "X")).toEqual({ ok: false, reason: "This prebuilt is no longer in your library." });
    expect(removePersonal(lib, a.id).prebuilts).toEqual([b, c]);
    expect(text(lib)).toBe(was);
    const twice = libraryOf(a, a);
    expect(twice.prebuilts[1].id).not.toBe(a.id);
  });

  it("shows a group it does not know under My prebuilts, and keeps the name of the group", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("Raft")))); s.prebuilts[0].group = "Ships";
    const { library } = read(text(s));
    expect(listPersonal(library)[0].group).toBe(PERSONAL_GROUP);
    expect(JSON.parse(writeLibrary(library)).prebuilts[0].group).toBe("Ships");
  });

  it("is full at its limit: the add is refused and the library stays as it was", () => {
    const big = () => made("Big", undefined, room("x".repeat(400_000))), lib = libraryOf(big(), big()), was = text(lib);
    expect(addPersonal(lib, big())).toEqual({ ok: false, reason: "Your library of prebuilts is full. Remove some prebuilts, then try again." });
    expect(joinLibraries(lib, libraryOf(made("Big too", undefined, room("y".repeat(400_000)))))).toEqual({ ok: false, reason: "Your library of prebuilts is full. Remove some prebuilts, then try again." });
    expect(joinLibraries(lib, libraryOf(made("Big too", undefined, room("y".repeat(400_000))), made("Small")))).toMatchObject({ ok: true, added: 1, left: 1, renamed: [] }); // a smaller one behind it still comes
    expect(text(lib)).toBe(was);
    expect(addPersonal(removePersonal(lib, lib.prebuilts[0].id), big()).ok).toBe(true);
  });

  it("joins another library: both stay on a clash, with a new id and a new name, and the same prebuilt does not come twice", () => {
    const mine = libraryOf(made("Tavern"), made("Crypt")), file = clone(mine);
    file.prebuilts[0].cells[0][0] = makeCell("marble"); // the same id and name, but another room
    file.prebuilts.push(made("tavern", undefined, room("another")), made("Pier"));
    file.unread.push({ format: 9 });
    const r = joinLibraries(mine, file);
    if (!r.ok) throw new Error(r.reason);
    expect([r.added, r.same]).toEqual([3, 1]);
    expect(r.renamed).toEqual([{ from: "Tavern", to: "Tavern (2)" }, { from: "tavern", to: "tavern (3)" }]);
    expect(r.library.prebuilts.slice(0, 2)).toEqual(mine.prebuilts);
    expect(new Set(r.library.prebuilts.map((p) => p.id)).size).toBe(5);
    expect(r.library.unread).toEqual([]);
    const again = joinLibraries(r.library, mine);
    expect(again.ok && [again.added, again.same]).toEqual([0, 2]);
    expect(read(writeLibrary(r.library)).problems).toEqual([]);
  });

  it("adds nothing when the same file is joined again, also after its prebuilts came under another name", () => {
    const theirs = () => room("theirs"), mine = libraryOf(made("Tavern"), made("Inn"), made("Inn (2)", undefined, room("mine"))), file = libraryOf(made("Tavern", undefined, theirs()), made("Pier"), made("tavern", undefined, theirs()), made("Inn", undefined, theirs()));
    const once = joinLibraries(mine, file);
    if (!once.ok) throw new Error(once.reason);
    expect(once.library.prebuilts.slice(3).map((p) => p.name)).toEqual(["Tavern (2)", "Pier", "tavern (3)", "Inn (3)"]);
    const twice = joinLibraries(once.library, file);
    expect(twice).toEqual({ ok: true, library: once.library, added: 0, same: 4, left: 0, renamed: [] });
  });

  it("does not take a prebuilt for the same one because its name only looks alike", () => {
    const mine = libraryOf(made("Tavern (old)"), made("Tavern (2)x"), made("Tavern(2)")), r = joinLibraries(mine, libraryOf(made("Tavern (2)"), made("Tavern")));
    expect(r.ok && [r.added, r.same]).toEqual([2, 0]); // the file's own two both come, although one has the other's name and a number
    const other = joinLibraries(libraryOf(made("Tavern (2)", undefined, room("mine"))), libraryOf(made("Tavern")));
    expect(other.ok && [other.added, other.same]).toEqual([1, 0]);
  });

  it("does not collect copies when two DMs send their libraries back and forth", () => {
    const join = (a: PersonalLibrary, b: PersonalLibrary) => { const r = joinLibraries(a, read(writeLibrary(b)).library); if (!r.ok) throw new Error(r.reason); return r; };
    for (const name of ["Tavern", "Tavern (2)", "Tavern (2) (3)", "\u{1f409}".repeat(80), "x".repeat(68) + " (2) and more", "x".repeat(71) + " y"]) {
      let a = libraryOf(made(name, undefined, room("A's"))), b = libraryOf(made(name, undefined, room("B's"))), c = libraryOf(made(name, undefined, room("C's")));
      for (let i = 0; i < 4; i++) { b = join(b, a).library; a = join(a, b).library; c = join(c, a).library; b = join(b, c).library; a = join(a, c).library; }
      for (const lib of [a, b, c]) {
        expect(new Set(lib.prebuilts.map((p) => p.cells[1][1]!.note)), name).toEqual(new Set(["A's", "B's", "C's"]));
        expect(lib.prebuilts.map((p) => p.name), name).toHaveLength(3);
        expect(new Set(lib.prebuilts.map((p) => p.name)).size).toBe(3);
        for (const p of lib.prebuilts) expect([...p.name].length).toBeLessThanOrEqual(80);
      }
      expect(join(a, b)).toMatchObject({ added: 0, same: 3 });
    }
  });

  it("numbers a clash from the name without its number", () => {
    const r = joinLibraries(libraryOf(made("Tavern"), made("Tavern (2)")), libraryOf(made("Tavern (2)", undefined, room("theirs"))));
    expect(r.ok && r.renamed).toEqual([{ from: "Tavern (2)", to: "Tavern (3)" }]);
  });

  it("joins a name of full length twice without doubling it", () => {
    const long = "\u{1f409}".repeat(80), file = libraryOf(made(long, undefined, room("theirs"))), once = joinLibraries(libraryOf(made(long)), file);
    if (!once.ok) throw new Error(once.reason);
    expect([...once.library.prebuilts[1].name].length).toBeLessThanOrEqual(80);
    expect(joinLibraries(once.library, file)).toMatchObject({ added: 0, same: 1 });
  });
});

describe("readPiece: an area from pasted text", () => {
  const why = (s: string) => { const r = readPiece(s); return r.ok ? "" : r.reason; };
  it("gives back the area that was copied as a library of one", () => {
    const piece = room(), r = readPiece(writeLibrary(libraryOf(made("Area", undefined, piece))));
    expect(r).toEqual({ ok: true, piece });
  });

  it("refuses anything else, in words", () => {
    expect(why("hello")).toBe("This is not a library of prebuilts, or its text is damaged.");
    expect(why(text(serialize(makeMap())))).toBe("This is a map, not a library of prebuilts. To open it, choose File, then Open.");
    expect(why(text(room()))).toBe("This is not a library of prebuilts.");
    expect(why(writeLibrary(emptyLibrary()))).toBe("There is no prebuilt in this text.");
    expect(why(writeLibrary(libraryOf(made("One"), made("Two"))))).toBe("This text holds more than one prebuilt. Add them to your library instead.");
    const s = JSON.parse(writeLibrary(libraryOf(made()))); s.prebuilts[0].format = 2;
    expect(why(text(s))).toBe("It was saved by a newer version of the editor.");
    s.prebuilts.push(stored());
    expect(why(text(s))).toBe("This text holds more than one prebuilt. Add them to your library instead.");
  });
});

describe("findPrebuilt", () => {
  it("finds a built-in prebuilt as Library.get does, and a file cannot replace one", () => {
    const s = JSON.parse(writeLibrary(libraryOf(made("Fake")))); s.prebuilts[0].id = "storeroom";
    const { library } = read(text(s));
    expect(findPrebuilt(library, "storeroom", 1, "grass")).toBe(Library.get("storeroom", 1, "grass"));
    expect(library.prebuilts[0].id).not.toBe("storeroom");
    for (const d of Library.PREFABS) expect(d.id.startsWith("my_"), d.id).toBe(false);
    expect(Library.GROUPS).not.toContain(PERSONAL_GROUP);
  });

  it("gives a personal one turned, in the shape the previews draw, with the whole piece beside it", () => {
    const p = made(), lib = libraryOf(p), one = findPrebuilt(lib, p.id, 1)!;
    expect([one.w, one.h, one.name]).toEqual([2, 3, "Tavern"]);
    expect(pieceOf(one.piece!)).toEqual(turnPiece(p));
    expect(one.cells[0]).toEqual(["stone", "stone"]);
    expect(findPrebuilt(lib, p.id, -3)).toBe(one);
    expect(pieceOf(findPrebuilt(lib, p.id)!.piece!)).toEqual(pieceOf(p));
    const L = Library.toLevel(one);
    expect([L.width, L.height, L.objects.length]).toEqual([2, 3, 4]);
    expect(findPrebuilt(lib, "constructor")).toBeNull();
    const renamed = renamePersonal(lib, p.id, "Inn");
    expect(renamed.ok && findPrebuilt(renamed.library, p.id, 1)!.name).toBe("Inn");
  });
});

it("a generated map cut whole goes through the library unchanged, for every setting", () => {
  for (const s of SETTINGS) {
    const m = Generators.newMap(s.settingId, "personal-" + s.settingId, { levels: 1, width: 24, height: 24 }), { piece } = cutArea(m.levels[0], { x0: 0, y0: 0, x1: 99, y1: 99 })!;
    expect(pieceIsEmpty(piece)).toBe(false);
    expect(pieceOf(read(writeLibrary(libraryOf(made(s.name, undefined, piece)))).library.prebuilts[0]), s.settingId).toEqual(piece);
  }
});
