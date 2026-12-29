// The DM's own prebuilts as a file (#44): what a file may hold (src/core/personal.ts), and what saving and adding one does (src/editor/prebuilts-dialog.ts).
// The stored form and joinLibraries are tested in detail in tests/personal.test.ts, and the real file chooser, drop and download in e2e/editor-prebuilts-file.cjs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG, LIBRARY_KIND, LIBRARY_MAX_CHARS, LIBRARY_MAX_COUNT, Library, addPersonal, emptyLibrary, findPrebuilt, isLibraryText, joinLibraries, makeCell, makeMap, makeObject, makePersonal, migrate, readLibrary, readLibraryFile, serialize, stampArea, writeLibrary, type PersonalLibrary, type PersonalPrebuilt } from "../src/core";
import type { SaveOutcome, SaveRequest } from "../src/platform/types";
import type { PrebuiltsKit } from "../src/editor/prebuilts-dialog";
import { nodeHost } from "./helpers/web-storage-rig";

type Loose = any; // a file that a test damages
const KEY = "gridwalk.prebuilts";
const text = (v: unknown) => JSON.stringify(v);
/** A room of one square with a chest. note tells two rooms of one name apart. */
const made = (name: string, note = "", group?: string): PersonalPrebuilt => { const r = makePersonal({ w: 1, h: 1, cells: [[makeCell("stone", note)]], edges: [], objects: [makeObject("chest", 0, 0)] }, name, group); if (!r.ok) throw new Error(r.reason); return r.prebuilt; };
const lib = (...prebuilts: PersonalPrebuilt[]): PersonalLibrary => ({ prebuilts, unread: [] });
const file = (...prebuilts: PersonalPrebuilt[]) => writeLibrary(lib(...prebuilts));
const raw = (...items: unknown[]) => text({ kind: LIBRARY_KIND, format: 1, prebuilts: items });
/** One prebuilt as it stands in a file, to damage. */
const stored = (name = "Tavern"): Loose => JSON.parse(file(made(name))).prebuilts[0];
const why = (t: string) => { const r = readLibraryFile(t); return r.ok ? "" : r.reason; };
const mapText = () => text(serialize(makeMap({ name: "Keep" })));

