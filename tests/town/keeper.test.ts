// Keeping towns without asking: src/town/keep/. The browser is a stand-in here (tests/helpers/memory-towns.ts), so each test can make it slow, full or
// shut. e2e/town-editor.cjs does the same things in the real browsers.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newTown, saveTown } from "../../src/town/core";
import type { TownDocument } from "../../src/town/core";
import { AGAIN, PATIENCE, SOON, createKeeper } from "../../src/town/keep/keeper";
import type { KeepState } from "../../src/town/keep/keeper";
import { asFile, checksum, pack, unpack } from "../../src/town/keep/pack";
import { memoryTowns } from "../helpers/memory-towns";
import { openSample } from "./helpers";

const FRAME = "data:image/png;base64,RlJBTUU=", PNG = (s: string) => "data:image/png;base64," + s;
const picture = (id: string, src: string) => ({ id, src, name: id, x: 100, y: 100, angle: 0, length: 80, depth: 60, opacity: 0.5 }) as TownDocument["traces"][number];
/** One browser, with as many tabs as a test opens. */
function browser() {
  const store = memoryTowns(), slots = new Map<string, string>(), small = { full: 0, blocked: false };
  let id = 0, clock = 1000;
  function tab(memory = { open: null as string | null }) {
    const states: KeepState[] = [], copies: string[] = [], waits: { ms: number; go: () => void }[] = [];
    const guard = () => { if (small.blocked) throw new Error("blocked"); };
    const keeper = createKeeper({
      towns: store.towns, emptyFrame: FRAME, now: () => ++clock, newId: () => "id" + ++id,
      wait: (ms) => new Promise((go) => { waits.push({ ms, go }); }),
      openTown: { read: () => { guard(); return memory.open; }, write: (t) => { guard(); memory.open = t; } },
      leftovers: {
        list: () => { guard(); return [...slots].map(([key, text]) => ({ key, text })); },
        write: (k, t) => { guard(); if (small.full && t.length > small.full) throw new DOMException("full", "QuotaExceededError"); slots.set(k, t); },
        remove: (k) => { guard(); slots.delete(k); },
      },
    }, { state: (s) => states.push(s), copied: (why) => copies.push(why) });
    /** Lets the waits of this length run out. */
    const pass = async (ms: number) => { for (const w of waits.splice(0).filter((q) => q.ms === ms || (waits.push(q), false))) w.go(); await settle(); };
    return { keeper, memory, states, copies, pass };
  }
  return { ...store, slots, small, tab };
}
const settle = () => new Promise((r) => { setTimeout(r, 0); });
const named = (name: string): TownDocument => ({ ...newTown({ name, size: [1000, 700] }) });
const names = (b: ReturnType<typeof browser>) => [...b.kept.values()].map((k) => k.town.name).sort();

describe("a town as it is kept", () => {
  it("comes back exactly, with its pictures beside the text", () => {
    const doc = { ...openSample(), traces: [picture("t1", PNG("AAAA")), picture("t2", PNG("BBBB")), picture("t3", PNG("AAAA"))] }, p = pack(doc);
    expect(p.text).not.toContain("base64"); expect(Object.values(p.pictures)).toEqual([PNG("AAAA"), PNG("BBBB")]);
    const back = unpack(p.text, p.pictures, FRAME); expect(back.lost).toBe(0); expect(saveTown(back.doc)).toBe(saveTown(doc));
  });
  it("opens with an empty frame when a picture is gone", () => {
    const p = pack({ ...named("A"), traces: [picture("t1", PNG("AAAA")), picture("t2", PNG("BBBB"))] }), key = checksum(PNG("BBBB"));
    const back = unpack(p.text, { [key]: PNG("BBBB") }, FRAME); expect([back.lost, back.doc.traces.map((t) => t.src)]).toEqual([1, [FRAME, PNG("BBBB")]]);
  });
  it("is not fooled by a name that looks like a picture", () => {
    const doc = { ...named("A"), names: [{ id: "n", text: '"src":"picture:4-abc"', x: 1, y: 1 }] } as TownDocument;
    expect(unpack(pack(doc).text, {}, FRAME)).toEqual({ doc, lost: 0 });
  });
});

