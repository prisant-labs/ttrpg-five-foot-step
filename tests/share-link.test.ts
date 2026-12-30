import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Generators, SETTINGS, canonical, decodeMapLink, encodeMapLink, linkPlayerCopy, makeMap, migrate, serialize, type GridMap, type LinkParams } from "../src/core";

const G = Generators;
/** A map as the compare rule sees it: everything except id and name. */
const shape = (m: GridMap) => { const c = canonical(m); c.id = ""; c.name = ""; return JSON.stringify(c); };
const params = (settingId: string, over: Partial<LinkParams> = {}): LinkParams => ({ settingId, seed: "old keep", width: 30, height: 30, levels: G.defaultLevels(settingId), density: "normal", hazards: "normal", ...over });
const ok = (text: string) => { const r = G.decodeLink(text); if (!r.ok) throw new Error("expected a valid link: " + r.reason); return r; };
const reason = (text: string) => { const r = G.decodeLink(text); if (r.ok) throw new Error("expected a rejected link"); return r.reason; };
const good = G.encodeLink(params("dungeon")) as string;
/** The reason for a link that was cut or damaged on the way. */
const CUT = "it arrived damaged or incomplete, so ask for it to be sent\u00a0again";
/** Swap one key's value in an otherwise valid link. */
const withKey = (key: string, value: string) => good.split("&").map((p) => (p.startsWith(key + "=") ? key + "=" + value : p)).join("&");
const without = (key: string) => good.split("&").filter((p) => !p.startsWith(key + "=")).join("&");