describe("reading a prebuilts file", () => {
  it("gives back what was written, with the groups and the ids", () => {
    const mine = lib(made("Tavern", "", "Buildings"), made("Crypt", "Loose board")), r = readLibraryFile(writeLibrary(mine));
    expect(r).toEqual({ ok: true, library: mine, problems: [] });
    expect(joinLibraries(emptyLibrary(), r.ok ? r.library : emptyLibrary())).toEqual({ ok: true, library: mine, added: 2, same: 0, left: 0, renamed: [] });
  });
  it("refuses what is no prebuilts file, in one sentence, and says how to open a map", () => {
    expect(why("not json")).toBe("This is not a library of prebuilts, or its text is damaged.");
    expect(why(file(made("Tavern")).slice(0, -20))).toBe("This is not a library of prebuilts, or its text is damaged.");
    for (const t of ["", "null", "[]", "3", '"text"', "{}", '{"kind":"something-else","format":1,"prebuilts":[]}']) expect(why(t), t).toMatch(/^This is not a library of prebuilts.*\.$/);
    expect(why(mapText())).toBe("This is a map, not a library of prebuilts. To open it, choose File, then Open.");
    expect(why(text({ kind: LIBRARY_KIND, format: 2, prebuilts: [] }))).toBe("This library was saved by a newer version of the editor.");
    for (const format of [0, -1, 1.5, "1", null, undefined]) expect(why(text({ kind: LIBRARY_KIND, format, prebuilts: [stored()] })), String(format)).toBe("This library of prebuilts is damaged.");
    expect(why(text({ kind: LIBRARY_KIND, format: 1, prebuilts: { 0: stored(), length: 1 } }))).toBe("This library of prebuilts is damaged.");
    expect(why(raw())).toBe("There are no prebuilts in this file.");
    expect(why(raw({ format: 9, name: "Later" }))).toBe("The prebuilt in this file cannot be read. It was saved by a newer version of the editor.");
    expect(why(raw(1, null, "x"))).toBe("None of the 3 prebuilts in this file can be read.");
  });
  it("looks at the limits before the work: the text before it is parsed, and the number before each one is read", () => {
    const long = [file(made("Tavern")), mapText()].map((s) => s + " ".repeat(2 * LIBRARY_MAX_CHARS)), parse = vi.spyOn(JSON, "parse");
    expect(why(long[0])).toBe("This library is too large. It can have 2,000,000 characters at most.");
    expect(why(long[1])).toMatch(/^This is a map/); // a large map is still called a map
    expect(parse).not.toHaveBeenCalled(); parse.mockRestore();
    let read = 0; const one = { get format() { read++; return 1; } }, many = (n: number) => { vi.spyOn(JSON, "parse").mockReturnValueOnce({ kind: LIBRARY_KIND, format: 1, prebuilts: Array(n).fill(one) }); const s = why("{}"); vi.mocked(JSON.parse).mockRestore(); return s; };
    expect(many(LIBRARY_MAX_COUNT + 1)).toBe("It holds 1,001 prebuilts, and a file can have 1,000 at most."); expect(read).toBe(0);
    expect(many(2)).toBe("None of the 2 prebuilts in this file can be read."); expect(read).toBeGreaterThan(1); // so the count above would have seen a read
    expect(readLibraryFile(raw(...Array(LIBRARY_MAX_COUNT).fill(stored()))).ok).toBe(true);
  });
  it("a library never grows past what one file may hold, so a file of all of them can be added again", () => {
    const many = lib(...Array.from({ length: LIBRARY_MAX_COUNT - 1 }, (_, i) => made("Room " + i))), j = joinLibraries(many, lib(made("Last"), made("Over")));
    expect(j).toMatchObject({ ok: true, added: 1, left: 1 }); if (!j.ok) return;
    expect(addPersonal(j.library, made("Over"))).toEqual({ ok: false, reason: "Your library of prebuilts is full. Remove some prebuilts, then try again." });
    expect(readLibraryFile(writeLibrary(j.library)).ok).toBe(true);
  });
  it("one that does not fit is not taken for one that is there already", () => {
    const big = made("Big", "x".repeat(400_000)), j = joinLibraries(lib(made("One", "y".repeat(400_000)), made("Two", "z".repeat(300_000))), lib(big, Object.assign({}, big, { id: "my_copy" }), made("Small")));
    expect(j).toMatchObject({ ok: true, added: 1, same: 0, left: 2 });
  });
  it("checks every field as the shelf does, and still brings the good ones", () => {
    const bad = (change: (s: Loose) => void) => { const s = stored("Bad"); change(s); return s; };
    const list = [bad((s) => { s.w = 1e9; }), bad((s) => { s.h = -1; }), bad((s) => { s.name = ""; }), bad((s) => { s.name = 7; }), bad((s) => { s.floors[0].terrainId = "__proto__"; }), bad((s) => { s.floors[0].terrainId = "constructor"; }), bad((s) => { s.cells = [[99]]; }), bad((s) => { s.cells = [[0, 0]]; }),
      bad((s) => { s.edges = [{ x: 5, y: 0, side: "n", type: "wall" }]; }), bad((s) => { s.edges = [{ x: 0, y: 0, side: "n", type: "lava" }]; }), bad((s) => { s.objects[0].x = 40; }), bad((s) => { s.objects[0].rotation = 45; }), bad((s) => { s.objects[0].props = null; }), bad((s) => { s.objects[0].typeId = "ladder"; }), bad((s) => { s.objects[0].typeId = "constructor"; }), bad((s) => { s.objects[0].typeId = "__proto__"; }), bad((s) => { s.levels = []; })];
    const r = readLibraryFile(raw(...list, stored("Good")));
    expect(r.ok && [r.library.prebuilts.map((p) => p.name), r.problems.length]).toEqual([["Good"], list.length]);
    const long = stored("x".repeat(5000)); const l = readLibraryFile(raw(long)); expect(l.ok && l.library.prebuilts[0].name).toHaveLength(80);
  });
  it("is not harmed by hostile keys", () => {
    const evil = '{"polluted":true,"toString":"x"}', s = file(made("Tavern"));
    for (const t of [s.replace('"format":1', '"__proto__":' + evil + ',"format":1'), s.replace('"id":', '"__proto__":' + evil + ',"constructor":{"prototype":{"polluted":true}},"id":'), s.replace('"typeId":', '"__proto__":' + evil + ',"typeId":'), s.replace('"props":{', '"props":{"__proto__":' + evil + ',"hasOwnProperty":1,'), s.replace('"terrainId":', '"__proto__":' + evil + ',"terrainId":')]) {
      expect(t).not.toBe(s);
      const r = readLibraryFile(t); expect(r.ok ? "" : r.reason, t).toBe(""); if (!r.ok) continue;
      const j = joinLibraries(emptyLibrary(), r.library), m = makeMap({ width: 5, height: 5 }); expect(j.ok).toBe(true); if (!j.ok) continue;
      const p = j.library.prebuilts[0]; expect(Object.getPrototypeOf(p)).toBe(Object.prototype); for (const o of p.objects) expect(Object.getPrototypeOf(o)).toBe(Object.prototype);
      stampArea(m, m.levels[0], findPrebuilt(j.library, p.id, 1)!.piece!, { x: 1, y: 1 });
      expect(readLibrary(writeLibrary(j.library)).ok).toBe(true);
    }
    expect(({} as Loose).polluted).toBeUndefined(); expect(CATALOG.length).toBeGreaterThan(0);
  });
  it("never replaces a built-in prebuilt, also when the file uses its id and its name", () => {
    const built = Library.PREFABS[0], was = text(Library.get(built.id)), s = stored(built.name); s.id = built.id;
    const r = readLibraryFile(raw(s)); if (!r.ok) throw new Error(r.reason);
    const j = joinLibraries(emptyLibrary(), r.library); if (!j.ok) throw new Error(j.reason);
    expect(j.library.prebuilts[0].id).toMatch(/^my_/); expect(text(findPrebuilt(j.library, built.id))).toBe(was); expect(findPrebuilt(j.library, j.library.prebuilts[0].id)!.w).toBe(1);
  });
});

