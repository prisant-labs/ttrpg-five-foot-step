import type { GenOptions } from "../../src/core";

export type SweepCase = { key: string; settingId: string; seed: string; opts: GenOptions };
export function sweepCases(Generators: { levelChoices(id: string): number[]; defaultLevels(id: string): number }, settingId: string): SweepCase[];