describe("share link: encode and decode", () => {
  it("has a generator version of 3", () => expect(G.GENERATOR_VERSION).toBe(3));
  it("writes the keys in a fixed order with the seed percent-encoded", () => {
    expect(G.encodeLink(params("dungeon", { levels: 1 }))).toBe("v=3&s=dungeon&seed=old%20keep&w=30&h=30&l=1&d=normal&z=normal");
  });
  it("round trips every setting at every level count it offers", () => {
    for (const s of SETTINGS) for (const levels of G.levelChoices(s.settingId)) {
      const p = params(s.settingId, { levels, width: 44, height: 21, density: "busy", hazards: "many" }), text = G.encodeLink(p);
      expect(text, s.settingId).toBeTruthy();
      const r = ok(text as string);
      expect(r.params, s.settingId).toEqual(p);
      expect(r.versionMatches).toBe(true);
    }
  });
  it("round trips awkward seeds and accepts a leading #", () => {
    for (const seed of ["a b&c=d#e", "100% sure", "ünï cödé 🎲", "+plus+", "x".repeat(64), "  padded  ", "<img src=x onerror=alert(1)>"]) {
      const text = G.encodeLink(params("crypt", { seed })) as string;
      expect(ok(text).params.seed).toBe(seed);
      expect(ok("#" + text).params.seed).toBe(seed);
    }
  });
  it("reports versionMatches false for another generator version", () => {
    const r = ok(withKey("v", "0")); expect(r.versionMatches).toBe(false); expect(r.params.settingId).toBe("dungeon");
    expect(ok(withKey("v", "1")).versionMatches).toBe(false); // a link made before the small-map repairs (issue #38)
    expect(ok(withKey("v", "5")).versionMatches).toBe(false); // 4 is a map with open rooms: tests/open-rooms.test.ts
    expect(ok(withKey("v", "banana")).versionMatches).toBe(false);
  });
  it("can always say whether a version 2 link matches, for every setting and level count it opens", () => {
    for (const { settingId } of SETTINGS) for (const levels of G.levelChoices(settingId)) {
      const r = G.decodeLink(`v=2&s=${settingId}&seed=a&w=12&h=12&l=${levels}&d=normal&z=normal`);
      if (r.ok) expect(typeof r.versionMatches).toBe("boolean");
    }
  });
  it("rejects an unknown setting, including names that exist on every object", () => {
    for (const s of ["nope", "", "constructor", "__proto__", "toString", "Dungeon"]) expect(reason(withKey("s", s)), s).toMatch(/setting/);
  });
  it("rejects an empty seed and a seed over 64 characters", () => {
    expect(reason(withKey("seed", ""))).toMatch(/seed/);
    expect(reason(withKey("seed", "x".repeat(65)))).toMatch(/seed/);
    expect(G.encodeLink(params("dungeon", { seed: "x".repeat(65) }))).toBeNull();
  });
  it("rejects a seed holding half of a surrogate pair, which could not be shared again (found by the fuzzer)", () => {
    for (const s of ["\uD800", "a\uDC00", "\uDC00\uD800", "ok\uD83D"]) { expect(reason(withKey("seed", s)), JSON.stringify(s)).toMatch(/broken character/); expect(G.encodeLink(params("dungeon", { seed: s }))).toBeNull(); }
    expect(ok(withKey("seed", "🎲")).params.seed).toBe("🎲"); // a whole pair is fine
  });
  it("rejects a width or height outside 5 to 100, or not a whole number", () => {
    for (const key of ["w", "h"]) for (const v of ["4", "101", "0", "-5", "30.5", "3e1", "%2030", "abc", "", "1000000"]) expect(reason(withKey(key, v)), key + "=" + v).toMatch(/whole number from 5 to 100/);
    expect(ok(withKey("w", "5")).params.width).toBe(5); expect(ok(withKey("h", "100")).params.height).toBe(100);
  });
  it("rejects a level count the setting does not offer", () => {
    expect(reason(withKey("l", "4"))).toMatch(/level/);        // dungeon offers 1 to 3
    expect(reason(withKey("l", "0"))).toMatch(/level/);
    expect(reason(withKey("l", "1.5"))).toMatch(/level/);
    const ship = (l: string) => withKey("l", l).replace("s=dungeon", "s=ship");
    expect(reason(ship("1"))).toMatch(/level/);                // a ship is always three decks
    expect(ok(ship("3")).params.levels).toBe(3);
  });
  it("rejects a density or hazard value outside its set", () => {
    expect(reason(withKey("d", "dense"))).toMatch(/density/);
    expect(reason(withKey("d", "constructor"))).toMatch(/density/);
    expect(reason(withKey("z", "some"))).toMatch(/hazard/);
  });
  it("rejects missing keys, repeated keys, an empty link and plain nonsense", () => {
    for (const k of ["v", "s", "seed", "w", "h", "l", "d"]) expect(reason(without(k)), k).toMatch(new RegExp("missing .*" + k));
    expect(reason(without("z"))).toBe(CUT); // without its last key, a link reads as one that was cut short
    expect(reason(good + "&w=31")).toMatch(/repeats/);
    expect(reason("")).toMatch(/empty/);
    expect(reason("#")).toMatch(/empty/);
    for (const junk of ["garbage", "#top", "=", "&&&", "a=b"]) expect(G.decodeLink(junk).ok, junk).toBe(false);
  });
  it("rejects a bad percent code instead of throwing", () => {
    expect(reason(withKey("seed", "%E0%A4%A"))).toMatch(/damaged/);
    expect(() => G.decodeLink("%")).not.toThrow();
  });
  it("ignores keys it does not know, so a newer link still opens", () => {
    expect(ok(good + "&future=1").params.settingId).toBe("dungeon");
  });
  it("never produces a link that fails to decode: out-of-range params give null", () => {
    expect(G.encodeLink(params("dungeon", { width: 101 }))).toBeNull();
    expect(G.encodeLink(params("dungeon", { width: 3 }))).toBeNull();
    expect(G.encodeLink(params("dungeon", { height: 30.5 }))).toBeNull();
    expect(G.encodeLink(params("dungeon", { levels: 7 }))).toBeNull();
    expect(G.encodeLink(params("dungeon", { seed: "" }))).toBeNull();
    expect(G.encodeLink(params("nope"))).toBeNull();
    expect(G.encodeLink(params("dungeon", { seed: "bad \ud800 surrogate" }))).toBeNull(); // encodeURIComponent would throw
    expect(G.encodeLink(params("dungeon", { density: "x" as never }))).toBeNull();
  });
  it("keeps markup in the seed as plain text through decode and into the map", () => {
    const seed = "<img src=x onerror=alert(1)>", r = ok(G.encodeLink(params("dungeon", { seed })) as string), m = G.mapFromLink(r.params);
    expect(m.seed).toBe(seed); expect(m.name).toContain(seed);   // the name is data; the page must show it only as text
    expect(m.levels.length).toBeGreaterThan(0);
  });
});

