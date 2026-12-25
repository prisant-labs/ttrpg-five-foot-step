import { DRESS_THEMES, SCATTER_KINDS, canHold, dressRoom, roomAt, scatterDecor, type DressDensity } from "../core/dress";
import { GRID_FEET, getSetting, makeCell, makeMap, setEdge } from "../core/model";
import type { GridMap } from "../core/types";
import { Render2D } from "./render2d";
import type { EditorState, ObjectMode } from "./types";

/* ======================================================================
   SECTION: DRESS A ROOM AND SCATTER (the panel)
   What the Objects panel shows for the two: a card with a picture for each
   theme or kind, how full, and Another arrangement or the brush size. The
   pictures are small rooms that the core dresses and the map's own drawing
   code draws, so a card shows what a click gives.
   ====================================================================== */

/** What the panel borrows from UI. set also picks the Object tool, when another one is in use. */
interface DressPanelKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  seg<V>(options: [V, unknown, string][], current: V, onPick: (v: V) => void): HTMLElement;
  set<K extends keyof EditorState>(key: K, value: EditorState[K]): void;
  setMode(mode: ObjectMode): void;
  again(): void;
  /** Whether Another arrangement has something to replace. */
  canAgain: boolean;
}

const MODES: [ObjectMode, string, string][] = [
  ["one", "One by\u00a0one", "A click on the map places one object"],
  ["dress", "Dress a\u00a0room", "A click on the map fills the whole room under the pointer"],
  ["scatter", "Scatter", "A drag on the map sprinkles small things, such as bones or flowers"],
];
const FULL: [DressDensity, string, string][] = [["sparse", "Sparse", "About half as many things"], ["normal", "Normal", "The usual number of things"], ["crowded", "Crowded", "Nearly twice as many things"]];
/** The line at the top of the panel, and on the line along the bottom: the hint and the keys. */
const DRESS_HOW: Record<Exclude<ObjectMode, "one">, { how: string; hint: string; keys: [string, string][] }> = {
  dress: { how: "Pick a theme, then click a room on the map. It fills the empty floor, and leaves doors, stairs and everything you placed as they\u00a0are.",
    hint: "Click a room to fill it. R replaces the last one with another arrangement. Alt+click removes one\u00a0object.", keys: [["Click", "fill a room"], ["R", "another arrangement"], ["Alt+click", "remove"]] },
  scatter: { how: "Pick what to scatter, then drag over the floor. Going over the same squares again does not pile things\u00a0up.",
    hint: "Drag to scatter small things. Alt+drag takes them away again. [ and ] change the brush\u00a0size.", keys: [["Drag", "scatter"], ["Alt+drag", "take away"]] },
};

const pictures: { settingId: string | null; made: Map<string, HTMLCanvasElement> } = { settingId: null, made: new Map() };
/** The picture of a theme (a room of 7 by 5 squares with a door) or of a scatter kind (3 by 3 squares), on the setting's own floor. */
function picture(id: string, settingId: string): HTMLCanvasElement {
  if (pictures.settingId !== settingId) { pictures.settingId = settingId; pictures.made.clear(); }
  let cv = pictures.made.get(id);
  if (cv) return cv;
  const room = DRESS_THEMES.some((t) => t.id === id), w = room ? 7 : 3, d = room ? 5 : 3, map: GridMap = makeMap({ width: w, height: d, settingId }), L = map.levels[0];
  L.id = "picture"; // the level is part of the seed, and makeMap draws a new id each time: a theme keeps its picture
  const own = makeCell(getSetting(settingId).defaultTerrain), floor = canHold(own) ? own : makeCell("stone"); // nothing stands on a floor of water
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) L.cells[y][x] = { ...floor };
  if (room) {
    for (let x = 0; x < w; x++) { setEdge(L, x, 0, "n", { type: "wall" }); setEdge(L, x, d, "n", { type: x === 3 ? "door" : "wall" }); }
    for (let y = 0; y < d; y++) { setEdge(L, 0, y, "w", { type: "wall" }); setEdge(L, w, y, "w", { type: "wall" }); }
  }
  L.objects = room ? dressRoom(map, L.id, 0, 0, id, 1).objects : scatterDecor(map, L.id, roomAt(L, 0, 0).cells, id, 1, "crowded");
  cv = Render2D.renderToCanvas({ settingId, gridFeetPerCell: GRID_FEET, levels: [L] }, L, room ? 40 : 52, { styleId: "tactical", labels: false, showLight: false, showGrid: false });
  pictures.made.set(id, cv);
  return cv;
}

/** The row that chooses what a click does, at the top of the Objects panel. */
function objectModes(kit: DressPanelKit, st: EditorState): HTMLElement {
  const g = kit.seg(MODES, st.objectMode, kit.setMode);
  g.id = "objectModes"; g.classList.add("three"); g.setAttribute("aria-label", "A click on the map");
  return press(g, "mode");
}
/** Say which button of a row is on, and name each one so that the keyboard can be given back to it after the panel is drawn again. */
function press(g: HTMLElement, row: string): HTMLElement {
  [...g.children].forEach((b, i) => { b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"); (b as HTMLElement).dataset.keep = row + i; });
  return g;
}

function dressPanel(kit: DressPanelKit, st: EditorState): HTMLElement[] {
  const { h, set } = kit, dress = st.objectMode === "dress", key = dress ? "dressThemeId" : "scatterKindId", row = (label: string, g: HTMLElement) => h("div", { class: "opt-row" }, h("span", { class: "opt-label", text: label }), g);
  const feet = st.map.gridFeetPerCell, out: HTMLElement[] = [row("Amount", press(kit.seg(FULL, st.dressDensity, (v) => set("dressDensity", v)), "full"))];
  if (dress) out.push(h("button", { class: "btn", type: "button", id: "dressAgain", "data-keep": "again", "aria-disabled": kit.canAgain ? null : "true", text: "Another arrangement (R)",
    title: kit.canAgain ? "Replace what the last click added with a new arrangement. Undo brings the old one back." : "Click a room first. This replaces the last arrangement, while nothing else has changed.", onclick: () => kit.again() }));
  else out.push(row("Brush size", press(kit.seg([1, 2, 3].map((n) => [n, n * feet + " ft", "A " + n * feet + " ft square. [ and ] change it"]), st.scatterSize, (v) => set("scatterSize", v)), "size")));
  out.push(h("div", { class: "cat-grid looks" + (dress ? " pre" : ""), role: "group", "aria-label": dress ? "Theme" : "What to scatter" }, (dress ? DRESS_THEMES : SCATTER_KINDS).map((t) =>
    h("button", { type: "button", class: "cat-item" + (dress ? " pre" : "") + (st[key] === t.id ? " on" : ""), "data-look": t.id, "data-keep": t.id, "aria-pressed": st[key] === t.id ? "true" : "false", title: dress ? t.name + ". Pick it, then click a room on the map" : t.name + ". Pick it, then drag over the floor", onclick: () => set(key, t.id) },
      picture(t.id, st.map.settingId), h("span", { text: t.name })))));
  return out;
}

export { DRESS_HOW, dressPanel, objectModes, picture };
export type { DressPanelKit };
