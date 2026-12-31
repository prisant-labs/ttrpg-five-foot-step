// Wires the page together: the town on the screen, the top bar, the rail, the line along the bottom and the keys.
import * as T from './core'
import { $, h, icon, toast, openMenu, closeMenu, menuOpen, modalOpen, closeModal, tie, called } from './ui/dom'
import { keepFocus } from './ui/focus'
import { S, store, A, select, remove, duplicate, copy, cut, paste, turnBy, nudge, larkweir } from './ui/app'
import { render as renderPanel, TOOLS } from './ui/panels'
import type { ToolId } from './ui/app'
import { createTownView } from './draw'
import { townPlatform } from '../platform/town'
import { drawOver, wireStage, cancelStroke, finishStroke, popStroke, unpopStroke, measureText, coords, pointerAt, hideGhost, refreshGhost, setStraight, busy, holding } from './ui/stage'
import { addFile, picturesWeigh, picked, LARGE } from './ui/trace'
import { sliderHeld, cancelSlider } from './ui/card'
import { crop } from './ui/thumbs'
import { save } from './ui/save'
import { makeBattleMap } from './ui/battle-map'
import { openKeys, savePicture, openSample, pickFile, openFile } from './ui/files'
import { openNewTown } from './ui/new-town'
import { keeper, openTowns, sayUnread, showDot } from './ui/towns'

/** The rail from top to bottom: a tool, a small heading, or null for a line. */
const RAIL: (ToolId | { heading: string } | null)[] = ['select', { heading: 'Ground features' }, 'road', 'water', 'building', 'woods', 'field', null, 'objects', 'trace', 'places', 'setting', null, 'measure', 'erase']
const styleSample = larkweir()

function setTool(id: ToolId) {
  if (S.tool === id) return
  cancelStroke(); S.measure = null; S.naming = false; S.trueSize = null; S.details = false
  const keepSel = id === 'select' || (id === 'trace') === (S.tool === 'trace') && ['places', 'setting'].includes(id)
  if (S.tool === 'trace' || id === 'trace' || !keepSel) { S.sel = []; S.fresh = null }
  S.tool = id; render(); A.redraw()
}

function railItem(id: ToolId) { const { name, key } = TOOLS[id], on = S.tool === id; return h('button', { type: 'button', class: 'ri' + (on ? ' on' : ''), 'data-tool': id, 'aria-pressed': on ? 'true' : 'false', title: name + (key ? ` (${key})` : ''), onclick: () => setTool(id) }, icon(id), h('span', { text: name }), key ? h('kbd', { text: key }) : null) }
function renderRail() {
  const rail = $('rail'), at = document.activeElement as HTMLElement | null, had = at && rail.contains(at) ? at.dataset.tool : null
  rail.replaceChildren(...RAIL.map((r) => r === null ? h('div', { class: 'rail-sep' }) : typeof r === 'object' ? h('div', { class: 'rail-group', text: r.heading }) : railItem(r)))
  if (had) rail.querySelector<HTMLElement>(`[data-tool="${had}"]`)?.focus({ preventScroll: true })
}

function renderTop() {
  const doc = store.doc, path = $('path'), undo = $<HTMLButtonElement>('btnUndo'), redo = $<HTMLButtonElement>('btnRedo')
  const refocus = keepFocus([path], () => $('map'))
  path.replaceChildren(h('button', { type: 'button', id: 'pathTown', title: `${called(doc.name, 200)}. Click to rename the town.`, onclick: renameTown }, called(doc.name, 200)))
  refocus()
  $('btnGrid').classList.toggle('on', S.grid); $('btnGrid').setAttribute('aria-pressed', S.grid ? 'true' : 'false')
  const style = T.STYLES.find((s) => s.id === doc.style)!
  $('btnStyle').querySelector('.nm')!.textContent = style.name
  const old = $('btnStyle').querySelector('canvas')!
  if (old.dataset.style !== doc.style) { const pic = crop('button', styleSample, doc.style, 500, 330, 220, 80, 44); pic.dataset.style = doc.style; old.replaceWith(pic) }
  // while a road or a shape is laid point by point, the two buttons are about its points
  const s = S.stroke
  undo.disabled = !(s || store.canUndo); redo.disabled = !(s ? s.gone.length : store.canRedo)
  if (s) { undo.title = 'Take back the last point (Ctrl+Z)'; redo.title = s.gone.length ? 'Put the point back (Ctrl+Y)' : 'Nothing to put back' }
  else undo.title = store.canUndo ? `Undo: ${store.canUndo} (Ctrl+Z)` : store.trimmed ? 'Older steps are no longer kept' : 'Nothing to undo'
  if (!s) redo.title = store.canRedo ? `Redo: ${store.canRedo} (Ctrl+Y)` : 'Nothing to redo'
  showDot()
  document.title = `${called(doc.name)} - Five Foot Step towns (beta)`
}