describe("keeping a town", () => {
  it("keeps nothing until the first edit, and then every edit", async () => {
    const b = browser(), t = b.tab(); expect(await t.keeper.start()).toBeNull(); t.keeper.begin();
    expect([b.kept.size, t.keeper.state, t.keeper.safe]).toEqual([0, "new", true]);
    t.keeper.changed(named("One")); t.keeper.changed(named("Two")); t.keeper.changed(named("Three")); expect(t.keeper.safe).toBe(false);
    expect(await t.keeper.settled()).toBe(true); expect([names(b), t.keeper.state, b.slots.size]).toEqual([["Three"], "kept", 0]);
  });
  it("opens the town that this tab had, and in a new tab the one that was changed last", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.keeper.begin(); one.keeper.changed(named("First")); await one.keeper.settled(); two.keeper.begin(); two.keeper.changed(named("Second")); await two.keeper.settled();
    expect((await b.tab(one.memory).keeper.start())?.doc.name).toBe("First"); expect((await b.tab().keeper.start())?.doc.name).toBe("Second");
  });
  it("keeps both versions when two tabs change one town", async () => {
    const b = browser(), one = b.tab(); one.keeper.begin(); one.keeper.changed(named("Start")); await one.keeper.settled();
    const two = b.tab(); await two.keeper.start(); two.keeper.changed(named("From two")); await two.keeper.settled();
    one.keeper.changed(named("From one")); await one.keeper.settled(); expect([names(b), one.copies, two.copies]).toEqual([["From one", "From two"], ["changed"], []]);
    one.keeper.changed(named("From one again")); await one.keeper.settled(); expect([names(b), one.copies]).toEqual([["From one again", "From two"], ["changed"]]);
  });
  it("tells a town that another tab removed from one that another tab changed", async () => {
    const b = browser(), one = b.tab(); one.keeper.begin(); one.keeper.changed(named("Start")); await one.keeper.settled();
    await b.tab().keeper.remove(one.keeper.openId); one.keeper.changed(named("Mine")); await one.keeper.settled(); expect([names(b), one.copies]).toEqual([["Mine"], ["removed"]]);
  });
  it("takes back the word that a town is kept when a save lasts, also when it is many short saves in a row", async () => {
    const b = browser(), t = b.tab(); t.keeper.begin(); t.keeper.changed(named("A")); await t.keeper.settled(); await t.pass(SOON); expect(t.states.at(-1)).toBe("kept");
    t.states.length = 0; t.keeper.changed(named("Quick")); await t.keeper.settled(); await t.pass(SOON); expect(t.states).toEqual(["kept"]);      // a short save says nothing new
    let go = () => {}; b.trouble.hold = new Promise((r) => { go = r; }); t.states.length = 0; t.keeper.changed(named("B")); await settle(); expect(t.states).toEqual([]);
    let second = () => {}; const hold = new Promise<void>((r) => { second = r; }); t.keeper.changed(named("C")); b.trouble.hold = hold; go(); await settle(); expect([t.states, t.keeper.safe]).toEqual([[], false]);      // B is there, C is on its way
    await t.pass(SOON); expect(t.states).toEqual(["keeping"]); second(); await settle(); expect(t.states).toEqual(["keeping", "kept"]);
  });
  it("says at once that it is keeping when a picture is on its way, and never says it over a warning", async () => {
    const b = browser(), t = b.tab(), one = { ...named("A"), traces: [picture("t1", PNG("AAAA"))] }; t.keeper.begin(); t.keeper.changed(named("A")); await t.keeper.settled();
    t.states.length = 0; t.keeper.changed(one); expect(t.states).toEqual(["keeping"]); await t.keeper.settled();
    t.states.length = 0; t.keeper.changed({ ...one, name: "B" }); expect(t.states).toEqual([]); await t.keeper.settled();      // the store has that picture already
    b.trouble.error = new DOMException("full", "QuotaExceededError"); t.keeper.changed(named("C")); await t.keeper.settled();
    b.trouble.error = null; b.trouble.hold = new Promise(() => {}); t.states.length = 0; t.keeper.changed({ ...one, traces: [picture("t2", PNG("BBBB"))] }); await t.pass(SOON); expect([t.states, t.keeper.state]).toEqual([[], "full"]);
  });
  it("says that the browser is full, offers the town again by itself, and then says that it is kept", async () => {
    const b = browser(), t = b.tab(); t.keeper.begin(); b.trouble.error = new DOMException("full", "QuotaExceededError");
    t.keeper.changed(named("A")); expect(await t.keeper.settled()).toBe(false); expect(t.keeper.state).toBe("full");
    b.trouble.error = null; await t.pass(AGAIN); expect([t.keeper.state, names(b)]).toEqual(["kept", ["A"]]);
  });
  it("says that nothing answers, and takes it back when the answer comes", async () => {
    const b = browser(), t = b.tab(); t.keeper.begin(); let go = () => {}; b.trouble.hold = new Promise((r) => { go = r; });
    t.keeper.changed(named("A")); await t.pass(PATIENCE); expect(t.keeper.state).toBe("silent"); go(); await settle(); expect(t.keeper.state).toBe("kept");
  });
  it("starts when the browser is shut or never answers, and a late answer does not take the page away", async () => {
    const shut = browser(); shut.trouble.error = new Error("blocked"); shut.small.blocked = true;
    const t = shut.tab(); expect(await t.keeper.start()).toBeNull(); t.keeper.begin(); expect(t.keeper.state).toBe("refused");
    t.keeper.changed(named("A")); await t.keeper.settled(); expect([t.keeper.leaving(), t.keeper.safe]).toEqual([false, false]);
    const slow = browser(), first = slow.tab(); first.keeper.begin(); first.keeper.changed(named("Old")); await first.keeper.settled();
    let go = () => {}; slow.trouble.hold = new Promise((r) => { go = r; }); const late = slow.tab(), started = late.keeper.start(); await settle(); await late.pass(PATIENCE);
    expect(await started).toBeNull(); late.keeper.begin(); const id = late.keeper.openId; go(); await settle(); await settle(); expect(late.keeper.openId).toBe(id);
  });
});

