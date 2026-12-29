// The rules of the earlier maps (src/editor/earlier-maps.ts) without a browser: which maps get a record, when the autosave slot may be given to another map,
// what a reload, a second tab and a failing store do. The store here is the reference adapter of the platform contract, with switches to make it
// slow, full or blocked. e2e/editor-earlier-maps.cjs drives the same rules through the real page and IndexedDB.
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { MARK_LENGTH, PATIENCE_MS, SETTLE_MS, changedWords, checksum, createKeeper } from "../src/editor/earlier-maps";
import { memoryRig } from "./helpers/memory-platform";
import { decodeMapLink, encodeMapLink } from "../src/core/map-link";
import { makeCell, makeLevel, makeMap, makeObject, serialize } from "../src/core/model";
import { Generators } from "../src/core/generators";
import type { KeptMaps, SyncSlot } from "../src/platform/types";

const text = (name: string, n = 0) => ({ doc: JSON.stringify({ name, settingId: "dungeon", levels: [n] }), name, settingId: "dungeon" });
const settle = async () => { for (let i = 0; i < 60; i++) await null; };

/** One browser: a slot, its mark and a store that outlive a tab. tab() opens the editor in it. */
function browser() {
  const { platform } = memoryRig();
  const s = { refuse: null as null | string, held: [] as (() => void)[], hold: false, slotFull: false, markFull: false, silent: false, noRoom: false, fullFor: [] as string[], now: 1_000_000, puts: 0, later: null as null | { fn: () => void; ms: number }[],
    /** Writes the browser still lets the closing page make (null: it is not closing). Each one after them does nothing. */ left: null as number | null, writes: [] as string[], refuseWrites: [] as number[], /** How many characters the slot and the note may have together. */ room: Infinity,
    /** Called before and after each write of the slot and the note. */ onWrite: null as null | ((what: "slot" | "note", when: "before" | "after") => void) };
  /** Count a write. False when the page was stopped before it. */
  const goes = (what: "slot" | "note" | "store") => { if (s.left !== null && s.left <= 0) return false; if (s.left !== null) s.left--; s.writes.push(what); return true; };
  const gate = async () => {
    if (s.hold) await new Promise<void>((r) => { s.held.push(r); });
    if (s.refuse) throw Object.assign(new Error("no"), { name: s.refuse });
  };
  const k = platform.keptMaps;
  const store: KeptMaps = {
    list: async () => { if (s.refuse === "SecurityError") throw Object.assign(new Error("no"), { name: s.refuse }); return k.list(); },
    get: async (id) => { await gate(); return k.get(id); },
    put: async (d, r) => k.put(d, r),
    remove: async (id, r) => { if (s.refuse === "SecurityError") throw Object.assign(new Error("no"), { name: s.refuse }); return k.remove(id, r); },
  };
  /** Let the first call that waits go on, and no other. */
  const releaseOne = async () => { s.held.shift()!(); await settle(); };
  const release = async () => { s.hold = false; s.held.splice(0).forEach((r) => r()); await settle(); };
  const docs = async () => Promise.all((await k.list()).map(async (m) => (await k.get(m.id))!.doc));
  /** Full, as a browser is full: a value may be replaced by one that fits in its place. */
  const refusing = (what: "slot" | "note", slot: SyncSlot, full: (x: string, was: string) => boolean): SyncSlot => ({ key: slot.key, read: () => slot.read(), write: (x) => {
    if (s.onWrite) s.onWrite(what, "before");
    if (!goes(what)) return;
    const other = slot === platform.autosave ? platform.autosaveMark : platform.autosave;
    if (full(x, slot.read() || "") || s.refuseWrites.includes(s.writes.length) || x.length + (other.read() || "").length > s.room) throw Object.assign(new Error("no"), { name: "QuotaExceededError" });
    slot.write(x);
    if (s.onWrite) s.onWrite(what, "after");
  } });
  const autosave = refusing("slot", platform.autosave, (x, was) => s.slotFull && x !== was), mark = refusing("note", platform.autosaveMark, (x, was) => s.markFull && x.length > was.length);
  function tab() {
    let gone = false;
    const never = new Promise<never>(() => {});
    /** A closed page asks nothing more, and hears no answer. s.silent: the save is done, and the page closes before it hears so. */
    const mine = <A extends unknown[], R>(call: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { if (gone) return never; const r = await call(...a); return gone || s.silent ? never : r; };
    const own: KeptMaps = { list: mine(store.list), get: mine(store.get), put: mine(async (d, r) => { s.puts++; if (!goes("store")) return never; await gate(); if (s.noRoom || s.fullFor.includes(d.doc)) throw Object.assign(new Error("no"), { name: "QuotaExceededError" }); return gone ? never : k.put(d, r); }), remove: mine(store.remove) };
    const keeper = createKeeper({ store: own, slot: autosave, mark, now: () => s.now, later: (fn, ms) => { if (s.later) s.later.push({ fn, ms }); else void Promise.resolve().then(fn); } });
    keeper.begin();
    /** What io.ts does at an autosave. True when the slot was written. */
    const save = (m: ReturnType<typeof text>) => { keeper.keep(m); const free = keeper.slotFree(); if (!free) return false; try { keeper.writeSlot(m.doc); } catch (e) { return false; } return true; };
    const edit = (m: ReturnType<typeof text>) => { keeper.touched(); return save(m); };
    const show = (how: Parameters<typeof keeper.arrived>[0], m: ReturnType<typeof text>, raw?: string) => { keeper.replaced(); keeper.arrived(how, () => m, raw); };
    /** Continue, as io.ts does it once the store has answered. Gives the text it opened. */
    const goOn = () => {
      const raw = platform.autosave.read()!, newer = keeper.newest(raw), m = JSON.parse(raw);
      if (newer) { keeper.replaced(); keeper.opened(newer, newer); } else show("continued", { doc: raw, name: m.name, settingId: m.settingId }, raw);
      return newer ? newer.doc : raw;
    };
    return { keeper, save, edit, show, goOn, close: () => { gone = true; } };
  }
  return { s, k, platform, release, releaseOne, docs, tab, slot: () => platform.autosave.read() };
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
  it("a new map that is edited and closed before the tab hears that its first text was stored stays one map, with the edit", async () => {
    for (const how of ["starter", "pasted"] as const) {
      const b = browser(), first = b.tab();
      b.s.silent = true; first.show(how, text("A")); await settle(); first.edit(text("A", 1)); await settle(); first.close(); b.s.silent = false;
      expect(await b.docs()).toEqual([text("A").doc]);
      const t = b.tab(); await settle();
      expect((await b.k.list()).map((m) => m.untouched)).toEqual([false]);
      expect([await b.docs(), t.goOn()]).toEqual([[text("A", 1).doc], text("A", 1).doc]);
      t.edit(text("A", 2)); await settle();
      expect(await b.docs()).toEqual([text("A", 2).doc]);
    }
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

describe("a slot too full for the newest text", () => {
  /** The slot holds A at 1, the store holds A at 3, and the page is closed. */
  async function behind(b: ReturnType<typeof browser>, noMark = false) {
    const t = b.tab();
    b.s.markFull = noMark;
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    b.s.slotFull = true;
    for (const n of [2, 3]) { expect(t.edit(text("A", n))).toBe(false); await settle(); }
    expect(b.slot()).toBe(text("A", 1).doc);
    expect(await b.docs()).toEqual([text("A", 3).doc]);
  }
  for (const noMark of [false, true]) {
    // With no note, nobody can say whether the slot was written before or after the record (an Undo), so the slot's text is kept too. Once.
    const how = noMark ? ", and no note beside it (the older text is kept too, once)" : "", beside = noMark ? [text("A", 1).doc] : [];
    it("Continue opens the newest text, and the map stays one record" + how, async () => {
      const b = browser(); await behind(b, noMark);
      const t = b.tab(); await settle();
      expect(t.keeper.newest(b.slot()!)).toMatchObject({ doc: text("A", 3).doc, name: "A", rev: 4 });
      expect(t.goOn()).toBe(text("A", 3).doc);
      expect((await t.keeper.list()).length).toBe(1 + beside.length);
      expect((await t.keeper.list())[0].id).toBe(t.keeper.openId());
      t.edit(text("A", 4)); await settle();
      expect((await b.docs()).sort()).toEqual([...beside, text("A", 4).doc]);
      b.s.slotFull = b.s.markFull = false; t.edit(text("A", 5)); await settle();
      const u = b.tab(); await settle();
      expect(u.goOn()).toBe(text("A", 5).doc);
      expect((await b.docs()).sort()).toEqual([...beside, text("A", 5).doc]);
    });
    it("a visit that changes nothing adds and changes nothing" + how, async () => {
      const b = browser(); await behind(b, noMark);
      if (noMark) { b.tab(); await settle(); }
      const before = await b.k.list();
      expect((await b.docs()).sort()).toEqual([...beside, text("A", 3).doc]);
      for (let i = 0; i < 4; i++) { b.s.now += 5000; const t = b.tab(); await settle(); if (i > 1) t.goOn(); await settle(); }
      expect(await b.k.list()).toEqual(before);
    });
  }
  it("an autosave from 0.7.1 with no room for a note is kept beside its newest text, once, however often it is opened and edited", async () => {
    const b = browser();
    b.platform.autosave.write(text("Old", 1).doc); b.s.slotFull = b.s.markFull = true;
    for (let i = 2; i < 6; i++) {
      for (let j = 0; j < 2; j++) { b.tab(); await settle(); }
      const t = b.tab(); await settle(); t.goOn(); t.edit(text("Old", i)); await settle();
      expect((await b.docs()).sort()).toEqual([...(i > 2 ? [text("Old", 1).doc] : []), text("Old", i).doc]);
    }
  });
  it("a map that was never edited stays unedited when the note is missing", async () => {
    const b = browser(), t = b.tab();
    b.s.markFull = true;
    t.show("starter", text("A")); await settle(); t.save(text("A")); await settle();
    const before = await b.k.list();
    b.s.now += 5000; b.tab(); await settle();
    expect(await b.k.list()).toEqual(before);
  });
  it("Continue before the store has answered opens the older text; an edit there is a map of its own, and the newest text is not touched", async () => {
    for (const noMark of [false, true]) {
      const b = browser(); await behind(b, noMark);
      b.s.hold = true;
      const t = b.tab(); await settle();
      expect(t.keeper.newest(b.slot()!)).toBe(undefined);
      expect(t.goOn()).toBe(text("A", 1).doc);
      await b.release();
      const newest = (await t.keeper.list()).find((m) => m.rev > 1)!;
      expect(newest.id).not.toBe(t.keeper.openId());
      t.edit(text("A", 9)); await settle();
      expect((await b.docs()).sort()).toEqual([text("A", 3).doc, text("A", 9).doc]);
    }
  });
  it("that older text adds no map when another one replaces it unedited", async () => {
    const b = browser(); await behind(b);
    b.s.hold = true;
    const t = b.tab(); await settle(); expect(t.goOn()).toBe(text("A", 1).doc); await b.release();
    await t.keeper.list();
    expect(t.keeper.worthKeeping()).toBe(false);
    t.show("starter", text("B")); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 3).doc, text("B").doc]);
  });
  it("the same, with the edit made before the store answers", async () => {
    for (const noMark of [false, true]) {
      const b = browser(); await behind(b, noMark);
      b.s.hold = true;
      const t = b.tab(); await settle(); t.goOn(); t.edit(text("A", 9)); await b.release();
      expect((await b.docs()).sort()).toEqual([text("A", 3).doc, text("A", 9).doc]);
    }
  });
  it("another map may have the slot once the store has the newer text", async () => {
    const b = browser(); await behind(b);
    b.s.slotFull = false;
    const t = b.tab(); await settle(); t.show("starter", text("B"));
    expect(t.edit(text("B", 1))).toBe(true); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 3).doc, text("B", 1).doc]);
  });
  it("a store that cannot be read leaves the slot's text to Continue, and keeps the slot for it", async () => {
    const b = browser(); await behind(b, true);
    b.s.refuse = "SecurityError"; b.s.slotFull = b.s.markFull = false;
    const t = b.tab(); await settle();
    expect(t.keeper.newest(b.slot()!)).toBe(null);
    t.show("starter", text("B")); expect(t.edit(text("B", 1))).toBe(false); await settle();
    expect(b.slot()).toBe(text("A", 1).doc);
    b.s.refuse = null; const u = b.tab(); await settle();
    expect(u.goOn()).toBe(text("A", 3).doc);
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("A", 3).doc]);
  });
});

