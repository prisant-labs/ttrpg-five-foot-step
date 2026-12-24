// Names for a new town, its streets, its inns and its water. The word lists were written for this app. They are not taken from any published adventure.
import { stream } from '../core/geometry'
import type { ReasonId, WaterId } from './options'

export const TOWN_FIRST = ['Alder', 'Amber', 'Barley', 'Burnet', 'Birch', 'Bramble', 'Briar', 'Brindle', 'Cinder', 'Clover', 'Cobble', 'Cress', 'Dapple', 'Dunnock', 'Elver', 'Fallow', 'Fennel', 'Finch', 'Gannet', 'Garn', 'Gorse', 'Hazel', 'Heron', 'Hollin', 'Kestle', 'Lantern', 'Linnet', 'Mallow', 'Marl', 'Nettle', 'Oat', 'Osier', 'Otter', 'Pebble', 'Plover', 'Quill', 'Reed', 'Rowan', 'Sedge', 'Sorrel', 'Sparrow', 'Tallow', 'Tansy', 'Teasel', 'Thistle', 'Thrush', 'Umber', 'Wicker', 'Withy', 'Wren', 'Yarrow']
export const TOWN_LAST = {
  crossing: ['ford', 'bridge', 'way', 'cross'], harbour: ['haven', 'quay', 'staithe', 'strand'], mine: ['delf', 'pits', 'scar', 'lode'], market: ['stow', 'market', 'fair', 'stead'], mill: ['mill', 'weir', 'race', 'grist'],
  any: ['ley', 'wick', 'ham', 'thorpe', 'den', 'combe', 'worth', 'ton'],
}
export const INN_FIRST = ['Lopsided', 'Merry', 'Patient', 'Speckled', 'Tin', 'Drowsy', 'Last', 'Painted', 'Hollow', 'Salted', 'Honest', 'Windy', 'Quiet', 'Barefoot', 'Borrowed', 'Singing', 'Second', 'Thrifty', 'Copper', 'Wandering', 'Upturned', 'Mended', 'Lucky', 'Dusty', 'Early', 'Blue', 'Stubborn', 'Whistling', 'Spare', 'Warm']
export const INN_LAST = ['Heron', 'Ladle', 'Badger', 'Lantern', 'Goose', 'Plough', 'Kettle', 'Hare', 'Barrel', 'Wheel', 'Magpie', 'Candle', 'Otter', 'Boot', 'Bell', 'Pike', 'Ram', 'Thimble', 'Spoon', 'Mitten', 'Anchor', 'Acorn', 'Teapot', 'Ferret', 'Pear', 'Hatbox', 'Trout', 'Hedgehog', 'Button', 'Bellows', 'Moth', 'Turnip', 'Oar', 'Chimney']
export const FAMILY = ['Abbery', 'Bracken', 'Cobb', 'Dunnage', 'Ellery', 'Fenn', 'Gudgeon', 'Harrow', 'Inskip', 'Jessamy', 'Kell', 'Marrow', 'Nettleton', 'Orrick', 'Pellow', 'Quince', 'Rudge', 'Sallow', 'Tibbet', 'Vane', 'Wickett', 'Yarde', 'Ashlock', 'Birdsall', 'Cattermole', 'Dabney', 'Eddowes', 'Fairweather', 'Garland', 'Hobday', 'Ivery', 'Jolliffe', 'Kettlewell', 'Lovage', 'Mudge', 'Norrish', 'Oakshott', 'Peasgood', 'Quillan', 'Redfern', 'Scattergood', 'Trewin', 'Underhay', 'Varley', 'Whitlock', 'Yelland', 'Applegarth', 'Bodkin', 'Clewer', 'Drinkwater', 'Eastlake', 'Follett', 'Goodenough', 'Hathersage', 'Larkin', 'Maddock', 'Penhale', 'Rainbird', 'Strangward', 'Thackeray']
const TRADES = ['Bakery', 'Chandlery', 'Cooperage', 'Apothecary', 'Saddlery', 'Pottery', 'Dry Goods', 'Cloth Hall', 'Butchery', 'Hat Shop', 'Cheese Shop', 'Bootmaker', 'Bookbinder', 'Ropes and Nets', 'Seeds and Tools', 'Weaving Shed', 'Dye House', 'Glassware', 'Brewhouse', 'Fish Stall', 'Clocks and Locks', 'Candles', 'Baskets', 'Tannery', 'Spices']
export const RIVERS = ['Ashel', 'Brannow', 'Caldrill', 'Dorrin', 'Elvet', 'Fenna', 'Garrow', 'Hethe', 'Iskel', 'Kellin', 'Lornet', 'Merrow', 'Orrin', 'Pellin', 'Quennet', 'Sarnel', 'Tamsel', 'Ulver', 'Wennet', 'Yarl']
const BROOKS = ['Cow', 'Cress', 'Otter', 'Tansy', 'Fuller\'s', 'Chalk', 'Minnow', 'Dipper', 'Black', 'Pebble', 'Watercress', 'Withy']
const SEAS = ['Grey Sound', 'Kelp Bay', 'Lantern Bay', 'Cormorant Sound', 'Pilot\'s Water', 'Gull Roads', 'Slate Bay', 'Herring Sound']
const PONDS = ['Goose Pond', 'Duck Pond', 'The Horse Pond', 'Frog Pond', 'The Dew Pond', 'Lily Pond'], LAKES = ['Teal', 'Bittern', 'Coot', 'Grebe', 'Swan', 'Curlew']
const STREETS = ['Candle', 'Cooper\'s', 'Weaver\'s', 'Glover\'s', 'Tinker\'s', 'Rope', 'Pump', 'Goose', 'Back', 'Narrow', 'Crooked', 'Fiddler\'s', 'Lantern', 'Honey', 'Malt', 'Salt', 'Chandler\'s', 'Potter\'s', 'Cobbler\'s', 'Bell', 'Needle', 'Apple', 'Ladder', 'Kiln', 'Tallow', 'Button', 'Thatcher\'s', 'Lamb', 'Well', 'Pepper']
const FARM_LANES = ['Cow', 'Barley', 'Long', 'Plough', 'Sheep', 'Hedge', 'Drover\'s', 'Oxen', 'Harrow', 'Clay', 'Rookery', 'Furlong', 'Hay', 'Acre', 'Turnip', 'Bramble']
const BANKS = ['Water', 'Eel', 'Ferry', 'Bank', 'Punt']
const HILLS = ['Watch', 'Raven', 'Beacon', 'Harper\'s', 'Cairn', 'Windy', 'Old Queen\'s', 'Lookout'], ENDS = ['Lane', 'Lane', 'Lane', 'Row', 'Walk']
const TEMPLES = ['Temple of the Dawn', 'Temple of the Harvest', 'Temple of the Quiet Stars', 'Temple of the Hearth', 'Temple of the Open Road', 'Temple of the Rain', 'Shrine of the Two Candles', 'House of the Long Night', 'The White Chapel', 'The Bell House', 'Chapel of the Lost Sheep', 'Temple of the First Seed', 'The Old Chantry', 'House of Small Mercies', 'Temple of the Turning Year', 'Chapel of the Lamp', 'Temple of the Tall Grass', 'The Wayfarers\' Chapel'], SQUARES = ['Market Square', 'Market Square', 'The Cornmarket', 'Cross Place', 'Fountain Square', 'The Shambles', 'Old Market', 'Pedlars\' Square', 'Goose Fair'], GREENS = ['The Green', 'The Green', 'Goose Green', 'Maypole Green', 'The Common', 'Well Green', 'Shepherds\' Green', 'Upper Green'], METALS = ['Copper', 'Tin', 'Lead', 'Iron', 'Silver']