/** The town takes the name that stands in the box of the top bar. False when there is no box or no new name in it. */
function takeName(): boolean { const v = ($('pathName') as HTMLInputElement | null)?.value.trim(); if (!v || v === store.doc.name) return false; store.edit('Rename the town', (e) => e.set('name', v)); return true }
/** The town's name in the top bar becomes a box to type in. Enter or a click elsewhere keeps what is typed, and Escape puts the old name back. */
function renameTown() {
  const box = h('input', { type: 'text', id: 'pathName', value: store.doc.name, maxlength: 40, 'aria-label': 'Town name' })
  // (a moment later, because the box is still being left when it is told of it)
  box.addEventListener('blur', () => setTimeout(() => { if (!takeName()) renderTop() }, 0))
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.value = store.doc.name })
  $('pathTown').replaceWith(box); box.focus(); box.select()
}

const KEYS: Record<ToolId, [key: string | null, does: string][]> = {
  select: [['Click', 'select'], ['Drag', 'move, or draw a box'], ['Delete', 'remove'], ['R', 'turn']],
  road: [['Drag', 'draw'], ['Click', 'point by point'], ['Enter', 'finish'], ['C', 'curved or straight'], ['Esc', 'cancel']],
  water: [['Drag', 'draw'], ['Click', 'point by point'], ['Enter', 'finish'], ['C', 'curved or straight'], ['Esc', 'cancel']],
  building: [['Click', 'place'], ['Drag', 'move what is there'], ['Alt', 'place as it is'], ['R', 'turn']],
  woods: [['Drag', 'paint or draw'], ['Esc', 'step back']], field: [['Drag', 'draw'], ['Click', 'select a field'], ['Esc', 'step back']],
  objects: [['Click', 'place'], ['Drag', 'move what is there'], ['R', 'turn']],
  trace: [['Drag', 'move a picture'], ['Handles', 'resize and turn'], ['Esc', 'step back']],
  places: [['Click', 'select'], ['Drag', 'move']], setting: [['Click', 'select'], ['Drag', 'move']],
  measure: [['Drag', 'measure'], ['Shift', 'radius'], ['Esc', 'clear']], erase: [['Click', 'remove'], ['Drag', 'remove an area']],
}
function renderStatus() {
  $('stTool').textContent = TOOLS[S.tool].name
  const seen = store.doc.traces.filter((t) => !t.hidden), stuck = S.tool === 'trace' && (picked()?.locked || (seen.length > 0 && seen.every((t) => t.locked)))
  const keys: [string | null, string][] = stuck ? [['Drag', 'look around'], [null, 'Locked pictures stay\u00a0put.'], ['Esc', 'step back']] : KEYS[S.tool]
  $('stKeys').replaceChildren(...keys.map(([k, v]) => h('span', {}, k ? h('kbd', { text: k }) : null, v)))
  coords()
}
/** While a typed box in the left panel is being left, the panel is not built again at once: the button that was about to get the click, or the next
 *  thing for the Tab key, would be gone before it got it. It is built a moment later, after the click. The town itself has changed already. */
let leaving = false, stale = false, down = false
function render() { if (leaving) { stale = true; return } renderTop(); renderRail(); renderPanel(); renderStatus() }
function caughtUp() { if (!leaving || down) return; leaving = false; if (stale) { stale = false; render() } }
function watchBoxes() {
  addEventListener('pointerdown', () => { down = true }, true)
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { down = false; if (leaving) setTimeout(caughtUp, 0) }, true)
  $('left').addEventListener('change', (e) => { if (e.target instanceof HTMLInputElement && ['text', 'number'].includes(e.target.type)) { leaving = true; setTimeout(caughtUp, 0) } }, true)
}

// ---- one step back, for Escape ------------------------------------------------------------------------------------------
function stepBack() {
  if (closeMenu() || closeModal()) return
  if (busy()) { cancelStroke(); return }
  if (S.trueSize) { S.trueSize = null; render(); return A.redraw() }
  if (S.naming) { S.naming = false; return render() }
  if (S.details) { S.details = false; return render() }
  if (S.sel.length) return select([])
  if (S.measure) { S.measure = null; render(); return A.redraw() }
  if (S.tool !== 'select') setTool('select')
}
const zoom = (f: number) => A.town.zoomAt(f)
const fit = () => A.town.fit()
function toggleGrid() { S.grid = !S.grid; renderTop(); A.redraw() }
function undo() { if (S.stroke) return popStroke(); cancelStroke(); if (!store.undo()) toast(store.trimmed ? 'Older steps are no longer kept.' : 'There is nothing to undo.') }
function redo() { if (S.stroke) return unpopStroke(); cancelStroke(); if (!store.redo()) toast('There is nothing to redo.') }

