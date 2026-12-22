// The rules of the earlier maps (src/editor/earlier-maps.ts) without a browser: which maps get a record, when the autosave slot may be given to another map,
// what a reload, a second tab and a failing store do. The store here is the reference adapter of the platform contract, with switches to make it
// slow, full or blocked. e2e/editor-earlier-maps.cjs drives the same rules through the real page and IndexedDB.
import { describe, expect, it } from "vitest";
import { PATIENCE_MS, SETTLE_MS, changedWords, checksum, createKeeper } from "../src/editor/earlier-maps";
import { memoryRig } from "./helpers/memory-platform";
import type { KeptMaps } from "../src/platform/types";

const text = (name: string, n = 0) => ({ doc: JSON.stringify({ name, settingId: "dungeon", levels: [n] }), name, settingId: "dungeon" });
const settle = async () => { for (let i = 0; i < 60; i++) await null; };

/** One browser: a slot, its mark and a store that outlive a tab. tab() opens the editor in it. */
function browser() {
  const { platform } = memoryRig();
  const s = { refuse: null as null | string, held: [] as (() => void)[], hold: false, now: 1_000_000, puts: 0, later: null as null | { fn: () => void; ms: number }[] };
  const gate = async () => {
    if (s.hold) await new Promise<void>((r) => { s.held.push(r); });
    if (s.refuse) throw Object.assign(new Error("no"), { name: s.refuse });
  };
  const k = platform.keptMaps;
  const store: KeptMaps = {
    list: async () => { if (s.refuse === "SecurityError") throw Object.assign(new Error("no"), { name: s.refuse }); return k.list(); },
    get: async (id) => { await gate(); return k.get(id); },
    put: async (d, r) => { s.puts++; await gate(); return k.put(d, r); },
    remove: async (id, r) => { if (s.refuse === "SecurityError") throw Object.assign(new Error("no"), { name: s.refuse }); return k.remove(id, r); },
  };
  const release = async () => { s.hold = false; s.held.splice(0).forEach((r) => r()); await settle(); };
  const docs = async () => Promise.all((await k.list()).map(async (m) => (await k.get(m.id))!.doc));
  function tab() {
    const keeper = createKeeper({ store, slot: platform.autosave, mark: platform.autosaveMark, now: () => s.now, later: (fn, ms) => { if (s.later) s.later.push({ fn, ms }); else void Promise.resolve().then(fn); } });
    keeper.begin();
    /** What io.ts does at an autosave. True when the slot was written. */
    const save = (m: ReturnType<typeof text>) => { keeper.keep(m); const free = keeper.slotFree(); if (free) { platform.autosave.write(m.doc); keeper.slotTaken(m.doc); } return free; };
    const edit = (m: ReturnType<typeof text>) => { keeper.touched(); return save(m); };
    const show = (how: Parameters<typeof keeper.arrived>[0], m: ReturnType<typeof text>, raw?: string) => { keeper.replaced(); keeper.arrived(how, () => m, raw); };
    const goOn = () => { const raw = platform.autosave.read()!; const m = JSON.parse(raw); show("continued", { doc: raw, name: m.name, settingId: m.settingId }, raw); };
    return { keeper, save, edit, show, goOn };
  }
  return { s, k, platform, release, docs, tab, slot: () => platform.autosave.read() };
}

describe("which maps are kept", () => {
  it("a starter, linked or pasted map at once and marked as untouched; a blank canvas, a sample and a file only from the first edit", async () => {
    const b = browser(), t = b.tab();
    for (const how of ["blank", "sample", "file"] as const) { t.show(how, text(how)); expect(t.keeper.worthKeeping()).toBe(false); t.keeper.keep(text(how)); await settle(); }
    expect(await b.k.list()).toEqual([]);
    for (const how of ["starter", "link", "pasted"] as const) { t.show(how, text(how)); await settle(); b.s.now++; }
    expect((await b.k.list()).map((m) => [m.name, m.untouched])).toEqual([["pasted", true], ["link", true], ["starter", true]]);
    t.show("file", text("file")); t.edit(text("file", 1)); await settle();
    expect((await b.k.list()).find((m) => m.name === "file")).toMatchObject({ untouched: false, rev: 1 });
  });
  it("one record for each open map: later saves update it, and the same text again writes nothing", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle(); t.edit(text("A", 2)); await settle();
    const [only, ...rest] = await b.k.list();
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ rev: 3, untouched: false });
    const puts = b.s.puts;
    t.save(text("A", 2)); await settle();
    expect(b.s.puts).toBe(puts);
  });
  it("only the newest 10 untouched maps stay, and a map the DM edited stays however old it is", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("Edited")); t.edit(text("Edited", 1)); await settle();
    for (let i = 0; i < 14; i++) { b.s.now += 1000; t.show("starter", text("U" + i)); await settle(); }
    const all = await b.k.list();
    expect(all.filter((m) => m.untouched).map((m) => m.name)).toEqual(["U13", "U12", "U11", "U10", "U9", "U8", "U7", "U6", "U5", "U4"]);
    expect(all.filter((m) => !m.untouched).map((m) => m.name)).toEqual(["Edited"]);
  });
});

