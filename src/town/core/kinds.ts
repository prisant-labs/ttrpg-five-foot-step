// What a town can be made of, as rows of data. Nothing here draws and nothing here knows about a screen.
// Every size is in feet.
import type { BuildingKind, BuildingUse, Crop, FieldEdge, Ground, ListName, RoadKind, Roof, StyleId, WallKind, WaterKind, WoodMix } from './types'


export interface RoadSpec { name: string; width: number; min: number; max: number; rank: number; surface: string; edge: string; note: string }
/** Roads, from the least to the greatest. `rank` says which surface covers which where two meet. */
export const ROADS: Record<RoadKind, RoadSpec> = {
  path: { name: 'Path', width: 5, min: 3, max: 9, rank: 0, surface: 'trodden earth', edge: 'none', note: 'Trodden earth, one person wide.' },
  lane: { name: 'Lane', width: 10, min: 7, max: 15, rank: 1, surface: 'packed earth with wheel ruts', edge: 'a dark verge', note: 'Packed earth with wheel ruts, one cart wide.' },
  highway: { name: 'Highway', width: 28, min: 20, max: 44, rank: 2, surface: 'broad gravel with two lines of ruts', edge: 'a row of set stones', note: 'Broad gravel edged with set stones, two wagons wide.' },
  street: { name: 'Street', width: 18, min: 12, max: 30, rank: 3, surface: 'cobbles', edge: 'a pale kerb', note: 'Cobbles between two kerbs.' },
}
export const ROAD_ORDER: RoadKind[] = ['path', 'lane', 'street', 'highway']

/** Water strokes. A stroke that closes on itself is a lake of any size. */
export const WATERS: Record<WaterKind, { name: string; width: number }> = {
  brook: { name: 'Brook', width: 9 }, stream: { name: 'Stream', width: 18 }, river: { name: 'River', width: 40 }, wide: { name: 'Wide river', width: 80 },
}
export const WATER_ORDER: WaterKind[] = ['brook', 'stream', 'river', 'wide']

export interface BuildingSpec { name: string; length: number; depth: number; storeys: number; roof: Roof; use: BuildingUse }
/** Buildings. `use` picks the look of the walls, the door and the sign; the rest are the starting sizes. */
export const BUILDINGS: Record<BuildingKind, BuildingSpec> = {
  cottage: { name: 'Cottage', length: 26, depth: 16, storeys: 1, roof: 'thatch', use: 'house' },
  house: { name: 'House', length: 32, depth: 20, storeys: 2, roof: 'tile', use: 'house' },
  shop: { name: 'Shop', length: 32, depth: 22, storeys: 2, roof: 'tile', use: 'shop' },
  inn: { name: 'Inn', length: 52, depth: 28, storeys: 2, roof: 'tile', use: 'inn' },
  tavern: { name: 'Tavern', length: 40, depth: 26, storeys: 2, roof: 'shingle', use: 'tavern' },
  hall: { name: 'Hall', length: 58, depth: 32, storeys: 2, roof: 'slate', use: 'hall' },
  temple: { name: 'Temple', length: 60, depth: 30, storeys: 3, roof: 'slate', use: 'hall' },
  smithy: { name: 'Smithy', length: 34, depth: 24, storeys: 1, roof: 'slate', use: 'smithy' },
  mill: { name: 'Mill', length: 40, depth: 24, storeys: 2, roof: 'tile', use: 'mill' },
  barn: { name: 'Barn', length: 46, depth: 26, storeys: 1, roof: 'shingle', use: 'barn' },
  granary: { name: 'Granary', length: 26, depth: 20, storeys: 2, roof: 'slate', use: 'granary' },
  shed: { name: 'Shed', length: 16, depth: 11, storeys: 1, roof: 'shingle', use: 'shed' },
  tower: { name: 'Tower', length: 26, depth: 26, storeys: 3, roof: 'none', use: 'tower' },
  ruin: { name: 'Ruin', length: 30, depth: 22, storeys: 1, roof: 'none', use: 'ruin' },
}
export const BUILDING_ORDER = Object.keys(BUILDINGS) as BuildingKind[]
export const ROOFS: Record<Exclude<Roof, 'none'>, { name: string }> = { tile: { name: 'Red tile' }, slate: { name: 'Slate' }, shingle: { name: 'Shingle' }, thatch: { name: 'Thatch' } }
export const BUILDING_MIN = 8, BUILDING_MAX = 240

/** What a field holds. `ground: 'paved'` is a market square, a yard or a quay: it is laid over the roads, so a road runs into it. */
export const CROPS: Record<Crop, { name: string; ground: Ground }> = {
  wheat: { name: 'Wheat', ground: 'rows' }, barley: { name: 'Barley', ground: 'rows' }, flax: { name: 'Flax', ground: 'rows' }, beans: { name: 'Beans', ground: 'rows' },
  veg: { name: 'Vegetables', ground: 'rows' }, herbs: { name: 'Herbs', ground: 'rows' }, fallow: { name: 'Plowed earth', ground: 'rows' },
  pasture: { name: 'Pasture', ground: 'grass' }, meadow: { name: 'Meadow', ground: 'grass' }, orchard: { name: 'Orchard', ground: 'grass' },
  square: { name: 'Paved square', ground: 'paved' }, yard: { name: 'Earth yard', ground: 'paved' },
}
export const CROP_ORDER: Crop[] = ['wheat', 'barley', 'beans', 'flax', 'veg', 'herbs', 'fallow', 'pasture', 'meadow', 'orchard', 'square', 'yard']
export const FIELD_EDGES: Record<FieldEdge, { name: string }> = { none: { name: 'Open' }, hedge: { name: 'Hedge' }, fence: { name: 'Fence' }, wall: { name: 'Stone wall' } }

/** Woods. `conifer` is the share of trees that are conifers. */
export const WOODS: Record<WoodMix, { name: string; conifer: number }> = { broadleaf: { name: 'Broadleaf', conifer: 0 }, mixed: { name: 'Mixed', conifer: .35 }, conifer: { name: 'Conifer', conifer: 1 } }
export const WOOD_ORDER: WoodMix[] = ['broadleaf', 'mixed', 'conifer']

/** Walls and hedges drawn as a line. A road that crosses one opens a gap in it. */
export const WALLS: Record<WallKind, { name: string; width: number; height: number }> = {
  town: { name: 'Town wall', width: 9, height: 18 }, stone: { name: 'Stone wall', width: 2.4, height: 4.2 }, palisade: { name: 'Palisade', width: 1.8, height: 9 },
  fence: { name: 'Fence', width: .6, height: 3.4 }, hedge: { name: 'Hedge', width: 3.4, height: 4.4 },
}
export const WALL_ORDER: WallKind[] = ['town', 'stone', 'palisade', 'fence', 'hedge']

export const STYLES: { id: StyleId; name: string; note: string }[] = [
  { id: 'painted', name: 'Painted', note: 'Seen from the air, with soft light and long shadows.' },
  { id: 'ink', name: 'Ink and wash', note: 'A surveyor\u2019s plan on old paper.' },
  { id: 'storybook', name: 'Storybook', note: 'An illustrated map, with the fronts of the houses showing.' },
]

/** The lists of a town, in the order they are saved. */
export const LISTS: ListName[] = ['roads', 'waters', 'buildings', 'woods', 'fields', 'walls', 'objects', 'names', 'traces']
export const LIST_WORD: Record<ListName, string> = { roads: 'road', waters: 'water', buildings: 'building', woods: 'wood', fields: 'field', walls: 'wall', objects: 'object', names: 'name', traces: 'trace picture' }
