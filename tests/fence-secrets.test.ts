// A secret door in a fence on the Player copy (#55): it is one more piece of that fence, so neither a piece of wall nor a gap shows where it is (fencedSecrets in src/core/model.ts).
import { describe, expect, it } from "vitest";
import { FENCES, getEdge, isLow, loneSecrets, makeCell, makeEdge, makeMap, playerView, setEdge, type Edge, type Level } from "../src/core";

type E = [number, number, "n" | "w"];
const KINDS = Object.keys(FENCES), level = (w = 12, h = 10): Level => makeMap({ width: w, height: h }).levels[0];
const paint = (L: Level, x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.cells[y][x] = makeCell("grass"); };
/** The edges round the squares from (x0,y0) to (x1,y1). */
const ring = (x0: number, y0: number, x1: number, y1: number): E[] => {
  const out: E[] = []; for (let x = x0; x <= x1; x++) out.push([x, y0, "n"], [x, y1 + 1, "n"]); for (let y = y0; y <= y1; y++) out.push([x0, y, "w"], [x1 + 1, y, "w"]); return out;
};
/** An edge by a short name: a kind of fence, a gate, "wall", "window", "door", "secret", or "" for nothing. */
const put = (L: Level, [x, y, side]: E, what: string) => setEdge(L, x, y, side, !what ? null : KINDS.includes(what) ? { type: "window", variant: what } : /gate/.test(what) ? { type: "door", variant: what, state: "closed" } : { type: what as Edge["type"] });
const lay = (L: Level, at: E[], what: string) => { for (const e of at) put(L, e, what); return L; };
const name = (e: Edge | null) => (!e ? "none" : isLow(e) ? e.variant! : e.type);
/** What the Player copy has on these edges. */
const shows = (L: Level, ...at: E[]) => { const P = playerView(L); return at.map(([x, y, side]) => name(getEdge(P, x, y, side))).join(); };

/** How many of the two squares beside an edge have floor. */
const floors = (L: Level, [x, y, side]: E) => Number(!!L.cells[y]?.[x]) + Number(!!(side === "n" ? L.cells[y - 1]?.[x] : L.cells[y]?.[x - 1]));