describe("a page that closes before the browser has answered", () => {
  /** A tab with a kept town, then an edit whose save never ends. */
  async function closing(b: ReturnType<typeof browser>, doc: TownDocument) {
    const t = b.tab(); t.keeper.begin(); t.keeper.changed(named("Before")); await t.keeper.settled();
    const { hold } = b.trouble; b.trouble.hold = new Promise(() => {}); t.keeper.changed(doc); const safe = t.keeper.leaving(); b.trouble.hold = hold; return { t, safe };
  }
  it("leaves the town behind, and the next page puts it in the store", async () => {
    const b = browser(), { t, safe } = await closing(b, named("After")); expect([safe, b.slots.size]).toEqual([true, 1]);
    expect((await b.tab(t.memory).keeper.start())?.doc.name).toBe("After"); expect([names(b), b.slots.size]).toEqual([["After"], 0]);
  });
  it("does not make two versions when the last save arrived after all", async () => {
    const b = browser(), t = b.tab(); t.keeper.begin(); let go = () => {}; b.trouble.hold = new Promise((r) => { go = r; });
    t.keeper.changed(named("Sent")); t.keeper.changed(named("Newest")); t.keeper.leaving(); const left = [...b.slots]; b.trouble.hold = null;
    go(); await t.keeper.settled(); const only = [...b.kept][0]; b.kept.set(only[0], { ...only[1], town: { ...only[1].town, rev: 1, name: "Sent", doc: pack(named("Sent")).text } }); b.slots.clear(); for (const [k, v] of left) b.slots.set(k, v);
    expect((await b.tab(t.memory).keeper.start())?.doc.name).toBe("Newest"); expect(names(b)).toEqual(["Newest"]);
  });
  it("leaves the pictures out when they do not fit, and finds them in the store again", async () => {
    const b = browser(), big = picture("t1", PNG("A".repeat(4000))), t = b.tab(); t.keeper.begin(); t.keeper.changed({ ...named("Before"), traces: [big] }); await t.keeper.settled();
    b.small.full = 2000; b.trouble.hold = new Promise(() => {}); t.keeper.changed({ ...named("After"), traces: [big] }); expect(t.keeper.leaving()).toBe(true); b.trouble.hold = null;
    const got = await b.tab(t.memory).keeper.start(); expect([got?.doc.name, got?.lost, got?.doc.traces[0].src === big.src]).toEqual(["After", 0, true]);
  });
  it("asks when a picture had to be left out that the store never had, and only then", async () => {
    const b = browser(), old = picture("t1", PNG("A".repeat(4000))), fresh = picture("t2", PNG("B".repeat(4000))), small = picture("t3", PNG("CCCC")), t = b.tab();
    t.keeper.begin(); t.keeper.changed({ ...named("Before"), traces: [old] }); await t.keeper.settled(); b.small.full = 2000; b.trouble.hold = new Promise(() => {});
    t.keeper.changed({ ...named("After"), traces: [old, fresh] }); expect(t.keeper.leaving()).toBe(false); expect(b.slots.size).toBe(1);      // the town itself is left behind all the same
    t.keeper.changed({ ...named("After"), traces: [old, small] }); expect(t.keeper.leaving()).toBe(true); b.trouble.hold = null;      // room for the one that only this page has
    const got = await b.tab(t.memory).keeper.start(); expect([got?.lost, got?.doc.traces.map((q) => q.src)]).toEqual([0, [old.src, small.src]]);
  });
  it("gives the pictures to a copy too, when another tab has changed the town in the meantime", async () => {
    const b = browser(), big = picture("t1", PNG("A".repeat(4000))), t = b.tab(); t.keeper.begin(); t.keeper.changed({ ...named("Before"), traces: [big] }); await t.keeper.settled();
    b.small.full = 2000; b.trouble.hold = new Promise(() => {}); t.keeper.changed({ ...named("Mine"), traces: [big] }); t.keeper.leaving(); b.trouble.hold = null;
    const left = [...b.slots]; b.slots.clear(); const other = b.tab(); await other.keeper.start(); other.keeper.changed({ ...named("Theirs"), traces: [big] }); await other.keeper.settled(); for (const [k, v] of left) b.slots.set(k, v);
    const got = await b.tab(t.memory).keeper.start(); expect([got?.doc.name, got?.lost, names(b)]).toEqual(["Mine", 0, ["Mine", "Theirs"]]);
  });
  it("opens what was left behind while the store refuses, and lets go of it only when the store has it", async () => {
    const b = browser(), { t } = await closing(b, named("After")); b.trouble.error = new Error("broken");
    const next = b.tab(t.memory); expect((await next.keeper.start())?.doc.name).toBe("After"); await settle(); expect([next.keeper.state, b.slots.size]).toEqual(["refused", 1]);
    b.trouble.error = null; await next.pass(AGAIN); expect([next.keeper.state, names(b), b.slots.size]).toEqual(["kept", ["After"], 0]);
  });
  it("never throws away a text that it cannot read", async () => {
    const b = browser(); b.slots.set("x", "{half"); expect(await b.tab().keeper.start()).toBeNull(); expect(b.slots.get("x")).toBe("{half");
  });
});

