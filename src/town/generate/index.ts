// The town generator: a seed and a few choices in, an ordinary town out. Nothing in the result says that it was generated. Every road, house, field and
// name is an entry of the town file, so all of it can be moved, changed or deleted by hand. No page, no network, no clock and no Math.random.
//
// It thinks in the order that a town grows in: the land, then what the town lives from, then the roads that this needs, then a green or a market, then
// houses along the roads, then the fields, the woods, the wall and the names. Each step has its own stream of the seed.
//
// The farmland slider is worked last of all. More of it adds farm lanes, one farm and fields round a town that stands already, and every building, square, green
// and street stays where it was. The other choices (the size, the reason, the water, the wall, the layout) shape the town itself, so another one gives another town.
import { hypot } from '../core/exact'
import { newTown } from '../core/document'
import { evenly, lineLength, nearest, pointAt, polyCentroid, roundLine, tidyPoint } from '../core/geometry'
import { buildRoads } from '../core/roads'
import type { RoadNet } from '../core/roads'
import type { Point, Road, TownDocument, TownName } from '../core/types'
import { settleChoices } from './options'
import type { TownChoices, TownWishes } from './options'
import { makeLand } from './land'
import type { Land } from './land'
import { makeGround, WATER } from './ground'
import type { Ground } from './ground'
import { layStreets, trimGreen } from './streets'
import type { Streets } from './streets'
import { buildPlots, HOMES } from './plots'
import type { Built, Plots, Purpose } from './plots'
import { makeWall } from './walls'
import { layFields, layGardens, layWoods } from './farmland'
import type { Farmland } from './farmland'
import { dress, layFarmyard, layYards } from './dressing'
import { makeNamer } from './names'

export { settleChoices, fitsTogether, SIZES, REASONS, WATER_CHOICES, WALL_CHOICES, LAYOUTS } from './options'
export type { TownChoices, TownWishes, SizeId } from './options'

/** A new town. The same seed and wishes always give the same town, down to the last character of its file. */
export function generateTown(seed: string | number, wishes: TownWishes = {}): { town: TownDocument; choices: TownChoices } {
  const key = String(seed), choices = settleChoices(key, wishes)
  return { town: grow(key, choices), choices }
}

