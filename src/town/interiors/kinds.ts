// What each kind of building is inside, as rows of data: how its floors are divided, what they are made of, and what stands in the yard.
import { alongHallway, gallery, turret, withMain } from './rooms'
import type { HallwaySpec, MainSpec } from './rooms'
import type { Area, Box } from './plan'
import type { BuildingKind } from '../core'
import type { Stream } from '../core/geometry'

export interface KindSpec {
  /** The setting of the battle map: the colours, the walls in first person and the light. */
  setting: string
  floor: string; upper: string
  /** The front door. */ door: 'wood' | 'double' | 'iron' | 'archway'
  /** The way up. A stair needs more room than a ladder, and where it finds none a ladder takes its place. */ way: 'stairs' | 'ladder' | 'spiral'
  /** The kind of window, and about how many squares of wall there are to each. */ window: null | 'slit' | 'stained'; every: number
  ground(b: Box, q: Stream): Area[]
  /** A floor above the ground floor: `i` counts from 1, and `top` is the highest. */ above(b: Box, ground: Area[], i: number, top: number, q: Stream): Area[]
  /** What is underfoot in the yard and on the way past the door, and what stands there. */ yard: { base: string; way: string; things: string }
}
const main = (s: MainSpec) => (b: Box, q: Stream) => withMain(b, s, q)
const hallway = (s: HallwaySpec) => (b: Box, ground: Area[], _i: number, _top: number, q: Stream) => alongHallway(b, s, ground[0].boxes[0], q)
const same = (s: MainSpec) => (b: Box, _ground: Area[], _i: number, _top: number, q: Stream) => withMain(b, s, q)

const HOME = hallway({ hall: 'landing', rooms: ['bedroom', 'children', 'study', 'bedroom', 'store', 'bedroom', 'bedroom'], more: ['study', 'bedroom', 'parlour', 'children', 'bedroom', 'store'], want: 3.4, alone: 'chamber' })
const TOWER = ['armoury', 'barracks', 'captain', 'study']
const GARDEN = 'flowers; flowers by:flowers; bench odds:0.6; barrel odds:0.7; bush loose; bush loose; tree loose; log loose odds:0.5; bush loose'