describe("the autosave slot and another map", () => {
  it("the slot waits while the map in it is on its way to the store, and is free once that map is there", async () => {
    const b = browser(), t = b.tab();
    b.s.hold = true;
    t.show("starter", text("A")); expect(t.edit(text("A", 1))).toBe(true);
    t.show("starter", text("B")); expect(t.edit(text("B", 1))).toBe(false);
    expect(b.slot()).toBe(text("A", 1).doc); // a page closed now has lost nothing of A
    await b.release();
    expect(await b.docs()).toContain(text("A", 1).doc);
    expect(t.edit(text("B", 2))).toBe(true);
    expect(b.slot()).toBe(text("B", 2).doc);
  });
  it("a refused save keeps the slot for the map in it, lists both maps, and names the one left behind", async () => {
    const b = browser(), t = b.tab();
    b.s.refuse = "QuotaExceededError";
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    t.show("starter", text("B")); expect(t.edit(text("B", 1))).toBe(false); await settle();
    expect(b.slot()).toBe(text("A", 1).doc);
    expect(t.keeper.failing()).toBe("full");
    expect(t.keeper.standing(text("B", 1).doc)).toBe("refused");
    expect(t.keeper.slotName()).toBe("A");
    expect(t.keeper.leftBehind().map((m) => m.name)).toEqual(["A"]);
    const list = await t.keeper.list(), a = list.find((m) => m.name === "A")!;
    expect(list.map((m) => [m.name, m.unsaved]).sort()).toEqual([["A", true], ["B", true]]);
    expect((await t.keeper.read(a.id))!.doc).toBe(text("A", 1).doc);
    // The DM removes A, so the slot is free, and Continue does not bring A back.
    expect(await t.keeper.remove(a.id)).toBe(true);
    expect(b.slot()).toBe("");
    expect(t.edit(text("B", 2))).toBe(true);
  });
  it("after the DM agreed to go on, the next map may take the slot, unless the DM went back to editing", async () => {
    const b = browser(), t = b.tab();
    b.s.refuse = "SecurityError";
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    t.keeper.letGo(); t.edit(text("A", 2)); await settle(); // the dialog was closed again, and A changed: the answer no longer counts
    t.show("starter", text("B")); expect(t.edit(text("B", 1))).toBe(false);
    const c = browser(), u = c.tab();
    c.s.refuse = "SecurityError";
    u.show("starter", text("A")); u.edit(text("A", 1)); await settle();
    u.keeper.letGo(); u.show("starter", text("B")); expect(u.edit(text("B", 1))).toBe(true);
    expect(u.keeper.leftBehind()).toEqual([]);
  });
  it("a map the DM goes back to after agreeing to go on without it is protected again", async () => {
    for (const how of ["Continue", "Earlier maps"]) {
      const b = browser(), t = b.tab();
      b.s.refuse = "SecurityError";
      t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
      const id = t.keeper.openId()!;
      t.keeper.letGo();
      if (how === "Continue") t.goOn(); else { t.show("blank", text("C")); const from = (await t.keeper.read(id))!; t.keeper.replaced(); t.keeper.opened(from, text("A", 1)); }
      t.show("starter", text("B"));
      expect([how, t.edit(text("B", 1)), b.slot()]).toEqual([how, false, text("A", 1).doc]);
    }
  });
  it("a refused map opened again from the list still counts as not stored", async () => {
    const b = browser(), t = b.tab();
    b.s.refuse = "QuotaExceededError";
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    const id = t.keeper.openId()!;
    t.show("starter", text("B")); await settle(); expect(t.keeper.unstored()).toBe(false); // nobody edited B
    const from = (await t.keeper.read(id))!; t.keeper.replaced(); t.keeper.opened(from, text("A", 1));
    expect(t.keeper.unstored()).toBe(true);
    b.s.refuse = null; t.keeper.keep(text("A", 1)); await settle();
    expect(t.keeper.unstored()).toBe(false);
  });
  it("a map that left the screen on the strength of the store is named when its save turns out to take too long", async () => {
    const b = browser(), t = b.tab(), other = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    other.show("starter", text("Other")); other.edit(text("Other", 1)); await settle(); // the slot is the other tab's now
    for (const m of await b.k.list()) if (m.name === "A") await b.k.remove(m.id);
    t.show("starter", text("B")); b.s.hold = true; await settle(); // found missing, and the store is slow now
    expect(t.keeper.leftBehind()).toEqual([]);
    b.s.now += PATIENCE_MS;
    expect(t.keeper.leftBehind()).toMatchObject([{ name: "A", slow: true }]);
    await b.release();
    expect(t.keeper.leftBehind()).toEqual([]);
    expect(await b.docs()).toContain(text("A", 1).doc);
  });
  it("a refused save is tried again at the next autosave, not over and over", async () => {
    const b = browser(), t = b.tab();
    t.keeper.onChange(() => { t.keeper.slotFree(); }); // as io.ts asks after every answer
    b.s.refuse = "SecurityError";
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    t.show("starter", text("B")); await settle();
    const before = b.s.puts;
    t.edit(text("B", 1)); await settle(); await settle();
    expect(b.s.puts - before).toBe(2); // A once more, and B
  });
  it("a save that takes too long is not trusted", async () => {
    const b = browser(), t = b.tab();
    b.s.hold = true;
    t.show("starter", text("A")); t.edit(text("A", 1));
    expect(t.keeper.standing(text("A", 1).doc)).toBe("pending");
    b.s.now += PATIENCE_MS;
    expect(t.keeper.standing(text("A", 1).doc)).toBe("slow");
    await b.release();
    expect(t.keeper.standing(text("A", 1).doc)).toBe("kept");
  });
});