// A chat app or a mail program can take what follows a link for a part of it, and can cut a long one short.
describe("share link: changed on the way", () => {
  /** The bytes of each character as a browser writes them into an address, also for the marks encodeURIComponent leaves as they are. */
  const percent = (mark: string) => Array.from(new TextEncoder().encode(mark), (b) => "%" + b.toString(16).toUpperCase().padStart(2, "0")).join("");
  const MARKS = [".", ",", ";", ":", "!", "?", ")", "]", "}", ">", "<", "(", "\"", "'", "`", "*", "_", "~", "|", "-", "\u2019", "\u201D", "\u00BB", "\u203A", "\u2026", "\u3002", " ", "\u00A0", "\u200B", "\uFEFF", ").", "\".", "**", ">)."];
  it("opens a link with a mark after it, as it was sent", () => {
    for (const mark of MARKS) for (const tail of [mark, percent(mark)]) {
      expect(ok(good + tail).params, JSON.stringify(tail)).toEqual(ok(good).params);
      expect(ok("#" + good + tail).versionMatches, JSON.stringify(tail)).toBe(true);
    }
  });
  it("reads a link as it stands first, so a seed that ends in such a mark keeps it, also as the last value", () => {
    for (const seed of ["a.", "a!", "a'", "a(", "a)", "a*", "a~", "a-", "a_", "a ", "a\u201D", "(a)", "..."]) {
      const text = G.encodeLink(params("dungeon", { seed })) as string, parts = text.split("&");
      const seedLast = [...parts.filter((p) => !p.startsWith("seed=")), ...parts.filter((p) => p.startsWith("seed="))].join("&");
      expect(ok(text).params.seed, seed).toBe(seed);
      expect(ok(seedLast).params.seed, seed).toBe(seed);
    }
    expect(ok(good + "&future=1.").params).toEqual(ok(good).params); // a key it does not know is ignored, whatever it holds
  });
  it("says of every beginning of a link that it arrived damaged or incomplete", () => {
    for (const whole of [good, "v=3&s=village&seed=%E2%80%9Cx%20y%E2%80%9D&w=100&h=55&l=2&d=sparse&z=none"]) {
      expect(G.decodeLink(whole).ok, whole).toBe(true);
      for (let n = 2; n < whole.length; n++) expect(reason(whole.slice(0, n)), whole.slice(0, n)).toBe(CUT);
    }
  });
  it("says the same of a cut link with a mark after it", () => {
    for (const cut of [good.slice(0, -1), good.slice(0, -3), good.slice(0, 30)]) for (const mark of [".", ")", "\u2026", "%E2%80%A6", "%22"]) expect(reason(cut + mark), cut + mark).toBe(CUT);
  });
  it("says it of a last value that is the beginning of a word, also when the keys are in another order", () => {
    const rest = good.split("&").filter((p) => !/^[sdz]=/.test(p)).join("&");
    for (const end of ["s=dungeon&d=normal&z=", "s=dungeon&d=normal&z=ma", "s=dungeon&z=none&d=spar", "d=normal&z=none&s=dunge"]) expect(reason(rest + "&" + end), end).toBe(CUT);
  });
  it("keeps the message of a value that is wrong and not cut, also with a mark after it", () => {
    expect(reason(withKey("z", "some"))).toMatch(/unknown hazard level/);
    expect(reason(withKey("z", "some") + ".")).toMatch(/unknown hazard level/);
    expect(reason(withKey("z", "normally"))).toMatch(/unknown hazard level/);
    expect(reason(withKey("s", "nope") + ")")).toMatch(/unknown setting/);
    expect(reason(withKey("w", "200") + ".")).toMatch(/whole number/);
    expect(reason(good + "&w=31")).toMatch(/repeats/);
    for (const junk of ["map=1.abc", "a=b", "garbage", "top.", "v"]) expect(reason(junk), junk).not.toBe(CUT);
  });
  // Keys in another order can put a number or the seed at the end. A cut leaves a shorter one that reads well, so it is not read without the mark.
  it("does not read a link again without its mark when a number or the seed is at its end", () => {
    const endingIn = (key: string, value: string) => without(key) + "&" + key + "=" + value;
    for (const mark of [".", ")", "%2E", "\u2026", ".)"]) for (const [key, value] of [["h", "7"], ["w", "7"], ["h", "30"], ["l", "1"], ["seed", "x".repeat(64)]]) {
      expect(reason(endingIn(key, value) + mark), key + "=" + value + mark).toBe(CUT);
    }
  });
  it("still reads it again when the word of s, d or z is at its end", () => {
    for (const key of ["s", "d", "z"]) {
      const value = good.split("&").find((p) => p.startsWith(key + "="))!.slice(2);
      expect(ok(without(key) + "&" + key + "=" + value + ".").params, key).toEqual(ok(good).params);
    }
  });
  it("takes a long run of marks without reading the link over and over", () => {
    expect(G.decodeLink(good + ".".repeat(100_000)).ok).toBe(false);
    expect(G.decodeLink("%".repeat(100_000)).ok).toBe(false);
  });
});

