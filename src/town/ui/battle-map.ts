// The way from a building of the town to a battle map of that building. The maker of those maps (../interiors) comes with the first click, because it brings
// the battle map editor's tables of floors and objects with it. The map goes to the maps that the battle map editor keeps, where nothing is replaced, and can
// be saved as a file as well.
import { townPlatform } from '../../platform/town'
import { store } from './app'
import { button } from './card'
import { $, closeModal, h, openModal, toast } from './dom'
import { download, slug } from './save'
import { EDITOR_KEEPS, handOver } from '../keep/battle-maps'
import type { Handed } from '../keep/battle-maps'
import type { Building } from '../core'

const PATIENCE = 4000      // milliseconds
let busy = false
export async function makeBattleMap(b: Building): Promise<void> {
  if (busy) return
  busy = true
  try {
    const late = setTimeout(() => toast('Making the battle map…'), 400)
    const made = await import('../interiors').then(({ buildingMap, mapName }) => buildingMap(b, mapName(store.doc, b))).catch(() => null).finally(() => clearTimeout(late))
    if (!made) return toast('The battle map could not be made. Check your connection, load this page again and\u00a0try\u00a0again.')
    // a store that does not answer must not hold up the map: after a few seconds the file is offered. Should the map get there after all, it does no harm
    const handed = await Promise.race([handOver(townPlatform.battleMaps, made, Date.now()).catch(() => null), new Promise<null>((r) => setTimeout(r, PATIENCE, null))])
    tell(made, handed)
  } finally { busy = false }
}
function tell(map: { name: string; levels: { name: string }[] }, handed: Handed | null): void {
  const file = () => download({ suggestedName: slug(map.name) + '.battlemap.json', mime: 'application/json', data: JSON.stringify(map) })
  const go = () => { if (townPlatform.openBattleMapEditor()) closeModal(); else toast('The browser did not open a new tab. Allow pop-ups for this page and try\u00a0again.') }
  const floors = map.levels.length === 1 ? 'one floor' : `${map.levels.length} floors`
  openModal('The battle map is ready',
    h('p', { text: `“${map.name}” has ${floors}, and the party starts outside the front door.` }),
    handed ? h('p', { id: 'battleWhere', text: 'It is with your maps in the battle map editor. Open the editor, click Earlier maps, and pick it by its\u00a0name.' })
      : h('p', { id: 'battleWhere', class: 'warn', text: 'This browser cannot keep it for the battle map editor. Save it as a file, and choose Load a file in the\u00a0editor.' }),
    !!handed && h('p', { id: 'battleKeeps', class: 'hint', text: `The editor keeps only the ${EDITOR_KEEPS} newest maps that nobody has edited, your own maps among them. To be sure of this one, change something in it or save it as a\u00a0file.` }),
    !!handed?.changed && h('p', { id: 'battleChanged', text: 'You changed a battle map of this building before. That one is still there, as you left\u00a0it.' }),
    h('div', { class: 'foot' }, button('Close', closeModal), button('Save as a file', () => void file(), { id: 'battleFile', class: handed ? '' : 'primary' }), button('Open the battle map editor', go, { id: 'battleGo', class: handed ? 'primary' : '' })))
  $(handed ? 'battleGo' : 'battleFile').focus({ preventScroll: true })
}
