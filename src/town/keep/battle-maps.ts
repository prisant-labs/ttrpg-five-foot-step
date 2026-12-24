// Handing the battle map of a building to the battle map editor. Both pages are on one site, so both can reach the store of battle maps that the editor
// lists under "Earlier maps" (KeptMaps in src/platform/types.ts). This file only ever adds a map there. It never changes the text of a map that is there
// already, never deletes one, and never touches the editor's autosave, which can hold the only copy of the map that somebody has open.
import { checksum } from './pack'
import type { TownBattleMaps } from '../../platform/types'

/** How many maps that nobody has edited the battle map editor keeps, the ones from here and the others together (UNTOUCHED_LIMIT in src/editor/earlier-maps.ts). */
export const EDITOR_KEEPS = 10

/** What this needs of a battle map. The text that is kept is the one that the editor would save. */
interface BattleMap { name: string; settingId: string }
/** `changed` counts the maps that this building was given before and that somebody has changed since. They stay as they are. */
export interface Handed { id: string; changed: number }

/** Puts a map with the editor's kept maps, as one that nobody has edited. The same map is not put there twice: it moves to the top of the list, because the
 *  editor gives up the oldest of the maps that nobody has edited. Rejects when the browser cannot keep it. */
export async function handOver(store: TownBattleMaps, map: BattleMap, now: number): Promise<Handed> {
  const doc = JSON.stringify(map), first = 'town_' + checksum(doc)
  for (let changed = 0; ;) {
    const id = changed ? `${first}_${changed + 1}` : first, there = await store.get(id)
    if (there && there.doc !== doc) { changed++; continue }      // it was opened in the editor and changed: that one is somebody's work
    // one that somebody edited back to what it was is never given up, so its date can stay
    if (there && (!there.untouched || await store.renew(id, now))) return { id, changed }
    if (there) continue      // another window changed or removed it just now: look again
    // no revision is named, so if another window puts a map here in between, the store makes a copy of this one and leaves the other alone
    return { id: (await store.put({ id, name: map.name, settingId: map.settingId, changedAt: now, untouched: true, doc }, null)).id, changed }
  }
}