describe("a map and a prebuilts file take their own way", () => {
  it("a prebuilts file is known by its mark, whatever comes with it", () => {
    const s = file(made("Tavern"));
    for (const t of [s, " \n" + s, text(JSON.parse(s)), JSON.stringify(JSON.parse(s), null, 2), s.slice(0, 60), text({ schemaVersion: 2, levels: makeMap().levels, kind: LIBRARY_KIND })]) expect(isLibraryText(t), t.slice(0, 60)).toBe(true);
    const named = serialize(makeMap({ name: LIBRARY_KIND })); for (const t of [mapText(), text(named), "", "hello " + LIBRARY_KIND, "null"]) expect(isLibraryText(t), t.slice(0, 60)).toBe(false);
    expect(migrate(named).name).toBe(LIBRARY_KIND); // a map may mention it
  });
  it("a text longer than a library may be is never parsed for its mark, wherever that stands, so the page does not freeze", () => {
    const pad = " ".repeat(2 * LIBRARY_MAX_CHARS), first = file(made("Tavern")) + pad, last = '{"format":1,"prebuilts":[],' + pad + '"kind" : "' + LIBRARY_KIND + '"}', map = text(serialize(makeMap({ name: LIBRARY_KIND }))) + pad, noted = text(serialize(makeMap({ name: '"kind":"' + LIBRARY_KIND + '"' }))) + pad;
    const parse = vi.spyOn(JSON, "parse");
    expect([first, last, map, noted].map(isLibraryText)).toEqual([true, true, false, false]); expect([first, last].map(why)).toEqual(Array(2).fill("This library is too large. It can have 2,000,000 characters at most."));
    expect(parse).not.toHaveBeenCalled(); parse.mockRestore(); expect(isLibraryText(last.replace(pad, ""))).toBe(true);
  });
  it("migrate never makes a map of one, also when it has levels or a version", () => {
    for (const more of [{}, { schemaVersion: 2 }, serialize(makeMap()), { level: makeMap().levels[0] }]) expect(() => migrate({ ...more, ...JSON.parse(file(made("Tavern"))) })).toThrow("This file holds prebuilts, not a\u00a0map.");
  });
});