describe("an Undo puts the slot's earlier text back: A, B, A", () => {
  const A = text("A", 1), B = text("A", 2);
  /** A and then B are saved, and the slot has B. */
  async function saved(b: ReturnType<typeof browser>) {
    const t = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle(); t.edit(B); await settle();
    expect([b.slot(), await b.docs()]).toEqual([B.doc, [B.doc]]);
    return t;
  }
  /** Open the editor again and again: what Continue opens, and what is kept after the third time. Then one more edit goes on in the open map. */
  async function after(b: ReturnType<typeof browser>) {
    for (let i = 0; i < 2; i++) { const u = b.tab(); await settle(); u.close(); }
    const t = b.tab(); await settle();
    const opens = t.goOn(), docs = (await b.docs()).sort();
    t.edit(text("A", 9)); await settle();
    expect((await b.docs()).sort()).toEqual([...docs.filter((d) => d !== opens), text("A", 9).doc]);
    return { opens, docs };
  }
  it("the page closes before the Undo is stored: Continue opens A, and the map stays one record", async () => {
    const b = browser(), t = await saved(b);
    b.s.hold = true; t.edit(A); await settle(); t.close(); await b.release();
    expect(b.slot()).toBe(A.doc);
    expect(await b.docs()).toEqual([B.doc]);
    expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc] });
  });
  it("the store refuses the Undo, or cannot be opened: the same", async () => {
    for (const refuse of ["QuotaExceededError", "SecurityError"]) {
      const b = browser(), t = await saved(b);
      b.s.refuse = refuse; t.edit(A); await settle(); t.save(A); await settle(); t.close();
      b.s.refuse = null;
      expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc] });
    }
  });
  it("B is still on its way at the Undo, and lands before the page closes: the same", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle();
    b.s.hold = true; t.edit(B); await settle(); t.edit(A); await settle(); await b.releaseOne();
    expect(await b.docs()).toEqual([B.doc]);
    t.close(); await b.release();
    expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc] });
  });
  it("B lands, and the page closes before it hears so: the note says that B was on its way, so A is the newer text", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle();
    b.s.silent = true; t.edit(B); await settle(); t.edit(A); await settle(); t.close(); b.s.silent = false;
    expect([b.slot(), await b.docs()]).toEqual([A.doc, [B.doc]]);
    expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc] });
  });
  it("the slot had no room for B: the Undo still counts, with a save under way or not", async () => {
    for (const silent of [false, true]) {
      const b = browser(), t = b.tab();
      t.show("starter", text("A")); await settle(); t.edit(A); await settle();
      b.s.slotFull = b.s.markFull = true; b.s.silent = silent;
      expect(t.edit(B)).toBe(false); await settle();
      b.s.hold = true; expect(t.edit(A)).toBe(true); await settle(); t.close(); b.s.silent = false; await b.release();
      b.s.slotFull = b.s.markFull = false;
      expect(await b.docs()).toEqual([B.doc]);
      expect([silent, await after(b)]).toEqual([silent, { opens: A.doc, docs: [A.doc] }]);
    }
  });
  it("the same, but the note's place is too small for a new note: the old note does not speak for the slot, and both are kept", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle();
    b.platform.autosaveMark.write(b.platform.autosaveMark.read()!.trim());
    b.s.slotFull = b.s.markFull = true;
    expect(t.edit(B)).toBe(false); await settle();
    b.platform.autosaveMark.write(b.platform.autosaveMark.read()!.replace(/"at":\d+/, '"at":1'));
    b.s.hold = true; expect(t.edit(A)).toBe(true); await settle(); t.close(); await b.release();
    expect(b.platform.autosaveMark.read()).toBe("");
    b.s.slotFull = b.s.markFull = false;
    expect((await after(b)).docs).toEqual([A.doc, B.doc]);
  });
  it("no note at all: A is a map of its own, and both are kept", async () => {
    const b = browser(), t = await saved(b);
    b.platform.autosaveMark.write(""); b.s.markFull = true;
    b.s.hold = true; t.edit(A); await settle(); t.close(); await b.release();
    b.s.markFull = false;
    expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc, B.doc] });
  });
  it("a tab from 0.7.1 goes from A to its own text and back with Undo, and a new tab saves B in between: all three are kept", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle();
    const other = text("A", 5);
    b.platform.autosave.write(other.doc); t.edit(B); await settle(); t.save(B); await settle();
    expect(b.slot()).toBe(B.doc);
    b.platform.autosave.write(A.doc); t.close(); // it knows no note
    expect(await after(b)).toEqual({ opens: A.doc, docs: [A.doc, B.doc, other.doc] });
  });
  it("another tab that saw A before does not take the slot from the A that an Undo put back", async () => {
    const b = browser(), t = b.tab(), other = b.tab();
    t.show("starter", text("A")); await settle(); t.edit(A); await settle();
    other.show("starter", text("Z")); await settle(); expect(other.keeper.slotFree()).toBe(true); // it has seen A, stored
    t.edit(B); await settle();
    b.s.hold = true; t.edit(A); await settle(); t.close();
    expect(other.edit(text("Z", 1))).toBe(false);
    expect(b.slot()).toBe(A.doc);
    await b.release(); other.save(text("Z", 1)); await settle();
    expect(b.slot()).toBe(text("Z", 1).doc);
    expect((await b.docs()).sort()).toEqual([A.doc, text("Z", 1).doc]);
  });
});

