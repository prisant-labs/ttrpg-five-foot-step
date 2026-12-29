// Where the browser keeps the DM's own prebuilts (src/editor/my-prebuilts.ts): a full or blocked store, a text that cannot be read, and two tabs.
// The library itself is tested in tests/personal.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addPersonal, emptyLibrary, makeCell, makePersonal, readLibrary, removePersonal, writeLibrary, type PersonalLibrary, type PersonalPrebuilt } from "../src/core";
import { nodeHost } from "./helpers/web-storage-rig";

const KEY = "gridwalk.prebuilts";
const host = nodeHost();
/** A tab of its own: the module holds what it read, so each tab gets a fresh one. */
const tab = async () => { vi.resetModules(); return (await import("../src/editor/my-prebuilts")).MyPrebuilts; };
const made = (name: string): PersonalPrebuilt => { const r = makePersonal({ w: 1, h: 1, cells: [[makeCell("stone")]], edges: [], objects: [] }, name); if (!r.ok) throw new Error(r.reason); return r.prebuilt; };
const add = (p: PersonalPrebuilt) => (lib: PersonalLibrary) => addPersonal(lib, p);
const stored = () => host.area as unknown as { getItem(k: string): string | null };
const names = (text: string | null) => { const r = readLibrary(text!); if (!r.ok) throw new Error(r.reason); return r.library.prebuilts.map((p) => p.name); };

beforeEach(() => { host.clear(); host.setFull(false); host.install(); });
afterEach(() => { host.uninstall(); });

describe("the stored library", () => {
  it("starts empty, and survives a reload with the same ids", async () => {
    const a = await tab(); expect(a.shelf()).toEqual({ library: emptyLibrary(), problems: [], refused: null });
    const p = made("Tavern"); expect(a.change(add(p))).toEqual({ ok: true });
    const b = await tab(); expect(b.shelf().library.prebuilts).toEqual([p]); expect(b.find(p.id)?.piece?.w).toBe(1); expect(b.find("campsite")?.piece).toBeUndefined(); expect(b.find("nothing")).toBeNull();
  });
  it("two tabs that both save keep both prebuilts, and a removal in one is not undone by the other", async () => {
    const a = await tab(), b = await tab(); a.shelf(); b.shelf();
    const one = made("One"); a.change(add(one)); b.change(add(made("Two"))); expect(names(stored().getItem(KEY))).toEqual(["One", "Two"]);
    b.change((lib) => ({ ok: true, library: removePersonal(lib, one.id) })); a.change(add(made("Three"))); expect(names(stored().getItem(KEY))).toEqual(["Two", "Three"]);
  });
  it("hears another tab", async () => {
    const a = await tab(); a.shelf(); let heard = 0; const v = a.version(), stop = a.onChangedElsewhere(() => { heard++; });
    host.put(KEY, writeLibrary({ prebuilts: [made("Elsewhere")], unread: [] })); host.fire(KEY, host.area); host.fire("gridwalk.style", host.area);
    expect(heard).toBe(1); expect(a.version()).toBeGreaterThan(v); expect(a.shelf().library.prebuilts.map((p) => p.name)).toEqual(["Elsewhere"]); stop();
  });
  it("a full store changes nothing, in the browser or in memory, and says why", async () => {
    const a = await tab(); a.change(add(made("Kept"))); const before = stored().getItem(KEY), v = a.version(); host.setFull(true);
    const r = a.change(add(made("Lost"))); expect(r).toMatchObject({ ok: false, reason: expect.stringContaining("no room left") });
    expect(stored().getItem(KEY)).toBe(before); expect(a.shelf().library.prebuilts.map((p) => p.name)).toEqual(["Kept"]); expect(a.version()).toBe(v);
  });
  it("a blocked store is a sentence, not an error", async () => {
    const a = await tab(); Object.defineProperty(host.win, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    try { expect(a.shelf().refused).toContain("does not let"); expect(a.change(add(made("X")))).toMatchObject({ ok: false }); } finally { Object.defineProperty(host.win, "localStorage", { configurable: true, writable: true, value: host.area }); }
  });
  it.each(["not json", '{"levels":[]}', '{"kind":"five-foot-step-prebuilts","format":99,"prebuilts":[]}', ""])("a text that cannot be read is never written over: %s", async (text) => {
    host.put(KEY, text); const a = await tab(); expect(a.shelf().refused).toBeTruthy();
    const fn = vi.fn(add(made("X"))); expect(a.change(fn, true)).toMatchObject({ ok: false }); expect(fn).not.toHaveBeenCalled(); expect(stored().getItem(KEY)).toBe(text);
  });
  it("a prebuilt of a newer version stays stored, and a damaged one that cannot be kept is asked about first", async () => {
    const newer = { format: 9, id: "my_new", name: "From the future" }; let deep: unknown = 1; for (let i = 0; i < 200; i++) deep = [deep];
    const text = (items: unknown[]) => JSON.stringify({ kind: "five-foot-step-prebuilts", format: 1, prebuilts: items });
    host.put(KEY, text([newer])); let a = await tab(); expect(a.change(add(made("Mine")))).toEqual({ ok: true }); expect(stored().getItem(KEY)).toContain("From the future"); expect(a.shelf().problems).toHaveLength(1);
    host.put(KEY, text([{ format: 1, name: "Deep", deep }])); a = await tab(); const before = stored().getItem(KEY);
    expect(a.change(add(made("Mine")))).toMatchObject({ ok: false, loses: true }); expect(stored().getItem(KEY)).toBe(before);
    expect(a.change(add(made("Mine")), true)).toEqual({ ok: true }); expect(names(stored().getItem(KEY))).toEqual(["Mine"]);
  });
});