/* ---- the editor's half ---- */
const host = nodeHost();
interface Said { message: string; kind?: string }
/** A tab with an empty memory, a kit that notes what it is asked, and a platform whose downloads can be refused. */
async function tab() {
  vi.resetModules();
  const D = await import("../src/editor/prebuilts-dialog"), { MyPrebuilts } = await import("../src/editor/my-prebuilts"), { platform } = await import("../src/platform/index");
  const said: Said[] = [], dumps: string[][] = [], asked: { yes(): void; no?: () => void }[] = [], saved: SaveRequest[] = []; let outcome: SaveOutcome = { status: "saved" }, opened = 0;
  vi.spyOn(platform.files, "save").mockImplementation((req) => { saved.push(req); return Promise.resolve(outcome); });
  const kit = { h: (tag: string, attrs: Loose, ...kids: unknown[]) => ({ tag, attrs, kids: kids.flat().filter(Boolean) }), toast: (message: string, kind?: string) => { said.push({ message, kind }); }, changed() {}, showMine() { opened++; },
    confirmBox: (_t: string, _m: string, _y: string, yes: () => void, _l?: boolean, no?: () => void) => { asked.push({ yes, no }); }, whyNoFile: () => "This browser blocked the download.", openTextDump: (...a: string[]) => { dumps.push(a); } } as unknown as PrebuiltsKit;
  const buttons = () => { const out: Loose[] = [], walk = (e: Loose) => { if (e?.tag === "button") out.push(e); (e?.kids || []).forEach(walk); }; (D.prebuiltFiles(kit) as Loose[]).forEach(walk); return out; };
  return { D, MyPrebuilts, platform, kit, said, dumps, asked, saved, buttons, opened: () => opened, refuse: (o: SaveOutcome) => { outcome = o; },
    names: () => MyPrebuilts.shelf().library.prebuilts.map((p) => p.name), add: (t: string, from = "keep.prebuilts.json") => D.addPrebuilts(kit, [{ name: from, text: t }]), addAll: (files: Record<string, string>, unused?: string[]) => D.addPrebuilts(kit, Object.entries(files).map(([name, text]) => ({ name, text })), unused), last: () => said[said.length - 1] };
}
const inStore = () => (host.area as { getItem(k: string): string | null }).getItem(KEY);
beforeEach(() => { host.clear(); host.setFull(false); host.install(); });
afterEach(() => { host.uninstall(); vi.restoreAllMocks(); });

