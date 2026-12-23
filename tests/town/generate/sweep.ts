import { expect, it } from "vitest";
import { generateTown, fitsTogether } from "../../../src/town/generate";
import { saveTown } from "../../../src/town/core";
import { checkTown } from "./rules";
import { missing, wishesOf } from "./wishes";

/** How many towns the sweep makes and checks. They are shared out over the files sweep-1 to sweep-8, so that Vitest runs them side by side. */
export const TOWNS = 2000;
export const PARTS = 8;

/** Makes one share of the towns and holds each of them to the rules of rules.ts. A failure names the seed and the choices, so that town can be made again. */
export function sweepTowns(part: number): void {
  it(`makes ${TOWNS / PARTS} towns that open and keep every rule`, { timeout: 900_000 }, () => {
    const wrong: string[] = [];
    for (let i = part - 1; i < TOWNS; i += PARTS) {
      const seed = `sweep-${i}`, wishes = wishesOf(i), { town, choices } = generateTown(seed, wishes), { problems } = checkTown(saveTown(town));
      for (const p of problems) wrong.push(`generateTown(${JSON.stringify(seed)}, ${JSON.stringify(wishes)}): ${p}`);
      for (const k of ["size", "reason", "layout", "walls", "farmland"] as const) if (wishes[k] !== undefined && choices[k] !== wishes[k]) wrong.push(`${seed}: asked for ${k} ${wishes[k]} and got ${choices[k]}`);
      for (const p of missing(town, choices)) wrong.push(`generateTown(${JSON.stringify(seed)}, ${JSON.stringify(wishes)}): ${p}`);
      if (wishes.water !== undefined && fitsTogether(choices.reason, wishes.water as never) && choices.water !== wishes.water) wrong.push(`${seed}: asked for water ${wishes.water} and got ${choices.water}`);
    }
    expect(wrong.slice(0, 12)).toEqual([]);
  });
}