export interface Namer {
  town: string; river(): string; brook(): string; sea(): string; pond(): string; lake(): string; inn(): string; shop(): string; smithy(): string; mill(): string; farm(): string; temple(): string; square(): string; highStreet(): string; green(): string
  street(): string; farmLane(): string; awayRoad(): string; bridgeLane(): string; hill(): string; mine(): string
  /** Gives back a road name that is not drawn from a list, and keeps its first word from every later lane and street. */
  known(name?: string): string
}
/** The New town window shows the towns of one word side by side, as `bramble 1`, `bramble 2` and so on, and no two of them may have one name. A town cannot see its neighbours,
 *  so each word lays the first halves of the names in an order of its own, and the number says which one is this town's. That gives as many towns in a row as there are first
 *  halves. The round after that has other second halves. A seed without a number has no neighbours and gets nothing here. Of a very long number
 *  only the last digits count, because the whole of it would be too large to count with. */
function turnOf(seed: string): { first: string; round: number; ends: ReturnType<typeof stream> } | null {
  const [, word, number] = /^(.*\D)(\d+)$/s.exec(seed) ?? []; if (!number) return null
  const r = stream(`${word}/name/town order`), order = TOWN_FIRST.slice(), n = Number(number.slice(-12)); for (let i = order.length - 1; i > 0; i--) { const j = r.int(0, i); [order[i], order[j]] = [order[j], order[i]] }
  const first = order[n % order.length]; return { first, round: Math.floor(n / order.length), ends: stream(`${word}/name/town end/${first}`) }
}
/** All the names of one town. No name is given twice. */
export function makeNamer(seed: string, reason: ReasonId, water: WaterId): Namer {
  const used = new Set<string>(), q = (what: string) => stream(`${seed}/name/${what}`), streams = new Map<string, ReturnType<typeof stream>>()
  const roll = (what: string) => { let s = streams.get(what); if (!s) streams.set(what, s = q(what)); return s }
  /** Tries again until the name is new, and lets a name come twice only when the list has run out. */
  const fresh = (what: string, make: (r: ReturnType<typeof stream>) => string): string => { const r = roll(what); let n = ''; for (let i = 0; i < 40; i++) { n = make(r); if (!used.has(n)) break } used.add(n); return n }
  /** The same, and no word of the list comes back in another name of the town: not two shops of one trade, nor a Second Spoon beside a Second Plough. */
  const words = new Set<string>(), apart = (what: string, make: (r: ReturnType<typeof stream>) => [string, string[]]): string => { const r = roll(what); let n: [string, string[]] = ['', []]; for (let i = 0; i < 60; i++) { n = make(r); if (!used.has(n[0]) && !n[1].some((w) => words.has(w))) break } used.add(n[0]); for (const w of n[1]) words.add(w); return n[0] }
  const joined = (first: string, last: string, r: ReturnType<typeof stream>) => last === 'market' ? first + ' Market' : first[first.length - 1] === last[0] && last !== 'ton' ? first + r.pick(['ton', 'wick']) : first + last, place = (r: ReturnType<typeof stream>, ends: string[]): [name: string, first: string] => { const last = r.pick(ends), first = r.pick(TOWN_FIRST); return [joined(first, last, r), first] }
  const ends = r0(roll('town')) < .62 ? TOWN_LAST[reason].filter((e) => !(e === 'bridge' || e === 'ford' || e === 'weir' || e === 'race') || water === 'river') : TOWN_LAST.any, turn = turnOf(seed); let own = turn?.first ?? ''; const town = fresh('town', (r) => { if (!turn) { const [name, first] = place(r, ends); own = first; return name } return joined(turn.first, ends[(turn.ends.int(0, ends.length - 1) + turn.round) % ends.length], turn.ends) })
  // nobody can tell Rope Lane from Rope Row, or the Umberley Road from the Umberwick Road, so no two roads of any kind begin with one word, and no road begins like the town itself
  words.add('road ' + own); const lane = (what: string, make: (r: ReturnType<typeof stream>) => [word: string, end: string]) => apart(what, (r) => { const [w, end] = make(r); return [`${w} ${end}`, ['lane ' + w]] })
  const family = (what: string, make: (n: string) => string) => apart(what, (r) => { const f = r.pick(FAMILY); return [make(f + '\'s'), [f]] })
  return {
    town, river: () => fresh('river', (r) => 'River ' + r.pick(RIVERS)), brook: () => fresh('brook', (r) => r.pick(BROOKS) + (r() < .7 ? ' Brook' : ' Beck')), sea: () => fresh('sea', (r) => r.pick(SEAS)), pond: () => fresh('pond', (r) => r.pick(PONDS)), lake: () => fresh('lake', (r) => r.pick(LAKES) + r.pick([' Mere', ' Water'])),
    inn: () => apart('inn', (r) => { const a = r.pick(INN_LAST), b = r() < .3 ? r.pick(INN_LAST) : ''; if (b && b !== a) return [`The ${a} & ${b}`, [a, b]]; const f = r.pick(INN_FIRST); return [`The ${f} ${a}`, [f, a]] }), shop: () => apart('shop', (r) => { const f = r.pick(FAMILY), t = r.pick(TRADES); return [`${f}'s ${t}`, [f, t]] }),
    smithy: () => family('smithy', (n) => n + ' Smithy'), mill: () => family('mill', (n) => n + ' Mill'), farm: () => family('farm', (n) => n + ' Farm'), temple: () => fresh('temple', (r) => r.pick(TEMPLES)), highStreet: () => lane('high', (r) => [r.pick(['High', 'High', 'Fore', 'Long', 'Old', 'Broad']), 'Street']), square: () => fresh('square', (r) => r.pick(SQUARES)), green: () => fresh('green', (r) => r.pick(GREENS)),
    street: () => lane('street', (r) => [r.pick(STREETS), r.pick(ENDS)]), farmLane: () => lane('farm-lane', (r) => [r.pick(FARM_LANES), 'Lane']), awayRoad: () => apart('away', (r) => { const [name, first] = place(r, TOWN_LAST.any); return [name + ' Road', ['road ' + first]] }), 
    // the lane over the second bridge, where the main road is Bridge Street already
    bridgeLane: () => lane('bridge', (r) => [words.has('lane Bridge') ? r.pick(BANKS) : 'Bridge', 'Lane']), known: (name = '') => { words.add('lane ' + name.split(' ')[0]); return name }, hill: () => fresh('hill', (r) => r.pick(HILLS)), mine: () => fresh('mine', (r) => `${r.pick(['Old', 'Deep', 'Long', 'Upper'])} ${r.pick(METALS)} Mine`),
  }
}
const r0 = (r: ReturnType<typeof stream>) => r()