describe("after a reload", () => {
  it("Continue and an edit, again and again, stay one record", async () => {
    const b = browser(), first = b.tab();
    first.show("starter", text("A")); first.edit(text("A", 1)); await settle();
    for (let i = 2; i < 6; i++) { const t = b.tab(); await settle(); t.goOn(); t.edit(text("A", i)); await settle(); }
    expect(await b.docs()).toEqual([text("A", 5).doc]);
  });
  it("Continue before the start-up check has answered still ties the map to its record, and the newer text wins", async () => {
    const b = browser(), first = b.tab();
    first.show("starter", text("A")); first.edit(text("A", 1)); await settle();
    b.s.hold = true;
    const t = b.tab(); t.goOn(); t.edit(text("A", 2));
    await b.release();
    expect(await b.docs()).toEqual([text("A", 2).doc]);
  });
  it("a page closed after the slot was written and before the record was: the record catches up", async () => {
    const b = browser(), first = b.tab();
    first.show("starter", text("A")); first.edit(text("A", 1)); await settle();
    b.s.hold = true; first.edit(text("A", 2)); b.s.hold = false; b.s.held.length = 0; // the save never lands
    const t = b.tab(); await settle();
    expect(await b.docs()).toEqual([text("A", 2).doc]);
    t.goOn(); t.edit(text("A", 3)); await settle();
    expect(await b.docs()).toEqual([text("A", 3).doc]);
  });
  it("an autosave from 0.7.1, with no mark, gets a record at start, once", async () => {
    const b = browser();
    b.platform.autosave.write(text("Old", 1).doc);
    b.tab(); await settle(); b.platform.autosaveMark.write(""); b.tab(); await settle();
    expect((await b.k.list()).map((m) => [m.name, m.untouched])).toEqual([["Old", false]]);
    const t = b.tab(); await settle(); t.show("starter", text("New")); expect(t.edit(text("New", 1))).toBe(true);
    expect(await b.docs()).toContain(text("Old", 1).doc);
  });
  it("a mark that belongs to another text counts for nothing: the map in the slot is never tied to the wrong record", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    b.platform.autosave.write(text("From an older tab").doc); // an older version writes the slot and leaves the mark
    const u = b.tab(); await settle(); u.goOn(); u.edit(text("From an older tab", 1)); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("From an older tab", 1).doc].sort());
  });
  it("a store that was emptied gets the slot's map back", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    for (const m of await b.k.list()) await b.k.remove(m.id);
    b.tab(); await settle();
    expect(await b.docs()).toEqual([text("A", 1).doc]);
  });
  it("text in the slot that is not a map is not kept and holds nothing up", async () => {
    const b = browser();
    b.platform.autosave.write("{ not json");
    const t = b.tab(); await settle(); t.show("starter", text("A"));
    expect(t.edit(text("A", 1))).toBe(true); await settle();
    expect((await b.k.list()).length).toBe(1);
  });
});

