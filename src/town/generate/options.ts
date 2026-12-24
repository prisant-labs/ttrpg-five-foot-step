// What a game master can choose about a new town, and what the town picks for itself when a choice is left open.
import { stream } from '../core/geometry'

export type SizeId = 'hamlet' | 'village' | 'town'
export type ReasonId = 'crossing' | 'harbour' | 'mine' | 'market' | 'mill'
export type WaterId = 'river' | 'coast' | 'pond' | 'dry'
export type WallsId = 'none' | 'walls'
export type LayoutId = 'winding' | 'planned'
/** A town's settled choices. `farmland` is 0 (almost none) to 100 (as much as fits). */
export interface TownChoices { size: SizeId; reason: ReasonId; water: WaterId; walls: WallsId; layout: LayoutId; farmland: number }
/** What was asked for. A choice that is missing or 'surprise' is picked from the seed. */
export type TownWishes = { [K in keyof TownChoices]?: TownChoices[K] | 'surprise' }

type Row<T> = { id: T; name: string; note: string }
export const SIZES: Row<SizeId>[] = [
  { id: 'hamlet', name: 'Hamlet', note: 'A few farms, with an inn or an alehouse.' }, { id: 'village', name: 'Village', note: 'A green or a square, a smith and a temple.' },
  { id: 'town', name: 'Small town', note: 'About a hundred houses, with shops and streets.' },
]
export const REASONS: Row<ReasonId>[] = [
  { id: 'crossing', name: 'A crossing', note: 'It grew where the road meets the river or another road.' }, { id: 'harbour', name: 'A harbour', note: 'It lives from its quay and its boats.' },
  { id: 'mine', name: 'A mine', note: 'It lives from the pit on the high ground.' }, { id: 'market', name: 'A market', note: 'People come here to buy and sell.' },
  { id: 'mill', name: 'A mill', note: 'It grew beside the mill that grinds the grain.' },
]
export const WATER_CHOICES: Row<WaterId>[] = [
  { id: 'river', name: 'River', note: 'A river runs past the houses.' }, { id: 'coast', name: 'Coast', note: 'The sea lies along one side.' },
  { id: 'pond', name: 'Pond', note: 'A pond, or a lake when there is a harbour.' }, { id: 'dry', name: 'Dry land', note: 'Only wells.' },
]
export const WALL_CHOICES: Row<WallsId>[] = [{ id: 'none', name: 'No walls', note: 'Open to the fields.' }, { id: 'walls', name: 'Walls', note: 'A stone wall round a town, a palisade round a smaller place.' }]
export const LAYOUTS: Row<LayoutId>[] = [{ id: 'winding', name: 'Winding', note: 'Old lanes that grew by themselves.' }, { id: 'planned', name: 'Planned', note: 'Straight streets that someone laid out.' }]

/** Can these two be had together? Only a harbour on dry land cannot. */
export const fitsTogether = (reason: ReasonId, water: WaterId) => !(reason === 'harbour' && water === 'dry')

/** One of a list of [value, weight]. */
function weighted<T>(roll: number, list: [T, number][]): T { let left = roll * list.reduce((n, [, w]) => n + w, 0); for (const [v, w] of list) { left -= w; if (left < 0) return v } return list[list.length - 1][0] }
const WATER_FOR: Record<ReasonId, [WaterId, number][]> = {
  crossing: [['river', 80], ['dry', 14], ['coast', 6]], harbour: [['coast', 60], ['river', 28], ['pond', 12]], mine: [['dry', 40], ['river', 40], ['pond', 20]],
  market: [['river', 35], ['dry', 35], ['pond', 30]], mill: [['river', 75], ['pond', 25]],
}
const WALLED: Record<SizeId, number> = { hamlet: .1, village: .28, town: .55 }

/** Settles every open choice. A choice picked here gives the same town as the same choice made by hand.
 *  A harbour asked for on dry land gets water, because a harbour cannot do without it. */
export function settleChoices(seed: string | number, wishes: TownWishes = {}): TownChoices {
  const roll = (what: string) => stream(`${seed}/choice/${what}`), open = <T>(v: T | 'surprise' | undefined): v is 'surprise' | undefined => v === undefined || v === 'surprise'
  const size = open(wishes.size) ? weighted<SizeId>(roll('size')(), [['hamlet', 25], ['village', 40], ['town', 35]]) : wishes.size
  let reason: ReasonId
  if (open(wishes.reason)) { const r = roll('reason'); do reason = r.pick(REASONS).id; while (!open(wishes.water) && !fitsTogether(reason, wishes.water)) } else reason = wishes.reason
  const water = open(wishes.water) || !fitsTogether(reason, wishes.water) ? weighted(roll('water')(), WATER_FOR[reason]) : wishes.water
  const walls = open(wishes.walls) ? (roll('walls')() < WALLED[size] ? 'walls' : 'none') : wishes.walls
  const layout = open(wishes.layout) ? (roll('layout')() < .3 ? 'planned' : 'winding') : wishes.layout
  const farmland = open(wishes.farmland) ? roll('farmland').int(20, 85) : Math.round(Math.min(100, Math.max(0, Number(wishes.farmland) || 0)))
  return { size, reason, water, walls, layout, farmland }
}
