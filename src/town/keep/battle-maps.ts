// Handing the battle map of a building to the battle map editor. Both pages are on one site, so both can reach the store of battle maps that the editor
// lists under "Earlier maps" (KeptMaps in src/platform/types.ts). This file only ever adds a map there. It never writes to a map that is there already,
// never deletes one, and never touches the editor's autosave, which can hold the only copy of the map that somebody has open.
import { checksum } from './pack'
import type { KeptMaps } from '../../platform/types'

/** What this needs of a battle map. The text that is kept is the one that the editor would save. */
interface BattleMap { name: string; settingId: string }
/** `changed` counts the maps that this building was given before and that somebody has changed since. They stay as they are. */
export interface Handed { id: string; changed: number }

/** Puts a map with the editor's kept maps, as one that nobody has edited. The same map is not put there twice. Rejects when the browser cannot keep it. */
export async function handOver(store: Pick<KeptMaps, 'get' | 'put'>, map: BattleMap, now: number): Promise<Handed> {
  const doc = JSON.stringify(map), first = 'town_' + checksum(doc)
  for (let changed = 0; ; changed++) {
    const id = changed ? `${first}_${changed + 1}` : first, there = await store.get(id)
    if (there && there.doc === doc) return { id, changed }
    if (there) continue      // it was opened in the editor and changed: that one is somebody's work
    // no revision is named, so if another window puts a map here in between, the store makes a copy of this one and leaves the other alone
    return { id: (await store.put({ id, name: map.name, settingId: map.settingId, changedAt: now, untouched: true, doc }, null)).id, changed }
  }
}
