// The way from a building of the town to the battle map editor: the kind of building chooses a setting there, and the building's own id chooses the map.
// The link is the one that "Copy link" makes in the battle map editor. It is written here in a few lines, because the editor's own maker of links
// (Generators.encodeLink in src/core/generators.ts) would bring every map generator into this page. tests/town/battle-map.test.ts holds the two together.
import { townPlatform } from '../../platform/town'
import { toast } from './dom'
import type { Building, BuildingKind } from '../core'

interface Place { /** What opens, in the words of the building's card. */ what: string; setting: string; size: [width: number, height: number]; levels?: number }
const STREET: Place = { what: 'a street with a few houses', setting: 'town', size: [22, 16] }, FARM: Place = { what: 'a farm with its land', setting: 'farmland', size: [26, 20] }
/** The settings of the battle map editor that come nearest to each kind of building. The sizes are in squares of 5 feet. They were chosen by looking at the maps. */
const PLACES: Record<BuildingKind, Place> = {
  inn: { what: 'an inn', setting: 'tavern', size: [21, 14] }, tavern: { what: 'a tavern', setting: 'tavern', size: [18, 12] },
  temple: { what: 'a temple', setting: 'temple', size: [24, 14] }, hall: { what: 'a great hall', setting: 'castle', size: [20, 14] },
  tower: { what: 'a tower with three floors', setting: 'tower', size: [16, 16], levels: 3 }, ruin: { what: 'a ruin', setting: 'ruins', size: [18, 14] },
  shop: { what: 'a small market', setting: 'village', size: [24, 18] }, cottage: FARM, barn: FARM, granary: FARM, mill: FARM, house: STREET, smithy: STREET, shed: STREET,
}
export const mapFor = (b: Pick<Building, 'kind'>): Place => PLACES[b.kind]

/** The text after the "#" of a share link. Most ids begin with the kind already (inn-2), and then it is not said twice. The same building gives the same text every time, wherever it stands and whatever it is called. */
export function linkFor(b: Pick<Building, 'kind' | 'id'>): string {
  const p = mapFor(b), seed = (b.id.startsWith(b.kind + '-') ? b.id : `${b.kind}-${b.id}`).replace(/[^\w-]/g, '_').slice(0, 64)
  return `v=3&s=${p.setting}&seed=${seed}&w=${p.size[0]}&h=${p.size[1]}&l=${p.levels ?? 1}&d=normal&z=none`
}
export function openBattleMap(b: Pick<Building, 'kind' | 'id'>): void { if (!townPlatform.openBattleMap(linkFor(b))) toast('The browser did not open a new tab. Allow pop-ups for this page and try\u00a0again.') }