describe("two tabs", () => {
  it("each tab's map keeps its own record, and the slot passes between them without losing either", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.show("starter", text("A")); two.show("starter", text("B")); await settle();
    for (let i = 1; i < 4; i++) { one.edit(text("A", i)); await settle(); two.edit(text("B", i)); await settle(); }
    expect((await b.docs()).sort()).toEqual([text("A", 3).doc, text("B", 3).doc]);
    b.tab(); await settle();
    expect((await b.k.list()).length).toBe(2);
  });
  it("a tab that reads the slot between the other tab's text and its note waits for the note, and makes no second copy", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.show("starter", text("A")); two.show("starter", text("B")); two.edit(text("B", 1)); await settle();
    b.s.later = [];
    const oldNote = b.platform.autosaveMark.read()!;
    one.edit(text("A", 1)); await settle();
    const note = b.platform.autosaveMark.read()!;
    b.platform.autosaveMark.write(oldNote);
    expect(two.edit(text("B", 2))).toBe(false); // whose text is this? not free until that is known
    b.platform.autosaveMark.write(note);
    expect(b.s.later.map((x) => x.ms)).toEqual([SETTLE_MS]);
    b.s.later.splice(0).forEach((x) => x.fn()); await settle();
    expect(two.edit(text("B", 2))).toBe(true); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("B", 2).doc]);
  });
  it("a text with no note that the other tab has replaced meanwhile is not kept: that tab keeps its own map", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("B")); await settle();
    b.s.later = [];
    b.platform.autosave.write(text("Half way").doc); expect(t.edit(text("B", 1))).toBe(false);
    b.platform.autosave.write(text("Older tab").doc);
    b.s.later.splice(0).forEach((x) => x.fn()); await settle();
    expect(t.edit(text("B", 1))).toBe(false);
    b.s.later.splice(0).forEach((x) => x.fn()); await settle();
    expect(t.edit(text("B", 1))).toBe(true);
    expect((await b.docs()).sort()).toEqual([text("B", 1).doc, text("Older tab").doc]);
  });
  it("the same map continued in both: the second to save becomes a copy, and nothing is overwritten", async () => {
    const b = browser(), first = b.tab();
    first.show("starter", text("A")); first.edit(text("A", 1)); await settle();
    const one = b.tab(), two = b.tab(); await settle(); one.goOn(); two.goOn();
    one.edit(text("A", 10)); await settle(); two.edit(text("A", 20)); await settle(); one.edit(text("A", 11)); await settle(); two.edit(text("A", 21)); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 11).doc, text("A", 21).doc]);
  });
});

describe("a map that the store no longer has", () => {
  it("removed in another tab, or cleared with the browser's data, it is saved again when it leaves the screen, before the slot is given away", async () => {
    for (const how of ["removed in another tab", "store cleared", "store and slot cleared"]) {
      const b = browser(), t = b.tab();
      t.show("starter", text("A")); b.s.now = 500; t.edit(text("A", 1)); await settle();
      const [was] = await b.k.list();
      if (how === "removed in another tab") { const u = b.tab(); await settle(); expect(await u.keeper.remove(was.id)).toBe(true); } else await b.k.remove(was.id);
      if (how === "store and slot cleared") { b.platform.autosave.write(""); b.platform.autosaveMark.write(""); }
      b.s.now = 9000;
      t.show("starter", text("B")); await settle();
      expect([how, t.edit(text("B", 1))]).toEqual([how, true]); await settle();
      expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("B", 1).doc]);
      expect((await b.k.list()).find((m) => m.name === "A")).toMatchObject({ id: was.id, changedAt: 500, untouched: false });
    }
  });
  it("while that is being looked up, the slot is not given away", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    for (const m of await b.k.list()) await b.k.remove(m.id);
    b.s.hold = true; t.show("starter", text("B"));
    expect(t.edit(text("B", 1))).toBe(false);
    expect(b.slot()).toBe(text("A", 1).doc);
    await b.release(); expect(t.edit(text("B", 2))).toBe(true); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("B", 2).doc]);
  });
});

