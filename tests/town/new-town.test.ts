// The New town window without a page: the queue in front of the worker (src/town/ui/maker.ts) and what is asked of the generator (src/town/ui/wishes.ts).
// e2e/town-editor.cjs works the window itself, with the real worker, in the real browsers.
import { describe, expect, it } from "vitest";
import { LAYOUTS, REASONS, SIZES, WALL_CHOICES, WATER_CHOICES, generateTown, settleChoices } from "../../src/town/generate";
import type { TownChoices } from "../../src/town/generate";
import { createMaker } from "../../src/town/ui/maker";
import type { Answer, WorkerLike } from "../../src/town/ui/maker";
import type { Ask, Made } from "../../src/town/ui/town-maker";
import { GROUPS, about, clash, farmWords, noWishes, seedFor, tidyWord, wish } from "../../src/town/ui/wishes";

const made = (name: string): Made => ({ name, choices: {} as TownChoices, text: name });
/** Stand-ins for the worker. The test answers for them, and sees what each was asked. */
function workers() {
  const all: { asked: string[]; ended: boolean; answer(m: Made | null): void; fail(): void }[] = [];
  const start = (): WorkerLike => {
    const heard: Record<string, ((e: Event) => void)[]> = {}, w = { asked: [] as string[], ended: false, answer: (m: Made | null) => heard.message.forEach((f) => f({ data: m } as MessageEvent)), fail: () => heard.error.forEach((f) => f(new Event("error"))) };
    all.push(w);
    return { postMessage: (a: Ask) => { w.asked.push(a.seed); }, terminate: () => { w.ended = true; }, addEventListener: ((n: string, f: (e: Event) => void) => { (heard[n] ??= []).push(f); }) as Worker["addEventListener"] };
  };
  return { all, start };
}
const yes = () => true;
/** Whether an answer is there already, without waiting for it. */
const now = async (p: Promise<Answer>) => { for (let i = 0; i < 5; i++) await Promise.resolve(); return Promise.race([p, Promise.resolve("not yet")]); };

describe("the queue in front of the worker that makes towns", () => {
  it("starts no worker before the first question, and asks one thing at a time, in turn", async () => {
    const w = workers(), m = createMaker(w.start); expect(w.all).toHaveLength(0);
    const a = m.ask("a", {}, yes), b = m.ask("b", {}, yes); expect(w.all).toHaveLength(1); expect(w.all[0].asked).toEqual(["a"]); expect(await now(a)).toBe("not yet");
    w.all[0].answer(made("A")); expect(await a).toEqual(made("A")); expect(w.all[0].asked).toEqual(["a", "b"]); w.all[0].answer(null); expect(await b).toBe("none"); expect(w.all).toHaveLength(1);
  });
  it("never begins a town that nobody wants any more, and drops one that came too late", async () => {
    const w = workers(), m = createMaker(w.start); let old = true; const was = () => old;
    const first = m.ask("old 1", {}, was), second = m.ask("old 2", {}, was), next = m.ask("new 1", {}, yes); old = false;
    w.all[0].answer(made("late")); expect(await first).toBe("dropped"); expect(await second).toBe("dropped"); expect(w.all[0].asked).toEqual(["old 1", "new 1"]); w.all[0].answer(made("N")); expect(await next).toEqual(made("N"));
  });
  it("ends the worker in the middle of a town, and starts another one when it is asked again", async () => {
    const w = workers(), m = createMaker(w.start), a = m.ask("a", {}, yes), b = m.ask("b", {}, yes); m.stop();
    expect([await a, await b, w.all[0].ended, w.all[0].asked]).toEqual(["dropped", "dropped", true, ["a"]]);
    const c = m.ask("c", {}, yes); w.all[0].answer(made("from the dead")); expect(await now(c)).toBe("not yet"); w.all[1].answer(made("C")); expect(await c).toEqual(made("C"));
  });
  it("says so when the worker does not load, and tries again with a new one", async () => {
    const w = workers(), m = createMaker(w.start), a = m.ask("a", {}, yes), b = m.ask("b", {}, yes); w.all[0].fail(); expect([await a, await b, w.all[0].ended]).toEqual(["broken", "broken", true]);
    const c = m.ask("c", {}, yes); w.all[1].answer(made("C")); expect(await c).toEqual(made("C"));
    const none = createMaker(() => { throw new Error("no workers here"); }); expect(await none.ask("a", {}, yes)).toBe("broken");
  });
});

describe("what the window asks of the generator", () => {
  it("offers every choice that the generator has, in its words, and nothing else", () => {
    expect(GROUPS.map((g) => g.rows)).toEqual([SIZES, REASONS, WATER_CHOICES, WALL_CHOICES, LAYOUTS]);
    for (const { what, rows } of GROUPS) for (const { id } of [...rows, { id: "surprise" }]) expect(wish(noWishes(), what, id)[what]).toBe(id);
    expect(wish(noWishes(), "size", "metropolis")).toEqual(noWishes()); expect(wish(noWishes(), "water", "village")).toEqual(noWishes()); expect(wish(noWishes(), "reason", "toString")).toEqual(noWishes());
  });
  it("leaves the choices that it was handed as they are", () => { const w = noWishes(); wish(w, "size", "town"); expect(w).toEqual(noWishes()); });
  it("says when a harbour on dry land was asked for, and only then", () => {
    const pairs = [...REASONS, { id: "surprise" }].flatMap((r) => [...WATER_CHOICES, { id: "surprise" }].filter((w) => clash(wish(wish(noWishes(), "reason", r.id), "water", w.id))).map((w) => [r.id, w.id])); expect(pairs).toEqual([["harbour", "dry"]]);
    expect(settleChoices("a", { reason: "harbour", water: "dry" }).water).not.toBe("dry");
  });
  it("tells a town in the generator's words", () => {
    expect(about({ size: "village", reason: "crossing", water: "river", walls: "none", layout: "winding", farmland: 50 })).toBe("Village, a crossing, river, no walls");
    expect(about({ size: "town", reason: "harbour", water: "coast", walls: "walls", layout: "planned", farmland: 50 })).toBe("Small town, a harbour, coast, walls");
    expect(["surprise", 0, 20, 50, 80, 100].map((v) => farmWords(v as "surprise"))).toEqual(["The town picks", "Almost none", "A little", "A fair amount", "A lot", "As much as fits"]);
  });
  it("takes a word for the same word however it was typed, and gives the same towns for it", () => {
    for (const typed of ["bramble", " Bramble ", "BRAMBLE"]) expect(seedFor(tidyWord(typed), 0)).toBe("bramble 1");
    expect(tidyWord("The  Old\tMill")).toBe("the old mill"); expect(tidyWord("  ")).toBe(""); expect(tidyWord("cafe\u0301")).toBe("caf\u00e9");
    const town = (typed: string, i: number) => generateTown(seedFor(tidyWord(typed), i), { ...noWishes(), size: "hamlet" }).town;
    expect(town("Bramble", 2)).toEqual(town("bramble ", 2)); expect(town("bramble", 0)).not.toEqual(town("bramble", 1));
  });
});
