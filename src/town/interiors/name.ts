// What the battle map of a building is called. The battle map editor lists maps by their names, and most buildings of a town have none, so a map without
// this would be one "House" among many.
import { BUILDINGS } from '../core/kinds'
import { nearestRoad } from '../core/edits'
import type { Building, TownDocument } from '../core'

/** The building's own name, or its kind with a number and its street: "House 12, Mill Lane". The number counts the town's buildings of that kind in the order
 *  they came, so a new building never changes the number of another one. Removing an older one does. No two buildings without a name get the same. */
export function mapName(town: Pick<TownDocument, 'buildings' | 'roads' | 'names'>, b: Building): string {
  const called = (id: string) => town.names.find((n) => n.of === id)?.text.trim() ?? ''
  if (called(b.id)) return called(b.id)
  const road = nearestRoad({ ...town, roads: town.roads.filter((r) => called(r.id)) } as TownDocument, b.x, b.y)
  return `${BUILDINGS[b.kind].name} ${town.buildings.filter((o) => o.kind === b.kind).findIndex((o) => o.id === b.id) + 1}${road ? ', ' + called(road.id) : ''}`
}