function grow(seed: string, c: TownChoices): TownDocument {
  // now and then the land leaves no room for the road, the mill or the quay that the town lives from, or for its wall. Then other land is tried
  let begun = begin(seed, c); for (let n = 1; !begun; n++) { if (n > 60) throw new Error('No land was found that this town can stand on.'); begun = begin(`${seed}/land ${n}`, c) }
  const { land, ground, streets, wall, plots } = begun, { size } = land, namer = makeNamer(seed, c.reason, c.water), names: Omit<TownName, 'id'>[] = [], things = layYards(seed, c, land, ground, streets, plots)
  let { roads, net } = begun
  const farmland = layGardens(seed, ground, plots, plots.built.slice(), net), late = new Set<Built>()
  // what much farmland needs besides fields: more lanes to reach them by, and one more farm
  const lanes = streets.ways.length; streets.spread(Math.round(Math.max(0, c.farmland - 45) / 22)); if (streets.ways.length > lanes) { numberRoads(streets); ({ roads, net } = joinRoads(streets, size)) }
  if (c.farmland > 65) { const more = plots.another(net); if (more) { for (const o of more.built) late.add(o); layFarmyard(seed, land, ground, plots, more.farm, plots.farms.length, things); layGardens(seed + '/another', ground, plots, more.built, net, farmland) } }
  layFields(seed, c, land, ground, streets, net, farmland)
  if (trimLanes(streets, plots, farmland, land)) { ({ roads, net } = joinRoads(streets, size)); trimGreen(streets, net.roads) }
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
  if (streets.middle) open(streets.middle.shape, streets.middle.paved ? 'square' : 'meadow', streets.middle.paved ? namer.square() : namer.green())
  if (streets.quay) open(streets.quay.shape, 'square', /quay$/.test(namer.town) ? 'The Quay' : `${namer.town} Quay`)
  if (things.mineYard) open(things.mineYard.shape, 'yard', namer.mine()); if (things.minePit) open(things.minePit.shape, 'yard', '')
  const count: Record<string, number> = {}, nth = (k: string) => (count[k] = (count[k] ?? 0) + 1)
  for (const w of streets.ways) {
    const n = nth(w.role), { id } = w.road
    if (w.role === 'main') call(id, w.road.kind === 'highway' || c.size === 'hamlet' ? namer.awayRoad() : land.river && w.road.crossing === 'bridge' && c.size === 'town' ? namer.known('Bridge Street') : c.reason === 'market' ? namer.known('Market Street') : namer.highStreet())
    else if (w.role === 'far') call(id, namer.awayRoad()); else if (w.role === 'bridge') call(id, w.road.crossing === 'ford' ? namer.known('Ford Lane') : namer.bridgeLane())
    else if (w.role === 'mill') call(id, namer.known('Mill Lane')); else if (w.role === 'mine') call(id, namer.known('Pit Lane')); else if (w.role === 'quay') call(id, namer.known('Wharf Street')); else if (w.role === 'green') call(id, namer.known('Green Lane'))
    else if (w.role === 'farm') call(id, namer.farmLane()); else if (w.role === 'street' && (n % 3 !== 0 || c.size !== 'town')) call(id, namer.street())
  }
  // the places that everyone knows are named first, then the taverns, the smithy and up to four shops. The map leaves out a name that has no room until somebody looks closer. A farm is named only where its name does not lie across another
  const hill = namer.hill(), per = size[0] / 1000, boxes: [number, number, number, number][] = []; let farms = 0, stores = 0, shops = 0; const first = (o: Built) => late.has(o) ? 1 : 0
  const claim = (text: string, x: number, y: number, must = false) => { const w = (text.length * 5.2 + 12) * per, h = 17 * per, b: [number, number, number, number] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; if (!must && boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; boxes.push(b); return true }
  for (const f of town.fields) { const n = names.find((z) => z.of === f.id); if (n && (f.shape.type === 'poly' || f.shape.type === 'free')) claim(n.text, ...polyCentroid(f.shape.points), true) }
  const RANK: Partial<Record<Purpose, number>> = { temple: 0, hall: 0, inn: 0, mill: 0, tower: 0, tavern: 1, smithy: 2, farmhouse: 3, warehouse: 4, shop: 5 }
  for (const o of plots.built.filter((z) => RANK[z.purpose] !== undefined).sort((x, y) => first(x) - first(y) || RANK[x.purpose]! - RANK[y.purpose]!)) {
    const { id, x, y } = o.b, known = RANK[o.purpose] !== 3 || o === plots.hayloft, tell = (text: string) => { const free = claim(text, x, y, known); if (free) call(id, text); return free }
    if (o.purpose === 'inn' || o.purpose === 'tavern') tell(namer.inn()); else if (o.purpose === 'temple') tell(namer.temple()); else if (o.purpose === 'hall') tell(c.size === 'town' ? 'Guild Hall' : 'Reeve\'s Hall')
    else if (o.purpose === 'smithy') tell(namer.smithy()); else if (o.purpose === 'mill') tell(namer.mill()); else if (o.purpose === 'tower') tell(`${hill} Tower`)
    else if (o.purpose === 'shop') { if (shops < 4 && tell(namer.shop())) shops++ } else if (o.purpose === 'farmhouse') { if ((farms < 4 || o === plots.hayloft) && tell(namer.farm() + (o === plots.hayloft ? ' & Hayloft' : ''))) farms++ }
    else if (!stores && tell('The Warehouse')) stores++
  }
  if (things.hillMark) { const o = town.objects.find((z) => z.kind === things.hillMark!.kind && z.x === things.hillMark!.x && z.y === things.hillMark!.y); if (o) call(o.id, `${hill} ${({ 'stone-circle': 'Stones', watchtower: 'Tower', shrine: 'Shrine' } as Record<string, string>)[o.kind]}`) }
  town.names = numbered('name', names);
  return town
}

/** The land with its roads, its wall and its houses. Nothing is given when something that was asked for found no room. */
function begin(seed: string, c: TownChoices) {
  const land = makeLand(seed, c), ground = wetGround(land), streets = layStreets(seed, c, land, ground); if (!streets) return null
  if ((c.reason === 'harbour' && !streets.quay) || (c.reason === 'market' && !streets.middle?.paved)) return null
  numberRoads(streets)
  const { roads, net } = joinRoads(streets, land.size); trimGreen(streets, net.roads)
  const wall = makeWall(seed, c, land, streets, net, ground); if (c.walls === 'walls' && !wall) return null
  const plots = buildPlots(seed, c, land, ground, streets, net, wall?.ring ?? null); if (!plots) return null
  const has = (what: Purpose) => plots.built.some((o) => o.purpose === what)
  if ((c.reason === 'mill' && !has('mill')) || !(has('inn') || (plots.hayloft && has('tavern'))) || (c.size !== 'hamlet' && !has('temple'))) return null
  // a place that is much too small for what was asked, or a wall that goes round almost nobody, is no good either
  if (plots.built.filter((o) => HOMES.includes(o.purpose)).length < FEWEST[c.size] || plots.held < .55) return null
  // the lane that was laid for a mill is a lane like any other when no mill found room there
  if (!has('mill')) for (const w of streets.ways) if (w.role === 'mill') w.role = 'street'
  return { land, ground, streets, roads, net, wall, plots }
}
/** The fewest homes of a place, the farms apart. */
const FEWEST: Record<TownChoices['size'], number> = { hamlet: 7, village: 28, town: 70 }
const numberRoads = (streets: Streets) => streets.ways.forEach((w, i) => { w.road.id = 'road-' + (i + 1).toString(36) })
/** The ground of a new land, with its water marked. */
function wetGround(land: Land): Ground {
  const [W, H] = land.size, ground = makeGround(land.size)
  for (let y = 2; y < H; y += 4) for (let x = 2; x < W; x += 4) if (!land.dry(x, y, 7)) ground.markSpot(x, y, 0, WATER)
  return ground
}
/** The roads as the drawing will have them. Where two roads run on into one another the core rounds the join, and a third lane that meets them just there
 *  would end a few feet short. So such a lane is laid onto the rounded road. */
function joinRoads(streets: Streets, size: [number, number]): { roads: Road[]; net: RoadNet } {
  let roads = streets.ways.map((w) => w.road), net = buildRoads(roads, size)
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const w of streets.ways) for (const end of [0, -1]) {
      const e = w.line.at(end)!, other = streets.ways.find((o) => o !== w && nearest(o.line, e[0], e[1]).d < 1); if (!other) continue
      if ([other.line[0], other.line.at(-1)!].some((p) => hypot(p[0] - e[0], p[1] - e[1]) < 3)) continue
      const own = w.road.line.at(end)!, n = nearest(net.byId.get(other.road.id)!.line, own[0], own[1]); if (n.d < other.hw - 1) continue
      const line = w.road.line.slice(); line[end ? line.length - 1 : 0] = tidyPoint([n.x, n.y]); w.road = { ...w.road, line }; moved = true
    }
    if (!moved) break
    roads = streets.ways.map((w) => w.road); net = buildRoads(roads, size)
  }
  return { roads, net }
}
/** What is left of a lane that is cut short, in feet and from the middle of the road that it leaves. A shorter stub would hardly be seen beside its own name. */
const SHORTEST = 80
/** A lane that runs on past the last house or field that it serves is cut short there. */
function trimLanes(streets: Streets, plots: Plots, farmland: Farmland, { size: [W, H], dry }: Land): boolean {
  const fields = farmland.fields.flatMap((f) => f.shape.type === 'poly' ? [f.shape.points.concat([f.shape.points[0]])] : []); let any = false
  for (const w of streets.ways) if (w.role === 'farm' || w.role === 'street') for (const back of [false, true]) {
    const line = back ? w.line.slice().reverse() : w.line, e = line[0], long = lineLength(line), others = streets.ways.filter((o) => o !== w)
    if (e[0] < 12 || e[1] < 12 || e[0] > W - 12 || e[1] > H - 12) continue
    let s = 0; for (; s < long; s += 5) {
      const { x, y } = pointAt(line, s); if (others.some((o) => nearest(o.line, x, y).d < o.hw + w.hw + 3) || plots.built.some((o) => hypot(o.b.x - x, o.b.y - y) < o.b.length / 2 + 36)) break
      if (w.role === 'farm' && fields.some((f) => nearest(f, x, y).d < 14)) { s -= 14; break }
    }
    // where the lane cannot end just there, it ends a little further out
    for (let cut = Math.min(s - 8, long - SHORTEST); cut >= 16; cut -= 9) {
      // the last stretch keeps its old course: points of the old curve take the place of the ones that bent it
      const near = evenly(line, 3), at = Math.round(cut / 3); if (!dry(...near[at], 12)) continue      // not on a bridge or in a ford
      const course: Point[] = []; for (let i = at; i < Math.min(near.length, at + 21); i += 4) course.push(tidyPoint(near[i]))
      const last = nearest(line, ...course[course.length - 1]).s, own = back ? w.road.line.slice().reverse() : w.road.line, kept = course.concat(own.filter((p, i) => i === own.length - 1 || nearest(line, ...p).s > last + 8))
      const now = roundLine(kept, 4); if (now.some((p) => nearest(line, ...p).d > 1.4)) continue
      w.road = { ...w.road, line: back ? kept.reverse() : kept }; w.line = back ? now.reverse() : now; any = true; break
    }
  }
  return any
}