describe("the store refuses, and two tabs have the same map open", () => {
  const M0 = text("M"), M1 = text("M", 1), M2 = text("M", 2), M3 = text("M", 3), Z1 = text("Z", 1);
  /** M1 is stored. Then the store refuses, and M2 is only in the slot. */
  async function refused(b: ReturnType<typeof browser>, how = "QuotaExceededError") {
    const t = b.tab();
    t.show("starter", M0); await settle(); t.edit(M1); await settle();
    b.s.refuse = how; t.edit(M2); await settle();
    expect([b.slot(), await b.docs()]).toEqual([M2.doc, [M1.doc]]);
    return t;
  }
  /** Another tab continues the map in the slot and closes. Its page saves as it goes, so the same text is written once more. */
  async function visit(b: ReturnType<typeof browser>) { const u = b.tab(); await settle(); u.goOn(); expect(u.save({ ...M0, doc: b.slot()! })).toBe(true); await settle(); u.close(); }
  /** What the next start opens and keeps, once the store works again. */
  async function next(b: ReturnType<typeof browser>) { b.s.refuse = null; const v = b.tab(); await settle(); const opens = v.goOn(); await settle(); return { opens, docs: (await b.docs()).sort() }; }

  for (const how of ["QuotaExceededError", "SecurityError"]) it("the second tab continues the map and closes: the first tab still has the slot, for an edit and for an Undo (" + how + ")", async () => {
    for (const then of [M3, M1]) {
      const b = browser(), t = await refused(b, how);
      await visit(b);
      expect(t.edit(then)).toBe(true); await settle();
      expect(b.slot()).toBe(then.doc);
      expect(t.keeper.inSlot(then.doc)).toBe(true);
      t.close();
      expect(await next(b)).toEqual({ opens: then.doc, docs: [then.doc] });
    }
  });
  it("the same while the store does not answer", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", M0); await settle(); t.edit(M1); await settle();
    b.s.hold = true; t.edit(M2); await settle();
    await visit(b);
    expect(t.edit(M3)).toBe(true); t.close(); await b.release();
    const got = await next(b);
    expect(got.opens).toBe(M3.doc);
    expect(got.docs).toContain(M3.doc);
  });
  it("the first tab went on to another map: it may still not take the slot, and going back to the first map gives the slot back", async () => {
    const b = browser(), t = await refused(b), id = t.keeper.openId()!;
    t.show("starter", text("Z")); await visit(b);
    expect(t.edit(Z1)).toBe(false);
    const from = (await t.keeper.read(id))!; t.keeper.replaced(); t.keeper.opened(from, M2);
    expect(t.edit(M3)).toBe(true);
    expect(b.slot()).toBe(M3.doc);
  });
  it("the second tab saved an edit and took it back, and the store has not heard of that: the first tab may go on, and the text put back is kept too", async () => {
    for (const works of [true, false]) {
      const b = browser(), t = b.tab();
      t.show("starter", M0); await settle(); t.edit(M1); await settle();
      const u = b.tab(); await settle(); u.goOn(); u.edit(M2); await settle();
      b.s.hold = true; u.edit(M1); await settle(); u.close(); await b.release();
      expect([b.slot(), await b.docs()]).toEqual([M1.doc, [M2.doc]]);
      if (!works) b.s.refuse = "QuotaExceededError";
      expect(t.edit(M3)).toBe(true); await settle(); // it had M1 on screen itself, and went on from it
      expect(b.slot()).toBe(M3.doc);
      if (works) expect(await b.docs()).toEqual(expect.arrayContaining([M1.doc, M3.doc]));
      t.close();
      expect(await next(b)).toMatchObject({ opens: M3.doc, docs: expect.arrayContaining([M3.doc]) });
    }
  });
  /** The first tab takes M2 back with Undo. The store needs no write for that, because it has M1 already, so it confirms it. */
  async function undone(b: ReturnType<typeof browser>, t: { save: (m: typeof M1) => boolean; edit: (m: typeof M1) => boolean }) { b.s.refuse = null; b.s.fullFor = [M2.doc]; expect(t.edit(M1)).toBe(true); await settle(); expect(JSON.parse(b.platform.autosaveMark.read()!)).toMatchObject({ kept: true }); b.s.fullFor = []; }
  it("the second tab found a text in the slot that the first tab then took back: it does not save that text over the map", async () => {
    for (const then of ["closes", "starts another map"]) {
      const b = browser(), t = await refused(b), u = b.tab(); await settle();
      await undone(b, t);
      if (then === "starts another map") { t.show("starter", text("Y")); await settle(); expect(t.edit(text("Y", 1))).toBe(true); await settle(); }
      t.close();
      u.show("starter", text("Z")); await settle(); expect(u.edit(Z1)).toBe(true); await settle();
      const docs = await b.docs();
      expect([then, docs.includes(M1.doc), docs.includes(Z1.doc)]).toEqual([then, true, true]);
      if (then === "closes") expect(docs.length).toBe(2); // the note says that the first tab went on, so M2 is not kept
    }
  });
  it("the second tab has that text on screen: it becomes a map of its own, edited or not", async () => {
    for (const edited of [true, false]) {
      const b = browser(), t = await refused(b), u = b.tab(); await settle(); u.goOn();
      await undone(b, t); t.close();
      if (edited) u.edit(M3); else u.save(M2);
      await settle(); u.close();
      expect(await next(b)).toMatchObject({ docs: [M1.doc, edited ? M3.doc : M2.doc] });
    }
  });
  it("a text found in the slot is kept when a 0.7.1 tab writes over it, and the record it belongs to stays as it is", async () => {
    const b = browser(), t = await refused(b); t.close();
    const u = b.tab(); await settle();
    b.platform.autosave.write(text("Old").doc); b.s.refuse = null;
    u.show("starter", text("Z")); await settle(); u.edit(Z1); await settle(); u.edit(Z1); await settle();
    expect(await b.docs()).toEqual(expect.arrayContaining([M2.doc, text("Old").doc, Z1.doc]));
  });
});

describe("the open map was changed in another tab", () => {
  async function shared() {
    const b = browser(), one = b.tab();
    one.show("starter", text("A")); one.edit(text("A", 1)); await settle();
    const two = b.tab(); await settle(); two.goOn(); two.edit(text("A", 2)); await settle();
    return { b, one, two };
  }
  /** What io.ts does before another map replaces the open one. The map was edited here, so its text on screen goes to the autosave once more. */
  const leave = (t: ReturnType<ReturnType<typeof browser>["tab"]>, m: ReturnType<typeof text>) => { t.save(m); };
  it("a look at the list changes nothing: the map stays the open one, so it cannot be removed here, and the autosave keeps the text on screen", async () => {
    for (const newMapFirst of [true, false]) { // New map and Escape write the text on screen into the autosave again
      const { b, one, two } = await shared(); two.close();
      if (newMapFirst) one.save(text("A", 1));
      const slot = b.slot(), list = await one.keeper.list(), id = list[0].id;
      expect([list.length, one.keeper.openId(), await one.keeper.remove(id)]).toEqual([1, id, false]);
      await one.keeper.list(); await settle(); one.close();
      expect([newMapFirst, b.slot()]).toEqual([newMapFirst, slot]);
      const next = b.tab(); await settle();
      expect(next.goOn()).toBe(text("A", newMapFirst ? 1 : 2).doc);
      expect((await b.docs()).sort()).toEqual((newMapFirst ? [1, 2] : [2]).map((n) => text("A", n).doc));
    }
  });
  it("a pasted map that nobody edited here: a share link still puts it into the autosave, after a look at the list as well", async () => {
    for (const looked of [true, false]) {
      const b = browser(), one = b.tab();
      one.show("pasted", text("A")); await settle();
      const two = b.tab(); await settle(); two.keeper.replaced(); two.keeper.opened((await two.keeper.read((await two.keeper.list())[0].id))!, text("A")); two.edit(text("A", 2)); await settle(); two.close();
      if (looked) await one.keeper.list();
      expect([looked, one.keeper.worthKeeping(), one.save(text("A")), b.slot()]).toEqual([looked, true, true, text("A").doc]); // io.ts forces this save for a link
      one.show("link", text("L")); await settle(); one.close();
      const next = b.tab(); await settle();
      expect(next.goOn()).toBe(text("A").doc);
      expect(await b.docs()).toEqual(expect.arrayContaining([text("A").doc, text("A", 2).doc]));
    }
  });
  for (const looked of [true, false]) for (const how of ["starter", "blank", "sample", "file"] as const) it("the text on screen becomes a map of its own when another map replaces it (" + how + (looked ? ", after a look at the list)" : ")"), async () => {
    const { b, one, two } = await shared(); two.close();
    if (looked) await one.keeper.list();
    leave(one, text("A", 1)); one.show(how, text("B")); await settle(); one.edit(text("B", 1)); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("A", 2).doc, text("B", 1).doc]);
  });
  it("the same when the store refuses or does not answer: the autosave keeps the text on screen, and the next map does not get it", async () => {
    for (const how of ["QuotaExceededError", "hangs"]) {
      const { b, one, two } = await shared(); two.close();
      await one.keeper.list();
      if (how === "hangs") b.s.hold = true; else b.s.refuse = how;
      leave(one, text("A", 1)); one.show("starter", text("B")); await settle();
      expect([how, one.edit(text("B", 1)), b.slot()]).toEqual([how, false, text("A", 1).doc]);
      one.close(); b.s.refuse = null; await b.release();
      const next = b.tab(); await settle();
      expect(next.goOn()).toBe(text("A", 1).doc);
      expect(await b.docs()).toEqual(expect.arrayContaining([text("A", 1).doc, text("A", 2).doc]));
    }
  });
  it("the slot had no room for the other tab's text, so it still holds the one on screen: that one is kept before the slot goes to the next map", async () => {
    for (const looked of [true, false]) {
      const b = browser(), one = b.tab();
      one.show("starter", text("A")); one.edit(text("A", 1)); await settle();
      const two = b.tab(); await settle(); two.goOn(); b.s.slotFull = true; expect(two.edit(text("A", 2))).toBe(false); await settle(); two.close(); b.s.slotFull = false;
      if (looked) await one.keeper.list();
      leave(one, text("A", 1)); one.show("starter", text("B")); await settle(); expect(one.edit(text("B", 1))).toBe(true); await settle();
      expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("A", 2).doc, text("B", 1).doc]);
    }
  });
  it("the other tab takes its edit back after the look: the text on screen is still kept", async () => {
    const { b, one, two } = await shared();
    await one.keeper.list();
    two.edit(text("A", 1)); await settle(); two.edit(text("A", 5)); await settle(); two.close();
    leave(one, text("A", 1)); one.show("starter", text("B")); await settle(); one.edit(text("B", 1)); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("A", 5).doc, text("B", 1).doc]);
  });
  it("the page closes right after a share link was opened: the new map, which nobody edited, does not push the pasted one out of the autosave", async () => {
    const b = browser(), one = b.tab();
    one.show("pasted", text("A")); await settle();
    const two = b.tab(); await settle(); two.keeper.replaced(); two.keeper.opened((await two.keeper.read((await two.keeper.list())[0].id))!, text("A")); two.edit(text("A", 2)); await settle(); two.close();
    one.save(text("A")); one.show("link", text("L"));
    if (one.keeper.onItsWay()) one.save(text("L")); // io.ts, leaving
    one.close(); expect(b.slot()).toBe(text("A").doc);
    const next = b.tab(); await settle();
    expect([next.goOn(), (await b.docs()).includes(text("A", 2).doc)]).toEqual([text("A").doc, true]);
  });
  it("with no other map in the autosave, a new map that nobody edited goes there when the page closes at once", async () => {
    const b = browser(), one = b.tab();
    one.show("pasted", text("A"));
    expect(one.keeper.onItsWay()).toBe(true); one.save(text("A")); one.close();
    const next = b.tab(); await settle(); expect(next.goOn()).toBe(text("A").doc);
  });
  it("an edit made here just before the list opens is still kept, as a map of its own", async () => {
    const { b, one } = await shared();
    one.keeper.touched(); // the autosave has not run yet
    await one.keeper.list();
    expect(one.keeper.worthKeeping()).toBe(true);
    one.save(text("A", 7)); await settle();
    expect((await b.docs()).sort()).toEqual([text("A", 2).doc, text("A", 7).doc]);
    expect((await b.k.list()).every((m) => !m.untouched)).toBe(true);
  });
  it("the map was opened here and not edited, so nothing is saved before another one replaces it: the store then gets the text on screen", async () => {
    for (const looked of [true, false]) {
      const { b, one, two } = await shared(); one.close();
      const third = b.tab(); await settle(); third.goOn(); two.edit(text("A", 5)); await settle(); two.close();
      if (looked) await third.keeper.list();
      third.show("sample", text("B")); await settle();
      expect((await b.docs()).sort()).toEqual([text("A", 2).doc, text("A", 5).doc]);
    }
  });
});