describe("a store that kept a map and cannot be opened later", () => {
  it("the slot stays with the map in it; Remove frees it, and says that only the autosave's copy is gone", async () => {
    const b = browser(), first = b.tab();
    first.show("starter", text("A")); first.edit(text("A", 1)); await settle();
    b.s.refuse = "SecurityError";
    const t = b.tab(); await settle();
    t.show("starter", text("B")); expect(t.edit(text("B", 1))).toBe(false); await settle();
    const a = (await t.keeper.list()).find((m) => m.name === "A")!;
    expect(a).toMatchObject({ unsaved: true, inSlot: true });
    expect(await t.keeper.remove(a.id)).toBe("slot");
    expect(b.slot()).toBe("");
    expect(t.edit(text("B", 1))).toBe(true);
    // Once the store can be opened again, nothing has been lost.
    b.s.refuse = null; b.tab(); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("B", 1).doc]);
  });
  it("a map saved to a file gives the slot to the next one; an edit after that takes it back", async () => {
    const b = browser(), t = b.tab();
    b.s.refuse = "SecurityError";
    t.show("starter", text("A")); t.edit(text("A", 1)); t.keeper.savedToFile(text("A", 1).doc); await settle();
    t.edit(text("A", 2)); await settle();
    t.show("starter", text("B"));
    expect(t.edit(text("B", 1))).toBe(false); // the file has an older A
    t.goOn(); t.keeper.savedToFile(text("A", 2).doc); await settle();
    t.show("starter", text("C"));
    expect(t.keeper.leftBehind().map((m) => m.name)).not.toContain("A");
    expect(t.edit(text("C", 1))).toBe(true);
    expect(b.slot()).toBe(text("C", 1).doc);
  });
  it("a map that is not in the slot is not reported as removed when the store refuses", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle(); const id = t.keeper.openId()!;
    t.show("starter", text("B")); await settle(); t.edit(text("B", 1)); await settle();
    b.s.refuse = "SecurityError";
    await expect(t.keeper.remove(id)).rejects.toThrow();
  });
});

describe("opening and removing a kept map", () => {
  it("opening writes nothing, even when this version would write the map differently; the first edit updates the same record", async () => {
    const b = browser(), t = b.tab();
    await b.k.put({ id: "x", ...text("X"), changedAt: 5, untouched: false }, null);
    const kept = (await t.keeper.read("x"))!, asWritten = text("X", 7);
    t.keeper.replaced(); t.keeper.opened(kept, asWritten); t.save(asWritten); await settle();
    expect(await b.k.get("x")).toMatchObject({ rev: 1, changedAt: 5, doc: text("X").doc });
    b.tab(); await settle();
    expect(await b.k.get("x")).toMatchObject({ rev: 1, changedAt: 5, doc: text("X").doc });
    t.edit(text("X", 8)); await settle();
    expect(await b.docs()).toEqual([text("X", 8).doc]);
  });
  it("the open map cannot be removed; removing another takes its copy in the slot too", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    const id = t.keeper.openId()!;
    expect(await t.keeper.remove(id)).toBe(false);
    t.show("starter", text("B")); await settle();
    expect(await t.keeper.remove(id)).toBe(true);
    expect(b.slot()).toBe("");
    b.tab(); await settle();
    expect((await b.k.list()).map((m) => m.name)).toEqual(["B"]);
  });
  it("a map removed while its save is on its way does not come back", async () => {
    const b = browser(), t = b.tab();
    b.s.hold = true;
    t.show("starter", text("A")); t.edit(text("A", 1));
    const id = t.keeper.openId()!;
    t.show("blank", text("B"));
    expect(await t.keeper.remove(id)).toBe(true);
    await b.release();
    expect(await b.k.list()).toEqual([]);
  });
});

describe("the small helpers", () => {
  it("changedWords says when in plain words", () => {
    const now = new Date(2026, 11, 22, 15, 0).getTime(), ago = (min: number) => changedWords(now - min * 60000, now);
    expect([0, 1, 5, 60, 300, 20 * 60, 24 * 60, 3 * 24 * 60].map(ago)).toEqual(["just now", "a minute ago", "5 minutes ago", "an hour ago", "5 hours ago", "yesterday", "yesterday", "3 days ago"]);
    expect(changedWords(new Date(2026, 10, 4).getTime(), now)).toBe("on 4 November");
    expect(changedWords(new Date(2025, 0, 9).getTime(), now)).toBe("on 9 January 2025");
    expect(changedWords(now + 5000, now)).toBe("just now"); // a clock that moved back
  });
  it("checksum tells close texts apart", () => {
    const seen = new Set(Array.from({ length: 2000 }, (_, i) => checksum("map " + i)));
    expect(seen.size).toBe(2000);
    expect(checksum("ab")).not.toBe(checksum("ba"));
  });
});