export const KINDS: Record<BuildingKind, KindSpec> = {
  cottage: { setting: 'town', floor: 'wood_planks', upper: 'wood_planks', door: 'wood', way: 'ladder', window: null, every: 3, above: HOME, yard: { base: 'grass', way: 'dirt', things: 'stump; ' + GARDEN },
    ground: main({ main: 'living', alone: 'cottage', others: ['bedroom', 'pantry', 'children', 'workroom', 'bedroom'], more: ['store', 'study', 'bedroom', 'parlour', 'children', 'bedroom'], share: .6, small: 24 }) },
  house: { setting: 'town', floor: 'wood_planks', upper: 'wood_planks', door: 'wood', way: 'stairs', window: null, every: 3, above: HOME, yard: { base: 'grass', way: 'cobblestone', things: GARDEN + '; street_lamp loose front' },
    ground: main({ main: 'living', others: ['kitchen', 'pantry', 'study', 'parlour', 'store', 'workroom'], more: ['bedroom', 'parlour', 'children', 'store', 'bedroom', 'study'], share: .6, small: 16 }) },
  shop: { setting: 'village', floor: 'wood_planks', upper: 'wood_planks', door: 'wood', way: 'stairs', window: null, every: 2.5, yard: { base: 'gravel', way: 'cobblestone', things: 'signpost near front; crate; barrel by:crate; market_stall loose min:80; bench; crate; street_lamp loose front; bush loose' },
    ground: main({ main: 'shop', others: ['backroom', 'store', 'workroom', 'store'], more: ['study', 'workroom', 'pantry', 'bedroom', 'store'], share: .62, small: 15 }), above: hallway({ hall: 'landing', rooms: ['bedroom', 'parlour', 'store', 'children', 'bedroom'], more: ['study', 'bedroom', 'store', 'children', 'bedroom'], want: 3.4, alone: 'chamber' }) },
  inn: { setting: 'town', floor: 'wood_planks', upper: 'wood_planks', door: 'double', way: 'stairs', window: null, every: 3, yard: { base: 'dirt', way: 'cobblestone', things: 'signpost near front; hitching_post front; trough by:hitching_post; bench; barrel; barrel by:barrel; hay_bale; cart loose min:90; street_lamp loose front; bush loose; tree loose' },
    ground: main({ main: 'common', others: ['kitchen', 'pantry', 'private', 'store', 'private'], more: ['guest', 'guest', 'store', 'guest', 'private', 'guest', 'workroom'], share: .66, most: [14, 10], small: 18 }), above: hallway({ hall: 'landing', rooms: ['guest'], want: 3, alone: 'dormitory' }) },
  tavern: { setting: 'town', floor: 'wood_planks', upper: 'wood_planks', door: 'wood', way: 'stairs', window: null, every: 3, yard: { base: 'dirt', way: 'cobblestone', things: 'signpost near front; bench; barrel; barrel by:barrel; crate by:barrel; hitching_post front; street_lamp loose front; bush loose; bush loose' },
    ground: main({ main: 'bar', others: ['kitchen', 'pantry', 'private', 'store'], more: ['guest', 'private', 'bedroom', 'guest', 'store', 'workroom'], share: .66, most: [14, 10], small: 18 }), above: hallway({ hall: 'landing', rooms: ['guest', 'guest', 'bedroom', 'store', 'guest', 'guest'], want: 3, alone: 'chamber' }) },
  hall: { setting: 'castle', floor: 'stone', upper: 'wood_planks', door: 'double', way: 'stairs', window: null, every: 3, yard: { base: 'gravel', way: 'cobblestone', things: 'banner near front; banner near front; bench; bench; statue loose; street_lamp loose front; street_lamp loose front; tree loose; tree loose; bush loose' },
    ground: main({ main: 'hall', others: ['kitchen', 'store', 'council', 'pantry', 'store'], more: ['study', 'guest', 'armoury', 'parlour', 'bedroom', 'store', 'workroom', 'guest'], share: .7, most: [18, 12], small: 20 }),
    above: (b, ground, i, _top, q) => (i === 1 && gallery(ground, 'gallery', ['solar', 'council', 'study', 'store'], ['bedroom', 'guest', 'study', 'parlour', 'store'])) || alongHallway(b, { hall: 'landing', rooms: ['solar', 'council', 'study', 'bedroom', 'store'], more: ['bedroom', 'guest', 'study', 'parlour', 'store'], want: 4, alone: 'solar' }, ground[0].boxes[0], q) },
  temple: { setting: 'temple', floor: 'marble', upper: 'wood_planks', door: 'double', way: 'stairs', window: 'stained', every: 3, yard: { base: 'grass', way: 'cobblestone', things: 'gravestone loose; gravestone loose; gravestone loose; gravestone loose; gravestone loose min:70; gravestone loose min:70; tree loose; tree loose; flowers; flowers; bench; street_lamp loose front' },
    ground: main({ main: 'nave', others: ['vestry', 'cell', 'study', 'cell'], more: ['cell', 'store', 'cell', 'dormitory', 'study', 'cell'], share: .74, most: [16, 20], small: 30 }),
    above: (b, ground, i, top) => (i === 1 && gallery(ground, 'gallery', ['study', 'cell', 'store'], ['cell', 'study', 'cell', 'dormitory', 'store'])) || (i === 1 ? [{ role: top === 1 ? 'belfry' : 'ringing', boxes: [b] }] : turret(b, i === top ? 'belfry' : 'ringing')) },
  smithy: { setting: 'village', floor: 'stone', upper: 'wood_planks', door: 'double', way: 'ladder', window: null, every: 3, above: HOME, yard: { base: 'dirt', way: 'dirt', things: 'signpost near front; ore_pile label:Coal; ore_pile by:ore_pile; hitching_post front; trough; crate; barrel; log loose; stump loose; bush loose' },
    ground: main({ main: 'forge', others: ['store', 'bedroom', 'workroom', 'store'], more: ['armoury', 'bedroom', 'store', 'workroom'], share: .66, small: 24 }) },
  mill: { setting: 'village', floor: 'wood_planks', upper: 'wood_planks', door: 'double', way: 'ladder', window: null, every: 4, yard: { base: 'grass', way: 'dirt', things: 'sacks near front; sacks by:sacks; crate; barrel; cart loose; bush loose; bush loose; tree loose; log loose' },
    ground: main({ main: 'millfloor', others: ['store', 'chamber', 'store'], more: ['grainloft', 'workroom', 'store', 'chamber'], share: .68, small: 30 }), above: (b, _g, i, top, q) => withMain(b, { main: i === 1 ? 'stones' : 'hoist', others: i === top ? ['grainloft'] : ['grainloft', 'store'], share: .6, small: 40 }, q) },
  barn: { setting: 'village', floor: 'dirt', upper: 'wood_planks', door: 'double', way: 'ladder', window: null, every: 5, yard: { base: 'grass', way: 'dirt', things: 'hay_bale; hay_bale by:hay_bale; trough; barrel; cart loose; log loose; bush loose; tree loose; stump loose' },
    ground: main({ main: 'barn', others: ['feed', 'tack', 'feed'], share: .78, most: [18, 14], small: 60, room: 8 }), above: same({ main: 'hayloft', others: ['store', 'hayloft'], share: .7, most: [18, 14], small: 80, room: 9 }) },
  granary: { setting: 'village', floor: 'wood_planks', upper: 'wood_planks', door: 'double', way: 'ladder', window: 'slit', every: 5, yard: { base: 'grass', way: 'dirt', things: 'sacks near front; sacks by:sacks; crate; crate by:crate; cart loose; barrel; bush loose; stump loose' },
    ground: main({ main: 'granary', others: ['store', 'grainloft'], share: .7, most: [14, 12], small: 50, room: 8 }), above: same({ main: 'grainloft', others: ['store', 'grainloft'], share: .7, most: [14, 12], small: 60, room: 8 }) },
  shed: { setting: 'village', floor: 'dirt', upper: 'wood_planks', door: 'wood', way: 'ladder', window: null, every: 5, yard: { base: 'grass', way: 'dirt', things: 'log loose; stump loose; barrel; bush loose; bush loose; flowers' },
    ground: main({ main: 'shed', others: ['store'], share: .7, most: [14, 12], small: 40, room: 8 }), above: same({ main: 'loft', others: ['store'], share: .7, most: [14, 12], small: 60, room: 8 }) },
  tower: { setting: 'castle', floor: 'stone', upper: 'stone', door: 'iron', way: 'spiral', window: 'slit', every: 3, yard: { base: 'grass', way: 'dirt', things: 'training_dummy loose; archery_target loose; weapon_rack; barrel; rocks loose; rocks loose; bush loose; tree loose' },
    ground: main({ main: 'guardroom', others: ['armoury', 'store', 'barracks', 'store'], more: ['barracks', 'study', 'store', 'kitchen', 'armoury'], share: .62, most: [9, 9], small: 50, room: 8 }),
    above: (b, _g, i, top, q) => withMain(b, { main: i === top ? 'captain' : TOWER[(i - 1) % TOWER.length], others: ['barracks', 'store', 'armoury'], more: ['study', 'barracks', 'store'], share: .62, most: [9, 9], small: 50, room: 8 }, q) },
  ruin: { setting: 'ruins', floor: 'stone', upper: 'stone', door: 'archway', way: 'ladder', window: null, every: 9, above: () => [], yard: { base: 'grass', way: 'dirt', things: 'rocks; rocks; rocks loose; boulder loose; bush loose; bush loose; dead_tree loose; tree loose; tree loose; brambles; brambles loose; log loose; bush loose' },
    ground: (b) => [{ role: 'ruin', boxes: [b] }] },
}