function keydown(e: KeyboardEvent) {
  const k = e.key, lk = k.length === 1 ? k.toLowerCase() : k, t = e.target as HTMLInputElement, ctrl = e.ctrlKey || e.metaKey
  const typing = t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio'].includes(t.type))
  if (modalOpen()) { if (k === 'Escape') { closeModal(); e.preventDefault() } return }
  // while the hand holds a slider or something on the map, the keys do not edit; Escape puts back what is held
  if (sliderHeld()) { if (k === 'Escape') cancelSlider(); return e.preventDefault() }
  if (holding() && k !== 'Escape') return e.preventDefault()
  if (menuOpen() && k === 'Escape') { closeMenu(); e.preventDefault(); return }
  if (k === 'Escape') {
    e.preventDefault()
    if (typing) { if (t.type === 'search' && t.value) { t.value = ''; t.dispatchEvent(new Event('input')) } else t.blur(); return }
    return stepBack()
  }
  // Enter in a box keeps what was typed and leaves the box, so that the next key is a shortcut again
  if (k === 'Enter' && t.tagName === 'INPUT' && ['text', 'number'].includes(t.type) && t.id !== 'trueFeet') { e.preventDefault(); t.blur(); $('map').focus({ preventScroll: true }); return }
  if (typing) return
  // a slider keeps its own arrow keys
  if (t.type === 'range' && /^(Arrow|Home|End|Page)/.test(k)) return
  if (ctrl) {
    if (lk === 's') { e.preventDefault(); void save() } else if (lk === 'o') { e.preventDefault(); void pickFile() }
    else if (lk === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() } else if (lk === 'y') { e.preventDefault(); redo() }
    else if (lk === 'd') { e.preventDefault(); duplicate() }
    else if (lk === 'a') { e.preventDefault(); if (S.tool !== 'select') setTool('select'); select(T.LISTS.filter((l) => l !== 'traces').flatMap((l) => (store.doc[l] as T.TownEntry[]).filter((o) => !('of' in o && o.of) && !('op' in o && o.op === 'erase')).map((o) => ({ list: l, id: o.id })))) }
    else if (lk === 'c') { if (copy()) e.preventDefault() } else if (lk === 'x') { e.preventDefault(); cut() } else if (lk === 'v') { e.preventDefault(); paste(S.hover ? pointerAt() : null) }
    return
  }
  if (k === '?') { openKeys(); return e.preventDefault() }
  const tool = (Object.keys(TOOLS) as ToolId[]).find((id) => TOOLS[id].key && TOOLS[id].key.toLowerCase() === lk)
  if (tool) { setTool(tool); return e.preventDefault() }
  if (lk === 'g') toggleGrid()
  else if (lk === 'c') { if (S.tool !== 'road' && S.tool !== 'water') return; if (!e.repeat) setStraight() }
  else if (k === '0') fit()
  else if (k === '+' || k === '=') zoom(1.3)
  else if (k === '-' || k === '_') zoom(1 / 1.3)
  else if (k === ' ') { if ((t as HTMLElement) !== $('map') && (t as HTMLElement) !== document.body) return; S.space = true; hideGhost(); $('map').style.cursor = 'grab' }
  else if (k === 'Enter') { if (!S.stroke) return; finishStroke() }
  else if (k === 'Delete' || k === 'Backspace') { if (S.stroke) popStroke(); else remove() }
  else if (lk === 'r') {
    if (S.sel.length) turnBy(e.shiftKey ? -15 : 15)
    else if (S.tool === 'objects') { S.opts.objectAngle = ((S.opts.objectAngle ?? 0) + (e.shiftKey ? -45 : 45) + 360) % 360; refreshGhost() }
    else return
  } else if (k.startsWith('Arrow')) { if (!S.sel.length) return; const n = e.shiftKey ? 10 : 1; nudge(k === 'ArrowLeft' ? -n : k === 'ArrowRight' ? n : 0, k === 'ArrowUp' ? -n : k === 'ArrowDown' ? n : 0, e.repeat) }
  else return
  e.preventDefault()
}

