// The catalogue of town objects: rows of data. The drawing of each one is not ported yet: the prototype keeps it in draw/objects.js, under the same id.
// row: id, name, length and depth in feet, height in feet, and words the search box should also find it by.
import type { ObjectKind } from './types'

export interface CatalogObject { id: string; name: string; group: string; length: number; depth: number; height: number; words: string; colours?: number }
export interface ObjectGroup { id: string; name: string; items: CatalogObject[] }
type Row = [id: string, name: string, length: number, depth: number, height: number, words?: string, extra?: { colours?: number }]
const G = (id: string, name: string, rows: Row[]): ObjectGroup => ({ id, name, items: rows.map(([rid, rname, length, depth, height, words = '', extra = {}]) => ({ id: rid, name: rname, group: id, length, depth, height, words, ...extra })) })

export const OBJECT_GROUPS: ObjectGroup[] = [
  G('market', 'Market', [
    ['stall', 'Market stall', 10, 7, 8, 'shop awning trader booth', { colours: 5 }], ['long-stall', 'Long stall', 20, 7, 8, 'shop awning trader booth', { colours: 5 }],
    ['tent', 'Tent', 14, 14, 11, 'pavilion camp', { colours: 5 }], ['market-cross', 'Market cross', 12, 12, 16, 'monument stone'],
    ['wagon', 'Wagon', 15, 7, 6, 'cart covered caravan'], ['handcart', 'Handcart', 9, 5, 3, 'barrow cart'], ['crates', 'Crates', 6, 6, 5, 'boxes goods cargo'],
    ['barrels', 'Barrels', 6, 6, 3, 'casks ale'], ['sacks', 'Sacks', 5, 4, 2, 'grain flour bags'], ['stage', 'Stage', 18, 12, 4, 'platform players theatre auction'],
  ]),
  G('street', 'Street', [
    ['lamp', 'Lamp post', 3, 3, 10, 'light lantern'], ['signpost', 'Signpost', 4, 3, 8, 'directions road sign'], ['notice-board', 'Notice board', 7, 2, 7, 'jobs bounty quests'],
    ['fountain', 'Fountain', 18, 18, 9, 'water square'], ['bench', 'Bench', 6, 2, 2, 'seat'], ['stocks', 'Stocks', 7, 4, 5, 'pillory punishment'],
    ['gallows', 'Gallows', 12, 8, 14, 'hanging punishment'], ['milestone', 'Milestone', 2, 2, 3, 'marker distance'], ['steps', 'Stone steps', 14, 8, 2, 'stairs'],
  ]),
  G('yard', 'Yard', [
    ['well', 'Well', 7, 7, 7, 'water bucket'], ['washing-line', 'Washing line', 16, 3, 6, 'laundry clothes'], ['woodpile', 'Woodpile', 9, 4, 4, 'logs firewood'],
    ['chopping-block', 'Chopping block', 5, 4, 2, 'axe wood'], ['anvil', 'Anvil and forge', 9, 7, 4, 'smith blacksmith'], ['oven', 'Bread oven', 8, 8, 7, 'baker kiln'],
    ['vat', 'Tanning vat', 9, 9, 2, 'dye tannery'], ['dovecote', 'Dovecote', 9, 9, 16, 'birds pigeons'], ['midden', 'Dung heap', 9, 7, 3, 'muck compost rubbish refuse garbage'],
  ]),
  G('farm', 'Farm', [
    ['haystack', 'Haystack', 11, 11, 10, 'straw hay'], ['trough', 'Trough', 8, 3, 2, 'water animals horse cow cattle'], ['coop', 'Chicken coop', 9, 6, 6, 'hens birds'],
    ['pigsty', 'Pigsty', 18, 13, 5, 'pigs pen'], ['sheepfold', 'Sheepfold', 24, 18, 4, 'sheep pen'], ['scarecrow', 'Scarecrow', 5, 2, 7, 'field'],
    ['plough', 'Plough', 9, 4, 3, 'plow tool'], ['beehives', 'Beehives', 12, 4, 4, 'bees honey'],
  ]),
  G('waterside', 'Waterside', [
    ['rowing-boat', 'Rowing boat', 13, 5, 2, 'dinghy'], ['fishing-boat', 'Fishing boat', 24, 9, 14, 'sail mast'], ['barge', 'Barge', 42, 13, 6, 'river cargo ship'],
    ['landing', 'Landing stage', 26, 8, 3, 'jetty pier dock'], ['crane', 'Quay crane', 26, 8, 22, 'dock lift cargo'], ['mooring', 'Mooring posts', 14, 2, 3, 'bollards'],
    ['fish-racks', 'Fish racks', 12, 6, 6, 'drying nets'], ['weir', 'Weir', 40, 6, 1, 'dam sill'], ['water-wheel', 'Water wheel', 20, 6, 18, 'mill'],
  ]),
  G('defence', 'Defence', [
    ['watchtower', 'Watchtower', 14, 14, 28, 'guard lookout'], ['gatehouse', 'Gatehouse', 34, 20, 26, 'gate wall town'], ['wall-tower', 'Wall tower', 20, 20, 26, 'round turret'],
    ['barricade', 'Barricade', 14, 4, 4, 'spikes blockade'], ['ballista', 'Ballista', 11, 9, 5, 'siege weapon cannon catapult'], ['brazier', 'Brazier', 4, 4, 4, 'fire light torch'],
    ['dummies', 'Training dummies', 12, 5, 6, 'practice guards'], ['sentry-box', 'Sentry box', 5, 5, 9, 'guard'],
  ]),
  G('holy', 'Holy and ruin', [
    ['stone-circle', 'Stone circle', 34, 34, 7, 'henge standing stones'], ['standing-stone', 'Standing stone', 5, 3, 10, 'menhir'], ['altar', 'Altar', 9, 5, 4, 'shrine'],
    ['shrine', 'Wayside shrine', 6, 6, 10, 'lantern'], ['graves', 'Graves', 20, 14, 3, 'cemetery tombstones churchyard corpse dead body burial'], ['statue', 'Statue', 8, 8, 14, 'monument hero'],
    ['ruined-wall', 'Ruined wall', 24, 5, 7, 'broken stones'], ['rubble', 'Rubble', 12, 9, 2, 'stones debris'],
  ]),
  G('trees', 'Trees', [
    ['oak', 'Broadleaf tree', 20, 20, 18, 'oak leaf'], ['pine', 'Conifer', 18, 18, 26, 'pine fir'], ['apple', 'Fruit tree', 13, 13, 12, 'apple orchard'], ['willow', 'Willow', 24, 24, 17, 'river'],
    ['bush', 'Bush', 6, 6, 4, 'shrub'], ['flowers', 'Flower bed', 10, 4, 1, 'garden'], ['stump', 'Tree stump', 4, 4, 1.5, 'cut'], ['log', 'Fallen log', 14, 3, 2.5, 'trunk'],
  ]),
]
export const OBJECTS: Record<ObjectKind, CatalogObject> = Object.fromEntries(OBJECT_GROUPS.flatMap((g) => g.items.map((o) => [o.id, o])))
/** Rows whose name, group or words contain every word typed. An empty search finds everything. */
export function findObjects(text: string): ObjectGroup[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  return OBJECT_GROUPS.map((g) => ({ ...g, items: g.items.filter((o) => { const hay = (o.name + ' ' + g.name + ' ' + o.words).toLowerCase(); return words.every((w) => hay.includes(w)) }) })).filter((g) => g.items.length)
}
