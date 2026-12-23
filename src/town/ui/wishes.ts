// What the New town window asks and how it says it: the groups of choices, the words for a town that was made, and the seed that a word stands for.
// The choices and their names are the town generator's own (src/town/generate/options.ts, which is small and carries no generator).
import { SIZES, REASONS, WATER_CHOICES, WALL_CHOICES, LAYOUTS, fitsTogether } from '../generate/options'
import type { TownChoices, TownWishes } from '../generate'

export type Group = Exclude<keyof TownChoices, 'farmland'>
/** Every choice has a value here: one of the generator's own, or 'surprise'. */
export type Wishes = Required<TownWishes>
export const GROUPS: { what: Group; title: string; rows: { id: string; name: string; note: string }[] }[] = [
  { what: 'size', title: 'How big', rows: SIZES }, { what: 'reason', title: 'Why it is there', rows: REASONS }, { what: 'water', title: 'Water', rows: WATER_CHOICES },
  { what: 'walls', title: 'Walls', rows: WALL_CHOICES }, { what: 'layout', title: 'Streets', rows: LAYOUTS },
]
export const noWishes = (): Wishes => ({ size: 'surprise', reason: 'surprise', water: 'surprise', walls: 'surprise', layout: 'surprise', farmland: 'surprise' })
/** The wishes with one choice changed. A value that is not on the list is refused: the generator would stop with an error. */
export function wish(w: Wishes, what: Group, id: string): Wishes {
  return id === 'surprise' || GROUPS.find((g) => g.what === what)!.rows.some((r) => r.id === id) ? { ...w, [what]: id } : w
}
/** A harbour on dry land cannot be had, so the generator picks the water itself. */
export const clash = (w: Wishes): boolean => w.reason !== 'surprise' && w.water !== 'surprise' && !fitsTogether(w.reason, w.water)

const nameOf = (what: Group, id: string) => GROUPS.find((g) => g.what === what)!.rows.find((r) => r.id === id)!.name
/** "Village, a crossing, river, no walls": what somebody asked for, or what the town picked for itself. */
export const about = (c: TownChoices): string => [nameOf('size', c.size), ...(['reason', 'water', 'walls'] as const).map((what) => nameOf(what, c[what]).toLowerCase())].join(', ')
export const farmWords = (v: Wishes['farmland']): string => v === 'surprise' ? 'The town picks' : v < 8 ? 'Almost none' : v < 40 ? 'A little' : v < 70 ? 'A fair amount' : v <= 92 ? 'A lot' : 'As much as fits'

/** A word as it counts: Bramble, bramble and " bramble " are one word, so that a word from last month's notes finds its towns again. */
export const tidyWord = (typed: string): string => typed.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
/** The seed of the town at place i (from 0) for a word, or for the chance word that stands in when none was typed. */
export const seedFor = (word: string, i: number): string => `${word} ${i + 1}`
