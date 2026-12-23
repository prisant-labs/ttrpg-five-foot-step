import { expect, it } from "vitest";
import { generateTown, fitsTogether } from "../../../src/town/generate";
import { saveTown } from "../../../src/town/core";
import { checkTown } from "./rules";
import { missing, wishesOf } from "./wishes";

/** How many towns the sweep makes and checks. They are shared out over the files sweep-1 to sweep-8, so that Vitest runs them side by side. */
const TOWNS = 2000;
const PARTS = 8;

/** The longest that one town, and that the middle one of a share, may take in milliseconds. On a quiet computer the slowest of these towns takes about 2,000 and the usual one about 100, so
 *  only a real slowdown reaches these, and not a busy build server. */
const SLOWEST = 30_000;
const USUAL = 2_000;

/** Makes one share of the towns and holds each of them to the rules of rules.ts. A failure names the seed and the choices, so that town can be made again. */
export function sweepTowns(part: number): void {
  it(`makes ${TOWNS / PARTS} towns that open and keep every rule`, { timeout: 900_000 }, () => {
    const wrong: string[] = [], times: number[] = [];
    for (let i = part - 1; i < TOWNS; i += PARTS) {
      const seed = `sweep-${i}`, wishes = wishesOf(i), from = performance.now(), { town, choices } = generateTown(seed, wishes), took = performance.now() - from, { problems } = checkTown(saveTown(town));
      times.push(took);
      if (took > SLOWEST) wrong.push(`generateTown(${JSON.stringify(seed)}, ${JSON.stringify(wishes)}): took ${Math.round(took)} ms`);
      for (const p of problems) wrong.push(`generateTown(${JSON.stringify(seed)}, ${JSON.stringify(wishes)}): ${p}`);
      for (const k of ["size", "reason", "layout", "walls", "farmland"] as const) if (wishes[k] !== undefined && choices[k] !== wishes[k]) wrong.push(`${seed}: asked for ${k} ${wishes[k]} and got ${choices[k]}`);
      for (const p of missing(town, choices)) wrong.push(`generateTown(${JSON.stringify(seed)}, ${JSON.stringify(wishes)}): ${p}`);
      if (wishes.water !== undefined && fitsTogether(choices.reason, wishes.water as never) && choices.water !== wishes.water) wrong.push(`${seed}: asked for water ${wishes.water} and got ${choices.water}`);
    }
    expect(wrong.slice(0, 12)).toEqual([]);
    expect(times.sort((a, b) => a - b)[times.length >> 1], "the usual time to make a town, in milliseconds").toBeLessThan(USUAL);
  });
}
