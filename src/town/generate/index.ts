// The town generator: a seed and a few choices in, an ordinary town out. Nothing in the result says that it was generated. Every road, house, field and
// name is an entry of the town file, so all of it can be moved, changed or deleted by hand. No page, no network, no clock and no Math.random.
//
// It thinks in the order that a town grows in: the land, then what the town lives from, then the roads that this needs, then a green or a market, then
// houses along the roads, then the fields, the woods, the wall and the names. Each step has its own stream of the seed, so that a change to one choice
// leaves the steps that do not depend on it as they were.
import { newTown } from '../core/document'
import { buildRoads } from '../core/roads'
import { nearest, polyCentroid } from '../core/geometry'
import type { TownDocument, TownName } from '../core/types'
import { settleChoices } from './options'
import type { TownChoices, TownWishes } from './options'
import { makeLand } from './land'
import { makeGround, WATER } from './ground'
import { layStreets } from './streets'
import { buildPlots } from './plots'
import { makeWall } from './walls'
import { layFields, layGardens, layWoods } from './farmland'
import { dress, layYards } from './dressing'
import { makeNamer } from './names'

export { settleChoices, fitsTogether, SIZES, REASONS, WATER_CHOICES, WALL_CHOICES, LAYOUTS } from './options'
export type { TownChoices, TownWishes, SizeId, ReasonId, WaterId, WallsId, LayoutId } from './options'

/** A new town. The same seed and wishes always give the same town, down to the last character of its file. */
export function generateTown(seed: string | number, wishes: TownWishes = {}): { town: TownDocument; choices: TownChoices } {
  const key = String(seed), choices = settleChoices(key, wishes)
  return { town: grow(key, choices), choices }
}

function grow(seed: string, c: TownChoices): TownDocument {
  const land = makeLand(seed, c), { size } = land, ground = makeGround(size), namer = makeNamer(seed, c.reason, c.water), names: Omit<TownName, 'id'>[] = []
  for (let y = 2; y < size[1]; y += 4) for (let x = 2; x < size[0]; x += 4) if (!land.dry(x, y, 7)) ground.markSpot(x, y, 0, WATER)
  const streets = layStreets(seed, c, land, ground)
  streets.ways.forEach((w, i) => { w.road.id = 'road-' + (i + 1).toString(36) })
  const roads = streets.ways.map((w) => w.road), net = buildRoads(roads, size), wall = makeWall(seed, c, land, streets, net, ground)
  const plots = buildPlots(seed, c, land, ground, streets, net, wall?.ring ?? null), things = layYards(seed, c, land, ground, streets, plots)
  const farmland = layGardens(seed, c, ground, plots, size); layFields(seed, c, land, ground, streets, net, farmland)
  const woods = layWoods(seed, c, land, ground, streets); dress(seed, c, land, ground, streets, net, plots, farmland, wall, things)

  const town = newTown({ name: namer.town, size }), numbered = <T extends object>(word: string, list: T[]) => list.map((o, i) => ({ id: `${word}-${(i + 1).toString(36)}`, ...o })), call = (of: string, text: string) => names.push({ text, of })
  town.roads = roads; town.waters = land.waters; town.buildings = plots.built.map((o) => o.b); town.woods = numbered('wood', woods); town.objects = numbered('object', things.objects)
  town.walls = wall ? [{ id: 'wall-1', kind: wall.kind, line: wall.line }] : []
  town.fields = numbered('field', [...farmland.fields, ...things.fields]); let extra = town.fields.length
  const open = (shape: NonNullable<typeof streets.middle>['shape'], crop: 'square' | 'meadow' | 'yard', text: string) => { const id = 'field-' + (++extra).toString(36); town.fields.push({ id, shape, crop, edge: 'none', rows: 0 }); if (text) call(id, text) }

  // ---- names ------------------------------------------------------------------------------------------------------------
  if (land.river) call(land.river.id, namer.river())
  if (land.brook) call(land.brook.id, namer.brook())
  if (land.pond) call(land.pond.id, c.reason === 'harbour' ? namer.lake() : namer.pond())
  if (land.sea) names.push({ text: namer.sea(), x: Math.round(land.sea.name[0]), y: Math.round(land.sea.name[1]) })
  if (streets.middle) open(streets.middle.shape, streets.middle.paved ? 'square' : 'meadow', streets.middle.paved ? 'Market Square' : 'The Green')
  if (streets.quay) open(streets.quay.shape, 'square', `${namer.town} Quay`)
  if (things.mineYard) { open(things.mineYard.shape, 'yard', namer.mine()) }
  const count: Record<string, number> = {}, nth = (k: string) => (count[k] = (count[k] ?? 0) + 1)
  for (const w of streets.ways) {
    const n = nth(w.role), { id } = w.road
    if (w.role === 'main') call(id, w.road.kind === 'highway' || c.size === 'hamlet' ? namer.awayRoad() : land.river && w.road.crossing === 'bridge' && c.size === 'town' ? 'Bridge Street' : c.reason === 'market' ? 'Market Street' : 'High Street')
    else if (w.role === 'far') call(id, namer.awayRoad()); else if (w.role === 'bridge') call(id, w.road.crossing === 'ford' ? 'Ford Lane' : 'Bridge Lane')
    else if (w.role === 'mill') call(id, 'Mill Lane'); else if (w.role === 'mine') call(id, 'Pit Lane'); else if (w.role === 'quay') call(id, 'Wharf Street'); else if (w.role === 'green') call(id, 'Green Lane')
    else if (w.role === 'farm') call(id, namer.farmLane()); else if (w.role === 'street' && (n % 3 !== 0 || c.size !== 'town')) call(id, namer.street())
  }
  const farmNames = Math.min(3, plots.farms.length); let farms = 0, barnNamed = false, hill = namer.hill()
  for (const o of plots.built) {
    const { id } = o.b
    if (o.purpose === 'inn' || o.purpose === 'tavern') call(id, namer.inn()); else if (o.purpose === 'temple') call(id, namer.temple()); else if (o.purpose === 'hall') call(id, c.size === 'town' ? 'Guild Hall' : 'Reeve\'s Hall')
    else if (o.purpose === 'smithy') call(id, namer.smithy()); else if (o.purpose === 'mill') call(id, namer.mill()); else if (o.purpose === 'tower') call(id, `${hill} Tower`)
    else if (o.purpose === 'shop' && nth('shop') <= 5) call(id, namer.shop()); else if (o.purpose === 'farmhouse' && farms++ < farmNames) call(id, namer.farm())
    else if (o.purpose === 'store' && streets.quay && !barnNamed) { barnNamed = true; call(id, 'The Warehouse') }
  }
  if (things.hillMark) { const o = town.objects.find((z) => z.kind === things.hillMark!.kind && z.x === things.hillMark!.x && z.y === things.hillMark!.y); if (o) call(o.id, `${hill} ${({ 'stone-circle': 'Stones', watchtower: 'Tower', shrine: 'Shrine' } as Record<string, string>)[o.kind]}`) }
  town.names = numbered('name', names); void nearest; void polyCentroid
  return town
}
