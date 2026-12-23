// Names for a new town, its streets, its inns and its water. The word lists were written for this app. They are not taken from any published adventure.
import { stream } from '../core/geometry'
import type { ReasonId, WaterId } from './options'

export const TOWN_FIRST = ['Alder', 'Amber', 'Barley', 'Barrow', 'Birch', 'Bramble', 'Briar', 'Brindle', 'Cinder', 'Clover', 'Cobble', 'Cress', 'Dapple', 'Dunnock', 'Elver', 'Fallow', 'Fennel', 'Finch', 'Gannet', 'Garn', 'Gorse', 'Hazel', 'Heron', 'Hollin', 'Kestle', 'Lantern', 'Linnet', 'Mallow', 'Marl', 'Nettle', 'Oat', 'Osier', 'Otter', 'Pebble', 'Plover', 'Quill', 'Reed', 'Rowan', 'Sedge', 'Sorrel', 'Sparrow', 'Tallow', 'Tansy', 'Teasel', 'Thistle', 'Thrush', 'Umber', 'Wicker', 'Withy', 'Wren', 'Yarrow']
export const TOWN_LAST = {
  crossing: ['ford', 'bridge', 'way', 'cross'], harbour: ['haven', 'quay', 'staithe', 'strand'], mine: ['delf', 'pits', 'scar', 'lode'], market: ['stow', 'market', 'fair', 'stead'], mill: ['mill', 'weir', 'race', 'grist'],
  any: ['ley', 'wick', 'ham', 'thorpe', 'den', 'combe', 'worth', 'ton'],
}
export const INN_FIRST = ['Crooked', 'Merry', 'Patient', 'Speckled', 'Tin', 'Drowsy', 'Last', 'Painted', 'Hollow', 'Salted', 'Honest', 'Windy', 'Quiet', 'Barefoot', 'Borrowed', 'Singing', 'Second', 'Thrifty']
export const INN_LAST = ['Heron', 'Ladle', 'Badger', 'Lantern', 'Goose', 'Plough', 'Kettle', 'Hare', 'Barrel', 'Wheel', 'Magpie', 'Candle', 'Otter', 'Boot', 'Bell', 'Pike', 'Ram', 'Thimble', 'Spoon', 'Mitten']
export const FAMILY = ['Abbery', 'Bracken', 'Cobb', 'Dunnage', 'Ellery', 'Fenn', 'Gudgeon', 'Harrow', 'Inskip', 'Jessamy', 'Kell', 'Marrow', 'Nettleton', 'Orrick', 'Pellow', 'Quince', 'Rudge', 'Sallow', 'Tibbet', 'Vane', 'Wickett', 'Yarde']
const TRADES = ['Bakery', 'Chandlery', 'Cooperage', 'Apothecary', 'Saddlery', 'Pottery', 'Dry Goods', 'Cloth Hall', 'Butchery', 'Hat Shop', 'Cheese Shop', 'Bootmaker', 'Bookbinder', 'Ropes and Nets', 'Seeds and Tools']
export const RIVERS = ['Ashel', 'Brannow', 'Caldrill', 'Dorrin', 'Elvet', 'Fenna', 'Garrow', 'Hethe', 'Iskel', 'Kellin', 'Lornet', 'Merrow', 'Orrin', 'Pellin', 'Quennet', 'Sarnel', 'Tamsel', 'Ulver', 'Wennet', 'Yarl']
const BROOKS = ['Cow', 'Cress', 'Otter', 'Tansy', 'Fuller\'s', 'Chalk', 'Minnow', 'Dipper', 'Black', 'Pebble', 'Watercress', 'Withy']
const SEAS = ['Grey Sound', 'Kelp Bay', 'Lantern Bay', 'Cormorant Sound', 'Pilot\'s Water', 'Gull Roads', 'Slate Bay', 'Herring Sound']
const PONDS = ['Goose Pond', 'Duck Pond', 'The Horse Pond', 'Frog Pond', 'The Dew Pond', 'Lily Pond'], LAKES = ['Teal', 'Bittern', 'Coot', 'Grebe', 'Swan', 'Curlew']
const STREETS = ['Candle', 'Cooper\'s', 'Weaver\'s', 'Glover\'s', 'Tinker\'s', 'Rope', 'Pump', 'Goose', 'Back', 'Narrow', 'Crooked', 'Fiddler\'s', 'Lantern', 'Honey', 'Malt', 'Salt', 'Chandler\'s', 'Potter\'s', 'Cobbler\'s', 'Bell', 'Needle', 'Apple', 'Ladder', 'Kiln', 'Tallow', 'Button', 'Thatcher\'s', 'Lamb', 'Well', 'Pepper']
const FARM_LANES = ['Cow', 'Barley', 'Long', 'Plough', 'Sheep', 'Hedge', 'Drover\'s', 'Oxen', 'Harrow', 'Clay', 'Rookery', 'Furlong', 'Hay', 'Acre', 'Turnip', 'Bramble']
const HILLS = ['Watch', 'Raven', 'Beacon', 'Harper\'s', 'Cairn', 'Windy', 'Old Queen\'s', 'Lookout'], ENDS = ['Lane', 'Lane', 'Lane', 'Row', 'Walk']
const TEMPLES = ['Temple of the Dawn', 'Temple of the Harvest', 'Temple of the Quiet Stars', 'Temple of the Hearth', 'Temple of the Open Road', 'Temple of the Rain'], METALS = ['Copper', 'Tin', 'Lead', 'Iron', 'Silver']