describe("the browser stops a closing page in the middle of its save", () => {
  type Browser = ReturnType<typeof browser>; type Tab = ReturnType<Browser["tab"]>; type M = ReturnType<typeof text>;
  /** A map of some size with two numbers far apart. Another number keeps the length, and none of the places spread evenly over the text shows either of them. */
  const big = (a: number, b: number): M => ({ name: "Big", settingId: "dungeon", doc: JSON.stringify({ name: "Big", settingId: "dungeon", levels: ["x".repeat(3000) + a + "x".repeat(3000) + b + "x".repeat(4000)] }) });
  /** The same, short enough to read in a report. */
  const say = (doc: string) => doc.replace(/x{100,}/g, "..."), NEXT = text("Big", 77);
  /** What was saved last, and the last thing the DM did: the text on screen when the page closes. */
  const ACTS: Record<string, { was: M[]; last: M }> = {
    "an edit": { was: [text("Big"), text("Big", 1)], last: text("Big", 23456) },
    "an edit that keeps the length": { was: [big(1, 1), big(2, 1)], last: big(2, 2) },
    "an Undo": { was: [big(1, 1), big(2, 1), big(2, 2)], last: big(2, 1) },
    "the first edit of a new map": { was: [text("Big")], last: text("Big", 1) },
  };
  /** A page with all of that saved, but not the last act. */
  async function opened(b: Browser, act: string): Promise<Tab> { const t = b.tab(), [first, ...rest] = ACTS[act].was; t.show("starter", first); await settle(); for (const m of rest) { t.edit(m); await settle(); } return t; }
  /** The page is gone. Three visits later: what Continue opens, what is kept, and what is kept after one more edit. */
  async function visits(b: Browser) {
    b.s.left = b.s.later = null; b.s.hold = false; b.s.held.length = 0; b.s.refuseWrites = [];
    for (let i = 0; i < 2; i++) { const u = b.tab(); await settle(); u.close(); }
    const t = b.tab(); await settle();
    const opens = b.slot() ? say(t.goOn()) : null, docs = (await b.docs()).map(say).sort();
    if (opens === null) t.show("starter", NEXT); else t.edit(NEXT);
    await settle(); const after = (await b.docs()).map(say).sort(); t.close();
    return { opens, docs, after };
  }
  const oneMap = (m: M) => ({ opens: say(m.doc), docs: [say(m.doc)], after: [NEXT.doc] });

  for (const act of Object.keys(ACTS)) for (const stored of [true, false]) it("after any of its writes, the next visit finds one map with the old text or the new one (" + act + (stored ? "" : ", and the store does not answer") + ")", async () => {
    const { was, last } = ACTS[act], old = was[was.length - 1], fresh = was.length === 1;
    let k = 0;
    for (; ; k++) {
      const b = browser(), t = await opened(b, act);
      b.s.writes = []; b.s.left = k; b.s.hold = !stored; t.edit(last); await settle(); t.close();
      const seen = [...b.s.writes], wrote = seen.includes("slot");
      expect([k, await visits(b)]).toEqual([k, fresh && !wrote ? { opens: null, docs: [say(old.doc)], after: [NEXT.doc, say(old.doc)].sort() } : oneMap(wrote ? last : old)]);
      if (seen.length < k) { expect(seen).toEqual(["note", "slot", "note", "store", ...(stored ? ["note"] : [])]); break; }
    }
  });
  it("a new map that nobody edited stays unedited, with the time it arrived", async () => {
    for (let k = 1; k < 5; k++) {
      const b = browser(), t = b.tab();
      t.show("starter", text("Big")); b.s.now = 500; b.s.writes = []; b.s.left = k; if (t.keeper.onItsWay()) t.save(text("Big")); t.close(); // the page closes at once (io.ts, leaving), before the store has it
      b.s.now = 9000; b.s.left = null; const u = b.tab(); await settle(); u.close();
      expect([k, (await b.k.list()).map((m) => [m.name, m.untouched, m.changedAt])]).toEqual([k, k === 1 ? [] : [["Big", true, 500]]]);
    }
  });
  it("an Undo to the text that the slot still has writes only the note, so there is nothing to stop in between", async () => {
    for (const k of [0, 1]) {
      const b = browser(), t = await opened(b, "an edit"); b.s.slotFull = true;
      expect(t.edit(text("Big", 23456))).toBe(false); await settle(); // too long for the slot, and the store has it
      b.s.writes = []; b.s.left = k; b.s.hold = true; expect(t.edit(text("Big", 1))).toBe(true); t.close(); b.s.slotFull = false;
      expect(b.s.writes).toEqual(k ? ["note"] : []);
      expect([k, await visits(b)]).toEqual([k, oneMap(text("Big", k ? 1 : 23456))]);
    }
  });
  it("the next visit is stopped as well, before the store has answered it: still one map", async () => {
    for (let first = 1; first < 4; first++) for (let second = 0; second < 5; second++) {
      const b = browser(), t = await opened(b, "an edit that keeps the length"); b.s.hold = true;
      b.s.left = first; t.edit(big(2, 2)); t.close(); b.s.left = null;
      const u = b.tab(); await settle(); const had = u.goOn(); expect([first, had]).toEqual([first, first === 1 ? big(2, 1).doc : big(2, 2).doc]);
      b.s.writes = []; b.s.left = second; u.edit(big(3, 2)); u.close(); const wrote = b.s.writes.includes("slot");
      expect([first, second, await visits(b)]).toEqual([first, second, oneMap(wrote ? big(3, 2) : first === 1 ? big(2, 1) : big(2, 2))]);
    }
  });

  /** Runs a task of a page as a browser that stops scripts does, and stops it right before or after its nth write. The script ends there: no catch and no
      finally of it runs, and what it had in memory stays as it was. */
  function stop(b: Browser, nth: number, when: "before" | "after", task: () => void) {
    let n = 0, there = false;
    b.s.onWrite = (what, at) => { if (at === "before") n++; if (n === nth && at === when) { there = true; for (;;) { /* until the time is up */ } } };
    (globalThis as { __task?: () => void }).__task = task;
    try { vm.runInThisContext("__task()", { timeout: 100 }); } catch (e) { if ((e as { code?: string }).code !== "ERR_SCRIPT_EXECUTION_TIMEOUT") throw e; }
    b.s.onWrite = null; expect([nth, when, there]).toEqual([nth, when, true]);
  }
  for (const then of ["the page is asked to save once more", "nothing more is asked, but the save to the store goes on"]) it("in the middle of one event of the closing, and " + then, async () => {
    const again = then === "the page is asked to save once more";
    for (const answers of again ? [true, false] : [true]) for (let nth = 1; nth < 4; nth++) for (const when of ["before", "after"] as const) {
      const b = browser(), t = await opened(b, "an edit that keeps the length");
      b.s.hold = again; if (!answers) { t.edit(big(3, 1)); await settle(); } // the store has not said yet that it has the text in the slot
      const last = big(answers ? 2 : 3, 2);
      stop(b, nth, when, () => t.edit(last));
      if (again) expect([answers, nth, when, t.save(last), b.slot()]).toEqual([answers, nth, when, true, last.doc]);
      await settle(); t.close();
      expect([answers, nth, when, await visits(b)]).toEqual([answers, nth, when, oneMap(last)]);
    }
  });

  it("the store has the save before it, and the page is stopped before it hears so: the slot's text is the newer one, and there is one map", async () => {
    for (const last of [big(3, 2), big(2, 1)]) for (let k = 1; k < 4; k++) {
      const b = browser(), t = await opened(b, "an edit that keeps the length");
      b.s.silent = true; t.edit(big(2, 2)); await settle(); expect(await b.docs()).toEqual([big(2, 2).doc]);
      b.s.writes = []; b.s.left = k; t.edit(last); t.close(); b.s.silent = false; const wrote = b.s.writes.includes("slot");
      expect([say(last.doc), k, await visits(b)]).toEqual([say(last.doc), k, oneMap(wrote ? last : big(2, 2))]);
    }
  });
  it("the same, and the pages after it are closed as well before the store has answered them", async () => {
    const b = browser(), t = await opened(b, "an edit that keeps the length");
    b.s.silent = true; t.edit(big(2, 2)); await settle(); t.close();
    for (let n = 3; n < 6; n++) { const u = b.tab(); await settle(); u.goOn(); u.edit(big(n, 2)); await settle(); u.close(); expect(await b.docs()).toEqual([big(2, 2).doc]); }
    b.s.silent = false; expect(await visits(b)).toEqual(oneMap(big(5, 2)));
  });
  it("the store has more than the save that was on its way, from another tab: both are kept", async () => {
    const theirs = big(4, 4);
    for (const [how, ...edits] of [["another save instead of it", theirs], ["another save after it", theirs], ["that text again, but later", theirs, big(2, 2)]] as [string, ...M[]][]) {
      const b = browser(), t = await opened(b, "an edit that keeps the length"), instead = how.endsWith("instead of it");
      b.s.hold = instead; b.s.silent = !instead; t.edit(big(2, 2)); await settle(); b.s.silent = b.s.hold = false;
      const u = b.tab(); await settle(); u.goOn(); for (const m of edits) { u.edit(m); await settle(); }
      const has = edits[edits.length - 1]; if (!instead) expect([how, await b.docs()]).toEqual([how, [has.doc]]);
      b.s.hold = true; t.edit(big(3, 2)); await settle(); t.close(); u.close(); expect(b.slot()).toBe(big(3, 2).doc);
      const mine = say(big(3, 2).doc), other = say(has.doc);
      expect([how, await visits(b)]).toEqual([how, { opens: mine, docs: [mine, other].sort(), after: [other, NEXT.doc].sort() }]);
    }
  });

  it("a text that another tab left, written after a save that was on its way, is kept once, also when a third tab writes its note again", async () => {
    for (let order = 0; order < 16; order++) for (let when = 0; when < 6; when++) { // the store answers in another order each time, and the third tab comes at another moment
      const b = browser(), one = await opened(b, "an edit that keeps the length"), mark = b.platform.autosaveMark;
      b.s.hold = true; one.edit(big(2, 2)); await settle(); // on its way
      const two = b.tab(); await settle(); two.goOn(); two.edit(big(3, 2)); two.close();
      const note = JSON.parse(mark.read()!); expect([note.kept, note.sent]).toEqual([false, checksum(big(2, 2).doc)]);
      one.edit(big(4, 4)); await settle(); expect(b.slot()).toBe(big(3, 2).doc); // the slot is not free: the first tab makes sure of the other tab's text
      for (let i = 0; i < 20 && b.s.held.length; i++) {
        if (i === when && b.slot() === big(3, 2).doc && !JSON.parse(mark.read()!).kept) mark.write(JSON.stringify({ ...note, write: "w_again" })); // the third tab looks at that map, and closes
        one.keeper.slotFree(); if (order & (1 << (i % 4))) b.s.held.push(b.s.held.shift()!); await b.releaseOne();
      }
      await b.release(); one.save(big(4, 4)); await settle(); one.close();
      expect([order, when, (await b.docs()).map(say).sort()]).toEqual([order, when, [big(3, 2), big(4, 4)].map((m) => say(m.doc))]);
    }
  });
  it("a save that the store refused is not on its way any more, so no later note names it", async () => {
    const b = browser(), t = await opened(b, "an edit"), sent = () => JSON.parse(b.platform.autosaveMark.read()!).sent;
    b.s.hold = true; t.edit(text("Big", 2)); await settle(); t.edit(text("Big", 3)); expect(sent()).toBe(checksum(text("Big", 2).doc));
    b.s.refuse = "QuotaExceededError"; await b.release(); t.edit(text("Big", 4)); expect(sent()).toBe(undefined);
  });
  it("a second tab that looks between two writes knows whose text it is, and neither tab makes a copy", async () => {
    for (const stopped of [true, false]) for (const two of ["its own map", "the same map"]) for (let nth = 1; nth < 4; nth++) for (const when of ["before", "after"] as const) {
      const b = browser(), one = await opened(b, "an edit that keeps the length"), other = b.tab(); await settle();
      if (two === "the same map") other.goOn(); else { other.show("starter", text("Z")); await settle(); expect(other.keeper.slotFree()).toBe(true); }
      b.s.later = [];
      let n = 0;
      b.s.onWrite = (_, at) => { if (at === "before") n++; if (n === nth && at === when) { b.s.onWrite = null; other.keeper.slotFree(); if (stopped) b.s.left = 0; } };
      one.edit(big(2, 2)); if (stopped) one.close();
      b.s.onWrite = null; b.s.left = null; await settle();
      expect([stopped, two, nth, when, b.s.later.length]).toEqual([stopped, two, nth, when, 0]); // no waiting for a note
      const has = b.slot()!; b.s.later = null;
      if (two === "its own map") {
        other.edit(text("Z", 1)); await settle(); expect(other.save(text("Z", 1))).toBe(true); await settle();
        expect([stopped, nth, when, (await b.docs()).sort()]).toEqual([stopped, nth, when, [has, text("Z", 1).doc].sort()]);
      }
      one.close(); other.close();
      if (two === "the same map") expect([stopped, nth, when, await visits(b)]).toEqual([stopped, nth, when, oneMap(has === big(2, 2).doc ? big(2, 2) : big(2, 1))]);
    }
  });
  it("a second tab hears that its own map is stored, between the first two writes: what comes next is still in the note", async () => {
    const b = browser(), one = await opened(b, "an edit that keeps the length"), other = b.tab(), Y = text("Y", 1); await settle();
    other.show("starter", text("Y")); await settle(); b.s.hold = true; expect(other.edit(Y)).toBe(true); await settle(); expect(b.s.held.length).toBe(1);
    one.edit(big(2, 2)); while (!one.keeper.slotFree()) { b.s.held.pop()!(); await settle(); } // the first tab makes sure of Y by itself; the second one still waits for its answer
    b.s.writes = []; b.s.left = 1; one.edit(big(3, 2)); expect([b.s.writes, b.slot()]).toEqual([["note"], Y.doc]); b.s.left = null;
    await b.releaseOne(); expect([JSON.parse(b.platform.autosaveMark.read()!).kept, b.slot()]).toEqual([true, Y.doc]);
    b.platform.autosave.write(big(3, 2).doc); one.close(); other.close(); // the text is written, and the first tab is stopped there
    const has = say(big(3, 2).doc);
    expect(await visits(b)).toEqual({ opens: has, docs: [has, Y.doc].sort(), after: [NEXT.doc, Y.doc].sort() });
  });
  it("a tab from 0.7.1 then writes a text of the same length, or nearly the same text: it is a map of its own, and takes the place of none", async () => {
    const like = (doc: string): M => ({ name: "Big", settingId: "dungeon", doc }), T2 = big(2, 2).doc;
    // The last two have the very edit of the page that was stopped, and differ from its text in the name or in the length.
    for (let k = 0; k < 4; k++) for (const theirs of [big(3, 1), big(2, 3), like(T2.replace("Big", "Bog")), like(T2.replace('x"]', 'xx"]'))]) {
      const b = browser(), t = await opened(b, "an edit that keeps the length"); b.s.hold = true;
      b.s.left = k; t.edit(big(2, 2)); t.close(); b.s.left = null;
      b.platform.autosave.write(theirs.doc);
      const mine = say(big(2, 1).doc), old = say(theirs.doc);
      expect([k, await visits(b)]).toEqual([k, { opens: old, docs: [mine, old].sort(), after: [mine, NEXT.doc].sort() }]);
    }
  });

  it("a write that is refused: the note and what the tab knows are as before, and the next edit goes on in the same map", async () => {
    for (const refused of [[1], [2], [3], [1, 2], [1, 3], [2, 3]]) for (const then of ["goes on", "closes", "closes before the store has it"]) {
      const b = browser(), t = await opened(b, "an edit that keeps the length"), note = b.platform.autosaveMark.read();
      b.s.writes = []; b.s.refuseWrites = refused; b.s.hold = true;
      const took = t.edit(big(2, 2)); b.s.refuseWrites = [];
      expect([refused, took, b.slot()]).toEqual([refused, !refused.includes(2), refused.includes(2) ? big(2, 1).doc : big(2, 2).doc]);
      if (!took && !refused.includes(3)) expect([refused, b.platform.autosaveMark.read()]).toEqual([refused, note]); // the third write puts the note back
      if (then !== "closes before the store has it") await b.release();
      if (then === "goes on") { expect([refused, t.edit(big(3, 2))]).toEqual([refused, true]); await settle(); }
      t.close();
      if (then === "closes before the store has it" && refused.join() === "1,3") continue; // no note at all is as in "a slot too full for the newest text": both are kept
      expect([refused, then, await visits(b)]).toEqual([refused, then, oneMap(then === "goes on" ? big(3, 2) : then === "closes" || took ? big(2, 2) : big(2, 1))]);
    }
  });
  it("a browser with room for the first text and not for its note as well: the text goes first", async () => {
    const b = browser(), t = b.tab(); b.s.room = big(1, 1).doc.length + MARK_LENGTH - 1;
    t.show("starter", big(1, 1)); await settle();
    expect([t.edit(big(2, 1)), b.slot()]).toEqual([true, big(2, 1).doc]); await settle(); t.close();
    expect(b.platform.autosaveMark.read() || "").toBe("");
    b.s.room = Infinity; expect(await visits(b)).toEqual(oneMap(big(2, 1)));
  });
  it("every note takes the same room, and the longest there can be fits in it", async () => {
    const b = browser(), lengths = new Set<number>(), notes: string[] = [];
    b.s.onWrite = (what, when) => { if (what === "note" && when === "after") { const n = b.platform.autosaveMark.read()!; lengths.add(n.length); notes.push(n); } };
    const t = await opened(b, "an Undo"); b.s.hold = true; for (const m of [big(2, 1), big(3, 1), big(3, 2)]) { t.edit(m); await settle(); }
    expect([...lengths]).toEqual([MARK_LENGTH]);
    // The same members with the longest value each can have. Every id is made in earlier-maps.ts or kept-rule.ts; the longest is a word and a checksum. The largest store there is has far fewer than 36 ** 6 characters.
    const sum = "zzzzzz-" + (2 ** 53 - 1).toString(36), id = "kept_" + sum, most = Number.MAX_SAFE_INTEGER, at = 9_999_999_999_999, write = "w_" + "z".repeat(10);
    const next = { id, rev: most, check: sum, from: 36 ** 6, untouched: false, at, write, sent: sum }, longest = { id, rev: most, check: sum, kept: false, untouched: false, at, write, sent: sum, next };
    const told = notes.map((n) => JSON.parse(n)).find((n) => n.sent && n.next && n.next.sent);
    expect([Object.keys(told), Object.keys(told.next)]).toEqual([Object.keys(longest), Object.keys(next)]);
    expect(JSON.stringify(longest).length).toBe(383);
    expect(MARK_LENGTH).toBeGreaterThanOrEqual(383);
  });
});

