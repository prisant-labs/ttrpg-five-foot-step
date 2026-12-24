import { LAYOUTS, REASONS, SIZES, WALL_CHOICES, WATER_CHOICES } from "../../../src/town/generate";
import type { SizeId, TownChoices, TownWishes } from "../../../src/town/generate";
import type { TownDocument } from "../../../src/town/core";
import { LIVED_IN } from "./rules";

/** The fewest buildings that people live in, for a place to be the size that it was asked to be. */
const HOMES: Record<SizeId, number> = { hamlet: 10, village: 30, town: 70 };

/** Every way to fill in the choices: 3 sizes, 5 reasons, 4 waters, with and without a wall, old or planned. */
export const EVERY: TownWishes[] = SIZES.flatMap((s) => REASONS.flatMap((r) => WATER_CHOICES.flatMap((w) => WALL_CHOICES.flatMap((k) => LAYOUTS.map((l) => ({ size: s.id, reason: r.id, water: w.id, walls: k.id, layout: l.id }))))));

/** What town number i is asked to be. First every way to fill in the choices, with little and much farmland in turn, shifted by one every four so that each amount meets every wall and layout; after that surprises, most of them small places, because a small place is quick to make. */
export function wishesOf(i: number): TownWishes {
  if (i < EVERY.length) return { ...EVERY[i], farmland: [0, 35, 70, 100][(i + (i >> 2)) % 4] };
  const size: SizeId = i % 6 === 0 ? "town" : i % 6 < 3 ? "village" : "hamlet";
  return { size };
}

/** What the choices promise and the town does not have. */
export function missing(town: TownDocument, c: TownChoices): string[] {
  const kinds = new Set(town.buildings.map((b) => b.kind)), named = (end: RegExp) => town.names.some((n) => end.test(n.text)), water = (id: string) => town.waters.some((w) => w.id.startsWith(id)), out: string[] = [];
  const need = (ok: boolean, what: string) => { if (!ok) out.push(`there is no ${what}`); };
  if (c.reason === "mill") need(kinds.has("mill"), "mill");
  if (c.reason === "mine") need(named(/ Mine$/), "mine");
  if (c.reason === "harbour") need(named(/ Quay$/) && town.objects.some((o) => /boat|landing/.test(o.kind)), "quay with a boat or a landing stage");
  if (c.reason === "market") need(town.fields.some((f) => f.crop === "square") && town.objects.some((o) => o.kind === "stall"), "market square with stalls");
  if (c.reason === "crossing" && c.water === "river") need(town.roads.some((r) => r.crossing === "bridge"), "bridge");
  need(town.walls.length === (c.walls === "walls" ? 1 : 0), c.walls === "walls" ? "wall" : "reason for the wall");
  if (c.water !== "dry") need(water({ river: "river", coast: "sea", pond: "pond" }[c.water]), c.water);
  else need(town.waters.length === 0, "dry land");
  const homes = town.buildings.filter((b) => LIVED_IN.has(b.kind)).length; if (homes < HOMES[c.size]) out.push(`a ${c.size} has only ${homes} homes`);
  if (c.size !== "hamlet") need(kinds.has("inn") && kinds.has("temple"), "inn and temple");
  if (kinds.has("temple")) need(town.objects.some((o) => o.kind === "graves"), "graveyard");
  need(town.buildings.every((b) => b.kind !== "tavern" || town.names.some((n) => n.of === b.id)), "name for a tavern");
  need(town.objects.some((o) => o.kind === "well" || o.kind === "fountain"), "well or fountain");
  // a party finds a bed everywhere: at an inn, or in a small place in the hay of a farm, with an alehouse to eat at. Either has a name, so that a game master sees it
  const inn = town.buildings.some((b) => b.kind === "inn" && town.names.some((n) => n.of === b.id)), alehouse = town.buildings.some((b) => b.kind === "tavern" && town.names.some((n) => n.of === b.id));
  need(inn || (c.size === "hamlet" && (c.reason === "mill" || c.reason === "mine") && alehouse && named(/ Farm & Hayloft$/) && kinds.has("barn")), "place to sleep");
  return out;
}