describe("share link: mapFromLink", () => {
  it("equals newMap with the same inputs", () => {
    for (const s of SETTINGS) {
      const p = params(s.settingId, { seed: "from link", width: 26, height: 22, density: "sparse", hazards: "many" });
      expect(JSON.stringify(serialize(G.mapFromLink(p))), s.settingId).toBe(JSON.stringify(serialize(G.newMap(s.settingId, "from link", { levels: p.levels, width: 26, height: 22, density: "sparse", hazards: "many" }))));
    }
  });
  it("does not need the sender's name or id to match", () => {
    const p = params("forest", { levels: 2 }), a = G.mapFromLink(p), renamed = JSON.parse(JSON.stringify(a));
    renamed.name = "My campaign map"; renamed.id = "map_other";
    expect(G.linkReproduces(p, renamed)).toBe(true);
  });
});

describe("share link: recoverLink", () => {
  const cases: [string, Partial<LinkParams>][] = [
    ["dungeon", {}],
    ["dungeon", { levels: 3, width: 40, height: 25, density: "busy", hazards: "many" }],
    ["dungeon", { density: "sparse", hazards: "none", seed: "other seed" }],
    ["ship", {}],
    ["tower", { levels: 5, width: 20, height: 20 }],
    ["tower", { levels: 4, density: "busy" }],
    ["forest", { levels: 2, hazards: "many" }],
    ["village", { levels: 2, width: 20, height: 20 }], // a small village whose cellar the small-map repairs add (generator version 2)
    ["arena", { levels: 2, density: "sparse" }],
    ["crypt", { levels: 2, width: 36, height: 28 }],
    ["swamp", { hazards: "none" }],
  ];
  it("finds params that regenerate the map, across settings and options", () => {
    for (const [id, over] of cases) {
      const p = params(id, over), made = G.mapFromLink(p), found = G.recoverLink(made);
      expect(found, id + " " + JSON.stringify(over)).not.toBeNull();
      expect(G.linkReproduces(found as LinkParams, made), id).toBe(true);
      expect(shape(G.mapFromLink(found as LinkParams)), id).toBe(shape(made));
      expect(G.decodeLink("#" + G.encodeLink(found as LinkParams)).ok, id).toBe(true);
    }
  });
  it("finds the setting, seed, size and level count exactly", () => {
    const found = G.recoverLink(G.mapFromLink(params("cavern", { levels: 2, width: 33, height: 27, seed: "deep one" }))) as LinkParams;
    expect(found).toMatchObject({ settingId: "cavern", seed: "deep one", width: 33, height: 27, levels: 2 });
  });
  it("still finds the params after a save and load, a rename, and a new id", () => {
    const p = params("dungeon", { levels: 2, density: "busy" }), made = JSON.parse(JSON.stringify(serialize(G.mapFromLink(p))));
    made.name = "Renamed"; made.id = "map_elsewhere";
    expect(G.recoverLink(made)).toEqual(p);
  });
  it("returns null after a one-cell edit", () => {
    const m = G.mapFromLink(params("dungeon")), L = m.levels[0];
    let done = false;
    for (let y = 0; y < L.height && !done; y++) for (let x = 0; x < L.width && !done; x++) if (L.cells[y][x]) { L.cells[y][x] = { ...L.cells[y][x]!, note: "edited" }; done = true; }
    expect(done).toBe(true);
    expect(G.recoverLink(m)).toBeNull();
  });
  it("returns null after moving one object, and after deleting one", () => {
    const moved = G.mapFromLink(params("dungeon", { seed: "moved" })); moved.levels[0].objects[0].x += 0.0; moved.levels[0].objects[0].rotation = (moved.levels[0].objects[0].rotation + 90) % 360;
    expect(G.recoverLink(moved)).toBeNull();
    const fewer = G.mapFromLink(params("dungeon", { seed: "fewer" })); fewer.levels[0].objects.pop();
    expect(G.recoverLink(fewer)).toBeNull();
  });
  it("returns null for a hand-drawn map, which has no seed", () => {
    expect(G.recoverLink(makeMap({ settingId: "dungeon", width: 12, height: 9 }))).toBeNull();
    const seedless = G.mapFromLink(params("dungeon")); seedless.seed = null;
    expect(G.recoverLink(seedless)).toBeNull();
  });
  it("returns null for a seed with the wrong setting, or a setting that no longer exists", () => {
    const m = G.mapFromLink(params("dungeon")); m.settingId = "crypt";
    expect(G.recoverLink(m)).toBeNull();
    m.settingId = "not-a-setting"; expect(G.recoverLink(m)).toBeNull();
  });
  it("returns null, not a link that cannot decode, when a level is wider than 100", () => {
    const m = G.mapFromLink(params("dungeon", { levels: 1, width: 100, height: 30 })), L = m.levels[0];
    L.width = 120; for (const row of L.cells) while (row.length < 120) row.push(null);
    expect(G.recoverLink(m)).toBeNull();
    const tall = G.mapFromLink(params("dungeon", { levels: 1 })); tall.levels[0].height = 4; tall.levels[0].cells.length = 4;
    expect(G.recoverLink(tall)).toBeNull(); // below 5 cells
  });
  it("returns null for a seed over 64 characters", () => {
    const m = G.newMap("dungeon", "s".repeat(70), { levels: 1 });
    expect(G.recoverLink(m)).toBeNull();
  });
  it("returns null for a sample that was made with connector linking, which a link cannot carry", () => {
    expect(G.recoverLink(G.sample("dungeon"))).toBeNull();
  });
  it("is pure: it leaves Math.random and the clock alone and gives the same answer twice", () => {
    const m = G.mapFromLink(params("tower", { levels: 3 })), realRandom = Math.random, realNow = Date.now;
    let touched = 0;
    Math.random = () => { touched++; return 0.5; }; Date.now = () => { touched++; return 0; };
    try { expect(G.recoverLink(m)).toEqual(G.recoverLink(m)); } finally { Math.random = realRandom; Date.now = realNow; }
    expect(touched).toBe(0);
  });
});