describe("a tab from 0.7.1 beside a new one", () => {
  it("every text it leaves in the autosave is kept: two older tabs can have the same map open, so none may replace another", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("New")); await settle();
    const old = (tab: string, n: number) => JSON.stringify({ id: "same map", name: "Old", settingId: "dungeon", levels: [tab, n] });
    const left: string[] = [];
    for (let i = 1; i < 4; i++) for (const who of ["one", "two"]) { left.push(old(who, i)); b.platform.autosave.write(old(who, i)); t.edit(text("New", left.length)); await settle(); t.edit(text("New", left.length)); await settle(); }
    const docs = await b.docs();
    for (const doc of left) expect(docs).toContain(doc);
    expect(docs.length).toBe(left.length + 1);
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
  it("removed and kept again under the same id with another text: the slot's map is saved beside it, once", async () => {
    const b = browser(), t = b.tab();
    t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    const [was] = await b.k.list();
    await b.k.remove(was.id); await b.k.put({ id: was.id, ...text("A", 50), changedAt: 5, untouched: false }, null);
    b.s.markFull = true; // the note stays as it was
    for (let i = 0; i < 3; i++) { b.tab(); await settle(); }
    expect((await b.docs()).sort()).toEqual([text("A", 1).doc, text("A", 50).doc]);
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
  it("the map that Continue names is gone when another tab removed it and went on with its own; not when it is only edited there, or when the store does not answer", async () => {
    const b = browser(), one = b.tab();
    one.show("starter", text("A")); one.edit(text("A", 1)); await settle(); one.close();
    const start = b.tab(), other = b.tab(), late = b.tab(); await settle();
    for (const t of [start, late]) t.keeper.continueNamed();
    expect(await start.keeper.namedGone()).toBe(false);
    b.s.later = [];
    other.goOn(); other.edit(text("A", 2)); await settle();
    expect(await start.keeper.namedGone()).toBe(false);
    other.show("starter", text("B")); await settle(); other.edit(text("B", 1)); await settle();
    expect(b.slot()).toBe(text("B", 1).doc);
    expect(await start.keeper.namedGone()).toBe(false); // the map is still kept
    await other.keeper.remove((await b.k.list()).find((m) => m.name === "A")!.id);
    expect(await start.keeper.namedGone()).toBe(true);
    b.s.hold = true; b.s.later = [];
    const answer = late.keeper.namedGone(); await settle();
    b.s.later.filter((x) => x.ms === PATIENCE_MS).forEach((x) => x.fn());
    expect(await answer).toBe(false);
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

describe("a file that a kept map already has", () => {
  const sorted = async (b: ReturnType<typeof browser>) => (await b.docs()).sort(), docs = (...n: number[]) => n.map((x) => text("A", x).doc);
  /** A map edited, stored and saved to a file with this text, and the page closed. */
  async function filed(n = 1) { const b = browser(), t = b.tab(); t.show("starter", text("A")); t.edit(text("A", n)); await settle(); t.keeper.savedToFile(text("A", n).doc); t.close(); return b; }
  it("the weekly habit, open the file, edit, save it, close: one record, week after week", async () => {
    const b = await filed(), id = (await b.k.list())[0].id;
    for (let n = 2; n <= 6; n++) {
      const t = b.tab(); await settle();
      t.show("file", text("A", n - 1)); await settle();
      t.edit(text("A", n)); await settle(); t.keeper.savedToFile(text("A", n).doc); t.close();
      expect([await sorted(b), (await b.k.list())[0].id, b.slot()]).toEqual([docs(n), id, text("A", n).doc]);
    }
    const next = b.tab(); await settle();
    expect([next.goOn(), next.keeper.openId()]).toEqual([text("A", 6).doc, id]);
  });
  it("the same in one page, also when the map is still on screen, and with several edits before the store answers", async () => {
    const b = browser(), t = b.tab(); t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    t.show("file", text("A", 1)); await settle(); t.edit(text("A", 2)); await settle();
    expect(await sorted(b)).toEqual(docs(2));
    t.show("file", text("A", 2)); await settle(); b.s.hold = true; t.edit(text("A", 3)); await settle(); t.edit(text("A", 4)); await b.release();
    expect([await sorted(b), b.slot()]).toEqual([docs(4), text("A", 4).doc]);
  });
  it("it is the open one in the list at once, so it cannot be removed there", async () => {
    const b = await filed(), t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
    const [m] = await t.keeper.list();
    expect([t.keeper.openId(), await t.keeper.remove(m.id), await sorted(b)]).toEqual([m.id, false, docs(1)]);
  });
  it("the page closes right after the first edit, before the store has it: the next start puts it in the same record", async () => {
    const b = await filed(), t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
    b.s.hold = true; t.edit(text("A", 2)); t.close(); b.s.hold = false; b.s.held.length = 0;
    const next = b.tab(); await settle();
    expect([await sorted(b), next.goOn()]).toEqual([docs(2), text("A", 2).doc]);
  });
  it("the edit comes before the store's answer: the same record, and the slot and the list know it", async () => {
    const b = await filed(), t = b.tab(); await settle();
    b.s.hold = true; t.show("file", text("A", 1)); t.keeper.touched(); await b.release(); // the autosave has not run yet
    t.save(text("A", 2)); await settle();
    expect([await sorted(b), (await b.k.list())[0].untouched]).toEqual([docs(2), false]);
  });
  it("opening it writes nothing, and neither does another map that replaces it unedited", async () => {
    const b = await filed(), t = b.tab(); await settle(); const puts = b.s.puts, slot = b.slot();
    t.show("file", text("A", 1)); await settle(); t.keeper.keep(text("A", 1)); t.show("file", text("A", 9)); await settle(); t.show("blank", text("C")); await settle();
    expect([b.s.puts, b.slot(), await sorted(b)]).toEqual([puts, slot, docs(1)]);
  });
  it("a file with another text is a map of its own: an older version of the map, or a newer one from another computer", async () => {
    for (const n of [0, 9]) {
      const b = await filed(), t = b.tab(); await settle();
      t.show("file", text("A", n)); t.edit(text("A", 20 + n)); await settle();
      expect(await sorted(b)).toEqual(docs(1, 20 + n));
    }
  });
  it("this version writes the file's map differently: it is found by the file's own text, and an edit taken back writes nothing", async () => {
    const b = await filed(), t = b.tab(); await settle();
    t.show("file", { ...text("A", 1), doc: "other" }, text("A", 1).doc); await settle(); t.edit(text("A", 2)); await settle();
    expect(await sorted(b)).toEqual(docs(2));
  });
  it("a map that nobody edited, saved to a file: the first edit makes it one the DM worked on", async () => {
    const b = browser(), t = b.tab(); t.show("starter", text("A", 1)); await settle();
    t.show("file", text("A", 1)); await settle(); t.edit(text("A", 2)); await settle();
    expect((await b.k.list()).map((m) => [m.untouched, m.rev])).toEqual([[false, 2]]);
  });
  it("another tab has the same map open and goes on: both versions are kept, whoever saves first", async () => {
    for (const first of ["the file", "the other tab"]) {
      const b = browser(), other = b.tab(); other.show("starter", text("A")); other.edit(text("A", 1)); await settle();
      const t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
      const mine = () => t.edit(text("A", 2)), theirs = () => other.edit(text("A", 3));
      if (first === "the file") { mine(); await settle(); theirs(); } else { theirs(); await settle(); mine(); }
      await settle(); other.close(); t.close();
      expect([first, await sorted(b)]).toEqual([first, docs(2, 3)]);
    }
  });
  it("another tab saves the map between the look and the save: both versions are kept", async () => {
    for (const slow of [false, true]) { // the store says which map it is before the edit, or only after it
      const b = await filed(), t = b.tab(); await settle(); const puts = b.s.puts;
      if (slow) b.s.hold = true;
      t.show("file", text("A", 1)); await settle(); b.s.hold = true; t.edit(text("A", 2)); await settle();
      while (b.s.puts === puts) await b.releaseOne();
      expect([slow, await sorted(b)]).toEqual([slow, docs(1)]); // its save waits
      const [m] = await b.k.list(); await b.k.put({ ...(await b.k.get(m.id))!, doc: text("A", 5).doc, texts: [checksum(text("A", 5).doc)] }, m.rev);
      await b.release();
      expect([slow, await sorted(b)]).toEqual([slow, docs(2, 5)]);
    }
  });
  it("two tabs open the same file and both edit it: both versions are kept", async () => {
    const b = await filed(), one = b.tab(), two = b.tab(); await settle();
    one.show("file", text("A", 1)); two.show("file", text("A", 1)); await settle();
    one.edit(text("A", 2)); two.edit(text("A", 3)); await settle();
    expect(await sorted(b)).toEqual(docs(2, 3));
  });
  it("another tab removed the map: the edit is kept as a map of its own", async () => {
    const b = await filed(), t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
    await b.k.remove((await b.k.list())[0].id); t.edit(text("A", 2)); await settle();
    expect(await sorted(b)).toEqual(docs(2));
  });
  it("the autosave has a later text of the map that the store has not got: the file does not write over it", async () => {
    const b = browser(), t = b.tab(); t.show("starter", text("A")); t.edit(text("A", 1)); await settle();
    b.s.hold = true; t.edit(text("A", 2)); t.close(); b.s.hold = false; b.s.held.length = 0; // the page closed before the store had it
    b.s.hold = true; const next = b.tab(); await settle();
    next.show("file", text("A", 1)); next.edit(text("A", 3)); expect(b.slot()).toBe(text("A", 2).doc); // the only copy of it
    await b.release(); next.save(text("A", 3)); await settle();
    expect(await sorted(b)).toEqual(docs(2, 3));
  });
  it("a full or blocked store: the edit is in the autosave as before, and the kept map stays as it is", async () => {
    for (const how of ["QuotaExceededError", "SecurityError"]) {
      const b = await filed(), t = b.tab(); await settle();
      t.show("file", text("A", 1)); await settle(); b.s.refuse = how;
      t.edit(text("A", 2)); await settle();
      expect([how, t.keeper.standing(text("A", 2).doc), t.keeper.unstored(), b.slot(), await sorted(b)]).toEqual([how, "refused", true, text("A", 2).doc, docs(1)]);
      t.close(); b.s.refuse = null;
      const next = b.tab(); await settle();
      expect([how, next.goOn(), (await sorted(b)).includes(text("A", 2).doc)]).toEqual([how, text("A", 2).doc, true]);
    }
  });
  /** Every card of the list opens the map it names, and removing one takes only that one. */
  async function cards(b: ReturnType<typeof browser>, t: ReturnType<ReturnType<typeof browser>["tab"]>) {
    const all = await t.keeper.list(), seen: string[] = [];
    for (const m of all) seen.push(m.name + " opens " + (await t.keeper.read(m.id))!.name);
    return { all, seen: seen.sort() };
  }
  it("a full store that still answers, and the file is opened while a later version of its map waits: each card opens and removes its own version", async () => {
    for (const how of ["at once", "after the store answered"]) for (const gone of ["U", "V"]) {
      const b = browser(), t = b.tab(); t.show("starter", text("A")); t.edit(text("A", 1)); await settle(); t.keeper.savedToFile(text("A", 1).doc);
      b.s.noRoom = true;
      t.edit(text("U", 1)); if (how !== "at once") await settle();
      t.show("file", text("A", 1)); if (how !== "at once") await settle();
      t.edit(text("V", 1)); await settle();
      t.keeper.letGo(); t.show("starter", text("Other")); await settle();
      const { all, seen } = await cards(b, t);
      expect([how, seen.filter((x) => !x.startsWith("A "))]).toEqual([how, ["Other opens Other", "U opens U", "V opens V"]]);
      expect(await t.keeper.remove(all.find((m) => m.name === gone)!.id)).toBe(true);
      const left = gone === "U" ? "V" : "U";
      expect([how, gone, (await t.keeper.list()).map((m) => m.name).filter((n) => n === "U" || n === "V")]).toEqual([how, gone, [left]]);
      b.s.noRoom = false; t.keeper.keep(text("Other")); await settle(); t.close();
      expect([how, gone, (await sorted(b)).includes(text(left, 1).doc), (await sorted(b)).includes(text(gone, 1).doc)]).toEqual([how, gone, true, false]);
    }
  });
  it("the store does not answer, and the edited map is continued and left again before it does: both versions are kept", async () => {
    const b = await filed(), t = b.tab(); await settle();
    b.s.hold = true; t.show("file", text("A", 1)); await settle(); expect(t.edit(text("A", 2))).toBe(true); await settle();
    expect(t.goOn()).toBe(text("A", 2).doc); t.show("starter", text("B")); await b.release();
    expect(await sorted(b)).toEqual([...docs(1, 2), text("B").doc]);
  });
  it("the first edit is saved before the store says which map the file is: a map of its own, and the kept one stays as it is", async () => {
    const b = await filed(), t = b.tab(); await settle(); const [was] = await b.k.list();
    b.s.hold = true; t.show("file", text("A", 1)); t.edit(text("A", 2)); await settle(); t.edit(text("A", 3)); await b.release();
    expect([await sorted(b), (await b.k.list()).find((m) => m.id === was.id)!.rev, b.slot()]).toEqual([docs(1, 3), was.rev, text("A", 3).doc]);
  });
  it("the store stops working after the file was opened: the next map may have the autosave, because the file has this one", async () => {
    const b = await filed(), t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
    b.s.refuse = "SecurityError"; t.show("starter", text("B")); await settle();
    expect([t.edit(text("B", 1)), t.keeper.leftBehind()]).toEqual([true, []]);
  });
  it("the autosave has no room for the edit: Continue opens the edited map, and it stays one record", async () => {
    for (const mark of [false, true]) {
      const b = await filed(), t = b.tab(); await settle(); t.show("file", text("A", 1)); await settle();
      b.s.slotFull = true; b.s.markFull = mark;
      expect(t.edit(text("A", 2))).toBe(false); await settle(); t.close();
      const next = b.tab(); await settle();
      expect([mark, next.goOn(), await sorted(b)]).toEqual([mark, text("A", 2).doc, docs(2)]);
    }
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

describe("the same link opened again", () => {
  /** A map as a link brings it: two readings differ in their ids only, unless the link is another one. */
  const linked = (name: string, ids: string, n = 0) => ({ name, settingId: "dungeon", doc: JSON.stringify({ id: "map_" + ids, name, settingId: "dungeon", levels: [{ id: "lvl_" + ids, n, objects: [{ id: "obj_" + ids, props: { linkedLevelId: "lvl_" + ids, linkedObjectId: null } }] }] }) });
  const cards = async (b: ReturnType<typeof browser>) => (await b.k.list()).map((m) => [m.name, m.untouched]);
  const open = async (b: ReturnType<typeof browser>, t: ReturnType<ReturnType<typeof browser>["tab"]>, m: ReturnType<typeof text>) => { b.s.now += 1000; t.show("link", m); await settle(); };

  it("takes over the card instead of adding one, and the card counts as used now", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    t.show("starter", text("Other")); await settle();
    await open(b, t, linked("Shared map", "b"));
    await open(b, b.tab(), linked("Shared map", "c"));
    const all = await b.k.list();
    expect(all.map((m) => m.name)).toEqual(["Shared map", "Other"]);
    expect(all[0]).toMatchObject({ changedAt: b.s.now, untouched: true });
    expect((await b.k.get(all[0]!.id))!.doc).toBe(linked("Shared map", "c").doc);
  });
  it("two different links never share a card, also with one name", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a", 1)); await open(b, t, linked("Shared map", "b", 2));
    expect(await cards(b)).toHaveLength(2);
  });
  it("a card the DM has edited stays, and the link gets one of its own; a later opening takes over only that one", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    t.edit(linked("Shared map", "a", 5)); await settle();
    await open(b, t, linked("Shared map", "b"));
    await open(b, t, linked("Shared map", "c"));
    expect(await cards(b)).toEqual([["Shared map", true], ["Shared map", false]]);
    expect(await b.docs()).toContain(linked("Shared map", "a", 5).doc);
    // Also a card that was edited and then put back as it was is the DM's own.
    const c = browser(), u = c.tab();
    await open(c, u, linked("Shared map", "a")); u.edit(linked("Shared map", "a", 5)); await settle(); u.edit(linked("Shared map", "a")); await settle();
    await open(c, u, linked("Shared map", "b"));
    expect(await cards(c)).toHaveLength(2);
  });
  it("the slot that holds the old card's text goes over to the new one, so a reload and Continue keep one card", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    t.save(linked("Shared map", "a")); await settle(); // as io.ts does before another map replaces this one
    await open(b, t, linked("Shared map", "b"));
    expect(b.slot()).toBe(linked("Shared map", "b").doc);
    t.close();
    const next = b.tab(); await settle();
    next.goOn(); await settle();
    expect(await cards(b)).toHaveLength(1);
    next.edit(linked("Shared map", "b", 3)); await settle();
    expect(await cards(b)).toEqual([["Shared map", false]]);
  });
  it("opened at the start of a page, while the slot holds the old card's text", async () => {
    const b = browser(), first = b.tab();
    await open(b, first, linked("Shared map", "a")); first.save(linked("Shared map", "a")); await settle(); first.close();
    await open(b, b.tab(), linked("Shared map", "b"));
    await settle();
    b.tab(); await settle();
    expect(await cards(b)).toHaveLength(1);
  });
  it("in two tabs at once: one card stays, never none", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    await settle();
    b.s.hold = false;
    one.show("link", linked("Shared map", "a")); two.show("link", linked("Shared map", "b")); await settle();
    expect(await cards(b)).toHaveLength(1);
  });
  it("in two tabs at once, when the store gets the older card last: both stay, and the next opening leaves one", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    await settle();
    b.s.hold = true;
    one.show("link", linked("Shared map", "a")); await settle();
    b.s.now += 1; two.show("link", linked("Shared map", "b")); await settle();
    b.s.held.pop()!(); await settle(); // the newer card is stored first, and finds no older one to replace
    await b.release(); // then the older card is stored. It never removes a newer one, so that two tabs cannot remove each other's
    expect(await cards(b)).toEqual([["Shared map", true], ["Shared map", true]]);
    one.close(); two.close();
    await open(b, b.tab(), linked("Shared map", "c"));
    expect(await cards(b)).toHaveLength(1);
  });
  it("an edit in one of two tabs, before or after the other tab opens the link, keeps the edited map and a card of the link", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    await open(b, one, linked("Shared map", "a"));
    await open(b, two, linked("Shared map", "b"));
    one.edit(linked("Shared map", "a", 7)); await settle(); // its card was taken over, so the edit is a map of its own
    expect((await cards(b)).map((c) => c[1]).sort()).toEqual([false, true]);
    expect(await b.docs()).toContain(linked("Shared map", "a", 7).doc);
    const c = browser(), u = c.tab(), v = c.tab();
    await open(c, u, linked("Shared map", "a")); u.edit(linked("Shared map", "a", 7)); await settle();
    await open(c, v, linked("Shared map", "b"));
    expect((await cards(c)).map((m) => m[1])).toEqual([true, false]);
    expect(await c.docs()).toContain(linked("Shared map", "a", 7).doc);
  });
  it("an edit before the store has the link's map: nothing is merged", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    b.s.hold = true; await open(b, t, linked("Shared map", "b")); t.edit(linked("Shared map", "b", 2)); await b.release();
    expect((await b.docs()).sort()).toEqual([linked("Shared map", "a").doc, linked("Shared map", "b", 2).doc].sort());
  });
  it("at the limit of untouched maps, opening an old link again removes no other map", async () => {
    const b = browser(), t = b.tab();
    for (let i = 0; i < 10; i++) await open(b, t, linked("Map " + i, "a" + i));
    await open(b, t, linked("Map 5", "again"));
    expect((await b.k.list()).map((m) => m.name)).toEqual(["Map 5", "Map 9", "Map 8", "Map 7", "Map 6", "Map 4", "Map 3", "Map 2", "Map 1", "Map 0"]);
  });
  it("takes over a card as version 0.10.0 stored it, without checksums", async () => {
    const b = browser();
    await b.k.put({ id: "kept_old", ...linked("Shared map", "a"), changedAt: 5, untouched: true }, null);
    await open(b, b.tab(), linked("Shared map", "b"));
    expect(await cards(b)).toEqual([["Shared map", true]]);
  });
  it("two real readings of one map link and of one seed link compare as the same map", async () => {
    const map = makeMap({ name: "Under the mill", width: 10, height: 8 });
    map.levels.push(makeLevel({ name: "Below", width: 10, height: 8, elevation: -1 }));
    for (const L of map.levels) for (let x = 1; x < 8; x++) L.cells[2]![x] = makeCell("stone");
    const down = makeObject("stairs_down", 2, 2), up = makeObject("stairs_up", 2, 2);
    Object.assign(down.props, { linkedLevelId: map.levels[1]!.id, linkedObjectId: up.id });
    Object.assign(up.props, { linkedLevelId: map.levels[0]!.id, linkedObjectId: down.id });
    map.levels[0]!.objects.push(down); map.levels[1]!.objects.push(up);
    const made = await encodeMapLink(map); if (!made.ok) throw new Error(made.reason);
    const readings: (() => Promise<ReturnType<typeof text>>)[] = [
      async () => { const res = await decodeMapLink(made.text); if (!res.ok) throw new Error(res.reason); return { name: res.map.name, settingId: res.map.settingId, doc: JSON.stringify(serialize(res.map)) }; },
      async () => { const link = Generators.decodeLink("#v=3&s=crypt&seed=later&w=28&h=24&l=2&d=busy&z=many"); if (!link.ok) throw new Error(link.reason); const m = Generators.mapFromLink(link.params); return { name: m.name, settingId: m.settingId, doc: JSON.stringify(serialize(m)) }; },
    ];
    for (const read of readings) {
      const b = browser(), t = b.tab();
      await open(b, t, await read()); await open(b, t, await read());
      expect(await cards(b)).toHaveLength(1);
    }
  });
  /** Tab t has the link open, and a second reading of it has arrived and is stored. The read of the older card waits: the call this gives back lets it go on. */
  const waitingForTheOlderCard = async (b: ReturnType<typeof browser>, t: ReturnType<ReturnType<typeof browser>["tab"]>) => {
    b.s.now += 1000; t.show("link", linked("Shared map", "b")); b.s.hold = true; await settle();
    await b.releaseOne();
    const read = b.s.held.shift()!;
    b.s.hold = false;
    return async () => { read(); await settle(); };
  };
  const ids = async (b: ReturnType<typeof browser>) => (await b.k.list()).map((m) => m.id);
  it("an edit stored while an older card is still being read is not put back", async () => {
    const b = browser(), one = b.tab(), two = b.tab(); await settle();
    await open(b, two, linked("Shared map", "a"));
    const read = await waitingForTheOlderCard(b, one);
    one.edit(linked("Shared map", "b", 7)); await settle();
    expect(await b.docs()).toContain(linked("Shared map", "b", 7).doc);
    two.save(linked("Shared map", "a")); await settle(); // the other tab's copy goes into the slot
    await read();
    one.close(); two.close(); b.tab(); await settle(); // the next visit
    expect((await b.docs()).join() + b.slot()).toContain(linked("Shared map", "b", 7).doc);
  });
  it("an edit that another tab stored in the new card meanwhile is not lost either", async () => {
    const b = browser(), one = b.tab(), two = b.tab(), three = b.tab(); await settle();
    await open(b, two, linked("Shared map", "a"));
    const read = await waitingForTheOlderCard(b, one);
    const record = (await b.k.get((await b.k.list())[0]!.id))!;
    three.keeper.replaced(); three.keeper.opened(record, record); three.edit(linked("Shared map", "b", 7)); await settle();
    two.save(linked("Shared map", "a")); await settle();
    await read();
    one.close(); two.close(); three.close(); b.tab(); await settle(); // the next visit
    expect((await b.docs()).join() + b.slot()).toContain(linked("Shared map", "b", 7).doc);
  });
  it("an older card that is edited just before it would go stays", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    const [old] = await b.k.list(), remove = b.k.remove.bind(b.k), edited = linked("Shared map", "a", 7);
    b.k.remove = async (id, rev) => { await b.k.put({ ...old!, ...edited, untouched: false }, old!.rev); return remove(id, rev); }; // another tab saves it first
    await open(b, t, linked("Shared map", "b"));
    expect(await b.docs()).toContain(edited.doc);
  });
  it("an older card that the DM opens again while it is being read stays", async () => {
    const b = browser(), t = b.tab();
    await open(b, t, linked("Shared map", "a"));
    const [old] = await b.k.list(), record = (await b.k.get(old!.id))!;
    const read = await waitingForTheOlderCard(b, t);
    t.keeper.replaced(); t.keeper.opened(record, record);
    await read();
    expect(await ids(b)).toContain(old!.id);
  });
  it("an older card stays while the slot has a later text of it that the store did not take", async () => {
    const b = browser(), one = b.tab(), two = b.tab(); await settle();
    await open(b, one, linked("Shared map", "a"));
    const [old] = await b.k.list();
    const read = await waitingForTheOlderCard(b, two);
    b.s.fullFor = [linked("Shared map", "a", 7).doc];
    one.edit(linked("Shared map", "a", 7)); await settle();
    expect(b.slot()).toBe(linked("Shared map", "a", 7).doc);
    await read();
    expect(await ids(b)).toContain(old!.id);
  });
  it("a card that was taken over does not come back when a check of it answers late", async () => {
    const b = browser(), first = b.tab();
    await open(b, first, linked("Shared map", "a")); first.save(linked("Shared map", "a")); await settle(); first.close();
    b.s.hold = true; const t = b.tab(); await settle(); // the next visit asks the store about the map in the slot, and the answer waits
    b.s.hold = false; const check = b.s.held.shift()!;
    const other = b.tab(); await settle(); other.show("starter", text("Other")); other.edit(text("Other", 1)); await settle(); // the slot is another map's now
    await open(b, t, linked("Shared map", "b"));
    check(); await settle();
    expect((await b.k.list()).map((m) => m.name).sort()).toEqual(["Other", "Shared map"]);
  });
});