describe("a secret door in a fence, on the Player copy", () => {
  /** The three grounds a fence can stand on: floor on both sides, floor inside only, and no floor. */
  const GROUNDS: [string, (L: Level) => void][] = [["between floor", (L) => paint(L, 0, 0, 11, 9)], ["at the edge of the floor", (L) => paint(L, 3, 3, 5, 4)], ["in empty space", () => {}]];

  it("is not seen in a ring of fence: any number of doors, anywhere, also at the corners and side by side", () => {
    const at = ring(3, 3, 5, 4); // 10 edges, so 1023 ways to leave at least one piece of fence
    for (const [ground, floor] of GROUNDS) for (const kind of KINDS) {
      const whole = level(); floor(whole); lay(whole, at, kind);
      for (let set = 0; set < 2 ** at.length - 1; set++) {
        const L = level(); floor(L); at.forEach((e, i) => put(L, e, set & (1 << i) ? "secret" : kind));
        if (JSON.stringify(playerView(L).edges) !== JSON.stringify(playerView(whole).edges) || loneSecrets(L)) expect([ground, kind, set, playerView(L).edges, loneSecrets(L)]).toBe("a whole ring, and no warning");
      }
    }
  });
  it("is the same data as a drawn piece of fence, and leaves the DM's level alone", () => {
    const L = lay(level(), ring(3, 3, 5, 4), "hedge"); put(L, [4, 3, "n"], "secret"); const before = JSON.stringify(L);
    expect(getEdge(playerView(L), 4, 3, "n")).toEqual(makeEdge(4, 3, "n", "window", null, "hedge")); expect(JSON.stringify(L)).toBe(before);
  });
  it("takes its kind from a gate where only gates are beside it, and from a fence first", () => {
    for (const [, floor] of GROUNDS) for (const [gate, kind] of [["gate", "fence"], ["iron_gate", "railing"]]) {
      const L = level(); floor(L); lay(L, [[3, 3, "n"], [6, 3, "n"]], gate); lay(L, [[4, 3, "n"], [5, 3, "n"]], "secret");
      expect(shows(L, [3, 3, "n"], [4, 3, "n"], [5, 3, "n"], [6, 3, "n"])).toBe([gate, kind, kind, gate].join()); expect(loneSecrets(L)).toBe(0);
      put(L, [6, 3, "n"], "hedge"); expect(shows(L, [4, 3, "n"], [5, 3, "n"])).toBe("hedge,hedge");
    }
  });
  it("is a fence between two ordinary doors in a fence", () => {
    const L = level(); paint(L, 3, 3, 7, 5); lay(L, ring(3, 3, 7, 5), "fence"); lay(L, [[4, 3, "n"], [6, 3, "n"]], "door"); put(L, [5, 3, "n"], "secret");
    expect(shows(L, [5, 3, "n"])).toBe("fence"); expect(loneSecrets(L)).toBe(0);
  });
  it("never leaves a gap between a fence and a wall: a wall where that wall goes on in its line, else a fence", () => {
    for (const [ground, floor] of GROUNDS) {
      const row: E[] = [2, 3, 4, 5, 6, 7].map((x) => [x, 3, "n"]), L = level(); floor(L); lay(L, row.slice(0, 2), "wall"); lay(L, row.slice(4), "railing"); lay(L, row.slice(2, 4), "secret");
      expect(shows(L, ...row), ground).toBe("wall,wall,wall,wall,railing,railing"); expect(loneSecrets(L)).toBe(0);
      const M = level(); floor(M); lay(M, row.slice(0, 3), "railing"); lay(M, row.slice(3, 5), "secret"); lay(M, [[7, 2, "w"], [7, 3, "w"]], "wall"); // the last two squares of a fence before the side of a building
      expect(shows(M, ...row.slice(0, 5)), ground).toBe("railing,railing,railing,railing,railing"); expect(loneSecrets(M)).toBe(0);
    }
  });
  it("is a wall in the wall of a building, wherever a yard's fence touches it", () => {
    // a building of 3 by 5, and a yard at its left whose upper fence meets the middle of the wall, and whose lower one runs on in line with the building's own: the house ends at its corner, so that fence stays a fence up to it
    const house = ring(6, 2, 8, 6), yard = ring(3, 4, 5, 6).filter(([x, , side]) => !(x === 6 && side === "w")), all = [...house, ...yard];
    for (const outside of [false, true]) for (let i = 0; i < all.length; i++) for (let j = i; j < all.length; j++) {
      const L = level(); if (outside) paint(L, 0, 0, 11, 9); else { paint(L, 6, 2, 8, 6); paint(L, 3, 4, 5, 6); }
      lay(L, house, "wall"); lay(L, yard, "fence"); lay(L, [all[i], all[j]], "secret");
      for (const e of [all[i], all[j]]) if (shows(L, e) !== (house.includes(e) ? "wall" : "fence")) expect([outside, all[i], all[j], e, shows(L, e)]).toBe("a wall in the house, a fence in the yard");
      if (loneSecrets(L)) expect([outside, all[i], all[j]]).toBe("no warning");
    }
  });
  it("is a wall in the wall of a building that has a gate, as it is beside an ordinary door: every gate, with every one or two of the other edges as secret doors", () => {
    for (const outside of [false, true]) for (const [w, h] of [[1, 1], [2, 1], [2, 2], [3, 2], [4, 3]]) for (const gate of ["gate", "iron_gate", "door"]) for (const fence of [null, [3, 4, "n"], [3, 5, "n"], [4, 3, "w"]] as (E | null)[]) {
      const at = ring(4, 4, 3 + w, 3 + h);
      for (const g of at) for (let i = 0; i < at.length; i++) for (let j = i; j < at.length; j++) {
        if (at[i] === g || at[j] === g) continue;
        const L = level(); if (outside) paint(L, 0, 0, 11, 9); else paint(L, 4, 4, 3 + w, 3 + h);
        lay(L, at, "wall"); if (fence) put(L, fence, "fence"); put(L, g, gate); lay(L, [at[i], at[j]], "secret");
        if (shows(L, at[i], at[j]) !== "wall,wall" || (gate !== "door" && loneSecrets(L))) expect([outside, w, h, gate, fence, g, at[i], at[j], shows(L, at[i], at[j]), loneSecrets(L)]).toBe("walls, and no warning"); // with an ordinary door the warning is as it always was
      }
    }
  });
  it("is a fence in a yard with a gate that leans on a house, and a wall in the house", () => {
    const house = ring(6, 2, 8, 5), yard = ring(3, 2, 5, 4).filter(([x, , side]) => !(x === 6 && side === "w")), all = [...house, ...yard]; // the upper fence is flush with the front of the house, the lower one meets the side of it
    for (const outside of [false, true]) for (const g of yard) for (const e of all) {
      if (e === g) continue;
      const L = level(); if (outside) paint(L, 0, 0, 11, 9); else { paint(L, 6, 2, 8, 5); paint(L, 3, 2, 5, 4); }
      lay(L, house, "wall"); lay(L, yard, "fence"); put(L, g, "gate"); put(L, e, "secret");
      expect(shows(L, e), [outside, g, e].join()).toBe(house.includes(e) ? "wall" : "fence"); expect(loneSecrets(L)).toBe(0);
    }
  });
  it("is a fence for a whole row of secret doors up to the corner of a house whose front is in line, and a wall from that corner on", () => {
    for (const [, floor] of GROUNDS) for (const n of [1, 2, 3]) {
      const L = level(); floor(L); lay(L, ring(7, 3, 9, 5), "wall"); lay(L, [[2, 3, "n"], [3, 3, "n"], [4, 3, "n"], [5, 3, "n"], [6, 3, "n"]], "fence");
      const row: E[] = [6, 5, 4].slice(0, n).map((x) => [x, 3, "n"]); lay(L, row, "secret"); put(L, [7, 3, "n"], "secret");
      expect(shows(L, ...row, [7, 3, "n"])).toBe(row.map(() => "fence").join() + ",wall"); expect(loneSecrets(L)).toBe(0);
    }
  });
  it("is left out at the back of a stall, where fences only cross the floor and nothing is drawn along its outline", () => {
    const L = level(); paint(L, 3, 3, 7, 6); for (const x of [4, 5, 6, 7]) lay(L, [[x, 3, "w"], [x, 4, "w"]], "fence");
    for (const doors of [[[5, 3, "n"]], [[4, 3, "n"], [5, 3, "n"]], [[3, 3, "n"], [4, 3, "n"], [5, 3, "n"], [6, 3, "n"], [7, 3, "n"]]] as E[][]) {
      lay(L, doors, "secret"); expect(shows(L, ...doors)).toBe(doors.map(() => "none").join()); expect(loneSecrets(L)).toBe(0); lay(L, doors, "");
    }
    lay(L, [[4, 3, "n"], [6, 3, "n"]], "fence"); put(L, [5, 3, "n"], "secret"); expect(shows(L, [5, 3, "n"])).toBe("fence"); // the other stalls are closed at the back
    const P = level(); paint(P, 3, 4, 9, 4); for (let x = 3; x < 10; x++) lay(P, [[x, 4, "n"], [x, 5, "n"]], "hedge"); put(P, [10, 4, "w"], "secret"); expect(shows(P, [10, 4, "w"])).toBe("hedge"); // the end of a path between two hedges
  });
  it("is a wall between two cells with a railing in front, one square deep or two, and a fence in a pen against a wall", () => {
    for (const deep of [1, 2]) {
      const L = level(), first: E[] = [[4, 3, "w"], [4, 4, "w"]].slice(0, deep) as E[]; paint(L, 3, 3, 5, 7); lay(L, ring(3, 3, 5, 7), "wall"); for (let y = 3; y < 3 + deep; y++) lay(L, [[4, y, "w"], [5, y, "w"]], "wall");
      lay(L, [[3, 3 + deep, "n"], [4, 3 + deep, "n"], [5, 3 + deep, "n"]], "railing"); lay(L, first, "secret"); expect(shows(L, ...first)).toBe(first.map(() => "wall").join()); expect(loneSecrets(L)).toBe(0);
    }
    const at = ring(4, 4, 4, 4).filter(([x, , side]) => !(x === 5 && side === "w"));
    for (const e of at) { const L = level(); paint(L, 0, 0, 11, 9); lay(L, [2, 3, 4, 5, 6].map((y) => [5, y, "w"]), "wall"); lay(L, at, "fence"); put(L, e, "secret"); expect(shows(L, e)).toBe("fence"); expect(loneSecrets(L)).toBe(0); }
  });
  it("is a wall in the side of a building with an open front, where a railing turns the corner: one square deep, a porch, beside a window and beside a door", () => {
    const row = (y: number, from: number, to: number, what: string): [E, string][] => { const out: [E, string][] = []; for (let x = from; x <= to; x++) out.push([[x, y, "n"], what]); return out; };
    for (const low of ["railing", "hedge", "fence"]) for (const depth of [1, 2, 3]) for (const beside of ["wall", "window", "door"]) for (const cells of [1, 2, 3]) for (const floor of ["inside", "all round"]) {
      const L = level(12, 9); if (floor === "inside") paint(L, 3, 2, 2 + cells, 1 + depth); else paint(L, 0, 0, 11, 8);
      for (const [e, w] of [...row(2, 3, 2 + cells, "wall"), ...row(2 + depth, 3, 2 + cells, low)]) put(L, e, w);
      for (let x = 3; x <= 3 + cells; x++) for (let y = 2; y < 2 + depth; y++) put(L, [x, y, "w"], "wall");
      const front = 1 + depth; if (depth > 1) put(L, [3, front - 1, "w"], beside);
      for (let x = 3; x <= 3 + cells; x++) { put(L, [x, front, "w"], "secret"); expect(shows(L, [x, front, "w"]), [low, depth, beside, cells, floor, x].join(" ")).toBe("wall"); put(L, [x, front, "w"], "wall"); }
    }
  });
  it("is a wall in a closet of one square, also when a fence touches its corner and most of its sides are secret doors", () => {
    const at = ring(5, 5, 5, 5);
    for (const fence of [[6, 5, "n"], [6, 4, "w"], [4, 5, "n"], [5, 6, "w"]] as E[]) for (let set = 0; set < 15; set++) {
      const L = level(); paint(L, 5, 5, 5, 5); put(L, fence, "fence"); at.forEach((e, i) => put(L, e, set & (1 << i) ? "secret" : "wall"));
      expect(shows(L, ...at), fence + " " + set).toBe("wall,wall,wall,wall");
    }
  });
  it("is left out after a fence that simply ends, in line and round the corner, and a piece of fence between two squares of floor", () => {
    for (const [door, more] of [[[5, 3, "n"], []], [[3, 3, "w"], []], [[5, 3, "n"], [[6, 3, "n"]]]] as [E, E[]][]) {
      const L = level(); paint(L, 3, 3, 7, 6); lay(L, [[3, 3, "n"], [4, 3, "n"]], "fence"); lay(L, [door, ...more], "secret");
      expect(shows(L, door, ...more)).toBe(more.length ? "none,none" : "none"); expect(playerView(L).edges).toHaveLength(2); expect(loneSecrets(L)).toBe(0);
      paint(L, 0, 0, 11, 9); expect(shows(L, door, ...more)).toBe(more.length ? "fence,fence" : "fence"); expect(loneSecrets(L)).toBe(0);
    }
  });
  it("leaves no gap beside another secret door that has to stay, because it divides two squares of floor", () => {
    const L = level(); paint(L, 3, 3, 7, 6); put(L, [3, 3, "n"], "fence"); lay(L, [[4, 3, "n"], [5, 3, "w"]], "secret"); // the second door runs into the floor from the end of the first
    expect(shows(L, [4, 3, "n"], [5, 3, "w"])).toBe("fence,fence"); expect(loneSecrets(L)).toBe(0);
    put(L, [5, 3, "w"], ""); expect(shows(L, [4, 3, "n"])).toBe("none");
  });
  it("follows a long row of secret doors without running out of stack", () => {
    const n = 400, L = level(8, 3); L.width = n + 4; lay(L, [[1, 1, "n"], [n + 2, 1, "n"]], "fence"); // no floor is needed: the row stands in empty space
    const row: E[] = Array.from({ length: 40 }, (_, i) => [2 + i, 1, "n"]); lay(L, row, "secret"); expect(shows(L, ...row)).toBe(row.map(() => "none").join());
    for (let x = 2; x < n + 2; x++) put(L, [x, 1, "n"], "secret");
    expect(shows(L, [2, 1, "n"], [n / 2, 1, "n"], [n + 1, 1, "n"])).toBe("fence,fence,fence");
  });
  it("follows its rules for every way to lay nothing, a wall, a window, a fence or a gate on the six edges that touch it", () => {
    const WHAT = ["", "wall", "window", "hedge", "gate"], counts: Record<string, number> = {};
    for (const side of ["n", "w"] as const) for (const [sides, squares] of [[0, []], [1, [[2, 2]]], [1, [[1, 1], [2, 1], [3, 1], [1, 2]].filter(([x, y]) => (side === "n" ? y === 1 : x === 1))], [2, [[2, 2], side === "n" ? [2, 1] : [1, 2]]], [2, "all"]] as [number, number[][] | "all"][]) {
      const n = side === "n", L = level(5, 5), ends: E[][] = n ? [[[1, 2, "n"], [2, 1, "w"], [2, 2, "w"]], [[3, 2, "n"], [3, 1, "w"], [3, 2, "w"]]] : [[[2, 1, "w"], [1, 2, "n"], [2, 2, "n"]], [[2, 3, "w"], [1, 3, "n"], [2, 3, "n"]]]; // at each end the edge in the door's own line comes first
      if (squares === "all") paint(L, 0, 0, 4, 4); else for (const [x, y] of squares) paint(L, x, y, x, y);
      put(L, [2, 2, side], "secret");
      for (let code = 0; code < 5 ** 6; code++) {
        const laid = [0, 1, 2, 3, 4, 5].map((i) => WHAT[Math.floor(code / 5 ** i) % 5]); [...ends[0], ...ends[1]].forEach((e, i) => put(L, e, laid[i]));
        const low = laid.some((w) => w === "hedge" || w === "gate"); if (!low) continue; // tests/player-copy.test.ts has the maps without a fence
        const a = laid.slice(0, 3), b = laid.slice(3), wallish = (end: string[]) => end.some((w) => w === "wall" || w === "window"), drawn = (end: string[]) => end.some(Boolean), got = shows(L, [2, 2, side]);
        counts[got] = (counts[got] || 0) + 1;
        // the gap at the back of a stall is meant: on the outline, with fences that only cross the floor. A wall in line stops at the corner of a building, where a wall or a window turns or crosses
        const outline = [...ends[0], ...ends[1]].some((e, i) => laid[i] && floors(L, e) === 1), goesOn = (end: string[]) => end[0] === "wall" && !wallish(end.slice(1));
        // a window is part of a wall: from one of them to a fence that runs straight across, as between two cells with a railing in front, the piece between is wall too
        const cell = (end: string[], front: string[]) => wallish(end) && !front[0] && !!front[1] && !!front[2];
        const wrong = got === "wall" && !laid.includes("wall") && !(wallish(a) && wallish(b)) && !cell(a, b) && !cell(b, a) ? "a wall that no wall touches"
          : got === "none" && ((drawn(a) && drawn(b) && (sides !== 1 || outline)) || sides === 2) ? "a gap"
          : got !== "wall" && got !== "none" && (goesOn(a) || goesOn(b) || (wallish(a) && wallish(b))) ? "a fence in a line of walls"
          : got !== "wall" && got !== "none" && got !== (laid.includes("hedge") ? "hedge" : "fence") ? "the wrong kind"
          : sides < 2 && !drawn(b) && !a.includes("wall") && got !== "none" ? "a piece after a fence that ends"
          : loneSecrets(L) ? "a warning" : "";
        if (wrong) expect([wrong, side, squares, laid, got]).toEqual([]);
      }
    }
    for (const got of ["none", "wall", "fence", "hedge"]) expect(counts[got], got).toBeGreaterThan(100);
  }, 30_000); // about 150,000 ways: 1 to 2 seconds here, and over 5 on a slow machine on GitHub
  it("counts one that is left as the only piece of wall, because the secret door that joined it to a wall is left out", () => {
    const L = level(); paint(L, 3, 3, 7, 6); lay(L, [[6, 3, "w"], [6, 4, "w"]], "wall"); lay(L, [[4, 3, "w"], [4, 4, "w"]], "fence"); put(L, [5, 3, "n"], "secret"); put(L, [5, 3, "w"], "secret");
    expect(shows(L, [5, 3, "n"], [5, 3, "w"])).toBe("none,wall"); expect(loneSecrets(L)).toBe(1);
    put(L, [4, 3, "n"], "gate"); expect(shows(L, [5, 3, "n"], [5, 3, "w"]).split(",")).not.toContain("none"); expect(loneSecrets(L)).toBe(0);
  });
  it("still counts a secret door that stands alone, also when the one beside it is a piece of fence", () => {
    const L = level(); paint(L, 0, 0, 11, 9); put(L, [3, 3, "n"], "secret"); expect(shows(L, [3, 3, "n"])).toBe("wall"); expect(loneSecrets(L)).toBe(1);
    put(L, [7, 7, "n"], "fence"); expect(shows(L, [3, 3, "n"])).toBe("wall"); expect(loneSecrets(L)).toBe(1); // a fence somewhere else
    put(L, [4, 3, "n"], "fence"); expect(shows(L, [3, 3, "n"])).toBe("fence"); expect(loneSecrets(L)).toBe(0);
  });
});