/** What a room is called in the game master's note on it. */
export const ROOM_NAMES: Record<string, string> = {
  cottage: 'One-room cottage', living: 'Living room', parlour: 'Parlor', bedroom: 'Bedroom', children: 'Children\u2019s room', chamber: 'Bedroom', study: 'Study', landing: 'Landing', passage: 'Passage', gallery: 'Gallery', common: 'Common room', bar: 'Taproom', private: 'Private dining room', guest: 'Guest room', dormitory: 'Shared sleeping room',
  kitchen: 'Kitchen', pantry: 'Pantry', store: 'Storeroom', shop: 'Shop floor', backroom: 'Back room', workroom: 'Workroom', forge: 'Forge', vestry: 'Vestry', cell: 'Priest\u2019s cell', council: 'Council room', solar: 'Master\u2019s chamber', belfry: 'Bell room', ringing: 'Ringing room', guardroom: 'Guardroom', barracks: 'Barracks', armoury: 'Armory',
  captain: 'Captain\u2019s room', lookout: 'Lookout', barn: 'Barn floor', tack: 'Tack room', feed: 'Feed store', hayloft: 'Hayloft', granary: 'Granary floor', grainloft: 'Grain loft', millfloor: 'Meal floor', stones: 'Millstone floor', hoist: 'Hoist loft', shed: 'Shed', loft: 'Loft', nave: 'Nave', hall: 'Great hall', ruin: 'Ruin',
}