/* A saved map carries no density and no hazard level, so recoverLink has to find them again. In a settlement too small for a house, repair() adds
   one for the cellar or the upper floor, where the fewest objects stand. So the floor plan differs between options, and recoverLink used to give
   up when it did not match the plan at normal density and normal hazards. */
describe("share link: a small map that was saved and opened again", () => {
  const DENSITIES = ["normal", "sparse", "busy"] as const, HAZARDS = ["normal", "none", "many"] as const;
  const reopened = (p: LinkParams) => migrate(JSON.parse(JSON.stringify(serialize(G.mapFromLink(p)))));
  const plan = (m: GridMap) => JSON.stringify(m.levels.map((L) => [L.width, L.height, L.cells, L.edges]));
  const nine = (id: string, over: Partial<LinkParams>) => DENSITIES.flatMap((density) => HAZARDS.map((hazards) => params(id, { ...over, density, hazards })));
  /** The params whose map has no link after a save, or a link to another map. */
  const lost = (all: LinkParams[]) => all.filter((p) => { const map = reopened(p), found = G.recoverLink(map); return !found || shape(G.mapFromLink(found)) !== shape(map); }).map((p) => G.encodeLink(p));
  const small = params("town", { seed: "p0", levels: 2, width: 12, height: 12, density: "sparse", hazards: "none" });

  it("keeps the link of two-level towns with few objects and no hazards (issue #81)", () => {
    const towns = [7, 12].flatMap((size) => Array.from({ length: 10 }, (_, i) => ({ ...small, seed: "p" + i, width: size, height: size })));
    expect(lost(towns)).toEqual([]);
  });
  it("keeps the link of 5 by 5 busy Common towns with many hazards (issue #81)", () => {
    const towns = [1, 2, 3].flatMap((levels) => Array.from({ length: 8 }, (_, i) => params("town", { seed: "p" + i, levels, width: 5, height: 5, density: "busy", hazards: "many" })));
    expect(lost(towns)).toEqual([]);
  });
  it.each(["town", "village", "city"])("finds a link at every density and hazard level: %s", (id) => {
    const all = [[5, 5], [8, 8], [14, 6]].flatMap(([width, height]) => [2, 3].flatMap((levels) => nine(id, { levels, width, height, seed: "small " + id })));
    expect(lost(all)).toEqual([]);
  });
  it("finds a link for a small map of every setting, at its most levels", () => {
    const all = SETTINGS.filter((s) => G.hasGenerator(s.settingId)).flatMap((s) => (["sparse", "busy"] as const).map((density, i) =>
      params(s.settingId, { seed: "tiny", width: 9, height: 9, levels: Math.max(...G.levelChoices(s.settingId)), density, hazards: i ? "many" : "none" })));
    expect(lost(all)).toEqual([]);
  }, 30_000); // every setting that generates maps, twice: about 2 seconds here, and over 5 on a busy computer
  it("finds a link where the furniture decides which secret doors a prison reveals", () => {
    const all = nine("prison", { seed: "m3", levels: 1, width: 18, height: 18 });
    expect(new Set(all.map((p) => plan(G.mapFromLink(p)))).size).toBeGreaterThan(1); // the reason this seed is here
    expect(lost(all)).toEqual([]);
  });
  it("still gives no link once such a town is edited", () => {
    const fresh = () => { const m = reopened(small); expect(G.recoverLink(m)).not.toBeNull(); return m; };
    expect(plan(fresh())).not.toBe(plan(G.mapFromLink({ ...small, density: "normal", hazards: "normal" })));
    const note = fresh(); note.levels[1].cells.flat().find(Boolean)!.note = "edited"; expect(G.recoverLink(note)).toBeNull();
    const turned = fresh(); turned.levels[0].objects[0].rotation = (turned.levels[0].objects[0].rotation + 90) % 360; expect(G.recoverLink(turned)).toBeNull();
    const wall = fresh(); wall.levels[0].edges.pop(); expect(G.recoverLink(wall)).toBeNull();
    const fewer = fresh(); fewer.levels[1].objects.pop(); expect(G.recoverLink(fewer)).toBeNull();
    const more = fresh(); more.levels[0].objects.push({ ...more.levels[0].objects[0], id: "obj_by_hand" }); expect(G.recoverLink(more)).toBeNull();
    const flat = fresh(); flat.levels.pop(); expect(G.recoverLink(flat)).toBeNull();
    const seed = fresh(); seed.seed = "p1"; expect(G.recoverLink(seed)).toBeNull();
  });
  it("gives no link for a prison whose door was opened by hand", () => {
    const m = reopened(params("prison", { seed: "m3", levels: 1, width: 18, height: 18 }));
    const door = m.levels[0].edges.find((e) => e.type === "door" && e.state !== "open")!;
    door.state = "open";
    expect(G.recoverLink(m)).toBeNull();
  });
});