/** The page as it stands before its first town is there: everything is on it, and nothing answers yet. */
async function boot() {
  $('btnUndo').append(icon('undo')); $('btnRedo').append(icon('redo'))
  // the towns of this browser come first: the one this tab had open, or else the last one that was changed. With none, Larkweir is there to try things on.
  const got = await keeper.start()
  if (got) store.replace(got.doc); else keeper.begin()

  const stage = $('stage'), canvas = $<HTMLCanvasElement>('map'), size = (): [number, number, number] => [stage.clientWidth, stage.clientHeight, devicePixelRatio || 1]
  const town = A.town = createTownView(canvas, { doc: store.doc, style: store.doc.style, dpr: devicePixelRatio || 1 })
  town.resize(...size()); town.fit(12)
  A.setTool = setTool; A.render = render; A.redraw = () => town.redraw(); A.cancelStroke = cancelStroke; A.measureText = measureText; A.strokeChanged = renderTop; A.refreshGhost = refreshGhost; A.setStraight = setStraight
  town.onDraw = drawOver
  town.onError = (e) => { console.error(e); toast('The map could not be drawn. Undo the last step, or save and reload.') }
  new ResizeObserver(() => { if (stage.clientWidth) town.resize(...size()) }).observe(stage)

  let weight = picturesWeigh()     // of the trace pictures in the town
  store.listen(({ why }) => {
    const w = picturesWeigh(); if (why === 'edit' && w > weight && w > LARGE) toast(`The trace pictures make this town file about ${Math.round(w / 1e6)}\u00a0MB. It still saves and opens, but more slowly.`); weight = w
    town.show(store.doc); town.setStyle(store.doc.style)
    // what is gone cannot stay selected
    S.sel = S.sel.filter((q) => store.find(q.id)?.list === q.list)
    // a picture that is gone, locked or hidden is no longer being given its true size
    if (S.trueSize) { const t = store.doc.traces.find((q) => q.id === S.trueSize?.id); if (!t || t.locked || t.hidden) S.trueSize = null }
    if (why !== 'replace') { S.dirty = true; keeper.changed(store.doc) }
    render(); town.redraw()
  })

  $('btnUndo').onclick = undo; $('btnRedo').onclick = redo
  $('btnGrid').onclick = toggleGrid
  $('btnStyle').onclick = () => openMenu($('btnStyle'), ...T.STYLES.map((s) => h('button', { type: 'button', class: 'stylecard' + (store.doc.style === s.id ? ' on' : ''), 'data-style': s.id, onclick: () => { closeMenu(); store.edit('Change the style to ' + s.name, (e) => e.set('style', s.id)) } }, crop('menu', styleSample, s.id, 500, 330, 230), h('span', {}, h('b', { text: s.name }), h('small', { text: s.note })))))
  const item = (text: string, key: string, act: () => unknown) => h('button', { type: 'button', class: 'mi', onclick: () => { closeMenu(); act() } }, text, key ? h('small', { text: key }) : null)
  $('btnFile').onclick = () => openMenu($('btnFile'), item('New town…', '', openNewTown), item('Your towns…', '', () => openTowns({ newTown: openNewTown, pickFile: () => void pickFile() })), item('Open a town file…', 'Ctrl+O', pickFile), h('hr'), item('Save the town to a file', 'Ctrl+S', save), item('Save a picture of the map', 'PNG', savePicture), h('hr'), item('Open the sample, Larkweir', '', openSample), item('Keys', '?', openKeys))
  $('btnSave').onclick = () => void save()
  $('zIn').onclick = () => zoom(1.3); $('zOut').onclick = () => zoom(1 / 1.3); $('zFit').onclick = fit
  addEventListener('keydown', keydown)
  addEventListener('keyup', (e) => { if (e.key === ' ') { S.space = false; canvas.style.cursor = 'default' } })
  addEventListener('blur', () => { S.space = false })
  // a page that closes first takes over what is half done, as it does when another town is opened (leave in ui/towns.ts).
  // (Not when it is only hidden: a road that is being laid must still be there when the game master comes back from another tab.)
  A.battleMap = (b) => void makeBattleMap(b)
  A.finish = () => { finishStroke(); const at = document.activeElement; if (at instanceof HTMLElement && at.matches('input, select, textarea')) at.blur(); takeName() }
  for (const n of ['beforeunload', 'pagehide']) addEventListener(n, () => A.finish())
  // then it leaves its town behind for the next one. It asks only when something would then be kept nowhere
  townPlatform.onLeaving(() => { keeper.leaving() })
  addEventListener('beforeunload', (e) => { if (S.dirty && !keeper.leaving()) e.preventDefault() })
  // a picture dropped on the page goes to the trace layer, and a town file is opened
  townPlatform.files.watchDrops(async (pictures, others) => {
    if (modalOpen()) closeModal()
    if (pictures.length) { setTool('trace'); for (const f of pictures) await addFile(f) }
    // of several files, the first one that can be a town
    if (others.length) openFile(others.find((f) => /\.json(\.txt| ?\(\d+\))?$/i.test(f.name)) ?? others[0])
  })
  wireStage(); watchBoxes(); render(); document.body.classList.remove('starting')
  sayUnread(keeper.unread, got?.lost)
  // for the checks: a look at what the page holds
  ;(window as Window & { FiveFootTown?: unknown }).FiveFootTown = { S, store, town, T, keeper, platform: townPlatform }
}
void boot()