describe("adding a file", () => {
  it("adds everything, opens the row, and says how many", async () => {
    const t = await tab(); t.add(file(made("Tavern"), made("Crypt")));
    expect(t.names()).toEqual(["Tavern", "Crypt"]); expect(t.said).toEqual([{ message: "Added 2 prebuilts under My\u00a0prebuilts.", kind: undefined }]); expect(t.opened()).toBe(1); expect(t.asked).toEqual([]);
    t.add(file(made("Pier"))); expect(t.last().message).toBe("Added under My prebuilts:\u00a0“Pier”."); // the place first: the bottom line cuts off the end of a long name
  });
  it("says in one message what was added, renamed and skipped, and replaces nothing", async () => {
    const t = await tab(), mine = [made("Tavern", "mine"), made("Crypt")]; host.put(KEY, file(...mine));
    t.add(raw(...JSON.parse(file(made("Tavern", "theirs"), made("Crypt"), made("Pier"))).prebuilts, { format: 9 }));
    expect(t.names()).toEqual(["Tavern", "Crypt", "Tavern (2)", "Pier"]); expect(t.MyPrebuilts.shelf().library.prebuilts.slice(0, 2)).toEqual(mine);
    expect(t.said).toEqual([{ message: "Added 2 prebuilts under My prebuilts. “Tavern” came in as “Tavern (2)”, because that name was taken. 1 was skipped, because you already have it. 1 could not be read and was left\u00a0out.", kind: "warn" }]);
  });
  it("the same file twice adds nothing, writes nothing and says so", async () => {
    const t = await tab(), f = file(made("Tavern"), made("Crypt")); t.add(f); const was = inStore(), v = t.MyPrebuilts.version(); t.add(f);
    expect(t.last()).toEqual({ message: "Nothing was added from “keep.prebuilts.json”. You already have all 2 prebuilts in\u00a0it.", kind: "warn" }); expect(inStore()).toBe(was); expect(t.MyPrebuilts.version()).toBe(v);
  });
  it("counts what could not be read, also when nothing was added", async () => {
    const newer = (name: string) => ({ format: 9, name }), have = JSON.parse(file(made("Tavern"), made("Crypt"))).prebuilts, t = await tab(); host.put(KEY, raw(...have)); const was = inStore();
    const say = (...items: unknown[]) => { t.add(raw(...items)); expect(t.last().kind).toBe("warn"); expect(inStore()).toBe(was); return t.last().message.replace("Nothing was added from “keep.prebuilts.json”. ", ""); };
    expect(say(have[0], newer("Pier"), newer("Mill"), { format: 1, name: "Bad" })).toBe("You already have 1 of the 4 prebuilts in it, and the other 3 could not be\u00a0read.");
    expect(say(...have, newer("Pier"))).toBe("You already have 2 of the 3 prebuilts in it, and the other one could not be\u00a0read.");
    expect(say(have[0])).toBe("You already have the prebuilt in\u00a0it.");
  });
  it("counts what could not be read when the shelf is full", async () => {
    const big = (name: string) => made(name, "x".repeat(400_000)), t = await tab(), later = { format: 9, name: "Later" }; host.put(KEY, file(big("One"), big("Two"))); const was = inStore(), one = JSON.parse(file(big("Three"))).prebuilts[0];
    t.add(raw(one, later)); expect(t.last()).toEqual({ message: "Nothing was added from “keep.prebuilts.json”. Your library of prebuilts is full. Remove some prebuilts, then try again. Also, 1 prebuilt in it could not be\u00a0read.", kind: "warn" });
    t.add(raw(one, later, later)); expect(t.last().message).toMatch(/ Also, 2 prebuilts in it could not be\u00a0read\.$/); expect(inStore()).toBe(was);
  });
  it("adds several files in one go, with one message and one way back", async () => {
    const t = await tab(); t.add(file(made("Mine")));
    t.addAll({ "a.prebuilts.json": file(made("Tavern")), "b.prebuilts.json": file(made("Tavern", "other"), made("Mine")), "c.prebuilts.json": raw(stored("Pier"), { format: 9 }) });
    expect(t.names()).toEqual(["Mine", "Tavern", "Tavern (2)", "Pier"]); expect(t.said).toHaveLength(2);
    expect(t.last()).toEqual({ message: "Added 3 prebuilts under My prebuilts. “Tavern” came in as “Tavern (2)”, because that name was taken. 1 was skipped, because you already have it. 1 could not be read and was left\u00a0out.", kind: "warn" });
    expect(text(t.D.prebuiltFiles(t.kit))).toContain("3 prebuilts came from the 3 files you\u00a0dropped.");
    t.buttons().find((b) => /^Take them out/.test(b.attrs.text)).attrs.onclick(); expect(t.names()).toEqual(["Mine"]);
  });
  it("says which of several files was not used", async () => {
    const t = await tab(); t.addAll({ "a.prebuilts.json": file(made("Tavern")), "b.prebuilts.json": "{oops" }, ["keep.battlemap.json"]);
    expect(t.last()).toEqual({ kind: "warn", message: "Added under My prebuilts: “Tavern”. “b.prebuilts.json” was not used. This is not a library of prebuilts, or its text is damaged. “keep.battlemap.json” was not used, because it holds no prebuilts. To open a map, drop it on its\u00a0own." });
    const was = inStore(); t.addAll({ "a.prebuilts.json": file(made("Tavern")), "b.prebuilts.json": "{", "c.prebuilts.json": "{" }, ["x.json", "y.json"]);
    expect(t.last().message).toBe("Nothing was added from the 3 files. You already have the prebuilt in them. 2 of the files could not be used. Add them one by one to see why. 2 files were not used, because they hold no prebuilts. To open a map, drop it on its\u00a0own.");
    t.addAll({ "b.prebuilts.json": "{", "c.prebuilts.json": "{" }); expect(t.last()).toEqual({ kind: "error", message: "Nothing was added from the 2 files. None of them could be used. Add them one by one to see\u00a0why." }); expect(inStore()).toBe(was);
    t.addAll({ "b.prebuilts.json": "{" }, ["x.json"]); expect(t.last().message).toMatch(/^Nothing was added from “b\.prebuilts\.json”\. .* its text is damaged\. “x\.json” was not used, /);
  });
  it.each([["a damaged file", () => "{oops"], ["a map", mapText], ["an empty library", () => raw()]])("%s changes nothing", async (_name, bad) => {
    const t = await tab(); host.put(KEY, file(made("Mine"))); const was = inStore(); t.add(bad());
    expect(t.said).toHaveLength(1); expect(t.last()).toMatchObject({ kind: "error", message: expect.stringMatching(/^Nothing was added from “keep\.prebuilts\.json”\. .+\.$/) }); expect(inStore()).toBe(was); expect(t.names()).toEqual(["Mine"]);
  });
  it("a shelf with little room takes what fits, and says how many did not", async () => {
    const big = (name: string) => made(name, "x".repeat(400_000)), t = await tab(); host.put(KEY, file(big("One"), big("Two")));
    t.add(file(big("Three"), made("Small"))); expect(t.names()).toEqual(["One", "Two", "Small"]);
    expect(t.last().message).toBe("Added under My prebuilts: “Small”. 1 did not fit, because your library is full. Remove some prebuilts, then add the file\u00a0again.");
    t.add(file(big("Three"))); expect(t.last().message).toBe("Nothing was added from “keep.prebuilts.json”. Your library of prebuilts is full. Remove some prebuilts, then try\u00a0again."); expect(t.names()).toEqual(["One", "Two", "Small"]);
  });
  it("counts a prebuilt that cannot be read as one of the 1,000 that fit", async () => {
    const t = await tab(), later = { format: 9, name: "Later" }; host.put(KEY, raw(...Array.from({ length: LIBRARY_MAX_COUNT - 2 }, (_, i) => stored("Room " + i)), later));
    t.add(file(made("Pier"), made("Mill"))); expect(t.names()).toHaveLength(LIBRARY_MAX_COUNT - 1); expect(t.names().at(-1)).toBe("Pier"); expect(t.last().message).toMatch(/^Added under My prebuilts: “Pier”\. 1 did not fit, /);
    await t.D.savePrebuiltsFile(t.kit); expect(why(t.saved[0].data as string)).toBe(""); // so the file of the whole shelf can be added again
  });
  it("a full or blocked browser keeps what was there", async () => {
    const t = await tab(); t.add(file(made("Mine"))); const was = inStore(); host.setFull(true); t.add(file(made("Pier")));
    expect(t.last()).toMatchObject({ kind: "warn", message: expect.stringMatching(/^Nothing was added .*no room left/) }); expect(inStore()).toBe(was); expect(t.names()).toEqual(["Mine"]);
    Object.defineProperty(host.win, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    try { t.add(file(made("Pier"))); expect(t.last().message).toMatch(/^Nothing was added .*does not let the page keep/); } finally { Object.defineProperty(host.win, "localStorage", { configurable: true, writable: true, value: host.area }); }
  });
  it("counts on what the browser holds now: another tab may have saved since", async () => {
    const a = await tab(), b = await tab(); a.names(); b.names(); a.add(file(made("Tavern"))); b.add(file(made("Tavern"), made("Crypt")));
    expect(b.last().message).toMatch(/: “Crypt”\. 1 was skipped/); let heard = 0; const stop = a.MyPrebuilts.onChangedElsewhere(() => { heard++; }); host.fire(KEY, host.area);
    expect(heard).toBe(1); expect(a.names()).toEqual(["Tavern", "Crypt"]); stop();
  });
  it("asks before the write loses a damaged prebuilt, and Cancel changes nothing", async () => {
    let deep: unknown = 1; for (let i = 0; i < 200; i++) deep = [deep]; const was = raw({ format: 1, name: "Deep", deep }), t = await tab(); host.put(KEY, was);
    t.add(file(made("Pier"))); expect(t.asked).toHaveLength(1); expect(inStore()).toBe(was); t.asked[0].yes(); expect(t.names()).toEqual(["Pier"]);
  });
  it("can be taken out again, and only while nothing else changed", async () => {
    const t = await tab(); t.add(file(made("Mine"))); t.add(file(made("Pier"), made("Mine", "theirs")));
    const out = () => t.buttons().find((b) => /^Take/.test(b.attrs.text)); expect(out().attrs.text).toBe("Take them out again"); out().attrs.onclick(); expect(t.names()).toEqual(["Mine"]); expect(out()).toBeUndefined();
    t.add(file(made("Pier"))); expect(out()).toBeTruthy(); t.MyPrebuilts.change((l) => ({ ok: true, library: { prebuilts: l.prebuilts.slice(1), unread: [] } })); expect(out()).toBeUndefined();
  });
});

describe("saving a file", () => {
  it("saves all of them, or one, under a name a map never has, and the file comes back the same", async () => {
    const t = await tab(), mine = [made("Old Tavern!", "", "Buildings"), made("酒場")]; host.put(KEY, file(...mine));
    await t.D.savePrebuiltsFile(t.kit); await t.D.savePrebuiltsFile(t.kit, mine[0].id); await t.D.savePrebuiltsFile(t.kit, mine[1].id);
    expect(t.saved.map((s) => [s.suggestedName, s.mime])).toEqual([["my-own.prebuilts.json", "application/json"], ["old-tavern.prebuilts.json", "application/json"], ["prebuilt.prebuilts.json", "application/json"]]);
    expect(t.said.map((s) => s.message)).toEqual(["Saved 2 prebuilts to my-own.prebuilts.json.", "Saved “Old Tavern!” to old-tavern.prebuilts.json.", "Saved “酒場” to prebuilt.prebuilts.json."]);
    const was = inStore(); host.clear(); const b = await tab(); b.add(t.saved[0].data as string); expect(inStore()).toBe(was);
    expect(readLibraryFile(t.saved[1].data as string)).toMatchObject({ ok: true, library: { prebuilts: [{ name: "Old Tavern!" }] } });
  });
  it("takes along what this version cannot read, so that a newer one still can", async () => {
    const t = await tab(); host.put(KEY, raw(stored(), { format: 9, name: "Later" })); await t.D.savePrebuiltsFile(t.kit); expect(t.saved[0].data).toContain("Later");
    await t.D.savePrebuiltsFile(t.kit, t.MyPrebuilts.shelf().library.prebuilts[0].id); expect(JSON.parse(t.saved[1].data as string).prebuilts.map((p: Loose) => p.name)).toEqual(["Tavern"]); // but not with one that is saved on its own
  });
  it("warns that a file of more than 1,000 cannot be added again", async () => {
    const t = await tab(), shelf = (n: number) => { host.put(KEY, raw(...Array.from({ length: n - 1 }, (_, i) => stored("Room " + i)), { format: 9, name: "Later" })); t.MyPrebuilts.change((l) => ({ ok: true, library: l })); };
    shelf(LIBRARY_MAX_COUNT); await t.D.savePrebuiltsFile(t.kit); expect(t.last()).toEqual({ message: "Saved 999 prebuilts to my-own.prebuilts.json.", kind: undefined }); expect(why(t.saved[0].data as string)).toBe("");
    shelf(LIBRARY_MAX_COUNT + 201); await t.D.savePrebuiltsFile(t.kit); expect(why(t.saved[1].data as string)).toMatch(/^It holds 1,201 prebuilts/);
    const warning = "A file with more than 1,000 prebuilts cannot be added again. Save some of them one by one and remove those, then save all\u00a0again."; expect(t.last()).toEqual({ message: "Saved 1,200 prebuilts to my-own.prebuilts.json. " + warning, kind: "warn" });
    await t.D.savePrebuiltsFile(t.kit, t.MyPrebuilts.shelf().library.prebuilts[0].id); expect(t.last().message).toBe("Saved “Room 0” to room-0.prebuilts.json.");
    shelf(LIBRARY_MAX_COUNT + 1); await t.D.savePrebuiltsFile(t.kit); expect(t.last()).toEqual({ message: "Saved 1,000 prebuilts to my-own.prebuilts.json. " + warning, kind: "warn" }); // 1,000 that can be read and one that cannot
    t.refuse({ status: "unavailable", reason: "blocked" }); await t.D.savePrebuiltsFile(t.kit); expect(t.dumps[0][1]).toMatch(/my-own\.prebuilts\.json\. A file with more than 1,000/); expect(t.dumps[0][1]).not.toMatch(/File, then Open/);
  });
  it("never asks for a file name that Windows reserves", async () => {
    const t = await tab(), names = ["CON", "nul", "Com1", "LPT9", "Console", "COM 1", "Con!"]; host.put(KEY, file(...names.map((n) => made(n)))); for (const p of t.MyPrebuilts.shelf().library.prebuilts) await t.D.savePrebuiltsFile(t.kit, p.id);
    expect(t.saved.map((s) => s.suggestedName.replace(".prebuilts.json", ""))).toEqual(["prebuilt-con", "prebuilt-nul", "prebuilt-com1", "prebuilt-lpt9", "console", "com-1", "prebuilt-con"]);
  });
  it("starts the download inside the click", async () => { const t = await tab(); host.put(KEY, file(made("Mine"))); void t.D.savePrebuiltsFile(t.kit); expect(t.saved).toHaveLength(1); });
  it("shows the text to copy when the browser refuses the download", async () => {
    const t = await tab(); host.put(KEY, file(made("Mine"))); t.refuse({ status: "unavailable", reason: "blocked" }); await t.D.savePrebuiltsFile(t.kit);
    expect(t.said).toEqual([]); expect(t.dumps).toHaveLength(1); expect(t.dumps[0][1]).toMatch(/^This browser blocked the download\. .*my-own\.prebuilts\.json.*File, then Open/); expect(readLibraryFile(t.dumps[0][2]).ok).toBe(true);
    t.refuse({ status: "cancelled" }); await t.D.savePrebuiltsFile(t.kit); expect(t.last().message).toBe("Save cancelled.");
  });
  it("offers no save when there is nothing to save, and still the way in", async () => {
    const t = await tab(); expect(t.buttons().map((b) => b.attrs.text)).toEqual(["Add prebuilts from a file…"]); await t.D.savePrebuiltsFile(t.kit); expect(t.saved).toEqual([]);
    host.put(KEY, text({ kind: LIBRARY_KIND, format: 99, prebuilts: [] })); const u = await tab(); expect(u.buttons()).toHaveLength(1); u.add(file(made("Pier"))); expect(u.last().message).toMatch(/newer version/); expect(inStore()).toContain('"format":99');
  });
});