export interface Namer {
  town: string; river(): string; brook(): string; sea(): string; pond(): string; lake(): string; inn(): string; shop(): string; smithy(): string; mill(): string; farm(): string; temple(): string
  street(): string; farmLane(): string; awayRoad(): string; hill(): string; mine(): string
}
/** All the names of one town. No name is given twice. */
export function makeNamer(seed: string, reason: ReasonId, water: WaterId): Namer {
  const used = new Set<string>(), q = (what: string) => stream(`${seed}/name/${what}`), streams = new Map<string, ReturnType<typeof stream>>()
  const roll = (what: string) => { let s = streams.get(what); if (!s) streams.set(what, s = q(what)); return s }
  /** Tries again until the name is new, and lets a name come twice only when the list has run out. */
  const fresh = (what: string, make: (r: ReturnType<typeof stream>) => string): string => { const r = roll(what); let n = ''; for (let i = 0; i < 40; i++) { n = make(r); if (!used.has(n)) break } used.add(n); return n }
  const place = (r: ReturnType<typeof stream>, ends: string[]) => { const last = r.pick(ends), first = r.pick(TOWN_FIRST); return last === 'market' ? first + ' Market' : first[first.length - 1] === last[0] && last !== 'ton' ? first + r.pick(['ton', 'wick']) : first + last }
  const ends = r0(roll('town')) < .62 ? TOWN_LAST[reason].filter((e) => !(e === 'bridge' || e === 'ford' || e === 'weir' || e === 'race') || water === 'river') : TOWN_LAST.any, town = fresh('town', (r) => place(r, ends))
  const family = (what: string, make: (n: string) => string) => fresh(what, (r) => make(r.pick(FAMILY) + '\'s'))
  return {
    town, river: () => fresh('river', (r) => 'River ' + r.pick(RIVERS)), brook: () => fresh('brook', (r) => r.pick(BROOKS) + (r() < .7 ? ' Brook' : ' Beck')), sea: () => fresh('sea', (r) => r.pick(SEAS)), pond: () => fresh('pond', (r) => r.pick(PONDS)), lake: () => fresh('lake', (r) => r.pick(LAKES) + r.pick([' Mere', ' Water'])),
    inn: () => fresh('inn', (r) => r() < .3 ? pair(r) : `The ${r.pick(INN_FIRST)} ${r.pick(INN_LAST)}`), shop: () => fresh('shop', (r) => `${r.pick(FAMILY)}'s ${r.pick(TRADES)}`),
    smithy: () => family('smithy', (n) => n + ' Smithy'), mill: () => family('mill', (n) => n + ' Mill'), farm: () => family('farm', (n) => n + ' Farm'), temple: () => fresh('temple', (r) => r.pick(TEMPLES)),
    street: () => fresh('street', (r) => `${r.pick(STREETS)} ${r.pick(ENDS)}`), farmLane: () => fresh('farm-lane', (r) => `${r.pick(FARM_LANES)} Lane`), awayRoad: () => fresh('away', (r) => place(r, TOWN_LAST.any) + ' Road'), hill: () => fresh('hill', (r) => r.pick(HILLS)), mine: () => fresh('mine', (r) => `${r.pick(['Old', 'Deep', 'Long', 'Upper'])} ${r.pick(METALS)} Mine`),
  }
}
const r0 = (r: ReturnType<typeof stream>) => r()
/** Two different words from the inn list. */
const pair = (r: ReturnType<typeof stream>) => { const i = r.int(0, INN_LAST.length - 1), k = (i + r.int(1, INN_LAST.length - 1)) % INN_LAST.length; return `The ${INN_LAST[i]} & ${INN_LAST[k]}` }