it("opens a kept town whose picture holds a line break, a quotation mark or a backslash", async () => {
  const src = PNG('QUJD\nREVG"\\R0hJ'), doc = { ...named("Wrapped"), traces: [picture("t1", src)] }, p = pack(doc), back = unpack(p.text, p.pictures, FRAME); expect([back.lost, back.doc]).toEqual([0, doc]);
  const b = browser(), t = b.tab(); t.keeper.begin(); t.keeper.changed(doc); await t.keeper.settled(); const next = b.tab(t.memory); expect((await next.keeper.start())?.doc).toEqual(doc); expect(next.keeper.unread).toBeNull();
});
describe("a kept town that cannot be opened", () => {
  const damage = (b: ReturnType<typeof browser>, id: string, doc: string) => { const k = b.kept.get(id)!; b.kept.set(id, { ...k, town: { ...k.town, doc } }); };
  it("is named when it is the one that the page should have shown", async () => {
    const b = browser(), t = b.tab(); t.keeper.begin(); t.keeper.changed(named("Aldermere")); await t.keeper.settled(); damage(b, t.keeper.openId, '{"broken');
    const alone = b.tab(t.memory); expect(await alone.keeper.start()).toBeNull(); expect(alone.keeper.unread).toBe("Aldermere");
    const u = b.tab(); u.keeper.begin(); u.keeper.changed(named("Good")); await u.keeper.settled();
    const fresh = b.tab(); expect((await fresh.keeper.start())?.doc.name).toBe("Good"); expect(fresh.keeper.unread).toBeNull();      // the newest town opens, so nothing is amiss
    const same = b.tab({ open: t.keeper.openId }); expect((await same.keeper.start())?.doc.name).toBe("Good"); expect(same.keeper.unread).toBe("Aldermere"); expect(names(b)).toContain("Aldermere");
  });
  it("can still be written to a file, as it is and with its pictures", async () => {
    const b = browser(), t = b.tab(), doc = { ...named("Later"), traces: [picture("t1", PNG("AAAA"))] }; t.keeper.begin(); t.keeper.changed(doc); await t.keeper.settled(); const id = t.keeper.openId, text = b.kept.get(id)!.town.doc;
    damage(b, id, text.replace('"version": 1', '"version": 99')); expect(await t.keeper.text(id)).toBe(saveTown(doc).replace('"version": 1', '"version": 99'));
    damage(b, id, '{"broken'); expect([await t.keeper.text(id), await t.keeper.text("nothing")]).toEqual(['{"broken', null]); expect(asFile("{}", {}, FRAME)).toBe("{}");
  });
});
it("passes over a kept town that this version cannot open", async () => {
  const b = browser(), t = b.tab(); t.keeper.begin(); t.keeper.changed(named("Good")); await t.keeper.settled();
  await b.towns.put({ id: "new", name: "From the future", changedAt: 1e9, untouched: false, doc: pack(named("X")).text.replace('"version": 1', '"version": 99'), pictures: [] }, null, {});
  expect((await b.tab().keeper.start())?.doc.name).toBe("Good"); expect(names(b)).toContain("From the future");
});
it("keeps its things under names that will not change, and that the battle map editor does not take for its own", () => {
  const source = readFileSync(new URL("../../src/platform/web-towns.ts", import.meta.url), "utf8");
  expect([...source.matchAll(/^const [A-Z_]+ = "([^"]+)";/gm)].map((m) => m[1])).toEqual(["fivefootstep-kept-towns", "fivefootstep.town.leftover.", "fivefootstep.town.open"]);
});