// The second kind of link carries the map itself (src/core/map-link.ts, issue #81). map-link.test.ts says what it keeps and leaves out.
/** The map of the old link below, as version 0.9.0 generates it (its JSON with the id and name emptied). */
const OLD_KEEP = "a6f6f23d7a41840f75004082aab40580d989e9d78ed9da30a70a86748d35a95b";
describe("share link: map links beside seed links", () => {
  /** shape() with the ids replaced by their places. */
  const bare = (m: GridMap) => {
    const c = canonical(m), names = new Map<string, string>();
    c.levels.forEach((L, i) => { names.set(L.id, "L" + i); L.objects.forEach((o, j) => names.set(o.id, "O" + i + "." + j)); });
    for (const L of c.levels) {
      L.id = names.get(L.id)!;
      for (const o of L.objects) { o.id = names.get(o.id)!; o.props.linkedLevelId = names.get(o.props.linkedLevelId!) ?? null; o.props.linkedObjectId = names.get(o.props.linkedObjectId!) ?? null; }
    }
    c.id = "";
    return JSON.stringify(c);
  };
  it("round trips every sample through a map link", async () => {
    for (const s of G.SAMPLES) {
      const made = G.sample(s.id), link = await encodeMapLink(made);
      expect(link.ok, s.id).toBe(true);
      const back = await decodeMapLink(link.ok ? "#" + link.text : "");
      expect(back.ok && bare(back.map), s.id).toBe(bare(made));
      expect(back.ok && back.warnings, s.id).toEqual([]);
    }
  });
  it("writes a players' link for every sample, and each opens with one level and no seed", async () => {
    for (const s of G.SAMPLES) {
      const link = await encodeMapLink(linkPlayerCopy(G.sample(s.id), 0)), back = await decodeMapLink(link.ok ? link.text : "");
      expect(back.ok && [back.map.levels.length, back.map.seed, back.map.name], s.id).toEqual([1, null, "Shared map"]);
    }
  });
  it("still opens a version 3 seed link made by version 0.9.0, as the same map", () => {
    const r = ok("v=3&s=dungeon&seed=old%20keep&w=30&h=30&l=2&d=busy&z=many");
    expect(r.versionMatches).toBe(true);
    expect(createHash("sha256").update(shape(G.mapFromLink(r.params))).digest("hex")).toBe(OLD_KEEP);
  });
  it("gives each kind of link to its own reader", async () => {
    expect(reason("map=1.abc")).toMatch(/missing|not a Five Foot Step share link/);
    const seed = await decodeMapLink(good);
    expect(seed.ok).toBe(false);
  });
});
